/* @vitest-environment jsdom */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: (key) => ['xpTracker', 'xpTracker_timeTillLevel', 'skillRemainingXP_blackBorder'].includes(key),
        COLOR_XP_RATE: '#0f0',
        COLOR_REMAINING_XP: '#fff',
    },
}));
vi.mock('../../core/data-manager.js', () => ({
    default: {
        on: vi.fn(),
        off: vi.fn(),
        characterData: { character: { id: 1 }, characterSkills: [{ skillHrid: '/skills/milking', level: 1 }] },
        getInitClientData: () => ({ levelExperienceTable: [0, 0, 1000] }),
    },
}));
vi.mock('../../core/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: vi.fn(() => vi.fn()) } }));
vi.mock('../../core/websocket.js', () => ({ default: { on: vi.fn(), off: vi.fn() } }));
vi.mock('../../core/i18n.js', () => ({ t: (_key, { value }) => `${value} XP left` }));
vi.mock('../../utils/formatters.js', () => ({ formatKMB: String, formatLargeNumber: String }));
vi.mock('../../utils/game-lookups.js', () => ({
    getSkillHridFromIconHref: (href) => href && '/skills/' + href.split('#')[1],
}));

import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import storage from '../../core/storage.js';
import webSocketHook from '../../core/websocket.js';
import remainingXP from './remaining-xp.js';
import { XPTracker } from './xp-tracker.js';

const now = 8_000_000;
let tracker;
let bar;
beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    document.body.innerHTML = `
        <div class="NavigationBar_navigationBar__x">
            <div class="NavigationBar_navigationLink__x">
                <div class="NavigationBar_nav__x">
                    <svg><use href="skills_sprite.svg#milking"></use></svg>
                    <div><div class="NavigationBar_currentExperience__x" style="width: 25%"></div></div>
                </div>
            </div>
        </div>`;
    bar = document.querySelector('.NavigationBar_currentExperience__x');
    tracker = new XPTracker();
    tracker.xpHistory.milking = [
        { t: now - 600001, xp: 1 },
        { t: now - 600000, xp: 20 },
        { t: now, xp: 120 },
    ];
});
afterEach(() => {
    remainingXP.disable();
    tracker.disable();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
});

test('the rate and XP left survive independent updates and unmount in either order', async () => {
    tracker._updateNavBars();
    const rate = document.querySelector('.mwi-xp-rate');
    expect(rate.textContent).toBe('600 xp/h');
    remainingXP.initialize();
    const row = document.querySelector('.mwi-remaining-xp');
    const left = row.querySelector('.mwi-xp-left');
    expect(left.textContent).toBe('750 XP left');
    expect(row.lastChild).toBe(rate);

    const mutations = new MutationObserver(() => {});
    mutations.observe(row, { attributes: true, childList: true, characterData: true, subtree: true });
    tracker._updateNavBars();
    remainingXP.updateSingleSkillBar(bar);
    expect(mutations.takeRecords()).toHaveLength(0);
    mutations.disconnect();

    const refresh = vi.spyOn(remainingXP, 'updateSingleSkillBar');
    bar.style.width = '40%';
    bar.style.width = '50%';
    await Promise.resolve();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(left.textContent).toBe('500 XP left');
    expect(row.lastChild).toBe(rate);

    remainingXP.disable();
    expect(row.textContent).toBe('600 xp/h');
    remainingXP.initialize();
    tracker.disable();
    expect(row.textContent).toBe('500 XP left');
    remainingXP.disable();
    expect(row.isConnected).toBe(false);
});

test('expired windows and missing XP clear only the relevant label', async () => {
    remainingXP.initialize();
    tracker._updateNavBars();
    Date.now.mockReturnValue(now + 1);
    tracker._updateNavBars();
    expect(document.querySelector('.mwi-xp-rate')).toBeNull();
    expect(document.querySelector('.mwi-remaining-xp').textContent).toBe('750 XP left');
    bar.style.width = '';
    await Promise.resolve();
    expect(document.querySelector('.mwi-remaining-xp')).toBeNull();
});

test('a pending history read cannot resurrect a disabled tracker or register duplicate handlers', async () => {
    let resolve;
    storage.get.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const init = tracker.initialize();
    await tracker.initialize();
    tracker.disable();
    resolve({});
    await init;
    for (const source of [dataManager, webSocketHook]) {
        expect(source.on).toHaveBeenCalledTimes(2);
        expect(source.off).toHaveBeenCalledTimes(2);
        for (const [event, handler] of source.on.mock.calls) {
            expect(source.off).toHaveBeenCalledWith(event, handler);
        }
    }
    expect(domObserver.onClass).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
});

test('a skill update during a character switch joins the loaded history in a single write', async () => {
    let resolve;
    storage.get.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const skill = { skillHrid: '/skills/milking', experience: 30 };
    const init = tracker._onCharacterInit({
        character: { id: 2 },
        currentTimestamp: now - 60000,
        characterSkills: [skill],
    });
    skill.experience = 40;
    tracker._onActionCompleted({ endCharacterSkills: [{ skillHrid: '/skills/milking', experience: 40 }] });
    expect(storage.set).not.toHaveBeenCalled();
    resolve({ milking: [{ t: now - 1200000, xp: 10 }] });
    await init;
    expect(storage.set).toHaveBeenCalledTimes(1);
    expect(storage.set).toHaveBeenCalledWith(
        'xpHistory_2',
        {
            milking: [
                { t: now - 1200000, xp: 10 },
                { t: now - 60000, xp: 30 },
                { t: now, xp: 40 },
            ],
        },
        'xpHistory'
    );
});

test('deferred callbacks captured before teardown cannot reactivate old trackers', async () => {
    storage.get.mockResolvedValueOnce({});
    await tracker.initialize();
    remainingXP.initialize();
    const callbacks = [...dataManager.on.mock.calls];
    tracker.disable();
    remainingXP.disable();
    storage.get.mockResolvedValueOnce({});
    await tracker.initialize();
    remainingXP.initialize();
    const refresh = vi.spyOn(remainingXP, 'updateSingleSkillBar');
    storage.get.mockClear();
    storage.set.mockClear();
    const action = { endCharacterSkills: [{ skillHrid: '/skills/milking', experience: 50 }] };
    for (const [event, callback] of callbacks) {
        await callback(event === 'action_completed' ? action : dataManager.characterData);
    }
    expect(storage.get).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(tracker.characterId).toBe(1);
});
