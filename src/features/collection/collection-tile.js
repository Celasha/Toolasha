/**
 * Read the current sprite fragment, including legacy SVG links, from a collection or action tile.
 * @param {Element} tile
 * @returns {string} Empty when no fragment is available.
 */
export function tileItemId(tile) {
    const icon = tile.querySelector('use');
    const href = icon?.getAttribute('href') || icon?.getAttribute('xlink:href');
    return href?.split('#')[1] || '';
}
