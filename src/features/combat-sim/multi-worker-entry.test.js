import { expect, test, vi } from 'vitest';

test('the zone coordinator releases failed child workers before it processes the next zone', async () => {
    const workers = [];
    const lifecycle = [];
    class FakeWorker {
        constructor() {
            lifecycle.push('create');
            workers.push(this);
        }
        postMessage({ taskId }) {
            if (workers.length === 1) throw new Error('Message rejected');
            this.onmessage({ data: { type: 'result', taskId, simResult: { encounters: 3 } } });
        }
        terminate = vi.fn(() => lifecycle.push('terminate'));
    }
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('postMessage', vi.fn());
    vi.stubGlobal('onmessage', null);
    try {
        await import('./multi-worker-entry.js');
        vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:child', revokeObjectURL: vi.fn() });
        await globalThis.onmessage({
            data: {
                type: 'start_all_zones',
                workerScript: '',
                zones: [{ zoneHrid: 'first' }, { zoneHrid: 'second' }],
                maxWorkers: 1,
            },
        });
        expect(workers).toHaveLength(2);
        expect(lifecycle).toEqual(['create', 'terminate', 'create', 'terminate']);
        for (const worker of workers) expect(worker.terminate).toHaveBeenCalledTimes(1);
        expect(globalThis.postMessage).toHaveBeenLastCalledWith({
            type: 'all_zones_result',
            results: [null, { encounters: 3 }],
        });
        expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:child');
    } finally {
        log.mockRestore();
        vi.unstubAllGlobals();
    }
});
