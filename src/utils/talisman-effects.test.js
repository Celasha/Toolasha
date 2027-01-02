import { describe, it, expect, vi } from 'vitest';

vi.mock('../core/data-manager.js', () => ({
    default: {
        getInitClientData: () => ({
            itemDetailMap: {
                '/items/talisman_belt': { equipmentDetail: { combatStats: { talismanSlots: 2 } } },
                '/items/cheese': { sellPrice: 10 },
            },
            talismanModifierDetailMap: {
                '/talisman_modifiers/epiphany': { gradeValues: [0.01, 0.02] },
                '/talisman_modifiers/invigoration': { gradeValues: [0.1, 0.2] },
                '/talisman_modifiers/conservation': { gradeValues: [0.05, 0.1] },
            },
        }),
    },
}));

const { getSkillingTalismanEffects, getDrinkEffectConcentration, getProsperityCoinsPerAction } =
    await import('./talisman-effects.js');

const belt = new Map([['/item_locations/belt', { itemHrid: '/items/talisman_belt' }]]);
const talisman = (slotIndex, name, grade) => ({
    slotIndex,
    modifiers: [{ hrid: `/talisman_modifiers/${name}`, grade }],
});

describe('getSkillingTalismanEffects', () => {
    it('takes the highest grade of a modifier worn twice, not the sum', () => {
        const context = { equipment: belt, talismans: [talisman(1, 'epiphany', 1), talisman(2, 'epiphany', 2)] };
        expect(getSkillingTalismanEffects('/action_types/foraging', context).epiphany).toBeCloseTo(0.02);
    });

    it('raises each modifier by the belt Talisman Power, enhancement included', () => {
        const items = {
            '/items/talisman_belt': {
                equipmentDetail: {
                    type: '/equipment_types/belt',
                    combatStats: { talismanSlots: 1, talismanPower: 0.1 },
                },
            },
        };
        const talismans = [talisman(1, 'epiphany', 2)];
        const plain = getSkillingTalismanEffects('/action_types/foraging', { equipment: belt, talismans }, items);
        expect(plain.epiphany).toBeCloseTo(0.022);

        const enhanced = new Map([
            ['/item_locations/belt', { itemHrid: '/items/talisman_belt', enhancementLevel: 10 }],
        ]);
        const result = getSkillingTalismanEffects('/action_types/foraging', { equipment: enhanced, talismans }, items);
        expect(result.epiphany).toBeCloseTo(0.02 * (1 + 0.1 * 1.29));
    });

    it('ignores slots the belt does not open, and everything without a belt', () => {
        const talismans = [talisman(3, 'epiphany', 2)];
        expect(getSkillingTalismanEffects('/action_types/foraging', { equipment: belt, talismans }).epiphany).toBe(0);
        const bare = { equipment: new Map(), talismans: [talisman(1, 'epiphany', 2)] };
        expect(getSkillingTalismanEffects('/action_types/foraging', bare).epiphany).toBe(0);
    });

    it('applies each effect only to its own action types', () => {
        const context = {
            equipment: belt,
            talismans: [talisman(1, 'invigoration', 2), talisman(2, 'conservation', 2)],
        };
        const brewing = getSkillingTalismanEffects('/action_types/brewing', context);
        expect(brewing.invigoration).toBeCloseTo(0.2);
        expect(brewing.conservation).toBe(0);
        const alchemy = getSkillingTalismanEffects('/action_types/alchemy', context);
        expect(alchemy.invigoration).toBe(0);
        expect(alchemy.conservation).toBeCloseTo(0.1);
    });

    it('scales drink effects by Invigoration', () => {
        const context = { equipment: belt, talismans: [talisman(1, 'invigoration', 2)] };
        const items = { '/items/talisman_belt': { equipmentDetail: { combatStats: { talismanSlots: 2 } } } };
        expect(getDrinkEffectConcentration('/action_types/cooking', context, items)).toBeCloseTo(0.2);
        expect(getDrinkEffectConcentration('/action_types/crafting', context, items)).toBe(0);
    });

    it('prices Prosperity coins at the vendor value of the outputs', () => {
        const action = { outputItems: [{ itemHrid: '/items/cheese', count: 2 }] };
        const items = { '/items/cheese': { sellPrice: 10 } };
        expect(getProsperityCoinsPerAction(0.5, action, items)).toBe(10);
    });
});
