/* @vitest-environment jsdom */

import { afterEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ game: null }));
vi.mock('../../utils/item-navigation.js', () => ({ getGameObject: () => mocks.game }));

import { openSupportGift, SUPPORT_CHARACTER_NAME } from './support-gift.js';

afterEach(() => {
    mocks.game = null;
    document.body.innerHTML = '';
    vi.useRealTimers();
});

describe('openSupportGift', () => {
    test('opens the window without a recipient and fills the name, without pressing Enter', () => {
        vi.useFakeTimers();
        const keys = vi.fn();
        mocks.game = {
            handleOpenGift: vi.fn(() => {
                setTimeout(() => {
                    document.body.innerHTML = '<div class="GiftModal_recipientInput__x"><input type="text"></div>';
                    document.querySelector('input').addEventListener('keydown', keys);
                }, 150);
            }),
        };

        expect(openSupportGift()).toBe(true);
        vi.advanceTimersByTime(500);

        expect(mocks.game.handleOpenGift).toHaveBeenCalledWith('');
        expect(document.querySelector('input').value).toBe(SUPPORT_CHARACTER_NAME);
        expect(keys).not.toHaveBeenCalled();
    });

    test('reports failure when the game function is not available', () => {
        expect(openSupportGift()).toBe(false);
    });
});
