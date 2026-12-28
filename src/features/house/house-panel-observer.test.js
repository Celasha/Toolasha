// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const { onClass, stopSettings, addCostColumn, disable } = vi.hoisted(() => ({
    onClass: vi.fn(() => vi.fn()),
    stopSettings: vi.fn(),
    addCostColumn: vi.fn(),
    disable: vi.fn(),
}));

vi.mock('../../core/dom-observer.js', () => ({ default: { onClass } }));
vi.mock('../../core/data-manager.js', () => ({
    default: {
        getInitClientData: () => ({ houseRoomDetailMap: { kitchen: { name: 'Kitchen' }, study: { name: 'Study' } } }),
    },
}));
vi.mock('../../utils/game-i18n.js', () => ({ getHouseRoomName: (_hrid, name) => name }));
vi.mock('./house-cost-calculator.js', () => ({ default: { initialize: vi.fn() } }));
vi.mock('./house-cost-display.js', () => ({
    default: { setupSettingListener: () => stopSettings, initialize: vi.fn(), addCostColumn, disable },
}));

import panel from './house-panel-observer.js';

function makeModal() {
    const modal = document.createElement('div');
    modal.innerHTML = '<h2 class="HousePanel_header">Kitchen</h2><div class="HousePanel_costs"></div>';
    document.body.appendChild(modal);
    return modal;
}

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
});

afterEach(() => {
    panel.cleanup();
    document.body.replaceChildren();
    vi.useRealTimers();
});

test('one watcher per modal ignores its own rows and responds to room text and native cost replacement', async () => {
    await Promise.all([panel.initialize(), panel.initialize()]);
    expect(onClass).toHaveBeenCalledOnce();
    const onModal = onClass.mock.calls[0][2];
    const modal = makeModal();
    onModal(modal);
    onModal(modal);
    await vi.advanceTimersByTimeAsync(100);
    expect(addCostColumn).toHaveBeenCalledOnce();

    const injected = modal.appendChild(document.createElement('div'));
    injected.className = 'mwi-house-to-level';
    injected.textContent = 'Cost';
    await Promise.resolve();
    expect(addCostColumn).toHaveBeenCalledOnce();
    modal.firstChild.firstChild.data = 'Study';
    await Promise.resolve();
    expect(addCostColumn).toHaveBeenCalledTimes(2);
    expect(addCostColumn).toHaveBeenLastCalledWith(modal.children[1], 'study', modal);
    modal.children[1].replaceWith(modal.children[1].cloneNode());
    await Promise.resolve();
    expect(addCostColumn).toHaveBeenCalledTimes(3);

    modal.remove();
    onModal(makeModal());
    await vi.advanceTimersByTimeAsync(100);
    document.body.appendChild(modal);
    modal.firstChild.textContent = 'Kitchen';
    await Promise.resolve();
    expect(addCostColumn).toHaveBeenCalledTimes(4);

    onModal(makeModal());
    panel.cleanup();
    await vi.advanceTimersByTimeAsync(200);
    expect(addCostColumn).toHaveBeenCalledTimes(4);
    expect(stopSettings).toHaveBeenCalledOnce();
    expect(disable).toHaveBeenCalledOnce();
});

test('cleanup while calculator initializes cannot reinstall listeners', async () => {
    const pending = panel.initialize();
    panel.cleanup();
    await pending;
    expect(onClass).not.toHaveBeenCalled();
    expect(panel.isActive).toBe(false);
});
