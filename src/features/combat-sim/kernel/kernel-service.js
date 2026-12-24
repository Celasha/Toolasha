/**
 * Metz kernel service
 *
 * Main-thread side of the Metz kernel: decides whether a run goes to the kernel, fetches and checks
 * the kernel file once per page, and builds the job a simulation worker will run. The worker falls
 * back to the built-in engine by itself if the kernel refuses or stops, so nothing here can leave a
 * run without an answer.
 *
 * The only network request is a GET of the pinned public file on jsDelivr. Nothing is sent anywhere.
 */

import config from '../../../core/config.js';
import { buildKernelJob } from './kernel-job.js';
import { KERNEL_SKIP, KernelSkipError } from './kernel-skip.js';
import { instantiateKernel } from './kernel-loader.js';
import { KERNEL_PIN, kernelUrl } from './kernel-pin.js';

export const KERNEL_SETTING = 'combatSim_useMetzKernel';

// Checked against the production bundles by scripts/check-combat-sim-singleton.js: the loaded kernel
// is module state and must exist in exactly one library (toolasha-sim.js).
export const KERNEL_STATE_IMPLEMENTATION_ID = 'toolasha-sim-kernel-state-v1';

const FETCH_TIMEOUT_MS = 30000;
const RETRY_AFTER_MS = 5 * 60 * 1000;

let loadPromise = null; // Promise<{ module, catalog, features }>, kept once it has resolved
let failedAt = 0;
let failure = '';

/**
 * @returns {boolean} Whether the setting asks for the kernel
 */
export function isKernelEnabled() {
    return config.getSetting(KERNEL_SETTING) === true;
}

async function sha256Hex(buffer) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Fetch the pinned file, check it is the pinned file, compile it and read its catalog.
 * @param {Object} pin
 * @returns {Promise<{module: WebAssembly.Module, catalog: Object, features: Object}>}
 */
export async function fetchKernel(pin = KERNEL_PIN) {
    if (typeof WebAssembly === 'undefined' || !globalThis.crypto?.subtle) {
        throw new Error('WebAssembly or crypto.subtle is not available here');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let buffer;
    try {
        // The URL names one commit, so the browser's own cache keeps the file between visits
        const response = await fetch(kernelUrl(pin), { signal: controller.signal, credentials: 'omit' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        buffer = await response.arrayBuffer();
    } finally {
        clearTimeout(timer);
    }
    if (buffer.byteLength !== pin.bytes) {
        throw new Error(`size ${buffer.byteLength}, expected ${pin.bytes}`);
    }
    const digest = await sha256Hex(buffer);
    if (digest !== pin.sha256) {
        throw new Error('SHA-256 does not match the pinned file');
    }
    const module = await WebAssembly.compile(buffer);
    // One short-lived instance here, for the catalog; each worker makes its own to fight with
    const info = (await instantiateKernel(module)).info();
    return { module, catalog: info.catalog, features: info.features || {} };
}

/**
 * The loaded kernel, loading it on first use. A failed load is not retried for a few minutes.
 * @returns {Promise<{module: WebAssembly.Module, catalog: Object, features: Object}>}
 * @throws {KernelSkipError}
 */
export async function getKernel() {
    if (!loadPromise) {
        if (failedAt && Date.now() - failedAt < RETRY_AFTER_MS) {
            throw new KernelSkipError(KERNEL_SKIP.UNAVAILABLE, failure);
        }
        // Runs that start while the file is on its way share this one load
        loadPromise = fetchKernel();
    }
    const pending = loadPromise;
    try {
        return await pending;
    } catch (error) {
        if (loadPromise === pending) {
            loadPromise = null;
            failedAt = Date.now();
            failure = error?.name === 'AbortError' ? 'timed out' : error?.message || String(error);
            console.warn('[Toolasha] Metz kernel could not be loaded, using the built-in simulator:', failure);
        }
        throw new KernelSkipError(KERNEL_SKIP.UNAVAILABLE, failure);
    }
}

/**
 * Start loading the kernel without waiting for a run to ask for it (e.g. when a simulator panel opens).
 * @returns {Promise<boolean>} Whether the kernel is ready
 */
export async function warmKernel() {
    if (!isKernelEnabled()) return false;
    try {
        await getKernel();
        return true;
    } catch {
        return false;
    }
}

function skipOf(error) {
    if (error instanceof KernelSkipError) return { reason: error.reason, detail: error.detail };
    console.warn('[Toolasha] Metz kernel job could not be built:', error);
    return { reason: KERNEL_SKIP.FAILED, detail: error?.message || String(error) };
}

/**
 * Prepare the kernel side of one or more runs that share players and duration.
 * Never throws: each run gets either a job or the reason it stays on the built-in simulator.
 * @param {Object} shared - { gameData, playerDTOs, extraBuffsByPlayer, simulationTimeLimit }
 * @param {Array<Object>} runs - Each { zoneHrid, difficultyTier, labyrinth?, simulationTimeLimit? }
 * @returns {Promise<{module: WebAssembly.Module|null, runs: Array<{job: Object|null, skip: Object|null}>}>}
 */
export async function prepareKernelRuns(shared, runs) {
    if (!isKernelEnabled()) {
        return { module: null, runs: runs.map(() => ({ job: null, skip: null })) };
    }
    let kernel;
    try {
        kernel = await getKernel();
    } catch (error) {
        const skip = skipOf(error);
        return { module: null, runs: runs.map(() => ({ job: null, skip })) };
    }
    return {
        module: kernel.module,
        runs: runs.map((run) => {
            try {
                if (run.labyrinth && !kernel.features.labyrinth) {
                    throw new KernelSkipError(KERNEL_SKIP.SETUP, 'labyrinth');
                }
                return { job: buildKernelJob({ ...shared, ...run, catalog: kernel.catalog }), skip: null };
            } catch (error) {
                return { job: null, skip: skipOf(error) };
            }
        }),
    };
}

/**
 * The `kernel` field of a worker's start_simulation message for one prepared run.
 * @param {WebAssembly.Module|null} module
 * @param {{job: Object|null, skip: Object|null}} run
 * @returns {Object|undefined} undefined when the setting is off (the worker then behaves as before)
 */
export function kernelMessageFor(module, run) {
    if (run.job && module) return { module, job: run.job };
    if (run.skip) return { skip: run.skip };
    return undefined;
}

/**
 * Forget the loaded kernel (tests).
 */
export function resetKernelForTests() {
    loadPromise = null;
    failedAt = 0;
    failure = '';
}
