import { getActionHridFromFiber, getActionHridFromName } from './game-lookups.js';

/**
 * Get action HRID from panel element.
 * @param {HTMLElement} panel
 * @returns {string|null}
 */
export function getActionHridFromPanel(panel) {
    // The detail modal renders no hrid-keyed icon of its own, unlike the tile list - resolve
    // via the component's own React props first, falling back to the translated name text.
    const hridFromFiber = getActionHridFromFiber(panel);
    if (hridFromFiber) return hridFromFiber;

    const nameEl = panel.querySelector('[class*="SkillActionDetail_name"]');
    if (!nameEl) return null;
    // Child spans can contain an injected inventory count.
    const actionName = Array.from(nameEl.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent)
        .join('')
        .trim();
    return getActionHridFromName(actionName);
}
