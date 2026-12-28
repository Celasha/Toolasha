/**
 * Task Reroll Cost Tracker
 * Tracks and displays reroll costs for tasks using WebSocket messages
 */

import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import domObserver from '../../core/dom-observer.js';
import webSocketHook from '../../core/websocket.js';
import dataManager from '../../core/data-manager.js';
import storage from '../../core/storage.js';
import { GAME, TOOLASHA } from '../../utils/selectors.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';
import { addStyles } from '../../utils/dom.js';
import { formatKMB } from '../../utils/formatters.js';
import { getMonsterName, getActionName } from '../../utils/game-i18n.js';

class TaskRerollTracker {
    constructor() {
        this.taskRerollData = new Map(); // key: taskId, value: { coinRerollCount, cowbellRerollCount }
        this.unregisterHandlers = [];
        this.cardPassTimer = null;
        this.isInitialized = false;
        this.storeName = 'rerollSpending';
        this.timerRegistry = createTimerRegistry();
        this.characterId = null;
        this._legacyMigrationDone = false;
    }

    /**
     * Character-scoped storage key. Falls back to 'default' if the character id isn't
     * resolvable yet, matching the fallback used elsewhere (e.g. labyrinth tracker).
     * @returns {string}
     */
    getStorageKey() {
        return `taskRerollData_${this.characterId || 'default'}`;
    }

    /**
     * One-time best-effort migration: reroll data saved before storage was character-scoped
     * lived under a single global 'taskRerollData' key shared by every character on the
     * account. There's no way to retroactively attribute old entries to a specific character,
     * so the first character to load after this upgrade claims that data; the legacy key is
     * cleared immediately after so a second character never re-claims (and duplicates) it.
     */
    async _migrateLegacyDataIfNeeded() {
        if (this._legacyMigrationDone) return;
        this._legacyMigrationDone = true;

        const legacyData = await storage.getJSON('taskRerollData', this.storeName, null);
        if (!legacyData) return;

        const scopedKey = this.getStorageKey();
        const existing = await storage.getJSON(scopedKey, this.storeName, null);
        if (existing === null) {
            await storage.setJSON(scopedKey, legacyData, this.storeName, true);
        }
        await storage.delete('taskRerollData', this.storeName);
    }

    /**
     * Initialize the tracker
     */
    async initialize() {
        if (this.isInitialized) return;

        this.characterId = dataManager.getCurrentCharacterId();

        // Load saved data from IndexedDB
        await this.loadFromStorage();

        // Register WebSocket listener
        this.registerWebSocketListeners();

        // Register DOM observer for display updates
        this.registerDOMObservers();

        // Normalize task action area height so combat (1 compact row) and
        // non-combat (3 stat rows) cards stay the same overall height
        addStyles('.RandomTask_action__3eC6o { min-height: 72px; }', 'mwi-task-action-min-height');

        this.isInitialized = true;
    }

    /**
     * Load task reroll data from IndexedDB
     */
    async loadFromStorage() {
        try {
            await this._migrateLegacyDataIfNeeded();

            // Fail closed against prior-character state - a stale entry left over in memory
            // from a previous character must never survive a reload for the new one.
            this.taskRerollData.clear();

            const savedData = await storage.getJSON(this.getStorageKey(), this.storeName, {});

            // Convert saved object back to Map
            for (const [taskId, data] of Object.entries(savedData)) {
                this.taskRerollData.set(parseInt(taskId), data);
            }
        } catch (error) {
            console.error('[Task Reroll Tracker] Failed to load from storage:', error);
        }
    }

    /**
     * Save task reroll data to IndexedDB
     */
    async saveToStorage() {
        try {
            // Convert Map to plain object for storage
            const dataToSave = {};
            for (const [taskId, data] of this.taskRerollData.entries()) {
                dataToSave[taskId] = data;
            }

            await storage.setJSON(this.getStorageKey(), dataToSave, this.storeName, true);
        } catch (error) {
            console.error('[Task Reroll Tracker] Failed to save to storage:', error);
        }
    }

    /**
     * Clean up observers and handlers
     */
    cleanup() {
        this.unregisterHandlers.forEach((unregister) => unregister());
        this.unregisterHandlers = [];
        clearTimeout(this.cardPassTimer);
        this.cardPassTimer = null;
        this.timerRegistry.clearAll();
        document.getElementById('mwi-task-action-min-height')?.remove();
        this.taskRerollData.clear();
        this.characterId = null;
        this.isInitialized = false;
    }

    disable() {
        this.cleanup();
    }

    /**
     * Clean up old task data that's no longer active
     * Keeps only tasks that are currently in characterQuests
     */
    cleanupOldTasks() {
        if (!dataManager.characterData || !dataManager.characterData.characterQuests) {
            return;
        }

        const activeTaskIds = new Set(dataManager.characterData.characterQuests.map((quest) => quest.id));

        let hasChanges = false;

        // Remove tasks that are no longer active
        for (const taskId of this.taskRerollData.keys()) {
            if (!activeTaskIds.has(taskId)) {
                this.taskRerollData.delete(taskId);
                hasChanges = true;
            }
        }

        if (hasChanges) {
            this.saveToStorage();
        }
    }

    /**
     * Register WebSocket message listeners
     */
    registerWebSocketListeners() {
        const questsHandler = (data) => {
            if (!data.endCharacterQuests) {
                return;
            }

            let hasChanges = false;

            // Update our task reroll data from server data
            for (const quest of data.endCharacterQuests) {
                const existingData = this.taskRerollData.get(quest.id);
                const newCoinCount = quest.coinRerollCount || 0;
                const newCowbellCount = quest.cowbellRerollCount || 0;

                // Only update if counts increased or task is new
                if (
                    !existingData ||
                    newCoinCount > existingData.coinRerollCount ||
                    newCowbellCount > existingData.cowbellRerollCount
                ) {
                    this.taskRerollData.set(quest.id, {
                        coinRerollCount: Math.max(existingData?.coinRerollCount || 0, newCoinCount),
                        cowbellRerollCount: Math.max(existingData?.cowbellRerollCount || 0, newCowbellCount),
                        monsterHrid: quest.monsterHrid || '',
                        actionHrid: quest.actionHrid || '',
                        goalCount: quest.goalCount || 0,
                    });
                    hasChanges = true;
                }
            }

            // Save to storage if data changed
            if (hasChanges) {
                this.saveToStorage();
            }

            // Clean up old tasks periodically (every 10th update)
            if (Math.random() < 0.1) {
                this.cleanupOldTasks();
            }

            // Wait for game to update DOM before updating displays
            const updateTimeout = setTimeout(() => {
                this.updateAllTaskDisplays();
            }, 250);
            this.timerRegistry.registerTimeout(updateTimeout);
        };

        webSocketHook.on('quests_updated', questsHandler);

        this.unregisterHandlers.push(() => {
            webSocketHook.off('quests_updated', questsHandler);
        });

        // Load existing quest data from DataManager (which receives init_character_data early)
        const initHandler = (data) => {
            if (!data.characterQuests) {
                return;
            }

            let hasChanges = false;

            // Load all quest data into the map
            for (const quest of data.characterQuests) {
                const existingData = this.taskRerollData.get(quest.id);
                const newCoinCount = quest.coinRerollCount || 0;
                const newCowbellCount = quest.cowbellRerollCount || 0;

                // Only update if counts increased or task is new
                if (
                    !existingData ||
                    newCoinCount > existingData.coinRerollCount ||
                    newCowbellCount > existingData.cowbellRerollCount
                ) {
                    this.taskRerollData.set(quest.id, {
                        coinRerollCount: Math.max(existingData?.coinRerollCount || 0, newCoinCount),
                        cowbellRerollCount: Math.max(existingData?.cowbellRerollCount || 0, newCowbellCount),
                        monsterHrid: quest.monsterHrid || '',
                        actionHrid: quest.actionHrid || '',
                        goalCount: quest.goalCount || 0,
                    });
                    hasChanges = true;
                }
            }

            // Save to storage if data changed
            if (hasChanges) {
                this.saveToStorage();
            }

            // Clean up old tasks after loading character data
            this.cleanupOldTasks();

            // Wait for DOM to be ready before updating displays
            const initTimeout = setTimeout(() => {
                this.updateAllTaskDisplays();
            }, 500);
            this.timerRegistry.registerTimeout(initTimeout);
        };

        dataManager.on('character_initialized', initHandler);

        // Check if character data already loaded (in case we missed the event)
        if (dataManager.characterData && dataManager.characterData.characterQuests) {
            initHandler(dataManager.characterData);
        }

        this.unregisterHandlers.push(() => {
            dataManager.off('character_initialized', initHandler);
        });
    }

    /**
     * Register DOM observers for display updates
     */
    registerDOMObservers() {
        // Watch for task list appearing
        const unregisterTaskList = domObserver.onClass('TaskRerollTracker-TaskList', 'TasksPanel_taskList', () => {
            this.updateAllTaskDisplays();
        });
        this.unregisterHandlers.push(unregisterTaskList);

        // Watch for individual tasks appearing
        const unregisterTask = domObserver.onClass('TaskRerollTracker-Task', 'RandomTask_randomTask', () => {
            // All cards in this burst share one pass, including the claimed-id set.
            clearTimeout(this.cardPassTimer);
            this.cardPassTimer = setTimeout(() => {
                this.cardPassTimer = null;
                this.updateAllTaskDisplays();
            }, 100);
        });
        this.unregisterHandlers.push(unregisterTask);
    }

    /**
     * Calculate cumulative gold spent from coin reroll count
     * Formula: 10K, 20K, 40K, 80K, 160K, 320K (doubles, caps at 320K)
     * @param {number} rerollCount - Number of gold rerolls
     * @returns {number} Total gold spent
     */
    calculateGoldSpent(rerollCount) {
        if (rerollCount === 0) return 0;

        let total = 0;
        let cost = 10000; // Start at 10K

        for (let i = 0; i < rerollCount; i++) {
            total += cost;
            // Double the cost, but cap at 320K
            cost = Math.min(cost * 2, 320000);
        }

        return total;
    }

    /**
     * Calculate cumulative cowbells spent from cowbell reroll count
     * Formula: 1, 2, 4, 8, 16, 32 (doubles, caps at 32)
     * @param {number} rerollCount - Number of cowbell rerolls
     * @returns {number} Total cowbells spent
     */
    calculateCowbellSpent(rerollCount) {
        if (rerollCount === 0) return 0;

        let total = 0;
        let cost = 1; // Start at 1

        for (let i = 0; i < rerollCount; i++) {
            total += cost;
            // Double the cost, but cap at 32
            cost = Math.min(cost * 2, 32);
        }

        return total;
    }

    /**
     * Get task ID from DOM element by matching task description
     * @param {Element} taskElement - Task DOM element
     * @param {Set<number>} [claimedIds] - Task IDs already matched to other DOM elements this pass
     * @returns {number|null} Task ID or null if not found
     */
    getTaskIdFromElement(taskElement, claimedIds) {
        // Get task description and goal count from DOM
        const nameEl = taskElement.querySelector(GAME.TASK_NAME);
        const description = nameEl ? nameEl.textContent.trim() : '';

        if (!description) {
            return null;
        }

        // Get total quantity from the progress pair (e.g. "Progress: 0 / 1562" or zh
        // "进度：0/1562"). The localized label varies, so match the language-neutral
        // "current / total" number pair directly and take the second group.
        const progressDivs = taskElement.querySelectorAll('div');
        let goalCount = 0;
        for (const div of progressDivs) {
            const text = div.textContent.trim();
            if (!text.includes('/') && !text.includes('／')) continue;
            const match = text.match(/(\d+)\s*[/／]\s*(\d+)/);
            if (match) {
                goalCount = parseInt(match[2], 10);
                break;
            }
        }

        // Match against stored task data
        for (const [taskId, taskData] of this.taskRerollData.entries()) {
            // Check if goal count matches
            if (taskData.goalCount !== goalCount) continue;

            // Extract monster/action name from description
            // Description format: "Kill X" or "Do action X times"
            const descLower = description.toLowerCase();

            // Skip if already matched to another DOM element this pass
            if (claimedIds?.has(taskId)) continue;

            // For monster tasks, check monsterHrid
            if (taskData.monsterHrid) {
                const gameData = dataManager.getInitClientData();
                const monsterDetail = gameData?.combatMonsterDetailMap?.[taskData.monsterHrid];
                const monsterName =
                    monsterDetail?.name || taskData.monsterHrid.replace('/monsters/', '').replace(/_/g, ' ');
                // The task card is rendered by the game, so in non-English locales the
                // description contains the localized monster name - match either name.
                const translatedMonsterName = getMonsterName(taskData.monsterHrid, monsterName);
                if (
                    descLower.includes(monsterName.toLowerCase()) ||
                    descLower.includes(translatedMonsterName.toLowerCase())
                ) {
                    claimedIds?.add(taskId);
                    return taskId;
                }
            }

            // For action tasks, check actionHrid
            if (taskData.actionHrid) {
                const actionParts = taskData.actionHrid.split('/');
                const slugName = actionParts[actionParts.length - 1].replace(/_/g, ' ');
                const actionDetailName = dataManager.getActionDetails(taskData.actionHrid)?.name;
                // Same locale-aware matching as the monster path: the description may
                // contain the localized action name in non-English locales.
                const translatedActionName = getActionName(taskData.actionHrid, actionDetailName || slugName);
                if (
                    descLower.includes(slugName.toLowerCase()) ||
                    (actionDetailName && descLower.includes(actionDetailName.toLowerCase())) ||
                    descLower.includes(translatedActionName.toLowerCase())
                ) {
                    claimedIds?.add(taskId);
                    return taskId;
                }
            }
        }

        return null;
    }

    /**
     * Update display for a specific task
     * @param {Element} taskElement - Task DOM element
     * @param {Set<number>} [claimedIds] - Task IDs already matched to other DOM elements this pass
     */
    updateTaskDisplay(taskElement, claimedIds) {
        // Always ensure placeholder element exists to reserve layout space,
        // regardless of whether this task has been rerolled yet
        let displayElement = taskElement.querySelector(TOOLASHA.REROLL_COST_DISPLAY);
        if (!displayElement) {
            displayElement = document.createElement('div');
            displayElement.className = 'mwi-reroll-cost-display';
            displayElement.style.cssText = `
                color: ${config.COLOR_TEXT_SECONDARY};
                font-size: 0.75rem;
                margin-top: 4px;
                padding: 2px 4px;
                border-radius: 3px;
                background: rgba(0, 0, 0, 0.3);
                visibility: hidden;
            `;
            displayElement.textContent = t('taskRerollTracker.rerollSpentPlaceholder');

            const taskContent = taskElement.querySelector(GAME.TASK_CONTENT);
            if (taskContent) {
                taskContent.insertBefore(displayElement, taskContent.firstChild);
            } else {
                taskElement.insertBefore(displayElement, taskElement.firstChild);
            }
        }

        const taskId = this.getTaskIdFromElement(taskElement, claimedIds);
        if (!taskId) {
            return;
        }

        const taskData = this.taskRerollData.get(taskId);
        if (!taskData) {
            displayElement.style.visibility = 'hidden';
            return;
        }

        // Calculate totals
        const goldSpent = this.calculateGoldSpent(taskData.coinRerollCount);
        const cowbellSpent = this.calculateCowbellSpent(taskData.cowbellRerollCount);

        // Format display text
        const parts = [];
        if (cowbellSpent > 0) {
            parts.push(`${cowbellSpent}🔔`);
        }
        if (goldSpent > 0) {
            parts.push(`${formatKMB(goldSpent)}💰`);
        }

        if (parts.length > 0) {
            displayElement.textContent = t('taskRerollTracker.rerollSpentLabel', { value: parts.join(' + ') });
            displayElement.style.visibility = 'visible';
        } else {
            displayElement.style.visibility = 'hidden';
        }
    }

    /**
     * Update all task displays
     */
    updateAllTaskDisplays() {
        const allTasks = document.querySelectorAll(GAME.TASK_CARD);
        if (allTasks.length === 0) {
            return;
        }

        const claimedIds = new Set();
        allTasks.forEach((task) => {
            this.updateTaskDisplay(task, claimedIds);
        });
    }
}

const taskRerollTracker = new TaskRerollTracker();

export default taskRerollTracker;
