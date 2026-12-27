/**
 * Metz kernel pin
 *
 * Which kernel file this build of Toolasha runs, and where it comes from. The file is the Metz
 * Combat Simulator's kernel compiled to WebAssembly (a binary; it is not built from this repository).
 * It lives on the `metz-kernel-file` branch of this repository and is fetched from jsDelivr at one
 * exact commit, the same way the libraries are, then checked against the SHA-256 below before it is
 * used. A file that does not match is never run; the built-in simulator runs instead.
 *
 * To move to a newer kernel: commit the new metz-kernel.wasm to the metz-kernel-file branch, then
 * update `commit`, `sha256` and `bytes` here from that commit and its manifest.json.
 */

export const KERNEL_PIN = {
    repository: 'Celasha/Toolasha',
    commit: '5232ff41f3dc73a47d831f2e7bc143c57fce0df9',
    file: 'metz-kernel.wasm',
    sha256: '9502ffa2c246b512a4d794f9effd7fe2ce903bec30b79e167630753b74402d43',
    bytes: 4219447,
};

/**
 * @param {Object} [pin]
 * @returns {string} The jsDelivr URL of the pinned file
 */
export function kernelUrl(pin = KERNEL_PIN) {
    return `https://cdn.jsdelivr.net/gh/${pin.repository}@${pin.commit}/${pin.file}`;
}
