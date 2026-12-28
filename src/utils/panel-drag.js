/**
 * Keep enough of the popup visible to grab its header on the next drag.
 * @param {HTMLElement} popup
 * @param {MouseEvent} event
 * @param {{x: number, y: number}} offset
 */
export function movePopup(popup, event, offset) {
    const minVisible = 80;
    const y = Math.max(0, Math.min(event.clientY - offset.y, window.innerHeight - minVisible));
    const x = Math.max(
        minVisible - popup.offsetWidth,
        Math.min(event.clientX - offset.x, window.innerWidth - minVisible)
    );
    popup.style.top = `${y}px`;
    popup.style.left = `${x}px`;
}

/**
 * Follow the current panel until mouseup. Panels can be replaced while open.
 * @param {{panel: HTMLElement, isDragging: boolean, dragOffset: {x: number, y: number}}} owner
 * @param {HTMLElement} header
 * @returns {() => void} Stop tracking if the panel closes before mouseup.
 */
export function trackPanelDrag(owner, header) {
    const onMove = (ev) => {
        if (!owner.isDragging) return;
        owner.panel.style.left = `${ev.clientX - owner.dragOffset.x}px`;
        owner.panel.style.top = `${ev.clientY - owner.dragOffset.y}px`;
        owner.panel.style.right = 'auto';
    };
    const onUp = () => {
        owner.isDragging = false;
        header.style.cursor = 'grab';
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return onUp;
}
