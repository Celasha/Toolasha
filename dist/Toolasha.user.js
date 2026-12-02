// ==UserScript==
// @name         Toolasha
// @namespace    http://tampermonkey.net/
// @version      3.39.7
// @downloadURL  https://greasyfork.org/scripts/562662-toolasha/code/Toolasha.user.js
// @updateURL    https://greasyfork.org/scripts/562662-toolasha/code/Toolasha.meta.js
// @description  Toolasha - Enhanced tools for Milky Way Idle.
// @author       Celasha and Claude, thank you to bot7420, DrDucky, Frotty, Truth_Light, AlphB, qu, and sentientmilk, for providing the basis for a lot of this. Thank you to Shykai, amVoidGuy,  vlad and kuganDev for their immense work on the combat sim. A big special thanks to Paradoxian for the immense bug finding, testing and verbose posts. Thank you to Miku, Orvel, Jigglymoose, Incinarator, Knerd, Maarg, SilkyPanda, MekaPyon!, Moonwisp, Metzli, creator of the Metz Combat Sim Helper, and others for their time and help. Thank you to Steez for testing and helping me figure out where I'm wrong! Thank you to Tib for his generous contribution of the Character Cards. Thank you SilkyPanda for contributing a few features! Thank you to Sapnas for -deeply- testing and singlehandedly help me improve performance. Special thanks to Zaeter for the name. Thank you also to vidonnus for helping with infrastructure, bug fixes, engineering, issue raising and more. Thank you Vovchigus for bugfixing, process re-engineering, and teaching me Claude. Thank you to Weylan, creator of MWI Insight, whose design ideas helped us catch and fix some real reliability bugs.
// @license      CC-BY-NC-SA-4.0
// @run-at       document-start
// @match        https://www.milkywayidle.com/*
// @match        https://milkywayidle.com/*
// @match        https://test.milkywayidle.com/*
// @match        https://www.milkywayidlecn.com/*
// @match        https://milkywayidlecn.com/*
// @match        https://metzlii.github.io/metz-combat-simulator/*
// @grant        GM_addStyle
// @grant        GM.xmlHttpRequest
// @grant        GM_xmlhttpRequest
// @grant        GM_notification
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @require      https://cdnjs.cloudflare.com/ajax/libs/mathjs/12.4.2/math.js
// @require      https://cdn.jsdelivr.net/npm/chart.js@3.7.0/dist/chart.min.js
// @require      https://cdn.jsdelivr.net/npm/chartjs-plugin-datalabels@2.0.0/dist/chartjs-plugin-datalabels.min.js
// @require      https://cdn.jsdelivr.net/gh/Celasha/Toolasha@a29658348141b153575e094263446cf236013dc4/dist/libraries/toolasha-core.js
// @require      https://cdn.jsdelivr.net/gh/Celasha/Toolasha@a29658348141b153575e094263446cf236013dc4/dist/libraries/toolasha-utils.js
// @require      https://cdn.jsdelivr.net/gh/Celasha/Toolasha@a29658348141b153575e094263446cf236013dc4/dist/libraries/toolasha-market.js
// @require      https://cdn.jsdelivr.net/gh/Celasha/Toolasha@a29658348141b153575e094263446cf236013dc4/dist/libraries/toolasha-sim.js
// @require      https://cdn.jsdelivr.net/gh/Celasha/Toolasha@a29658348141b153575e094263446cf236013dc4/dist/libraries/toolasha-actions.js
// @require      https://cdn.jsdelivr.net/gh/Celasha/Toolasha@a29658348141b153575e094263446cf236013dc4/dist/libraries/toolasha-combat.js
// @require      https://cdn.jsdelivr.net/gh/Celasha/Toolasha@a29658348141b153575e094263446cf236013dc4/dist/libraries/toolasha-ui.js
// @require      https://cdn.jsdelivr.net/gh/Celasha/Toolasha@a29658348141b153575e094263446cf236013dc4/dist/libraries/toolasha-ui2.js
// ==/UserScript==
// Note: Combat Sim auto-import requires Tampermonkey for cross-domain storage. Not available on Steam (use manual clipboard copy/paste instead).

(function () {
    'use strict';

    /**
     * Entrypoint Guard
     *
     * The entrypoint runs after its @require libraries, which define window.Toolasha. If the CDN was
     * slow or unreachable, those libraries never ran and the entrypoint would crash on its first line
     * with an unhelpful "Cannot read properties of undefined (reading 'Core')". This checks first,
     * shows a plain banner and stops with a clear message instead.
     *
     * Deliberately self-contained: the libraries (including core's i18n) are exactly what is missing,
     * so nothing here may import from them. Text is inline in English and Chinese for that reason.
     */

    const BANNER_ID = 'mwi-libraries-warning';
    const REQUIRED_LIBRARIES = ['Core', 'Utils', 'Market', 'Sim', 'Actions', 'Combat', 'UI'];

    const MESSAGES = {
        en: {
            message:
                "Toolasha's libraries didn't load, so it can't start. The CDN may be slow or blocked. Refresh to retry.",
            reload: 'Refresh page',
            dismiss: 'Dismiss',
        },
        zh: {
            message: 'Toolasha 的库文件未能加载，因此无法启动。CDN 可能较慢或被屏蔽。请刷新页面重试。',
            reload: '刷新页面',
            dismiss: '关闭',
        },
    };

    /**
     * @param {Object|undefined} root - The window.Toolasha namespace
     * @returns {string[]} Names of required libraries that are missing
     */
    function findMissingLibraries(root) {
        return REQUIRED_LIBRARIES.filter((name) => !root || !root[name]);
    }

    function pickMessages() {
        const language = typeof navigator !== 'undefined' ? navigator.language || '' : '';
        return language.toLowerCase().startsWith('zh') ? MESSAGES.zh : MESSAGES.en;
    }

    function buildBanner() {
        const text = pickMessages();
        const banner = document.createElement('div');
        banner.id = BANNER_ID;
        banner.setAttribute('role', 'alert');
        banner.style.cssText = `
        position: fixed; top: 0; left: 0; right: 0;
        z-index: 100000;
        display: flex; align-items: center; justify-content: center; gap: 12px;
        padding: 8px 40px 8px 12px;
        background: #b91c1c; color: #fff;
        font-size: 14px; font-weight: 600;
        box-shadow: 0 2px 8px rgba(0,0,0,0.5);
    `;

        const message = document.createElement('span');
        message.textContent = text.message;

        const reloadButton = document.createElement('button');
        reloadButton.textContent = text.reload;
        reloadButton.style.cssText = `
        background: #fff; color: #b91c1c;
        border: none; border-radius: 4px;
        padding: 4px 12px; font-weight: 700; cursor: pointer;
    `;
        reloadButton.addEventListener('click', () => window.location.reload());

        const dismissButton = document.createElement('button');
        dismissButton.textContent = '×';
        dismissButton.setAttribute('aria-label', text.dismiss);
        dismissButton.style.cssText = `
        position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
        background: none; border: none; color: #fff;
        font-size: 22px; line-height: 1; cursor: pointer;
    `;
        dismissButton.addEventListener('click', () => banner.remove());

        banner.append(message, reloadButton, dismissButton);
        return banner;
    }

    /**
     * Show the banner now, or as soon as the page has a body (userscripts run at document-start).
     */
    function showLibrariesWarning() {
        if (typeof document === 'undefined') return;

        const attach = () => {
            if (!document.body || document.getElementById(BANNER_ID)) return;
            document.body.appendChild(buildBanner());
        };

        if (document.body) {
            attach();
        } else {
            document.addEventListener('DOMContentLoaded', attach, { once: true });
        }
    }

    /**
     * Throws (after showing the banner) when any required library is missing.
     * @param {Object|undefined} [root] - The window.Toolasha namespace (defaults to the global one)
     */
    function assertLibrariesLoaded(root = typeof window !== 'undefined' ? window.Toolasha : undefined) {
        const missing = findMissingLibraries(root);
        if (missing.length === 0) return;

        showLibrariesWarning();
        throw new Error(
            `[Toolasha] Libraries failed to load (missing: ${missing.join(', ')}). ` +
                'The CDN may be slow or blocked - refresh to retry.'
        );
    }

    /**
     * Toolasha Entrypoint
     * Minimal bootstrap script that loads libraries and initializes features
     *
     * Libraries are loaded via @require in userscript header:
     * - Core (core modules, API)
     * - Utils (all utilities)
     * - Market (market, inventory, economy)
     * - Sim (headless combat simulator: engine, adapter, runners; loaded before the libraries that use it)
     * - Actions (production, gathering, alchemy)
     * - Combat (combat, stats, abilities)
     * - UI (tasks, skills, settings, misc)
     * - UI2 (dictionary, house, guild, leaderboard, alchemy history, and misc UI features)
     */


    // Stops with a visible banner if the @require libraries didn't load (e.g. slow or blocked CDN).
    assertLibrariesLoaded();

    // Access libraries from global namespace
    const Core = window.Toolasha.Core;
    const Utils = window.Toolasha.Utils;
    const Market = window.Toolasha.Market;
    const Actions = window.Toolasha.Actions;
    const Combat = window.Toolasha.Combat;
    const UI = window.Toolasha.UI;

    // Destructure core modules
    const {
        storage,
        config,
        webSocketHook,
        domObserver,
        dataManager,
        loadoutState,
        featureRegistry,
        marketAPI,
        marketValuesAPI,
    } = Core;

    const { setupScrollTooltipDismissal } = Utils.dom;

    /**
     * Detect if running on a supported Combat Simulator page.
     * @returns {'metz'|null}
     */
    function getCombatSimulatorSite() {
        const url = window.location.href;
        if (url.includes('metzlii.github.io/metz-combat-simulator/')) {
            return 'metz';
        }
        return null;
    }

    /**
     * Register all features from libraries into the feature registry
     */
    function registerFeatures() {
        // Market Features
        const marketFeatures = [
            {
                key: 'tooltipPrices',
                name: 'Tooltip Prices',
                category: 'Market',
                module: Market.tooltipPrices,
                async: true,
                customCheck: () => config.getSetting('itemTooltip_prices') || config.getSetting('itemTooltip_pinTop'),
            },
            {
                key: 'expectedValueCalculator',
                name: 'Expected Value Calculator',
                category: 'Market',
                module: Market.expectedValueCalculator,
                async: true,
                // Shared infrastructure: initialize when either consumer needs it, not only when the
                // tooltip UI setting is on, so Openable Analytics keeps working after a character
                // switch even when itemTooltip_expectedValue is off (OA-RUNTIME-2).
                customCheck: () => config.getSetting('itemTooltip_expectedValue') || config.getSetting('openableAnalytics'),
            },
            {
                key: 'tooltipConsumables',
                name: 'Tooltip Consumables',
                category: 'Market',
                module: Market.tooltipConsumables,
                async: true,
            },
            {
                key: 'tooltipConsumption',
                name: 'Tooltip Consumption',
                category: 'Market',
                module: UI.tooltipConsumption,
                async: false,
            },
            {
                key: 'dungeonTokenTooltips',
                name: 'Dungeon Token Tooltips',
                category: 'Inventory',
                module: Market.dungeonTokenTooltips,
                async: true,
            },
            { key: 'marketFilter', name: 'Market Filter', category: 'Market', module: Market.marketFilter, async: false },
            { key: 'marketSort', name: 'Market Sort', category: 'Market', module: Market.marketSort, async: false },
            {
                key: 'autoFillPrice',
                name: 'Auto Fill Price',
                category: 'Market',
                module: Market.autoFillPrice,
                async: false,
            },
            {
                key: 'autoClickMax',
                name: 'Auto Click Max',
                category: 'Market',
                module: Market.autoClickMax,
                async: false,
            },
            {
                key: 'itemCountDisplay',
                name: 'Item Count Display',
                category: 'Market',
                module: Market.itemCountDisplay,
                async: false,
            },
            {
                key: 'estimatedListingAge',
                name: 'Estimated Listing Age',
                category: 'Market',
                module: Market.estimatedListingAge,
                async: true,
            },
            {
                key: 'listingPriceDisplay',
                name: 'Listing Price Display',
                category: 'Market',
                module: Market.listingPriceDisplay,
                async: false,
            },
            {
                key: 'collectableListingsSort',
                name: 'Collectable Listings Sort',
                category: 'Market',
                module: Market.collectableListingsSort,
                async: false,
            },
            {
                key: 'queueLengthEstimator',
                name: 'Queue Length Estimator',
                category: 'Market',
                module: Market.queueLengthEstimator,
                async: false,
            },
            {
                key: 'marketDepthCap',
                name: 'Market Depth Cap',
                category: 'Market',
                module: Market.marketDepthCap,
                async: false,
            },
            {
                key: 'instantOrderGap',
                name: 'Instant Order Gap',
                category: 'Market',
                module: Market.instantOrderGap,
                async: false,
            },
            {
                key: 'marketOrderTotals',
                name: 'Market Order Totals',
                category: 'Market',
                module: Market.marketOrderTotals,
                async: false,
            },
            {
                key: 'marketHistoryViewer',
                name: 'Market History Viewer',
                category: 'Market',
                module: Market.marketHistoryViewer,
                async: false,
            },
            {
                key: 'marketWishlist',
                name: 'Market Wishlist',
                category: 'Market',
                module: Market.marketWishlist,
                async: true,
            },
            {
                key: 'listingRefreshNavigator',
                name: 'Listing Refresh Navigator',
                category: 'Market',
                module: Market.listingRefreshNavigator,
                async: false,
            },
            {
                key: 'listingNextNavigator',
                name: 'Listing Next Navigator',
                category: 'Market',
                module: Market.listingNextNavigator,
                async: false,
            },
            {
                key: 'philoCalculator',
                name: 'Philo Calculator',
                category: 'Market',
                module: Market.philoCalculator,
                async: false,
            },
            { key: 'tradeHistory', name: 'Trade History', category: 'Market', module: Market.tradeHistory, async: false },
            {
                key: 'tradeHistoryDisplay',
                name: 'Trade History Display',
                category: 'Market',
                module: Market.tradeHistoryDisplay,
                async: false,
            },
            {
                key: 'sellQueue',
                name: 'Sell Queue',
                category: 'Market',
                module: Market.sellQueue,
                async: false,
            },
            { key: 'networth', name: 'Net Worth', category: 'Economy', module: Market.networthFeature, async: false },
            {
                key: 'offlineProgressEconomics',
                name: 'Offline Progress Economics',
                category: 'Economy',
                module: Market.offlineProgressEconomics,
                async: false,
            },
            {
                key: 'inventoryBadgeManager',
                name: 'Inventory Badge Manager',
                category: 'Inventory',
                module: Market.inventoryBadgeManager,
                async: false,
            },
            {
                key: 'inventorySort',
                name: 'Inventory Sort',
                category: 'Inventory',
                module: Market.inventorySort,
                async: false,
            },
            {
                key: 'inventoryBadgePrices',
                name: 'Inventory Badge Prices',
                category: 'Inventory',
                module: Market.inventoryBadgePrices,
                async: false,
            },
            {
                key: 'invCategoryTotals',
                name: 'Inventory Category Totals',
                category: 'Inventory',
                module: Market.inventoryCategoryTotals,
                async: false,
            },
            {
                key: 'autoAllButton',
                name: 'Auto All Button',
                category: 'Inventory',
                module: Market.autoAllButton,
                async: false,
            },
            {
                key: 'scrollPlanner',
                name: 'Scroll Planner',
                category: 'Inventory',
                module: Market.scrollPlanner,
                async: false,
            },
            {
                key: 'openableAnalytics',
                name: 'Openable Analytics',
                category: 'Inventory',
                module: Market.openableAnalytics,
                async: true,
                customCheck: () => config.getSetting('openableAnalytics'),
            },
            {
                key: 'inventoryTabs',
                name: 'Custom Inventory Tabs',
                category: 'Inventory',
                module: Market.customTabsFeature,
                async: true,
            },
        ];

        // Actions Features
        const actionsFeatures = [
            {
                key: 'actionTimeDisplay',
                name: 'Action Time Display',
                category: 'Actions',
                module: Actions.actionTimeDisplay,
                async: false,
            },
            {
                key: 'actionCountdown',
                name: 'Action Bar Countdown',
                category: 'Actions',
                module: Actions.actionCountdown,
                async: false,
            },
            {
                key: 'quickInputButtons',
                name: 'Quick Input Buttons',
                category: 'Actions',
                module: Actions.quickInputButtons,
                async: false,
            },
            { key: 'outputTotals', name: 'Output Totals', category: 'Actions', module: Actions.outputTotals, async: false },
            {
                key: 'maxProduceable',
                name: 'Max Produceable',
                category: 'Actions',
                module: Actions.maxProduceable,
                async: false,
            },
            {
                key: 'gatheringStats',
                name: 'Gathering Stats',
                category: 'Actions',
                module: Actions.gatheringStats,
                async: false,
            },
            {
                key: 'requiredMaterials',
                name: 'Required Materials',
                category: 'Actions',
                module: Actions.requiredMaterials,
                async: false,
            },
            {
                key: 'drinkTimer',
                name: 'Drink Timer',
                category: 'Actions',
                module: Actions.drinkTimer,
                async: false,
            },
            {
                key: 'missingMaterialsButton',
                name: 'Missing Materials Button',
                category: 'Actions',
                module: Actions.missingMaterialsButton,
                async: false,
            },
            {
                key: 'budgetCalculator',
                name: 'Budget Calculator',
                category: 'Actions',
                module: Actions.budgetCalculator,
                async: false,
            },
            {
                key: 'costSummary',
                name: 'Cost Summary',
                category: 'Actions',
                module: Actions.costSummary,
                async: false,
            },
            {
                key: 'craftingPlan',
                name: 'Crafting Plan',
                category: 'Actions',
                module: Actions.craftingPlan,
                async: false,
            },
            {
                key: 'alchemyProfitDisplay',
                name: 'Alchemy Profit Display',
                category: 'Alchemy',
                module: Actions.alchemyProfitDisplay,
                async: false,
            },
            {
                key: 'alchemyBestItems',
                name: 'Alchemy Best Items',
                category: 'Alchemy',
                module: Actions.alchemyBestItems,
                async: false,
                customCheck: () => config.getSetting('alchemy_bestItems'),
            },
            {
                key: 'teaRecommendation',
                name: 'Tea Recommendation',
                category: 'Actions',
                module: Actions.teaRecommendation,
                async: false,
            },
            {
                key: 'lootLogStats',
                name: 'Loot Log Statistics',
                category: 'Actions',
                module: UI.lootLogStats,
                async: false,
            },
            {
                key: 'inventoryCountDisplay',
                name: 'Inventory Count Display',
                category: 'Actions',
                module: Actions.inventoryCountDisplay,
                async: false,
            },
            {
                key: 'pinnedActionsPage',
                name: 'Pinned Actions Page',
                category: 'Actions',
                module: Actions.pinnedActionsPage,
                async: false,
            },
            {
                key: 'skillingOptimizer',
                name: 'Skilling Optimizer',
                category: 'Actions',
                module: Actions.skillingOptimizer,
                async: false,
            },
        ];

        // Combat Features
        const combatFeatures = [
            {
                key: 'abilityBookCalculator',
                name: 'Ability Book Calculator',
                category: 'Combat',
                module: Combat.abilityBookCalculator,
                async: false,
            },
            {
                key: 'abilityTooltipTiming',
                name: 'Ability Tooltip Timing',
                category: 'Combat',
                module: Combat.abilityTooltipTiming,
                async: false,
                customCheck: () => config.getSetting('abilityTooltip_effectiveTiming'),
            },
            { key: 'zoneIndices', name: 'Zone Indices', category: 'Combat', module: Combat.zoneIndices, async: false },
            { key: 'combatScore', name: 'Combat Score', category: 'Profile', module: Combat.combatScore, async: false },
            {
                key: 'eliteAchievementReminder',
                name: 'Elite Achievement Reminder',
                category: 'Profile',
                module: Combat.eliteAchievementReminder,
                async: false,
            },
            {
                key: 'characterCardButton',
                name: 'Character Card Button',
                category: 'Profile',
                module: Combat.characterCardButton,
                async: false,
            },
            {
                key: 'loadoutEnhancementDisplay',
                name: 'Loadout Enhancement Display',
                category: 'Combat',
                module: Combat.loadoutEnhancementDisplay,
                async: false,
            },
            {
                key: 'dungeonTracker',
                name: 'Dungeon Tracker',
                category: 'Combat',
                module: Combat.dungeonTracker,
                async: false,
            },
            {
                key: 'dungeonTrackerUI',
                name: 'Dungeon Tracker UI',
                category: 'Combat',
                module: Combat.dungeonTrackerUI,
                async: false,
            },
            {
                key: 'dungeonTrackerChatAnnotations',
                name: 'Dungeon Tracker Chat',
                category: 'Combat',
                module: Combat.dungeonTrackerChatAnnotations,
                async: false,
            },
            {
                key: 'combatBattleCounter',
                name: 'Combat Battle Counter',
                category: 'Combat',
                module: Combat.combatBattleCounter,
                async: false,
            },
            {
                key: 'combatSummary',
                name: 'Combat Summary',
                category: 'Combat',
                module: Combat.combatSummary,
                async: false,
            },
            { key: 'combatStats', name: 'Combat Stats', category: 'Combat', module: Combat.combatStats, async: false },
            { key: 'combatLive', name: 'Combat Live', category: 'Combat', module: UI.combatLive, async: false },
            {
                key: 'combatConsumableTimer',
                name: 'Combat Consumable Timer',
                category: 'Combat',
                module: Combat.combatConsumableTimer,
                async: false,
            },
            {
                key: 'labyrinthTracker',
                name: 'Labyrinth Tracker',
                category: 'Combat',
                module: Combat.labyrinthTracker,
                async: false,
            },
            {
                key: 'labyrinthBestLevel',
                name: 'Labyrinth Best Level',
                category: 'Combat',
                module: Combat.labyrinthBestLevel,
                async: false,
            },
            {
                key: 'labyrinthShopPrices',
                name: 'Labyrinth Shop Prices',
                category: 'Combat',
                module: Combat.labyrinthShopPrices,
                async: false,
            },
            {
                key: 'labyrinthClearRate',
                name: 'Labyrinth Clear Rate',
                category: 'Combat',
                module: Combat.labyrinthClearRate,
                async: false,
                customCheck: () => config.getSetting('labyrinthClearRate') || config.getSetting('labyrinthLiveProgress'),
            },
            {
                key: 'labyrinthMissingSupplies',
                name: 'Labyrinth Missing Supplies Button',
                category: 'Combat',
                module: Combat.labyrinthMissingSupplies,
                async: false,
            },
            {
                key: 'labyrinthGridScale',
                name: 'Labyrinth Grid Scale',
                category: 'Combat',
                module: Combat.labyrinthGridScale,
                async: false,
            },
            {
                key: 'scrollSimulatorUI',
                name: 'Scroll Simulator UI',
                category: 'Combat',
                module: Combat.scrollSimulatorUI,
                async: false,
            },
            {
                key: 'combatSim',
                name: 'Combat Simulator',
                category: 'Combat',
                module: Combat.combatSim,
                async: false,
            },
            {
                key: 'labSim',
                name: 'Lab Simulator',
                category: 'Combat',
                module: Combat.labSim,
                async: false,
            },
        ];

        // UI Features
        const uiFeatures = [
            {
                key: 'equipmentLevelDisplay',
                name: 'Equipment Level Display',
                category: 'UI',
                module: UI.equipmentLevelDisplay,
                async: false,
            },
            {
                key: 'alchemyItemDimming',
                name: 'Alchemy Item Dimming',
                category: 'UI',
                module: UI.alchemyItemDimming,
                async: false,
            },
            {
                key: 'skillExperiencePercentage',
                name: 'Skill Experience Percentage',
                category: 'UI',
                module: UI.skillExperiencePercentage,
                async: false,
            },
            {
                key: 'combatLevelProgress',
                name: 'Precise Combat Level Progress',
                category: 'UI',
                module: UI.combatLevelProgress,
                async: false,
            },
            { key: 'externalLinks', name: 'External Links', category: 'UI', module: UI.externalLinks, async: false },
            {
                key: 'hideLabyrinthBadge',
                name: 'Hide Labyrinth Badge',
                category: 'UI',
                module: UI.hideLabyrinthBadge,
                async: false,
            },
            {
                key: 'hideGuildBadge',
                name: 'Hide Guild Badge',
                category: 'UI',
                module: UI.hideGuildBadge,
                async: false,
            },
            {
                key: 'hideNavBarGlow',
                name: 'Hide Nav Bar Glow',
                category: 'UI',
                module: UI.hideNavBarGlow,
                async: false,
            },
            {
                key: 'tooltipFit',
                name: 'Tooltip Fit',
                category: 'UI',
                module: UI.tooltipFit,
                async: false,
            },
            {
                key: 'warningHoverTips',
                name: 'Warning Hover Tips',
                category: 'UI',
                module: UI.warningHoverTips,
                async: false,
            },
            {
                key: 'hideGatheringPrompts',
                name: 'Hide Gathering Prompts',
                category: 'UI',
                module: UI.hideGatheringPrompts,
                async: false,
            },
            {
                key: 'tabReorder',
                name: 'Tab Reorder',
                category: 'UI',
                module: UI.tabReorder,
                async: true,
            },
            {
                key: 'draggableModals',
                name: 'Draggable Modals',
                category: 'UI',
                module: UI.draggableModals,
                async: false,
            },
            {
                key: 'altClickNavigation',
                name: 'Alt+Click Navigation',
                category: 'Navigation',
                module: UI.altClickNavigation,
                async: false,
            },
            {
                key: 'tokenShopShortcuts',
                name: 'Token Shop Shortcuts',
                category: 'Navigation',
                module: UI.tokenShopShortcuts,
                async: false,
            },
            {
                key: 'collectionNavigation',
                name: 'Collection Navigation',
                category: 'Navigation',
                module: UI.collectionNavigation,
                async: false,
            },
            {
                key: 'collectionFilters',
                name: 'Collection Filters',
                category: 'Collection',
                module: UI.collectionFilters,
                async: true,
                customCheck: () =>
                    config.isFeatureEnabled('collectionFilters') || config.isFeatureEnabled('collectionFavorites'),
            },
            { key: 'chatCommands', name: 'Chat Commands', category: 'Chat', module: UI.chatCommands, async: false },
            { key: 'mentionTracker', name: 'Mention Tracker', category: 'Chat', module: UI.mentionTracker, async: true },
            { key: 'popOutChat', name: 'Pop-Out Chat', category: 'Chat', module: UI.popOutChat, async: true },
            { key: 'chatBlockList', name: 'Chat Block List', category: 'Chat', module: UI.chatBlockList, async: false },
            {
                key: 'chatHistoryExtender',
                name: 'Chat History Extender',
                category: 'Chat',
                module: UI.chatHistoryExtender,
                async: false,
            },
            {
                key: 'notificationLog',
                name: 'Notification Log',
                category: 'Chat',
                module: UI.notificationLog,
                async: true,
            },
            {
                key: 'chat_24hrTimestamps',
                name: 'Chat 24hr Timestamps',
                category: 'Chat',
                module: UI.chat24hrTimestamps,
                async: false,
            },
            {
                key: 'chat_messageSpacing',
                name: 'Chat Message Spacing',
                category: 'Chat',
                module: UI.chatMessageSpacing,
                async: false,
            },
            {
                key: 'shop_maxBuyButton',
                name: 'Shop Max Buy Button',
                category: 'Shop',
                module: UI.shopMaxBuyButton,
                async: false,
            },
            {
                key: 'shopTokenValues',
                name: 'Shop Token Values',
                category: 'Shop',
                module: UI.shopTokenValues,
                async: false,
            },
            {
                key: 'taskProfitDisplay',
                name: 'Task Profit Display',
                category: 'Tasks',
                module: UI.taskProfitDisplay,
                async: false,
                customCheck: () =>
                    config.getSetting('taskProfitCalculator') ||
                    config.getSetting('taskGoMerge') ||
                    config.getSetting('taskQueuedIndicator') ||
                    config.getSetting('taskMaterialsIndicator') ||
                    config.getSetting('taskEfficiencyRating'),
            },
            {
                key: 'taskRerollTracker',
                name: 'Task Reroll Tracker',
                category: 'Tasks',
                module: UI.taskRerollTracker,
                async: false,
            },
            { key: 'taskSorter', name: 'Task Sorter', category: 'Tasks', module: UI.taskSorter, async: false },
            { key: 'taskIcons', name: 'Task Icons', category: 'Tasks', module: UI.taskIcons, async: false },
            {
                key: 'taskInventoryHighlighter',
                name: 'Task Inventory Highlighter',
                category: 'Tasks',
                module: UI.taskInventoryHighlighter,
                async: false,
            },
            {
                key: 'taskStatistics',
                name: 'Task Statistics',
                category: 'Tasks',
                module: UI.taskStatistics,
                async: false,
            },
            {
                key: 'taskClaimCollector',
                name: 'Task Claim Collector',
                category: 'Tasks',
                module: UI.taskClaimCollector,
                async: false,
            },
            {
                key: 'taskRerollProtection',
                name: 'Task Reroll Protection',
                category: 'Tasks',
                module: UI.taskRerollProtection,
                async: true,
            },
            {
                key: 'taskAutoReroll',
                name: 'Task Auto-Reroll Reminder',
                category: 'Tasks',
                module: UI.taskAutoReroll,
                async: true,
            },
            {
                key: 'taskTokenThreshold',
                name: 'Task Token Threshold',
                category: 'Tasks',
                module: UI.taskTokenThreshold,
                async: true,
            },
            { key: 'skillRemainingXP', name: 'Remaining XP', category: 'Skills', module: UI.remainingXP, async: false },
            { key: 'xpTracker', name: 'XP/hr Tracker', category: 'Skills', module: UI.xpTracker, async: false },
            {
                key: 'housePanelObserver',
                name: 'House Panel Observer',
                category: 'House',
                module: UI.housePanelObserver,
                async: false,
            },
            {
                key: 'transmuteRates',
                name: 'Transmute Rates',
                category: 'Dictionary',
                module: UI.transmuteRates,
                async: false,
            },
            {
                key: 'alchemy_transmuteHistory',
                name: 'Transmute History Tracker',
                category: 'Alchemy',
                module: UI.transmuteHistoryTracker,
                async: false,
            },
            {
                key: 'alchemy_coinifyHistory',
                name: 'Coinify History Tracker',
                category: 'Alchemy',
                module: UI.coinifyHistoryTracker,
                async: false,
            },
            {
                key: 'alchemy_decomposeHistory',
                name: 'Decompose History Tracker',
                category: 'Alchemy',
                module: UI.decomposeHistoryTracker,
                async: false,
            },
            {
                key: 'alchemy_historyViewer',
                name: 'Alchemy History Viewer',
                category: 'Alchemy',
                module: UI.alchemyHistoryViewer,
                async: false,
            },
            {
                key: 'alchemy_actionProtection',
                name: 'Alchemy Action Protection',
                category: 'Alchemy',
                module: UI.alchemyActionProtection,
                async: true,
            },
            {
                key: 'enhancementFeature',
                name: 'Enhancement Tracker',
                category: 'Enhancement',
                module: UI.enhancementFeature,
                async: false,
            },
            {
                key: 'enhancementXPH',
                name: 'Enhancement XPH Calculator',
                category: 'Enhancement',
                module: UI.xphCalculator,
                async: false,
            },
            {
                key: 'enhancementProtectionMarketplace',
                name: 'Enhancement Protection Marketplace Button',
                category: 'Enhancement',
                module: UI.enhancementProtectionMarketplace,
                async: false,
            },
            {
                key: 'riskOfRuin',
                name: 'Risk of Ruin Calculator',
                category: 'Risk of Ruin',
                module: UI.riskOfRuinUI,
                async: false,
            },
            {
                key: 'guildXPTracker',
                name: 'Guild XP Tracker',
                category: 'Guild',
                module: UI.guildXPTracker,
                async: false,
            },
            {
                key: 'guildXPDisplay',
                name: 'Guild XP Display',
                category: 'Guild',
                module: UI.guildXPDisplay,
                async: false,
            },
            {
                key: 'guildCreditValue',
                name: 'Guild Credit Value',
                category: 'Guild',
                module: UI.guildCreditValue,
                async: false,
            },
            {
                key: 'leaderboardXPTracker',
                name: 'Leaderboard XP Tracker',
                category: 'Leaderboard',
                module: UI.leaderboardXPTracker,
                async: false,
            },
            {
                key: 'leaderboardXPDisplay',
                name: 'Leaderboard XP Display',
                category: 'Leaderboard',
                module: UI.leaderboardXPDisplay,
                async: false,
            },
            {
                key: 'emptyQueueNotification',
                name: 'Empty Queue Notification',
                category: 'Notifications',
                module: UI.emptyQueueNotification,
                async: false,
            },
            {
                key: 'queueMonitor',
                name: 'Queue Monitor',
                category: 'General',
                module: UI.queueMonitor,
                async: false,
            },
            {
                key: 'characterActivityStatus',
                name: 'Character Activity Status',
                category: 'General',
                module: UI.characterActivity,
                async: true,
            },
        ];

        // Combine all features
        const allFeatures = [...marketFeatures, ...actionsFeatures, ...combatFeatures, ...uiFeatures];

        // Convert to feature registry format
        const features = allFeatures.map((feature) => ({
            key: feature.key,
            name: feature.name,
            category: feature.category,
            module: feature.module,
            initialize: () => feature.module.initialize(),
            disable: typeof feature.module.disable === 'function' ? () => feature.module.disable() : undefined,
            async: feature.async,
            customCheck: feature.customCheck || undefined,
        }));

        // Replace feature registry's features array
        featureRegistry.replaceFeatures(features);
    }

    const combatSimSite = getCombatSimulatorSite();

    if (combatSimSite === 'metz') {
        Combat.combatSimIntegrationMetz.initialize();

        // Skip all other initialization
    } else {
        // CRITICAL: Install WebSocket hook FIRST, before game connects
        webSocketHook.install();

        // Always-on loadout state must capture structured loadout messages independently of feature settings.
        loadoutState.startCapture();

        // Keeps the Metz export's saved-loadout copy fresh for the Metz site, which cannot see loadout state.
        Combat.startMetzLoadoutPublisher();

        // CRITICAL: Start centralized DOM observer SECOND, before features initialize
        domObserver.start();

        // Always-on Character Select renderer: must run before any character ever initializes,
        // since Character Select can be the very first page shown in a session.
        UI.characterSelectRenderer.startWatching();

        // Keeps the account-level preference mirror Character Select reads fresh independently of
        // whether the character-scoped Character Activity collector is currently running.
        UI.startAccountPreferencesSync();

        // Set up scroll listener to dismiss stuck tooltips
        setupScrollTooltipDismissal();

        // Initialize network alert (must be early, before market features)
        Market.networkAlert.initialize();

        // Keep the base market snapshot from going stale over a long-lived tab - fetch() only
        // re-checks CACHE_DURATION when something calls it, so this is what makes that check happen.
        marketAPI.startAutoRefresh();

        // Prime the reference market-value fallback cache and keep it from going stale, same as
        // marketAPI above - unlike marketAPI it has no feature that organically calls fetch() on
        // its own init, so an explicit kickoff call is needed here.
        marketValuesAPI.fetch().catch((error) => {
            console.error('[Toolasha] Initial market values fetch failed:', error);
        });
        marketValuesAPI.startAutoRefresh();

        // Start capturing client data from localStorage (for Combat Sim export)
        webSocketHook.captureClientDataFromLocalStorage();

        // Register all features from libraries
        registerFeatures();

        // Initialize action panel observer (special case - not a regular feature)
        Actions.initActionPanelObserver();

        // Initialize storage and config THIRD (async)
        // Store the promise so character_initialized can wait for storage readiness
        const storageReady = (async () => {
            try {
                // Initialize storage (opens IndexedDB)
                await storage.initialize();

                // Initialize config (loads settings from storage)
                await config.initialize();

                // IndexedDB is only a fallback/cache for loadout state; fresh server state always wins.
                await loadoutState.hydratePersistence();

                // Add beforeunload handler to flush all pending writes
                window.addEventListener('beforeunload', () => {
                    storage.flushAll();
                });

                // Initialize Data Manager immediately
                // Don't wait for localStorageUtil - it handles missing data gracefully
                dataManager.initialize();
            } catch (error) {
                console.error('[Toolasha] Storage/config initialization failed:', error);
                // Initialize anyway
                dataManager.initialize();
            }
        })();

        // Setup character switch handler once (NOT inside character_initialized listener)
        featureRegistry.setupCharacterSwitchHandler();

        // Guard: only run full global startup once per page lifetime.
        // Same-character resyncs (reconnect/resync delivering init_character_data again for the
        // already-active character) must not create a second set of feature instances.
        let globalInitDone = false;

        dataManager.on('character_initialized', (_data) => {
            // Skip full initialization during character switches
            // The character_switched handler in feature-registry already handles reinitialization
            if (_data._isCharacterSwitch) {
                return;
            }

            // Skip same-character resyncs — features are already running.
            if (globalInitDone) {
                return;
            }
            globalInitDone = true;

            // Initialize all features using the feature registry
            setTimeout(async () => {
                try {
                    // Ensure storage/config are initialized before loading character settings
                    // On Steam, character data can arrive before IndexedDB is open
                    await storageReady;

                    // Reload config settings with character-specific data
                    await config.loadSettings();
                    config.applyColorSettings();

                    // Initialize scroll simulator storage (character-specific)
                    await Combat.scrollSimulator.initialize().catch((error) => {
                        console.error('[Toolasha] Scroll simulator initialization failed:', error);
                    });

                    // Initialize Settings UI after character data is loaded
                    await UI.settingsUI.initialize().catch((error) => {
                        console.error('[Toolasha] Settings UI initialization failed:', error);
                    });

                    await featureRegistry.initializeFeatures();

                    // Health check after initialization
                    setTimeout(async () => {
                        const failedFeatures = featureRegistry.checkFeatureHealth();

                        // Note: Settings tab health check removed - tab only appears when user opens settings panel

                        if (failedFeatures.length > 0) {
                            console.warn(
                                '[Toolasha] Health check found failed features:',
                                failedFeatures.map((f) => f.name)
                            );

                            setTimeout(async () => {
                                await featureRegistry.retryFailedFeatures(failedFeatures);

                                // Final health check
                                const stillFailed = featureRegistry.checkFeatureHealth();
                                if (stillFailed.length > 0) {
                                    console.warn(
                                        '[Toolasha] These features could not initialize:',
                                        stillFailed.map((f) => f.name)
                                    );
                                    console.warn(
                                        '[Toolasha] Try refreshing the page or reopening the relevant game panels'
                                    );
                                }
                            }, 1000);
                        }
                    }, 500); // Wait 500ms after initialization to check health
                } catch (error) {
                    console.error('[Toolasha] Feature initialization failed:', error);
                }
            }, 100);
        });

        // Expose minimal user-facing API
        const targetWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

        targetWindow.Toolasha.version = '3.39.7';

        // Feature toggle API (for users to manage settings via console)
        targetWindow.Toolasha.features = {
            list: () => config.getFeaturesByCategory(),
            enable: (key) => config.setFeatureEnabled(key, true),
            disable: (key) => config.setFeatureEnabled(key, false),
            toggle: (key) => config.toggleFeature(key),
            status: (key) => config.isFeatureEnabled(key),
            info: (key) => config.getFeatureInfo(key),
        };

        // Guild XP data management
        targetWindow.Toolasha.guild = {
            resetMemberXP: () => UI.guildXPTracker.resetMemberData(),
        };

        // Debug utilities (for diagnosing issues via console)
        targetWindow.Toolasha.debug = {
            storage: () => {
                const diag = storage.diagnostics();
                console.log('=== Storage Diagnostics ===');
                console.log('DB connection exists:', diag.dbExists);
                console.log('Storage available:', diag.available);
                console.log('DB name:', diag.dbName);
                console.log('DB version:', diag.dbVersion);
                console.log('Reconnecting:', diag.reconnecting);
                console.log('Last null reason:', diag.lastNullReason || 'never');
                console.log('Pending writes:', diag.pendingWrites);
                console.log('Active timers:', diag.activeTimers);
                return diag;
            },
        };
    }

})();
