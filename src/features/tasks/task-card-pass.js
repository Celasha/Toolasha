import domObserver from '../../core/dom-observer.js';
import webSocketHook from '../../core/websocket.js';

/**
 * Process the current board in one synchronous pass over the quest fibers.
 * @param {{_processTaskCard: Function}} feature - Card processor
 */
export function processTaskCards(feature) {
    const cards = document.querySelectorAll('[class*="RandomTask_randomTask"]');
    const pass = new Map();
    for (const card of cards) {
        feature._processTaskCard(card, pass);
    }
}

/**
 * A board mount adds many cards in one mutation delivery. Give each burst its own
 * 150 ms settling time and one synchronous pass. Never reuse fibers on a later event.
 */
export function watchTaskCards(name, feature) {
    let batch;
    let questPending = false;
    const timers = new Set();
    const unregister = domObserver.onClass(name, 'RandomTask_randomTask', (card) => {
        if (!batch) {
            const cards = new Set();
            batch = cards;
            queueMicrotask(() => {
                batch = null;
            });
            const timer = setTimeout(() => {
                timers.delete(timer);
                const pass = new Map();
                for (const node of cards) if (node.isConnected) feature._processTaskCard(node, pass);
            }, 150);
            timers.add(timer);
        }
        batch.add(card);
    });
    const onQuest = () => {
        // Only combine events from this turn. A later quest change must not postpone
        // protection on the previous one, or use its timer before the new UI settles.
        if (questPending) return;
        questPending = true;
        queueMicrotask(() => {
            questPending = false;
        });
        const timer = setTimeout(() => {
            timers.delete(timer);
            feature._processAllCards();
        }, 300);
        timers.add(timer);
    };
    webSocketHook.on('quests_updated', onQuest);
    return () => {
        unregister();
        webSocketHook.off('quests_updated', onQuest);
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
    };
}

/**
 * Reroll controls accept more anchors than the profit display. Preserve the game's
 * first depth-first match and anchor precedence for protection. Walk only as far
 * as the requested element, remembering earlier elements for the rest of this pass.
 */
export function getRerollQuest(card, pass = new Map()) {
    const container = document.getElementById('root')?._reactRootContainer;
    const root = container?.current || container?._internalRoot?.current;
    if (!root) return null;

    if (!pass.has(root)) pass.set(root, { stack: [root], visited: new Set(), hosts: new Map() });
    const { stack, visited, hosts } = pass.get(root);
    const anchors = [
        card.querySelector('button.Button_success__6d6kU'),
        card.querySelector('button'),
        card.querySelector('[class*="RandomTask_name"]'),
        card,
    ];
    for (const target of anchors) {
        if (!target) continue;
        while (!hosts.has(target) && stack.length) {
            const fiber = stack.pop();
            if (visited.has(fiber)) continue;
            visited.add(fiber);
            const node = fiber.stateNode;
            if (node?.nodeType === 1 && !hosts.has(node)) hosts.set(node, fiber);
            if (fiber.sibling) stack.push(fiber.sibling);
            if (fiber.child) stack.push(fiber.child);
        }
        for (let parent = hosts.get(target)?.return; parent; parent = parent.return) {
            if (parent.memoizedProps?.characterQuest) return parent.memoizedProps.characterQuest;
        }
    }
    return null;
}
