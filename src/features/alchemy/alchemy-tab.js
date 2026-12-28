/**
 * Clone a native alchemy tab and keep its badge while replacing the label.
 * @param {HTMLElement} referenceTab
 * @param {string} marker
 * @param {string} label
 * @param {Function} open
 * @returns {HTMLElement}
 */
export function createAlchemyTab(referenceTab, marker, label, open) {
    const tab = referenceTab.cloneNode(true);
    tab.setAttribute(marker, 'true');
    tab.classList.remove('Mui-selected');
    tab.setAttribute('aria-selected', 'false');
    tab.setAttribute('tabindex', '-1');
    const badge = tab.querySelector('.TabsComponent_badge__1Du26');
    const badgeSpan = badge?.querySelector('.MuiBadge-badge');
    (badge || tab).textContent = label;
    if (badgeSpan) badge.appendChild(badgeSpan);
    tab.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        open();
    });
    return tab;
}
