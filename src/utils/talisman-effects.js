/**
 * Skilling talisman effects.
 *
 * A Talisman Belt opens slots for talismans, and a Skilling talisman's modifiers change what a
 * skilling action yields. The action context carries the talismans (worn, or those of the saved
 * loadout); this turns them into the chances the calculators use. Modifiers of the same kind add
 * together.
 */

import dataManager from '../core/data-manager.js';
import { getDrinkConcentration } from './tea-parser.js';

const MODIFIER_PREFIX = '/talisman_modifiers/';

// Action types each modifier acts on. null means every skilling action.
const EFFECT_ACTION_TYPES = {
    epiphany: null,
    abundance: ['/action_types/milking', '/action_types/foraging', '/action_types/woodcutting'],
    prosperity: ['/action_types/cheesesmithing', '/action_types/crafting', '/action_types/tailoring'],
    invigoration: ['/action_types/cooking', '/action_types/brewing'],
    conservation: ['/action_types/alchemy', '/action_types/enhancing'],
};

const NON_SKILLING_TYPES = ['/action_types/combat', '/action_types/labyrinth', '/action_types/special'];

/**
 * @param {string} actionTypeHrid - e.g. "/action_types/foraging"
 * @param {{equipment?: Map, talismans?: Array}|null} context - Action context
 * @param {Object} [itemDetailMap] - Item details from game data
 * @returns {{epiphany: number, abundance: number, prosperity: number, invigoration: number, conservation: number}}
 *   Each a chance from 0 to 1; 0 when the effect does not apply to this action type
 */
export function getSkillingTalismanEffects(actionTypeHrid, context, itemDetailMap) {
    const effects = { epiphany: 0, abundance: 0, prosperity: 0, invigoration: 0, conservation: 0 };
    const talismans = context?.talismans;
    if (!talismans?.length || !actionTypeHrid || NON_SKILLING_TYPES.includes(actionTypeHrid)) return effects;

    const gameData = dataManager.getInitClientData?.();
    const items = itemDetailMap ?? gameData?.itemDetailMap;
    const modifierDetails = gameData?.talismanModifierDetailMap;
    const beltHrid = context.equipment?.get('/item_locations/belt')?.itemHrid;
    const slotCount = items?.[beltHrid]?.equipmentDetail?.combatStats?.talismanSlots || 0;

    for (const talisman of talismans) {
        if (talisman.slotIndex > slotCount) continue;
        for (const modifier of talisman.modifiers) {
            const name = modifier.hrid.slice(MODIFIER_PREFIX.length);
            if (!Object.hasOwn(EFFECT_ACTION_TYPES, name)) continue;
            const types = EFFECT_ACTION_TYPES[name];
            if (types && !types.includes(actionTypeHrid)) continue;
            effects[name] += modifierDetails?.[modifier.hrid]?.gradeValues?.[modifier.grade - 1] || 0;
        }
    }

    for (const name of Object.keys(effects)) {
        effects[name] = Math.min(1, effects[name]);
    }
    return effects;
}

/**
 * Expected coins from Prosperity for one action: the chance of receiving the produced items' vendor
 * value on top of the items.
 * @param {number} chance - Prosperity chance from 0 to 1
 * @param {Object} actionDetails - Action details with outputItems
 * @param {Object} itemDetailMap
 * @returns {number} Coins per action
 */
export function getProsperityCoinsPerAction(chance, actionDetails, itemDetailMap) {
    if (!chance) return 0;
    const vendorValue = (actionDetails.outputItems || []).reduce(
        (sum, output) => sum + (itemDetailMap?.[output.itemHrid]?.sellPrice || 0) * (output.count || 1),
        0
    );
    return chance * vendorValue;
}

/**
 * The concentration drink effects are scaled by. Invigoration doubles drink effects on some actions
 * without consuming more drinks, so use this for what drinks do and getDrinkConcentration for how
 * many are drunk.
 * @param {string} actionTypeHrid
 * @param {{equipment?: Map, talismans?: Array}|null} context
 * @param {Object} itemDetailMap
 * @returns {number} Effective concentration as a decimal
 */
export function getDrinkEffectConcentration(actionTypeHrid, context, itemDetailMap) {
    const concentration = getDrinkConcentration(context?.equipment, itemDetailMap);
    const { invigoration } = getSkillingTalismanEffects(actionTypeHrid, context, itemDetailMap);
    return (1 + concentration) * (1 + invigoration) - 1;
}
