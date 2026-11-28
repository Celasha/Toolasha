/**
 * Combat Library
 * Combat, abilities, and combat stats features
 *
 * Exports to: window.Toolasha.Combat
 */

// Combat features
import zoneIndices from '../features/combat/zone-indices.js';
import loadoutEnhancementDisplay from '../features/combat/loadout-enhancement-display.js';
import loadoutSnapshot from '../features/combat/loadout-snapshot.js';
import scrollSimulator from '../features/combat/scroll-simulator.js';
import scrollSimulatorUI from '../features/combat/scroll-simulator-ui.js';
import dungeonTracker from '../features/combat/dungeon-tracker.js';
import dungeonTrackerStorage from '../features/combat/dungeon-tracker-storage.js';
import combatStatsDataCollector from '../features/combat-stats/combat-stats-data-collector.js';
import dungeonTrackerUI from '../features/combat/dungeon-tracker-ui.js';
import dungeonTrackerChatAnnotations from '../features/combat/dungeon-tracker-chat-annotations.js';
import combatSummary from '../features/combat/combat-summary.js';
import combatBattleCounter from '../features/combat/combat-battle-counter.js';
import labyrinthTracker from '../features/combat/labyrinth-tracker.js';
import labyrinthBestLevel from '../features/combat/labyrinth-best-level.js';
import labyrinthShopPrices from '../features/combat/labyrinth-shop-prices.js';
import labyrinthClearRate from '../features/combat/labyrinth-clear-rate.js';
import labyrinthMissingSupplies from '../features/combat/labyrinth-missing-supplies.js';
import labyrinthGridScale from '../features/combat/labyrinth-grid-scale.js';
import * as combatSimIntegrationMetz from '../features/combat/combat-sim-integration-metz.js';
import { constructExportObject } from '../features/combat/combat-sim-export.js';
import {
    constructMetzTeamExport,
    constructMetzCharacterExport,
    applyLoadoutOverrideToMetzCharacter,
} from '../features/combat/combat-sim-export-metz.js';
import { startMetzLoadoutPublisher } from '../features/combat/combat-sim-loadouts-metz.js';
import { constructMilkonomyExport } from '../features/combat/milkonomy-export.js';
import combatSim from '../features/combat-sim/combat-sim.js';
import labSim from '../features/combat-sim/lab-sim.js';

// Combat stats
import combatStats from '../features/combat-stats/combat-stats.js';
import combatConsumableTimer from '../features/combat/combat-consumable-timer.js';

// Abilities
import abilityBookCalculator from '../features/abilities/ability-book-calculator.js';
import abilityTooltipTiming from '../features/abilities/ability-tooltip-timing.js';

// Profile (combat score)
import combatScore from '../features/profile/combat-score.js';
import characterCardButton from '../features/profile/character-card-button.js';
import eliteAchievementReminder from '../features/profile/elite-achievement-reminder.js';

// Export to global namespace
const toolashaRoot = window.Toolasha || {};
window.Toolasha = toolashaRoot;

if (typeof unsafeWindow !== 'undefined') {
    unsafeWindow.Toolasha = toolashaRoot;
}

toolashaRoot.Combat = {
    zoneIndices,
    loadoutEnhancementDisplay,
    loadoutSnapshot,
    scrollSimulator,
    scrollSimulatorUI,
    dungeonTracker,
    dungeonTrackerStorage,
    combatStatsDataCollector,
    dungeonTrackerUI,
    dungeonTrackerChatAnnotations,
    combatSummary,
    combatBattleCounter,
    labyrinthTracker,
    labyrinthBestLevel,
    labyrinthShopPrices,
    labyrinthClearRate,
    labyrinthMissingSupplies,
    labyrinthGridScale,
    combatSimIntegrationMetz,
    startMetzLoadoutPublisher,
    combatSimExport: {
        constructExportObject,
        constructMilkonomyExport,
    },
    combatSimExportMetz: {
        constructMetzTeamExport,
        constructMetzCharacterExport,
        applyLoadoutOverrideToMetzCharacter,
    },
    combatStats,
    combatConsumableTimer,
    abilityBookCalculator,
    abilityTooltipTiming,
    combatScore,
    characterCardButton,
    eliteAchievementReminder,
    combatSim,
    labSim,
};

console.log('[Toolasha] Combat library loaded');
