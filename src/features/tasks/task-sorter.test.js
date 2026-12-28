// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import taskSorter from './task-sorter.js';
import config from '../../core/config.js';
import protection from './task-reroll-protection.js';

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
        vi.restoreAllMocks();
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

    it.each(['protection', 'time', 'skill'])(
        'reads sort keys once per card for %s and leaves a second sort mounted',
        (mode) => {
            const { list, cards } = setup();
            vi.spyOn(config, 'getSettingValue').mockReturnValue(mode);
            vi.spyOn(config, 'isFeatureEnabled').mockReturnValue(false);
            const isProtected = vi.spyOn(protection, 'isTaskProtected').mockImplementation((card) => card === cards[0]);
            const read = vi.spyOn(taskSorter, 'getTaskOrder');
            const skills = ['Crafting', 'Milking', 'Foraging'];
            const seconds = [20, 30, 10];
            cards.forEach((card, index) => {
                const skill = mode === 'skill' ? skills[index] : 'Milking';
                card.innerHTML = `<div class="RandomTask_name__abc">${skill} - ${card.dataset.name}</div>
                    <div class="mwi-task-profit" data-completion-seconds="${seconds[index]}"></div>`;
            });
            taskSorter.sortTasks();
            expect(read).toHaveBeenCalledTimes(3);
            if (mode === 'protection') {
                expect(isProtected).toHaveBeenCalledTimes(3);
                expect(isProtected.mock.calls[0][1]).toBeInstanceOf(Map);
                expect(new Set(isProtected.mock.calls.map((call) => call[1])).size).toBe(1);
                expect(cardNames(list)).toEqual(['gift', 'b', 'c', 'a']);
            } else {
                expect(isProtected).not.toHaveBeenCalled();
                expect(cardNames(list)).toEqual(mode === 'time' ? ['gift', 'c', 'a', 'b'] : ['gift', 'b', 'c', 'a']);
            }
            const move = vi.spyOn(list, 'insertBefore');
            taskSorter.sortTasks();
            expect(move).not.toHaveBeenCalled();
        }
    );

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
