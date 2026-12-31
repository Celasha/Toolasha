/**
 * UI Library 2
 * Secondary UI features split out of the UI library so each bundle stays under the
 * jsDelivr/Tampermonkey @require size cap (2 MiB) — dictionary, house, guild, leaderboard,
 * notifications, alchemy history, risk of ruin, enhancement, queue/character activity, and
 * assorted smaller UI toggles.
 *
 * Exports to: window.Toolasha.UI (merged alongside the primary UI library — this library must
 * be @required AFTER toolasha-ui.js so the merge target already exists)
 */

// UI features
import equipmentLevelDisplay from '../features/ui/equipment-level-display.js';
import alchemyItemDimming from '../features/ui/alchemy-item-dimming.js';
import combatLevelProgress from '../features/ui/combat-level-progress.js';
import combatLive from '../features/combat-live/combat-live.js';
import externalLinks from '../features/ui/external-links.js';
import hideLabyrinthBadge from '../features/ui/hide-labyrinth-badge.js';
import hideNavBarGlow from '../features/ui/hide-nav-bar-glow.js';
import hideGatheringPrompts from '../features/ui/hide-gathering-prompts.js';
import warningHoverTips from '../features/ui/warning-hover-tips.js';
import tooltipFit from '../features/ui/tooltip-fit.js';
import tabReorder from '../features/ui/tab-reorder.js';

// Navigation features
import altClickNavigation from '../features/navigation/alt-click-navigation.js';
import tokenShopShortcuts from '../features/navigation/token-shop-shortcuts.js';

// Action features
import lootLogStats from '../features/actions/loot-log-stats.js';

// House
import housePanelObserver from '../features/house/house-panel-observer.js';

// Dictionary
import transmuteRates from '../features/dictionary/transmute-rates.js';
import viewActionButton from '../features/dictionary/view-action-button.js';

// Alchemy History
import transmuteHistoryTracker from '../features/alchemy/transmute-history-tracker.js';
import coinifyHistoryTracker from '../features/alchemy/coinify-history-tracker.js';
import decomposeHistoryTracker from '../features/alchemy/decompose-history-tracker.js';
import alchemyHistoryViewer from '../features/alchemy/alchemy-history-viewer.js';
import alchemyActionProtection from '../features/alchemy/alchemy-action-protection.js';

// Enhancement
import enhancementFeature from '../features/enhancement/enhancement-feature.js';
import xphCalculator from '../features/enhancement/xph-calculator.js';
import enhancementProtectionMarketplace from '../features/enhancement/enhancement-protection-marketplace.js';

// Risk of Ruin
import riskOfRuinUI from '../features/risk-of-ruin/risk-of-ruin-ui.js';

// Guild
import guildXPTracker from '../features/guild/guild-xp-tracker.js';
import guildXPDisplay from '../features/guild/guild-xp-display.js';
import guildCreditValue from '../features/guild/guild-credit-value.js';

// Leaderboard
import leaderboardXPTracker from '../features/leaderboard/leaderboard-xp-tracker.js';
import leaderboardXPDisplay from '../features/leaderboard/leaderboard-xp-display.js';
import leaderboardCycleButtons from '../features/leaderboard/leaderboard-cycle-buttons.js';

// Notifications
import emptyQueueNotification from '../features/notifications/empty-queue-notification.js';

// Queue Monitor
import queueMonitor from '../features/queue-monitor/queue-monitor.js';
import characterActivity from '../features/character-activity/character-activity.js';
import characterActivityCollector from '../features/character-activity/character-activity-collector.js';

// Export to global namespace (merge into the UI namespace the primary UI library created)
const toolashaRoot = window.Toolasha || {};
window.Toolasha = toolashaRoot;

if (typeof unsafeWindow !== 'undefined') {
    unsafeWindow.Toolasha = toolashaRoot;
}

toolashaRoot.UI = Object.assign(toolashaRoot.UI || {}, {
    equipmentLevelDisplay,
    alchemyItemDimming,
    combatLevelProgress,
    combatLive,
    externalLinks,
    hideLabyrinthBadge,
    hideNavBarGlow,
    hideGatheringPrompts,
    warningHoverTips,
    tooltipFit,
    tabReorder,
    altClickNavigation,
    tokenShopShortcuts,
    lootLogStats,
    housePanelObserver,
    transmuteRates,
    viewActionButton,
    transmuteHistoryTracker,
    coinifyHistoryTracker,
    decomposeHistoryTracker,
    alchemyHistoryViewer,
    alchemyActionProtection,
    enhancementFeature,
    xphCalculator,
    enhancementProtectionMarketplace,
    riskOfRuinUI,
    guildXPTracker,
    guildXPDisplay,
    guildCreditValue,
    leaderboardXPTracker,
    leaderboardXPDisplay,
    leaderboardCycleButtons,
    emptyQueueNotification,
    queueMonitor,
    characterActivity,
    // Raw collector singleton (as opposed to the wrapped characterActivity feature module above) -
    // exposed so character-select-renderer.js in the ui.js bundle (loaded BEFORE this one) can
    // reach it lazily at runtime via window.Toolasha.UI, since Rollup's externals/globals binding
    // only works for forward dependencies (owner loads before consumer).
    characterActivityCollector,
});

console.log('[Toolasha] UI library 2 loaded');
