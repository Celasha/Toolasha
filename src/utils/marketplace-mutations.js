/**
 * Track the marketplace roots seen by one observer. Check mutations against the
 * current roots, including hidden duplicates and visibility changes on ancestors.
 * Only discovery/removal of a panel needs a new document-wide query.
 */
const PANEL_CLASS = 'MarketplacePanel_marketplacePanel';
export const MARKETPLACE_PANEL_SELECTOR = `[class*="${PANEL_CLASS}"]`;
/**
 * Return true only when an element and all element ancestors are actually visible.
 * @param {HTMLElement} element
 * @returns {boolean}
 */
export function isElementActuallyVisible(element) {
    if (!element || element.nodeType !== 1 || !element.isConnected) return false;

    for (let current = element; current; current = current.parentElement) {
        if (current.hidden || current.getAttribute('aria-hidden') === 'true') return false;
        const style = window.getComputedStyle(current);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
    }

    return true;
}

function isPanel(node) {
    return node.getAttribute('class')?.includes(PANEL_CLASS) ?? false;
}

/**
 * Create a filter for a body observer watching child lists and class/visibility
 * attributes. Deliver every batch to this filter, even during a debounce window.
 * @returns {(records: MutationRecord[]) => boolean}
 */
export function createMarketplaceMutationFilter() {
    const readPanels = () => Array.from(document.querySelectorAll(MARKETPLACE_PANEL_SELECTOR));
    let panels = readPanels();
    const rescan = () => {
        panels = readPanels();
        return true;
    };

    return (records) => {
        let relevant = false;
        for (const record of records) {
            const target = record.target;
            if (record.type === 'attributes') {
                // React can give an existing shell the marketplace class without adding a node.
                if (record.attributeName === 'class' && isPanel(target) !== panels.includes(target)) {
                    return rescan();
                }
            } else {
                if (record.removedNodes.length && panels.some((panel) => !panel.isConnected)) return rescan();
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (isPanel(node) || (node.childElementCount && node.querySelector(MARKETPLACE_PANEL_SELECTOR))) {
                        return rescan();
                    }
                }
            }

            if (!relevant) {
                for (const panel of panels) {
                    if (panel.contains(target) || (record.type === 'attributes' && target.contains(panel))) {
                        relevant = true;
                        break;
                    }
                }
            }
        }
        return relevant;
    };
}
