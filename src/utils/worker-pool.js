/**
 * Worker Pool Manager
 * Manages a pool of Web Workers for parallel task execution
 */

class WorkerPool {
    constructor(workerScript, poolSize = null) {
        // Auto-detect optimal pool size (max 4 workers)
        this.poolSize = poolSize || Math.min(navigator.hardwareConcurrency || 2, 4);
        this.workerScript = workerScript;
        this.workers = [];
        this.taskQueue = [];
        this.nextTaskId = 0;
        this.initialized = false;
    }

    /**
     * Initialize the worker pool
     */
    async initialize() {
        if (this.initialized) {
            return;
        }

        try {
            for (let i = 0; i < this.poolSize; i++) {
                const worker = new Worker(URL.createObjectURL(this.workerScript));
                this.workers.push({
                    worker,
                    busy: false,
                });
            }

            this.initialized = true;
        } catch (error) {
            console.error('[WorkerPool] Failed to initialize:', error);
            throw error;
        }
    }

    /**
     * Execute a task in the worker pool
     * @param {Object} taskData - Data to send to worker
     * @returns {Promise} Promise that resolves with worker result
     */
    async execute(taskData) {
        if (!this.initialized) {
            await this.initialize();
        }

        return new Promise((resolve, reject) => {
            const taskId = this.nextTaskId++;
            const task = {
                id: taskId,
                data: taskData,
                resolve,
                reject,
            };

            const availableWorker = this.workers.find((w) => !w.busy);

            if (availableWorker) {
                this.assignTask(availableWorker, task);
            } else {
                this.taskQueue.push(task);
            }
        });
    }

    /**
     * Execute multiple tasks in parallel
     * @param {Array} taskDataArray - Array of task data objects
     * @returns {Promise<Array>} Promise that resolves with array of results
     */
    async executeAll(taskDataArray) {
        if (!this.initialized) {
            await this.initialize();
        }

        const promises = taskDataArray.map((taskData) => this.execute(taskData));
        return Promise.all(promises);
    }

    /**
     * Assign a task to a worker
     * @private
     */
    assignTask(workerWrapper, task) {
        workerWrapper.busy = true;

        const finish = (settle, value) => {
            workerWrapper.worker.removeEventListener('message', messageHandler);
            workerWrapper.worker.removeEventListener('error', errorHandler);
            workerWrapper.busy = false;
            settle(value);
            this.processQueue();
        };
        const messageHandler = (e) => {
            const { taskId, result, error } = e.data;
            if (taskId !== task.id) return;
            if (error) finish(task.reject, new Error(error));
            else finish(task.resolve, result);
        };
        const errorHandler = (error) => {
            console.error('[WorkerPool] Worker error:', error);
            finish(task.reject, error);
        };

        workerWrapper.worker.addEventListener('message', messageHandler);
        workerWrapper.worker.addEventListener('error', errorHandler);

        workerWrapper.worker.postMessage({
            taskId: task.id,
            data: task.data,
        });
    }

    /**
     * Process the next task in the queue
     * @private
     */
    processQueue() {
        if (this.taskQueue.length === 0) {
            return;
        }

        const availableWorker = this.workers.find((w) => !w.busy);
        if (availableWorker) {
            const task = this.taskQueue.shift();
            this.assignTask(availableWorker, task);
        }
    }

    /**
     * Get pool statistics
     */
    getStats() {
        return {
            poolSize: this.poolSize,
            busyWorkers: this.workers.filter((w) => w.busy).length,
            queuedTasks: this.taskQueue.length,
            totalWorkers: this.workers.length,
        };
    }

    /**
     * Terminate all workers and clean up
     */
    terminate() {
        for (const workerWrapper of this.workers) {
            workerWrapper.worker.terminate();
        }

        this.workers = [];
        this.taskQueue = [];
        this.initialized = false;
    }
}

export default WorkerPool;
