import { describe, expect, test, vi } from 'vitest';
import { findProductionRecipe, getGatheringSources } from './action-output-index.js';

describe('static action output index', () => {
    test('keeps the first matching output and the first primary recipe separately', () => {
        const secondary = { itemHrid: 'A', count: 2 };
        const primary = { itemHrid: 'A', count: 5 };
        const actions = {
            first: { outputItems: [{ itemHrid: 'B' }, secondary, { itemHrid: 'A', count: 3 }] },
            second: { outputItems: [primary] },
            third: { outputItems: [{ itemHrid: 'A', count: 4 }] },
        };
        expect(findProductionRecipe(actions, 'A')).toEqual({
            actionHrid: 'first',
            action: actions.first,
            output: secondary,
        });
        expect(findProductionRecipe(actions, 'A', true)).toEqual({
            actionHrid: 'second',
            action: actions.second,
            output: primary,
        });
        expect(findProductionRecipe(actions, 'missing')).toBeNull();
    });

    test('preserves source order and normal drop precedence, including rare drops at 100%', () => {
        const guaranteed = { itemHrid: 'A', dropRate: 1 };
        const partial = { itemHrid: 'A', dropRate: 0.1 };
        const actions = {
            unrelated: { type: '/action_types/crafting', dropTable: [guaranteed] },
            first: { type: '/action_types/foraging', dropTable: [partial, guaranteed], rareDropTable: [guaranteed] },
            second: { type: '/action_types/milking', rareDropTable: [guaranteed] },
            third: { type: '/action_types/woodcutting', dropTable: [guaranteed] },
        };
        expect(getGatheringSources(actions, 'A')).toEqual([
            { actionHrid: 'first', action: actions.first, drop: partial, isSolo: false },
            { actionHrid: 'second', action: actions.second, drop: guaranteed, isSolo: false },
            { actionHrid: 'third', action: actions.third, drop: guaranteed, isSolo: true },
        ]);
        expect(getGatheringSources(actions, 'B')).toEqual([]);
    });

    test('shares scans across consumers and follows replacement client data', () => {
        const ownKeys = vi.fn(Reflect.ownKeys);
        const source = new Proxy({ test: { outputItems: [{ itemHrid: 'A' }] } }, { ownKeys });
        expect(findProductionRecipe(null, 'A')).toBeNull();
        expect(getGatheringSources(undefined, 'A')).toEqual([]);
        expect(findProductionRecipe(source, 'A')).toBeTruthy();
        expect(getGatheringSources(source, 'A')).toEqual([]);
        expect(findProductionRecipe(source, 'missing', true)).toBeNull();
        expect(ownKeys).toHaveBeenCalledTimes(1);
        const replacement = { new: { outputItems: [{ itemHrid: 'B' }] } };
        expect(findProductionRecipe(replacement, 'A')).toBeNull();
        expect(findProductionRecipe(replacement, 'B')?.actionHrid).toBe('new');
    });
});
