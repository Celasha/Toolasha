/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { assertLibrariesLoaded, findMissingLibraries, showLibrariesWarning } from './entrypoint-guard.js';

const allLibraries = {
    Core: {},
    Utils: {},
    Market: {},
    Sim: {},
    Actions: {},
    Combat: {},
    UI: { characterSelectRenderer: {}, guildXPTracker: {} },
};

beforeEach(() => {
    expect(document.getElementById('mwi-libraries-warning')).toBeNull();
});

afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
});

describe('findMissingLibraries', () => {
    test('reports everything when the namespace is absent', () => {
        expect(findMissingLibraries(undefined)).toEqual([
            'Core',
            'Utils',
            'Market',
            'Sim',
            'Actions',
            'Combat',
            'UI',
            'UI2',
        ]);
    });

    test('reports only the libraries that are missing', () => {
        expect(findMissingLibraries({ ...allLibraries, Combat: undefined, UI: undefined })).toEqual([
            'Combat',
            'UI',
            'UI2',
        ]);
        expect(findMissingLibraries(allLibraries)).toEqual([]);
        expect(findMissingLibraries({ ...allLibraries, Sim: undefined })).toEqual(['Sim']);
    });
});

describe('assertLibrariesLoaded', () => {
    test('does nothing and shows no banner when every library loaded', () => {
        expect(() => assertLibrariesLoaded(allLibraries)).not.toThrow();
        expect(document.getElementById('mwi-libraries-warning')).toBeNull();
    });

    test('shows the banner and throws a clear error naming the missing libraries', () => {
        expect(() => assertLibrariesLoaded(undefined)).toThrow(/Libraries failed to load \(missing: Core/);
        expect(document.getElementById('mwi-libraries-warning')).not.toBeNull();
    });

    test.each([
        [{ characterSelectRenderer: {} }, 'UI2'],
        [{ guildXPTracker: {} }, 'UI'],
    ])('detects a partial UI namespace %o missing %s', (UI, missing) => {
        const partial = { ...allLibraries, UI };
        expect(() => assertLibrariesLoaded(partial)).toThrow(`missing: ${missing})`);
        expect(document.getElementById('mwi-libraries-warning')).not.toBeNull();
        expect(() => assertLibrariesLoaded(partial, { isMetz: true })).not.toThrow();
    });

    test('a partial load still stops and reports what is missing', () => {
        expect(() => assertLibrariesLoaded({ ...allLibraries, Market: undefined })).toThrow(/missing: Market/);
    });
});

describe('showLibrariesWarning', () => {
    test('shows one banner with a working dismiss button, even if called twice', () => {
        showLibrariesWarning();
        showLibrariesWarning();
        expect(document.querySelectorAll('#mwi-libraries-warning')).toHaveLength(1);

        document.querySelector('#mwi-libraries-warning button[aria-label]').click();
        expect(document.getElementById('mwi-libraries-warning')).toBeNull();
    });

    test('uses Chinese text for a zh browser', () => {
        vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('zh-CN');
        showLibrariesWarning();
        expect(document.getElementById('mwi-libraries-warning').textContent).toContain('刷新页面');
    });
});
