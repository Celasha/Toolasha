/**
 * Task Icons
 * Adds visual icon overlays to task cards
 */

import { GAME } from '../../utils/selectors.js';
import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import webSocketHook from '../../core/websocket.js';
import { t } from '../../core/i18n.js';
import taskIconFilters from './task-icon-filters.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';
import assetManifest from '../../utils/asset-manifest.js';
import { getActionHridFromName, getQuestFromTaskCard } from '../../utils/game-lookups.js';
import { translateGameName } from '../../utils/game-i18n.js';

class TaskIcons {
    constructor() {
        this.initialized = false;
        this.observers = [];
        this.pendingIconPass = null;
        this.characterSwitchingHandler = null;

        // Cache for parsed game data
        this.itemsByHrid = null;
        this.actionsByHrid = null;
        this.monstersByHrid = null;
        this.timerRegistry = createTimerRegistry();

        // Cache for localized "Defeat" labels (English + translated) so the
        // isCombatTask check works under non-English clients.
        this.defeatLabels = null;

        this.manifestUrls = {};

        this.cachedSpriteUrls = {
            actions: null,
            items: null,
            monsters: null,
            misc: null,
        };

        // Track if we've already attempted to load sprites
        this.spriteLoadAttempted = {
            actions: false,
            items: false,
            monsters: false,
            misc: false,
        };

        // Track if we're currently fetching a sprite to avoid duplicate requests
        this.spriteFetchInProgress = {
            monsters: false,
        };

        // Store fetched sprite SVG content
        this.fetchedSprites = {
            monsters: null,
        };

        this.spriteWarningShown = false;
    }

    /**
     * Initialize the task icons feature
     */
    initialize() {
        if (this.initialized) {
            return;
        }

        this.loadGameData();

        this.watchTaskCards();

        this.characterSwitchingHandler = () => {
            this.cleanup();
        };

        dataManager.on('character_switching', this.characterSwitchingHandler);

        this.filterChangeHandler = () => {
            this.refreshAllIcons();
        };
        document.addEventListener('mwi-task-icon-filter-changed', this.filterChangeHandler);

        this.initialized = true;
    }

    /**
     * Load game data from DataManager
     */
    loadGameData() {
        const gameData = dataManager.getInitClientData();
        if (!gameData) {
            return;
        }

        this.itemsByHrid = new Map();
        this.actionsByHrid = new Map();
        this.monstersByHrid = new Map();
        this.locationsByHrid = new Map();

        if (gameData.itemDetailMap) {
            Object.entries(gameData.itemDetailMap).forEach(([hrid, item]) => {
                this.itemsByHrid.set(hrid, item);
            });
        }

        if (gameData.actionDetailMap) {
            Object.entries(gameData.actionDetailMap).forEach(([hrid, action]) => {
                this.actionsByHrid.set(hrid, action);
            });
        }

        if (gameData.combatMonsterDetailMap) {
            Object.entries(gameData.combatMonsterDetailMap).forEach(([hrid, monster]) => {
                this.monstersByHrid.set(hrid, monster);
            });
        }
    }

    /**
     * Watch for task cards in the DOM
     */
    watchTaskCards() {
        this.processAllTaskCards();

        // A single render adds the list and every card. Finish this mutation delivery
        // before scanning them once, still before the next paint.
        const scheduleIcons = () => {
            if (this.pendingIconPass) return;
            const run = () => {
                if (this.pendingIconPass !== run) return;
                this.pendingIconPass = null;
                this.processAllTaskCards();
            };
            this.pendingIconPass = run;
            queueMicrotask(run);
        };
        this.observers.push(domObserver.onClass('TaskIcons-TaskList', 'TasksPanel_taskList', scheduleIcons));
        this.observers.push(domObserver.onClass('TaskIcons-Task', 'RandomTask_randomTask', scheduleIcons));

        // Fetch all sprite URLs from manifest, then inject monster sprite and re-process
        assetManifest.fetchManifest().then((urls) => {
            this.manifestUrls = urls;
            if (!this.cachedSpriteUrls.monsters) {
                this.fetchAndInjectMonsterSprite(urls.monsters ? [urls.monsters] : []);
            }
            // Re-process now that all sprite URLs are available
            this.refreshAllIcons();
        });

        // Watch for task rerolls via WebSocket
        const questsHandler = (data) => {
            if (!data.endCharacterQuests) {
                return;
            }

            // Wait for game to update DOM before updating icons
            const iconsTimeout = setTimeout(() => {
                this.refreshAllIcons();
            }, 250);
            this.timerRegistry.registerTimeout(iconsTimeout);
        };

        webSocketHook.on('quests_updated', questsHandler);

        this.observers.push(() => {
            webSocketHook.off('quests_updated', questsHandler);
        });
    }

    /**
     * Check if combat sprites are loaded and show warning if not
     */
    checkAndShowSpriteWarning() {
        if (this.spriteWarningShown) {
            return;
        }

        const monsterSpriteUrl = this.cachedSpriteUrls.monsters;
        if (monsterSpriteUrl) {
            this.removeSpriteWarning();
            return;
        }

        // Check if there are any combat tasks that would need the sprites
        const taskCards = document.querySelectorAll(GAME.TASK_CARD);
        let hasCombatTasks = false;

        for (const taskCard of taskCards) {
            const taskInfo = this.parseTaskCard(taskCard);
            if (taskInfo && taskInfo.isCombatTask) {
                hasCombatTasks = true;
                break;
            }
        }

        if (hasCombatTasks) {
            this.showSpriteWarning();
        }
    }

    /**
     * Show warning notification in Tasks panel title
     */
    showSpriteWarning() {
        const titleElement = document.querySelector('h1.TasksPanel_title__6_y-9');
        if (!titleElement) {
            return;
        }

        if (document.getElementById('mwi-sprite-warning')) {
            return;
        }

        const warning = document.createElement('div');
        warning.id = 'mwi-sprite-warning';
        warning.style.cssText = `
            color: #ef4444;
            font-size: 0.75em;
            font-weight: 500;
            margin-top: 4px;
        `;
        warning.textContent = t('taskIcons.spriteWarning');
        warning.title = t('taskIcons.spriteWarningTooltip');

        titleElement.appendChild(warning);
        this.spriteWarningShown = true;
    }

    /**
     * Remove sprite warning notification
     */
    removeSpriteWarning() {
        const warning = document.getElementById('mwi-sprite-warning');
        if (warning) {
            warning.remove();
            this.spriteWarningShown = false;
        }
    }

    /**
     * Process all task cards in the DOM
     */
    processAllTaskCards() {
        const taskList = document.querySelector(GAME.TASK_LIST);
        if (!taskList) {
            return;
        }

        // Ensure game data is loaded
        if (!this.itemsByHrid || this.itemsByHrid.size === 0) {
            this.loadGameData();
            if (!this.itemsByHrid || this.itemsByHrid.size === 0) {
                return;
            }
        }

        this.checkAndShowSpriteWarning();

        const taskCards = taskList.querySelectorAll(GAME.TASK_CARD);
        const pass = new Map();

        taskCards.forEach((card) => {
            const nameElement = card.querySelector(GAME.TASK_NAME);
            if (!nameElement) return;

            const taskName = this.getTaskNameText(nameElement);

            const processedTaskName = card.getAttribute('data-mwi-task-processed');

            if (processedTaskName !== taskName) {
                this.removeIcons(card);

                this.addIconsToTaskCard(card, pass);

                // Mark the card processed only once it has an icon, so a pass that found nothing to draw
                // (sprites or game data not ready yet) is retried instead of skipped for good
                if (card.querySelector('.mwi-task-icon')) {
                    card.setAttribute('data-mwi-task-processed', taskName);
                }
            }
        });
    }

    /**
     * Clear all processed markers to force icon refresh
     */
    clearAllProcessedMarkers() {
        const taskList = document.querySelector(GAME.TASK_LIST);
        if (!taskList) {
            return;
        }

        const taskCards = taskList.querySelectorAll(GAME.TASK_CARD);
        taskCards.forEach((card) => {
            card.removeAttribute('data-mwi-task-processed');
        });
    }

    /**
     * Refresh all icons (called when filters change)
     */
    refreshAllIcons() {
        this.clearAllProcessedMarkers();
        this.processAllTaskCards();
    }

    /**
     * Add icon overlays to a task card
     */
    addIconsToTaskCard(taskCard, pass) {
        const taskInfo = this.parseTaskCard(taskCard);
        if (!taskInfo) {
            return;
        }

        const quest = getQuestFromTaskCard(taskCard, pass);
        if (taskInfo.isCombatTask) {
            this.addMonsterIcon(taskCard, taskInfo, quest);
        } else {
            this.addActionIcon(taskCard, taskInfo, quest);
        }
    }

    /**
     * Build a set of localized "Defeat" labels (English + translated) for the
     * isCombatTask check. The game's i18next template may be "Defeat {{count}}"
     * or a translated equivalent; we strip the {{...}} placeholder so the
     * prefix matches the task card's "Defeat - MonsterName" prefix.
     * @returns {Set<string>}
     */
    _getDefeatLabels() {
        if (this.defeatLabels) return this.defeatLabels;
        const template = translateGameName('randomTask', 'defeat', 'Defeat');
        const placeholderIndex = template.indexOf('{{');
        const translated = (placeholderIndex === -1 ? template : template.slice(0, placeholderIndex))
            .replace(/[-\s]+$/, '')
            .trim();
        this.defeatLabels = new Set(['Defeat', translated || 'Defeat']);
        return this.defeatLabels;
    }

    /**
     * Read a task card's name without the zone index badge Toolasha appends to combat tasks. React reuses
     * the card when a task is rerolled, so the badge of a previous combat task can still be in the name
     * of a skilling task and would stop its action from being found.
     * @param {HTMLElement} nameElement - The card's name element
     * @returns {string} Trimmed task name text
     */
    getTaskNameText(nameElement) {
        const badge = nameElement.querySelector('span.script_taskMapIndex');
        const text = badge ? nameElement.textContent.replace(badge.textContent, '') : nameElement.textContent;
        return text.trim();
    }

    /**
     * Parse task card to extract task information
     */
    parseTaskCard(taskCard) {
        const nameElement = taskCard.querySelector(GAME.TASK_NAME);
        if (!nameElement) {
            return null;
        }

        const fullText = this.getTaskNameText(nameElement);

        // Format is "SkillType - TaskName" or "Defeat - MonsterName"
        const match = fullText.match(/^(.+?)\s*-\s*(.+)$/);
        if (!match) {
            return null;
        }

        const [, skillType, taskName] = match;

        const taskInfo = {
            skillType: skillType.trim(),
            taskName: taskName.trim(),
            fullText,
            isCombatTask: this._getDefeatLabels().has(skillType.trim()),
        };

        return taskInfo;
    }

    /**
     * Find action HRID by display name
     */
    findActionHrid(actionName, quest) {
        // Resolve via the card's own quest data first - locale-independent, unlike matching
        // the card's translated task text used as a fallback below.
        const questActionHrid = quest?.actionHrid;
        return questActionHrid || getActionHridFromName(actionName);
    }

    /**
     * Find monster HRID by display name
     */
    findMonsterHrid(monsterName, quest) {
        // Resolve via the card's own quest data first - locale-independent, unlike matching
        // the card's translated task text used as a fallback below.
        const questMonsterHrid = quest?.monsterHrid;
        if (questMonsterHrid) return questMonsterHrid;

        // Strip zone tier suffix (e.g., "Grizzly BearZ8" → "Grizzly Bear")
        // Format is: MonsterNameZ# where # is the zone index
        const cleanName = monsterName.replace(/Z\d+$/, '').trim();

        for (const [hrid, monster] of this.monstersByHrid) {
            if (monster.name === cleanName) {
                return hrid;
            }
        }
        return null;
    }

    /**
     * Add action icon to task card
     */
    addActionIcon(taskCard, taskInfo, quest) {
        const actionHrid = this.findActionHrid(taskInfo.taskName, quest);
        if (!actionHrid) {
            return;
        }

        const action = this.actionsByHrid.get(actionHrid);
        if (!action) {
            return;
        }

        let iconName;
        let spriteType = 'item'; // Default to items_sprite

        // Check if action produces a specific item (use item sprite)
        if (action.outputItems && action.outputItems.length > 0) {
            const outputItem = action.outputItems[0];
            const itemHrid = outputItem.itemHrid || outputItem.hrid;
            const item = this.itemsByHrid.get(itemHrid);
            if (item) {
                iconName = itemHrid.split('/').pop();
            }
        }

        // If still no icon, try to find corresponding item for gathering actions
        if (!iconName) {
            // Convert action HRID to item HRID (e.g., /actions/foraging/cow → /items/cow)
            iconName = actionHrid.split('/').pop();
            if (!this.itemsByHrid.get(`/items/${iconName}`)) spriteType = 'action';
        }

        this.addIconOverlay(taskCard, iconName, spriteType, '70%');
    }

    /**
     * Add monster icon to task card
     */
    async addMonsterIcon(taskCard, taskInfo, quest) {
        const monsterHrid = this.findMonsterHrid(taskInfo.taskName, quest);
        if (!monsterHrid) {
            return;
        }

        const dungeonHrids = config.getSetting('taskIconsDungeons') ? this.getDungeonHrids(monsterHrid) : [];
        const totalIcons = 1 + dungeonHrids.length;
        let iconWidth;
        if (totalIcons <= 2) {
            iconWidth = 30;
        } else if (totalIcons <= 4) {
            iconWidth = 25;
        } else {
            iconWidth = 20;
        }

        // Position monster on the right (ends at 100%)
        const monsterPosition = 100 - iconWidth;
        const iconName = monsterHrid.split('/').pop();
        await this.addIconOverlay(taskCard, iconName, 'monster', `${monsterPosition}%`, `${iconWidth}%`);

        if (config.isFeatureEnabled('taskIconsDungeons') && dungeonHrids.length) {
            await this.addDungeonIcons(taskCard, monsterHrid, iconWidth, dungeonHrids);
        }
    }

    /**
     * @param {string} monsterHrid - Monster HRID
     * @returns {string[]} Matching dungeons in game order
     */
    getDungeonHrids(monsterHrid) {
        const dungeonHrids = [];

        for (const [actionHrid, action] of this.actionsByHrid) {
            if (!action.combatZoneInfo?.isDungeon) continue;

            const dungeonInfo = action.combatZoneInfo.dungeonInfo;
            if (!dungeonInfo) continue;

            let monsterFound = false;

            // Check random spawns (regular waves)
            if (dungeonInfo.randomSpawnInfoMap) {
                for (const waveSpawns of Object.values(dungeonInfo.randomSpawnInfoMap)) {
                    if (waveSpawns.spawns) {
                        for (const spawn of waveSpawns.spawns) {
                            if (spawn.combatMonsterHrid === monsterHrid) {
                                monsterFound = true;
                                break;
                            }
                        }
                    }
                    if (monsterFound) break;
                }
            }

            // Check fixed spawns (boss waves)
            if (!monsterFound && dungeonInfo.fixedSpawnsMap) {
                for (const waveSpawns of Object.values(dungeonInfo.fixedSpawnsMap)) {
                    for (const spawn of waveSpawns) {
                        if (spawn.combatMonsterHrid === monsterHrid) {
                            monsterFound = true;
                            break;
                        }
                    }
                    if (monsterFound) break;
                }
            }

            if (monsterFound) {
                dungeonHrids.push(actionHrid);
            }
        }
        return dungeonHrids;
    }

    /**
     * Count dungeons containing a monster, including filtered badges.
     * @param {string} monsterHrid - Monster HRID
     * @returns {number} Matching dungeon count
     */
    countDungeonsForMonster(monsterHrid) {
        return this.getDungeonHrids(monsterHrid).length;
    }

    /**
     * Add dungeon icons for a monster
     * @param {HTMLElement} taskCard - Task card element
     * @param {string} monsterHrid - Monster HRID
     * @param {number} iconWidth - Width percentage for each icon
     * @param {string[]} [dungeonHrids] - Dungeons already resolved for this card
     */
    async addDungeonIcons(taskCard, monsterHrid, iconWidth, dungeonHrids = null) {
        if (!this.monstersByHrid.get(monsterHrid)) return;
        // Position dungeons right-to-left, starting from left of monster
        const monsterPosition = 100 - iconWidth;
        let position = monsterPosition - iconWidth; // Start one icon to the left of monster

        for (const dungeonHrid of dungeonHrids ?? this.getDungeonHrids(monsterHrid)) {
            // Check if this dungeon should be shown based on filter settings
            if (!taskIconFilters.shouldShowDungeonBadge(dungeonHrid)) {
                continue;
            }

            const iconName = dungeonHrid.split('/').pop();
            await this.addIconOverlay(taskCard, iconName, 'dungeon', `${position}%`, `${iconWidth}%`);
            position -= iconWidth; // Move left for next dungeon
        }
    }

    /**
     * Get the current items sprite URL from the manifest
     * @returns {string|null} Items sprite URL or null if manifest not yet loaded
     */
    getItemsSpriteUrl() {
        return this.manifestUrls.items || null;
    }

    /**
     * Get the current combat monsters sprite URL
     * @returns {string|null} Monsters sprite URL or null if not yet injected
     */
    getMonstersSpriteUrl() {
        return this.cachedSpriteUrls.monsters || this.manifestUrls.monsters || null;
    }

    /**
     * Fetch combat_monsters_sprite and inject it into the page
     * @param {Array<string>} [manifestUrls] - Candidate sprite URLs
     * @returns {Promise<string|null>} Sprite URL if successful
     */
    async fetchAndInjectMonsterSprite(manifestUrls = []) {
        if (this.spriteFetchInProgress.monsters) {
            return null; // Already fetching, avoid duplicate requests
        }

        this.spriteFetchInProgress.monsters = true;

        // Use manifest URLs first, then plain fallbacks without hardcoded hashes
        const fallbackUrls = [
            ...manifestUrls,
            '/static/media/combat_monsters_sprite.svg',
            'combat_monsters_sprite.svg',
        ];

        try {
            for (const url of fallbackUrls) {
                try {
                    const response = await fetch(url);

                    if (!response.ok) {
                        continue;
                    }

                    const svgText = await response.text();

                    // Parse the SVG and inject it into the page
                    const parser = new DOMParser();
                    const svgDoc = parser.parseFromString(svgText, 'image/svg+xml');

                    const parserError = svgDoc.querySelector('parsererror');
                    if (parserError) {
                        continue;
                    }

                    const svgElement = svgDoc.querySelector('svg');

                    // Try documentElement as fallback
                    const rootElement = svgDoc.documentElement;

                    // Use either querySelector result or documentElement (if it's an SVG)
                    const finalElement =
                        svgElement || (rootElement?.tagName?.toLowerCase() === 'svg' ? rootElement : null);

                    if (finalElement) {
                        // Hide the SVG (we only need it for symbol definitions)
                        finalElement.style.display = 'none';
                        finalElement.setAttribute('id', 'mwi-injected-monsters-sprite');

                        document.body.appendChild(finalElement);

                        // Cache URL and refresh task icons now that sprite is available
                        this.fetchedSprites.monsters = url;
                        this.cachedSpriteUrls.monsters = url;
                        this.removeSpriteWarning();
                        this.refreshAllIcons();
                        return url;
                    }
                } catch {
                    // Try next URL
                    continue;
                }
            }

            return null;
        } finally {
            this.spriteFetchInProgress.monsters = false;
        }
    }

    /**
     * Get the current actions sprite URL from the manifest (for dungeon icons)
     * @returns {string|null} Actions sprite URL or null if manifest not yet loaded
     */
    getActionsSpriteUrl() {
        return this.manifestUrls.actions || null;
    }

    /**
     * Get the current misc sprite URL from the manifest
     * @returns {string|null} Misc sprite URL or null if manifest not yet loaded
     */
    getMiscSpriteUrl() {
        return this.manifestUrls.misc || null;
    }

    /**
     * Add icon overlay to task card
     * @param {HTMLElement} taskCard - Task card element
     * @param {string} iconName - Icon name in sprite (symbol ID)
     * @param {string} type - Icon type (action/monster/dungeon)
     * @param {string} leftPosition - Left position percentage
     * @param {string} widthPercent - Width percentage (default: '30%')
     */
    async addIconOverlay(taskCard, iconName, type, leftPosition = '50%', widthPercent = '30%') {
        const iconDiv = document.createElement('div');
        iconDiv.className = `mwi-task-icon mwi-task-icon-${type}`;
        iconDiv.style.position = 'absolute';
        iconDiv.style.left = leftPosition;
        iconDiv.style.top = '50%';
        iconDiv.style.transform = 'translateY(-50%)';
        iconDiv.style.width = widthPercent;
        iconDiv.style.height = '150px';
        iconDiv.style.overflow = 'hidden';
        iconDiv.style.opacity = '0.3';
        iconDiv.style.pointerEvents = 'none';
        iconDiv.style.zIndex = '0';

        let spriteUrl;
        if (type === 'monster') {
            spriteUrl = this.getMonstersSpriteUrl();
        } else if (type === 'dungeon' || type === 'action') {
            // Dungeon icons and action icons (trees, etc.) are in actions_sprite
            spriteUrl = this.getActionsSpriteUrl();
        } else {
            // Item icons are in items_sprite (default)
            spriteUrl = this.getItemsSpriteUrl();
        }

        if (!spriteUrl) {
            return;
        }

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '100%');
        svg.setAttribute('height', '100%');
        svg.setAttribute('viewBox', '0 0 100 100');
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        // Set both href and xlink:href for browser compatibility
        const spriteReference = `${spriteUrl}#${iconName}`;
        use.setAttribute('href', spriteReference);
        use.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', spriteReference);
        use.setAttribute('width', '100');
        use.setAttribute('height', '100');
        svg.appendChild(use);

        iconDiv.appendChild(svg);

        taskCard.style.position = 'relative';

        const taskContent = taskCard.querySelector(GAME.TASK_CONTENT);
        if (taskContent) {
            taskContent.style.zIndex = '1';
            taskContent.style.position = 'relative';
        }

        taskCard.appendChild(iconDiv);
    }

    /**
     * Remove icons from task card
     */
    removeIcons(taskCard) {
        const existingIcons = taskCard.querySelectorAll('.mwi-task-icon');
        existingIcons.forEach((icon) => icon.remove());
    }

    /**
     * Cleanup
     */
    cleanup() {
        if (this.characterSwitchingHandler) {
            dataManager.off('character_switching', this.characterSwitchingHandler);
            this.characterSwitchingHandler = null;
        }

        if (this.filterChangeHandler) {
            document.removeEventListener('mwi-task-icon-filter-changed', this.filterChangeHandler);
            this.filterChangeHandler = null;
        }

        this.observers.forEach((unregister) => unregister());
        this.observers = [];
        this.pendingIconPass = null;

        this.removeSpriteWarning();

        document.querySelectorAll('.mwi-task-icon').forEach((icon) => icon.remove());
        document.querySelectorAll('[data-mwi-task-processed]').forEach((card) => {
            card.removeAttribute('data-mwi-task-processed');
        });

        this.itemsByHrid = null;
        this.actionsByHrid = null;
        this.monstersByHrid = null;

        this.timerRegistry.clearAll();

        this.initialized = false;
    }

    disable() {
        this.cleanup();
    }
}

const taskIcons = new TaskIcons();

export default taskIcons;
