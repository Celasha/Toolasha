/**
 * House Upgrade Cost Calculator
 * Calculates material and coin costs for house room upgrades
 */

import dataManager from '../../core/data-manager.js';
import marketAPI from '../../api/marketplace.js';
import { getItemPriceOutlierInfo } from '../../utils/market-data.js';
import { getItemName as getLocalizedItemName, getHouseRoomName } from '../../utils/game-i18n.js';

class HouseCostCalculator {
    constructor() {
        this.isInitialized = false;
    }

    /**
     * Initialize the calculator
     */
    async initialize() {
        if (this.isInitialized) return;

        // Ensure market data is loaded (check in-memory first to avoid storage reads)
        if (!marketAPI.isLoaded()) {
            await marketAPI.fetch();
        }

        this.isInitialized = true;
    }

    /**
     * Calculate cost for a single level upgrade
     * @param {string} houseRoomHrid - House room HRID
     * @param {number} targetLevel - Target level (1-8)
     * @param {Map} [prices] - Quotes shared only within one cumulative cost calculation
     * @returns {Object} Cost breakdown
     */
    calculateLevelCost(houseRoomHrid, targetLevel, prices = new Map()) {
        const initData = dataManager.getInitClientData();
        if (!initData || !initData.houseRoomDetailMap) {
            throw new Error('Game data not loaded');
        }

        const roomData = initData.houseRoomDetailMap[houseRoomHrid];
        if (!roomData) {
            throw new Error(`House room not found: ${houseRoomHrid}`);
        }

        const upgradeCosts = roomData.upgradeCostsMap[targetLevel];
        if (!upgradeCosts) {
            throw new Error(`No upgrade costs for level ${targetLevel}`);
        }

        let totalCoins = 0;
        const materials = [];

        for (const item of upgradeCosts) {
            if (item.itemHrid === '/items/coin') {
                totalCoins = item.count;
            } else {
                if (!prices.has(item.itemHrid)) {
                    prices.set(item.itemHrid, this.getItemMarketPrice(item.itemHrid));
                }
                const { price: marketPrice, isOutlier } = prices.get(item.itemHrid);
                materials.push({
                    itemHrid: item.itemHrid,
                    count: item.count,
                    marketPrice: marketPrice,
                    totalValue: marketPrice * item.count,
                    isOutlier,
                });
            }
        }

        return { coins: totalCoins, materials };
    }

    /**
     * Calculate cumulative cost from current level to target level
     * @param {string} houseRoomHrid - House room HRID
     * @param {number} currentLevel - Current level
     * @param {number} targetLevel - Target level (currentLevel+1 to 8)
     * @returns {Promise<Object>} Aggregated costs
     */
    async calculateCumulativeCost(houseRoomHrid, currentLevel, targetLevel) {
        if (targetLevel <= currentLevel) {
            throw new Error('Target level must be greater than current level');
        }

        if (targetLevel > 8) {
            throw new Error('Maximum house level is 8');
        }

        let totalCoins = 0;
        const materialMap = new Map(); // itemHrid -> {itemHrid, count, marketPrice, totalValue}

        // Reuse a material's quote across levels, never across refreshes.
        const prices = new Map();
        for (let level = currentLevel + 1; level <= targetLevel; level++) {
            const levelCost = this.calculateLevelCost(houseRoomHrid, level, prices);

            totalCoins += levelCost.coins;

            for (const material of levelCost.materials) {
                if (materialMap.has(material.itemHrid)) {
                    const existing = materialMap.get(material.itemHrid);
                    existing.count += material.count;
                    existing.totalValue += material.totalValue;
                } else {
                    materialMap.set(material.itemHrid, { ...material });
                }
            }
        }

        const materials = Array.from(materialMap.values());
        const totalMaterialValue = materials.reduce((sum, m) => sum + m.totalValue, 0);
        const totalIsOutlier = materials.some((m) => m.isOutlier);

        return {
            fromLevel: currentLevel,
            toLevel: targetLevel,
            coins: totalCoins,
            materials: materials,
            totalValue: totalCoins + totalMaterialValue,
            totalIsOutlier,
        };
    }

    /**
     * Get market price for an item (uses 'ask' price for buying materials)
     * @param {string} itemHrid - Item HRID
     * @returns {{price: number, isOutlier: boolean}} Market price and outlier flag
     */
    getItemMarketPrice(itemHrid) {
        const { value: price, isOutlier } = getItemPriceOutlierInfo(itemHrid, { mode: 'ask' });

        if (price === null || price === 0) {
            const initData = dataManager.getInitClientData();
            const itemData = initData?.itemDetailMap?.[itemHrid];
            return { price: itemData?.sellPrice || 0, isOutlier: false };
        }

        return { price, isOutlier };
    }

    /**
     * Get item name from game data
     * @param {string} itemHrid - Item HRID
     * @returns {string} Item name
     */
    getItemName(itemHrid) {
        const initData = dataManager.getInitClientData();
        const itemData = initData?.itemDetailMap?.[itemHrid];
        const fallback = itemData?.name || (itemHrid === '/items/coin' ? 'Gold' : 'Unknown Item');
        return getLocalizedItemName(itemHrid, fallback);
    }

    /**
     * Get house room name from game data
     * @param {string} houseRoomHrid - House room HRID
     * @returns {string} Room name
     */
    getRoomName(houseRoomHrid) {
        const initData = dataManager.getInitClientData();
        const roomData = initData?.houseRoomDetailMap?.[houseRoomHrid];
        return getHouseRoomName(houseRoomHrid, roomData?.name || 'Unknown Room');
    }
}

const houseCostCalculator = new HouseCostCalculator();

export default houseCostCalculator;
