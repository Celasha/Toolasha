/**
 * Static client data is replaced as a unit on a new init_client_data payload.
 * Share its reverse lookups across features without retaining obsolete maps.
 * Prices, equipment, buffs and localized names are resolved by each caller.
 */
const indexes = new WeakMap();
const gatheringTypes = new Set(['/action_types/foraging', '/action_types/woodcutting', '/action_types/milking']);

function getIndex(actions) {
    if (!actions || typeof actions !== 'object') return null;
    const existing = indexes.get(actions);
    if (existing) return existing;

    const all = new Map();
    const primary = new Map();
    const gathering = new Map();
    for (const [actionHrid, action] of Object.entries(actions)) {
        if (!action) continue;
        // Preserve the insertion order and first matching slot of the original
        // scans. A secondary output can precede another recipe's primary output.
        const outputs = action.outputItems;
        for (let slot = 0; slot < (outputs?.length ?? 0); slot++) {
            const output = outputs[slot];
            if (!output?.itemHrid) continue;
            const recipe = { actionHrid, action, output };
            if (!all.has(output.itemHrid)) all.set(output.itemHrid, recipe);
            if (slot === 0 && !primary.has(output.itemHrid)) primary.set(output.itemHrid, recipe);
        }

        if (!gatheringTypes.has(action.type)) continue;
        const seen = new Set();
        for (const table of [action.dropTable, action.rareDropTable]) {
            if (!Array.isArray(table)) continue;
            for (const drop of table) {
                if (!drop?.itemHrid || seen.has(drop.itemHrid)) continue;
                seen.add(drop.itemHrid);
                let sources = gathering.get(drop.itemHrid);
                if (!sources) {
                    sources = [];
                    gathering.set(drop.itemHrid, sources);
                }
                sources.push({ actionHrid, action, drop, isSolo: table === action.dropTable && drop.dropRate === 1 });
            }
        }
    }
    const index = { all, primary, gathering };
    if (all.size || gathering.size) indexes.set(actions, index);
    return index;
}

/**
 * Get the first production recipe in client order, or null for an unknown item.
 * @param {Object} actions - Current client actionDetailMap
 * @param {string} itemHrid - Output item
 * @param {boolean} [primaryOnly=false] - Restrict matches to the first output slot
 * @returns {{actionHrid: string, action: Object, output: Object}|null} Read-only source references
 */
export function findProductionRecipe(actions, itemHrid, primaryOnly = false) {
    const index = getIndex(actions);
    return (primaryOnly ? index?.primary : index?.all)?.get(itemHrid) ?? null;
}

/**
 * Find all gathering actions yielding an item, with normal drops taking precedence over rare ones.
 * @param {Object} actions - Current client actionDetailMap
 * @param {string} itemHrid - Dropped item
 * @returns {ReadonlyArray<{actionHrid: string, action: Object, drop: Object, isSolo: boolean}>} Read-only source references
 */
export function getGatheringSources(actions, itemHrid) {
    return getIndex(actions)?.gathering.get(itemHrid) ?? [];
}
