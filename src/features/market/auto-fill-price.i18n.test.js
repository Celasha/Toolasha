// @vitest-environment jsdom

import { describe, it, expect, vi } from 'vitest';

vi.mock('../../utils/game-i18n.js', () => ({
    translateGameName: vi.fn((namespace, key, fallback) => {
        // Real strings pulled from the game client bundle (zh-Hans locale chunk).
        const zh = {
            priceBestBuyOffer: '价格 (最佳购买报价: <bestPrice />)',
            priceBestSellOffer: '价格 (最佳出售报价: <bestPrice />)',
        };
        return zh[key] ?? fallback;
    }),
}));

vi.mock('../../core/config.js', () => ({ default: { getSettingValue: (_key, fallback) => fallback } }));

const { default: autoFillPrice, bestOfferPrefix } = await import('./auto-fill-price.js');

describe('auto-fill-price bestOfferPrefix', () => {
    it('derives the English prefix with the placeholder stripped', () => {
        expect(bestOfferPrefix('priceBestBuyOfferEnglishOnly', 'Price (Best Buy Offer: <bestPrice/>)')).toBe(
            'price (best buy offer:'
        );
    });

    it('derives the real Chinese prefix with the placeholder stripped', () => {
        expect(bestOfferPrefix('priceBestBuyOffer', 'Price (Best Buy Offer: <bestPrice/>)')).toBe(
            '价格 (最佳购买报价:'
        );
        expect(bestOfferPrefix('priceBestSellOffer', 'Price (Best Sell Offer: <bestPrice/>)')).toBe(
            '价格 (最佳出售报价:'
        );
    });

    it('clicks a Chinese best buy offer and applies the default outbid after the game updates', () => {
        vi.useFakeTimers();
        try {
            const modal = document.createElement('div');
            modal.innerHTML =
                '<label>价格 (最佳购买报价: <span class="MarketplacePanel_bestPrice">1234</span>)</label>' +
                '<div class="MarketplacePanel_inputContainer"><div class="MarketplacePanel_priceInputs">' +
                '<div class="MarketplacePanel_buttonContainer"><button></button></div>'.repeat(3) +
                '</div></div>';
            const click = vi.fn();
            modal.addEventListener('click', (event) => click(event.target));
            autoFillPrice.handleOrderModal(modal);
            expect(click.mock.calls).toEqual([[modal.querySelector('span')]]);
            vi.advanceTimersByTime(50);
            expect(click.mock.calls[1][0]).toBe(modal.querySelectorAll('button')[2]);
        } finally {
            autoFillPrice.disable();
            vi.useRealTimers();
        }
    });
});
