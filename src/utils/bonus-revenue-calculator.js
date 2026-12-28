/**
 * Bonus Revenue Calculator Utility
 * Calculates revenue from essence and rare find drops
 * Shared by both gathering and production profit calculators
 */

import { getItemPriceOutlierInfo } from './market-data.js';
import { getItemName } from './game-i18n.js';
import expectedValueCalculator from '../features/market/expected-value-calculator.js';
import dataManager from '../core/data-manager.js';
import { parseEssenceFindBonus, parseRareFindBonus, parseRareFindBreakdown } from './equipment-parser.js';
import { calculateHouseRareFind } from './house-efficiency.js';

/**
 * Calculate bonus revenue from essence and rare find drops
 * @param {Object} actionDetails - Action details from game data
 * @param {number} actionsPerHour - Base actions per hour (efficiency not applied)
 * @param {Map} characterEquipment - Equipment map
 * @param {Object} itemDetailMap - Item details map
 * @param {{hrid: string, level: number}|null} [houseRoomLevelOverride=null] - Hypothetical level
 *   for one specific house room (Skilling Optimizer house-room upgrade candidate scoring) -
 *   never mutates real dataManager state.
 * @returns {Object} Bonus revenue data with essence and rare find drops
 */
export function calculateBonusRevenue(
    actionDetails,
    actionsPerHour,
    characterEquipment,
    itemDetailMap,
    houseRoomLevelOverride = null
) {
    const essenceFindBonus = parseEssenceFindBonus(characterEquipment, itemDetailMap);

    const equipmentRareFindBonus = parseRareFindBonus(characterEquipment, actionDetails.type, itemDetailMap);
    const houseRareFindBonus = calculateHouseRareFind(houseRoomLevelOverride);
    const achievementRareFindBonus =
        dataManager.getAchievementBuffFlatBoost(actionDetails.type, '/buff_types/rare_find') * 100;
    const personalRareFindBonus =
        dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/rare_find') * 100;

    const guildBuffs = dataManager.characterData?.guildActionTypeBuffsMap?.[actionDetails.type] || [];
    const guildRareFindBonus =
        guildBuffs.reduce(
            (sum, b) => (b.typeHrid === '/buff_types/rare_find' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum),
            0
        ) * 100;
    const guildEssenceFindBonus =
        guildBuffs.reduce(
            (sum, b) =>
                b.typeHrid === '/buff_types/essence_find' ? sum + (b.flatBoost || 0) + (b.ratioBoost || 0) : sum,
            0
        ) * 100;

    const totalEssenceFindBonus = essenceFindBonus + guildEssenceFindBonus;
    const rareFindBonus =
        equipmentRareFindBonus +
        houseRareFindBonus +
        achievementRareFindBonus +
        personalRareFindBonus +
        guildRareFindBonus;
    const equipmentRareFindItems = parseRareFindBreakdown(characterEquipment, actionDetails.type, itemDetailMap);
    const rareFindBreakdown = {
        equipment: equipmentRareFindBonus,
        equipmentItems: equipmentRareFindItems,
        house: houseRareFindBonus,
        achievement: achievementRareFindBonus,
        personal: personalRareFindBonus,
        guild: guildRareFindBonus,
    };

    const bonusDrops = [];
    let totalBonusRevenue = 0;
    let hasMissingPrices = false;

    function addDrops(table, type, bonus) {
        if (!table?.length) return;
        for (const drop of table) {
            const itemDetails = itemDetailMap[drop.itemHrid];
            if (!itemDetails) continue;

            const avgCount = (drop.minCount + drop.maxCount) / 2;

            const finalDropRate = drop.dropRate * (1 + bonus / 100);

            const dropsPerHour = actionsPerHour * finalDropRate * avgCount;

            // Get price: Check if openable container (use EV), otherwise market price
            let itemPrice = 0;
            let isMissingPrice = false;
            let isOutlier = false;
            if (itemDetails.isOpenable) {
                // Use expected value for openable containers (with on-demand fallback)
                itemPrice =
                    expectedValueCalculator.getCachedValue(drop.itemHrid) ||
                    expectedValueCalculator.calculateSingleContainer(drop.itemHrid) ||
                    0;
                if (itemPrice === 0) {
                    console.warn(`[BonusRevenue] EV lookup returned 0 for openable container: ${drop.itemHrid}`);
                    isMissingPrice = true;
                }
            } else {
                const priceInfo = getItemPriceOutlierInfo(drop.itemHrid, { mode: 'bid' });
                itemPrice = priceInfo.value ?? 0; // Use bid price (instant sell)
                isMissingPrice = priceInfo.value === null || priceInfo.value === undefined;
                isOutlier = isMissingPrice ? false : priceInfo.isOutlier;
            }

            const revenuePerHour = dropsPerHour * itemPrice;
            const dropsPerAction = actionsPerHour > 0 ? dropsPerHour / actionsPerHour : 0;
            const revenuePerAction = actionsPerHour > 0 ? revenuePerHour / actionsPerHour : 0;

            bonusDrops.push({
                itemHrid: drop.itemHrid,
                itemName: getItemName(drop.itemHrid, itemDetails.name),
                dropRate: finalDropRate,
                dropsPerHour,
                dropsPerAction,
                priceEach: itemPrice,
                revenuePerHour,
                revenuePerAction,
                type,
                missingPrice: isMissingPrice,
                isOutlier,
            });

            totalBonusRevenue += revenuePerHour;
            if (isMissingPrice) {
                hasMissingPrices = true;
            }
        }
    }

    addDrops(actionDetails.essenceDropTable, 'essence', totalEssenceFindBonus);
    addDrops(actionDetails.rareDropTable, 'rare_find', rareFindBonus);

    return {
        essenceFindBonus: totalEssenceFindBonus, // Essence Find % from equipment + guild
        rareFindBonus,
        rareFindBreakdown,
        bonusDrops,
        totalBonusRevenue, // Total revenue/hour from all bonus drops
        hasMissingPrices,
    };
}
