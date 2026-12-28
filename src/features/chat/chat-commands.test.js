// @vitest-environment jsdom

import { expect, test, vi } from 'vitest';
import { getItemName } from '../../utils/game-i18n.js';
import chatCommands from './chat-commands.js';

vi.mock('../../core/config.js', () => ({ default: { getSetting: () => true } }));
vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInitClientData: () => ({
            itemDetailMap: Object.fromEntries(
                Array.from({ length: 100 }, (_, i) => ['/items/ore_' + i, { name: 'Ore ' + i }])
            ),
        }),
    },
}));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: () => vi.fn() } }));
vi.mock('../../utils/game-i18n.js', () => ({ getItemName: vi.fn((_hrid, name) => name) }));
vi.mock('../../utils/marketplace-tabs.js', () => ({ canOpenInMarketplace: vi.fn() }));

test('ambiguous chat commands only translate the displayed matches in the original order', async () => {
    document.body.innerHTML = '<div><div><div class="ChatHistory_chatHistory"></div></div></div>';
    const feature = await chatCommands.initialize();
    try {
        expect(feature.normalizeItemName('ore 99')).toBe('Ore_99');
        expect(feature.normalizeItemName('ore')).toBeNull();
        expect(getItemName).toHaveBeenCalledTimes(5);
        expect(document.body.textContent).toContain('Ore 0, Ore 1, Ore 2, Ore 3, Ore 4...');
    } finally {
        feature.cleanup();
        document.body.replaceChildren();
    }
});
