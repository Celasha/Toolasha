// @vitest-environment jsdom

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import dataManager from '../../core/data-manager.js';
import { OutputTotals } from './output-totals.js';

describe('OutputTotals panel lifecycle', () => {
    test('releases cleanup closures for detached inputs', () => {
        const feature = new OutputTotals();
        const connectedInput = document.createElement('input');
        const detachedInput = document.createElement('input');
        const connectedCleanup = vi.fn();
        const detachedCleanup = vi.fn();
        document.body.appendChild(connectedInput);

        feature.observedInputs.set(connectedInput, connectedCleanup);
        feature.observedInputs.set(detachedInput, detachedCleanup);
        feature.pruneDisconnectedInputs();

        expect(feature.observedInputs.has(connectedInput)).toBe(true);
        expect(feature.observedInputs.has(detachedInput)).toBe(false);
        expect(connectedCleanup).not.toHaveBeenCalled();
        expect(detachedCleanup).toHaveBeenCalledTimes(1);
    });
});

describe('OutputTotals rare drops', () => {
    const items = ['/items/holy_milk', '/items/eternal_milk', '/items/milking_essence', '/items/butter_of_proficiency'];

    beforeAll(() => {
        Object.defineProperty(HTMLElement.prototype, 'innerText', {
            configurable: true,
            get() {
                return this.textContent;
            },
            set(value) {
                this.textContent = value;
            },
        });
    });

    afterAll(() => {
        delete HTMLElement.prototype.innerText;
    });

    const row = (count, hrid, chance = '') =>
        `<div class="SkillActionDetail_drop__x"><div>${count}</div>` +
        `<div><svg><use href="/static/media/items_sprite.abc.svg#${hrid.split('/').pop()}"></use></svg></div>` +
        `<div>${chance}</div></div>`;

    function buildPanel() {
        document.body.innerHTML = `
            <div class="SkillActionDetail_skillActionDetail__x">
                <div class="SkillActionDetail_dropTable__x">${row('1.5', '/items/holy_milk')}${row('1.5', '/items/eternal_milk', '~10%')}</div>
                <div class="SkillActionDetail_dropTable__x">${row('1', '/items/milking_essence', '~26.5%')}</div>
                <div class="SkillActionDetail_dropTable__x">${row('1', '/items/eternal_milk', '~5.845%')}${row('1', '/items/butter_of_proficiency', '~0.0047%')}</div>
                <input value="100" />
            </div>`;
        return document.querySelector('[class*="SkillActionDetail_skillActionDetail"]');
    }

    beforeEach(() => {
        vi.spyOn(dataManager, 'getInitClientData').mockReturnValue({
            itemDetailMap: Object.fromEntries(
                items.map((hrid) => [
                    hrid,
                    { categoryHrid: hrid.includes('essence') ? '/item_categories/resource' : '/item_categories/x' },
                ])
            ),
        });
        vi.spyOn(dataManager, 'getItemDetails').mockImplementation((hrid) => ({
            categoryHrid: hrid.includes('essence') ? '/item_categories/resource' : '/item_categories/x',
        }));
        vi.spyOn(dataManager, 'getActionDetails').mockReturnValue({
            rareDropTable: [
                { itemHrid: '/items/eternal_milk', dropRate: 0.05 },
                { itemHrid: '/items/butter_of_proficiency', dropRate: 0.00004 },
            ],
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    test('shows totals for a rare table whose first chance is above 5%', () => {
        const panel = buildPanel();
        const feature = new OutputTotals();
        vi.spyOn(feature, 'getActionHridFromPanel').mockReturnValue('/actions/milking/eternal_holy_cow');
        feature.updateOutputTotals(panel, panel.querySelector('input'));

        const rareTable = panel.querySelectorAll('[class*="SkillActionDetail_dropTable"]')[2];
        const totals = [...rareTable.querySelectorAll('.mwi-output-total')].map((el) => el.textContent);
        expect(totals).toEqual([
            (5.845).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
            '0.0',
        ]);
    });

    test('adds the rare total to the same item in the outputs', () => {
        const panel = buildPanel();
        const feature = new OutputTotals();
        vi.spyOn(feature, 'getActionHridFromPanel').mockReturnValue('/actions/milking/eternal_holy_cow');
        feature.updateOutputTotals(panel, panel.querySelector('input'));

        const outputs = panel.querySelectorAll('[class*="SkillActionDetail_dropTable"]')[0];
        const totals = [...outputs.querySelectorAll('.mwi-output-total')].map((el) => el.textContent);
        // 1.5 x 100 x 10% = 15.0 from the output, 1 x 100 x 5.845% = 5.8 (5.845) from the rare
        expect(totals).toEqual(['150.0', '15.0 + 5.8 (20.8)']);
    });
});
