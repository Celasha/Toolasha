/**
 * Tests for Enhancement Multiplier System
 * Testing enhancement bonus calculations for equipment
 */

import { describe, test, expect } from 'vitest';
import { ENHANCEMENT_MULTIPLIERS, ENHANCEMENT_BONUSES, getEnhancementMultiplier } from './enhancement-multipliers.js';

describe('ENHANCEMENT_MULTIPLIERS constant', () => {
    test('has 5× multiplier for accessories', () => {
        expect(ENHANCEMENT_MULTIPLIERS['/equipment_types/neck']).toBe(5);
        expect(ENHANCEMENT_MULTIPLIERS['/equipment_types/ring']).toBe(5);
        expect(ENHANCEMENT_MULTIPLIERS['/equipment_types/earring']).toBe(5);
    });

    test('has 5× multiplier for back slot', () => {
        expect(ENHANCEMENT_MULTIPLIERS['/equipment_types/back']).toBe(5);
    });

    test('has 5× multiplier for trinket and charm', () => {
        expect(ENHANCEMENT_MULTIPLIERS['/equipment_types/trinket']).toBe(5);
        expect(ENHANCEMENT_MULTIPLIERS['/equipment_types/charm']).toBe(5);
    });

    test('returns undefined for non-5× slots (defaults to 1×)', () => {
        expect(ENHANCEMENT_MULTIPLIERS['/equipment_types/weapon']).toBeUndefined();
        expect(ENHANCEMENT_MULTIPLIERS['/equipment_types/armor']).toBeUndefined();
        expect(ENHANCEMENT_MULTIPLIERS['/equipment_types/pouch']).toBeUndefined();
    });
});

describe('ENHANCEMENT_BONUSES constant', () => {
    test('has correct bonus for level 1', () => {
        expect(ENHANCEMENT_BONUSES[1]).toBe(0.02);
    });

    test('has correct bonus for level 5', () => {
        expect(ENHANCEMENT_BONUSES[5]).toBe(0.12);
    });

    test('has correct bonus for level 10', () => {
        expect(ENHANCEMENT_BONUSES[10]).toBe(0.29);
    });

    test('has correct bonus for level 15', () => {
        expect(ENHANCEMENT_BONUSES[15]).toBe(0.57);
    });

    test('has correct bonus for level 20 (max)', () => {
        expect(ENHANCEMENT_BONUSES[20]).toBe(1.0);
    });

    test('has all levels from 1 to 20', () => {
        for (let level = 1; level <= 20; level++) {
            expect(ENHANCEMENT_BONUSES[level]).toBeGreaterThan(0);
        }
    });

    test('bonuses increase with level', () => {
        for (let level = 1; level < 20; level++) {
            expect(ENHANCEMENT_BONUSES[level + 1]).toBeGreaterThan(ENHANCEMENT_BONUSES[level]);
        }
    });
});

describe('getEnhancementMultiplier', () => {
    describe('with enhancement level 0', () => {
        test('returns 1 for any equipment type', () => {
            const itemDetails = {
                equipmentDetail: { type: '/equipment_types/neck' },
            };
            expect(getEnhancementMultiplier(itemDetails, 0)).toBe(1);
        });

        test('returns 1 even with missing item details', () => {
            expect(getEnhancementMultiplier(null, 0)).toBe(1);
            expect(getEnhancementMultiplier(undefined, 0)).toBe(1);
        });
    });

    test.each([
        ['neck', 10, 2.45],
        ['ring', 20, 6],
        ['earring', 5, 1.6],
        ['back', 15, 3.85],
        ['trinket', 1, 1.1],
        ['charm', 12, 2.92],
        ['weapon', 10, 1.29],
        ['armor', 20, 2],
        ['pouch', 5, 1.12],
    ])('%s at +%i has multiplier %f', (slot, level, expected) => {
        const itemDetails = { equipmentDetail: { type: '/equipment_types/' + slot } };
        expect(getEnhancementMultiplier(itemDetails, level)).toBeCloseTo(expected, 10);
    });

    describe('edge cases', () => {
        test('handles missing item details', () => {
            expect(getEnhancementMultiplier(null, 10)).toBe(1 + 0.29 * 1);
            expect(getEnhancementMultiplier(undefined, 10)).toBe(1.29);
        });

        test('handles missing equipment detail', () => {
            const itemDetails = {};
            expect(getEnhancementMultiplier(itemDetails, 10)).toBe(1.29);
        });

        test('handles missing equipment type', () => {
            const itemDetails = {
                equipmentDetail: {},
            };
            expect(getEnhancementMultiplier(itemDetails, 10)).toBe(1.29);
        });

        test('handles unknown equipment type (defaults to 1×)', () => {
            const itemDetails = {
                equipmentDetail: { type: '/equipment_types/unknown' },
            };
            expect(getEnhancementMultiplier(itemDetails, 10)).toBe(1.29);
        });

        test('handles enhancement level beyond 20 (uses 0 bonus)', () => {
            const itemDetails = {
                equipmentDetail: { type: '/equipment_types/neck' },
            };
            // Level 21 not in table → 0 bonus → 1.0 multiplier
            expect(getEnhancementMultiplier(itemDetails, 21)).toBe(1);
        });

        test('handles negative enhancement level (uses 0 bonus)', () => {
            const itemDetails = {
                equipmentDetail: { type: '/equipment_types/neck' },
            };
            expect(getEnhancementMultiplier(itemDetails, -1)).toBe(1);
        });
    });

    describe('comparison between slot types', () => {
        test.each([1, 10, 20])('accessory bonus is five times the weapon bonus at +%i', (level) => {
            const neck = {
                equipmentDetail: { type: '/equipment_types/neck' },
            };
            const weapon = {
                equipmentDetail: { type: '/equipment_types/weapon' },
            };

            const neckMultiplier = getEnhancementMultiplier(neck, level);
            const weaponMultiplier = getEnhancementMultiplier(weapon, level);
            expect((neckMultiplier - 1) / (weaponMultiplier - 1)).toBeCloseTo(5, 10);
        });
    });
});
