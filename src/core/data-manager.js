/**
 * Data Manager Module
 * Central hub for accessing game data
 *
 * Uses official API: localStorageUtil.getInitClientData()
 * Listens to WebSocket messages for player data updates
 */

import webSocketHook from './websocket.js';
import connectionState from './connection-state.js';
import storage from './storage.js';
import { mergeMarketListings } from '../utils/market-listings.js';
import { SCROLL_BUFF_VALUES } from '../utils/scroll-buff-values.js';
import { getMonsterName } from '../utils/game-i18n.js';
import { mergeCharacterTalismans } from '../utils/talismans.js';
import { showCharacterDataWarning, hideCharacterDataWarning } from './character-data-warning.js';
import { getEnhancementMultiplier } from '../utils/enhancement-multipliers.js';

const LOGIN_SCREEN_SELECTORS = [
    '[class*="AuthComponent_authComponent"]',
    '[class*="CharacterSelectPage_characterSelectPage"]',
];

/**
 * True while the game is showing the login form or Character Select.
 * @returns {boolean}
 */
function isAwaitingPlayerLogin() {
    if (typeof document === 'undefined') return false;
    return LOGIN_SCREEN_SELECTORS.some((selector) => document.querySelector(selector));
}

class DataManager {
    constructor() {
        this.webSocketHook = webSocketHook;

        // Static game data (items, actions, monsters, abilities, etc.)
        this.initClientData = null;

        // Player data (updated via WebSocket)
        this.characterData = null;
        this.characterSkills = null;
        this.characterItems = null;
        this.indexedItems = null;
        this.itemIndexByHash = null;
        this.characterActions = [];
        this.characterQuests = []; // Active quests including tasks
        this.characterEquipment = new Map();
        this.characterHouseRooms = new Map(); // House room HRID -> {houseRoomHrid, level}
        this.actionTypeDrinkSlotsMap = new Map(); // Action type HRID -> array of drink items
        this.characterGuildBuffMap = {}; // Guild buff HRID -> {guildBuffHrid, level}
        this.guildBuildingLevelMap = {}; // Building/shrine HRID -> level
        this.monsterSortIndexMap = new Map(); // Monster HRID -> combat zone sortIndex
        this.monsterZoneMap = new Map(); // Monster HRID -> first matching zone, including dungeons
        this.bossMonsterHrids = new Set(); // Monster HRIDs that appear in bossSpawns
        this.battleData = null; // Current battle data (for Combat Sim export on Steam)

        // Trustworthy boundary for the currently in-progress base action's current unit:
        // { actionId, currentCount, unitStartTime }. Used to compute already-elapsed time in
        // the active unit so Action Time Display doesn't re-anchor its ETA to a full fresh
        // action on reload/remount. Persisted per-character so it survives reload; validated
        // against the live actionId/currentCount pair on restore so a stale/mismatched boundary
        // is never trusted (see _syncActionUnitBoundary).
        this.actionUnitBoundary = null;

        // Character tracking for switch detection
        this.currentCharacterId = null;
        this.currentCharacterName = null;
        this.currentCharacterGameMode = null;
        this.isCharacterSwitching = false;
        this.lastCharacterSwitchTime = 0; // Prevent rapid-fire switch loops

        // Character-WebSocket ownership (TLA-018). initGeneration is bumped on every accepted
        // init_character_data so an older async init continuation can detect it was superseded
        // after resuming from an await, and activeSocket is bound to the socket that delivered
        // that accepted init so delayed character-scoped updates from a stale socket (old
        // connection after a switch/reconnect) can be rejected without depending on every
        // payload carrying a character id. Both start permissive (0 / null): no socket/epoch is
        // known yet, matching loadout-state.js's ownership model.
        this.initGeneration = 0;
        this.activeSocket = null;

        // Event listeners
        this.eventListeners = new Map();

        // Achievement buff cache (action type → buff type → flat boost)
        this.achievementBuffCache = {
            source: null,
            byActionType: new Map(),
        };

        // Personal buffs from seals (personal_buffs_updated WebSocket message)
        this.personalActionTypeBuffsMap = {};

        // Per-action-type scroll simulation (Set of buffTypeHrids to simulate)
        this.scrollSimulationByActionType = {};

        // Retry interval for loading static game data
        this.loadRetryInterval = null;
        this.fallbackInterval = null;

        // Debounce timer for refreshing the cross-domain GM-stored characterData snapshot (see
        // _scheduleCrossDomainSnapshotRefresh).
        this.crossDomainSnapshotTimer = null;
        this.crossDomainSnapshotForce = false; // A rare update is waiting in the debounce window
        this.crossDomainSnapshotFingerprint = null; // What the stored snapshot last held, for the frequent updates

        // Setup WebSocket message handlers
        this.setupMessageHandlers();
    }

    /**
     * Initialize the Data Manager
     * Call this after game loads (or immediately - will retry if needed)
     */
    initialize() {
        this.cleanupIntervals();

        // Try to load static game data using official API
        const success = this.tryLoadStaticData();

        // If failed, set up retry polling
        if (!success && !this.loadRetryInterval) {
            this.loadRetryInterval = setInterval(() => {
                if (this.tryLoadStaticData()) {
                    this.cleanupIntervals();
                }
            }, 500); // Retry every 500ms
        }

        // FALLBACK: Continuous polling for missed init_character_data (should not be needed with @run-at document-start)
        // Extended timeout for slower connections/computers (Steam, etc.)
        let fallbackAttempts = 0;
        const maxAttempts = 60; // Poll for up to 30 seconds (60 × 500ms)

        const stopFallbackInterval = () => {
            if (this.fallbackInterval) {
                clearInterval(this.fallbackInterval);
                this.fallbackInterval = null;
            }
        };

        this.fallbackInterval = setInterval(() => {
            fallbackAttempts++;

            // Stop if character data received via WebSocket
            if (this.characterData) {
                stopFallbackInterval();
                return;
            }

            if (fallbackAttempts >= maxAttempts) {
                // init_character_data only arrives after login and character selection, so
                // waiting on either of those screens is not a failure - restart the window.
                if (isAwaitingPlayerLogin()) {
                    fallbackAttempts = 0;
                    return;
                }

                console.error(
                    '[DataManager] Character data not received after 30 seconds. WebSocket hook may have failed.'
                );
                showCharacterDataWarning();
                stopFallbackInterval();
            }
        }, 500); // Check every 500ms
    }

    /**
     * Cleanup polling intervals
     */
    cleanupIntervals() {
        if (this.loadRetryInterval) {
            clearInterval(this.loadRetryInterval);
            this.loadRetryInterval = null;
        }

        if (this.fallbackInterval) {
            clearInterval(this.fallbackInterval);
            this.fallbackInterval = null;
        }
    }

    /**
     * Attempt to load static game data
     * @returns {boolean} True if successful, false if needs retry
     * @private
     */
    tryLoadStaticData() {
        try {
            if (typeof localStorageUtil !== 'undefined' && typeof localStorageUtil.getInitClientData === 'function') {
                const data = localStorageUtil.getInitClientData();
                if (data && Object.keys(data).length > 0) {
                    this.initClientData = data;

                    // Build monster sort index map for task sorting
                    this.buildMonsterSortIndexMap();

                    this._saveClientDataForCrossDomain(data);

                    return true;
                }
            }
            return false;
        } catch (error) {
            console.error('[Data Manager] Failed to load init_client_data:', error);
            return false;
        }
    }

    /**
     * Keep the cross-domain copy of init_client_data (read by the Shykai/Metz sim pages, where
     * dataManager is empty) in step with the game's own cache. The game replays its cached copy
     * to itself instead of re-sending it over the WebSocket unless its data version changed, so
     * the WebSocket hook alone leaves this copy missing or out of date. Rewritten only when the
     * version changes, as the data is large.
     * @param {Object} data - init_client_data as loaded from the game's local storage
     * @private
     */
    _saveClientDataForCrossDomain(data) {
        if (typeof GM_setValue === 'undefined' || typeof GM_getValue === 'undefined') return;

        try {
            const version = String(data.versionTimestamp ?? '');
            if (!version || GM_getValue('toolasha_init_client_data_version', null) === version) return;

            GM_setValue('toolasha_init_client_data', JSON.stringify(data));
            GM_setValue('toolasha_init_client_data_version', version);
        } catch (error) {
            console.error('[Data Manager] Failed to save client data for the combat sim exports:', error);
        }
    }

    /**
     * Setup WebSocket message handlers
     * Listens for game data updates
     */
    setupMessageHandlers() {
        // The copy read from local storage at page start predates a game patch: the new data only
        // arrives over the WebSocket, after that read. Without this, items added by the patch stay
        // unknown until the next reload.
        this.webSocketHook.on('init_client_data', (data) => {
            if (!data?.itemDetailMap) return;

            this.initClientData = data;
            this.buildMonsterSortIndexMap();
            this._saveClientDataForCrossDomain(data);
            this.emit('client_data_updated', data);
        });

        // Handle init_character_data (player data on login/refresh)
        this.webSocketHook.on('init_character_data', async (data, context) => {
            // Detect character switch
            const newCharacterId = data.character?.id;
            const newCharacterName = data.character?.name;

            // Validate character data before processing
            if (!newCharacterId || !newCharacterName) {
                console.error('[DataManager] Invalid character data received:', {
                    hasCharacter: !!data.character,
                    hasId: !!newCharacterId,
                    hasName: !!newCharacterName,
                });
                return; // Don't process invalid character data
            }

            // Track whether this is a character switch or first load
            let isCharacterSwitch = false;

            // Check if this is a character switch (not first load)
            if (this.currentCharacterId && this.currentCharacterId !== newCharacterId) {
                isCharacterSwitch = true;
                // Prevent rapid-fire character switches (loop protection)
                const now = Date.now();
                if (this.lastCharacterSwitchTime && now - this.lastCharacterSwitchTime < 1000) {
                    console.warn('[Toolasha] Ignoring rapid character switch (<1s since last), possible loop detected');
                    return;
                }
                this.lastCharacterSwitchTime = now;

                // Flush all pending storage writes before cleanup (non-blocking)
                // Use setTimeout to prevent main thread blocking during character switch
                setTimeout(async () => {
                    try {
                        if (storage && typeof storage.flushAll === 'function') {
                            await storage.flushAll();
                        }
                    } catch (error) {
                        console.error('[Toolasha] Failed to flush storage before character switch:', error);
                    }
                }, 0);

                // Set switching flag to block feature initialization
                this.isCharacterSwitching = true;

                // Emit character_switching event (cleanup phase)
                this.emit('character_switching', {
                    oldId: this.currentCharacterId,
                    newId: newCharacterId,
                    oldName: this.currentCharacterName,
                    newName: newCharacterName,
                });

                // Update character tracking
                this.currentCharacterId = newCharacterId;
                this.currentCharacterName = newCharacterName;
                this.currentCharacterGameMode = data.character?.gameMode || null;

                // Clear old character data
                this.crossDomainSnapshotFingerprint = null;
                this.characterData = null;
                this.characterSkills = null;
                this.characterItems = null;
                this.characterActions = [];
                this.characterQuests = [];
                this.characterEquipment.clear();
                this.characterHouseRooms.clear();
                this.actionTypeDrinkSlotsMap.clear();
                this.personalActionTypeBuffsMap = {};
                this.characterGuildBuffMap = {};
                this.guildBuildingLevelMap = {};
                this.battleData = null;
                this.actionUnitBoundary = null;

                // Reset switching flag (cleanup complete, ready for re-init)
                this.isCharacterSwitching = false;

                // Emit character_switched event (ready for re-init)
                this.emit('character_switched', {
                    newId: newCharacterId,
                    newName: newCharacterName,
                });
            } else if (!this.currentCharacterId) {
                // First load - set character tracking
                this.currentCharacterId = newCharacterId;
                this.currentCharacterName = newCharacterName;
                this.currentCharacterGameMode = data.character?.gameMode || null;
            }

            // This init is accepted (validated, and not rejected as a rapid-fire switch above).
            // Establish a new ownership epoch and bind the socket that delivered it before any
            // awaits below can interleave with a second accepted init. A same-character
            // reconnect still starts a fresh epoch — WebSocketHook does not serialize async
            // handlers, so two overlapping init_character_data continuations must be
            // distinguishable even when neither payload's character id differs (TLA-018).
            this.initGeneration += 1;
            const generation = this.initGeneration;
            if (context?.socket) {
                this.activeSocket = context.socket;
            } else if (isCharacterSwitch) {
                // No socket context and the character changed: the previously bound socket no
                // longer corresponds to who is active. Fail closed to "unknown" rather than keep
                // trusting a socket that may belong to the departed character.
                this.activeSocket = null;
            }

            // Process new character data normally. Keep characterData.characterItems and
            // this.characterItems on the same live array: several legacy consumers still read
            // characterData directly, while incremental updates mutate this.characterItems.
            // Mirror native presence semantics first so both views exclude only explicit zero.
            // Do not mutate the shared WebSocket payload object: later subscribers should still
            // observe the server message exactly as delivered.
            const characterItems = Array.isArray(data.characterItems)
                ? data.characterItems.filter((item) => item?.count !== 0)
                : [];
            // Keep characterData.characterActions and this.characterActions on the same live
            // array (same reasoning as characterItems above) - actions_updated below mutates
            // this.characterActions in place, and consumers reading characterData.characterActions
            // directly (e.g. the Combat Sim export's current-zone detection) must see those same
            // splices/pushes rather than a frozen copy from login.
            this.characterActions = [...data.characterActions];
            this.characterData = { ...data, characterItems, characterActions: this.characterActions };
            this.characterSkills = data.characterSkills;
            this.characterItems = characterItems;
            this.indexedItems = null;
            this.itemIndexByHash = null;
            this.characterQuests = data.characterQuests || [];

            // Restore/establish the current-unit timing boundary for whatever action is now
            // front-most, so a reload or character switch-back doesn't discard a still-valid
            // partial-progress boundary (see _restoreActionUnitBoundary).
            await this._restoreActionUnitBoundary(newCharacterId, generation);

            if (this.initGeneration !== generation) {
                // A newer init_character_data was accepted while this one was still awaiting its
                // action-unit boundary restore. This continuation is stale: it must not publish
                // derived maps built from its own local `data`, or emit character_initialized,
                // over the newer character's already-installed canonical state (TLA-018).
                console.warn(
                    '[DataManager] Dropping stale init_character_data continuation (superseded by a newer accepted init)'
                );
                return;
            }

            // Build equipment map
            this.updateEquipmentMap(this.characterItems);

            // Build house room map
            this.updateHouseRoomMap(data.characterHouseRoomMap);

            // Build drink slots map (tea buffs)
            this.updateDrinkSlotsMap(data.actionTypeDrinkSlotsMap);

            // Load personal buffs (seal buffs from Labyrinth, may be present on login)
            if (data.personalActionTypeBuffsMap) {
                this.personalActionTypeBuffsMap = data.personalActionTypeBuffsMap;
            }

            // Load guild buff levels and shrine/building levels
            this.characterGuildBuffMap = data.characterGuildBuffMap || {};
            this.guildBuildingLevelMap = data.guildBuildingLevelMap || {};

            // Clear switching flag
            this.isCharacterSwitching = false;

            // Emit character_initialized event (trigger feature initialization)
            // Include flag to indicate if this is a character switch vs first load
            // IMPORTANT: Mutate data object instead of spreading to avoid copying MB of data
            data._isCharacterSwitch = isCharacterSwitch;
            hideCharacterDataWarning();
            this.emit('character_initialized', data);
            connectionState.handleCharacterInitialized(data);
        });

        // Handle actions_updated (action queue changes)
        this.webSocketHook.on('actions_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            // Mirror native MWI queue-state semantics: replace existing actions in place,
            // remove completed actions, and re-sort only when a row is new or its ordinal changes.
            // Removing + appending every update makes array insertion order diverge from the
            // native queue after a reorder; consumers that inspect the first/current action can
            // then accidentally read a queued action instead.
            let queueOrderChanged = false;
            for (const action of data.endCharacterActions) {
                const index = this.characterActions.findIndex((existing) => existing.id === action.id);

                if (action.isDone === true) {
                    if (index !== -1) this.characterActions.splice(index, 1);
                } else if (action.isDone === false) {
                    if (index !== -1) {
                        if (this.characterActions[index].ordinal !== action.ordinal) queueOrderChanged = true;
                        this.characterActions[index] = action;
                    } else {
                        this.characterActions.push(action);
                        queueOrderChanged = true;
                    }
                }
            }

            if (queueOrderChanged) {
                this.characterActions.sort((a, b) => {
                    const aPartyId = a?.partyID ?? 0;
                    const bPartyId = b?.partyID ?? 0;
                    if (aPartyId !== 0 && bPartyId === 0) return -1;
                    if (aPartyId === 0 && bPartyId !== 0) return 1;
                    return (Number(a?.ordinal) || 0) - (Number(b?.ordinal) || 0);
                });
            }

            this._syncActionUnitBoundary();

            this.emit('actions_updated', data);
        });

        // Handle action_completed (action progress)
        this.webSocketHook.on('action_completed', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            const action = data.endCharacterAction;
            if (action.isDone === false) {
                for (let i = 0; i < this.characterActions.length; i++) {
                    if (this.characterActions[i].id === action.id) {
                        // Replace the entire cached action with fresh data from the server
                        // This keeps primaryItemHash, enhancingMaxLevel, etc. up to date
                        this.characterActions[i] = action;
                        break;
                    }
                }
            }

            this._syncActionUnitBoundary();

            // CRITICAL: Update inventory from action_completed (this is how inventory updates during gathering!)
            if (data.endCharacterItems && Array.isArray(data.endCharacterItems) && this.characterItems) {
                this.applyCharacterItemUpdates(data.endCharacterItems, { inventoryOnly: true });

                // Notify items_updated listeners (e.g. networth) of the inventory change
                this.emit('items_updated', data);
            }

            // CRITICAL: Update skill experience from action_completed (this is how XP updates in real-time!)
            if (data.endCharacterSkills && Array.isArray(data.endCharacterSkills) && this.characterSkills) {
                for (const updatedSkill of data.endCharacterSkills) {
                    const skill = this.characterSkills.find((s) => s.skillHrid === updatedSkill.skillHrid);
                    if (skill) {
                        // Update experience (and level if it changed)
                        skill.experience = updatedSkill.experience;
                        if (updatedSkill.level !== undefined) {
                            skill.level = updatedSkill.level;
                        }
                    }
                }
            }

            // Merge ability XP/level changes embedded in action_completed (e.g. combat
            // actions granting ability XP) - a second live path alongside abilities_updated.
            this._mergeCharacterAbilities(data.endCharacterAbilities);

            this.emit('action_completed', data);
        });

        // Handle abilities_updated (ability level/XP changes: leveling up, learning a new
        // ability, or other native ability-state changes outside of action_completed)
        this.webSocketHook.on('abilities_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            this._mergeCharacterAbilities(data.endCharacterAbilities);
        });

        // Handle talismans_updated (a talisman made, rerolled, slotted or deleted), so the worn
        // talismans the combat sim reads are the current ones
        this.webSocketHook.on('talismans_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;
            if (!this.characterData) return;

            this.characterData = {
                ...this.characterData,
                characterTalismans: mergeCharacterTalismans(this.characterData.characterTalismans, data),
            };
            this.emit('talismans_updated', data);
        });

        // Handle items_updated (inventory/equipment changes)
        this.webSocketHook.on('items_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (data.endCharacterItems) {
                if (!this.characterItems) {
                    this.emit('items_updated', data);
                    return;
                }
                // Native MWI keys character-item updates by `hash` and updates its equipment
                // location map in message order. applyCharacterItemUpdates mirrors both maps,
                // including the guarded removal that cannot delete an already-current replacement.
                this.applyCharacterItemUpdates(data.endCharacterItems);
            }

            this.emit('items_updated', data);
        });

        // Handle market_listings_updated (the current character's own market order changes —
        // character-scoped, unlike market_item_order_books_updated below)
        this.webSocketHook.on('market_listings_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (!this.characterData || !Array.isArray(data?.endMarketListings)) {
                return;
            }

            const currentListings = Array.isArray(this.characterData.myMarketListings)
                ? this.characterData.myMarketListings
                : [];
            const updatedListings = mergeMarketListings(currentListings, data.endMarketListings);

            this.characterData = {
                ...this.characterData,
                myMarketListings: updatedListings,
            };

            this.emit('market_listings_updated', {
                ...data,
                myMarketListings: updatedListings,
            });
        });

        // Handle market_item_order_books_updated (order book updates). Global market data, not
        // scoped to the active character — must not be dropped by socket-ownership checks.
        this.webSocketHook.on('market_item_order_books_updated', (data) => {
            this.emit('market_item_order_books_updated', data);
        });

        // Handle action_type_consumable_slots_updated (when user changes tea assignments)
        this.webSocketHook.on('action_type_consumable_slots_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            // Update drink slots map with new consumables
            if (data.actionTypeDrinkSlotsMap) {
                this.updateDrinkSlotsMap(data.actionTypeDrinkSlotsMap);
            }
            // Mirror both maps into characterData - consumers that read
            // characterData.actionTypeFoodSlotsMap/actionTypeDrinkSlotsMap directly (e.g. the
            // Combat Sim export) otherwise keep seeing whichever food/drink was equipped at
            // login, since this.actionTypeDrinkSlotsMap above is a separate Map, not a mirror.
            if (this.characterData) {
                if (data.actionTypeFoodSlotsMap !== undefined) {
                    this.characterData.actionTypeFoodSlotsMap = data.actionTypeFoodSlotsMap;
                }
                if (data.actionTypeDrinkSlotsMap !== undefined) {
                    this.characterData.actionTypeDrinkSlotsMap = data.actionTypeDrinkSlotsMap;
                }
            }

            this.emit('consumables_updated', data);
        });

        // Native skilling/live-buff state family. MWI replaces these maps/arrays wholesale in
        // its own message handlers; mirror that exact replacement contract in canonical
        // characterData before emitting semantic events. Every handler is character/socket
        // scoped through the TLA-018 accepted-socket boundary. Existing separate DataManager
        // mirrors that current getters depend on (characterHouseRooms, personalActionTypeBuffsMap,
        // characterGuildBuffMap) are kept in sync alongside characterData, not replaced by it.

        // Handle house_rooms_updated (room levels + derived house action buffs)
        this.webSocketHook.on('house_rooms_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (data.characterHouseRoomMap !== undefined) {
                this.updateHouseRoomMap(data.characterHouseRoomMap);
                if (this.characterData) this.characterData.characterHouseRoomMap = data.characterHouseRoomMap;
            }
            if (data.houseActionTypeBuffsMap !== undefined && this.characterData) {
                this.characterData.houseActionTypeBuffsMap = data.houseActionTypeBuffsMap;
            }

            this.emit('house_rooms_updated', data);
            this.emit('buffs_updated', data);
        });

        // Handle achievement_buffs_updated
        this.webSocketHook.on('achievement_buffs_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (data.achievementActionTypeBuffsMap !== undefined && this.characterData) {
                this.characterData.achievementActionTypeBuffsMap = data.achievementActionTypeBuffsMap;
            }

            this.emit('achievement_buffs_updated', data);
            this.emit('buffs_updated', data);
        });

        // Handle achievements_updated (an achievement is completed/progressed mid-session).
        // Incremental update set, merged by achievementHrid like _mergeCharacterAbilities -
        // without this, characterData.characterAchievements (what the Combat Sim export reads)
        // only ever reflected achievements completed as of login.
        this.webSocketHook.on('achievements_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (this.characterData && Array.isArray(data.achievements) && data.achievements.length > 0) {
                const achievements = [...(this.characterData.characterAchievements || [])];
                for (const updated of data.achievements) {
                    const index = achievements.findIndex((a) => a.achievementHrid === updated.achievementHrid);
                    if (index !== -1) achievements[index] = updated;
                    else achievements.push(updated);
                }
                this.characterData.characterAchievements = achievements;
            }

            this.emit('achievements_updated', data);
        });

        // Handle moo_pass_buffs_updated
        this.webSocketHook.on('moo_pass_buffs_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (this.characterData) {
                if (data.mooPassBuffs !== undefined) this.characterData.mooPassBuffs = data.mooPassBuffs;
                if (data.mooPassActionTypeBuffsMap !== undefined) {
                    this.characterData.mooPassActionTypeBuffsMap = data.mooPassActionTypeBuffsMap;
                }
            }

            this.emit('moo_pass_buffs_updated', data);
            this.emit('buffs_updated', data);
        });

        // Handle community_buffs_updated
        this.webSocketHook.on('community_buffs_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (this.characterData) {
                if (data.communityBuffs !== undefined) this.characterData.communityBuffs = data.communityBuffs;
                if (data.communityActionTypeBuffsMap !== undefined) {
                    this.characterData.communityActionTypeBuffsMap = data.communityActionTypeBuffsMap;
                }
            }

            this.emit('community_buffs_updated', data);
            this.emit('buffs_updated', data);
        });

        // Handle consumable_buffs_updated (when active consumable buffs expire/refresh)
        this.webSocketHook.on('consumable_buffs_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (data.consumableActionTypeBuffsMap !== undefined && this.characterData) {
                this.characterData.consumableActionTypeBuffsMap = data.consumableActionTypeBuffsMap;
            }

            this.emit('consumable_buffs_updated', data);
            this.emit('buffs_updated', data);
        });

        // Handle equipment_buffs_updated
        this.webSocketHook.on('equipment_buffs_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (this.characterData) {
                if (data.equipmentActionTypeBuffsMap !== undefined) {
                    this.characterData.equipmentActionTypeBuffsMap = data.equipmentActionTypeBuffsMap;
                }
                if (data.equipmentTaskActionBuffs !== undefined) {
                    this.characterData.equipmentTaskActionBuffs = data.equipmentTaskActionBuffs;
                }
            }

            this.emit('equipment_buffs_updated', data);
            this.emit('buffs_updated', data);
        });

        // Handle personal_buffs_updated (seal buffs from Labyrinth)
        this.webSocketHook.on('personal_buffs_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (data.personalActionTypeBuffsMap !== undefined) {
                this.personalActionTypeBuffsMap = data.personalActionTypeBuffsMap;
                if (this.characterData) {
                    this.characterData.personalActionTypeBuffsMap = data.personalActionTypeBuffsMap;
                }
            }
            if (data.characterBuffs !== undefined && this.characterData) {
                this.characterData.characterBuffs = data.characterBuffs || [];
            }

            this.emit('personal_buffs_updated', data);
            this.emit('buffs_updated', data);
        });

        // Handle guild_buffs_updated (purchased guild buffs + derived action-type buffs).
        // guildBuildingLevelMap (shrine/building lifecycle) is a separate native message
        // (guild_updated), handled by its own listener below.
        this.webSocketHook.on('guild_buffs_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            this.characterGuildBuffMap = data.characterGuildBuffMap || {};
            if (this.characterData) {
                this.characterData.characterGuildBuffMap = this.characterGuildBuffMap;
                this.characterData.guildActionTypeBuffsMap = data.guildActionTypeBuffsMap || {};
            }

            this.emit('guild_buffs_updated', data);
            this.emit('buffs_updated', data);
        });

        // Handle guild_updated (shrine/building levels + guild info). Without this,
        // guildBuildingLevelMap would only ever reflect whatever guild was active at the last
        // init_character_data - going stale the moment a character switches guilds mid-session,
        // since guild_buffs_updated (above) refreshes the purchased/active buff levels live but
        // never the shrine building's unlocked cap.
        this.webSocketHook.on('guild_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            this.guildBuildingLevelMap = data.guildBuildingLevelMap || {};
            if (this.characterData) {
                this.characterData.guildBuildingLevelMap = this.guildBuildingLevelMap;
            }

            this.emit('guild_updated', data);
        });

        // Handle skills_updated (when user gains skill levels)
        this.webSocketHook.on('skills_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            // Update character skills with new levels. Also mirror into characterData -
            // this.characterSkills alone used to go stale the moment a skills_updated arrived,
            // since reassigning it detaches it from whatever array characterData.characterSkills
            // still points to (every consumer reading characterData.characterSkills directly,
            // e.g. the Combat Sim export, would keep seeing the character's skills as of login).
            if (data.characterSkills) {
                this.characterSkills = data.characterSkills;
                if (this.characterData) this.characterData.characterSkills = data.characterSkills;
            }

            this.emit('skills_updated', data);
        });

        // Handle character_stats_updated (combatUnit - equipped abilities/combat stats - and
        // noncombatStats change on ability equip/unequip, stat-affecting item changes, etc.).
        // Without this, characterData.combatUnit (the only place equipped-ability state lives)
        // was never refreshed after init_character_data, so the Combat Sim export kept
        // reporting whichever abilities were equipped at login.
        this.webSocketHook.on('character_stats_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (this.characterData) {
                if (data.combatUnit !== undefined) this.characterData.combatUnit = data.combatUnit;
                if (data.noncombatStats !== undefined) this.characterData.noncombatStats = data.noncombatStats;
            }

            this.emit('character_stats_updated', data);
        });

        // Handle party_updated (joining/leaving a party, party zone/difficulty changes). Full
        // replace, matching characterData.partyInfo's own shape - without this, the Combat Sim
        // export kept exporting whatever party (or lack of one) was active at login.
        this.webSocketHook.on('party_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (this.characterData && data.partyInfo !== undefined) {
                this.characterData.partyInfo = data.partyInfo;
            }

            this.emit('party_updated', data);
        });

        // Handle all_combat_triggers_updated (bulk trigger replace - e.g. loadout switch) and
        // combat_triggers_updated (single ability/consumable trigger edit). Without these,
        // characterData.abilityCombatTriggersMap/consumableCombatTriggersMap were only ever as
        // fresh as login, so edited trigger conditions never reached the Combat Sim export.
        this.webSocketHook.on('all_combat_triggers_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (this.characterData) {
                if (data.abilityCombatTriggersMap !== undefined) {
                    this.characterData.abilityCombatTriggersMap = data.abilityCombatTriggersMap;
                }
                if (data.consumableCombatTriggersMap !== undefined) {
                    this.characterData.consumableCombatTriggersMap = data.consumableCombatTriggersMap;
                }
            }

            this.emit('all_combat_triggers_updated', data);
        });

        this.webSocketHook.on('combat_triggers_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (this.characterData) {
                const isAbility = data.combatTriggerTypeHrid === '/combat_trigger_types/ability';
                if (isAbility && data.abilityHrid) {
                    this.characterData.abilityCombatTriggersMap = {
                        ...(this.characterData.abilityCombatTriggersMap || {}),
                        [data.abilityHrid]: data.combatTriggers,
                    };
                } else if (!isAbility && data.itemHrid) {
                    this.characterData.consumableCombatTriggersMap = {
                        ...(this.characterData.consumableCombatTriggersMap || {}),
                        [data.itemHrid]: data.combatTriggers,
                    };
                }
            }

            this.emit('combat_triggers_updated', data);
        });

        // Handle new_battle (combat start - for Combat Sim export on Steam)
        this.webSocketHook.on('new_battle', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            // Store battle data (includes party consumables)
            this.battleData = data;
        });

        // Handle character_info_updated (task slot changes, cooldown timestamps, etc.)
        this.webSocketHook.on('character_info_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (this.characterData && data.characterInfo) {
                this.characterData.characterInfo = data.characterInfo;
            }
            this.emit('character_info_updated', data);
        });

        // Handle setting_updated (labyrinth skip thresholds, crate selection, etc.)
        this.webSocketHook.on('setting_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (this.characterData && data.characterSetting) {
                this.characterData.characterSetting = data.characterSetting;
            }
            this.emit('setting_updated', data);
        });

        // Handle quests_updated (keep characterQuests in sync mid-session)
        this.webSocketHook.on('quests_updated', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;

            if (data.endCharacterQuests && Array.isArray(data.endCharacterQuests)) {
                for (const updatedQuest of data.endCharacterQuests) {
                    const index = this.characterQuests.findIndex((q) => q.id === updatedQuest.id);
                    if (index !== -1) {
                        this.characterQuests[index] = updatedQuest;
                    } else {
                        this.characterQuests.push(updatedQuest);
                    }
                }
                // Remove claimed quests
                this.characterQuests = this.characterQuests.filter((q) => q.status !== '/quest_status/claimed');
            }
            this.emit('quests_updated', data);
        });

        // `loot_opened` is character-scoped, but it has no dedicated DataManager-owned state -
        // feature modules (Openable Analytics) consume it directly. Route it through the same
        // TLA-018 accepted-socket ownership as every other character-scoped handler instead of
        // letting a feature invent its own socket ownership, and capture characterId at
        // acceptance time so a later character switch can't cause the opening to be attributed
        // to whichever character happens to be current when an async consumer continuation
        // resumes.
        this.webSocketHook.on('loot_opened', (data, context) => {
            if (!this._isFromActiveSocket(context)) return;
            if (!this.currentCharacterId) return;

            this.emit('loot_opened', { data, characterId: this.currentCharacterId });
        });

        // Cross-domain combat-sim export (the "Import from Toolasha" button on Metz's/Shykai's
        // own page) reads a GM-storage snapshot of init_character_data instead of this live
        // characterData, since no game WebSocket exists on a third-party domain. That snapshot
        // was previously written ONLY on init_character_data itself, so it froze at login and
        // never reflected later gear swaps, ability re-equips, skill-ups, party changes, trigger
        // edits, or food/drink swaps - exactly what "Import from Toolasha" has been exporting
        // stale. Listen for every message type above that can mutate characterData and refresh
        // the GM snapshot from the current in-memory characterData shortly after, debounced so a
        // burst of updates (e.g. several items_updated in a row) writes once, not once per message.
        // Fires on nearly every action, and nearly always only moves XP or item counts, which the sim
        // never reads. Those refresh only when something the sim does read changed.
        const frequentCharacterDataEvents = new Set(['items_updated', 'action_completed']);
        const rareCharacterDataEvents = new Set([
            'abilities_updated',
            'skills_updated',
            'character_stats_updated',
            'party_updated',
            'all_combat_triggers_updated',
            'combat_triggers_updated',
            'consumables_updated',
            'achievements_updated',
            'house_rooms_updated',
            'guild_buffs_updated',
            'guild_updated',
            'moo_pass_buffs_updated',
            'talismans_updated',
        ]);
        this.webSocketHook.on('*', (data) => {
            if (frequentCharacterDataEvents.has(data?.type)) {
                this._scheduleCrossDomainSnapshotRefresh(false);
            } else if (rareCharacterDataEvents.has(data?.type)) {
                this._scheduleCrossDomainSnapshotRefresh(true);
            }
        });
    }

    /**
     * Debounce-refresh the GM-stored cross-domain characterData snapshot (see the comment above
     * where this is scheduled). No-ops when GM storage or a loaded characterData aren't
     * available (in-page game consumers never read this snapshot - dataManager.characterData is
     * already live for them).
     * @param {boolean} [force=true] - Write even if the sim-relevant fingerprint is unchanged. False for the
     *     per-action updates, which then write only when a skill level, equipped item or ability changed.
     */
    _scheduleCrossDomainSnapshotRefresh(force = true) {
        if (typeof GM_setValue === 'undefined' || !this.characterData) return;

        if (force) this.crossDomainSnapshotForce = true;
        if (this.crossDomainSnapshotTimer) clearTimeout(this.crossDomainSnapshotTimer);
        this.crossDomainSnapshotTimer = setTimeout(() => {
            this.crossDomainSnapshotTimer = null;
            const forced = this.crossDomainSnapshotForce;
            this.crossDomainSnapshotForce = false;
            if (!this.characterData) return;
            try {
                const fingerprint = this._crossDomainFingerprint();
                if (!forced && fingerprint === this.crossDomainSnapshotFingerprint) return;

                // The sim never reads chat, and it is the largest and most static part of the character
                const { chatHistoryByChannelMap, guildChatHistory, ...snapshot } = this.characterData; // eslint-disable-line no-unused-vars
                GM_setValue('toolasha_init_character_data', JSON.stringify(snapshot));
                this.crossDomainSnapshotFingerprint = fingerprint;
            } catch {
                /* ignore */
            }
        }, 500);
    }

    /**
     * The parts of characterData that change with every action but matter to the combat sim only when a
     * level, an equipped item or an ability changes. XP and inventory counts are left out on purpose.
     * @returns {string}
     */
    _crossDomainFingerprint() {
        const data = this.characterData || {};
        const skills = (data.characterSkills || []).map((skill) => `${skill.skillHrid}:${skill.level}`);
        const equipment = (data.characterItems || [])
            .filter((item) => item?.itemLocationHrid && !item.itemLocationHrid.includes('/item_locations/inventory'))
            .map((item) => `${item.itemLocationHrid}:${item.itemHrid}:${item.enhancementLevel || 0}`);
        const abilities = (data.characterAbilities || []).map(
            (ability) => `${ability.abilityHrid}:${ability.level}:${ability.slotNumber}`
        );
        const equipped = (data.combatUnit?.combatAbilities || []).map(
            (ability) => `${ability.abilityHrid}:${ability.level}`
        );
        return JSON.stringify([skills, equipment, abilities, equipped]);
    }

    /**
     * True unless a character-scoped update is provably from a stale WebSocket — i.e., an
     * accepted init_character_data bound a real socket (this.activeSocket) and this update's
     * context carries a different one. Permissive whenever no socket is bound yet (initial
     * load before any init_character_data, or tests that invoke handlers without a socket
     * context) so this never depends on every payload carrying a character id (TLA-018).
     * @param {{socket?: WebSocket}|null} context
     * @returns {boolean}
     */
    _isFromActiveSocket(context) {
        return !this.activeSocket || context?.socket === this.activeSocket;
    }

    /**
     * Index a new inventory once, on its first hash update. An ambiguous legacy snapshot
     * with duplicate hashes keeps the original first-match scan for that inventory.
     * @private
     */
    _indexItemHashes() {
        this.indexedItems = this.characterItems;
        this.itemIndexByHash = new Map();
        for (let index = 0; index < this.characterItems.length; index++) {
            const hash = this.characterItems[index]?.hash;
            if (!hash) continue;
            if (this.itemIndexByHash.has(hash)) {
                this.itemIndexByHash = null;
                return;
            }
            this.itemIndexByHash.set(hash, index);
        }
    }

    /**
     * Find the existing record targeted by an incremental character-item update. Current MWI
     * payloads expose `hash` (character + location + item + enhancement), which is authoritative.
     * Older/fallback payloads may only expose `id`, so matching deliberately supports transitions
     * between legacy id-only and current hash-aware records without letting a reused id collapse
     * two distinct hash variants in the same batch.
     * @param {Object} item
     * @returns {number}
     */
    findCharacterItemIndex(item) {
        if (!item || typeof item !== 'object' || !Array.isArray(this.characterItems)) return -1;

        const hash = item.hash;
        if (hash) {
            if (this.indexedItems !== this.characterItems) this._indexItemHashes();
            // Splicing out a stack shifts later positions. Repair a shifted entry on
            // its next access instead of reindexing the entire tail after every sale.
            const hint = this.itemIndexByHash?.get(hash);
            if (hint !== undefined && this.characterItems[hint]?.hash === hash) return hint;
            if (hint !== undefined || !this.itemIndexByHash) {
                const index = this.characterItems.findIndex((existing) => existing?.hash === hash);
                if (index !== -1) {
                    this.itemIndexByHash?.set(hash, index);
                    return index;
                }
            }

            // A current hash-aware update may replace a legacy cached record that never had a hash.
            if (item.id !== null && item.id !== undefined) {
                const legacyIdIndex = this.characterItems.findIndex(
                    (existing) => !existing?.hash && existing?.id === item.id
                );
                if (legacyIdIndex !== -1) return legacyIdIndex;
            }
            return -1;
        }

        if (item.id !== null && item.id !== undefined) {
            const idIndex = this.characterItems.findIndex((existing) => existing?.id === item.id);
            if (idIndex !== -1) return idIndex;
        }

        if (!item.itemHrid || !item.itemLocationHrid) return -1;
        const level = Number(item.enhancementLevel) || 0;
        return this.characterItems.findIndex(
            (existing) =>
                !existing?.hash &&
                (existing?.id === null || existing?.id === undefined) &&
                existing?.itemLocationHrid === item.itemLocationHrid &&
                existing?.itemHrid === item.itemHrid &&
                (Number(existing?.enhancementLevel) || 0) === level
        );
    }

    /**
     * Apply incremental character-item updates using native MWI identity/presence semantics.
     * Only explicit count === 0 removes a record; omitted count is valid/present.
     * @param {Array<Object>} updates
     * @param {{inventoryOnly?: boolean}} options
     */
    applyCharacterItemUpdates(updates, { inventoryOnly = false } = {}) {
        if (!Array.isArray(this.characterItems)) this.characterItems = [];

        const matchesCurrentEquipment = (current, candidate) => {
            if (!current || !candidate) return false;
            if (candidate.hash) return current.hash === candidate.hash;
            if (candidate.id !== null && candidate.id !== undefined) return current.id === candidate.id;
            return (
                current.itemHrid === candidate.itemHrid &&
                current.itemLocationHrid === candidate.itemLocationHrid &&
                (Number(current.enhancementLevel) || 0) === (Number(candidate.enhancementLevel) || 0)
            );
        };

        for (const item of updates || []) {
            if (!item) continue;
            if (inventoryOnly && item.itemLocationHrid !== '/item_locations/inventory') continue;

            const hasIdentity =
                !!item.hash ||
                (item.id !== null && item.id !== undefined) ||
                (!!item.itemHrid && !!item.itemLocationHrid);
            if (!hasIdentity) continue;

            const index = this.findCharacterItemIndex(item);
            const previous = index !== -1 ? this.characterItems[index] : null;
            const previousLocation = previous?.itemLocationHrid;

            if (item.count === 0) {
                if (index !== -1) this.characterItems.splice(index, 1);
                if (previous?.hash) this.itemIndexByHash?.delete(previous.hash);

                if (!inventoryOnly) {
                    const removedLocation = item.itemLocationHrid || previousLocation;
                    if (removedLocation && removedLocation !== '/item_locations/inventory') {
                        const current = this.characterEquipment.get(removedLocation);
                        // Match native MWI: deleting an old hash must not clear a replacement
                        // that already became current for the same equipment location.
                        const removalMatchesCurrent =
                            item.hash && current?.hash
                                ? current.hash === item.hash
                                : matchesCurrentEquipment(current, previous || item);
                        if (removalMatchesCurrent) this.characterEquipment.delete(removedLocation);
                    }
                }
                continue;
            }

            // Native MWI's hash-keyed Map replaces the full record on update. Preserve that
            // behavior for current hash-aware payloads so an omitted field (notably `count`)
            // cannot inherit stale state from an older object. Legacy id-only payloads still
            // merge because they may be partial compatibility updates.
            const storedItem = item.hash ? item : previous ? { ...previous, ...item } : item;
            if (previous?.hash && !storedItem.hash) this.itemIndexByHash?.delete(previous.hash);
            if (storedItem.hash && !previous?.hash) {
                this.itemIndexByHash?.set(storedItem.hash, index === -1 ? this.characterItems.length : index);
            }
            if (index !== -1) this.characterItems[index] = storedItem;
            else this.characterItems.push(storedItem);

            if (!inventoryOnly) {
                const nextLocation = storedItem.itemLocationHrid;
                // Legacy partial records can represent a move without an explicit old count:0.
                // Avoid leaving a stale equipment pointer in the previous location.
                if (
                    previousLocation &&
                    previousLocation !== '/item_locations/inventory' &&
                    previousLocation !== nextLocation
                ) {
                    const current = this.characterEquipment.get(previousLocation);
                    if (matchesCurrentEquipment(current, previous)) {
                        this.characterEquipment.delete(previousLocation);
                    }
                }

                if (nextLocation && nextLocation !== '/item_locations/inventory') {
                    // Native location-map semantics are update ordered: the last present update
                    // for a location wins, independently of where its hash record sits in our array.
                    this.characterEquipment.set(nextLocation, storedItem);
                }
            }
        }
    }

    /**
     * Build the equipment location map from a full character-item snapshot (initial load).
     * Incremental updates maintain this map directly in applyCharacterItemUpdates so native
     * update ordering and guarded-removal semantics are preserved.
     * @param {Array} items - Full current character items array
     */
    updateEquipmentMap(items) {
        this.characterEquipment.clear();
        for (const item of items || []) {
            if (item?.itemLocationHrid && item.itemLocationHrid !== '/item_locations/inventory' && item.count !== 0) {
                this.characterEquipment.set(item.itemLocationHrid, item);
            }
        }
    }

    /**
     * Update house room map from character house room data
     * @param {Object} houseRoomMap - Character house room map
     */
    updateHouseRoomMap(houseRoomMap) {
        if (!houseRoomMap) {
            return;
        }

        this.characterHouseRooms.clear();
        for (const [_hrid, room] of Object.entries(houseRoomMap)) {
            this.characterHouseRooms.set(room.houseRoomHrid, room);
        }
    }

    /**
     * Update drink slots map from character data
     * @param {Object} drinkSlotsMap - Action type drink slots map
     */
    updateDrinkSlotsMap(drinkSlotsMap) {
        if (!drinkSlotsMap) {
            return;
        }

        this.actionTypeDrinkSlotsMap.clear();
        for (const [actionTypeHrid, drinks] of Object.entries(drinkSlotsMap)) {
            this.actionTypeDrinkSlotsMap.set(actionTypeHrid, drinks || []);
        }
    }

    /**
     * Merge a live ability-state update into the current character's ability list.
     * Mirrors the native client's `updateCharacterAbilities()`: replace by abilityHrid,
     * append if not yet known (newly learned ability). `endCharacterAbilities` is an update
     * set, not necessarily the complete list, so unrelated abilities are preserved. Reassigns
     * `characterData.characterAbilities` (rather than mutating in place) so every consumer
     * that reads it fresh - Ability Book Calculator, Combat Sim adapter, Networth, tooltip
     * prices, Combat Score - stays in sync from this one source with no separate mirror.
     * @param {Array} endCharacterAbilities - Updated/newly learned ability entries
     */
    _mergeCharacterAbilities(endCharacterAbilities) {
        if (!this.characterData || !Array.isArray(endCharacterAbilities) || endCharacterAbilities.length === 0) {
            return;
        }

        const abilities = [...(this.characterData.characterAbilities || [])];
        for (const updated of endCharacterAbilities) {
            const index = abilities.findIndex((a) => a.abilityHrid === updated.abilityHrid);
            if (index !== -1) {
                abilities[index] = updated;
            } else {
                abilities.push(updated);
            }
        }
        this.characterData.characterAbilities = abilities;

        this.emit('abilities_updated', { endCharacterAbilities });
    }

    /**
     * Get static game data
     * @returns {Object} Init client data (items, actions, monsters, etc.)
     */
    getInitClientData() {
        return this.initClientData;
    }

    /**
     * Get combined game data (static + character)
     * Used for features that need both static data and player data
     * @returns {Object} Combined data object
     */
    getCombinedData() {
        if (!this.initClientData) {
            return null;
        }

        return {
            ...this.initClientData,
            // Character-specific data
            characterItems: this.characterItems || [],
            myMarketListings: this.characterData?.myMarketListings || [],
            characterHouseRoomMap: Object.fromEntries(this.characterHouseRooms),
            characterAbilities: this.characterData?.characterAbilities || [],
            abilityCombatTriggersMap: this.characterData?.abilityCombatTriggersMap || {},
        };
    }

    /**
     * Get item details by HRID
     * @param {string} itemHrid - Item HRID (e.g., "/items/cheese")
     * @returns {Object|null} Item details
     */
    getItemDetails(itemHrid) {
        return this.initClientData?.itemDetailMap?.[itemHrid] || null;
    }

    /**
     * Get action details by HRID
     * @param {string} actionHrid - Action HRID (e.g., "/actions/milking/cow")
     * @returns {Object|null} Action details
     */
    getActionDetails(actionHrid) {
        return this.initClientData?.actionDetailMap?.[actionHrid] || null;
    }

    /**
     * Get player's current actions
     * @returns {Array} Current action queue
     */
    getCurrentActions() {
        return [...this.characterActions];
    }

    /**
     * Elapsed time already spent in the currently in-progress base action's active unit, so
     * callers modeling "remaining time" don't double-count that partial unit as a full one.
     * Returns 0 (fail-closed) whenever there's no trustworthy boundary for this exact
     * (actionId, currentCount) pair — e.g. cold start, a completed unit we never observed, or a
     * different action — matching the previous "assume fresh" behavior rather than fabricating
     * a partial estimate.
     * @param {number} actionId - id of the action currently in progress
     * @param {number} currentCount - that action's currentCount at the moment being queried
     * @param {number} unitDurationSeconds - full duration of one base action, for clamping
     * @returns {number} Elapsed seconds in [0, unitDurationSeconds]
     */
    getElapsedSecondsInCurrentUnit(actionId, currentCount, unitDurationSeconds) {
        const boundary = this.actionUnitBoundary;
        if (!boundary || boundary.actionId !== actionId || boundary.currentCount !== currentCount) {
            return 0;
        }
        const elapsedSeconds = (Date.now() - boundary.unitStartTime) / 1000;
        return Math.min(Math.max(0, elapsedSeconds), unitDurationSeconds);
    }

    /**
     * Reconcile the tracked current-unit boundary against the live front action (lowest
     * ordinal). A no-op when the front action's (id, currentCount) is unchanged — that's the
     * same in-progress unit, so its start time must not be reset. Otherwise establishes a
     * fresh boundary at "now": this is exactly right when the front action just transitioned
     * (action_completed continuation, or a new action taking the front slot) since that
     * transition instant IS the new unit's start, and it's the correct fail-closed default
     * when provenance is unknown (e.g. first observation of this pair).
     */
    _syncActionUnitBoundary() {
        const sorted = [...this.characterActions].sort((a, b) => a.ordinal - b.ordinal);
        const front = sorted[0] || null;

        if (!front) {
            this.actionUnitBoundary = null;
            return;
        }

        const existing = this.actionUnitBoundary;
        if (existing && existing.actionId === front.id && existing.currentCount === front.currentCount) {
            return;
        }

        this.actionUnitBoundary = {
            actionId: front.id,
            currentCount: front.currentCount,
            unitStartTime: Date.now(),
        };

        if (this.currentCharacterId) {
            storage.set(this.currentCharacterId, this.actionUnitBoundary, 'actionProgress');
        }
    }

    /**
     * Restore a persisted current-unit boundary on character load/switch/reload. Only trusted
     * when its (actionId, currentCount) still matches the live front action — otherwise at
     * least one unit completed while unobserved, so the old start time is no longer meaningful
     * and _syncActionUnitBoundary falls back to a fresh fail-closed boundary instead.
     *
     * `generation` is the init_character_data ownership epoch (TLA-018) captured by the caller
     * before this await. WebSocketHook does not serialize async handlers, so a second
     * init_character_data can be accepted — bumping `this.initGeneration` — while this restore's
     * own `storage.get()` is still pending. Re-checking the epoch immediately after that await
     * (and before the early-return no-op branch below, which has no await but still runs after
     * the caller's own epoch check) ensures a stale continuation can never install a boundary
     * for a character/init that is no longer the accepted one.
     * @param {number} characterId
     * @param {number} generation
     */
    async _restoreActionUnitBoundary(characterId, generation) {
        const sorted = [...this.characterActions].sort((a, b) => a.ordinal - b.ordinal);
        const front = sorted[0] || null;

        if (!front) {
            if (this.initGeneration === generation) this.actionUnitBoundary = null;
            return;
        }

        const persisted = await storage.get(characterId, 'actionProgress', null);
        if (this.initGeneration !== generation) {
            // Superseded by a newer accepted init while this storage read was pending.
            return;
        }

        this.actionUnitBoundary =
            persisted && persisted.actionId === front.id && persisted.currentCount === front.currentCount
                ? persisted
                : null;

        this._syncActionUnitBoundary();
    }

    /**
     * Get player's equipped items
     * @returns {Map} Equipment map (slot HRID -> item)
     */
    getEquipment() {
        return new Map(this.characterEquipment);
    }

    /**
     * Get MooPass buffs
     * @returns {Array} MooPass buffs array (empty if no MooPass)
     */
    getMooPassBuffs() {
        return this.characterData?.mooPassBuffs || [];
    }

    /**
     * Get the current character's server-resolved offline-progress hour cap. Never reconstructed
     * from purchased upgrades - this is the exact value the server sends.
     * @returns {number|null} Offline hour cap, or null if not yet known
     */
    getOfflineHourCap() {
        return this.characterData?.characterInfo?.offlineHourCap ?? null;
    }

    /**
     * Get the current character's MooPass expiry timestamp, if any.
     * @returns {number|null} Epoch ms, or null if no MooPass / not yet known
     */
    getMooPassExpireTime() {
        return this.characterData?.characterInfo?.mooPassExpireTime ?? null;
    }

    /**
     * Get player's house rooms
     * @returns {Map} House room map (room HRID -> {houseRoomHrid, level})
     */
    getHouseRooms() {
        return new Map(this.characterHouseRooms);
    }

    /**
     * Get house room level
     * @param {string} houseRoomHrid - House room HRID (e.g., "/house_rooms/brewery")
     * @returns {number} Room level (0 if not found)
     */
    getHouseRoomLevel(houseRoomHrid) {
        const room = this.characterHouseRooms.get(houseRoomHrid);
        return room?.level || 0;
    }

    /**
     * Get character's purchased level for a guild buff
     * @param {string} guildBuffHrid - Guild buff HRID (e.g., "/guild_buffs/force_combat")
     * @returns {number} Current purchased level (0 if not purchased)
     */
    getCharacterGuildBuffLevel(guildBuffHrid) {
        return this.characterGuildBuffMap[guildBuffHrid]?.level || 0;
    }

    /**
     * Get guild shrine or building level
     * @param {string} hrid - Building/shrine HRID (e.g., "/guild_shrines/force")
     * @returns {number} Current guild building level (0 if not in a guild or not built)
     */
    getGuildBuildingLevel(hrid) {
        return this.guildBuildingLevelMap[hrid] || 0;
    }

    /**
     * Get active drink items for an action type
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/brewing")
     * @returns {Array} Array of drink items (empty if none)
     */
    getActionDrinkSlots(actionTypeHrid) {
        return this.actionTypeDrinkSlotsMap.get(actionTypeHrid) || [];
    }

    /**
     * Get current character ID
     * @returns {string|null} Character ID or null
     */
    getCurrentCharacterId() {
        return this.currentCharacterId;
    }

    /**
     * Get current character name
     * @returns {string|null} Character name or null
     */
    getCurrentCharacterName() {
        return this.currentCharacterName;
    }

    /**
     * Get current character game mode
     * @returns {string|null} Game mode ('ironcow', 'standard', etc.) or null
     */
    getCurrentCharacterGameMode() {
        return this.currentCharacterGameMode;
    }

    /**
     * Check if character is currently switching
     * @returns {boolean} True if switching
     */
    getIsCharacterSwitching() {
        return this.isCharacterSwitching;
    }

    /**
     * Get community buff level
     * @param {string} buffTypeHrid - Buff type HRID (e.g., "/community_buff_types/production_efficiency")
     * @returns {number} Buff level (0 if not active)
     */
    getCommunityBuffLevel(buffTypeHrid) {
        if (!this.characterData?.communityBuffs) {
            return 0;
        }

        const buff = this.characterData.communityBuffs.find((b) => b.hrid === buffTypeHrid);
        return buff?.level || 0;
    }

    /**
     * Get achievement buffs for an action type
     * Achievement buffs are provided by the game based on completed achievement tiers
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/foraging")
     * @returns {Object} Buff object with stat bonuses (e.g., {gatheringQuantity: 0.02}) or empty object
     */
    getAchievementBuffs(actionTypeHrid) {
        if (!this.characterData?.achievementActionTypeBuffsMap) {
            return {};
        }

        return this.characterData.achievementActionTypeBuffsMap[actionTypeHrid] || {};
    }

    /**
     * Get achievement buff flat boost for an action type and buff type
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/foraging")
     * @param {string} buffTypeHrid - Buff type HRID (e.g., "/buff_types/wisdom")
     * @returns {number} Flat boost value (decimal) or 0 if not found
     */
    getAchievementBuffFlatBoost(actionTypeHrid, buffTypeHrid) {
        const achievementMap = this.characterData?.achievementActionTypeBuffsMap;
        if (!achievementMap) {
            return 0;
        }

        if (this.achievementBuffCache.source !== achievementMap) {
            this.achievementBuffCache = {
                source: achievementMap,
                byActionType: new Map(),
            };
        }

        const actionCache = this.achievementBuffCache.byActionType.get(actionTypeHrid) || new Map();
        if (actionCache.has(buffTypeHrid)) {
            return actionCache.get(buffTypeHrid);
        }

        const achievementBuffs = achievementMap[actionTypeHrid];
        if (!Array.isArray(achievementBuffs)) {
            actionCache.set(buffTypeHrid, 0);
            this.achievementBuffCache.byActionType.set(actionTypeHrid, actionCache);
            return 0;
        }

        const buff = achievementBuffs.find((entry) => entry?.typeHrid === buffTypeHrid);
        const flatBoost = buff?.flatBoost || 0;
        actionCache.set(buffTypeHrid, flatBoost);
        this.achievementBuffCache.byActionType.set(actionTypeHrid, actionCache);
        return flatBoost;
    }

    /**
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/enhancing")
     * @param {string} buffTypeHrid - Buff type HRID (e.g., "/buff_types/enhancing_success")
     * @returns {number} Ratio boost value (decimal) or 0 if not found
     */
    getAchievementBuffRatioBoost(actionTypeHrid, buffTypeHrid) {
        const achievementMap = this.characterData?.achievementActionTypeBuffsMap;
        if (!achievementMap) return 0;

        const achievementBuffs = achievementMap[actionTypeHrid];
        if (!Array.isArray(achievementBuffs)) return 0;

        const buff = achievementBuffs.find((entry) => entry?.typeHrid === buffTypeHrid);
        return buff?.ratioBoost || 0;
    }

    /**
     * Get personal buff flat boost for an action type and buff type (seal buffs from Labyrinth).
     * When scroll simulation is armed for this action type, returns max(active, simulated).
     * @param {string} actionTypeHrid - Action type HRID (e.g., "/action_types/foraging")
     * @param {string} buffTypeHrid - Buff type HRID (e.g., "/buff_types/efficiency")
     * @returns {number} Flat boost value (decimal) or 0 if not found
     */
    getPersonalBuffFlatBoost(actionTypeHrid, buffTypeHrid) {
        const activeValue = this._getActivePersonalBuff(actionTypeHrid, buffTypeHrid);
        const simSet = this.scrollSimulationByActionType[actionTypeHrid];
        if (simSet?.has(buffTypeHrid)) {
            return Math.max(activeValue, SCROLL_BUFF_VALUES[buffTypeHrid] ?? 0);
        }
        return activeValue;
    }

    /**
     * @param {string} actionTypeHrid
     * @param {string} buffTypeHrid
     * @returns {number}
     */
    _getActivePersonalBuff(actionTypeHrid, buffTypeHrid) {
        const personalBuffs = this.personalActionTypeBuffsMap[actionTypeHrid];
        if (!Array.isArray(personalBuffs)) return 0;
        const buff = personalBuffs.find((entry) => entry?.typeHrid === buffTypeHrid);
        return buff?.flatBoost || 0;
    }

    /**
     * Arm scroll simulation for a specific action type before running calculations.
     * @param {string} actionTypeHrid
     * @param {Set<string>} buffTypeSet - Set of buffTypeHrids to simulate
     */
    setScrollSimulation(actionTypeHrid, buffTypeSet) {
        if (buffTypeSet?.size > 0) {
            this.scrollSimulationByActionType[actionTypeHrid] = buffTypeSet;
        } else {
            delete this.scrollSimulationByActionType[actionTypeHrid];
        }
    }

    /**
     * Disarm scroll simulation for a specific action type after calculations are done.
     * @param {string} actionTypeHrid
     */
    clearScrollSimulation(actionTypeHrid) {
        delete this.scrollSimulationByActionType[actionTypeHrid];
    }

    /**
     * Returns true when a scroll buff is being simulated (simulated value > active value).
     * Used by display code to decide whether to show the scroll sprite on a buff row.
     * @param {string} actionTypeHrid
     * @param {string} buffTypeHrid
     * @returns {boolean}
     */
    isBuffBeingSimulated(actionTypeHrid, buffTypeHrid) {
        const simSet = this.scrollSimulationByActionType[actionTypeHrid];
        if (!simSet?.has(buffTypeHrid)) return false;
        return (SCROLL_BUFF_VALUES[buffTypeHrid] ?? 0) > this._getActivePersonalBuff(actionTypeHrid, buffTypeHrid);
    }

    /**
     * Get player's skills
     * @returns {Array|null} Character skills
     */
    getSkills() {
        return this.characterSkills ? [...this.characterSkills] : null;
    }

    /**
     * Get player's inventory
     * @returns {Array|null} Character items
     */
    getInventory() {
        return this.characterItems ? [...this.characterItems] : null;
    }

    /**
     * Get player's market listings
     * @returns {Array} Market listings array
     */
    getMarketListings() {
        return this.characterData?.myMarketListings ? [...this.characterData.myMarketListings] : [];
    }

    /**
     * Get the current blocked character map { [characterId]: name }
     * @returns {Object} Blocked character map, or empty object if not available
     */
    getBlockedCharacterMap() {
        return this.characterData?.blockedCharacterMap || {};
    }

    /**
     * Whether the character still has an unclaimed tutorial quest
     * @returns {boolean}
     */
    hasTutorialQuest() {
        return (this.characterQuests || []).some(
            (quest) => quest.category === '/quest_category/tutorial' && quest.status !== '/quest_status/claimed'
        );
    }

    /**
     * Get active task action HRIDs
     * @returns {Array<string>} Array of action HRIDs that are currently active tasks
     */
    getActiveTaskActionHrids() {
        if (!this.characterQuests || this.characterQuests.length === 0) {
            return [];
        }

        return this.characterQuests
            .filter(
                (quest) =>
                    quest.category === '/quest_category/random_task' &&
                    quest.status === '/quest_status/in_progress' &&
                    quest.actionHrid
            )
            .map((quest) => quest.actionHrid);
    }

    /**
     * Check if an action is currently an active task
     * @param {string} actionHrid - Action HRID to check
     * @returns {boolean} True if action is an active task
     */
    isTaskAction(actionHrid) {
        const activeTasks = this.getActiveTaskActionHrids();
        return activeTasks.includes(actionHrid);
    }

    /**
     * Get task speed bonus from equipped task badges
     * @returns {number} Task speed percentage (e.g., 15 for 15%)
     */
    getTaskSpeedBonus() {
        if (!this.characterEquipment || !this.initClientData) {
            return 0;
        }

        let totalTaskSpeed = 0;

        // Task badges are in trinket slot
        const trinketLocation = '/item_locations/trinket';
        const equippedItem = this.characterEquipment.get(trinketLocation);

        if (!equippedItem || !equippedItem.itemHrid) {
            return 0;
        }

        const itemDetail = this.initClientData.itemDetailMap[equippedItem.itemHrid];
        if (!itemDetail || !itemDetail.equipmentDetail) {
            return 0;
        }

        const taskSpeed = itemDetail.equipmentDetail.noncombatStats?.taskSpeed || 0;
        if (taskSpeed === 0) {
            return 0;
        }

        // Enhancement scales the base stat non-linearly (5× for trinkets), not by a flat step per level
        const multiplier = getEnhancementMultiplier(itemDetail, equippedItem.enhancementLevel || 0);
        totalTaskSpeed = taskSpeed * multiplier * 100; // Convert to percentage

        return totalTaskSpeed;
    }

    /**
     * Build monster-to-sortIndex mapping from combat zone data
     * Used for sorting combat tasks by zone progression order
     * @private
     */
    buildMonsterSortIndexMap() {
        this.monsterSortIndexMap.clear();
        this.monsterZoneMap.clear();
        this.bossMonsterHrids.clear();
        if (!this.initClientData || !this.initClientData.actionDetailMap) {
            return;
        }

        for (const [zoneHrid, action] of Object.entries(this.initClientData.actionDetailMap)) {
            if (action.type !== '/action_types/combat') continue;

            const sortIndex = action.sortIndex;

            // Get regular spawn monsters
            const regularMonsters = action.combatZoneInfo?.fightInfo?.randomSpawnInfo?.spawns || [];

            // Get boss monsters (every 10 battles)
            const bossMonsters = action.combatZoneInfo?.fightInfo?.bossSpawns || [];

            for (const spawn of [...regularMonsters, ...bossMonsters]) {
                const monsterHrid = spawn.combatMonsterHrid;
                if (!monsterHrid) continue;

                // Zone lookup uses the first match in server order, including dungeons.
                // Task sorting and boss detection consider only non-dungeon zones.
                if (!this.monsterZoneMap.has(monsterHrid)) this.monsterZoneMap.set(monsterHrid, zoneHrid);
                if (action.combatZoneInfo?.isDungeon) continue;

                // If monster appears in multiple zones, use earliest zone (lowest sortIndex)
                if (
                    !this.monsterSortIndexMap.has(monsterHrid) ||
                    sortIndex < this.monsterSortIndexMap.get(monsterHrid)
                ) {
                    this.monsterSortIndexMap.set(monsterHrid, sortIndex);
                }
            }

            if (!action.combatZoneInfo?.isDungeon) {
                for (const boss of bossMonsters) {
                    if (boss.combatMonsterHrid) this.bossMonsterHrids.add(boss.combatMonsterHrid);
                }
            }
        }
    }

    /**
     * Find the combat zone actionHrid that contains a given monster
     * @param {string} monsterHrid - Monster HRID (e.g., "/monsters/bear")
     * @returns {string|null} Zone actionHrid or null
     */
    getCombatZoneForMonster(monsterHrid) {
        return this.monsterZoneMap.get(monsterHrid) ?? null;
    }

    /**
     * Get zone sortIndex for a monster (for task sorting)
     * @param {string} monsterHrid - Monster HRID (e.g., "/monsters/rat")
     * @returns {number} Zone sortIndex (999 if not found)
     */
    getMonsterSortIndex(monsterHrid) {
        return this.monsterSortIndexMap.get(monsterHrid) || 999;
    }

    /**
     * Check if a monster is a boss (appears in bossSpawns of any combat zone)
     * @param {string} monsterHrid - Monster HRID (e.g., "/monsters/crystal_colossus")
     * @returns {boolean} True if the monster is a boss
     */
    isBossMonster(monsterHrid) {
        return this.bossMonsterHrids.has(monsterHrid);
    }

    /**
     * Get monster HRID from display name (for task sorting)
     * @param {string} monsterName - Monster display name (e.g., "Jerry")
     * @returns {string|null} Monster HRID or null if not found
     */
    getMonsterHridFromName(monsterName) {
        if (!this.initClientData || !this.initClientData.combatMonsterDetailMap) {
            return null;
        }

        // Search for monster by display name (English or translated)
        for (const [hrid, monster] of Object.entries(this.initClientData.combatMonsterDetailMap)) {
            const displayName = getMonsterName(hrid, monster.name);
            if (displayName === monsterName || monster.name === monsterName) {
                return hrid;
            }
        }

        return null;
    }

    /**
     * Register event listener
     * @param {string} event - Event name
     * @param {Function} callback - Handler function
     */
    on(event, callback) {
        // Copy only on subscription changes so emit can reuse the array as a snapshot.
        const listeners = this.eventListeners.get(event) || [];
        if (!listeners.includes(callback)) {
            this.eventListeners.set(event, [...listeners, callback]);
        }
    }

    /**
     * Unregister event listener
     * @param {string} event - Event name
     * @param {Function} callback - Handler function to remove
     */
    off(event, callback) {
        const listeners = this.eventListeners.get(event);
        if (listeners?.includes(callback)) {
            this.eventListeners.set(
                event,
                listeners.filter((listener) => listener !== callback)
            );
        }
    }

    /**
     * Emit event to all listeners
     * character_switching must run immediately for proper cleanup. `loot_opened` is also
     * dispatched synchronously: it is an accepted character-scoped event whose consumer must
     * capture the opening before a subsequent character cleanup can invalidate feature state.
     * All other events including character_switched and character_initialized are deferred.
     * @param {string} event - Event name
     * @param {*} data - Event data
     */
    emit(event, data) {
        // Snapshot at emit time. Lifecycle listeners commonly unregister themselves
        // during character_switching; iterating the live array would shift entries and
        // deterministically skip the next cleanup handler. Deferred events must also not
        // be delivered to listeners that subscribed after the event was emitted.
        const listeners = this.eventListeners.get(event);
        if (!listeners?.length) return;

        // character_switching (cleanup) and loot_opened (accepted character-scoped event) must
        // run immediately. character_switched can be deferred - it just schedules re-init anyway.
        const isCritical = event === 'character_switching' || event === 'loot_opened';

        if (isCritical) {
            // Run immediately on main thread
            for (const listener of listeners) {
                try {
                    listener(data);
                } catch (error) {
                    console.error(`[Data Manager] Error in ${event} listener:`, error);
                }
            }
        } else {
            // Defer all other events to prevent main thread blocking
            setTimeout(() => {
                for (const listener of listeners) {
                    try {
                        listener(data);
                    } catch (error) {
                        console.error(`[Data Manager] Error in ${event} listener:`, error);
                    }
                }
            }, 0);
        }
    }
}

const dataManager = new DataManager();

export default dataManager;
