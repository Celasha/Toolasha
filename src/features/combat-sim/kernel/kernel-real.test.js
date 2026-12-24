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
});
