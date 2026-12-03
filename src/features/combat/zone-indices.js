/**
 * Combat Zone Indices
 * Shows index numbers on combat zone buttons and task cards
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import { getQuestFromTaskCard } from '../../utils/game-lookups.js';

// Compiled regex pattern (created once, reused for performance)
const REGEX_COMBAT_TASK = /(?:Kill|Defeat)\s*-\s*(.+)$/;

/**
 * ZoneIndices class manages zone index display on maps and tasks
 */
class ZoneIndices {
    constructor() {
        this.unregisterObserver = null; // Unregister function from centralized observer
        this.isActive = false;
        this.monsterZoneCache = null; // Cache monster name -> zone index mapping
        this.monsterHridZoneCache = null; // Cache monster hrid -> zone index mapping
        this.taskMapIndexEnabled = false;
        this.mapIndexEnabled = false;
        this.isInitialized = false;
    }

    /**
     * Setup setting change listener (always active, even when feature is disabled)
     */
    setupSettingListener() {
        // Listen for feature toggle changes
        config.onSettingChange('taskMapIndex', () => {
            this.taskMapIndexEnabled = config.getSetting('taskMapIndex');
            if (this.taskMapIndexEnabled || this.mapIndexEnabled) {
                this.initialize();
            } else {
                this.disable();
            }
        });

        config.onSettingChange('mapIndex', () => {
            this.mapIndexEnabled = config.getSetting('mapIndex');
            if (this.taskMapIndexEnabled || this.mapIndexEnabled) {
                this.initialize();
            } else {
                this.disable();
            }
        });

        config.onSettingChange('color_accent', () => {
            if (this.isInitialized) {
                this.refresh();
            }
        });
    }

    /**
     * Initialize zone indices feature
     */
    initialize() {
        // Check if either feature is enabled
        this.taskMapIndexEnabled = config.getSetting('taskMapIndex');
        this.mapIndexEnabled = config.getSetting('mapIndex');

        if (!this.taskMapIndexEnabled && !this.mapIndexEnabled) {
            return;
        }

        if (this.isInitialized) {
            return;
        }

        // Build monster->zone cache once on initialization
        if (this.taskMapIndexEnabled) {
            this.buildMonsterZoneCache();
        }

        // Register with centralized observer with debouncing enabled
        this.unregisterObserver = domObserver.register(
            'ZoneIndices',
            () => {
                if (this.taskMapIndexEnabled) {
                    this.addTaskIndices();
                }
                if (this.mapIndexEnabled) {
                    this.addMapIndices();
                }
            },
            {
                debounce: true,
                debounceDelay: 100, // Use centralized debouncing
                // Task cards and the combat zone list are the only places that get indices. Our own indices
                // sit inside them, so they must not wake us again.
                filter: (node) =>
                    !node.matches?.('span.script_taskMapIndex, span.script_mapIndex') &&
                    domObserver.touchesSelector(node, '[class*="RandomTask_"], [class*="CombatPanel_"]'),
            }
        );

        // Process existing elements
        if (this.taskMapIndexEnabled) {
            this.addTaskIndices();
        }
        if (this.mapIndexEnabled) {
            this.addMapIndices();
        }

        this.isActive = true;
        this.isInitialized = true;
    }

    /**
     * Build a cache of monster names to zone indices
     * Run once on initialization to avoid repeated traversals
     */
    buildMonsterZoneCache() {
        const gameData = dataManager.getInitClientData();
        if (!gameData) {
            return;
        }

        this.monsterZoneCache = new Map();
        this.monsterHridZoneCache = new Map();

        for (const action of Object.values(gameData.actionDetailMap)) {
            // Only check combat actions
            if (!action.hrid?.includes('/combat/')) {
                continue;
            }

            const categoryHrid = action.category;
            if (!categoryHrid) {
                continue;
            }

            const category = gameData.actionCategoryDetailMap[categoryHrid];
            const zoneIndex = category?.sortIndex;
            if (!zoneIndex) {
                continue;
            }

            // Cache action name -> zone index
            if (action.name) {
                this.monsterZoneCache.set(action.name.toLowerCase(), zoneIndex);
            }

            // Cache boss names -> zone index
            if (action.combatZoneInfo?.fightInfo?.bossSpawns) {
                for (const boss of action.combatZoneInfo.fightInfo.bossSpawns) {
                    const bossHrid = boss.combatMonsterHrid;
                    if (bossHrid) {
                        const bossName = bossHrid.replace('/monsters/', '').replace(/_/g, ' ');
                        this.monsterZoneCache.set(bossName.toLowerCase(), zoneIndex);
                    }
                }
            }

            // Cache every monster hrid (regular spawns + bosses) -> zone index.
            // Locale-independent, used directly when quest data is available.
            const spawns = action.combatZoneInfo?.fightInfo?.randomSpawnInfo?.spawns || [];
            const bosses = action.combatZoneInfo?.fightInfo?.bossSpawns || [];
            for (const spawn of [...spawns, ...bosses]) {
                const spawnHrid = spawn.combatMonsterHrid;
                if (
                    spawnHrid &&
                    (!this.monsterHridZoneCache.has(spawnHrid) || zoneIndex < this.monsterHridZoneCache.get(spawnHrid))
                ) {
                    this.monsterHridZoneCache.set(spawnHrid, zoneIndex);
                }
            }
        }
    }

    /**
     * Add zone indices to task cards
     * Shows "Z5" next to monster kill tasks
     */
    addTaskIndices() {
        // Find all task name elements
        const taskNameElements = document.querySelectorAll('div[class*="RandomTask_name"]');

        for (const nameElement of taskNameElements) {
            const existingIndex = nameElement.querySelector('span.script_taskMapIndex');
            const taskText = existingIndex
                ? nameElement.textContent.replace(existingIndex.textContent, '')
                : nameElement.textContent;

            // Resolve the task card's quest from the React fiber. A task is a combat task
            // iff its quest carries a monsterHrid - this is locale-independent.
            const card = nameElement.closest('[class*="RandomTask_randomTask"]');
            const quest = card ? getQuestFromTaskCard(card) : null;

            let monsterHrid = null;
            if (quest) {
                monsterHrid = quest.monsterHrid || null;
                if (!monsterHrid) {
                    existingIndex?.remove();
                    continue; // Quest resolved - this is a non-combat (skilling) task
                }
            } else {
                // Fiber quest unavailable - fall back to parsing the monster name suffix from
                // the card text and resolving it via the locale-aware monster name lookup.
                const monsterName = this.parseCombatTaskSuffix(taskText);
                monsterHrid = monsterName ? dataManager.getMonsterHridFromName(monsterName) : null;
                if (!monsterHrid) {
                    existingIndex?.remove();
                    continue;
                }
            }

            // Find the combat zone for this monster (prefer the hrid cache, fall back to
            // the display-name cache)
            let zoneIndex = this.getZoneIndexForMonsterHrid(monsterHrid);
            if (!zoneIndex) {
                const monsterDetailName = dataManager.getInitClientData()?.combatMonsterDetailMap?.[monsterHrid]?.name;
                if (monsterDetailName) {
                    zoneIndex = this.getZoneIndexForMonster(monsterDetailName);
                }
            }

            // Only touch the DOM when the index changes (a reroll), so an unchanged card causes no mutation
            if (existingIndex?.textContent === `Z${zoneIndex}`) {
                continue;
            }
            existingIndex?.remove();

            if (zoneIndex) {
                // Add index to the name element
                nameElement.insertAdjacentHTML(
                    'beforeend',
                    `<span class="script_taskMapIndex" style="margin-left: 4px; color: ${config.SCRIPT_COLOR_MAIN};">Z${zoneIndex}</span>`
                );
            }
        }
    }

    /**
     * Add sequential indices to combat zone buttons on maps page
     * Shows "1. Zone Name", "2. Zone Name", etc.
     */
    addMapIndices() {
        // Find all combat zone tab buttons
        // Target the vertical tabs in the combat panel
        const buttons = document.querySelectorAll(
            'div.MainPanel_subPanelContainer__1i-H9 div.CombatPanel_tabsComponentContainer__GsQlg div.MuiTabs-root.MuiTabs-vertical button.MuiButtonBase-root.MuiTab-root span.MuiBadge-root'
        );

        if (buttons.length === 0) {
            return;
        }

        let index = 1;
        for (const button of buttons) {
            // Skip if already has index
            if (button.querySelector('span.script_mapIndex')) {
                continue;
            }

            // Add index at the beginning
            button.insertAdjacentHTML(
                'afterbegin',
                `<span class="script_mapIndex" style="color: ${config.SCRIPT_COLOR_MAIN};">${index}. </span>`
            );

            index++;
        }
    }

    /**
     * Extract the monster name suffix from a combat task's name text.
     * English clients render "Kill - X"/"Defeat - X"; translated clients render
     * "<localized defeat label> - <monster name>". The separator is the only stable
     * part, so the generic fallback takes the suffix after the last dash. Callers verify
     * the suffix against combatMonsterDetailMap, so skilling "Skill - Action" names that
     * aren't monsters resolve to null there.
     * @param {string} taskText - Task name element text
     * @returns {string|null} Monster name suffix or null if no dash separator is present
     */
    parseCombatTaskSuffix(taskText) {
        const englishMatch = taskText.match(REGEX_COMBAT_TASK);
        if (englishMatch) {
            return englishMatch[1].trim();
        }

        const localizedMatch = taskText.match(/^[^-－–—]+[-－–—]\s*(.+)$/);
        return localizedMatch ? localizedMatch[1].trim() : null;
    }

    /**
     * Get zone index for a monster HRID
     * @param {string} monsterHrid - Monster HRID (e.g., "/monsters/rat")
     * @returns {number|null} Zone index or null if not found
     */
    getZoneIndexForMonsterHrid(monsterHrid) {
        return this.monsterHridZoneCache?.get(monsterHrid) || null;
    }

    /**
     * Get zone index for a monster name
     * @param {string} monsterName - Monster display name
     * @returns {number|null} Zone index or null if not found
     */
    getZoneIndexForMonster(monsterName) {
        // Use cache if available
        if (this.monsterZoneCache) {
            return this.monsterZoneCache.get(monsterName.toLowerCase()) || null;
        }

        // Fallback to direct lookup if cache not built (shouldn't happen)
        const gameData = dataManager.getInitClientData();
        if (!gameData) {
            return null;
        }

        const normalizedName = monsterName.toLowerCase();

        for (const action of Object.values(gameData.actionDetailMap)) {
            if (!action.hrid?.includes('/combat/')) {
                continue;
            }

            if (action.name?.toLowerCase() === normalizedName) {
                const categoryHrid = action.category;
                if (categoryHrid) {
                    const category = gameData.actionCategoryDetailMap[categoryHrid];
                    if (category?.sortIndex) {
                        return category.sortIndex;
                    }
                }
            }

            if (action.combatZoneInfo?.fightInfo?.bossSpawns) {
                for (const boss of action.combatZoneInfo.fightInfo.bossSpawns) {
                    const bossHrid = boss.combatMonsterHrid;
                    if (bossHrid) {
                        const bossName = bossHrid.replace('/monsters/', '').replace(/_/g, ' ');
                        if (bossName === normalizedName) {
                            const categoryHrid = action.category;
                            if (categoryHrid) {
                                const category = gameData.actionCategoryDetailMap[categoryHrid];
                                if (category?.sortIndex) {
                                    return category.sortIndex;
                                }
                            }
                        }
                    }
                }
            }
        }

        return null;
    }

    /**
     * Refresh colors (called when settings change)
     */
    refresh() {
        // Update all existing zone index spans with new color
        const taskIndices = document.querySelectorAll('span.script_taskMapIndex');
        taskIndices.forEach((span) => {
            span.style.color = config.COLOR_ACCENT;
        });

        const mapIndices = document.querySelectorAll('span.script_mapIndex');
        mapIndices.forEach((span) => {
            span.style.color = config.COLOR_ACCENT;
        });
    }

    /**
     * Disable the feature
     */
    disable() {
        if (this.unregisterObserver) {
            this.unregisterObserver();
            this.unregisterObserver = null;
        }

        // Remove all added indices
        const taskIndices = document.querySelectorAll('span.script_taskMapIndex');
        for (const span of taskIndices) {
            span.remove();
        }

        const mapIndices = document.querySelectorAll('span.script_mapIndex');
        for (const span of mapIndices) {
            span.remove();
        }

        // Clear cache
        this.monsterZoneCache = null;
        this.monsterHridZoneCache = null;
        this.isActive = false;
        this.isInitialized = false;
    }
}

const zoneIndices = new ZoneIndices();

zoneIndices.setupSettingListener();

export default zoneIndices;
