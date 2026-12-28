/**
 * Networth Feature - Main Coordinator
 * Manages networth calculation and display updates
 */

import config from '../../core/config.js';
import connectionState from '../../core/connection-state.js';
import dataManager from '../../core/data-manager.js';
import marketAPI from '../../api/marketplace.js';
import { calculateNetworth } from './networth-calculator.js';
import { networthHeaderDisplay, networthInventoryDisplay } from './networth-display.js';
import { createTimerRegistry } from '../../utils/timer-registry.js';
import { createPauseRegistry } from '../../utils/pause-registry.js';
import networthCache from './networth-cache.js';
import networthHistory from './networth-history.js';
import networthHistoryChart from './networth-history-chart.js';
import { initExclusions } from './networth-exclusions.js';
import networthExclusionPopup from './networth-exclusion-popup.js';

class NetworthFeature {
    constructor() {
        this.isActive = false;
        this.currentData = null;
        this.generation = 0;
        this.initialization = null;
        this.timerRegistry = createTimerRegistry();
        this.pauseRegistry = null;
        this.priceUpdateHandler = null;
        this.pricingModeHandler = null;
        this.itemsUpdateHandler = null;
        this.priceUpdateDebounceTimer = null;
        this.itemsUpdateDebounceTimer = null;
        this.recalculation = null;
        this.recalculationQueued = false;
    }

    /**
     * Initialize the networth feature
     */
    async initialize() {
        if (this.isActive) return;
        if (this.initialization) return this.initialization;
        const generation = this.generation;
        this.initialization = this._initialize(generation);
        try {
            await this.initialization;
        } finally {
            if (this.generation === generation) this.initialization = null;
        }
    }

    async _initialize(generation) {
        // Set reference in display components so they can trigger recalculation
        networthHeaderDisplay.setNetworthFeature(this);
        networthInventoryDisplay.setNetworthFeature(this);

        // Initialize exclusions from storage
        await initExclusions();
        if (this.generation !== generation) return;

        // Initialize header display (always enabled with networth feature)
        if (config.isFeatureEnabled('networth')) {
            networthHeaderDisplay.initialize();
        }

        // Initialize inventory panel display (separate toggle)
        if (config.isFeatureEnabled('inventorySummary')) {
            networthInventoryDisplay.initialize();
        }

        if (!this.pauseRegistry) {
            this.pauseRegistry = createPauseRegistry();
            this.pauseRegistry.register(
                'networth-event-listeners',
                () => this.pauseListeners(),
                () => this.resumeListeners()
            );
        }

        // Set up event-driven updates instead of polling
        this.setupEventListeners();

        // Initial calculation
        if (connectionState.isConnected()) {
            await this.recalculate();
            if (this.generation !== generation) return;
        }

        // Initialize networth history tracker (hourly snapshots for chart)
        if (config.getSetting('networth_historyChart')) {
            networthHistoryChart.setNetworthFeature(this);
            await networthHistory.initialize(this);
            if (this.generation !== generation) return;
        }

        this.isActive = true;
    }

    /**
     * Set up event listeners for automatic updates
     */
    setupEventListeners() {
        // Listen for market price updates
        this.priceUpdateHandler = () => {
            // Debounce price updates to avoid excessive recalculation
            clearTimeout(this.priceUpdateDebounceTimer);
            this.priceUpdateDebounceTimer = setTimeout(() => {
                if (this.isActive && connectionState.isConnected()) {
                    this.recalculate();
                }
            }, 1000); // 1 second debounce for price updates
        };

        marketAPI.on(this.priceUpdateHandler);

        // Listen for pricing mode changes
        this.pricingModeHandler = () => {
            if (this.isActive && connectionState.isConnected()) {
                networthCache.clear();
                this.recalculate();
            }
        };
        config.onSettingChange('networth_pricingMode', this.pricingModeHandler);

        // Listen for inventory changes
        this.itemsUpdateHandler = () => {
            // Debounce item updates with a maxWait so continuous actions still trigger a refresh
            clearTimeout(this.itemsUpdateDebounceTimer);
            this.itemsUpdateDebounceTimer = setTimeout(() => {
                if (this.isActive && connectionState.isConnected()) {
                    clearTimeout(this.itemsUpdateMaxWaitTimer);
                    this.itemsUpdateMaxWaitTimer = null;
                    this.recalculate();
                }
            }, 500); // 500ms debounce for inventory changes

            // maxWait: force a recalculation at least every 30s under continuous load
            if (!this.itemsUpdateMaxWaitTimer) {
                this.itemsUpdateMaxWaitTimer = setTimeout(() => {
                    this.itemsUpdateMaxWaitTimer = null;
                    clearTimeout(this.itemsUpdateDebounceTimer);
                    this.itemsUpdateDebounceTimer = null;
                    if (this.isActive && connectionState.isConnected()) {
                        this.recalculate();
                    }
                }, 30_000);
            }
        };

        dataManager.on('items_updated', this.itemsUpdateHandler);
    }

    /**
     * Pause event listeners (called when tab is hidden)
     */
    pauseListeners() {
        // Clear any pending debounce timers
        clearTimeout(this.priceUpdateDebounceTimer);
        clearTimeout(this.itemsUpdateDebounceTimer);
        clearTimeout(this.itemsUpdateMaxWaitTimer);
        this.itemsUpdateMaxWaitTimer = null;
    }

    /**
     * Resume event listeners (called when tab is visible)
     */
    resumeListeners() {
        // Recalculate immediately when resuming
        if (this.isActive && connectionState.isConnected()) {
            this.recalculate();
        }
    }

    /**
     * Recalculate networth and update displays
     */
    async recalculate() {
        if (!connectionState.isConnected()) {
            return;
        }

        if (this.recalculation) {
            this.recalculationQueued = true;
            return this.recalculation;
        }

        this.recalculation = this.runRecalculations();
        return this.recalculation;
    }

    async runRecalculations() {
        const generation = this.generation;
        try {
            // Refresh once more if state changed while a worker was still running.
            do {
                this.recalculationQueued = false;
                await this.updateNetworth();
                if (generation !== this.generation) return;
            } while (this.recalculationQueued && connectionState.isConnected());
        } finally {
            if (generation === this.generation) this.recalculation = null;
        }
    }

    async updateNetworth() {
        try {
            // Calculate networth
            const generation = this.generation;
            const networthData = await calculateNetworth(() => generation === this.generation);
            if (generation !== this.generation) return;
            this.currentData = networthData;

            // Update displays
            if (config.isFeatureEnabled('networth')) {
                networthHeaderDisplay.update(networthData);
            }

            if (config.isFeatureEnabled('inventorySummary')) {
                networthInventoryDisplay.update(networthData);
            }

            // Refresh exclusion popup if open (updates amounts after recalculation)
            networthExclusionPopup.refresh(networthData);
        } catch (error) {
            console.error('[Networth] Error calculating networth:', error);
        }
    }

    /**
     * Disable the feature
     */
    disable() {
        // Invalidate pending initialization and calculations without blocking a new character.
        this.generation++;
        this.initialization = null;
        this.recalculation = null;

        // Clear debounce timers
        clearTimeout(this.priceUpdateDebounceTimer);
        clearTimeout(this.itemsUpdateDebounceTimer);
        clearTimeout(this.itemsUpdateMaxWaitTimer);
        this.itemsUpdateMaxWaitTimer = null;

        // Unregister event listeners
        if (this.priceUpdateHandler) {
            marketAPI.off(this.priceUpdateHandler);
            this.priceUpdateHandler = null;
        }

        if (this.pricingModeHandler) {
            config.offSettingChange('networth_pricingMode', this.pricingModeHandler);
            this.pricingModeHandler = null;
        }

        if (this.itemsUpdateHandler) {
            dataManager.off('items_updated', this.itemsUpdateHandler);
            this.itemsUpdateHandler = null;
        }

        if (this.pauseRegistry) {
            this.pauseRegistry.unregister('networth-event-listeners');
            this.pauseRegistry.cleanup();
            this.pauseRegistry = null;
        }

        this.timerRegistry.clearAll();

        networthHeaderDisplay.disable();
        networthInventoryDisplay.disable();
        networthHistory.disable();
        networthHistoryChart.closeModal();
        networthExclusionPopup.close();

        // Clear the enhancement cost cache (character-specific)
        networthCache.clear();

        this.currentData = null;
        this.recalculationQueued = false;
        this.isActive = false;
    }
}

const networthFeature = new NetworthFeature();

export default networthFeature;
