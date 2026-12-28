/**
 * Empty Queue Notification
 * Sends browser notification when action queue becomes empty
 */

import config from '../../core/config.js';
import dataManager from '../../core/data-manager.js';
import webSocketHook from '../../core/websocket.js';

class EmptyQueueNotification {
    constructor() {
        this.wasEmpty = false;
        this.unregisterHandlers = [];
        this.permissionGranted = false;
        this.characterSwitchingHandler = null;
        this.pendingNotifications = new Map();
    }

    /**
     * Initialize empty queue notification
     */
    async initialize() {
        if (this.characterSwitchingHandler || !config.getSetting('notifiEmptyAction')) return;

        // Permission prompts can outlive a feature toggle or character switch.
        const onSwitch = () => this.disable();
        this.characterSwitchingHandler = onSwitch;
        dataManager.on('character_switching', onSwitch);
        const granted = await this.requestPermission();
        if (this.characterSwitchingHandler !== onSwitch) return;
        this.permissionGranted = granted;
        if (granted) this.registerWebSocketListeners();
    }

    /**
     * Request browser notification permission
     * @returns {Promise<boolean>} Whether the browser granted permission
     */
    async requestPermission() {
        if (!('Notification' in window)) {
            console.warn('[Empty Queue Notification] Browser notifications not supported');
            return false;
        }

        if (Notification.permission === 'granted') return true;
        if (Notification.permission === 'denied') return false;
        try {
            return (await Notification.requestPermission()) === 'granted';
        } catch (error) {
            console.warn('[Empty Queue Notification] Permission request failed:', error);
            return false;
        }
    }

    /**
     * Register WebSocket message listeners
     */
    registerWebSocketListeners() {
        const actionsHandler = (data) => {
            this.checkActionQueue(data);
        };

        webSocketHook.on('actions_updated', actionsHandler);

        this.unregisterHandlers.push(() => {
            webSocketHook.off('actions_updated', actionsHandler);
        });
    }

    /**
     * Check if action queue is empty and send notification
     * @param {Object} _data - WebSocket data (unused, but kept for handler signature)
     */
    checkActionQueue(_data) {
        if (!config.getSetting('notifiEmptyAction')) {
            return;
        }

        if (!this.permissionGranted) {
            return;
        }

        // Get current actions from dataManager (source of truth for all queued actions)
        const allActions = dataManager.getCurrentActions();
        const isEmpty = allActions.length === 0;

        // Only notify on transition from not-empty to empty
        if (isEmpty && !this.wasEmpty) {
            this.sendNotification();
        }

        this.wasEmpty = isEmpty;
    }

    /**
     * Send browser notification
     */
    sendNotification() {
        try {
            if (typeof Notification === 'undefined') {
                console.error('[Empty Queue Notification] Notification API not available');
                return;
            }

            if (Notification.permission !== 'granted') {
                console.error('[Empty Queue Notification] Notification permission not granted');
                return;
            }

            // Use standard Notification API
            const notification = new Notification('Milky Way Idle', {
                body: 'Your action queue is empty!',
                icon: 'https://www.milkywayidle.com/favicon.ico',
                tag: 'empty-queue',
                requireInteraction: false,
            });

            notification.onclick = () => {
                window.focus();
                notification.close();
            };

            notification.onerror = (error) => {
                console.error('[Empty Queue Notification] Notification error:', error);
            };

            // Auto-close after 5 seconds
            const closeTimeout = setTimeout(() => {
                this.pendingNotifications.delete(notification);
                notification.close();
            }, 5000);
            this.pendingNotifications.set(notification, closeTimeout);
            notification.onclose = () => {
                clearTimeout(closeTimeout);
                this.pendingNotifications.delete(notification);
            };
        } catch (error) {
            console.error('[Empty Queue Notification] Failed to send notification:', error);
        }
    }

    /**
     * Cleanup
     */
    disable() {
        if (this.characterSwitchingHandler) {
            dataManager.off('character_switching', this.characterSwitchingHandler);
            this.characterSwitchingHandler = null;
        }

        this.unregisterHandlers.forEach((unregister) => unregister());
        this.unregisterHandlers = [];
        this.wasEmpty = false;
        this.permissionGranted = false;
        for (const [notification, timer] of this.pendingNotifications) {
            clearTimeout(timer);
            notification.close();
        }
        this.pendingNotifications.clear();
    }
}

const emptyQueueNotification = new EmptyQueueNotification();

export default emptyQueueNotification;
