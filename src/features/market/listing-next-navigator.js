/**
 * Listing Next Navigator
 *
 * On a listing's order-book page opened via listing-refresh-navigator's "Refresh" session,
 * replaces the native "Refresh" button with a "Next"/"Back to My Listings" button so a user can
 * cycle through every listing without returning to the My Listings table between each one.
 * Opening a listing's page already re-fetches its order book, so the native per-item Refresh
 * button is redundant while a session is active — it's only hidden while the currently-open
 * item matches the session's current listing, and restored otherwise.
 */

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import { t } from '../../core/i18n.js';
import { navigateToMyListings } from '../../utils/marketplace-tabs.js';
import { translateGameName } from '../../utils/game-i18n.js';
import listingRefreshNavigator from './listing-refresh-navigator.js';

const CONTAINER_SEL = '[class*="MarketplacePanel_marketNavButtonContainer"]';
const CURRENT_ITEM_SEL = '[class*="MarketplacePanel_currentItem"]';
const BTN_CLASS = 'Button_button__1Fe9z Button_small__3fqC7';
const NEXT_BTN_ID = 'mwi-listing-next-btn';

class ListingNextNavigator {
    constructor() {
        this.isInitialized = false;
        this.watcher = null;
        this.unsubscribeSession = null;
        this.unsubscribeMount = null;
        this.nextBtn = null;
        this.nativeRefreshBtn = null;
    }

    initialize() {
        if (this.isInitialized) return;
        if (!config.getSetting('market_listingRefreshNavigator')) return;
        this.isInitialized = true;
        // Only an active Refresh session can own the Next button. Outside the
        // session there is no reason to observe each mutation in the game.
        this.unsubscribeSession = listingRefreshNavigator.onSessionChange((active) => {
            if (active) this._watch();
            else this._stopWatching();
        });
        if (listingRefreshNavigator.getSessionProgress()) this._watch();
    }

    _watch() {
        const mount = (container) => {
            if (!container?.isConnected) return;
            this.watcher?.();
            const panel = container.closest('[class*="MarketplacePanel_marketplacePanel"]') || container;
            const observer = new MutationObserver((records) => {
                if (!container.isConnected) {
                    // Navigation may leave the session unfinished. Keep only the
                    // shared mount callback until an order book opens again.
                    this._detachPanel();
                } else if (records.some((record) => panel.contains(record.target))) {
                    this._update();
                }
            });
            observer.observe(panel, { childList: true, subtree: true });
            // A removed subtree receives no mutation for its own removal.
            for (let parent = panel.parentElement; parent; parent = parent.parentElement) {
                observer.observe(parent, { childList: true });
            }
            this.watcher = () => observer.disconnect();
            this._update();
        };

        this.unsubscribeMount ??= domObserver.onClass(
            'ListingNextNavigator',
            'MarketplacePanel_marketNavButtonContainer',
            mount
        );
        mount(document.querySelector(CONTAINER_SEL));
    }

    /**
     * @returns {{itemHrid: string, enhancementLevel: number}|null} Item currently open in the
     *   order-book panel, read from the DOM (same approach as market-depth-cap.js).
     */
    _getCurrentItem() {
        const currentItemEl = document.querySelector(CURRENT_ITEM_SEL);
        const useElement = currentItemEl?.querySelector('use');
        const href = useElement?.href?.baseVal;
        const itemHrid = href ? '/items/' + href.split('#')[1] : null;
        if (!itemHrid) return null;

        const enhancementEl = currentItemEl.querySelector('[class*="Item_enhancementLevel"]');
        const match = enhancementEl?.textContent.match(/\+(\d+)/);
        const enhancementLevel = match ? parseInt(match[1], 10) : 0;

        return { itemHrid, enhancementLevel };
    }

    _restore() {
        if (this.nativeRefreshBtn) {
            this.nativeRefreshBtn.style.display = '';
            this.nativeRefreshBtn = null;
        }
        if (this.nextBtn) {
            this.nextBtn.remove();
        }
        this.nextBtn = null;
    }

    _update() {
        const progress = listingRefreshNavigator.getSessionProgress();
        // Runs on every DOM change, so leave before searching the page when there is no session
        const container = progress ? document.querySelector(CONTAINER_SEL) : null;

        if (!progress || !container) {
            this._restore();
            return;
        }

        const currentItem = this._getCurrentItem();
        const matches =
            currentItem &&
            currentItem.itemHrid === progress.current.itemHrid &&
            currentItem.enhancementLevel === progress.current.enhancementLevel;

        if (!matches) {
            this._restore();
            return;
        }

        if (this.nextBtn && !document.body.contains(this.nextBtn)) {
            this.nextBtn = null;
        }
        if (this.nativeRefreshBtn && !document.body.contains(this.nativeRefreshBtn)) {
            this.nativeRefreshBtn = null;
        }

        if (!this.nativeRefreshBtn) {
            // The Refresh button label is localized by the game (zh: 刷新), so match the
            // translated label too.
            const refreshLabels = new Set(['Refresh', translateGameName('marketplacePanel', 'refresh', 'Refresh')]);
            const found = Array.from(container.querySelectorAll('button')).find(
                (b) => b.id !== NEXT_BTN_ID && refreshLabels.has(b.textContent.trim())
            );
            if (found) {
                found.style.display = 'none';
                this.nativeRefreshBtn = found;
            }
        }

        const label = progress.isLast
            ? t('listingNextNavigator.backToMyListingsLabel')
            : t('listingNextNavigator.nextLabel', { index: progress.index + 1, total: progress.total });

        if (!this.nextBtn) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = NEXT_BTN_ID;
            btn.className = BTN_CLASS;
            btn.textContent = label;
            btn.addEventListener('click', () => this._handleClick());
            container.appendChild(btn);
            this.nextBtn = btn;
        }

        // textContent write is itself an observed childList mutation — writing unconditionally re-triggers _update() indefinitely.
        if (this.nextBtn.textContent !== label) {
            this.nextBtn.textContent = label;
        }
    }

    _handleClick() {
        const progress = listingRefreshNavigator.getSessionProgress();
        if (!progress) return;

        if (progress.isLast) {
            listingRefreshNavigator.endSession();
            this._restore();
            navigateToMyListings();
        } else {
            listingRefreshNavigator.advanceSession();
        }
    }

    _stopWatching() {
        this.unsubscribeMount?.();
        this.unsubscribeMount = null;
        this._detachPanel();
    }

    _detachPanel() {
        if (this.watcher) {
            this.watcher();
            this.watcher = null;
        }
        this._restore();
    }

    cleanup() {
        this.unsubscribeSession?.();
        this.unsubscribeSession = null;
        this._stopWatching();
        this.isInitialized = false;
    }
}

const listingNextNavigator = new ListingNextNavigator();
export default listingNextNavigator;
