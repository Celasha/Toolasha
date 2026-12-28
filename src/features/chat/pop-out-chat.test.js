// @vitest-environment jsdom

import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import dataManager from '../../core/data-manager.js';
import popOutChat from './pop-out-chat.js';

vi.mock('../../core/config.js', () => ({
    default: { getSetting: () => true, getSettingValue: (_key, fallback) => fallback },
}));
vi.mock('../../core/data-manager.js', () => ({ default: { getItemDetails: vi.fn() } }));
vi.mock('../../core/websocket.js', () => ({ default: { on: vi.fn(), off: vi.fn() } }));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: () => vi.fn() } }));
vi.mock('../../core/i18n.js', () => ({ t: (key) => key }));
vi.mock('../../utils/game-lookups.js', () => ({ getChatChannelHridFromName: vi.fn() }));
vi.mock('./chat-block-list.js', () => ({ chatBlockList: { isBlocked: (name) => name === 'Blocked' } }));

class FakeChannel {
    postMessage = vi.fn();
    close = vi.fn();
}

const general = '/chat_channel_types/general';
const trade = '/chat_channel_types/trade';

describe('Pop-out chat', () => {
    let feature;

    beforeEach(async () => {
        vi.useFakeTimers();
        vi.stubGlobal('BroadcastChannel', FakeChannel);
        feature = await popOutChat.initialize();
    });

    afterEach(() => {
        feature.disable();
        document.body.replaceChildren();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    test('drops blocked messages before link resolution and still buffers system messages', () => {
        const message = {
            chan: general,
            sName: 'Blocked',
            linksMetadata: JSON.stringify([{ linkType: '/chat_link_types/item', itemHrid: '/items/test' }]),
        };
        feature._onChatMessage({ message });
        expect(dataManager.getItemDetails).not.toHaveBeenCalled();
        expect(feature.messageBuffer.size).toBe(0);
        expect(feature.relayChannel.postMessage).not.toHaveBeenCalled();

        feature._onChatMessage({ message: { ...message, isSystemMessage: true } });
        expect(feature.messageBuffer.get(general)).toHaveLength(1);
        expect(feature.relayChannel.postMessage).toHaveBeenCalledOnce();
    });

    test('only in-flight send timers remain registered and teardown cancels pending sends', () => {
        document.body.innerHTML = `<div class="GamePage_chatPanel">
            <button role="tab">General</button><div class="Chat_chatInputContainer"><input></div>
        </div>`;
        const enter = vi.fn();
        document.querySelector('input').addEventListener('keydown', enter);
        feature._executeSend(general, 'first');
        vi.advanceTimersByTime(100);
        expect(enter).toHaveBeenCalledOnce();
        expect(feature.pendingSendTimers.size).toBe(0);
        feature._executeSend(general, 'second');
        vi.advanceTimersByTime(80);
        expect(feature.pendingSendTimers.size).toBe(1);
        feature.disable();
        vi.advanceTimersByTime(100);
        expect(enter).toHaveBeenCalledOnce();
        expect(feature.pendingSendTimers.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    test('the generated pop-out measures a full pane only once per channel change or filter', () => {
        let relay;
        const popout = new JSDOM(feature._buildPopoutHTML(), {
            runScripts: 'dangerously',
            beforeParse(win) {
                win.BroadcastChannel = class extends FakeChannel {
                    constructor(name) {
                        super();
                        if (name === 'mwi-chat-relay') relay = this;
                    }
                };
            },
        });
        try {
            const win = popout.window;
            const send = (data) => relay.onmessage({ data });
            const messages = Array.from({ length: 500 }, (_, i) => ({
                channel: trade,
                sName: 'Sender',
                m: 'item ' + i,
                t: i === 1 ? 'invalid' : '2026-01-01T00:00:00Z',
                renderedLinks: i % 2 ? ['[Buy]'] : [],
            }));
            send({
                type: 'init',
                channels: [
                    { hrid: general, name: 'General' },
                    { hrid: trade, name: 'Trade' },
                ],
                messageBuffer: { [general]: [{ sName: 'Sender', m: 'First history' }], [trade]: messages },
            });
            const list = win.document.querySelector('.pane-messages');
            expect(list.textContent).toContain('First history');
            const height = vi.fn(() => 900);
            Object.defineProperty(list, 'scrollHeight', { get: height });
            const select = win.document.querySelector('.pane-channel-select');
            select.value = trade;
            select.dispatchEvent(new win.Event('change'));
            expect(list.children).toHaveLength(500);
            expect(list.firstElementChild.textContent).toContain('item 0');
            expect(list.lastElementChild.textContent).toContain('item 499');
            expect(height).toHaveBeenCalledOnce();
            expect(list.scrollTop).toBe(900);
            list.scrollTop = 20;
            send({ ...messages[0], type: 'chat_message', m: 'latest' });
            expect(list.children).toHaveLength(500);
            expect(list.firstElementChild.textContent).toContain('item 1');
            expect(list.scrollTop).toBe(20);
            height.mockClear();
            const filter = win.document.querySelector('.pane-filter-preset');
            filter.value = 'buy_only';
            filter.dispatchEvent(new win.Event('change'));
            expect(list.children).toHaveLength(250);
            expect(height).toHaveBeenCalledOnce();
        } finally {
            popout.window.close();
        }
    });
});
