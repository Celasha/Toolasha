// @vitest-environment jsdom

import { afterEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ setJSON: vi.fn(), set: vi.fn(), panel: null, price: vi.fn(() => ({ ask: 5 })) }));
vi.mock('../../core/config.js', () => ({
    default: {
        onSettingChange: vi.fn(),
        getSetting: (key) => ['collectionFilters', 'collectionFavorites', 'collectionFavoritesSection'].includes(key),
    },
}));
vi.mock('../../core/data-manager.js', () => ({
    default: { getCurrentCharacterId: vi.fn(() => 1), on: vi.fn(), off: vi.fn() },
}));
vi.mock('../../core/dom-observer.js', () => ({
    default: {
        onClass: (_id, _className, callback) => {
            mocks.panel = callback;
            return vi.fn();
        },
    },
}));
vi.mock('../../core/i18n.js', () => ({ t: (key) => key }));
vi.mock('../../core/storage.js', () => ({
    default: {
        getJSON: (key, _store, fallback) => {
            if (key === 'flags:1') return { __sortMode: 'gold-cost' };
            if (key === 'favorites:1') return { milk: true };
            return fallback;
        },
        get: () => null,
        setJSON: mocks.setJSON,
        set: mocks.set,
    },
}));
vi.mock('../../api/marketplace.js', () => ({ default: { getPrice: mocks.price } }));
vi.mock('../../utils/efficiency.js', () => ({ getActionEfficiencyContext: vi.fn() }));
vi.mock('../../utils/formatters.js', () => ({ formatRelativeTime: vi.fn(), formatFixed: vi.fn() }));
vi.mock('../../utils/number-parser.js', () => ({ normalizeGameNumbers: (text) => text }));

const { default: dataManager } = await import('../../core/data-manager.js');
const { default: filters } = await import('./collection-filters.js');

async function mount() {
    document.body.innerHTML = `
        <div class="AchievementsPanel_collections__qA6CY">
            <div class="AchievementsPanel_controls__3bGFT">
                <div class="AchievementsPanel_checkboxControl__3e6CJ"></div>
                <button class="AchievementsPanel_refreshButton__3RYCh"></button>
            </div>
            <div class="AchievementsPanel_categories__34hno">
                <div class="Collection_collectionContainer__3ZlUO"><svg><use href="#milk"></use></svg></div>
                <div class="Collection_collectionContainer__3ZlUO">
                    <svg><use href="#cheese"></use></svg><span class="Collection_count__test">5</span>
                </div>
            </div>
        </div>`;
    await filters.initialize();
    const controls = document.querySelector('.AchievementsPanel_controls__3bGFT');
    mocks.panel(controls);
    vi.clearAllMocks();
    return { controls, categories: document.querySelector('.AchievementsPanel_categories__34hno') };
}

afterEach(() => {
    filters.disable();
    document.body.replaceChildren();
    vi.useRealTimers();
});

test('filter toggles update visibility and persist the flag without rescanning or sorting the collection', async () => {
    const { controls, categories } = await mount();
    const checkbox = controls.querySelector('.cf-c1-9');
    const favorites = document.querySelector('.toolasha-cf-favorites-section');
    expect(favorites.querySelector('use').getAttribute('href')).toBe('#milk');
    expect(categories.querySelector('.cf-c1-9')).not.toBeNull();
    expect(categories.classList.contains('show-cf-c1-9')).toBe(true);
    checkbox.click();

    expect(categories.classList.contains('show-cf-c1-9')).toBe(false);
    expect(checkbox.querySelector('[data-testid="CheckBoxOutlineBlankIcon"]')).not.toBeNull();
    expect(mocks.setJSON).toHaveBeenCalledWith('flags:1', expect.objectContaining({ 'cf-c1-9': false }), 'collections');
    checkbox.click();
    expect(categories.classList.contains('show-cf-c1-9')).toBe(true);
    expect(checkbox.querySelector('.Mui-checked [data-testid="CheckBoxIcon"]')).not.toBeNull();
    expect(mocks.price).not.toHaveBeenCalled();
    expect(mocks.setJSON).toHaveBeenCalledTimes(2);
    expect(mocks.set).not.toHaveBeenCalled();
    expect(document.querySelector('.toolasha-cf-favorites-section')).toBe(favorites);
});

test('a character with no saved sort does not inherit the previous character’s mode', async () => {
    await mount();
    expect(filters.sortMode).toBe('gold-cost');
    dataManager.getCurrentCharacterId.mockReturnValue(2);
    try {
        await filters.characterInitializedHandler();
        expect(filters.sortMode).toBe('default');
    } finally {
        dataManager.getCurrentCharacterId.mockReturnValue(1);
    }
    await filters.characterInitializedHandler();
    expect(filters.sortMode).toBe('gold-cost');
});

test('disable preserves native categories and favorites and stops pending and future refresh clicks', async () => {
    vi.useFakeTimers();
    const { controls, categories } = await mount();
    const refresh = controls.querySelector('button');
    // Make the second tile adjacent to the first favorite and move it to the same section.
    categories.querySelector('.toolasha-cf.star').click();
    expect(document.querySelectorAll('.toolasha-cf-favorites-section use')).toHaveLength(2);
    vi.clearAllMocks();
    refresh.click();
    filters.disable();
    refresh.click();
    vi.runAllTimers();

    expect(categories.isConnected).toBe(true);
    expect([...categories.querySelectorAll('use')].map((icon) => icon.getAttribute('href'))).toEqual([
        '#milk',
        '#cheese',
    ]);
    expect(document.querySelector('.toolasha-cf')).toBeNull();
    expect(document.querySelector('.toolasha-cf-favorites-section')).toBeNull();
    expect(mocks.price).not.toHaveBeenCalled();
    expect(mocks.setJSON).not.toHaveBeenCalled();
});

test('an in-place count refresh invalidates the cached classification for the next toggle', async () => {
    const { controls, categories } = await mount();
    const count = categories.querySelector('.Collection_count__test');
    expect(count.parentElement.classList.contains('cf-c1-9')).toBe(true);
    count.textContent = '11';
    await Promise.resolve();
    expect(mocks.set).not.toHaveBeenCalled();
    controls.querySelector('.cf-c1-9').click();
    expect(count.parentElement.classList.contains('cf-c1-9')).toBe(false);
    expect(filters.collections.cheese).toBe(11);
});
