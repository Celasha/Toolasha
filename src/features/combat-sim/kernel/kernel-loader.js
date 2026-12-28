/**
 * Metz kernel loader
 *
 * The Metz kernel is one WebAssembly file that imports nothing. It is driven through five exports
 * and its own memory: write a UTF-8 request in, call, read a UTF-8 reply out. This file is all the
 * code that touches it. The main thread probes kernel info before workers simulate jobs.
 *
 * Exports of the module:
 *   memory                        the module's memory
 *   mwi_abi() -> u32              KERNEL_ABI; a different number means a different contract
 *   mwi_alloc(len) -> ptr         room for a request
 *   mwi_free(ptr, len)            give it back
 *   mwi_call(op, ptr, len) -> r   run an operation on the request
 *   mwi_reply_free(r)             give a reply back
 * A reply is: u32 payload length (little endian), one byte that is 1 for an answer and 0 for a
 * refusal, three bytes of padding, then the payload. An answer is JSON, a refusal is plain text.
 */

export const KERNEL_ABI = 1;

const OP_SIMULATE = 1;
const OP_INFO = 3;
const REPLY_HEADER = 8;

/**
 * Wrap a kernel instance's exports.
 * @param {Object} exports - WebAssembly instance exports
 * @returns {{abi: number, simulate: Function, info: Function, getStopped: Function}}
 */
export function wrapKernelExports(exports) {
    const abi = exports.mwi_abi();
    if (abi !== KERNEL_ABI) {
        throw new Error(`Metz kernel ABI ${abi}, expected ${KERNEL_ABI}`);
    }
    const encoder = new TextEncoder();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let stopped = null;

    const call = (op, text) => {
        if (stopped) {
            throw new Error(`Metz kernel instance stopped earlier (${stopped})`);
        }
        const request = encoder.encode(text);
        const ptr = exports.mwi_alloc(request.length) >>> 0;
        new Uint8Array(exports.memory.buffer, ptr, request.length).set(request);
        let reply;
        try {
            reply = exports.mwi_call(op, ptr, request.length) >>> 0;
        } catch (error) {
            // A trap: this instance's memory is no longer to be trusted
            stopped = error?.message || String(error);
            throw error;
        }
        exports.mwi_free(ptr, request.length);
        // Read the buffer only now: the call may have grown the memory, which replaces it
        const view = new DataView(exports.memory.buffer);
        const length = view.getUint32(reply, true);
        const ok = view.getUint8(reply + 4) === 1;
        const answer = decoder.decode(new Uint8Array(exports.memory.buffer, reply + REPLY_HEADER, length));
        exports.mwi_reply_free(reply);
        if (!ok) throw new Error(answer);
        return answer;
    };

    return {
        abi,
        /**
         * Fight one job (a zone or a Labyrinth room).
         * @param {Object} job
         * @returns {Object} The kernel's result
         */
        simulate(job) {
            return JSON.parse(call(OP_SIMULATE, JSON.stringify(job)));
        },
        /**
         * What this kernel is: its features, and the catalog of every entry it knows.
         * @returns {Object}
         */
        info() {
            return JSON.parse(call(OP_INFO, ''));
        },
        getStopped() {
            return stopped;
        },
    };
}

/**
 * Instantiate the kernel.
 * @param {WebAssembly.Module|BufferSource} source - A compiled module, or the file's bytes
 * @returns {Promise<Object>} See wrapKernelExports
 */
export async function instantiateKernel(source) {
    const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source);
    const wanted = WebAssembly.Module.imports(module);
    if (wanted.length > 0) {
        throw new Error('Metz kernel file is not the expected one (it asks for imports)');
    }
    const instance = await WebAssembly.instantiate(module, {});
    return wrapKernelExports(instance.exports);
}
