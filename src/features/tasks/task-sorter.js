/**
 * Task Sorter
 * Sorts tasks in the task board by skill type
 */

import { GAME, TOOLASHA } from '../../utils/selectors.js';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import { t } from '../../core/i18n.js';
import taskIcons from './task-icons.js';
import taskIconFilters from './task-icon-filters.js';
import taskRerollProtection from './task-reroll-protection.js';
import domObserver from '../../core/dom-observer.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';
import { getActionTypeName, translateGameName } from '../../utils/game-i18n.js';

class TaskSorter {
    constructor() {
        this.initialized = false;
        this.sortButton = null;
        this.unregisterObserver = null;
        this.timerRegistry = createTimerRegistry();

        // Cards that arrive after a sort (e.g. revealed with Read) are pinned to the top until the next sort
        this.knownCards = new WeakSet();
        this.pinnedCards = [];
        this.newCardObserver = null;

        // Task type ordering (combat tasks go to bottom)
        this.TASK_ORDER = {
            Milking: 1,
            Foraging: 2,
            Woodcutting: 3,
            Cheesesmithing: 4,
            Crafting: 5,
            Tailoring: 6,
            Cooking: 7,
            Brewing: 8,
            Alchemy: 9,
            Enhancing: 10,
            Defeat: 99, // Combat tasks at bottom
        };
    }

    /**
     * Initialize the task sorter
     */
    initialize() {
        if (this.initialized) return;

        // Use DOM observer to watch for task panel appearing
        this.watchTaskPanel();

        this.initialized = true;
    }

    /**
     * Watch for task panel to appear
     */
    watchTaskPanel() {
        // Register observer for task panel header (watch for the class name, not the selector)
        this.unregisterObserver = domObserver.onClass(
            'TaskSorter',
            'TasksPanel_taskSlotCount', // Just the class name, not [class*="..."]
            (headerElement) => {
                this.addSortButton(headerElement);
            }
        );
    }

    /**
     * Add sort button to task panel header
     */
    addSortButton(headerElement) {
        // Check if button already exists
        if (this.sortButton && document.contains(this.sortButton)) {
            return;
        }

        // Create and insert sort button (skipped if user has chosen to hide it)
        if (!config.getSetting('taskSorter_hideButton')) {
            this.sortButton = document.createElement('button');
            this.sortButton.className = 'Button_button__1Fe9z Button_small__3fqC7';
            this.sortButton.textContent = t('taskSorter.sortTasksLabel');
            this.sortButton.style.marginLeft = '8px';
            this.sortButton.setAttribute('data-mwi-task-sort', 'true');
            this.sortButton.addEventListener('click', () => this.sortTasks());
            headerElement.appendChild(this.sortButton);
        }

        // Add task icon filters if enabled
        if (config.isFeatureEnabled('taskIcons')) {
            taskIconFilters.addFilterBar(headerElement);
        }

        // Auto-sort if setting is enabled
        if (config.getSetting('taskSorter_autoSort')) {
            // Delay slightly to ensure all task cards are rendered
            const autoSortTimeout = setTimeout(() => {
                this.sortTasks();
            }, 100);
            this.timerRegistry.registerTimeout(autoSortTimeout);
        }
    }

    /**
     * Parse task card to extract skill type and task name
     */
    parseTaskCard(taskCard) {
        const nameElement = taskCard.querySelector('[class*="RandomTask_name"]');
        if (!nameElement) return null;

        const fullText = nameElement.textContent.trim();

        // Format is "SkillType - TaskName"
        const match = fullText.match(/^(.+?)\s*-\s*(.+)$/);
        if (!match) return null;

        const [, skillType, taskName] = match;

        return {
            skillType: skillType.trim(),
            taskName: taskName.trim(),
            fullText,
        };
    }

    /**
     * Check if task is completed (has Claim Reward button)
     */
    isTaskCompleted(taskCard) {
        const claimButton = taskCard.querySelector('button.Button_button__1Fe9z.Button_buy__3s24l');
        if (!claimButton) return false;
        // The button label is localized by the game (zh: 领取奖励), so match both.
        const text = claimButton.textContent;
        const translatedLabel = translateGameName('randomTask', 'claimReward', 'Claim Reward');
        return text.includes('Claim Reward') || text.includes(translatedLabel);
    }

    /**
     * Get the sort order for a parsed skill-type label. The label is the game's action
     * type display name, which is localized (zh: 挤奶, 采摘, ...), so match each English
     * TASK_ORDER key's translated name as well.
     * @param {string} skillType - Skill type label parsed from the task card name
     * @returns {number} Sort order (999 if unknown)
     */
    getSkillTypeOrder(skillType) {
        if (this.TASK_ORDER[skillType] !== undefined) {
            return this.TASK_ORDER[skillType];
        }
        if (!this.localizedSkillTypeOrder) {
            this.localizedSkillTypeOrder = new Map();
            for (const [englishName, order] of Object.entries(this.TASK_ORDER)) {
                if (englishName === 'Defeat') continue; // Combat label handled by isCombatSkillType
                const translated = getActionTypeName(`/action_types/${englishName.toLowerCase()}`, englishName);
                this.localizedSkillTypeOrder.set(translated, order);
            }
        }
        return this.localizedSkillTypeOrder.get(skillType) ?? 999;
    }

    /**
     * Check whether a parsed skill-type label is the combat "Defeat" label, in English
     * or the game's current-language translation (zh: 击败, from randomTask.defeat
     * template "Defeat - {{monsterName}}").
     * @param {string} skillType - Skill type label parsed from the task card name
     * @returns {boolean}
     */
    isCombatSkillType(skillType) {
        if (!this.defeatLabels) {
            const defeatTemplate = translateGameName('randomTask', 'defeat', 'Defeat');
            const placeholderIndex = defeatTemplate.indexOf('{{');
            const translated = (placeholderIndex === -1 ? defeatTemplate : defeatTemplate.slice(0, placeholderIndex))
                .replace(/[-\s]+$/, '')
                .trim();
            this.defeatLabels = new Set(['Defeat', translated || 'Defeat']);
        }
        return this.defeatLabels.has(skillType);
    }

    /**
     * Get sort order for a task
     */
    getTaskOrder(taskCard) {
        const parsed = this.parseTaskCard(taskCard);
        if (!parsed) {
            return { skillOrder: 999, taskName: '', isCombat: false, monsterSortIndex: 999, isCompleted: false };
        }

        const isCombat = this.isCombatSkillType(parsed.skillType);
        const skillOrder = isCombat ? this.TASK_ORDER.Defeat : this.getSkillTypeOrder(parsed.skillType);
        const isCompleted = this.isTaskCompleted(taskCard);

        // For combat tasks, get monster sort index from game data
        let monsterSortIndex = 999;
        if (isCombat) {
            // Extract monster name from task name (e.g., "Granite GolemZ9" -> "Granite Golem")
            const monsterName = this.extractMonsterName(parsed.taskName);
            if (monsterName) {
                const monsterHrid = dataManager.getMonsterHridFromName(monsterName);
                if (monsterHrid) {
                    monsterSortIndex = dataManager.getMonsterSortIndex(monsterHrid);
                }
            }
        }

        return {
            skillOrder,
            taskName: parsed.taskName,
            skillType: parsed.skillType,
            isCombat,
            monsterSortIndex,
            isCompleted,
        };
    }

    /**
     * Extract monster name from combat task name
     * @param {string} taskName - Task name (e.g., "Granite Golem Z9")
     * @returns {string|null} Monster name or null if not found
     */
    extractMonsterName(taskName) {
        // Combat task format from parseTaskCard: "[Monster Name]Z[number]" (may or may not have space)
        // Strip the zone suffix "Z\d+" from the end
        const match = taskName.match(/^(.+?)\s*Z\d+$/);
        if (match) {
            return match[1].trim();
        }

        // Fallback: return as-is if no zone suffix found
        return taskName.trim();
    }

    /**
     * Compare two task cards by time to completion (ascending).
     * Combat tasks and tasks with no profit data sort to the bottom,
     * followed by completed tasks at the very bottom.
     * Combat tasks among themselves are sorted by zone (same as skill sort).
     */
    compareTaskCardsByTime(cardA, cardB) {
        const orderA = this.getTaskOrder(cardA);
        const orderB = this.getTaskOrder(cardB);

        // Completed tasks always first
        if (orderA.isCompleted !== orderB.isCompleted) {
            return orderA.isCompleted ? -1 : 1;
        }
        const profitA = cardA.querySelector(TOOLASHA.TASK_PROFIT);
        const profitB = cardB.querySelector(TOOLASHA.TASK_PROFIT);
        const secondsA = profitA?.dataset.completionSeconds ? parseFloat(profitA.dataset.completionSeconds) : null;
        const secondsB = profitB?.dataset.completionSeconds ? parseFloat(profitB.dataset.completionSeconds) : null;

        const noTimeA = secondsA === null || orderA.isCombat;
        const noTimeB = secondsB === null || orderB.isCombat;

        // No-time tasks (combat, unknown) after timed tasks
        if (noTimeA !== noTimeB) {
            return noTimeA ? 1 : -1;
        }

        // Both have no time — fall back to skill/zone sort among themselves
        if (noTimeA && noTimeB) {
            return this.compareTaskCards(cardA, cardB);
        }

        // Both have time — sort ascending
        return secondsA - secondsB;
    }

    /**
     * Compare two task cards for sorting
     */
    compareTaskCards(cardA, cardB) {
        const orderA = this.getTaskOrder(cardA);
        const orderB = this.getTaskOrder(cardB);

        // First: Sort by completion status (completed tasks first, incomplete tasks last)
        if (orderA.isCompleted !== orderB.isCompleted) {
            return orderA.isCompleted ? -1 : 1;
        }

        // Second: Sort by skill type (combat vs non-combat)
        if (orderA.skillOrder !== orderB.skillOrder) {
            return orderA.skillOrder - orderB.skillOrder;
        }

        // Third: Within combat tasks, sort by zone progression (sortIndex)
        if (orderA.isCombat && orderB.isCombat) {
            if (orderA.monsterSortIndex !== orderB.monsterSortIndex) {
                return orderA.monsterSortIndex - orderB.monsterSortIndex;
            }
        }

        // Fourth: Within same skill type (or same zone for combat), sort alphabetically by task name
        return orderA.taskName.localeCompare(orderB.taskName);
    }

    /**
     * Compare two task cards by protection status (unprotected first), then Skill/Zone.
     */
    compareTaskCardsByProtection(cardA, cardB) {
        const protectedA = taskRerollProtection.isTaskProtected(cardA);
        const protectedB = taskRerollProtection.isTaskProtected(cardB);

        if (protectedA !== protectedB) {
            return protectedA ? 1 : -1;
        }

        return this.compareTaskCards(cardA, cardB);
    }

    /**
     * Sort all tasks in the task board
     */
    sortTasks() {
        const taskList = document.querySelector(GAME.TASK_LIST);
        if (!taskList) {
            return;
        }

        // Get all task cards
        const taskCards = Array.from(taskList.querySelectorAll(GAME.TASK_CARD));
        if (taskCards.length === 0) {
            return;
        }

        // Sort the cards
        const sortMode = config.getSettingValue('taskSorter_sortMode', 'skill');
        if (sortMode === 'time') {
            taskCards.sort((a, b) => this.compareTaskCardsByTime(a, b));
        } else if (sortMode === 'protection') {
            taskCards.sort((a, b) => this.compareTaskCardsByProtection(a, b));
        } else {
            taskCards.sort((a, b) => this.compareTaskCards(a, b));
        }

        // Re-append in sorted order
        taskCards.forEach((card) => taskList.appendChild(card));

        this.watchForNewCards(taskList, taskCards);

        // After sorting, React may re-render task cards and remove our icons
        // Clear the processed markers and force icon re-processing
        if (config.isFeatureEnabled('taskIcons')) {
            // Use taskIcons module's method to clear markers
            taskIcons.clearAllProcessedMarkers();

            // Trigger icon re-processing
            // Use setTimeout to ensure React has finished any re-rendering
            const iconTimeout = setTimeout(() => {
                taskIcons.processAllTaskCards();
            }, 100);
            this.timerRegistry.registerTimeout(iconTimeout);
        }
    }

    /**
     * After a sort, the game inserts new cards next to cards we have moved, which buries them.
     * Remember the sorted cards and pin any later arrival to the top of the list until the next sort.
     * @param {Element} taskList - The task list element
     * @param {Element[]} taskCards - The cards that were just sorted
     */
    watchForNewCards(taskList, taskCards) {
        this.knownCards = new WeakSet(taskCards);
        this.pinnedCards = [];
        this.newCardObserver?.disconnect();

        this.newCardObserver = new MutationObserver((mutations) => {
            const added = [];
            for (const mutation of mutations) {
                for (const node of mutation.addedNodes) {
                    if (node.nodeType !== Node.ELEMENT_NODE || !node.matches(GAME.TASK_CARD)) continue;
                    if (this.knownCards.has(node)) continue;
                    this.knownCards.add(node);
                    added.push(node);
                }
            }
            if (added.length === 0) return;
            this.pinNewCards(taskList, added);
        });
        this.newCardObserver.observe(taskList, { childList: true });
    }

    /**
     * Move newly arrived cards to the top of the task cards, newest batch first.
     * @param {Element} taskList - The task list element
     * @param {Element[]} added - Cards that arrived in this batch
     */
    pinNewCards(taskList, added) {
        const inDomOrder = Array.from(taskList.children).filter((child) => added.includes(child));
        this.pinnedCards = [...inDomOrder, ...this.pinnedCards.filter((card) => card.parentNode === taskList)];

        // Insert from the last pinned card to the first, each in front of the current first card,
        // so the other blocks the game puts above the cards stay where they are
        for (let i = this.pinnedCards.length - 1; i >= 0; i--) {
            const card = this.pinnedCards[i];
            const firstCard = taskList.querySelector(`:scope > ${GAME.TASK_CARD}`);
            if (card !== firstCard) {
                taskList.insertBefore(card, firstCard);
            }
        }
    }

    /**
     * Cleanup
     */
    cleanup() {
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        if (this.sortButton && document.contains(this.sortButton)) {
            this.sortButton.remove();
        }
        this.sortButton = null;
        this.newCardObserver?.disconnect();
        this.newCardObserver = null;
        this.pinnedCards = [];
        this.timerRegistry.clearAll();
        this.initialized = false;
    }

    disable() {
        this.cleanup();
    }
}

const taskSorter = new TaskSorter();

export default taskSorter;
