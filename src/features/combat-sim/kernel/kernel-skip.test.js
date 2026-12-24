import { describe, expect, test, vi } from 'vitest';
import { KERNEL_SKIP, KernelSkipError, postStartMessage } from './kernel-skip.js';

const MODULE = { compiled: true };

function workerRefusingModules() {
    const posted = [];
    return {
        posted,
        postMessage(message) {
            const runs = [message.kernel, ...(message.kernelRuns || [])];
            if (runs.some((run) => run?.module)) throw new Error('DataCloneError');
            posted.push(message);
        },
    };
}

describe('KernelSkipError', () => {
    test('carries the reason and the detail', () => {
        const error = new KernelSkipError(KERNEL_SKIP.GAME_DATA, '/items/new');
        expect(error.reason).toBe('gameData');
        expect(error.detail).toBe('/items/new');
        expect(error.message).toBe('gameData: /items/new');
    });
});

describe('postStartMessage', () => {
    test('posts a message as it is when the worker takes it', () => {
        const worker = { postMessage: vi.fn() };
        const message = { type: 'start_simulation', kernel: { module: MODULE, job: { zone: 'z' } } };
        postStartMessage(worker, message);
        expect(worker.postMessage).toHaveBeenCalledTimes(1);
        expect(worker.postMessage.mock.calls[0][0]).toBe(message);
    });

    test('a refused kernel module becomes a run on the built-in simulator, with the reason', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const worker = workerRefusingModules();
        postStartMessage(worker, { type: 'start_simulation', taskId: 3, kernel: { module: MODULE, job: {} } });
        expect(worker.posted).toEqual([
            {
                type: 'start_simulation',
                taskId: 3,
                kernel: { skip: { reason: 'unavailable', detail: 'DataCloneError' } },
            },
        ]);
        warn.mockRestore();
    });

    test('All Zones: every zone that carried the module falls back, a skipped zone keeps its own reason', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const worker = workerRefusingModules();
        const own = { skip: { reason: 'gameData', detail: '/monsters/new' } };
        postStartMessage(worker, {
            type: 'start_all_zones',
            kernelRuns: [{ module: MODULE, job: {} }, own, undefined],
        });
        expect(worker.posted[0].kernelRuns).toEqual([
            { skip: { reason: 'unavailable', detail: 'DataCloneError' } },
            own,
            undefined,
        ]);
        warn.mockRestore();
    });

    test('an error with no kernel module in the message is not swallowed', () => {
        const worker = {
            postMessage() {
                throw new Error('boom');
            },
        };
        expect(() => postStartMessage(worker, { type: 'start_simulation' })).toThrow('boom');
    });
});
