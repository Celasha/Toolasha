/** Read the alchemy panel's selected items and change fingerprint. Pricing lives in the market calculator. */
import dataManager from '../../core/data-manager.js';

class AlchemyProfit {
    /**
     * Get current alchemy action HRID
     * @returns {string|null} Action HRID or null
     */
    getCurrentActionHrid() {
        try {
            // DataManager mirrors native queue order, so index 0 is the action currently at
            // the front. Never scan forward for "any" Alchemy action: on the Current Action
            // tab that can select a queued Coinify/Transmute/Decompose action and apply its
            // calculator to the item that is actually running.
            const currentActions = dataManager.getCurrentActions();
            const currentAction = currentActions?.[0];
            if (!currentAction?.actionHrid?.startsWith('/actions/alchemy/')) return null;

            return currentAction.actionHrid;
        } catch (error) {
            console.error('[AlchemyProfit] Failed to get current action HRID:', error);
            return null;
        }
    }

    /** @returns {Promise<Array>} Selected inputs in panel order, including enhancement level. */
    async extractRequirements() {
        return this._panelItems('SkillActionDetail_itemRequirements', true);
    }

    /** @returns {Promise<Array>} Output item identities in panel order. */
    async extractDrops() {
        return this._panelItems('SkillActionDetail_dropTable', false);
    }

    // Both panel consumers need only item identity and the input enhancement level.
    // Resolve these independently of market data so XP is available to marketless characters.
    _panelItems(section, readLevel) {
        const items = [];
        const elements = document.querySelectorAll(`[class*="${section}"] [class*="Item_itemContainer"]`);
        for (const element of elements) {
            const id = element.querySelector('svg use')?.getAttribute('href')?.split('#')[1];
            if (!id) continue;
            const badge = readLevel && element.querySelector('[class*="Item_enhancementLevel"]');
            const level = badge && badge.textContent.match(/\+(\d+)/);
            items.push({ itemHrid: `/items/${id}`, enhancementLevel: level ? parseInt(level[1], 10) : 0 });
        }
        return items;
    }

    /**
     * Generate state fingerprint for change detection
     * @returns {string} Fingerprint string
     */
    getStateFingerprint() {
        try {
            const successRate =
                document.querySelector('[class*="SkillActionDetail_successRate"] [class*="SkillActionDetail_value"]')
                    ?.textContent || '';
            const consumables = Array.from(
                document.querySelectorAll(
                    '[class*="ActionTypeConsumableSlots_consumableSlots"] [class*="Item_itemContainer"]'
                )
            )
                .map((el) => el.querySelector('svg use')?.getAttribute('href') || 'empty')
                .join('|');

            // Get catalyst (from the catalyst input container)
            // Use Item_itemContainer to avoid the info icon's use[href]; item icons use xlink:href
            const catalystUse = document.querySelector(
                '[class*="SkillActionDetail_catalystItemInputContainer"] [class*="Item_itemContainer"] svg use'
            );
            const catalyst = catalystUse?.getAttribute('xlink:href') || catalystUse?.getAttribute('href') || 'none';

            // Get requirements (input materials)
            const requirements = Array.from(
                document.querySelectorAll('[class*="SkillActionDetail_itemRequirements"] [class*="Item_itemContainer"]')
            )
                .map((el) => {
                    const href = el.querySelector('svg use')?.getAttribute('href') || 'empty';
                    const enh = el.querySelector('[class*="Item_enhancementLevel"]')?.textContent || '0';
                    return `${href}${enh}`;
                })
                .join('|');

            // Get selected alchemy tab (Coinify/Decompose/Transmute/etc)
            const alchemyContainer = document.querySelector('[class*="AlchemyPanel_tabsComponentContainer"]');
            const selectedTab =
                alchemyContainer?.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim() || '';

            // Don't include infoText - it contains our profit display which causes update loops
            return `${selectedTab}:${successRate}:${consumables}:${catalyst}:${requirements}`;
        } catch {
            return '';
        }
    }
}

const alchemyProfit = new AlchemyProfit();

export default alchemyProfit;
