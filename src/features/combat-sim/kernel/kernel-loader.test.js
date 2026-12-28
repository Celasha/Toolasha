import { describe, expect, test, vi } from 'vitest';
import { KERNEL_ABI, wrapKernelExports } from './kernel-loader.js';

/**
 * A stand-in for the kernel's exports: same memory protocol, answers written by `answer(op, text)`.
 * Every allocation is placed past the previous one and the memory is replaced when it grows, as a
 * real instance's can be.
 */
function fakeExports(answer, abi = KERNEL_ABI) {
    const exports = { memory: { buffer: new ArrayBuffer(64) } };
    let top = 8;
    const freed = [];
    const alloc = (length) => {
        const ptr = top;
        top += Math.max(1, length);
        if (top > exports.memory.buffer.byteLength) {
            const grown = new ArrayBuffer(top * 2);
            new Uint8Array(grown).set(new Uint8Array(exports.memory.buffer));
            exports.memory.buffer = grown;
        }
        return ptr;
    };
    exports.freed = freed;
    exports.mwi_abi = () => abi;
    exports.mwi_alloc = alloc;
    exports.mwi_free = (ptr, length) => freed.push(['request', ptr, length]);
    exports.mwi_reply_free = (ptr) => freed.push(['reply', ptr]);
    exports.mwi_call = (op, ptr, length) => {
        const request = new TextDecoder().decode(new Uint8Array(exports.memory.buffer, ptr, length));
        const { ok, text } = answer(op, request);
        const payload = new TextEncoder().encode(text);
        const reply = alloc(8 + payload.length);
        const view = new DataView(exports.memory.buffer);
        view.setUint32(reply, payload.length, true);
        view.setUint8(reply + 4, ok ? 1 : 0);
        new Uint8Array(exports.memory.buffer, reply + 8, payload.length).set(payload);
        return reply;
    };
    return exports;
}

describe('kernel loader', () => {
    test('a job goes in as JSON and its result comes out, and both blocks are given back', () => {
        const seen = [];
        const exports = fakeExports((op, request) => {
            seen.push([op, JSON.parse(request)]);
            return { ok: true, text: JSON.stringify({ kills: 3, name: 'é'.repeat(200) }) };
        });
        const kernel = wrapKernelExports(exports);

        const result = kernel.simulate({ zone: '/actions/combat/fly', hours: 1 });

        expect(result.kills).toBe(3);
        expect(result.name).toHaveLength(200);
        expect(seen).toEqual([[1, { zone: '/actions/combat/fly', hours: 1 }]]);
        const length = new TextEncoder().encode(JSON.stringify(seen[0][1])).length;
        expect(exports.freed).toEqual([
            ['request', 8, length],
            ['reply', 8 + length],
        ]);
    });

    test('info asks with operation 3 and no request', () => {
        const exports = fakeExports((op, request) => ({
            ok: true,
            text: JSON.stringify({ op, request, catalog: { fingerprintVersion: 1 } }),
        }));
        expect(wrapKernelExports(exports).info()).toEqual({ op: 3, request: '', catalog: { fingerprintVersion: 1 } });
    });

    test('a refusal is thrown with the kernel reason, and the instance goes on', () => {
        let refuse = true;
        const kernel = wrapKernelExports(
            fakeExports(() => (refuse ? { ok: false, text: 'Unknown zone: /x' } : { ok: true, text: '{"kills":1}' }))
        );
        expect(() => kernel.simulate({})).toThrow('Unknown zone: /x');
        expect(kernel.getStopped()).toBeNull();
        refuse = false;
        expect(kernel.simulate({}).kills).toBe(1);
    });

    test('a trap stops the instance for good', () => {
        const exports = fakeExports(() => ({ ok: true, text: '{}' }));
        exports.mwi_call = () => {
            throw new Error('unreachable');
        };
        const kernel = wrapKernelExports(exports);
        expect(() => kernel.simulate({})).toThrow('unreachable');
        expect(kernel.getStopped()).toBe('unreachable');
        expect(() => kernel.simulate({})).toThrow(/stopped earlier/);
    });

    test('another ABI is refused before anything is called', () => {
        const exports = fakeExports(() => ({ ok: true, text: '{}' }), 2);
        const alloc = vi.spyOn(exports, 'mwi_alloc');
        const call = vi.spyOn(exports, 'mwi_call');
        expect(() => wrapKernelExports(exports)).toThrow(/ABI 2/);
        expect(alloc).not.toHaveBeenCalled();
        expect(call).not.toHaveBeenCalled();
    });
});
