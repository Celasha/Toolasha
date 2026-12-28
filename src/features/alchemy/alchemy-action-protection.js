/**
 * Alchemy Action Protection
 * Prevents accidental alchemy actions on items from protected categories.
 * Uses a double-confirm pattern: blocks the action button for 3 seconds,
 * then requires a second click within 3 seconds to proceed.
 */

import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import storage from '../../core/storage.js';
import actionPanelSort from '../actions/action-panel-sort.js';
import { formatLargeNumber } from '../../utils/formatters.js';
import { getItemCategoryName, getActionName } from '../../utils/game-i18n.js';

const ALCHEMY_TYPE_LABEL_KEYS = {
    coinify: 'skillingOptimizer.alchemyTypeCoinify',
    decompose: 'skillingOptimizer.alchemyTypeDecompose',
    transmute: 'skillingOptimizer.alchemyTypeTransmute',
};

const STORAGE_KEY_PREFIX = 'alchemyProtectedCategories';
const ENHANCED_ONLY_KEY_PREFIX = 'alchemyProtectedEnhancedOnly';
const LOCKDOWN_MS = 3000;
const CONFIRM_WINDOW_MS = 3000;

function getStorageKey() {
    const charId = dataManager.getCurrentCharacterId() || 'default';
    return `${STORAGE_KEY_PREFIX}_${charId}`;
}

// Kept apart from the protected categories so older versions can still read those
function getEnhancedOnlyStorageKey() {
    const charId = dataManager.getCurrentCharacterId() || 'default';
    return `${ENHANCED_ONLY_KEY_PREFIX}_${charId}`;
}

const DEFAULT_PROTECTION = {
    coinify: [],
    decompose: [],
    transmute: [],
};

class AlchemyActionProtection {
    constructor() {
        this.isInitialized = false;
        this.protectedMap = new Map();
        this.enhancedOnlyMap = new Map();
        this.popupBackdrop = null;
        this.unregisterHandlers = [];
        this.confirmTimer = null;
        this.lockdownTimer = null;
        this._updatingGold = false;
    }

    async initialize() {
        if (this.isInitialized) return;
        if (!config.getSetting('alchemy_actionProtection')) return;

        this.isInitialized = true;

        const saved = await storage.getJSON(getStorageKey(), 'settings', null);
        if (saved) {
            for (const [type, categories] of Object.entries(saved)) {
                this.protectedMap.set(type, new Set(categories));
            }
        } else {
            for (const [type, categories] of Object.entries(DEFAULT_PROTECTION)) {
                this.protectedMap.set(type, new Set(categories));
            }
            await this._saveProtection(true);
        }

        const enhancedOnly = await storage.getJSON(getEnhancedOnlyStorageKey(), 'settings', null);
        for (const [type, categories] of Object.entries(enhancedOnly || {})) {
            this.enhancedOnlyMap.set(type, new Set(categories));
        }

        this._setupClickInterceptor();
        this._setupShieldButton();
    }

    _setupClickInterceptor() {
        const handler = (e) => {
            if (!config.getSetting('alchemy_actionProtection')) return;

            const btn = e.target.closest('button');
            if (!btn) return;

            if (!btn.closest('[class*="SkillActionDetail_buttonsContainer"]')) return;

            const alchemyPanel = btn.closest('[class*="SkillActionDetail_alchemyComponent"]');
            if (!alchemyPanel) return;

            const alchemyType = this._getAlchemyType();
            if (!alchemyType) return;

            const protectedCategories = this.protectedMap.get(alchemyType);
            if (!protectedCategories || protectedCategories.size === 0) return;

            const itemHrid = this._getSelectedItemHrid();
            if (!itemHrid) return;

            const itemDetails = dataManager.getItemDetails(itemHrid);
            if (!itemDetails) return;

            const categoryHrid = itemDetails.categoryHrid;
            if (!protectedCategories.has(categoryHrid)) return;
            if (this.enhancedOnlyMap.get(alchemyType)?.has(categoryHrid) && this._getSelectedEnhancementLevel() === 0) {
                return;
            }

            // Item is in a protected category — apply state machine
            if (alchemyPanel.dataset.mwiAlchemyConfirmed === '1') {
                alchemyPanel.dataset.mwiAlchemyConfirmed = '';
                this._clearWarning(alchemyPanel);
                return;
            }

            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();

            if (alchemyPanel.dataset.mwiAlchemyLocked === '1') return;

            alchemyPanel.dataset.mwiAlchemyLocked = '1';

            const categoryName = this._getCategoryDisplayName(categoryHrid);
            this._showWarning(alchemyPanel, t('alchemyActionProtection.protectedCategoryWarning', { categoryName }));

            if (this.lockdownTimer) clearTimeout(this.lockdownTimer);
            if (this.confirmTimer) clearTimeout(this.confirmTimer);

            this.lockdownTimer = setTimeout(() => {
                alchemyPanel.dataset.mwiAlchemyLocked = '';
                alchemyPanel.dataset.mwiAlchemyConfirmed = '1';
                this._showWarning(alchemyPanel, t('alchemyActionProtection.clickAgainToConfirm'));

                this.confirmTimer = setTimeout(() => {
                    alchemyPanel.dataset.mwiAlchemyConfirmed = '';
                    this._clearWarning(alchemyPanel);
                }, CONFIRM_WINDOW_MS);
            }, LOCKDOWN_MS);
        };

        document.addEventListener('click', handler, true);
        this.unregisterHandlers.push(() => document.removeEventListener('click', handler, true));
    }

    _setupShieldButton() {
        const unregister = domObserver.onClass(
            'AlchemyActionProtection-Shield',
            'SkillActionDetail_primaryItemSelectorContainer',
            (itemSelectorContainer) => {
                this._injectShieldButton(itemSelectorContainer);
            }
        );
        this.unregisterHandlers.push(unregister);

        // Check for already-existing element (alchemy panel may already be open)
        const existing = document.querySelector('[class*="SkillActionDetail_primaryItemSelectorContainer"]');
        if (existing) {
            this._injectShieldButton(existing);
        }
    }

    _injectShieldButton(itemSelectorContainer) {
        const alchemyComponent = itemSelectorContainer.closest('[class*="SkillActionDetail_alchemyComponent"]');
        if (!alchemyComponent) return;

        const parent = itemSelectorContainer.parentElement;
        if (!parent || alchemyComponent.querySelector('.mwi-alchemy-protection-btn')) return;

        // Flex row container for shield + pin
        const iconRow = document.createElement('div');
        iconRow.className = 'mwi-alchemy-icon-row';
        iconRow.style.cssText = 'display:flex; gap:6px; justify-content:center; margin-bottom:2px;';

        const btn = document.createElement('div');
        btn.className = 'mwi-alchemy-protection-btn';
        btn.textContent = '\u{1F6E1}\u{FE0F}';
        btn.style.cssText = 'cursor:pointer; font-size:16px; opacity:0.7; transition:opacity 0.1s; text-align:center;';
        btn.addEventListener('mouseenter', () => {
            btn.style.opacity = '1';
        });
        btn.addEventListener('mouseleave', () => {
            btn.style.opacity = '0.7';
        });
        btn.addEventListener('click', () => this.openConfigPopup());

        // Pin icon
        const pinIcon = document.createElement('div');
        pinIcon.className = 'mwi-alchemy-pin';
        pinIcon.innerHTML = '\u{1F4CC}';
        pinIcon.style.cssText =
            'cursor:pointer; font-size:16px; transition:all 0.2s; text-align:center; filter: grayscale(100%) brightness(0.7); display:none;';
        pinIcon.title = t('alchemyActionProtection.pinActionTooltip');

        const updatePinIcon = () => {
            const alchemyType = this._getAlchemyType();
            const itemHrid = this._getSelectedItemHrid();
            if (!alchemyType || !itemHrid) {
                pinIcon.style.display = 'none';
                return;
            }
            pinIcon.style.display = 'block';
            const compositeKey = `/actions/alchemy/${alchemyType}|${itemHrid}`;
            const isPinned = actionPanelSort.isPinned(compositeKey);
            if (isPinned) {
                pinIcon.style.filter = 'grayscale(0%) brightness(1.2) drop-shadow(0 0 3px rgba(255, 100, 0, 0.8))';
                pinIcon.style.transform = 'scale(1.1)';
                pinIcon.title = t('alchemyActionProtection.unpinActionTooltip');
            } else {
                pinIcon.style.filter = 'grayscale(100%) brightness(0.7)';
                pinIcon.style.transform = 'scale(1)';
                pinIcon.title = t('alchemyActionProtection.pinActionTooltip');
            }
        };

        pinIcon.addEventListener('mouseenter', () => {
            const alchemyType = this._getAlchemyType();
            const itemHrid = this._getSelectedItemHrid();
            if (alchemyType && itemHrid) {
                const compositeKey = `/actions/alchemy/${alchemyType}|${itemHrid}`;
                if (!actionPanelSort.isPinned(compositeKey)) {
                    pinIcon.style.filter = 'grayscale(50%) brightness(1)';
                }
            }
        });
        pinIcon.addEventListener('mouseleave', updatePinIcon);
        pinIcon.addEventListener('click', async () => {
            const alchemyType = this._getAlchemyType();
            const itemHrid = this._getSelectedItemHrid();
            if (!alchemyType || !itemHrid) return;
            const compositeKey = `/actions/alchemy/${alchemyType}|${itemHrid}`;
            await actionPanelSort.togglePin(compositeKey);
            updatePinIcon();
        });

        iconRow.appendChild(btn);
        iconRow.appendChild(pinIcon);
        parent.insertBefore(iconRow, itemSelectorContainer);

        const tabContainer = document.querySelector('[class*="AlchemyPanel_tabsComponentContainer"]');
        const updateVisibility = () => {
            const type = this._getAlchemyType();
            iconRow.style.display = type ? 'flex' : 'none';
            updatePinIcon();
        };

        updateVisibility();

        if (tabContainer) {
            const observer = new MutationObserver(updateVisibility);
            observer.observe(tabContainer, { attributes: true, subtree: true, attributeFilter: ['aria-selected'] });
            this.unregisterHandlers.push(() => observer.disconnect());
        }

        // Watch item selection changes to update pin state and gold summary
        const updateAll = () => {
            updatePinIcon();
            this._updateGoldSummary(alchemyComponent);
        };
        const itemObserver = new MutationObserver(updateAll);
        itemObserver.observe(alchemyComponent, { childList: true, subtree: true });
        this.unregisterHandlers.push(() => itemObserver.disconnect());

        // Watch action count input changes for gold summary
        const onInputChange = (e) => {
            if (e.target.closest('[class*="maxActionCountInput"]')) {
                this._updateGoldSummary(alchemyComponent);
            }
        };
        alchemyComponent.addEventListener('input', onInputChange);
        this.unregisterHandlers.push(() => alchemyComponent.removeEventListener('input', onInputChange));

        // Also update gold summary on tab changes
        if (tabContainer) {
            const tabGoldObserver = new MutationObserver(() => this._updateGoldSummary(alchemyComponent));
            tabGoldObserver.observe(tabContainer, {
                attributes: true,
                subtree: true,
                attributeFilter: ['aria-selected'],
            });
            this.unregisterHandlers.push(() => tabGoldObserver.disconnect());
        }

        // Update gold summary on inventory changes
        const onItemsUpdated = () => this._updateGoldSummary(alchemyComponent);
        dataManager.on('items_updated', onItemsUpdated);
        this.unregisterHandlers.push(() => dataManager.off('items_updated', onItemsUpdated));

        // Initial update
        this._updateGoldSummary(alchemyComponent);
    }

    _getAlchemyType() {
        const tabContainer = document.querySelector('[class*="AlchemyPanel_tabsComponentContainer"]');
        const selectedTab = tabContainer?.querySelector('[role="tab"][aria-selected="true"]');
        const tabText = selectedTab?.textContent?.trim() || '';
        const lowerTabText = tabText.toLowerCase();

        if (
            lowerTabText.includes('transmute') ||
            tabText.includes(getActionName('/actions/alchemy/transmute', 'Transmute'))
        ) {
            return 'transmute';
        }
        if (
            lowerTabText.includes('decompose') ||
            tabText.includes(getActionName('/actions/alchemy/decompose', 'Decompose'))
        ) {
            return 'decompose';
        }
        if (
            lowerTabText.includes('coinify') ||
            tabText.includes(getActionName('/actions/alchemy/coinify', 'Coinify'))
        ) {
            return 'coinify';
        }
        return null;
    }

    _getSelectedItemHrid() {
        const reqContainer = document.querySelector(
            '[class*="SkillActionDetail_itemRequirements"] [class*="Item_itemContainer"]'
        );
        if (!reqContainer) return null;

        const use = reqContainer.querySelector('svg use');
        if (!use) return null;

        const href = use.getAttribute('href');
        if (!href) return null;

        const itemId = href.split('#')[1];
        return itemId ? `/items/${itemId}` : null;
    }

    _getSelectedEnhancementLevel() {
        const badge = document.querySelector(
            '[class*="SkillActionDetail_itemRequirements"] [class*="Item_itemContainer"] [class*="Item_enhancementLevel"]'
        );
        const match = badge?.textContent.match(/\+(\d+)/);
        return match ? parseInt(match[1], 10) : 0;
    }

    _updateGoldSummary(alchemyComponent) {
        if (this._updatingGold) return;
        this._updatingGold = true;

        try {
            this._doUpdateGoldSummary(alchemyComponent);
        } finally {
            this._updatingGold = false;
        }
    }

    _doUpdateGoldSummary(alchemyComponent) {
        let summaryDiv = alchemyComponent.querySelector('.mwi-alchemy-gold-summary');

        const alchemyType = this._getAlchemyType();
        if (!alchemyType || alchemyType === 'coinify') {
            if (summaryDiv) summaryDiv.style.display = 'none';
            return;
        }

        const itemHrid = this._getSelectedItemHrid();
        if (!itemHrid) {
            if (summaryDiv) summaryDiv.style.display = 'none';
            return;
        }

        const actionHrid = `/actions/alchemy/${alchemyType}`;
        const itemDetails = dataManager.getItemDetails(itemHrid);
        if (!itemDetails) {
            if (summaryDiv) summaryDiv.style.display = 'none';
            return;
        }
        const bulkMultiplier = itemDetails.alchemyDetail?.bulkMultiplier || 1;

        const sellPrice = itemDetails.sellPrice || 0;
        const level = itemDetails.itemLevel || 1;
        const coinCost =
            (alchemyType === 'transmute' ? Math.max(50, Math.floor(sellPrice / 5)) : (10 + level) * 5) * bulkMultiplier;

        const inventory = dataManager.getInventory();
        let itemCount = 0;
        let goldBalance = 0;
        if (inventory) {
            for (const item of inventory) {
                if (item.itemLocationHrid !== '/item_locations/inventory') continue;
                if (item.itemHrid === itemHrid) itemCount += item.count || 0;
                if (item.itemHrid === '/items/coin') goldBalance += item.count || 0;
            }
        }

        const actions = dataManager.getCurrentActions();
        const activeAction = actions?.find((a) => a.actionHrid === actionHrid && a.primaryItemHash?.includes(itemHrid));

        let totalActions;
        let label = t('alchemyActionProtection.allCountLabel');

        const countInput = alchemyComponent.querySelector('[class*="maxActionCountInput"] input');
        const inputValue = countInput ? parseInt(countInput.value, 10) : NaN;

        const maxFromItems = Math.ceil(itemCount / bulkMultiplier);

        if (!isNaN(inputValue) && inputValue > 0) {
            totalActions = Math.min(inputValue, maxFromItems);
            label = formatLargeNumber(totalActions);
        } else if (activeAction?.hasMaxCount) {
            totalActions = Math.min(activeAction.maxCount - (activeAction.currentCount || 0), maxFromItems);
            label = formatLargeNumber(totalActions);
        } else {
            totalActions = maxFromItems;
        }

        const goldNeeded = totalActions * coinCost;
        const hasEnough = goldBalance >= goldNeeded;

        if (!summaryDiv) {
            summaryDiv = document.createElement('div');
            summaryDiv.className = 'mwi-alchemy-gold-summary';
            summaryDiv.style.cssText = 'font-size: 12px; padding: 4px 8px; margin-top: 4px; text-align: center;';
            const costsSection = alchemyComponent.querySelector('[class*="SkillActionDetail_alchemyCosts"]');
            if (costsSection) {
                costsSection.insertAdjacentElement('afterend', summaryDiv);
            } else {
                alchemyComponent.appendChild(summaryDiv);
            }
        }

        const color = hasEnough ? '#4caf50' : '#ff6b6b';
        const text = t('alchemyActionProtection.goldSummaryLine', {
            label,
            needed: formatLargeNumber(goldNeeded),
            balance: formatLargeNumber(goldBalance),
        });
        if (summaryDiv.textContent === text && summaryDiv.style.display === 'block') return;
        summaryDiv.style.display = 'block';
        summaryDiv.style.color = color;
        summaryDiv.textContent = text;
    }

    _getCategoryDisplayName(categoryHrid) {
        const gameData = dataManager.getInitClientData();
        const fallback = gameData?.itemCategoryDetailMap?.[categoryHrid]?.name || 'Other';
        return getItemCategoryName(categoryHrid, fallback);
    }

    _showWarning(container, message) {
        this._clearWarning(container);

        const warning = document.createElement('div');
        warning.className = 'mwi-alchemy-protection-warning';
        warning.style.cssText = `
            text-align: center;
            font-size: 12px;
            font-weight: 700;
            color: #ff6b6b;
            background: rgba(0, 0, 0, 0.85);
            padding: 6px 12px;
            border-radius: 4px;
            margin-top: 6px;
        `;
        warning.textContent = message;

        const actionBtn = container.querySelector('button.Button_success__6d6kU');
        if (actionBtn) {
            actionBtn.parentElement.insertAdjacentElement('afterend', warning);
        } else {
            container.appendChild(warning);
        }
    }

    _clearWarning(container) {
        const existing = container.querySelector('.mwi-alchemy-protection-warning');
        if (existing) existing.remove();
    }

    async openConfigPopup() {
        if (document.getElementById('mwi-alchemy-protection-popup')) {
            this._closePopup();
            return;
        }

        const popup = document.createElement('div');
        popup.id = 'mwi-alchemy-protection-popup';
        popup.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: #1e1e2e;
            border: 2px solid #555;
            border-radius: 8px;
            padding: 20px;
            z-index: 100001;
            min-width: 340px;
            max-width: 500px;
            max-height: 90vh;
            overflow-y: auto;
            color: #ccc;
            font-size: 13px;
        `;

        const header = document.createElement('div');
        header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;';
        header.innerHTML = `<h3 style="margin:0; font-size:16px; color:#eee;">${t('alchemyActionProtection.popupTitle')}</h3>`;

        const closeBtn = document.createElement('button');
        closeBtn.textContent = '\u2715';
        closeBtn.style.cssText =
            'background:#a33; color:#fff; border:none; cursor:pointer; font-size:16px; padding:2px 8px; border-radius:4px;';
        closeBtn.addEventListener('click', () => this._closePopup());
        header.appendChild(closeBtn);
        popup.appendChild(header);

        const desc = document.createElement('p');
        desc.style.cssText = 'color:#999; margin:0 0 10px 0; font-size:12px;';
        desc.textContent = t('alchemyActionProtection.popupDescription');
        popup.appendChild(desc);

        const alchemyTypes = ['coinify', 'decompose', 'transmute'];
        const categories = this._getAlchemizableCategories();

        for (const type of alchemyTypes) {
            const typeCats = categories[type];
            if (!typeCats || typeCats.length === 0) continue;

            const section = document.createElement('div');
            section.style.cssText = 'margin-bottom: 10px;';

            const typeHeader = document.createElement('div');
            typeHeader.style.cssText = 'font-weight:bold; margin-bottom:6px; text-transform:capitalize; color:#ddd;';
            typeHeader.textContent = ALCHEMY_TYPE_LABEL_KEYS[type] ? t(ALCHEMY_TYPE_LABEL_KEYS[type]) : type;
            section.appendChild(typeHeader);

            const protectedSet = this.protectedMap.get(type) || new Set();

            for (const cat of typeCats) {
                const row = document.createElement('label');
                row.style.cssText = 'display:flex; align-items:center; gap:8px; padding:2px 0; cursor:pointer;';

                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.checked = protectedSet.has(cat.hrid);
                checkbox.style.cssText = 'cursor:pointer;';
                let enhancedOnlyCheckbox = null;
                checkbox.addEventListener('change', async () => {
                    if (enhancedOnlyCheckbox) enhancedOnlyCheckbox.disabled = !checkbox.checked;
                    if (checkbox.checked) {
                        protectedSet.add(cat.hrid);
                    } else {
                        protectedSet.delete(cat.hrid);
                    }
                    this.protectedMap.set(type, protectedSet);
                    await this._saveProtection();
                });

                const label = document.createElement('span');
                label.textContent = t('alchemyActionProtection.categoryItemCountLabel', {
                    name: cat.name,
                    count: cat.count,
                });

                row.appendChild(checkbox);
                row.appendChild(label);
                section.appendChild(row);

                if (cat.enhanceable) {
                    const subRow = document.createElement('label');
                    subRow.style.cssText =
                        'display:flex; align-items:center; gap:8px; padding:2px 0 2px 22px; cursor:pointer; color:#999;';

                    enhancedOnlyCheckbox = document.createElement('input');
                    enhancedOnlyCheckbox.type = 'checkbox';
                    enhancedOnlyCheckbox.checked = this.enhancedOnlyMap.get(type)?.has(cat.hrid) || false;
                    enhancedOnlyCheckbox.disabled = !checkbox.checked;
                    enhancedOnlyCheckbox.style.cssText = 'cursor:pointer;';
                    enhancedOnlyCheckbox.addEventListener('change', async (event) => {
                        const set = this.enhancedOnlyMap.get(type) || new Set();
                        if (event.target.checked) {
                            set.add(cat.hrid);
                        } else {
                            set.delete(cat.hrid);
                        }
                        this.enhancedOnlyMap.set(type, set);
                        await this._saveEnhancedOnly();
                    });

                    const subLabel = document.createElement('span');
                    subLabel.textContent = t('alchemyActionProtection.enhancedOnlyLabel');

                    subRow.appendChild(enhancedOnlyCheckbox);
                    subRow.appendChild(subLabel);
                    section.appendChild(subRow);
                }
            }

            popup.appendChild(section);
        }

        // Click outside to close
        const backdrop = document.createElement('div');
        backdrop.style.cssText = 'position:fixed; top:0; left:0; right:0; bottom:0; z-index:100000;';
        backdrop.addEventListener('click', () => this._closePopup());
        this.popupBackdrop = backdrop;

        document.body.appendChild(backdrop);
        document.body.appendChild(popup);
    }

    _closePopup() {
        document.getElementById('mwi-alchemy-protection-popup')?.remove();
        this.popupBackdrop?.remove();
        this.popupBackdrop = null;
    }

    _getAlchemizableCategories() {
        const gameData = dataManager.getInitClientData();
        if (!gameData?.itemDetailMap) return {};

        const result = { transmute: {}, decompose: {}, coinify: {} };

        const enhanceable = new Set();

        for (const item of Object.values(gameData.itemDetailMap)) {
            if (!item.alchemyDetail || !item.categoryHrid) continue;

            const cat = item.categoryHrid;
            if (item.enhancementCosts?.length) enhanceable.add(cat);

            if (item.alchemyDetail.transmuteDropTable) {
                if (!result.transmute[cat]) result.transmute[cat] = 0;
                result.transmute[cat]++;
            }
            if (item.alchemyDetail.decomposeItems) {
                if (!result.decompose[cat]) result.decompose[cat] = 0;
                result.decompose[cat]++;
            }
            if (item.alchemyDetail.isCoinifiable) {
                if (!result.coinify[cat]) result.coinify[cat] = 0;
                result.coinify[cat]++;
            }
        }

        const format = (catMap) =>
            Object.entries(catMap)
                .map(([hrid, count]) => ({
                    hrid,
                    name: this._getCategoryDisplayName(hrid),
                    count,
                    enhanceable: enhanceable.has(hrid),
                }))
                .sort((a, b) => a.name.localeCompare(b.name));

        return {
            transmute: format(result.transmute),
            decompose: format(result.decompose),
            coinify: format(result.coinify),
        };
    }

    async _saveProtection(immediate = false) {
        const obj = {};
        for (const [type, set] of this.protectedMap) {
            obj[type] = [...set];
        }
        await storage.setJSON(getStorageKey(), obj, 'settings', immediate);
    }

    async _saveEnhancedOnly() {
        const obj = {};
        for (const [type, set] of this.enhancedOnlyMap) {
            obj[type] = [...set];
        }
        await storage.setJSON(getEnhancedOnlyStorageKey(), obj, 'settings');
    }

    disable() {
        for (const unregister of this.unregisterHandlers) {
            unregister();
        }
        this.unregisterHandlers = [];

        if (this.lockdownTimer) clearTimeout(this.lockdownTimer);
        if (this.confirmTimer) clearTimeout(this.confirmTimer);

        this.isInitialized = false;
        this.protectedMap.clear();
        this.enhancedOnlyMap.clear();

        const warning = document.querySelector('.mwi-alchemy-protection-warning');
        if (warning) warning.remove();
        this._closePopup();
        const iconRow = document.querySelector('.mwi-alchemy-icon-row');
        if (iconRow) iconRow.remove();
        const goldSummary = document.querySelector('.mwi-alchemy-gold-summary');
        if (goldSummary) goldSummary.remove();
    }
}

const alchemyActionProtection = new AlchemyActionProtection();

export default {
    name: 'Alchemy Action Protection',
    initialize: async () => {
        await alchemyActionProtection.initialize();
    },
    cleanup: () => {
        alchemyActionProtection.disable();
    },
    disable: () => {
        alchemyActionProtection.disable();
    },
};
