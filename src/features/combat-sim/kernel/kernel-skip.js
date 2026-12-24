/**
 * Metz kernel: why a run stayed on the built-in simulator
 *
 * Shared by the main thread (which decides) and the simulation worker (which may still fall back).
 * No imports, so it costs nothing in either bundle.
 */

/**
 * Why a run was not given to the kernel. Shown to the player through the simEngine locale keys.
 */
export const KERNEL_SKIP = {
    /** The kernel file could not be loaded (network, integrity, no WebAssembly) */
    UNAVAILABLE: 'unavailable',
    /** The game has data the kernel was not built with */
    GAME_DATA: 'gameData',
    /** Something in this setup has no kernel equivalent */
    SETUP: 'setup',
    /** The kernel refused the job or stopped while running it */
    FAILED: 'failed',
};

/**
 * Thrown when a run has to stay on the built-in simulator.
 */
export class KernelSkipError extends Error {
    /**
     * @param {string} reason - One of KERNEL_SKIP
     * @param {string} [detail] - Short detail for the console and the result line
     */
    constructor(reason, detail = '') {
        super(detail ? `${reason}: ${detail}` : reason);
        this.name = 'KernelSkipError';
        this.reason = reason;
        this.detail = detail;
    }
}

function withoutModule(kernel, skip) {
    return kernel?.module ? { skip } : kernel;
}

/**
 * Post a simulation start message to a worker. If the browser refuses to hand the compiled kernel
 * over (a WebAssembly.Module is cloned into the worker, and a clone can be refused), the message is
 * posted again without it, so the run goes to the built-in simulator instead of failing.
 * Covers both shapes: `kernel` on a start_simulation message and `kernelRuns` on start_all_zones.
 * @param {Worker} worker
 * @param {Object} message
 */
export function postStartMessage(worker, message) {
    const carriesModule = !!message.kernel?.module || !!message.kernelRuns?.some((run) => run?.module);
    if (!carriesModule) {
        worker.postMessage(message);
        return;
    }
    try {
        worker.postMessage(message);
    } catch (error) {
        const skip = { reason: KERNEL_SKIP.UNAVAILABLE, detail: error?.message || String(error) };
        console.warn('[Toolasha] Metz kernel could not be handed to a worker, using the built-in simulator:', error);
        const plain = { ...message };
        if (message.kernel) plain.kernel = withoutModule(message.kernel, skip);
        if (message.kernelRuns) plain.kernelRuns = message.kernelRuns.map((run) => withoutModule(run, skip));
        worker.postMessage(plain);
    }
}
