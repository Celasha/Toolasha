// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import domObserver from '../../core/dom-observer.js';
import history from './chat-history-extender.js';

vi.mock('../../core/config.js', () => ({ default: { getSetting: () => true, getSettingValue: () => 2 } }));
vi.mock('../../core/dom-observer.js', () => ({ default: { onClass: vi.fn(() => vi.fn()) } }));

function makeTab() {
    const tab = document.createElement('div');
    tab.className = 'ChatHistory_chatHistory__test';
    document.body.appendChild(tab);
    return tab;
}

function addMessage(tab, text) {
    const message = document.createElement('div');
    message.className = 'ChatMessage_chatMessage__test';
    const link = document.createElement('span');
    link.textContent = text;
    link.__reactProps$test = { goToMarketplaceHandler: vi.fn() };
    message.__reactProps$test = { onClick: vi.fn() };
    message.appendChild(link);
    tab.appendChild(message);
    return message;
}

describe('Chat History Extender', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        domObserver.onClass.mockClear();
    });

    afterEach(() => {
        history.disable();
        document.body.replaceChildren();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    test('only clones the surviving rows of a burst and keeps their root and link handlers distinct', async () => {
        const tab = makeTab();
        const first = addMessage(tab, 'a');
        history.initialize();
        const second = addMessage(tab, 'b');
        const third = addMessage(tab, 'c');
        Object.assign(second.__reactProps$test, { onMouseEnter: vi.fn(), onMouseOver: vi.fn(), onMouseOut: vi.fn() });
        await Promise.resolve();

        const clone = vi.spyOn(Element.prototype, 'cloneNode');
        for (const node of [first, second, third]) node.remove();
        await Promise.resolve();

        const buffer = tab.firstElementChild;
        expect(clone).toHaveBeenCalledTimes(2);
        expect(buffer.textContent).toBe('bc');
        buffer.firstElementChild.click();
        expect(second.__reactProps$test.onClick).toHaveBeenCalledOnce();
        expect(third.__reactProps$test.onClick).not.toHaveBeenCalled();
        buffer.firstElementChild.dispatchEvent(new MouseEvent('mouseover'));
        buffer.firstElementChild.dispatchEvent(new MouseEvent('mouseout'));
        expect(second.__reactProps$test.onMouseEnter).toHaveBeenCalledOnce();
        expect(second.__reactProps$test.onMouseOver).not.toHaveBeenCalled();
        expect(second.__reactProps$test.onMouseOut).toHaveBeenCalledOnce();
        const link = buffer.lastElementChild.firstElementChild;
        link.click();
        expect(third.firstElementChild.__reactProps$test.goToMarketplaceHandler).toHaveBeenCalledWith(
            expect.objectContaining({ currentTarget: link }),
            true
        );
    });

    test('reclaims replaced and closed tabs, including a later reattachment and disable', async () => {
        const original = makeTab();
        const row = addMessage(original, 'a');
        history.initialize();
        const attach = domObserver.onClass.mock.calls[0][2];
        const disconnect = vi.spyOn(history.tabHandlers.get(original).observer, 'disconnect');
        original.remove();
        const replacement = makeTab();
        attach(replacement);
        expect(disconnect).toHaveBeenCalledOnce();
        expect(history.tabHandlers.size).toBe(1);
        expect(original.querySelector('.mwi-history-buffer')).toBeNull();
        replacement.remove();
        vi.advanceTimersByTime(60000);
        expect(history.tabHandlers.size).toBe(0);

        document.body.appendChild(original);
        attach(original);
        row.remove();
        await Promise.resolve();
        original.querySelector('.mwi-history-buffer > div').click();
        expect(row.__reactProps$test.onClick).toHaveBeenCalledOnce();
        history.disable();
        expect(history.tabHandlers.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });
});
