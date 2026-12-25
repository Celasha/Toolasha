// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest';
import taskSorter from './task-sorter.js';

function makeCard(name) {
    const card = document.createElement('div');
    card.className = 'RandomTask_randomTask__abc';
    card.dataset.name = name;
    return card;
}

function cardNames(list) {
    return Array.from(list.children).map((child) => child.dataset.name);
}

// MutationObserver callbacks run as microtasks
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('TaskSorter new card pinning', () => {
    afterEach(() => {
        taskSorter.cleanup();
        document.body.innerHTML = '';
    });

    function setup() {
        const list = document.createElement('div');
        list.className = 'TasksPanel_taskList__xyz';
        const gift = document.createElement('div');
        gift.dataset.name = 'gift';
        list.appendChild(gift);
        const cards = ['a', 'b', 'c'].map(makeCard);
        cards.forEach((card) => list.appendChild(card));
        document.body.appendChild(list);
        taskSorter.watchForNewCards(list, cards);
        return { list, cards };
    }

    it('moves a card added after the sort to the top of the cards', async () => {
        const { list, cards } = setup();
        list.insertBefore(makeCard('new'), cards[2]);
        await flush();
        expect(cardNames(list)).toEqual(['gift', 'new', 'a', 'b', 'c']);
    });

    it('keeps a batch in its order and puts a later batch above an earlier one', async () => {
        const { list, cards } = setup();
        list.insertBefore(makeCard('n1'), cards[1]);
        list.insertBefore(makeCard('n2'), cards[1]);
        await flush();
        expect(cardNames(list)).toEqual(['gift', 'n1', 'n2', 'a', 'b', 'c']);

        list.appendChild(makeCard('n3'));
        await flush();
        expect(cardNames(list)).toEqual(['gift', 'n3', 'n1', 'n2', 'a', 'b', 'c']);
    });

    it('ignores cards that were already in the list when it was sorted', async () => {
        const { list, cards } = setup();
        list.appendChild(cards[0]);
        await flush();
        expect(cardNames(list)).toEqual(['gift', 'b', 'c', 'a']);
    });

    it('drops a removed pinned card', async () => {
        const { list, cards } = setup();
        const first = makeCard('n1');
        list.appendChild(first);
        await flush();
        first.remove();
        list.insertBefore(makeCard('n2'), cards[2]);
        await flush();
        expect(cardNames(list)).toEqual(['gift', 'n2', 'a', 'b', 'c']);
    });
});
