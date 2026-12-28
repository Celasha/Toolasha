// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import autoAllButton from './auto-all-button.js';
import tooltipObserver from '../../core/tooltip-observer.js';

vi.mock('../../core/config.js', () => ({ default: { getSetting: () => true } }));
vi.mock('../../core/tooltip-observer.js', () => ({ default: { subscribe: vi.fn(), unsubscribe: vi.fn() } }));
vi.mock('../../core/data-manager.js', () => ({
    default: { getInitClientData: () => ({ itemDetailMap: { '/items/crate': { name: 'Crate', isOpenable: true } } }) },
}));
vi.mock('../../utils/game-i18n.js', () => ({
    getItemName: (_, name) => name,
    translateGameName: (_, __, name) => name,
}));

test('only the current activation clicks All when the same container reopens during the render delay', () => {
    vi.useFakeTimers();
    const menu = document.createElement('div');
    menu.innerHTML = '<span class="Item_name">Crate</span><button>All</button>';
    const click = vi.fn();
    menu.querySelector('button').addEventListener('click', click);
    document.body.append(menu);
    const open = () => {
        autoAllButton.initialize();
        tooltipObserver.subscribe.mock.lastCall[1](menu, 'opened');
    };
    try {
        open();
        vi.advanceTimersByTime(10);
        autoAllButton.cleanup();
        open();
        vi.advanceTimersByTime(40);
        expect(click).not.toHaveBeenCalled();
        vi.advanceTimersByTime(10);
        expect(click).toHaveBeenCalledTimes(1);
    } finally {
        menu.remove();
        autoAllButton.cleanup();
        vi.useRealTimers();
    }
});
