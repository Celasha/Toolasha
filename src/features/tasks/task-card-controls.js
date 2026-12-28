import dataManager from '../../core/data-manager.js';

/**
 * Get a character-scoped storage key for the given prefix.
 * @param {string} prefix
 * @returns {string}
 */
export function getCharacterScopedKey(prefix) {
    const charId = dataManager.getCurrentCharacterId() || 'default';
    return `${prefix}_${charId}`;
}

/**
 * Add a task configuration control to its header.
 * @param {HTMLElement} panel - Task slot count
 * @param {string} className - Feature-specific control class
 * @param {string} title - Localized tooltip
 * @param {Function} onClick - Open the feature popup
 * @returns {HTMLElement|null} Newly appended control, if any
 */
export function addTaskConfigButton(panel, className, title, onClick) {
    const parent = panel.parentElement;
    if (!parent || parent.querySelector('.' + className)) return null;
    const btn = document.createElement('span');
    btn.className = className;
    btn.title = title;
    btn.style.cssText = 'cursor:pointer; font-size:16px; margin-left:6px; opacity:0.7; transition:opacity 0.1s;';
    btn.addEventListener('mouseover', () => {
        btn.style.opacity = '1';
    });
    btn.addEventListener('mouseout', () => {
        btn.style.opacity = '0.7';
    });
    btn.addEventListener('click', onClick);
    parent.appendChild(btn);
    return btn;
}

/**
 * Pair the popup and backdrop so every close route releases both.
 * @param {HTMLElement} popup - Task configuration popup
 * @param {string} closeSelector - Close button selector inside the popup
 * @param {Function} [onClose] - Release pending popup work
 * @returns {Function} Close the popup
 */
export function attachTaskBackdrop(popup, closeSelector, onClose) {
    const backdrop = document.createElement('div');
    backdrop.style.cssText = 'position:fixed; top:0; left:0; right:0; bottom:0; z-index:99998;';
    const close = () => {
        onClose?.();
        popup.remove();
        backdrop.remove();
    };
    backdrop.addEventListener('click', close);
    popup.querySelector(closeSelector).addEventListener('click', close);
    document.body.appendChild(backdrop);
    return close;
}
