/**
 * Settings Configuration
 * Organizes all script settings into logical groups for the settings UI
 */

import i18n, { t } from './i18n.js';

const COMBAT_STATS_CHAT_TEMPLATE_EN = [
    { type: 'text', value: 'Combat Stats: ' },
    { type: 'variable', key: '{duration}', label: 'Duration' },
    { type: 'text', value: ' duration | ' },
    { type: 'variable', key: '{encountersPerHour}', label: 'Encounters/Hour' },
    { type: 'text', value: ' EPH | ' },
    { type: 'variable', key: '{income}', label: 'Total Income' },
    { type: 'text', value: ' income | ' },
    { type: 'variable', key: '{dailyIncome}', label: 'Daily Income' },
    { type: 'text', value: ' income/d | ' },
    { type: 'variable', key: '{dailyConsumableCosts}', label: 'Daily Consumable Costs' },
    { type: 'text', value: ' consumables/d | ' },
    { type: 'variable', key: '{dailyProfit}', label: 'Daily Profit' },
    { type: 'text', value: ' profit/d | ' },
    { type: 'variable', key: '{exp}', label: 'EXP/Hour' },
    { type: 'text', value: ' exp/h | ' },
    { type: 'variable', key: '{deathCount}', label: 'Deaths' },
    { type: 'text', value: ' deaths' },
];

const COMBAT_STATS_CHAT_TEMPLATE_ZH = [
    { type: 'text', value: '战斗统计：' },
    { type: 'variable', key: '{duration}' },
    { type: 'text', value: ' 时长 | ' },
    { type: 'variable', key: '{encountersPerHour}' },
    { type: 'text', value: ' 场次/时 | ' },
    { type: 'variable', key: '{income}' },
    { type: 'text', value: ' 总收入 | ' },
    { type: 'variable', key: '{dailyIncome}' },
    { type: 'text', value: ' 日收入 | ' },
    { type: 'variable', key: '{dailyConsumableCosts}' },
    { type: 'text', value: ' 日消耗 | ' },
    { type: 'variable', key: '{dailyProfit}' },
    { type: 'text', value: ' 日利润 | ' },
    { type: 'variable', key: '{exp}' },
    { type: 'text', value: ' 经验/时 | ' },
    { type: 'variable', key: '{deathCount}' },
    { type: 'text', value: ' 死亡' },
];

/**
 * Build the default combat stats chat template for a locale.
 * Returns a deep clone each call; callers may mutate freely.
 * @param {'en'|'zh'} [locale] - Defaults to the effective UI locale. Raw tags like 'zh-CN' are accepted
 *   (case-insensitive 'zh' prefix match); other values fall back to English.
 * @returns {Array<{type: string, value?: string, key?: string, label?: string}>}
 */
export function buildCombatStatsChatTemplate(locale = i18n.getLocale()) {
    const isZh = typeof locale === 'string' && locale.toLowerCase().startsWith('zh');
    const source = isZh ? COMBAT_STATS_CHAT_TEMPLATE_ZH : COMBAT_STATS_CHAT_TEMPLATE_EN;
    return source.map((item) => ({ ...item }));
}

/**
 * Resolve a setting's default, evaluating factory defaults at call time.
 * @param {Object} settingDef - Setting definition from settingsGroups
 * @returns {*} Resolved default value
 */
export function resolveSettingDefault(settingDef) {
    const d = settingDef?.default;
    return typeof d === 'function' ? d() : d;
}

/**
 * Normalize a stored template-setting value into template items.
 * Canonical storage shape is a JSON string of items; every reader of a
 * template setting must go through this helper so the shape contract has a
 * single implementation (raw arrays only exist as a legacy early-build shape).
 * @param {*} stored - Raw value from storage or an in-memory settings map
 * @returns {Array<{type: string, value?: string, key?: string, label?: string}>|null}
 *   Template items array, or null when the value does not encode items
 *   (plain-text fallbacks are reported as null, not wrapped).
 */
export function resolveTemplateItems(stored) {
    if (Array.isArray(stored)) {
        return stored;
    }
    if (typeof stored !== 'string') {
        return null;
    }
    try {
        const parsed = JSON.parse(stored);
        return Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

export const settingsGroups = {
    ironCow: {
        title: 'Iron Cow Mode',
        icon: '🐄',
        settings: {
            ironCow_enabled: {
                id: 'ironCow_enabled',
                label: 'Iron Cow Mode',
                type: 'checkbox',
                default: false,
                hidden: true,
                help: 'Disable all market and profit features for a no-marketplace playthrough.',
            },
        },
    },

    general: {
        title: 'General Settings',
        icon: '⚙️',
        settings: {
            chatCommands: {
                id: 'chatCommands',
                label: 'Enable chat commands (/item, /wiki, /market)',
                type: 'checkbox',
                default: true,
                help: 'Type /item, /wiki, or /market followed by an item name in chat. Example: /item radiant fiber',
            },
            chat_mentionTracker: {
                id: 'chat_mentionTracker',
                label: 'Show badge when mentioned in chat',
                type: 'checkbox',
                default: true,
                help: 'Displays a red badge on chat tabs when someone @mentions you',
            },
            chat_popOut: {
                id: 'chat_popOut',
                label: 'Enable Pop-out Chat Window button',
                type: 'checkbox',
                default: true,
                help: 'Adds a button to the chat panel to open chat in a separate browser window with multi-channel split view',
            },
            chatHistoryExtender: {
                id: 'chatHistoryExtender',
                label: 'Chat: Extend chat history',
                type: 'checkbox',
                default: true,
                help: 'Preserves messages that the game removes from the live buffer, keeping them visible above the live chat',
            },
            chatHistoryExtender_maxHistory: {
                id: 'chatHistoryExtender_maxHistory',
                label: 'Chat: Max messages to retain per tab',
                type: 'text',
                default: '150',
            },
            notificationLog: {
                id: 'notificationLog',
                label: 'Chat: Add Log tab',
                type: 'checkbox',
                default: true,
                help: 'Adds a Log tab to the chat panel logging item trades, level-ups, guild events, and other in-game toasts',
            },
            chat_24hrTimestamps: {
                id: 'chat_24hrTimestamps',
                label: 'Chat: Reformat message timestamps',
                type: 'checkbox',
                default: true,
                help: 'Reformats chat message timestamps using your Market date/time format settings instead of the browser default',
            },
            chat_messageSpacing: {
                id: 'chat_messageSpacing',
                label: 'Chat: Add spacing between name and message',
                type: 'checkbox',
                default: true,
                help: 'Adds breathing room between the sender name and message text in chat channels',
            },
            shop_maxBuyButton: {
                id: 'shop_maxBuyButton',
                label: "Shop: Add 'Max' buy buttons",
                type: 'checkbox',
                default: true,
                help: 'Adds a Max button to Shop, Task Shop, Labyrinth Shop, and Cowbell Store buy dialogs that fills in the most you can afford',
            },
            shopTokenValues: {
                id: 'shopTokenValues',
                label: 'Shop: Show value per token',
                type: 'checkbox',
                default: true,
                help: 'Shows the market value per token of each entry in the Dungeon, Labyrinth and Task shops and marks the best value for each token. Untradable capes show the cape base value setting, marked with an asterisk, and are never marked best.',
            },
            notificationLog_maxEntries: {
                id: 'notificationLog_maxEntries',
                label: 'Chat: Max notifications to keep',
                type: 'number',
                default: 100,
                min: 10,
                max: 1000,
                help: 'How many notifications to keep in history, per character. Filtering in the tab only changes what is shown, not what is stored.',
            },
            altClickNavigation: {
                id: 'altClickNavigation',
                label: 'Alt+click items to navigate to crafting/gathering or dictionary',
                type: 'checkbox',
                default: true,
                help: 'Hold Alt/Option and click any item to navigate to its crafting/gathering page, or item dictionary if not craftable',
            },
            tokenShopShortcuts: {
                id: 'tokenShopShortcuts',
                label: 'Add shop buttons to token item menus',
                type: 'checkbox',
                default: true,
                help: 'Adds a View Shop button to the item menu of dungeon, Labyrinth, task and guild tokens, like the Cowbell Store button on Cowbells',
            },
            collectionNavigation: {
                id: 'collectionNavigation',
                label: 'Add navigation buttons to collection items',
                type: 'checkbox',
                default: true,
                help: 'Adds View Action and Item Dictionary buttons when clicking collection items',
            },
            queueMonitor: {
                id: 'queueMonitor',
                label: 'Cross-character queue monitor',
                type: 'checkbox',
                default: false,
                help: 'Shows estimated queue time remaining for your other characters in a floating widget',
            },
            characterActivityStatus: {
                id: 'characterActivityStatus',
                label: 'Character Select: Show activity status',
                type: 'checkbox',
                default: true,
                help: 'On Character Select, shows what each character is expected to be doing and the earliest point they may need attention (action/queue end, materials, or offline cap)',
            },
        },
    },

    actionBar: {
        title: 'Action Bar',
        icon: '⚡',
        settings: {
            actionBar_enabled: {
                id: 'actionBar_enabled',
                label: 'Action bar: Enable action bar display',
                type: 'checkbox',
                default: true,
            },
            actionBar_compactWidth: {
                id: 'actionBar_compactWidth',
                label: 'Action bar: Compact width (800px limit)',
                type: 'checkbox',
                default: false,
                help: 'Limits action bar width to 800px. Useful for wide monitors.',
            },
            actionBar_showQueueCount: {
                id: 'actionBar_showQueueCount',
                label: 'Action bar: Queue/remaining count',
                type: 'checkbox',
                default: true,
            },
            actionBar_showActionDuration: {
                id: 'actionBar_showActionDuration',
                label: 'Action bar: Time per action (e.g. 14.94s/action)',
                type: 'checkbox',
                default: true,
            },
            actionBar_showActionsPerHour: {
                id: 'actionBar_showActionsPerHour',
                label: 'Action bar: Actions/hr and items/hr',
                type: 'checkbox',
                default: true,
            },
            actionBar_showTimeRemaining: {
                id: 'actionBar_showTimeRemaining',
                label: 'Action bar: Time remaining display',
                type: 'select',
                default: 'both',
                options: [
                    { value: 'both', label: 'Time remaining and completion ETA' },
                    { value: 'relative', label: 'Time remaining only' },
                    { value: 'absolute', label: 'Completion ETA only' },
                    { value: 'none', label: 'Neither' },
                ],
            },
            actionBar_showRecycleTime: {
                id: 'actionBar_showRecycleTime',
                label: 'Action bar: Transmute recycle time estimate',
                type: 'checkbox',
                default: true,
                help: 'Shows estimated total time accounting for self-return recycling during transmute actions',
            },
            actionBar_showProfit: {
                id: 'actionBar_showProfit',
                label: 'Action bar: Show current action profit',
                type: 'checkbox',
                default: false,
                help: 'Displays profit/hr and remaining profit for the current action (gathering and production)',
            },
            actionPanel_liveCountdown: {
                id: 'actionPanel_liveCountdown',
                label: 'Action bar: Live countdown timer',
                type: 'checkbox',
                default: false,
                help: 'Replaces the static time display on the action progress bar with a live countdown in seconds',
            },
        },
    },

    skillPageTiles: {
        title: 'Skill Page & Tiles',
        icon: '🗃️',
        settings: {
            actionPanel_showFilter: {
                id: 'actionPanel_showFilter',
                label: 'Skill page: Filter actions input',
                type: 'checkbox',
                default: true,
            },
            actionPanel_showSort: {
                id: 'actionPanel_showSort',
                label: 'Skill page: Sort button',
                type: 'checkbox',
                default: true,
            },
            actionPanel_showPricingMode: {
                id: 'actionPanel_showPricingMode',
                label: 'Skill page: Pricing mode button',
                type: 'checkbox',
                default: true,
            },
            actionPanel_showCraftToggle: {
                id: 'actionPanel_showCraftToggle',
                label: 'Skill page: Craft toggle button',
                type: 'checkbox',
                default: true,
            },
            actionPanel_showSellTaxToggle: {
                id: 'actionPanel_showSellTaxToggle',
                label: 'Skill page: Sell tax toggle button',
                type: 'checkbox',
                default: true,
            },
            actionPanel_showProfitPerHour_gathering: {
                id: 'actionPanel_showProfitPerHour_gathering',
                label: 'Action page: Show profit/hr on gathering tiles',
                type: 'checkbox',
                default: true,
                help: 'Displays profit/hr on gathering action tiles (Foraging, Woodcutting, etc.)',
            },
            actionPanel_showProfitPerHour_production: {
                id: 'actionPanel_showProfitPerHour_production',
                label: 'Action page: Show profit/hr on production tiles',
                type: 'checkbox',
                default: true,
                help: 'Displays profit/hr on production action tiles (Crafting, Tailoring, etc.)',
            },
            actionPanel_showExpPerHour_gathering: {
                id: 'actionPanel_showExpPerHour_gathering',
                label: 'Action page: Show exp/hr on gathering tiles',
                type: 'checkbox',
                default: true,
                help: 'Displays exp/hr on gathering action tiles (Foraging, Woodcutting, etc.)',
            },
            actionPanel_showExpPerHour_production: {
                id: 'actionPanel_showExpPerHour_production',
                label: 'Action page: Show exp/hr on production tiles',
                type: 'checkbox',
                default: true,
                help: 'Displays exp/hr on production action tiles (Crafting, Tailoring, etc.)',
            },
            actionPanel_hideNegativeProfit: {
                id: 'actionPanel_hideNegativeProfit',
                label: 'Action panel: Hide actions with negative profit',
                type: 'checkbox',
                default: false,
                help: 'Hides action panels that would result in a loss (negative profit/hr)',
            },
            inventoryCountDisplay: {
                id: 'inventoryCountDisplay',
                label: 'Action panels: Show current inventory count of output item',
                type: 'checkbox',
                default: true,
                help: 'Shows how many of the output item you currently own, on action tiles and in the action detail panel',
            },
            actions_pinnedPage: {
                id: 'actions_pinnedPage',
                label: 'Pinned actions: Enable pinned actions page and pin icons',
                type: 'checkbox',
                default: true,
                help: 'Adds a Pinned button to the left nav bar showing all pinned actions, and shows pin icons on action tiles.',
            },
        },
    },

    actionPanel: {
        title: 'Action Panel',
        icon: '📄',
        settings: {
            actionPanel_totalTime_quickInputs: {
                id: 'actionPanel_totalTime_quickInputs',
                label: 'Action panel: Quick input buttons (hours, count presets, Max)',
                type: 'checkbox',
                default: true,
            },
            actionPanel_quickInputs_countPresets: {
                id: 'actionPanel_quickInputs_countPresets',
                label: 'Action panel: Custom count presets (comma-separated, e.g. 100,1000,1000000)',
                type: 'text',
                default: '',
            },
            actionPanel_quickInputs_hourPresets: {
                id: 'actionPanel_quickInputs_hourPresets',
                label: 'Action panel: Custom hour presets (comma-separated, e.g. 0.5,1,24,168,720)',
                type: 'text',
                default: '',
            },
            actionPanel_foragingTotal: {
                id: 'actionPanel_foragingTotal',
                label: 'Action panel: Overall profit for multi-outcome foraging',
                type: 'checkbox',
                default: true,
            },
            actionPanel_outputTotals: {
                id: 'actionPanel_outputTotals',
                label: 'Action panel: Show total expected outputs below per-action outputs',
                type: 'checkbox',
                default: true,
                help: 'Displays calculated totals when you enter a quantity in the action input',
            },
            actionPanel_maxProduceable: {
                id: 'actionPanel_maxProduceable',
                label: 'Action panel: Show max produceable count on crafting actions',
                type: 'checkbox',
                default: true,
                help: 'Displays how many items you can make based on current inventory',
            },
            actionPanel_showProfitDetail: {
                id: 'actionPanel_showProfitDetail',
                label: 'Action panel: Show profitability detail',
                type: 'checkbox',
                default: true,
                help: 'Displays the profitability breakdown section inside gathering, production, and alchemy action panels',
            },
            actionPanel_showLevelProgress: {
                id: 'actionPanel_showLevelProgress',
                label: 'Action panel: Show level progress',
                type: 'checkbox',
                default: true,
                help: 'Displays XP and level progress estimates inside action panels, including the Alchemy panel',
            },
            actionPanel_showSpeedTime: {
                id: 'actionPanel_showSpeedTime',
                label: 'Action panel: Show action speed & time',
                type: 'checkbox',
                default: true,
                help: 'Displays speed breakdown, efficiency, and total time inside action panels, including the Alchemy panel',
            },
            requiredMaterials: {
                id: 'requiredMaterials',
                label: 'Action panel: Show total required and missing materials',
                type: 'checkbox',
                default: true,
                help: 'Displays total materials needed and shortfall when entering quantity',
            },
            actionPanel_enhanceMatLimitProtections: {
                id: 'actionPanel_enhanceMatLimitProtections',
                label: 'Enhancement material limit: Include protection items',
                type: 'checkbox',
                default: true,
                help: 'When enabled, protection item availability is factored into the material limit estimate. Disable to see material limit based only on enhancement materials.',
            },
        },
    },

    actionQueue: {
        title: 'Action Queue',
        icon: '📌',
        settings: {
            actionQueue: {
                id: 'actionQueue',
                label: 'Queued actions: Show total time and completion time',
                type: 'checkbox',
                default: true,
            },
            actionQueue_showValue: {
                id: 'actionQueue_showValue',
                label: 'Queued actions: Show profit/value for queued actions',
                type: 'checkbox',
                default: true,
            },
            actionQueue_valueMode: {
                id: 'actionQueue_valueMode',
                label: 'Queued actions: Value calculation mode',
                type: 'select',
                default: 'profit',
                options: [
                    { value: 'profit', label: 'Total Profit (revenue - all costs)' },
                    { value: 'estimated_value', label: 'Estimated Value (revenue after tax)' },
                ],
                help: 'Choose how to calculate the total value for queued actions. Profit shows net earnings after materials and drinks. Estimated Value shows gross revenue after market tax (always positive).',
            },
            actionQueue_completionTimeStyle: {
                id: 'actionQueue_completionTimeStyle',
                label: 'Queued actions: Completion display',
                type: 'select',
                default: 'absolute',
                options: [
                    { value: 'absolute', label: 'Clock time only (Complete at 14:32 or 2:32 PM)' },
                    { value: 'relative', label: 'Cumulative duration only (Complete in 3h 40m)' },
                    { value: 'both', label: 'Both' },
                ],
                help: 'How queued-action completion is shown in the Queued Actions popup and hover tooltip. Clock times follow the 12/24-hour and date order set under Market: Time format and Date format for date/time display.',
            },
        },
    },

    alchemy: {
        title: 'Alchemy',
        icon: '⚗️',
        settings: {
            alchemy_profitDisplay: {
                id: 'alchemy_profitDisplay',
                label: 'Alchemy panel: Show profit calculator',
                type: 'checkbox',
                default: true,
                help: 'Displays profit/hour and profit/day for alchemy actions based on success rate and market prices',
            },
            alchemy_bestItems: {
                id: 'alchemy_bestItems',
                label: 'Alchemy panel: Show best items button',
                type: 'checkbox',
                default: true,
                help: 'Adds a button to see items ranked by profit or XP for each alchemy type.',
            },
            alchemy_transmuteHistory: {
                id: 'alchemy_transmuteHistory',
                label: 'Alchemy panel: Track and view transmute session history',
                type: 'checkbox',
                default: true,
                help: 'Records transmutation sessions and displays history in a viewer tab in the Alchemy panel',
            },
            alchemy_coinifyHistory: {
                id: 'alchemy_coinifyHistory',
                label: 'Alchemy panel: Track and view coinify session history',
                type: 'checkbox',
                default: true,
                help: 'Records coinify sessions and displays history in a viewer tab in the Alchemy panel',
            },
            alchemy_decomposeHistory: {
                id: 'alchemy_decomposeHistory',
                label: 'Alchemy panel: Track and view decompose session history',
                type: 'checkbox',
                default: true,
                help: 'Records decompose sessions and displays history in a viewer tab in the Alchemy panel',
            },
            alchemy_actionProtection: {
                id: 'alchemy_actionProtection',
                label: 'Alchemy panel: Protect categories from accidental alchemy actions',
                type: 'checkbox',
                default: true,
                help: 'Blocks alchemy action buttons for 3 seconds when the selected item belongs to a protected category. A shield icon appears in the alchemy panel to configure protected categories.',
            },
            alchemyItemDimming: {
                id: 'alchemyItemDimming',
                label: 'Alchemy panel: Dim items requiring higher level',
                type: 'checkbox',
                default: true,
            },
            alchemyBestItems_prefillLevelFilter: {
                id: 'alchemyBestItems_prefillLevelFilter',
                label: 'Alchemy panel: Pre-fill Best Items max level from current skill level',
                type: 'checkbox',
                default: false,
                help: 'When opening Best Items, sets the max level filter to your current Alchemy skill level. Off by default - alchemy has no hard level requirement (being under-leveled only lowers success rate, which profit/hr already accounts for), so the highest-profit item may genuinely be above your level.',
            },
        },
    },

    missingMaterials: {
        title: 'Missing Materials & Crafting Plan',
        icon: '🛒',
        settings: {
            actions_missingMaterialsButton: {
                id: 'actions_missingMaterialsButton',
                label: 'Show "Missing Mats Marketplace" button on production and alchemy panels',
                type: 'checkbox',
                default: true,
                help: 'Adds button to production and alchemy panels that opens marketplace with tabs for missing materials',
            },
            actions_missingMaterialsButton_ignoreQueue: {
                id: 'actions_missingMaterialsButton_ignoreQueue',
                label: 'Ignore queued actions when calculating missing materials',
                type: 'checkbox',
                default: false,
                help: 'When enabled, missing materials calculation only considers current action request, ignoring materials already reserved by queued actions. Default (off) accounts for queue.',
            },
            actions_budgetCalculator: {
                id: 'actions_budgetCalculator',
                label: 'Action panel: Budget calculator',
                type: 'checkbox',
                default: true,
                help: 'Adds a budget input below the Missing Mats button. Enter a gold budget (e.g. 50m) to calculate how many units you can produce by buying missing tradeable materials at ask price.',
            },
            actions_costSummary: {
                id: 'actions_costSummary',
                label: 'Action panel: Show cost summary',
                type: 'checkbox',
                default: true,
                help: 'Compact 4-line cost comparison for the selected produce quantity: direct recipe cost, missing direct mats, best crafting plan, and finished item market price.',
            },
            actionPanel_bestCraftingPlan: {
                id: 'actionPanel_bestCraftingPlan',
                label: 'Action panel: Show best crafting plan',
                type: 'checkbox',
                default: true,
                help: 'Shows the cheapest way to obtain a crafted item by comparing buy vs craft at each material tier.',
            },
            actionPanel_craftingPlanBuyIntermediates: {
                id: 'actionPanel_craftingPlanBuyIntermediates',
                label: 'Action panel: Crafting plan buys raw materials only',
                type: 'checkbox',
                default: false,
                help: 'Always craft items that have a recipe — only buy uncraftable raw materials from the market.',
            },
            actionPanel_craftingPlanNoProcessing: {
                id: 'actionPanel_craftingPlanNoProcessing',
                label: 'Action panel: Crafting plan no processing',
                type: 'checkbox',
                default: false,
                help: 'Only craft the final item — buy all sub-materials from the market instead of processing them yourself.',
            },
            actionPanel_craftingPlanTaskMode: {
                id: 'actionPanel_craftingPlanTaskMode',
                label: 'Action panel: Crafting plan task mode',
                type: 'checkbox',
                default: false,
                help: 'Forces the final craft step (for task credit) but allows buying intermediate materials if cheaper.',
            },
            actionPanel_craftingPlanUseEquipped: {
                id: 'actionPanel_craftingPlanUseEquipped',
                label: 'Action panel: Crafting plan uses your equipped item for upgrades',
                type: 'checkbox',
                default: true,
                help: 'When an upgrade needs an item you are wearing, or hold as an enhanced copy, leaves it out of the shopping list and crafting steps.',
            },
            actionPanel_craftingPlanTimeCost: {
                id: 'actionPanel_craftingPlanTimeCost',
                label: 'Action panel: Crafting plan time cost',
                type: 'checkbox',
                default: false,
                help: 'Factor in the time cost of crafting when deciding buy vs craft. Uses your gold/hr value to determine if crafting is worth your time.',
            },
            actionPanel_craftingPlanGoldPerHour: {
                id: 'actionPanel_craftingPlanGoldPerHour',
                label: 'Action panel: Crafting plan gold/hr value',
                type: 'number',
                default: 0,
                help: 'Your time value in gold per hour. Used to calculate if crafting intermediates is worth the time. Set to your typical hourly profit (e.g., 500000).',
            },
            actionPanel_craftingPlanMatchQuantity: {
                id: 'actionPanel_craftingPlanMatchQuantity',
                label: 'Action panel: Crafting plan matches action quantity',
                type: 'checkbox',
                default: false,
                help: 'Scale the Best Crafting Plan (shopping list, craft steps, totals) to the quantity entered in the action panel instead of always planning for 1.',
            },
            actions_artisanMaterialMode: {
                id: 'actions_artisanMaterialMode',
                label: 'Missing materials: Artisan requirement mode',
                type: 'select',
                default: 'expected',
                options: [
                    { value: 'expected', label: 'Expected value (average)' },
                    { value: 'worst-case', label: 'Worst-case per action (ceil per craft)' },
                    { value: 'hybrid', label: 'Hybrid (ceil below 100 actions, average at 100+)' },
                ],
                help: 'Choose how missing materials accounts for Artisan Tea reductions when suggesting what to buy.',
            },
        },
    },

    lootLog: {
        title: 'Loot Log',
        icon: '📦',
        settings: {
            lootLogStats: {
                id: 'lootLogStats',
                label: 'Loot Log Statistics',
                type: 'checkbox',
                default: true,
                help: 'Display total value, average time, and daily output in loot logs',
            },
            lootLogHistory: {
                id: 'lootLogHistory',
                label: 'Loot Log: Persist and display historical entries',
                type: 'checkbox',
                default: true,
                help: 'Saves loot log entries and displays older entries below current ones in the loot log panel',
            },
        },
    },

    tooltips: {
        title: 'Item Tooltip Enhancements',
        icon: '💬',
        settings: {
            itemTooltip_prices: {
                id: 'itemTooltip_prices',
                label: 'Show market ask and bid prices',
                type: 'checkbox',
                default: true,
            },
            itemTooltip_effectivePrices: {
                id: 'itemTooltip_effectivePrices',
                label: 'Show effective (after-tax) prices',
                type: 'checkbox',
                default: false,
                help: 'Shows what you actually receive after the 4% marketplace tax next to ask/bid prices in item tooltips',
            },
            itemTooltip_decomposeValue: {
                id: 'itemTooltip_decomposeValue',
                label: 'Show decompose value',
                type: 'checkbox',
                default: false,
                help: 'Shows the market value of what you would get from decomposing this item (ask/bid), below the Price line. This is a raw value of the components only - not netted against catalyst/coin costs or the 60% success rate - so you can compare it directly against selling the item outright.',
            },
            itemTooltip_enhancingHourlyRate: {
                id: 'itemTooltip_enhancingHourlyRate',
                label: 'Target hourly rate for enhancing (e.g. 50m)',
                type: 'text',
                default: '',
                help: 'Adds a minimum sell price to the enhancement tooltip that covers total cost plus this rate for time spent. Leave blank to disable.',
            },
            itemTooltip_enhancingHourlyRateTax: {
                id: 'itemTooltip_enhancingHourlyRateTax',
                label: 'Include marketplace tax in minimum sell price',
                type: 'checkbox',
                default: false,
                help: 'Accounts for the 4% marketplace seller tax so listing at minimum sell still nets your target rate after tax',
            },
            itemTooltip_artisanPrices: {
                id: 'itemTooltip_artisanPrices',
                label: 'Adjust tooltip prices for Artisan Tea reduction',
                type: 'checkbox',
                default: true,
                help: 'When viewing a recipe on an action panel, adjusts the total price to reflect actual material cost after Artisan Tea reduction',
            },
            itemTooltip_profit: {
                id: 'itemTooltip_profit',
                label: 'Show production cost and profit',
                type: 'checkbox',
                default: true,
            },
            itemTooltip_detailedProfit: {
                id: 'itemTooltip_detailedProfit',
                label: 'Show detailed materials breakdown in profit display',
                type: 'checkbox',
                default: false,
                help: 'Shows material costs table with Ask/Bid prices, actions/hour, and profit breakdown',
            },
            itemTooltip_craftCostSubMaterials: {
                id: 'itemTooltip_craftCostSubMaterials',
                label: 'Craft cost includes crafting sub-materials',
                type: 'checkbox',
                default: true,
                help: 'Enhancement tooltips and the item tooltip\'s "Best plan" line price crafted items by buying or crafting each ingredient, whichever is cheaper, all the way down. When off, only the recipe\'s direct inputs are counted. The profit/hr figure always uses the direct-input total.',
            },
            itemTooltip_multiActionProfit: {
                id: 'itemTooltip_multiActionProfit',
                label: 'Show profit comparison for all item actions',
                type: 'checkbox',
                default: false,
                help: 'Displays best profit/hr highlighted, with other alternative actions (craft, coinify, decompose, transmute) summarized below',
            },
            itemTooltip_expectedValue: {
                id: 'itemTooltip_expectedValue',
                label: 'Show expected value for openable containers',
                type: 'checkbox',
                default: true,
            },
            expectedValue_showDrops: {
                id: 'expectedValue_showDrops',
                label: 'Expected value drop display',
                type: 'select',
                default: 'All',
                options: [
                    { value: 'Top 5', label: 'Top 5' },
                    { value: 'Top 10', label: 'Top 10' },
                    { value: 'All', label: 'All Drops' },
                    { value: 'None', label: 'Summary Only' },
                ],
            },
            expectedValue_respectPricingMode: {
                id: 'expectedValue_respectPricingMode',
                label: 'Use pricing mode for expected value calculations',
                type: 'checkbox',
                default: true,
            },
            expectedValue_includeCowbells: {
                id: 'expectedValue_includeCowbells',
                label: 'Include cowbell value in expected value calculations',
                type: 'checkbox',
                default: true,
            },
            expectedValue_otherSideFallback: {
                id: 'expectedValue_otherSideFallback',
                label: 'Opened Loot: price a drop with no bid at its ask (and no ask at its bid)',
                type: 'checkbox',
                default: true,
                help: 'When a drop has no price on the side used for selling, Opened Loot values it at the other side of the market instead of leaving Expected partial and Luck blank. Asking prices are optimistic for something you would have to sell.',
            },
            showConsumTips: {
                id: 'showConsumTips',
                label: 'HP/MP consumables: Restore speed, cost performance',
                type: 'checkbox',
                default: true,
            },
            itemTooltip_consumption: {
                id: 'itemTooltip_consumption',
                label: 'Item tooltips: How long the item lasts under your running action, queue, drinks, and combat',
                type: 'checkbox',
                default: false,
                help: 'Adds a line to the tooltip of anything your current activity uses up. Materials are checked against the running action and the queue, slotted skilling teas and coffees against their remaining time, and combat food against the use rate Combat Stats has measured while you are fighting. Nothing is shown when the result cannot be worked out reliably, and ~ marks figures that rest on an assumption (alchemy catalysts and combat use).',
            },
            dungeonTokenTooltips: {
                id: 'dungeonTokenTooltips',
                label: 'Currency tooltips: Show shop values for tokens, seals, and cowbells',
                type: 'checkbox',
                default: true,
            },
            itemTooltip_gathering: {
                id: 'itemTooltip_gathering',
                label: 'Show gathering sources and profit',
                type: 'checkbox',
                default: true,
                help: 'Shows gathering actions that produce this item (foraging, woodcutting, milking)',
            },
            itemTooltip_gatheringRareDrops: {
                id: 'itemTooltip_gatheringRareDrops',
                label: 'Show rare gathering drops in item tooltips',
                type: 'checkbox',
                default: true,
                help: "When you hover an item, also list the gathering zones where it is a rare drop (under 1%), shown as items per day. For example, hovering Thread of Expertise lists Asteroid Belt. Requires 'Show gathering sources and profit'.",
            },
            itemTooltip_abilityStatus: {
                id: 'itemTooltip_abilityStatus',
                label: 'Show ability book status',
                type: 'checkbox',
                default: true,
                help: 'Shows whether ability is learned and current level/progress on ability book tooltips',
            },
            abilityTooltip_effectiveTiming: {
                id: 'abilityTooltip_effectiveTiming',
                label: 'Show effective cooldown/cast time (with your stats)',
                type: 'checkbox',
                default: true,
                help: 'Computes actual Cooldown/Cast Time from your current Ability Haste, Cast Speed, and Attack level, and shows it on ability tooltips when different from the base value.',
            },
            itemTooltip_enhancementMilestones: {
                id: 'itemTooltip_enhancementMilestones',
                label: 'Show enhancement milestones (+5/+7/+10/+12)',
                type: 'checkbox',
                default: false,
                help: 'Shows expected cost and XP to reach +5, +7, +10, and +12 on unenhanced equipment tooltips',
            },
            itemTooltip_enhancementPath: {
                id: 'itemTooltip_enhancementPath',
                label: 'Show enhancement path on enhanced items',
                type: 'checkbox',
                default: true,
                help: 'Shows the optimal enhancement path cost breakdown when hovering over enhanced (+1 to +20) items',
            },
            itemTooltip_pinTop: {
                id: 'itemTooltip_pinTop',
                label: 'Pin tooltips to top-center of screen',
                type: 'checkbox',
                default: false,
                help: 'Forces item tooltips to always appear centered at the top of the screen instead of near the hovered item',
            },
            itemTooltip_hideInEnhanceSelector: {
                id: 'itemTooltip_hideInEnhanceSelector',
                label: 'Hide tooltip extras in enhance item selector',
                type: 'checkbox',
                default: false,
                help: 'Suppresses injected tooltip content (prices, profit, milestones) when browsing items in the enhancement selector',
            },
            itemDictionary_transmuteRates: {
                id: 'itemDictionary_transmuteRates',
                label: 'Item Dictionary: Show transmutation success rates',
                type: 'checkbox',
                default: true,
                help: 'Displays success rate percentages in the "Transmuted From (Alchemy)" section',
            },
            itemDictionary_transmuteIncludeBaseRate: {
                id: 'itemDictionary_transmuteIncludeBaseRate',
                label: 'Item Dictionary: Include base success rate in transmutation percentages',
                type: 'checkbox',
                default: true,
                help: 'When enabled, shows total probability (base rate × drop rate). When disabled, shows conditional probability (drop rate only, matching "Transmutes Into" section)',
            },
        },
    },

    enhancementSimulator: {
        title: 'Enhancement Simulator Settings',
        icon: '✨',
        settings: {
            enhanceSim: {
                id: 'enhanceSim',
                label: 'Show enhancement simulator calculations',
                type: 'checkbox',
                default: true,
            },
            enhanceSim_showConsumedItemsDetail: {
                id: 'enhanceSim_showConsumedItemsDetail',
                label: 'Enhancement tooltips: Show detailed breakdown for consumed items',
                type: 'checkbox',
                default: false,
                help: "When enabled, shows base/materials/protection breakdown for each consumed item in Philosopher's Mirror calculations",
            },
            enhanceSim_baseItemCraftingCost: {
                id: 'enhanceSim_baseItemCraftingCost',
                label: 'Enhancement path: Use crafting cost for base item if cheaper',
                type: 'checkbox',
                default: false,
                help: 'When enabled, uses the lower of crafting cost or market price for the base item and for copies of it used as protection in enhancement path calculations, applied independently to both the Ask and Bid columns',
            },
            enhanceSim_autoTargetLevel: {
                id: 'enhanceSim_autoTargetLevel',
                label: 'Enhancement: Auto-fill target level on panel open (0 = disabled)',
                type: 'number',
                default: 0,
                min: 0,
                max: 20,
                help: "When non-zero, automatically sets the Target Level input to this value whenever you open an item's enhancement panel. Re-applies each time you switch items.",
            },
            enhanceSim_autoProtectFrom: {
                id: 'enhanceSim_autoProtectFrom',
                label: 'Enhancement: Auto-fill optimal protect-from level when protection item is set',
                type: 'checkbox',
                default: false,
                help: 'When enabled, automatically fills the Protect From Level input with the optimal (cheapest) value whenever a protection item is placed in the slot.',
            },
            enhanceSim_autoDetect: {
                id: 'enhanceSim_autoDetect',
                label: 'Auto-detect your stats (false = use settings below)',
                type: 'checkbox',
                default: false,
                help: 'Most players should leave this off to see realistic professional enhancer costs',
            },
            enhanceSim_protectionMarketplaceButton: {
                id: 'enhanceSim_protectionMarketplaceButton',
                label: 'Protection item picker: Show "Buy Cheapest" marketplace button',
                type: 'checkbox',
                default: true,
                help: 'Adds a button to the Protection item selector popup in the Enhancing panel that navigates to the Marketplace for the cheapest available protection option',
            },
            // --- ENHANCING ---
            enhanceSim_enhancingLevel: {
                id: 'enhanceSim_enhancingLevel',
                label: 'Enhancing skill level',
                type: 'number',
                default: 140,
                min: 1,
                max: 200,
                help: 'Default: 140 (professional enhancer level)',
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_houseLevel: {
                id: 'enhanceSim_houseLevel',
                label: 'Observatory house room level',
                type: 'number',
                default: 8,
                min: 0,
                max: 8,
                help: 'Default: 8 (max level)',
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_achievement: {
                id: 'enhanceSim_achievement',
                label: 'Achievement bonus (+0.2%)',
                type: 'checkbox',
                default: false,
                help: 'Include enhancing achievement success bonus',
                disabledBy: 'enhanceSim_autoDetect',
            },
            // --- GEAR (compact rows: checkbox + optional tier + enhancement level) ---
            enhanceSim_gear_enhancer: {
                id: 'enhanceSim_gear_enhancer',
                label: 'Enhancer',
                type: 'enhanceGear',
                default: { enabled: true, tier: 'celestial', level: 13 },
                tiers: [
                    { value: 'cheese', label: 'Cheese' },
                    { value: 'verdant', label: 'Verdant' },
                    { value: 'azure', label: 'Azure' },
                    { value: 'burble', label: 'Burble' },
                    { value: 'crimson', label: 'Crimson' },
                    { value: 'rainbow', label: 'Rainbow' },
                    { value: 'holy', label: 'Holy' },
                    { value: 'celestial', label: 'Celestial' },
                ],
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_gear_gloves: {
                id: 'enhanceSim_gear_gloves',
                label: 'Gloves',
                type: 'enhanceGear',
                default: { enabled: true, level: 10 },
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_gear_top: {
                id: 'enhanceSim_gear_top',
                label: 'Top',
                type: 'enhanceGear',
                default: { enabled: true, level: 10 },
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_gear_bottoms: {
                id: 'enhanceSim_gear_bottoms',
                label: 'Bottoms',
                type: 'enhanceGear',
                default: { enabled: true, level: 10 },
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_gear_neck: {
                id: 'enhanceSim_gear_neck',
                label: 'Neck',
                type: 'enhanceGear',
                default: { enabled: true, tier: 'philo', level: 10 },
                tiers: [
                    { value: 'philo', label: 'Philo' },
                    { value: 'speed', label: 'Speed' },
                ],
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_gear_ring: {
                id: 'enhanceSim_gear_ring',
                label: 'Ring',
                type: 'enhanceGear',
                default: { enabled: true, tier: 'philo', level: 10 },
                tiers: [
                    { value: 'philo', label: 'Philo' },
                    { value: 'rarefind', label: 'Rare Find' },
                ],
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_gear_earring: {
                id: 'enhanceSim_gear_earring',
                label: 'Earring',
                type: 'enhanceGear',
                default: { enabled: true, tier: 'philo', level: 10 },
                tiers: [
                    { value: 'philo', label: 'Philo' },
                    { value: 'rarefind', label: 'Rare Find' },
                ],
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_gear_cape: {
                id: 'enhanceSim_gear_cape',
                label: 'Cape',
                type: 'enhanceGear',
                default: { enabled: true, tier: 'normal', level: 5 },
                tiers: [
                    { value: 'normal', label: 'Normal' },
                    { value: 'refined', label: 'Refined' },
                ],
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_gear_guzzling: {
                id: 'enhanceSim_gear_guzzling',
                label: 'Guzzling',
                type: 'enhanceGear',
                default: { enabled: true, level: 10 },
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_gear_charm: {
                id: 'enhanceSim_gear_charm',
                label: 'Charm',
                type: 'enhanceGear',
                default: { enabled: true, tier: 'grandmaster', level: 0 },
                tiers: [
                    { value: 'trainee', label: 'Trainee' },
                    { value: 'basic', label: 'Basic' },
                    { value: 'advanced', label: 'Advanced' },
                    { value: 'expert', label: 'Expert' },
                    { value: 'master', label: 'Master' },
                    { value: 'grandmaster', label: 'Grandmaster' },
                ],
                disabledBy: 'enhanceSim_autoDetect',
            },
            // --- BUFFS ---
            enhanceSim_tea: {
                id: 'enhanceSim_tea',
                label: 'Enhancing tea',
                type: 'select',
                default: 'ultra',
                options: [
                    { value: 'none', label: 'None' },
                    { value: 'basic', label: 'Enhancing Tea (+3)' },
                    { value: 'super', label: 'Super Enhancing Tea (+6)' },
                    { value: 'ultra', label: 'Ultra Enhancing Tea (+8)' },
                ],
                help: 'Enhancing tea provides skill level bonus',
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_blessedTea: {
                id: 'enhanceSim_blessedTea',
                label: 'Blessed Tea active',
                type: 'checkbox',
                default: true,
                help: 'Professional enhancers use this to reduce attempts',
                disabledBy: 'enhanceSim_autoDetect',
            },
            enhanceSim_communityBuff: {
                id: 'enhanceSim_communityBuff',
                label: 'Community Buff',
                type: 'enhanceGear',
                default: { enabled: true, level: 1 },
                help: 'Enhancing speed community buff. Checked = auto-detect from game.',
                checkedMeansAuto: true,
                disabledBy: 'enhanceSim_autoDetect',
            },
        },
    },

    enhancementTracker: {
        title: 'Enhancement Tracker',
        icon: '📊',
        settings: {
            enhancementTracker: {
                id: 'enhancementTracker',
                label: 'Enable Enhancement Tracker',
                type: 'checkbox',
                default: false,
                help: 'Track enhancement attempts, costs, and statistics',
            },
            enhancementTracker_showOnlyOnEnhancingScreen: {
                id: 'enhancementTracker_showOnlyOnEnhancingScreen',
                label: 'Show tracker only on Enhancing screen',
                type: 'checkbox',
                default: false,
                help: 'Hide tracker when not on the Enhancing screen',
            },
            enhancementXPH: {
                id: 'enhancementXPH',
                label: 'Enhancement: XPH calculator',
                type: 'checkbox',
                default: true,
                help: 'Ranks all enhanceable items by expected XP per hour at your current stats',
            },
            enhancementXPH_maxLevel: {
                id: 'enhancementXPH_maxLevel',
                label: 'Enhancement XPH: Default max enhancement level (1–20)',
                type: 'text',
                default: '6',
            },
            enhancementXPH_protectFrom: {
                id: 'enhancementXPH_protectFrom',
                label: 'Enhancement XPH: Default protect from level (0 = no protection)',
                type: 'text',
                default: '0',
            },
        },
    },

    riskOfRuin: {
        title: 'Risk of Ruin',
        icon: '🎲',
        settings: {
            riskOfRuin: {
                id: 'riskOfRuin',
                label: 'Enable Risk of Ruin calculator',
                type: 'checkbox',
                default: true,
                help: 'Adds a standalone calculator estimating the chance of hitting 0 gold before reaching a target number of dungeon chests, alchemy Transmute actions, or an enhancement level.',
            },
            riskOfRuin_trials: {
                id: 'riskOfRuin_trials',
                label: 'Risk of Ruin: Monte Carlo trial count',
                type: 'text',
                default: '10000',
                help: 'Higher trial counts give a more precise probability estimate at the cost of a slower calculation.',
            },
        },
    },

    marketplace: {
        title: 'Marketplace',
        icon: '🏪',
        settings: {
            sellQueue: {
                id: 'sellQueue',
                label: 'Sell Queue (Shift+RightClick inventory items)',
                type: 'checkbox',
                default: true,
                help: 'Shift+RightClick an inventory item to open the marketplace and create a tab for it. Tabs close automatically when the item sells out.',
            },
            networkAlert: {
                id: 'networkAlert',
                label: 'Show alert when market price data cannot be fetched',
                type: 'checkbox',
                default: true,
            },
            marketFilter: {
                id: 'marketFilter',
                label: 'Marketplace: Filter by level, class, slot',
                type: 'checkbox',
                default: true,
            },
            marketSort: {
                id: 'marketSort',
                label: 'Marketplace: Sort items by profitability',
                type: 'checkbox',
                default: true,
                help: 'Adds a button to sort marketplace items by profit/hour. Items without profit data (drop-only) appear at the end.',
            },
            fillMarketOrderPrice: {
                id: 'fillMarketOrderPrice',
                label: 'Auto-fill marketplace orders with optimal price',
                type: 'checkbox',
                default: true,
            },
            market_autoFillSellStrategy: {
                id: 'market_autoFillSellStrategy',
                label: 'Auto-fill sell price strategy',
                type: 'select',
                default: 'match',
                options: [
                    { value: 'match', label: 'Match best sell price' },
                    { value: 'undercut', label: 'One price step below best sell price' },
                ],
                help: 'When creating sell listings, choose whether to match or undercut the current best sell price',
            },
            market_autoFillBuyStrategy: {
                id: 'market_autoFillBuyStrategy',
                label: 'Auto-fill buy price strategy',
                type: 'select',
                default: 'outbid',
                options: [
                    { value: 'outbid', label: 'One price step above best buy price' },
                    { value: 'match', label: 'Match best buy price' },
                    { value: 'undercut', label: 'One price step below best buy price' },
                ],
                help: 'When creating buy listings, choose whether to outbid, match, or undercut the current best buy price',
            },
            market_autoClickMax: {
                id: 'market_autoClickMax',
                label: 'Auto-click Max button on sell listing dialogs',
                type: 'checkbox',
                default: true,
                help: 'Automatically clicks the Max button in the quantity field when opening Sell listing dialogs',
            },
            market_quickInputButtons: {
                id: 'market_quickInputButtons',
                label: 'Marketplace: Quick input buttons on order dialogs',
                type: 'checkbox',
                default: true,
                help: 'Adds 10, 100, 1000 preset quantity buttons to buy/sell dialogs',
            },
            market_quickInputButtons_presets: {
                id: 'market_quickInputButtons_presets',
                label: 'Marketplace: Custom quick input presets',
                type: 'text',
                default: '',
                help: 'Comma-separated preset values (e.g. 50,500,5000). Leave blank for defaults (10, 100, 1000). Max 8 values.',
            },
            market_multiplierButtons: {
                id: 'market_multiplierButtons',
                label: 'Marketplace: ÷2 and ×2 buttons on order dialogs',
                type: 'checkbox',
                default: true,
                help: 'Adds ÷2 and ×2 buttons to the price and quantity rows in buy/sell dialogs',
            },
            market_showOwnedInBuyModal: {
                id: 'market_showOwnedInBuyModal',
                label: 'Marketplace: Show owned count in buy dialogs',
                type: 'checkbox',
                default: true,
                help: 'Displays how many of the item you currently own in Buy Now and Buy Listing modals',
            },
            market_instantOrderGap: {
                id: 'market_instantOrderGap',
                label: 'Marketplace: Warn when Buy Now / Sell Now is more than one price step from the best listing',
                type: 'checkbox',
                default: true,
                help: 'Adds a line to Buy Now and Sell Now dialogs when the best sell offer and best buy offer are two or more price steps apart, with what the gap costs per item and for the quantity entered',
            },
            market_marketplaceShortcuts: {
                id: 'market_marketplaceShortcuts',
                label: 'Marketplace: Show "Marketplace Action" button on item menus',
                type: 'checkbox',
                default: true,
                help: 'Adds a Marketplace Action dropdown to item menus with Sell Now, Buy Now, and listing shortcuts',
            },
            market_visibleItemCount: {
                id: 'market_visibleItemCount',
                label: 'Market: Show inventory count on items',
                type: 'checkbox',
                default: true,
                help: 'Displays how many of each item you own when browsing the market',
            },
            market_visibleItemCountOpacity: {
                id: 'market_visibleItemCountOpacity',
                label: 'Market: Opacity for items not in inventory',
                type: 'slider',
                default: 0.25,
                min: 0,
                max: 1,
                step: 0.05,
                help: 'How transparent item tiles appear when you own zero of that item',
            },
            market_visibleItemCountIncludeEquipped: {
                id: 'market_visibleItemCountIncludeEquipped',
                label: 'Market: Count equipped items',
                type: 'checkbox',
                default: true,
                help: 'Include currently equipped items in the displayed count',
            },
            market_showListingPrices: {
                id: 'market_showListingPrices',
                label: 'Market: Show prices on individual listings',
                type: 'checkbox',
                default: true,
                help: 'Displays top order price and total value on each listing in My Listings table',
            },
            market_collectableListingsToTop: {
                id: 'market_collectableListingsToTop',
                label: 'Market: Move collectable listings to top of My Listings',
                type: 'checkbox',
                default: true,
                help:
                    'Listings with something to collect are moved to the top so you can see what "Collect All" ' +
                    'grabbed without scrolling. Manually sorting a column takes over until sort is cleared',
            },
            market_listingRefreshNavigator: {
                id: 'market_listingRefreshNavigator',
                label: 'Market: Show Refresh/Next buttons for cycling My Listings',
                type: 'checkbox',
                default: true,
                help:
                    'Adds a "Refresh" button on My Listings that opens your first listing\'s order book, then a ' +
                    '"Next" button on each listing\'s page to move to the next one, ending in "Back to My Listings"',
            },
            market_tradeHistory: {
                id: 'market_tradeHistory',
                label: 'Market: Show personal trade history',
                type: 'checkbox',
                default: true,
                help: 'Displays your last buy/sell prices for items in marketplace',
            },
            market_tradeHistoryComparisonMode: {
                id: 'market_tradeHistoryComparisonMode',
                label: 'Market: Trade history comparison mode',
                type: 'select',
                default: 'instant',
                options: [
                    { value: 'instant', label: 'Instant' },
                    { value: 'listing', label: 'Orders' },
                ],
                help: 'Instant: Compare to instant buy/sell prices. Orders: Compare to buy/sell orders.',
            },
            market_listingPricePrecision: {
                id: 'market_listingPricePrecision',
                label: 'Market: Listing price decimal precision',
                type: 'number',
                default: 2,
                min: 0,
                max: 4,
                help: 'Number of decimal places to show for listing prices',
            },
            market_showListingAge: {
                id: 'market_showListingAge',
                label: 'Market: Show listing age on My Listings',
                type: 'checkbox',
                default: false,
                help: 'Display how long ago each listing was created on the My Listings tab (e.g., "3h 45m")',
            },
            market_showTopOrderAge: {
                id: 'market_showTopOrderAge',
                label: 'Market: Show top order age on My Listings',
                type: 'checkbox',
                default: false,
                help: 'Display estimated age of the top competing order for each of your listings (requires estimated listing age feature to be active)',
            },
            market_showEstimatedListingAge: {
                id: 'market_showEstimatedListingAge',
                label: 'Market: Show estimated age on order book',
                type: 'checkbox',
                default: true,
                help: 'Estimates creation time for all market listings using listing ID interpolation',
            },
            market_listingAgeFormat: {
                id: 'market_listingAgeFormat',
                label: 'Market: Listing age display format',
                type: 'select',
                default: 'datetime',
                options: [
                    { value: 'elapsed', label: 'Elapsed Time (e.g., "3h 45m")' },
                    { value: 'datetime', label: 'Date/Time (e.g., "01-13 14:30")' },
                ],
                help: 'Choose how to display listing creation times',
            },
            market_listingPriceFormat: {
                id: 'market_listingPriceFormat',
                label: 'My Listings: Top Order Price and Total Price number format',
                type: 'select',
                default: 'game',
                options: [
                    { value: 'game', label: "Match the game's Price column (80100, 2800K)" },
                    { value: 'setting', label: 'Follow the Number format mode setting' },
                ],
                help: 'How the Top Order Price and Total Price columns we add to My Listings write their numbers. Matching the game puts them on the same scale as its Price column.',
            },
            market_listingTimeFormat: {
                id: 'market_listingTimeFormat',
                label: 'Time format for date/time display',
                type: 'select',
                default: '24hour',
                options: [
                    { value: '24hour', label: '24-hour (14:30)' },
                    { value: '12hour', label: '12-hour (2:30 PM)' },
                ],
                help: 'Time format used in marketplace listings, action completion times, and chat timestamps',
            },
            market_listingDateFormat: {
                id: 'market_listingDateFormat',
                label: 'Date format for date/time display',
                type: 'select',
                default: 'MM-DD',
                options: [
                    { value: 'MM-DD', label: 'MM-DD (01-13)' },
                    { value: 'DD-MM', label: 'DD-MM (13-01)' },
                ],
                help: 'Date format used in marketplace listings, action completion times, and chat timestamps',
            },
            market_showOrderTotals: {
                id: 'market_showOrderTotals',
                label: 'Market: Show order totals in header',
                type: 'checkbox',
                default: true,
                help: 'Displays buy orders (BO), sell orders (SO), and unclaimed coins (💰) in the header area below gold',
            },
            market_brynlessMode: {
                id: 'market_brynlessMode',
                label: 'Brynless Mode: Hide the BO/SO icons in the header order totals',
                type: 'checkbox',
                default: false,
                help: 'Removes the cart and tag icons next to BO and SO in the header, leaving their text labels and numbers. The unclaimed-coins icon stays. Applies the next time the header order totals refresh, or after a reload.',
            },
            market_showHistoryViewer: {
                id: 'market_showHistoryViewer',
                label: 'Market: Show history viewer button in settings',
                type: 'checkbox',
                default: true,
                help: 'Adds "View Market History" button to settings panel for viewing and exporting all market listing history',
            },
            marketWishlist: {
                id: 'marketWishlist',
                label: 'Market: Wishlist tab (track items you want to buy)',
                type: 'checkbox',
                default: true,
                help: 'Adds a Wishlist tab to the Marketplace. Add items from the item menu, order them, see their current price (estimated from crafting, shop or reference value when nothing is listed), and see what you can afford. Price history is recorded from the moment you add an item.',
            },
            marketWishlist_alertTab: {
                id: 'marketWishlist_alertTab',
                label: 'Market: Show ❗ on the Wishlist tab when you can afford the first item',
                type: 'checkbox',
                default: false,
                help: 'Shows a ❗ on the Wishlist tab (while the Marketplace is open) once your coins cover the price of the first item on your wishlist.',
            },
            marketWishlist_alertNav: {
                id: 'marketWishlist_alertNav',
                label: 'Market: Show ❗ on the Marketplace link when you can afford the first wishlist item',
                type: 'checkbox',
                default: false,
                help: 'Shows a ❗ on the Marketplace link in the left sidebar once your coins cover the price of the first item on your wishlist, so you can see it without opening the Marketplace.',
            },
            market_showPhiloCalculator: {
                id: 'market_showPhiloCalculator',
                label: 'Market: Show Philo Gamba calculator button in settings',
                type: 'checkbox',
                default: true,
                help: 'Adds "Philo Gamba" button to settings panel for calculating transmutation ROI into Philosopher\'s Stones',
            },
            market_showQueueLength: {
                id: 'market_showQueueLength',
                label: 'Market: Show queue length estimates',
                type: 'checkbox',
                default: true,
                help: 'Displays total quantity at best price below Buy/Sell buttons. Estimated values (20+ orders at same price) are shown in a different color.',
            },
            market_depthCapEnabled: {
                id: 'market_depthCapEnabled',
                label: 'Market: Show sell depth cap (Risk of Ruin)',
                type: 'checkbox',
                default: true,
                help: "Shows how many actions worth of the currently-viewed item the order book can profitably absorb, based on the last Risk of Ruin calculation. Ignores the marketplace's tradable range floor, which isn't exposed in game data.",
            },
        },
    },

    pricingProfit: {
        title: 'Pricing & Profit',
        icon: '💹',
        settings: {
            marketData_outlierGuardEnabled: {
                id: 'marketData_outlierGuardEnabled',
                label: 'Guard against absurd marketplace listings',
                type: 'checkbox',
                default: true,
                help: "Applies everywhere Toolasha reads a market price (profit calculators, net worth, upgrade advisor, etc.). When a live ask/bid is wildly outside the band around the game's own reference market value, Toolasha substitutes the reference value instead and marks the affected number with a ⚠ so you can see where this happened.",
            },
            marketData_outlierBandMultiplier: {
                id: 'marketData_outlierBandMultiplier',
                label: 'Outlier band multiplier',
                type: 'number',
                default: 3,
                min: 1.5,
                max: 20,
                step: 0.5,
                help: 'A live price counts as an outlier when it is more than this many times above or below the reference value (e.g. 3 = outside 1/3x-3x the reference). Only applies to items the reference dataset actually covers.',
            },
            profitCalc_pricingMode: {
                id: 'profitCalc_pricingMode',
                label: 'Profit calculation pricing mode',
                type: 'select',
                default: 'hybrid',
                options: [
                    { value: 'conservative', label: 'Buy: Ask / Sell: Bid (Instant Buy / Instant Sell)' },
                    { value: 'hybrid', label: 'Buy: Ask / Sell: Ask (Instant Buy / Patient Sell)' },
                    { value: 'optimistic', label: 'Buy: Bid / Sell: Ask (Patient Buy / Patient Sell)' },
                    { value: 'patientBuy', label: 'Buy: Bid / Sell: Bid (Patient Buy / Instant Sell)' },
                ],
            },
            untradableCapeBaseValue: {
                id: 'untradableCapeBaseValue',
                label: 'Untradable capes: base value',
                type: 'select',
                default: 'zero',
                options: [
                    { value: 'zero', label: 'Nothing (0)' },
                    { value: 'mirror', label: 'Same as a Mirror of Protection' },
                ],
                help: 'Capes (including the Chimerical Quiver and Enchanted Cloak) cannot be traded, so they have no market price. Sets what an unrefined cape is assumed to be worth in alchemy profit, enhancement costs, net worth and chest values. Refined and enhanced capes add their refinement cost and average enhancement cost (using your own stats) on top. Capes are never taxed, since they cannot be sold.',
            },
            profitCalc_pricingNaming: {
                id: 'profitCalc_pricingNaming',
                label: 'Pricing mode naming convention',
                type: 'checkbox',
                default: false,
                help: 'Show pricing modes as "Instant Buy / Instant Sell" instead of "Buy: Ask / Sell: Bid"',
            },
            profitCalc_keyPricingMode: {
                id: 'profitCalc_keyPricingMode',
                label: 'Key pricing mode',
                type: 'select',
                default: 'ask',
                options: [
                    { value: 'ask', label: 'Ask (instant buy)' },
                    { value: 'bid', label: 'Bid (patient buy)' },
                    { value: 'cheapest', label: 'Cheapest (buy or craft)' },
                ],
                help: 'How to value dungeon keys in tooltips, networth, and Combat Stats key costs (it prices keys only; other Combat Stats prices follow Profit calculation pricing mode): ask (instant buy), bid (patient buy), or cheapest (compares buying to crafting the key yourself, using Best Crafting Plan’s engine and your Profit calculation pricing mode’s buy-side basis).',
            },
            profitCalc_customPriceOverrides: {
                id: 'profitCalc_customPriceOverrides',
                label: 'Custom price overrides',
                type: 'customPriceOverrides',
                default: {},
                help: 'Set custom buy/sell prices for specific items. Overrides marketplace prices in profit calculations.',
            },
            profitCalc_craftUpgradeItems: {
                id: 'profitCalc_craftUpgradeItems',
                label: 'Profit: Use crafting cost for upgrade items if cheaper',
                type: 'checkbox',
                default: true,
                help: 'When enabled, uses crafting cost instead of market price for upgrade items if cheaper, and factors crafting time into profit/hr calculations.',
            },
            profitCalc_excludeSellTax: {
                id: 'profitCalc_excludeSellTax',
                label: 'Profit: Exclude sell tax (producing for personal use)',
                type: 'checkbox',
                default: false,
                help: "When enabled, Net Profit / Profit per hour assumes you keep what you produce instead of selling it, so the marketplace sell tax is not deducted from output value. Use for dungeon keys, food/drinks, labyrinth consumables, or anything else you don't plan to sell. This makes profit numbers higher than what you'd actually get by selling the output - a warning indicator appears while this is on.",
            },
            offlineProgressEconomics: {
                id: 'offlineProgressEconomics',
                label: 'Offline Progress: Show Revenue/Cost/Profit summary',
                type: 'checkbox',
                default: true,
                help: 'Adds a Revenue/Cost/Profit summary (with per-day projections) to the native Welcome Back modal, using your Pricing & Profit settings.',
            },
        },
    },

    inventoryNetWorth: {
        title: 'Inventory & Net Worth',
        icon: '💎',
        settings: {
            networth: {
                id: 'networth',
                label: 'Top right: Show gold count',
                type: 'checkbox',
                default: true,
                help: 'Displays your current gold count next to Total Level in the page header',
            },
            invWorth: {
                id: 'invWorth',
                label: 'Below inventory: Show net worth breakdown',
                type: 'checkbox',
                default: true,
                help: 'Shows total net worth with a per-category breakdown (equipment, inventory, listings, houses, abilities) below the inventory panel',
            },
            invSort: {
                id: 'invSort',
                label: 'Sort inventory items by value',
                type: 'checkbox',
                default: true,
            },
            invSort_showBadges: {
                id: 'invSort_showBadges',
                label: 'Show stack value badges when sorting by Ask/Bid',
                type: 'checkbox',
                default: false,
            },
            invSort_badgesOnNone: {
                id: 'invSort_badgesOnNone',
                label: 'Badge type when "None" sort is selected',
                type: 'select',
                default: 'None',
                options: ['None', 'Ask', 'Bid'],
            },
            invSort_netOfTax: {
                id: 'invSort_netOfTax',
                label: 'Show badge values net of market tax',
                type: 'checkbox',
                default: false,
            },
            invSort_sortEquipment: {
                id: 'invSort_sortEquipment',
                label: 'Enable sorting for Equipment category',
                type: 'checkbox',
                default: false,
            },
            invSort_collapseAll: {
                id: 'invSort_collapseAll',
                label: 'Show a Collapse all / Expand all button in the inventory',
                type: 'checkbox',
                default: true,
                help: 'Adds a button next to the sort buttons that folds every category heading of the inventory tab you are looking at, or opens them all again',
            },
            invBadgePrices: {
                id: 'invBadgePrices',
                label: 'Show price badges on item icons',
                type: 'checkbox',
                default: false,
                help: 'Displays per-item ask and bid prices on inventory items',
            },
            invCategoryTotals: {
                id: 'invCategoryTotals',
                label: 'Show category totals in inventory',
                type: 'checkbox',
                default: true,
                help: 'Displays the total market value of all items in each inventory category',
            },
            networth_pricingMode: {
                id: 'networth_pricingMode',
                label: 'Net worth pricing mode',
                type: 'select',
                default: 'ask',
                options: [
                    { value: 'ask', label: 'Ask price (patient sell value)' },
                    { value: 'bid', label: 'Bid price (instant liquidation value)' },
                ],
                help: 'Ask shows what you could get by listing patiently. Bid shows what you could get by selling instantly.',
            },
            networth_highEnhancementUseCost: {
                id: 'networth_highEnhancementUseCost',
                label: 'Use enhancement cost for highly enhanced items',
                type: 'checkbox',
                default: true,
                help: 'Market prices are unreliable for highly enhanced items (+13 and above). Use calculated enhancement cost instead.',
            },
            networth_highEnhancementMinLevel: {
                id: 'networth_highEnhancementMinLevel',
                label: 'Minimum enhancement level to use cost',
                type: 'select',
                default: 13,
                options: [
                    { value: 10, label: '+10 and above' },
                    { value: 11, label: '+11 and above' },
                    { value: 12, label: '+12 and above' },
                    { value: 13, label: '+13 and above (recommended)' },
                    { value: 15, label: '+15 and above' },
                ],
                help: 'Enhancement level at which to stop trusting market prices',
            },
            networth_includeCowbells: {
                id: 'networth_includeCowbells',
                label: 'Include cowbells in net worth',
                type: 'checkbox',
                default: false,
                help: 'Cowbells are not tradeable, but they have a value based on Bag of 10 Cowbells market price',
            },
            networth_includeTaskTokens: {
                id: 'networth_includeTaskTokens',
                label: 'Include task tokens in net worth',
                type: 'checkbox',
                default: true,
                help: 'Value task tokens based on expected value from Task Shop chests. Disable to exclude them from net worth.',
            },
            networth_includeGuildCredits: {
                id: 'networth_includeGuildCredits',
                label: 'Value guild credits (net worth, inventory totals, tooltips)',
                type: 'checkbox',
                default: true,
                help: 'Guild Credits cannot be sold, so each is valued at the cheapest tradeable item that converts into it. Disable to leave them out of net worth and inventory totals and hide the tooltip value.',
            },
            networth_includeLabyrinthValues: {
                id: 'networth_includeLabyrinthValues',
                label: 'Value Labyrinth tokens and scrolls (net worth, inventory totals)',
                type: 'checkbox',
                default: true,
                help: 'Labyrinth Tokens and scrolls cannot be traded, so each is valued through the Labyrinth shop (best market value per token; a scroll costs 30 tokens). Disable to leave them out of net worth and inventory totals.',
            },
            networth_abilityBooksAsInventory: {
                id: 'networth_abilityBooksAsInventory',
                label: 'Count ability books as inventory (Current Assets)',
                type: 'checkbox',
                default: false,
                help: 'Move ability books from Fixed Assets to Current Assets inventory value. Useful if you plan to sell them.',
            },
            networth_historyChart: {
                id: 'networth_historyChart',
                label: 'Enable net worth history chart',
                type: 'checkbox',
                default: true,
                help: 'Records hourly net worth snapshots and shows a chart icon next to Total Net Worth. Disable to stop tracking and hide the chart button.',
            },
            autoAllButton: {
                id: 'autoAllButton',
                label: 'Auto-click "All" button when opening loot boxes',
                type: 'checkbox',
                default: true,
                help: 'Automatically clicks the "All" button when opening openable containers (crates, chests, caches)',
            },
            autoAllButton_excludeSeals: {
                id: 'autoAllButton_excludeSeals',
                label: 'Auto-click "All": Skip Scroll of... items',
                type: 'checkbox',
                default: true,
                help: 'When enabled, Scroll of... items from the Labyrinth are not auto-opened',
            },
            scrollPlanner: {
                id: 'scrollPlanner',
                label: 'Scroll Planner: plan and step through opening scrolls',
                type: 'checkbox',
                default: true,
                help: 'Adds a "Plan scrolls" button to Scroll of... action menus. Choose how many of each scroll to open, then be walked through them one at a time with the quantity pre-filled. Your last plan can be loaded on any character.',
            },
            openableAnalytics: {
                id: 'openableAnalytics',
                label: 'Openable Analytics: Track Actual vs Expected Value + Luck',
                type: 'checkbox',
                default: true,
                help: 'Shows Actual Value, Expected Value, and Luck for chests/crates/caches you open, plus a character-scoped Analytics view with session/lifetime history',
            },
            openableAnalytics_sidePanel: {
                id: 'openableAnalytics_sidePanel',
                label: 'Openable Analytics: Show Current/History side panel',
                type: 'checkbox',
                default: true,
                help: 'Pins a panel to the left of the Opened Loot window with Opened, Income, Profit, Luck, Expected income, and vs. expected for the current opening and its lifetime history',
            },
            openableAnalytics_valueUntradeables: {
                id: 'openableAnalytics_valueUntradeables',
                label: 'Value untradeable drops via shop prices (item tooltips and Openable Analytics)',
                type: 'checkbox',
                default: true,
                help: 'Untradeable drops (capes, seals, tokens) have no market price, so they are valued from what they cost in the shop. Turn off to leave them out of Actual, Expected, and Luck (shown as "no price yet"). Past openings keep the value they were recorded with. Also applies to the Expected Value shown in chest and crate item tooltips',
            },
        },
    },

    inventoryTabs: {
        title: 'Custom Inventory Tabs',
        icon: '🗂️',
        settings: {
            inventoryTabs: {
                id: 'inventoryTabs',
                label: 'Custom Inventory Tabs: Enable',
                type: 'checkbox',
                default: true,
                help: 'Adds a Toolasha tab to the character panel where you can organize inventory items into personal tabs.',
            },
            inventoryTabs_showUnorganized: {
                id: 'inventoryTabs_showUnorganized',
                label: 'Custom Inventory Tabs: Show Unorganized bucket',
                type: 'checkbox',
                default: true,
                help: 'Show an "Unorganized" section containing all items not assigned to any tab.',
            },
            inventoryTabs_categoryAddAll: {
                id: 'inventoryTabs_categoryAddAll',
                label: 'Custom Inventory Tabs: Add all items when adding category',
                type: 'checkbox',
                default: false,
                hidden: true,
                help: 'When adding a category to a tab, add every item in that category (including items not in your inventory). When disabled, only items currently in your inventory are added.',
            },
            inventoryTabs_defaultTab: {
                id: 'inventoryTabs_defaultTab',
                label: 'Custom Inventory Tabs: Show Toolasha tab by default',
                type: 'checkbox',
                default: false,
                help: 'Hides the native Inventory tab and automatically activates the Toolasha tab whenever the character panel opens.',
            },
            inventoryTabs_tileGap: {
                id: 'inventoryTabs_tileGap',
                label: 'Custom Inventory Tabs: Item spacing (px)',
                type: 'number',
                default: 4,
                min: 0,
                max: 20,
                step: 1,
                help: 'Pixel gap between item tiles on the Toolasha tab.',
            },
            inventoryTabs_loadoutIncludeConsumables: {
                id: 'inventoryTabs_loadoutIncludeConsumables',
                label: 'Custom Inventory Tabs: Include food & drinks when adding from loadout',
                type: 'checkbox',
                default: false,
                help: 'When adding items from a loadout to a tab, also include food and drink items.',
            },
            inventoryTabs_topTabPriority: {
                id: 'inventoryTabs_topTabPriority',
                label: 'Custom Inventory Tabs: Items visible in topmost tab only',
                type: 'checkbox',
                default: true,
                help: 'When an item appears in multiple tabs, it only shows in the highest (topmost) tab that contains it. When disabled, collapsing a tab releases its items to lower tabs.',
            },
        },
    },

    skills: {
        title: 'Skills',
        icon: '📚',
        settings: {
            simulateScrollEffects: {
                id: 'simulateScrollEffects',
                label: 'Skills: Simulate missing scroll effects in calculations',
                type: 'checkboxWithButton',
                buttonLabel: 'Defaults...',
                default: false,
                help: 'When enabled, profit/XP/speed calculations show hypothetical results as if selected scrolls were active. Configure default scrolls with the button; override per-loadout from the Loadouts panel.',
            },
            xpTracker: {
                id: 'xpTracker',
                label: 'Left sidebar: Show XP/hr rate on skill bars',
                type: 'checkbox',
                default: true,
                help: 'Displays live XP/hr rate under each skill bar in the navigation panel',
            },
            xpTracker_timeTillLevel: {
                id: 'xpTracker_timeTillLevel',
                label: 'Skill tooltip: Show time till next level',
                type: 'checkbox',
                default: true,
                help: 'Shows estimated time remaining until the next level in the skill hover tooltip (based on current XP/hr)',
            },
            skillRemainingXP: {
                id: 'skillRemainingXP',
                label: 'Left sidebar: Show remaining XP to next level',
                type: 'checkbox',
                default: true,
                help: 'Displays how much XP needed to reach the next level under skill progress bars',
            },
            skillRemainingXP_blackBorder: {
                id: 'skillRemainingXP_blackBorder',
                label: 'Remaining XP: Add black text border for better visibility',
                type: 'checkbox',
                default: true,
                help: 'Adds a black outline/shadow to the XP text for better readability against progress bars',
            },
            skillbook: {
                id: 'skillbook',
                label: 'Skill books: Show books needed to reach target level (in the ability book item dictionary window)',
                type: 'checkbox',
                default: true,
            },
            drinkTimer: {
                id: 'drinkTimer',
                label: 'Drink timer: Show remaining tea time in consumables box',
                type: 'checkbox',
                default: true,
                help: 'Displays remaining drink supply time and queue coverage under the consumables slots on Gathering/Production, Alchemy, and Enhancing action panels.',
            },
            drinkTimer_warningThreshold: {
                id: 'drinkTimer_warningThreshold',
                label: 'Drink timer: warning threshold (hours)',
                type: 'number',
                default: 24,
                help: 'Show an amber warning on drink time displays when remaining supply falls below this many hours.',
            },
            skillingOptimizer: {
                id: 'skillingOptimizer',
                label: 'Skilling Simulator/Optimizer: Enable Optimizer tab in character panel',
                type: 'checkbox',
                default: true,
            },
        },
    },

    combat: {
        title: 'Combat Features',
        icon: '⚔️',
        settings: {
            combatScore: {
                id: 'combatScore',
                label: 'Profile panel: Show gear score',
                type: 'checkbox',
                default: true,
            },
            abilitiesTriggers: {
                id: 'abilitiesTriggers',
                label: 'Profile panel: Show abilities & triggers',
                type: 'checkbox',
                default: true,
                help: 'Displays equipped abilities, consumables, and their combat triggers below the profile',
            },
            abilitiesTriggers_position: {
                id: 'abilitiesTriggers_position',
                label: 'Profile panel: Abilities & triggers position',
                type: 'select',
                default: 'bottom',
                options: [
                    { value: 'bottom', label: 'Bottom of the screen, centered under the profile' },
                    { value: 'underScore', label: 'Under the score panel' },
                ],
                help: 'Where the abilities & triggers box opens. Bottom of the screen is the original placement. Under the score panel puts it directly below the gear score / export buttons panel beside the profile, and keeps it there as that panel changes size.',
            },
            characterCard: {
                id: 'characterCard',
                label: 'Profile panel: Show View Card button',
                type: 'checkbox',
                default: true,
                help: 'Adds button to open character sheet in external viewer',
            },
            eliteAchievementReminder: {
                id: 'eliteAchievementReminder',
                label: 'Profile panel: Show Elite achievement reminder icon',
                type: 'checkbox',
                default: true,
                help: "Shows a ✉️ icon next to a player's name if they haven't completed Elite achievements; click to pre-fill a whisper.",
            },
            eliteAchievementReminderMessage: {
                id: 'eliteAchievementReminderMessage',
                label: 'Elite achievement reminder: whisper message',
                type: 'text',
                default: 'Be Elite. Do your Elite achievements.',
                help: 'Message pre-filled into chat when the Elite achievement reminder icon is clicked.',
            },
            dungeonTracker: {
                id: 'dungeonTracker',
                label: 'Dungeon Tracker: Real-time progress tracking',
                type: 'checkbox',
                default: true,
                help: 'Tracks dungeon runs with server-validated duration from party messages',
            },
            dungeonTrackerUI: {
                id: 'dungeonTrackerUI',
                label: 'Show Dungeon Tracker UI panel',
                type: 'checkbox',
                default: true,
                help: 'Displays dungeon progress panel with wave counter, run history, and statistics',
            },
            dungeonTrackerChatAnnotations: {
                id: 'dungeonTrackerChatAnnotations',
                label: 'Show run time in party chat',
                type: 'checkbox',
                default: true,
                help: 'Adds colored timer annotations to "Key counts" messages (green if fast, red if slow)',
            },
            labyrinthTracker: {
                id: 'labyrinthTracker',
                label: 'Labyrinth best level tracker',
                type: 'checkbox',
                default: true,
                help: 'Tracks the highest recommended level enemy defeated per monster type and shows it in the Automation tab',
            },
            labyrinthShopPrices: {
                id: 'labyrinthShopPrices',
                label: 'Labyrinth Shop: Show market prices',
                type: 'checkbox',
                default: true,
                help: 'Shows ask/bid market prices on tradeable items in the Labyrinth Shop tab',
            },
            labyrinthClearRate: {
                id: 'labyrinthClearRate',
                label: 'Labyrinth clear rate calculator',
                type: 'checkbox',
                default: true,
                help: 'Shows expected clear time and success rate on labyrinth skilling room tiles',
            },
            labyrinthClearRateAutomation: {
                id: 'labyrinthClearRateAutomation',
                label: 'Labyrinth: Show clear rates in the Automation tab',
                type: 'checkbox',
                default: true,
                help: 'Shows the clear chance and expected clear time next to each room in the Automation tab. Turn off to keep that tab uncluttered; the room tile badges are not affected',
            },
            labyrinthDimTileColors: {
                id: 'labyrinthDimTileColors',
                label: 'Labyrinth: Dim room tile colors',
                type: 'checkbox',
                default: false,
                help: 'Uses the darker, more muted colors on the clear rate badges over the room tiles instead of the brighter default colors',
            },
            labyrinthGridScaleControl: {
                id: 'labyrinthGridScaleControl',
                label: 'Labyrinth: Show grid size control',
                type: 'checkbox',
                default: true,
                help: 'Adds a - / + control to the Labyrinth header row that enlarges the room grid',
            },
            labyrinthGridScale: {
                id: 'labyrinthGridScale',
                label: 'Labyrinth: Room grid size',
                type: 'slider',
                default: 1,
                min: 1,
                max: 2,
                step: 0.25,
                help: 'Scale of the Labyrinth room grid. Also adjustable with the - / + control on the Labyrinth panel',
            },
            labyrinthMissingSuppliesButton: {
                id: 'labyrinthMissingSuppliesButton',
                label: 'Labyrinth: Show "Buy Missing Supplies" button',
                type: 'checkbox',
                default: true,
                help: 'Adds a button next to the Supplies section that opens the marketplace with tabs for whatever Torch/Shroud/Beacon tier is short of its carry cap',
            },
            labyrinthRecommendTargetRate: {
                id: 'labyrinthRecommendTargetRate',
                label: 'Labyrinth: Recommend target clear rate (%)',
                type: 'number',
                default: 70,
                min: 1,
                max: 100,
                step: 1,
                help: 'Default target clear rate for labyrinth skip threshold recommendations',
            },
            labyrinthRecommendMaxSeconds: {
                id: 'labyrinthRecommendMaxSeconds',
                label: 'Labyrinth: Recommend max expected clear time (seconds)',
                type: 'number',
                default: 0,
                min: 0,
                max: 36000,
                step: 1,
                help: 'Recommend only skip thresholds whose expected clear time is at most this long (the same time shown next to the clear rate, failed attempts included). 0 means no limit. Also editable on the Automation tab.',
            },
            labyrinthSimAttempts: {
                id: 'labyrinthSimAttempts',
                label: 'Labyrinth: Sim attempts for tile clear chance and Recommend',
                type: 'number',
                default: 1000,
                min: 50,
                max: 5000,
                step: 1,
                help: 'Maximum number of simulated attempts per room, used for the tile clear-chance badges and for Recommend. Attempts run in parallel and a room stops early once its clear chance is known to within about 3 points, so clear-cut rooms finish quickly. More attempts means a more stable clear chance on borderline rooms but slower results. Recommend first tries 100 attempts and only runs more on rooms close to the target. Also editable on the Automation tab.',
            },
            labyrinthLiveProgress: {
                id: 'labyrinthLiveProgress',
                label: 'Labyrinth: Show live clear chance',
                type: 'checkbox',
                default: true,
                help: 'Shows live clear chance during active labyrinth skilling/enhancing rooms',
            },
            combatBattleCounter: {
                id: 'combatBattleCounter',
                label: 'Show battle/wave counter in current action panel during combat',
                type: 'checkbox',
                default: true,
                help: 'Displays "Battle #N" for regular zones or "Wave N" for dungeons in the top-left action panel',
            },
            combatSummary: {
                id: 'combatSummary',
                label: 'Combat Summary: Add rate stats to Battle Info panel',
                type: 'checkbox',
                default: true,
                help:
                    'Adds encounters/hour, revenue, and experience rates to the Battle Info panel for the ' +
                    'currently-viewed unit',
            },
            combatSim: {
                id: 'combatSim',
                label: 'Combat Simulator',
                type: 'checkbox',
                default: true,
                help: 'Simulate combat encounters to estimate XP/hr, deaths, and consumable usage',
            },
            labSim: {
                id: 'labSim',
                label: 'Lab Simulator',
                type: 'checkbox',
                default: true,
                help: 'Simulate labyrinth runs to estimate performance across skills and combat',
            },
            combatSim_defaultHours: {
                id: 'combatSim_defaultHours',
                label: 'Combat Simulator: Default hours (single zone)',
                type: 'number',
                default: 100,
                min: 1,
                max: 10000,
                step: 1,
                help: 'Default simulation duration in hours for single-zone runs',
            },
            combatSim_allZonesDefaultHours: {
                id: 'combatSim_allZonesDefaultHours',
                label: 'Combat Simulator: Default hours (All Zones)',
                type: 'number',
                default: 10,
                min: 1,
                max: 10000,
                step: 1,
                help: 'Default simulation duration in hours for All Zones runs',
            },
            combatSim_seekDefaultHours: {
                id: 'combatSim_seekDefaultHours',
                label: 'Combat Simulator: Default hours (Seek)',
                type: 'number',
                default: 10,
                min: 1,
                max: 10000,
                step: 1,
                help: 'Default simulation duration in hours for Seek Best Source runs',
            },
            combatSim_decimalMinutes: {
                id: 'combatSim_decimalMinutes',
                label: 'Combat Simulator: Show completion time as decimal minutes',
                type: 'checkbox',
                default: false,
                help: 'Display avg completion time as "X.XX min" instead of "Xm Ys"',
            },
            combatSim_defaultLoadout: {
                id: 'combatSim_defaultLoadout',
                label: 'Combat Simulator: Default loadout',
                type: 'select',
                default: '',
                options: () => {
                    const snapshot = window.Toolasha?.Core?.loadoutState;
                    const loadouts = snapshot
                        ? snapshot
                              .getAllSnapshots()
                              .filter((s) => !s.actionTypeHrid || s.actionTypeHrid === '/action_types/combat')
                        : [];
                    // Labels are translated in settings-ui.js: '' resolves via the options._empty
                    // locale key and the ' (Unavailable)' suffix via settingsSchema.selectUnavailableSuffix.
                    return [
                        { value: '', label: 'Current Gear' },
                        ...loadouts.map((s) => ({
                            value: s.name,
                            label: s.isUsableForCalculation ? s.name : `${s.name} (Unavailable)`,
                        })),
                    ];
                },
                help: 'Loadout to use by default for combat estimates instead of currently equipped gear',
            },
            combatSim_autoEstimate: {
                id: 'combatSim_autoEstimate',
                label: 'Combat Simulator: Auto-run estimate on task cards',
                type: 'checkbox',
                default: false,
                help: 'Automatically run combat estimates using the default loadout when task cards appear',
            },
            combatSim_maxThreads: {
                id: 'combatSim_maxThreads',
                label: 'Combat Simulator: Max threads',
                type: 'number',
                default: 0,
                min: 0,
                max: 32,
                help: 'Maximum Web Worker threads for simulations (0 = auto, uses all available cores)',
            },
            combatSim_useMetzKernel: {
                id: 'combatSim_useMetzKernel',
                label: 'Combat Simulator: Use the Metz kernel for combat sims',
                type: 'checkbox',
                default: true,
                help:
                    'Runs Combat Simulator, Lab Sim, Upgrade Advisor, task estimates and Labyrinth clear rates on ' +
                    'the Metz Combat Simulator kernel, which is much faster. The kernel is downloaded once (about ' +
                    '0.6 MB). If it cannot load, or the game has data it does not know yet, the built-in ' +
                    'simulator runs instead. Turn this off to always use the built-in simulator.',
            },
            combatSim_upgradeSkipSkillingRooms: {
                id: 'combatSim_upgradeSkipSkillingRooms',
                label: 'Combat Simulator: Upgrade Advisor - skip skilling house rooms',
                type: 'checkbox',
                default: true,
                help:
                    'House Rooms Upgrade mode: skip simulating rooms with no combat stat bonus (Brewery, Garden, ' +
                    'etc.) to save sim time. They still get a tiny Wisdom/Rare Find bonus like every room, so ' +
                    'turn this off to see their (usually negligible) Gold/EXP and Gold/Profit values too.',
            },
            combatStats: {
                id: 'combatStats',
                label: 'Combat Statistics: Show Statistics tab in Combat panel',
                type: 'checkbox',
                default: true,
                help: 'Adds a Statistics button to the Combat panel showing income, profit, consumable costs, EXP, and drop details',
            },
            combatStats_runwayWarningThreshold: {
                id: 'combatStats_runwayWarningThreshold',
                label: 'Combat Statistics: consumable runway warning threshold (hours)',
                type: 'number',
                default: 12,
                help: 'Highlight combat consumables projected to run out within this many hours. Set to 0 to disable warnings.',
            },
            combatStats_showLootLuck: {
                id: 'combatStats_showLootLuck',
                label: 'Combat Statistics: Show Loot Luck comparison',
                type: 'checkbox',
                default: true,
                help: 'Shows the Actual vs Expected drop-rate/profit comparison and Loot Luck delta in the Statistics panel.',
            },
            combatLive: {
                id: 'combatLive',
                label: 'Combat Live: Show live damage, damage taken and mana panel during combat',
                type: 'checkbox',
                default: false,
                help: 'Floating panel with DPS (and true DPS from kills) by ability and by party member, damage taken and deaths, and mana spent per ability.',
            },
            combatLive_estimateParty: {
                id: 'combatLive_estimateParty',
                label: "Combat Live: Show each party member's damage",
                type: 'checkbox',
                default: true,
                help:
                    "In a party, splits damage per player and per ability using each player's action counter in the game's combat messages. " +
                    'Damage over time and reflected damage has no attacker in the message, so it is listed separately.',
            },
            combatLive_showChart: {
                id: 'combatLive_showChart',
                label: 'Combat Live: Show the DPS chart on the Damage tab',
                type: 'checkbox',
                default: true,
                help: 'A strip showing your last minute of hits (height = damage, gold = crit, hollow = miss), your current DPS against your average, and a bar of damage by ability.',
            },
            combatLive_buffIcons: {
                id: 'combatLive_buffIcons',
                label: 'Combat Live: Show buff and debuff icons under each unit',
                type: 'checkbox',
                default: true,
                help: 'Icons with a countdown under each character and monster for the buffs, debuffs, damage over time and stun, blind and silence effects on them. Which effects a cast applies comes from the game data; the countdowns are predicted from when the cast was seen, so they can drift a little from the server.',
            },
            combatLive_iconSize: {
                id: 'combatLive_iconSize',
                label: 'Combat Live: Buff and debuff icon size',
                type: 'select',
                default: 'small',
                options: [
                    { value: 'small', label: 'Small' },
                    { value: 'medium', label: 'Medium' },
                    { value: 'large', label: 'Large' },
                ],
                help: 'How big the buff and debuff icons under each unit are.',
            },
            combatLive_playerEffects: {
                id: 'combatLive_playerEffects',
                label: 'Combat Live: Effects shown on party members',
                type: 'select',
                default: 'all',
                options: [
                    { value: 'all', label: 'Buffs and debuffs' },
                    { value: 'debuffs', label: 'Debuffs only' },
                    { value: 'none', label: 'None' },
                ],
                help: 'Which effects get an icon under your party members. Debuffs include damage over time and stun, blind and silence.',
            },
            combatLive_monsterEffects: {
                id: 'combatLive_monsterEffects',
                label: 'Combat Live: Effects shown on monsters',
                type: 'select',
                default: 'all',
                options: [
                    { value: 'all', label: 'Buffs and debuffs' },
                    { value: 'debuffs', label: 'Debuffs only' },
                    { value: 'none', label: 'None' },
                ],
                help: "Which effects get an icon under the monsters. Debuffs only hides the monsters' own buffs and keeps what you put on them, such as curse.",
            },
            combatLive_unitBadges: {
                id: 'combatLive_unitBadges',
                label: 'Combat Live: Show DPS and HPS under each party member',
                type: 'checkbox',
                default: true,
                help: 'A small label under each character on the combat screen with their damage per second, and healing per second if they heal, in their colour from the ranking.',
            },
            combatLive_ownDamageOnly: {
                id: 'combatLive_ownDamageOnly',
                label: 'Combat Live: Only show my damage on the monster cards',
                type: 'checkbox',
                default: false,
                help: 'In a party, hides the damage numbers on the monster cards that are not yours. Hits are matched to the player who acted in the same combat message; damage over time, reflected damage and messages where several players acted have no known owner and are hidden too. Alone, nothing is hidden.',
            },
            combatLive_autoReset: {
                id: 'combatLive_autoReset',
                label: 'Combat Live: Start over when a new combat begins',
                type: 'checkbox',
                default: true,
                help: 'Keeps the finished session in the history and resets the meters when you start a new combat (a different zone, or a new dungeon run). Labyrinth rooms do not count as a new combat.',
            },
            combatLive_record: {
                id: 'combatLive_record',
                label: 'Combat Live: Record battle ticks for debugging',
                type: 'checkbox',
                default: false,
                help:
                    'Keeps the most recent combat messages in memory so attribution rules can be checked against real fights. ' +
                    'Adds a copy button to the panel. The recording contains party member names; review it before sharing.',
            },
            combatConsumableTimer: {
                id: 'combatConsumableTimer',
                label: 'Combat consumable timer: Show remaining food/drink time during battle',
                type: 'checkbox',
                default: true,
                help: 'Shows each active combat food/drink\'s estimated remaining runway below its icon in the Consumables list during battle. Requires "Combat Statistics" to be enabled - the estimate comes from its consumption tracker.',
            },
            combatStatsChatMessage: {
                id: 'combatStatsChatMessage',
                label: 'Combat Statistics: Chat message format',
                type: 'template',
                default: () => buildCombatStatsChatTemplate(),
                help: 'Message format when Ctrl+clicking player card in Statistics. Click "Edit Template" to customize.',
                templateVariables: [
                    { key: '{duration}', label: 'Duration', description: 'Combat session duration' },
                    { key: '{encountersPerHour}', label: 'Encounters/Hour', description: 'Encounters per hour (EPH)' },
                    { key: '{income}', label: 'Total Income', description: 'Total income from combat' },
                    { key: '{dailyIncome}', label: 'Daily Income', description: 'Income per day' },
                    {
                        key: '{dailyConsumableCosts}',
                        label: 'Daily Consumable Costs',
                        description: 'Consumable costs per day',
                    },
                    { key: '{dailyProfit}', label: 'Daily Profit', description: 'Profit per day' },
                    { key: '{exp}', label: 'EXP/Hour', description: 'Experience per hour' },
                    { key: '{deathCount}', label: 'Deaths', description: 'Number of deaths' },
                ],
            },
        },
    },

    tasks: {
        title: 'Tasks',
        icon: '📋',
        settings: {
            taskProfitCalculator: {
                id: 'taskProfitCalculator',
                label: 'Show total profit for gathering/production tasks',
                type: 'checkbox',
                default: true,
            },
            taskSpeedBreakdown: {
                id: 'taskSpeedBreakdown',
                label: 'Show expandable speed & time breakdown on tasks',
                type: 'checkbox',
                default: true,
                help: 'Displays an expandable action speed, efficiency, and timing breakdown on task cards.',
            },
            taskXpGain: {
                id: 'taskXpGain',
                label: 'Show XP gain on gathering/production tasks',
                type: 'checkbox',
                default: true,
                help: 'Shows the skill XP still to be earned by finishing the task, including your current XP bonuses.',
            },
            taskCombatEstimate: {
                id: 'taskCombatEstimate',
                label: 'Show combat estimate on combat tasks',
                type: 'checkbox',
                default: true,
                help: 'Displays a loadout dropdown and estimate button on combat task cards.',
            },
            taskEfficiencyRating: {
                id: 'taskEfficiencyRating',
                label: 'Show task efficiency rating (tokens/profit per hour)',
                type: 'checkbox',
                default: true,
                help: 'Displays a color-graded efficiency score based on expected completion time.',
            },
            taskMaterialsIndicator: {
                id: 'taskMaterialsIndicator',
                label: 'Show materials availability on production tasks',
                type: 'checkbox',
                default: true,
                help: 'Shows how many task actions you can complete with current inventory.',
            },
            taskEfficiencyRatingMode: {
                id: 'taskEfficiencyRatingMode',
                label: 'Efficiency algorithm',
                type: 'select',
                default: 'gold',
                options: [
                    { value: 'tokens', label: 'Task tokens per hour' },
                    { value: 'gold', label: 'Task profit per hour' },
                ],
                help: 'Choose whether to rate by task token payout or total profit.',
            },
            taskCombatEstimatePercentile: {
                id: 'taskCombatEstimatePercentile',
                label: 'Zone fight estimate confidence',
                type: 'select',
                default: '90',
                options: [
                    { value: '50', label: 'Median (50%)' },
                    { value: '80', label: '80%' },
                    { value: '90', label: '90%' },
                    { value: '95', label: '95%' },
                ],
                help: 'How many fights to plan for in zone task estimates. Higher values mean the bottleneck task is more likely to be finished by then; the median is shown on hover.',
            },
            taskEfficiencyGradient: {
                id: 'taskEfficiencyGradient',
                label: 'Use relative gradient colors',
                type: 'checkbox',
                default: false,
                help: 'Colors efficiency ratings relative to visible tasks.',
            },
            taskQueuedIndicator: {
                id: 'taskQueuedIndicator',
                label: 'Show "Queued" indicator on task cards',
                type: 'checkbox',
                default: true,
                help: 'Displays a status message on task cards when their action is in your action queue',
            },
            taskRerollTracker: {
                id: 'taskRerollTracker',
                label: 'Track task reroll costs',
                type: 'checkbox',
                default: true,
                help: 'Tracks how much gold/cowbells spent rerolling each task (EXPERIMENTAL - may cause UI freezing)',
            },
            taskMapIndex: {
                id: 'taskMapIndex',
                label: 'Show combat zone index numbers on tasks',
                type: 'checkbox',
                default: true,
            },
            taskIcons: {
                id: 'taskIcons',
                label: 'Show visual icons on task cards',
                type: 'checkbox',
                default: true,
                help: 'Displays semi-transparent item/monster icons on task cards',
            },
            taskIconsDungeons: {
                id: 'taskIconsDungeons',
                label: 'Show dungeon icons on combat tasks',
                type: 'checkbox',
                default: false,
                help: 'Shows which dungeons contain the monster (requires Task Icons enabled)',
            },
            taskSorter_autoSort: {
                id: 'taskSorter_autoSort',
                label: 'Automatically sort tasks when opening task panel',
                type: 'checkbox',
                default: false,
                help: 'Automatically sorts tasks by skill type when you open the task panel',
            },
            taskSorter_hideButton: {
                id: 'taskSorter_hideButton',
                label: 'Hide Sort Tasks button',
                type: 'checkbox',
                default: false,
                help: 'Hides the Sort Tasks button while keeping auto-sort functional',
            },
            taskSorter_sortMode: {
                id: 'taskSorter_sortMode',
                label: 'Task sort mode',
                type: 'select',
                default: 'skill',
                options: [
                    { value: 'skill', label: 'Skill / Zone' },
                    { value: 'time', label: 'Time to Completion' },
                    { value: 'protection', label: 'Protection (unprotected first)' },
                ],
                help: 'How tasks are ordered when clicking Sort Tasks. "Time to Completion" sorts fastest tasks first; combat and completed tasks go to the bottom. "Protection" puts unprotected tasks first.',
            },
            taskInventoryHighlighter: {
                id: 'taskInventoryHighlighter',
                label: 'Enable Task Inventory Highlighter button',
                type: 'checkbox',
                default: true,
                help: 'Adds a button to dim inventory items not needed for your current non-combat tasks',
            },
            taskStatistics: {
                id: 'taskStatistics',
                label: 'Show task statistics button on Tasks panel',
                type: 'checkbox',
                default: true,
                help: 'Adds a Statistics button to the Tasks panel showing overflow time, expected rewards, and completion estimates',
            },
            taskClaimCollector: {
                id: 'taskClaimCollector',
                label: 'Move Claim Reward buttons to top of task list',
                type: 'checkbox',
                default: true,
                help: 'Moves all Claim Reward buttons to a stack at the top of the task list so you can click the same spot repeatedly to claim all completed tasks',
            },
            taskGoMerge: {
                id: 'taskGoMerge',
                label: 'Merge duplicate tasks on Go',
                type: 'checkbox',
                default: true,
                help: 'When clicking Go on a task, combines the required amounts of all in-progress tasks for the same action into a single pre-filled count',
            },
            taskRerollProtection: {
                id: 'taskRerollProtection',
                label: 'Task reroll protection',
                type: 'checkbox',
                default: true,
                help: 'Protect specific tasks from accidental rerolling. Protected tasks get a green highlight and require a confirmation click before rerolling. A shield icon appears in the task panel to configure protected zones.',
            },
            taskRerollProtection_hideHighlight: {
                id: 'taskRerollProtection_hideHighlight',
                label: 'Task reroll protection: Hide green highlight',
                type: 'checkbox',
                default: false,
                help: 'Removes the green outline/glow from protected tasks while keeping the reroll confirmation active.',
            },
            taskAutoReroll: {
                id: 'taskAutoReroll',
                label: 'Task auto-reroll reminder',
                type: 'checkbox',
                default: true,
                help: 'Highlights tasks you want to reroll with a red border and reminder badge. Configure per-character via the target icon in the task panel.',
            },
            taskTokenThreshold: {
                id: 'taskTokenThreshold',
                label: 'Flag tasks by Task Token reward for reroll',
                type: 'checkbox',
                default: true,
                help: 'Highlights tasks whose Task Token reward crosses a configurable cutoff (below or above) with the same red border and reminder badge as auto-reroll. Does not click or reroll anything automatically. Configure the cutoff and direction per-character via the icon in the task panel.',
            },
        },
    },

    ui: {
        title: 'UI & Appearance',
        icon: '🎨',
        settings: {
            draggableModals: {
                id: 'draggableModals',
                label: 'Draggable modals',
                type: 'checkbox',
                default: true,
                help: 'Makes game popup modals draggable. Position is remembered per modal type across sessions.',
            },
            formatting_useKMBFormat: {
                id: 'formatting_useKMBFormat',
                label: 'Number format mode',
                type: 'select',
                default: 'compact',
                options: [
                    { value: 'full', label: 'Full (1,250,000)' },
                    { value: 'threshold', label: 'Abbreviate after 4 digits (1,250K)' },
                    { value: 'compact', label: 'Always abbreviate (1.25M)' },
                ],
                help: 'Controls how large numbers are displayed throughout the UI',
            },
            formatting_precision: {
                id: 'formatting_precision',
                label: 'Abbreviation precision (decimal digits)',
                type: 'select',
                default: '2',
                options: [
                    { value: '1', label: '1 digit (1.2M)' },
                    { value: '2', label: '2 digits (1.25M)' },
                    { value: '3', label: '3 digits (1.250M)' },
                    { value: '4', label: '4 digits (1.2500M)' },
                ],
                help: 'Number of decimal places shown when numbers are abbreviated with K/M/B suffixes',
            },
            ui_externalLinks: {
                id: 'ui_externalLinks',
                label: 'Left sidebar: Show external tool links',
                type: 'checkbox',
                default: true,
                help: 'Adds quick links to Combat Sim, Market Tracker, Enhancelator, and Milkonomy',
            },
            hideLabyrinthBadge: {
                id: 'hideLabyrinthBadge',
                label: 'Left sidebar: Hide Labyrinth ping badge',
                type: 'checkbox',
                default: false,
            },
            hideGuildBadge: {
                id: 'hideGuildBadge',
                label: 'Left sidebar: Hide Guild notification badge',
                type: 'checkbox',
                default: false,
            },
            hideNavBarGlow: {
                id: 'hideNavBarGlow',
                label: 'Left sidebar: Hide active skill glow effect',
                type: 'checkbox',
                default: false,
                help: "Removes the game's pulsing orange glow animation from the currently active skill's icon in the left navigation bar.",
            },
            hideGatheringPrompts: {
                id: 'hideGatheringPrompts',
                label: 'Left sidebar: Hide gathering prompts (Non-Gathering Iron Cow)',
                type: 'checkbox',
                default: false,
                help: 'For characters who never gather. On the Milking, Foraging and Woodcutting links, hides the XP bar, XP percentage and remaining XP, removes the glow and blocks clicks. Also hides the tutorial quest in the header and its popup while the tutorial is unfinished.',
            },
            tabReorder: {
                id: 'tabReorder',
                label: 'Character panel: Drag-and-drop tab reordering',
                type: 'checkbox',
                default: true,
                help: 'Drag tabs to rearrange the order of Inventory, Toolasha, Equipment, Houses, Abilities, and Loadout. Order persists through refresh.',
            },
            expPercentage: {
                id: 'expPercentage',
                label: 'Left sidebar: Show skill XP percentages',
                type: 'checkbox',
                default: true,
            },
            combatLevelProgress: {
                id: 'combatLevelProgress',
                label: 'Left sidebar: Show decimal Combat Level',
                type: 'checkbox',
                default: true,
                help: "Shows the unrounded Combat Level formula value from current whole skill levels (e.g. 133.2). MWI's native sidebar floors it to an integer for display.",
            },
            itemIconLevel: {
                id: 'itemIconLevel',
                label: 'Bottom left corner of icons: Show equipment level',
                type: 'checkbox',
                default: true,
            },
            loadoutEnhancementDisplay: {
                id: 'loadoutEnhancementDisplay',
                label: 'Loadout panel: Show highest-owned enhancement level on equipment icons',
                type: 'checkbox',
                default: true,
            },
            loadoutSavedLevelDisplay: {
                id: 'loadoutSavedLevelDisplay',
                label: 'Loadout panel: Show the enhancement level each loadout has saved, shown in red when the loadout will not give it',
                type: 'checkbox',
                default: true,
                dependencies: ['loadoutEnhancementDisplay'],
            },
            loadoutSnapshot: {
                id: 'loadoutSnapshot',
                label: 'Loadouts: Use saved loadouts in profit/action calculations',
                type: 'checkbox',
                default: true,
                help: "When you queue an action, Toolasha predicts its XP, time, and profit using the current saved game loadout for that skill (skill-default → all-skills-default → matching saved loadout → currently-equipped). 'Use highest enhancement level' is resolved from what you currently own. Unavailable saved equipment makes the prediction fall back to the proven currently-equipped setup; unavailable saved food/drinks do not invalidate the loadout and their missing slots are omitted. Disable to always predict using currently-equipped gear.",
            },
            showsKeyInfoInIcon: {
                id: 'showsKeyInfoInIcon',
                label: 'Bottom left corner of key icons: Show zone index',
                type: 'checkbox',
                default: true,
            },
            mapIndex: {
                id: 'mapIndex',
                label: 'Combat zones: Show zone index numbers',
                type: 'checkbox',
                default: true,
            },
        },
    },

    guild: {
        title: 'Guild',
        icon: '👥',
        settings: {
            guildXPTracker: {
                id: 'guildXPTracker',
                label: 'Track guild and member XP over time',
                type: 'checkbox',
                default: true,
                help: 'Records guild and member XP data from WebSocket messages for XP/hr calculations on the Guild panel.',
            },
            guildXPDisplay: {
                id: 'guildXPDisplay',
                label: 'Show XP/hr stats on Guild panel',
                type: 'checkbox',
                default: true,
                help: 'Displays XP/hr rates, rankings, and a weekly chart on the Guild Overview, Members, and Guild Leaderboard tabs. Disable the standalone Guild XP/h userscript if using this.',
            },
            guildIdleDisplay: {
                id: 'guildIdleDisplay',
                label: 'Guild Overview: Show idle members list',
                type: 'checkbox',
                default: true,
                help: 'Displays a list of guild members who are currently idle (not performing any action) on the Guild Overview tab.',
            },
            guildTrialSignupDisplay: {
                id: 'guildTrialSignupDisplay',
                label: 'Guild Trials: Show unsigned members list',
                type: 'checkbox',
                default: true,
                help: "Displays which guild members have not yet signed up for the current week's skilling and combat trials.",
            },
            guildTrialWhisperTemplate: {
                id: 'guildTrialWhisperTemplate',
                label: 'Guild Trials: Whisper message when clicking a name',
                type: 'text',
                default: "/w {name} Why haven't you signed up for your trial(s) yet?!",
                help: "Message pre-filled in chat when clicking an unsigned member's name. Use {name} for the player's name.",
                templateVariables: [
                    { key: '{name}', label: 'Player Name', description: 'The name of the unsigned guild member' },
                ],
            },
            guildMembersActivityTab: {
                id: 'guildMembersActivityTab',
                label: 'Guild Members: Show Activity column on',
                type: 'select',
                default: 'contributions',
                options: [
                    { value: 'status', label: 'Status tab only (native)' },
                    { value: 'contributions', label: 'Contributions tab only' },
                    { value: 'both', label: 'Both tabs' },
                ],
                help: 'Controls where the Activity column appears. "Contributions tab only" hides the native column on Status and shows it on Contributions instead.',
            },
            guildMembersShowGameMode: {
                id: 'guildMembersShowGameMode',
                label: 'Guild Members: Show Game Mode column',
                type: 'checkbox',
                default: false,
                help: 'Shows the MC/IC/LC game mode column (Status tab).',
            },
            guildMembersShowJoined: {
                id: 'guildMembersShowJoined',
                label: 'Guild Members: Show Joined column',
                type: 'checkbox',
                default: true,
                help: 'Shows the date each member joined the guild (Status tab).',
            },
            guildMembersShowLastXPH: {
                id: 'guildMembersShowLastXPH',
                label: 'Guild Members: Show Last XP/h column',
                type: 'checkbox',
                default: true,
                help: 'Shows recent XP/hr tracked by Toolasha (Contributions tab).',
            },
            guildMembersShowLastDayXPH: {
                id: 'guildMembersShowLastDayXPH',
                label: 'Guild Members: Show Last day XP/h column',
                type: 'checkbox',
                default: true,
                help: 'Shows 24-hour average XP/hr tracked by Toolasha (Contributions tab).',
            },
            guildCreditValue: {
                id: 'guildCreditValue',
                label: 'Guild Shop: Show gold cost per credit table',
                type: 'checkbox',
                default: true,
                help: 'Injects a cost-efficiency table into each guild credit exchange modal, sorted cheapest first using your profit pricing mode.',
            },
            guildTokenValueComparison: {
                id: 'guildTokenValueComparison',
                label: 'Guild Shop: Show Guild Token gold-value comparison',
                type: 'checkbox',
                default: true,
                help: 'Adds a Guild Token row to the credit exchange cost table, and a Guild Credit Value table to the Guild Token tooltip, showing gold/token via the cheapest tradeable item route to each credit type.',
            },
            guildCreditExchangeAdvisor: {
                id: 'guildCreditExchangeAdvisor',
                label: 'Guild Shop: Show exchange advisor (sell → rebuy comparison)',
                type: 'checkbox',
                default: true,
                help: 'When the selected item is not the cheapest option, shows whether selling it and rebuying the best item would yield more credits (accounts for 4% seller tax).',
            },
            guildShrineUpgradePlanner: {
                id: 'guildShrineUpgradePlanner',
                label: 'Guild Shop: Show shrine upgrade planner',
                type: 'checkbox',
                default: true,
                help: 'Adds a shrine upgrade planner to the guild credit exchange panel, showing total credit and token costs to upgrade from your current level to a target level.',
            },
        },
    },

    house: {
        title: 'House',
        icon: '🏠',
        settings: {
            houseUpgradeCosts: {
                id: 'houseUpgradeCosts',
                label: 'House: Show room upgrade costs with market prices and inventory comparison',
                type: 'checkbox',
                default: true,
            },
        },
    },

    leaderboard: {
        title: 'Leaderboard',
        icon: '🏆',
        settings: {
            leaderboardXPTracker: {
                id: 'leaderboardXPTracker',
                label: 'Track player XP over time from Leaderboard',
                type: 'checkbox',
                default: true,
                help: 'Records player XP from leaderboard WebSocket messages for XP/hr calculations on the Leaderboard panel.',
            },
            leaderboardXPDisplay: {
                id: 'leaderboardXPDisplay',
                label: 'Show XP/hr columns on Leaderboard',
                type: 'checkbox',
                default: true,
                help: 'Adds Last XP/h and Last day XP/h columns to the player Leaderboard panel.',
            },
            leaderboardCycleButtons: {
                id: 'leaderboardCycleButtons',
                label: 'Leaderboard: Buttons to step through the skilling and combat boards',
                type: 'checkbox',
                default: true,
                help: 'Adds two buttons beside the leaderboard tabs. Each click opens the next skilling (Total Level included) or combat board.',
            },
        },
    },

    notifications: {
        title: 'Notifications',
        icon: '🔔',
        settings: {
            notifiEmptyAction: {
                id: 'notifiEmptyAction',
                label: 'Browser notification when action queue is empty',
                type: 'checkbox',
                default: false,
                help: 'Only works when the game page is open',
            },
        },
    },

    colors: {
        title: 'Color Customization',
        icon: '🎨',
        settings: {
            color_profit: {
                id: 'color_profit',
                label: 'Profit/Positive Values',
                type: 'color',
                default: '#047857',
                help: 'Color used for profit, gains, and positive values',
            },
            color_loss: {
                id: 'color_loss',
                label: 'Loss/Negative Values',
                type: 'color',
                default: '#f87171',
                help: 'Color used for losses, costs, and negative values',
            },
            color_warning: {
                id: 'color_warning',
                label: 'Warnings',
                type: 'color',
                default: '#ffa500',
                help: 'Color used for warnings and important notices',
            },
            color_info: {
                id: 'color_info',
                label: 'Informational',
                type: 'color',
                default: '#60a5fa',
                help: 'Color used for informational text and highlights',
            },
            color_essence: {
                id: 'color_essence',
                label: 'Essences',
                type: 'color',
                default: '#c084fc',
                help: 'Color used for essence drops and essence-related text',
            },
            color_tooltip_profit: {
                id: 'color_tooltip_profit',
                label: 'Tooltip Profit/Positive',
                type: 'color',
                default: '#047857',
                help: 'Color for profit/positive values in tooltips (light backgrounds)',
            },
            color_tooltip_loss: {
                id: 'color_tooltip_loss',
                label: 'Tooltip Loss/Negative',
                type: 'color',
                default: '#dc2626',
                help: 'Color for loss/negative values in tooltips (light backgrounds)',
            },
            color_tooltip_info: {
                id: 'color_tooltip_info',
                label: 'Tooltip Informational',
                type: 'color',
                default: '#2563eb',
                help: 'Color for informational text in tooltips (light backgrounds)',
            },
            color_tooltip_warning: {
                id: 'color_tooltip_warning',
                label: 'Tooltip Warnings',
                type: 'color',
                default: '#ea580c',
                help: 'Color for warnings in tooltips (light backgrounds)',
            },
            color_text_primary: {
                id: 'color_text_primary',
                label: 'Primary Text',
                type: 'color',
                default: '#ffffff',
                help: 'Main text color',
            },
            color_text_secondary: {
                id: 'color_text_secondary',
                label: 'Secondary Text',
                type: 'color',
                default: '#888888',
                help: 'Dimmed/secondary text color',
            },
            color_border: {
                id: 'color_border',
                label: 'Borders',
                type: 'color',
                default: '#444444',
                help: 'Border and separator color',
            },
            color_gold: {
                id: 'color_gold',
                label: 'Gold/Currency',
                type: 'color',
                default: '#ffa500',
                help: 'Color used for gold and currency displays',
            },
            color_mirror: {
                id: 'color_mirror',
                label: "Philosopher's Mirror",
                type: 'color',
                default: '#ffd700',
                help: "Color for the Philosopher's Mirror usage line in enhancement tooltips",
            },
            color_listing_price_1m: {
                id: 'color_listing_price_1m',
                label: 'Listing Total: 1M+',
                type: 'color',
                default: '#ffd700',
                help: 'Color for market listing total prices of 1 million or more',
            },
            color_listing_price_100k: {
                id: 'color_listing_price_100k',
                label: 'Listing Total: 100K+',
                type: 'color',
                default: '#22c55e',
                help: 'Color for market listing total prices of 100K or more',
            },
            color_listing_price_10k: {
                id: 'color_listing_price_10k',
                label: 'Listing Total: 10K+',
                type: 'color',
                default: '#ffffff',
                help: 'Color for market listing total prices of 10K or more',
            },
            color_listing_price_low: {
                id: 'color_listing_price_low',
                label: 'Listing Total: <10K',
                type: 'color',
                default: '#888888',
                help: 'Color for market listing total prices under 10K',
            },
            color_accent: {
                id: 'color_accent',
                label: 'Script Accent Color',
                type: 'color',
                default: '#22c55e',
                help: 'Primary accent color for script UI elements (buttons, headers, zone numbers, XP percentages, etc.)',
            },
            color_player_1: {
                id: 'color_player_1',
                label: 'Combat Live: Player 1',
                type: 'color',
                default: '#4fc3ff',
                help: 'Color of the first party member seen in Combat Live (damage bars, charts and the label under their card)',
            },
            color_player_2: {
                id: 'color_player_2',
                label: 'Combat Live: Player 2',
                type: 'color',
                default: '#ff9f4a',
                help: 'Color of the second party member seen in Combat Live (damage bars, charts and the label under their card)',
            },
            color_player_3: {
                id: 'color_player_3',
                label: 'Combat Live: Player 3',
                type: 'color',
                default: '#c78bff',
                help: 'Color of the third party member seen in Combat Live (damage bars, charts and the label under their card)',
            },
            color_player_4: {
                id: 'color_player_4',
                label: 'Combat Live: Player 4',
                type: 'color',
                default: '#ff6a8a',
                help: 'Color of the fourth party member seen in Combat Live (damage bars, charts and the label under their card)',
            },
            color_player_5: {
                id: 'color_player_5',
                label: 'Combat Live: Player 5',
                type: 'color',
                default: '#ffe27a',
                help: 'Color of the fifth party member seen in Combat Live (damage bars, charts and the label under their card)',
            },
            color_player_6: {
                id: 'color_player_6',
                label: 'Combat Live: Player 6',
                type: 'color',
                default: '#7ff6ff',
                help: 'Color of the sixth party member seen in Combat Live (damage bars, charts and the label under their card)',
            },
            color_player_7: {
                id: 'color_player_7',
                label: 'Combat Live: Player 7',
                type: 'color',
                default: '#8fa8ff',
                help: 'Color of the seventh party member seen in Combat Live (damage bars, charts and the label under their card)',
            },
            color_player_8: {
                id: 'color_player_8',
                label: 'Combat Live: Player 8',
                type: 'color',
                default: '#e57373',
                help: 'Color of the eighth party member seen in Combat Live (damage bars, charts and the label under their card)',
            },
            color_player_9: {
                id: 'color_player_9',
                label: 'Combat Live: Player 9',
                type: 'color',
                default: '#ba68c8',
                help: 'Color of the ninth party member seen in Combat Live (damage bars, charts and the label under their card)',
            },
            color_player_10: {
                id: 'color_player_10',
                label: 'Combat Live: Player 10',
                type: 'color',
                default: '#4db6ac',
                help: 'Color of the tenth party member seen in Combat Live (damage bars, charts and the label under their card)',
            },
            color_remaining_xp: {
                id: 'color_remaining_xp',
                label: 'Remaining XP Text',
                type: 'color',
                default: '#FFFFFF',
                help: 'Color for remaining XP text below skill bars in left navigation',
            },
            color_xp_rate: {
                id: 'color_xp_rate',
                label: 'XP Rate Text',
                type: 'color',
                default: '#ffffff',
                help: 'Color for XP/hr rate text on skill bars in left navigation',
            },
            color_hours_to_level: {
                id: 'color_hours_to_level',
                label: 'Hours to Level Text',
                type: 'color',
                default: '#ffffff',
                help: 'Color for "hours till next level" text in skill tooltips',
            },
            color_inv_count: {
                id: 'color_inv_count',
                label: 'Inventory Count Text',
                type: 'color',
                default: '#ffffff',
                help: 'Color for inventory count shown on action tiles and in the action detail panel',
            },
            color_invBadge_ask: {
                id: 'color_invBadge_ask',
                label: 'Inventory Badge: Ask Price',
                type: 'color',
                default: '#047857',
                help: 'Color for Ask price badges on inventory items (seller asking price - better selling value)',
            },
            color_invBadge_bid: {
                id: 'color_invBadge_bid',
                label: 'Inventory Badge: Bid Price',
                type: 'color',
                default: '#60a5fa',
                help: 'Color for Bid price badges on inventory items (buyer bid price - instant-sell value)',
            },
            color_transmute: {
                id: 'color_transmute',
                label: 'Transmutation Rates',
                type: 'color',
                default: '#ffffff',
                help: 'Color used for transmutation success rate percentages in Item Dictionary',
            },
            color_queueLength_known: {
                id: 'color_queueLength_known',
                label: 'Queue Length: Known Value',
                type: 'color',
                default: '#ffffff',
                help: 'Color for known queue lengths (when all visible orders are counted)',
            },
            color_queueLength_estimated: {
                id: 'color_queueLength_estimated',
                label: 'Queue Length: Estimated Value',
                type: 'color',
                default: '#60a5fa',
                help: 'Color for estimated queue lengths (extrapolated from 20+ orders at same price)',
            },
        },
    },

    collectionFilters: {
        title: 'Collection Filters',
        icon: '⭐',
        settings: {
            collectionFilters: {
                id: 'collectionFilters',
                label: 'Collection Filters: Count-range, dungeon, and skilling-outfit filters',
                type: 'checkbox',
                default: true,
            },
            collectionFavorites: {
                id: 'collectionFavorites',
                label: 'Collection Favorites: Star (★) items to mark and filter favorites',
                type: 'checkbox',
                default: true,
            },
            collectionFavoritesSection: {
                id: 'collectionFavoritesSection',
                label: 'Collection Favorites: Show favorites section at top of grid',
                type: 'checkbox',
                default: true,
            },
            collectionFilters_skillingBadges: {
                id: 'collectionFilters_skillingBadges',
                label: 'Show collection count badges on skilling action tiles',
                type: 'checkbox',
                default: true,
                help: 'Displays your collection count on skilling actions (open Collections once to populate counts)',
            },
        },
    },
};

/**
 * Get a setting definition by ID
 * @param {string} settingId - Setting ID
 * @returns {Object|null} Setting definition or null
 */
export function getSettingDefinition(settingId) {
    for (const group of Object.values(settingsGroups)) {
        if (group.settings[settingId]) {
            return group.settings[settingId];
        }
    }
    return null;
}

const TEMPLATE_VARIABLE_KEY_PATTERN = /[{}]/g;

function resolveTemplateVariableField(settingDef, item, field) {
    if (!item?.key) return '';
    const def = settingDef?.templateVariables?.find((v) => v.key === item.key);
    const fallback = def?.[field] || item[field] || (field === 'label' ? item.key : '');
    if (!def) return fallback;
    const bareKey = def.key.replace(TEMPLATE_VARIABLE_KEY_PATTERN, '');
    const key = `settingsSchema.settings.${settingDef.id}.variables.${bareKey}.${field}`;
    const translated = t(key);
    return translated !== key ? translated : fallback;
}

/**
 * Resolve a template variable item's display label: locale pack entry first
 * (keyed by the bare variable key), then the definition/stored label, then the
 * raw key. Works for both templateVariables definitions and stored items.
 * @param {Object} settingDef - Setting definition (uses id + templateVariables)
 * @param {{type?: string, key?: string, label?: string}} item - Variable item or definition
 * @returns {string} Display label ('' when the item has no key)
 */
export function resolveTemplateVariableLabel(settingDef, item) {
    return resolveTemplateVariableField(settingDef, item, 'label');
}

/**
 * Resolve a template variable item's display description: locale pack entry
 * first, then the definition/stored description, else ''.
 * @param {Object} settingDef - Setting definition (uses id + templateVariables)
 * @param {{type?: string, key?: string, description?: string}} item - Variable item or definition
 * @returns {string} Display description ('' when unknown)
 */
export function resolveTemplateVariableDescription(settingDef, item) {
    return resolveTemplateVariableField(settingDef, item, 'description');
}
