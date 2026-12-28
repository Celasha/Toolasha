/**
 * Tests for WebSocket hook listener semantics
 */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./storage.js', () => ({ default: { getJSON: vi.fn(), setJSON: vi.fn() } }));
vi.mock('./profile-manager.js', () => ({ setCurrentProfile: vi.fn() }));

let webSocketHook;
beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    webSocketHook = (await import('./websocket.js')).default;
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

function makeFakeWebSocket(url = 'wss://api.milkywayidle.com/ws') {
    return Object.assign(new EventTarget(), { url });
}

describe('WebSocket hook — installed page interception', () => {
    let Message;
    beforeEach(() => {
        // Use an isolated prototype because install replaces the page's getter.
        Message = class extends Event {
            constructor(payload) {
                super('message');
                this.payload = payload;
            }
            get data() {
                return this.payload;
            }
        };
        vi.stubGlobal('unsafeWindow', { MessageEvent: Message, WebSocket: class extends EventTarget {} });
        webSocketHook.install();
    });

    test('native listeners remain removable and repeated registrations dispatch once', () => {
        const socket = makeFakeWebSocket();
        webSocketHook.attachSocketListeners(socket);
        const removed = vi.fn();
        const received = vi.fn((event) => event.data);
        const handler = vi.fn();
        webSocketHook.on('setting_updated', handler);
        socket.addEventListener('message', removed);
        socket.removeEventListener('message', removed);
        socket.addEventListener('message', received);
        socket.addEventListener('message', received);
        const message = '{"type":"setting_updated"}';
        socket.dispatchEvent(new Message(message));
        expect(removed).not.toHaveBeenCalled();
        expect(received).toHaveBeenCalledTimes(1);
        expect(received).toHaveReturnedWith(message);
        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler.mock.calls[0][1].socket).toBe(socket);
    });

    test('the page getter intercepts only game sockets, passing binary data through unchanged', () => {
        const unrelated = makeFakeWebSocket('wss://unrelated.example.com/ws');
        const game = makeFakeWebSocket();
        const received = [];
        const handler = vi.fn();
        webSocketHook.on('setting_updated', handler);
        for (const socket of [unrelated, game])
            socket.addEventListener('message', (event) => received.push(event.data));
        const message = '{"type":"setting_updated"}';
        unrelated.dispatchEvent(new Message(message));
        expect(handler).not.toHaveBeenCalled();
        const binary = new ArrayBuffer(4);
        game.dispatchEvent(new Message(binary));
        expect(received[1]).toBe(binary);
        expect(handler).not.toHaveBeenCalled();
        game.dispatchEvent(new Message(message));
        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler.mock.calls[0][1].socket).toBe(game);
    });
});

describe('WebSocket hook — dispatch snapshots', () => {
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
        webSocketHook.processMessage(JSON.stringify({ type: 'snapshot_dispatch', value: 2 }));
        expect(calls).toEqual(['first', 'second', 'third', 'third']);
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

    test('defers cross-domain GM writes and keeps the original raw payloads', async () => {
        vi.useFakeTimers();
        const write = vi.fn();
        vi.stubGlobal('GM_setValue', write);
        for (const type of ['init_character_data', 'init_client_data', 'new_battle']) {
            webSocketHook.processMessage(JSON.stringify({ type }));
        }
        expect(write).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(0);
        expect(write.mock.calls).toEqual([
            ['toolasha_init_character_data', '{"type":"init_character_data"}'],
            ['toolasha_init_client_data', '{"type":"init_client_data"}'],
            ['toolasha_new_battle', '{"type":"new_battle"}'],
        ]);
    });

    test('profile exports are enriched independently of the raw handler payload', async () => {
        const { default: storage } = await import('./storage.js');
        const { setCurrentProfile } = await import('./profile-manager.js');
        const write = vi.fn();
        vi.stubGlobal('GM_setValue', write);
        const message = { type: 'profile_shared', profile: { sharableCharacter: { id: 42, name: 'Test' } } };
        storage.getJSON.mockResolvedValueOnce([{ characterID: 42, characterName: 'old' }]);
        const save = vi.spyOn(webSocketHook, 'saveCombatSimData');
        const raw = vi.fn();
        webSocketHook.on('profile_shared', raw);
        webSocketHook.processMessage(JSON.stringify(message));
        await save.mock.results[0].value;
        expect(raw.mock.calls[0][0]).toEqual(message);
        const enriched = { ...message, characterID: 42, characterName: 'Test', timestamp: expect.any(Number) };
        expect(setCurrentProfile).toHaveBeenCalledWith(enriched);
        expect(storage.setJSON).toHaveBeenCalledWith('profile_list', [enriched], 'combatExport', true);
        expect(write.mock.calls[0][0]).toBe('toolasha_profile_list');
        expect(JSON.parse(write.mock.calls[0][1])).toEqual([enriched]);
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
        webSocketHook.emitSocketEvent('snapshot_open', {}, {});
        expect(calls).toEqual(['first', 'second', 'second']);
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
        webSocketHook.processMessage(second, socketA);
        webSocketHook.processMessage(second, socketB);
        expect(handler.mock.calls.map(([data]) => data.value)).toEqual([1, 2]);
        expect(handler.mock.calls[1][1].socket).toBe(socketB);
    });
});

describe('WebSocket hook — guild_updated must not be dropped by content-hash dedup', () => {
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

test.each(['action_completed', 'battle_updated', 'loot_opened', 'info'])(
    '%s deduplicates exact payloads per socket through 50ms',
    (type) => {
        const first = makeFakeWebSocket();
        const second = makeFakeWebSocket();
        const handler = vi.fn();
        const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
        webSocketHook.on(type, handler);
        const message = JSON.stringify({ type });
        webSocketHook.processMessage(message, first);
        clock.mockReturnValue(1050);
        webSocketHook.processMessage(message, first);
        expect(handler).toHaveBeenCalledTimes(1);
        webSocketHook.processMessage(message, second);
        expect(handler).toHaveBeenCalledTimes(2);
        clock.mockReturnValue(1051);
        webSocketHook.processMessage(message, first);
        expect(handler).toHaveBeenCalledTimes(3);
    }
);

describe('WebSocket hook — loot_opened dedup (OA-1)', () => {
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
});

describe('WebSocket hook — battle_updated dedup', () => {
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
});

describe('WebSocket hook — same-event double dispatch via attachSocketListeners (labyrinth Apply Skip regression)', () => {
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
    test('a second change to the same talisman still reaches handlers', () => {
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
