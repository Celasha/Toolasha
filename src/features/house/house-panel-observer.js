/**
 * House Panel Observer
 * Detects house upgrade modal and injects cost displays
 */

import domObserver from '../../core/dom-observer.js';
import houseCostCalculator from './house-cost-calculator.js';
import houseCostDisplay from './house-cost-display.js';
import dataManager from '../../core/data-manager.js';
import { createMutationWatcher } from '../../utils/dom-observer-helpers.js';
import { createCleanupRegistry } from '../../utils/cleanup-registry.js';
import { getHouseRoomName } from '../../utils/game-i18n.js';

class HousePanelObserver {
    constructor() {
        this.isActive = false;
        this.cleanupRegistry = createCleanupRegistry();
        this.modalCleanups = new Map();
    }

    /**
     * Initialize the observer
     */
    async initialize() {
        if (this.isActive) return;

        const registry = this.cleanupRegistry;
        await houseCostCalculator.initialize();
        if (this.isActive || registry !== this.cleanupRegistry) return;

        // Settings remain active while costs are toggled off, until the panel owner stops.
        registry.registerCleanup(houseCostDisplay.setupSettingListener());
        houseCostDisplay.initialize();

        // Register modal observer
        this.registerObservers();

        this.isActive = true;
    }

    /**
     * Register DOM observers
     */
    registerObservers() {
        // Watch for house modal appearing
        const unregisterModal = domObserver.onClass(
            'HousePanelObserver-Modal',
            'HousePanel_modalContent',
            (modalContent) => {
                this.handleHouseModal(modalContent);
            }
        );
        this.cleanupRegistry.registerCleanup(unregisterModal);
    }

    /**
     * Handle house modal appearing
     * @param {Element} modalContent - The house panel modal content element
     */
    handleHouseModal(modalContent) {
        // Several added ancestors can report the same modal in one observer delivery.
        for (const [modal, stop] of this.modalCleanups) {
            if (!modal.isConnected) {
                stop();
                this.modalCleanups.delete(modal);
            }
        }
        if (!modalContent.isConnected || this.modalCleanups.has(modalContent)) return;

        const loadTimeout = setTimeout(() => {
            if (!modalContent.isConnected) {
                this.modalCleanups.delete(modalContent);
                return;
            }
            this.modalCleanups.set(modalContent, this.observeModalChanges(modalContent));
            this.processModalContent(modalContent);
        }, 100);
        this.modalCleanups.set(modalContent, () => clearTimeout(loadTimeout));
    }

    /**
     * Process the modal content (single room display)
     * @param {Element} modalContent - The house panel modal content
     */
    async processModalContent(modalContent) {
        // Identify which room is currently displayed
        const houseRoomHrid = this.identifyRoomFromModal(modalContent);

        if (!houseRoomHrid) {
            return;
        }

        // Find the costs section to add our column
        const costsSection = modalContent.querySelector('[class*="HousePanel_costs"]');

        if (!costsSection) {
            return;
        }

        // Add our cost display as a column
        await houseCostDisplay.addCostColumn(costsSection, houseRoomHrid, modalContent);
    }

    /**
     * Identify house room HRID from modal header
     * @param {Element} modalContent - The modal content element
     * @returns {string|null} House room HRID
     */
    identifyRoomFromModal(modalContent) {
        const initData = dataManager.getInitClientData();
        if (!initData || !initData.houseRoomDetailMap) {
            return null;
        }

        // Get room name from header
        const header = modalContent.querySelector('[class*="HousePanel_header"]');
        if (!header) {
            return null;
        }

        const roomName = header.textContent.trim();

        // Match against room names in game data.
        // The game renders the room name in its locale, so compare against both
        // the English data name and the game-translated name.
        for (const [hrid, roomData] of Object.entries(initData.houseRoomDetailMap)) {
            const localized = getHouseRoomName(hrid, roomData.name);
            if (roomName === roomData.name || roomName === localized) {
                return hrid;
            }
        }

        return null;
    }

    /**
     * Observe modal for room switching
     * @param {Element} modalContent - The house panel modal content
     */
    observeModalChanges(modalContent) {
        let header = modalContent.querySelector('[class*="HousePanel_header"]');
        let costs = modalContent.querySelector('[class*="HousePanel_costs"]');
        let roomName = header?.textContent;
        return createMutationWatcher(
            modalContent,
            () => {
                if (!modalContent.isConnected) return;
                // Our cost rows can be siblings of the header. Appending them mutates
                // its ancestor too, but does not change the room or native cost section.
                if (header?.isConnected && costs?.isConnected && header.textContent === roomName) return;
                header = modalContent.querySelector('[class*="HousePanel_header"]');
                costs = modalContent.querySelector('[class*="HousePanel_costs"]');
                roomName = header?.textContent;
                if (header && costs) this.processModalContent(modalContent);
            },
            { childList: true, subtree: true, characterData: true }
        );
    }

    /**
     * Disable the observer
     */
    disable() {
        this.cleanup();
    }

    /**
     * Clean up observers
     */
    cleanup() {
        this.cleanupRegistry.cleanupAll();
        this.cleanupRegistry = createCleanupRegistry();
        for (const stop of this.modalCleanups.values()) stop();
        this.modalCleanups.clear();
        houseCostDisplay.disable();
        this.isActive = false;
    }
}

const housePanelObserver = new HousePanelObserver();

export default housePanelObserver;
