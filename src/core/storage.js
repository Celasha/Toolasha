/**
 * Centralized IndexedDB Storage
 * Replaces GM storage with IndexedDB for better performance and Chromium compatibility
 * Provides debounced writes to reduce I/O operations
 */

const STORE_NAMES = [
    'settings',
    'rerollSpending',
    'dungeonRuns',
    'teamRuns',
    'combatExport',
    'unifiedRuns',
    'marketListings',
    'combatStats',
    'xpHistory',
    'alchemyHistory',
    'labyrinth',
    'guildHistory',
    'networthHistory',
    'collections',
    'queueSnapshots',
    'lootLogHistory',
    'leaderboardHistory',
    'actionProgress', // Current unit progress across reloads
    'characterActivityStatus', // Character projections and account preferences
    'openableAnalytics', // Lifetime totals and bounded detail
];

class Storage {
    constructor() {
        this.db = null;
        this.available = false;
        this.dbVersion = 20; // Bumped for characterActivityStatus and openableAnalytics stores
        // Standalone dev/test builds (BUILD_TARGET=dev-standalone) must never share the released
        // product's IndexedDB namespace: a dev build carrying an unreleased schema bump upgrades
        // ToolashaDB in place, and released code can then never reopen it (VersionError) once the
        // dev build is removed. The build-channel marker is injected by rollup.config.js only for
        // that target, so production/watch builds are unaffected.
        const isStandaloneDevBuild = globalThis.__TOOLASHA_BUILD_CHANNEL__ === 'dev-standalone';
        this.dbName = isStandaloneDevBuild ? `ToolashaDB-dev-v${this.dbVersion}` : 'ToolashaDB';
        this.saveDebounceTimers = new Map(); // Per-key debounce timers
        this.pendingWrites = new Map(); // Per-key latest value and shared completion promise
        this._inFlightWrites = new Map(); // In-flight timer attempts that can still requeue on failure
        this.SAVE_DEBOUNCE_DELAY = 3000; // 3 seconds
        this._reconnecting = false; // Guard against concurrent reconnection attempts
        this._dbNulledReason = null; // Track why db was last set to null
    }

    /**
     * Initialize the storage system
     * @returns {Promise<boolean>} Success status
     */
    async initialize() {
        try {
            await this.openDatabase();
            this.available = true;
            return true;
        } catch (error) {
            console.error('[Storage] Initialization failed:', error);
            this.available = false;
            return false;
        }
    }

    /**
     * Open IndexedDB database
     * @returns {Promise<void>}
     */
    openDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);

            request.onerror = () => {
                if (request.error?.name === 'VersionError') {
                    // The physical DB was created by a newer Toolasha schema than this build
                    // requests. Never delete/recreate it here - the data is intact and only
                    // needs a compatible/newer Toolasha version to open it again.
                    console.error(
                        `[Storage] ${this.dbName} was created by a newer Toolasha schema. ` +
                            'Stored data has been preserved; install a compatible/newer Toolasha version.',
                        request.error
                    );
                } else {
                    console.error('[Storage] Failed to open IndexedDB', request.error);
                }
                reject(request.error);
            };

            request.onsuccess = () => {
                this.db = request.result;
                this._dbNulledReason = null;
                this._setupDbEventHandlers();
                resolve();
            };

            request.onblocked = () => {
                console.warn('[Storage] IndexedDB open blocked by existing connection');
                this._dbNulledReason = 'onblocked';
                // A blocked request is still pending. It resumes when older connections close.
                this.db?.close();
                this.db = null;
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                for (const name of STORE_NAMES) {
                    if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
                }
            };
        });
    }

    /**
     * Get a value from storage
     * @param {string} key - Storage key
     * @param {string} storeName - Object store name (default: 'settings')
     * @param {*} defaultValue - Default value if key doesn't exist
     * @returns {Promise<*>} The stored value or default
     */
    async get(key, storeName = 'settings', defaultValue = null) {
        if (!this.db) {
            console.warn(`[Storage] Database not available, returning default for key: ${key}`);
            return defaultValue;
        }

        return new Promise((resolve) => {
            try {
                const transaction = this.db.transaction([storeName], 'readonly');
                const store = transaction.objectStore(storeName);
                const request = store.get(key);

                request.onsuccess = () => {
                    resolve(request.result != null ? request.result : defaultValue);
                };

                request.onerror = () => {
                    console.error(`[Storage] Failed to get key ${key}:`, request.error);
                    resolve(defaultValue);
                };
            } catch (error) {
                console.error(`[Storage] Get transaction failed for key ${key}:`, error);
                resolve(defaultValue);
            }
        });
    }

    /**
     * Set a value in storage (debounced by default)
     * @param {string} key - Storage key
     * @param {*} value - Value to store
     * @param {string} storeName - Object store name (default: 'settings')
     * @param {boolean} immediate - If true, save immediately without debouncing
     * @returns {Promise<boolean>} Success status
     */
    set(key, value, storeName = 'settings', immediate = false) {
        if (!this.db) {
            console.warn(`[Storage] Database not available, cannot save key: ${key}`);
            return Promise.resolve(false);
        }

        if (immediate) {
            return this._saveImmediate(key, value, storeName);
        } else {
            return this._debouncedSave(key, value, storeName);
        }
    }

    /**
     * Internal: Save immediately, superseding any pending debounced write for the same key so it
     * can never later overwrite this value with stale data.
     * @private
     */
    async _saveImmediate(key, value, storeName) {
        const timerKey = `${storeName}:${key}`;

        if (this.saveDebounceTimers.has(timerKey)) {
            clearTimeout(this.saveDebounceTimers.get(timerKey));
            this.saveDebounceTimers.delete(timerKey);
        }
        // Invalidate a timer already in flight so it cannot requeue an older failed write.
        const pending = this.pendingWrites.get(timerKey);
        this.pendingWrites.delete(timerKey);
        this._inFlightWrites.delete(timerKey);

        const success = await this._saveToIndexedDB(key, value, storeName);

        pending?.completion?.resolve(success);
        return success;
    }

    /**
     * Internal: Save to IndexedDB (immediate)
     * @private
     */
    async _saveToIndexedDB(key, value, storeName) {
        return new Promise((resolve) => {
            try {
                const transaction = this.db.transaction([storeName], 'readwrite');
                const store = transaction.objectStore(storeName);
                const request = store.put(value, key);

                request.onsuccess = () => {
                    resolve(true);
                };

                request.onerror = () => {
                    console.error(`[Storage] Failed to save key ${key}:`, request.error);
                    resolve(false);
                };
            } catch (error) {
                console.error(`[Storage] Save transaction failed for key ${key}:`, error);
                resolve(false);
            }
        });
    }

    /**
     * Internal: Debounced save
     * @private
     */
    _debouncedSave(key, value, storeName) {
        const timerKey = `${storeName}:${key}`;

        // An uninterrupted stream can keep resetting the timer for hours. Share one promise
        // per batch and return it directly from set/setJSON, without async wrapper reactions.
        let completion = this.pendingWrites.get(timerKey)?.completion;
        if (!completion) {
            let resolve;
            const promise = new Promise((settle) => {
                resolve = settle;
            });
            completion = { promise, resolve };
        }

        const pending = { key, value, storeName, completion };
        this.pendingWrites.set(timerKey, pending);
        this._inFlightWrites.delete(timerKey);
        if (this.saveDebounceTimers.has(timerKey)) {
            clearTimeout(this.saveDebounceTimers.get(timerKey));
        }

        const timer = setTimeout(async () => {
            if (this.saveDebounceTimers.get(timerKey) !== timer) return;
            this.saveDebounceTimers.delete(timerKey);
            this.pendingWrites.delete(timerKey);
            this._inFlightWrites.set(timerKey, pending);

            const success = await this._saveToIndexedDB(key, value, storeName);
            if (this._inFlightWrites.get(timerKey) === pending) {
                this._inFlightWrites.delete(timerKey);
                if (!success) {
                    // Preserve this batch for a later flush unless a newer write took ownership.
                    this.pendingWrites.set(timerKey, pending);
                    return;
                }
            }
            completion.resolve(success);
        }, this.SAVE_DEBOUNCE_DELAY);
        this.saveDebounceTimers.set(timerKey, timer);
        return completion.promise;
    }

    /**
     * Get a JSON object from storage
     * @param {string} key - Storage key
     * @param {string} storeName - Object store name (default: 'settings')
     * @param {*} defaultValue - Default value if key doesn't exist
     * @returns {Promise<*>} The parsed object or default
     */
    async getJSON(key, storeName = 'settings', defaultValue = null) {
        const raw = await this.get(key, storeName, null);

        if (raw === null) {
            return defaultValue;
        }

        // If it's already an object, return it
        if (typeof raw === 'object') {
            return raw;
        }

        // Otherwise, try to parse as JSON string
        try {
            return JSON.parse(raw);
        } catch (error) {
            console.error(`[Storage] Error parsing JSON from storage (key: ${key}):`, error);
            return defaultValue;
        }
    }

    /**
     * Set a JSON object in storage
     * @param {string} key - Storage key
     * @param {*} value - Object to store
     * @param {string} storeName - Object store name (default: 'settings')
     * @param {boolean} immediate - If true, save immediately
     * @returns {Promise<boolean>} Success status
     */
    setJSON(key, value, storeName = 'settings', immediate = false) {
        // IndexedDB can store objects directly, no need to stringify
        return this.set(key, value, storeName, immediate);
    }

    /**
     * Delete a key from storage
     * @param {string} key - Storage key to delete
     * @param {string} storeName - Object store name (default: 'settings')
     * @returns {Promise<boolean>} Success status
     */
    async delete(key, storeName = 'settings') {
        if (!this.db) {
            console.warn(`[Storage] Database not available, cannot delete key: ${key}`);
            return false;
        }

        return new Promise((resolve) => {
            try {
                const transaction = this.db.transaction([storeName], 'readwrite');
                const store = transaction.objectStore(storeName);
                const request = store.delete(key);

                request.onsuccess = () => {
                    resolve(true);
                };

                request.onerror = () => {
                    console.error(`[Storage] Failed to delete key ${key}:`, request.error);
                    resolve(false);
                };
            } catch (error) {
                console.error(`[Storage] Delete transaction failed for key ${key}:`, error);
                resolve(false);
            }
        });
    }

    /**
     * Check if a key exists in storage
     * @param {string} key - Storage key to check
     * @param {string} storeName - Object store name (default: 'settings')
     * @returns {Promise<boolean>} True if key exists
     */
    async has(key, storeName = 'settings') {
        const missing = Symbol('missing');
        return (await this.get(key, storeName, missing)) !== missing;
    }

    /**
     * Get all keys from a store
     * @param {string} storeName - Object store name (default: 'settings')
     * @returns {Promise<Array<string>>} Array of keys
     */
    async getAllKeys(storeName = 'settings') {
        if (!this.db) {
            console.warn(`[Storage] Database not available, cannot get keys from store: ${storeName}`);
            return [];
        }

        return new Promise((resolve) => {
            try {
                const transaction = this.db.transaction([storeName], 'readonly');
                const store = transaction.objectStore(storeName);
                const request = store.getAllKeys();

                request.onsuccess = () => {
                    resolve(request.result || []);
                };

                request.onerror = () => {
                    console.error(`[Storage] Failed to get all keys from ${storeName}:`, request.error);
                    resolve([]);
                };
            } catch (error) {
                console.error(`[Storage] GetAllKeys transaction failed for store ${storeName}:`, error);
                resolve([]);
            }
        });
    }

    /**
     * Get all key-value pairs from an object store
     * @param {string} storeName - Object store name
     * @returns {Promise<Object>} Map of key → value
     */
    async getAll(storeName = 'settings') {
        if (!this.db) {
            console.warn(`[Storage] Database not available, cannot get all from store: ${storeName}`);
            return {};
        }

        return new Promise((resolve) => {
            try {
                const transaction = this.db.transaction([storeName], 'readonly');
                const store = transaction.objectStore(storeName);
                const result = {};
                const cursorRequest = store.openCursor();

                cursorRequest.onsuccess = (event) => {
                    const cursor = event.target.result;
                    if (cursor) {
                        result[cursor.key] = cursor.value;
                        cursor.continue();
                    } else {
                        resolve(result);
                    }
                };

                cursorRequest.onerror = () => {
                    console.error(`[Storage] Failed to get all from ${storeName}:`, cursorRequest.error);
                    resolve({});
                };
            } catch (error) {
                console.error(`[Storage] GetAll transaction failed for store ${storeName}:`, error);
                resolve({});
            }
        });
    }

    _cancelSaveTimers() {
        for (const timer of this.saveDebounceTimers.values()) clearTimeout(timer);
        this.saveDebounceTimers.clear();
    }

    /**
     * Force immediate save of all pending debounced writes
     */
    async flushAll() {
        this._cancelSaveTimers();

        // Snapshot the current pending writes; do not clear the map upfront.
        // Each entry is only removed after its write succeeds to preserve durability.
        const writes = Array.from(this.pendingWrites.entries());

        for (const [timerKey, pending] of writes) {
            // Skip if a newer write has already replaced this entry.
            if (this.pendingWrites.get(timerKey) !== pending) continue;

            // A write queued during this await starts a new batch with its own promise.
            const completion = pending.completion;
            pending.completion = null;
            const success = await this._saveToIndexedDB(pending.key, pending.value, pending.storeName);
            if (success && this.pendingWrites.get(timerKey) === pending) {
                this.pendingWrites.delete(timerKey);
            }
            // A failed flush leaves the value queued, but settles this attempt's callers.
            completion?.resolve(success);
        }
    }

    /**
     * Cleanup pending debounced writes without flushing
     */
    cleanupPendingWrites() {
        this._cancelSaveTimers();

        // Resolve all pending Promises with false before clearing
        for (const pending of this.pendingWrites.values()) {
            pending.completion?.resolve(false);
        }
        this.pendingWrites.clear();
        this._inFlightWrites.clear();
    }

    /**
     * Set up event handlers on the active DB connection.
     * @private
     */
    _setupDbEventHandlers() {
        if (!this.db) return;

        this.db.onversionchange = () => {
            console.warn('[Storage] DB connection lost: onversionchange fired (another tab/instance upgraded the DB)');
            this._dbNulledReason = 'onversionchange';
            this.db.close();
            this.db = null;
            this._reconnect();
        };

        this.db.onclose = () => {
            console.warn('[Storage] DB connection lost: onclose fired (connection dropped unexpectedly)');
            this._dbNulledReason = 'onclose';
            this.db = null;
            this._reconnect();
        };
    }

    /**
     * Attempt to reconnect to IndexedDB after the connection is lost.
     * @private
     */
    async _reconnect() {
        if (this._reconnecting) return;
        this._reconnecting = true;

        // Wait a brief moment for any version upgrade to complete
        await new Promise((r) => setTimeout(r, 500));

        try {
            await this.openDatabase();
            this.available = true;
            console.log('[Storage] Successfully reconnected to IndexedDB');
        } catch (error) {
            console.error('[Storage] Reconnection failed:', error);
            this.available = false;
        } finally {
            this._reconnecting = false;
        }
    }

    /**
     * Return diagnostic info about current storage state.
     * @returns {Object}
     */
    diagnostics() {
        return {
            dbExists: this.db !== null,
            available: this.available,
            dbName: this.dbName,
            dbVersion: this.dbVersion,
            reconnecting: this._reconnecting,
            lastNullReason: this._dbNulledReason,
            pendingWrites: this.pendingWrites.size,
            activeTimers: this.saveDebounceTimers.size,
        };
    }
}

const storage = new Storage();

export default storage;
