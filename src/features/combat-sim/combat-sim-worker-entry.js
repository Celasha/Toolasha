/**
 * Combat Simulator Worker Entry
 *
 * This file is bundled into a string at build time by the workerBundlePlugin
 * and runs inside a Web Worker. It receives simulation parameters via
 * postMessage and returns results.
 *
 * A message may carry a `kernel` field (see kernel/kernel-service.js). With a job in it, the run is
 * given to the Metz kernel first; if the kernel refuses the job or stops, the same run goes to the
 * built-in engine below, so a run always gets an answer. Without the field nothing changes.
 */

import { setGameData } from './engine/game-data.js';
import CombatSimulator from './engine/combat-simulator.js';
import Labyrinth from './engine/labyrinth.js';
import Player from './engine/player.js';
import Zone from './engine/zone.js';
import { instantiateKernel } from './kernel/kernel-loader.js';
import { markBuiltinResult, toSimResult } from './kernel/kernel-result.js';
import { KERNEL_SKIP } from './kernel/kernel-skip.js';

/**
 * Run one job on the Metz kernel.
 * @param {Object} data - The start_simulation message
 * @returns {Promise<Object>} A SimResult-shaped object
 */
async function runOnKernel(data) {
    const started = Date.now();
    const kernel = await instantiateKernel(data.kernel.module);
    const result = kernel.simulate(data.kernel.job);
    return toSimResult(result, {
        gameData: data.gameData,
        zoneHrid: data.zoneHrid,
        difficultyTier: data.difficultyTier,
        labyrinth: data.labyrinth || null,
        elapsedMs: Date.now() - started,
    });
}

onmessage = async function (event) {
    const { type, taskId } = event.data;

    if (type !== 'start_simulation') return;

    // Why the built-in engine is running although the kernel was asked for (null: it was not asked for)
    let kernelSkip = event.data.kernel?.skip || null;
    if (event.data.kernel?.job) {
        try {
            const simResult = await runOnKernel(event.data);
            postMessage({ type: 'progress', taskId, progress: 100 });
            postMessage({ type: 'result', taskId, simResult });
            return;
        } catch (error) {
            kernelSkip = { reason: KERNEL_SKIP.FAILED, detail: error?.message || String(error) };
            console.warn('[Toolasha] Metz kernel did not finish this run, using the built-in simulator:', error);
        }
    }

    try {
        const {
            gameData,
            playerDTOs,
            zoneHrid,
            difficultyTier,
            simulationTimeLimit,
            extraBuffsByPlayer,
            labyrinth: labyrinthData,
        } = event.data;

        // Set game data for the engine singleton
        setGameData(gameData);

        // Create Zone (used as fallback even in labyrinth mode for SimResult constructor)
        const zone = new Zone(zoneHrid, difficultyTier);

        // Create Labyrinth if specified
        let labyrinth = null;
        if (labyrinthData) {
            labyrinth = new Labyrinth(
                labyrinthData.monsterHrid,
                labyrinthData.roomLevel,
                labyrinthData.crates || [],
                labyrinthData.maxAttempts || null
            );
        }

        // Create Players
        const players = playerDTOs.map((dto) => {
            const cloned = structuredClone(dto);
            if (labyrinth) {
                cloned.food = cloned.food.map(() => null);
                cloned.drinks = cloned.drinks.map(() => null);
            }
            const player = Player.createFromDTO(cloned);
            // Labyrinth: crate buffs go to zoneBuffs; otherwise use zone buffs
            player.zoneBuffs = labyrinth ? labyrinth.buffs : zone.buffs;
            // Each player owns its own extraBuffs array (CSIM-AUD-019/020) - never one shared
            // reference applied identically to every player.
            player.extraBuffs = extraBuffsByPlayer?.[player.hrid] || [];
            return player;
        });

        // Create simulator with progress callback
        const combatSimulator = new CombatSimulator(
            players,
            zone,
            (progressData) => {
                postMessage({
                    type: 'progress',
                    taskId,
                    progress: Math.round(progressData.progress * 100),
                });
            },
            labyrinth
        );

        // Run simulation
        const simResult = combatSimulator.simulate(simulationTimeLimit);
        if (event.data.kernel) markBuiltinResult(simResult, kernelSkip);

        postMessage({
            type: 'result',
            taskId,
            simResult,
        });
    } catch (error) {
        postMessage({
            type: 'error',
            taskId,
            error: error.message || String(error),
        });
    }
};
