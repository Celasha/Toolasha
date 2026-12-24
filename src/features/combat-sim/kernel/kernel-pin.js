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
    commit: 'aa9e22b55116a62584026d73387ce7415e44d32e',
    file: 'metz-kernel.wasm',
    sha256: '4d7a970b003cf79135a102ff1bb86df013cc9db307d8bc7d9bd0cf63713fc733',
    bytes: 4218692,
};

/**
 * @param {Object} [pin]
 * @returns {string} The jsDelivr URL of the pinned file
 */
export function kernelUrl(pin = KERNEL_PIN) {
    return `https://cdn.jsdelivr.net/gh/${pin.repository}@${pin.commit}/${pin.file}`;
}
