/**
 * The XP-left and XP/hour features share a row but update independently. Keep each
 * label (and its sibling) mounted as the game updates the progress bar width.
 */
import config from '../../core/config.js';
import { getSkillHridFromIconHref } from '../../utils/game-lookups.js';

const styles = new WeakMap();
const BORDER = '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 0 3px #000';

/** Resolve a bar using its own row's skill icon, including nested combat skills. */
export function getBarSkillHrid(bar) {
    const nav = bar.closest('[class*="NavigationBar_nav__"], [class*="NavigationBar_navigationLink"]');
    return getSkillHridFromIconHref(nav?.querySelector('svg use')?.getAttribute('href'));
}

/** Remove only this feature's label, including the row if it is now empty. */
export function removeXPLabel(label) {
    if (!label) return;
    const row = label.parentElement;
    label.remove();
    if (row?.classList.contains('mwi-remaining-xp') && !row.hasChildNodes()) row.remove();
}

/** Update one sidebar label without writing to the DOM when the displayed value and style are unchanged. */
export function updateXPLabel(bar, className, text, color) {
    const container = bar.parentElement;
    if (!container) return;
    let row = container.querySelector('.mwi-remaining-xp');
    let label = row?.querySelector(`.${className}`);
    if (!text) {
        removeXPLabel(label);
        return;
    }
    if (!row) {
        row = document.createElement('span');
        row.className = 'mwi-remaining-xp';
        row.style.cssText = `
            display: flex; justify-content: center; gap: 6px; font-size: 11px;
            margin-top: -8px; text-align: center; width: 100%; pointer-events: none;
        `;
        container.insertBefore(row, bar.nextSibling);
    }
    if (!label) {
        label = document.createElement('span');
        label.className = className;
        if (className === 'mwi-xp-left') row.prepend(label);
        else row.append(label);
    }

    const border = config.getSetting('skillRemainingXP_blackBorder', true);
    const previous = styles.get(label);
    if (!previous || previous.color !== color || previous.border !== border) {
        label.style.cssText = `font-weight: 600; color: ${color}; white-space: nowrap;`;
        if (border) label.style.textShadow = BORDER;
        styles.set(label, { color, border });
    }
    if (label.textContent !== text) label.textContent = text;
}
