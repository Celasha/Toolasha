/**
 * Market Tooltip Prices Feature
 * Adds market prices to item tooltips
 */

import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import dataManager from '../../core/data-manager.js';
import { getGatheringSources } from '../../utils/action-output-index.js';
import domObserver from '../../core/dom-observer.js';
import marketAPI from '../../api/marketplace.js';
import profitCalculator from './profit-calculator.js';
import alchemyProfitCalculator from './alchemy-profit-calculator.js';
import expectedValueCalculator from './expected-value-calculator.js';
import { allowIndirectPricing } from '../inventory/openable-analytics/openable-analytics-pricing.js';
import {
    calculateEnhancementPath,
    buildEnhancementTooltipHTML,
    buildEnhancementMilestonesHTML,
} from '../enhancement/tooltip-enhancement.js';
import { calculateGatheringProfit } from '../actions/gathering-profit.js';
import { getEnhancingParams, getAutoDetectedParams } from '../../utils/enhancement-config.js';
import {
    numberFormatter,
    formatKMB,
    formatLargeNumber,
    formatItemCount,
    networthFormatter,
    formatPercentage,
    isAbbreviationEnabled,
    formatFixed,
} from '../../utils/formatters.js';
import { getItemPrices } from '../../utils/market-data.js';
import { buildOutlierPriceWarningIcon } from '../../utils/warning-icon.js';
import {
    calculatePriceAfterTax,
    resolveCraftMaterialRows,
    isCraftCostIncludingSubMaterials,
    calculateTooltipCraftCost,
} from '../../utils/profit-helpers.js';
import { MARKET_TAX, COWBELL_BAG_HRID, COWBELL_BAG_TAX } from '../../utils/profit-constants.js';
import dom, { findItemsSpriteUrl } from '../../utils/dom.js';
import { parseItemCount } from '../../utils/number-parser.js';
import { DUNGEON_ENTRY_KEYS, DUNGEON_CHEST_KEYS } from '../../utils/combat-constants.js';
import { getKeyPriceInfo } from '../../utils/dungeon-key-cost.js';
import { calculateArtisanBonus } from '../../utils/material-calculator.js';
import { getActionHridFromName, getActionHridFromFiber } from '../../utils/game-lookups.js';
import { getItemName, getActionName } from '../../utils/game-i18n.js';
import { resolveActionContext } from '../../utils/action-context.js';

// Compiled regex patterns (created once, reused for performance)
const REGEX_ENHANCEMENT_LEVEL = /\+(\d+)$/;
const REGEX_ENHANCEMENT_STRIP = /\s*\+\d+$/;
const REGEX_REFINED_STAR = /\s*★/g;

// Map alchemy action types to existing skillingOptimizer locale keys so the capitalized
// label shown in the multi-action profit display stays consistent with the rest of the UI
// instead of naively capitalizing the raw identifier.
const ACTION_TYPE_LABEL_KEYS = {
    coinify: 'skillingOptimizer.alchemyTypeCoinify',
    decompose: 'skillingOptimizer.alchemyTypeDecompose',
    transmute: 'skillingOptimizer.alchemyTypeTransmute',
    unrefine: 'skillingOptimizer.alchemyTypeUnrefine',
};

function tooltipContent(tooltipElement, isCollectionTooltip) {
    return tooltipElement.querySelector(
        isCollectionTooltip ? '.Collection_tooltipContent__2IcSJ' : '.ItemTooltipText_itemTooltipText__zFq3A'
    );
}

function enhancementLevelFromName(name) {
    const match = name.match(REGEX_ENHANCEMENT_LEVEL);
    return match ? parseInt(match[1], 10) : 0;
}

/**
 * Format price for tooltip display based on user setting
 * @param {number} num - The number to format
 * @returns {string} Formatted number
 */
function formatTooltipPrice(num) {
    const useKMB = isAbbreviationEnabled();
    return useKMB ? networthFormatter(num) : numberFormatter(num);
}

/**
 * TooltipPrices class handles injecting market prices into item tooltips
 */
class TooltipPrices {
    constructor() {
        this.unregisterObserver = null;
        this.isActive = false;
        this.isInitialized = false;
        this.itemNameToHridCache = null; // Lazy-loaded reverse lookup cache
        this.itemNameToHridCacheSource = null; // Track source for invalidation
    }

    /**
     * Initialize the tooltip prices feature
     */
    async initialize() {
        if (this.isInitialized) {
            return;
        }

        const pricesEnabled = config.getSetting('itemTooltip_prices');
        const pinTopEnabled = config.getSetting('itemTooltip_pinTop');

        if (!pricesEnabled && !pinTopEnabled) {
            return;
        }

        this.isInitialized = true;

        if (pricesEnabled) {
            // Wait for market data to load
            if (!marketAPI.isLoaded()) {
                await marketAPI.fetch(true); // Force fresh fetch on init
            }
        }

        this.setupObserver();
    }

    /**
     * Set up observer to watch for tooltip elements
     */
    setupObserver() {
        this.unregisterObserver = domObserver.onClass('TooltipPrices', 'MuiTooltip-popper', (tooltipElement) => {
            this.handleTooltip(tooltipElement);
        });

        this.isActive = true;
    }

    /**
     * Handle a tooltip element
     * @param {Element} tooltipElement - The tooltip popper element
     */
    async handleTooltip(tooltipElement) {
        if (
            !config.getSetting('itemTooltip_prices') &&
            !config.getSetting('itemTooltip_pinTop') &&
            !config.getSetting('itemTooltip_expectedValue')
        ) {
            return;
        }

        const collectionContent = tooltipElement.querySelector('div.Collection_tooltipContent__2IcSJ');
        const isCollectionTooltip = !!collectionContent;

        const nameElement = tooltipElement.querySelector('div.ItemTooltipText_name__2JAHA');
        const isItemTooltip = !!nameElement;

        if (!isCollectionTooltip && !isItemTooltip) {
            return; // Not a tooltip we can enhance
        }

        // Suppress item tooltip when hovering items in the enhance item selector
        if (
            isItemTooltip &&
            config.getSetting('itemTooltip_hideInEnhanceSelector') &&
            document.querySelector('[class*="EnhancingPanel_enhancingPanel"]') &&
            document.querySelector('[class*="ItemSelector_itemList"]')
        ) {
            tooltipElement.style.display = 'none';
            return;
        }

        // Apply pin-to-top positioning only to item/collection tooltips
        if (config.getSetting('itemTooltip_pinTop')) {
            dom.fixTooltipOverflow(tooltipElement, { forceTop: true });
        }

        // Skip all injection if no relevant features are enabled
        if (!config.getSetting('itemTooltip_prices') && !config.getSetting('itemTooltip_expectedValue')) {
            return;
        }

        let itemName;
        if (isCollectionTooltip) {
            const collectionNameElement = tooltipElement.querySelector('div.Collection_name__10aep');
            if (!collectionNameElement) {
                return; // No name element in collection tooltip
            }
            itemName = collectionNameElement.textContent.trim();
        } else {
            itemName = nameElement.textContent.trim();
        }

        // Guard against duplicate processing for the same item.
        // Use the full item name (includes enhancement suffix e.g. "+3") as the key so
        // that switching to a different item — or a different enhancement level of the same
        // item — clears stale injected content and re-processes.
        if (tooltipElement.dataset.pricesProcessedItem === itemName) {
            return;
        }

        // Item changed (or first visit) — remove any previously injected elements so
        // stale data from the previous item doesn't bleed through.
        if (tooltipElement.dataset.pricesProcessedItem) {
            const tooltipText = tooltipContent(tooltipElement, isCollectionTooltip);
            if (tooltipText) {
                const staleSelectors = [
                    '.market-price-injected',
                    '.market-profit-injected',
                    '.market-ev-injected',
                    '.market-gathering-injected',
                    '.market-multi-action-injected',
                    '.market-enhancement-injected',
                    '.mwi-enhancement-milestones',
                    '.mwi-ability-status',
                ];
                for (const sel of staleSelectors) {
                    tooltipText.querySelector(sel)?.remove();
                }
            }
        }

        tooltipElement.dataset.pricesProcessedItem = itemName;

        const itemHrid = this.extractItemHridFromName(itemName);

        if (!itemHrid) {
            return;
        }

        const itemDetails = dataManager.getItemDetails(itemHrid);

        if (!itemDetails) {
            return;
        }

        // Check if this is an openable container first (they have no market price). An unopened Bag Of 10
        // Cowbells is the exception: it sells on the market, while the cowbells inside it don't.
        if (itemDetails.isOpenable && itemHrid !== COWBELL_BAG_HRID && config.getSetting('itemTooltip_expectedValue')) {
            // Same shop-redemption fallback net worth and Openable Analytics use, so seals and
            // tokens the market doesn't price still count toward the tooltip's total.
            const evData = expectedValueCalculator.calculateExpectedValue(itemHrid, {
                allowIndirect: allowIndirectPricing(),
            });
            if (evData) {
                // A regular dungeon chest costs an entry key when it drops and a chest key to open.
                // A refinement chest costs only the chest key, so it has no entry in DUNGEON_ENTRY_KEYS.
                const keyCosts = [DUNGEON_ENTRY_KEYS[itemHrid], DUNGEON_CHEST_KEYS[itemHrid]]
                    .filter(Boolean)
                    .map((keyHrid) => {
                        const { price, isOutlier } = getKeyPriceInfo(keyHrid);
                        return {
                            name: getItemName(keyHrid, dataManager.getItemDetails(keyHrid)?.name),
                            price: price ?? 0,
                            isOutlier,
                        };
                    });
                this.injectExpectedValueDisplay(tooltipElement, evData, isCollectionTooltip, keyCosts);
            }
            dom.fixTooltipOverflow(tooltipElement, { forceTop: config.getSetting('itemTooltip_pinTop') });
            return; // Skip price/profit display for containers
        }

        // Only check enhancement level for regular item tooltips (not collection tooltips)
        const enhancementLevel = isCollectionTooltip ? 0 : enhancementLevelFromName(itemName);

        // Get market price for the specific enhancement level (0 for base items, 1-20 for enhanced)
        const price = getItemPrices(itemHrid, enhancementLevel);

        if (config.getSetting('itemTooltip_prices') && price && (price.ask > 0 || price.bid > 0)) {
            const amount = this.extractItemAmount(tooltipElement);
            const artisanAmount = this._getArtisanAdjustedAmount(tooltipElement, amount);
            this.injectPriceDisplay(
                tooltipElement,
                price,
                amount,
                isCollectionTooltip,
                artisanAmount,
                itemHrid,
                enhancementLevel
            );
        }

        if (config.getSetting('itemTooltip_profit') && enhancementLevel === 0) {
            // Only run for base items (enhancementLevel = 0), not enhanced items
            // Enhanced items show their cost in the enhancement path section instead
            const profitData = await profitCalculator.calculateProfit(itemHrid);
            if (profitData) {
                this.injectProfitDisplay(tooltipElement, profitData, isCollectionTooltip);
            }
        }

        // Optionally show alternative alchemy actions below craft profit
        if (config.getSetting('itemTooltip_multiActionProfit')) {
            await this.injectMultiActionProfitDisplay(tooltipElement, itemHrid, enhancementLevel, isCollectionTooltip);
        }

        // Check for gathering sources (Foraging, Woodcutting, Milking)
        if (config.getSetting('itemTooltip_gathering') && enhancementLevel === 0) {
            const gatheringData = await this.findGatheringSources(itemHrid);
            if (gatheringData) {
                this.injectGatheringDisplay(tooltipElement, gatheringData, isCollectionTooltip);
            }
        }

        if (config.getSetting('itemTooltip_abilityStatus') && itemDetails.abilityBookDetail && enhancementLevel === 0) {
            const abilityStatus = this.getAbilityStatus(itemHrid);
            if (abilityStatus) {
                this.injectAbilityStatusDisplay(tooltipElement, abilityStatus, isCollectionTooltip);
            }
        }

        const showMilestones =
            enhancementLevel === 0 &&
            itemDetails.enhancementCosts?.length &&
            config.getSetting('itemTooltip_enhancementMilestones');
        const showPath =
            enhancementLevel > 0 &&
            itemDetails.enhancementCosts?.length &&
            config.getSetting('itemTooltip_enhancementPath');
        if (showMilestones || showPath) {
            // Use the player's detected stats for untradeable gear.
            const enhancementConfig = itemDetails.isTradable === false ? getAutoDetectedParams() : getEnhancingParams();
            if (enhancementConfig && showMilestones) {
                const milestonesHTML = buildEnhancementMilestonesHTML(itemHrid, enhancementConfig);
                if (milestonesHTML) {
                    const tooltipText = tooltipElement.querySelector('.ItemTooltipText_itemTooltipText__zFq3A');
                    if (tooltipText && !tooltipText.querySelector('.mwi-enhancement-milestones')) {
                        const div = dom.createStyledDiv(
                            { color: config.COLOR_TOOLTIP_INFO },
                            '',
                            'mwi-enhancement-milestones'
                        );
                        div.innerHTML = milestonesHTML;
                        tooltipText.appendChild(div);
                    }
                }
            } else if (enhancementConfig) {
                const enhancementData = calculateEnhancementPath(itemHrid, enhancementLevel, enhancementConfig);

                if (enhancementData) {
                    this.injectEnhancementDisplay(tooltipElement, enhancementData);
                }
            }
        }

        // Fix tooltip overflow (ensure it stays in viewport)
        dom.fixTooltipOverflow(tooltipElement, { forceTop: config.getSetting('itemTooltip_pinTop') });
    }

    /**
     * Extract enhancement level from tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @returns {number} Enhancement level (0 if not enhanced)
     */
    extractEnhancementLevel(tooltipElement) {
        const nameElement = tooltipElement.querySelector('div.ItemTooltipText_name__2JAHA');
        return nameElement ? enhancementLevelFromName(nameElement.textContent.trim()) : 0;
    }

    /**
     * Inject enhancement display into tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @param {Object} enhancementData - Enhancement analysis data
     */
    injectEnhancementDisplay(tooltipElement, enhancementData) {
        const tooltipText = tooltipElement.querySelector('.ItemTooltipText_itemTooltipText__zFq3A');

        if (!tooltipText) {
            return;
        }

        if (tooltipText.querySelector('.market-enhancement-injected')) {
            return;
        }

        const enhancementDiv = dom.createStyledDiv(
            { color: config.COLOR_TOOLTIP_INFO },
            '',
            'market-enhancement-injected'
        );

        enhancementDiv.innerHTML = buildEnhancementTooltipHTML(enhancementData);

        tooltipText.appendChild(enhancementDiv);
    }

    /**
     * Extract item HRID from tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @returns {string|null} Item HRID or null
     */
    extractItemHrid(tooltipElement) {
        const nameElement = tooltipElement.querySelector('div.ItemTooltipText_name__2JAHA');
        return nameElement ? this.extractItemHridFromName(nameElement.textContent.trim()) : null;
    }

    /**
     * Extract item HRID from item name
     * @param {string} itemName - Item name
     * @returns {string|null} Item HRID or null
     */
    extractItemHridFromName(itemName) {
        // Leave ★ intact so the refined (R) variant wins over the base item.
        itemName = itemName.replace(REGEX_ENHANCEMENT_STRIP, '').trim();

        const initData = dataManager.getInitClientData();
        if (!initData || !initData.itemDetailMap) {
            return null;
        }

        // Build or return cached itemName -> HRID map
        let map;
        if (this.itemNameToHridCache && this.itemNameToHridCacheSource === initData.itemDetailMap) {
            map = this.itemNameToHridCache;
        } else {
            map = new Map();
            for (const [hrid, item] of Object.entries(initData.itemDetailMap)) {
                map.set(item.name, hrid);
                // Also register the localized name so tooltips rendered in the
                // game's non-English locale (e.g. Chinese) can resolve the HRID.
                const localizedName = getItemName(hrid, item.name);
                if (localizedName && localizedName !== item.name) {
                    map.set(localizedName, hrid);
                }
            }

            // Only cache if we got actual entries (avoid poisoning with empty map)
            if (map.size > 0) {
                this.itemNameToHridCache = map;
                this.itemNameToHridCacheSource = initData.itemDetailMap;
            }
        }

        // 1. Exact match (handles base items and items already in "(R)" form)
        if (map.has(itemName)) return map.get(itemName);

        // 2. ★ → (R) substitution for refined items ("Dodocamel Gauntlets ★" → "Dodocamel Gauntlets (R)")
        if (itemName.includes('★')) {
            const refinedVariant = itemName.replace(/\s*★/g, ' (R)').replace(/\s+/g, ' ').trim();
            if (map.has(refinedVariant)) return map.get(refinedVariant);

            // 3. Strip ★ entirely as a last-resort fallback
            const baseName = itemName.replace(REGEX_REFINED_STAR, '').trim();
            return map.get(baseName) || null;
        }

        return null;
    }

    /**
     * Extract item amount from tooltip (for stacks)
     * @param {Element} tooltipElement - Tooltip element
     * @returns {number} Item amount (default 1)
     */
    extractItemAmount(tooltipElement) {
        const text = tooltipElement.textContent;
        return parseItemCount(text, 1);
    }

    /**
     * Get artisan-adjusted amount if tooltip is inside an action panel.
     * @param {Element} tooltipElement - Tooltip popper element
     * @param {number} baseAmount - Base recipe amount from tooltip
     * @returns {number|null} Adjusted amount, or null if not applicable
     */
    _getArtisanAdjustedAmount(tooltipElement, baseAmount) {
        if (baseAmount <= 1) return null;
        if (!config.getSetting('itemTooltip_artisanPrices')) return null;

        const trigger = document.querySelector(`[aria-describedby="${tooltipElement.id}"]`);
        if (!trigger) return null;

        const actionPanel =
            trigger.closest('[class*="SkillActionDetail_regularComponent"]') ||
            trigger.closest('[class*="SkillActionDetail_enhancingComponent"]');
        if (!actionPanel) return null;

        const actionNameEl = actionPanel.querySelector('[class*="SkillActionDetail_name"]');
        if (!actionNameEl) return null;

        // The detail modal renders no hrid-keyed icon of its own, unlike the tile list -
        // resolve via the component's own React props first, falling back to the name text.
        const actionHrid =
            getActionHridFromFiber(actionPanel) || getActionHridFromName(actionNameEl.textContent.trim());
        if (!actionHrid) return null;

        const actionDetails = dataManager.getActionDetails(actionHrid);
        if (!actionDetails) return null;

        const artisanBonus = calculateArtisanBonus(actionDetails);
        if (artisanBonus <= 0) return null;

        const adjusted = Math.ceil(baseAmount * (1 - artisanBonus));
        if (adjusted >= baseAmount) return null;

        return adjusted;
    }

    /**
     * Inject price display into tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @param {Object} price - { ask, bid }
     * @param {number} amount - Item amount (base recipe amount)
     * @param {boolean} isCollectionTooltip - True if this is a collection tooltip
     * @param {number|null} artisanAmount - Artisan-adjusted amount, or null if not applicable
     * @param {string|null} itemHrid - Item HRID for tax rate lookup and decompose value lookup
     * @param {number} enhancementLevel - Enhancement level, for the decompose value's essence bonus
     */
    injectPriceDisplay(
        tooltipElement,
        price,
        amount,
        isCollectionTooltip = false,
        artisanAmount = null,
        itemHrid = null,
        enhancementLevel = 0
    ) {
        const tooltipText = tooltipContent(tooltipElement, isCollectionTooltip);

        if (!tooltipText) {
            console.warn('[TooltipPrices] Could not find tooltip text container');
            return;
        }

        if (tooltipText.querySelector('.market-price-injected')) {
            return;
        }

        const priceDiv = dom.createStyledDiv({ color: config.COLOR_TOOLTIP_INFO }, '', 'market-price-injected');

        if (price.ask <= 0 && price.bid <= 0) {
            const noDataHtml = `<span style="color: ${config.COLOR_TEXT_SECONDARY}; font-style: italic;">${t('tooltipPrices.noMarketDataLabel')}</span>`;
            priceDiv.innerHTML = t('tooltipPrices.priceNoDataLine', { noData: noDataHtml });
            tooltipText.appendChild(priceDiv);
            return;
        }

        // Format prices, using "-" for missing values
        const formatSide = (value, isOutlier) =>
            value > 0 ? formatTooltipPrice(value) + buildOutlierPriceWarningIcon(isOutlier) : '-';
        const askDisplay = formatSide(price.ask, price.askOutlier);
        const bidDisplay = formatSide(price.bid, price.bidOutlier);

        // Calculate totals when at least ask exists and amount > 1
        const effectiveAmount = artisanAmount || amount;
        let totalDisplay = '';
        if (effectiveAmount > 1 && price.ask > 0) {
            const amountLabel = ` ×${numberFormatter(effectiveAmount)}`;
            const totalAsk = formatTooltipPrice(price.ask * effectiveAmount);
            if (price.bid > 0) {
                const totalBid = formatTooltipPrice(price.bid * effectiveAmount);
                totalDisplay = ` (${totalAsk} / ${totalBid}${amountLabel})`;
            } else {
                totalDisplay = ` (${totalAsk}${amountLabel})`;
            }
        }

        let html = t('tooltipPrices.priceLine', { ask: askDisplay, bid: bidDisplay, total: totalDisplay });

        if (config.getSetting('itemTooltip_effectivePrices') && (price.ask > 0 || price.bid > 0)) {
            const taxRate = itemHrid === COWBELL_BAG_HRID ? COWBELL_BAG_TAX : MARKET_TAX;
            const effAsk = price.ask > 0 ? formatTooltipPrice(calculatePriceAfterTax(price.ask, taxRate)) : '-';
            const effBid = price.bid > 0 ? formatTooltipPrice(calculatePriceAfterTax(price.bid, taxRate)) : '-';
            html += `<br><span style="color: ${config.COLOR_TEXT_SECONDARY};">${t('tooltipPrices.effLine', { ask: effAsk, bid: effBid })}</span>`;
        }

        if (config.getSetting('itemTooltip_decomposeValue') && itemHrid) {
            const decomposeValue = alchemyProfitCalculator.calculateDecomposeValue(itemHrid, enhancementLevel);
            if (decomposeValue && (decomposeValue.ask > 0 || decomposeValue.bid > 0)) {
                const dvAsk = formatSide(decomposeValue.ask, decomposeValue.askOutlier);
                const dvBid = formatSide(decomposeValue.bid, decomposeValue.bidOutlier);
                html += `<br>${t('tooltipPrices.decomposeValueLine', { ask: dvAsk, bid: dvBid })}`;
            }
        }
        priceDiv.innerHTML = html;
        tooltipText.appendChild(priceDiv);
    }

    /**
     * Inject profit display into tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @param {Object} profitData - Profit calculation data
     * @param {boolean} isCollectionTooltip - True if this is a collection tooltip
     */
    injectProfitDisplay(tooltipElement, profitData, isCollectionTooltip = false) {
        const tooltipText = tooltipContent(tooltipElement, isCollectionTooltip);

        if (!tooltipText) {
            return;
        }

        if (tooltipText.querySelector('.market-profit-injected')) {
            return;
        }

        const profitDiv = dom.createStyledDiv(
            { color: config.COLOR_TOOLTIP_INFO, marginTop: '8px' },
            '',
            'market-profit-injected'
        );

        const showDetailed = config.getSetting('itemTooltip_detailedProfit');

        let html = '<div style="border-top: 1px solid rgba(255,255,255,0.2); padding-top: 8px;">';

        if (profitData.itemPrice.bid > 0 && profitData.itemPrice.ask > 0) {
            // Market data available - show profit
            html += `<div style="font-weight: bold; margin-bottom: 4px;">${t('tooltipPrices.profitHeaderLabel')}</div>`;
            html += '<div style="font-size: 0.9em; margin-left: 8px;">';

            const profitPerDay = profitData.profitPerDay;
            const profitColor = profitData.profitPerHour >= 0 ? config.COLOR_TOOLTIP_PROFIT : config.COLOR_TOOLTIP_LOSS;

            html += `<div style="color: ${profitColor}; font-weight: bold;">${t('tooltipPrices.netLine', { perHour: formatKMB(profitData.profitPerHour), perDay: formatKMB(profitPerDay) })}</div>`;

            if (showDetailed) {
                html += this.buildDetailedProfitDisplay(profitData);
            }
        } else {
            // No market data - show cost summary (compact) or materials table (detailed)
            html += '<div style="font-size: 0.9em; margin-left: 8px;">';

            if (showDetailed) {
                html += this.buildDetailedProfitDisplay(profitData, false);
            } else {
                html += `<div style="font-weight: bold; color: ${config.COLOR_TOOLTIP_INFO};">${t('tooltipPrices.costPerItemLine', { cost: formatKMB(profitData.totalMaterialCost) })}</div>`;
            }
        }

        html += '</div>';
        html += '</div>';

        profitDiv.innerHTML = html;
        tooltipText.appendChild(profitDiv);
    }

    /**
     * Build detailed profit display with materials table
     * @param {Object} profitData - Profit calculation data
     * @returns {string} HTML string for detailed display
     */
    buildDetailedProfitDisplay(profitData, showProfitSummary = true) {
        let html = '';

        // Materials table
        if (profitData.materialCosts && profitData.materialCosts.length > 0) {
            html += '<div style="margin-top: 8px;">';
            html += `<table style="width: 100%; border-collapse: collapse; font-size: 0.85em; color: ${config.COLOR_TOOLTIP_INFO};">`;

            // Table header
            html += `<tr style="border-bottom: 1px solid ${config.COLOR_BORDER};">`;
            html += `<th style="padding: 2px 4px; text-align: left;">${t('tooltipPrices.materialHeader')}</th>`;
            html += `<th style="padding: 2px 4px; text-align: center;">${t('tooltipPrices.countHeader')}</th>`;
            html += `<th style="padding: 2px 4px; text-align: right;">${t('tooltipPrices.askHeader')}</th>`;
            html += `<th style="padding: 2px 4px; text-align: right;">${t('tooltipPrices.bidHeader')}</th>`;
            html += '</tr>';

            // Resolve prices for all materials through unified chain (shared with the enhancement tooltip)
            const materialsWithPrices = resolveCraftMaterialRows(profitData.materialCosts);

            // Calculate totals (include sub-rows for correct additive sum)
            let totalCount = 0;
            let totalAsk = 0;
            let totalBid = 0;
            let rows = '';
            const appendMaterial = (material, nested) => {
                totalCount += material.amount;
                totalAsk += material.askPrice * material.amount;
                totalBid += material.bidPrice * material.amount;
                const opacity = nested ? ' opacity: 0.8;' : '';
                const indent = nested ? ` padding-left: ${8 + material.depth * 10}px;` : '';
                rows += '<tr>';
                rows += `<td style="padding: 2px 4px;${indent}${opacity}">${material.itemName}</td>`;
                rows += `<td style="padding: 2px 4px; text-align: center;${opacity}">${formatItemCount(material.amount)}</td>`;
                rows += `<td style="padding: 2px 4px; text-align: right;${opacity}">${formatLargeNumber(material.askPrice)}</td>`;
                rows += `<td style="padding: 2px 4px; text-align: right;${opacity}">${formatLargeNumber(material.bidPrice)}</td>`;
                rows += '</tr>';
            };
            for (const material of materialsWithPrices) {
                appendMaterial(material, false);
                for (const sub of material.subRows || []) appendMaterial(sub, true);
            }

            // Total row
            html += `<tr style="border-bottom: 1px solid ${config.COLOR_BORDER};">`;
            html += `<td style="padding: 2px 4px; font-weight: bold;">${t('tooltipPrices.totalLabel')}</td>`;
            html += `<td style="padding: 2px 4px; text-align: center;">${formatItemCount(totalCount)}</td>`;
            html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(totalAsk)}</td>`;
            html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(totalBid)}</td>`;
            html += '</tr>';

            // Best plan: the whole-tree cost the enhancement tooltips quote. Shown only when it differs
            // from the Total row, with a note, so the two numbers are never silently different.
            if (profitData.itemHrid && isCraftCostIncludingSubMaterials()) {
                const planAsk = calculateTooltipCraftCost(profitData.itemHrid, 'ask');
                const planBid = calculateTooltipCraftCost(profitData.itemHrid, 'bid');
                if (planAsk > 0 && (Math.abs(planAsk - totalAsk) > 0.5 || Math.abs(planBid - totalBid) > 0.5)) {
                    html += `<tr style="border-bottom: 1px solid ${config.COLOR_BORDER};">`;
                    html += `<td style="padding: 2px 4px; font-weight: bold;">${t('tooltipPrices.bestPlanLabel')}</td>`;
                    html += '<td style="padding: 2px 4px; text-align: center;"></td>';
                    html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(planAsk)}</td>`;
                    html += `<td style="padding: 2px 4px; text-align: right;">${formatLargeNumber(planBid)}</td>`;
                    html += '</tr>';
                    html += `<tr><td colspan="4" style="padding: 2px 4px; opacity: 0.7; font-style: italic;">${t('tooltipPrices.bestPlanNote')}</td></tr>`;
                }
            }

            html += rows;

            html += '</table>';
            html += '</div>';
        }

        // Detailed profit breakdown (only when output has market data)
        if (showProfitSummary) {
            html += '<div style="margin-top: 8px; font-size: 0.85em;">';
            const profitPerAction = profitData.profitPerAction;
            const profitPerDay = profitData.profitPerDay;
            const profitColor = profitData.profitPerHour >= 0 ? config.COLOR_TOOLTIP_PROFIT : config.COLOR_TOOLTIP_LOSS;

            html += `<div style="color: ${profitColor};">${t('tooltipPrices.profitSummaryLine', { perAction: formatKMB(profitPerAction), perHour: formatKMB(profitData.profitPerHour), perDay: formatKMB(profitPerDay) })}</div>`;
            html += '</div>';
        }

        return html;
    }

    /**
     * Inject expected value display into tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @param {Object} evData - Expected value calculation data
     * @param {boolean} isCollectionTooltip - True if this is a collection tooltip
     * @param {Array<{name: string, price: number, isOutlier: boolean}>} keyCosts - Keys the container costs
     */
    injectExpectedValueDisplay(tooltipElement, evData, isCollectionTooltip = false, keyCosts = []) {
        const tooltipText = tooltipContent(tooltipElement, isCollectionTooltip);

        if (!tooltipText) {
            return;
        }

        if (tooltipText.querySelector('.market-ev-injected')) {
            return;
        }

        const evDiv = dom.createStyledDiv(
            { color: config.COLOR_TOOLTIP_INFO, marginTop: '8px' },
            '',
            'market-ev-injected'
        );

        let html = '<div style="border-top: 1px solid rgba(255,255,255,0.2); padding-top: 8px;">';

        // Header
        html += `<div style="font-weight: bold; margin-bottom: 4px;">${t('tooltipPrices.expectedValueHeaderLabel')}</div>`;
        html += '<div style="font-size: 0.9em; margin-left: 8px;">';

        const grossValue = formatTooltipPrice(evData.expectedValue);
        const pricedKeys = keyCosts.filter((key) => key.price > 0);
        const keyTotal = pricedKeys.reduce((total, key) => total + key.price, 0);
        const netValue = formatTooltipPrice(evData.expectedValue - keyTotal);
        html += `<div style="color: ${config.COLOR_TOOLTIP_PROFIT}; font-weight: bold;">${t('tooltipPrices.expectedReturnLine', { value: grossValue })}${buildOutlierPriceWarningIcon(evData.hasOutlierPrices)}</div>`;
        if (pricedKeys.length > 0) {
            for (const { name, price, isOutlier } of pricedKeys) {
                const keyLine = name
                    ? t('tooltipPrices.keyCostNamedLine', { name, value: formatTooltipPrice(price) })
                    : t('tooltipPrices.keyCostLine', { value: formatTooltipPrice(price) });
                html += `<div style="color: ${config.COLOR_TOOLTIP_LOSS};">${keyLine}${buildOutlierPriceWarningIcon(isOutlier)}</div>`;
            }
            html += `<div style="color: ${config.COLOR_TOOLTIP_PROFIT}; font-weight: bold;">${t('tooltipPrices.netValueLine', { value: netValue })}</div>`;
        }
        if (evData.expectedCowbells > 0) {
            html += `<div>${t('tooltipPrices.expectedCowbellsLine', { count: formatFixed(evData.expectedCowbells, 2) })}</div>`;
        }

        html += '</div>'; // Close summary section

        // Drop breakdown (if configured to show)
        const showDropsSetting = config.getSettingValue('expectedValue_showDrops', 'All');

        if (showDropsSetting !== 'None' && evData.drops.length > 0) {
            html += '<div style="border-top: 1px solid rgba(255,255,255,0.2); margin: 8px 0;"></div>';

            let dropsToShow = evData.drops;
            let dropsHeader = t('tooltipPrices.allDropsHeader', { count: evData.drops.length });

            if (showDropsSetting === 'Top 5') {
                dropsToShow = evData.drops.slice(0, 5);
                dropsHeader = t('tooltipPrices.top5DropsHeader', { count: evData.drops.length });
            } else if (showDropsSetting === 'Top 10') {
                dropsToShow = evData.drops.slice(0, 10);
                dropsHeader = t('tooltipPrices.top10DropsHeader', { count: evData.drops.length });
            }

            html += `<div style="font-weight: bold; margin-bottom: 4px;">${dropsHeader}</div>`;
            html += '<div style="font-size: 0.9em; margin-left: 8px;">';

            for (const drop of dropsToShow) {
                const params = {
                    itemName: drop.itemName,
                    dropRate: formatPercentage(drop.dropRate, 2),
                    avgCount: formatFixed(drop.avgCount, 2),
                };
                if (!drop.hasPriceData) {
                    html += `<div style="color: ${config.COLOR_TEXT_SECONDARY};">${t('tooltipPrices.dropNoPriceLine', params)}</div>`;
                } else {
                    html += `<div>${t('tooltipPrices.dropWithPriceLine', { ...params, value: formatTooltipPrice(drop.expectedValue) })}${buildOutlierPriceWarningIcon(drop.isOutlier)}</div>`;
                }
            }

            html += '</div>'; // Close drops list

            html += '<div style="border-top: 1px solid rgba(255,255,255,0.2); margin: 4px 0;"></div>';
            html += `<div style="font-size: 0.9em; margin-left: 8px; font-weight: bold;">${t('tooltipPrices.totalFromDropsLine', { count: evData.drops.length, value: grossValue })}</div>`;
            if (pricedKeys.length > 0) {
                html += `<div style="font-size: 0.9em; margin-left: 8px; font-weight: bold;">${t('tooltipPrices.netAfterKeyLine', { value: netValue, count: pricedKeys.length })}</div>`;
            }
        }

        html += '</div>'; // Close main container

        evDiv.innerHTML = html;

        tooltipText.appendChild(evDiv);
    }

    /**
     * Find gathering sources for an item
     * @param {string} itemHrid - Item HRID
     * @returns {Object|null} { soloActions: [...], zoneActions: [...] }
     */
    async findGatheringSources(itemHrid) {
        const gameData = dataManager.getInitClientData();
        if (!gameData || !gameData.actionDetailMap) {
            return null;
        }

        const soloActions = [];
        const zoneActions = [];
        for (const { actionHrid, action, drop, isSolo } of getGatheringSources(gameData.actionDetailMap, itemHrid)) {
            // Tooltip results acquire live rates and prices below. Keep them separate from the shared index.
            const destination = isSolo ? soloActions : zoneActions;
            destination.push({
                actionHrid,
                actionName: getActionName(actionHrid, action.name),
                dropRate: drop.dropRate,
            });
        }

        if (soloActions.length === 0 && zoneActions.length === 0) {
            return null;
        }

        for (const action of soloActions) {
            const profitData = await calculateGatheringProfit(action.actionHrid);
            if (profitData) {
                action.itemsPerHour = profitData.baseOutputs?.[0]?.itemsPerHour || 0;
                action.profitPerHour = profitData.profitPerHour || 0;
            }
        }

        // Calculate items/hr for zone actions using calculateGatheringProfit for accuracy
        // (accounts for speed bonuses, gathering quantity bonus, efficiency multiplier, and avg drop amount)
        for (const action of zoneActions) {
            const profitData = await calculateGatheringProfit(action.actionHrid);
            const output = profitData?.baseOutputs?.find((o) => o.itemHrid === itemHrid);
            const itemsPerHour = output?.itemsPerHour ?? 0;

            // For rare drops (< 1%), store items/day instead for better readability
            // For regular drops (>= 1%), store items/hr
            if (action.dropRate < 0.01) {
                action.itemsPerDay = itemsPerHour * 24;
                action.isRareDrop = true;
            } else {
                action.itemsPerHour = itemsPerHour;
                action.isRareDrop = false;
            }
        }

        return { soloActions, zoneActions };
    }

    /**
     * Inject gathering display into tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @param {Object} gatheringData - { soloActions: [...], zoneActions: [...] }
     * @param {boolean} isCollectionTooltip - True if collection tooltip
     */
    injectGatheringDisplay(tooltipElement, gatheringData, isCollectionTooltip = false) {
        const tooltipText = tooltipContent(tooltipElement, isCollectionTooltip);

        if (!tooltipText) {
            return;
        }

        if (tooltipText.querySelector('.market-gathering-injected')) {
            return;
        }

        const showRareDrops = config.getSetting('itemTooltip_gatheringRareDrops');
        let zoneActions = gatheringData.zoneActions;
        if (!showRareDrops) {
            zoneActions = zoneActions.filter((action) => !action.isRareDrop);
        }

        if (gatheringData.soloActions.length === 0 && zoneActions.length === 0) {
            return;
        }

        const gatheringDiv = dom.createStyledDiv(
            { color: config.COLOR_TOOLTIP_INFO, marginTop: '8px' },
            '',
            'market-gathering-injected'
        );

        let html = '<div style="border-top: 1px solid rgba(255,255,255,0.2); padding-top: 8px;">';
        html += `<div style="font-weight: bold; margin-bottom: 4px;">${t('tooltipPrices.gatheringHeaderLabel')}</div>`;

        // Solo actions section
        if (gatheringData.soloActions.length > 0) {
            html += '<div style="font-size: 0.9em; margin-left: 8px; margin-bottom: 6px;">';
            html += `<div style="font-weight: 500; margin-bottom: 2px;">${t('tooltipPrices.soloLabel')}</div>`;

            for (const action of gatheringData.soloActions) {
                const itemsPerHourStr = action.itemsPerHour ? Math.round(action.itemsPerHour) : '?';
                const profitStr = action.profitPerHour ? formatKMB(Math.round(action.profitPerHour)) : '?';
                const profitDayStr = action.profitPerHour ? formatKMB(Math.round(action.profitPerHour * 24)) : '?';

                html += `<div style="margin-left: 8px;">${t('tooltipPrices.soloActionLine', { actionName: action.actionName, itemsPerHour: itemsPerHourStr, profitPerHour: profitStr, profitPerDay: profitDayStr })}</div>`;
            }

            html += '</div>';
        }

        // Zone actions section
        if (zoneActions.length > 0) {
            html += '<div style="font-size: 0.9em; margin-left: 8px;">';
            html += `<div style="font-weight: 500; margin-bottom: 2px;">${t('tooltipPrices.foundInLabel')}</div>`;

            for (const action of zoneActions) {
                // Use more decimal places for very rare drops (< 0.1%)
                const percentValue = action.dropRate * 100;
                const dropRatePercent =
                    percentValue < 0.1 ? formatFixed(percentValue, 4) : formatFixed(percentValue, 1);

                // Show items/day for rare drops (< 1%), items/hr for regular drops
                let itemsDisplay;
                if (action.isRareDrop) {
                    const itemsPerDayStr = action.itemsPerDay ? formatFixed(action.itemsPerDay, 2) : '?';
                    itemsDisplay = t('tooltipPrices.itemsPerDayUnit', { value: itemsPerDayStr });
                } else {
                    const itemsPerHourStr = action.itemsPerHour ? Math.round(action.itemsPerHour) : '?';
                    itemsDisplay = t('tooltipPrices.itemsPerHourUnit', { value: itemsPerHourStr });
                }

                html += `<div style="margin-left: 8px;">${t('tooltipPrices.zoneActionLine', { actionName: action.actionName, itemsDisplay, dropRate: dropRatePercent })}</div>`;
            }

            html += '</div>';
        }

        html += '</div>'; // Close main container

        gatheringDiv.innerHTML = html;

        tooltipText.appendChild(gatheringDiv);
    }

    /**
     * Inject multi-action profit display into tooltip
     * Lists available alchemy actions in descending hourly profit order. Crafting has its own section.
     * @param {Element} tooltipElement - Tooltip element
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level
     * @param {boolean} isCollectionTooltip - True if this is a collection tooltip
     */
    async injectMultiActionProfitDisplay(tooltipElement, itemHrid, enhancementLevel, isCollectionTooltip = false) {
        const tooltipText = tooltipContent(tooltipElement, isCollectionTooltip);

        if (!tooltipText) {
            return;
        }

        if (tooltipText.querySelector('.market-multi-action-injected')) {
            return;
        }

        // Collect alchemy profit data (craft profit is shown separately via injectProfitDisplay)
        const allProfits = [];

        // Predict with the saved alchemy loadout when "Use saved loadouts" is on (current gear otherwise)
        const alchemyProfits = alchemyProfitCalculator.calculateAllProfits(
            itemHrid,
            enhancementLevel,
            resolveActionContext('/action_types/alchemy')
        );

        if (alchemyProfits.coinify) {
            allProfits.push(alchemyProfits.coinify);
        }
        if (alchemyProfits.decompose) {
            allProfits.push(alchemyProfits.decompose);
        }
        if (alchemyProfits.transmute) {
            allProfits.push(alchemyProfits.transmute);
        }

        if (allProfits.length === 0) {
            return;
        }

        allProfits.sort((a, b) => b.profitPerHour - a.profitPerHour);

        const isCraftable = profitCalculator.findProductionAction(itemHrid) !== null;

        const profitDiv = dom.createStyledDiv(
            { color: config.COLOR_TOOLTIP_INFO, marginTop: '8px' },
            '',
            'market-multi-action-injected'
        );

        let html = '<div style="border-top: 1px solid rgba(255,255,255,0.2); padding-top: 8px;">';

        const heading = isCraftable ? t('tooltipPrices.alternativeActionsHeader') : t('tooltipPrices.profitsHeader');
        html += `<div style="font-weight: bold; margin-bottom: 4px;">${heading}</div>`;
        html += '<div style="font-size: 0.9em; margin-left: 8px;">';

        let spriteUrl;
        for (let i = 0; i < allProfits.length; i++) {
            const profit = allProfits[i];
            const labelKey = ACTION_TYPE_LABEL_KEYS[profit.actionType];
            const label = labelKey
                ? t(labelKey)
                : profit.actionType.charAt(0).toUpperCase() + profit.actionType.slice(1);
            const color = profit.profitPerHour >= 0 ? config.COLOR_TOOLTIP_INFO : config.COLOR_TOOLTIP_LOSS;
            html += `<div style="color: ${color};">• ${label}: ${formatKMB(profit.profitPerHour)}/hr`;

            if (profit.profitPerAction !== undefined) {
                const perActionColor = profit.profitPerAction >= 0 ? 'inherit' : config.COLOR_TOOLTIP_LOSS;
                html += ` <span style="opacity: 0.7; color: ${perActionColor};">(${formatKMB(profit.profitPerAction)}/action)</span>`;
            }

            // Show item icons for the winning catalyst and/or tea (silence = no modifiers needed)
            if (profit.winningCatalystHrid || profit.winningTeaUsed) {
                if (spriteUrl === undefined) spriteUrl = findItemsSpriteUrl();
                if (spriteUrl) {
                    html += ` <span style="display:inline-flex;align-items:center;gap:2px;vertical-align:middle;">`;
                    if (profit.winningCatalystHrid) {
                        const slug = profit.winningCatalystHrid.split('/').pop();
                        html += `<svg role="img" style="width:14px;height:14px;"><use href="${spriteUrl}#${slug}"></use></svg>`;
                    }
                    if (profit.winningTeaUsed) {
                        html += `<svg role="img" style="width:14px;height:14px;"><use href="${spriteUrl}#catalytic_tea"></use></svg>`;
                    }
                    html += `</span>`;
                }
            }

            html += '</div>';
        }

        html += '</div>';

        html += '</div>';

        profitDiv.innerHTML = html;
        tooltipText.appendChild(profitDiv);
    }

    /**
     * Get ability status for an ability book
     * @param {string} itemHrid - Item HRID (e.g., /items/ice_shield)
     * @returns {Object|null} {learned, level, xp, xpToNext, percentToNext, abilityName} or null
     */
    getAbilityStatus(itemHrid) {
        const characterData = dataManager.characterData;
        const gameData = dataManager.getInitClientData();

        if (!characterData || !gameData) {
            return null;
        }

        // Convert item HRID to ability HRID (e.g., /items/ice_shield -> /abilities/ice_shield)
        const abilityHrid = itemHrid.replace('/items/', '/abilities/');

        const abilityDetails = gameData.abilityDetailMap?.[abilityHrid];

        if (!abilityDetails) {
            return null;
        }

        const ability = characterData.characterAbilities?.find((a) => a.abilityHrid === abilityHrid);

        if (!ability) {
            // Not learned
            return {
                learned: false,
                abilityName: abilityDetails.name,
            };
        }

        // Learned - calculate progress to next level
        const currentLevel = ability.level || 0;
        const currentXp = ability.experience || 0;
        const levelXpTable = gameData.levelExperienceTable;

        if (!levelXpTable) {
            return {
                learned: true,
                level: currentLevel,
                abilityName: abilityDetails.name,
            };
        }

        const nextLevel = currentLevel + 1;
        if (nextLevel > 200 || !levelXpTable[nextLevel]) {
            // Max level
            return {
                learned: true,
                level: currentLevel,
                abilityName: abilityDetails.name,
                maxLevel: true,
            };
        }

        const currentLevelXp = levelXpTable[currentLevel] || 0;
        const nextLevelXp = levelXpTable[nextLevel];
        const xpIntoLevel = currentXp - currentLevelXp;
        const xpToNext = nextLevelXp - currentXp;
        const xpForLevel = nextLevelXp - currentLevelXp;
        const percentToNext = xpIntoLevel / xpForLevel;

        return {
            learned: true,
            level: currentLevel,
            xp: currentXp,
            xpToNext,
            percentToNext,
            abilityName: abilityDetails.name,
        };
    }

    /**
     * Inject ability status display into tooltip
     * @param {Element} tooltipElement - Tooltip element
     * @param {Object} abilityStatus - Ability status data
     * @param {boolean} isCollectionTooltip - Whether this is a collection tooltip
     */
    injectAbilityStatusDisplay(tooltipElement, abilityStatus, isCollectionTooltip) {
        const tooltipText = isCollectionTooltip
            ? tooltipElement.querySelector('div.Collection_tooltipContent__2IcSJ')
            : tooltipElement.querySelector('div.ItemTooltipText_itemTooltipText__zFq3A');

        if (!tooltipText) {
            return;
        }

        if (tooltipText.querySelector('.mwi-ability-status')) {
            return;
        }

        const statusDiv = document.createElement('div');
        statusDiv.className = 'mwi-ability-status';
        statusDiv.style.cssText = 'margin-top: 8px; border-top: 1px solid rgba(255,255,255,0.2); padding-top: 8px;';

        let html = '';

        if (!abilityStatus.learned) {
            // Not learned
            html += `<div style="color: ${config.COLOR_TOOLTIP_LOSS}; font-weight: 600;">`;
            html += `${t('tooltipPrices.unlearnedLabel')}</div>`;
        } else {
            // Learned
            html += `<div style="color: ${config.COLOR_TOOLTIP_INFO}; font-weight: 600;">`;
            html += `${t('tooltipPrices.learnedLabel')}</div>`;

            html += `<div style="margin-top: 4px; margin-left: 8px; font-size: 0.9em;">`;
            html += `<div>${t('tooltipPrices.levelLine', { level: abilityStatus.level })}</div>`;

            if (abilityStatus.maxLevel) {
                html += `<div style="color: ${config.COLOR_TOOLTIP_INFO};">${t('tooltipPrices.maxLevelReachedLabel')}</div>`;
            } else if (abilityStatus.percentToNext !== undefined) {
                html += `<div>${t('tooltipPrices.progressLine', { percent: formatPercentage(abilityStatus.percentToNext) })}</div>`;
                html += `<div style="opacity: 0.7;">${t('tooltipPrices.xpToNextLine', { xp: numberFormatter(abilityStatus.xpToNext) })}</div>`;
            }

            html += '</div>';
        }

        statusDiv.innerHTML = html;
        tooltipText.appendChild(statusDiv);
    }

    /**
     * Disable the feature
     */
    disable() {
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        this.isActive = false;
        this.isInitialized = false;
    }
}

const tooltipPrices = new TooltipPrices();

export default tooltipPrices;
