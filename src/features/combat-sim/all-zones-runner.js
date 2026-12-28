/**
 * All Zones Combat Simulator Runner
 * Uses a dedicated coordinator worker (multiWorker) that spawns child simulation workers.
 *
 * Worker-spawned workers get different CPU scheduling from the browser than
 * main-thread-spawned workers, matching Shykai's architecture for better
 * multi-zone throughput.
 */

import { buildExtraBuffsByPlayer, CHANNEL_DEFAULT } from './combat-sim-runner.js';
import WORKER_SCRIPT from './combat-sim-worker-entry.js?worker';
import MULTI_WORKER_SCRIPT from './multi-worker-entry.js?worker';
import { calculateSimRevenue } from './combat-sim-adapter.js';
import config from '../../core/config.js';
import { isKernelEnabled, kernelMessageFor, prepareKernelRuns } from './kernel/kernel-service.js';
import { postStartMessage } from './kernel/kernel-skip.js';

// Checked against the production bundles by scripts/check-combat-sim-singleton.js (one owner only)
export const ALL_ZONES_STATE_IMPLEMENTATION_ID = 'toolasha-sim-all-zones-state-v1';

// Coordinator run per channel (see combat-sim-runner.js): a new run cancels only a run on its own channel
const runs = new Map(); // channel -> { cleanup, reject }
// Bumped by every cancel, so a run still waiting for the Metz kernel file knows it was replaced
const generations = new Map(); // channel -> number

/**
 * Run simulations for all specified zones in parallel via a coordinator worker.
 * @param {Object} params
 * @param {Object} params.gameData - Game data maps from buildGameDataPayload()
 * @param {Array<Object>} params.playerDTOs - Player DTOs from buildAllPlayerDTOs()
 * @param {Array<{zoneHrid: string, difficultyTier: number}>} params.zones - Zones to simulate
 * @param {number} params.hours - Hours to simulate per zone
 * @param {Object} params.communityBuffs - { mooPass, comExp, comDrop }
 * @param {boolean} [params.useEarlyExit] - Skip higher tiers when both XP/hr and profit/hr decline
 * @param {Function} [onProgress] - Called with (percent: 0-100) for overall progress
 * @param {Object} [options]
 * @param {string} [options.channel] - Run slot; a new run only cancels a run on the same channel
 * @returns {Promise<Array<Object>>} Array of SimResults, one per zone (same order as input)
 */
export async function runAllZonesSimulation(params, onProgress, options = {}) {
    const { gameData, playerDTOs, zones, hours, communityBuffs, useEarlyExit } = params;
    const channel = options.channel ?? CHANNEL_DEFAULT;

    if (!zones.length) return [];

    // Cancel any previous run
    cancelAllZonesSimulation(channel);

    const extraBuffsByPlayer = buildExtraBuffsByPlayer(playerDTOs, communityBuffs);
    const ONE_HOUR_NS = 3600 * 1e9;
    const simulationTimeLimit = hours * ONE_HOUR_NS;

    const availableCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    const maxThreadsSetting = config.getSetting('combatSim_maxThreads') || 0;
    const maxWorkers = maxThreadsSetting > 0 ? Math.min(maxThreadsSetting, availableCores) : availableCores;

    // The Metz kernel's side of each zone (see kernel/kernel-service.js): a job, or why that zone
    // stays on the built-in simulator. With the setting off nothing is added and nothing is awaited.
    let kernelRuns;
    if (isKernelEnabled()) {
        const generation = generations.get(channel) || 0;
        const prepared = await prepareKernelRuns(
            { gameData, playerDTOs, extraBuffsByPlayer, simulationTimeLimit },
            zones.map((zone) => ({ zoneHrid: zone.zoneHrid, difficultyTier: zone.difficultyTier }))
        );
        if ((generations.get(channel) || 0) !== generation) throw new Error('Cancelled');
        kernelRuns = prepared.runs.map((run) => kernelMessageFor(prepared.module, run));
    }

    return new Promise((resolve, reject) => {
        const blob = new Blob([MULTI_WORKER_SCRIPT], { type: 'application/javascript' });
        const blobURL = URL.createObjectURL(blob);
        let worker;
        try {
            worker = new Worker(blobURL);
        } catch (error) {
            URL.revokeObjectURL(blobURL);
            reject(error);
            return;
        }

        // Cancellation and startup failure must release the same resources as normal completion.
        const cleanup = () => {
            if (runs.get(channel) !== run) return;
            runs.delete(channel);
            worker.terminate();
            URL.revokeObjectURL(blobURL);
        };
        const run = { cleanup, reject };
        runs.set(channel, run);

        // Per-zone tier metrics for early exit comparison: zoneHrid → [{xpPerHour, profitPerHour}]
        const tierResultsByZone = new Map();

        worker.onmessage = (event) => {
            if (runs.get(channel) !== run) return;
            const msg = event.data;

            if (msg.type === 'progress') {
                if (onProgress) onProgress(Math.round(msg.progress));
            } else if (msg.type === 'zone_tier_result') {
                // Calculate XP/hr and profit/hr for this tier and decide whether to skip the next
                const { zoneHrid, simResult } = msg;
                const simHours = (simResult.simulatedTime || 0) / (3600 * 1e9) || hours;

                // Sum XP across all players and all skills
                let totalXP = 0;
                for (const playerXP of Object.values(simResult.experienceGained || {})) {
                    for (const xp of Object.values(playerXP)) {
                        totalXP += xp;
                    }
                }
                const xpPerHour = totalXP / simHours;

                let profitPerHour = 0;
                try {
                    const revenue = calculateSimRevenue(simResult, gameData, 'player1', simHours);
                    profitPerHour = revenue.netPerHour;
                } catch {
                    // Revenue calculation may fail if market data is unavailable
                }

                const prevResults = tierResultsByZone.get(zoneHrid) || [];
                const currMetrics = { xpPerHour, profitPerHour };

                let skip = false;
                if (prevResults.length > 0) {
                    const prev = prevResults[prevResults.length - 1];
                    if (xpPerHour < prev.xpPerHour && profitPerHour < prev.profitPerHour) {
                        skip = true;
                    }
                }

                prevResults.push(currMetrics);
                tierResultsByZone.set(zoneHrid, prevResults);

                worker.postMessage({ type: 'zone_tier_decision', zoneHrid, skip });
            } else if (msg.type === 'all_zones_result') {
                cleanup();
                if (onProgress) onProgress(100);
                resolve(msg.results);
            } else if (msg.type === 'error') {
                cleanup();
                reject(new Error(msg.error));
            }
        };

        worker.onerror = (error) => {
            cleanup();
            reject(new Error(error.message || 'MultiWorker error'));
        };

        // Send the simulation worker script as a string so the multiWorker can spawn child workers
        try {
            postStartMessage(worker, {
                type: 'start_all_zones',
                workerScript: WORKER_SCRIPT,
                gameData,
                playerDTOs,
                zones,
                simulationTimeLimit,
                extraBuffsByPlayer,
                maxWorkers,
                useEarlyExit: !!useEarlyExit,
                kernelRuns,
            });
        } catch (error) {
            cleanup();
            reject(error);
        }
    });
}

/**
 * Terminate a channel's coordinator worker (kills all child workers too) and reject its pending promise.
 * @param {string} [channel] - Run slot to cancel (default: the shared default channel)
 */
export function cancelAllZonesSimulation(channel = CHANNEL_DEFAULT) {
    generations.set(channel, (generations.get(channel) || 0) + 1);
    const run = runs.get(channel);
    if (!run) return;
    run.cleanup();
    run.reject(new Error('Cancelled'));
}
