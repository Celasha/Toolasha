import { expect, test } from 'vitest';
import { getAlchemyBaseXP } from './alchemy-xp.js';

test.each([
    ['coinify', 13],
    ['decompose', 18.2],
    ['transmute', 20.8],
    ['unknown', 0],
])('%s base XP at item level 3 before bonuses and rounding', (type, expected) => {
    expect(getAlchemyBaseXP(type, 3)).toBeCloseTo(expected);
});
