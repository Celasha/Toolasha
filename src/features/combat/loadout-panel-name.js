/**
 * The name of the loadout the panel is showing. The metadata row reads: "Name" [skill svg] "<loadout name>" [Edit].
 * @param {HTMLElement|null} selectedLoadout
 * @returns {string|null}
 */
export function getShownLoadoutName(selectedLoadout) {
    const metadata = selectedLoadout?.querySelector('[class*="LoadoutsPanel_metadata"]');
    if (!metadata) return null;
    let seenSvg = false;
    for (const child of metadata.childNodes) {
        if (child.nodeType === Node.ELEMENT_NODE && child.tagName === 'svg') {
            seenSvg = true;
        } else if (seenSvg && child.nodeType === Node.TEXT_NODE) {
            const text = child.textContent.trim();
            if (text) return text;
        }
    }
    return null;
}
