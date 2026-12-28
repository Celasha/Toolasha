import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';

const fake = vi.hoisted(() => ({ simulate: null, engineRuns: 0, run: null }));

vi.mock('./engine/game-data.js', () => ({ setGameData: () => {} }));
vi.mock('./engine/zone.js', () => ({
    default: class {
        constructor(hrid, tier) {
            this.hrid = hrid;
            this.tier = tier;
        }
    },
}));
vi.mock('./engine/labyrinth.js', () => ({ default: class {} }));
vi.mock('./engine/player.js', () => ({ default: { createFromDTO: (dto) => ({ hrid: dto.hrid }) } }));
vi.mock('./engine/combat-simulator.js', () => ({
    default: class {
        constructor(players, zone) {
            this.players = players;
            this.zone = zone;
        }
        simulate(duration) {
            fake.engineRuns++;
            fake.run = { players: this.players, zone: this.zone, duration };
            return { encounters: 7 };
        }
    },
}));
vi.mock('./kernel/kernel-loader.js', () => ({
    instantiateKernel: async () => ({ simulate: (job) => fake.simulate(job) }),
}));

const posted = [];
vi.stubGlobal('postMessage', (message) => posted.push(message));
vi.stubGlobal('onmessage', null);
await import('./combat-sim-worker-entry.js');
const handle = globalThis.onmessage;

const message = (extra = {}) => ({
    data: {
        type: 'start_simulation',
        taskId: 5,
        gameData: {},
        playerDTOs: [{ hrid: 'player1', food: [], drinks: [] }],
        zoneHrid: '/actions/combat/fly',
        difficultyTier: 0,
        simulationTimeLimit: 3600e9,
        extraBuffsByPlayer: {},
        ...extra,
    },
});
const resultOf = () => posted.find((entry) => entry.type === 'result')?.simResult;

describe('simulation worker with a kernel job', () => {
    beforeEach(() => {
        posted.length = 0;
        fake.engineRuns = 0;
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterAll(() => {
        vi.unstubAllGlobals();
    });

    test('the kernel answers and the built-in engine is not run', async () => {
        fake.simulate = (job) => ({
            simulatedSeconds: 3600,
            encountersCleared: job.marker,
            killsByMonster: {},
            players: [{ hrid: 'player1', experienceGained: {}, consumablesUsed: {} }],
        });

        await handle(message({ kernel: { module: {}, job: { marker: 42 } } }));

        expect(fake.engineRuns).toBe(0);
        expect(posted.map((entry) => entry.type)).toEqual(['progress', 'result']);
        expect(posted[0]).toEqual({ type: 'progress', taskId: 5, progress: 100 });
        expect(resultOf().encounters).toBe(42);
        expect(resultOf().simEngine.name).toBe('kernel');
    });

    test('a kernel that stops hands the same run to the built-in engine, with the reason', async () => {
        fake.simulate = () => {
            throw new Error('unreachable');
        };

        await handle(
            message({
                kernel: { module: {}, job: {} },
                zoneHrid: '/actions/combat/moo',
                difficultyTier: 3,
                simulationTimeLimit: 10e9,
                playerDTOs: [{ hrid: 'player2' }],
            })
        );
        expect(fake.engineRuns).toBe(1);
        expect(fake.run).toMatchObject({
            players: [{ hrid: 'player2' }],
            zone: { hrid: '/actions/combat/moo', tier: 3 },
            duration: 10e9,
        });
        expect(resultOf()).toEqual({
            encounters: 7,
            simEngine: { name: 'builtin', reason: 'failed', detail: 'unreachable' },
        });
    });

    test('a run the main thread kept on the built-in engine keeps its reason', async () => {
        await handle(message({ kernel: { skip: { reason: 'gameData', detail: '/items/new' } } }));

        expect(fake.engineRuns).toBe(1);
        expect(resultOf().simEngine).toEqual({ name: 'builtin', reason: 'gameData', detail: '/items/new' });
    });

    test('a message without a kernel field runs exactly as before', async () => {
        await handle(message());

        expect(fake.engineRuns).toBe(1);
        expect(resultOf()).toEqual({ encounters: 7 });
    });
});
