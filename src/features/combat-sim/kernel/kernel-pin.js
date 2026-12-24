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
    commit: '6643943ba49d03aa12e85ec7216006950305c5e5',
    file: 'metz-kernel.wasm',
    sha256: 'a89932260600aaf5d645ec865b4b213a95c9fd1df41ec09eb3a0b54cf83c6169',
    bytes: 4534512,
};

/**
 * @param {Object} [pin]
 * @returns {string} The jsDelivr URL of the pinned file
 */
export function kernelUrl(pin = KERNEL_PIN) {
    return `https://cdn.jsdelivr.net/gh/${pin.repository}@${pin.commit}/${pin.file}`;
}
