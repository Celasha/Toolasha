// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { movePopup, trackPanelDrag } from './panel-drag.js';

test('dragging a popup off screen leaves the header reachable on both sides', () => {
    const popup = document.createElement('div');
    Object.defineProperty(popup, 'offsetWidth', { value: 310 });
    const offset = { x: 20, y: 10 };
    movePopup(popup, new MouseEvent('mousemove', { clientX: 45, clientY: 70 }), offset);
    expect([popup.style.left, popup.style.top]).toEqual(['25px', '60px']);

    movePopup(popup, new MouseEvent('mousemove', { clientX: -800, clientY: -800 }), offset);
    expect([popup.style.left, popup.style.top]).toEqual(['-230px', '0px']);

    movePopup(popup, new MouseEvent('mousemove', { clientX: 5000, clientY: 5000 }), offset);
    expect([popup.style.left, popup.style.top]).toEqual([
        `${window.innerWidth - 80}px`,
        `${window.innerHeight - 80}px`,
    ]);
});

test('mouseup releases both document handlers before another drag starts', () => {
    const header = document.createElement('header');
    const panel = document.createElement('div');
    const owner = { panel, isDragging: true, dragOffset: { x: 32, y: 18 } };
    trackPanelDrag(owner, header);
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 62, clientY: 63 }));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect([panel.style.left, panel.style.top, panel.style.right]).toEqual(['30px', '45px', 'auto']);
    expect(owner.isDragging).toBe(false);
    expect(header.style.cursor).toBe('grab');

    // A retained listener could move or release the next drag on the same owner.
    owner.isDragging = true;
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 500 }));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(panel.style.left).toBe('30px');
    expect(owner.isDragging).toBe(true);
});
