/**
 * Enhancement Event Handlers
 * Automatically detects and tracks enhancement events from WebSocket messages
 */

import webSocketHook from '../../core/websocket.js';
import dataManager from '../../core/data-manager.js';
import enhancementTracker from './enhancement-tracker.js';
import enhancementUI from './enhancement-ui.js';
import config from '../../core/config.js';
import { getItemPrices } from '../../utils/market-data.js';
import { calculateSuccessXP, calculateFailureXP, calculateAdjustedAttemptCount } from './enhancement-xp.js';
import { calculateSingleLevelSuccessChance } from '../../utils/enhancement-calculator.js';
import { getAutoDetectedParams } from '../../utils/enhancement-config.js';

/**
 * Setup enhancement event handlers
 */
export function setupEnhancementHandlers() {
    webSocketHook.on('action_completed', handleActionCompleted);

    // Listen for actions_updated to detect new enhancing queues (handles page-load mid-session
    // and sets pending start so the next action_completed creates a session regardless of currentCount)
    webSocketHook.on('actions_updated', handleActionsUpdated);

    // TLA-043 Layer A: handlers are registered above FIRST so a completion can never land in a
    // gap between subscribing and inspecting current state. Only now do we check DataManager's
    // already-cached current action for an Enhance queue that was already running before these
    // handlers existed (enable/reload/re-enable mid-run).
    bootstrapFromCurrentEnhancingAction();
}

/**
 * Layer A of the mid-run bootstrap (TLA-043): if Enhancing is already active per DataManager's
 * cached current character actions and there is no usable tracker session yet, mark a pending
 * mid-run start so the next action_completed creates a session regardless of currentCount. Does
 * not create historical attempts from the cached action.
 */
function bootstrapFromCurrentEnhancingAction() {
    if (!config.getSetting('enhancementTracker')) return;
    if (!enhancementTracker.isInitialized) return;
    if (enhancementTracker.getCurrentSession()) return;

    const activeEnhancingAction = dataManager
        .getCurrentActions()
        .find((action) => action?.actionHrid === '/actions/enhancing/enhance' && action?.isDone !== true);

    if (activeEnhancingAction) {
        enhancementTracker.setPendingStart();
    }
}

/**
 * Handle actions_updated message (detects new enhancing queue)
 * Sets pendingSessionStart so the next action_completed creates a session regardless of currentCount.
 * @param {Object} data - WebSocket message data
 */
async function handleActionsUpdated(data) {
    if (!config.getSetting('enhancementTracker')) return;
    if (!enhancementTracker.isInitialized) return;

    const actions = data.endCharacterActions;
    if (!Array.isArray(actions)) return;

    const enhancingAction = actions.find((a) => a.actionHrid === '/actions/enhancing/enhance');
    if (!enhancingAction) return;

    enhancementTracker.setPendingStart();

    // If the target level or protection level changed, finalize the current session so the
    // next action_completed starts a fresh one instead of continuing the old one.
    const currentSession = enhancementTracker.getCurrentSession();
    if (currentSession) {
        const targetChanged = enhancingAction.enhancingMaxLevel !== currentSession.targetLevel;
        const protectionChanged =
            (enhancingAction.enhancingProtectionMinLevel || 0) !== (currentSession.protectFrom || 0);
        if (targetChanged || protectionChanged) {
            await enhancementTracker.finalizeCurrentSession();
        }
    }
}

/**
 * Handle action_completed message (detects enhancement results)
 * @param {Object} data - WebSocket message data
 */
async function handleActionCompleted(data) {
    if (!config.getSetting('enhancementTracker')) return;
    if (!enhancementTracker.isInitialized) return;

    const action = data.endCharacterAction;
    if (!action) return;

    if (action.actionHrid !== '/actions/enhancing/enhance') {
        return;
    }

    await handleEnhancementResult(action);
}

/**
 * Extract protection item HRID from action data
 * @param {Object} action - Enhancement action data
 * @returns {string|null} Protection item HRID or null
 */
function getProtectionItemHrid(action) {
    if (!action.enhancingProtectionMinLevel || action.enhancingProtectionMinLevel < 2) {
        return null;
    }

    // Extract protection item from secondaryItemHash (Ultimate Tracker method)
    if (action.secondaryItemHash) {
        const parts = action.secondaryItemHash.split('::');
        if (parts.length >= 3 && parts[2].startsWith('/items/')) {
            return parts[2];
        }
    }

    // Fallback: check if there's a direct enhancingProtectionItemHrid field
    if (action.enhancingProtectionItemHrid) {
        return action.enhancingProtectionItemHrid;
    }

    return null;
}

/**
 * Parse item hash to extract HRID and level
 * Based on Ultimate Enhancement Tracker's parseItemHash function
 * @param {string} primaryItemHash - Item hash from action
 * @returns {Object} {itemHrid, level}
 */
function parseItemHash(primaryItemHash) {
    try {
        // Handle different possible formats:
        // 1. "/item_locations/inventory::/items/enhancers_bottoms::0" (level 0)
        // 2. "161296::/item_locations/inventory::/items/enhancers_bottoms::5" (level 5)
        // 3. Direct HRID like "/items/enhancers_bottoms" (no level)

        let level = 0; // Default to 0 if not specified

        const parts = primaryItemHash.split('::');

        const itemHrid = parts.find((part) => part.startsWith('/items/')) || null;

        // Try to extract enhancement level (last part after ::)
        const lastPart = parts[parts.length - 1];
        if (lastPart && !lastPart.startsWith('/')) {
            const parsedLevel = parseInt(lastPart, 10);
            if (!isNaN(parsedLevel)) {
                level = parsedLevel;
            }
        }

        return { itemHrid, level };
    } catch {
        return { itemHrid: null, level: 0 };
    }
}

/**
 * Get enhancement materials and costs for an item
 * Based on Ultimate Enhancement Tracker's getEnhancementMaterials function
 * @param {string} itemHrid - Item HRID
 * @returns {Array|null} Array of [hrid, count] pairs or null
 */
function getEnhancementMaterials(itemHrid) {
    try {
        const gameData = dataManager.getInitClientData();
        const itemData = gameData?.itemDetailMap?.[itemHrid];

        if (!itemData) {
            return null;
        }

        const costs = itemData.enhancementCosts;

        if (!costs) {
            return null;
        }

        let materials = [];

        // Case 1: Array of objects (current format)
        if (Array.isArray(costs) && costs.length > 0 && typeof costs[0] === 'object') {
            materials = costs.map((cost) => [cost.itemHrid, cost.count]);
        }
        // Object format {"/items/foo": 30, "/items/bar": 20}
        else if (typeof costs === 'object' && !Array.isArray(costs)) {
            materials = Object.entries(costs);
        }

        materials = materials.filter(
            (m) => Array.isArray(m) && m.length === 2 && typeof m[0] === 'string' && typeof m[1] === 'number'
        );

        return materials.length > 0 ? materials : null;
    } catch {
        return null;
    }
}

/**
 * Track material costs for current attempt
 * @param {string} itemHrid - Item HRID
 * @returns {Promise<void>}
 */
async function trackMaterialCosts(itemHrid) {
    const materials = getEnhancementMaterials(itemHrid) || [];

    for (const [resourceHrid, count] of materials) {
        if (resourceHrid.includes('/items/coin')) {
            await enhancementTracker.trackCoinCost(count);
        } else {
            await enhancementTracker.trackMaterialCost(resourceHrid, count);
        }
    }
}

/**
 * Compute the game's modeled success chance for an attempt at the given item/level, using live
 * auto-detected character state (not the enhance-sim's manual/simulator settings, which may not
 * reflect what actually happened). Returns null if it can't be computed (e.g. item level unknown).
 * @param {string} itemHrid - Item HRID being enhanced
 * @param {number} level - Enhancement level being attempted (0-indexed)
 * @returns {number|null} Success chance in [0, 1], or null
 */
function getExpectedSuccessChance(itemHrid, level) {
    try {
        const itemDetailMap = dataManager.getInitClientData()?.itemDetailMap || {};
        const itemLevel = itemDetailMap[itemHrid]?.itemLevel;
        if (typeof itemLevel !== 'number') return null;

        const { enhancingLevel, toolBonus } = getAutoDetectedParams();
        return calculateSingleLevelSuccessChance(level, enhancingLevel, toolBonus, itemLevel);
    } catch (error) {
        console.error('[EnhancementHandlers] Failed to compute expected success chance:', error);
        return null;
    }
}

/**
 * Handle enhancement result (success or failure)
 * @param {Object} action - Enhancement action data
 */
async function handleEnhancementResult(action) {
    try {
        const { itemHrid, level: newLevel } = parseItemHash(action.primaryItemHash);
        const rawCount = action.currentCount || 0;

        if (!itemHrid) {
            return;
        }

        // A completion contains the result level. Below the protection threshold,
        // a positive result implies the first attempt started one level lower.
        const protectFrom = action.enhancingProtectionMinLevel || 0;
        const targetLevel = action.enhancingMaxLevel || Math.min(newLevel + 5, 20);
        const startLevel = newLevel > 0 && newLevel < Math.max(2, protectFrom) ? newLevel - 1 : newLevel;
        // Check for item changes on EVERY attempt (not just rawCount === 1)
        let currentSession = enhancementTracker.getCurrentSession();
        let justCreatedNewSession = false;

        // If session exists but is for a different item, finalize and start new session
        if (currentSession && currentSession.itemHrid !== itemHrid) {
            await enhancementTracker.finalizeCurrentSession();

            const sessionId = await enhancementTracker.startSession(itemHrid, startLevel, targetLevel, protectFrom);
            currentSession = enhancementTracker.getCurrentSession();
            justCreatedNewSession = true;

            enhancementUI.switchToSession(sessionId);
            enhancementUI.scheduleUpdate();
        }

        // If no active session, a completed session for the same item/level may be extendable
        // instead of starting from scratch (Priority 2). This must be checked before falling back
        // to a from-scratch mid-run bootstrap so an extendable session is never shadowed.
        const extendableSessionId = !currentSession
            ? enhancementTracker.findExtendableSession(itemHrid, newLevel)
            : null;

        // On first attempt (rawCount === 1) OR after a clear/new-queue (pendingSessionStart),
        // start a session if none is active yet. TLA-043 Layer B: a proven enhancement
        // completion with no active session and no extendable completed session is itself
        // sufficient evidence Enhancing is already running — it must not depend forever on a
        // pendingSessionStart that may already have been missed (e.g. handlers installed after
        // the queue's actions_updated was delivered).
        const shouldStartNew =
            !currentSession &&
            !justCreatedNewSession &&
            (rawCount === 1 || enhancementTracker.pendingSessionStart || !extendableSessionId);

        if (shouldStartNew) {
            enhancementTracker.pendingSessionStart = false;
            const sessionId = await enhancementTracker.startSession(itemHrid, startLevel, targetLevel, protectFrom);
            currentSession = enhancementTracker.getCurrentSession();

            enhancementUI.switchToSession(sessionId);
            enhancementUI.scheduleUpdate();

            if (!currentSession) {
                return;
            }

            // Session was created mid-run (not at a natural queue start) — we don't have a
            // reliable baseline level, so skip recording success/failure for this first attempt.
            // Costs are still tracked. On a normal rawCount === 1 start, we record as usual.
            justCreatedNewSession = rawCount !== 1;
        }

        // If no active session, extend a completed session for the same item instead of dropping
        // the result.
        if (!currentSession) {
            if (extendableSessionId) {
                await enhancementTracker.extendSessionTarget(extendableSessionId, targetLevel);
                currentSession = enhancementTracker.getCurrentSession();

                enhancementUI.switchToSession(extendableSessionId);
                enhancementUI.scheduleUpdate();
            } else {
                return;
            }
        }

        // Calculate adjusted attempt count (resume-proof)
        const adjustedCount = calculateAdjustedAttemptCount(currentSession);

        // Track costs for EVERY attempt (including first)
        await trackMaterialCosts(itemHrid);

        const previousLevel = currentSession.lastAttempt?.level ?? currentSession.startLevel;

        // Check protection item usage BEFORE recording attempt
        // Track protection cost if protection item exists in action data
        // Protection items are consumed when:
        // 1. Level would have decreased (Mirror of Protection prevents decrease, level stays same)
        const protectionItemHrid = getProtectionItemHrid(action);
        if (protectionItemHrid) {
            const protectFrom = currentSession.protectFrom || 0;
            const shouldTrack = previousLevel >= Math.max(2, protectFrom);

            // Protection is consumed only on failure (level stays same or would have decreased)
            // Successful enhancements do NOT consume a protection item
            if (shouldTrack && newLevel <= previousLevel) {
                // Use market price (like Ultimate Tracker) instead of vendor price
                const marketPrice = getItemPrices(protectionItemHrid, 0);
                let protectionCost = marketPrice?.ask || marketPrice?.bid || 0;
                let protectionIsOutlier = marketPrice
                    ? marketPrice.ask
                        ? marketPrice.askOutlier
                        : marketPrice.bid
                          ? marketPrice.bidOutlier
                          : false
                    : false;

                // Fall back to vendor price if market price unavailable
                if (protectionCost === 0) {
                    const gameData = dataManager.getInitClientData();
                    const protectionItem = gameData?.itemDetailMap?.[protectionItemHrid];
                    if (!protectionItem) {
                        console.warn(
                            `[EnhancementHandlers] Protection item not found in game data: ${protectionItemHrid}`
                        );
                    }
                    protectionCost = protectionItem?.vendorSellPrice || 0;
                    protectionIsOutlier = false;
                }

                await enhancementTracker.trackProtectionCost(protectionItemHrid, protectionCost, protectionIsOutlier);
            }
        }

        const wasSuccess = newLevel > previousLevel;

        // Failure detection:
        // 1. Level decreased (1→0, 5→4, etc.)
        // 2. Stayed at 0 (0→0 fail)
        // 3. Stayed at non-zero level WITH protection item (protected failure)
        const levelDecreased = newLevel < previousLevel;
        const failedAtZero = previousLevel === 0 && newLevel === 0;
        const protectedFailure = previousLevel > 0 && newLevel === previousLevel && protectionItemHrid !== null;
        const wasFailure = levelDecreased || failedAtZero || protectedFailure;

        const wasBlessed = wasSuccess && newLevel - previousLevel >= 2; // Blessed tea detection

        // Update lastAttempt BEFORE recording (so next attempt compares correctly)
        currentSession.lastAttempt = {
            attemptNumber: adjustedCount,
            level: newLevel,
            timestamp: Date.now(),
        };

        // Mid-run bootstraps and item changes lack a reliable baseline. Natural starts count immediately.
        if (!justCreatedNewSession) {
            const expectedChance = getExpectedSuccessChance(itemHrid, previousLevel);

            if (wasSuccess) {
                const xpGain = calculateSuccessXP(previousLevel, itemHrid);
                currentSession.totalXP += xpGain;

                await enhancementTracker.recordSuccess(previousLevel, newLevel, wasBlessed, expectedChance);
                enhancementUI.scheduleUpdate();
            } else if (wasFailure) {
                const xpGain = calculateFailureXP(previousLevel, itemHrid);
                currentSession.totalXP += xpGain;

                await enhancementTracker.recordFailure(previousLevel, newLevel, expectedChance);
                enhancementUI.scheduleUpdate();
            }
        }
        // A nonzero same-level result without a protection item incurs costs only.
    } catch (error) {
        console.error('[EnhancementHandlers] Enhancement result handler failed:', error);
    }
}

/**
 * Cleanup event handlers
 */
export function cleanupEnhancementHandlers() {
    webSocketHook.off('action_completed', handleActionCompleted);
    webSocketHook.off('actions_updated', handleActionsUpdated);
}
