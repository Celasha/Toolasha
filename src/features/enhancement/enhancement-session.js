/**
 * Enhancement Session Data Structure
 * Represents a single enhancement tracking session for one item
 */

/**
 * Session states
 */
export const SessionState = {
    TRACKING: 'tracking', // Currently tracking enhancements
    COMPLETED: 'completed', // Target reached or manually stopped
};

/**
 * Create a new enhancement session
 * @param {string} itemHrid - Item HRID being enhanced
 * @param {string} itemName - Display name of item
 * @param {number} startLevel - Starting enhancement level
 * @param {number} targetLevel - Target enhancement level (1-20)
 * @param {number} protectFrom - Level to start using protection items (0 = never)
 * @returns {Object} New session object
 */
export function createSession(itemHrid, itemName, startLevel, targetLevel, protectFrom = 0) {
    const now = Date.now();

    return {
        // Session metadata
        id: `session_${now}`,
        state: SessionState.TRACKING,
        itemHrid,
        itemName,
        startLevel,
        targetLevel,
        currentLevel: startLevel,
        protectFrom,

        // Timestamps
        startTime: now,
        lastUpdateTime: now,
        endTime: null,

        // Last attempt tracking (for detecting success/failure)
        lastAttempt: {
            attemptNumber: 0,
            level: startLevel,
            timestamp: now,
        },

        // Attempt tracking (per level)
        // Format: { 1: { success: 5, fail: 3, successRate: 0.625 }, ... }
        attemptsPerLevel: {},

        // Cost tracking
        materialCosts: {}, // Format: { itemHrid: { count: 10, totalCost: 50000, isOutlier: false } }
        coinCost: 0,
        coinCount: 0, // Track number of times coins were spent
        protectionCost: 0,
        protectionCount: 0,
        protectionItemHrid: null, // Track which protection item is being used
        protectionCostIsOutlier: false,
        totalCost: 0,

        // Statistics
        totalAttempts: 0,
        totalSuccesses: 0,
        totalFailures: 0,
        totalBlessed: 0, // Successes that jumped +2 or more levels (Blessed Tea)
        totalExpectedSuccesses: 0, // Sum of the game's modeled success chance across all attempts (Enhancing Luck)
        totalXP: 0, // Total XP gained from enhancements
        longestSuccessStreak: 0,
        longestFailureStreak: 0,
        currentStreak: { type: null, count: 0 }, // 'success' or 'fail'

        // Milestones reached
        milestonesReached: [], // [5, 10, 15, 20]

        // Enhancement predictions (optional - calculated at session start)
        predictions: null, // { expectedAttempts, expectedProtections, ... }
    };
}

/**
 * Initialize attempts tracking for a level
 * @param {Object} session - Session object
 * @param {number} level - Enhancement level
 */
export function initializeLevelTracking(session, level) {
    if (!session.attemptsPerLevel[level]) {
        session.attemptsPerLevel[level] = {
            success: 0,
            fail: 0,
            blessed: 0,
            successRate: 0,
            expectedSuccessSum: 0, // Sum of the game's modeled success chance across attempts at this level
        };
    }
}

/**
 * Update success rate for a level
 * @param {Object} session - Session object
 * @param {number} level - Enhancement level
 */
export function updateSuccessRate(session, level) {
    const levelData = session.attemptsPerLevel[level];
    if (!levelData) return;

    const total = levelData.success + levelData.fail;
    levelData.successRate = total > 0 ? levelData.success / total : 0;
}

function recordAttempt(session, previousLevel, newLevel, result, expectedChance) {
    initializeLevelTracking(session, previousLevel);
    const level = session.attemptsPerLevel[previousLevel];
    level[result]++;
    session.totalAttempts++;
    if (typeof expectedChance === 'number') {
        level.expectedSuccessSum += expectedChance;
        session.totalExpectedSuccesses += expectedChance;
    }
    updateSuccessRate(session, previousLevel);
    session.currentLevel = newLevel;
    if (session.currentStreak.type === result) {
        session.currentStreak.count++;
    } else {
        session.currentStreak = { type: result, count: 1 };
    }
    session.lastUpdateTime = Date.now();
}
/**
 * Record a successful enhancement attempt
 * @param {Object} session - Session object
 * @param {number} previousLevel - Level before enhancement (level that succeeded)
 * @param {number} newLevel - New level after success
 * @param {boolean} wasBlessed - Whether this success jumped +2 or more levels (Blessed Tea).
 *   A subtype of success, not counted as an additional attempt/success on top of it.
 * @param {number|null} [expectedChance] - The game's modeled success chance for this attempt
 *   (0-1), for Enhancing Luck. Omitted/null when it couldn't be computed (e.g. live context
 *   unavailable). This contributes no expected value but successes still enter the numerator.
 */
export function recordSuccess(session, previousLevel, newLevel, wasBlessed = false, expectedChance = null) {
    recordAttempt(session, previousLevel, newLevel, 'success', expectedChance);
    session.totalSuccesses++;

    if (wasBlessed) {
        session.attemptsPerLevel[previousLevel].blessed++;
        session.totalBlessed++;
    }

    if (session.currentStreak.count > session.longestSuccessStreak) {
        session.longestSuccessStreak = session.currentStreak.count;
    }

    // Check for milestones
    if ([5, 10, 15, 20].includes(newLevel) && !session.milestonesReached.includes(newLevel)) {
        session.milestonesReached.push(newLevel);
    }

    // Check if target reached
    if (newLevel >= session.targetLevel) {
        finalizeSession(session);
    }
}

/**
 * Record a failed enhancement attempt
 * @param {Object} session - Session object
 * @param {number} previousLevel - Level that failed (level we tried to enhance from)
 * @param {number} newLevel - Actual level after failure
 * @param {number|null} [expectedChance] - The game's modeled success chance for this attempt
 *   (0-1), for Enhancing Luck. See recordSuccess() for when this is omitted.
 */
export function recordFailure(session, previousLevel, newLevel, expectedChance = null) {
    recordAttempt(session, previousLevel, newLevel, 'fail', expectedChance);
    session.totalFailures++;
    session.longestFailureStreak = Math.max(session.longestFailureStreak, session.currentStreak.count);
}

/**
 * Add material cost to session
 * @param {Object} session - Session object
 * @param {string} itemHrid - Material item HRID
 * @param {number} count - Quantity used
 * @param {number} unitCost - Cost per item (from market)
 * @param {boolean} [isOutlier=false] - Whether unitCost was substituted by the outlier guard
 */
export function addMaterialCost(session, itemHrid, count, unitCost, isOutlier = false) {
    if (!session.materialCosts[itemHrid]) {
        session.materialCosts[itemHrid] = {
            count: 0,
            totalCost: 0,
            isOutlier: false,
        };
    }

    session.materialCosts[itemHrid].count += count;
    session.materialCosts[itemHrid].totalCost += count * unitCost;
    session.materialCosts[itemHrid].isOutlier = session.materialCosts[itemHrid].isOutlier || isOutlier;

    // Update total cost
    recalculateTotalCost(session);
}

/**
 * Add coin cost to session
 * @param {Object} session - Session object
 * @param {number} amount - Coin amount spent
 */
export function addCoinCost(session, amount) {
    session.coinCost += amount;
    session.coinCount += 1;
    recalculateTotalCost(session);
}

/**
 * Add protection item cost to session
 * @param {Object} session - Session object
 * @param {string} protectionItemHrid - Protection item HRID
 * @param {number} cost - Protection item cost
 * @param {boolean} [isOutlier=false] - Whether cost was substituted by the outlier guard
 */
export function addProtectionCost(session, protectionItemHrid, cost, isOutlier = false) {
    session.protectionCost += cost;
    session.protectionCount += 1;
    session.protectionCostIsOutlier = session.protectionCostIsOutlier || isOutlier;

    // Store the protection item HRID if not already set
    if (!session.protectionItemHrid) {
        session.protectionItemHrid = protectionItemHrid;
    }

    recalculateTotalCost(session);
}

/**
 * Recalculate total cost from all sources
 * @param {Object} session - Session object
 */
function recalculateTotalCost(session) {
    const materialTotal = Object.values(session.materialCosts).reduce((sum, m) => sum + m.totalCost, 0);

    session.totalCost = materialTotal + session.coinCost + session.protectionCost;
}

/**
 * Get session duration in seconds
 * @param {Object} session - Session object
 * @returns {number} Duration in seconds
 */
export function getSessionDuration(session) {
    const endTime = session.endTime || Date.now();
    return Math.floor((endTime - session.startTime) / 1000);
}

/**
 * Calculate Enhancing Luck for a specific level: actual successes vs. the game's modeled
 * expected successes, mirroring Loot Luck's actual-vs-expected percentage. Requires at least one
 * positive expected sum. All successes count, even when their chance was unavailable.
 * Missing chances add nothing to the denominator.
 * @param {Object} session - Session object
 * @param {number} level - Enhancement level
 * @returns {{luckPercent: number, actualSuccesses: number, expectedSuccesses: number}|null}
 */
export function getLevelEnhancingLuck(session, level) {
    const levelData = session.attemptsPerLevel[level];
    if (!levelData || !levelData.expectedSuccessSum) return null;

    return {
        luckPercent: (levelData.success / levelData.expectedSuccessSum - 1) * 100,
        actualSuccesses: levelData.success,
        expectedSuccesses: levelData.expectedSuccessSum,
    };
}

/**
 * Calculate overall Enhancing Luck across the whole session. See getLevelEnhancingLuck().
 * @param {Object} session - Session object
 * @returns {{luckPercent: number, actualSuccesses: number, expectedSuccesses: number}|null}
 */
export function getOverallEnhancingLuck(session) {
    if (!session.totalExpectedSuccesses) return null;

    return {
        luckPercent: (session.totalSuccesses / session.totalExpectedSuccesses - 1) * 100,
        actualSuccesses: session.totalSuccesses,
        expectedSuccesses: session.totalExpectedSuccesses,
    };
}

/**
 * Finalize session (mark as completed)
 * @param {Object} session - Session object
 */
export function finalizeSession(session) {
    session.state = SessionState.COMPLETED;
    session.endTime = Date.now();
}

/**
 * Check if a completed session can be extended
 * @param {Object} session - Session object
 * @param {string} itemHrid - Item HRID
 * @param {number} currentLevel - Current enhancement level
 * @returns {boolean} True if session can be extended
 */
export function canExtendSession(session, itemHrid, currentLevel) {
    // Must be same item
    if (session.itemHrid !== itemHrid) return false;

    // Must be completed
    if (session.state !== SessionState.COMPLETED) return false;

    // Current level should match where session ended (or close)
    const levelDiff = Math.abs(session.currentLevel - currentLevel);
    return levelDiff <= 1;
}

/**
 * Extend a completed session to a new target level
 * @param {Object} session - Session object
 * @param {number} newTargetLevel - New target level
 */
export function extendSession(session, newTargetLevel) {
    session.state = SessionState.TRACKING;
    session.targetLevel = newTargetLevel;
    session.endTime = null;
    session.lastUpdateTime = Date.now();
}

/**
 * Validate session data integrity
 * @param {Object} session - Session object
 * @returns {boolean} True if valid
 */
export function validateSession(session) {
    if (!session || typeof session !== 'object') return false;

    // Required fields
    if (!session.id || !session.itemHrid || !session.itemName) return false;
    if (typeof session.startLevel !== 'number' || typeof session.targetLevel !== 'number') return false;
    if (typeof session.currentLevel !== 'number') return false;

    // Validate level ranges
    if (session.startLevel < 0 || session.startLevel > 20) return false;
    if (session.targetLevel < 1 || session.targetLevel > 20) return false;
    if (session.currentLevel < 0 || session.currentLevel > 20) return false;

    // Validate costs are non-negative
    if (session.totalCost < 0 || session.coinCost < 0 || session.protectionCost < 0) return false;

    return true;
}

/**
 * Normalize a session loaded from storage so older sessions (persisted before Blessed
 * tracking existed) read with an explicit 0 instead of undefined. Mutates in place.
 * @param {Object} session - Session object
 * @returns {Object} The same session, normalized
 */
export function normalizeSession(session) {
    if (typeof session.totalBlessed !== 'number') {
        session.totalBlessed = 0;
    }
    if (typeof session.totalExpectedSuccesses !== 'number') {
        session.totalExpectedSuccesses = 0;
    }
    if (typeof session.protectionCostIsOutlier !== 'boolean') {
        session.protectionCostIsOutlier = false;
    }

    for (const levelData of Object.values(session.attemptsPerLevel || {})) {
        if (typeof levelData.blessed !== 'number') {
            levelData.blessed = 0;
        }
        if (typeof levelData.expectedSuccessSum !== 'number') {
            levelData.expectedSuccessSum = 0;
        }
    }

    return session;
}
