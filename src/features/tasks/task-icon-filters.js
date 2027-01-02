/**
 * Task Icon Filters
 *
 * Adds clickable filter icons to the task panel header for controlling
 * which task icons are displayed. Based on MWI Task Manager implementation.
 *
 * Features:
 * - Battle icon toggle for dungeon badges
 * - Individual dungeon toggles (5 dungeons)
 * - Visual state indication (opacity 1.0 = active, 0.3 = inactive)
 * - Task count badges on each icon
 * - Persistent filter state across sessions
 * - Event-driven updates when filters change
 */

import config from '../../core/config.js';
import storage from '../../core/storage.js';
import { t } from '../../core/i18n.js';
import { GAME } from '../../utils/selectors.js';
import { createMutationWatcher } from '../../utils/dom-observer-helpers.js';
import assetManifest from '../../utils/asset-manifest.js';
import { getActionName } from '../../utils/game-i18n.js';

const STORAGE_KEYS = {
    migration: 'taskIconsFiltersMigratedV1',
    battle: 'taskIconsFilterBattle',
    dungeonPrefix: 'taskIconsFilterDungeon:',
};

class TaskIconFilters {
    constructor() {
        this.filterIcons = new Map(); // Map of filter ID -> DOM element
        this.taskListObserver = null;
        this.filterBar = null;
        this.stateLoadPromise = null;
        this.manifestUrls = {}; // Sprite URLs from asset manifest
        this.state = {
            battle: true,
            dungeons: {},
        };

        // Dungeon configuration matching game data
        this.dungeonConfig = {
            '/actions/combat/chimerical_den': {
                id: 'chimerical_den',
                name: 'Chimerical Den',
            },
            '/actions/combat/sinister_circus': {
                id: 'sinister_circus',
                name: 'Sinister Circus',
            },
            '/actions/combat/enchanted_fortress': {
                id: 'enchanted_fortress',
                name: 'Enchanted Fortress',
            },
            '/actions/combat/pirate_cove': {
                id: 'pirate_cove',
                name: 'Pirate Cove',
            },
            '/actions/combat/constellation_temple': {
                id: 'constellation_temple',
                name: 'Constellation Temple',
            },
        };
    }

    loadState() {
        this.stateLoadPromise ??= this.loadStateInternal();
        return this.stateLoadPromise;
    }

    async loadStateInternal() {
        try {
            const migrated = await storage.get(STORAGE_KEYS.migration, 'settings', false);

            if (migrated) {
                await this.loadStateFromStorage();
            } else {
                this.loadStateFromLocalStorage();
                const migrated = await this.persistStateToStorage();
                if (migrated) {
                    await storage.set(STORAGE_KEYS.migration, true, 'settings', true);
                    this.clearLocalStorageState();
                }
            }
        } catch (error) {
            console.error('[TaskIconFilters] Failed to load filter state:', error);
        } finally {
            this.updateAllIconStates();
            this.dispatchFilterChange('init');
        }
    }

    loadStateFromLocalStorage() {
        const storedBattle = localStorage.getItem('mwi-taskIconsFilterBattle');
        this.state.battle = storedBattle === null || storedBattle === 'true';

        Object.values(this.dungeonConfig).forEach((dungeon) => {
            const stored = localStorage.getItem(`mwi-taskIconsFilter-${dungeon.id}`);
            this.state.dungeons[dungeon.id] = stored === 'true';
        });
    }

    async loadStateFromStorage() {
        const storedBattle = await storage.get(STORAGE_KEYS.battle, 'settings', true);
        this.state.battle = storedBattle === true;

        const dungeonEntries = Object.values(this.dungeonConfig).map(async (dungeon) => {
            const key = `${STORAGE_KEYS.dungeonPrefix}${dungeon.id}`;
            const enabled = await storage.get(key, 'settings', false);
            return { id: dungeon.id, enabled: enabled === true };
        });

        const results = await Promise.all(dungeonEntries);
        results.forEach(({ id, enabled }) => {
            this.state.dungeons[id] = enabled;
        });
    }

    async persistStateToStorage() {
        const battleSaved = await storage.set(STORAGE_KEYS.battle, this.state.battle, 'settings', true);

        const dungeonWrites = Object.values(this.dungeonConfig).map((dungeon) => {
            const key = `${STORAGE_KEYS.dungeonPrefix}${dungeon.id}`;
            return storage.set(key, this.state.dungeons[dungeon.id] === true, 'settings', true);
        });

        const dungeonResults = await Promise.all(dungeonWrites);
        return battleSaved && dungeonResults.every(Boolean);
    }

    clearLocalStorageState() {
        localStorage.removeItem('mwi-taskIconsFilterBattle');
        Object.values(this.dungeonConfig).forEach((dungeon) => {
            localStorage.removeItem(`mwi-taskIconsFilter-${dungeon.id}`);
        });
    }

    /**
     * Cleanup when feature is disabled
     */
    cleanup() {
        if (this.taskListObserver) {
            this.taskListObserver();
            this.taskListObserver = null;
        }

        if (this.filterBar) {
            this.filterBar.remove();
            this.filterBar = null;
        }

        this.filterIcons.clear();
    }

    /**
     * Add filter icon bar to task panel header
     * Called by task-sorter.js when task panel appears
     * @param {HTMLElement} headerElement - Task panel header element
     */
    async addFilterBar(headerElement) {
        if (headerElement.querySelector('[data-mwi-task-filters]')) {
            return;
        }

        // Ensure state is loaded before creating icons so persisted state is reflected
        await this.loadState();

        // Ensure manifest URLs are loaded before creating icons
        this.manifestUrls = await assetManifest.fetchManifest();

        // Find the task panel container to observe task list
        // DOM structure: Grandparent > TaskBoardInfo (parent) > TaskSlotCount (header)
        //                Grandparent > TaskList (sibling to TaskBoardInfo)
        // So we need to go up two levels to find the common container
        const panel = headerElement.parentElement?.parentElement;
        if (!panel) {
            console.warn('[TaskIconFilters] Could not find task panel grandparent');
            return;
        }

        this.filterBar = document.createElement('div');
        this.filterBar.setAttribute('data-mwi-task-filters', 'true');
        this.filterBar.style.gap = '8px';
        this.filterBar.style.alignItems = 'center';
        this.filterBar.style.marginLeft = '8px';

        const isEnabled = config.getSetting('taskIconsDungeons');
        this.filterBar.style.display = isEnabled ? 'flex' : 'none';

        // Create battle icon (combat icon is in misc_sprite)
        const battleIcon = this.createFilterIcon(
            'battle',
            t('taskIconFilters.battleFilterLabel'),
            'combat',
            () => this.getBattleFilterEnabled(),
            'misc'
        );
        this.filterBar.appendChild(battleIcon);
        this.filterIcons.set('battle', battleIcon);

        // Create dungeon icons (dungeon icons are in actions_sprite)
        Object.entries(this.dungeonConfig).forEach(([hrid, dungeon]) => {
            const dungeonIcon = this.createFilterIcon(
                dungeon.id,
                getActionName(hrid, dungeon.name),
                dungeon.id,
                () => this.getDungeonFilterEnabled(hrid),
                'actions'
            );
            this.filterBar.appendChild(dungeonIcon);
            this.filterIcons.set(dungeon.id, dungeonIcon);
        });

        // Insert filter bar after the task sort button (if it exists)
        const sortButton = headerElement.querySelector('[data-mwi-task-sort]');
        if (sortButton) {
            sortButton.parentNode.insertBefore(this.filterBar, sortButton.nextSibling);
        } else {
            headerElement.appendChild(this.filterBar);
        }

        this.updateCounts(panel);

        this.observeTaskList(panel);
    }

    /**
     * Create a clickable filter icon with count badge
     * @param {string} id - Unique identifier for this filter
     * @param {string} title - Tooltip text
     * @param {string} symbolId - Symbol ID in sprite
     * @param {Function} getEnabled - Function to check if filter is enabled
     * @param {string} spriteType - Sprite type: 'misc', 'actions', 'items' (default: 'actions')
     * @returns {HTMLElement} Filter icon container
     */
    createFilterIcon(id, title, symbolId, getEnabled, spriteType = 'actions') {
        const container = document.createElement('div');
        container.setAttribute('data-filter-id', id);
        container.style.position = 'relative';
        container.style.cursor = 'pointer';
        container.style.userSelect = 'none';
        container.title = title;

        const spriteUrl = this.manifestUrls[spriteType] || null;

        if (spriteUrl) {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('width', '24');
            svg.setAttribute('height', '24');
            svg.setAttribute('viewBox', '0 0 1024 1024');
            svg.style.display = 'block';
            svg.style.transition = 'opacity 0.2s';

            const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            use.setAttribute('href', `${spriteUrl}#${symbolId}`);
            svg.appendChild(use);
            container.appendChild(svg);
        }

        const countBadge = document.createElement('span');
        countBadge.setAttribute('data-count-badge', 'true');
        countBadge.style.position = 'absolute';
        countBadge.style.top = '-4px';
        countBadge.style.right = '-8px';
        countBadge.style.fontSize = '11px';
        countBadge.style.fontWeight = 'bold';
        countBadge.style.color = '#fff';
        countBadge.style.textShadow = '0 0 2px #000, 0 0 2px #000';
        countBadge.style.pointerEvents = 'none';
        countBadge.style.transition = 'opacity 0.2s';
        countBadge.textContent = '*0';
        container.appendChild(countBadge);

        container.addEventListener('click', () => {
            this.handleFilterClick(id);
        });

        this.updateIconState(container, getEnabled());

        return container;
    }

    /**
     * Handle filter icon click
     * @param {string} filterId - ID of the filter that was clicked
     */
    handleFilterClick(filterId) {
        if (filterId === 'battle') {
            const currentState = this.getBattleFilterEnabled();
            this.state.battle = !currentState;
            storage.set(STORAGE_KEYS.battle, this.state.battle, 'settings', true);
        } else {
            const dungeonHrid = Object.keys(this.dungeonConfig).find(
                (hrid) => this.dungeonConfig[hrid].id === filterId
            );
            if (dungeonHrid) {
                const currentState = this.getDungeonFilterEnabled(dungeonHrid);
                this.state.dungeons[filterId] = !currentState;
                const key = `${STORAGE_KEYS.dungeonPrefix}${filterId}`;
                storage.set(key, this.state.dungeons[filterId], 'settings', true);
            }
        }

        this.updateAllIconStates();

        this.dispatchFilterChange(filterId);
    }

    dispatchFilterChange(filterId) {
        document.dispatchEvent(
            new CustomEvent('mwi-task-icon-filter-changed', {
                detail: {
                    filterId,
                    battleEnabled: this.getBattleFilterEnabled(),
                },
            })
        );
    }

    /**
     * Update visual state of a filter icon
     * @param {HTMLElement} container - Filter icon container
     * @param {boolean} enabled - Whether filter is enabled
     */
    updateIconState(container, enabled) {
        const svg = container.querySelector('svg');
        const countBadge = container.querySelector('[data-count-badge]');

        // If SVG doesn't exist (sprite not loaded yet), skip update
        if (!svg || !countBadge) {
            return;
        }

        if (enabled) {
            svg.style.opacity = '1.0';
            countBadge.style.display = 'inline';
        } else {
            svg.style.opacity = '0.3';
            countBadge.style.display = 'none';
        }
    }

    /**
     * Update all icon states based on current config
     */
    updateAllIconStates() {
        const battleIcon = this.filterIcons.get('battle');
        if (battleIcon) {
            this.updateIconState(battleIcon, this.getBattleFilterEnabled());
        }

        Object.entries(this.dungeonConfig).forEach(([hrid, dungeon]) => {
            const dungeonIcon = this.filterIcons.get(dungeon.id);
            if (dungeonIcon) {
                this.updateIconState(dungeonIcon, this.getDungeonFilterEnabled(hrid));
            }
        });
    }

    /**
     * Update task counts on all filter icons
     * @param {HTMLElement} panel - Task panel container
     */
    updateCounts(panel) {
        const taskItems = panel.querySelectorAll(GAME.TASK_CARD);

        const counts = { battle: 0 };
        for (const dungeon of Object.values(this.dungeonConfig)) counts[dungeon.id] = 0;

        taskItems.forEach((taskItem) => {
            const isCombatTask = this.isTaskCombat(taskItem);

            if (isCombatTask) {
                counts.battle++;

                const dungeonType = this.getTaskDungeonType(taskItem);
                if (dungeonType && counts.hasOwnProperty(dungeonType)) {
                    counts[dungeonType]++;
                }
            }
        });

        this.filterIcons.forEach((icon, filterId) => {
            const count = counts[filterId] || 0;
            const countBadge = icon.querySelector('[data-count-badge]');
            if (countBadge) {
                countBadge.textContent = `*${count}`;
            }
        });
    }

    /**
     * Check if a task item is a combat task
     * @param {HTMLElement} taskItem - Task item element
     * @returns {boolean} True if this is a combat task
     */
    isTaskCombat(taskItem) {
        // Check for monster icon class added by task-icons.js to all combat tasks
        const monsterIcon = taskItem.querySelector('.mwi-task-icon-monster');
        return monsterIcon !== null;
    }

    /**
     * Get the dungeon type for a combat task
     * @param {HTMLElement} taskItem - Task item element
     * @returns {string|null} Dungeon ID or null if not a dungeon task
     */
    getTaskDungeonType(taskItem) {
        const badges = taskItem.querySelectorAll('.mwi-task-icon-dungeon svg use');

        for (const badge of badges) {
            const href = badge.getAttribute('href') || badge.getAttributeNS('http://www.w3.org/1999/xlink', 'href');

            if (!href) continue;

            for (const dungeon of Object.values(this.dungeonConfig)) {
                if (href.includes(dungeon.id)) {
                    return dungeon.id;
                }
            }
        }

        return null;
    }

    /**
     * Set up observer to watch for task list changes
     * @param {HTMLElement} panel - Task panel container
     */
    observeTaskList(panel) {
        const taskList = panel.querySelector(GAME.TASK_LIST);
        if (!taskList) {
            console.warn('[TaskIconFilters] Could not find task list');
            return;
        }

        if (this.taskListObserver) {
            this.taskListObserver();
        }

        this.taskListObserver = createMutationWatcher(
            taskList,
            () => {
                this.updateCounts(panel);
            },
            {
                childList: true,
                subtree: true,
            }
        );
    }

    /**
     * Check if battle filter is enabled
     * @returns {boolean} True if battle icons should be shown
     */
    getBattleFilterEnabled() {
        return this.state.battle !== false;
    }

    /**
     * Check if a specific dungeon filter is enabled
     * @param {string} dungeonHrid - Dungeon action HRID
     * @returns {boolean} True if this dungeon's badges should be shown
     */
    getDungeonFilterEnabled(dungeonHrid) {
        const dungeon = this.dungeonConfig[dungeonHrid];
        if (!dungeon) return false;

        return this.state.dungeons[dungeon.id] === true;
    }

    /**
     * Check if a specific dungeon badge should be shown
     * @param {string} dungeonHrid - Dungeon action HRID
     * @returns {boolean} True if badge should be shown
     */
    shouldShowDungeonBadge(dungeonHrid) {
        // Must have both battle toggle enabled AND specific dungeon toggle enabled
        return this.getBattleFilterEnabled() && this.getDungeonFilterEnabled(dungeonHrid);
    }
}

const taskIconFilters = new TaskIconFilters();
export default taskIconFilters;
