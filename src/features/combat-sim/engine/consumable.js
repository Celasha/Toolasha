import Buff from './buff.js';
import { getGameData } from './game-data.js';
import Trigger from './trigger.js';

class Consumable {
    constructor(hrid, triggers = null) {
        this.hrid = hrid;

        const itemDetailMap = getGameData().itemDetailMap;
        const gameConsumable = itemDetailMap[this.hrid];
        if (!gameConsumable) {
            throw new Error('No consumable found for hrid: ' + this.hrid);
        }

        this.cooldownDuration = gameConsumable.consumableDetail.cooldownDuration;
        this.hitpointRestore = gameConsumable.consumableDetail.hitpointRestore;
        this.manapointRestore = gameConsumable.consumableDetail.manapointRestore;
        this.recoveryDuration = gameConsumable.consumableDetail.recoveryDuration;
        this.catagoryHrid = gameConsumable.categoryHrid;

        this.buffs = [];
        if (gameConsumable.consumableDetail.buffs) {
            for (const consumableBuff of gameConsumable.consumableDetail.buffs) {
                const buff = new Buff(consumableBuff);
                this.buffs.push(buff);
            }
        }

        this.triggers = triggers || gameConsumable.consumableDetail.defaultCombatTriggers.map(Trigger.createFromDTO);

        this.lastUsed = Number.MIN_SAFE_INTEGER;
    }

    static createFromDTO(dto) {
        const triggers = dto.triggers ? dto.triggers.map(Trigger.createFromDTO) : null;
        const consumable = new Consumable(dto.hrid, triggers);

        return consumable;
    }

    shouldTrigger(currentTime, source, target, friendlies, enemies) {
        if (source.isStunned) {
            return false;
        }
        let consumableHaste;
        if (this.catagoryHrid.includes('food')) {
            consumableHaste = source.combatDetails.combatStats.foodHaste;
        } else {
            consumableHaste = source.combatDetails.combatStats.drinkConcentration;
        }
        let cooldownDuration = this.cooldownDuration;
        if (consumableHaste > 0) {
            cooldownDuration = cooldownDuration / (1 + consumableHaste);
        }

        if (this.lastUsed + cooldownDuration > currentTime) {
            return false;
        }

        return Trigger.allActive(this.triggers, source, target, friendlies, enemies, currentTime);
    }
}

export default Consumable;
