/* @vitest-environment jsdom */
import { expect, test } from 'vitest';
import { addColumn } from './table-columns.js';

test('default number and blank cells sort by the live column after another insertion', () => {
    const table = document.createElement('table');
    table.innerHTML = '<thead><tr><th>Item</th></tr></thead><tbody></tbody>';
    const rows = table.tBodies[0];
    for (const name of ['sticky', 'small', 'large', 'infinite', 'blank']) {
        rows.insertRow().insertCell().textContent = name;
    }
    addColumn(table, 'cost', { name: 'Cost', data: [100, 2.3, 10, Infinity], makeSortable: true, skipFirst: true });
    const cost = table.querySelector('th.cost');
    expect(rows.rows[1].cells[1].textContent).toBe('2');
    expect(rows.rows[4].cells[1].textContent).toBe('');
    addColumn(table, 'rank', { name: 'Rank', data: [1, 2, 3, 4, 5], insertAfter: 0 });
    const order = () => Array.from(rows.rows, (row) => row.cells[0].textContent);
    cost.click();
    expect(order()).toEqual(['sticky', 'large', 'small', 'blank', 'infinite']);
    cost.click();
    expect(order()).toEqual(['sticky', 'blank', 'small', 'large', 'infinite']);
});
