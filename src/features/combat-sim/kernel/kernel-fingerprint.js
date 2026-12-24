/**
 * Metz kernel data fingerprint
 *
 * The Metz kernel's game data is compiled into it, while Toolasha reads the game's live data on every
 * run. The kernel publishes a fingerprint for each entry it knows (items, abilities, monsters, zones,
 * house rooms, a few tables), taken over the fields it reads and nothing else. This file computes the
 * same fingerprint from a live entry, so a run can tell whether the kernel would fight with the
 * numbers the game has right now.
 *
 * The stream and the two hashes are defined by the kernel; this is the same arithmetic in JavaScript:
 *   a = 0x811c9dc5, b = 0x9e3779b9; per byte x: a = (a ^ x) * 16777619, b = (b ^ x ^ 0x5a) * 2246822519
 *   null 'n', false 'f', true 't'; a number is '#' + its 8 IEEE 754 bytes, least significant first;
 *   a string is '"' + its UTF-16 units (2 bytes each, least significant first) + 0xff 0xff;
 *   an array is '[' values ']'; an object is '{' then (key, value) in ascending key order, then '}'.
 */

export const FINGERPRINT_VERSION = 1;

const ABILITY_FIELDS = [
    'abilityEffects',
    'castDuration',
    'cooldownDuration',
    'defaultCombatTriggers',
    'isSpecialAbility',
    'manaCost',
];
const HOUSE_ROOM_FIELDS = ['actionBuffs', 'globalBuffs', 'usableInActionTypeMap'];
const EQUIPMENT_FIELDS = ['combatEnhancementBonuses', 'combatStats', 'type'];
const MONSTER_FIELDS = ['abilities', 'combatDetails', 'enrageTime', 'experience'];
const ZONE_FIELDS = ['buffs', 'combatZoneInfo', 'maxDifficulty', 'maxPartySize'];

const DOUBLE = new DataView(new ArrayBuffer(8));

class Print {
    constructor() {
        this.a = 0x811c9dc5 | 0;
        this.b = 0x9e3779b9 | 0;
    }

    byte(x) {
        this.a = Math.imul(this.a ^ x, 16777619);
        this.b = Math.imul(this.b ^ x ^ 0x5a, 2246822519);
    }

    string(text) {
        this.byte(0x22);
        for (let i = 0; i < text.length; i++) {
            const unit = text.charCodeAt(i);
            this.byte(unit & 0xff);
            this.byte(unit >>> 8);
        }
        this.byte(0xff);
        this.byte(0xff);
    }

    /**
     * A value as JSON would carry it: undefined is null in a list and absent in an object.
     * @param {*} value
     */
    value(value) {
        if (value === null || value === undefined) {
            this.byte(0x6e);
        } else if (value === false) {
            this.byte(0x66);
        } else if (value === true) {
            this.byte(0x74);
        } else if (typeof value === 'number') {
            DOUBLE.setFloat64(0, value === 0 ? 0 : value, true);
            this.byte(0x23);
            for (let i = 0; i < 8; i++) this.byte(DOUBLE.getUint8(i));
        } else if (typeof value === 'string') {
            this.string(value);
        } else if (Array.isArray(value)) {
            this.byte(0x5b);
            for (const item of value) this.value(item);
            this.byte(0x5d);
        } else if (typeof value === 'object') {
            this.byte(0x7b);
            for (const key of Object.keys(value).sort()) {
                if (value[key] === undefined) continue;
                this.string(key);
                this.value(value[key]);
            }
            this.byte(0x7d);
        } else {
            throw new TypeError(`cannot fingerprint a ${typeof value}`);
        }
    }

    picked(entry, fields) {
        this.byte(0x7b);
        for (const field of fields) {
            this.string(field);
            this.value(entry?.[field]);
        }
        this.byte(0x7d);
    }

    hex() {
        const word = (x) => (x >>> 0).toString(16).padStart(8, '0');
        return word(this.a) + word(this.b);
    }
}

/**
 * Fingerprint any JSON value whole.
 * @param {*} value
 * @returns {string} 16 hex digits
 */
export function fingerprintValue(value) {
    const print = new Print();
    print.value(value);
    return print.hex();
}

function fingerprintPicked(entry, fields) {
    const print = new Print();
    print.picked(entry, fields);
    return print.hex();
}

/**
 * An item as the kernel reads it: its consumable side whole, its equipment side cut down to the
 * combat fields.
 * @param {Object} entry - itemDetailMap entry
 * @returns {string|null} null for an item that is neither worn nor eaten
 */
export function fingerprintItem(entry) {
    const equipment = entry?.equipmentDetail ?? null;
    const consumable = entry?.consumableDetail ?? null;
    if (equipment === null && consumable === null) return null;
    const print = new Print();
    print.byte(0x7b);
    print.string('consumableDetail');
    print.value(consumable);
    print.string('equipmentDetail');
    if (equipment === null) print.byte(0x6e);
    else print.picked(equipment, EQUIPMENT_FIELDS);
    print.byte(0x7d);
    return print.hex();
}

/**
 * @param {Object} entry - abilityDetailMap entry
 * @returns {string}
 */
export function fingerprintAbility(entry) {
    return fingerprintPicked(entry, ABILITY_FIELDS);
}

/**
 * @param {Object} entry - combatMonsterDetailMap entry
 * @returns {string}
 */
export function fingerprintMonster(entry) {
    return fingerprintPicked(entry, MONSTER_FIELDS);
}

/**
 * @param {Object} entry - houseRoomDetailMap entry
 * @returns {string}
 */
export function fingerprintHouseRoom(entry) {
    return fingerprintPicked(entry, HOUSE_ROOM_FIELDS);
}

/**
 * A zone is the game's actionDetailMap entry for a combat action. No buffs and an empty list of
 * buffs are the same zone.
 * @param {Object} entry - actionDetailMap entry
 * @returns {string}
 */
export function fingerprintZone(entry) {
    const print = new Print();
    print.byte(0x7b);
    for (const field of ZONE_FIELDS) {
        print.string(field);
        const value = entry?.[field];
        print.value(field === 'buffs' && Array.isArray(value) && value.length === 0 ? null : value);
    }
    print.byte(0x7d);
    return print.hex();
}
