/**
 * Auto-Fill Market Price
 * Automatically fills marketplace order forms with optimal competitive pricing
 */

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';
import { translateGameName } from '../../utils/game-i18n.js';

// The real game i18n keys for these labels are templated strings with an embedded
// <bestPrice/> component placeholder, e.g. "Price (Best Buy Offer: <bestPrice/>)".
// Plain i18next t() returns that placeholder as literal text, so strip everything
// from the placeholder onward to get a stable, locale-correct prefix to match against.
export function bestOfferPrefix(key, englishTemplate) {
    const template = translateGameName('marketplacePanel', key, englishTemplate);
    const placeholderIndex = template.indexOf('<bestPrice');
    const prefix = placeholderIndex >= 0 ? template.slice(0, placeholderIndex) : template;
    return prefix.trim().toLowerCase();
}

class AutoFillPrice {
    constructor() {
        this.isActive = false;
        this.unregisterHandlers = [];
        this.processedModals = new WeakSet(); // Track processed modals to prevent duplicates
        this.isInitialized = false;
        this.timerRegistry = createTimerRegistry();
    }

    /**
     * Initialize auto-fill price feature
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        if (!config.getSetting('fillMarketOrderPrice')) {
            return;
        }

        this.isInitialized = true;

        this.registerDOMObservers();

        this.isActive = true;
    }

    /**
     * Register DOM observers for order modals
     */
    registerDOMObservers() {
        const unregister = domObserver.onClass('auto-fill-price', 'Modal_modalContainer', (modal) => {
            // Check if this is a marketplace order modal (not instant buy/sell)
            const header = modal.querySelector('div[class*="MarketplacePanel_header"]');
            if (!header) return;

            const headerText = header.textContent.trim();

            // Skip instant buy/sell modals (contain "Now" in title).
            // The game localizes the "Buy Now"/"Sell Now" titles, so match the
            // translated " Now" suffix as well.
            const buyNowTranslated = translateGameName('marketplacePanel', 'buyNow', 'Buy Now');
            const sellNowTranslated = translateGameName('marketplacePanel', 'sellNow', 'Sell Now');
            if (
                headerText.includes(' Now') ||
                (buyNowTranslated && headerText.includes(buyNowTranslated)) ||
                (sellNowTranslated && headerText.includes(sellNowTranslated))
            ) {
                return;
            }

            this.handleOrderModal(modal);
        });

        this.unregisterHandlers.push(unregister);
    }

    /**
     * Handle new order modal
     * @param {HTMLElement} modal - Modal container element
     */
    handleOrderModal(modal) {
        // Prevent duplicate processing (dom-observer can fire multiple times for same modal)
        if (this.processedModals.has(modal)) {
            return;
        }
        this.processedModals.add(modal);

        const bestPriceLabel = modal.querySelector('span[class*="MarketplacePanel_bestPrice"]');
        if (!bestPriceLabel) {
            return;
        }

        // Determine if this is a buy or sell order.
        // The game renders "Price (Best Buy Offer: ...)" / "Price (Best Sell Offer: ...)" in
        // its locale, so match both the English prefix and the game-translated prefix.
        const labelParent = bestPriceLabel.parentElement;
        const labelText = labelParent.textContent.toLowerCase();

        const bestBuyPrefix = bestOfferPrefix('priceBestBuyOffer', 'Price (Best Buy Offer: <bestPrice/>)');
        const bestSellPrefix = bestOfferPrefix('priceBestSellOffer', 'Price (Best Sell Offer: <bestPrice/>)');

        const isBuyOrder = labelText.includes('best buy') || (bestBuyPrefix && labelText.includes(bestBuyPrefix));
        const isSellOrder = labelText.includes('best sell') || (bestSellPrefix && labelText.includes(bestSellPrefix));

        if (!isBuyOrder && !isSellOrder) {
            return;
        }

        bestPriceLabel.click();

        // Let the game populate the price before applying this side's configured adjustment.
        const adjustTimeout = setTimeout(() => {
            this.adjustPrice(modal, isBuyOrder, isSellOrder);
        }, 50);
        this.timerRegistry.registerTimeout(adjustTimeout);
    }

    /**
     * Adjust the price to be optimally competitive
     * @param {HTMLElement} modal - Modal container element
     * @param {boolean} isBuyOrder - True if buy order
     * @param {boolean} isSellOrder - True if sell order
     */
    adjustPrice(modal, isBuyOrder, isSellOrder) {
        const inputContainer = modal.querySelector(
            'div[class*="MarketplacePanel_inputContainer"] div[class*="MarketplacePanel_priceInputs"]'
        );
        if (!inputContainer) {
            return;
        }

        const buttonContainers = inputContainer.querySelectorAll('div[class*="MarketplacePanel_buttonContainer"]');

        if (buttonContainers.length < 3) {
            return;
        }

        let strategy;
        if (isBuyOrder) strategy = config.getSettingValue('market_autoFillBuyStrategy', 'outbid');
        else if (isSellOrder) strategy = config.getSettingValue('market_autoFillSellStrategy', 'match');
        else return;

        // Match leaves the best offer untouched. Only buy orders can outbid.
        if (strategy === 'undercut') buttonContainers[1].querySelector('div button')?.click();
        else if (isBuyOrder && strategy === 'outbid') buttonContainers[2].querySelector('div button')?.click();
    }

    /**
     * Cleanup on disable
     */
    disable() {
        this.unregisterHandlers.forEach((unregister) => unregister());
        this.unregisterHandlers = [];
        this.timerRegistry.clearAll();
        this.isActive = false;
        this.isInitialized = false;
    }
}

const autoFillPrice = new AutoFillPrice();

export default autoFillPrice;
