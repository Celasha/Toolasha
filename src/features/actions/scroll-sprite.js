import { findItemsSpriteUrl } from '../../utils/dom.js';
import { SCROLL_BUFF_ITEMS } from '../../utils/scroll-buff-values.js';

let spriteUrl;

/**
 * Render a simulated scroll beside its modifier, once the game sprite is available.
 * @param {string} buffTypeHrid - Scroll buff type
 * @param {number} [size=14] - Icon size in pixels
 * @returns {string} Inline icon or an empty string
 */
export function scrollSpriteHtml(buffTypeHrid, size = 14) {
    const itemSuffix = SCROLL_BUFF_ITEMS[buffTypeHrid];
    if (!itemSuffix) return '';
    spriteUrl ||= findItemsSpriteUrl();
    if (!spriteUrl) return '';
    return (
        `<svg width="${size}" height="${size}" style="vertical-align:middle;margin-right:3px">` +
        `<use href="${spriteUrl}#${itemSuffix}"></use></svg>`
    );
}
