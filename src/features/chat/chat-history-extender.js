/**
 * Chat History Extender
 * Preserves chat messages that the game evicts from the live buffer,
 * keeping them visible in a history section above the live messages.
 * Based on the original script by SilkyPanda.
 */

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import { addStyles, removeStyles } from '../../utils/dom.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';

const EVENTS_OF_INTEREST = [
    'onClick',
    'onContextMenu',
    'onDoubleClick',
    'onMouseEnter',
    'onMouseLeave',
    'onMouseOver',
    'onMouseOut',
    'onMouseDown',
    'onMouseUp',
];

const STYLE_ID = 'mwi-chat-history-extender-css';
const CSS = `
    .mwi-history-buffer {
        display: flex;
        flex-direction: column;
        width: 100%;
        background-color: rgba(0, 0, 0, 0.45);
        border-bottom: 2px dashed #555;
        margin-bottom: 5px;
    }
    .mwi-history-buffer > div { opacity: 0.9; position: relative; }
    .mwi-history-buffer > div:hover { opacity: 1; background-color: rgba(255, 255, 255, 0.05); }
    .mwi-interactive { cursor: pointer; }
`;

/**
 * Read React props off a DOM node via the __reactProps$ key.
 * @param {Element} domNode
 * @returns {object|null}
 */
function getReactProps(domNode) {
    if (!domNode) return null;
    const key = Object.keys(domNode).find((k) => k.startsWith('__reactProps'));
    return key ? domNode[key] : null;
}

/**
 * Manages the history buffer for a single chat tab container.
 */
class ChatTabHandler {
    /**
     * @param {Element} containerEl - The ChatHistory_chatHistory element
     * @param {() => number} getMaxHistory - Returns current max history setting
     */
    constructor(containerEl, getMaxHistory) {
        this.container = containerEl;
        // Row-local indices survive cloneNode. Dropping the last live/buffered row releases
        // its callbacks, including React closures, without walking evicted subtrees.
        this.interactions = new WeakMap();
        this.getMaxHistory = getMaxHistory;

        this.bufferEl = document.createElement('div');
        this.bufferEl.className = 'mwi-history-buffer';
        this.container.insertBefore(this.bufferEl, this.container.firstChild);

        const events = ['click', 'contextmenu', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mouseout'];
        events.forEach((evt) => this.bufferEl.addEventListener(evt, this._handleEmulatedEvent.bind(this), true));

        this.observer = new MutationObserver(this._onMutation.bind(this));
        this.observer.observe(this.container, { childList: true });
    }

    /**
     * Hydrate a live message node by caching its React event handlers before the game removes it.
     * @param {Element} messageNode
     */
    hydrateMessage(messageNode) {
        if (this.interactions.has(messageNode)) return;

        const interactions = [];
        const rehydrating = messageNode.dataset.mwiHydrated;
        [messageNode, ...messageNode.querySelectorAll('*')].forEach((el) => {
            if (rehydrating && el.hasAttribute('data-mwi-uid')) {
                el.removeAttribute('data-mwi-uid');
                el.classList.remove('mwi-interactive');
            }
            const props = getReactProps(el);
            if (!props) return;

            const handlers = {};
            let hasHandler = false;

            EVENTS_OF_INTEREST.forEach((evtName) => {
                if (typeof props[evtName] === 'function') {
                    handlers[evtName] = props[evtName];
                    hasHandler = true;
                }
            });

            if (typeof props.goToMarketplaceHandler === 'function') {
                handlers.onClick = (e) => props.goToMarketplaceHandler(e, true);
                hasHandler = true;
            }

            if (hasHandler) {
                el.dataset.mwiUid = String(interactions.length);
                el.classList.add('mwi-interactive');
                interactions.push(handlers);
            }
        });

        this.interactions.set(messageNode, interactions);
        messageNode.dataset.mwiHydrated = 'true';
    }

    /**
     * Re-emit a React synthetic event for history buffer interactions.
     * @param {Event} e
     */
    _handleEmulatedEvent(e) {
        const targetEl = e.target.closest('[data-mwi-uid]');
        if (!targetEl) return;

        const row = targetEl.closest('[data-mwi-hydrated]');
        const handlers = this.interactions.get(row)?.[targetEl.dataset.mwiUid];
        if (!handlers) return;

        const eventMap = {
            click: 'onClick',
            contextmenu: 'onContextMenu',
            dblclick: 'onDoubleClick',
            mousedown: 'onMouseDown',
            mouseup: 'onMouseUp',
            mouseover: 'onMouseOver',
            mouseout: 'onMouseOut',
        };

        let reactEventName = eventMap[e.type];

        if (e.type === 'mouseover') {
            reactEventName = handlers.onMouseEnter ? 'onMouseEnter' : 'onMouseOver';
        }
        if (e.type === 'mouseout') {
            reactEventName = handlers.onMouseLeave ? 'onMouseLeave' : 'onMouseOut';
        }

        const handler = handlers[reactEventName];
        if (typeof handler !== 'function') return;

        const fakeEvent = {
            ...e,
            nativeEvent: e,
            target: e.target,
            currentTarget: targetEl,
            preventDefault: () => e.preventDefault(),
            stopPropagation: () => e.stopPropagation(),
            persist: () => {},
            isDefaultPrevented: () => e.defaultPrevented,
            isPropagationStopped: () => e.cancelBubble,
            type: e.type,
        };

        if (e.clientX !== undefined) {
            fakeEvent.clientX = e.clientX;
            fakeEvent.clientY = e.clientY;
        }

        try {
            handler(fakeEvent);
        } catch (err) {
            console.error('[ChatHistoryExtender] Handler failed:', err);
        }
    }

    /**
     * Handle mutations on the chat container.
     * @param {MutationRecord[]} mutations
     */
    _onMutation(mutations) {
        const isAtBottom = this.container.scrollHeight - this.container.scrollTop - this.container.clientHeight < 50;
        const removed = [];
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (typeof node.className === 'string' && node.className.includes('ChatMessage_chatMessage')) {
                    this.hydrateMessage(node);
                }
            }
            for (const node of mutation.removedNodes) {
                if (typeof node.className === 'string' && node.className.includes('ChatMessage_chatMessage')) {
                    removed.push(node);
                }
            }
        }

        if (removed.length) {
            // A tab reset can evict the entire live window in one delivery. Only clone rows
            // that can survive the cap and publish them together.
            const maxHistory = this.getMaxHistory();
            const keep = Math.max(0, maxHistory - removed.length);
            while (this.bufferEl.childElementCount > keep) this.bufferEl.firstElementChild.remove();
            const fragment = document.createDocumentFragment();
            for (let i = Math.max(0, removed.length - maxHistory); i < removed.length; i++) {
                const node = removed[i];
                const clone = node.cloneNode(true);
                const interactions = this.interactions.get(node);
                if (interactions) this.interactions.set(clone, interactions);
                fragment.appendChild(clone);
            }
            this.bufferEl.appendChild(fragment);
        }

        if (this.container.firstChild !== this.bufferEl) this.container.prepend(this.bufferEl);

        if (isAtBottom) {
            this.container.scrollTop = this.container.scrollHeight;
        }
    }

    /**
     * Disconnect the observer and remove the buffer element.
     */
    destroy() {
        this.observer.disconnect();
        this.bufferEl.remove();
    }
}

class ChatHistoryExtender {
    constructor() {
        this.isInitialized = false;
        this.unregisterHandlers = [];
        this.timerRegistry = createTimerRegistry();
        this.tabHandlers = new Map();
    }

    initialize() {
        if (this.isInitialized) return;
        if (!config.getSetting('chatHistoryExtender')) return;

        this.isInitialized = true;
        addStyles(CSS, STYLE_ID);

        const getMaxHistory = () => {
            const raw = parseInt(config.getSettingValue('chatHistoryExtender_maxHistory'));
            return isFinite(raw) && raw > 0 ? raw : 150;
        };

        const pruneDetachedTabs = () => {
            for (const [container, handler] of this.tabHandlers) {
                if (container.isConnected) continue;
                handler.destroy();
                this.tabHandlers.delete(container);
            }
        };
        const attachHandler = (containerEl) => {
            if (!containerEl.isConnected || this.tabHandlers.has(containerEl)) return;
            pruneDetachedTabs();
            const handler = new ChatTabHandler(containerEl, getMaxHistory);
            this.tabHandlers.set(containerEl, handler);
            containerEl.querySelectorAll('[class*="ChatMessage_chatMessage"]').forEach((msg) => {
                handler.hydrateMessage(msg);
            });
        };

        // Watch for new chat tab containers
        const unregister = domObserver.onClass('ChatHistoryExtender', 'ChatHistory_chatHistory', attachHandler);
        this.unregisterHandlers.push(unregister);

        // Attach to any already-open containers
        document.querySelectorAll('[class*="ChatHistory_chatHistory"]').forEach(attachHandler);

        // Also release tabs closed without a replacement. No document-wide removal observer.
        this.timerRegistry.registerInterval(setInterval(pruneDetachedTabs, 60000));
    }

    disable() {
        for (const handler of this.tabHandlers.values()) {
            handler.destroy();
        }
        this.tabHandlers.clear();
        this.unregisterHandlers.forEach((unregister) => unregister());
        this.unregisterHandlers = [];
        this.timerRegistry.clearAll();
        removeStyles(STYLE_ID);
        this.isInitialized = false;
    }
}

const chatHistoryExtender = new ChatHistoryExtender();
export default chatHistoryExtender;
