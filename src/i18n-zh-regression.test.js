/* @vitest-environment jsdom */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import config from './core/config.js';
import dataManager from './core/data-manager.js';
import domObserver from './core/dom-observer.js';
import { t } from './core/i18n.js';
import storage from './core/storage.js';
import tea from './features/actions/tea-recommendation.js';
import protection from './features/alchemy/alchemy-action-protection.js';
import { AlchemyHistoryViewer } from './features/alchemy/alchemy-history-viewer.js';
import alchemy from './features/alchemy/alchemy-profit.js';
import profitDisplay from './features/alchemy/alchemy-profit-display.js';
import labyrinth from './features/combat/labyrinth-clear-rate.js';
import guild from './features/guild/guild-credit-value.js';
import house from './features/house/house-panel-observer.js';
import CustomTabsUI from './features/inventory/custom-tabs/custom-tabs-ui.js';
import profit from './features/market/alchemy-profit-calculator.js';
import autoFill from './features/market/auto-fill-price.js';
import ages from './features/market/estimated-listing-age.js';
import listings from './features/market/listing-price-display.js';
import icons from './features/tasks/task-icons.js';

vi.mock('./utils/market-data.js', () => ({ getItemPriceOutlierInfo: () => ({ value: 10, isOutlier: false }) }));

// Use the real game-i18n bridge and distinct keys. An English fallback must fail on the Chinese DOM.
const translations = {
    'alchemyPanel.consumables': '消耗品',
    'actionCategoryNames./action_categories/forest': '森林',
    'actionNames./actions/alchemy/transmute': '转化',
    'skillNames./skills/alchemy': '炼金',
    'itemNames./items/red_guild_credit': '红色公会积分',
    'randomTask.defeat': '击败 - {{monster}}',
    'houseRoomNames./house_rooms/library': '图书馆',
    'labyrinthPanel.edit': '编辑',
    'labyrinthPanel.save': '保存',
    'marketplacePanel.expired': '已过期',
    'marketplacePanel.sell': '出售',
    'marketplacePanel.buy': '购买',
    'marketplacePanel.price': '价格',
    'marketplacePanel.priceBestBuyOffer': '价格（最佳买价：<bestPrice/>）',
    'marketplacePanel.priceBestSellOffer': '价格（最佳卖价：<bestPrice/>）',
    'characterManagement.inventory': '库存',
};

beforeEach(() => {
    window.localStorage.setItem('i18nextLng', 'zh');
    document.body.id = 'root';
    const i18n = { t: (key) => translations[key] ?? key };
    document.body._reactRootContainer = { current: { memoizedProps: { i18n } } };
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    window.localStorage.removeItem('i18nextLng');
    delete document.body._reactRootContainer;
    document.body.removeAttribute('id');
    document.body.replaceChildren();
});

test('localizes named players and the dungeon completion count', () => {
    expect(t('combatStatsUi.showPlayerTooltip', { name: 'Joe' })).toBe('重新显示 Joe');
    const runway = t('dungeonTrackerUi.keysRunwayTooltip', { count: 5 });
    expect(runway).toContain('最近 5 次');
    expect(runway).toContain('不再获得新钥匙');
    window.localStorage.setItem('i18nextLng', 'en');
    expect(t('combatStatsUi.showPlayerTooltip', { name: 'Joe' })).toBe('Show Joe again');
});

test('tea recommendations attach only to consumables labels', () => {
    const label = document.createElement('div');
    label.textContent = '库存';
    tea.checkAndInjectButtons(label);
    expect(label.querySelector('button')).toBeNull();
    label.textContent = '消耗品';
    tea.checkAndInjectButtons(label);
    expect(label.querySelectorAll('button')).toHaveLength(3);
});

function alchemyTab() {
    document.body.insertAdjacentHTML(
        'beforeend',
        `
        <div class="AlchemyPanel_tabsComponentContainer" role="tablist">
            <button role="tab" aria-selected="true">转化</button>
        </div>`
    );
    return document.querySelector('button');
}

test('tea recommendations distinguish a location from an action and use the selected alchemy tab', async () => {
    vi.spyOn(dataManager, 'getInitClientData').mockReturnValue({
        actionCategoryDetailMap: { '/action_categories/forest': { name: 'Forest' } },
    });
    vi.spyOn(alchemy, 'extractRequirements').mockResolvedValue([{ itemHrid: '/items/gem' }]);
    const display = vi.spyOn(tea, 'showBothRecommendation').mockImplementation(() => {});
    const tab = alchemyTab();
    document.body.insertAdjacentHTML(
        'beforeend',
        '<div class="GatheringProductionSkillPanel_"><button role="tab" aria-selected="true">森林</button></div>'
    );
    await tea.showRecommendation('both', tab);
    expect(display).toHaveBeenCalledWith(
        tab,
        '炼金',
        '森林',
        expect.objectContaining({ actionType: 'transmute' }),
        'alchemy'
    );
    document.querySelector('[class^="Gathering"] button').textContent = '当前动作';
    await tea.showRecommendation('both', tab);
    expect(display.mock.lastCall[2]).toBeNull();
});

test('localized combat tasks are distinct from skilling tasks', () => {
    const card = document.createElement('div');
    card.innerHTML = '<span class="RandomTask_name">击败 - 熊</span>';
    expect(icons.parseTaskCard(card)).toMatchObject({ isCombatTask: true, taskName: '熊' });
    card.firstChild.textContent = '伐木 - 木材';
    expect(icons.parseTaskCard(card).isCombatTask).toBe(false);
});

test('alchemy history clones only a tab enabled for history', () => {
    vi.spyOn(domObserver, 'register').mockReturnValue(() => {});
    alchemyTab();
    const history = new AlchemyHistoryViewer();
    history.enabledTypes = ['coinify'];
    history.addAlchemyTab();
    expect(document.querySelector('[data-mwi-alchemy-history-tab]')).toBeNull();
    history.enabledTypes = ['transmute'];
    history.addAlchemyTab();
    expect(document.querySelector('[data-mwi-alchemy-history-tab]').textContent).toBe(
        t('alchemyHistoryViewer.unifiedModalTitle')
    );
});

test('only the matching side is expired for a Chinese sell listing', async () => {
    const state = Object.create(ages);
    state.knownListings = [false, true].map((isSell) => ({ isSell, price: 11, orderQuantity: 1, filledQuantity: 0 }));
    state.saveHistoricalData = vi.fn();
    document.body.innerHTML =
        '<table><tbody><tr><td>已过期</td><td>出售</td><td><div>0 / 1</div></td><td>11</td></tr></tbody></table>';
    await state.checkForExpiredListings(document.body);
    expect(state.knownListings.map((listing) => listing.status)).toEqual([undefined, 'expired']);
    expect(state.saveHistoricalData).toHaveBeenCalledOnce();
});

test('labyrinth opens Edit and offers the native Save without clicking it', () => {
    vi.useFakeTimers();
    const cell = document.createElement('div');
    cell.innerHTML = '<button>其他</button><button>编辑</button><button>保存</button>';
    const [, edit, save] = cell.children;
    edit.onclick = () => cell.insertAdjacentHTML('beforeend', '<input type="number">');
    save.onclick = vi.fn();
    const state = Object.create(labyrinth);
    state.getRoomsNeedingSkipUpdate = () => [
        { cell, roomHrid: '/skills/magic', isSkill: true, recommendedThreshold: 7 },
    ];
    state._swapSaveButtonIntoApplySkipSpot = vi.fn();
    state._updateApplyButtonState = vi.fn();
    state.applyNextRecommendedSkip();
    expect(cell.querySelector('input').value).toBe('7');
    expect(state._swapSaveButtonIntoApplySkipSpot).toHaveBeenCalledWith(save);
    expect(save.onclick).not.toHaveBeenCalled();
});

test('house modal resolves localized names only for known rooms', () => {
    vi.spyOn(dataManager, 'getInitClientData').mockReturnValue({
        houseRoomDetailMap: { '/house_rooms/library': { name: 'Library' } },
    });
    document.body.innerHTML = '<div class="HousePanel_header">图书馆</div>';
    expect(house.identifyRoomFromModal(document.body)).toBe('/house_rooms/library');
    document.body.firstChild.textContent = '库存';
    expect(house.identifyRoomFromModal(document.body)).toBeNull();
});

test('best-offer labels determine which marketplace side to adjust', () => {
    vi.useFakeTimers();
    const adjust = vi.spyOn(autoFill, 'adjustPrice').mockImplementation(() => {});
    for (const [label, buy, sell] of [
        ['最佳买价', true, false],
        ['最佳卖价', false, true],
        ['数量', false, false],
    ]) {
        const modal = document.createElement('div');
        modal.innerHTML = `价格（${label}：<span class="MarketplacePanel_bestPrice">12</span>）`;
        autoFill.handleOrderModal(modal);
        vi.advanceTimersByTime(50);
        if (buy || sell) expect(adjust).toHaveBeenLastCalledWith(modal, buy, sell);
    }
    expect(adjust).toHaveBeenCalledTimes(2);
});

test('My Listings recognizes localized order sides and sortable headers', () => {
    const table = document.createElement('table');
    table.innerHTML = '<thead><tr><th>价格</th><th>其他</th></tr></thead><tbody><tr><td></td><td></td></tr></tbody>';
    const row = table.querySelector('tbody tr');
    for (const [side, expected] of [
        ['出售', true],
        ['购买', false],
        ['其他', null],
    ]) {
        row.children[1].textContent = side;
        expect(listings.extractRowInfo(row).isSell).toBe(expected);
    }
    const sort = vi.spyOn(listings, '_handleHeaderClick').mockImplementation(() => {});
    listings.wireHeaderSorting(table);
    table.querySelectorAll('th').forEach((th) => th.click());
    expect(sort).toHaveBeenCalledExactlyOnceWith('price', table);
});

test('alchemy protection is visible on a translated native action tab', async () => {
    const tab = alchemyTab();
    document.body.insertAdjacentHTML(
        'beforeend',
        '<div class="SkillActionDetail_alchemyComponent"><div class="SkillActionDetail_primaryItemSelectorContainer"></div></div>'
    );
    vi.spyOn(config, 'getSetting').mockReturnValue(true);
    vi.spyOn(storage, 'getJSON').mockResolvedValue({});
    vi.spyOn(domObserver, 'onClass').mockReturnValue(() => {});
    try {
        await protection.initialize();
        const row = document.querySelector('.mwi-alchemy-icon-row');
        expect(row.style.display).toBe('flex');
        tab.setAttribute('aria-selected', 'false');
        await Promise.resolve();
        expect(row.style.display).toBe('none');
    } finally {
        protection.cleanup();
    }
});

test('exchange All resolves the localized guild credit name and fills a whole batch', () => {
    vi.spyOn(config, 'getSetting').mockImplementation((_key, fallback) => fallback);
    const observer = vi.spyOn(domObserver, 'onClass').mockReturnValue(() => {});
    vi.spyOn(dataManager, 'getInitClientData').mockReturnValue({
        itemDetailMap: {
            '/items/red_guild_credit': { name: 'Red Credit' },
            '/items/gem': {
                name: 'Gem',
                guildCreditConversions: [{ creditItemHrid: '/items/red_guild_credit', itemCount: 2, creditCount: 1 }],
            },
        },
    });
    vi.spyOn(dataManager, 'getInventory').mockReturnValue([
        { itemHrid: '/items/gem', itemLocationHrid: '/item_locations/inventory', count: 5 },
    ]);
    const modal = document.createElement('div');
    modal.innerHTML = `<div class="GuildPanel_header">红色公会积分</div>
        <div class="ItemSelector_itemContainer"><svg><use href="items_sprite.svg#gem"></use></svg></div>
        <div><div><input class="Input_input"></div></div><button>交换</button>`;
    try {
        guild.initialize();
        const render = observer.mock.calls.find(([name]) => name === 'GuildCreditValue')[2];
        render(modal);
        const all = modal.querySelector('.mwi-guild-exchange-all-btn');
        expect(all.textContent).toBe('全部');
        all.click();
        expect(modal.querySelector('input').value).toBe('4');
    } finally {
        guild.cleanup();
    }
});

test('custom tabs identify Inventory among multiple tab lists', () => {
    document.body.innerHTML =
        '<div role="tablist"><button role="tab">其他</button></div><div role="tablist"><button role="tab">库存</button></div>';
    vi.spyOn(config, 'getSetting').mockReturnValue(false);
    new CustomTabsUI()._tryInjectTabButton();
    expect(document.querySelector('.toolasha-inv-tab').previousElementSibling.textContent).toBe('库存');
});

test('alchemy profit uses the selected translated tab over the queued action', async () => {
    alchemyTab();
    vi.spyOn(alchemy, 'getCurrentActionHrid').mockReturnValue('/actions/alchemy/coinify');
    vi.spyOn(alchemy, 'extractDrops').mockResolvedValue([]);
    vi.spyOn(alchemy, 'extractRequirements').mockResolvedValue([{ itemHrid: '/items/gem' }]);
    const transmute = vi.spyOn(profit, 'calculateTransmuteProfit').mockReturnValue(null);
    vi.spyOn(profit, 'calculateAlchemyActionMetrics').mockReturnValue(null);
    await profitDisplay.updateDisplay(document.body);
    expect(transmute).toHaveBeenCalledWith('/items/gem', true);
});
