/**
 * Labyrinth Clear Rate Calculator
 * Shows expected clear time and success rate on labyrinth skilling and combat room tiles.
 */

import config from '../../core/config.js';
import domObserver from '../../core/dom-observer.js';
import dataManager from '../../core/data-manager.js';
import webSocketHook from '../../core/websocket.js';
import { t } from '../../core/i18n.js';
import { buildPlayerDTO, buildGameDataPayload, applyLoadoutSnapshotToDTO } from '../combat-sim/combat-sim-adapter.js';
import { runLabyrinthAttempts, mergeLabyrinthResults, getAttemptWorkerCount } from '../combat-sim/combat-sim-runner.js';
import { typeIntoReactInput } from '../../utils/react-input.js';
import loadoutState from '../../core/loadout-state.js';
import storage from '../../core/storage.js';
import { addStyles, removeStyles } from '../../utils/dom.js';
import { getMonsterName, translateGameName } from '../../utils/game-i18n.js';
import { formatFixed } from '../../utils/formatters.js';

const ROOM_DURATION = 120;
const BASE_SKILLING_TIME = 10;
const BASE_ENHANCING_TIME = 8;
const UPGRADE_STEP = 0.01;
const UPGRADE_SUCCESS_STEP = 0.005;
const BASE_SKILLING_SUCCESS = 0.7;
const BADGE_CLASS = 'mwi-labyrinth-clear';
const GRID_BADGE_CLASS = 'mwi-labyrinth-grid-clear';
const GRID_BADGE_STYLE_ID = 'mwi-labyrinth-grid-clear-style';
const RECOMMEND_CLASS = 'mwi-labyrinth-recommend';
const OFFSET_INPUT_CLASS = 'mwi-labyrinth-offset';
// Native MWI accepts skip thresholds from -999 through 999
const MAX_SKIP_THRESHOLD = 999;
// A quick probe whose expected time is this close to the max time is too noisy to call
const TIME_DECISIVE_MARGIN = 0.15;
const RECOMMEND_CONTROLS_CLASS = 'mwi-labyrinth-recommend-controls';
const RECOMMEND_CONTROLS_SENTINEL_CLASS = 'mwi-labyrinth-recommend-controls-sentinel';
const AUTOMATION_ROW_STYLE_ID = 'mwi-labyrinth-automation-row-style';
const APPLY_SKIP_BUTTON_ID = 'mwi-apply-skip-btn';
const LIVE_PROGRESS_CLASS = 'mwi-labyrinth-live-progress';
const LIVE_PROGRESS_STALE_MS = 5000;
// Combat-sim attempts per room for tile badges and Recommend. Each attempt is an independent
// fight (win, death, or a 120s timeout); a run stops early once the clear chance is precise enough.
const DEFAULT_SIM_ATTEMPTS = 1000;
const MIN_SIM_ATTEMPTS = 50;
const MAX_SIM_ATTEMPTS = 5000;
// Recommend first probes each room with this many attempts and only reruns at the full count when
// the quick result is not already clearly above or below the target.
const QUICK_PROBE_ATTEMPTS = 100;
// Attempts each worker runs per round; the precision check happens between rounds.
const ATTEMPTS_PER_WORKER_ROUND = 40;
// A run stops once the 95% interval on the clear chance is this narrow (half-width, 0-1).
const PRECISION_HALF_WIDTH = 0.03;
const WILSON_Z_95 = 1.96;
// Failsafe only - the normal release is the setting_updated confirmation that follows the user's
// own click on the row's real Save button (TLA-061/TLA-062). Generous because, unlike an
// automated click, this now waits on a human noticing and clicking - a short deadline tuned for
// network latency would release (and misleadingly re-enable Apply Skip for a different room)
// while the user is still right there about to click.
const APPLY_SKIP_TIMEOUT_MS = 30000;

// The room grid (the maze the player actually navigates) renders each tile at ~2.875rem, so the
// badge has to be a tiny absolutely-positioned corner overlay rather than the inline text used
// next to the Automation tab's skip-threshold rows.
const GRID_BADGE_CSS = `
[class*="LabyrinthPanel_roomCell"] {
    position: relative;
}
.${GRID_BADGE_CLASS} {
    position: absolute;
    right: 1px;
    bottom: 1px;
    z-index: 5;
    max-width: calc(100% - 2px);
    padding: 0 3px;
    border-radius: 3px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    text-shadow: 0 1px 1px rgba(0, 0, 0, 0.55);
    font-size: 9px;
    font-weight: 700;
    line-height: 1.2;
    text-align: right;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: default;
    user-select: none;
}
`;

// Pins the clear-rate/recommendation badges to a deterministic visual position within the
// Automation tab's per-room skip-threshold cell, independent of DOM insertion order. Without an
// explicit `order`, these badges' position relative to the native threshold/Edit content is
// whatever order React last re-inserted things in (it can reorder its own children across an
// Edit/Save cycle), which visibly reshuffles the row. Native content is left unset (defaults to
// `order: 0`), so it always sorts first regardless of mutation timing. Declared here (not only in
// labyrinth-best-level.js, which adds the same `display: flex` + `.mwi-labyrinth-best { order: 99 }`
// pair) so this ordering holds even when that other feature is disabled.
const AUTOMATION_ROW_CSS = `
[class*="LabyrinthPanel_skipThreshold"] {
    display: flex;
    align-items: center;
}
.${BADGE_CLASS} {
    order: 98;
    min-width: 6.5em;
    text-align: right;
}
.${OFFSET_INPUT_CLASS} {
    order: 97;
}
.${RECOMMEND_CLASS} {
    order: 100;
    min-width: 5.5em;
    text-align: right;
}
[class*="LabyrinthPanel_skipThreshold"] > span:first-child {
    display: inline-block;
    min-width: 3.5em;
    text-align: right;
}
`;

/**
 * 95% Wilson score interval for a win rate.
 * @param {number} wins
 * @param {number} attempts
 * @returns {{low: number, high: number}}
 */
function wilsonInterval(wins, attempts) {
    if (!(attempts > 0)) return { low: 0, high: 1 };
    const p = wins / attempts;
    const z2 = WILSON_Z_95 * WILSON_Z_95;
    const denom = 1 + z2 / attempts;
    const centre = (p + z2 / (2 * attempts)) / denom;
    const margin = (WILSON_Z_95 * Math.sqrt((p * (1 - p)) / attempts + z2 / (4 * attempts * attempts))) / denom;
    return { low: Math.max(0, centre - margin), high: Math.min(1, centre + margin) };
}

/**
 * Whether a combat sim result is already clearly above or below the target clear rate, so
 * running it longer cannot change which side of the target it lands on.
 * @param {{wins?: number, attempts?: number}} result
 * @param {number} targetRate - 0..1
 * @returns {boolean}
 */
function isClearRateDecisive(result, targetRate) {
    if (!result || !(result.attempts > 0)) return false;
    const { low, high } = wilsonInterval(result.wins || 0, result.attempts);
    return low >= targetRate || high < targetRate;
}

/**
 * Whether a result is clearly inside or outside the max expected time, so running it longer
 * cannot change which side it lands on. Always true when there is no limit.
 * @param {{expectedSeconds?: number}} result
 * @param {number} maxSeconds - 0 for no limit
 * @returns {boolean}
 */
function isClearTimeDecisive(result, maxSeconds) {
    if (!(maxSeconds > 0)) return true;
    const seconds = result?.expectedSeconds;
    if (!(seconds >= 0)) return true;
    if (!Number.isFinite(seconds)) return true;
    return Math.abs(seconds - maxSeconds) > maxSeconds * TIME_DECISIVE_MARGIN;
}

/**
 * Parse the Max Time box: m:ss, or plain seconds. Anything else, or blank, means no limit.
 * @param {string} text
 * @returns {number} Seconds, 0 for no limit
 */
function parseClearTime(text) {
    const value = String(text ?? '').trim();
    const minutes = value.match(/^(\d+):(\d{1,2})$/);
    if (minutes) return Number(minutes[1]) * 60 + Number(minutes[2]);
    return /^\d+$/.test(value) ? Number(value) : 0;
}

/**
 * @param {number} seconds - 0 for no limit
 * @returns {string} m:ss, or blank for no limit
 */
function formatClearTimeInput(seconds) {
    if (!(seconds > 0)) return '';
    return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
}

/**
 * Whether the clear chance is already known tightly enough (95% interval half-width within
 * PRECISION_HALF_WIDTH) that more attempts would not visibly change the badge.
 * @param {{wins?: number, attempts?: number}} result
 * @returns {boolean}
 */
function isClearRatePrecise(result) {
    if (!result || !(result.attempts > 0)) return false;
    const { low, high } = wilsonInterval(result.wins || 0, result.attempts);
    return (high - low) / 2 <= PRECISION_HALF_WIDTH;
}

class LabyrinthClearRate {
    constructor() {
        this.isInitialized = false;
        this.unregisterHandlers = [];
        this.roomData = null;
        this.wsHandler = null;
        this.combatCache = new Map();
        this.simQueue = [];
        this.simRunning = false;
        this.loadoutRevision = 0;
        this.recommendations = new Map();
        this.recommendRunning = false;
        this._recommendTargetPct = 70;
        this._recommendMaxSeconds = 0;
        // roomHrid -> which limit ('rate', 'time' or 'both') stopped the level just above its recommendation
        this.recommendLimits = new Map();
        // roomHrid -> levels added to that room's recommended threshold
        this.roomOffsets = new Map();
        // Non-null exactly while one Apply Skip save is awaiting its authoritative setting_updated
        // confirmation - doubles as the one-save-in-flight reentrancy guard (TLA-048).
        this._pendingSelfAppliedKey = null;
        this._pendingSelfAppliedValue = null;
        this._pendingSelfAppliedTimeout = null;
        // The real Save button currently wearing the Apply Skip button's look/position while a
        // save is in flight (TLA-062 swap), and its original inline style for exact restoration.
        this._pendingSaveButton = null;
        this._pendingSaveButtonOriginalStyle = null;
        this._pendingSaveButtonPositionInterval = null;
        this.liveProgressHandler = null;
        this.liveProgressTimeout = null;
        this._recommendControlsPositionInterval = null;
        // combat-sim-runner.js keeps one module-level worker slot and cancels any in-flight run
        // whenever a new one starts. runRecommendations()'s sequential binary search and
        // processSimQueue()'s DOM-triggered badge fills are two independent async loops that both
        // call computeCombatClear() -> runLabyrinthAttempts(); without serializing them here,
        // whichever starts second silently cancels the other's in-flight worker (surfaces as
        // "Error: Cancelled" and corrupts the cancelled call's result to a false 0% clear chance
        // instead of throwing). Longer sims widen this race window.
        this._simChain = Promise.resolve();
    }

    /**
     * The room-tile badges/recommendations and the live clear chance are independent features
     * with independent settings, so each half starts on its own toggle.
     */
    initialize() {
        this.initializeClearRate();
        this.initializeLiveProgress();
    }

    initializeClearRate() {
        if (!config.getSetting('labyrinthClearRate')) {
            return;
        }

        if (this.isInitialized) {
            return;
        }

        addStyles(GRID_BADGE_CSS, GRID_BADGE_STYLE_ID);
        addStyles(AUTOMATION_ROW_CSS, AUTOMATION_ROW_STYLE_ID);

        this.wsHandler = (data) => this.onLabyrinthUpdated(data);
        webSocketHook.on('labyrinth_updated', this.wsHandler);

        this.settingHandler = (data) => {
            const selfKey = this._pendingSelfAppliedKey;
            const selfValue = this._pendingSelfAppliedValue;
            this._releasePendingApply();

            // Our own Apply Skip save also fires setting_updated -- only skip the invalidation
            // when this event actually confirms that exact save (matched by key AND value), so
            // unrelated setting changes (crate hrid, other rooms edited manually, etc.) still
            // correctly invalidate stale recommendations as before.
            const isSelfTriggeredSkipSave =
                selfKey !== null && data?.characterSetting && data.characterSetting[selfKey] === selfValue;

            this.combatCache.clear();
            if (!isSelfTriggeredSkipSave) {
                this.recommendations.clear();
            }
            this.injectOverlays();
        };
        webSocketHook.on('setting_updated', this.settingHandler);

        this.loadoutsHandler = () => {
            this.loadoutRevision += 1;
            this.combatCache.clear();
            this.recommendations.clear();
            this.injectOverlays();
        };
        loadoutState.onUpdate(this.loadoutsHandler);

        const unregister = domObserver.onClass(
            'LabyrinthClearRate',
            ['LabyrinthPanel_skipThreshold', 'LabyrinthPanel_roomCell'],
            () => this.injectOverlays()
        );
        this.unregisterHandlers.push(unregister);

        setTimeout(() => this.injectOverlays(), 500);
        this.loadRoomOffsets();

        this.isInitialized = true;
    }

    initializeLiveProgress() {
        if (!config.getSetting('labyrinthLiveProgress')) {
            return;
        }

        if (this.liveProgressHandler) {
            return;
        }

        this.liveProgressHandler = (data) => this.onLiveProgress(data);
        webSocketHook.on('labyrinth_room_progress', this.liveProgressHandler);
    }

    disable() {
        if (this.wsHandler) {
            webSocketHook.off('labyrinth_updated', this.wsHandler);
            this.wsHandler = null;
        }

        if (this.settingHandler) {
            webSocketHook.off('setting_updated', this.settingHandler);
            this.settingHandler = null;
        }

        if (this.loadoutsHandler) {
            loadoutState.offUpdate(this.loadoutsHandler);
            this.loadoutsHandler = null;
        }

        if (this.liveProgressHandler) {
            webSocketHook.off('labyrinth_room_progress', this.liveProgressHandler);
            this.liveProgressHandler = null;
        }

        this.clearLiveProgress();

        if (this._recommendControlsPositionInterval) {
            clearInterval(this._recommendControlsPositionInterval);
            this._recommendControlsPositionInterval = null;
        }

        removeStyles(GRID_BADGE_STYLE_ID);
        removeStyles(AUTOMATION_ROW_STYLE_ID);

        this.unregisterHandlers.forEach((fn) => fn());
        this.unregisterHandlers = [];

        document.querySelectorAll(`.${BADGE_CLASS}`).forEach((el) => el.remove());
        document.querySelectorAll(`.${GRID_BADGE_CLASS}`).forEach((el) => el.remove());
        document.querySelectorAll(`.${RECOMMEND_CLASS}`).forEach((el) => el.remove());
        document.querySelectorAll(`.${OFFSET_INPUT_CLASS}`).forEach((el) => el.remove());
        document.querySelectorAll(`.${RECOMMEND_CONTROLS_CLASS}`).forEach((el) => el.remove());
        document.querySelectorAll(`.${RECOMMEND_CONTROLS_SENTINEL_CLASS}`).forEach((el) => el.remove());
        document.querySelectorAll(`.${LIVE_PROGRESS_CLASS}`).forEach((el) => el.remove());

        this.roomData = null;
        this.loadoutRevision += 1;
        this.combatCache.clear();
        this.simQueue = [];
        this.simRunning = false;
        this._simChain = Promise.resolve();
        this.recommendations.clear();
        this.recommendRunning = false;
        this._releasePendingApply();
        this.isInitialized = false;
    }

    onLabyrinthUpdated(data) {
        const roomData = data.labyrinth?.roomData;
        if (roomData) {
            this.roomData = roomData;
            this.injectOverlays();
        }
    }

    /**
     * Get labyrinth upgrade levels from characterInfo
     */
    getLabyrinthUpgrades() {
        const info = dataManager.characterData?.characterInfo;
        if (!info) return { speed: 0, efficiency: 0, success: 0, doubleProgress: 0 };

        return {
            speed: Math.max(0, Math.floor(Number(info.labyrinthSkillActionSpeedLevel) || 0)),
            efficiency: Math.max(0, Math.floor(Number(info.labyrinthSkillingEfficiencyLevel) || 0)),
            success: Math.max(0, Math.floor(Number(info.labyrinthSkillingSuccessLevel) || 0)),
            doubleProgress: Math.max(0, Math.floor(Number(info.labyrinthSkillingDoubleProgressLevel) || 0)),
        };
    }

    /**
     * Get crate buff arrays for all equipped crates
     */
    getCrateBuffs() {
        const labyrinth = dataManager.characterData?.labyrinth;
        const setting = dataManager.characterData?.characterSetting;
        const gameData = dataManager.getInitClientData();
        if (!gameData?.labyrinthCrateDetailMap) return [];

        const crateHrids = [
            labyrinth?.teaCrateItemHrid || setting?.labyrinthTeaCrateHrid || '',
            labyrinth?.coffeeCrateItemHrid || setting?.labyrinthCoffeeCrateHrid || '',
            labyrinth?.foodCrateItemHrid || setting?.labyrinthFoodCrateHrid || '',
        ];

        const allBuffs = [];
        for (const hrid of crateHrids) {
            if (!hrid) continue;
            const buffs = gameData.labyrinthCrateDetailMap[hrid];
            if (Array.isArray(buffs)) {
                allBuffs.push(...buffs);
            }
        }
        return allBuffs;
    }

    /**
     * Get crate buffs for combat rooms (coffee + food only, no tea)
     */
    getCombatCrateBuffs() {
        const labyrinth = dataManager.characterData?.labyrinth;
        const setting = dataManager.characterData?.characterSetting;
        const gameData = dataManager.getInitClientData();
        if (!gameData?.labyrinthCrateDetailMap) return [];

        const crateHrids = [
            labyrinth?.coffeeCrateItemHrid || setting?.labyrinthCoffeeCrateHrid || '',
            labyrinth?.foodCrateItemHrid || setting?.labyrinthFoodCrateHrid || '',
        ];

        const allBuffs = [];
        for (const hrid of crateHrids) {
            if (!hrid) continue;
            const buffs = gameData.labyrinthCrateDetailMap[hrid];
            if (Array.isArray(buffs)) {
                allBuffs.push(...buffs);
            }
        }
        return allBuffs;
    }

    /**
     * Get crate buffs for tea crate only (used for room-assignment effective level)
     */
    getTeaCrateBuffs() {
        const labyrinth = dataManager.characterData?.labyrinth;
        const setting = dataManager.characterData?.characterSetting;
        const gameData = dataManager.getInitClientData();
        if (!gameData?.labyrinthCrateDetailMap) return [];

        const teaHrid = labyrinth?.teaCrateItemHrid || setting?.labyrinthTeaCrateHrid || '';
        if (!teaHrid) return [];

        const buffs = gameData.labyrinthCrateDetailMap[teaHrid];
        return Array.isArray(buffs) ? buffs : [];
    }

    /**
     * Get the labyrinth loadout ID for a skill from characterSetting
     */
    getSkillingLoadoutId(skillHrid) {
        const charSetting = dataManager.characterData?.characterSetting;
        if (!charSetting) return 0;

        const skillId = skillHrid.replace('/skills/', '');
        const pascal = skillId.charAt(0).toUpperCase() + skillId.slice(1);
        return Number(charSetting[`labyrinthLoadout${pascal}`]) || 0;
    }

    /**
     * Compute equipment noncombat stat buffs from a loadout snapshot's equipment.
     * Replicates the reference's buildLoadoutNoncombatStatTotals + buildSkillingEquipmentBuffsFromTotals.
     * @param {number} loadoutId - Loadout ID
     * @param {string} skillId - e.g. "milking"
     * @returns {Array} Array of buff-like objects with typeHrid and flatBoost/ratioBoost
     */
    getLoadoutEquipmentBuffs(loadoutId, skillId) {
        const snapshot = loadoutState.getUsableSnapshotById(loadoutId);
        if (!snapshot) return null;
        if (!snapshot.equipment?.length) return [];

        const gameData = dataManager.getInitClientData();
        // A configured saved loadout is an explicit calculation input. If Toolasha cannot
        // resolve metadata for one of its equipment entries, fail closed instead of silently
        // simulating a partial/naked loadout while reporting the saved loadout as used.
        if (!gameData?.itemDetailMap) return null;

        const enhTable = gameData.enhancementLevelTotalBonusMultiplierTable || {};
        const toolSlot = `/item_locations/${skillId}_tool`;

        const totals = {};
        for (const equip of snapshot.equipment) {
            if (!equip.itemHrid || !equip.itemLocationHrid) return null;

            // Filter tool slots: only include the tool slot matching this skill
            if (equip.itemLocationHrid.endsWith('_tool') && equip.itemLocationHrid !== toolSlot) {
                continue;
            }

            const itemDetail = gameData.itemDetailMap[equip.itemHrid];
            const equipDetail = itemDetail?.equipmentDetail;
            if (!equipDetail) return null;

            const baseStats = equipDetail.noncombatStats || {};
            const enhStats = equipDetail.noncombatEnhancementBonuses || {};
            if (!Number.isFinite(equip.enhancementLevel)) return null;
            const enhLevel = equip.enhancementLevel;
            const enhMultiplier = enhTable[enhLevel] ?? enhLevel;

            for (const [key, value] of Object.entries(baseStats)) {
                if (!Number.isFinite(value)) continue;
                totals[key] = (totals[key] || 0) + value;
            }
            for (const [key, value] of Object.entries(enhStats)) {
                if (!Number.isFinite(value)) continue;
                totals[key] = (totals[key] || 0) + value * enhMultiplier;
            }
        }

        // Convert totals to buff array matching the format expected by applyBuff
        const buffs = [];
        const actionSpeed = (totals[`${skillId}Speed`] || 0) + (totals.skillingSpeed || 0);
        const efficiency = (totals[`${skillId}Efficiency`] || 0) + (totals.skillingEfficiency || 0);
        const success =
            (totals[`${skillId}Success`] || 0) +
            (totals[`${skillId}ChallengeSuccess`] || 0) +
            (totals.skillingChallengeSuccess || 0);
        const doubleProgress = totals.skillingChallengeDoubleProgress || 0;
        const gathering = totals.gatheringQuantity || 0;

        if (actionSpeed) buffs.push({ typeHrid: '/buff_types/action_speed', flatBoost: actionSpeed, ratioBoost: 0 });
        if (efficiency) buffs.push({ typeHrid: '/buff_types/efficiency', flatBoost: efficiency, ratioBoost: 0 });
        if (success) buffs.push({ typeHrid: `/buff_types/${skillId}_success`, flatBoost: 0, ratioBoost: success });
        if (gathering) buffs.push({ typeHrid: '/buff_types/gathering', flatBoost: gathering, ratioBoost: 0 });
        if (doubleProgress) {
            buffs.push({ typeHrid: '/buff_types/labyrinth_double_progress', flatBoost: doubleProgress, ratioBoost: 0 });
        }

        return buffs;
    }

    /**
     * Aggregate all buff sources into skilling metrics for a given skill
     * @param {string} skillId - e.g. "woodcutting"
     * @param {string} actionTypeHrid - e.g. "/action_types/woodcutting"
     */
    getSkillingMetrics(skillId, actionTypeHrid) {
        const metrics = {
            skillLevelBonus: 0,
            efficiencyBonus: 0,
            actionSpeedBonus: 0,
            successBonus: 0,
            doubleProgressBonus: 0,
            gatheringBonus: 0,
        };
        const charData = dataManager.characterData;
        if (!charData) return metrics;

        const skillLevelType = `/buff_types/${skillId}_level`;
        const skillSuccessType = `/buff_types/${skillId}_success`;

        // Equipment buffs come from the labyrinth loadout, not currently worn gear
        const loadoutId = this.getSkillingLoadoutId(`/skills/${skillId}`);
        const loadoutEquipBuffs = loadoutId ? this.getLoadoutEquipmentBuffs(loadoutId, skillId) : null;
        if (loadoutId && loadoutEquipBuffs === null) return null;

        const buffSources = [
            loadoutEquipBuffs || charData.equipmentActionTypeBuffsMap?.[actionTypeHrid],
            charData.communityActionTypeBuffsMap?.[actionTypeHrid],
            charData.houseActionTypeBuffsMap?.[actionTypeHrid],
            charData.guildActionTypeBuffsMap?.[actionTypeHrid],
            charData.achievementActionTypeBuffsMap?.[actionTypeHrid],
            charData.mooPassActionTypeBuffsMap?.[actionTypeHrid],
        ];

        for (const buffs of buffSources) {
            if (!Array.isArray(buffs)) continue;
            for (const buff of buffs) {
                if (!buff?.typeHrid) continue;
                const amount = (buff.flatBoost || 0) + (buff.ratioBoost || 0);
                if (amount === 0) continue;
                this.applyBuff(metrics, buff.typeHrid, amount, skillLevelType, skillSuccessType, skillId);
            }
        }

        // Challenge stats from worn gear are not sent as buffs, only as noncombat stats. A loadout
        // already includes its own gear's above.
        if (!loadoutId) {
            const stats = charData.noncombatStats || {};
            metrics.successBonus += (stats[`${skillId}ChallengeSuccess`] || 0) + (stats.skillingChallengeSuccess || 0);
            metrics.doubleProgressBonus += stats.skillingChallengeDoubleProgress || 0;
        }

        const crateBuffs = this.getCrateBuffs();
        for (const buff of crateBuffs) {
            if (!buff?.typeHrid) continue;
            const amount = (buff.flatBoost || 0) + (buff.ratioBoost || 0);
            if (amount === 0) continue;
            this.applyBuff(metrics, buff.typeHrid, amount, skillLevelType, skillSuccessType, skillId);
        }

        const upgrades = this.getLabyrinthUpgrades();
        metrics.actionSpeedBonus += upgrades.speed * UPGRADE_STEP;
        metrics.efficiencyBonus += upgrades.efficiency * UPGRADE_STEP;
        metrics.successBonus += upgrades.success * UPGRADE_SUCCESS_STEP;
        metrics.doubleProgressBonus += upgrades.doubleProgress * UPGRADE_STEP;

        return metrics;
    }

    /**
     * Apply a single buff to metrics based on its type
     */
    applyBuff(metrics, typeHrid, amount, skillLevelType, skillSuccessType, skillId) {
        if (typeHrid === skillLevelType) {
            metrics.skillLevelBonus += amount;
        } else if (typeHrid === '/buff_types/efficiency') {
            metrics.efficiencyBonus += amount;
        } else if (typeHrid === '/buff_types/action_speed') {
            metrics.actionSpeedBonus += amount;
        } else if (typeHrid === '/buff_types/labyrinth_double_progress') {
            metrics.doubleProgressBonus += amount;
        } else if (typeHrid === '/buff_types/success_rate' || typeHrid === skillSuccessType) {
            metrics.successBonus += amount;
        } else if (
            (typeHrid === '/buff_types/gathering' &&
                (skillId === 'milking' || skillId === 'foraging' || skillId === 'woodcutting')) ||
            (typeHrid === '/buff_types/gourmet' && (skillId === 'cooking' || skillId === 'brewing'))
        ) {
            metrics.gatheringBonus += amount;
        }
    }

    /**
     * Compute clear stats for a non-enhancing skilling room
     */
    computeSkillingClear(skillHrid, roomLevel) {
        const skillId = skillHrid.replace('/skills/', '');
        const actionTypeHrid = `/action_types/${skillId}`;
        const metrics = this.getSkillingMetrics(skillId, actionTypeHrid);
        if (!metrics) {
            return {
                clearChance: 0,
                expectedSeconds: Infinity,
                error: t('labyrinthClearRate.errorLoadoutUnavailable'),
            };
        }

        const skills = dataManager.getSkills();
        const skill = skills?.find((s) => s.skillHrid === skillHrid);
        const baseLevel = skill?.level || 1;

        const effectiveLevel = baseLevel + metrics.skillLevelBonus;
        const levelDelta = effectiveLevel - roomLevel;
        const levelBonus = levelDelta >= 0 ? levelDelta * 0.005 : levelDelta * 0.01;
        const successChance = Math.min(
            1,
            Math.max(0.05, BASE_SKILLING_SUCCESS * (1 + levelBonus + metrics.successBonus))
        );
        const doubleChance = Math.min(1, Math.max(0, metrics.doubleProgressBonus + (metrics.gatheringBonus || 0)));

        const workPower = effectiveLevel * (1 + metrics.efficiencyBonus);
        const progressPerSuccess = Math.max(0, Math.floor(workPower));
        const targetProgress = roomLevel * 10;

        const actionSeconds = BASE_SKILLING_TIME / Math.max(0.05, 1 + metrics.actionSpeedBonus);
        const attempts = Math.max(1, Math.floor(ROOM_DURATION / actionSeconds));

        const clearStats = this.computeNonEnhancingClearStats(
            attempts,
            successChance,
            doubleChance,
            progressPerSuccess,
            targetProgress
        );
        const result = this.buildResult(clearStats, actionSeconds);
        result.type = 'skilling';
        result.effectiveLevel = effectiveLevel;
        result.baseLevel = baseLevel;
        result.successChance = successChance;
        result.doubleChance = doubleChance;
        result.attempts = attempts;
        result.actionSeconds = actionSeconds;
        result.workPower = workPower;
        result.progressPerSuccess = progressPerSuccess;
        result.targetProgress = targetProgress;
        result.roomLevel = roomLevel;
        result.xpPerRoom = roomLevel * 50;
        return result;
    }

    /**
     * Compute clear stats for an enhancing room
     */
    computeEnhancingClear(roomLevel) {
        const skillId = 'enhancing';
        const actionTypeHrid = '/action_types/enhancing';
        const metrics = this.getSkillingMetrics(skillId, actionTypeHrid);
        if (!metrics) {
            return {
                clearChance: 0,
                expectedSeconds: Infinity,
                error: t('labyrinthClearRate.errorLoadoutUnavailable'),
            };
        }

        const skills = dataManager.getSkills();
        const skill = skills?.find((s) => s.skillHrid === '/skills/enhancing');
        const baseLevel = skill?.level || 1;

        const effectiveLevel = baseLevel + metrics.skillLevelBonus;
        const levelDelta = effectiveLevel - roomLevel;
        const levelBonus = levelDelta >= 0 ? levelDelta * 0.005 : levelDelta * 0.01;
        const successChance = Math.min(
            1,
            Math.max(0.05, BASE_SKILLING_SUCCESS * (1 + levelBonus + metrics.successBonus))
        );
        const doubleChance = Math.min(1, Math.max(0, metrics.doubleProgressBonus));

        const actionSeconds = BASE_ENHANCING_TIME / Math.max(0.05, 1 + metrics.actionSpeedBonus);
        const attempts = Math.max(1, Math.floor(ROOM_DURATION / actionSeconds));
        const targetLevel = 5;

        const clearStats = this.computeEnhancingClearStats(attempts, successChance, doubleChance, targetLevel);
        const result = this.buildResult(clearStats, actionSeconds);
        result.type = 'enhancing';
        result.effectiveLevel = effectiveLevel;
        result.baseLevel = baseLevel;
        result.successChance = successChance;
        result.doubleChance = doubleChance;
        result.attempts = attempts;
        result.actionSeconds = actionSeconds;
        result.targetLevel = targetLevel;
        result.roomLevel = roomLevel;
        result.xpPerRoom = roomLevel * 50;
        return result;
    }

    buildResult(clearStats, actionSeconds) {
        const { clearChance, expectedAttemptsOnClear } = clearStats;
        if (clearChance <= 0) {
            return { clearChance: 0, expectedSeconds: Infinity };
        }
        const expectedSecondsOnSuccess = expectedAttemptsOnClear * actionSeconds;
        const expectedSeconds =
            (clearChance * expectedSecondsOnSuccess + (1 - clearChance) * ROOM_DURATION) / clearChance;
        return { clearChance, expectedSeconds };
    }

    /**
     * State machine for non-enhancing rooms.
     * Tracks probability distribution over progress units.
     */
    computeNonEnhancingClearStats(attempts, successChance, doubleChance, progressPerSuccess, targetProgress) {
        if (targetProgress <= 0) return { clearChance: 1, expectedAttemptsOnClear: 0 };
        if (attempts <= 0 || progressPerSuccess <= 0) return { clearChance: 0, expectedAttemptsOnClear: null };
        if (successChance <= 0) return { clearChance: 0, expectedAttemptsOnClear: null };

        const neededUnits = Math.ceil(targetProgress / progressPerSuccess - 1e-9);
        if (neededUnits <= 0) return { clearChance: 1, expectedAttemptsOnClear: 0 };
        if (neededUnits > attempts * 2) return { clearChance: 0, expectedAttemptsOnClear: null };

        const q0 = 1 - successChance;
        const q1 = successChance * (1 - doubleChance);
        const q2 = successChance * doubleChance;

        let stateDist = new Float64Array(neededUnits + 1);
        stateDist[0] = 1;
        let expectedAttemptsNumerator = 0;

        for (let attempt = 1; attempt <= attempts; attempt++) {
            const nextDist = new Float64Array(neededUnits + 1);

            for (let units = 0; units <= neededUnits; units++) {
                const prob = stateDist[units];
                if (prob <= 0) continue;

                if (units === neededUnits) {
                    nextDist[neededUnits] += prob;
                    continue;
                }

                nextDist[units] += prob * q0;
                nextDist[Math.min(neededUnits, units + 1)] += prob * q1;
                nextDist[Math.min(neededUnits, units + 2)] += prob * q2;
            }

            const reachedNow = nextDist[neededUnits] - stateDist[neededUnits];
            if (reachedNow > 0) {
                expectedAttemptsNumerator += attempt * reachedNow;
            }

            stateDist = nextDist;
        }

        const clearChance = Math.min(1, Math.max(0, stateDist[neededUnits]));
        const expectedAttemptsOnClear = clearChance > 0 ? expectedAttemptsNumerator / clearChance : null;
        return { clearChance, expectedAttemptsOnClear };
    }

    /**
     * State machine for enhancing rooms.
     * States are enhancement levels 0..targetLevel.
     * Fail: drop to max(0, level-1). Success: +1. Double: +2.
     */
    computeEnhancingClearStats(attempts, successChance, doubleChance, targetLevel, startLevel = 0) {
        if (targetLevel <= 0) return { clearChance: 1, expectedAttemptsOnClear: 0 };
        if (attempts <= 0) return { clearChance: 0, expectedAttemptsOnClear: null };
        if (successChance <= 0) return { clearChance: 0, expectedAttemptsOnClear: null };

        const failChance = 1 - successChance;
        const singleChance = successChance * (1 - doubleChance);
        const doubleSuccessChance = successChance * doubleChance;

        let stateDist = new Float64Array(targetLevel + 1);
        stateDist[Math.min(startLevel, targetLevel)] = 1;
        let expectedAttemptsNumerator = 0;

        for (let attempt = 1; attempt <= attempts; attempt++) {
            const nextDist = new Float64Array(targetLevel + 1);

            for (let level = 0; level <= targetLevel; level++) {
                const prob = stateDist[level];
                if (prob <= 0) continue;

                if (level === targetLevel) {
                    nextDist[targetLevel] += prob;
                    continue;
                }

                nextDist[Math.max(0, level - 1)] += prob * failChance;
                nextDist[Math.min(targetLevel, level + 1)] += prob * singleChance;
                nextDist[Math.min(targetLevel, level + 2)] += prob * doubleSuccessChance;
            }

            const reachedNow = nextDist[targetLevel] - stateDist[targetLevel];
            if (reachedNow > 0) {
                expectedAttemptsNumerator += attempt * reachedNow;
            }

            stateDist = nextDist;
        }

        const clearChance = Math.min(1, Math.max(0, stateDist[targetLevel]));
        const expectedAttemptsOnClear = clearChance > 0 ? expectedAttemptsNumerator / clearChance : null;
        return { clearChance, expectedAttemptsOnClear };
    }

    /**
     * Get the signed skip threshold for a skill from characterSetting.
     * Native MWI accepts and persists thresholds from -999 through 999; negative values are
     * meaningful (they skip rooms sufficiently below the character's effective level), not an
     * "unset" sentinel. Preserve that sign here and only reject a derived non-physical room level.
     */
    getSkipThreshold(skillHrid) {
        const charSetting = dataManager.characterData?.characterSetting;
        if (!charSetting) return 0;

        const skillId = skillHrid.replace('/skills/', '');
        const key = `labyrinthSkip${skillId.charAt(0).toUpperCase()}${skillId.slice(1)}`;
        return Math.floor(Number(charSetting[key]) || 0);
    }

    /**
     * Get effective level for room assignment (base + tea crate only).
     * The game uses this to determine what room level a skip threshold maps to.
     */
    getEffectiveLevel(skillHrid) {
        const skillId = skillHrid.replace('/skills/', '');

        const skills = dataManager.getSkills();
        const skill = skills?.find((s) => s.skillHrid === skillHrid);
        const baseLevel = skill?.level || 1;

        const teaCrateBuffs = this.getTeaCrateBuffs();
        const skillLevelType = `/buff_types/${skillId}_level`;
        let teaLevelBonus = 0;
        for (const buff of teaCrateBuffs) {
            if (!buff?.typeHrid) continue;
            if (buff.typeHrid === skillLevelType) {
                teaLevelBonus += (buff.flatBoost || 0) + (buff.ratioBoost || 0);
            }
        }

        return baseLevel + teaLevelBonus;
    }

    /**
     * Get the player's effective combat level (used as base for skip threshold calculations).
     * The game computes room level as: playerEffectiveCombatLevel + skipThreshold - 1.
     */
    getPlayerEffectiveCombatLevel() {
        const combatLevel = dataManager.characterData?.combatUnit?.combatDetails?.combatLevel;
        if (!combatLevel) return 100;

        const baseCombatLevel = Math.floor(combatLevel);
        const crateLevelBonus = this._getCrateCombatLevelBonus();
        return baseCombatLevel + crateLevelBonus;
    }

    /**
     * Sum combat level bonuses from equipped labyrinth crates.
     * Looks for /buff_types/combat_level, /buff_types/action_level, and individual
     * skill level types (averaged).
     */
    _getCrateCombatLevelBonus() {
        const crateBuffs = this.getCombatCrateBuffs();
        if (crateBuffs.length === 0) return 0;

        const skillLevelTypes = new Set([
            '/buff_types/stamina_level',
            '/buff_types/intelligence_level',
            '/buff_types/attack_level',
            '/buff_types/defense_level',
            '/buff_types/melee_level',
            '/buff_types/ranged_level',
            '/buff_types/magic_level',
        ]);

        let directLevelBonus = 0;
        let skillLevelSum = 0;
        let skillLevelCount = 0;

        for (const buff of crateBuffs) {
            if (!buff?.typeHrid) continue;
            const amount = (buff.flatBoost || 0) + (buff.ratioBoost || 0);
            if (!Number.isFinite(amount) || amount === 0) continue;

            if (buff.typeHrid === '/buff_types/combat_level' || buff.typeHrid === '/buff_types/action_level') {
                directLevelBonus += amount;
            } else if (skillLevelTypes.has(buff.typeHrid)) {
                skillLevelSum += amount;
                skillLevelCount += 1;
            }
        }

        const averagedSkillLevelBonus = skillLevelCount > 0 ? skillLevelSum / skillLevelCount : 0;
        return Math.max(0, directLevelBonus + averagedSkillLevelBonus);
    }

    /**
     * Compute target room level from effective level + signed skip threshold.
     * Matches native MWI's boundary: floor(effectiveLevel + skipThreshold - 1).
     */
    getTargetRoomLevel(skillHrid) {
        const effectiveLevel = this.getEffectiveLevel(skillHrid);
        const skipThreshold = this.getSkipThreshold(skillHrid);
        return Math.max(0, Math.floor(effectiveLevel + skipThreshold - 1));
    }

    /**
     * Get the signed skip threshold for a combat room from characterSetting.
     * Native MWI uses the same -999..999 setting domain for combat and skilling rooms.
     */
    getCombatSkipThreshold(monsterHrid) {
        const charSetting = dataManager.characterData?.characterSetting;
        if (!charSetting) return 0;

        const monsterName = monsterHrid.replace('/monsters/', '');
        const pascal = monsterName
            .split('_')
            .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
            .join('');
        const key = `labyrinthSkip${pascal}`;
        return Math.floor(Number(charSetting[key]) || 0);
    }

    /**
     * Compute target room level for a combat room from the signed native threshold.
     * Uses the player's effective combat level as the base (same as the game).
     */
    getCombatRoomLevel(monsterHrid) {
        if (this.roomData) {
            const room = this.findRoomByMonsterHrid(monsterHrid);
            if (room && !room.isCleared) {
                return Number(room.recommendedLevel || 0);
            }
        }

        const skipThreshold = this.getCombatSkipThreshold(monsterHrid);
        const effectiveCombatLevel = this.getPlayerEffectiveCombatLevel();
        return Math.max(0, Math.floor(effectiveCombatLevel + skipThreshold - 1));
    }

    /**
     * Get the labyrinth loadout ID for a monster from characterSetting
     */
    getLabyrinthLoadoutId(monsterHrid) {
        const charSetting = dataManager.characterData?.characterSetting;
        if (!charSetting) return 0;

        const monsterName = monsterHrid.replace('/monsters/', '');
        const pascal = monsterName
            .split('_')
            .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
            .join('');
        return Number(charSetting[`labyrinthLoadout${pascal}`]) || 0;
    }

    /**
     * Build a player DTO with the labyrinth loadout applied
     */
    buildLabyrinthPlayerDTO(loadoutId) {
        const dto = buildPlayerDTO();
        if (!dto) return null;

        if (!loadoutId) return dto;

        const snapshot = loadoutState.getUsableSnapshotById(loadoutId);
        if (!snapshot?.name) return null;

        const gameData = buildGameDataPayload();
        return applyLoadoutSnapshotToDTO(dto, snapshot.name, gameData) ? dto : null;
    }

    /**
     * Build labyrinth combat upgrade buffs from characterInfo
     */
    getLabyrinthCombatBuffs() {
        const info = dataManager.characterData?.characterInfo;
        if (!info) return [];

        const buffs = [];
        const defs = [
            ['labyrinthCombatDamageLevel', 'combat_damage', '/buff_types/damage', 'ratioBoost'],
            ['labyrinthAttackSpeedLevel', 'attack_speed', '/buff_types/attack_speed', 'ratioBoost'],
            ['labyrinthCastSpeedLevel', 'cast_speed', '/buff_types/cast_speed', 'flatBoost'],
            ['labyrinthCriticalRateLevel', 'critical_rate', '/buff_types/critical_rate', 'flatBoost'],
        ];
        for (const [infoKey, uniqueKey, typeHrid, valueKey] of defs) {
            const level = Math.max(0, Math.floor(Number(info[infoKey]) || 0));
            if (level <= 0) continue;
            const buff = {
                uniqueHrid: `/buff_uniques/labyrinth_upgrade_${uniqueKey}`,
                typeHrid,
                ratioBoost: 0,
                ratioBoostLevelBonus: 0,
                flatBoost: 0,
                flatBoostLevelBonus: 0,
                startTime: '0001-01-01T00:00:00Z',
                duration: 0,
            };
            buff[valueKey] = level * UPGRADE_STEP;
            buffs.push(buff);
        }
        return buffs;
    }

    /**
     * Get crate HRIDs as an array for the combat sim
     */
    getCrateHrids() {
        const labyrinth = dataManager.characterData?.labyrinth;
        const setting = dataManager.characterData?.characterSetting;
        return [
            labyrinth?.teaCrateItemHrid || setting?.labyrinthTeaCrateHrid || '',
            labyrinth?.coffeeCrateItemHrid || setting?.labyrinthCoffeeCrateHrid || '',
            labyrinth?.foodCrateItemHrid || setting?.labyrinthFoodCrateHrid || '',
        ].filter(Boolean);
    }

    /**
     * Build cache key for a combat sim result
     */
    /**
     * Attempts per room from the Labyrinth sim attempts setting, used by tile badges and as the
     * Recommend default.
     * @returns {number}
     */
    getConfiguredSimAttempts() {
        const attempts = Math.floor(Number(config.getSetting('labyrinthSimAttempts')));
        return attempts >= MIN_SIM_ATTEMPTS && attempts <= MAX_SIM_ATTEMPTS ? attempts : DEFAULT_SIM_ATTEMPTS;
    }

    buildCombatCacheKey(monsterHrid, roomLevel, maxAttempts = this.getConfiguredSimAttempts()) {
        const loadoutId = this.getLabyrinthLoadoutId(monsterHrid);
        const crateHrids = this.getCrateHrids();
        return `${monsterHrid}:${roomLevel}:${loadoutId}:${crateHrids.join(',')}:${maxAttempts}a`;
    }

    getCachedCombatResult(monsterHrid, roomLevel) {
        return this.combatCache.get(this.buildCombatCacheKey(monsterHrid, roomLevel)) || null;
    }

    /**
     * Queue a simulation task behind every previously queued one, so only one
     * runLabyrinthSimulation() call from this feature is ever in flight at a time. See the
     * constructor comment for why this matters: combat-sim-runner.js cancels any in-flight run
     * whenever a new one starts, and this feature has two independent async loops that both hit
     * that same call.
     * @param {() => Promise<Object>} taskFn
     * @returns {Promise<Object>}
     */
    runSimSerialized(taskFn) {
        const run = this._simChain.then(taskFn, taskFn);
        this._simChain = run.then(
            () => undefined,
            () => undefined
        );
        return run;
    }

    /**
     * Run combat sim for a monster room and return clear stats
     */
    async computeCombatClear(
        monsterHrid,
        roomLevel,
        retryOnLoadoutChange = true,
        maxAttempts = this.getConfiguredSimAttempts()
    ) {
        const cacheKey = this.buildCombatCacheKey(monsterHrid, roomLevel, maxAttempts);
        if (this.combatCache.has(cacheKey)) return this.combatCache.get(cacheKey);

        const loadoutRevision = this.loadoutRevision;
        const loadoutId = this.getLabyrinthLoadoutId(monsterHrid);
        const dto = this.buildLabyrinthPlayerDTO(loadoutId);
        if (!dto) {
            return {
                clearChance: 0,
                expectedSeconds: Infinity,
                error: t('labyrinthClearRate.errorLoadoutUnavailable'),
            };
        }

        const gameData = buildGameDataPayload();
        const crateHrids = this.getCrateHrids();
        const labyrinthCombatBuffs = this.getLabyrinthCombatBuffs();

        try {
            // Run in rounds across several workers so a clear-cut room can stop well before the
            // full attempt count. Attempts are independent, so the rounds simply add up.
            const workers = getAttemptWorkerCount();
            const roundSize = workers * ATTEMPTS_PER_WORKER_ROUND;
            let simResult = null;
            let attemptsRun = 0;
            while (attemptsRun < maxAttempts) {
                const roundAttempts = Math.min(roundSize, maxAttempts - attemptsRun);
                const roundResult = await this.runSimSerialized(() =>
                    runLabyrinthAttempts({
                        gameData,
                        playerDTOs: [dto],
                        zoneHrid: '/actions/combat/fly',
                        monsterHrid,
                        roomLevel,
                        crates: crateHrids,
                        attempts: roundAttempts,
                        workers,
                        communityBuffs: { mooPass: false, comExp: 0, comDrop: 0 },
                        labyrinthCombatBuffs,
                    })
                );
                simResult = mergeLabyrinthResults(simResult ? [simResult, roundResult] : [roundResult]);
                attemptsRun = simResult.labyAttemptCount;
                if (loadoutRevision !== this.loadoutRevision) break;
                if (isClearRatePrecise({ wins: simResult.encounters, attempts: attemptsRun })) break;
            }

            // A saved loadout can re-resolve while the worker is running (for example +5 -> +10
            // in Highest mode). Invalidation alone is insufficient because this older async run
            // could otherwise finish after combatCache.clear() and repopulate stale data. Retry
            // once against the new effective state; after a second concurrent change, fail closed.
            if (loadoutRevision !== this.loadoutRevision) {
                if (retryOnLoadoutChange && this.isInitialized) {
                    return this.computeCombatClear(monsterHrid, roomLevel, false, maxAttempts);
                }
                return {
                    clearChance: 0,
                    expectedSeconds: Infinity,
                    error: t('labyrinthClearRate.errorLoadoutChangedDuringSim'),
                };
            }

            const attempts = simResult.labyAttemptCount || 1;
            const winRate = (simResult.encounters || 0) / attempts;
            const totalTime = simResult.simulatedTime / 1e9;
            const avgTime = totalTime / attempts;

            // Real sim-tracked combat XP (per skill, already split by primary/focus training and
            // every active buff), not an estimate - averaged over every room attempt in the sim
            // run (win or lose) to match how winRate already accounts for failed/timed-out rooms.
            const xpBySkill = simResult.experienceGained?.[dto.hrid] || {};
            const totalXp = Object.values(xpBySkill).reduce((sum, xp) => sum + xp, 0);
            const xpPerRoom = totalXp / attempts;

            const gameDataLocal = dataManager.getInitClientData();
            const monsterDetail = gameDataLocal?.combatMonsterDetailMap?.[monsterHrid];
            const monsterName = getMonsterName(
                monsterHrid,
                monsterDetail?.name || monsterHrid.replace('/monsters/', '').replace(/_/g, ' ')
            );

            const snapshot = loadoutState.getUsableSnapshotById(loadoutId);
            const loadoutName = snapshot?.name || t('labyrinthClearRate.loadoutFallbackName', { id: loadoutId });

            const result = {
                clearChance: winRate,
                wins: simResult.encounters || 0,
                attempts,
                expectedSeconds: winRate > 0 ? avgTime / winRate : Infinity,
                type: 'combat',
                winRate,
                avgFightSeconds: avgTime,
                xpPerRoom,
                monsterName,
                loadoutName,
                roomLevel,
            };

            this.combatCache.set(cacheKey, result);
            return result;
        } catch (error) {
            console.error('[LabyrinthClearRate] Combat sim failed:', error);
            return { clearChance: 0, expectedSeconds: Infinity };
        }
    }

    queueCombatSim(monsterHrid, roomLevel, badge) {
        this.simQueue.push({ monsterHrid, roomLevel, badge });
    }

    async processSimQueue() {
        if (this.simRunning) return;
        this.simRunning = true;
        while (this.simQueue.length > 0) {
            const { monsterHrid, roomLevel, badge } = this.simQueue.shift();
            if (!badge.isConnected) continue;
            const result = await this.computeCombatClear(monsterHrid, roomLevel);
            if (badge.isConnected) this.updateBadge(badge, result, roomLevel);
        }
        this.simRunning = false;
    }

    /**
     * Whether a room result reaches the target clear rate within the max expected time, if one is set.
     * Both get worse as the room level rises, so the searches below can still bisect on this.
     * @param {{clearChance: number, expectedSeconds?: number}} result
     * @param {number} targetRate - 0..1
     * @returns {boolean}
     */
    meetsRecommendTarget(result, targetRate) {
        if (!(result.clearChance >= targetRate)) return false;
        const maxSeconds = this._recommendMaxSeconds;
        return !(maxSeconds > 0) || result.expectedSeconds <= maxSeconds;
    }

    /**
     * Which limit a result that missed the target fell short of.
     * @param {{clearChance: number, expectedSeconds?: number}} result
     * @param {number} targetRate - 0..1
     * @returns {'rate'|'time'|'both'|null} null when it meets both
     */
    getMissedLimit(result, targetRate) {
        const missesRate = !(result.clearChance >= targetRate);
        const maxSeconds = this._recommendMaxSeconds;
        const missesTime = maxSeconds > 0 && !(result.expectedSeconds <= maxSeconds);
        if (missesRate && missesTime) return 'both';
        if (missesRate) return 'rate';
        return missesTime ? 'time' : null;
    }

    /**
     * Remember what stopped the level above a room's recommendation, for its badge. The search has
     * already tested that level (it is the failure that closed the range), so this costs nothing.
     * @param {string} roomHrid
     * @param {Map<number, string>} missedAt - Threshold level -> limit missed there
     * @param {number|null} best - The recommended threshold
     */
    recordLimit(roomHrid, missedAt, best) {
        const limit = best === null ? undefined : missedAt.get(best + 1);
        if (limit) this.recommendLimits.set(roomHrid, limit);
        else this.recommendLimits.delete(roomHrid);
    }

    /**
     * Binary search for the maximum skip threshold where clear chance >= targetRate
     */
    findRecommendedThreshold(skillHrid, targetRate) {
        const effectiveLevel = this.getEffectiveLevel(skillHrid);
        const isEnhancing = skillHrid === '/skills/enhancing';
        let low = -300;
        let high = 300;
        let bestThreshold = null;
        const missedAt = new Map();

        while (low <= high) {
            const mid = Math.floor((low + high) / 2);
            const roomLevel = Math.floor(effectiveLevel + mid - 1);
            if (roomLevel <= 0) {
                low = mid + 1;
                continue;
            }
            const result = isEnhancing
                ? this.computeEnhancingClear(roomLevel)
                : this.computeSkillingClear(skillHrid, roomLevel);
            if (this.meetsRecommendTarget(result, targetRate)) {
                bestThreshold = mid;
                low = mid + 1;
            } else {
                missedAt.set(mid, this.getMissedLimit(result, targetRate));
                high = mid - 1;
            }
        }
        this.recordLimit(skillHrid, missedAt, bestThreshold);
        return bestThreshold;
    }

    /**
     * Async binary search for combat room recommended threshold
     */
    async findRecommendedThresholdCombat(monsterHrid, targetRate, maxAttempts = this.getConfiguredSimAttempts()) {
        const effectiveCombatLevel = this.getPlayerEffectiveCombatLevel();
        let low = -300;
        let high = 300;
        let bestThreshold = null;
        const missedAt = new Map();

        while (low <= high) {
            const mid = Math.floor((low + high) / 2);
            const roomLevel = Math.floor(effectiveCombatLevel + mid - 1);
            if (roomLevel <= 0) {
                low = mid + 1;
                continue;
            }
            const result = await this.computeRecommendProbe(monsterHrid, roomLevel, targetRate, maxAttempts);
            if (this.meetsRecommendTarget(result, targetRate)) {
                bestThreshold = mid;
                low = mid + 1;
            } else {
                missedAt.set(mid, this.getMissedLimit(result, targetRate));
                high = mid - 1;
            }
        }
        this.recordLimit(monsterHrid, missedAt, bestThreshold);
        return bestThreshold;
    }

    /**
     * One Recommend probe. Easy and hopeless rooms are answered by a short sim; only rooms whose
     * quick result is too close to the target to call are rerun at the full attempt count.
     */
    async computeRecommendProbe(monsterHrid, roomLevel, targetRate, maxAttempts) {
        if (maxAttempts > QUICK_PROBE_ATTEMPTS) {
            const quick = await this.computeCombatClear(monsterHrid, roomLevel, true, QUICK_PROBE_ATTEMPTS);
            if (
                quick.error ||
                (isClearRateDecisive(quick, targetRate) && isClearTimeDecisive(quick, this._recommendMaxSeconds))
            ) {
                return quick;
            }
        }
        return this.computeCombatClear(monsterHrid, roomLevel, true, maxAttempts);
    }

    /**
     * Run recommendations for all visible rooms
     */
    async runRecommendations() {
        if (this.recommendRunning) return;
        this.recommendRunning = true;
        this.recommendations.clear();
        this.combatCache.clear();
        const loadoutRevision = this.loadoutRevision;

        const rateInput = document.getElementById('mwi-recommend-target-rate');
        const targetPct = rateInput ? parseInt(rateInput.value, 10) : null;
        this._recommendTargetPct =
            targetPct > 0 && targetPct <= 100 ? targetPct : config.getSetting('labyrinthRecommendTargetRate') || 70;
        const targetRate = this._recommendTargetPct / 100;

        const timeInput = document.getElementById('mwi-recommend-max-time');
        this._recommendMaxSeconds = timeInput
            ? parseClearTime(timeInput.value)
            : Math.max(0, Math.floor(Number(config.getSetting('labyrinthRecommendMaxSeconds')) || 0));

        const attemptsInput = document.getElementById('mwi-recommend-sim-attempts');
        const attemptsVal = attemptsInput ? parseInt(attemptsInput.value, 10) : null;
        const maxAttempts =
            attemptsVal >= MIN_SIM_ATTEMPTS && attemptsVal <= MAX_SIM_ATTEMPTS
                ? attemptsVal
                : this.getConfiguredSimAttempts();
        const cells = document.querySelectorAll('[class*="LabyrinthPanel_skipThreshold"]');
        const rooms = [];

        for (const cell of cells) {
            const roomHrid = this.extractRoomHrid(cell);
            if (!roomHrid) continue;
            const isSkill = roomHrid.startsWith('/skills/');
            const isMonster = roomHrid.startsWith('/monsters/');
            if (!isSkill && !isMonster) continue;
            rooms.push({ roomHrid, isSkill });
        }

        const button = document.querySelector(`.${RECOMMEND_CONTROLS_CLASS} button`);
        const totalRooms = rooms.length;
        let completed = 0;

        for (const { roomHrid, isSkill } of rooms) {
            if (isSkill) {
                const threshold = this.findRecommendedThreshold(roomHrid, targetRate);
                if (loadoutRevision !== this.loadoutRevision) {
                    if (button) button.textContent = t('labyrinthClearRate.recommendButtonLabel');
                    this.recommendRunning = false;
                    return;
                }
                this.recommendations.set(roomHrid, { threshold });
            } else {
                if (button)
                    button.textContent = t('labyrinthClearRate.recommendingProgress', {
                        current: completed + 1,
                        total: totalRooms,
                    });
                const threshold = await this.findRecommendedThresholdCombat(roomHrid, targetRate, maxAttempts);
                // The loadout-state handler already cleared any prior recommendations. Do not
                // publish a partial fresh/stale mix after an effective loadout change mid-run;
                // the user can rerun Recommend against one coherent current state.
                if (loadoutRevision !== this.loadoutRevision) {
                    if (button) button.textContent = t('labyrinthClearRate.recommendButtonLabel');
                    this.recommendRunning = false;
                    return;
                }
                this.recommendations.set(roomHrid, { threshold });
            }
            completed++;
        }

        if (button) button.textContent = t('labyrinthClearRate.recommendButtonLabel');
        this.recommendRunning = false;
        this.injectRecommendationBadges();
        this._updateApplyButtonState();
    }

    /**
     * The threshold to show and apply for a room: what the search found plus the room's own offset.
     * Kept apart from the search result so changing an offset needs no new sims.
     * @param {string} roomHrid
     * @returns {number|null} null when there is no recommendation or the search found no threshold
     */
    getEffectiveRecommendation(roomHrid) {
        const rec = this.recommendations.get(roomHrid);
        if (!rec || rec.threshold === null) return null;
        const offset = this.roomOffsets.get(roomHrid) || 0;
        return Math.min(MAX_SKIP_THRESHOLD, Math.max(-MAX_SKIP_THRESHOLD, rec.threshold + offset));
    }

    /**
     * Inject recommendation badges onto visible cells
     */
    injectRecommendationBadges() {
        document.querySelectorAll(`.${RECOMMEND_CLASS}`).forEach((el) => el.remove());
        if (this.recommendations.size === 0) return;

        const cells = document.querySelectorAll('[class*="LabyrinthPanel_skipThreshold"]');
        for (const cell of cells) {
            const roomHrid = this.extractRoomHrid(cell);
            if (!roomHrid) continue;

            const rec = this.recommendations.get(roomHrid);
            if (!rec) continue;

            const badge = document.createElement('span');
            badge.className = RECOMMEND_CLASS;
            badge.style.cssText = 'font-size:0.7rem; margin-left:6px; white-space:nowrap; font-weight:bold;';

            const recommended = this.getEffectiveRecommendation(roomHrid);
            if (recommended === null) {
                badge.textContent = t('labyrinthClearRate.recommendedNoneText');
                badge.title = t('labyrinthClearRate.recommendedNoneTooltip');
                badge.style.color = '#d9534f';
                cell.appendChild(badge);
                continue;
            }

            const isSkill = roomHrid.startsWith('/skills/');
            const currentThreshold = isSkill ? this.getSkipThreshold(roomHrid) : this.getCombatSkipThreshold(roomHrid);

            badge.textContent = t('labyrinthClearRate.recommendedBadgeText', {
                value: `${recommended >= 0 ? '+' : ''}${recommended}`,
            });

            badge.title =
                this._recommendMaxSeconds > 0
                    ? t('labyrinthClearRate.recommendedBadgeTooltipTime', {
                          percent: this._recommendTargetPct,
                          time: this.formatTime(this._recommendMaxSeconds),
                      })
                    : t('labyrinthClearRate.recommendedBadgeTooltip', { percent: this._recommendTargetPct });
            const limit = this.recommendLimits.get(roomHrid);
            if (limit) {
                const next = rec.threshold + 1;
                badge.title += `\n${t(`labyrinthClearRate.recommendedLimitedBy_${limit}`, {
                    value: `${next >= 0 ? '+' : ''}${next}`,
                })}`;
            }
            const offset = this.roomOffsets.get(roomHrid) || 0;
            if (offset !== 0) {
                badge.title += `\n${t('labyrinthClearRate.recommendedBadgeOffsetNote', {
                    base: rec.threshold,
                    offset: `${offset > 0 ? '+' : ''}${offset}`,
                })}`;
            }

            if (currentThreshold <= recommended) {
                badge.style.color = '#00c896';
            } else if (currentThreshold <= recommended + 10) {
                badge.style.color = '#f0ad4e';
            } else {
                badge.style.color = '#d9534f';
            }

            cell.appendChild(badge);
        }
    }

    /**
     * Derive the characterSetting key for a room's skip threshold (mirrors getSkipThreshold /
     * getCombatSkipThreshold's own key derivation, without duplicating their read logic).
     */
    _getSkipSettingKey(roomHrid, isSkill) {
        if (isSkill) {
            const skillId = roomHrid.replace('/skills/', '');
            return `labyrinthSkip${skillId.charAt(0).toUpperCase()}${skillId.slice(1)}`;
        }

        const monsterName = roomHrid.replace('/monsters/', '');
        const pascal = monsterName
            .split('_')
            .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
            .join('');
        return `labyrinthSkip${pascal}`;
    }

    /**
     * Visible rooms whose current skip threshold differs from the computed recommendation.
     * Re-scanned fresh on every call (never a stale pre-built queue), so it always reflects the
     * live DOM/settings.
     * @returns {Array<{cell: Element, roomHrid: string, isSkill: boolean, recommendedThreshold: number}>}
     */
    getRoomsNeedingSkipUpdate() {
        if (this.recommendations.size === 0) return [];

        const cells = document.querySelectorAll('[class*="LabyrinthPanel_skipThreshold"]');
        const rooms = [];

        for (const cell of cells) {
            const roomHrid = this.extractRoomHrid(cell);
            if (!roomHrid) continue;

            const recommended = this.getEffectiveRecommendation(roomHrid);
            if (recommended === null) continue;

            const isSkill = roomHrid.startsWith('/skills/');
            const currentThreshold = isSkill ? this.getSkipThreshold(roomHrid) : this.getCombatSkipThreshold(roomHrid);
            if (currentThreshold === recommended) continue;

            rooms.push({ cell, roomHrid, isSkill, recommendedThreshold: recommended });
        }

        return rooms;
    }

    /**
     * Release the one-save-in-flight guard (TLA-048) and cancel its timeout failsafe, if any.
     * Called on a real `setting_updated` confirmation, on a timeout (TLA-061), and on disable().
     * Also restores the real Save button swapped into Apply Skip's spot back to its native
     * look/position, if one is still pending (the user may abandon the flow without clicking it
     * at all, or the feature may be disabled mid-flight).
     */
    _releasePendingApply() {
        if (this._pendingSelfAppliedTimeout) {
            clearTimeout(this._pendingSelfAppliedTimeout);
            this._pendingSelfAppliedTimeout = null;
        }
        this._pendingSelfAppliedKey = null;
        this._pendingSelfAppliedValue = null;
        this._restoreSaveButton();
    }

    /**
     * Restore a Save button previously swapped into Apply Skip's spot (TLA-062) back to its
     * original inline style and un-hide Apply Skip, clearing the pending reference either way.
     * Called both the instant the swapped button is genuinely clicked and from
     * _releasePendingApply() (confirmation/timeout/disable), so Apply Skip never stays hidden
     * if the user abandons the flow without clicking it at all.
     */
    _restoreSaveButton() {
        if (this._pendingSaveButtonPositionInterval) {
            clearInterval(this._pendingSaveButtonPositionInterval);
            this._pendingSaveButtonPositionInterval = null;
        }
        if (this._pendingSaveButton) {
            this._pendingSaveButton.style.cssText = this._pendingSaveButtonOriginalStyle || '';
        }
        this._pendingSaveButton = null;
        this._pendingSaveButtonOriginalStyle = null;

        const applyButton = document.getElementById(APPLY_SKIP_BUTTON_ID);
        if (applyButton) applyButton.style.visibility = '';
    }

    /**
     * Visually swap the row's real Save button into the Apply Skip button's spot while a save is
     * in flight (TLA-062): hides Apply Skip (via `visibility: hidden`, not `display: none`, so it
     * keeps occupying space and stays measurable - see below) and restyles/repositions the real
     * Save button to match its look exactly, read from Apply Skip's own computed
     * style/`getBoundingClientRect()`. The user ends up clicking what looks like the same button
     * they just clicked, with no automation involved - this only ever changes CSS; Save remains a
     * completely untouched, genuinely-clicked native element.
     *
     * Position is re-read on a poll rather than measured once: clicking the row's Edit button
     * (just before this runs) swaps that row's DOM into edit mode, which can leave Apply Skip's
     * own layout transiently unsettled for a frame or two - reading its position synchronously in
     * that window has produced a one-time-wrong coordinate that then froze in place (confirmed via
     * a captured DOM/layout snapshot showing the swapped button pinned at `top: -1px`). The same
     * poll that already keeps the recommend-controls bar correctly positioned while scrolling
     * self-corrects this the same way, instead of trying to catch the one right moment to measure.
     *
     * Restoration happens the instant the real click fires, not on the later setting_updated
     * confirmation, because native MWI exits edit mode - and may reuse the same DOM node for a
     * different role - synchronously inside its own click handling, well before that confirmation
     * arrives (TLA-048). Listening on the capture phase guarantees our handler runs first even if
     * the actual click lands on an inner child node (icon/text span) rather than the button
     * element itself, since capture-phase listeners fire top-down before the event reaches that
     * inner target or bubbles up to wherever the game's own handler is attached.
     * @param {HTMLButtonElement} saveButton
     */
    _swapSaveButtonIntoApplySkipSpot(saveButton) {
        const applyButton = document.getElementById(APPLY_SKIP_BUTTON_ID);
        if (!applyButton) return;

        this._pendingSaveButton = saveButton;
        this._pendingSaveButtonOriginalStyle = saveButton.style.cssText;
        applyButton.style.visibility = 'hidden';

        const reposition = () => {
            if (!applyButton.isConnected || !saveButton.isConnected) {
                clearInterval(this._pendingSaveButtonPositionInterval);
                this._pendingSaveButtonPositionInterval = null;
                return;
            }
            const rect = applyButton.getBoundingClientRect();
            const computed = getComputedStyle(applyButton);
            saveButton.style.cssText = `
                position: fixed;
                top: ${rect.top}px;
                left: ${rect.left}px;
                width: ${rect.width}px;
                height: ${rect.height}px;
                box-sizing: border-box;
                font-size: ${computed.fontSize};
                font-family: ${computed.fontFamily};
                font-weight: ${computed.fontWeight};
                padding: ${computed.padding};
                border-radius: ${computed.borderRadius};
                border: ${computed.border};
                background: ${computed.backgroundColor};
                color: ${computed.color};
                cursor: pointer;
                z-index: 10001;
            `;
        };
        reposition();
        this._pendingSaveButtonPositionInterval = setInterval(reposition, 200);

        saveButton.addEventListener('click', () => this._restoreSaveButton(), { once: true, capture: true });
    }

    /**
     * Apply the next mismatched room's recommended skip threshold: forwards a click to that
     * room's real Edit button, then writes the recommended value into the game's own input. The
     * recommend controls (including this button) stay pinned to the top of the panel while
     * scrolling (see _bindRecommendControlsScroll()) so the user can scroll down to the row and
     * click its real Save button themselves - never automated.
     *
     * The Save click itself can never be automated (TLA-062): live instrumentation confirmed the
     * game's own client tags a scripted click's resulting request with `isAuto: true`, which the
     * server does not act on, while an identical request following a genuine click succeeds.
     *
     * Native MWI exits edit mode synchronously inside its own Save handler, well before the
     * authoritative `setting_updated` confirmation arrives (TLA-048) -- so "is a native edit input
     * currently visible?" cannot be used as the reentrancy boundary. `_pendingSelfAppliedKey` is
     * therefore also the one-save-in-flight transaction flag: non-null from the moment the value
     * is typed in until `settingHandler` clears it on the next `setting_updated` event (self-match
     * or not). A rapid second call while it is still non-null is ignored outright.
     *
     * If `setting_updated` never arrives at all (the user abandons the flow, a dropped message,
     * etc.), `APPLY_SKIP_TIMEOUT_MS` releases the guard anyway so the button can't get stuck on
     * "(saving...)" forever (TLA-061) -- the row's real Save button remains clickable regardless.
     */
    applyNextRecommendedSkip() {
        if (this._pendingSelfAppliedKey !== null) {
            console.warn('[Toolasha] Apply Skip: a save is already awaiting confirmation; ignoring this click.');
            return;
        }

        const alreadyEditing = document.querySelector(
            `[class*="LabyrinthPanel_skipThreshold"] input[type="number"]:not(.${OFFSET_INPUT_CLASS})`
        );
        if (alreadyEditing) {
            console.warn(
                '[Toolasha] Apply Skip: another room is already being edited manually; skipping to avoid discarding unsaved changes.'
            );
            return;
        }

        const next = this.getRoomsNeedingSkipUpdate()[0];
        if (!next) return;

        const { cell, roomHrid, isSkill, recommendedThreshold } = next;
        // Match both English and the game-translated button label so the
        // automation works in any client locale.
        const findButton = (english, key) => {
            const translated = translateGameName('labyrinthPanel', key, english);
            return Array.from(cell.querySelectorAll('button')).find((b) => {
                const txt = b.textContent.trim();
                return txt === english || txt === translated;
            });
        };

        const editButton = findButton('Edit', 'edit');
        if (!editButton) {
            console.warn('[Toolasha] Apply Skip: Edit button not found for room', roomHrid);
            return;
        }
        editButton.click();

        const input = cell.querySelector(`input[type="number"]:not(.${OFFSET_INPUT_CLASS})`);
        if (!input) {
            console.warn('[Toolasha] Apply Skip: threshold input not found after clicking Edit', roomHrid);
            return;
        }
        typeIntoReactInput(input, recommendedThreshold);

        const saveButton = findButton('Save', 'save');
        if (!saveButton) {
            console.warn('[Toolasha] Apply Skip: Save button not found for room', roomHrid);
            return;
        }

        // Capture Apply Skip's current (enabled) look/position before _updateApplyButtonState()
        // below dims it into its "(saving...)" state.
        this._swapSaveButtonIntoApplySkipSpot(saveButton);

        this._pendingSelfAppliedKey = this._getSkipSettingKey(roomHrid, isSkill);
        this._pendingSelfAppliedValue = recommendedThreshold;
        this._pendingSelfAppliedTimeout = setTimeout(() => {
            console.warn('[Toolasha] Apply Skip: no setting_updated confirmation arrived in time; releasing guard.');
            this._releasePendingApply();
            this._updateApplyButtonState();
        }, APPLY_SKIP_TIMEOUT_MS);
        this._updateApplyButtonState();
    }

    /**
     * Refresh the Apply Skip button's label and enabled state to reflect the current mismatch
     * count, or a busy/disabled state while a save is awaiting its authoritative confirmation
     * (TLA-048) -- checked ahead of the mismatch count so a rapid click cannot see a misleadingly
     * enabled button in the gap between native Save and `setting_updated`.
     */
    _updateApplyButtonState() {
        const button = document.getElementById(APPLY_SKIP_BUTTON_ID);
        if (!button) return;

        if (this._pendingSelfAppliedKey !== null) {
            button.textContent = t('labyrinthClearRate.applySkipSaving');
            button.disabled = true;
            button.style.opacity = '0.5';
            button.style.cursor = 'default';
            return;
        }

        const remaining = this.getRoomsNeedingSkipUpdate().length;
        button.textContent = t('labyrinthClearRate.applySkipButton', { count: remaining });
        button.disabled = remaining === 0;
        button.style.opacity = remaining === 0 ? '0.5' : '1';
        button.style.cursor = remaining === 0 ? 'default' : 'pointer';
    }

    /**
     * Inject recommend controls (button + target input) into the automation panel
     */
    injectRecommendControls() {
        const defaultRate = config.getSettingValue('labyrinthRecommendTargetRate', 70);
        const defaultAttempts = config.getSettingValue('labyrinthSimAttempts', DEFAULT_SIM_ATTEMPTS);
        const defaultMaxSeconds = Number(config.getSettingValue('labyrinthRecommendMaxSeconds', 0)) || 0;

        const table = document.querySelector('[class*="LabyrinthPanel_automationTable"]');

        const existing = document.querySelector(`.${RECOMMEND_CONTROLS_CLASS}`);
        if (existing) {
            const rateInput = document.getElementById('mwi-recommend-target-rate');
            const attemptsInput = document.getElementById('mwi-recommend-sim-attempts');
            const timeInput = document.getElementById('mwi-recommend-max-time');
            if (timeInput && !timeInput.dataset.userEdited) timeInput.value = formatClearTimeInput(defaultMaxSeconds);
            if (rateInput && !rateInput.dataset.userEdited) rateInput.value = defaultRate;
            if (attemptsInput && !attemptsInput.dataset.userEdited) attemptsInput.value = defaultAttempts;
            this._updateApplyButtonState();
            return;
        }

        if (!table) return;

        const sentinel = document.createElement('div');
        sentinel.className = RECOMMEND_CONTROLS_SENTINEL_CLASS;
        sentinel.style.cssText = 'height:0; margin:0; padding:0;';

        const container = document.createElement('div');
        container.className = RECOMMEND_CONTROLS_CLASS;
        // Normal flow by default (same spot it originally rendered, right above the table). A
        // scroll listener set up in _bindRecommendControlsScroll() below switches this to
        // position:fixed only once the real scrolling ancestor has scrolled it out of view, so it
        // stays reachable while scrolling down through the room list to reach each row's real
        // Edit/Save buttons. Plain CSS `position: sticky` doesn't work here: the nearest
        // overflow:auto ancestor (LabyrinthPanel_automationTab) never actually overflows itself, so
        // sticky binds to its permanently-zero scroll offset instead of the real scrolling ancestor
        // (TabPanel_tabPanel) one level further out - confirmed via a captured DOM/layout snapshot.
        container.style.cssText =
            'display:flex; align-items:center; gap:8px; padding:4px 0; font-size:0.8rem; flex-wrap:wrap; background:rgba(20, 20, 30, 0.97); transition:none;';

        const inputStyle =
            'width:50px; background:#1a1a2e; color:#e0e0e0; border:1px solid #555; border-radius:4px; padding:2px 4px; font-size:0.75rem; text-align:center;';
        const labelStyle = 'color:#888; font-size:0.75rem; white-space:nowrap;';

        const rateLabel = document.createElement('span');
        rateLabel.style.cssText = labelStyle;
        rateLabel.textContent = t('labyrinthClearRate.targetWinPercentLabel');

        const rateInput = document.createElement('input');
        rateInput.type = 'number';
        rateInput.id = 'mwi-recommend-target-rate';
        rateInput.min = '1';
        rateInput.max = '100';
        rateInput.step = '1';
        rateInput.value = defaultRate;
        rateInput.style.cssText = inputStyle;
        rateInput.addEventListener('input', () => {
            rateInput.dataset.userEdited = '1';
        });
        // Same shortcut as the attempts box: a committed edit is saved to the setting (clamped to 1-100)
        rateInput.addEventListener('change', () => {
            const parsed = Math.floor(Number(rateInput.value));
            const rate = Math.min(100, Math.max(1, Number.isFinite(parsed) ? parsed : 1));
            rateInput.value = String(rate);
            delete rateInput.dataset.userEdited;
            config.setSettingValue('labyrinthRecommendTargetRate', rate);
        });

        const timeLabel = document.createElement('span');
        timeLabel.style.cssText = labelStyle;
        timeLabel.textContent = t('labyrinthClearRate.maxTimeLabel');
        timeLabel.title = t('labyrinthClearRate.maxTimeTooltip');

        const timeInput = document.createElement('input');
        timeInput.type = 'text';
        timeInput.id = 'mwi-recommend-max-time';
        timeInput.placeholder = 'm:ss';
        timeInput.title = t('labyrinthClearRate.maxTimeTooltip');
        timeInput.value = formatClearTimeInput(defaultMaxSeconds);
        timeInput.style.cssText = inputStyle;
        timeInput.addEventListener('input', () => {
            timeInput.dataset.userEdited = '1';
        });
        timeInput.addEventListener('change', () => {
            const seconds = Math.min(36000, parseClearTime(timeInput.value));
            timeInput.value = formatClearTimeInput(seconds);
            delete timeInput.dataset.userEdited;
            config.setSettingValue('labyrinthRecommendMaxSeconds', seconds);
        });

        const attemptsLabel = document.createElement('span');
        attemptsLabel.style.cssText = labelStyle;
        attemptsLabel.textContent = t('labyrinthClearRate.simAttemptsLabel');

        const attemptsInput = document.createElement('input');
        attemptsInput.type = 'number';
        attemptsInput.id = 'mwi-recommend-sim-attempts';
        attemptsInput.min = String(MIN_SIM_ATTEMPTS);
        attemptsInput.max = String(MAX_SIM_ATTEMPTS);
        attemptsInput.step = '1';
        attemptsInput.value = defaultAttempts;
        attemptsInput.style.cssText = inputStyle;
        attemptsInput.addEventListener('input', () => {
            attemptsInput.dataset.userEdited = '1';
        });
        // This box is a shortcut to the same setting the tile badges use, so a committed edit is
        // saved there (clamped to the setting's range) and the box keeps following the setting.
        attemptsInput.addEventListener('change', () => {
            const parsed = Math.floor(Number(attemptsInput.value));
            const attempts = Math.min(
                MAX_SIM_ATTEMPTS,
                Math.max(MIN_SIM_ATTEMPTS, Number.isFinite(parsed) ? parsed : MIN_SIM_ATTEMPTS)
            );
            attemptsInput.value = String(attempts);
            delete attemptsInput.dataset.userEdited;
            config.setSettingValue('labyrinthSimAttempts', attempts);
        });

        const button = document.createElement('button');
        button.textContent = t('labyrinthClearRate.recommendButtonLabel');
        button.style.cssText =
            'padding:2px 10px; cursor:pointer; font-size:0.75rem; border-radius:4px; border:1px solid #555; background:#333; color:#ccc;';
        button.addEventListener('click', () => this.runRecommendations());

        const applyButton = document.createElement('button');
        applyButton.id = APPLY_SKIP_BUTTON_ID;
        applyButton.textContent = t('labyrinthClearRate.applySkipButton', { count: 0 });
        applyButton.disabled = true;
        applyButton.style.cssText =
            'padding:2px 10px; cursor:default; font-size:0.75rem; border-radius:4px; border:1px solid #555; background:#333; color:#ccc; opacity:0.5;';
        applyButton.addEventListener('click', () => this.applyNextRecommendedSkip());

        container.appendChild(rateLabel);
        container.appendChild(rateInput);
        container.appendChild(timeLabel);
        container.appendChild(timeInput);
        container.appendChild(attemptsLabel);
        container.appendChild(attemptsInput);
        container.appendChild(button);
        container.appendChild(applyButton);
        table.parentNode.insertBefore(sentinel, table);
        table.parentNode.insertBefore(container, table);
        this._bindRecommendControlsScroll(sentinel, container);
        this._updateApplyButtonState();
    }

    /**
     * Keep the recommend-controls bar visible while scrolling the automation room list, without
     * relying on CSS `position: sticky` (the nearest overflow:auto ancestor,
     * LabyrinthPanel_automationTab, never actually overflows itself, so a sticky descendant binds
     * to its permanently-zero scroll offset and silently never sticks). Re-measures on a plain
     * interval rather than listening for specific scroll/resize/animation events - this game's
     * tab-switch transitions and data-driven re-renders can leave the table in a transient
     * position for an unpredictable amount of time, and polling self-corrects regardless of what
     * caused the delay instead of trying to catch the right one-off event. `sentinel` is a
     * zero-height marker left permanently in normal flow at the bar's original spot; `container`
     * is toggled between normal flow and `position: fixed`, anchored to the bottom edge of the
     * always-visible tab bar (Labyrinth/Room/Automation/...), once the sentinel's natural position
     * has scrolled above that edge.
     * @param {HTMLElement} sentinel
     * @param {HTMLElement} container
     */
    _bindRecommendControlsScroll(sentinel, container) {
        const getAnchorTop = () => {
            // Scoped to the Labyrinth panel specifically - this game reuses the same TabsComponent
            // for other panels too (chat tabs, inventory tabs), so an unscoped document-wide query
            // for ".TabsComponent_tabsContainer" can match an unrelated tabs bar elsewhere on the
            // page and produce a nonsensical threshold.
            const labyrinthPanel = sentinel.closest('[class*="LabyrinthPanel_labyrinthPanel"]');
            const tabsBar = labyrinthPanel?.querySelector('[class*="TabsComponent_tabsContainer"]');
            return tabsBar ? tabsBar.getBoundingClientRect().bottom : 0;
        };
        const reposition = () => {
            if (!sentinel.isConnected) {
                clearInterval(this._recommendControlsPositionInterval);
                this._recommendControlsPositionInterval = null;
                return;
            }
            const sentinelRect = sentinel.getBoundingClientRect();
            const anchorTop = getAnchorTop();
            if (sentinelRect.top < anchorTop) {
                if (!container.dataset.fixed) {
                    // Reserve the space the container used to occupy in normal flow so switching
                    // to position:fixed doesn't collapse it and shift the content below - a shift
                    // mid-scroll changes scroll metrics and can cause visible jitter against the
                    // next poll tick's measurement.
                    sentinel.style.height = `${container.offsetHeight}px`;
                    container.dataset.fixed = '1';
                }
                container.style.position = 'fixed';
                container.style.top = `${anchorTop}px`;
                container.style.left = `${sentinelRect.left}px`;
                container.style.width = `${sentinelRect.width}px`;
                // One above the game's sticky table header (10), which comes later in the DOM and wins a tie
                container.style.zIndex = '11';
            } else {
                if (container.dataset.fixed) {
                    sentinel.style.height = '0';
                    delete container.dataset.fixed;
                }
                container.style.position = '';
                container.style.top = '';
                container.style.left = '';
                container.style.width = '';
                container.style.zIndex = '';
            }
        };
        // No immediate call here on purpose - the panel can still be mid-transition/mid-initial
        // render in this exact instant, and deciding "fixed" off a stale measurement would freeze
        // the bar at a wrong screen coordinate (position:fixed takes it out of flow, so it stops
        // drifting along naturally with the rest of the panel while it settles). Leaving it in its
        // normal, correctly-laid-out static position for setInterval's first 200ms delay avoids
        // that initial wrong-position flash entirely.
        this._recommendControlsPositionInterval = setInterval(reposition, 200);
    }

    /**
     * Handle incoming labyrinth_room_progress WS message
     */
    onLiveProgress(data) {
        if (!config.getSetting('labyrinthLiveProgress')) return;
        this.refreshLiveProgress(data);
    }

    /**
     * Compute live clear estimate from room progress data
     */
    computeLiveEstimate(progress) {
        const isEnhancing = progress.targetLevel != null;
        const successChance = Math.min(1, Math.max(0, Number(progress.successRate) || 0));
        const doubleChance = Math.min(1, Math.max(0, Number(progress.doubleProgressChance) || 0));
        const fallbackMs = (isEnhancing ? BASE_ENHANCING_TIME : BASE_SKILLING_TIME) * 1000;
        const actionTimeMs = Math.max(1, Number(progress.actionTimeMs) || fallbackMs);
        const totalAttempts = Math.max(0, Math.floor((ROOM_DURATION * 1000) / actionTimeMs));
        const actionCounter = Math.max(0, Math.floor(Number(progress.actionCounter) || 0));
        const attemptsLeft = Math.max(0, totalAttempts - actionCounter);

        if (isEnhancing) {
            const targetLevel = Math.max(0, Math.floor(Number(progress.targetLevel) || 0));
            if (targetLevel <= 0) return null;
            const currentLevel = Math.max(0, Math.floor(Number(progress.currentEnhLevel) || 0));
            const clearStats = this.computeEnhancingClearStats(
                attemptsLeft,
                successChance,
                doubleChance,
                targetLevel,
                currentLevel
            );
            return {
                isEnhancing: true,
                clearChance: Math.min(1, Math.max(0, clearStats.clearChance || 0)),
                attemptsLeft,
                actionCounter,
                totalAttempts,
                successChance,
                doubleChance,
                currentLevel,
                targetLevel,
            };
        }

        const progressPerAction = Math.max(0, Number(progress.progressPerAction) || 0);
        const progressPerSuccess = Math.max(0, Math.floor(progressPerAction));
        const targetWorkValue = Math.max(0, Number(progress.targetWorkValue) || 0);
        if (targetWorkValue <= 0) return null;

        let currentWorkValue = Math.max(0, Number(progress.currentWorkValue) || 0);
        if (currentWorkValue <= 0) {
            const ratio = Math.min(1, Math.max(0, Number(progress.currentProgress) || 0));
            if (ratio > 0) currentWorkValue = targetWorkValue * ratio;
        }

        const remainingWork = Math.max(0, targetWorkValue - currentWorkValue);
        const clearStats = this.computeNonEnhancingClearStats(
            attemptsLeft,
            successChance,
            doubleChance,
            progressPerSuccess,
            remainingWork
        );
        return {
            isEnhancing: false,
            clearChance: Math.min(1, Math.max(0, clearStats.clearChance || 0)),
            attemptsLeft,
            actionCounter,
            totalAttempts,
            successChance,
            doubleChance,
            currentWorkValue: Math.round(currentWorkValue),
            targetWorkValue: Math.round(targetWorkValue),
        };
    }

    /**
     * Update or create the live progress overlay
     */
    refreshLiveProgress(progress) {
        if (this.liveProgressTimeout) {
            clearTimeout(this.liveProgressTimeout);
        }
        this.liveProgressTimeout = setTimeout(() => this.clearLiveProgress(), LIVE_PROGRESS_STALE_MS);

        const estimate = this.computeLiveEstimate(progress);
        if (!estimate) return;

        const host =
            document.querySelector("div[class*='Header_actionName'] div[class*='Header_displayName']") ||
            document.querySelector("div[class*='Header_actionName']");
        if (!host) return;

        let node = host.querySelector(`.${LIVE_PROGRESS_CLASS}`);
        if (!node) {
            node = document.createElement('span');
            node.className = LIVE_PROGRESS_CLASS;
            node.style.cssText = 'color:#fff; font-size:0.875rem;';
            host.appendChild(node);
        }

        const chancePct = formatFixed(estimate.clearChance * 100, 1);
        if (estimate.isEnhancing) {
            node.textContent = t('labyrinthClearRate.liveClearEnhancing', {
                pct: chancePct,
                current: estimate.currentLevel,
                target: estimate.targetLevel,
                left: estimate.attemptsLeft,
            });
        } else {
            node.textContent = t('labyrinthClearRate.liveClearSkilling', {
                pct: chancePct,
                left: estimate.attemptsLeft,
            });
        }

        const tooltipLines = [
            t('labyrinthClearRate.liveClearChanceLine', { pct: chancePct }),
            t('labyrinthClearRate.successDoubleLine', {
                success: formatFixed(estimate.successChance * 100, 1),
                double: formatFixed(estimate.doubleChance * 100, 1),
            }),
            t('labyrinthClearRate.liveActionsLine', {
                current: estimate.actionCounter,
                total: estimate.totalAttempts,
            }),
        ];
        if (estimate.isEnhancing) {
            tooltipLines.push(
                t('labyrinthClearRate.liveEnhanceLine', {
                    current: estimate.currentLevel,
                    target: estimate.targetLevel,
                })
            );
        } else {
            tooltipLines.push(
                t('labyrinthClearRate.liveProgressLine', {
                    current: estimate.currentWorkValue,
                    target: estimate.targetWorkValue,
                })
            );
        }
        node.title = tooltipLines.join('\n');
    }

    /**
     * Remove live progress overlay and clear timeout
     */
    clearLiveProgress() {
        if (this.liveProgressTimeout) {
            clearTimeout(this.liveProgressTimeout);
            this.liveProgressTimeout = null;
        }
        document.querySelectorAll(`.${LIVE_PROGRESS_CLASS}`).forEach((el) => el.remove());
    }

    findRoomByMonsterHrid(monsterHrid) {
        if (!this.roomData) return null;
        for (const row of this.roomData) {
            for (const cell of row) {
                if (cell && cell.monsterHrid === monsterHrid) {
                    return cell;
                }
            }
        }
        return null;
    }

    /**
     * The room-grid roomData[y][x] matrix, preferring the live copy this feature tracks off
     * labyrinth_updated (kept fresh across fog reveals/room clears) and falling back to the
     * init payload's copy only for the brief window before the first such event arrives.
     * The raw init_character_data payload's field is "labyrinth" -- "characterLabyrinth" is
     * only a rename the game's own React state applies internally, never present on the wire.
     */
    getRoomDataGrid() {
        return this.roomData || dataManager.characterData?.labyrinth?.roomData || null;
    }

    /**
     * Inject clear rate overlays onto visible labyrinth room cells
     */
    injectOverlays() {
        const skipCells = document.querySelectorAll('[class*="LabyrinthPanel_skipThreshold"]');
        const gridCells = document.querySelectorAll('[class*="LabyrinthPanel_roomCell"]');
        if (!skipCells.length && !gridCells.length) return;

        document.querySelectorAll(`.${BADGE_CLASS}`).forEach((el) => el.remove());
        document.querySelectorAll(`.${GRID_BADGE_CLASS}`).forEach((el) => el.remove());
        this.simQueue = [];

        const automationCells = config.getSetting('labyrinthClearRateAutomation') ? skipCells : [];
        for (const cell of automationCells) {
            const roomHrid = this.extractRoomHrid(cell);
            if (!roomHrid) continue;

            const isSkill = roomHrid.startsWith('/skills/');
            const isMonster = roomHrid.startsWith('/monsters/');
            if (!isSkill && !isMonster) continue;

            if (isSkill) {
                let roomLevel = null;
                if (this.roomData) {
                    const room = this.findRoomByHrid(roomHrid);
                    if (room && !room.isCleared) {
                        roomLevel = Number(room.recommendedLevel || 0);
                    }
                }
                if (!roomLevel) {
                    roomLevel = this.getTargetRoomLevel(roomHrid);
                }
                if (!roomLevel || roomLevel <= 0) continue;

                const isEnhancing = roomHrid === '/skills/enhancing';
                const result = isEnhancing
                    ? this.computeEnhancingClear(roomLevel)
                    : this.computeSkillingClear(roomHrid, roomLevel);

                if (!result) continue;
                this.appendBadge(cell, result, roomLevel);
            } else {
                const roomLevel = this.getCombatRoomLevel(roomHrid);
                if (!roomLevel || roomLevel <= 0) continue;

                const cached = this.getCachedCombatResult(roomHrid, roomLevel);
                if (cached) {
                    this.appendBadge(cell, cached, roomLevel);
                } else {
                    const badge = this.appendPlaceholderBadge(cell);
                    this.queueCombatSim(roomHrid, roomLevel, badge);
                }
            }
        }

        this.injectRoomGridBadges(gridCells);

        this.processSimQueue();
        this.injectRecommendControls();
        this.injectOffsetInputs(skipCells);
        this.injectRecommendationBadges();
    }

    /**
     * @returns {string|null} Where this character's per-room offsets are saved
     */
    getRoomOffsetsKey() {
        const characterId = dataManager.getCurrentCharacterId?.();
        return characterId ? `labyrinthRecommendOffsets_${characterId}` : null;
    }

    async loadRoomOffsets() {
        const key = this.getRoomOffsetsKey();
        if (!key) return;
        try {
            const saved = await storage.getJSON(key, 'settings', {});
            this.roomOffsets = new Map(
                Object.entries(saved || {}).filter(([, offset]) => Number.isInteger(offset) && offset !== 0)
            );
            this.injectOverlays();
        } catch (error) {
            console.error('[LabyrinthClearRate] Failed to load room offsets:', error);
        }
    }

    async saveRoomOffsets() {
        const key = this.getRoomOffsetsKey();
        if (!key) return;
        try {
            await storage.setJSON(key, Object.fromEntries(this.roomOffsets), 'settings');
        } catch (error) {
            console.error('[LabyrinthClearRate] Failed to save room offsets:', error);
        }
    }

    /**
     * Put a small offset box in each room's skip threshold cell. The game redraws these cells, so a
     * missing box is simply added again; the saved value is what the box shows.
     * @param {NodeListOf<Element>} cells
     */
    injectOffsetInputs(cells) {
        for (const cell of cells) {
            const roomHrid = this.extractRoomHrid(cell);
            if (!roomHrid) continue;
            const offset = this.roomOffsets.get(roomHrid) || 0;

            const existing = cell.querySelector(`.${OFFSET_INPUT_CLASS}`);
            if (existing) {
                if (document.activeElement !== existing) existing.value = offset === 0 ? '' : String(offset);
                continue;
            }

            const input = document.createElement('input');
            input.type = 'number';
            input.className = OFFSET_INPUT_CLASS;
            input.min = String(-MAX_SKIP_THRESHOLD);
            input.max = String(MAX_SKIP_THRESHOLD);
            input.step = '1';
            input.placeholder = '+0';
            input.title = t('labyrinthClearRate.offsetTooltip');
            input.value = offset === 0 ? '' : String(offset);
            input.style.cssText =
                'width:3.4em; margin-left:6px; background:#1a1a2e; color:#e0e0e0; border:1px solid #555; border-radius:4px; padding:1px 3px; font-size:0.7rem; text-align:center;';
            input.addEventListener('change', () => {
                const parsed = Math.trunc(Number(input.value));
                const next = Math.min(
                    MAX_SKIP_THRESHOLD,
                    Math.max(-MAX_SKIP_THRESHOLD, Number.isFinite(parsed) ? parsed : 0)
                );
                input.value = next === 0 ? '' : String(next);
                if (next === 0) this.roomOffsets.delete(roomHrid);
                else this.roomOffsets.set(roomHrid, next);
                this.saveRoomOffsets();
                this.injectRecommendationBadges();
                this._updateApplyButtonState();
            });
            cell.appendChild(input);
        }
    }

    /**
     * Inject clear rate badges directly onto the interactive room-grid tiles (the maze the
     * player actually navigates during a run), keyed off the data-room-x/data-room-y coordinates
     * the game renders on every room cell -- indexing directly into roomData[y][x] rather than
     * re-deriving a room identity from sprite icons.
     */
    injectRoomGridBadges(cells) {
        if (!cells.length) return;

        const roomGrid = this.getRoomDataGrid();
        if (!roomGrid) return;

        for (const cell of cells) {
            const x = Number(cell.dataset.roomX);
            const y = Number(cell.dataset.roomY);
            if (!Number.isInteger(x) || !Number.isInteger(y)) continue;

            const room = roomGrid[y]?.[x];
            if (!room || room.isCleared) continue;

            const roomLevel = Number(room.recommendedLevel || 0);
            if (!roomLevel || roomLevel <= 0) continue;

            if (room.skillHrid) {
                const isEnhancing = room.skillHrid === '/skills/enhancing';
                const result = isEnhancing
                    ? this.computeEnhancingClear(roomLevel)
                    : this.computeSkillingClear(room.skillHrid, roomLevel);
                if (!result) continue;
                this.appendGridBadge(cell, result, roomLevel);
            } else if (room.monsterHrid) {
                const cached = this.getCachedCombatResult(room.monsterHrid, roomLevel);
                if (cached) {
                    this.appendGridBadge(cell, cached, roomLevel);
                } else {
                    const badge = this.appendGridPlaceholderBadge(cell);
                    this.queueCombatSim(room.monsterHrid, roomLevel, badge);
                }
            }
        }
    }

    appendGridBadge(cell, result, roomLevel) {
        const badge = document.createElement('span');
        badge.className = GRID_BADGE_CLASS;
        cell.appendChild(badge);
        this.updateBadge(badge, result, roomLevel);
        return badge;
    }

    appendGridPlaceholderBadge(cell) {
        const badge = document.createElement('span');
        badge.className = GRID_BADGE_CLASS;
        badge.textContent = '...';
        badge.title = t('labyrinthClearRate.simulatingCombatTooltip');
        cell.appendChild(badge);
        return badge;
    }

    appendBadge(cell, result, roomLevel) {
        const badge = document.createElement('span');
        badge.className = BADGE_CLASS;
        badge.style.cssText = 'font-size:0.7rem; margin-left:6px; white-space:nowrap;';
        if (result.error) {
            badge.style.color = '#d9534f';
            badge.textContent = t('labyrinthClearRate.loadoutUnavailableBadgeText');
            badge.title = result.error;
        } else {
            badge.style.color = this.getBadgeColor(result.clearChance);
            const pct = Math.round(result.clearChance * 100);
            const timeText = this.formatTime(result.expectedSeconds);
            badge.textContent =
                pct >= 100 ? timeText : t('labyrinthClearRate.badgePercentTime', { pct, time: timeText });
            badge.title = this.formatTooltip(result, roomLevel);
        }

        cell.appendChild(badge);
        return badge;
    }

    appendPlaceholderBadge(cell) {
        const badge = document.createElement('span');
        badge.className = BADGE_CLASS;
        badge.style.cssText = 'font-size:0.7rem; margin-left:6px; white-space:nowrap; color:#999;';
        badge.textContent = '...';
        badge.title = t('labyrinthClearRate.simulatingCombatTooltip');
        cell.appendChild(badge);
        return badge;
    }

    updateBadge(badge, result, roomLevel) {
        const isGridBadge = badge.classList.contains(GRID_BADGE_CLASS);
        if (result.error) {
            badge.style.backgroundColor = '';
            badge.style.color = '#d9534f';
            badge.textContent = t('labyrinthClearRate.loadoutUnavailableBadgeText');
            badge.title = result.error;
            return;
        }
        if (isGridBadge) {
            badge.style.backgroundColor = this.getGridBadgeColor(result.clearChance);
            badge.style.color = '#fff';
        } else {
            badge.style.color = this.getBadgeColor(result.clearChance);
        }
        const pct = Math.round(result.clearChance * 100);
        const timeText = this.formatTime(result.expectedSeconds);
        // Stack percent and time on two lines instead of one "NN% ~M:SS" line -- the grid
        // overlay is only ~46px wide, and that combined line was wider than the tile and got
        // clipped to an ellipsis before the time was ever visible.
        badge.replaceChildren();
        if (pct >= 100) {
            badge.append(timeText);
        } else if (isGridBadge) {
            badge.append(`${pct}%`, document.createElement('br'), timeText);
        } else {
            badge.append(t('labyrinthClearRate.badgePercentTime', { pct, time: timeText }));
        }
        badge.title = this.formatTooltip(result, roomLevel);
    }

    /**
     * Find a room in cached roomData matching the extracted HRID
     */
    findRoomByHrid(skillHrid) {
        if (!this.roomData) return null;
        for (const row of this.roomData) {
            for (const cell of row) {
                if (cell && cell.skillHrid === skillHrid) {
                    return cell;
                }
            }
        }
        return null;
    }

    /**
     * Extract skill HRID from a skip threshold cell's row
     */
    extractRoomHrid(cell) {
        try {
            const row = cell.closest('tr');
            if (!row) return null;

            const useEl = row.querySelector('[class*="LabyrinthPanel_roomLabel"] use');
            if (!useEl) return null;

            const href = useEl.getAttribute('href') || useEl.getAttribute('xlink:href');
            if (!href) return null;

            const slug = href.split('#')[1];
            if (!slug) return null;

            if (href.includes('skills_sprite')) {
                return `/skills/${slug}`;
            }
            return `/monsters/${slug}`;
        } catch {
            return null;
        }
    }

    formatTooltip(result, roomLevel) {
        if (result?.error) return result.error;
        const pct = (v) => formatFixed(v * 100, 1);

        if (result.type === 'skilling') {
            return [
                t('labyrinthClearRate.successDoubleLine', {
                    success: pct(result.successChance),
                    double: pct(result.doubleChance),
                }),
                t('labyrinthClearRate.tooltipActionsLine', {
                    attempts: result.attempts,
                    seconds: formatFixed(result.actionSeconds, 2),
                }),
                t('labyrinthClearRate.tooltipWorkPowerProgress', {
                    workPower: Math.floor(result.workPower),
                    progress: result.progressPerSuccess,
                    target: result.targetProgress,
                }),
                t('labyrinthClearRate.tooltipEffectiveLevel', {
                    level: Math.floor(result.effectiveLevel),
                    baseLevel: result.baseLevel,
                    bonus: Math.floor(result.effectiveLevel - result.baseLevel),
                }),
                t('labyrinthClearRate.tooltipRoomLevelXp', {
                    roomLevel: result.roomLevel,
                    xp: result.xpPerRoom,
                }),
            ].join('\n');
        }

        if (result.type === 'enhancing') {
            return [
                t('labyrinthClearRate.successDoubleLine', {
                    success: pct(result.successChance),
                    double: pct(result.doubleChance),
                }),
                t('labyrinthClearRate.tooltipActionsLine', {
                    attempts: result.attempts,
                    seconds: formatFixed(result.actionSeconds, 2),
                }),
                t('labyrinthClearRate.tooltipEnhancingTarget', {
                    targetLevel: result.targetLevel,
                    level: Math.floor(result.effectiveLevel),
                }),
                t('labyrinthClearRate.tooltipRoomLevelXp', {
                    roomLevel: result.roomLevel,
                    xp: result.xpPerRoom,
                }),
            ].join('\n');
        }

        if (result.type === 'combat') {
            return [
                t('labyrinthClearRate.tooltipCombatWinRate', {
                    winRate: pct(result.winRate),
                    avgFight: Math.round(result.avgFightSeconds),
                }),
                t('labyrinthClearRate.tooltipCombatXp', { xp: Math.round(result.xpPerRoom) }),
                t('labyrinthClearRate.tooltipCombatMonsterRoom', {
                    monster: result.monsterName,
                    roomLevel: result.roomLevel,
                }),
                t('labyrinthClearRate.tooltipCombatLoadout', { loadout: result.loadoutName }),
            ].join('\n');
        }

        const clearPct = Math.round(result.clearChance * 100);
        const timeText = this.formatTime(result.expectedSeconds);
        return t('labyrinthClearRate.tooltipFallback', { pct: clearPct, time: timeText, roomLevel });
    }

    getBadgeColor(clearChance) {
        if (clearChance >= 0.95) return '#00c896';
        if (clearChance >= 0.7) return '#f0ad4e';
        return '#d9534f';
    }

    // Filled-pill background for the room grid overlay - a graduated 5-step traffic-light scale
    // reads faster at a glance on a ~46px tile than tinting small text against a flat dark
    // background (the 3-step getBadgeColor() scheme used for the inline Automation-tab rows).
    // The default palette is vivid; the "dim tile colors" setting selects the darker palette
    // (darkened ~45% so white text clears WCAG's 4.5:1 contrast minimum).
    getGridBadgeColor(clearChance) {
        const dim = config.getSetting('labyrinthDimTileColors');
        if (clearChance >= 0.95) return dim ? '#116935' : '#1fbf60';
        if (clearChance >= 0.8) return dim ? '#416517' : '#77b82a';
        if (clearChance >= 0.6) return dim ? '#745f0e' : '#d2ac19';
        if (clearChance >= 0.4) return dim ? '#744311' : '#d27a1f';
        return dim ? '#772929' : '#d84b4b';
    }

    /**
     * Compute skilling metrics from override buff arrays instead of live data.
     * @param {string} skillId - e.g. "woodcutting"
     * @param {string} actionTypeHrid - e.g. "/action_types/woodcutting"
     * @param {Object} overrides
     * @param {Array} [overrides.equipmentBuffs] - Equipment buff objects for this action type
     * @param {Array} [overrides.communityBuffs] - Community buff objects
     * @param {Array} [overrides.houseBuffs] - House room buff objects
     * @param {Array} [overrides.crateBuffs] - Crate buff objects
     * @param {Object} [overrides.tokenUpgrades] - {speed, efficiency, success, doubleProgress}
     * @returns {Object} {skillLevelBonus, efficiencyBonus, actionSpeedBonus, successBonus, doubleProgressBonus}
     */
    getSkillingMetricsFromOverrides(skillId, actionTypeHrid, overrides) {
        const metrics = {
            skillLevelBonus: 0,
            efficiencyBonus: 0,
            actionSpeedBonus: 0,
            successBonus: 0,
            doubleProgressBonus: 0,
        };

        const skillLevelType = `/buff_types/${skillId}_level`;
        const skillSuccessType = `/buff_types/${skillId}_success`;

        const buffSources = [
            overrides.equipmentBuffs,
            overrides.communityBuffs,
            overrides.houseBuffs,
            dataManager.characterData?.achievementActionTypeBuffsMap?.[actionTypeHrid],
            dataManager.characterData?.guildActionTypeBuffsMap?.[actionTypeHrid],
        ];

        for (const buffs of buffSources) {
            if (!Array.isArray(buffs)) continue;
            for (const buff of buffs) {
                if (!buff?.typeHrid) continue;
                const amount = (buff.flatBoost || 0) + (buff.ratioBoost || 0);
                if (amount === 0) continue;
                this.applyBuff(metrics, buff.typeHrid, amount, skillLevelType, skillSuccessType);
            }
        }

        for (const buff of overrides.crateBuffs || []) {
            if (!buff?.typeHrid) continue;
            const amount = (buff.flatBoost || 0) + (buff.ratioBoost || 0);
            if (amount === 0) continue;
            this.applyBuff(metrics, buff.typeHrid, amount, skillLevelType, skillSuccessType);
        }

        const upgrades = overrides.tokenUpgrades || { speed: 0, efficiency: 0, success: 0, doubleProgress: 0 };
        metrics.actionSpeedBonus += upgrades.speed * UPGRADE_STEP;
        metrics.efficiencyBonus += upgrades.efficiency * UPGRADE_STEP;
        metrics.successBonus += upgrades.success * UPGRADE_SUCCESS_STEP;
        metrics.doubleProgressBonus += upgrades.doubleProgress * UPGRADE_STEP;

        return metrics;
    }

    /**
     * Compute skilling clear from pre-built metrics and base level.
     * @param {Object} metrics - From getSkillingMetrics() or getSkillingMetricsFromOverrides()
     * @param {number} baseLevel - Character skill level
     * @param {number} roomLevel - Labyrinth room level
     * @returns {Object} Clear result with stats
     */
    computeSkillingClearWithParams(metrics, baseLevel, roomLevel) {
        const effectiveLevel = baseLevel + metrics.skillLevelBonus;
        const levelDelta = effectiveLevel - roomLevel;
        const levelBonus = levelDelta >= 0 ? levelDelta * 0.005 : levelDelta * 0.01;
        const successChance = Math.min(
            1,
            Math.max(0.05, BASE_SKILLING_SUCCESS * (1 + levelBonus + metrics.successBonus))
        );
        const doubleChance = Math.min(1, Math.max(0, metrics.doubleProgressBonus + (metrics.gatheringBonus || 0)));

        const workPower = effectiveLevel * (1 + metrics.efficiencyBonus);
        const progressPerSuccess = Math.max(0, Math.floor(workPower));
        const targetProgress = roomLevel * 10;

        const actionSeconds = BASE_SKILLING_TIME / Math.max(0.05, 1 + metrics.actionSpeedBonus);
        const attempts = Math.max(1, Math.floor(ROOM_DURATION / actionSeconds));

        const clearStats = this.computeNonEnhancingClearStats(
            attempts,
            successChance,
            doubleChance,
            progressPerSuccess,
            targetProgress
        );
        const result = this.buildResult(clearStats, actionSeconds);
        result.type = 'skilling';
        result.effectiveLevel = effectiveLevel;
        result.baseLevel = baseLevel;
        result.successChance = successChance;
        result.doubleChance = doubleChance;
        result.attempts = attempts;
        result.actionSeconds = actionSeconds;
        result.workPower = workPower;
        result.progressPerSuccess = progressPerSuccess;
        result.targetProgress = targetProgress;
        result.roomLevel = roomLevel;
        result.xpPerRoom = roomLevel * 50;
        return result;
    }

    /**
     * Compute enhancing clear from pre-built metrics and base level.
     * @param {Object} metrics - From getSkillingMetrics() or getSkillingMetricsFromOverrides()
     * @param {number} baseLevel - Character enhancing level
     * @param {number} roomLevel - Labyrinth room level
     * @returns {Object} Clear result with stats
     */
    computeEnhancingClearWithParams(metrics, baseLevel, roomLevel) {
        const effectiveLevel = baseLevel + metrics.skillLevelBonus;
        const levelDelta = effectiveLevel - roomLevel;
        const levelBonus = levelDelta >= 0 ? levelDelta * 0.005 : levelDelta * 0.01;
        const successChance = Math.min(
            1,
            Math.max(0.05, BASE_SKILLING_SUCCESS * (1 + levelBonus + metrics.successBonus))
        );
        const doubleChance = Math.min(1, Math.max(0, metrics.doubleProgressBonus));

        const actionSeconds = BASE_ENHANCING_TIME / Math.max(0.05, 1 + metrics.actionSpeedBonus);
        const attempts = Math.max(1, Math.floor(ROOM_DURATION / actionSeconds));
        const targetLevel = 5;

        const clearStats = this.computeEnhancingClearStats(attempts, successChance, doubleChance, targetLevel);
        const result = this.buildResult(clearStats, actionSeconds);
        result.type = 'enhancing';
        result.effectiveLevel = effectiveLevel;
        result.baseLevel = baseLevel;
        result.successChance = successChance;
        result.doubleChance = doubleChance;
        result.attempts = attempts;
        result.actionSeconds = actionSeconds;
        result.targetLevel = targetLevel;
        result.roomLevel = roomLevel;
        result.xpPerRoom = roomLevel * 50;
        return result;
    }

    formatTime(seconds) {
        if (!Number.isFinite(seconds) || seconds <= 0) return '—';
        if (seconds >= 9999) return '∞';
        const s = Math.round(seconds);
        if (s < 60) return t('labyrinthClearRate.timeApproxSeconds', { seconds: s });
        const m = Math.floor(s / 60);
        const rem = s % 60;
        return `${m}:${rem.toString().padStart(2, '0')}`;
    }
}

const labyrinthClearRate = new LabyrinthClearRate();
export default labyrinthClearRate;
export {
    LabyrinthClearRate,
    wilsonInterval,
    isClearRateDecisive,
    isClearRatePrecise,
    isClearTimeDecisive,
    parseClearTime,
    formatClearTimeInput,
};
