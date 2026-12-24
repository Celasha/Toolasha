import { describe, expect, test } from 'vitest';
import { simEngineNote } from './sim-engine-note.js';

const kernel = { simEngine: { name: 'kernel', elapsedMs: 5 } };
const builtin = (reason, detail = '') => ({ simEngine: { name: 'builtin', reason, detail } });

describe('which simulator ran', () => {
    test('says nothing for a result from before the setting, or with it off', () => {
        expect(simEngineNote({ encounters: 1 })).toBe('');
        expect(simEngineNote([null, { encounters: 1 }])).toBe('');
        expect(simEngineNote(null)).toBe('');
    });

    test('names the kernel, or the built-in simulator with the reason', () => {
        expect(simEngineNote(kernel)).toBe(' · Metz kernel');
        expect(simEngineNote(builtin('unavailable'))).toBe(
            ' · Built-in simulator (the Metz kernel could not be loaded)'
        );
        expect(simEngineNote(builtin('gameData', '/items/new_sword'))).toBe(
            ' · Built-in simulator (the game has data the Metz kernel does not know yet: /items/new_sword)'
        );
        expect(simEngineNote(builtin('setup'))).toContain('cannot run this setup');
        expect(simEngineNote(builtin('failed', 'unreachable'))).toContain('stopped on this run');
    });

    test('a run of several zones says how many each simulator did', () => {
        expect(simEngineNote([kernel, kernel])).toBe(' · Metz kernel');
        expect(simEngineNote([kernel, builtin('gameData', '/monsters/new'), kernel, null])).toBe(
            ' · Metz kernel for 2 of 3, built-in simulator for the rest ' +
                '(the game has data the Metz kernel does not know yet: /monsters/new)'
        );
    });
});
