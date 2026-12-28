import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
    buildExtraBuffs,
    buildExtraBuffsByPlayer,
    splitAttempts,
    mergeLabyrinthResults,
    runSimulation,
    runWorkerChunk,
    cancelSimulation,
    CHANNEL_DEFAULT,
    CHANNEL_TASKS,
} from './combat-sim-runner.js';

// These tests are about runs on the built-in simulator, where a worker starts at once. Runs with the
// Metz kernel setting on have their own file (combat-sim-runner.kernel.test.js).
vi.mock('./kernel/kernel-service.js', () => ({ isKernelEnabled: () => false }));

describe('buildExtraBuffs (CSIM-AUD-019/021) - no longer carries guild/Shrine buffs', () => {
    test('hasMooPass=true contributes the MooPass wisdom buff', () => {
        const buffs = buildExtraBuffs({}, true);
        expect(buffs.some((b) => b.uniqueHrid === '/buff_uniques/experience_moo_pass_buff')).toBe(true);
    });

    test('hasMooPass=false contributes no MooPass buff', () => {
        const buffs = buildExtraBuffs({}, false);
        expect(buffs.some((b) => b.uniqueHrid === '/buff_uniques/experience_moo_pass_buff')).toBe(false);
    });

    test('community EXP/Drop buffs are genuinely global and always included regardless of hasMooPass', () => {
        const buffs = buildExtraBuffs({ comExp: 5, comDrop: 3 }, false);
        expect(buffs).toMatchObject([
            {
                uniqueHrid: '/buff_uniques/experience_community_buff',
                typeHrid: '/buff_types/wisdom',
                flatBoost: expect.closeTo(0.22, 9),
            },
            {
                uniqueHrid: '/buff_uniques/combat_community_buff',
                typeHrid: '/buff_types/combat_drop_quantity',
                flatBoost: expect.closeTo(0.21, 9),
            },
        ]);
    });
});

describe('buildExtraBuffsByPlayer - per-player ownership (CSIM-AUD-019/020)', () => {
    test('each player gets their own array, keyed by their own hrid, based on their own hasMooPass flag', () => {
        const playerDTOs = [
            { hrid: 'player1', hasMooPass: true },
            { hrid: 'player2', hasMooPass: false },
            { hrid: 'player3', hasMooPass: true },
        ];

        const byPlayer = buildExtraBuffsByPlayer(playerDTOs, {});

        expect(byPlayer.player1.some((b) => b.uniqueHrid === '/buff_uniques/experience_moo_pass_buff')).toBe(true);
        expect(byPlayer.player2.some((b) => b.uniqueHrid === '/buff_uniques/experience_moo_pass_buff')).toBe(false);
        expect(byPlayer.player3.some((b) => b.uniqueHrid === '/buff_uniques/experience_moo_pass_buff')).toBe(true);
    });

    test('every player gets a distinct array reference - never one shared array applied to all players', () => {
        const playerDTOs = [
            { hrid: 'player1', hasMooPass: true },
            { hrid: 'player2', hasMooPass: true },
        ];

        const byPlayer = buildExtraBuffsByPlayer(playerDTOs, {});

        expect(byPlayer.player1).not.toBe(byPlayer.player2);
        expect(byPlayer.player1).toEqual(byPlayer.player2); // same content, different identity
    });

    test('obsolete guild buffs grant neither shrine effects nor pass Wisdom', () => {
        const guildCombatBuffs = [{ uniqueHrid: '/buff_uniques/should_be_ignored' }];
        const byPlayer = buildExtraBuffsByPlayer(
            [
                { hrid: 'player1', hasMooPass: false, guildCombatBuffs },
                { hrid: 'player2', hasMooPass: true, guildCombatBuffs },
            ],
            { comExp: 10 }
        );
        expect(byPlayer.player1).toMatchObject([
            { uniqueHrid: '/buff_uniques/experience_community_buff', flatBoost: expect.closeTo(0.245, 9) },
        ]);
        expect(byPlayer.player2).toEqual([
            expect.objectContaining({ uniqueHrid: '/buff_uniques/experience_moo_pass_buff', flatBoost: 0.05 }),
            ...byPlayer.player1,
        ]);
    });
});

describe('labyrinth attempt batching', () => {
    test('splitAttempts spreads attempts evenly and never gives a worker zero', () => {
        expect(splitAttempts(100, 4)).toEqual([25, 25, 25, 25]);
        expect(splitAttempts(10, 4)).toEqual([3, 3, 2, 2]);
        expect(splitAttempts(3, 6)).toEqual([1, 1, 1]);
        expect(splitAttempts(5, 1)).toEqual([5]);
        expect(splitAttempts(1, 0)).toEqual([1]);
    });

    test('mergeLabyrinthResults adds wins, attempts, elapsed time, and XP', () => {
        const merged = mergeLabyrinthResults([
            {
                encounters: 3,
                labyAttemptCount: 10,
                simulatedTime: 600e9,
                experienceGained: { p1: { attack: 10, melee: 5 } },
            },
            {
                encounters: 4,
                labyAttemptCount: 12,
                simulatedTime: 700e9,
                experienceGained: { p1: { attack: 20 }, p2: { melee: 1 } },
            },
        ]);

        expect(merged).toEqual({
            encounters: 7,
            labyAttemptCount: 22,
            simulatedTime: 1300e9,
            experienceGained: { p1: { attack: 30, melee: 5 }, p2: { melee: 1 } },
        });
    });

    test('mergeLabyrinthResults tolerates missing fields', () => {
        expect(mergeLabyrinthResults([{}])).toEqual({
            encounters: 0,
            labyAttemptCount: 0,
            simulatedTime: 0,
            experienceGained: {},
        });
    });
});

describe('worker channels - independent features never cancel each other', () => {
    let workers;

    beforeEach(() => {
        workers = [];
        class FakeWorker {
            constructor() {
                this.terminated = false;
                workers.push(this);
            }
            postMessage() {}
            terminate() {
                this.terminated = true;
            }
        }
        vi.stubGlobal('Worker', FakeWorker);
        vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:fake', revokeObjectURL: () => {} });
    });

    afterEach(() => {
        cancelSimulation(CHANNEL_DEFAULT);
        cancelSimulation(CHANNEL_TASKS);
        vi.unstubAllGlobals();
    });

    const params = {
        gameData: {},
        playerDTOs: [],
        zoneHrid: '/actions/combat/fly',
        difficultyTier: 0,
        hours: 1,
        communityBuffs: {},
    };
    const settled = (promise) =>
        promise.then(
            () => 'resolved',
            (error) => error.message
        );

    test('terminates and unregisters a worker if posting the initial message fails', async () => {
        vi.spyOn(Worker.prototype, 'postMessage').mockImplementationOnce(() => {
            throw new Error('Message rejected');
        });
        const terminate = vi.spyOn(Worker.prototype, 'terminate');
        await expect(runWorkerChunk({ taskId: 1 })).rejects.toThrow('Message rejected');
        expect(workers[0].terminated).toBe(true);
        cancelSimulation();
        expect(terminate).toHaveBeenCalledTimes(1);
    });

    test('cancelling the default channel leaves a run on another channel alone', async () => {
        const task = runWorkerChunk({ taskId: 1 }, undefined, CHANNEL_TASKS);
        const sim = runWorkerChunk({ taskId: 2 }, undefined, CHANNEL_DEFAULT);

        cancelSimulation(CHANNEL_DEFAULT);

        await expect(sim).rejects.toThrow('Cancelled');
        expect(workers[0].terminated).toBe(false);
        expect(workers[1].terminated).toBe(true);
        cancelSimulation(CHANNEL_TASKS);
        await expect(task).rejects.toThrow('Cancelled');
    });

    test('starting a run cancels an earlier run on the same channel only', async () => {
        const taskRun = settled(runSimulation(params, undefined, { channel: CHANNEL_TASKS }));
        const firstSim = settled(runSimulation(params));
        const secondSim = runSimulation(params);

        expect(await firstSim).toBe('Cancelled');
        expect(workers.map((worker) => worker.terminated)).toEqual([false, true, false]);

        cancelSimulation(CHANNEL_DEFAULT);
        cancelSimulation(CHANNEL_TASKS);
        await expect(secondSim).rejects.toThrow('Cancelled');
        expect(await taskRun).toBe('Cancelled');
    });

    test('an implicit channel cancels an explicit default run', async () => {
        const first = settled(runSimulation(params, undefined, { channel: CHANNEL_DEFAULT }));
        const second = runSimulation(params);

        expect(await first).toBe('Cancelled');

        cancelSimulation();
        await expect(second).rejects.toThrow('Cancelled');
    });
});
