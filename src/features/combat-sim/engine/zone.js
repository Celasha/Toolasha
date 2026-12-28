import { getGameData } from './game-data.js';
import Monster from './monster.js';

const BATTLES_PER_BOSS = 10;

class Zone {
    constructor(hrid, difficultyTier) {
        this.hrid = hrid;
        this.difficultyTier = difficultyTier;

        const actionDetailMap = getGameData().actionDetailMap;
        const gameZone = actionDetailMap[this.hrid];
        this.monsterSpawnInfo = gameZone.combatZoneInfo.fightInfo;
        this.dungeonSpawnInfo = gameZone.combatZoneInfo.dungeonInfo;
        this.encountersKilled = 1;
        this.buffs = gameZone.buffs;
        this.isDungeon = gameZone.combatZoneInfo.isDungeon;
        this.dungeonsCompleted = 0;
        this.dungeonsFailed = 0;
    }

    getRandomEncounter() {
        if (!this.monsterSpawnInfo) {
            return [];
        }

        if (this.monsterSpawnInfo.bossSpawns && this.encountersKilled === BATTLES_PER_BOSS) {
            this.encountersKilled = 1;
            return this._spawn(this.monsterSpawnInfo.bossSpawns);
        }

        if (!this.monsterSpawnInfo.randomSpawnInfo || !this.monsterSpawnInfo.randomSpawnInfo.spawns) {
            this.encountersKilled++;
            return [];
        }

        return this._drawEncounter(this.monsterSpawnInfo.randomSpawnInfo);
    }

    _spawn(spawns) {
        return spawns.map((spawn) => new Monster(spawn.combatMonsterHrid, spawn.difficultyTier + this.difficultyTier));
    }

    _drawEncounter(info) {
        const totalWeight = info.spawns.reduce((sum, spawn) => sum + spawn.rate, 0);
        const selected = [];
        let totalStrength = 0;
        outer: for (let i = 0; i < info.maxSpawnCount; i++) {
            const randomWeight = totalWeight * Math.random();
            let cumulativeWeight = 0;
            for (const spawn of info.spawns) {
                cumulativeWeight += spawn.rate;
                if (randomWeight <= cumulativeWeight) {
                    totalStrength += spawn.strength;
                    if (!(totalStrength <= info.maxTotalStrength)) break outer;
                    selected.push(spawn);
                    break;
                }
            }
        }
        this.encountersKilled++;
        return this._spawn(selected);
    }

    getNextWave() {
        const waveNum = this.encountersKilled;
        const fixedSpawns = this.dungeonSpawnInfo.fixedSpawnsMap[waveNum.toString()];

        if (fixedSpawns) {
            this.encountersKilled++;
            return this._spawn(fixedSpawns);
        }

        // Random spawn path
        const randomSpawnInfoMap = this.dungeonSpawnInfo.randomSpawnInfoMap;

        if (!randomSpawnInfoMap || typeof randomSpawnInfoMap !== 'object') {
            this.encountersKilled++;
            return [];
        }

        const waveKeys = Object.keys(randomSpawnInfoMap)
            .map(Number)
            .sort((a, b) => a - b);

        if (waveKeys.length === 0) {
            this.encountersKilled++;
            return [];
        }

        let monsterSpawns = null;

        if (waveNum >= waveKeys[waveKeys.length - 1]) {
            monsterSpawns = randomSpawnInfoMap[waveKeys[waveKeys.length - 1]];
        } else {
            for (let i = 0; i < waveKeys.length - 1; i++) {
                if (waveNum >= waveKeys[i] && waveNum < waveKeys[i + 1]) {
                    monsterSpawns = randomSpawnInfoMap[waveKeys[i]];
                    break;
                }
            }
        }

        // Fallback to first available spawn info if no range matched
        if (!monsterSpawns || !monsterSpawns.spawns) {
            monsterSpawns = randomSpawnInfoMap[waveKeys[0]];
        }

        // Final safety — if still broken, skip wave instead of crashing
        if (!monsterSpawns?.spawns) {
            this.encountersKilled++;
            return [];
        }

        return this._drawEncounter(monsterSpawns);
    }
}

export default Zone;
