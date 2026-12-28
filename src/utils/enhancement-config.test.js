import { expect, test, vi } from 'vitest';
import { getDetectedGearSettings, getEnhancingParams } from './enhancement-config.js';

const equipment = new Map([
    ['tool', { itemHrid: '/items/azure_enhancer', enhancementLevel: 2 }],
    ['hands', { itemHrid: '/items/enchanted_gloves' }],
    ['back', { itemHrid: '/items/chance_cape_refined' }],
    ['pouch', { itemHrid: '/items/guzzling_pouch' }],
    ['charm', { itemHrid: '/items/basic_enhancing_charm' }],
    ['other', { itemHrid: '/items/unrelated' }],
]);
const settings = {};

vi.mock('../core/config.js', () => ({
    default: { getSettingValue: (key, fallback) => settings[key] ?? fallback },
}));
vi.mock('../core/data-manager.js', () => ({
    default: {
        getEquipment: () => equipment,
        getSkills: () => [{ skillHrid: '/skills/enhancing', level: 20 }],
        getActionDrinkSlots: () => [{ itemHrid: '/items/super_enhancing_tea' }],
        getHouseRoomLevel: () => 0,
        getCommunityBuffLevel: () => 0,
        getAchievementBuffRatioBoost: () => 0,
        getAchievementBuffFlatBoost: () => 0,
        getHouseRooms: () => new Map(),
        getInitClientData: () => ({
            itemDetailMap: Object.fromEntries(
                Array.from(equipment.values(), ({ itemHrid }) => [
                    itemHrid,
                    {
                        equipmentDetail: {
                            noncombatStats: {
                                enhancingSuccess: 0.01,
                                enhancingSpeed: 0.02,
                                skillingRareFind: 0.03,
                                drinkConcentration: 0.1,
                            },
                        },
                    },
                ])
            ),
        }),
    },
}));

test('detected gear round-trips through manual settings with slot-specific effects', () => {
    Object.assign(settings, getDetectedGearSettings());
    expect(settings.enhanceSim_gear_enhancer).toEqual({ enabled: true, tier: 'azure', level: 2 });
    expect(settings.enhanceSim_gear_gloves).toEqual({ enabled: true, level: 0 });
    expect(settings.enhanceSim_gear_cape.tier).toBe('refined');
    expect(settings.enhanceSim_gear_charm.tier).toBe('basic');
    expect(settings.enhanceSim_gear_top.enabled).toBe(false);

    const params = getEnhancingParams();
    expect(params.slotBreakdown.map(({ name }) => name)).toEqual(['Enhancer', 'Gloves', 'Cape', 'Charm']);
    expect(params.equipmentSuccessBonus).toBeCloseTo(1.042);
    expect(params.equipmentSpeedBonus).toBeCloseTo(6.084);
    expect(params.rareFindBonus).toBeCloseTo(3.126);
    expect(params.enhancingLevel).toBeCloseTo(26.6);
    expect(params.teaSpeedBonus).toBeCloseTo(4.4);
});
