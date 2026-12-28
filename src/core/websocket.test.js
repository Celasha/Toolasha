/**
 * Tests for WebSocket hook listener semantics
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('./storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock('./profile-manager.js', () => ({ setCurrentProfile: vi.fn() }));

// Minimal EventTarget-backed fake WebSocket
function makeFakeWebSocket(url = 'wss://api.milkywayidle.com/ws') {
    const target = new EventTarget();
    return {
        url,
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
        dispatchEvent: target.dispatchEvent.bind(target),
    };
}

function makeMessageEvent(data) {
    return Object.assign(new Event('message'), { data });
}

describe('WebSocket hook — native listener semantics preserved', () => {
    let webSocketHook;

    beforeEach(async () => {
        vi.resetModules();
        const mod = await import('./websocket.js');
        webSocketHook = mod.default;
    });

    test('add then remove: listener does not fire after removal', () => {
        const socket = makeFakeWebSocket();
        const cb = vi.fn();

        socket.addEventListener('message', cb);
        socket.removeEventListener('message', cb);
        socket.dispatchEvent(makeMessageEvent('{}'));

        expect(cb).not.toHaveBeenCalled();
    });

    test('adding the same listener twice fires it only once', () => {
        const socket = makeFakeWebSocket();
        const cb = vi.fn();

        socket.addEventListener('message', cb);
        socket.addEventListener('message', cb);
        socket.dispatchEvent(makeMessageEvent('{}'));

        expect(cb).toHaveBeenCalledTimes(1);
    });

    test('non-MWI socket message does not reach processMessage', () => {
        const socket = makeFakeWebSocket('wss://unrelated.example.com/ws');
        const spy = vi.spyOn(webSocketHook, 'processMessage');

        socket.addEventListener('message', () => {});
        socket.dispatchEvent(makeMessageEvent('{"type":"test"}'));

        expect(spy).not.toHaveBeenCalled();
    });
});

describe('WebSocket hook — dispatch snapshots', () => {
    let webSocketHook;

    beforeEach(async () => {
        vi.resetModules();
        const mod = await import('./websocket.js');
        webSocketHook = mod.default;
    });

    test('all message handlers run when earlier handlers unregister during dispatch', () => {
        const calls = [];
        const first = () => {
            calls.push('first');
            webSocketHook.off('snapshot_dispatch', first);
        };
        const second = () => {
            calls.push('second');
            webSocketHook.off('snapshot_dispatch', second);
        };
        const third = () => calls.push('third');

        webSocketHook.on('snapshot_dispatch', first);
        webSocketHook.on('snapshot_dispatch', second);
        webSocketHook.on('snapshot_dispatch', third);
        webSocketHook.processMessage(JSON.stringify({ type: 'snapshot_dispatch', value: 1 }));

        expect(calls).toEqual(['first', 'second', 'third']);
    });

    test('late typed and wildcard subscriptions wait for the next iteration of their handler list', () => {
        const calls = [];
        const late = () => calls.push('late');
        const lateWildcard = () => calls.push('late wildcard');
        webSocketHook.on('items_updated', () => {
            calls.push('typed');
            webSocketHook.on('items_updated', late);
        });
        webSocketHook.on('*', () => {
            calls.push('wildcard');
            webSocketHook.on('*', lateWildcard);
        });

        webSocketHook.processMessage('{"type":"items_updated"}');
        expect(calls).toEqual(['typed', 'wildcard']);
        calls.length = 0;
        webSocketHook.processMessage('{"type":"items_updated"}');
        expect(calls).toEqual(['typed', 'late', 'wildcard', 'late wildcard']);
    });

    test('only exportable messages enter the combat sim storage path', () => {
        const save = vi.spyOn(webSocketHook, 'saveCombatSimData').mockResolvedValue();
        const exports = ['init_character_data', 'init_client_data', 'new_battle', 'profile_shared'];
        for (const type of ['battle_updated', 'items_updated', ...exports]) {
            webSocketHook.processMessage(JSON.stringify({ type }));
        }
        expect(save.mock.calls.map(([type]) => type)).toEqual(exports);
    });

    test('all socket lifecycle handlers run when an earlier handler unregisters', () => {
        const calls = [];
        const first = () => {
            calls.push('first');
            webSocketHook.offSocketEvent('snapshot_open', first);
        };
        const second = () => calls.push('second');

        webSocketHook.onSocketEvent('snapshot_open', first);
        webSocketHook.onSocketEvent('snapshot_open', second);
        webSocketHook.emitSocketEvent('snapshot_open', {}, {});

        expect(calls).toEqual(['first', 'second']);
    });

    test('message handlers receive the originating socket as dispatch context', () => {
        const socket = makeFakeWebSocket();
        const handler = vi.fn();
        webSocketHook.on('socket_context', handler);

        webSocketHook.processMessage(JSON.stringify({ type: 'socket_context', value: 1 }), socket);

        expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'socket_context', value: 1 }), { socket });
    });

    test('content-hash deduplication is scoped per socket', () => {
        const socketA = makeFakeWebSocket();
        const socketB = makeFakeWebSocket();
        const handler = vi.fn();
        webSocketHook.on('socket_dedup', handler);

        const prefix = 'x'.repeat(150);
        const first = JSON.stringify({ type: 'socket_dedup', prefix, value: 1 });
        const second = JSON.stringify({ type: 'socket_dedup', prefix, value: 2 });
        expect(first.substring(0, 100)).toBe(second.substring(0, 100));

        webSocketHook.processMessage(first, socketA);
        webSocketHook.processMessage(second, socketB);

        expect(handler).toHaveBeenCalledTimes(2);
        expect(handler.mock.calls[1][0].value).toBe(2);
    });
});

describe('WebSocket hook — guild_updated must not be dropped by content-hash dedup', () => {
    let webSocketHook;

    beforeEach(async () => {
        vi.resetModules();
        const mod = await import('./websocket.js');
        webSocketHook = mod.default;
    });

    // A real guild_updated payload's `id`/`name` alone fill the first 100 raw chars, so two
    // consecutive updates that differ only in `experience` (further into the object) hash
    // identically under the dedup-by-first-100-chars optimization — unless guild_updated is
    // exempted the same way leaderboard_updated/labyrinth_updated/etc. already are.
    function guildUpdatedMessage(experience) {
        const guild = {
            id: 'b6f1a2e4-8c3d-4a11-9f2b-7d5e6a8c9b10',
            name: 'The Testers Guild',
            level: 10,
            createdAt: '2024-01-01T00:00:00.000Z',
            guildType: 'standard',
            currentWeekStartAt: '2026-08-01T00:00:00.000Z',
            experience,
        };
        return JSON.stringify({ type: 'guild_updated', guild });
    }

    test('a second guild_updated with a colliding 100-char hash still reaches handlers', () => {
        const handler = vi.fn();
        webSocketHook.on('guild_updated', handler);

        webSocketHook.processMessage(guildUpdatedMessage(2000));
        webSocketHook.processMessage(guildUpdatedMessage(2500));

        expect(handler).toHaveBeenCalledTimes(2);
        expect(handler.mock.calls[1][0].guild.experience).toBe(2500);
    });
});

describe('WebSocket hook — loot_opened dedup (OA-1)', () => {
    let webSocketHook;

    beforeEach(async () => {
        vi.resetModules();
        const mod = await import('./websocket.js');
        webSocketHook = mod.default;
    });

    // A real loot_opened payload's `openedItem` alone can fill the first 100 raw chars, so two
    // genuine consecutive openings of the same container that differ only in `gainedItems`
    // (further into the object) would hash identically under the lossy first-100-char dedup.
    function lootOpenedMessage(gainedItemCount) {
        const openedItem = { itemHrid: '/items/chimerical_chest', enhancementLevel: 0, count: 1 };
        return JSON.stringify({
            type: 'loot_opened',
            openedItem,
            gainedItems: [{ itemHrid: '/items/coin', enhancementLevel: 0, count: gainedItemCount }],
            grantedBuffs: [],
        });
    }

    test('DEDUP-1: two same-socket loot_opened messages sharing the first 100 chars but differing later both dispatch', () => {
        const handler = vi.fn();
        webSocketHook.on('loot_opened', handler);
        const socket = makeFakeWebSocket();

        const first = lootOpenedMessage(100);
        const second = lootOpenedMessage(200);
        expect(first.substring(0, 100)).toBe(second.substring(0, 100));

        webSocketHook.processMessage(first, socket);
        webSocketHook.processMessage(second, socket);

        expect(handler).toHaveBeenCalledTimes(2);
        expect(handler.mock.calls[1][0].gainedItems[0].count).toBe(200);
    });

    test('DEDUP-2: an exact duplicate interception of the same physical message collapses to one dispatch', () => {
        const handler = vi.fn();
        webSocketHook.on('loot_opened', handler);
        const socket = makeFakeWebSocket();
        const message = lootOpenedMessage(100);

        webSocketHook.processMessage(message, socket);
        webSocketHook.processMessage(message, socket);

        expect(handler).toHaveBeenCalledTimes(1);
    });

    test('DEDUP-3: the same raw content on a newly accepted socket is not suppressed by an old socket’s dedup state', () => {
        const handler = vi.fn();
        webSocketHook.on('loot_opened', handler);
        const socketA = makeFakeWebSocket();
        const socketB = makeFakeWebSocket();
        const message = lootOpenedMessage(100);

        webSocketHook.processMessage(message, socketA);
        webSocketHook.processMessage(message, socketB);

        expect(handler).toHaveBeenCalledTimes(2);
    });
});

describe('WebSocket hook — battle_updated dedup', () => {
    let webSocketHook;

    beforeEach(async () => {
        vi.resetModules();
        const mod = await import('./websocket.js');
        webSocketHook = mod.default;
    });

    // Combat tracking diffs each battle_updated against the previous one, so a dropped message
    // loses damage. Two genuine ticks can share their first 100 raw characters.
    function battleUpdatedMessage(hp) {
        return JSON.stringify({
            type: 'battle_updated',
            battleId: 123456789,
            pMap: { 0: { cHP: 1000, mHP: 1000, cMP: 500, mMP: 500, atkCounter: 4, isAutoAtk: true, int: 3000000000 } },
            mMap: { 0: { cHP: hp, mHP: 300000 } },
        });
    }

    test('two ticks sharing the first 100 chars but differing later both dispatch', () => {
        const handler = vi.fn();
        webSocketHook.on('battle_updated', handler);
        const socket = makeFakeWebSocket();
        const first = battleUpdatedMessage(250000);
        const second = battleUpdatedMessage(200000);
        expect(first.substring(0, 100)).toBe(second.substring(0, 100));

        webSocketHook.processMessage(first, socket);
        webSocketHook.processMessage(second, socket);

        expect(handler).toHaveBeenCalledTimes(2);
        expect(handler.mock.calls[1][0].mMap[0].cHP).toBe(200000);
    });

    test('an exact duplicate interception of the same physical message collapses to one dispatch', () => {
        const handler = vi.fn();
        webSocketHook.on('battle_updated', handler);
        const socket = makeFakeWebSocket();
        const message = battleUpdatedMessage(250000);

        webSocketHook.processMessage(message, socket);
        webSocketHook.processMessage(message, socket);

        expect(handler).toHaveBeenCalledTimes(1);
    });

    test('each socket keeps its own 50ms window across interleaved ticks and cleanup clears all scopes', () => {
        const handler = vi.fn();
        webSocketHook.on('battle_updated', handler);
        const first = makeFakeWebSocket();
        const second = makeFakeWebSocket();
        const a = battleUpdatedMessage(200000);
        const b = battleUpdatedMessage(150000);
        const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
        try {
            webSocketHook.processMessage(a, first);
            clock.mockReturnValue(1020);
            webSocketHook.processMessage(b, first);
            webSocketHook.processMessage(a, second);
            webSocketHook.processMessage(a);
            clock.mockReturnValue(1050);
            webSocketHook.processMessage(a, first);
            expect(handler).toHaveBeenCalledTimes(4);

            clock.mockReturnValue(1051);
            webSocketHook.processMessage(a, first);
            webSocketHook.processMessage(b, first);
            webSocketHook.processMessage(a, second);
            webSocketHook.processMessage(a);
            expect(handler).toHaveBeenCalledTimes(5);

            webSocketHook.cleanup();
            webSocketHook.processMessage(a, first);
            webSocketHook.processMessage(a, second);
            webSocketHook.processMessage(a);
            expect(handler).toHaveBeenCalledTimes(8);
        } finally {
            clock.mockRestore();
        }
    });
});

describe('WebSocket hook — info notification dedup', () => {
    let webSocketHook;

    beforeEach(async () => {
        vi.resetModules();
        const mod = await import('./websocket.js');
        webSocketHook = mod.default;
    });

    // A repeated sale of the same item shares its message/count/itemHrid prefix; the field that
    // actually distinguishes two genuine events (padded here to land past the 100-char boundary)
    // must not be swallowed by the lossy first-100-char dedup.
    function soldItemMessage(uniqueSuffix) {
        return JSON.stringify({
            type: 'info',
            message: 'infoNotification.soldItem',
            variables: [
                { name: 'count', data: '1' },
                { name: 'itemHrid', data: '/items/basic_torch' },
                { name: 'padding', data: 'x'.repeat(80) },
                { name: 'unique', data: uniqueSuffix },
            ],
        });
    }

    test('two genuine consecutive info messages sharing the first 100 chars both dispatch', () => {
        const handler = vi.fn();
        webSocketHook.on('info', handler);
        const socket = makeFakeWebSocket();

        const first = soldItemMessage('a');
        const second = soldItemMessage('b');
        expect(first.substring(0, 100)).toBe(second.substring(0, 100));

        webSocketHook.processMessage(first, socket);
        webSocketHook.processMessage(second, socket);

        expect(handler).toHaveBeenCalledTimes(2);
    });

    test('an exact duplicate interception of the same physical message collapses to one dispatch', () => {
        const handler = vi.fn();
        webSocketHook.on('info', handler);
        const socket = makeFakeWebSocket();
        const message = soldItemMessage('a');

        webSocketHook.processMessage(message, socket);
        webSocketHook.processMessage(message, socket);

        expect(handler).toHaveBeenCalledTimes(1);
    });
});

describe('WebSocket hook — same-event double dispatch via attachSocketListeners (labyrinth Apply Skip regression)', () => {
    let webSocketHook;

    beforeEach(async () => {
        vi.resetModules();
        const mod = await import('./websocket.js');
        webSocketHook = mod.default;
    });

    // The real page also intercepts messages via a MessageEvent.prototype.data getter override
    // (installed by install(), not exercised in this fake-socket harness). Reading event.data
    // inside attachSocketListeners's own message listener can trigger that getter first, which
    // itself marks-and-processes the event before this listener reaches its own processMessage
    // call. Simulate that getter's side effect directly on a plain event so the listener's
    // ordering bug (or its fix) is exercised without mutating the real MessageEvent prototype.
    function messageEventWithSelfProcessingGetter(message, socket) {
        const event = new Event('message');
        Object.defineProperty(event, 'data', {
            configurable: true,
            get() {
                if (!webSocketHook.isMessageEventProcessed(event)) {
                    webSocketHook.markMessageEventProcessed(event);
                    webSocketHook.processMessage(message, socket);
                }
                return message;
            },
        });
        return event;
    }

    test('setting_updated is not dispatched twice when reading event.data itself already processed the message', () => {
        const handler = vi.fn();
        webSocketHook.on('setting_updated', handler);
        const socket = makeFakeWebSocket();
        webSocketHook.attachSocketListeners(socket);

        const message = JSON.stringify({ type: 'setting_updated', characterSetting: { labyrinthSkipMilking: 15 } });
        socket.dispatchEvent(messageEventWithSelfProcessingGetter(message, socket));

        expect(handler).toHaveBeenCalledTimes(1);
    });
});

describe('WebSocket hook — live buff-state messages must not be dropped by prefix dedup (TLA-028)', () => {
    let webSocketHook;

    beforeEach(async () => {
        vi.resetModules();
        const mod = await import('./websocket.js');
        webSocketHook = mod.default;
    });

    const cases = [
        ['house_rooms_updated', 'houseActionTypeBuffsMap'],
        ['achievement_buffs_updated', 'achievementActionTypeBuffsMap'],
        ['moo_pass_buffs_updated', 'mooPassActionTypeBuffsMap'],
        ['community_buffs_updated', 'communityActionTypeBuffsMap'],
        ['consumable_buffs_updated', 'consumableActionTypeBuffsMap'],
        ['equipment_buffs_updated', 'equipmentActionTypeBuffsMap'],
        ['personal_buffs_updated', 'personalActionTypeBuffsMap'],
        ['guild_buffs_updated', 'guildActionTypeBuffsMap'],
    ];

    function collidingMessage(type, mapField, flatBoost) {
        const actionType = '/action_types/woodcutting';
        return JSON.stringify({
            type,
            [mapField]: {
                [actionType]: [
                    {
                        typeHrid:
                            '/buff_types/this_intentionally_long_buff_type_name_keeps_the_changed_value_past_100_chars',
                        flatBoost,
                    },
                ],
            },
        });
    }

    test.each(cases)(
        '%s dispatches both genuine consecutive states even when their first 100 chars collide',
        (type, mapField) => {
            const handler = vi.fn();
            webSocketHook.on(type, handler);

            const first = collidingMessage(type, mapField, 0.1);
            const second = collidingMessage(type, mapField, 0.2);
            expect(first.substring(0, 100)).toBe(second.substring(0, 100));

            webSocketHook.processMessage(first);
            webSocketHook.processMessage(second);

            expect(handler).toHaveBeenCalledTimes(2);
            expect(handler.mock.calls[1][0][mapField]['/action_types/woodcutting'][0].flatBoost).toBe(0.2);
        }
    );
});

describe('WebSocket hook — game socket detection', () => {
    let webSocketHook;

    beforeEach(async () => {
        vi.resetModules();
        const mod = await import('./websocket.js');
        webSocketHook = mod.default;
    });

    test.each([
        'wss://api.milkywayidle.com/ws?hash=x',
        'wss://api-test.milkywayidle.com/ws?hash=x',
        'wss://api.milkywayidlecn.com/ws?hash=x',
        'wss://api-test.milkywayidlecn.com/ws?hash=x',
    ])('accepts game socket %s', (url) => {
        expect(webSocketHook.isGameSocket({ url })).toBe(true);
    });

    test.each([
        'wss://example.com/ws',
        'wss://api.milkywayidlecn.com/other',
        'wss://chat.example.com/api.milkywayidle',
    ])('rejects non-game socket %s', (url) => {
        expect(webSocketHook.isGameSocket({ url })).toBe(false);
    });
});

describe('WebSocket hook — talismans_updated must not be dropped by content-hash dedup', () => {
    test('a second change to the same talisman still reaches handlers', async () => {
        vi.resetModules();
        const { default: webSocketHook } = await import('./websocket.js');
        const handler = vi.fn();
        webSocketHook.on('talismans_updated', handler);

        // The two messages share their first 100 characters and differ only in the grade
        const message = (grade) =>
            JSON.stringify({
                type: 'talismans_updated',
                endCharacterTalismans: [
                    {
                        id: 1234567,
                        characterID: 123456,
                        talismanTypeHrid: '/talisman_types/combat',
                        modifiers: [{ hrid: '/talisman_modifiers/critical_rate', grade }],
                    },
                ],
            });

        webSocketHook.processMessage(message(1));
        webSocketHook.processMessage(message(2));

        expect(handler).toHaveBeenCalledTimes(2);
    });
});
