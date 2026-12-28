const selector = 'div.SharableProfile_overviewTab__W4dCV';

/**
 * Wait for the native overview while its profile request is still current.
 * @param {() => boolean} isCurrent
 * @returns {Promise<Element|null>}
 */
export async function waitForProfileOverview(isCurrent) {
    for (let i = 0; i < 20 && isCurrent(); i++) {
        const panel = document.querySelector(selector);
        if (panel) return panel;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return null;
}

/** Watch the overview's ancestor chain for removal, without observing unrelated game subtrees.
 * Rebind if the game replaces the overview or moves its container in the same mutation batch.
 * @param {Element} modal - The native profile modal.
 * @param {Function} onClose - Called once when this modal or its overview closes.
 * @returns {Function} Disconnect the observer early.
 */
export function watchProfileOverview(modal, onClose) {
    const ancestors = new Set();
    const observer = new MutationObserver((records) => {
        for (const record of records) {
            for (const removed of record.removedNodes) {
                if (!ancestors.has(removed)) continue;
                observer.disconnect();
                const overview = modal.isConnected && modal.querySelector(selector);
                if (overview) observeParents(overview);
                else onClose();
                return;
            }
        }
    });

    function observeParents(element) {
        ancestors.clear();
        for (let child = element; child.parentElement; child = child.parentElement) {
            ancestors.add(child);
            observer.observe(child.parentElement, { childList: true });
        }
    }

    observeParents(modal.querySelector(selector) || modal);
    return () => observer.disconnect();
}
