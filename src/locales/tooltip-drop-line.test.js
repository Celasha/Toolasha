import { describe, expect, test } from 'vitest';
import en from './en.js';
import zh from './zh/batch-d.js';
import { formatPercentage } from '../utils/formatters.js';

describe('expected value tooltip drop lines', () => {
    test.each([
        ['en', en],
        ['zh', zh],
    ])('%s shows one percent sign on priced and unpriced drops', (_name, locale) => {
        const params = { itemName: 'Sunstone', dropRate: formatPercentage(0.5, 2), avgCount: '4.00', value: '786K' };

        for (const key of ['dropWithPriceLine', 'dropNoPriceLine']) {
            const line = locale.tooltipPrices[key](params);
            expect(line).toContain('50.00%');
            expect(line).not.toContain('%%');
        }
    });
});
