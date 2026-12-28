import { bringPanelToFront } from '../../utils/panel-z-index.js';

export const ACCENT = '#4a9eff';
export const ACCENT_BORDER = 'rgba(74, 158, 255, 0.5)';
export const ACCENT_BG = 'rgba(74, 158, 255, 0.12)';
export const ACCENT_BTN_BG = 'rgba(74, 158, 255, 0.2)';
export const ACCENT_BTN_BORDER = 'rgba(74, 158, 255, 0.4)';

/**
 * @param {boolean} active - Whether this tab is selected
 * @returns {string} Inline tab styles
 */
export const tabStyle = (active) => `
    flex: 1;
    padding: 7px 0;
    text-align: center;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    border: none;
    font-family: inherit;
    transition: all 0.1s;
    background: ${active ? ACCENT_BG : 'transparent'};
    color: ${active ? ACCENT : '#888'};
    border-bottom: 2px solid ${active ? ACCENT : 'transparent'};
`;

/**
 * @param {string} id - The parent progress control's ID
 * @param {string} initialText - Initial progress label
 * @returns {string} Progress bar markup
 */
export function progressBar(id, initialText) {
    return `<div style="flex:1; background:#1a1a2e; border-radius:4px; height:18px; overflow:hidden; position:relative; border:1px solid #333;">
            <div id="${id}-fill" style="height:100%; width:0%; background:linear-gradient(90deg, ${ACCENT_BTN_BG}, ${ACCENT}); border-radius:3px; transition:width 0.2s ease;"></div>
            <span id="${id}-text" style="position:absolute; top:0; left:0; right:0; text-align:center; font-size:11px; line-height:18px; color:#e0e0e0; font-weight:600;">${initialText}</span>
        </div>`;
}

/**
 * @param {HTMLSelectElement} select - Upgrade target selector
 * @param {Array<Object>} players - Current player roster
 * @param {Function} fallback - Localized fallback for a one-based player number
 */
export function populatePlayerOptions(select, players, fallback) {
    select.replaceChildren();
    const entries = players.length ? players : [{}];
    entries.forEach((player, index) => {
        const option = document.createElement('option');
        option.value = index;
        option.textContent = player.name || fallback(index + 1);
        select.appendChild(option);
    });
}

/**
 * @param {HTMLElement} panel - Simulator panel
 * @param {HTMLElement} handle - Resize grip
 * @returns {Function} Remove the listener and stop any in-progress resize
 */
export function setupResize(panel, handle) {
    let stop;
    const onDown = (e) => {
        stop?.();
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startY = e.clientY;
        const startWidth = panel.offsetWidth;
        const startHeight = panel.offsetHeight;
        bringPanelToFront(panel);

        const onMove = (ev) => {
            const newWidth = Math.max(400, startWidth + (ev.clientX - startX));
            const newHeight = Math.max(300, startHeight + (ev.clientY - startY));
            panel.style.width = `${newWidth}px`;
            panel.style.height = `${newHeight}px`;
        };
        const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
        };
        stop = onUp;
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    };
    handle.addEventListener('mousedown', onDown);
    return () => {
        handle.removeEventListener('mousedown', onDown);
        stop?.();
    };
}
