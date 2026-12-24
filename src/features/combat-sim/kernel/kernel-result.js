/**
 * Metz kernel result adapter
 *
 * Turns the Metz kernel's result into the shape of the built-in engine's SimResult, so every panel
 * that reads a simulation result keeps working whichever simulator ran. Runs inside the simulation
 * worker. Pure.
 *
 * What the kernel does not report is left empty rather than made up: wipeEvents (and their combat
 * logs), maxEnrageStack, timeSpentAlive, bossSpawns, manaUsed, hitpointsGained, manapointsGained and
 * hitpointsSpent. No panel reads the last six; Wipe Events simply has nothing to list.
 */

const ONE_SECOND_NS = 1e9;

/** Marks which simulator produced a result. Read by describeSimEngine(). */
export const SIM_ENGINE_KERNEL = 'kernel';
export const SIM_ENGINE_BUILTIN = 'builtin';

/**
 * @param {Object} result - The kernel's result for one job
 * @param {Object} context
 * @param {Object} context.gameData
 * @param {string} context.zoneHrid
 * @param {number} context.difficultyTier
 * @param {Object} [context.labyrinth] - { monsterHrid, roomLevel, maxAttempts } for a Labyrinth run
 * @param {number} [context.elapsedMs] - Wall time the kernel took
 * @returns {Object} A SimResult-shaped plain object
 */
export function toSimResult(result, context) {
    const { gameData, zoneHrid, difficultyTier } = context;
    const labyrinth = context.labyrinth || null;
    const players = result.players || [];

    const simResult = {
        deaths: {},
        experienceGained: {},
        encounters: 0,
        consumablesUsed: {},
        hitpointsGained: {},
        manapointsGained: {},
        debuffOnLevelGap: {},
        dropRateMultiplier: {},
        rareFindMultiplier: {},
        combatDropQuantity: {},
        playerRanOutOfMana: { player1: false, player2: false, player3: false, player4: false, player5: false },
        playerRanOutOfManaTime: {},
        manaUsed: {},
        timeSpentAlive: [],
        bossSpawns: [],
        hitpointsSpent: {},
        zoneName: zoneHrid,
        difficultyTier: difficultyTier || 0,
        isDungeon: false,
        dungeonsCompleted: 0,
        dungeonsFailed: 0,
        maxWaveReached: 0,
        numberOfPlayers: players.length,
        maxEnrageStack: 0,
        wipeEvents: [],
        totalDamageDealt: {},
        killDropContext: {},
        dungeonCompletionDropContext: { count: 0, byPlayer: {} },
        totalDungeonCompletionDuration: 0,
        simulatedTime: (result.simulatedSeconds || 0) * ONE_SECOND_NS,
        simEngine: { name: SIM_ENGINE_KERNEL, elapsedMs: context.elapsedMs ?? null },
    };

    for (const player of players) {
        const hrid = player.hrid;
        if (player.deaths > 0) simResult.deaths[hrid] = player.deaths;
        simResult.experienceGained[hrid] = { ...player.experienceGained };
        simResult.consumablesUsed[hrid] = { ...player.consumablesUsed };
        simResult.debuffOnLevelGap[hrid] = player.debuffOnLevelGap ?? 0;
        simResult.dropRateMultiplier[hrid] = 1 + (player.combatDropRate || 0);
        simResult.rareFindMultiplier[hrid] = 1 + (player.combatRareFind || 0);
        simResult.combatDropQuantity[hrid] = player.combatDropQuantity || 0;
        simResult.totalDamageDealt[hrid] = player.damageDone || 0;
        simResult.manaUsed[hrid] = {};
        // The kernel reports the total only, as a finished window
        const oomNs = (player.timeOutOfManaSeconds || 0) * ONE_SECOND_NS;
        simResult.playerRanOutOfMana[hrid] = oomNs > 0;
        simResult.playerRanOutOfManaTime[hrid] = {
            isOutOfMana: false,
            startTimeForOutOfMana: 0,
            totalTimeForOutOfMana: oomNs,
        };
    }

    if (labyrinth) {
        simResult.isLabyrinth = true;
        // The engine's rule: an attempt-count run reports finished attempts, a timed run every attempt begun
        simResult.labyAttemptCount =
            labyrinth.maxAttempts > 0 ? result.attemptsCompleted || 0 : result.attemptsStarted || 0;
        simResult.labyrinthMonsterHrid = labyrinth.monsterHrid;
        simResult.roomLevel = labyrinth.roomLevel;
        // In the Labyrinth an encounter is a win
        simResult.encounters = result.wins || 0;
        return simResult;
    }

    simResult.encounters = result.encountersCleared || 0;
    simResult.isDungeon = !!result.isDungeon;

    // Monster deaths, and the drop figures each kill was made with. The kernel reports each player's
    // drop stats once, so every kill carries the same ones.
    for (const [monsterHrid, kills] of Object.entries(result.killsByMonster || {})) {
        if (!(kills > 0)) continue;
        simResult.deaths[monsterHrid] = kills;
        const byPlayer = {};
        for (const player of players) {
            byPlayer[player.hrid] = {
                sumDropRateMultiplier: kills * simResult.dropRateMultiplier[player.hrid],
                sumRareFindMultiplier: kills * simResult.rareFindMultiplier[player.hrid],
                sumCombatDropQuantity: kills * simResult.combatDropQuantity[player.hrid],
            };
        }
        simResult.killDropContext[monsterHrid] = { killCount: kills, byPlayer };
    }

    if (simResult.isDungeon) {
        const completed = result.dungeonsCompleted || 0;
        simResult.dungeonsCompleted = completed;
        simResult.dungeonsFailed = result.dungeonsFailed || 0;
        simResult.dungeonCompletionDropContext.count = completed;
        for (const player of players) {
            simResult.dungeonCompletionDropContext.byPlayer[player.hrid] = {
                sumCombatDropQuantity: completed * simResult.combatDropQuantity[player.hrid],
            };
        }
        // First wave to final kill per completed run, the same span the built-in engine sums (the
        // kernel's dungeonRunSeconds also holds the pause before the next run's first wave)
        let runSeconds = 0;
        for (const seconds of result.dungeonClearSeconds || []) runSeconds += seconds;
        simResult.totalDungeonCompletionDuration = runSeconds * ONE_SECOND_NS;

        if (completed > 0) {
            const zone = gameData?.actionDetailMap?.[zoneHrid];
            simResult.maxWaveReached = zone?.combatZoneInfo?.dungeonInfo?.maxWaves || 0;
        } else {
            for (const row of result.dungeonWaveSeconds || []) {
                if (row.n > 0 && row.wave > simResult.maxWaveReached) simResult.maxWaveReached = row.wave;
            }
        }
    }

    return simResult;
}

/**
 * Mark a built-in engine result with why the kernel did not run.
 * @param {Object} simResult - The engine's SimResult
 * @param {{reason: string, detail: string}|null} skip - Why, or null when the setting is simply off
 * @returns {Object} The same result
 */
export function markBuiltinResult(simResult, skip) {
    if (simResult && typeof simResult === 'object') {
        simResult.simEngine = {
            name: SIM_ENGINE_BUILTIN,
            reason: skip?.reason || null,
            detail: skip?.detail || '',
        };
    }
    return simResult;
}
