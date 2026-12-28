/**
 * Expected Value Calculator Worker Manager
 * Manages a worker pool for parallel EV container calculations
 */

import WorkerPool from './worker-pool.js';

let workerPool = null;

const WORKER_SCRIPT = `
/**
 * Calculate expected value for a single container
 * @param {Object} data - Container calculation data
 * @returns {Object} {containerHrid, ev}
 */
function calculateContainerEV(data) {
    const { containerHrid, dropTable, priceMap, MARKET_TAX } = data;

    if (!dropTable || dropTable.length === 0) {
        return { containerHrid, ev: null };
    }

    let totalExpectedValue = 0;

    for (const drop of dropTable) {
        const itemHrid = drop.itemHrid;
        const dropRate = drop.dropRate || 0;
        const minCount = drop.minCount || 0;
        const maxCount = drop.maxCount || 0;

        if (dropRate <= 0 || (minCount === 0 && maxCount === 0)) {
            continue;
        }

        const avgCount = (minCount + maxCount) / 2;

        const priceData = priceMap[itemHrid];
        if (!priceData || priceData.price === null) {
            continue; // Skip drops with missing data
        }

        const price = priceData.price;
        const needsTax = priceData.needsTax;

        // Tax strictly follows the resolver's needsTax contract - never item tradability
        // (real game data omits isTradable for untradeable items like dungeon tokens/cowbells).
        const dropValue = needsTax
            ? avgCount * dropRate * price * (1 - MARKET_TAX)
            : avgCount * dropRate * price;

        totalExpectedValue += dropValue;
    }

    return { containerHrid, ev: totalExpectedValue };
}


self.onmessage = function (e) {
    const { taskId, data } = e.data;
    try {
        const { action, params } = data;

        if (action === 'calculateBatch') {
            self.postMessage({ taskId, result: params.containers.map(calculateContainerEV) });
        } else {
            throw new Error(\`Unknown action: \${action}\`);
        }
    } catch (error) {
        self.postMessage({ taskId, error: error.message || String(error) });
    }
};
`;

/**
 * Get or create the worker pool instance
 */
async function getWorkerPool() {
    if (workerPool) {
        return workerPool;
    }

    const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
    workerPool = new WorkerPool(blob);
    await workerPool.initialize();
    return workerPool;
}

/**
 * Calculate EV for multiple containers in parallel
 * @param {Array} containers - Array of container data objects
 * @returns {Promise<Array>} Array of {containerHrid, ev} results
 */
export async function calculateEVBatch(containers) {
    const pool = await getWorkerPool();

    const chunkSize = Math.ceil(containers.length / pool.getStats().poolSize);
    const chunks = [];

    for (let i = 0; i < containers.length; i += chunkSize) {
        chunks.push(containers.slice(i, i + chunkSize));
    }

    const tasks = chunks.map((chunk) => ({
        action: 'calculateBatch',
        params: { containers: chunk },
    }));

    const results = await pool.executeAll(tasks);

    return results.flat();
}
