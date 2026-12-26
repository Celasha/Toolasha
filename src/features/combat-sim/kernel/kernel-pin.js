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
    commit: '897ea1b8c9690ef18708132e0fd8f41626d61d90',
    file: 'metz-kernel.wasm',
    sha256: 'fca382ae54b824f7e68fe065521d08e2c2d598a7667dab343f8fe5033a1997b5',
    bytes: 4219317,
};

/**
 * @param {Object} [pin]
 * @returns {string} The jsDelivr URL of the pinned file
 */
export function kernelUrl(pin = KERNEL_PIN) {
    return `https://cdn.jsdelivr.net/gh/${pin.repository}@${pin.commit}/${pin.file}`;
}
