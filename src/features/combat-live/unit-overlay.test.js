// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const { settings } = vi.hoisted(() => ({ settings: { combatLive_buffIcons: true, combatLive_unitBadges: true } }));
vi.mock('../../core/config.js', () => ({
    default: {
        Z_HUD: 50,
        getSetting: (key) => settings[key],
        getSettingValue: (key, fallback) => settings[key] ?? fallback,
    },
}));
vi.mock('../../core/i18n.js', () => ({ t: (key, args) => (args ? `${key} ${args.stacks} ${args.percent}%` : key) }));
vi.mock('../../utils/game-i18n.js', () => ({ getAbilityName: (hrid, fallback) => fallback }));

const { UnitOverlay, countdownText, filterEffects, findAbilitySprite } = await import('./unit-overlay.js');

function buildBattle(players = 2, monsters = 2) {
    document.body.innerHTML = `
        <div class="BattlePanel_playersArea__x">${Array.from(
            { length: players },
            () => '<div class="CombatUnit_combatUnit__x"><div class="CombatUnit_status__x"></div></div>'
        ).join('')}</div>
        <div class="BattlePanel_monstersArea__x">${Array.from(
            { length: monsters },
            () => '<div class="CombatUnit_combatUnit__x"><div class="CombatUnit_status__x"></div></div>'
        ).join('')}</div>`;
    document.querySelectorAll('[class*="CombatUnit_status"]').forEach((el, i) => {
        el.getBoundingClientRect = () => ({
            left: 100 + i * 120,
            right: 210 + i * 120,
            top: 283,
            bottom: 301,
            width: 110,
            height: 18,
        });
    });
}

describe('countdownText', () => {
    test('whole seconds up to a minute, minutes after, nothing when open-ended', () => {
        expect(countdownText(12400)).toBe('13');
        expect(countdownText(59000)).toBe('59');
        expect(countdownText(61000)).toBe('2m');
        expect(countdownText(null)).toBe('');
        expect(countdownText(-50)).toBe('0');
    });
});

describe('filterEffects', () => {
    const list = [{ kind: 'buff' }, { kind: 'debuff' }, { kind: 'dot' }, { kind: 'status' }];

    test('all keeps everything, debuffs keeps the harmful kinds, none keeps nothing', () => {
        expect(filterEffects(list, 'all')).toHaveLength(4);
        expect(filterEffects(list, undefined)).toHaveLength(4);
        expect(filterEffects(list, 'debuffs').map((b) => b.kind)).toEqual(['debuff', 'dot', 'status']);
        expect(filterEffects(list, 'none')).toEqual([]);
    });
});

describe('findAbilitySprite', () => {
    test('reads the ability sheet from any ability icon on the page, without the icon name', () => {
        document.body.innerHTML = '<svg><use href="/static/media/abilities_sprite.abc.svg#fireball"></use></svg>';
        expect(findAbilitySprite()).toBe('/static/media/abilities_sprite.abc.svg');
        document.body.innerHTML = '';
        expect(findAbilitySprite()).toBeNull();
    });
});

describe('UnitOverlay', () => {
    let overlay;
    let deps;

    beforeEach(() => {
        vi.useFakeTimers();
        settings.combatLive_buffIcons = true;
        settings.combatLive_unitBadges = true;
        buildBattle();
        document.body.insertAdjacentHTML(
            'beforeend',
            '<svg><use href="/static/media/abilities_sprite.abc.svg#fireball"></use></svg>'
        );
        deps = {
            getBuffs: vi.fn((side, index) =>
                side === 'p' && index === 0
                    ? [
                          {
                              id: 'b1',
                              kind: 'buff',
                              abilityHrid: '/abilities/berserk',
                              remainingMs: 9500,
                              durationMs: 20000,
                          },
                      ]
                    : []
            ),
            getBadge: vi.fn((index) => ({
                text: `${index + 1}00 dps`,
                healText: index === 1 ? '5 hps' : '',
                color: '#4fc3ff',
            })),
            isActive: vi.fn(() => true),
            rosterSize: vi.fn(() => 2),
        };
        overlay = new UnitOverlay();
        overlay.initialize(deps);
    });

    afterEach(() => {
        settings.combatLive_iconSize = undefined;
        settings.combatLive_playerEffects = undefined;
        settings.combatLive_monsterEffects = undefined;
        overlay.cleanup();
        vi.useRealTimers();
        document.body.innerHTML = '';
    });

    const layer = () => document.getElementById('toolasha-combat-live-units');

    test('puts a click-through layer on the HUD level, outside the game elements', () => {
        expect(layer().parentElement).toBe(document.body);
        expect(layer().style.pointerEvents).toBe('none');
        expect(layer().style.zIndex).toBe('50');
    });

    test('a row under every unit, placed inside the unit status row', () => {
        overlay.update();

        expect(layer().children).toHaveLength(4);
        const first = layer().children[0];
        expect(first.style.left).toBe('100px');
        expect(first.style.top).toBe('283px');
        expect(first.style.width).toBe('110px');
    });

    test('a player gets a DPS badge, with HPS when they heal', () => {
        overlay.update();

        expect(layer().children[0].textContent).toContain('100 dps');
        expect(layer().children[1].textContent).toContain('200 dps · 5 hps');
        // Monsters get no badge, only its empty slot
        expect(layer().children[2].children[0].textContent).not.toContain('dps');
        expect(layer().children[2].children[0].style.visibility).toBe('hidden');
    });

    test('a buff shows as an icon with its countdown, using the game ability sheet', () => {
        overlay.update(0);

        const row = layer().children[0];
        expect(row.querySelectorAll('svg')).toHaveLength(1);
        expect(row.querySelector('use').getAttribute('href')).toBe('/static/media/abilities_sprite.abc.svg#berserk');
        expect(row.querySelector('span[title]').lastElementChild.textContent).toBe('10');
    });

    test('the icon stays while the countdown ticks and goes when the buff does', () => {
        overlay.update(0);
        const icon = layer().children[0].querySelector('span');

        deps.getBuffs.mockImplementation((side, index) =>
            side === 'p' && index === 0
                ? [{ id: 'b1', kind: 'buff', abilityHrid: '/abilities/berserk', remainingMs: 4200, durationMs: 20000 }]
                : []
        );
        overlay.update(5000);
        expect(layer().children[0].querySelector('span')).toBe(icon);
        expect(layer().children[0].textContent).toContain('5');

        deps.getBuffs.mockReturnValue([]);
        overlay.update(10000);
        expect(layer().children[0].querySelector('svg')).toBeNull();
    });

    test('an unchanged tick leaves badges, icons and countdowns untouched, and reordered effects reuse nodes', () => {
        const makeBuff = (id) => ({
            id,
            kind: 'buff',
            abilityHrid: '/abilities/' + id,
            remainingMs: 9500,
        });
        const buffs = ['a', 'b', 'c'].map(makeBuff);
        deps.getBuffs.mockReturnValue(buffs);
        overlay.update(0);
        const iconBox = layer().children[0].children[1];
        const [a, b, c] = iconBox.children;
        const observer = new MutationObserver(() => {});
        observer.observe(layer(), { childList: true, subtree: true, attributes: true });
        overlay.update(250);
        expect(observer.takeRecords()).toHaveLength(0);
        observer.disconnect();

        deps.getBuffs.mockReturnValue([buffs[2], buffs[0], makeBuff('d'), buffs[1]]);
        overlay.update(500);
        expect(iconBox.children[0]).toBe(c);
        expect(iconBox.children[1]).toBe(a);
        expect(iconBox.children[2].title).toBe('d');
        expect(iconBox.children[3]).toBe(b);
    });

    test('all units are measured before the first overlay write, sharing ancestors only for one tick', () => {
        const area = document.querySelector('.BattlePanel_playersArea__x');
        area.style.overflowY = 'auto';
        const getBox = vi.fn(() => ({ left: 0, right: 900, top: 0, bottom: 400 }));
        area.getBoundingClientRect = getBox;
        const lastAnchor = [...document.querySelectorAll('[class*="CombatUnit_status"]')].at(-1);
        const measure = lastAnchor.getBoundingClientRect;
        lastAnchor.getBoundingClientRect = vi.fn(() => {
            expect(layer().childElementCount).toBe(0);
            return measure();
        });
        overlay.update();
        expect(lastAnchor.getBoundingClientRect).toHaveBeenCalledOnce();
        expect(layer().childElementCount).toBe(4);
        expect(getBox).toHaveBeenCalledOnce();
        lastAnchor.getBoundingClientRect = measure;
        overlay.update();
        expect(getBox).toHaveBeenCalledTimes(2);
    });

    test('a status shows an emoji and, with no countdown, no number', () => {
        deps.getBuffs.mockImplementation((side, index) =>
            side === 'm' && index === 1
                ? [{ id: 's', kind: 'status', status: 'stunned', abilityHrid: '', remainingMs: null, durationMs: null }]
                : []
        );

        overlay.update();

        expect(layer().children[3].querySelector('span[title]').textContent).toBe('💫');
    });

    test('curse shows a skull with its stack count and a tooltip with the estimated damage taken', () => {
        deps.getBuffs.mockImplementation((side, index) =>
            side === 'm' && index === 0
                ? [
                      {
                          id: 'curse',
                          kind: 'debuff',
                          abilityHrid: '',
                          symbol: '☠',
                          stacks: 3,
                          value: 0.066,
                          remainingMs: 9000,
                          durationMs: 15000,
                      },
                  ]
                : []
        );

        overlay.update();

        const icon = layer().children[2].querySelector('span[title]');
        expect(icon.textContent).toBe('☠3');
        expect(icon.title).toBe('combatLive.curseTooltip 3 6.6%');
        // The skull is text, so it needs its own colour or it takes the page's dark one
        expect(icon.style.color).toBe('rgb(255, 255, 255)');
    });

    test('weaken shows its arrow with the stack count and its own tooltip', () => {
        deps.getBuffs.mockImplementation((side, index) =>
            side === 'm' && index === 0
                ? [
                      {
                          id: 'weaken',
                          kind: 'debuff',
                          abilityHrid: '',
                          symbol: '▼',
                          stacks: 2,
                          value: 0.06,
                          remainingMs: 9000,
                          durationMs: 15000,
                      },
                  ]
                : []
        );

        overlay.update();

        const icon = layer().children[2].querySelector('span[title]');
        expect(icon.textContent).toBe('▼2');
        expect(icon.title).toBe('combatLive.weakenTooltip 2 6%');
    });

    test('a side whose roster does not match the screen is left alone', () => {
        deps.rosterSize.mockImplementation((side) => (side === 'p' ? 5 : 2));

        overlay.update();

        expect(layer().children).toHaveLength(2);
        for (const row of layer().children) expect(row.firstChild.style.visibility).toBe('hidden');
    });

    test('hides when the fight has gone quiet, and when the settings are off', () => {
        deps.isActive.mockReturnValue(false);
        overlay.update();
        expect(layer().style.display).toBe('none');

        deps.isActive.mockReturnValue(true);
        settings.combatLive_buffIcons = false;
        settings.combatLive_unitBadges = false;
        overlay.update();
        expect(layer().children[0].querySelector('svg')).toBeNull();
        expect(layer().children[0].children[0].style.display).toBe('none');
    });

    test('a unit with no size on screen (the combat tab is not showing) gets no label', () => {
        overlay.update();
        expect(layer().children).toHaveLength(4);
        document.querySelectorAll('[class*="CombatUnit_status"]').forEach((el) => {
            el.getBoundingClientRect = () => ({ left: 0, top: 0, bottom: 0, width: 0, height: 0 });
        });

        overlay.update();

        expect([...layer().children].every((row) => row.style.display === 'none')).toBe(true);
    });

    describe('a unit scrolled out of view', () => {
        const scrollBox = (top, bottom) => {
            const box = document.querySelector('.BattlePanel_monstersArea__x');
            box.style.overflowY = 'auto';
            box.getBoundingClientRect = () => ({ left: 0, right: 900, top, bottom, width: 900, height: bottom - top });
        };
        const displays = () => [...layer().children].map((row) => row.style.display);

        test('gets no label, while the units still inside the scroll box keep theirs', () => {
            // Monster rows sit at y 283-301; a box that ends at 290 cuts them both off
            scrollBox(0, 290);
            overlay.update();
            expect(displays()).toEqual(['flex', 'flex', 'none', 'none']);
        });

        test('gets its label back when it scrolls into the box', () => {
            scrollBox(0, 290);
            overlay.update();
            scrollBox(0, 400);
            overlay.update();
            expect(displays()).toEqual(['flex', 'flex', 'flex', 'flex']);
        });

        test('a unit below the bottom of the page gets no label', () => {
            overlay.update();
            expect(layer().children).toHaveLength(4);
            document.querySelectorAll('[class*="CombatUnit_status"]').forEach((el) => {
                el.getBoundingClientRect = () => ({
                    left: 100,
                    right: 210,
                    top: 2000,
                    bottom: 2018,
                    width: 110,
                    height: 18,
                });
            });
            overlay.update();
            expect(displays().every((display) => display === 'none')).toBe(true);
        });

        describe('a scroll box above a pinned players area', () => {
            const wrapPlayers = (pinned) => {
                const area = document.querySelector('.BattlePanel_playersArea__x');
                const outer = document.createElement('div');
                outer.style.overflowX = 'auto';
                // Starts right of the first player's row (x 100-210), so it would cut that row off
                outer.getBoundingClientRect = () => ({ left: 150, right: 900, top: 0, bottom: 900, width: 750 });
                area.before(outer);
                outer.appendChild(area);
                if (pinned) area.style.position = 'fixed';
            };

            test('does not hide a player, because a pinned element is not clipped by the boxes it sits in', () => {
                wrapPlayers(true);
                overlay.update();
                expect(displays()).toEqual(['flex', 'flex', 'flex', 'flex']);
            });

            test('still hides the player when the area is not pinned', () => {
                wrapPlayers(false);
                overlay.update();
                expect(displays()).toEqual(['none', 'flex', 'flex', 'flex']);
            });
        });
    });

    describe('covered units', () => {
        afterEach(() => {
            delete document.elementFromPoint;
        });

        test('a row with another element drawn over it is hidden, and shown again when it clears', () => {
            const chat = document.createElement('div');
            document.body.appendChild(chat);
            document.elementFromPoint = vi.fn(() => chat);
            overlay.update();
            expect(layer().children[0].style.display).toBe('none');

            document.elementFromPoint = vi.fn(() => document.querySelector('[class*="CombatUnit_status"]'));
            overlay.update();
            expect(layer().children[0].style.display).toBe('flex');
        });
    });

    test('the badge fills the row and the icons sit underneath it', () => {
        overlay.update(0);

        const row = layer().children[0];
        expect(row.style.flexDirection).toBe('column');
        expect(row.children[0].style.width).toBe('100%');
        expect(row.children[0].style.borderRadius).toBe('0 0 3px 3px');
        expect(row.children[1].querySelector('svg')).not.toBeNull();
    });

    test("a monster keeps the badge slot so its icons sit under the card like a player's", () => {
        deps.getBuffs.mockImplementation((side, index) =>
            side === 'm' && index === 0
                ? [{ id: 'd', kind: 'debuff', abilityHrid: '/abilities/berserk', remainingMs: 5000, durationMs: 9000 }]
                : []
        );
        overlay.update(0);

        const row = layer().children[2];
        expect(row.children[0].style.display).toBe('block');
        expect(row.children[0].style.visibility).toBe('hidden');
        expect(row.children[1].querySelector('svg')).not.toBeNull();
        // A player with the badge setting off has no slot to keep
        settings.combatLive_unitBadges = false;
        overlay.update(0);
        expect(layer().children[0].children[0].style.display).toBe('none');
    });

    test('the icon size setting resizes the icons that are already there', () => {
        overlay.update(0);
        expect(layer().children[0].querySelector('span').style.width).toBe('16px');

        settings.combatLive_iconSize = 'large';
        overlay.update(0);
        expect(layer().children[0].querySelector('span').style.width).toBe('28px');
    });

    test('the effects setting of a side hides its buffs', () => {
        settings.combatLive_playerEffects = 'debuffs';
        overlay.update(0);
        expect(layer().children[0].querySelectorAll('svg')).toHaveLength(0);

        settings.combatLive_playerEffects = 'all';
        overlay.update(0);
        expect(layer().children[0].querySelectorAll('svg')).toHaveLength(1);
        deps.getBuffs.mockClear();
        settings.combatLive_playerEffects = 'none';
        overlay.update(0);
        expect(deps.getBuffs.mock.calls.map(([side]) => side)).toEqual(['m', 'm']);
        expect(layer().children[0].querySelector('svg')).toBeNull();
        settings.combatLive_playerEffects = 'all';
        overlay.update(0);
        expect(layer().children[0].querySelector('svg')).not.toBeNull();
    });

    test('cleanup removes the layer', () => {
        overlay.cleanup();
        expect(layer()).toBeNull();
    });
});
