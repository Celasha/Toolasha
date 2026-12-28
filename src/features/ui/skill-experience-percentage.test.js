/* @vitest-environment jsdom */

import { afterEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ callback: null, unregister: vi.fn() }));

vi.mock('../../core/config.js', () => ({
    default: { isFeatureEnabled: () => true, onSettingChange: vi.fn() },
}));
vi.mock('../../core/dom-observer.js', () => ({
    default: {
        onClass: (_id, _name, callback) => {
            mocks.callback = callback;
            return mocks.unregister;
        },
    },
}));
vi.mock('../../utils/formatters.js', () => ({
    formatPercentage: (fraction, digits) => (fraction * 100).toFixed(digits) + '%',
}));

const { default: feature } = await import('./skill-experience-percentage.js');

afterEach(() => {
    feature.disable();
    mocks.unregister.mockClear();
    mocks.callback = null;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

function mountBar() {
    const row = document.createElement('div');
    row.innerHTML = '<div></div><div><div class="NavigationBar_currentExperience" style="width: 10%"></div></div>';
    document.body.appendChild(row);
    return { row, bar: row.lastChild.firstChild };
}

test('one observer handles remounts and coalesces style changes while ignoring detached bars', async () => {
    const observer = vi.fn();
    vi.stubGlobal(
        'MutationObserver',
        class extends MutationObserver {
            constructor(callback) {
                super(callback);
                observer();
            }
        }
    );
    const previous = mountBar();
    const current = mountBar();
    feature.initialize();
    expect(current.row.textContent).toBe('10.0%');
    previous.row.remove();
    const replacement = mountBar();
    mocks.callback(replacement.bar);
    mocks.callback(replacement.bar);
    const update = vi.spyOn(feature, 'updateSkillPercentage');
    previous.bar.style.width = '20%';
    current.bar.style.width = '30%';
    current.bar.style.width = '40%';
    replacement.bar.style.width = '50%';
    await Promise.resolve();
    expect(observer).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledTimes(2);
    expect(current.row.textContent).toBe('40.0%');
    expect(replacement.row.textContent).toBe('50.0%');

    feature.disable();
    current.bar.style.width = '60%';
    await Promise.resolve();
    expect(update).toHaveBeenCalledTimes(2);
    expect(mocks.unregister).toHaveBeenCalledOnce();
    expect(current.row.textContent).toBe('');
    feature.initialize();
    expect(current.row.textContent).toBe('60.0%');
});

test('rediscovering a previously detached bar catches up to its new width', async () => {
    const { row, bar } = mountBar();
    feature.initialize();
    row.remove();
    bar.style.width = '75%';
    await Promise.resolve();
    expect(row.textContent).toBe('10.0%');
    document.body.appendChild(row);
    mocks.callback(bar);
    expect(row.textContent).toBe('75.0%');
});
