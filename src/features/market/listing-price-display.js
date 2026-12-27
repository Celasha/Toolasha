/**
 * Market Listing Price Display Module
 *
 * Shows pricing information on individual market listings
 * - Top Order Price: Current best market price with competitive color coding
 * - Total Price: Total remaining value of the listing
 * Ported from Ranged Way Idle's showListingInfo feature
 */

import dataManager from '../../core/data-manager.js';
import domObserver from '../../core/dom-observer.js';
import config from '../../core/config.js';
import { t } from '../../core/i18n.js';
import marketAPI from '../../api/marketplace.js';
import estimatedListingAge from './estimated-listing-age.js';
import {
    coinFormatter,
    formatLargeNumber,
    formatMarketplacePrice,
    formatRelativeTime,
} from '../../utils/formatters.js';
import { calculatePriceAfterTax } from '../../utils/profit-helpers.js';
import { createCleanupRegistry } from '../../utils/cleanup-registry.js';
import { MARKET_TAX, COWBELL_BAG_HRID, COWBELL_BAG_TAX } from '../../utils/profit-constants.js';
import { applyOutlierGuardToPriceCache } from '../../utils/price-cache-outlier-guard.js';
import { translateGameName } from '../../utils/game-i18n.js';
import { normalizeGameNumbers } from '../../utils/number-parser.js';

/**
 * Create a styled table cell for the listings table.
 * @param {string|null} content - Text content for the span
 * @param {string} color - CSS color string for the span
 * @param {Object} [options={}] - Optional overrides
 * @param {string} [options.fontSize] - e.g. '0.9em'
 * @param {string} [options.title] - Tooltip title attribute
 * @returns {HTMLElement} <td> element with a styled <span> inside
 */
function createStyledCell(content, color, options = {}) {
    const cell = document.createElement('td');
    cell.classList.add('mwi-listing-price-cell');

    const span = document.createElement('span');
    span.classList.add('mwi-listing-price-value');

    if (content !== null && content !== undefined) {
        span.textContent = content;
    }

    span.style.color = color;

    if (options.fontSize) {
        span.style.fontSize = options.fontSize;
    }

    if (options.title) {
        span.title = options.title;
    }

    cell.appendChild(span);
    return cell;
}

/**
 * A price for the injected columns: as the game's own Price column writes it, or as the Number format mode
 * setting says.
 * @param {?number} value
 * @returns {?string}
 */
function formatListingPrice(value) {
    return config.getSettingValue('market_listingPriceFormat', 'game') === 'setting'
        ? formatLargeNumber(value)
        : formatMarketplacePrice(value);
}

class ListingPriceDisplay {
    constructor() {
        this.allListings = {}; // Maintained listing state
        this.unregisterWebSocket = null;
        this.unregisterObserver = null;
        this.isInitialized = false;
        this.cleanupRegistry = createCleanupRegistry();
        this.activeRefreshes = new WeakSet(); // Track tables being refreshed (debouncing)
        this.tbodyObservers = new WeakMap(); // Track MutationObservers per tbody

        // Multi-column sort state
        this.activeSortColumn = null; // currently sorted column key, or null
        this.activeSortDirection = null; // 'asc' | 'desc' | 'sortIndex' (progress only)
        this.sortHeaders = new Map(); // colKey → <th> element
        this.originalRowOrder = []; // original row order for reset
    }

    /**
     * Initialize the listing price display
     */
    initialize() {
        if (this.isInitialized) {
            return;
        }

        if (!config.getSetting('market_showListingPrices')) {
            return;
        }

        this.isInitialized = true;

        // Load initial listings from dataManager
        this.loadInitialListings();

        this.setupWebSocketListeners();
        this.setupObserver();
    }

    /**
     * Load initial listings from dataManager (already received via init_character_data)
     */
    loadInitialListings() {
        const listings = dataManager.getMarketListings();

        for (const listing of listings) {
            this.handleListing(listing);
        }
    }

    /**
     * Setup WebSocket listeners for listing updates
     */
    setupWebSocketListeners() {
        // Handle initial character data
        const initHandler = (data) => {
            if (data.myMarketListings) {
                for (const listing of data.myMarketListings) {
                    this.handleListing(listing);
                }
            }
        };

        // Handle listing updates
        const updateHandler = (data) => {
            if (data.endMarketListings) {
                for (const listing of data.endMarketListings) {
                    this.handleListing(listing);
                }
                // Clear existing displays to force refresh
                this.clearDisplays();

                // Wait for React to update DOM before re-processing
                // (DOM observer won't fire because table element didn't appear/disappear)
                const visibleTable = document.querySelector('[class*="MarketplacePanel_myListingsTable"]');
                if (visibleTable) {
                    this.scheduleTableRefresh(visibleTable);
                }
            }
        };

        dataManager.on('character_initialized', initHandler);
        dataManager.on('market_listings_updated', updateHandler);

        // The game keeps the My Listings table mounted while an order book is viewed, so redraw it
        // here or Top Order Price/Age keep showing what they did before the visit
        const orderBookHandler = (data) => {
            if (data.marketItemOrderBooks) {
                // Delay re-render to let estimatedListingAge populate cache first (race condition)
                setTimeout(() => {
                    document.querySelectorAll('[class*="MarketplacePanel_myListingsTable"]').forEach((table) => {
                        table.classList.remove('mwi-listing-prices-set');
                        this.updateTable(table);
                    });
                }, 10);
            }
        };
        dataManager.on('market_item_order_books_updated', orderBookHandler);

        // Store for cleanup
        this.unregisterWebSocket = () => {
            dataManager.off('character_initialized', initHandler);
            dataManager.off('market_listings_updated', updateHandler);
            dataManager.off('market_item_order_books_updated', orderBookHandler);
        };

        this.cleanupRegistry.registerCleanup(() => {
            if (this.unregisterWebSocket) {
                this.unregisterWebSocket();
                this.unregisterWebSocket = null;
            }
        });
    }

    /**
     * Setup DOM observer to watch for My Listings table
     */
    setupObserver() {
        this.unregisterObserver = domObserver.onClass(
            'ListingPriceDisplay',
            'MarketplacePanel_myListingsTable',
            (tableNode) => {
                this.scheduleTableRefresh(tableNode);
            }
        );

        this.cleanupRegistry.registerCleanup(() => {
            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }
        });

        // Check for existing table
        const existingTable = document.querySelector('[class*="MarketplacePanel_myListingsTable"]');
        if (existingTable) {
            this.scheduleTableRefresh(existingTable);
        }
    }

    /**
     * Schedule a refresh to wait for React to populate table rows
     * Uses MutationObserver to detect when rows are added instead of polling
     * @param {HTMLElement} tableNode - The listings table element
     */
    scheduleTableRefresh(tableNode) {
        // Debouncing: prevent multiple concurrent refreshes on same table
        if (this.activeRefreshes.has(tableNode)) {
            return;
        }

        const tbody = tableNode.querySelector('tbody');
        if (!tbody) {
            return;
        }

        this.activeRefreshes.add(tableNode);

        // Check if we should process immediately (rows already match)
        const rowCount = tbody.querySelectorAll('tr').length;
        const listingCount = Object.keys(this.allListings).length;

        if (rowCount === listingCount && rowCount > 0) {
            this.updateTable(tableNode);
            this.activeRefreshes.delete(tableNode);
            return;
        }

        // Otherwise, watch for row additions using MutationObserver
        let observer = this.tbodyObservers.get(tbody);

        if (!observer) {
            observer = new MutationObserver(() => {
                const currentRowCount = tbody.querySelectorAll('tr').length;
                const currentListingCount = Object.keys(this.allListings).length;

                if (currentRowCount === currentListingCount && currentRowCount > 0) {
                    // Rows match - process the table
                    this.updateTable(tableNode);
                    this.activeRefreshes.delete(tableNode);

                    // Disconnect observer until next refresh
                    observer.disconnect();
                }
            });

            this.tbodyObservers.set(tbody, observer);

            this.cleanupRegistry.registerCleanup(() => {
                observer.disconnect();
                this.tbodyObservers.delete(tbody);
            });
        }

        // Start observing for row additions
        observer.observe(tbody, {
            childList: true,
            subtree: false,
        });

        // Safety timeout: if rows never match after 3 seconds, give up and process anyway
        const safetyTimeoutId = setTimeout(() => {
            observer.disconnect();
            this.activeRefreshes.delete(tableNode);

            // Process with whatever rows are available
            if (tbody.querySelectorAll('tr').length > 0) {
                this.updateTable(tableNode);
            }
        }, 3000);

        this.cleanupRegistry.registerTimeout(safetyTimeoutId);
    }

    /**
     * Handle listing data from WebSocket
     * @param {Object} listing - Listing data
     */
    handleListing(listing) {
        // Filter out cancelled and fully claimed listings
        if (
            listing.status === '/market_listing_status/cancelled' ||
            (listing.status === '/market_listing_status/filled' &&
                listing.unclaimedItemCount === 0 &&
                listing.unclaimedCoinCount === 0)
        ) {
            delete this.allListings[listing.id];
            return;
        }

        // Store/update listing data
        this.allListings[listing.id] = {
            id: listing.id,
            isSell: listing.isSell,
            itemHrid: listing.itemHrid,
            enhancementLevel: listing.enhancementLevel,
            orderQuantity: listing.orderQuantity,
            filledQuantity: listing.filledQuantity,
            price: listing.price,
            createdTimestamp: listing.createdTimestamp,
            unclaimedCoinCount: listing.unclaimedCoinCount || 0,
            unclaimedItemCount: listing.unclaimedItemCount || 0,
        };
    }

    /**
     * Update the My Listings table with pricing columns
     * @param {HTMLElement} tableNode - The listings table element
     */
    updateTable(tableNode) {
        if (tableNode.classList.contains('mwi-listing-prices-set')) {
            return;
        }

        // Clear any existing price displays from this table before re-rendering
        tableNode.querySelectorAll('.mwi-listing-price-header').forEach((el) => el.remove());
        tableNode.querySelectorAll('.mwi-listing-price-cell').forEach((el) => el.remove());

        // Wait until row count matches listing count
        const tbody = tableNode.querySelector('tbody');
        if (!tbody) {
            return;
        }

        const rowCount = tbody.querySelectorAll('tr').length;
        const listingCount = Object.keys(this.allListings).length;

        if (rowCount !== listingCount) {
            return; // Table not fully populated yet
        }

        // OPTIMIZATION: Pre-fetch all market prices in one batch
        const itemsToPrice = Object.values(this.allListings).map((listing) => ({
            itemHrid: listing.itemHrid,
            enhancementLevel: listing.enhancementLevel,
        }));
        const priceCache = marketAPI.getPricesBatch(itemsToPrice);
        const outlierKeys = applyOutlierGuardToPriceCache(priceCache);

        // Build set of user's own listing IDs so we can exclude them when
        // looking up the "top competing order" in the shared order book.
        const ownListingIds = new Set(Object.values(this.allListings).map((l) => l.id));

        // Add table headers
        this.addTableHeaders(tableNode);
        this.wireHeaderSorting(tableNode);
        // The headers were just rebuilt, so put the sort arrow back
        if (this.activeSortColumn) {
            this._updateHeaderIndicator(this.activeSortColumn, this.activeSortDirection);
        }

        // Add data to rows
        this.addDataToRows(tbody);

        // Add price displays to each row
        this.addPriceDisplays(tbody, priceCache, ownListingIds, outlierKeys);

        // Check if we should mark as fully processed
        let fullyProcessed = true;

        if (config.getSetting('market_showTopOrderAge')) {
            // Only mark as processed if cache has data for all listings
            for (const listing of Object.values(this.allListings)) {
                const orderBookData = estimatedListingAge.orderBooksCache[listing.itemHrid];
                if (!orderBookData || !orderBookData.orderBooks || orderBookData.orderBooks.length === 0) {
                    fullyProcessed = false;
                    break;
                }
            }
        }

        // Only mark as processed if fully complete
        if (fullyProcessed) {
            tableNode.classList.add('mwi-listing-prices-set');
        }
    }

    /**
     * Add column headers to table head
     * @param {HTMLElement} tableNode - The listings table
     */
    addTableHeaders(tableNode) {
        const thead = tableNode.querySelector('thead tr');
        if (!thead) return;

        // Skip if headers already added
        if (thead.querySelector('.mwi-listing-price-header')) {
            return;
        }

        // Create "Top Order Price" header
        const topOrderHeader = document.createElement('th');
        topOrderHeader.classList.add('mwi-listing-price-header');
        topOrderHeader.textContent = t('listingPriceDisplay.topOrderPriceHeader');
        topOrderHeader.title = t('listingPriceDisplay.topOrderPriceHeaderTooltip');

        // Create "Top Order Age" header (if setting enabled)
        let topOrderAgeHeader = null;
        if (config.getSetting('market_showTopOrderAge')) {
            topOrderAgeHeader = document.createElement('th');
            topOrderAgeHeader.classList.add('mwi-listing-price-header');
            topOrderAgeHeader.textContent = t('listingPriceDisplay.topOrderAgeHeader');
            topOrderAgeHeader.title = t('listingPriceDisplay.topOrderAgeHeaderTooltip');
        }

        // Create "Total Price" header
        const totalPriceHeader = document.createElement('th');
        totalPriceHeader.classList.add('mwi-listing-price-header');
        totalPriceHeader.textContent = t('listingPriceDisplay.totalPriceHeader');

        // Create "Listed" header (if setting enabled)
        let listedHeader = null;
        if (config.getSetting('market_showListingAge')) {
            listedHeader = document.createElement('th');
            listedHeader.classList.add('mwi-listing-price-header');
            listedHeader.textContent = t('listingPriceDisplay.listedHeader');
        }

        // Insert headers (order: Top Order Price, Top Order Age, Total Price, Listed)
        let insertIndex = 4;
        thead.insertBefore(topOrderHeader, thead.children[insertIndex++]);
        if (topOrderAgeHeader) {
            thead.insertBefore(topOrderAgeHeader, thead.children[insertIndex++]);
        }
        thead.insertBefore(totalPriceHeader, thead.children[insertIndex++]);
        if (listedHeader) {
            thead.insertBefore(listedHeader, thead.children[insertIndex++]);
        }
    }

    /**
     * Build a lowercased skip set for non-sortable columns, including the game's
     * translated labels so Chinese (or other locale) headers are also skipped.
     * @returns {Set<string>}
     */
    _buildSkipCols() {
        const skip = new Set(['chat link', 'cancel']);
        const chatLinkTranslated = translateGameName('marketplacePanel', 'chatLink', 'chat link').toLowerCase();
        const cancelTranslated = translateGameName('marketplacePanel', 'cancel', 'cancel').toLowerCase();
        if (chatLinkTranslated && chatLinkTranslated !== 'chat link') skip.add(chatLinkTranslated);
        if (cancelTranslated && cancelTranslated !== 'cancel') skip.add(cancelTranslated);
        return skip;
    }

    /**
     * Wire click-to-sort on all sortable table headers
     * @param {HTMLElement} tableNode - The listings table
     */
    wireHeaderSorting(tableNode) {
        const thead = tableNode.querySelector('thead tr');
        if (!thead) return;

        const skipCols = this._buildSkipCols();

        for (const th of thead.querySelectorAll('th')) {
            const rawText = th.textContent
                .trim()
                .toLowerCase()
                .replace(/\s*[▲▼#]$/, '')
                .trim();
            if (skipCols.has(rawText)) continue;

            const colKey = this._textToColKey(rawText);
            if (!colKey) continue;

            // Always refresh sortHeaders map (headers may be re-created by React)
            this.sortHeaders.set(colKey, th);

            if (th.dataset.mwiSortable) continue;

            th.dataset.mwiSortable = 'true';
            th.style.cursor = 'pointer';
            th.style.userSelect = 'none';
            const sortHint = t('listingPriceDisplay.clickToSortByTooltip', { text: rawText });
            th.title = th.title ? `${th.title}\n${sortHint}` : sortHint;

            th.addEventListener('click', () => this._handleHeaderClick(colKey, tableNode));
        }
    }

    /**
     * Build a bidirectional lowercased text → colKey map that includes both the
     * English labels and the translated labels so localized headers are
     * recognized in any locale. Real game columns are translated via the game's
     * own i18n; "top order price/age", "total price", and "listed" are headers
     * Toolasha injects itself, so they're translated via Toolasha's own locale
     * (the exact same t() call addTableHeaders() uses to render them) rather
     * than the game's — the game has no i18n key for a header it never renders.
     * @returns {Object<string, string>}
     */
    _buildColKeyMap() {
        const gameColumns = [
            ['status', 'status'],
            ['type', 'type'],
            ['progress', 'progress'],
            ['price', 'price'],
            ['collect', 'collect'],
        ];
        const injectedColumns = [
            ['topOrderPrice', 'top order price', t('listingPriceDisplay.topOrderPriceHeader')],
            ['topOrderAge', 'top order age', t('listingPriceDisplay.topOrderAgeHeader')],
            ['totalPrice', 'total price', t('listingPriceDisplay.totalPriceHeader')],
            ['listed', 'listed', t('listingPriceDisplay.listedHeader')],
        ];

        const map = {};
        for (const [colKey, english] of gameColumns) {
            map[english] = colKey;
            const translated = translateGameName('marketplacePanel', colKey, english).toLowerCase();
            if (translated && translated !== english) {
                map[translated] = colKey;
            }
        }
        for (const [colKey, english, toolashaLabel] of injectedColumns) {
            map[english] = colKey;
            const translated = (toolashaLabel || '').trim().toLowerCase();
            if (translated && translated !== english) {
                map[translated] = colKey;
            }
        }
        return map;
    }

    /** @returns {string|null} */
    _textToColKey(text) {
        if (!this._colKeyMap) {
            this._colKeyMap = this._buildColKeyMap();
        }
        return this._colKeyMap[text] ?? null;
    }

    /** @returns {string} */
    _colKeyToBaseText(colKey) {
        const map = {
            status: t('marketHistory.columnStatus'),
            type: t('marketHistory.columnType'),
            progress: t('listingPriceDisplay.progressColumnLabel'),
            price: t('marketHistory.columnPrice'),
            topOrderPrice: t('listingPriceDisplay.topOrderPriceHeader'),
            topOrderAge: t('listingPriceDisplay.topOrderAgeHeader'),
            totalPrice: t('listingPriceDisplay.totalPriceHeader'),
            listed: t('listingPriceDisplay.listedHeader'),
            collect: t('listingPriceDisplay.collectColumnLabel'),
        };
        return map[colKey] ?? colKey;
    }

    /**
     * Handle a sortable header click — cycle direction or switch column
     * @param {string} colKey
     * @param {HTMLElement} tableNode
     */
    _handleHeaderClick(colKey, tableNode) {
        const tbody = tableNode.querySelector('tbody');
        if (!tbody) return;

        const rows = Array.from(tbody.querySelectorAll('tr'));
        if (rows.length === 0) return;

        if (this.originalRowOrder.length === 0) {
            this.originalRowOrder = rows.slice();
        }

        if (this.activeSortColumn === colKey) {
            this.activeSortDirection = this._nextDirection(colKey, this.activeSortDirection);
        } else {
            if (this.activeSortColumn) {
                this._updateHeaderIndicator(this.activeSortColumn, null);
            }
            this.activeSortColumn = colKey;
            this.activeSortDirection = 'asc';
        }

        this._updateHeaderIndicator(colKey, this.activeSortDirection);

        if (this.activeSortDirection === null) {
            this.activeSortColumn = null;
            for (const row of this.originalRowOrder) {
                tbody.appendChild(row);
            }
        } else {
            this._sortTable(tableNode, colKey, this.activeSortDirection);
        }
    }

    /** @returns {string|null} */
    _nextDirection(colKey, current) {
        if (current === 'asc') return 'desc';
        if (current === 'desc') return colKey === 'progress' ? 'sortIndex' : null;
        if (current === 'sortIndex') return null;
        return 'asc';
    }

    /**
     * Update the sort indicator on a header element
     * @param {string} colKey
     * @param {string|null} direction
     */
    _updateHeaderIndicator(colKey, direction) {
        const th = this.sortHeaders.get(colKey);
        if (!th) return;

        const base = this._colKeyToBaseText(colKey);
        if (!direction) {
            th.textContent = base;
        } else if (direction === 'asc') {
            th.textContent = `${base} ▲`;
        } else if (direction === 'desc') {
            th.textContent = `${base} ▼`;
        } else if (direction === 'sortIndex') {
            th.textContent = `${base} #`;
        }
    }

    /**
     * Sort table rows by column
     * @param {HTMLElement} tableNode
     * @param {string} colKey
     * @param {string} direction - 'asc' | 'desc' | 'sortIndex'
     */
    _sortTable(tableNode, colKey, direction) {
        const tbody = tableNode.querySelector('tbody');
        if (!tbody) return;

        const rows = Array.from(tbody.querySelectorAll('tr'));

        const sorted = rows.slice().sort((a, b) => {
            if (direction === 'sortIndex') {
                return this.getItemSortIndex(a) - this.getItemSortIndex(b);
            }

            const valA = this._getSortValue(a, colKey);
            const valB = this._getSortValue(b, colKey);

            if (typeof valA === 'string' && typeof valB === 'string') {
                const cmp = valA.localeCompare(valB);
                return direction === 'desc' ? -cmp : cmp;
            }

            // Push +Infinity (missing/unknown) to end regardless of direction
            if (valA === Infinity && valB !== Infinity) return 1;
            if (valB === Infinity && valA !== Infinity) return -1;

            const cmp = valA - valB;
            return direction === 'desc' ? -cmp : cmp;
        });

        for (const row of sorted) {
            tbody.appendChild(row);
        }
    }

    /**
     * Get the numeric or string sort value for a row's column
     * @param {HTMLElement} row
     * @param {string} colKey
     * @returns {string|number}
     */
    _getSortValue(row, colKey) {
        switch (colKey) {
            case 'status':
                return row.children[0]?.textContent.trim().toLowerCase() ?? '';
            case 'type':
                return row.dataset.isSell === 'true' ? 1 : row.dataset.isSell === 'false' ? 0 : Infinity;
            case 'progress': {
                const cat = this.getItemCategory(row);
                const name = this.getItemNameForRow(row);
                return `${cat}|${name}`;
            }
            case 'price': {
                const p = Number(row.dataset.price);
                return isNaN(p) ? Infinity : p;
            }
            case 'topOrderPrice': {
                if (!row.dataset.mwiTopOrderPrice) return Infinity;
                const v = Number(row.dataset.mwiTopOrderPrice);
                return isNaN(v) || v < 0 ? Infinity : v;
            }
            case 'topOrderAge': {
                if (!row.dataset.mwiTopOrderAgeMs) return Infinity;
                const v = Number(row.dataset.mwiTopOrderAgeMs);
                return isNaN(v) || v < 0 ? Infinity : v;
            }
            case 'totalPrice': {
                if (!row.dataset.mwiTotalPrice) return Infinity;
                const v = Number(row.dataset.mwiTotalPrice);
                return isNaN(v) ? Infinity : v;
            }
            case 'listed': {
                if (!row.dataset.createdTimestamp) return Infinity;
                const t = new Date(row.dataset.createdTimestamp).getTime();
                return isNaN(t) ? Infinity : t;
            }
            case 'collect': {
                const coins = Number(row.dataset.unclaimedCoinCount) || 0;
                const items = Number(row.dataset.unclaimedItemCount) || 0;
                const price = Number(row.dataset.price) || 0;
                return coins + items * price;
            }
            default:
                return '';
        }
    }

    /**
     * Add listing data to row datasets for matching
     * @param {HTMLElement} tbody - Table body element
     */
    addDataToRows(tbody) {
        const listings = Object.values(this.allListings);
        const used = new Set();

        for (const row of tbody.querySelectorAll('tr')) {
            const rowInfo = this.extractRowInfo(row);

            // Find matching listing with improved criteria
            const matchedListing = listings.find((listing) => {
                if (used.has(listing.id)) return false;

                // Basic matching criteria
                const itemMatch = listing.itemHrid === rowInfo.itemHrid;
                const enhancementMatch = listing.enhancementLevel === rowInfo.enhancementLevel;
                const typeMatch = listing.isSell === rowInfo.isSell;
                const priceMatch = !rowInfo.price || Math.abs(listing.price - rowInfo.price) < 0.01;

                if (!itemMatch || !enhancementMatch || !typeMatch || !priceMatch) {
                    return false;
                }

                // If quantity info is available from row, use it for precise matching
                if (rowInfo.filledQuantity !== null && rowInfo.orderQuantity !== null) {
                    const filledMatch =
                        rowInfo.filledSuffixMultiplier > 1
                            ? Math.floor(listing.filledQuantity / rowInfo.filledSuffixMultiplier) ===
                              Math.floor(rowInfo.filledQuantity / rowInfo.filledSuffixMultiplier)
                            : listing.filledQuantity === rowInfo.filledQuantity;
                    const orderMatch =
                        rowInfo.orderSuffixMultiplier > 1
                            ? Math.floor(listing.orderQuantity / rowInfo.orderSuffixMultiplier) ===
                              Math.floor(rowInfo.orderQuantity / rowInfo.orderSuffixMultiplier)
                            : listing.orderQuantity === rowInfo.orderQuantity;
                    const quantityMatch = filledMatch && orderMatch;
                    return quantityMatch;
                }

                // Fallback to basic match if no quantity info
                return true;
            });

            if (matchedListing) {
                used.add(matchedListing.id);
                // Store listing data in row dataset
                row.dataset.listingId = matchedListing.id;
                row.dataset.itemHrid = matchedListing.itemHrid;
                row.dataset.enhancementLevel = matchedListing.enhancementLevel;
                row.dataset.isSell = matchedListing.isSell;
                row.dataset.price = matchedListing.price;
                row.dataset.orderQuantity = matchedListing.orderQuantity;
                row.dataset.filledQuantity = matchedListing.filledQuantity;
                row.dataset.createdTimestamp = matchedListing.createdTimestamp;
                row.dataset.unclaimedCoinCount = matchedListing.unclaimedCoinCount;
                row.dataset.unclaimedItemCount = matchedListing.unclaimedItemCount;
            } else {
                // No match - leave row without dataset (placeholder cells will be added)
            }
        }
    }

    /**
     * Extract listing info from table row for matching
     * @param {HTMLElement} row - Table row element
     * @returns {Object} Extracted row info
     */
    extractRowInfo(row) {
        // Extract itemHrid from SVG use element
        let itemHrid = null;
        const useElements = row.querySelectorAll('use');
        for (const use of useElements) {
            const href = use.href && use.href.baseVal ? use.href.baseVal : '';
            if (href.includes('#')) {
                const idPart = href.split('#')[1];
                if (idPart && !idPart.toLowerCase().includes('coin')) {
                    itemHrid = `/items/${idPart}`;
                    break;
                }
            }
        }

        // Extract enhancement level
        let enhancementLevel = 0;
        const enhNode = row.querySelector('[class*="enhancementLevel"]');
        if (enhNode && enhNode.textContent) {
            const match = enhNode.textContent.match(/\+\s*(\d+)/);
            if (match) {
                enhancementLevel = Number(match[1]);
            }
        }

        // Detect isSell from type cell (2nd cell).
        // The game renders Buy/Sell labels in its locale, so match both the
        // English text and the game-translated text.
        let isSell = null;
        const typeCell = row.children[1];
        if (typeCell) {
            const raw = typeCell.textContent || '';
            const lower = raw.toLowerCase();
            const sellTranslated = translateGameName('marketplacePanel', 'sell', 'Sell').toLowerCase();
            const buyTranslated = translateGameName('marketplacePanel', 'buy', 'Buy').toLowerCase();
            if (lower.includes('sell') || (sellTranslated && lower.includes(sellTranslated))) {
                isSell = true;
            } else if (lower.includes('buy') || (buyTranslated && lower.includes(buyTranslated))) {
                isSell = false;
            }
        }

        // Extract quantity (3rd cell) - format: "+7 0 / 1" or "0 / 1" or "62075 / 405K"
        let filledQuantity = null;
        let orderQuantity = null;
        let filledSuffixMultiplier = 1;
        let orderSuffixMultiplier = 1;
        const quantityCell = row.children[2];
        if (quantityCell) {
            let text = quantityCell.textContent.trim();
            // Strip leading enhancement level prefix (e.g., "+7" from "+70 / 1")
            text = text.replace(/^\+\d+\s*/, '');
            const match = normalizeGameNumbers(text).match(/([0-9,.]+)\s*([KMB]?)\s*\/\s*([0-9,.]+)\s*([KMB]?)/i);
            if (match) {
                const getSuffixMultiplier = (s) => {
                    if (!s) return 1;
                    const c = s.toUpperCase();
                    return c === 'K' ? 1000 : c === 'M' ? 1000000 : c === 'B' ? 1000000000 : 1;
                };
                filledSuffixMultiplier = getSuffixMultiplier(match[2]);
                orderSuffixMultiplier = getSuffixMultiplier(match[4]);
                filledQuantity = Math.round(parseFloat(match[1].replace(/,/g, '')) * filledSuffixMultiplier);
                orderQuantity = Math.round(parseFloat(match[3].replace(/,/g, '')) * orderSuffixMultiplier);
            }
        }

        // Extract price (4th cell before our inserts)
        let price = NaN;
        const priceNode = row.querySelector('[class*="price"]') || row.children[3];
        if (priceNode) {
            let text =
                priceNode.firstChild && priceNode.firstChild.textContent
                    ? priceNode.firstChild.textContent
                    : priceNode.textContent;
            text = normalizeGameNumbers(String(text).trim());

            // Handle K/M/B suffixes (e.g., "340K" = 340000, "1.5M" = 1500000, "24B" = 24000000000)
            let multiplier = 1;
            if (text.toUpperCase().includes('B')) {
                multiplier = 1000000000;
                text = text.replace(/B/gi, '');
            } else if (text.toUpperCase().includes('M')) {
                multiplier = 1000000;
                text = text.replace(/M/gi, '');
            } else if (text.toUpperCase().includes('K')) {
                multiplier = 1000;
                text = text.replace(/K/gi, '');
            }

            // Parse number handling both locale formats:
            // US: "3,172" or "3,172.50" (comma = thousands, dot = decimal)
            // EU: "3.172" or "3.172,50" (dot = thousands, comma = decimal)
            // Strategy: Find last dot/comma (decimal separator), remove all others (thousand separators)
            const lastDotIndex = text.lastIndexOf('.');
            const lastCommaIndex = text.lastIndexOf(',');
            const lastSeparatorIndex = Math.max(lastDotIndex, lastCommaIndex);

            let numStr;
            if (lastSeparatorIndex === -1) {
                // No separators, just extract digits
                numStr = text.replace(/[^0-9]/g, '');
            } else {
                // Has separator - determine if it's decimal or thousand separator
                const beforeSeparator = text.substring(0, lastSeparatorIndex);
                const afterSeparator = text.substring(lastSeparatorIndex + 1);

                // If there are 1-2 digits after separator, it's likely a decimal point
                // If there are exactly 3 digits after separator, it could be either (ambiguous)
                // If there are more than 3 digits, it's definitely a decimal point
                const digitsAfter = afterSeparator.replace(/[^0-9]/g, '').length;

                if (digitsAfter <= 2 && digitsAfter > 0) {
                    // Decimal separator (e.g., "3,172.50" or "3.172,50")
                    numStr = beforeSeparator.replace(/[^0-9]/g, '') + '.' + afterSeparator.replace(/[^0-9]/g, '');
                } else {
                    // Thousand separator or no decimal (e.g., "3,172" or "3.172")
                    numStr = text.replace(/[^0-9]/g, '');
                }
            }

            price = numStr ? Number(numStr) * multiplier : NaN;
        }

        return {
            itemHrid,
            enhancementLevel,
            isSell,
            price,
            filledQuantity,
            orderQuantity,
            filledSuffixMultiplier,
            orderSuffixMultiplier,
        };
    }

    /**
     * Add price display cells to each row
     * @param {HTMLElement} tbody - Table body element
     * @param {Map} priceCache - Pre-fetched price cache
     * @param {Set<number>} ownListingIds - User's own listing IDs (excluded from "top competing order")
     * @param {Set<string>} outlierKeys - "itemHrid:enhancementLevel" keys flagged by the outlier guard
     */
    addPriceDisplays(tbody, priceCache, ownListingIds = new Set(), outlierKeys = new Set()) {
        for (const row of tbody.querySelectorAll('tr')) {
            // Skip if displays already added
            if (row.querySelector('.mwi-listing-price-cell')) {
                continue;
            }

            const dataset = row.dataset;
            const hasMatchedListing = !!dataset.listingId;

            // Insert at index 4 (same as headers) to maintain alignment
            const insertIndex = 4;
            const insertBeforeCell = row.children[insertIndex] || null;

            if (hasMatchedListing) {
                // Matched row - create cells with actual data
                const itemHrid = dataset.itemHrid;
                const enhancementLevel = Number(dataset.enhancementLevel);
                const isSell = dataset.isSell === 'true';
                const price = Number(dataset.price);
                const orderQuantity = Number(dataset.orderQuantity);
                const filledQuantity = Number(dataset.filledQuantity);
                const unclaimedCoinCount = Number(dataset.unclaimedCoinCount) || 0;
                const unclaimedItemCount = Number(dataset.unclaimedItemCount) || 0;

                // Create Top Order Price cell
                const topOrderCell = this.createTopOrderPriceCell(
                    itemHrid,
                    enhancementLevel,
                    isSell,
                    price,
                    priceCache,
                    ownListingIds,
                    outlierKeys
                );
                row.insertBefore(topOrderCell, insertBeforeCell);

                // Create Top Order Age cell (if setting enabled)
                if (config.getSetting('market_showTopOrderAge')) {
                    const topOrderAgeCell = this.createTopOrderAgeCell(
                        itemHrid,
                        enhancementLevel,
                        isSell,
                        ownListingIds
                    );
                    row.insertBefore(topOrderAgeCell, row.children[insertIndex + 1]);
                }

                // Create Total Price cell
                const currentInsertIndex = insertIndex + (config.getSetting('market_showTopOrderAge') ? 2 : 1);
                const totalPriceCell = this.createTotalPriceCell(
                    itemHrid,
                    isSell,
                    price,
                    orderQuantity,
                    filledQuantity,
                    unclaimedCoinCount,
                    unclaimedItemCount
                );
                row.insertBefore(totalPriceCell, row.children[currentInsertIndex]);

                // Create Listed Age cell (if setting enabled)
                if (config.getSetting('market_showListingAge') && dataset.createdTimestamp) {
                    const listedInsertIndex = currentInsertIndex + 1;
                    const listedAgeCell = this.createListedAgeCell(dataset.createdTimestamp);
                    row.insertBefore(listedAgeCell, row.children[listedInsertIndex]);
                }

                // Stamp numeric sort values for column sorting
                row.dataset.mwiTotalPrice = String(
                    this._computeTotalPrice(
                        itemHrid,
                        isSell,
                        price,
                        orderQuantity,
                        filledQuantity,
                        unclaimedCoinCount,
                        unclaimedItemCount
                    )
                );
                const topOrderPriceVal = this._getTopOrderPrice(
                    itemHrid,
                    enhancementLevel,
                    isSell,
                    priceCache,
                    ownListingIds,
                    outlierKeys
                ).price;
                row.dataset.mwiTopOrderPrice =
                    topOrderPriceVal !== null && topOrderPriceVal >= 0 ? String(topOrderPriceVal) : '';
                if (config.getSetting('market_showTopOrderAge')) {
                    const ageMs = this._getTopOrderAgeMs(itemHrid, enhancementLevel, isSell, ownListingIds);
                    row.dataset.mwiTopOrderAgeMs = ageMs !== null ? String(ageMs) : '';
                }
            } else {
                // Unmatched row - create placeholder cells to prevent column misalignment
                const topOrderCell = this.createPlaceholderCell();
                row.insertBefore(topOrderCell, insertBeforeCell);

                if (config.getSetting('market_showTopOrderAge')) {
                    const topOrderAgeCell = this.createPlaceholderCell();
                    row.insertBefore(topOrderAgeCell, row.children[insertIndex + 1]);
                }

                const currentInsertIndex = insertIndex + (config.getSetting('market_showTopOrderAge') ? 2 : 1);
                const totalPriceCell = this.createPlaceholderCell();
                row.insertBefore(totalPriceCell, row.children[currentInsertIndex]);

                if (config.getSetting('market_showListingAge')) {
                    const listedInsertIndex = currentInsertIndex + 1;
                    const listedAgeCell = this.createPlaceholderCell();
                    row.insertBefore(listedAgeCell, row.children[listedInsertIndex]);
                }
            }
        }
    }

    /**
     * Compute the total price value for a listing (shared by cell display and sort)
     */
    _computeTotalPrice(itemHrid, isSell, price, orderQuantity, filledQuantity, unclaimedCoinCount, unclaimedItemCount) {
        if (filledQuantity === orderQuantity) {
            return isSell ? unclaimedCoinCount : unclaimedItemCount * price;
        }
        const taxRate = isSell ? (itemHrid === COWBELL_BAG_HRID ? COWBELL_BAG_TAX : MARKET_TAX) : 0;
        return (orderQuantity - filledQuantity) * Math.floor(calculatePriceAfterTax(price, taxRate));
    }

    /**
     * Get the top competing order price for a listing (shared by cell display and sort). When no
     * live order book snapshot is available, falls back to the batch market price cache, which is
     * only outlier-safe because callers run it through `applyOutlierGuardToPriceCache` first.
     * @returns {{price: number|null, isOutlier: boolean}}
     */
    _getTopOrderPrice(itemHrid, enhancementLevel, isSell, priceCache, ownListingIds, outlierKeys = new Set()) {
        const cacheEntry = estimatedListingAge.orderBooksCache[itemHrid];
        if (cacheEntry) {
            const orderBookData = cacheEntry.data || cacheEntry;
            if (orderBookData?.orderBooks) {
                const orderBook = orderBookData.orderBooks[enhancementLevel] ?? null;
                if (orderBook) {
                    const topOrders = isSell ? orderBook.asks : orderBook.bids;
                    const topCompeting = topOrders?.find((o) => !ownListingIds.has(o.listingId));
                    if (topCompeting) return { price: topCompeting.price, isOutlier: false };
                }
            }
        }
        const key = `${itemHrid}:${enhancementLevel}`;
        const marketPrice = priceCache.get(key);
        if (!marketPrice) return { price: null, isOutlier: false };
        return { price: isSell ? marketPrice.ask : marketPrice.bid, isOutlier: outlierKeys.has(key) };
    }

    /**
     * Get the top competing order age in ms for a listing (shared by cell display and sort)
     * Returns -1 if no competing orders exist, null if data unavailable
     * @returns {number|null}
     */
    _getTopOrderAgeMs(itemHrid, enhancementLevel, isSell, ownListingIds) {
        const cacheEntry = estimatedListingAge.orderBooksCache[itemHrid];
        if (!cacheEntry) return null;

        const orderBookData = cacheEntry.data || cacheEntry;
        if (!orderBookData || !orderBookData.orderBooks || orderBookData.orderBooks.length === 0) return null;

        const orderBook = orderBookData.orderBooks[enhancementLevel] ?? null;
        if (!orderBook) return null;

        const topOrders = isSell ? orderBook.asks : orderBook.bids;
        if (!topOrders || topOrders.length === 0) return -1;

        const topOrder = topOrders.find((o) => !ownListingIds.has(o.listingId));
        if (!topOrder) return -1;

        return Date.now() - estimatedListingAge.estimateTimestamp(topOrder.listingId);
    }

    /**
     * Create Top Order Price cell
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level
     * @param {boolean} isSell - Is sell order
     * @param {number} price - Listing price
     * @param {Map} priceCache - Pre-fetched price cache (fallback)
     * @param {Set<number>} ownListingIds - User's own listing IDs to exclude
     * @param {Set<string>} outlierKeys - "itemHrid:enhancementLevel" keys flagged by the outlier guard
     * @returns {HTMLElement} Table cell element
     */
    createTopOrderPriceCell(
        itemHrid,
        enhancementLevel,
        isSell,
        price,
        priceCache,
        ownListingIds = new Set(),
        outlierKeys = new Set()
    ) {
        const { price: topOrderPrice, isOutlier } = this._getTopOrderPrice(
            itemHrid,
            enhancementLevel,
            isSell,
            priceCache,
            ownListingIds,
            outlierKeys
        );
        const lastUpdated = estimatedListingAge.orderBooksCache[itemHrid]?.lastUpdated ?? null;

        if (topOrderPrice === null || topOrderPrice === -1) {
            return createStyledCell(coinFormatter(null), '#004FFF');
        }

        const color = isSell
            ? topOrderPrice < price
                ? '#FF0000'
                : '#00FF00'
            : topOrderPrice > price
              ? '#FF0000'
              : '#00FF00';
        const title = lastUpdated ? estimatedListingAge.getStalenessTooltip(lastUpdated) : undefined;

        return createStyledCell(formatListingPrice(topOrderPrice) + (isOutlier ? ' ⚠' : ''), color, { title });
    }

    /**
     * Create Top Order Age cell
     * @param {string} itemHrid - Item HRID
     * @param {number} enhancementLevel - Enhancement level
     * @param {boolean} isSell - Is sell order
     * @param {Set<number>} ownListingIds - User's own listing IDs to exclude
     * @returns {HTMLElement} Table cell element
     */
    createTopOrderAgeCell(itemHrid, enhancementLevel, isSell, ownListingIds = new Set()) {
        const cacheEntry = estimatedListingAge.orderBooksCache[itemHrid];
        if (!cacheEntry)
            return createStyledCell(t('combatSimUi.notAvailableLabel'), config.COLOR_TEXT_SECONDARY, {
                fontSize: '0.9em',
            });

        const lastUpdated = cacheEntry.lastUpdated;
        const ageMs = this._getTopOrderAgeMs(itemHrid, enhancementLevel, isSell, ownListingIds);

        if (ageMs === null)
            return createStyledCell(t('combatSimUi.notAvailableLabel'), config.COLOR_TEXT_SECONDARY, {
                fontSize: '0.9em',
            });
        if (ageMs === -1) return createStyledCell(t('simEditor.noneLabel'), '#00FF00', { fontSize: '0.9em' });

        return createStyledCell(`~${formatRelativeTime(ageMs)}`, estimatedListingAge.getStalenessColor(lastUpdated), {
            fontSize: '0.9em',
            title: lastUpdated ? estimatedListingAge.getStalenessTooltip(lastUpdated) : undefined,
        });
    }

    /**
     * Create Total Price cell
     * @param {string} itemHrid - Item HRID
     * @param {boolean} isSell - Is sell order
     * @param {number} price - Unit price
     * @param {number} orderQuantity - Total quantity ordered
     * @param {number} filledQuantity - Quantity already filled
     * @param {number} unclaimedCoinCount - Unclaimed coins (for filled sell orders)
     * @param {number} unclaimedItemCount - Unclaimed items (for filled buy orders)
     * @returns {HTMLElement} Table cell element
     */
    createTotalPriceCell(
        itemHrid,
        isSell,
        price,
        orderQuantity,
        filledQuantity,
        unclaimedCoinCount,
        unclaimedItemCount
    ) {
        const totalPrice = this._computeTotalPrice(
            itemHrid,
            isSell,
            price,
            orderQuantity,
            filledQuantity,
            unclaimedCoinCount,
            unclaimedItemCount
        );
        return createStyledCell(formatListingPrice(totalPrice), this.getAmountColor(totalPrice));
    }

    /**
     * Create Listed Age cell
     * @param {string} createdTimestamp - ISO timestamp when listing was created
     * @returns {HTMLElement} Table cell element
     */
    createListedAgeCell(createdTimestamp) {
        // Calculate age in milliseconds
        const createdDate = new Date(createdTimestamp);
        const ageMs = Date.now() - createdDate.getTime();
        return createStyledCell(formatRelativeTime(ageMs), config.COLOR_TEXT_SECONDARY); // Gray for time display
    }

    /**
     * Create placeholder cell for unmatched rows
     * @returns {HTMLElement} Empty table cell element
     */
    createPlaceholderCell() {
        return createStyledCell(t('combatSimUi.notAvailableLabel'), config.COLOR_TEXT_SECONDARY, {
            fontSize: '0.9em',
        });
    }

    /**
     * Get color for amount based on magnitude
     * @param {number} amount - Amount value
     * @returns {string} Color code
     */
    getAmountColor(amount) {
        if (amount >= 1000000) return config.COLOR_LISTING_PRICE_1M;
        if (amount >= 100000) return config.COLOR_LISTING_PRICE_100K;
        if (amount >= 10000) return config.COLOR_LISTING_PRICE_10K;
        return config.COLOR_LISTING_PRICE_LOW;
    }

    /**
     * Get item category for a row (for sorting)
     * @param {HTMLElement} row - Table row element
     * @returns {string} Category HRID
     */
    getItemCategory(row) {
        const itemHrid = row.dataset.itemHrid;
        if (itemHrid) {
            const details = dataManager.getItemDetails(itemHrid);
            if (details?.categoryHrid) return details.categoryHrid;
        }
        return '';
    }

    /**
     * Get item sortIndex for a row
     * @param {HTMLElement} row - Table row element
     * @returns {number} Sort index (defaults to Infinity for unknowns)
     */
    getItemSortIndex(row) {
        const itemHrid = row.dataset.itemHrid;
        if (itemHrid) {
            const details = dataManager.getItemDetails(itemHrid);
            if (details?.sortIndex !== undefined) return details.sortIndex;
        }
        return Infinity;
    }

    /**
     * Get display name for a row's item (for sorting)
     * @param {HTMLElement} row - Table row element
     * @returns {string} Item name (lowercase for consistent sorting)
     */
    getItemNameForRow(row) {
        const itemHrid = row.dataset.itemHrid;
        if (itemHrid) {
            const details = dataManager.getItemDetails(itemHrid);
            if (details?.name) return details.name.toLowerCase();
        }
        // Fallback: extract from SVG href
        const use = row.querySelector('use');
        if (use) {
            const href = use.href?.baseVal || '';
            const id = href.split('#')[1] || '';
            return id.replace(/_/g, ' ');
        }
        return '';
    }

    /**
     * Clear all injected displays
     */
    clearDisplays() {
        document.querySelectorAll('.mwi-listing-prices-set').forEach((table) => {
            table.classList.remove('mwi-listing-prices-set');
        });
        document.querySelectorAll('.mwi-listing-price-header').forEach((el) => el.remove());
        document.querySelectorAll('.mwi-listing-price-cell').forEach((el) => el.remove());
        for (const colKey of this.sortHeaders.keys()) {
            this._updateHeaderIndicator(colKey, null);
        }
        this.sortHeaders = new Map();
        this.activeSortColumn = null;
        this.activeSortDirection = null;
        this.originalRowOrder = [];
    }

    /**
     * Disable the listing price display
     */
    disable() {
        // Cleanup all MutationObservers (tbodyObservers is a WeakMap, not iterable)
        // WeakMap entries are GC'd automatically, just reset the reference
        this.tbodyObservers = new WeakMap();

        this.cleanupRegistry.cleanupAll();
        this.clearDisplays();
        this.allListings = {};
        this.activeRefreshes = new WeakSet();
        this.isInitialized = false;
    }
}

const listingPriceDisplay = new ListingPriceDisplay();

export default listingPriceDisplay;
