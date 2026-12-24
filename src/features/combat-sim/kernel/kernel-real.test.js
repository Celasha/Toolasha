/**
 * The real kernel file through Toolasha's own loader, job builder and result adapter.
 *
 * Runs only when METZ_KERNEL_WASM points at a metz-kernel.wasm on disk (the file is not in this
 * repository's main branch), and checks that file is the pinned one first.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import process from 'node:process';
import { describe, expect, test } from 'vitest';
import { instantiateKernel } from './kernel-loader.js';
import { KERNEL_PIN } from './kernel-pin.js';
import { toSimResult } from './kernel-result.js';

const file = process.env.METZ_KERNEL_WASM;
const available = !!file && existsSync(file);

describe.skipIf(!available)('the pinned kernel file', () => {
    const bytes = available ? readFileSync(file) : null;

    test('is the file the pin names', () => {
        expect(bytes.length).toBe(KERNEL_PIN.bytes);
        expect(createHash('sha256').update(bytes).digest('hex')).toBe(KERNEL_PIN.sha256);
    });

    test('has no imports and answers a fight', async () => {
        const module = await WebAssembly.compile(bytes);
        expect(WebAssembly.Module.imports(module)).toEqual([]);

        const kernel = await instantiateKernel(module);
        const info = kernel.info();
        expect(info.abi).toBe(1);
        expect(info.features.labyrinth).toBe(true);
        expect(Object.keys(info.catalog.items).length).toBeGreaterThan(100);

        const job = {
            zone: '/actions/combat/fly',
            difficultyTier: 0,
            hours: 1,
            seed: 7,
            epochAnchorMs: 1700000000000,
            players: [
                {
                    record: {
                        name: 'player1',
                        rooms: {},
                        levels: {
                            stamina: 20,
                            intelligence: 20,
                            attack: 20,
                            melee: 20,
                            defense: 20,
                            ranged: 1,
                            magic: 1,
                        },
                    },
                    loadout: { equipment: [], abilities: [] },
                },
            ],
            playerOptions: {},
        };
        const first = kernel.simulate(job);
        const again = (await instantiateKernel(module)).simulate(job);
        expect(again.killsByMonster).toEqual(first.killsByMonster);

        const simResult = toSimResult(first, { gameData: {}, zoneHrid: job.zone, difficultyTier: 0 });
        expect(simResult.encounters).toBeGreaterThan(100);
        expect(simResult.deaths['/monsters/fly']).toBeGreaterThan(100);
        expect(simResult.simEngine.name).toBe('kernel');
        expect(() => kernel.simulate({ ...job, zone: '/actions/combat/nowhere' })).toThrow();
        expect(kernel.simulate(job).killsByMonster).toEqual(first.killsByMonster);
    });

    test('lists a patched game too, and runs a job on the patch rules with a belt and a talisman', async () => {
        const kernel = await instantiateKernel(await WebAssembly.compile(bytes));
        const { catalog } = kernel.info();
        expect(catalog.patch.fingerprintVersion).toBe(catalog.fingerprintVersion);
        expect(catalog.patch.tables.combatStyleDetailMap).not.toBe(catalog.tables.combatStyleDetailMap);
        expect(catalog.patch.tables.talismanModifierDetailMap).toHaveLength(16);
        // Since the December 2026 patch went live the kernel's own data is that game: the patch's zones are
        // in the main list, and the patch side carries only the tables and abilities that tell the games apart
        expect(Object.keys(catalog.zones)).toContain('/actions/combat/dragon_planet');

        const player = (talismans) => ({
            record: {
                name: 'player1',
                rooms: {},
                levels: { stamina: 20, intelligence: 20, attack: 20, melee: 20, defense: 20, ranged: 1, magic: 1 },
            },
            loadout: {
                equipment: [{ itemHrid: '/items/talisman_belt', enhancementLevel: 0 }],
                abilities: [],
                ...(talismans ? { talismans } : {}),
            },
        });
        const job = {
            zone: '/actions/combat/fly',
            difficultyTier: 0,
            hours: 1,
            seed: 7,
            epochAnchorMs: 1700000000000,
            development: true,
            players: [player([{ modifiers: [{ hrid: '/talisman_modifiers/smite', grade: 6 }] }])],
            playerOptions: {},
        };
        const result = kernel.simulate(job);
        expect(result.encountersCleared).toBeGreaterThan(100);
        expect(result.players[0].talismans.stats.smite).toBeGreaterThan(0);
        // The switch no longer changes a run: the patch's rules are the kernel's rules
        const plain = kernel.simulate({ ...job, development: false });
        expect(plain.killsByMonster).toEqual(result.killsByMonster);
        expect(plain.players[0].talismans.stats.smite).toBe(result.players[0].talismans.stats.smite);
    });
});
