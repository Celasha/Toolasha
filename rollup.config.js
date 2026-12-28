import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import { rollup } from 'rollup';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, normalize } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Read the userscript headers
const userscriptHeader = readFileSync(join(__dirname, 'userscript-header.txt'), 'utf-8');
const entrypointHeader = readFileSync(join(__dirname, 'library-headers/entrypoint.txt'), 'utf-8');

const normalizeModuleId = (id) => (id ? normalize(id.split('?')[0]) : id);

const coreExternalGlobals = new Map([
    [normalize(join(__dirname, 'src/core/storage.js')), 'Toolasha.Core.storage'],
    [normalize(join(__dirname, 'src/core/config.js')), 'Toolasha.Core.config'],
    [normalize(join(__dirname, 'src/core/websocket.js')), 'Toolasha.Core.webSocketHook'],
    [normalize(join(__dirname, 'src/core/dom-observer.js')), 'Toolasha.Core.domObserver'],
    [normalize(join(__dirname, 'src/core/tooltip-observer.js')), 'Toolasha.Core.tooltipObserver'],
    [normalize(join(__dirname, 'src/core/i18n.js')), 'Toolasha.Core.i18n'],
    [normalize(join(__dirname, 'src/core/data-manager.js')), 'Toolasha.Core.dataManager'],
    [normalize(join(__dirname, 'src/core/loadout-state.js')), 'Toolasha.Core.loadoutState'],
    [normalize(join(__dirname, 'src/core/feature-registry.js')), 'Toolasha.Core.featureRegistry'],
    [normalize(join(__dirname, 'src/core/settings-storage.js')), 'Toolasha.Core.settingsStorage'],
    [normalize(join(__dirname, 'src/core/settings-schema.js')), 'Toolasha.Core'],
    [normalize(join(__dirname, 'src/core/marketplace-session.js')), 'Toolasha.Core'],
    [normalize(join(__dirname, 'src/core/profile-manager.js')), 'Toolasha.Core.profileManager'],
    [normalize(join(__dirname, 'src/utils/performance-monitor.js')), 'Toolasha.Core.performanceMonitor'],
    [normalize(join(__dirname, 'src/utils/perf-probe.js')), 'Toolasha.Core.perfProbe'],
    [normalize(join(__dirname, 'src/api/marketplace.js')), 'Toolasha.Core.marketAPI'],
    [normalize(join(__dirname, 'src/api/market-values.js')), 'Toolasha.Core.marketValuesAPI'],
]);

const utilsExternalGlobals = new Map([
    [normalize(join(__dirname, 'src/utils/formatters.js')), 'Toolasha.Utils.formatters'],
    [normalize(join(__dirname, 'src/utils/efficiency.js')), 'Toolasha.Utils.efficiency'],
    [normalize(join(__dirname, 'src/utils/action-output-index.js')), 'Toolasha.Utils.actionOutputIndex'],
    [normalize(join(__dirname, 'src/utils/profit-helpers.js')), 'Toolasha.Utils.profitHelpers'],
    [normalize(join(__dirname, 'src/utils/profit-constants.js')), 'Toolasha.Utils.profitConstants'],
    [normalize(join(__dirname, 'src/utils/dom.js')), 'Toolasha.Utils.dom'],
    [normalize(join(__dirname, 'src/utils/dom-observer-helpers.js')), 'Toolasha.Utils.domObserverHelpers'],
    [normalize(join(__dirname, 'src/utils/timer-registry.js')), 'Toolasha.Utils.timerRegistry'],
    [normalize(join(__dirname, 'src/utils/bonus-revenue-calculator.js')), 'Toolasha.Utils.bonusRevenueCalculator'],
    [normalize(join(__dirname, 'src/utils/enhancement-multipliers.js')), 'Toolasha.Utils.enhancementMultipliers'],
    [normalize(join(__dirname, 'src/utils/experience-parser.js')), 'Toolasha.Utils.experienceParser'],
    [normalize(join(__dirname, 'src/utils/market-listings.js')), 'Toolasha.Utils.marketListings'],
    [normalize(join(__dirname, 'src/utils/action-calculator.js')), 'Toolasha.Utils.actionCalculator'],
    [normalize(join(__dirname, 'src/utils/action-panel-helper.js')), 'Toolasha.Utils.actionPanelHelper'],
    [normalize(join(__dirname, 'src/utils/tea-parser.js')), 'Toolasha.Utils.teaParser'],
    [normalize(join(__dirname, 'src/utils/buff-parser.js')), 'Toolasha.Utils.buffParser'],
    [normalize(join(__dirname, 'src/utils/selectors.js')), 'Toolasha.Utils.selectors'],
    [normalize(join(__dirname, 'src/utils/house-efficiency.js')), 'Toolasha.Utils.houseEfficiency'],
    [normalize(join(__dirname, 'src/utils/experience-calculator.js')), 'Toolasha.Utils.experienceCalculator'],
    [normalize(join(__dirname, 'src/utils/market-data.js')), 'Toolasha.Utils.marketData'],
    [normalize(join(__dirname, 'src/utils/ability-cost-calculator.js')), 'Toolasha.Utils.abilityCalc'],
    [normalize(join(__dirname, 'src/utils/equipment-parser.js')), 'Toolasha.Utils.equipmentParser'],
    [normalize(join(__dirname, 'src/utils/ui-components.js')), 'Toolasha.Utils.uiComponents'],
    [normalize(join(__dirname, 'src/utils/enhancement-config.js')), 'Toolasha.Utils.enhancementConfig'],
    [normalize(join(__dirname, 'src/utils/warning-icon.js')), 'Toolasha.Utils.warningIcon'],
    [normalize(join(__dirname, 'src/utils/price-cache-outlier-guard.js')), 'Toolasha.Utils.priceCacheOutlierGuard'],
    [normalize(join(__dirname, 'src/utils/enhancement-gear-detector.js')), 'Toolasha.Utils.enhancementGearDetector'],
    [normalize(join(__dirname, 'src/utils/react-input.js')), 'Toolasha.Utils.reactInput'],
    [normalize(join(__dirname, 'src/utils/material-calculator.js')), 'Toolasha.Utils.materialCalculator'],
    [normalize(join(__dirname, 'src/utils/token-valuation.js')), 'Toolasha.Utils.tokenValuation'],
    [normalize(join(__dirname, 'src/utils/pricing-helper.js')), 'Toolasha.Utils.pricingHelper'],
    [normalize(join(__dirname, 'src/utils/cleanup-registry.js')), 'Toolasha.Utils.cleanupRegistry'],
    [normalize(join(__dirname, 'src/utils/house-cost-calculator.js')), 'Toolasha.Utils.houseCostCalculator'],
    [normalize(join(__dirname, 'src/utils/enhancement-calculator.js')), 'Toolasha.Utils.enhancementCalculator'],
]);

// Combat feature singletons imported cross-library (by ui, ui2, actions)
// Must be external so they reference the shared Combat.* globals instead of bundling duplicates: a
// private copy is never initialised, so it would silently report "no dungeon running / no combat data".
// (loadout-snapshot is accessed lazily at runtime via window.Toolasha.Combat.loadoutSnapshot.)
const combatFeatureExternals = new Map([
    [normalize(join(__dirname, 'src/features/combat/dungeon-tracker.js')), 'Toolasha.Combat.dungeonTracker'],
    [
        normalize(join(__dirname, 'src/features/combat/dungeon-tracker-storage.js')),
        'Toolasha.Combat.dungeonTrackerStorage',
    ],
    [
        normalize(join(__dirname, 'src/features/combat-stats/combat-stats-data-collector.js')),
        'Toolasha.Combat.combatStatsDataCollector',
    ],
]);

// Actions feature singletons imported cross-library (by ui, ui2)
// Must be external so they reference the shared Actions.* global instead of bundling a private copy
const actionsFeatureExternals = new Map([
    [normalize(join(__dirname, 'src/features/actions/action-time-display.js')), 'Toolasha.Actions.actionTimeDisplay'],
]);

// Simulator modules imported cross-library (by combat, ui, ui2). The Sim library owns the one copy
// (the runners keep module-level worker state; the engine keeps the game-data singleton), so every
// other library must reference it instead of bundling a private duplicate.
// Default-exported modules (engine/player.js) are exposed as the value itself, not a namespace.
const simExternalGlobals = new Map([
    [normalize(join(__dirname, 'src/features/combat-sim/combat-sim-adapter.js')), 'Toolasha.Sim.combatSimAdapter'],
    [normalize(join(__dirname, 'src/features/combat-sim/combat-sim-runner.js')), 'Toolasha.Sim.combatSimRunner'],
    [normalize(join(__dirname, 'src/features/combat-sim/all-zones-runner.js')), 'Toolasha.Sim.allZonesRunner'],
    [
        normalize(join(__dirname, 'src/features/combat-sim/ability-timing-calculator.js')),
        'Toolasha.Sim.abilityTimingCalculator',
    ],
    [normalize(join(__dirname, 'src/features/combat-sim/skilling-sim-helpers.js')), 'Toolasha.Sim.skillingSimHelpers'],
    [normalize(join(__dirname, 'src/features/combat-sim/engine/game-data.js')), 'Toolasha.Sim.engineGameData'],
    [normalize(join(__dirname, 'src/features/combat-sim/engine/player.js')), 'Toolasha.Sim.enginePlayer'],
    [normalize(join(__dirname, 'src/features/combat-sim/kernel/kernel-service.js')), 'Toolasha.Sim.kernelService'],
]);

// Market modules imported cross-library (by combat, actions, ui)
// Must be external so they reference the shared Market.* globals instead of bundling duplicates
const marketExternalGlobals = new Map([
    [
        normalize(join(__dirname, 'src/features/market/expected-value-calculator.js')),
        'Toolasha.Market.expectedValueCalculator',
    ],
    [normalize(join(__dirname, 'src/features/market/profit-calculator.js')), 'Toolasha.Market.profitCalculator'],
    [
        normalize(join(__dirname, 'src/features/market/alchemy-profit-calculator.js')),
        'Toolasha.Market.alchemyProfitCalculator',
    ],
]);

const buildGlobals = (globalsMap) => Object.fromEntries(globalsMap.entries());
const buildExternal = (globalsMap) => (id) => globalsMap.has(normalizeModuleId(id));

// Preserve the suffix so only the matching loader handles the resolved module.
const resolveWithSuffix = (suffix) => (source, importer) =>
    importer && source.endsWith(suffix) ? join(dirname(importer), source.replace(suffix, '')) + suffix : null;

// Custom plugin to import CSS as raw strings
function cssRawPlugin() {
    const suffix = '?raw';
    return {
        name: 'css-raw',
        resolveId: resolveWithSuffix(suffix),
        load(id) {
            if (id.endsWith(suffix)) {
                const cssPath = id.replace(suffix, '');
                const css = readFileSync(cssPath, 'utf-8');
                return `export default ${JSON.stringify(css)};`;
            }
            return null;
        },
    };
}

/**
 * Custom plugin to bundle JS worker entry points into inline strings.
 * Import with '?worker' suffix: import code from './my-worker.js?worker';
 * The imported value is the bundled worker source as a string.
 */
function workerBundlePlugin() {
    const suffix = '?worker';
    const cache = new Map();
    return {
        name: 'worker-bundle',
        resolveId: resolveWithSuffix(suffix),
        async load(id) {
            if (!id.endsWith(suffix)) return null;

            const entryPath = id.replace(suffix, '');

            // Cache to avoid re-bundling on watch rebuilds within same run
            if (cache.has(entryPath)) return cache.get(entryPath);

            // Bundle the worker entry with its own rollup build
            const bundle = await rollup({
                input: entryPath,
                plugins: [resolve({ browser: true, preferBuiltins: false }), commonjs()],
            });

            const { output } = await bundle.generate({
                format: 'iife',
                name: 'CombatSimWorker',
            });

            const code = output[0].code;
            const result = `export default ${JSON.stringify(code)};`;
            cache.set(entryPath, result);
            return result;
        },
    };
}

// Worker caches and Rollup plugin state are private to each build.
function bundlePlugins() {
    return [cssRawPlugin(), workerBundlePlugin(), resolve({ browser: true, preferBuiltins: false }), commonjs()];
}

// Check if we should build for production (multi-bundle)
const isProduction = process.env.BUILD_MODE === 'production';
const buildTarget = process.env.BUILD_TARGET || 'dev';
const isStandaloneDevBuild = buildTarget === 'dev-standalone';
const devOutputFile = isStandaloneDevBuild ? 'dist/Toolasha-dev.user.js' : 'dist/Toolasha.user.js';

// The standalone dev/test build must be visibly distinct from production and must never share
// its persistent IndexedDB namespace (TLA-022) - both are driven off this one build-time marker
// so no runtime heuristic (filename/URL/version) has to guess which build is running.
const devUserscriptHeader = isStandaloneDevBuild
    ? userscriptHeader
          .replace('// @name         Toolasha\n', '// @name         Toolasha DEV\n')
          .replace(/^\/\/ @downloadURL.*\n/m, '')
          .replace(/^\/\/ @updateURL.*\n/m, '')
    : userscriptHeader;
const devBuildIntro = isStandaloneDevBuild ? "globalThis.__TOOLASHA_BUILD_CHANNEL__ = 'dev-standalone';\n" : '';

// Development build configuration (single bundle for local testing)
const devConfig = {
    input: 'src/dev-entrypoint.js',
    output: {
        file: devOutputFile,
        format: 'iife',
        name: 'Toolasha',
        banner: devUserscriptHeader,
        intro: devBuildIntro,
    },
    plugins: bundlePlugins(),
};

// Production build configuration (multi-bundle for Greasyfork)
const prodLibraries = [
    ['core', 'ToolashaCore'],
    ['utils', 'ToolashaUtils'],
    ['market', 'ToolashaMarket'],
    ['sim', 'ToolashaSim'],
    ['actions', 'ToolashaActions'],
    ['combat', 'ToolashaCombat'],
    ['ui', 'ToolashaUI'],
    ['ui2', 'ToolashaUI2'],
];

const prodEntrypoint = {
    input: 'src/entrypoint.js',
    output: {
        file: 'dist/Toolasha.user.js',
        format: 'iife',
        name: 'ToolashaEntrypoint',
        banner: entrypointHeader,
    },
    // Entrypoint doesn't need any plugins - it just uses window.Toolasha
    plugins: [],
};

const coreAndUtils = new Map([...coreExternalGlobals, ...utilsExternalGlobals]);

const prodConfig = [
    ...prodLibraries.map(([key, name]) => {
        let externals;

        if (key === 'utils') {
            externals = coreExternalGlobals;
        } else if (key === 'market') {
            externals = coreAndUtils;
        } else if (key !== 'core') {
            // sim, actions, combat, ui, ui2 — need core + utils + market externals
            externals = new Map([...coreAndUtils, ...marketExternalGlobals]);
            // everything except the Sim library itself reaches the simulator through Toolasha.Sim
            if (key !== 'sim') {
                for (const [k, v] of simExternalGlobals) externals.set(k, v);
            }
            // ui, ui2 and actions treat combat feature singletons as externals to avoid duplicate instances
            if (key === 'ui' || key === 'ui2' || key === 'actions') {
                for (const [k, v] of combatFeatureExternals) externals.set(k, v);
            }
            // ui and ui2 load after actions, so they can reach its singletons too
            if (key === 'ui' || key === 'ui2') {
                for (const [k, v] of actionsFeatureExternals) externals.set(k, v);
            }
        }

        return {
            input: `src/libraries/${key}.js`,
            external: externals ? buildExternal(externals) : undefined,
            output: {
                file: `dist/libraries/toolasha-${key}.js`,
                format: 'iife',
                name,
                banner: readFileSync(join(__dirname, `library-headers/${key}.txt`), 'utf-8'),
                ...(externals ? { globals: buildGlobals(externals) } : {}),
            },
            plugins: bundlePlugins(),
        };
    }),
    prodEntrypoint,
];

export default isProduction ? prodConfig : devConfig;
