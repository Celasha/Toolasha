// Run from the repository root with local userscript paths. See perf/README.md.
// Network requests from the page are intercepted. No live game or account is needed.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync('perf/harness.html', 'utf8');
const dependencies = [
    'mathjs/lib/browser/math.js',
    'chart.js/dist/chart.min.js',
    'chartjs-plugin-datalabels/dist/chartjs-plugin-datalabels.min.js',
];
const builds = process.argv.slice(2);
const trace = process.env.TRACE;
const historySize = Number(process.env.HISTORY || 500);
assert(Number.isInteger(historySize) && historySize > 0);
if (trace) assert.equal(builds.length, 1, 'Only trace one standalone build at a time');
const repeats = trace ? 1 : Number(process.env.REPEATS || 3);
const cases = (process.env.CASES || 'idle,paced,burst,subtree,items,tasks,format,dungeon,waves,open').split(',');
assert(builds.length > 0 && Number.isInteger(repeats) && repeats > 0, 'Pass at least one build and a positive REPEATS');
const metricsDelta = (before, after) =>
    Object.fromEntries(
        ['ThreadTime', 'TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration'].map((k) => [
            k,
            Math.round((after[k] - before[k]) * 100000) / 100,
        ])
    );

async function start(browser, build) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text().slice(0, 130));
    });
    await page.route('**/*', (r) =>
        r.request().url() === 'https://toolasha.invalid/'
            ? r.fulfill({ contentType: 'text/html', body: html })
            : r.abort()
    );
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    await page.goto('https://toolasha.invalid/');
    await page.evaluate(() => {
        installUserscriptApi();
        const market = { timestamp: Math.floor(Date.now() / 1000), marketData: {}, marketItemValues: {} };
        window.fetch = async (url) => {
            if (!String(url).includes('/game_data/market')) return new Response('', { status: 404 });
            return Response.json(market);
        };
        window.stock = Array.from({ length: 1500 }, (_, i) => ({
            hash: '1::inventory::/items/test_' + i + '::0',
            itemHrid: '/items/test_' + i,
            enhancementLevel: 0,
            itemLocationHrid: '/item_locations/inventory',
            count: 1,
        }));
        for (const x of stock) {
            market.marketData[x.itemHrid] = { 0: { a: 202, b: 200 } };
            market.marketItemValues[x.itemHrid] = { 0: 201 };
        }
        const data = {
            itemDetailMap: Object.fromEntries(
                stock.map((x, i) => [x.itemHrid, { hrid: x.itemHrid, name: 'Test ' + i, isTradable: true }])
            ),
            actionDetailMap: {},
            skillDetailMap: {},
            combatMonsterDetailMap: {},
        };
        window.localStorageUtil = { getInitClientData: () => data };
        window.socket = { url: 'toolasha-offline' };
        window.game = document.body.appendChild(document.createElement('div'));
        game.id = 'root';
        game.className = 'GamePage_gamePanel__test';
        const staticPanel = game.appendChild(document.createElement('aside'));
        staticPanel.innerHTML = '<div class="OtherPanel_content__test"><span class="price">15</span></div>'.repeat(
            2500
        );
        window.host = game.appendChild(document.createElement('main'));
    });
    for (const src of dependencies) await page.addScriptTag({ path: path.resolve('node_modules', src) });
    // The production loader lists the required Toolasha bundles in execution order.
    for (const [, file] of fs
        .readFileSync(build, 'utf8')
        .matchAll(/^\/\/ @require\s+\S+\/(toolasha-[\w-]+\.js)\s*$/gm)) {
        await page.addScriptTag({ path: path.resolve(path.dirname(build), 'libraries', file) });
    }
    if (trace) await page.coverage.startJSCoverage({ reportAnonymousScripts: true });
    await page.addScriptTag({ path: path.resolve(build) });
    await page.evaluate(() => {
        window.core = Toolasha.Core;
        const init = core.featureRegistry.initializeFeatures;
        const started = performance.now();
        core.featureRegistry.initializeFeatures = async (...args) => {
            const result = await init(...args);
            window.loginMs = performance.now() - started;
            window.ready = true;
            return result;
        };
        core.webSocketHook.dispatchMessage(
            JSON.stringify({
                type: 'init_character_data',
                character: { id: 1, name: 'Replay' },
                characterActions: [],
                characterItems: stock,
                characterSkills: [],
                characterQuests: [],
                characterAbilities: [],
                characterHouseRoomMap: {},
                actionTypeDrinkSlotsMap: {},
                characterLoadoutMap: {},
                myMarketListings: [],
            }),
            socket
        );
    });
    await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
    await page.waitForTimeout(2000);
    const setup = await page.evaluate(() => ({
        loginMs: window.loginMs,
        healthFailures: core.featureRegistry.checkFeatureHealth().map(({ key }) => key),
        slow: [...core.performanceMonitor.snapshots]
            .filter(([, v]) => v.duration > 50)
            .map(([k, v]) => [k, v.duration]),
        version: Toolasha.version,
        count: core.domObserver.handlers.length,
        other: core.domObserver.handlers.filter((h) => !h.classNames).map((h) => h.name),
        inventory: core.dataManager.characterItems.length,
    }));
    console.log(JSON.stringify({ build, browser: browser.version(), setup, errors: [...new Set(errors)] }));
    assert.deepEqual(errors, []);
    assert.equal(setup.inventory, 1500);
    errors.length = 0;
    const metrics = async () =>
        Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]));
    return { page, errors, metrics, build };
}
async function run({ page, errors, metrics, build }, scenario, round) {
    await page.bringToFront();
    await page.evaluate(
        async ({ scenario, fallback, historySize }) => {
            host.replaceChildren();
            window.dungeon = Toolasha.Combat.dungeonTrackerUI;
            if (!dungeon.isInitialized) await dungeon.initialize();
            if (!['open', 'waves', 'live', 'keys'].includes(scenario)) {
                dungeon.hide();
                document.querySelector('#mwi-dt-run-list')?.replaceChildren();
            }
            if (scenario === 'dungeon') {
                dungeon.state.isChartExpanded = false;
                dungeon.state.expandedGroups.clear();
                dungeon.state.isRunHistoryExpanded = false;
                dungeon.interactions.applyRunHistoryCollapsedState();
                dungeon.interactions.applyChartCollapsedState();
                const runs = Array.from({ length: historySize }, (_, i) => ({
                    dungeonName: 'Cave',
                    duration: 60000,
                    timestamp: new Date(Date.UTC(2026, 11, 1) - i * 3600000).toISOString(),
                    teamKey: 'Replay',
                    tier: 0,
                }));
                await Toolasha.Combat.dungeonTrackerStorage._writeRuns(runs);
                window.runWave = (wave, keys = 5) =>
                    dungeon.update({
                        dungeonName: 'Cave',
                        tier: 0,
                        keyCountsMap: { Replay: keys },
                        maxWaves: 50,
                        currentWave: wave,
                        totalElapsed: wave * 10000,
                    });
            }
            if (scenario === 'items') for (const item of core.dataManager.characterItems) item.count = 1;
            const tile =
                '<span class="BattlePanel_damage__test"><b class="BattlePanel_number__test">13</b><i class="BattlePanel_hit__test"></i></span>';
            const card =
                '<div class="RandomTask_randomTask__test"><div class="RandomTask_content__test"><div class="RandomTask_taskInfo__1uasf"><div class="RandomTask_name__test">Crafting - Test</div><div>0 / 10</div><div class="RandomTask_rewards__YZk7D"></div><div class="RandomTask_action__3eC6o"><button class="Button_success__6d6kU">Go</button></div></div></div></div>';
            window.tree = fallback ? {} : { memoizedProps: { i18n: { t: (key) => key } } };
            game._reactRootContainer = { current: tree };
            let cursor = tree;
            for (let i = 0; i < 100; i++) {
                cursor = cursor.sibling = {};
                let child = cursor;
                for (let j = 0; j < 79; j++) child = child.child = {};
            }
            window.tail = cursor;
            window.htmlInput =
                scenario === 'tasks'
                    ? '<div class="TasksPanel_taskList__test">' + card.repeat(30) + '</div>'
                    : scenario === 'subtree'
                      ? '<section>' + tile.repeat(1000) + '</section>'
                      : tile.repeat(50);
            window.messages = Array.from({ length: 150 }, (_, i) =>
                JSON.stringify({
                    type: 'items_updated',
                    endCharacterItems: stock.slice(-12).map((x) => ({ ...x, count: i + 2 })),
                })
            );
        },
        { scenario, fallback: !!process.env.FALLBACK, historySize }
    );
    await page.waitForTimeout(350);
    const before = await metrics();
    const result = await page.evaluate(async (scenario) => {
        let formatted = 0;
        const t0 = performance.now();
        const loops = {
            idle: 1,
            paced: 60,
            burst: 100,
            subtree: 8,
            items: 1,
            tasks: 1,
            format: 1,
            waves: 10,
            live: 49,
            keys: 10,
            dungeon: 1,
            open: 1,
        }[scenario];
        if (!loops) throw new Error('Unknown scenario ' + scenario);
        for (let i = 0; i < loops; i++) {
            if (scenario === 'idle') await new Promise((resolve) => setTimeout(resolve, 1350));
            else if (scenario === 'paced') {
                await new Promise((resolve) => requestAnimationFrame(resolve));
                host.innerHTML = htmlInput;
            } else if (scenario === 'items') for (const m of messages) core.webSocketHook.dispatchMessage(m, socket);
            else if (scenario === 'format') {
                const { formatWithSeparator, formatDateTime } = Toolasha.Utils.formatters;
                for (let j = 0; j < 1000; j++) {
                    formatted += formatWithSeparator(12345.67 + j, 2).length;
                    formatted += formatDateTime(new Date(1796112000000 + j * 60000)).length;
                }
            } else if (scenario === 'dungeon') {
                dungeon.show();
                await runWave(1);
            } else if (scenario === 'waves') await runWave(i + 2);
            else if (scenario === 'live') await runWave(i + 2);
            else if (scenario === 'keys') await runWave(50, i + 6);
            else if (scenario === 'open') {
                document.querySelector('#mwi-dt-run-history-header').click();
                document.querySelector('.mwi-dt-group-header').click();
            } else host.innerHTML = htmlInput;
            if (scenario === 'tasks') {
                let cursor = tail;
                for (const btn of host.querySelectorAll('button')) {
                    const props = {
                        characterQuest: { actionHrid: '/actions/crafting/test' },
                        rerollRandomTaskHandler: () => {},
                    };
                    cursor = cursor.sibling = { stateNode: btn, return: { memoizedProps: props } };
                }
            }
            await Promise.resolve();
        }
        const batch = performance.now() - t0;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const frame = performance.now() - t0;
        await new Promise((resolve) => setTimeout(resolve, 650));
        return {
            batch,
            frame,
            formatted,
            cards: host.querySelectorAll('button').length,
            rows: document.querySelectorAll('[data-run-timestamp]').length,
            wave: document.querySelector('#mwi-dt-wave-counter')?.textContent.trim(),
            keys: document.querySelector('#mwi-dt-header-keys')?.textContent.trim(),
            nodes: host.querySelectorAll('*').length,
            count: core.dataManager.characterItems.at(-1).count,
            handlers: core.domObserver.handlers.length,
        };
    }, scenario);
    const after = await metrics();
    const ms = metricsDelta(before, after);
    console.log(JSON.stringify({ build, scenario, round, ...result, ...ms, errors: [...new Set(errors)].slice(0, 5) }));
    assert.deepEqual(errors, []);
    assert(Number.isFinite(ms.ThreadTime));
    if (scenario === 'tasks') assert.equal(result.cards, 30);
    if (scenario === 'items') assert.equal(result.count, 151);
    if (scenario === 'waves') assert.equal(result.wave, 'Wave 11/50');
    if (scenario === 'live' || scenario === 'keys') {
        assert.equal(result.wave, 'Wave 50/50');
        assert.equal(result.keys, scenario === 'keys' ? '15' : '5');
        if (historySize <= 500) assert.equal(result.rows, historySize);
    }
    if (scenario === 'open') {
        // Measure the offscreen layout work separately. Jump straight to the last
        // row and then visit the full range in twenty steps on each build.
        if (historySize <= 500) assert.equal(result.rows, historySize);
        const scrollStart = await metrics();
        const scroll = await page.evaluate(async (size) => {
            const list = document.querySelector('#mwi-dt-run-list');
            const start = performance.now();
            const rows = () => list.querySelectorAll('[data-run-timestamp]');
            const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
            list.scrollTop = list.scrollHeight;
            await frame();
            await frame();
            const jumpFrameMs = performance.now() - start;
            const last = [...rows()].at(-1);
            const expected = new Date(Date.UTC(2026, 11, 1) - (size - 1) * 3600000).toISOString();
            const rect = last?.getBoundingClientRect();
            const viewport = list.getBoundingClientRect();
            if (
                last?.dataset.runTimestamp !== expected ||
                !rect.height ||
                rect.top < viewport.top - 1 ||
                rect.bottom > viewport.bottom + 1
            )
                throw new Error('Last row unreachable');
            const jumpMs = performance.now() - start;
            const steps = size <= 500 ? 20 : Math.ceil(size / 10);
            for (let step = steps - 1; step >= 0; step--) {
                list.scrollTop = ((list.scrollHeight - list.clientHeight) * step) / steps;
                await frame();
            }
            await frame();
            const all = [...rows()];
            if (all.length !== size || new Set(all.map((r) => r.dataset.runTimestamp)).size !== size)
                throw new Error('Missing history rows, found ' + all.length + ' of ' + size);
            return { count: all.length, jumpFrameMs, jumpMs, elapsed: performance.now() - start };
        }, historySize);
        console.log(JSON.stringify({ build, scroll, round, ...metricsDelta(scrollStart, await metrics()) }));
        assert.deepEqual(errors, []);
        // Verify actual order, geometry and controls outside the timed traversal.
        await page.evaluate((size) => {
            const list = document.querySelector('#mwi-dt-run-list');
            const rows = list.querySelectorAll('[data-run-timestamp]');
            let bottom = list.getBoundingClientRect().top;
            for (let i = 0; i < size; i++) {
                const row = rows[i];
                const rect = row.getBoundingClientRect();
                const expected = new Date(Date.UTC(2026, 11, 1) - i * 3600000).toISOString();
                if (
                    row.dataset.runTimestamp !== expected ||
                    !rect.height ||
                    rect.top < bottom - 1 ||
                    row.textContent.trim().split(/\s+/)[0] !== '#' + (size - i) ||
                    !row.querySelector('button')
                ) {
                    throw new Error('Bad history row at index ' + i);
                }
                bottom = rect.bottom;
            }
        }, historySize);
    }
    return {
        formatted: result.formatted,
        nodes: result.nodes,

        count: result.count,
        wave: result.wave,
    };
}
// An empirical reference for the frame cadence and native scrolling cost.
// No userscript, rows, background page, event handlers or geometry assertions.
async function scrollControl(browser, rounds) {
    const page = await browser.newPage();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    const metrics = async () =>
        Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]));
    await page.setContent(
        '<div style="height:200px;width:436px;overflow:auto"><div style="height:13095px"></div></div>'
    );
    await page.waitForTimeout(250);
    for (let round = 0; round < rounds; round++) {
        const before = await metrics();
        const elapsed = await page.evaluate(async () => {
            const list = document.querySelector('div');
            const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
            const start = performance.now();
            list.scrollTop = list.scrollHeight;
            await frame();
            await frame();
            for (let step = 19; step >= 0; step--) {
                list.scrollTop = ((list.scrollHeight - list.clientHeight) * step) / 20;
                await frame();
            }
            await frame();
            return performance.now() - start;
        });
        console.log(
            JSON.stringify({ control: 'empty-scroll', round, elapsed, ...metricsDelta(before, await metrics()) })
        );
    }
    await page.close();
}
(async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
    try {
        const players = await Promise.all(builds.map((build) => start(browser, build)));
        for (let r = 0; r < repeats; r++) {
            for (const scenario of cases) {
                let expected;
                for (const player of players) {
                    const actual = await run(player, scenario, r);
                    if (expected) assert.deepEqual(actual, expected);
                    expected = actual;
                }
            }
            players.reverse();
        }
        if (process.env.CONTROL) await scrollControl(browser, repeats);
        if (trace) await require('./trace.cjs')(players[0].page, builds[0], trace);
    } finally {
        await browser.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
