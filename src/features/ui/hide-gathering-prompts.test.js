/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const { handlers, state } = vi.hoisted(() => ({
    handlers: new Map(),
    state: { enabled: true, tutorial: false },
}));

vi.mock('../../core/config.js', () => ({
    default: { getSetting: vi.fn(() => state.enabled) },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        on: vi.fn((event, handler) => handlers.set(event, handler)),
        off: vi.fn((event, handler) => {
            if (handlers.get(event) === handler) handlers.delete(event);
        }),
        hasTutorialQuest: vi.fn(() => state.tutorial),
    },
}));

const { default: hideGatheringPrompts } = await import('./hide-gathering-prompts.js');

function navLink(skill) {
    return `
        <div class="NavigationBar_navigationLink__3eAHA">
            <div class="NavigationBar_nav__3uuUl">
                <svg><use href="/static/media/skills_sprite.3bb4d936.svg#${skill}"></use></svg>
                <div class="NavigationBar_contentContainer__1x6WS">
                    <div class="NavigationBar_textContainer__7TdaI">
                        <span class="NavigationBar_label__1uH-y">${skill}</span>
                        <span class="mwi-exp-percentage">94.8%</span>
                        <span class="NavigationBar_level__3C7eR">100</span>
                    </div>
                    <div class="NavigationBar_experienceBar__2fo3Q">
                        <div class="NavigationBar_currentExperience__3GDeX"></div>
                        <span class="mwi-remaining-xp">72.57K XP left</span>
                    </div>
                </div>
            </div>
        </div>`;
}

// The declarations of every NAV_CSS rule whose selector list matches the element
function declarationsFor(element) {
    return document
        .getElementById('mwi-hide-gathering-prompts-nav')
        .textContent.split('}')
        .filter((rule) => rule.includes('{'))
        .filter((rule) =>
            rule
                .split('{')[0]
                .split(',')
                .some((selector) => element.matches(selector.trim()))
        )
        .map((rule) => rule.split('{')[1].replace(/\s+/g, ' ').trim())
        .join(' ');
}

describe('hideGatheringPrompts', () => {
    beforeEach(() => {
        state.enabled = true;
        state.tutorial = false;
        handlers.clear();
        document.head.innerHTML = '';
        // The game wraps every link in a "NavigationBar_navigationLinks" container
        document.body.innerHTML = `<div class="NavigationBar_navigationLinks__1XSSb">${['milking', 'foraging', 'woodcutting', 'cheesesmithing'].map(navLink).join('')}</div>`;
    });

    afterEach(() => {
        hideGatheringPrompts.disable();
    });

    test('adds nothing while the setting is off', () => {
        state.enabled = false;
        hideGatheringPrompts.initialize();

        expect(document.head.querySelectorAll('style')).toHaveLength(0);
        expect(handlers.size).toBe(0);
    });

    test('hides the XP readouts of the gathering skills only', () => {
        hideGatheringPrompts.initialize();
        const links = document.querySelectorAll('[class*="NavigationBar_navigationLink__"]');
        const hidden = (selector) =>
            [...links].map((link) => declarationsFor(link.querySelector(selector)).includes('display: none'));

        expect(hidden('[class*="NavigationBar_experienceBar"]')).toEqual([true, true, true, false]);
        expect(hidden('.mwi-exp-percentage')).toEqual([true, true, true, false]);
        // The level number stays
        expect(hidden('[class*="NavigationBar_level"]')).toEqual([false, false, false, false]);
        expect(document.getElementById('mwi-hide-gathering-prompts-nav')).not.toBeNull();
    });

    test('blocks clicks on the gathering skill links only', () => {
        hideGatheringPrompts.initialize();
        const links = document.querySelectorAll('[class*="NavigationBar_navigationLink__"]');

        expect([...links].map((link) => declarationsFor(link).includes('pointer-events: none'))).toEqual([
            true,
            true,
            true,
            false,
        ]);
    });

    test('never blocks or restyles the container that holds all the links', () => {
        hideGatheringPrompts.initialize();
        const container = document.querySelector('[class*="NavigationBar_navigationLinks"]');

        expect(declarationsFor(container)).toBe('');
    });

    test('removes the tutorial glow from the gathering skill links only', () => {
        hideGatheringPrompts.initialize();
        const links = document.querySelectorAll('[class*="NavigationBar_navigationLink__"]');
        links.forEach((link) => link.classList.add('glowing'));
        const inner = links[0].querySelector('[class*="NavigationBar_label"]');
        inner.classList.add('glowing');

        expect([...links].map((link) => declarationsFor(link).includes('animation: none'))).toEqual([
            true,
            true,
            true,
            false,
        ]);
        expect(declarationsFor(inner)).toContain('animation: none');
    });

    test('hides the tutorial quest only while a tutorial quest is unfinished', () => {
        state.tutorial = true;
        hideGatheringPrompts.initialize();
        expect(document.getElementById('mwi-hide-gathering-prompts-tutorial')).not.toBeNull();

        const rules = document.getElementById('mwi-hide-gathering-prompts-tutorial').textContent;
        expect(rules).toContain('Header_questInfo');
        expect(rules).toContain('QuestModal_questModalContainer');
        expect(rules).toContain('display: none !important');
        state.tutorial = false;
        handlers.get('quests_updated')();
        expect(document.getElementById('mwi-hide-gathering-prompts-tutorial')).toBeNull();

        state.tutorial = true;
        handlers.get('quests_updated')();
        handlers.get('quests_updated')();
        expect(document.querySelectorAll('#mwi-hide-gathering-prompts-tutorial')).toHaveLength(1);
    });

    test('does not hide the tutorial quest for a character past the tutorial', () => {
        hideGatheringPrompts.initialize();
        expect(document.getElementById('mwi-hide-gathering-prompts-tutorial')).toBeNull();
    });

    test('disable removes the styles and the listener', () => {
        state.tutorial = true;
        hideGatheringPrompts.initialize();
        const first = handlers.get('quests_updated');
        expect(first).toBeTypeOf('function');
        hideGatheringPrompts.initialize();
        expect(handlers.get('quests_updated')).toBe(first);
        hideGatheringPrompts.disable();

        expect(document.head.querySelectorAll('style')).toHaveLength(0);
        expect(handlers.has('quests_updated')).toBe(false);
    });
});
