/**
 * Foundation Core Library
 * Core infrastructure, shared instrumentation and API clients
 *
 * Exports to: window.Toolasha.Core
 */

// The efficiency probe first: when switched on it must be in place before any other module registers a callback.
import perfProbe from '../utils/perf-probe.js';

// Core modules
import storage from '../core/storage.js';
import config from '../core/config.js';
import webSocketHook from '../core/websocket.js';
import domObserver from '../core/dom-observer.js';
import dataManager from '../core/data-manager.js';
import loadoutState from '../core/loadout-state.js';
import featureRegistry from '../core/feature-registry.js';
import settingsStorage from '../core/settings-storage.js';
import {
    settingsGroups,
    getSettingDefinition,
    resolveSettingDefault,
    resolveTemplateItems,
    resolveTemplateVariableLabel,
    resolveTemplateVariableDescription,
} from '../core/settings-schema.js';
import { setCurrentProfile, getCurrentProfile, clearCurrentProfile } from '../core/profile-manager.js';
import { marketplaceSession, MARKETPLACE_OWNER } from '../core/marketplace-session.js';
import tooltipObserver from '../core/tooltip-observer.js';
import i18n from '../core/i18n.js';
import performanceMonitor from '../utils/performance-monitor.js';

// API modules
import marketAPI from '../api/marketplace.js';
import marketValuesAPI from '../api/market-values.js';

// Export to global namespace
const toolashaRoot = window.Toolasha || {};
window.Toolasha = toolashaRoot;

if (typeof unsafeWindow !== 'undefined') {
    unsafeWindow.Toolasha = toolashaRoot;
}

toolashaRoot.Core = {
    storage,
    config,
    webSocketHook,
    domObserver,
    dataManager,
    loadoutState,
    featureRegistry,
    settingsStorage,
    settingsGroups,
    getSettingDefinition,
    resolveSettingDefault,
    resolveTemplateItems,
    resolveTemplateVariableLabel,
    resolveTemplateVariableDescription,
    tooltipObserver,
    i18n,
    profileManager: {
        setCurrentProfile,
        getCurrentProfile,
        clearCurrentProfile,
    },
    marketAPI,
    marketValuesAPI,
    performanceMonitor,
    perfProbe,
    marketplaceSession,
    MARKETPLACE_OWNER,
};

console.log('[Toolasha] Core library loaded');
