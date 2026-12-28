/**
 * Currency Token Shop Tooltips
 * Adds shop item lists and valuations to currency token tooltips with market pricing.
 * Supports dungeon tokens, task tokens, labyrinth tokens, seals, cowbells, and Guild Token.
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import { t } from '../../core/i18n.js';
import dom from '../../utils/dom.js';
import { formatKMB, formatWithSeparator } from '../../utils/formatters.js';
import { getItemName } from '../../utils/game-i18n.js';
import { getItemPrices } from '../../utils/market-data.js';
import { buildOutlierPriceWarningIcon } from '../../utils/warning-icon.js';
import {
    buildCheapestPerCredit,
    buildGuildTokenValueByCredit,
    getGuildCreditValue,
    GUILD_CREDIT_HRIDS,
    GUILD_TOKEN_HRID,
} from '../../utils/guild-credit-conversion.js';
import {
    DUNGEON_TOKEN_HRIDS,
    LABYRINTH_TOKEN_HRID,
    SCROLL_HRIDS,
    SCROLL_TOKEN_COST,
    resolvePricingSide,
} from '../../utils/token-valuation.js';
import { COWBELL_BAG_HRID } from '../../utils/profit-constants.js';
import expectedValueCalculator from '../market/expected-value-calculator.js';

const TASK_TOKEN = '/items/task_token';
const COWBELL = '/items/cowbell';

/**
 * Market price side the user's profit pricing mode selects (bid for Conservative / Patient Buy,
 * ask otherwise) - the same side Net Worth and the inventory badges use for token values, so a
 * tooltip never disagrees with them. No respect-mode key: those two always follow the mode.
 * @returns {'bid'|'ask'}
 */
function getPricingSide() {
    return resolvePricingSide('profitCalc_pricingMode', null);
}

/**
 * Read an item's market price on the given side, with its outlier flag.
 * @param {string} itemHrid
 * @param {'bid'|'ask'} side
 * @returns {{price: number, isOutlier: boolean}|null} null when that side has no usable price
 */
function getSidePrice(itemHrid, side) {
    const prices = getItemPrices(itemHrid, 0);
    const price = side === 'bid' ? prices?.bid : prices?.ask;
    if (!(price > 0)) return null;
    return { price, isOutlier: (side === 'bid' ? prices.bidOutlier : prices.askOutlier) || false };
}

/**
 * Shop-table Value cell: keeps the thousands digits market prices are quoted in (8,360K rather
 * than 8.4M), switching to millions only from 1B up (5,140M).
 * @param {number} value - Gold value
 * @returns {string}
 */
function formatShopValue(value) {
    const abs = Math.abs(value);
    if (abs >= 1e9) return `${formatWithSeparator(Math.round(value / 1e6))}M`;
    if (abs >= 1e3) return `${formatWithSeparator(Math.round(value / 1e3))}K`;
    return formatWithSeparator(Math.round(value));
}

function createShopWrapper(tooltipElement, isCollectionTooltip) {
    const tooltipText = isCollectionTooltip
        ? tooltipElement.querySelector('.Collection_tooltipContent__2IcSJ')
        : tooltipElement.querySelector('.ItemTooltipText_itemTooltipText__zFq3A');

    if (!tooltipText || tooltipText.querySelector('.dungeon-token-shop-injected')) return;

    const shopDiv = dom.createStyledDiv({ color: config.COLOR_TOOLTIP_INFO }, '', 'dungeon-token-shop-injected');
    tooltipText.appendChild(shopDiv);
    tooltipElement.dataset.dungeonProcessed = 'true';
    return shopDiv;
}

function shopRow(itemHrid, itemDetails, cost, askPrice, isOutlier) {
    return {
        name: getItemName(itemHrid, itemDetails?.name || t('enhancementUi.unknownItemFallback')),
        cost,
        askPrice,
        goldPerToken: askPrice / cost,
        isOutlier,
    };
}

/**
 * DungeonTokenTooltips class handles injecting shop item lists into currency token tooltips
 */
class DungeonTokenTooltips {
    constructor() {
        this.unregisterObserver = null;
        this.isInitialized = false;
        this.itemNameToHridCache = null;
        this.itemNameToHridCacheSource = null;
    }

    /**
     * Initialize the dungeon token tooltips feature
     */
    async initialize() {
        if (this.isInitialized) {
            return;
        }

        if (!config.isFeatureEnabled('dungeonTokenTooltips')) {
            return;
        }

        this.isInitialized = true;
        this.setupObserver();
    }

    /**
     * Set up observer to watch for tooltip elements
     */
    setupObserver() {
        this.unregisterObserver = domObserver.onClass('DungeonTokenTooltips', 'MuiTooltip-popper', (tooltipElement) => {
            this.handleTooltip(tooltipElement);
        });
    }

    /**
     * Handle a tooltip element
     * @param {Element} tooltipElement - The tooltip popper element
     */
    async handleTooltip(tooltipElement) {
        if (!config.isFeatureEnabled('dungeonTokenTooltips')) {
            return;
        }

        if (tooltipElement.dataset.dungeonProcessed) {
            return;
        }

        const collectionContent = tooltipElement.querySelector('div.Collection_tooltipContent__2IcSJ');
        const isCollectionTooltip = !!collectionContent;

        const nameElement = tooltipElement.querySelector('div.ItemTooltipText_name__2JAHA');
        const isItemTooltip = !!nameElement;

        if (!isCollectionTooltip && !isItemTooltip) {
            return;
        }

        let itemName;
        if (isCollectionTooltip) {
            const collectionNameElement = tooltipElement.querySelector('div.Collection_name__10aep');
            if (!collectionNameElement) {
                return;
            }
            itemName = collectionNameElement.textContent.trim();
        } else {
            itemName = nameElement.textContent.trim();
        }

        const itemHrid = this.extractItemHridFromName(itemName);
        if (!itemHrid) {
            return;
        }

        const showShop = (items, title) => {
            if (!items?.length) return;
            this._injectShopTable(
                tooltipElement,
                items,
                title,
                t('dungeonTokenTooltips.goldPerTokenLabel'),
                isCollectionTooltip
            );
            dom.fixTooltipOverflow(tooltipElement);
        };
        if (DUNGEON_TOKEN_HRIDS.has(itemHrid)) {
            showShop(this._getDungeonShopItems(itemHrid), t('dungeonTokenTooltips.tokenShopValueLabel'));
        } else if (itemHrid === TASK_TOKEN) {
            showShop(this._getTaskShopItems(), t('dungeonTokenTooltips.taskShopValueLabel'));
        } else if (itemHrid === LABYRINTH_TOKEN_HRID) {
            showShop(this._getLabyrinthShopItems(), t('dungeonTokenTooltips.labyrinthShopValueLabel'));
        } else if (SCROLL_HRIDS.has(itemHrid)) {
            this._handleSeal(tooltipElement, isCollectionTooltip);
        } else if (itemHrid === COWBELL) {
            this._handleCowbell(tooltipElement, isCollectionTooltip);
        } else if (GUILD_CREDIT_HRIDS.has(itemHrid)) {
            if (config.getSetting('networth_includeGuildCredits') === false) return;
            this._handleGuildCredit(tooltipElement, itemHrid, isCollectionTooltip);
        } else if (itemHrid === GUILD_TOKEN_HRID) {
            if (!config.getSetting('guildTokenValueComparison', true)) return;
            showShop(this._getGuildTokenShopItems(), t('dungeonTokenTooltips.guildCreditValueLabel'));
        }
    }

    /**
     * Handle seal tooltip — show value based on labyrinth token cost
     */
    _handleSeal(tooltipElement, isCollectionTooltip) {
        const labyrinthItems = this._getLabyrinthShopItems();
        if (!labyrinthItems || labyrinthItems.length === 0) return;

        // Best gold per labyrinth token
        const bestGoldPerToken = labyrinthItems[0].goldPerToken;
        const sealValue = Math.floor(SCROLL_TOKEN_COST * bestGoldPerToken);

        if (sealValue <= 0) return;

        this._injectSimpleValue(
            tooltipElement,
            t('dungeonTokenTooltips.valueGoldTemplate', { value: formatKMB(sealValue) }),
            t('dungeonTokenTooltips.sealValueDetail', {
                cost: SCROLL_TOKEN_COST,
                goldPerToken: formatKMB(Math.floor(bestGoldPerToken)),
            }),
            isCollectionTooltip
        );
        dom.fixTooltipOverflow(tooltipElement);
    }

    /**
     * Handle Guild Credit tooltip - value of one credit is the cheapest tradeable item that
     * converts into it, on the price side the profit pricing mode selects (matching the Guild Token tooltip).
     */
    _handleGuildCredit(tooltipElement, creditHrid, isCollectionTooltip) {
        const itemDetailMap = dataManager.getInitClientData()?.itemDetailMap;
        const credit = getGuildCreditValue(creditHrid, itemDetailMap, getPricingSide() === 'bid' ? 'buy' : 'sell');
        if (!credit?.source) return;

        const { source } = credit;
        this._injectSimpleValue(
            tooltipElement,
            t('dungeonTokenTooltips.valueGoldTemplate', { value: formatKMB(Math.floor(credit.value)) }),
            t('dungeonTokenTooltips.guildCreditValueDetail', {
                itemCount: source.itemCount,
                itemName: getItemName(source.itemHrid, itemDetailMap[source.itemHrid]?.name || source.itemHrid),
                itemPrice: formatKMB(source.price),
                creditCount: source.creditCount,
            }) + buildOutlierPriceWarningIcon(credit.isOutlier),
            isCollectionTooltip
        );
        dom.fixTooltipOverflow(tooltipElement);
    }

    /**
     * Handle cowbell tooltip — show value based on bag of 10 cowbells market price
     */
    _handleCowbell(tooltipElement, isCollectionTooltip) {
        const prices = getItemPrices(COWBELL_BAG_HRID, 0);
        const bagPrice = prices?.ask > 0 ? prices.ask : prices?.bid > 0 ? prices.bid : 0;
        if (bagPrice <= 0) return;

        const bagIsOutlier = prices.ask > 0 ? prices.askOutlier : prices.bidOutlier;
        const cowbellValue = Math.floor(bagPrice / 10);

        this._injectSimpleValue(
            tooltipElement,
            t('dungeonTokenTooltips.valueGoldTemplate', { value: formatKMB(cowbellValue) }),
            t('dungeonTokenTooltips.cowbellValueDetail', { bagPrice: formatKMB(bagPrice) }) +
                buildOutlierPriceWarningIcon(bagIsOutlier),
            isCollectionTooltip
        );
        dom.fixTooltipOverflow(tooltipElement);
    }

    /**
     * Extract item HRID from item name
     * @param {string} itemName - Item name from tooltip
     * @returns {string|null} Item HRID or null if not found
     */
    extractItemHridFromName(itemName) {
        const gameData = dataManager.getInitClientData();
        if (!gameData || !gameData.itemDetailMap) {
            return null;
        }

        if (this.itemNameToHridCache && this.itemNameToHridCacheSource === gameData.itemDetailMap) {
            return this.itemNameToHridCache.get(itemName) || null;
        }

        const map = new Map();
        for (const [hrid, item] of Object.entries(gameData.itemDetailMap)) {
            map.set(item.name, hrid);
            // Also register the localized name so tooltips rendered in the
            // game's non-English locale (e.g. Chinese) can resolve the HRID.
            const localizedName = getItemName(hrid, item.name);
            if (localizedName && localizedName !== item.name) {
                map.set(localizedName, hrid);
            }
        }

        if (map.size > 0) {
            this.itemNameToHridCache = map;
            this.itemNameToHridCacheSource = gameData.itemDetailMap;
        }

        return map.get(itemName) || null;
    }

    /**
     * Get shop items from shopItemDetailMap (dungeon tokens)
     * @param {string} tokenHrid - Dungeon token HRID
     * @returns {Array} Shop items with pricing data
     */
    _getDungeonShopItems(tokenHrid) {
        const gameData = dataManager.getInitClientData();
        if (!gameData?.shopItemDetailMap || !gameData?.itemDetailMap) return [];

        const side = getPricingSide();
        return Object.values(gameData.shopItemDetailMap)
            .filter((shopItem) => shopItem.costs && shopItem.costs[0]?.itemHrid === tokenHrid)
            .map((shopItem) => {
                const itemDetails = gameData.itemDetailMap[shopItem.itemHrid];
                const tokenCost = shopItem.costs[0].count;

                const priced = getSidePrice(shopItem.itemHrid, side);
                if (!priced) return null;

                return shopRow(shopItem.itemHrid, itemDetails, tokenCost, priced.price, priced.isOutlier);
            })
            .filter(Boolean)
            .sort((a, b) => b.goldPerToken - a.goldPerToken);
    }

    /**
     * Get shop items from taskShopItemDetailMap (task tokens)
     * Uses expected value for openable items, market price for tradeable items
     * @returns {Array} Shop items with pricing data
     */
    _getTaskShopItems() {
        const gameData = dataManager.getInitClientData();
        if (!gameData?.taskShopItemDetailMap || !gameData?.itemDetailMap) return [];

        const side = getPricingSide();
        return Object.values(gameData.taskShopItemDetailMap)
            .map((shopItem) => {
                const itemDetails = gameData.itemDetailMap[shopItem.itemHrid];
                const tokenCost = shopItem.cost?.count || 0;
                if (tokenCost <= 0) return null;

                let itemValue = 0;
                let valueSource = '';
                let isOutlier = false;

                // Try market price first (tradeable items like Task Crystal)
                const priced = getSidePrice(shopItem.itemHrid, side);
                if (priced) {
                    itemValue = priced.price;
                    valueSource = side;
                    isOutlier = priced.isOutlier;
                }

                // For openable items, use expected value if higher
                if (itemDetails?.isOpenable) {
                    const evData = expectedValueCalculator.calculateExpectedValue(shopItem.itemHrid);
                    if (evData?.expectedValue > itemValue) {
                        itemValue = evData.expectedValue;
                        valueSource = 'EV';
                        isOutlier = false;
                    }
                }

                if (itemValue <= 0) return null;

                return { ...shopRow(shopItem.itemHrid, itemDetails, tokenCost, itemValue, isOutlier), valueSource };
            })
            .filter(Boolean)
            .sort((a, b) => b.goldPerToken - a.goldPerToken);
    }

    /**
     * Get shop items from labyrinthShopItemDetailMap (labyrinth tokens)
     * Only includes items with market value (tradeable items)
     * Accounts for outputCount (e.g., 1 token → 10 essences)
     * @returns {Array} Shop items with pricing data
     */
    _getLabyrinthShopItems() {
        const gameData = dataManager.getInitClientData();
        if (!gameData?.labyrinthShopItemDetailMap || !gameData?.itemDetailMap) return [];

        const side = getPricingSide();
        return Object.values(gameData.labyrinthShopItemDetailMap)
            .map((shopItem) => {
                const itemDetails = gameData.itemDetailMap[shopItem.itemHrid];
                const tokenCost = shopItem.cost?.count || 0;
                const outputCount = shopItem.outputCount || 1;
                if (tokenCost <= 0) return null;

                const priced = getSidePrice(shopItem.itemHrid, side);
                if (!priced) return null;

                // Total value = price × output count
                const totalValue = priced.price * outputCount;

                return {
                    ...shopRow(shopItem.itemHrid, itemDetails, tokenCost, totalValue, priced.isOutlier),
                    outputCount,
                };
            })
            .filter(Boolean)
            .sort((a, b) => b.goldPerToken - a.goldPerToken);
    }

    /**
     * Get Guild Credit conversions for Guild Token, valued via the cheapest tradeable item
     * route to each credit type (shared formula with the Guild Credit exchange modal and
     * Score's shrine cost tally).
     * @returns {Array} Credit conversions with pricing data, shaped like the other shop-item lists
     */
    _getGuildTokenShopItems() {
        const gameData = dataManager.getInitClientData();
        if (!gameData?.itemDetailMap) return [];

        const table = buildCheapestPerCredit(gameData.itemDetailMap);
        const useBid = getPricingSide() === 'bid';
        const sell = useBid ? table.buy : table.sell;
        const sellOutlier = useBid ? table.buyOutlier : table.sellOutlier;
        const creditRows = buildGuildTokenValueByCredit(gameData.itemDetailMap, sell, sellOutlier);

        return creditRows.map((row) => ({
            name: getItemName(
                row.creditItemHrid,
                gameData.itemDetailMap[row.creditItemHrid]?.name || row.creditItemHrid.split('/').pop()
            ),
            cost: row.itemCount,
            askPrice: row.creditCount * sell[row.creditItemHrid],
            goldPerToken: row.goldPerToken,
            isOutlier: row.isOutlier,
        }));
    }

    /**
     * Inject a shop table into tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @param {Array} shopItems - Shop items with pricing data
     * @param {string} title - Table title
     * @param {string} efficiencyLabel - Label for the efficiency column
     * @param {boolean} isCollectionTooltip - True if collection tooltip
     */
    _injectShopTable(tooltipElement, shopItems, title, efficiencyLabel, isCollectionTooltip = false) {
        const shopDiv = createShopWrapper(tooltipElement, isCollectionTooltip);
        if (!shopDiv) return;

        let html = `<div style="margin-top: 8px;"><strong>${title}</strong></div>`;
        html += '<table style="width: 100%; margin-top: 4px; font-size: 12px;">';
        html += '<tr style="border-bottom: 1px solid #444;">';
        html += `<th style="text-align: left; padding: 2px 4px;">${t('dungeonTokenTooltips.itemColumnHeader')}</th>`;
        html += `<th style="text-align: right; padding: 2px 4px;">${t('dungeonTokenTooltips.costColumnHeader')}</th>`;
        html += `<th style="text-align: right; padding: 2px 4px;">${t('dungeonTokenTooltips.valueColumnHeader')}</th>`;
        html += `<th style="text-align: right; padding: 2px 4px;">${efficiencyLabel}</th>`;
        html += '</tr>';

        const bestGoldPerToken = shopItems[0].goldPerToken;

        for (const item of shopItems) {
            const isBestValue = item.goldPerToken === bestGoldPerToken;
            const rowStyle = isBestValue ? 'background-color: rgba(4, 120, 87, 0.2);' : '';
            const fontWeight = isBestValue ? 'bold' : 'normal';

            // Show output count if > 1 (e.g., "×10")
            const nameDisplay = item.outputCount > 1 ? `${item.name} ×${item.outputCount}` : item.name;
            // Show EV tag for expected-value priced items
            const valueDisplay =
                item.valueSource === 'EV'
                    ? `${formatShopValue(item.askPrice)} <span style="color:#888; font-size:10px;">EV</span>`
                    : formatShopValue(item.askPrice) + buildOutlierPriceWarningIcon(item.isOutlier);

            html += `<tr style="${rowStyle}">`;
            html += `<td style="padding: 2px 4px;">${nameDisplay}</td>`;
            html += `<td style="text-align: right; padding: 2px 4px;">${formatKMB(item.cost)}</td>`;
            html += `<td style="text-align: right; padding: 2px 4px;">${valueDisplay}</td>`;
            html += `<td style="text-align: right; padding: 2px 4px; font-weight: ${fontWeight};">${formatKMB(Math.floor(item.goldPerToken))}${buildOutlierPriceWarningIcon(item.isOutlier)}</td>`;
            html += '</tr>';
        }

        html += '</table>';
        shopDiv.innerHTML = html;
    }

    /**
     * Inject a simple value line into tooltip (for seals and cowbells)
     * @param {Element} tooltipElement - Tooltip element
     * @param {string} valueLine - Main value text
     * @param {string} detailLine - Detail/explanation text
     * @param {boolean} isCollectionTooltip - True if collection tooltip
     */
    _injectSimpleValue(tooltipElement, valueLine, detailLine, isCollectionTooltip = false) {
        const valueDiv = createShopWrapper(tooltipElement, isCollectionTooltip);
        if (!valueDiv) return;

        let html = `<div style="margin-top: 8px;"><strong>${valueLine}</strong></div>`;
        html += `<div style="font-size: 11px; color: #888; margin-top: 2px;">${detailLine}</div>`;

        valueDiv.innerHTML = html;
    }

    /**
     * Cleanup
     */
    cleanup() {
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        this.isInitialized = false;
    }
}

const dungeonTokenTooltips = new DungeonTokenTooltips();

// Named export purely for test access (TLA-041E parity check against the shared special-currency
// valuation formulas in `score/special-currency-valuation.js`) - does not change any behavior of the
// default export below.
export { dungeonTokenTooltips };

export default {
    name: 'Dungeon Token Tooltips',
    initialize: () => dungeonTokenTooltips.initialize(),
    cleanup: () => dungeonTokenTooltips.cleanup(),
    disable: () => dungeonTokenTooltips.cleanup(),
};
