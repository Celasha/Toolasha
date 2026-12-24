import { describe, expect, test } from 'vitest';

import { combineExperienceMultiplier } from './experience-multiplier.js';

describe('combineExperienceMultiplier', () => {
    test('multiplies Wisdom by Action Experience', () => {
        expect(combineExperienceMultiplier(20, 10)).toBeCloseTo(1.32);
    });

    test('is the Wisdom multiplier alone without Action Experience', () => {
        expect(combineExperienceMultiplier(20, 0)).toBeCloseTo(1.2);
    });
});
