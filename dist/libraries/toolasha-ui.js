/**
 * Toolasha UI Library
 * UI enhancements, tasks, skills, and misc features
 * Version: 3.44.1
 * License: CC-BY-NC-SA-4.0
 */

(function (domObserver, config, formatters_js, dom, storage, i18n, dataManager, marketplaceSession_js, reactInput_js, tokenValuation_js, marketData_js, expectedValueCalculator, actionTimeDisplay, combatStatsDataCollector, loadoutState, teaParser_js, actionCalculator_js, efficiency_js, enhancementMultipliers_js, dungeonTracker, dungeonTrackerStorage, domObserverHelpers_js, marketAPI, webSocketHook, selectors_js, timerRegistry_js, actionPanelHelper_js, bonusRevenueCalculator_js, profitConstants_js, profitHelpers_js, profitCalculator, warningIcon_js, experienceCalculator_js, equipmentParser_js, combatSimRunner_js, combatSimAdapter_js, allZonesRunner_js, settingsSchema_js, settingsStorage, enhancementConfig_js) {
    'use strict';

    /**
     * Skill Experience Percentage Display
     * Shows XP progress percentage in the left sidebar skill list
     */


    class SkillExperiencePercentage {
        constructor() {
            this.isActive = false;
            this.unregisterHandlers = [];
            this.processedBars = new WeakSet();
            this.isInitialized = false;
            this.progressBarObserver = null;
        }

        /**
         * Setup setting change listener (always active, even when feature is disabled)
         */
        setupSettingListener() {
            config.onSettingChange('skillExperiencePercentage', (enabled) => {
                if (enabled) {
                    this.initialize();
                } else {
                    this.disable();
                }
            });

            config.onSettingChange('color_accent', () => {
                if (this.isInitialized) {
                    this.refresh();
                }
            });
        }

        /**
         * Initialize the display system
         */
        initialize() {
            if (!config.isFeatureEnabled('skillExperiencePercentage')) {
                return;
            }

            if (this.isInitialized) {
                return;
            }

            this.isActive = true;
            // A MutationObserver keeps weak references to its targets. No map of bars or
            // per-bar callback closures should keep old sidebar trees alive after a remount.
            this.progressBarObserver = new MutationObserver((records) => {
                const changed = new Set();
                for (const { target } of records) {
                    if (target.isConnected) changed.add(target);
                }
                for (const bar of changed) this.updateSkillPercentage(bar);
            });
            this.registerObservers();

            const existingProgressBars = document.querySelectorAll('[class*="NavigationBar_currentExperience"]');
            existingProgressBars.forEach((progressBar) => {
                this.setupProgressBarObserver(progressBar);
            });

            this.isInitialized = true;
        }

        /**
         * Register DOM observers
         */
        registerObservers() {
            const unregister = domObserver.onClass(
                'SkillExpPercentage',
                'NavigationBar_currentExperience',
                (progressBar) => {
                    this.setupProgressBarObserver(progressBar);
                }
            );
            this.unregisterHandlers.push(unregister);
        }

        /**
         * Setup MutationObserver for a progress bar to watch for style changes
         * @param {HTMLElement} progressBar - The progress bar element
         */
        setupProgressBarObserver(progressBar) {
            if (!this.progressBarObserver) return;
            // A detached sidebar can receive style updates before React puts it back.
            this.updateSkillPercentage(progressBar);
            if (this.processedBars.has(progressBar)) return;
            this.processedBars.add(progressBar);
            this.progressBarObserver.observe(progressBar, { attributes: true, attributeFilter: ['style'] });
        }

        /**
         * Update a single skill's percentage display
         * @param {Element} progressBar - The progress bar element
         */
        updateSkillPercentage(progressBar) {
            const skillContainer = progressBar.parentNode?.parentNode;
            if (!skillContainer) return;

            // Constrain contentContainer width so the SVG icon keeps its space
            // The nav is block layout; without this, our injected span makes
            // contentContainer wider, squeezing the icon (e.g. Cheesesmithing)
            if (!skillContainer.style.maxWidth) {
                skillContainer.style.maxWidth = 'calc(100% - 30px)';
            }

            const levelContainer = skillContainer.children[0];
            if (!levelContainer) return;

            const levelSpan = skillContainer.querySelector('[class*="NavigationBar_level"]');
            if (levelSpan && levelSpan.style.width !== 'auto') {
                levelSpan.style.width = 'auto';
            }

            const widthStyle = progressBar.style.width;
            if (!widthStyle) return;

            const percentage = parseFloat(widthStyle);
            if (isNaN(percentage)) return;

            // Format with 1 decimal place (convert from percentage to decimal first)
            const formattedPercentage = formatters_js.formatPercentage(percentage / 100, 1);

            let percentageSpan = levelContainer.querySelector('.mwi-exp-percentage');

            if (percentageSpan) {
                if (percentageSpan.textContent !== formattedPercentage) {
                    percentageSpan.textContent = formattedPercentage;
                }
            } else {
                percentageSpan = document.createElement('span');
                percentageSpan.className = 'mwi-exp-percentage';
                percentageSpan.textContent = formattedPercentage;
                percentageSpan.style.fontSize = '0.875rem';
                percentageSpan.style.color = config.SCRIPT_COLOR_MAIN;

                levelContainer.insertBefore(percentageSpan, levelContainer.children[1]);
            }
        }

        /**
         * Refresh colors (called when settings change)
         */
        refresh() {
            const percentageSpans = document.querySelectorAll('.mwi-exp-percentage');
            percentageSpans.forEach((span) => {
                span.style.color = config.COLOR_ACCENT;
            });
        }

        /**
         * Disable the feature
         */
        disable() {
            this.progressBarObserver?.disconnect();
            this.progressBarObserver = null;
            this.processedBars = new WeakSet();

            document.querySelectorAll('.mwi-exp-percentage').forEach((span) => span.remove());

            this.unregisterHandlers.forEach((unregister) => unregister());
            this.unregisterHandlers = [];

            this.isActive = false;
            this.isInitialized = false;
        }
    }

    const skillExperiencePercentage = new SkillExperiencePercentage();

    skillExperiencePercentage.setupSettingListener();

    /**
     * Hide Guild Badge
     * Hides the notification badge on the Guild navigation bar item
     */


    const STYLE_ID$4 = 'mwi-hide-guild-badge';
    const CSS$3 = `
    [class*="NavigationBar_nav__"]:has(svg[aria-label="navigationBar.guild"]) [class*="NavigationBar_badge"]:not([class*="NavigationBar_ocean"]) {
        display: none !important;
    }
`;

    const hideGuildBadge = {
        initialize() {
            if (!config.getSetting('hideGuildBadge')) {
                return;
            }
            dom.addStyles(CSS$3, STYLE_ID$4);
        },

        disable() {
            dom.removeStyles(STYLE_ID$4);
        },
    };

    /**
     * Draggable Modals
     * Makes game modals draggable and remembers their last position per modal title.
     *
     * DOM structure (confirmed via console inspection):
     *   Modal_modalContainer  — position:fixed, top:0, left:0, full-viewport flex overlay
     *     Modal_background    — dark backdrop
     *     Modal_modal         — visible dialog (display:grid) ← transform applied here
     *       Modal_modalContent
     *         MarketplacePanel_modalContent (display:flex)
     *           MarketplacePanel_header  ← "Buy Now" title lives here
     *           ...fields...
     *       Modal_closeButton
     *
     * Selector: watch 'Modal_modalContent' (not 'Modal_modal') — otherwise the observer
     * also fires for 'Modal_modalContainer' since it contains the same substring.
     *
     * Positioning: transform:translate(dx,dy) on Modal_modal — moves the visual element
     * without touching layout, so backdrop and flex container are completely unaffected.
     */


    const STORAGE_KEY = 'modalPositions3';
    const STORE_NAME$2 = 'settings';

    function readOffset(modalBox) {
        const matrix = new DOMMatrix(window.getComputedStyle(modalBox).transform);
        return { dx: isNaN(matrix.m41) ? 0 : matrix.m41, dy: isNaN(matrix.m42) ? 0 : matrix.m42 };
    }

    class DraggableModals {
        constructor() {
            this.offsets = {}; // title → { dx, dy }
            this.unregisterObserver = null;
            this.initialized = false;
            this.cancelDrag = null;
        }

        async initialize() {
            if (this.initialized) return;
            if (!config.getSetting('draggableModals')) return;

            this.offsets = (await storage.get(STORAGE_KEY, STORE_NAME$2, {})) || {};

            // Watch Modal_modalContent — unique to the inner dialog content element.
            // Its parentElement is Modal_modal (the box we apply transform to).
            this.unregisterObserver = domObserver.onClass('DraggableModals', 'Modal_modalContent', (contentEl) => {
                const modalBox = contentEl.parentElement;
                if (!modalBox) return;
                // Guard against double-processing (e.g. if observer fires twice)
                if (modalBox.dataset.mwiDraggable) return;
                modalBox.dataset.mwiDraggable = '1';
                this._makeDraggable(modalBox, contentEl);
            });

            this.initialized = true;
        }

        _getTitle(contentEl) {
            // Title is inside the inner content element, not directly in Modal_modal
            const h = contentEl.querySelector('h1, h2, h3, h4, [class*="header"], [class*="Header"]');
            return h?.textContent?.trim().substring(0, 40) || 'modal';
        }

        _applyTransform(modalBox, dx, dy) {
            modalBox.style.transform = `translate(${dx}px, ${dy}px)`;
        }

        /**
         * Clamp an offset so the modal box (at its natural, untransformed rect) stays
         * reachable on-screen - the drag bar sits at its top edge, so keeping the top
         * within the viewport and a horizontal margin visible is enough to always be
         * able to grab it again.
         * @param {{left: number, top: number, width: number}} naturalRect
         */
        _clampOffset(naturalRect, dx, dy) {
            const minVisible = 60;
            const barHeight = 30;

            const top = naturalRect.top + dy;
            const clampedTop = Math.max(0, Math.min(top, window.innerHeight - barHeight));

            const left = naturalRect.left + dx;
            const clampedLeft = Math.min(Math.max(left, minVisible - naturalRect.width), window.innerWidth - minVisible);

            return { dx: clampedLeft - naturalRect.left, dy: clampedTop - naturalRect.top };
        }

        _makeDraggable(modalBox, contentEl) {
            const title = this._getTitle(contentEl);

            // Inject drag bar into contentEl (Modal_modalContent), not the grid parent.
            // contentEl is a plain wrapper so prepending places the bar at the top visually.
            const bar = document.createElement('div');
            bar.className = 'mwi-drag-bar';
            bar.title = i18n.t('dragToMoveTooltip');
            bar.style.cssText = [
                'width: 100%',
                'padding: 4px 0',
                'text-align: center',
                'cursor: grab',
                'font-size: 11px',
                'color: rgba(255,255,255,0.4)',
                'letter-spacing: 4px',
                'user-select: none',
                'border-bottom: 1px solid rgba(255,255,255,0.08)',
                'box-sizing: border-box',
            ].join(';');
            bar.textContent = '· · · · ·';
            contentEl.insertBefore(bar, contentEl.firstChild);

            // Apply saved offset, self-healing (and re-saving) it if it would place the
            // modal off-screen - fixes a modal type stuck off-screen from a past drag.
            if (this.offsets[title]) {
                requestAnimationFrame(() => {
                    if (!bar.isConnected || !this.offsets[title]) return;
                    const naturalRect = modalBox.getBoundingClientRect();
                    const { dx, dy } = this.offsets[title];
                    const clamped = this._clampOffset(naturalRect, dx, dy);
                    this._applyTransform(modalBox, clamped.dx, clamped.dy);
                    if (clamped.dx !== dx || clamped.dy !== dy) {
                        this.offsets[title] = clamped;
                        storage.set(STORAGE_KEY, this.offsets, STORE_NAME$2);
                    }
                });
            }

            let startMouseX = 0;
            let startMouseY = 0;
            let startDx = 0;
            let startDy = 0;
            let naturalRect = null;

            const onMouseDown = (e) => {
                if (e.button !== 0 || !this.initialized || !bar.isConnected) return;
                this.cancelDrag?.();
                startMouseX = e.clientX;
                startMouseY = e.clientY;

                ({ dx: startDx, dy: startDy } = readOffset(modalBox));

                const rect = modalBox.getBoundingClientRect();
                naturalRect = { left: rect.left - startDx, top: rect.top - startDy, width: rect.width };

                bar.style.cursor = 'grabbing';
                e.preventDefault();

                // The bar owns its only permanent listener. Nothing on document needs to track
                // the lifetime of an idle dialog, even when React replaces it entirely.
                this.cancelDrag = cancelDrag;
                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
                window.addEventListener('blur', cancelDrag);
            };

            const cancelDrag = () => {
                this.cancelDrag = null;
                bar.style.cursor = 'grab';
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                window.removeEventListener('blur', cancelDrag);
            };

            const onMouseMove = (e) => {
                if (!bar.isConnected) return cancelDrag();
                const rawDx = startDx + (e.clientX - startMouseX);
                const rawDy = startDy + (e.clientY - startMouseY);
                const { dx, dy } = this._clampOffset(naturalRect, rawDx, rawDy);
                this._applyTransform(modalBox, dx, dy);
            };

            const onMouseUp = () => {
                cancelDrag();
                if (!bar.isConnected) return;

                this.offsets[title] = readOffset(modalBox);
                storage.set(STORAGE_KEY, this.offsets, STORE_NAME$2);
            };

            bar.addEventListener('mousedown', onMouseDown);
        }

        disable() {
            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }
            this.cancelDrag?.();
            for (const modalBox of document.querySelectorAll('[data-mwi-draggable]')) {
                modalBox.querySelector('.mwi-drag-bar')?.remove();
                delete modalBox.dataset.mwiDraggable;
            }
            this.offsets = {};
            this.initialized = false;
        }
    }

    const draggableModals = new DraggableModals();

    var draggableModals$1 = {
        name: 'Draggable Modals',
        initialize: () => draggableModals.initialize(),
        cleanup: () => draggableModals.disable(),
    };

    /**
     * Game i18n Bridge
     *
     * Obtains the game's i18next instance from the React fiber tree and provides
     * locale-independent translation of game data names (items, actions, monsters,
     * skills, etc.). Falls back to the English name when the i18n instance is
     * unavailable or the key is missing.
     */

    let cachedI18n = null;
    let missingRoot = null;

    /**
     * Walk the React fiber tree from #root to find the i18next instance.
     * @returns {import('i18next').i18n | null}
     */
    function getGameI18n() {
        if (cachedI18n) return cachedI18n;
        if (typeof document === 'undefined') return null;

        const root = document.getElementById('root');
        const fiber = root?._reactRootContainer?.current || root?._reactRootContainer?._internalRoot?.current;
        if (!fiber || fiber === missingRoot) return null;

        const stack = [fiber];
        while (stack.length > 0) {
            const f = stack.pop();
            try {
                const props = f.memoizedProps || {};
                if (props.i18n && typeof props.i18n.t === 'function') {
                    cachedI18n = props.i18n;
                    return cachedI18n;
                }
                if (props.value?.i18n && typeof props.value.i18n.t === 'function') {
                    cachedI18n = props.value.i18n;
                    return cachedI18n;
                }
            } catch (error) {
                console.error('[GameI18n] Fiber access error during tree walk:', error);
            }
            if (f.sibling) stack.push(f.sibling);
            if (f.child) stack.push(f.child);
        }

        // A single render can ask for thousands of item names before the game provides
        // its translator. Retry after this synchronous pass or as soon as the root changes.
        missingRoot = fiber;
        queueMicrotask(() => {
            missingRoot = null;
        });
        return null;
    }

    /**
     * Translate a game data name via the game's i18next instance.
     * @param {string} namespace - i18n namespace (e.g. 'itemNames')
     * @param {string} hrid - Game data HRID (e.g. '/items/abyssal_essence')
     * @param {string} [fallback=''] - English name to fall back to
     * @returns {string} Translated name or fallback
     */
    function translateGameName(namespace, hrid, fallback = '') {
        if (!hrid) return fallback;
        const i18n = getGameI18n();
        if (!i18n) return fallback;

        const key = `${namespace}.${hrid}`;
        try {
            const translated = i18n.t(key);
            // i18next returns the key itself when no translation exists
            if (translated === key) return fallback;
            return translated;
        } catch (error) {
            console.error('[GameI18n] i18n.t() failed for key:', key, error);
            return fallback;
        }
    }

    const getItemName = (hrid, fallback = '') => translateGameName('itemNames', hrid, fallback);
    const getActionName = (hrid, fallback = '') => translateGameName('actionNames', hrid, fallback);
    const getActionTypeName = (hrid, fallback = '') => translateGameName('actionTypeNames', hrid, fallback);
    const getMonsterName = (hrid, fallback = '') => translateGameName('monsterNames', hrid, fallback);
    const getSkillName = (hrid, fallback = '') => translateGameName('skillNames', hrid, fallback);
    const getAbilityName = (hrid, fallback = '') => translateGameName('abilityNames', hrid, fallback);

    /**
     * Marketplace Buy Modal Autofill Utility
     * Session-aware autofill manager.  Each consumer calls createAutofillManager() to get
     * an instance, then drives it with startSession / arm / exitSession.
     *
     * Exported helpers:
     *   readMarketplaceRuntimeState()  — reads live Marketplace React component state via fiber
     *   createAutofillManager(observerId)
     */

    const REACT_FIBER_PREFIXES = ['__reactFiber$', '__reactInternalInstance$'];
    const MAX_REACT_TREE_FIBERS = 50000;

    function getReactRootFiber() {
        const rootElement = document.getElementById('root');
        const rootContainer = rootElement?._reactRootContainer;
        return rootContainer?.current || rootContainer?._internalRoot?.current || null;
    }

    function findReactFiberFromRoot(element, pass) {
        const rootFiber = getReactRootFiber();
        if (!rootFiber || !element) return null;

        // A synchronous board refresh can resolve dozens of buttons on the same tree.
        // Keep the index local to that pass, keyed by the current root in case React commits.
        if (pass?.has(rootFiber)) return pass.get(rootFiber)?.get(element) ?? null;
        const stack = [rootFiber];
        const visited = new Set();
        const matches = new Map();

        while (stack.length > 0) {
            const fiber = stack.pop();
            if (!fiber || visited.has(fiber)) continue;
            visited.add(fiber);

            if (visited.size > MAX_REACT_TREE_FIBERS) {
                pass?.set(rootFiber, null);
                return null;
            }

            const node = fiber.stateNode;
            if (node === element || (pass && node?.nodeType === 1)) {
                // Multiple owners for one element are ambiguous, even when indexed in bulk.
                matches.set(node, matches.has(node) ? null : fiber);
            }

            if (fiber.sibling) stack.push(fiber.sibling);
            if (fiber.child) stack.push(fiber.child);
        }

        pass?.set(rootFiber, matches);
        return matches.get(element) ?? null;
    }

    /**
     * Resolve the unique host fiber. A fresh optional Map shares a root scan within one synchronous pass.
     * @param {Element} element
     * @param {Map} [pass] Do not retain between renders.
     * @returns {Object|null}
     */
    function getReactFiberFromElement(element, pass) {
        if (!element) return null;

        const directFibers = new Set(
            Object.getOwnPropertyNames(element)
                .filter((key) => REACT_FIBER_PREFIXES.some((prefix) => key.startsWith(prefix)))
                .map((key) => element[key])
                .filter(Boolean)
        );
        if (directFibers.size > 1) return null;
        if (directFibers.size === 1) return directFibers.values().next().value;

        // Current MWI builds no longer expose __reactFiber$ keys on DOM nodes.
        // Resolve the exact host fiber from the public React root instead.
        return findReactFiberFromRoot(element, pass);
    }

    /**
     * Game Data Lookup Utilities
     *
     * Centralized functions for resolving display names to HRIDs, plus locale-independent
     * resolution via icon sprite references (see below) - prefer the sprite-based functions
     * over name-based matching where possible. Name lookups try translated and English
     * display names before refined variants.
     */


    /**
     * Extract the last path segment from an hrid, e.g. "/actions/gathering/milking" -> "milking".
     * This is the fragment MWI's sprite sheets key icons by, for both actions and skills.
     * @param {string} hrid
     * @returns {string}
     */
    function lastHridSegment(hrid) {
        return hrid.slice(hrid.lastIndexOf('/') + 1);
    }

    const fragmentIndexes = new WeakMap();

    function lookupFragment(href, sprite, mapKey) {
        if (!href || !href.includes(sprite)) return null;
        const fragment = href.split('#')[1];
        if (!fragment) return null;
        const source = dataManager.getInitClientData()?.[mapKey];
        if (!source) return null;
        let index = fragmentIndexes.get(source);
        if (!index) {
            index = new Map();
            for (const hrid of Object.keys(source)) index.set(lastHridSegment(hrid), hrid);
            fragmentIndexes.set(source, index);
        }
        return index.get(fragment) || null;
    }
    let chatChannelNameToHridCache = null;
    let chatChannelNameToHridCacheSource = null;

    /**
     * Resolve a skill HRID from its icon sprite `<use>` href (e.g.
     * ".../skills_sprite.<hash>.svg#milking"), which is locale-independent - the href's fragment is
     * always the skill's last hrid segment, unlike the nav bar's rendered label text.
     * @param {string|null|undefined} href
     * @returns {string|null}
     */
    function getSkillHridFromIconHref(href) {
        return lookupFragment(href, 'skills_sprite', 'skillDetailMap');
    }

    /**
     * Generate alternate display names to handle ★ ↔ (R) refined item naming.
     * @param {string} name - Original display name
     * @returns {string[]} Array of alternate names to try (may be empty)
     */
    function getRefinedNameVariants(name) {
        const variants = [];
        if (name.includes('★')) {
            variants.push(name.replace(/\s*★/, ' (R)'));
        }
        if (name.includes('(R)')) {
            variants.push(name.replace(/\s*\(R\)/, ' ★'));
        }
        return variants;
    }

    /**
     * Resolve a task card's underlying quest object (which carries actionHrid/monsterHrid directly)
     * by walking the React fiber tree from the card's own "Go"/success button up to the component
     * holding it as `characterQuest` - locale-independent, unlike parsing the card's translated
     * "SkillType - TaskName" text.
     *
     * A completed card has no Go button (it shows a "Claim Reward" button instead), so this falls
     * back to walking up from that button when the Go button isn't found. `rerollRandomTaskHandler`
     * is only required for the Go-button path, where it disambiguates the task-card component from
     * unrelated ancestors - a completed card may legitimately lack that handler, and none of this
     * function's callers depend on reroll-ability, only `actionHrid`/`monsterHrid`.
     * @param {HTMLElement} taskCard - A RandomTask_randomTask card element.
     * @param {Map} [pass] Fresh per synchronous task list pass, shared across cards.
     * @returns {Object|null} The characterQuest object, or null if not found.
     */
    function getQuestFromTaskCard(taskCard, pass) {
        const goBtn = taskCard.querySelector('button.Button_success__6d6kU');
        const button = goBtn || taskCard.querySelector('button.Button_button__1Fe9z.Button_buy__3s24l');
        if (!button) return null;
        let fiber = getReactFiberFromElement(button, pass)?.return;
        while (fiber) {
            const props = fiber.memoizedProps;
            if (props?.characterQuest && (!goBtn || props.rerollRandomTaskHandler)) return props.characterQuest;
            fiber = fiber.return;
        }
        return null;
    }

    /**
     * Find an action HRID from its display name.
     * Tries exact match first, then ★ ↔ (R) variants for refined items.
     * @param {string} actionName - Display name of the action
     * @returns {string|null} Action HRID or null if not found
     */
    function getActionHridFromName(actionName) {
        return lookupDisplayName(actionName, dataManager.getInitClientData()?.actionDetailMap, getActionName);
    }

    function lookupDisplayName(name, details, translate) {
        if (!details) return null;
        const entries = Object.entries(details);
        function match(candidate) {
            for (const [hrid, detail] of entries) {
                if (translate(hrid, detail.name) === candidate || detail.name === candidate) return hrid;
            }
            return null;
        }
        const exact = match(name);
        if (exact !== null) return exact;
        for (const variant of getRefinedNameVariants(name)) {
            const hrid = match(variant);
            if (hrid !== null) return hrid;
        }
        return null;
    }

    /**
     * Find an item HRID from its display name.
     * Tries exact match first, then ★ ↔ (R) variants for refined items.
     * @param {string} itemName - Display name of the item
     * @returns {string|null} Item HRID or null if not found
     */
    function getItemHridFromName(itemName) {
        return lookupDisplayName(itemName, dataManager.getInitClientData()?.itemDetailMap, getItemName);
    }

    /**
     * Resolve a chat channel HRID from a tab display name (e.g. "Party", "队伍").
     * Chat tab labels are rendered by the game via the i18next `chatChannelTypeNames`
     * namespace (verified against the client bundle), so the cache indexes both the
     * English data name from `chatChannelTypeDetailMap` and the localized name.
     * @param {string} name - Tab display name (strip trailing unread-count digits first)
     * @returns {string|null} Channel HRID or null if not found
     */
    function getChatChannelHridFromName(name) {
        if (!name) return null;
        const detailMap = dataManager.getInitClientData()?.chatChannelTypeDetailMap;
        if (!detailMap) return null;

        if (!chatChannelNameToHridCache || chatChannelNameToHridCacheSource !== detailMap) {
            const map = new Map();
            for (const [hrid, detail] of Object.entries(detailMap)) {
                const englishName = detail?.name;
                if (englishName) map.set(englishName, hrid);
                const translated = translateGameName('chatChannelTypeNames', hrid, englishName || '');
                if (translated && translated !== englishName) map.set(translated, hrid);
            }
            chatChannelNameToHridCache = map;
            chatChannelNameToHridCacheSource = detailMap;
        }

        return chatChannelNameToHridCache.get(name) || null;
    }

    // Cache of regexes that match "Defeat - Monster Name" task descriptions in whatever language the
    // game client is set to. English + translated fallback.
    let defeatDescriptionRegexes = null;
    function getDefeatDescriptionRegexes() {
        if (defeatDescriptionRegexes) return defeatDescriptionRegexes;
        const template = translateGameName('randomTask', 'defeat', 'Defeat');
        const placeholderIndex = template.indexOf('{{');
        const translated = (placeholderIndex === -1 ? template : template.slice(0, placeholderIndex))
            .replace(/[-\s]+$/, '')
            .trim();
        const labels = translated && translated !== 'Defeat' ? ['Defeat', translated] : ['Defeat'];
        const escaped = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        defeatDescriptionRegexes = escaped.map((label) => new RegExp(`^${label}\\s*-\\s*(.+)$`, 'i'));
        return defeatDescriptionRegexes;
    }

    /**
     * Extract the monster name from a "Defeat - Monster Name" task description, matching both the
     * English label and the game-translated one (e.g. zh: 击败).
     * @param {string} description - Task card description text
     * @returns {string|null} Monster name, or null if the description isn't a defeat task
     */
    function matchDefeatDescription(description) {
        if (!description) return null;
        for (const re of getDefeatDescriptionRegexes()) {
            const m = description.match(re);
            if (m) return m[1].trim();
        }
        return null;
    }

    /**
     * Shop Max Buy Helper
     * Resolve per-unit costs from the buy dialog and check them against Core inventory.
     * The cost row always follows the quantity input, regardless of client language.
     */


    const INVENTORY_LOCATION = '/item_locations/inventory';
    const COWBELL_HRID = '/items/cowbell';
    const BUFF_TYPE_PREFIX = '/buff_types/';
    const AMOUNT_RE = /\d[\d.,\s]*\d|\d/;

    /**
     * Resolve the owned count of an item from inventory, summed across all enhancement levels.
     * @param {string} itemHrid
     * @returns {number}
     */
    function getOwnedCount(itemHrid) {
        const inventory = dataManager.getInventory();
        if (!inventory) return 0;

        let total = 0;
        for (const item of inventory) {
            if (item?.itemHrid === itemHrid && item.itemLocationHrid === INVENTORY_LOCATION) {
                total += item.count || 0;
            }
        }
        return total;
    }

    /**
     * Parse a locale-formatted amount (digits plus thousands separators/whitespace) into an integer.
     * @param {string} text
     * @returns {{amount: number, matchEnd: number}|null}
     */
    function matchAmount(text) {
        const match = text.match(AMOUNT_RE);
        if (!match) return null;

        const digitsOnly = match[0].replace(/[.,\s]/g, '');
        const amount = parseInt(digitsOnly, 10);
        if (!Number.isFinite(amount)) return null;

        return { amount, matchEnd: match.index + match[0].length };
    }

    /**
     * Find the innermost divs inside the cost row that contain a digit (one per currency the
     * item costs). "Innermost" excludes any div whose descendant div also contains a digit, so a
     * wrapper around multiple cost lines doesn't get treated as one.
     * @param {Element} costContainer
     * @returns {Array<Element>}
     */
    function getCandidateRows(costContainer) {
        const divs = Array.from(costContainer.querySelectorAll('div'));
        const pool = divs.length ? divs : [costContainer];

        return pool.filter((el) => {
            if (!/\d/.test(el.textContent || '')) return false;
            return !Array.from(el.querySelectorAll('div')).some((d) => /\d/.test(d.textContent || ''));
        });
    }

    function iconFragment(use) {
        const href = use?.getAttribute('href') || use?.getAttribute('xlink:href');
        return href?.split('#')[1];
    }

    /**
     * Resolve a buy modal's cost line(s) to item hrids + per-unit amounts.
     * @param {Element} inputContainer - the *Panel_inputContainer element the Max button is attached to
     * @param {'text'|'icon'} costStyle - 'text' for Shop tab ("You Pay: 5,000 Coin" as plain text),
     *   'icon' for Task Shop/Labyrinth Shop/Cowbell Store ("You Pay: 50" + a currency sprite icon)
     * @returns {Array<{itemHrid: string, perUnitAmount: number}>}
     */
    function resolveCostLines(inputContainer, costStyle) {
        const costContainer = inputContainer?.nextElementSibling;
        if (!costContainer) return [];

        const lines = [];

        for (const row of getCandidateRows(costContainer)) {
            const parsed = matchAmount(row.textContent);
            if (!parsed) continue;

            if (costStyle === 'icon') {
                const fragment = iconFragment(row.querySelector('svg use'));
                if (!fragment) continue;

                lines.push({ itemHrid: `/items/${fragment}`, perUnitAmount: parsed.amount });
            } else {
                const itemName = row.textContent.slice(parsed.matchEnd).trim();
                const itemHrid = itemName ? getItemHridFromName(itemName) : null;
                if (!itemHrid) continue;

                lines.push({ itemHrid, perUnitAmount: parsed.amount });
            }
        }

        return lines;
    }

    /**
     * Compute the max quantity affordable across every cost line (min of each line's
     * floor(owned / perUnitAmount)). Return null if any line is unaffordable.
     * @param {Array<{itemHrid: string, perUnitAmount: number}>} costLines
     * @returns {number|null} null if there are no resolvable cost lines, or owned < 1 unit's cost
     *   on any line (the caller should leave the input untouched in that case).
     */
    function computeMaxAffordable(costLines) {
        if (!costLines.length) return null;

        let max = Infinity;
        for (const { itemHrid, perUnitAmount } of costLines) {
            if (!perUnitAmount || perUnitAmount <= 0) return null;
            const owned = getOwnedCount(itemHrid);
            max = Math.min(max, Math.floor(owned / perUnitAmount));
        }

        return max >= 1 ? max : null;
    }

    /**
     * Resolve the Cowbell Store's Community Buff dialog to its per-minute cowbell cost from game data.
     * The dialog's "You Pay" row shows the cost of whatever quantity is typed in (it opens at 10
     * minutes), so it can't be read as a unit price. The buff is identified by the dialog's icon
     * (`buffs_sprite.svg#<name>`), which matches each buff's `buff.typeHrid` minus `/buff_types/`.
     * @param {Element} inputContainer - the CowbellStorePanel_inputContainer element
     * @returns {Array<{itemHrid: string, perUnitAmount: number}>|null} null when this isn't a
     *   Community Buff dialog or the buff/cost can't be resolved
     */
    function resolveCommunityBuffCostLines(inputContainer) {
        const modal = inputContainer?.parentElement;
        const use = modal?.querySelector('[class*="CommunityBuff_communityBuff"] svg use');
        const iconName = iconFragment(use);
        if (!iconName) return null;

        const detailMap = dataManager.getInitClientData()?.communityBuffTypeDetailMap;
        if (!detailMap) return null;

        const buffType = Object.values(detailMap).find(
            (detail) => detail?.buff?.typeHrid === `${BUFF_TYPE_PREFIX}${iconName}`
        );
        const cost = buffType?.cowbellCost;
        if (!(cost > 0)) return null;

        return [{ itemHrid: COWBELL_HRID, perUnitAmount: cost }];
    }

    /**
     * Convert cost lines read from a dialog that shows the total for the typed quantity into
     * per-unit lines. Returns the lines unchanged when the quantity isn't a positive integer that
     * divides every amount exactly (nothing reliable to normalise by).
     * @param {Array<{itemHrid: string, perUnitAmount: number}>} costLines
     * @param {number} quantity - the quantity currently typed into the dialog
     * @returns {Array<{itemHrid: string, perUnitAmount: number}>}
     */
    function normalizeCostLinesToUnit(costLines, quantity) {
        if (!Number.isInteger(quantity) || quantity <= 1) return costLines;
        if (costLines.some((line) => line.perUnitAmount % quantity !== 0)) return costLines;
        return costLines.map((line) => ({ ...line, perUnitAmount: line.perUnitAmount / quantity }));
    }

    /**
     * Shop Max Buy Button
     * Adds a "Max" button to Shop, Task Shop, Labyrinth Shop, and Cowbell Store buy dialogs that
     * fills in the most of the item the player can afford - mirroring Marketplace's and Guild
     * Shop's existing native Max/All buttons for the surfaces that don't have one.
     */


    const BUTTON_CLASS = 'toolasha-shop-max-buy-button';
    const STYLE_ID$3 = 'mwi-shop-max-buy-button-style';

    // Dark-theme "injected action button next to native UI" look already established by
    // labyrinth-missing-supplies.js's button, for visual consistency with that precedent.
    const SHOP_MAX_BUY_BUTTON_CSS = `
    .${BUTTON_CLASS} {
        margin-left: 4px;
        padding: 4px 10px;
        background: linear-gradient(180deg, rgba(91, 141, 239, 0.2) 0%, rgba(91, 141, 239, 0.1) 100%);
        color: #ffffff;
        border: 1px solid rgba(91, 141, 239, 0.4);
        border-radius: 6px;
        cursor: pointer;
        font-size: 12px;
        font-weight: 600;
    }
    .${BUTTON_CLASS}:hover {
        background: linear-gradient(180deg, rgba(91, 141, 239, 0.3) 0%, rgba(91, 141, 239, 0.15) 100%);
    }
`;

    // Each panel is its own React component with its own CSS-module class prefix, but all share
    // the same inner structure: <label>Quantity</label> + <input type="number"> + an empty error
    // <div>, then a cost line, then the Buy <button>. Prefixes survive game rebuilds; the hash
    // suffix after them does not. modalContentClass scopes the Buy-button oracle lookup to this
    // panel's own dialog, confirmed present on all four panels directly in the client bundle.
    const PANEL_CONFIGS = [
        {
            key: 'shop',
            inputContainerClass: 'ShopPanel_inputContainer',
            modalContentClass: 'ShopPanel_modalContent',
            costStyle: 'text',
        },
        {
            key: 'tasks',
            inputContainerClass: 'TasksPanel_inputContainer',
            modalContentClass: 'TasksPanel_modalContent',
            costStyle: 'icon',
        },
        {
            key: 'labyrinth',
            inputContainerClass: 'LabyrinthPanel_inputContainer',
            modalContentClass: 'LabyrinthPanel_modalContent',
            costStyle: 'icon',
        },
        // Cowbell Store's MooPass (cowbell tier), Community Buffs, and Convenience tabs all render
        // through this same component/class - one target covers all three.
        {
            key: 'cowbellStore',
            inputContainerClass: 'CowbellStorePanel_inputContainer',
            modalContentClass: 'CowbellStorePanel_modalContent',
            costStyle: 'icon',
        },
    ];

    function nextFrame() {
        return new Promise((resolve) => requestAnimationFrame(resolve));
    }

    class ShopMaxBuyButton {
        constructor() {
            this.isInitialized = false;
            this.unregisterHandlers = [];
        }

        initialize() {
            if (this.isInitialized) return;
            if (!config.getSetting('shop_maxBuyButton')) return;

            this.isInitialized = true;
            dom.addStyles(SHOP_MAX_BUY_BUTTON_CSS, STYLE_ID$3);

            for (const panelConfig of PANEL_CONFIGS) {
                const unregister = domObserver.onClass(
                    `shop-max-buy-${panelConfig.key}`,
                    panelConfig.inputContainerClass,
                    (container) => this.injectButton(container, panelConfig)
                );
                this.unregisterHandlers.push(unregister);
            }
        }

        disable() {
            this.unregisterHandlers.forEach((unregister) => unregister());
            this.unregisterHandlers = [];
            this.isInitialized = false;
            dom.removeStyles(STYLE_ID$3);
        }

        /**
         * @param {Element} container - the *Panel_inputContainer element
         * @param {{costStyle: 'text'|'icon', modalContentClass: string}} panelConfig
         */
        injectButton(container, panelConfig) {
            if (container.querySelector(`.${BUTTON_CLASS}`)) return;

            const input = container.querySelector('input[type="number"]');
            const inputWrapper = container.querySelector('[class*="Input_inputContainer"]');
            if (!input || !inputWrapper) return;

            const button = document.createElement('button');
            button.type = 'button';
            button.className = BUTTON_CLASS;
            button.textContent = i18n.t('shopMaxBuyButton.buttonLabel');
            button.addEventListener('click', (event) => {
                event.preventDefault();
                this.handleMaxClick(container, input, panelConfig);
            });

            inputWrapper.insertAdjacentElement('afterend', button);
        }

        /**
         * @param {Element} container
         * @param {HTMLInputElement} input
         * @param {{costStyle: 'text'|'icon', modalContentClass: string}} panelConfig
         */
        async handleMaxClick(container, input, panelConfig) {
            const costLines = this.resolveUnitCostLines(container, input, panelConfig);
            const candidate = computeMaxAffordable(costLines);
            if (candidate === null) return;

            await this.fillAndVerify(container, input, candidate, panelConfig.modalContentClass);
        }

        /**
         * Per-unit cost lines for the dialog. Community Buff dialogs open at 10 minutes, so their
         * "You Pay" row is a total, not a unit price: take the per-minute cost from game data, and
         * only if that can't be resolved divide the displayed total by the typed quantity.
         * @param {Element} container
         * @param {HTMLInputElement} input
         * @param {{key: string, costStyle: 'text'|'icon'}} panelConfig
         * @returns {Array<{itemHrid: string, perUnitAmount: number}>}
         */
        resolveUnitCostLines(container, input, panelConfig) {
            if (panelConfig.key !== 'cowbellStore') {
                return resolveCostLines(container, panelConfig.costStyle);
            }

            const fromGameData = resolveCommunityBuffCostLines(container);
            if (fromGameData) return fromGameData;

            return normalizeCostLinesToUnit(resolveCostLines(container, panelConfig.costStyle), parseInt(input.value, 10));
        }

        /**
         * Fill the input with `candidate`, then - since some purchases (e.g. Cowbell Store's
         * Convenience tab) enforce a cap beyond raw affordability that isn't readable from the DOM -
         * treat the Buy button's disabled state as the oracle and binary-search downward until a
         * valid quantity is found. This also self-corrects any currency misidentification instead
         * of silently leaving an invalid quantity filled in.
         *
         * The Buy button is looked up scoped to this panel's own modal content root (not merely
         * container.parentElement - Button_success is a generic shared class reused by every
         * success-colored button game-wide, so a too-narrow or too-wide scope can silently match
         * the wrong button), and only trusted as an oracle when exactly one visible match is found
         * in that scope. An ambiguous (zero or multiple) match means there's no reliable oracle, so
         * verification stops immediately and the quantity already filled is left as-is - the same
         * fail-safe already used when nothing is affordable at all.
         * @param {Element} container
         * @param {HTMLInputElement} input
         * @param {number} candidate
         * @param {string} modalContentClass
         */
        async fillAndVerify(container, input, candidate, modalContentClass) {
            const modalRoot = container.closest(`[class*="${modalContentClass}"]`) || document;
            const findBuyButton = () => {
                const matches = [...modalRoot.querySelectorAll('button[class*="Button_success"]')].filter(
                    (button) => button.offsetParent !== null
                );
                return matches.length === 1 ? matches[0] : null;
            };

            // true: unambiguously found and disabled (keep searching smaller). false: unambiguously
            // found and enabled (this quantity works). null: no reliable oracle - stop and leave as-is.
            const setAndCheck = async (value) => {
                reactInput_js.setReactInputValue(input, value, { focus: false });
                await nextFrame();
                const button = findBuyButton();
                return button ? button.disabled : null;
            };

            if ((await setAndCheck(candidate)) !== true) return;

            let low = 1;
            let high = candidate - 1;
            let best = null;
            while (low <= high) {
                const mid = Math.floor((low + high) / 2);
                const result = await setAndCheck(mid);
                if (result === null) break; // lost the oracle mid-search - stop rather than guess
                if (result) {
                    high = mid - 1;
                } else {
                    best = mid;
                    low = mid + 1;
                }
            }

            if (best !== null) {
                await setAndCheck(best);
            }
            // else: nothing affordable even at quantity 1 - leave the input as last probed and let
            // the game's own validation messaging explain why, same as if the user had typed it.
        }
    }

    const shopMaxBuyButton = new ShopMaxBuyButton();

    /**
     * Special-Currency Shop Data (TLA-041E)
     *
     * Pure data normalization over the game's official special-currency shops
     * (`shopItemDetailMap` for dungeon tokens, `taskShopItemDetailMap`, `labyrinthShopItemDetailMap`).
     * No valuation logic lives here (no Ask/EV/opportunity math) - just "what can be bought, with which
     * currency, at what cost/outputCount" - so both Profile Score's acquisition resolver and the
     * existing Token Tooltip feature can read the same shop facts without duplicating the map-scanning.
     */


    let cachedEntries = null;
    let cachedSource = null;

    /**
     * @param {Object} shopItem
     * @param {Object} cost
     * @param {Object} itemDetailMap
     * @returns {{itemHrid: string, currencyHrid: string, tokenCost: number, outputCount: number, isOpenable: boolean}}
     */
    function normalizeEntry(shopItem, cost, itemDetailMap) {
        return {
            itemHrid: shopItem.itemHrid,
            currencyHrid: cost.itemHrid,
            tokenCost: cost.count,
            outputCount: shopItem.outputCount || 1,
            isOpenable: !!itemDetailMap?.[shopItem.itemHrid]?.isOpenable,
        };
    }

    /**
     * @param {Object} gameData
     * @returns {Array<{itemHrid: string, currencyHrid: string, tokenCost: number, outputCount: number, isOpenable: boolean}>}
     */
    function computeEntries(gameData) {
        const itemDetailMap = gameData.itemDetailMap || {};
        const entries = [];

        for (const shopItem of Object.values(gameData.shopItemDetailMap || {})) {
            const cost = shopItem.costs?.[0];
            if (!cost || !cost.itemHrid || cost.itemHrid === '/items/coin' || !(cost.count > 0)) continue;
            entries.push(normalizeEntry(shopItem, cost, itemDetailMap));
        }

        for (const shop of [gameData.taskShopItemDetailMap, gameData.labyrinthShopItemDetailMap]) {
            for (const shopItem of Object.values(shop || {})) {
                const cost = shopItem.cost;
                if (!cost?.itemHrid || !(cost.count > 0)) continue;
                entries.push(normalizeEntry(shopItem, cost, itemDetailMap));
            }
        }

        return entries;
    }

    /**
     * All official special-currency shop outputs across dungeon/task/labyrinth shops, normalized to one
     * shape. Cached per game-data snapshot (invalidated automatically when `dataManager` hands out a new
     * client-data object, e.g. on character switch), since these are static shop facts, not market prices.
     * @returns {Array<{itemHrid: string, currencyHrid: string, tokenCost: number, outputCount: number, isOpenable: boolean}>}
     */
    function getAllSpecialCurrencyShopEntries() {
        const gameData = dataManager.getInitClientData();
        if (!gameData) return [];

        if (cachedSource === gameData) return cachedEntries;

        cachedEntries = computeEntries(gameData);
        cachedSource = gameData;
        return cachedEntries;
    }

    /**
     * Untradable Cape Value
     *
     * Capes (Chance, Gatherer, Artificer, Culinary, Sinister), the Chimerical Quiver, the Enchanted
     * Cloak and their refined versions cannot be traded, so they never have a market price. Anything that prices a cape (alchemy profit, the
     * enhancement path, net worth, chest EV) would otherwise drop it or treat it as free by accident.
     * This module owns the single decision of what an unrefined cape's base value is: nothing (the
     * default, matching how the enhancement path already behaved) or the price of a Mirror of
     * Protection, which functions as a copy of any equipment.
     *
     * Refined and enhanced values are built on top of this base by the callers (base value + refinement
     * cost + average enhancement cost); see features/enhancement/untradable-cape-value.js.
     */


    const CAPE_BASE_VALUE_SETTING = 'untradableCapeBaseValue';
    const CAPE_BASE_VALUE_ZERO = 'zero';
    const CAPE_BASE_VALUE_MIRROR = 'mirror';

    const MIRROR_OF_PROTECTION_HRID = '/items/mirror_of_protection';
    // The Chimerical Quiver and Enchanted Cloak are the ranged and magic equivalents of the capes
    const CAPE_HRID_PATTERN = /^\/items\/[a-z]+_(cape|quiver|cloak)(_refined)?$/;

    /**
     * @param {string} itemHrid
     * @returns {boolean} True for a cape that has no market because it cannot be traded
     */
    function isUntradableCape(itemHrid) {
        if (typeof itemHrid !== 'string' || !CAPE_HRID_PATTERN.test(itemHrid)) {
            return false;
        }
        return dataManager.getItemDetails(itemHrid)?.isTradable !== true;
    }

    /**
     * Value assumed for one unrefined, unenhanced cape.
     * @param {'buy'|'sell'} [side='buy'] - Price side used when the Mirror of Protection is the stand-in
     * @returns {number} 0, or the Mirror of Protection price when the setting is on "mirror"
     */
    function getCapeBaseValue(side = 'buy') {
        if (getCapeBaseValueMode() !== CAPE_BASE_VALUE_MIRROR) {
            return 0;
        }
        return marketData_js.getItemPrice(MIRROR_OF_PROTECTION_HRID, { context: 'profit', side }) || 0;
    }

    /**
     * Current setting value, for use in cache keys.
     * @returns {string}
     */
    function getCapeBaseValueMode() {
        return config.getSettingValue(CAPE_BASE_VALUE_SETTING, CAPE_BASE_VALUE_ZERO) === CAPE_BASE_VALUE_MIRROR
            ? CAPE_BASE_VALUE_MIRROR
            : CAPE_BASE_VALUE_ZERO;
    }

    /**
     * Shop Token Values logic
     * Per-token value of one special-currency shop entry, and which entry is best for its currency.
     */


    const PRICING_MODE_SETTING = 'profitCalc_pricingMode';
    const RESPECT_MODE_SETTING = 'expectedValue_respectPricingMode';

    /**
     * @param {string} itemHrid - An openable container
     * @returns {number} Expected value of opening it, 0 when unknown
     */
    function getContainerValue(itemHrid) {
        return (
            expectedValueCalculator.getCachedValue(itemHrid) ||
            expectedValueCalculator.calculateExpectedValue(itemHrid)?.expectedValue ||
            0
        );
    }

    /**
     * Value per currency unit of one shop entry: market price × outputCount ÷ tokenCost, on the same
     * price side as the profit settings. Untradable capes have no market price, so they use the cape
     * base value setting and are flagged `isAssumed`; those are display-only and never win "best".
     * @param {{itemHrid: string, tokenCost: number, outputCount: number}} entry
     * @returns {{perToken: number, isAssumed: boolean, assumedValue: number, isOutlier: boolean}|null}
     *   null when the item has no price, is not an untradable cape, and is not an openable container
     */
    function getShopRowValue(entry) {
        const outputCount = entry.outputCount || 1;

        if (isUntradableCape(entry.itemHrid)) {
            const assumedValue = getCapeBaseValue();
            return {
                perToken: assumedValue > 0 ? (assumedValue * outputCount) / entry.tokenCost : 0,
                isAssumed: true,
                assumedValue,
                isOutlier: false,
            };
        }

        const mode = tokenValuation_js.resolvePricingSide(PRICING_MODE_SETTING, RESPECT_MODE_SETTING);
        const priceInfo = marketData_js.getItemPriceOutlierInfo(entry.itemHrid, { mode });
        if (!(priceInfo.value > 0)) {
            // An openable with no market price (the task shop's chests) is worth what opening it yields
            const containerValue = entry.isOpenable ? getContainerValue(entry.itemHrid) : 0;
            if (!(containerValue > 0)) {
                return null;
            }
            return {
                perToken: (containerValue * outputCount) / entry.tokenCost,
                isAssumed: false,
                assumedValue: 0,
                isOutlier: false,
                isContainer: true,
            };
        }
        return {
            perToken: (priceInfo.value * outputCount) / entry.tokenCost,
            isAssumed: false,
            assumedValue: 0,
            isOutlier: Boolean(priceInfo.isOutlier),
        };
    }

    /**
     * Item HRID of the best-value entry (highest real per-token value) for every currency in the
     * given set. Computed over every entry of the currency, not just the tiles on screen.
     * @param {Set<string>|null} currencyHrids - Currencies to evaluate, or null for all
     * @param {Array} [entries] - All shop entries for this refresh
     * @param {Map} [rows] - Optional output map of ranked entries to row values for the same render
     * @returns {Map<string, string>} currencyHrid -> itemHrid of its best entry
     */
    function getBestEntryByCurrency(currencyHrids = null, entries = getAllSpecialCurrencyShopEntries(), rows) {
        const best = new Map();
        const bestValue = new Map();
        for (const entry of entries) {
            if (currencyHrids && !currencyHrids.has(entry.currencyHrid)) {
                continue;
            }
            const row = getShopRowValue(entry);
            rows?.set(entry, row);
            if (!row || row.isAssumed || !(row.perToken > 0)) {
                continue;
            }
            if (row.perToken > (bestValue.get(entry.currencyHrid) || 0)) {
                bestValue.set(entry.currencyHrid, row.perToken);
                best.set(entry.currencyHrid, entry.itemHrid);
            }
        }
        return best;
    }

    /**
     * Shop Token Values
     * Shows each special-currency shop entry's value per token (market price × outputCount ÷ token
     * cost) in the Dungeon shop, the Labyrinth shop and the Task shop, and marks the best-value entry per currency.
     * Untradable capes show the cape base value setting, flagged as assumed and never marked best.
     */


    const TASK_TOKEN_HRID = '/items/task_token';
    const VALUE_CLASS = 'mwi-shop-token-value';
    const OBSERVER_NAME = 'ShopTokenValues';
    const CATCHUP_DELAY_MS = 500;
    const REFRESH_DEBOUNCE_MS = 100;

    const DUNGEON_TILE_SELECTOR = '[class*="ShopPanel_shopItems"] [class*="ShopPanel_shopItem__"]';
    const LABYRINTH_TILE_SELECTOR = '[class*="LabyrinthPanel_buyableGrid"] [class*="LabyrinthPanel_item"]';
    const TASK_TILE_SELECTOR = '[class*="TasksPanel_buyableGrid"] [class*="TasksPanel_item"]';

    class ShopTokenValues {
        constructor() {
            this.unregisterHandlers = [];
            this.timer = null;
            this.isInitialized = false;
        }

        initialize() {
            if (!config.getSetting('shopTokenValues') || this.isInitialized) {
                return;
            }
            this.isInitialized = true;

            for (const className of ['ShopPanel_shopItems', 'LabyrinthPanel_buyableGrid', 'TasksPanel_buyableGrid']) {
                this.unregisterHandlers.push(
                    domObserver.onClass(`${OBSERVER_NAME}_${className}`, className, () => this.scheduleRefresh())
                );
            }
            this.scheduleRefresh(CATCHUP_DELAY_MS);
        }

        disable() {
            clearTimeout(this.timer);
            this.timer = null;
            this.unregisterHandlers.forEach((unregister) => unregister());
            this.unregisterHandlers = [];
            document.querySelectorAll(`.${VALUE_CLASS}`).forEach((el) => el.remove());
            this.isInitialized = false;
        }

        scheduleRefresh(delay = REFRESH_DEBOUNCE_MS) {
            clearTimeout(this.timer);
            this.timer = setTimeout(() => {
                this.timer = null;
                this.refreshAll();
            }, delay);
        }

        /**
         * @param {Element} tile
         * @returns {string|null} Item HRID from the tile's icon sprite
         */
        extractItemHrid(tile) {
            const use = tile.querySelector('use');
            const href = use?.getAttribute('href') || use?.getAttribute('xlink:href');
            const slug = href?.split('#')[1];
            return slug ? `/items/${slug}` : null;
        }

        /**
         * @param {Element} tile
         * @returns {number|null} Token cost shown on the tile (locale-independent digits)
         */
        extractCost(tile) {
            const text = tile.querySelector('[class*="ShopPanel_costs"]')?.textContent || '';
            const match = text.match(/\d[\d,.\s]*/);
            const value = match ? Number(match[0].replace(/[^\d]/g, '')) : NaN;
            return value > 0 ? value : null;
        }

        refreshAll() {
            // The initial catch-up also fires outside shops. Price only mounted shop types,
            // but include every entry for each of their currencies when picking the best one.
            const dungeonTiles = document.querySelectorAll(DUNGEON_TILE_SELECTOR);
            const labyrinthTiles = document.querySelectorAll(LABYRINTH_TILE_SELECTOR);
            const taskTiles = document.querySelectorAll(TASK_TILE_SELECTOR);
            if (!dungeonTiles.length && !labyrinthTiles.length && !taskTiles.length) return;

            const entries = getAllSpecialCurrencyShopEntries();
            if (entries.length === 0) {
                return;
            }
            const currencies = new Set(dungeonTiles.length ? tokenValuation_js.DUNGEON_TOKEN_HRIDS : []);
            if (labyrinthTiles.length) currencies.add(tokenValuation_js.LABYRINTH_TOKEN_HRID);
            if (taskTiles.length) currencies.add(TASK_TOKEN_HRID);
            const rows = new Map();
            const bestByCurrency = getBestEntryByCurrency(currencies, entries, rows);

            dungeonTiles.forEach((tile) => {
                const itemHrid = this.extractItemHrid(tile);
                const cost = this.extractCost(tile);
                // The cost must match a token entry, so coin-priced tiles (General tab) are ignored
                const entry = entries.find(
                    (e) => e.itemHrid === itemHrid && e.tokenCost === cost && tokenValuation_js.DUNGEON_TOKEN_HRIDS.has(e.currencyHrid)
                );
                this.renderTile(tile, entry, bestByCurrency, rows.get(entry));
            });

            // Task upgrades share the grid but have no matching entry.
            for (const [tiles, currency] of [
                [labyrinthTiles, tokenValuation_js.LABYRINTH_TOKEN_HRID],
                [taskTiles, TASK_TOKEN_HRID],
            ]) {
                for (const tile of tiles) {
                    const itemHrid = this.extractItemHrid(tile);
                    const entry = entries.find((e) => e.itemHrid === itemHrid && e.currencyHrid === currency);
                    this.renderTile(tile, entry, bestByCurrency, rows.get(entry));
                }
            }
        }

        renderTile(tile, entry, bestByCurrency, row = entry && getShopRowValue(entry)) {
            const existing = tile.querySelector(`.${VALUE_CLASS}`);
            if (!row) {
                existing?.remove();
                return;
            }

            const element = existing || document.createElement('div');
            if (!existing) {
                element.className = VALUE_CLASS;
                element.style.cssText = 'font-size: 0.7rem; text-align: center; margin-top: 2px; line-height: 1.3;';
                tile.appendChild(element);
            }

            const isBest = !row.isAssumed && bestByCurrency.get(entry.currencyHrid) === entry.itemHrid;
            const value = row.perToken > 0 ? formatters_js.formatKMB(row.perToken) : '—';
            const suffix = (row.isOutlier ? ' ⚠' : '') + (row.isAssumed ? '*' : '');
            element.textContent = `${isBest ? '★ ' : ''}${i18n.t('shopTokenValue.perToken', { value })}${suffix}`;
            element.style.color = isBest ? '#4ade80' : '#aaa';
            element.style.fontWeight = isBest ? '600' : '400';
            element.title = row.isAssumed
                ? i18n.t('shopTokenValue.assumedTooltip', { value: formatters_js.formatKMB(row.assumedValue) })
                : row.isContainer
                  ? i18n.t('shopTokenValue.containerTooltip') + (isBest ? `\n${i18n.t('shopTokenValue.bestTooltip')}` : '')
                  : isBest
                    ? i18n.t('shopTokenValue.bestTooltip')
                    : '';
        }
    }

    const shopTokenValues = new ShopTokenValues();

    var shopTokenValues$1 = {
        name: 'Shop Token Values',
        initialize: () => shopTokenValues.initialize(),
        cleanup: () => shopTokenValues.disable(),
    };

    /**
     * Talismans, as a sim player carries them.
     *
     * The game sends a character's talismans in init_character_data (characterTalismans, a worn one has a
     * slotIndex above 0) and a profile's worn ones in profile.slottedTalismans. A sim player keeps the worn
     * ones as [{ slotIndex, modifiers: [{ hrid, grade }] }], in slot order. Only the Metz kernel reads them.
     *
     * Pure: no DOM, no network, no module state.
     */

    const MODIFIER_HRID = /^\/talisman_modifiers\/[a-z0-9_]+$/;

    /**
     * @param {Array<Object>} talismans - Talismans as the game sends them
     * @param {Object} [options]
     * @param {boolean} [options.wornOnly] - Keep only talismans with a slotIndex above 0
     * @returns {Array<{slotIndex: number, modifiers: Array<{hrid: string, grade: number}>}>}
     */
    function toSimTalismans(talismans, options = {}) {
        const out = [];
        for (const talisman of Array.isArray(talismans) ? talismans : []) {
            if (!talisman || typeof talisman !== 'object') continue;
            const slotIndex = Math.floor(Number(talisman.slotIndex) || 0);
            if (options.wornOnly && !(slotIndex > 0)) continue;
            const modifiers = [];
            for (const modifier of Array.isArray(talisman.modifiers) ? talisman.modifiers : []) {
                const hrid = String(modifier?.hrid || modifier?.modifierHrid || '');
                const grade = Math.floor(Number(modifier?.grade) || 0);
                if (MODIFIER_HRID.test(hrid) && grade >= 1) modifiers.push({ hrid, grade });
            }
            if (modifiers.length > 0) out.push({ slotIndex, modifiers });
        }
        return out.sort((a, b) => a.slotIndex - b.slotIndex);
    }

    /**
     * The talismans a saved loadout holds. The game keeps them as talismanIdMap (belt slot -> talisman id,
     * 0 for an empty slot) and the talismans themselves in the character's own list.
     * @param {Object} talismanIdMap - { [slotIndex]: talismanId }
     * @param {Array<Object>} characterTalismans - The character's talismans as the game sends them
     * @returns {Array<{slotIndex: number, modifiers: Array<{hrid: string, grade: number}>}>}
     */
    function talismansForIdMap(talismanIdMap, characterTalismans) {
        if (!talismanIdMap || typeof talismanIdMap !== 'object') return [];
        const byId = new Map();
        for (const talisman of Array.isArray(characterTalismans) ? characterTalismans : []) {
            if (talisman?.id !== undefined && talisman?.id !== null) byId.set(String(talisman.id), talisman);
        }
        const slotted = [];
        for (const [slot, id] of Object.entries(talismanIdMap)) {
            const talisman = id ? byId.get(String(id)) : null;
            if (talisman) slotted.push({ ...talisman, slotIndex: Number(slot) });
        }
        return toSimTalismans(slotted, { wornOnly: true });
    }

    /**
     * Action context resolver
     *
     * Returns the equipment and active drinks to use when predicting an action's
     * outcome (XP, time, profit, materials). When automatic saved-loadout use is
     * enabled and a saved loadout matches the action type, the canonical Core
     * loadout state is resolved against current ownership at read time.
     *
     * Resolution priority (handled inside loadoutState.findCalculationSelectionForActionType):
     *   1. Skill-specific default loadout
     *   2. All-skills default loadout
     *   3. Skill-specific non-default
     *   4. All-skills non-default
     *   5. Fall back to currently-equipped gear / current drinks
     *
     * Intentional empty state is preserved: a matching skill-specific saved loadout with no
     * equipment or no drinks resolves to an empty Map/array rather than falling through to the
     * character's currently equipped setup. An All Skills loadout (actionTypeHrid === '') is the one
     * exception for drinks: the game never lets that loadout type carry drink slots at all, so its
     * always-blank drinks are a structural void, not a player choice, and fall back to the
     * character's current drinks for that action type instead.
     *
     * resolveCurrentActionContext() is the separate live-state counterpart: it always ignores
     * saved-loadout prediction and returns the character's actual current setup, for surfaces (like
     * the Current Action Bar) that describe what is actually running now rather than a prediction.
     */


    /** @returns {Array} The talismans the character is wearing now */
    function getWornTalismans() {
        return toSimTalismans(dataManager.characterData?.characterTalismans, { wornOnly: true });
    }

    function selectLoadout(actionTypeHrid) {
        return config.getSetting('loadoutSnapshot')
            ? loadoutState.findCalculationSelectionForActionType(actionTypeHrid)
            : { status: 'disabled', snapshot: null };
    }

    function talismansForSnapshot(snapshot) {
        return snapshot
            ? talismansForIdMap(snapshot.talismanIdMap, dataManager.characterData?.characterTalismans)
            : getWornTalismans();
    }

    function getCurrentDrinks(actionTypeHrid) {
        const rawDrinks = dataManager.getActionDrinkSlots(actionTypeHrid);
        const inventory = dataManager.getInventory();
        return (rawDrinks || []).filter(
            (drink) => drink?.itemHrid && inventory?.some((item) => item.itemHrid === drink.itemHrid && item.count !== 0)
        );
    }

    /**
     * Resolve the character's proven current live setup, ignoring saved-loadout prediction settings.
     * Equipment and drinks are returned as one atomic context so callers cannot accidentally mix
     * current equipment with saved-loadout consumables (or vice versa). Used by live-state surfaces
     * (e.g. the Current Action Bar) that describe the action actually running now, as opposed to
     * predictive action cards/future queue entries which use resolveActionContext().
     * @param {string} actionTypeHrid - e.g. "/action_types/cooking"
     * @returns {{equipment: Map, drinks: Array, talismans: Array, source: string, loadoutSelection: null}}
     */
    function resolveCurrentActionContext(actionTypeHrid) {
        const drinks = getCurrentDrinks(actionTypeHrid);
        return {
            equipment: dataManager.getEquipment(),
            drinks,
            talismans: getWornTalismans(),
            source: 'current',
            loadoutSelection: null,
        };
    }

    /**
     * @param {string} actionTypeHrid - e.g. "/action_types/cooking"
     * @returns {{equipment: Map, drinks: Array, talismans: Array, source: string, loadoutSelection: Object|null}}
     */
    function resolveActionContext(actionTypeHrid) {
        const selection = selectLoadout(actionTypeHrid);
        const snapshot = selection.status === 'usable' ? selection.snapshot : null;

        // A matching-but-unavailable saved loadout is not equivalent to "no loadout" semantically.
        // We fail closed to the character's proven current setup rather than inventing how the MWI
        // server would execute missing loadout items. The returned selection metadata lets UIs make
        // that fallback visible instead of silently claiming the saved loadout was used.
        let drinks;
        if (snapshot && snapshot.drinksApplicable) {
            // Core already resolved saved consumables against live inventory and blanked unavailable
            // slots. Do not rescan the full inventory again on every action calculation.
            drinks = (snapshot.drinks || []).filter((entry) => entry.itemHrid);
        } else {
            drinks = getCurrentDrinks(actionTypeHrid);
        }

        return {
            equipment: snapshot
                ? new Map((snapshot.equipment || []).map((entry) => [entry.itemLocationHrid, entry]))
                : dataManager.getEquipment(),
            drinks,
            talismans: talismansForSnapshot(snapshot),
            source: snapshot ? 'saved-loadout' : 'current',
            loadoutSelection: selection,
        };
    }

    /**
     * Drink Calculator Utility
     * Calculates remaining drink time and queue coverage for non-combat skill panels.
     *
     * Total remaining time per drink =
     *   currentActivationNs (from slot.duration) +
     *   inventoryCount × buffDurationNs / (1 + concentration)
     *
     * Drink concentration makes each drink's effect stronger and its duration shorter, so a tea lasts
     * fewer seconds, not more (300 s base becomes 268 s at +12%). That is also how the combat engine
     * applies it.
     *
     * slot.duration is the remaining nanoseconds on the current activation as reported
     * by the server at last action completion. It is frozen while the skill is inactive
     * and refreshes each action cycle while active — accurate enough for hour-scale estimates.
     */


    const FALLBACK_BUFF_DURATION_NS = 300_000_000_000; // 5 min in nanoseconds

    /**
     * Calculate remaining drink time (in seconds) for each slotted drink of an action type.
     * Deduplicates slots if the same drink is slotted more than once.
     *
     * @param {string} actionTypeHrid - e.g. "/action_types/woodcutting"
     * @returns {Array<{itemHrid: string, name: string, totalSeconds: number}>}
     */
    function calculateDrinkRemainingSeconds(actionTypeHrid) {
        const gameData = dataManager.getInitClientData();
        if (!gameData) return [];

        const slots = dataManager.getActionDrinkSlots(actionTypeHrid);
        if (!slots?.length) return [];

        const inventory = dataManager.getInventory();
        const { equipment } = resolveActionContext(actionTypeHrid);
        const itemDetailMap = gameData.itemDetailMap || {};
        const concentration = teaParser_js.getDrinkConcentration(equipment, itemDetailMap);

        const results = [];
        const seen = new Set();

        for (const slot of slots) {
            if (!slot?.itemHrid) continue;
            if (seen.has(slot.itemHrid)) continue;
            seen.add(slot.itemHrid);

            const itemDetails = itemDetailMap[slot.itemHrid];
            if (!itemDetails) continue;

            const buffDurationNs = itemDetails.consumableDetail?.buffs?.[0]?.duration ?? FALLBACK_BUFF_DURATION_NS;
            // Concentration shortens how long one drink lasts
            const effectiveDurationNs = buffDurationNs / (1 + concentration);

            const inventoryCount = inventory
                .filter((i) => i.itemHrid === slot.itemHrid)
                .reduce((sum, i) => sum + (i.count || 0), 0);

            const currentActivationNs = slot.isActive ? slot.duration || 0 : 0;
            const totalNs = currentActivationNs + inventoryCount * effectiveDurationNs;

            results.push({
                itemHrid: slot.itemHrid,
                name: itemDetails.name,
                totalSeconds: totalNs / 1e9,
            });
        }

        return results;
    }

    /**
     * Skilling talisman effects.
     *
     * A Talisman Belt opens slots for talismans, and a Skilling talisman's modifiers change what a
     * skilling action yields. The action context carries the talismans (worn, or those of the saved
     * loadout); this turns them into the chances the calculators use. Skilling modifiers are unique, so
     * the same one on two talismans does not add up (only the highest grade counts), and the belt's
     * Talisman Power raises each by that percentage.
     */


    const MODIFIER_PREFIX = '/talisman_modifiers/';

    // Action types each modifier acts on. null means every skilling action.
    const EFFECT_ACTION_TYPES = {
        epiphany: null,
        abundance: ['/action_types/milking', '/action_types/foraging', '/action_types/woodcutting'],
        prosperity: ['/action_types/cheesesmithing', '/action_types/crafting', '/action_types/tailoring'],
        invigoration: ['/action_types/cooking', '/action_types/brewing'],
        conservation: ['/action_types/alchemy', '/action_types/enhancing'],
    };

    const NON_SKILLING_TYPES = ['/action_types/combat', '/action_types/labyrinth', '/action_types/special'];

    function appliesTo(name, actionTypeHrid) {
        if (!Object.hasOwn(EFFECT_ACTION_TYPES, name)) return false;
        const types = EFFECT_ACTION_TYPES[name];
        return !types || types.includes(actionTypeHrid);
    }

    /**
     * @param {string} actionTypeHrid - e.g. "/action_types/foraging"
     * @param {{equipment?: Map, talismans?: Array}|null} context - Action context
     * @param {Object} [itemDetailMap] - Item details from game data
     * @returns {{epiphany: number, abundance: number, prosperity: number, invigoration: number, conservation: number}}
     *   Each a chance from 0 to 1; 0 when the effect does not apply to this action type
     */
    function getSkillingTalismanEffects(actionTypeHrid, context, itemDetailMap) {
        const effects = { epiphany: 0, abundance: 0, prosperity: 0, invigoration: 0, conservation: 0 };
        const talismans = context?.talismans;
        if (!talismans?.length || !actionTypeHrid || NON_SKILLING_TYPES.includes(actionTypeHrid)) return effects;

        const gameData = dataManager.getInitClientData?.();
        const items = itemDetailMap ?? gameData?.itemDetailMap;
        const modifierDetails = gameData?.talismanModifierDetailMap;
        const belt = context.equipment?.get('/item_locations/belt');
        const beltDetails = items?.[belt?.itemHrid];
        const beltStats = beltDetails?.equipmentDetail?.combatStats;
        const slotCount = beltStats?.talismanSlots || 0;
        if (!slotCount) return effects;
        const power = (beltStats.talismanPower || 0) * enhancementMultipliers_js.getEnhancementMultiplier(beltDetails, belt.enhancementLevel || 0);

        for (const talisman of talismans) {
            if (talisman.slotIndex > slotCount) continue;
            for (const modifier of talisman.modifiers) {
                const name = modifier.hrid.slice(MODIFIER_PREFIX.length);
                if (!appliesTo(name, actionTypeHrid)) continue;
                const value = modifierDetails?.[modifier.hrid]?.gradeValues?.[modifier.grade - 1] || 0;
                effects[name] = Math.max(effects[name], value);
            }
        }

        for (const name of Object.keys(effects)) {
            effects[name] = Math.min(1, effects[name] * (1 + power));
        }
        return effects;
    }

    /**
     * The concentration drink effects are scaled by. Invigoration doubles drink effects on some actions
     * without consuming more drinks, so use this for what drinks do and getDrinkConcentration for how
     * many are drunk.
     * @param {string} actionTypeHrid
     * @param {{equipment?: Map, talismans?: Array}|null} context
     * @param {Object} itemDetailMap
     * @returns {number} Effective concentration as a decimal
     */
    function getDrinkEffectConcentration(actionTypeHrid, context, itemDetailMap) {
        const concentration = teaParser_js.getDrinkConcentration(context?.equipment, itemDetailMap);
        const { invigoration } = getSkillingTalismanEffects(actionTypeHrid, context, itemDetailMap);
        return (1 + concentration) * (1 + invigoration) - 1;
    }

    /**
     * Native Timestamp Normalization (TLA-025C)
     * Character Activity's native date-like fields (`character.lastOfflineTime`,
     * `characterInfo.mooPassExpireTime`) are not guaranteed to already be epoch-ms numbers - the
     * official MWI client explicitly wraps them in `new Date(...)` before any arithmetic/comparison.
     * This is the one narrow, pure, fail-closed boundary Character Activity normalizes them through
     * before any stale comparison, offline-cap arithmetic, or MooPass-window comparison.
     */

    /**
     * Normalize a native date-like value to a finite epoch-ms number, or null if it cannot be
     * trusted. Never relies on implicit numeric/string coercion.
     * @param {number|string|Date|null|undefined} value
     * @returns {number|null}
     */
    function normalizeNativeTimestamp(value) {
        if (value == null) return null;

        if (typeof value === 'number') {
            return Number.isFinite(value) ? value : null;
        }

        if (value instanceof Date) {
            const ms = value.getTime();
            return Number.isFinite(ms) ? ms : null;
        }

        if (typeof value === 'string') {
            if (value.trim() === '') return null;
            const ms = new Date(value).getTime();
            return Number.isFinite(ms) ? ms : null;
        }

        return null;
    }

    /**
     * Character Activity Projection Engine
     * Pure functions that project a character's current action + queue forward in time to find the
     * earliest trustworthy point at which useful progress stops. Reuses Action Time Display's
     * existing per-action duration/material-limit math rather than a second duration engine.
     */


    const UNCERTAIN_REASON_BY_TYPE = {
        '/action_types/labyrinth': 'labyrinth',
        '/action_types/enhancing': 'enhancing',
        '/action_types/special': 'special',
    };

    // Combat has no dedicated action type of its own - identified by hrid. Regular-zone combat never ends
    // on its own (a death revives and resumes), so it is a true-infinite tail; a dungeon can end or
    // restart on a party wipe, so it stays uncertain.
    function isInfiniteCombat(actionObj, actionDetails) {
        return Boolean(actionObj.actionHrid?.includes('/combat/')) && actionDetails?.combatZoneInfo?.isDungeon !== true;
    }

    // Combat has no dedicated action type of its own - identified by hrid, checked before the map.
    function classifyUncertainty(actionObj, actionDetails) {
        if (actionObj.actionHrid?.includes('/combat/')) return 'combat';
        return UNCERTAIN_REASON_BY_TYPE[actionDetails?.type] || null;
    }

    /**
     * Consumed/deterministically-produced/stochastically-produced item hrids for one segment. Alchemy's
     * primary/secondary item selection and dynamic coin cost are tracked as consumed identities (for
     * fail-closed dependency purposes) without attempting to reproduce Alchemy's own bulk/catalyst/success
     * math here - see projectOrdinaryDeterministicInventory, which declines to project Alchemy at all.
     */
    function getSegmentInventoryFootprint(actionDetails, actionObj) {
        const consumed = new Set();
        const deterministicProduced = new Set();
        const stochasticProduced = new Set();
        if (!actionDetails) return { consumed, deterministicProduced, stochasticProduced };

        for (const input of actionDetails.inputItems || []) {
            if (input.itemHrid) consumed.add(input.itemHrid);
        }
        if (actionDetails.upgradeItemHrid) consumed.add(actionDetails.upgradeItemHrid);
        if (actionDetails.coinCost > 0) consumed.add('/items/coin');

        if (actionDetails.type === '/action_types/alchemy') {
            if (actionObj.primaryItemHash) {
                const { itemHrid } = actionTimeDisplay.parseItemHash(actionObj.primaryItemHash);
                if (itemHrid) consumed.add(itemHrid);
            }
            if (actionObj.secondaryItemHash) {
                const { itemHrid } = actionTimeDisplay.parseItemHash(actionObj.secondaryItemHash);
                if (itemHrid) consumed.add(itemHrid);
            }
            consumed.add('/items/coin');
        }

        for (const output of actionDetails.outputItems || []) {
            if (output.itemHrid) deterministicProduced.add(output.itemHrid);
        }
        for (const drop of actionDetails.dropTable || []) {
            if (drop.itemHrid) stochasticProduced.add(drop.itemHrid);
        }
        return { consumed, deterministicProduced, stochasticProduced };
    }

    /** Maps a resolved timing limiter back to the item hrid it actually binds, or null. */
    function getLimitHrid(limitType) {
        if (limitType === 'gold') return '/items/coin';
        if (limitType?.startsWith('material:')) return limitType.slice('material:'.length);
        if (limitType?.startsWith('upgrade:')) return limitType.slice('upgrade:'.length);
        return null;
    }

    function cloneInventoryLookup(inventoryLookup) {
        return {
            byHrid: { ...(inventoryLookup?.byHrid || {}) },
            byEnhancedKey: { ...(inventoryLookup?.byEnhancedKey || {}) },
        };
    }

    /**
     * Applies a deterministic delta to a projected inventory lookup, keeping byHrid and byEnhancedKey (at
     * enhancement level 0 - ordinary recipe inputs/outputs/upgrade items are always base items) in sync.
     * calculateMaterialLimit()'s Alchemy branch reads byEnhancedKey, not byHrid, so leaving it stale would
     * let a later Alchemy segment compute a wrong-but-trustworthy result against inconsistent balances.
     */
    function adjustProjectedItem(lookup, itemHrid, delta) {
        if (!itemHrid || !Number.isFinite(delta) || delta === 0) return;

        lookup.byHrid[itemHrid] = Math.max(0, (lookup.byHrid[itemHrid] || 0) + delta);

        const enhancedKey = `${itemHrid}::0`;
        lookup.byEnhancedKey[enhancedKey] = Math.max(0, (lookup.byEnhancedKey[enhancedKey] || 0) + delta);
    }

    /**
     * Projects the deterministic inventory delta of one ordinary recipe/gathering segment. Declines
     * (supported: false) for Alchemy (dynamic bulk/catalyst/success-rate coin math not replicated here) and
     * Enhancing (stochastic; already routed to its own uncertainty reason earlier in the loop for a live
     * queue - kept here only as a defensive guard). Uses timing.count (completed queued actions), never
     * baseActionsNeeded (time-consuming actions after efficiency) - materials are consumed per queued
     * action, matching Action Time Display's own resource-limiter semantics.
     */
    function projectOrdinaryDeterministicInventory(actionDetails, timing, inventoryLookup, actionContext) {
        return projectInventory(actionDetails, timing, inventoryLookup, actionContext);
    }

    // Only computeLiveProjection can pass its own private working copy. Public callers (including
    // Item Consumption) must always receive an independent lookup for a supported projection.
    function projectInventory(actionDetails, timing, inventoryLookup, actionContext, ownsLookup) {
        if (!Number.isFinite(timing?.count) || timing.count < 0) {
            return { supported: false, inventoryLookup };
        }
        if (actionDetails.type === '/action_types/alchemy' || actionDetails.type === '/action_types/enhancing') {
            return { supported: false, inventoryLookup };
        }

        const next = cloneInventoryLookup(inventoryLookup);
        const context = actionContext ?? resolveActionContext(actionDetails.type);
        const itemDetailMap = dataManager.getInitClientData()?.itemDetailMap || {};
        const drinkConcentration = getDrinkEffectConcentration(actionDetails.type, context, itemDetailMap);
        const artisanBonus = teaParser_js.parseArtisanBonus(context.drinks, itemDetailMap, drinkConcentration);
        const count = timing.count;

        for (const input of actionDetails.inputItems || []) {
            const perAction = input.count * (1 - artisanBonus);
            adjustProjectedItem(next, input.itemHrid, -(perAction * count));
        }
        if (actionDetails.upgradeItemHrid) {
            adjustProjectedItem(next, actionDetails.upgradeItemHrid, -count);
        }
        if (actionDetails.coinCost > 0) {
            adjustProjectedItem(next, '/items/coin', -(actionDetails.coinCost * count));
        }
        for (const output of actionDetails.outputItems || []) {
            adjustProjectedItem(next, output.itemHrid, output.count * count);
        }

        return { supported: true, inventoryLookup: next };
    }

    /**
     * Native queued actions use `characterLoadoutID` (capital ID) - Toolasha's DataManager preserves
     * the raw server object rather than renaming it. `0`/null/missing means no explicit native
     * loadout (the native queue/header UI itself only renders a loadout marker when truthy). A
     * malformed non-zero value fails closed rather than silently falling through to a predictive
     * default.
     * @param {Object} actionObj
     * @returns {{hasExplicitLoadout: boolean, loadoutId: number|null, malformed: boolean}}
     */
    function getNativeQueuedLoadoutIdentity(actionObj) {
        const raw = actionObj?.characterLoadoutID;

        if (raw === undefined || raw === null || raw === 0 || raw === '0') {
            return { hasExplicitLoadout: false, loadoutId: null, malformed: false };
        }

        const loadoutId = Number(raw);
        if (!Number.isSafeInteger(loadoutId) || loadoutId <= 0) {
            return { hasExplicitLoadout: true, loadoutId: null, malformed: true };
        }

        return { hasExplicitLoadout: true, loadoutId, malformed: false };
    }

    /**
     * Resolve the equipment/drinks context for a queued (i>0) segment tagged with an explicit native
     * `characterLoadoutID`: use exactly that loadout, or fail closed (return `unresolvable: true`) if
     * it's missing/deleted/has unavailable equipment - never substitute an unrelated Toolasha
     * predictive default for a loadout the player explicitly configured for this queued action.
     * Drinks follow the same atomic-context rule as the predictive resolver
     * (resolveActionContext in action-context.js): an action-specific loadout's own resolved saved
     * drinks apply (`drinksApplicable === true`), but an All Skills loadout structurally never carries
     * real drink slots, so its always-blank drinks array is a void, not a player choice - use the
     * action's current drinks instead, preserving current-main semantics.
     * @param {number} loadoutId
     * @param {string} actionTypeHrid
     * @returns {{context: Object, unresolvable: false}|{context: null, unresolvable: true}}
     */
    function resolveExplicitQueuedLoadoutContext(loadoutId, actionTypeHrid) {
        const snapshot = loadoutState.getUsableSnapshotById(loadoutId);
        if (!snapshot) return { context: null, unresolvable: true };

        const drinks = snapshot.drinksApplicable
            ? (snapshot.drinks || []).filter((entry) => entry.itemHrid)
            : resolveCurrentActionContext(actionTypeHrid).drinks;

        return {
            context: {
                equipment: new Map((snapshot.equipment || []).map((entry) => [entry.itemLocationHrid, entry])),
                drinks,
            },
            unresolvable: false,
        };
    }

    /**
     * Shared front/queued action-context resolution used by both the exact projection loop and the
     * TLA-025A continuity lookahead, so the two can never drift on characterLoadoutID semantics: front
     * action -> live resolveCurrentActionContext; queued explicit native characterLoadoutID -> exact
     * saved snapshot or fail closed; queued action with no explicit loadout -> predictive default
     * (`context: undefined`, the same signal the underlying resource-limiter math already expects).
     * @param {Object} actionObj
     * @param {Object} actionDetails
     * @param {number} queuedIndex
     * @returns {{context: Object|undefined, unresolvable: false}|{context: null, unresolvable: true}}
     */
    function resolveProjectionActionContext(actionObj, actionDetails, queuedIndex) {
        if (queuedIndex === 0) {
            return { context: resolveCurrentActionContext(actionDetails.type), unresolvable: false };
        }

        const nativeLoadout = getNativeQueuedLoadoutIdentity(actionObj);
        if (nativeLoadout.malformed) {
            return { context: null, unresolvable: true };
        }
        if (nativeLoadout.hasExplicitLoadout) {
            return resolveExplicitQueuedLoadoutContext(nativeLoadout.loadoutId, actionDetails.type);
        }

        return { context: undefined, unresolvable: false };
    }

    /**
     * Character Activity may publish an ETA only from a structurally valid timing result. Genuine
     * zero-work/zero-resource boundaries are valid; `Infinity` is valid only when the helper
     * explicitly proved a truly-unbounded action. Everything else non-finite, negative, or
     * contradictory (e.g. a finite queued row with real work remaining but no limiter explaining a
     * zero count) fails closed rather than reaching the persisted timeline.
     * @param {Object|null|undefined} timing
     * @param {Object} actionObj
     * @returns {boolean}
     */
    function isTrustworthyTimingResult(timing, actionObj) {
        if (!timing || timing.timingUnavailable) return false;

        const { count, baseActionsNeeded, materialLimit } = timing;
        if (!Number.isFinite(count) || count < 0) return false;
        if (!Number.isFinite(baseActionsNeeded) || baseActionsNeeded < 0) {
            return false;
        }
        if (materialLimit !== null && materialLimit !== undefined) {
            if (!Number.isFinite(materialLimit) || materialLimit < 0) return false;
        }

        if (timing.isTrulyInfinite) return timing.totalTime === Infinity;

        const { totalTime, actionTimeSeconds } = timing;
        if (!Number.isFinite(totalTime) || totalTime < 0) return false;
        if (!Number.isFinite(actionTimeSeconds) || actionTimeSeconds < 0) {
            return false;
        }

        if (actionObj?.hasMaxCount) {
            const { maxCount, currentCount } = actionObj;
            if (!Number.isFinite(maxCount)) return false;
            if (!Number.isFinite(currentCount)) return false;
            const remaining = maxCount - currentCount;
            if (remaining < 0 || count > remaining) return false;
            if (remaining > 0 && count === 0 && !timing.limitType) return false;
        } else if (count === 0 && !timing.limitType) {
            // A non-finite native action that isn't truly infinite must have a concrete limiter.
            return false;
        }

        return true;
    }

    /**
     * Resolve a persisted projection for display now, overlaying the offline-progress cap against a
     * freshly-read `lastOfflineTime` (never a value baked in at observation time). Fails closed to
     * 'unknown' rather than asserting a deadline across an unresolved MooPass-expiry boundary, and
     * still finds a trustworthy deterministic prefix (segments before the first uncertain one) even
     * when the whole chain is 'unknown' - an early uncertain segment must not hide an earlier,
     * perfectly knowable offline-cap deadline.
     *
     * TLA-025A: `attentionMode`/`offlineLimitState` are additive and answer a different question than
     * `terminalCause` - whether the character is guaranteed to stay busy up to a proven true-infinite
     * segment even though the exact queue duration itself stays 'unknown'/fail-closed. They are only
     * ever populated from `stored.projection.attention`, which `computeLiveProjection` sets solely from
     * either its own exact `isTrulyInfinite` segment or the conservative continuity lookahead - never
     * derived here from a weaker terminalCause.
     */
    function resolveDisplayProjection(stored, rawFreshLastOfflineTime) {
        const { segments, terminalCause, terminalAt, attention = null } = stored.projection;
        const attentionMode = attention?.mode || null;

        if (terminalCause === 'idle') {
            return { segments, terminalCause, terminalAt };
        }

        // TLA-025C: this is a pure public/tested boundary and must stay defensive even though the
        // renderer already normalizes lastOfflineTime before calling in - never assume a native
        // date-like value is already an epoch-ms number here either.
        const freshLastOfflineTime = normalizeNativeTimestamp(rawFreshLastOfflineTime);
        const offlineHourCap = stored.offline?.hourCap;
        const rawMooPassExpireTime = stored.offline?.mooPassExpireTime;
        const mooPassExpireTime = normalizeNativeTimestamp(rawMooPassExpireTime);
        // A non-null raw MooPass expiry that fails to normalize is evidence a MooPass window may
        // exist/have existed - unlike a genuine null (no MooPass), it must never collapse into "no
        // MooPass" (a false-known deadline). Fail closed into the same protected TLA-025B ambiguity.
        const mooPassMalformed = rawMooPassExpireTime != null && mooPassExpireTime === null;
        const hasTrustworthyCap = offlineHourCap > 0 && freshLastOfflineTime != null;
        const offlineLimitAt = hasTrustworthyCap ? freshLastOfflineTime + offlineHourCap * 3600 * 1000 : null;
        // TLA-025B: MooPass must have been active when this offline interval started (strictly after
        // freshLastOfflineTime) and expire before the projected cap - a historical/past expiry at or
        // before freshLastOfflineTime was already inactive before this offline period began and cannot
        // make its deadline ambiguous.
        const mooPassAmbiguous =
            hasTrustworthyCap &&
            (mooPassMalformed ||
                (mooPassExpireTime != null &&
                    mooPassExpireTime > freshLastOfflineTime &&
                    mooPassExpireTime < offlineLimitAt));

        if (terminalCause === 'infinite' || (terminalCause === 'unknown' && attentionMode)) {
            if (!hasTrustworthyCap || mooPassAmbiguous) {
                return {
                    segments,
                    terminalCause: 'unknown',
                    terminalAt: null,
                    attentionMode,
                    offlineLimitState: hasTrustworthyCap ? 'uncertain' : 'unavailable',
                };
            }
            return {
                segments,
                terminalCause: 'offline',
                terminalAt: offlineLimitAt,
                attentionMode,
                offlineLimitState: attentionMode ? 'known' : undefined,
            };
        }

        if (terminalCause === 'unknown') {
            const trustworthySegments = segments.filter((s) => s.certainty === 'trustworthy');
            if (trustworthySegments.length === 0 || !hasTrustworthyCap || mooPassAmbiguous) {
                return { segments, terminalCause, terminalAt };
            }
            const prefixEndAt = trustworthySegments[trustworthySegments.length - 1].endAt;
            if (prefixEndAt != null && offlineLimitAt < prefixEndAt) {
                return { segments, terminalCause: 'offline', terminalAt: offlineLimitAt };
            }
            return { segments, terminalCause, terminalAt };
        }

        if (!hasTrustworthyCap) return { segments, terminalCause, terminalAt };
        if (mooPassAmbiguous) {
            if (terminalAt != null && terminalAt > mooPassExpireTime) {
                return { segments, terminalCause: 'unknown', terminalAt: null };
            }
            return { segments, terminalCause, terminalAt };
        }

        if (terminalAt === null || offlineLimitAt < terminalAt) {
            return {
                segments,
                terminalCause: 'offline',
                terminalAt: offlineLimitAt,
                attentionMode,
                offlineLimitState: attentionMode ? 'known' : undefined,
            };
        }

        return { segments, terminalCause, terminalAt };
    }

    /**
     * Dungeon Key Runway
     *
     * Estimates how long the player's entry keys will last at their recent clear pace. A key is only
     * spent when a run is cleared (the chest is the cost), so failed and canceled attempts are not
     * counted and only successful clears feed the average.
     */

    /** Number of most recent clears averaged for the estimate. */
    const KEY_RUNWAY_WINDOW = 20;

    /** Fewest clears needed before an estimate is shown. */
    const KEY_RUNWAY_MIN_SAMPLES = 3;

    /**
     * The saved runs that count towards a dungeon's key pace: cleared runs of this dungeon by this
     * team, leaving out any run whose timing a hibernation may have thrown off.
     * @param {Array<Object>} allRuns - Saved run history
     * @param {string} dungeonName
     * @param {string} teamKey - Sorted, comma-separated player names
     * @returns {Array<Object>}
     */
    function selectKeyClears(allRuns, dungeonName, teamKey) {
        return allRuns.filter(
            (run) =>
                run.dungeonName === dungeonName &&
                run.teamKey === teamKey &&
                (!run.result || run.result === 'success') &&
                (!run.hibernationDetected || run.validated)
        );
    }

    /**
     * @param {Array<{timestamp: string|number, duration?: number, totalTime?: number}>} clears -
     *   Successful runs for one dungeon/team (durations in milliseconds), in any order
     * @param {number} keys - Entry keys currently held
     * @returns {{seconds: number, sampleSize: number}|null} Estimated seconds until the keys run
     *   out, or null when there are no keys or too few clears to estimate
     */
    function estimateKeyRunway(clears, keys) {
        if (!(keys > 0)) return null;

        const durations = [...clears]
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
            .slice(0, KEY_RUNWAY_WINDOW)
            .map((run) => run.duration || run.totalTime || 0)
            .filter((duration) => duration > 0);

        if (durations.length < KEY_RUNWAY_MIN_SAMPLES) return null;

        const averageMs = durations.reduce((sum, duration) => sum + duration, 0) / durations.length;
        return { seconds: (averageMs / 1000) * keys, sampleSize: durations.length };
    }

    /**
     * Alchemy Costs
     * Per-run coin cost and catalyst use of the alchemy actions. Shared by the material-limit math and
     * the item tooltip consumption line so both always agree.
     */

    /**
     * Coins spent per alchemy run.
     * @param {Object} actionDetails - Alchemy action details
     * @param {Object|null} itemDetails - Details of the item being processed
     * @returns {number} 0 when the action costs no coins
     */
    function getAlchemyCoinCost(actionDetails, itemDetails) {
        const bulkMultiplier = itemDetails?.alchemyDetail?.bulkMultiplier || 1;

        if (actionDetails.hrid?.includes('decompose') || actionDetails.hrid?.includes('unrefine')) {
            const itemLevel = itemDetails?.itemLevel || 1;
            return (10 + itemLevel) * 5 * bulkMultiplier;
        }
        if (actionDetails.hrid?.includes('transmute')) {
            const sellPrice = itemDetails?.sellPrice || 0;
            return Math.max(50, Math.floor(sellPrice / 5)) * bulkMultiplier;
        }
        return 0;
    }

    /**
     * Base success rate the catalyst use is estimated from: the catalyst is only used up on a
     * success, so a run uses about this many.
     * @param {Object} actionDetails - Alchemy action details
     * @param {Object|null} itemDetails - Details of the item being processed
     * @returns {number}
     */
    function getAlchemyCatalystRate(actionDetails, itemDetails) {
        if (actionDetails.hrid?.includes('decompose')) {
            return 0.6;
        }
        if (actionDetails.hrid?.includes('transmute')) {
            return itemDetails?.alchemyDetail?.transmuteSuccessRate || 0.5;
        }
        return 0.7;
    }

    /**
     * Item Consumption
     * Works out how long an item lasts under what the character is doing right now: the materials a
     * running or queued action uses up, slotted skilling drinks, and combat food/drinks while fighting.
     *
     * Nothing is invented. The queue walk reuses Action Time Display's per-action timing and the
     * Character Activity projection's fail-closed rules, so an action whose outcome cannot be predicted
     * (enhancing, labyrinth, an unresolved loadout, a random drop that could change the stock) yields no
     * result instead of a guess. Only the figures that rest on an assumption are flagged `approximate`:
     * alchemy catalysts (a base success rate) and combat (the observed use rate).
     */


    const COIN_HRID = '/items/coin';

    /**
     * How many of one item a single run of an action uses, or null when the run does not use it.
     * Mirrors the inputs `calculateMaterialLimit` checks, so the two always agree.
     * @param {Object} actionDetails
     * @param {Object} actionObj - Queued action (alchemy reads its item hashes)
     * @param {number} artisanBonus - Artisan material reduction (0-1)
     * @param {string} itemHrid
     * @param {number} level - Enhancement level of the item being asked about
     * @param {number} [conservation=0] - Conservation chance to keep a catalyst
     * @returns {{perRun: number, approximate: boolean}|null}
     */
    function getPerRunUse(actionDetails, actionObj, artisanBonus, itemHrid, level, conservation = 0) {
        if (actionDetails.type === '/action_types/alchemy' && actionObj.primaryItemHash) {
            const primary = actionTimeDisplay.parseItemHash(actionObj.primaryItemHash);
            const primaryDetails = dataManager.getItemDetails(primary.itemHrid);

            if (primary.itemHrid === itemHrid && (primary.level || 0) === level) {
                return { perRun: primaryDetails?.alchemyDetail?.bulkMultiplier || 1, approximate: false };
            }
            if (itemHrid === COIN_HRID) {
                const coinCost = getAlchemyCoinCost(actionDetails, primaryDetails);
                return coinCost > 0 ? { perRun: coinCost, approximate: false } : null;
            }
            if (actionObj.secondaryItemHash) {
                const catalyst = actionTimeDisplay.parseItemHash(actionObj.secondaryItemHash);
                if (catalyst.itemHrid === itemHrid) {
                    const perRun = getAlchemyCatalystRate(actionDetails, primaryDetails) * (1 - conservation);
                    return { perRun, approximate: true };
                }
            }
            return null;
        }

        // Ordinary recipe items are always base items
        if (level !== 0) return null;

        const input = (actionDetails.inputItems || []).find((candidate) => candidate.itemHrid === itemHrid);
        if (input) return { perRun: input.count * (1 - artisanBonus), approximate: false };
        if (actionDetails.upgradeItemHrid === itemHrid) return { perRun: 1, approximate: false };
        if (itemHrid === COIN_HRID && actionDetails.coinCost > 0) {
            return { perRun: actionDetails.coinCost, approximate: false };
        }
        return null;
    }

    function getArtisanBonus(context, actionTypeHrid) {
        const itemDetailMap = dataManager.getInitClientData()?.itemDetailMap || {};
        const concentration = getDrinkEffectConcentration(actionTypeHrid, context, itemDetailMap);
        return teaParser_js.parseArtisanBonus(context.drinks, itemDetailMap, concentration);
    }

    function countHeld(lookup, itemHrid, level) {
        return level > 0 ? lookup.byEnhancedKey[`${itemHrid}::${level}`] || 0 : lookup.byHrid[itemHrid] || 0;
    }

    /**
     * Walk the running action and the queue in order and report what happens to one item.
     * @param {string} itemHrid
     * @param {number} [level=0] - Enhancement level of the item shown in the tooltip
     * @returns {{kind: 'depletes', seconds: number, approximate: boolean}
     *   | {kind: 'afterQueue', used: number, left: number|null, approximate: boolean}
     *   | null} null when the queue does not use the item or its outcome cannot be predicted
     */
    function getQueueUse(itemHrid, level = 0) {
        const actions = dataManager.getCurrentActions();
        if (!actions || actions.length === 0) return null;

        // Most hovered items aren't ingredients. Artisan changes quantities only, so a zero-bonus
        // recipe check can rule them out before building inventory or simulating the queue. Leave
        // alchemy's item hashes to the ordered walk, where unreachable actions are never parsed.
        const mayUseItem = actions.some((action) => {
            const details = dataManager.getActionDetails(action.actionHrid);
            return (
                details && (details.type === '/action_types/alchemy' || getPerRunUse(details, action, 0, itemHrid, level))
            );
        });
        if (!mayUseItem) return null;

        let lookup = actionTimeDisplay.buildInventoryLookup(dataManager.getInventory());
        const held = countHeld(lookup, itemHrid, level);
        if (held <= 0) return null;

        const unknownBalance = new Set();
        const possibleExtra = new Set();
        let balance = held;
        let used = 0;
        let elapsed = 0;
        let approximate = false;
        let randomlyProduced = false;
        let lastUse = null;

        for (let i = 0; i < actions.length; i++) {
            const actionObj = actions[i];
            const actionDetails = dataManager.getActionDetails(actionObj.actionHrid);
            if (!actionDetails) return null;

            // An infinite run never ends, so nothing behind it runs
            if (isInfiniteCombat(actionObj, actionDetails)) break;
            if (classifyUncertainty(actionObj, actionDetails)) return null;

            const resolved = resolveProjectionActionContext(actionObj, actionDetails, i);
            if (resolved.unresolvable) return null;

            const timing = actionTimeDisplay.calculateSingleQueueActionTime(
                actionObj,
                actionDetails,
                lookup,
                resolved.context
            );
            if (!isTrustworthyTimingResult(timing, actionObj)) return null;
            if (timing.isTrulyInfinite) break;

            const footprint = getSegmentInventoryFootprint(actionDetails, actionObj);
            for (const hrid of footprint.consumed) {
                if (unknownBalance.has(hrid)) return null;
            }

            const limitingHrid = getLimitHrid(timing.limitType);
            if (limitingHrid && possibleExtra.has(limitingHrid)) return null;

            const context = resolved.context ?? resolveActionContext(actionDetails.type);
            const { conservation } = getSkillingTalismanEffects(actionDetails.type, context);
            const artisanBonus = getArtisanBonus(context, actionDetails.type);
            const use = getPerRunUse(actionDetails, actionObj, artisanBonus, itemHrid, level, conservation);
            if (use) {
                approximate = approximate || use.approximate;

                if (limitingHrid === itemHrid) {
                    return { kind: 'depletes', seconds: elapsed + timing.totalTime, approximate };
                }
                const amount = use.perRun * timing.count;
                used += amount;
                balance -= amount;
                lastUse = { perRun: use.perRun, finishesAt: elapsed + timing.totalTime };
            }

            for (const output of actionDetails.outputItems || []) {
                if (output.itemHrid === itemHrid && level === 0) balance += output.count * timing.count;
            }
            if (footprint.stochasticProduced.has(itemHrid)) randomlyProduced = true;

            const projected = projectOrdinaryDeterministicInventory(actionDetails, timing, lookup, context);
            if (projected.supported) {
                lookup = projected.inventoryLookup;
                for (const hrid of footprint.stochasticProduced) possibleExtra.add(hrid);
            } else {
                for (const hrid of footprint.consumed) unknownBalance.add(hrid);
                for (const hrid of footprint.deterministicProduced) unknownBalance.add(hrid);
                for (const hrid of footprint.stochasticProduced) unknownBalance.add(hrid);
            }

            elapsed += timing.totalTime;
        }

        if (!lastUse) return null;

        // A queue sized to the stock (or one that leaves less than a run) uses the item up, so say when
        if (!randomlyProduced && balance < lastUse.perRun) {
            return { kind: 'depletes', seconds: lastUse.finishesAt, approximate };
        }
        return {
            kind: 'afterQueue',
            used,
            left: randomlyProduced ? null : Math.max(0, balance),
            approximate,
        };
    }

    function getStock(itemHrid) {
        return actionTimeDisplay.buildInventoryLookup(dataManager.getInventory()).byHrid[itemHrid] || 0;
    }

    /**
     * Slotted skilling drinks of every skill that has a running or queued action. Combat drinks are
     * covered by getCombatUse.
     * @param {string} itemHrid
     * @returns {Array<{actionTypeHrid: string, seconds: number, stock: number}>}
     */
    function getDrinkUse(itemHrid) {
        const actions = dataManager.getCurrentActions() || [];
        const actionTypes = new Set();
        for (const actionObj of actions) {
            if (actionObj.actionHrid?.includes('/combat/')) continue;
            const type = dataManager.getActionDetails(actionObj.actionHrid)?.type;
            if (type) actionTypes.add(type);
        }

        let stock;
        const results = [];
        for (const actionTypeHrid of actionTypes) {
            const drink = calculateDrinkRemainingSeconds(actionTypeHrid).find((entry) => entry.itemHrid === itemHrid);
            if (drink && drink.totalSeconds > 0) {
                stock ??= getStock(itemHrid);
                results.push({ actionTypeHrid, seconds: drink.totalSeconds, stock });
            }
        }
        return results;
    }

    /**
     * How long combat food or a combat drink lasts at the use rate Combat Stats has measured. Only while
     * combat is the running action, and only once Combat Stats has a use rate for the item.
     * @param {string} itemHrid
     * @returns {{seconds: number}|null}
     */
    function getCombatUse(itemHrid) {
        const current = (dataManager.getCurrentActions() || [])[0];
        if (!current?.actionHrid?.includes('/combat/')) return null;

        const self = combatStatsDataCollector.getLatestData()?.players?.find((player) => player.isCurrentPlayer);
        const consumable = self?.consumables?.find((entry) => entry.itemHrid === itemHrid);
        if (!consumable || !(consumable.consumptionRate > 0)) return null;

        const stock = getStock(itemHrid);
        return stock > 0 ? { seconds: stock / consumable.consumptionRate } : null;
    }

    /**
     * How long a dungeon entry key lasts at the recent clear pace, while that dungeon is being run.
     * Uses the Dungeon Tracker's own figures, so it matches the key estimate in its header: the keys you
     * hold now, and the recent clears of this dungeon by the current team (at least 3 are needed).
     * @param {string} itemHrid
     * @returns {Promise<{seconds: number, sampleSize: number}|null>}
     */
    async function getKeyUse(itemHrid) {
        const run = dungeonTracker.getCurrentRun();
        if (!run?.dungeonHrid) return null;

        const keyHrid = dataManager.getActionDetails(run.dungeonHrid)?.combatZoneInfo?.dungeonInfo?.keyItemHrid;
        if (!keyHrid || keyHrid !== itemHrid) return null;

        const keys = getStock(itemHrid);
        const teamKey = dungeonTrackerStorage.getTeamKey(Object.keys(run.keyCountsMap || {}));
        const clears = selectKeyClears(await dungeonTrackerStorage.getAllRuns(), run.dungeonName, teamKey);

        return estimateKeyRunway(clears, keys);
    }

    /**
     * Everything the character's current activity does to one item.
     * @param {string} itemHrid
     * @param {number} [level=0]
     * @returns {{queue: Object|null, drinks: Array, combat: Object|null}|null} null when nothing applies
     */
    function getItemConsumption(itemHrid, level = 0) {
        if (!itemHrid || itemHrid === COIN_HRID) return null;

        const queue = getQueueUse(itemHrid, level);
        const drinks = level === 0 ? getDrinkUse(itemHrid) : [];
        const combat = level === 0 ? getCombatUse(itemHrid) : null;

        return queue || drinks.length > 0 || combat ? { queue, drinks, combat } : null;
    }

    /**
     * Consumption Tooltips Feature
     * Adds a line to an item's tooltip saying how long it lasts under what the character is doing now:
     * queued/running materials, slotted drinks, and combat food while fighting.
     */


    const REGEX_ENHANCEMENT_LEVEL = /\s*\+(\d+)$/;

    /**
     * Build the tooltip lines for one item's consumption.
     * @param {{queue: Object|null, drinks: Array, combat: Object|null}} consumption
     * @returns {string[]} Plain-text lines
     */
    function buildConsumptionLines(consumption) {
        const lines = [];
        const { queue, drinks, combat } = consumption;

        if (queue) {
            const approx = queue.approximate ? '~' : '';
            if (queue.kind === 'depletes') {
                lines.push(
                    queue.seconds > 0
                        ? i18n.t('tooltipConsumption.queueRunsOutLine', { approx, time: formatters_js.timeReadableCompact(queue.seconds) })
                        : i18n.t('tooltipConsumption.queueRunsOutNowLine')
                );
            } else if (queue.left === null) {
                lines.push(i18n.t('tooltipConsumption.queueUsesLine', { approx, used: formatters_js.numberFormatter(Math.ceil(queue.used)) }));
            } else {
                lines.push(
                    i18n.t('tooltipConsumption.queueAfterLine', {
                        approx,
                        used: formatters_js.numberFormatter(Math.ceil(queue.used)),
                        left: formatters_js.numberFormatter(Math.floor(queue.left)),
                    })
                );
            }
        }

        for (const drink of drinks) {
            lines.push(
                i18n.t('tooltipConsumption.drinkLine', {
                    skill: getActionTypeName(drink.actionTypeHrid, drink.actionTypeHrid),
                    time: formatters_js.timeReadableCompact(drink.seconds),
                    stock: formatters_js.numberFormatter(drink.stock),
                })
            );
        }

        if (combat) {
            lines.push(i18n.t('tooltipConsumption.combatLine', { time: formatters_js.timeReadableCompact(combat.seconds) }));
        }

        return lines;
    }

    /**
     * Tooltip line for a dungeon entry key.
     * @param {{seconds: number, sampleSize: number}} keyUse
     * @returns {string}
     */
    function buildKeyLine(keyUse) {
        return i18n.t('tooltipConsumption.keysLine', {
            time: formatters_js.timeReadableCompact(keyUse.seconds),
            count: keyUse.sampleSize,
        });
    }

    /**
     * TooltipConsumption class handles injecting consumption lines into item tooltips
     */
    class TooltipConsumption {
        constructor() {
            this.unregisterObserver = null;
            this.isInitialized = false;
        }

        /**
         * Setup setting change listener (always active, even when feature is disabled)
         */
        setupSettingListener() {
            config.onSettingChange('itemTooltip_consumption', (enabled) => {
                if (enabled) {
                    this.initialize();
                } else {
                    this.disable();
                }
            });
        }

        initialize() {
            if (this.isInitialized) return;
            if (!config.getSetting('itemTooltip_consumption')) return;

            this.isInitialized = true;
            this.unregisterObserver = domObserver.onClass('TooltipConsumption', 'MuiTooltip-popper', (tooltipElement) => {
                this.handleTooltip(tooltipElement);
            });
        }

        /**
         * Handle a tooltip element
         * @param {Element} tooltipElement - The tooltip popper element
         */
        async handleTooltip(tooltipElement) {
            if (tooltipElement.dataset.consumptionProcessed) return;
            tooltipElement.dataset.consumptionProcessed = 'true';

            try {
                const nameElement = tooltipElement.querySelector('div.ItemTooltipText_name__2JAHA');
                if (!nameElement) return;

                const itemName = nameElement.textContent.trim();
                const enhancement = itemName.match(REGEX_ENHANCEMENT_LEVEL);
                const itemHrid = getItemHridFromName(enhancement ? itemName.slice(0, enhancement.index) : itemName);
                if (!itemHrid) return;

                const level = Number(enhancement?.[1] || 0);
                const consumption = getItemConsumption(itemHrid, level);
                if (consumption) this.addLines(tooltipElement, buildConsumptionLines(consumption));

                // Keys need the saved run history, so their line follows once it has been read
                const keyUse = level === 0 ? await getKeyUse(itemHrid) : null;
                if (keyUse && tooltipElement.isConnected) this.addLines(tooltipElement, [buildKeyLine(keyUse)]);
            } catch (error) {
                console.error('[TooltipConsumption] Failed to add consumption lines:', error);
            }
        }

        /**
         * Add lines to the tooltip's IN USE block, creating the block on first use.
         * @param {Element} tooltipElement - Tooltip element
         * @param {string[]} lines - Lines to show
         */
        addLines(tooltipElement, lines) {
            const tooltipText = tooltipElement.querySelector('.ItemTooltipText_itemTooltipText__zFq3A');
            if (!tooltipText || lines.length === 0) return;

            let body = tooltipText.querySelector('.consumption-injected > div');
            if (!body) {
                const container = dom.createStyledDiv(
                    { color: config.COLOR_TOOLTIP_INFO, marginTop: '8px' },
                    '',
                    'consumption-injected'
                );

                body = document.createElement('div');
                body.style.cssText = 'border-top: 1px solid rgba(255,255,255,0.2); padding-top: 8px;';

                const header = document.createElement('div');
                header.style.cssText = 'font-weight: bold; margin-bottom: 4px;';
                header.textContent = i18n.t('tooltipConsumption.headerLabel');
                body.appendChild(header);

                container.appendChild(body);
                tooltipText.appendChild(container);
            }

            for (const text of lines) {
                const line = document.createElement('div');
                line.textContent = text;
                body.appendChild(line);
            }

            dom.fixTooltipOverflow(tooltipElement);
        }

        disable() {
            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }
            document.querySelectorAll('.consumption-injected').forEach((el) => el.remove());
            this.isInitialized = false;
        }
    }

    const tooltipConsumption = new TooltipConsumption();
    tooltipConsumption.setupSettingListener();

    /**
     * Item Navigation Utilities
     * Handles Alt+click navigation to crafting/gathering actions or item dictionary
     */


    /**
     * Get game object via React fiber tree traversal
     * @returns {Object|null} Game component instance
     */
    function getGameObject() {
        const rootEl = document.getElementById('root');
        const rootFiber = rootEl?._reactRootContainer?.current || rootEl?._reactRootContainer?._internalRoot?.current;
        if (!rootFiber) return null;

        function find(fiber) {
            if (!fiber) return null;
            if (fiber.stateNode?.handleGoToMarketplace) return fiber.stateNode;
            return find(fiber.child) || find(fiber.sibling);
        }

        return find(rootFiber);
    }

    /**
     * Find which action produces a given item
     * Prioritizes production actions over gathering actions
     * @param {string} itemHrid - Item HRID to search for
     * @returns {Object|null} { actionHrid, type: 'production'|'gathering' } or null
     */
    function findActionForItem(itemHrid) {
        const gameData = dataManager.getInitClientData();
        if (!gameData?.actionDetailMap) {
            return null;
        }

        const itemSlug = itemHrid.split('/').pop();

        const actions = Object.entries(gameData.actionDetailMap);
        for (const [field, type] of [
            ['outputItems', 'production'],
            ['dropTable', 'gathering'],
        ]) {
            let first = null;
            for (const [actionHrid, action] of actions) {
                if (!action[field]?.some((item) => item.itemHrid === itemHrid)) continue;
                if (actionHrid.split('/').pop() === itemSlug) return { actionHrid, type };
                first ??= actionHrid;
            }
            if (first !== null) return { actionHrid: first, type };
        }

        return null;
    }

    /**
     * Navigate to the action page for an item, or item dictionary if no action found
     * @param {string} itemHrid - Item HRID to navigate to
     * @returns {boolean} True if navigation was attempted, false if game API unavailable
     */
    function navigateToItem(itemHrid) {
        const game = getGameObject();
        if (!game) {
            return false;
        }

        // Try to find action that produces this item
        const actionInfo = findActionForItem(itemHrid);

        if (actionInfo && game.handleGoToAction) {
            // Navigate to the action page
            game.handleGoToAction(actionInfo.actionHrid);
            return true;
        } else if (game.handleOpenItemDictionary) {
            // Validate HRID exists before passing to game (invalid HRIDs crash renderDescription)
            const itemDetails = dataManager.getItemDetails(itemHrid);
            if (!itemDetails) {
                return false;
            }
            game.handleOpenItemDictionary(itemHrid);
            return true;
        }

        return false;
    }

    /**
     * The return tabs and task rows need a component with action navigation.
     * Marketplace navigation can be exposed by a different node.
     * @returns {Object|null}
     */
    function findActionNavigator() {
        const root = document.getElementById('root');
        const rootFiber = root?._reactRootContainer?.current || root?._reactRootContainer?._internalRoot?.current;
        if (!rootFiber) return null;

        const stack = [rootFiber];
        while (stack.length > 0) {
            const fiber = stack.pop();
            if (typeof fiber?.stateNode?.handleGoToAction === 'function') return fiber.stateNode;
            if (fiber?.sibling) stack.push(fiber.sibling);
            if (fiber?.child) stack.push(fiber.child);
        }
        return null;
    }

    /**
     * Read the current sprite fragment, including legacy SVG links, from a collection or action tile.
     * @param {Element} tile
     * @returns {string} Empty when no fragment is available.
     */
    function tileItemId(tile) {
        const icon = tile.querySelector('use');
        const href = icon?.getAttribute('href') || icon?.getAttribute('xlink:href');
        return href?.split('#')[1] || '';
    }

    /**
     * Collection Navigation
     * Adds "View Action" and "Item Dictionary" buttons when clicking collection items.
     * Works for both collected items (injects into game popover) and uncollected items
     * (shows a custom popover since the game provides no interaction for those).
     */


    function releaseTile(tile, { handler, originalCursor }) {
        tile.removeEventListener('click', handler);
        delete tile.dataset.mwiCollectionNav;
        tile.style.cursor = originalCursor;
    }

    function openDictionary(itemHrid) {
        const game = getGameObject();
        if (game?.handleOpenItemDictionary && dataManager.getItemDetails(itemHrid)) game.handleOpenItemDictionary(itemHrid);
    }

    class CollectionNavigation {
        constructor() {
            this.unregisterHandlers = [];
            this.isInitialized = false;
            this.activePopover = null;
            this.outsideClickHandler = null;
            this.outsideClickTimer = null;
            this.escapeKeyHandler = null;
            this.itemNameToHridCache = null;
            this.itemNameToHridCacheSource = null;
            this.panelObserver = null;
            this.observedPanel = null;
            this.pruneScheduled = false;
            this.tileClickHandlers = new Map();
        }

        initialize() {
            if (this.isInitialized) {
                return;
            }

            if (!config.isFeatureEnabled('collectionNavigation')) {
                return;
            }

            this.isInitialized = true;

            // Watch for uncollected (gray) collection tiles added to the DOM
            const unregisterTiles = domObserver.onClass('CollectionNavigation', 'Collection_collection', (tile) => {
                this.handleCollectionTile(tile);
            });
            this.unregisterHandlers.push(unregisterTiles);

            // Watch for the collection panel appearing so we can attach a rescan observer
            const unregisterPanel = domObserver.onClass('CollectionNavigation', 'Collection_collections', (panel) => {
                this.attachPanelObserver(panel);
                this.rescanGrayTiles(panel);
            });
            this.unregisterHandlers.push(unregisterPanel);

            const existingPanel = document.querySelector('[class*="Collection_collections"]');
            if (existingPanel) {
                this.attachPanelObserver(existingPanel);
            }

            // Watch for collected item popovers (MuiTooltip containing Collection_actionMenu)
            const unregisterTooltips = domObserver.onClass('CollectionNavigation', 'MuiTooltip-popper', (tooltipEl) => {
                this.handleTooltip(tooltipEl);
            });
            this.unregisterHandlers.push(unregisterTooltips);

            document.querySelectorAll('[class*="Collection_tierGray"]').forEach((tile) => {
                this.handleCollectionTile(tile);
            });
        }

        disable() {
            this.dismissPopover();
            this.unregisterHandlers.forEach((fn) => fn());
            this.unregisterHandlers = [];
            if (this.panelObserver) {
                this.panelObserver();
                this.panelObserver = null;
                this.observedPanel = null;
            }
            for (const [tile, binding] of this.tileClickHandlers) releaseTile(tile, binding);
            this.tileClickHandlers.clear();
            this.isInitialized = false;
        }

        /**
         * Rescan after changes to the panel subtree.
         * @param {Element} panel
         */
        attachPanelObserver(panel) {
            if (this.observedPanel === panel || this.observedPanel?.isConnected) return;
            this.panelObserver?.();
            this.observedPanel = panel;
            this.panelObserver = domObserverHelpers_js.createMutationWatcher(
                panel,
                () => {
                    this.rescanGrayTiles(panel);
                },
                { childList: true, subtree: true }
            );
        }

        /**
         * Scan mounted gray tiles and attach any missing listeners.
         * @param {Element} panel
         */
        rescanGrayTiles(panel) {
            this.scheduleTilePrune();
            const tiles = panel.querySelectorAll('[class*="Collection_tierGray"]');
            tiles.forEach((tile) => this.handleCollectionTile(tile));
        }

        /**
         * Tile callbacks and panel rescans can report the same grid in one batch. Sweep the map once
         * after the batch, including when a filter removed every gray tile.
         */
        scheduleTilePrune() {
            if (this.pruneScheduled) return;
            this.pruneScheduled = true;
            queueMicrotask(() => {
                this.pruneScheduled = false;
                this.pruneDetachedTileHandlers();
            });
        }

        /**
         * Drop strong references to collection tiles that were unmounted.
         */
        pruneDetachedTileHandlers() {
            for (const [tile, binding] of this.tileClickHandlers) {
                if (tile.isConnected) continue;
                releaseTile(tile, binding);
                this.tileClickHandlers.delete(tile);
            }
        }

        /**
         * Attach click listener to uncollected (gray) tiles
         * @param {Element} tile
         */
        handleCollectionTile(tile) {
            // If we got a container instead of the tile itself, find the tile inside
            let targetTile = tile;
            if (!tile.className.includes('Collection_tierGray')) {
                targetTile = tile.querySelector('[class*="Collection_tierGray"]');
                if (!targetTile) {
                    return;
                }
            }

            if (this.tileClickHandlers.has(targetTile)) {
                return;
            }

            this.scheduleTilePrune();
            const originalCursor = targetTile.style.cursor;
            const handler = (event) => {
                event.stopPropagation();

                const itemHrid = this.extractHridFromTile(targetTile);
                if (!itemHrid) {
                    return;
                }

                this.showPopover(targetTile, itemHrid);
            };

            targetTile.dataset.mwiCollectionNav = 'true';
            targetTile.style.cursor = 'pointer';
            targetTile.addEventListener('click', handler);
            this.tileClickHandlers.set(targetTile, { handler, originalCursor });
        }

        /**
         * Show a custom popover for an uncollected item
         * @param {Element} tile - The collection tile element
         * @param {string} itemHrid - The item HRID
         */
        showPopover(tile, itemHrid) {
            this.dismissPopover();

            const itemDetails = dataManager.getItemDetails(itemHrid);
            const fallbackName = itemDetails?.name || itemHrid.split('/').pop().replace(/_/g, ' ');
            const itemName = getItemName(itemHrid, fallbackName);

            const rect = tile.getBoundingClientRect();

            const popover = document.createElement('div');
            popover.className = 'mwi-collection-popover';
            popover.style.cssText = `
            position: fixed;
            z-index: ${config.Z_FLOATING_PANEL};
            background: #1a1a2e;
            border: 1px solid rgba(255,255,255,0.15);
            border-radius: 4px;
            padding: 8px;
            min-width: 160px;
            box-shadow: 0 4px 16px rgba(0,0,0,0.6);
        `;

            const nameDiv = document.createElement('div');
            nameDiv.textContent = itemName;
            nameDiv.style.cssText = `
            font-weight: 600;
            font-size: 14px;
            color: #fff;
            margin-bottom: 8px;
            text-align: center;
        `;
            popover.appendChild(nameDiv);

            const viewActionBtn = this.createNavButton('View Action', () => {
                this.dismissPopover();
                navigateToItem(itemHrid);
            });
            popover.appendChild(viewActionBtn);

            const dictBtn = this.createNavButton('Item Dictionary', () => {
                this.dismissPopover();
                openDictionary(itemHrid);
            });
            popover.appendChild(dictBtn);

            document.body.appendChild(popover);
            this.activePopover = popover;

            // Position below the tile, aligned to its left edge
            const popoverWidth = 160;
            let left = rect.left + window.scrollX;
            const top = rect.bottom + window.scrollY + 4;

            // Keep within viewport horizontally
            if (left + popoverWidth > window.innerWidth) {
                left = window.innerWidth - popoverWidth - 8;
            }

            popover.style.left = `${left}px`;
            popover.style.top = `${top}px`;

            this.outsideClickHandler = (e) => {
                if (!popover.contains(e.target) && e.target !== tile) {
                    this.dismissPopover();
                }
            };
            const queuedHandler = this.outsideClickHandler;
            this.outsideClickTimer = setTimeout(() => {
                this.outsideClickTimer = null;
                if (this.outsideClickHandler !== queuedHandler) return;
                document.addEventListener('mousedown', this.outsideClickHandler);
            }, 0);

            this.escapeKeyHandler = (e) => {
                if (e.key === 'Escape') {
                    this.dismissPopover();
                }
            };
            document.addEventListener('keydown', this.escapeKeyHandler);
        }

        /**
         * Remove the active custom popover and clean up event listeners
         */
        dismissPopover() {
            if (this.activePopover) {
                this.activePopover.remove();
                this.activePopover = null;
            }

            if (this.outsideClickTimer !== null) {
                clearTimeout(this.outsideClickTimer);
                this.outsideClickTimer = null;
            }

            if (this.outsideClickHandler) {
                document.removeEventListener('mousedown', this.outsideClickHandler);
                this.outsideClickHandler = null;
            }

            if (this.escapeKeyHandler) {
                document.removeEventListener('keydown', this.escapeKeyHandler);
                this.escapeKeyHandler = null;
            }
        }

        /**
         * Inject navigation buttons into the game's collected-item popover
         * @param {Element} tooltipEl - MuiTooltip-popper element
         */
        handleTooltip(tooltipEl) {
            if (tooltipEl.dataset.mwiCollectionEnhanced) {
                return;
            }

            const actionMenu = tooltipEl.querySelector('[class*="Collection_actionMenu"]');
            if (!actionMenu) {
                return;
            }

            const nameEl = tooltipEl.querySelector('[class*="Collection_name"]');
            if (!nameEl) {
                return;
            }

            const itemHrid = this.extractItemHridFromName(nameEl.textContent.trim());
            if (!itemHrid) {
                return;
            }

            const viewActionBtn = this.createNavButton('View Action', () => {
                navigateToItem(itemHrid);
            });
            actionMenu.appendChild(viewActionBtn);

            actionMenu.appendChild(this.createNavButton('Item Dictionary', () => openDictionary(itemHrid)));
            tooltipEl.dataset.mwiCollectionEnhanced = 'true';
        }

        /**
         * Extract item HRID from a collection tile's SVG use href
         * @param {Element} tile
         * @returns {string|null}
         */
        extractHridFromTile(tile) {
            const name = tileItemId(tile);
            return name ? `/items/${name}` : null;
        }

        /**
         * Reverse-lookup item HRID from display name using dataManager
         * @param {string} itemName
         * @returns {string|null}
         */
        extractItemHridFromName(itemName) {
            const initData = dataManager.getInitClientData();
            if (!initData?.itemDetailMap) {
                return null;
            }

            if (this.itemNameToHridCache && this.itemNameToHridCacheSource === initData.itemDetailMap) {
                return this.lookupItemHridFromCache(this.itemNameToHridCache, itemName);
            }

            const map = new Map();
            for (const [hrid, item] of Object.entries(initData.itemDetailMap)) {
                map.set(item.name, hrid);
                // Also register the localized name so tiles rendered in the game's
                // non-English locale (e.g. Chinese) can resolve the HRID.
                const localizedName = getItemName(hrid, item.name);
                if (localizedName && localizedName !== item.name) {
                    map.set(localizedName, hrid);
                }
            }

            if (map.size > 0) {
                this.itemNameToHridCache = map;
                this.itemNameToHridCacheSource = initData.itemDetailMap;
            }

            return this.lookupItemHridFromCache(map, itemName);
        }

        /**
         * Query the name→HRID cache: exact match first, then a ★ → (R)
         * substitution for refined items ("Griffin Bulwark ★" → "Griffin Bulwark (R)").
         * @param {Map<string, string>} map
         * @param {string} itemName
         * @returns {string|null}
         */
        lookupItemHridFromCache(map, itemName) {
            if (map.has(itemName)) {
                return map.get(itemName);
            }
            if (itemName.includes('★')) {
                const refinedVariant = itemName.replace(/\s*★/g, ' (R)').replace(/\s+/g, ' ').trim();
                if (map.has(refinedVariant)) {
                    return map.get(refinedVariant);
                }
            }
            return null;
        }

        /**
         * Create a button styled to match the game's collection popover buttons
         * @param {string} label
         * @param {Function} onClick
         * @returns {HTMLButtonElement}
         */
        createNavButton(label, onClick) {
            const btn = document.createElement('button');
            btn.className = 'Button_button__1Fe9z Button_fullWidth__17pVU';
            btn.textContent = label;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                onClick();
            });
            return btn;
        }
    }

    const collectionNavigation = new CollectionNavigation();
    var collectionNavigation$1 = {
        initialize: () => collectionNavigation.initialize(),
        disable: () => collectionNavigation.disable(),
    };

    /**
     * Number Parser Utility
     * Shared utilities for parsing numeric values from text, including item counts
     */

    /**
     * Parse item count from text
     * Handles various formats including:
     * - Plain numbers: "100", "1000"
     * - K/M/B/T suffixes: "1.5K", "2M", "3B", "1.2T"
     * - International formats with separators: "1,000", "1 000", "1.000"
     * - Mixed decimal formats: "1.234,56" (European) or "1,234.56" (US)
     * - Prefixed formats: "x5", "Amount: 1000", "Amount: 1 000"
     *
     * @param {string} text - Text containing a number
     * @param {number} defaultValue - Value to return if parsing fails (default: 1)
     * @returns {number} Parsed numeric value
     */
    function parseItemCount(text, defaultValue = 1) {
        if (!text) {
            return defaultValue;
        }

        text = String(text).toLowerCase().trim();

        // Extract number from common patterns like "x5", "Amount: 1000"
        const prefixMatch = text.match(/x([\d,\s.kmb]+)|amount:\s*([\d,\s.kmb]+)/i);
        if (prefixMatch) {
            text = prefixMatch[1] || prefixMatch[2];
        }

        // Determine whether periods and commas are thousands separators or decimal points.
        // Rules:
        // 1. If both exist: the one appearing first (or multiple times) is the thousands separator.
        //    e.g. "1.234,56" → period is thousands, comma is decimal → 1234.56
        //    e.g. "1,234.56" → comma is thousands, period is decimal → 1234.56
        // 2. If only commas exist and comma is followed by exactly 3 digits at end: thousands separator.
        //    e.g. "1,234" → 1234
        // 3. If only periods exist and period is followed by exactly 3 digits at end: thousands separator.
        //    e.g. "1.234" → 1234
        // 4. Otherwise treat as decimal separator.
        //    e.g. "1.5" → 1.5,  "1,5" → 1.5

        const hasPeriod = text.includes('.');
        const hasComma = text.includes(',');

        if (hasPeriod && hasComma) {
            // Both present — whichever comes last is the decimal separator
            const lastPeriod = text.lastIndexOf('.');
            const lastComma = text.lastIndexOf(',');
            if (lastPeriod > lastComma) {
                text = text.replace(/,/g, '');
            } else {
                text = text.replace(/\./g, '').replace(',', '.');
            }
        } else if (hasComma) {
            if (/,\d{3}$/.test(text)) {
                text = text.replace(/,/g, '');
            } else {
                text = text.replace(',', '.');
            }
        } else if (hasPeriod) {
            if (/\.\d{3}$/.test(text)) {
                text = text.replace(/\./g, '');
            }
        }

        text = text.replace(/\s/g, '');

        // Handle K/M/B/T suffixes (must end with the suffix letter)
        if (/\d[kmbt]$/.test(text)) {
            if (text.endsWith('k')) {
                return parseFloat(text) * 1000;
            } else if (text.endsWith('m')) {
                return parseFloat(text) * 1000000;
            } else if (text.endsWith('b')) {
                return parseFloat(text) * 1000000000;
            } else if (text.endsWith('t')) {
                return parseFloat(text) * 1000000000000;
            }
        }

        // Parse plain number
        const parsed = parseFloat(text);
        return isNaN(parsed) ? defaultValue : parsed;
    }

    const separatorCache = new Map();
    let localeOverride;

    /**
     * @param {string} [locale] - Omit for the browser's default, which is what the game formats with
     * @returns {{group: string, decimal: string}}
     */
    function getSeparators(locale = localeOverride) {
        let separators = separatorCache.get(locale);
        if (!separators) {
            const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
            separators = {
                group: parts.find((part) => part.type === 'group')?.value ?? '',
                decimal: parts.find((part) => part.type === 'decimal')?.value ?? '.',
            };
            separatorCache.set(locale, separators);
        }
        return separators;
    }

    /**
     * Rewrite the numbers in game-displayed (or typed) text to plain form, "1.234,5K" → "1234.5K" in a
     * German browser, so that they can be read with parseFloat. Surrounding text is left alone.
     *
     * A mark only counts as a thousands separator when a full group of digits follows it, so Toolasha's
     * own period decimals ("7.29%") survive in a comma-decimal browser.
     *
     * @param {string} text - Text containing numbers
     * @param {string} [locale] - Omit for the browser's default
     * @returns {string}
     */
    function normalizeGameNumbers(text, locale) {
        if (!text) return '';

        const { group, decimal } = getSeparators(locale);
        let result = String(text);

        if (group) {
            // Space and apostrophe separators each have look-alikes that mean the same thing
            const mark = /\s/.test(group) ? '[\\u00a0\\u202f]' : group === '’' ? "[’']" : group.replace('.', '\\.');
            // The optional pairs cover lakh grouping ("12,34,567")
            result = result.replace(new RegExp(`(?<=\\d)${mark}(?=(?:\\d{2}${mark})*\\d{3}(?!\\d))`, 'g'), '');
        }

        return decimal === '.' ? result : result.replace(new RegExp(`(?<=\\d)${decimal}(?=\\d)`, 'g'), '.');
    }

    /**
     * Collection Filters
     * Adds count-range filter checkboxes, dungeon/skilling-outfit filters,
     * favorites (star buttons), and skilling-badge overlays to the Collections panel.
     *
     * Ported from Collection_Filters.txt by sentientmilk.
     */


    const DUNGEON_ITEMS = {
        d1: new Set([
            'chimerical_chest',
            'chimerical_refinement_chest',
            'chimerical_token',
            'chimerical_quiver',
            'griffin_leather',
            'manticore_sting',
            'jackalope_antler',
            'dodocamel_plume',
            'griffin_talon',
            'chimerical_refinement_shard',
            'chimerical_essence',
            'shield_bash',
            'crippling_slash',
            'pestilent_shot',
            'griffin_tunic',
            'griffin_chaps',
            'manticore_shield',
            'jackalope_staff',
            'dodocamel_gauntlets',
            'griffin_bulwark',
        ]),
        d2: new Set([
            'sinister_chest',
            'sinister_refinement_chest',
            'sinister_token',
            'sinister_cape',
            'acrobats_ribbon',
            'magicians_cloth',
            'chaotic_chain',
            'cursed_ball',
            'sinister_refinement_shard',
            'sinister_essence',
            'penetrating_strike',
            'pestilent_shot',
            'smoke_burst',
            'acrobatic_hood',
            'magicians_hat',
            'chaotic_flail',
            'cursed_bow',
        ]),
        d3: new Set([
            'enchanted_chest',
            'enchanted_refinement_chest',
            'enchanted_token',
            'enchanted_cloak',
            'royal_cloth',
            'knights_ingot',
            'bishops_scroll',
            'regal_jewel',
            'sundering_jewel',
            'enchanted_refinement_shard',
            'enchanted_essence',
            'crippling_slash',
            'penetrating_shot',
            'retribution',
            'mana_spring',
            'knights_aegis',
            'bishops_codex',
            'royal_water_robe_top',
            'royal_water_robe_bottoms',
            'royal_nature_robe_top',
            'royal_nature_robe_bottoms',
            'royal_fire_robe_top',
            'royal_fire_robe_bottoms',
            'furious_spear',
            'regal_sword',
            'sundering_crossbow',
        ]),
        d4: new Set([
            'pirate_chest',
            'pirate_refinement_chest',
            'pirate_token',
            'marksman_brooch',
            'corsair_crest',
            'damaged_anchor',
            'maelstrom_plating',
            'kraken_leather',
            'kraken_fang',
            'pirate_refinement_shard',
            'pirate_essence',
            'shield_bash',
            'fracturing_impact',
            'life_drain',
            'marksman_bracers',
            'corsair_helmet',
            'anchorbound_plate_body',
            'anchorbound_plate_legs',
            'maelstrom_plate_body',
            'maelstrom_plate_legs',
            'kraken_tunic',
            'kraken_chaps',
            'rippling_trident',
            'blooming_trident',
            'blazing_trident',
        ]),
    };

    const SKILLING_OUTFITS = new Set([
        'dairyhands_top',
        'foragers_top',
        'lumberjacks_top',
        'cheesemakers_top',
        'crafters_top',
        'tailors_top',
        'chefs_top',
        'brewers_top',
        'alchemists_top',
        'enhancers_top',
        'dairyhands_bottoms',
        'foragers_bottoms',
        'lumberjacks_bottoms',
        'cheesemakers_bottoms',
        'crafters_bottoms',
        'tailors_bottoms',
        'chefs_bottoms',
        'brewers_bottoms',
        'alchemists_bottoms',
        'enhancers_bottoms',
    ]);

    const ACTION_TO_ITEM = {
        cow: 'milk',
        verdant_cow: 'verdant_milk',
        azure_cow: 'azure_milk',
        burble_cow: 'burble_milk',
        crimson_cow: 'crimson_milk',
        unicow: 'rainbow_milk',
        holy_cow: 'holy_milk',
        tree: 'log',
        birch_tree: 'birch_log',
        cedar_tree: 'cedar_log',
        purpleheart_tree: 'purpleheart_log',
        ginkgo_tree: 'ginkgo_log',
        redwood_tree: 'redwood_log',
        arcane_tree: 'arcane_log',
    };

    /**
     * Parse a formatted number string (e.g. "1.5K", "2.3M") into a plain number.
     * @param {string} s
     * @returns {number}
     */
    function unformatNumber(s) {
        if (!s) return 0;
        const t = normalizeGameNumbers(s).trim();
        if (t.endsWith('T')) return parseFloat(t) * 1_000_000_000_000;
        if (t.endsWith('B')) return parseFloat(t) * 1_000_000_000;
        if (t.endsWith('M')) return parseFloat(t) * 1_000_000;
        if (t.endsWith('K')) return parseFloat(t) * 1000;
        return parseFloat(t) || 0;
    }

    /**
     * Format a number for display (matches original f() function).
     * @param {number} n
     * @returns {string}
     */
    function formatCount(n) {
        if (typeof n !== 'number') return 'NaN';
        if (Math.abs(n) < 10_000) {
            return n % 1 === 0 ? String(n) : formatters_js.formatFixed(n, 1);
        }
        if (Math.abs(n) <= 1_000_000) {
            const k = n / 1000;
            return k % 1 === 0 ? k + 'K' : formatters_js.formatFixed(k, 1) + 'K';
        }
        const m = n / 1_000_000;
        if (m % 0.01 === 0) return formatters_js.formatFixed(m, m % 1 === 0 ? 0 : m % 0.1 === 0 ? 1 : 2) + 'M';
        return formatters_js.formatFixed(m, 2) + 'M';
    }

    /**
     * Return the tier CSS class name for a given count.
     * @param {number} n
     * @returns {string}
     */
    function tierColorClass(n) {
        if (n === 0) return 'Collection_tierGray__279Mp';
        if (n < 10) return 'Collection_tierWhite__2m0_1';
        if (n < 100) return 'Collection_tierGreen__ExgCi';
        if (n < 1000) return 'Collection_tierBlue__3uYl-';
        if (n < 10_000) return 'Collection_tierPurple__13F_l';
        if (n < 100_000) return 'Collection_tierRed__3dV_1';
        if (n < 1_000_000) return 'Collection_tierOrange__2wpdX';
        return 'Collection_tierRainbow__1eS_P';
    }

    /**
     * Return the next tier threshold for a given count.
     * Sorting thresholds continue beyond badge colors to 10^15.
     * @param {number} n
     * @returns {number}
     */
    function nextTierThreshold(n) {
        for (let tier = 10; tier <= 1e15; tier *= 10) {
            if (n < tier) return tier;
        }
        return Infinity;
    }

    /**
     * Check whether an item belongs to a given dungeon (also checks _refined suffix).
     * @param {string} dungeon
     * @param {string} itemId
     * @returns {boolean}
     */
    function matchDungeon(dungeon, itemId) {
        return DUNGEON_ITEMS[dungeon].has(itemId) || DUNGEON_ITEMS[dungeon].has(itemId.replace('_refined', ''));
    }

    /**
     * Build the initial FLAGS array (called once per instance construction).
     * @returns {Array}
     */
    function buildFlags(includeFilters = true, includeFavorites = true) {
        // Each flag object:
        //   { label, className, checked, fn, generateCSS? }
        const matchNoDungeon = (itemId) =>
            !matchDungeon('d1', itemId) &&
            !matchDungeon('d2', itemId) &&
            !matchDungeon('d3', itemId) &&
            !matchDungeon('d4', itemId);

        const flags = [];

        if (includeFilters) {
            flags.push(
                { from: 1, to: 9, checked: true },
                { from: 10, to: 79, checked: true },
                { from: 80, to: 99, checked: true },
                { from: 100, to: 799, checked: true },
                { from: 800, to: 999, checked: true },
                { from: 1000, to: 7999, checked: true },
                { from: 8000, to: 9999, checked: true },
                { label: '10k-100k', from: 10000, to: 99999, checked: true },
                { label: '100k+', from: 100000, to: Infinity, checked: true },
                { label: i18n.t('collectionFilters.notDungeon'), className: 'nod', checked: true, fn: matchNoDungeon },
                { dungeon: 'd1', checked: true },
                { dungeon: 'd2', checked: true },
                { dungeon: 'd3', checked: true },
                { dungeon: 'd4', checked: true },
                {
                    label: i18n.t('collectionFilters.skillingOutfits'),
                    className: 'skilling-outfit',
                    checked: true,
                    fn: (itemId) => SKILLING_OUTFITS.has(itemId),
                },
                {
                    label: i18n.t('collectionFilters.uncollectedCharms'),
                    className: 'charm',
                    checked: false,
                    fn: (itemId, n) => itemId.includes('charm') && n === 0,
                },
                {
                    label: i18n.t('collectionFilters.uncollectedCelestials'),
                    className: 'celestial',
                    checked: false,
                    fn: (itemId, n) => itemId.includes('celestial') && n === 0,
                }
            );
        }

        if (includeFavorites) {
            flags.push({
                label: i18n.t('collectionFilters.alwaysShowFavorites'),
                className: 'favorite',
                checked: true,
                fn: null,
                generateCSS: false,
            });
        }

        flags.forEach((f) => {
            if ('from' in f) {
                const { from, to } = f;
                f.label ??= from + '-' + (to === Infinity ? '∞' : to);
                f.className = 'cf-c' + from + '-' + to;
                f.fn = (_itemId, n) => from <= n && n <= to;
            }
            if ('dungeon' in f && !f.label) {
                f.label = f.dungeon.toUpperCase();
                f.className = 'cf-' + f.dungeon;
                f.fn = (itemId) => matchDungeon(f.dungeon, itemId);
            }
        });

        return flags;
    }

    /**
     * Build MUI-style checkbox HTML for a flag entry.
     * @param {{ label: string, className: string, checked: boolean, showIf?: Function }} f
     * @returns {string}
     */
    function buildCheckboxHtml(f) {
        const hidden = f.showIf && !f.showIf() ? 'display: none;' : '';
        return (
            `<div class="AchievementsPanel_checkboxControl__3e6CJ ${f.className} toolasha-cf" style="${hidden}">` +
            buildCheckboxLabel(f) +
            '</div>'
        );
    }

    function buildCheckboxLabel(f) {
        const checkedClass = f.checked ? 'Mui-checked' : '';
        const checkedSvg = f.checked
            ? `<svg class="MuiSvgIcon-root MuiSvgIcon-fontSizeSmall css-1k33q06" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="CheckBoxIcon"><path d="M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.11 0 2-.9 2-2V5c0-1.1-.89-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"></path></svg>`
            : '';
        const uncheckedSvg = !f.checked
            ? `<svg class="MuiSvgIcon-root MuiSvgIcon-fontSizeSmall css-1k33q06" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="CheckBoxOutlineBlankIcon"><path d="M19 5v14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z"></path></svg>`
            : '';
        return (
            `<label class="MuiFormControlLabel-root MuiFormControlLabel-labelPlacementEnd Checkbox_checkbox__dP0DH css-1jaw3da">` +
            `<span class="MuiButtonBase-root MuiCheckbox-root MuiCheckbox-colorPrimary MuiCheckbox-sizeSmall ` +
            `PrivateSwitchBase-root ${checkedClass} css-zun73v">` +
            checkedSvg +
            uncheckedSvg +
            `</span>` +
            `<span class="MuiTypography-root MuiTypography-body1 MuiFormControlLabel-label css-9l3uo3">${f.label}</span>` +
            `</label>`
        );
    }

    /**
     * Build the CSS string for all flag hide-rules + star styles.
     * @param {Array} flags
     * @returns {string}
     */
    function buildCSSText(flags, includeFavorites = true) {
        const hideRules = flags
            .filter((f) => f.generateCSS !== false)
            .map(
                (f) =>
                    `.AchievementsPanel_categories__34hno.toolasha-cf:not(.show-${f.className})` +
                    ` .Collection_collectionContainer__3ZlUO.${f.className} { display: none; }`
            )
            .join('\n');

        const starCSS = includeFavorites
            ? `
.Collection_collectionContainer__3ZlUO .toolasha-cf.star {
    position: absolute;
    top: 0;
    right: 0;
    width: 25px;
    height: 25px;
}

.Collection_collectionContainer__3ZlUO .toolasha-cf.star::before {
    display: block;
    content: "☆";
    font-size: 15px;
    margin-left: 5px;
}

.Collection_collectionContainer__3ZlUO.cf-favorite .toolasha-cf.star::before {
    content: "★";
    color: orange;
    font-size: 21px;
    margin-top: -5px;
}

.AchievementsPanel_categories__34hno.toolasha-cf.show-favorite .Collection_collectionContainer__3ZlUO.cf-favorite {
    display: initial !important;
}
`
            : '';

        return `
.toolasha-cf.Collection_collection__3H6c8 {
    border-radius: var(--radius-sm, 4px);
    margin-left: 4px;
    padding: 2px;
}

.AchievementsPanel_controls__3bGFT .Checkbox_checkbox__dP0DH {
    margin-right: 0;
}

.AchievementsPanel_controls__3bGFT {
    row-gap: 10px;
}

.Collection_collectionContainer__3ZlUO {
    position: relative;
}

${hideRules}

${starCSS}

.toolasha-cf-favorites-header {
    width: 100%;
    font-size: 11px;
    font-weight: 600;
    color: orange;
    margin-bottom: 4px;
    padding: 4px 0 2px;
    display: flex;
    align-items: center;
    gap: 4px;
}

.toolasha-cf-favorites-header::before {
    content: "\\2605";
}

.toolasha-cf-favorites-section {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px 0 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    margin-bottom: 6px;
}
`;
    }

    class CollectionFilters {
        constructor() {
            this.unregisterHandlers = [];
            this.isInitialized = false;
            this.controlsController = null;
            this.wiredControls = new WeakSet();
            this.flags = buildFlags();
            this.collections = {};
            this.collectionsLastUpdated = null;
            this.favorites = {};
            this.showUncollected = false;
            this.sortMode = 'default'; // 'default' | 'items-needed' | 'gold-cost' | 'time-to-next-tier'
            this.catsObserver = null;
            this.itemActionCache = null;
            this.characterInitializedHandler = null;
        }

        setupSettingListener() {
            const reinit = () => {
                this.disable();
                if (config.getSetting('collectionFilters') || config.getSetting('collectionFavorites')) {
                    this.initialize();
                }
            };

            config.onSettingChange('collectionFilters', reinit);
            config.onSettingChange('collectionFavorites', reinit);

            config.onSettingChange('collectionFilters_skillingBadges', (value) => {
                if (!this.isInitialized) return;
                if (value) {
                    this.disable();
                    this.initialize();
                } else {
                    document.querySelectorAll('.toolasha-cf.collection-badge').forEach((el) => el.remove());
                }
            });
        }

        async initialize() {
            if (this.isInitialized) return;
            const filtersOn = config.getSetting('collectionFilters');
            const favoritesOn = config.getSetting('collectionFavorites');
            if (!filtersOn && !favoritesOn) return;

            this.isInitialized = true;
            this.controlsController = new AbortController();
            const { signal } = this.controlsController;
            this._filtersEnabled = filtersOn;
            this._favoritesEnabled = favoritesOn;

            // Rebuild flags based on which features are active
            this.flags = buildFlags(filtersOn, favoritesOn);

            this._buildCSS();

            await this._load(this.flags);
            if (signal.aborted) return;

            // Watch for Collections panel controls bar being added to the DOM
            const unregPanel = domObserver.onClass(
                'CollectionFilters-panel',
                'AchievementsPanel_controls__3bGFT',
                (node) => {
                    const isCollections = node.parentElement?.className?.includes('AchievementsPanel_collections');
                    if (!isCollections) return;
                    const collectionsPanel = node.closest('.AchievementsPanel_collections__qA6CY');
                    if (!collectionsPanel) return;
                    this._rerenderPanel(node);
                }
            );
            this.unregisterHandlers.push(unregPanel);

            // Watch for skilling screens
            if (config.getSetting('collectionFilters_skillingBadges')) {
                const unregSkilling = domObserver.onClass(
                    'CollectionFilters-skilling',
                    'SkillActionGrid_skillActionGrid__1tJFk',
                    (node) => {
                        this._addSkillingBadges(node);
                    }
                );
                this.unregisterHandlers.push(unregSkilling);
            }

            // Reload data on character switch
            this.characterInitializedHandler = async () => {
                await this._load();
                if (signal.aborted) return;
                // Re-apply flags to any currently visible Collections panel
                const panelEl = document.querySelector(
                    '.TabPanel_tabPanel__tXMJF:not(.TabPanel_hidden__26UM3)' +
                        ' .AchievementsPanel_collections__qA6CY .AchievementsPanel_controls__3bGFT'
                );
                if (panelEl) {
                    this._rerenderPanel(panelEl);
                }
            };
            dataManager.on('character_initialized', this.characterInitializedHandler);
        }

        disable() {
            if (this.characterInitializedHandler) {
                dataManager.off('character_initialized', this.characterInitializedHandler);
                this.characterInitializedHandler = null;
            }

            this.unregisterHandlers.forEach((fn) => fn());
            this.unregisterHandlers = [];
            this.isInitialized = false;
            this.itemActionCache = null;
            this._removeCSS();
            if (this.catsObserver) {
                this.catsObserver.disconnect();
                this.catsObserver = null;
            }
            this.controlsController?.abort();
            this.controlsController = null;
            this.wiredControls = new WeakSet();

            // The category grid is game-owned. Restore the tiles and strip our marker before
            // removing the injected controls, stars and badges.
            for (const grid of document.querySelectorAll('.AchievementsPanel_categories__34hno.toolasha-cf')) {
                this._restoreFavoriteTiles(grid);
                grid.classList.remove('toolasha-cf', ...this.flags.map((f) => 'show-' + f.className));
                const classes = this.flags.filter((f) => f.fn).map((f) => f.className);
                for (const tile of grid.querySelectorAll('.Collection_collectionContainer__3ZlUO')) {
                    tile.classList.remove('cf-favorite', ...classes);
                    tile.style.removeProperty('order');
                    if (tile.querySelector('.toolasha-cf.time-to-tier')) {
                        tile.style.removeProperty('margin-bottom');
                        tile.style.removeProperty('overflow');
                    }
                }
            }
            document.querySelectorAll('.toolasha-cf').forEach((el) => el.remove());
        }

        _charKey(key) {
            return `${key}:${dataManager.getCurrentCharacterId()}`;
        }

        async _load(flags = buildFlags(this._filtersEnabled, this._favoritesEnabled)) {
            this.flags = flags;

            const [savedFlags, savedFavorites, savedCollections, savedShowUncollected, savedTimestamp] = await Promise.all([
                storage.getJSON(this._charKey('flags'), 'collections', {}),
                storage.getJSON(this._charKey('favorites'), 'collections', {}),
                storage.getJSON(this._charKey('collections'), 'collections', {}),
                storage.getJSON(this._charKey('showUncollected'), 'collections', false),
                storage.get(this._charKey('collectionsUpdatedAt'), 'collections', null),
            ]);

            // Apply saved flag states
            this.flags.forEach((f) => {
                if (f.className in savedFlags) {
                    f.checked = savedFlags[f.className];
                }
            });

            this.sortMode = savedFlags.__sortMode || 'default';

            this.favorites = this._favoritesEnabled ? savedFavorites : {};
            this.collections = savedCollections;
            this.collectionsLastUpdated = savedTimestamp;
            this.showUncollected = savedShowUncollected;
        }

        async _saveFlags() {
            const fs = {};
            this.flags.forEach((f) => {
                fs[f.className] = f.checked;
            });
            fs.__sortMode = this.sortMode;
            await storage.setJSON(this._charKey('flags'), fs, 'collections');
        }

        async _saveFavorites() {
            await storage.setJSON(this._charKey('favorites'), this.favorites, 'collections');
        }

        async _saveCollections() {
            await storage.setJSON(this._charKey('collections'), this.collections, 'collections');
        }

        async _saveShowUncollected(value) {
            this.showUncollected = value;
            await storage.setJSON(this._charKey('showUncollected'), value, 'collections');
        }

        _buildCSS() {
            this._removeCSS();
            const style = document.createElement('style');
            style.id = 'toolasha-cf-styles';
            style.textContent = buildCSSText(this.flags, this._favoritesEnabled);
            document.head.appendChild(style);
        }

        _removeCSS() {
            document.getElementById('toolasha-cf-styles')?.remove();
        }

        /**
         * Scan the Collections panel and apply filter classes + inject controls.
         * @param {Element} panelEl — the .AchievementsPanel_controls__3bGFT element
         */
        _rerenderPanel(panelEl) {
            const catsEl = panelEl.parentElement?.querySelector('.AchievementsPanel_categories__34hno');
            if (!catsEl) return;

            this._restoreFavoriteTiles(catsEl);

            let tileCount = 0;
            catsEl.querySelectorAll('.Collection_collectionContainer__3ZlUO').forEach((el) => {
                tileCount++;
                const itemId = tileItemId(el);
                if (!itemId) return;

                const countText = el.querySelector('[class*="Collection_count"]')?.textContent ?? '0';
                const n = unformatNumber(countText);

                this.collections[itemId] = n;

                // Apply/remove filter classes (only when filters enabled)
                if (this._filtersEnabled) {
                    this.flags.forEach((f) => {
                        if (f.fn === null) return;
                        el.classList.toggle(f.className, Boolean(f.fn(itemId, n)));
                    });
                }

                // Favorites class + star button (only when favorites enabled)
                if (this._favoritesEnabled) {
                    el.classList.toggle('cf-favorite', Boolean(this.favorites[itemId]));

                    let starEl = el.querySelector('.toolasha-cf.star');
                    if (!starEl) {
                        el.insertAdjacentHTML('beforeend', '<div class="toolasha-cf star"></div>');
                        starEl = el.querySelector('.toolasha-cf.star');
                        starEl.addEventListener(
                            'click',
                            (event) => {
                                event.stopPropagation();
                                const itemId = tileItemId(el);
                                if (!itemId) return;
                                if (this.favorites[itemId]) {
                                    delete this.favorites[itemId];
                                    el.classList.remove('cf-favorite');
                                } else {
                                    this.favorites[itemId] = true;
                                    el.classList.add('cf-favorite');
                                }
                                this._saveFavorites();
                                this._renderFavoritesSection(catsEl);
                            },
                            true
                        );
                    }
                }
            });

            // Persist the scanned counts and update timestamp
            this._saveCollections();
            this.collectionsLastUpdated = Date.now();
            storage.set(this._charKey('collectionsUpdatedAt'), this.collectionsLastUpdated, 'collections');

            // Remove old Toolasha checkboxes (but not stars, which are inside catsEl)
            panelEl.querySelectorAll('.toolasha-cf').forEach((el) => el.remove());

            const nativeCheckbox = panelEl.parentElement.querySelector(
                '.AchievementsPanel_controls__3bGFT > .AchievementsPanel_checkboxControl__3e6CJ'
            );

            // Build showIf for charms/celestials (depend on showUncollected, only relevant for filters)
            if (this._filtersEnabled) {
                this.flags.forEach((f) => {
                    if (f.className === 'charm' || f.className === 'celestial') {
                        f.showIf = () => this.showUncollected;
                    }
                });
            }

            panelEl.insertAdjacentHTML('beforeend', this.flags.map((f) => buildCheckboxHtml(f)).join(''));

            panelEl.insertAdjacentHTML(
                'beforeend',
                `<div class="toolasha-cf cf-sort-row" style="display:flex;align-items:center;gap:6px;margin-top:4px;">` +
                    `<span style="font-size:12px;color:#aaa;">${i18n.t('collectionFilters.sortLabel')}</span>` +
                    `<select class="toolasha-cf cf-sort-select" style="font-size:12px;background:#222;color:#eee;border:1px solid #444;border-radius:4px;padding:1px 4px;">` +
                    `<option value="default"${this.sortMode === 'default' ? ' selected' : ''}>${i18n.t('collectionFilters.sortDefault')}</option>` +
                    `<option value="items-needed"${this.sortMode === 'items-needed' ? ' selected' : ''}>${i18n.t('collectionFilters.sortItemsToNextTier')}</option>` +
                    `<option value="gold-cost"${this.sortMode === 'gold-cost' ? ' selected' : ''}>${i18n.t('collectionFilters.sortGoldCostToNextTier')}</option>` +
                    `<option value="time-to-next-tier"${this.sortMode === 'time-to-next-tier' ? ' selected' : ''}>${i18n.t('collectionFilters.sortTimeToNextTier')}</option>` +
                    `</select></div>`
            );
            panelEl.querySelector('.cf-sort-select').addEventListener('change', (e) => {
                this.sortMode = e.target.value;
                this._saveFlags();
                this._applySorting(catsEl);
            });

            // Counts and tile identity can change in place after a delayed server refresh.
            // Invalidate once, then defer the rescan until the next filter interaction.
            let gridChanged = false;
            this.flags.forEach((f) => {
                const checkEl = panelEl.querySelector('.' + f.className + '.toolasha-cf');
                if (!checkEl) return;
                checkEl.addEventListener('click', (event) => {
                    event.stopPropagation();
                    f.checked = !f.checked;
                    this._saveFlags();
                    // Tile membership and sorting are independent of the visibility flags.
                    // Fall back to a scan if React replaced the grid under these controls.
                    if (!catsEl.isConnected || gridChanged || this.catsObserver?.takeRecords().length) {
                        this._rerenderPanel(panelEl);
                        return;
                    }
                    catsEl.classList.toggle('show-' + f.className, f.checked);
                    checkEl.innerHTML = buildCheckboxLabel(f);
                });
            });

            catsEl.classList.add('toolasha-cf');
            this.flags.forEach((f) => {
                catsEl.classList.toggle('show-' + f.className, Boolean(f.checked));
            });

            if (nativeCheckbox) {
                const isChecked = nativeCheckbox.querySelector('label > span')?.classList.contains('Mui-checked') ?? false;
                if (this.showUncollected && !isChecked) {
                    nativeCheckbox.querySelector('input')?.click();
                }
            }

            const { signal } = this.controlsController;
            if (nativeCheckbox && !this.wiredControls.has(nativeCheckbox)) {
                this.wiredControls.add(nativeCheckbox);
                nativeCheckbox.addEventListener(
                    'click',
                    () => {
                        requestAnimationFrame(() => {
                            if (signal.aborted || !panelEl.isConnected) return;
                            const checked = nativeCheckbox.querySelector('label > span')?.classList.contains('Mui-checked');
                            this._saveShowUncollected(checked ?? false);
                            this._rerenderPanel(panelEl);
                        });
                    },
                    { signal }
                );
            }

            const refreshBtn = panelEl.querySelector('.AchievementsPanel_refreshButton__3RYCh');
            if (refreshBtn && !this.wiredControls.has(refreshBtn)) {
                this.wiredControls.add(refreshBtn);
                refreshBtn.addEventListener(
                    'click',
                    () => {
                        setTimeout(() => {
                            if (!signal.aborted && panelEl.isConnected) this._rerenderPanel(panelEl);
                        }, 500);
                    },
                    { signal }
                );
            }

            this._applySorting(catsEl);

            this._renderFavoritesSection(catsEl);

            // --- Watch for tiles being added (tiles load after controls bar) ---
            if (this.catsObserver) {
                this.catsObserver.disconnect();
                this.catsObserver = null;
            }
            // Observe panelEl.parentElement (not just catsEl) so we detect tiles even when the game
            // replaces the catsEl element entirely on first data load (React reconciliation).
            const hasTiles = catsEl.querySelectorAll('.Collection_collectionContainer__3ZlUO').length > 0;
            if (hasTiles && tileCount === 0) {
                this._rerenderPanel(panelEl);
                return;
            }
            if (!hasTiles) {
                const observeTarget = panelEl.parentElement ?? catsEl;
                this.catsObserver = new MutationObserver(() => {
                    const liveCatsEl = observeTarget.querySelector('.AchievementsPanel_categories__34hno');
                    if (!liveCatsEl) return;
                    const tileCount = liveCatsEl.querySelectorAll('.Collection_collectionContainer__3ZlUO').length;
                    if (tileCount > 0) {
                        this.catsObserver.disconnect();
                        this.catsObserver = null;
                        const livePanelEl = observeTarget.querySelector('.AchievementsPanel_controls__3bGFT') ?? panelEl;
                        this._rerenderPanel(livePanelEl);
                    }
                });
                this.catsObserver.observe(observeTarget, { childList: true, subtree: true });
            } else {
                const observer = new MutationObserver(() => {
                    gridChanged = true;
                    observer.disconnect();
                });
                this.catsObserver = observer;
                const options = {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: ['href', 'xlink:href'],
                };
                observer.observe(catsEl, options);
                const favorites = catsEl.parentElement.querySelector('.toolasha-cf-favorites-section');
                if (favorites) observer.observe(favorites, options);
            }
        }

        _restoreFavoriteTiles(catsEl) {
            const parent = catsEl.parentElement;
            if (!parent) return;

            const existingSection = parent.querySelector('.toolasha-cf-favorites-section');
            if (existingSection) {
                const movedTiles = Array.from(existingSection.querySelectorAll('.Collection_collectionContainer__3ZlUO'));
                // Restore in reverse order so _favOrigNext references remain valid
                for (let i = movedTiles.length - 1; i >= 0; i--) {
                    const tile = movedTiles[i];
                    if (tile._favOrigParent && tile._favOrigParent.contains(tile._favOrigNext)) {
                        tile._favOrigParent.insertBefore(tile, tile._favOrigNext);
                    } else if (tile._favOrigParent) {
                        tile._favOrigParent.appendChild(tile);
                    } else {
                        catsEl.appendChild(tile);
                    }
                    delete tile._favOrigParent;
                    delete tile._favOrigNext;
                }
                existingSection.remove();
            }
        }

        _renderFavoritesSection(catsEl) {
            const parent = catsEl.parentElement;
            if (!parent) return;
            this._restoreFavoriteTiles(catsEl);
            if (!config.getSetting('collectionFavoritesSection')) return;
            if (!this._favoritesEnabled || Object.keys(this.favorites).length === 0) return;

            const favTiles = catsEl.querySelectorAll('.Collection_collectionContainer__3ZlUO.cf-favorite');
            if (favTiles.length === 0) return;

            const section = document.createElement('div');
            section.className = 'toolasha-cf-favorites-section';

            const header = document.createElement('div');
            header.className = 'toolasha-cf-favorites-header';
            header.textContent = i18n.t('collectionFilters.favoritesLabel');
            section.appendChild(header);

            for (const tile of favTiles) {
                tile._favOrigParent = tile.parentElement;
                tile._favOrigNext = tile.nextSibling;
                section.appendChild(tile);
            }

            parent.insertBefore(section, catsEl);
        }

        /**
         * Apply CSS order to collection tiles based on the current sortMode.
         * @param {Element} catsEl — the .AchievementsPanel_categories__34hno element
         */
        _applySorting(catsEl) {
            const tiles = Array.from(catsEl.querySelectorAll('.Collection_collectionContainer__3ZlUO'));

            // Always clear time badges and margin overrides so they disappear when switching modes
            catsEl.querySelectorAll('.toolasha-cf.time-to-tier').forEach((el) => {
                el.parentElement?.style.removeProperty('margin-bottom');
                el.parentElement?.style.removeProperty('overflow');
                el.remove();
            });

            if (this.sortMode === 'default') {
                tiles.forEach((el) => el.style.removeProperty('order'));
                return;
            }

            const scored = tiles.map((el) => {
                const itemId = tileItemId(el);
                const n = this.collections[itemId] ?? 0;
                const threshold = nextTierThreshold(n);
                const needed = threshold === Infinity ? Infinity : threshold - n;

                let score;
                if (this.sortMode === 'items-needed') {
                    score = needed;
                } else if (this.sortMode === 'gold-cost') {
                    const price = marketAPI.getPrice('/items/' + itemId, 0);
                    const ask = price?.ask ?? 0;
                    score = ask > 0 && needed !== Infinity ? needed * ask : Infinity;
                } else {
                    // time-to-next-tier
                    const itemsPerHour = this._getEffectiveItemsPerHour(itemId);
                    score = itemsPerHour > 0 && needed !== Infinity ? needed / itemsPerHour : Infinity;
                }
                return { el, score };
            });

            scored.sort((a, b) => a.score - b.score);
            scored.forEach(({ el }, i) => {
                el.style.order = i;
            });

            if (this.sortMode === 'time-to-next-tier') {
                scored.forEach(({ el, score }) => {
                    if (score === Infinity) return;
                    el.style.marginBottom = '16px';
                    el.style.overflow = 'visible';

                    // Compact time format that fits tile width
                    const totalSec = score * 3600;
                    let timeStr;
                    if (totalSec >= 86400) {
                        const d = Math.floor(totalSec / 86400);
                        const h = Math.floor((totalSec % 86400) / 3600);
                        timeStr = d + 'd ' + h + 'h';
                    } else if (totalSec >= 3600) {
                        const h = Math.floor(totalSec / 3600);
                        const m = Math.floor((totalSec % 3600) / 60);
                        timeStr = h + 'h ' + m + 'm';
                    } else {
                        const m = Math.floor(totalSec / 60);
                        timeStr = m + 'm';
                    }

                    el.insertAdjacentHTML(
                        'beforeend',
                        '<span class="toolasha-cf time-to-tier" style="position:absolute;bottom:-14px;left:0;right:0;font-size:9px;color:#aaa;text-align:center;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
                            timeStr +
                            '</span>'
                    );
                });
            }
        }

        /**
         * Lazily build a map of itemId → actionDetails for the first action that produces each item.
         * First match in actionDetailMap order wins, checking outputs before drops within an action.
         */
        _buildItemActionCache() {
            if (this.itemActionCache) return;
            this.itemActionCache = {};
            const actionDetailMap = dataManager.getInitClientData()?.actionDetailMap ?? {};
            for (const actionDetails of Object.values(actionDetailMap)) {
                for (const source of ['outputItems', 'dropTable']) {
                    const entries = actionDetails[source];
                    if (!entries?.length) continue;
                    for (const [outputIndex, item] of entries.entries()) {
                        const itemId = item.itemHrid?.split('/').pop();
                        if (itemId && !(itemId in this.itemActionCache))
                            this.itemActionCache[itemId] = { actionDetails, outputIndex, source };
                    }
                }
            }
        }

        /**
         * Returns the effective items per hour for a collection item, accounting for
         * the player's current action speed, efficiency, and gathering quantity bonuses.
         * Returns 0 if no direct gather/craft action exists for the item.
         * @param {string} itemId - e.g. 'milk', 'log'
         * @returns {number}
         */
        _getEffectiveItemsPerHour(itemId) {
            this._buildItemActionCache();
            const cached = this.itemActionCache[itemId];
            if (!cached) return 0;

            const { actionDetails, outputIndex, source } = cached;

            // Production actions consume input items; gathering actions do not
            const isProduction = !!actionDetails.inputItems?.length;

            try {
                const ctx = efficiency_js.getActionEfficiencyContext(actionDetails, { isProduction });

                let outputCount;
                if (source === 'dropTable') {
                    const drop = actionDetails.dropTable[outputIndex];
                    outputCount = (drop.count ?? 1) * (drop.dropRate ?? 1);
                } else {
                    outputCount = actionDetails.outputItems[outputIndex].count ?? 1;
                }

                // totalGathering and abundance are 0 for production actions (efficiency.js zeroes them out)
                const abundance = ctx.talismanEffects?.abundance || 0;
                const gathering = (1 + ctx.totalGathering) * (1 + 2 * abundance);
                const rate = (3600 / ctx.actionTime) * ctx.efficiencyMultiplier * gathering * outputCount;
                return rate;
            } catch (err) {
                console.warn('[CollectionFilters] _getEffectiveItemsPerHour error for ' + itemId + ':', err);
                return 0;
            }
        }

        /**
         * Get staleness color override for collection badges.
         * Returns null when data is fresh enough to use the normal tier color.
         * @returns {string|null}
         * @private
         */
        _getBadgeStalenessColor() {
            if (!this.collectionsLastUpdated) return '#999999'; // gray — never scanned
            const hours = (Date.now() - this.collectionsLastUpdated) / 3_600_000;
            if (hours < 4) return null; // fresh — use tier color
            if (hours < 12) return '#FFAA00'; // yellow — getting stale
            return '#FF6600'; // orange — stale
        }

        /**
         * Get tooltip text for a collection badge showing count and freshness.
         * @param {number} count
         * @returns {string}
         * @private
         */
        _getBadgeStalenessTooltip(count) {
            if (!this.collectionsLastUpdated) {
                return i18n.t('collectionFilters.collectionDataNotLoaded');
            }
            const age = Date.now() - this.collectionsLastUpdated;
            const relativeTime = formatters_js.formatRelativeTime(age);
            return i18n.t('collectionFilters.collectedUpdatedAgo', { count: formatCount(count), relativeTime });
        }

        /**
         * Overlay collection count badges on skilling action tiles.
         * @param {Element} containerEl — the .SkillActionGrid_skillActionGrid__... element
         */
        _addSkillingBadges(containerEl) {
            const stalenessColor = this._getBadgeStalenessColor();

            containerEl.querySelectorAll('.SkillAction_skillAction__1esCp').forEach((el) => {
                let itemId = tileItemId(el);
                if (!itemId) return;

                if (itemId in ACTION_TO_ITEM) {
                    itemId = ACTION_TO_ITEM[itemId];
                }

                if (!(itemId in this.collections)) return;

                const n = this.collections[itemId];
                const nameEl = el.querySelector('.SkillAction_name__2VPXa');
                if (!nameEl) return;

                el.querySelector('.toolasha-cf.collection-badge')?.remove();

                const tooltip = this._getBadgeStalenessTooltip(n);
                const colorStyle = stalenessColor ? ` style="color:${stalenessColor}"` : '';

                nameEl.insertAdjacentHTML(
                    'beforeend',
                    `<span class="toolasha-cf collection-badge Collection_collection__3H6c8 ${tierColorClass(n)}"` +
                        ` title="${tooltip}">` +
                        `<span class="Collection_count__3oj-t"${colorStyle}>${formatCount(n)}</span></span>`
                );
            });
        }
    }

    const collectionFilters = new CollectionFilters();
    collectionFilters.setupSettingListener();

    /**
     * Marketplace Custom Tabs Utility
     * Provides shared functionality for creating and managing custom marketplace tabs
     * Used by missing materials features (actions, houses, etc.)
     */


    /**
     * Whether an item may be opened in the Marketplace. The game itself only links tradable items;
     * opening an untradable one would expose its listing dialogs.
     * @param {string} itemHrid - Item HRID
     * @returns {boolean} False when the item is known and not tradable
     */
    function canOpenInMarketplace(itemHrid) {
        const itemDetails = dataManager.getItemDetails(itemHrid);
        return !itemDetails || itemDetails.isTradable === true;
    }

    /**
     * Chat Commands Module
     * Adds /item, /wiki, and /market commands to in-game chat
     * Port of MWI Game Commands by Mists, integrated into Toolasha architecture
     */


    class ChatCommands {
        constructor() {
            this.gameCore = null;
            this.itemData = null;
            this.chatInput = null;
            this.boundKeydownHandler = (event) => this.handleKeydown(event);
            this.initialized = false;
            this.unregisterObserver = null;
        }

        /**
         * Initialize chat commands feature
         */
        async initialize() {
            if (this.initialized) return;

            const enabled = config.getSetting('chatCommands');
            if (!enabled) return;

            this.loadItemData();
            this.setupGameCore();
            this.initialized = true;

            this.unregisterObserver = domObserver.onClass('ChatCommands', 'Chat_chatInputContainer', (container) => {
                const input = container.querySelector('input');
                if (!input || input === this.chatInput) return;
                this.attachToInput(input);
            });

            // Attach to any already-present input
            const existing = document.querySelector('[class*="Chat_chatInputContainer"] input');
            if (existing) {
                this.attachToInput(existing);
            }
        }

        /**
         * Attach the keydown listener to a chat input element.
         * @param {HTMLInputElement} input
         */
        attachToInput(input) {
            this.chatInput?.removeEventListener('keydown', this.boundKeydownHandler, true);
            this.chatInput = input;
            this.chatInput.addEventListener('keydown', this.boundKeydownHandler, true);
        }

        /**
         * Disable the feature and cleanup
         */
        disable() {
            this.chatInput?.removeEventListener('keydown', this.boundKeydownHandler, true);
            this.chatInput = null;
            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }
            this.initialized = false;
        }

        /**
         * Cleanup when disabling or character switching
         */
        cleanup() {
            this.disable();
        }

        /**
         * Load item data from dataManager
         */
        loadItemData() {
            const initClientData = dataManager.getInitClientData();
            if (!initClientData) {
                console.warn('[Chat Commands] Failed to load item data');
                return;
            }

            this.itemData = {
                itemNameToHrid: {},
                itemHridToName: {},
            };

            for (const [hrid, item] of Object.entries(initClientData.itemDetailMap)) {
                if (item?.name) {
                    const normalizedName = item.name.toLowerCase();
                    this.itemData.itemNameToHrid[normalizedName] = hrid;
                    this.itemData.itemHridToName[hrid] = item.name;
                }
            }
        }

        /**
         * Setup game core access via React Fiber tree traversal
         */
        setupGameCore() {
            try {
                const rootEl = document.getElementById('root');
                const rootFiber =
                    rootEl?._reactRootContainer?.current || rootEl?._reactRootContainer?._internalRoot?.current;
                if (!rootFiber) return;

                function find(fiber) {
                    if (!fiber) return null;
                    if (fiber.stateNode?.sendPing) return fiber.stateNode;
                    return find(fiber.child) || find(fiber.sibling);
                }

                this.gameCore = find(rootFiber);
            } catch (error) {
                console.error('[Chat Commands] Error accessing game core:', error);
            }
        }

        /**
         * Handle keydown on chat input
         * @param {KeyboardEvent} event - Keyboard event
         */
        handleKeydown(event) {
            if (event.key !== 'Enter') return;

            const command = this.parseCommand(event.target.value);
            if (!command) return;

            // Prevent chat submission
            event.preventDefault();
            event.stopPropagation();

            this.executeCommand(command);

            this.clearChatInput(event.target);
        }

        /**
         * Parse command from chat input
         * @param {string} inputValue - Chat input value
         * @returns {Object|null} Command object or null if not a command
         */
        parseCommand(inputValue) {
            const trimmed = inputValue.trim();
            const lower = trimmed.toLowerCase();

            if (lower.startsWith('/item ')) {
                const itemName = trimmed.substring(6).trim();
                return { type: 'item', itemName };
            }

            if (lower.startsWith('/wiki ')) {
                const itemName = trimmed.substring(6).trim();
                return { type: 'wiki', itemName };
            }

            if (lower.startsWith('/market ')) {
                let itemName = trimmed.substring(8).trim();
                let enhancementLevel = 0;
                const enhMatch = itemName.match(/\s*\+(\d+)$/);
                if (enhMatch) {
                    enhancementLevel = parseInt(enhMatch[1], 10);
                    itemName = itemName.slice(0, -enhMatch[0].length).trim();
                }
                return { type: 'market', itemName, enhancementLevel };
            }

            return null;
        }

        /**
         * Execute parsed command
         * @param {Object} command - Command object {type, itemName}
         */
        executeCommand(command) {
            const normalizedName = this.normalizeItemName(command.itemName);

            // normalizedName is null when there are multiple matches (already shown to user)
            if (!normalizedName) return;

            const lowerName = normalizedName.replace(/_/g, ' ').toLowerCase();
            const itemHrid = this.itemData?.itemNameToHrid[lowerName];

            if ((command.type === 'item' || command.type === 'market') && !itemHrid) {
                this.showError(i18n.t('chatCommands.itemNotFoundMessage', { itemName: command.itemName }));
                return;
            }
            switch (command.type) {
                case 'item':
                    this.openItemDictionary(itemHrid);
                    break;

                case 'wiki':
                    // Wiki always works (uses best effort normalization if no match)
                    window.open(`https://milkywayidle.wiki.gg/wiki/${normalizedName}`, '_blank');
                    break;

                case 'market':
                    this.openMarketplace(itemHrid, command.enhancementLevel ?? 0);
                    break;
            }
        }

        /**
         * Normalize item name with fuzzy matching
         * @param {string} itemName - Raw item name from user
         * @returns {string|null} Normalized name for URL/HRID lookup, or null if multiple matches
         */
        normalizeItemName(itemName) {
            if (!this.itemData) {
                return null;
            }

            const lowerName = itemName.toLowerCase();

            // Try exact match first
            if (this.itemData.itemNameToHrid[lowerName]) {
                const hrid = this.itemData.itemNameToHrid[lowerName];
                return this.itemData.itemHridToName[hrid].replace(/ /g, '_');
            }

            // Try fuzzy match
            const allNames = Object.keys(this.itemData.itemNameToHrid);
            // Five visible suggestions plus one sentinel for the ellipsis.
            const matches = [];
            for (const name of allNames) {
                if (!name.includes(lowerName)) continue;
                matches.push(name);
                if (matches.length === 6) break;
            }

            if (matches.length === 1) {
                const hrid = this.itemData.itemNameToHrid[matches[0]];
                return this.itemData.itemHridToName[hrid].replace(/ /g, '_');
            }

            if (matches.length > 1) {
                this.showMultipleMatches(matches);
                return null;
            }

            // No matches - do best effort normalization for wiki
            return itemName
                .split(' ')
                .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
                .join('_');
        }

        /**
         * Show multiple match warning in chat
         * @param {Array<string>} matches - Array of matching item names (lowercase keys)
         */
        showMultipleMatches(matches) {
            this._renderWarning(() => {
                // Convert lowercase keys to proper item names (localized for the match-list echo;
                // the English maps above stay untouched since command arguments match English names)
                const properNames = matches.slice(0, 5).map((lowerName) => {
                    const hrid = this.itemData.itemNameToHrid[lowerName];
                    return getItemName(hrid, this.itemData.itemHridToName[hrid]);
                });

                const matchList = properNames.join(', ') + (matches.length > 5 ? '...' : '');
                return i18n.t('chatCommands.multipleMatchesMessage', { matchList });
            });
        }

        /**
         * Show error message in chat
         * @param {string} message - Error message to display
         */
        showError(message) {
            this._renderWarning(() => message);
        }

        _renderWarning(getMessage) {
            const allChatHistories = document.querySelectorAll('[class*="ChatHistory_chatHistory"]');

            // Find the visible one by checking if the grandparent TabPanel is not hidden
            let chatHistory = null;
            for (const history of allChatHistories) {
                const grandparent = history.parentElement?.parentElement;
                if (grandparent && !grandparent.classList.contains('TabPanel_hidden__26UM3')) {
                    chatHistory = history;
                    break;
                }
            }

            if (!chatHistory) {
                console.warn('[Chat Commands] No visible chat history found');
                return;
            }

            const messageDiv = document.createElement('div');
            messageDiv.style.cssText = `
            padding: 8px;
            margin: 4px 0;
            background: rgba(255, 100, 100, 0.2);
            border-left: 3px solid #ff6464;
            border-radius: 4px;
            font-family: monospace;
            font-size: 12px;
            color: #ffcccc;
        `;

            messageDiv.textContent = getMessage();

            chatHistory.appendChild(messageDiv);
            chatHistory.scrollTop = chatHistory.scrollHeight;
        }

        /**
         * Open Item Dictionary for specific item
         * @param {string} itemHrid - Item HRID (e.g., "/items/radiant_fiber")
         */
        openItemDictionary(itemHrid) {
            if (!this.gameCore?.handleOpenItemDictionary) {
                this.showError(i18n.t('chatCommands.featureUnavailableMessage'));
                return;
            }

            try {
                this.gameCore.handleOpenItemDictionary(itemHrid);
            } catch (error) {
                console.error('[Chat Commands] Failed to open Item Dictionary:', error);
                this.showError(i18n.t('chatCommands.itemDictionaryOpenFailedMessage'));
            }
        }

        /**
         * Open marketplace for specific item
         * @param {string} itemHrid - Item HRID (e.g., "/items/radiant_fiber")
         * @param {number} enhancementLevel - Enhancement level (default 0)
         */
        openMarketplace(itemHrid, enhancementLevel = 0) {
            if (!this.gameCore?.handleGoToMarketplace) {
                this.showError(i18n.t('chatCommands.featureUnavailableMessage'));
                return;
            }

            if (!canOpenInMarketplace(itemHrid)) {
                this.showError(i18n.t('chatCommands.marketplaceOpenFailedMessage'));
                return;
            }

            try {
                this.gameCore.handleGoToMarketplace(itemHrid, enhancementLevel);
            } catch (error) {
                console.error('[Chat Commands] Failed to open marketplace:', error);
                this.showError(i18n.t('chatCommands.marketplaceOpenFailedMessage'));
            }
        }

        /**
         * Clear chat input using React-compatible method
         * @param {HTMLInputElement} inputElement - Chat input element
         */
        clearChatInput(inputElement) {
            const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;

            nativeInputValueSetter.call(inputElement, '');
            inputElement.dispatchEvent(new Event('input', { bubbles: true }));
        }
    }

    var chatCommands = {
        name: 'Chat Commands',
        initialize: async () => {
            const chatCommands = new ChatCommands();
            await chatCommands.initialize();
            return chatCommands;
        },
        cleanup: (instance) => {
            if (instance) {
                instance.cleanup();
            }
        },
    };

    /**
     * Floating Panel Z-Index Manager
     * Manages bring-to-front ordering for persistent floating panels.
     * All panels are capped below config.Z_FLOATING_PANEL + 99 (1199)
     * so they never cross the game's MUI modal layer (~1300).
     */


    const panels = new Set();

    /**
     * Register a floating panel element for z-index management
     * @param {HTMLElement} el - The panel element
     */
    function registerFloatingPanel(el) {
        panels.add(el);
    }

    /**
     * Unregister a floating panel element
     * @param {HTMLElement} el - The panel element
     */
    function unregisterFloatingPanel(el) {
        panels.delete(el);
    }

    /**
     * Bring a panel to the front among all registered panels,
     * without exceeding config.Z_FLOATING_PANEL + 99.
     * @param {HTMLElement} el - The panel to bring forward
     */
    function bringPanelToFront(el) {
        const base = config.Z_FLOATING_PANEL;
        const cap = base + 99;

        let maxZ = base;
        for (const p of panels) {
            const z = parseInt(p.style.zIndex) || base;
            if (z > maxZ) maxZ = z;
        }

        const next = maxZ + 1;
        if (next > cap) {
            // Overflow — reassign all from base upward, put el last
            let i = base;
            for (const p of panels) {
                if (p !== el) p.style.zIndex = String(i++);
            }
            el.style.zIndex = String(i);
        } else {
            el.style.zIndex = String(next);
        }
    }

    /**
     * Keep enough of the popup visible to grab its header on the next drag.
     * @param {HTMLElement} popup
     * @param {MouseEvent} event
     * @param {{x: number, y: number}} offset
     */
    function movePopup(popup, event, offset) {
        const minVisible = 80;
        const y = Math.max(0, Math.min(event.clientY - offset.y, window.innerHeight - minVisible));
        const x = Math.max(
            minVisible - popup.offsetWidth,
            Math.min(event.clientX - offset.x, window.innerWidth - minVisible)
        );
        popup.style.top = `${y}px`;
        popup.style.left = `${x}px`;
    }

    /**
     * Mention Popup
     * Draggable popup showing all @mention messages for a chat channel
     */


    class MentionPopup {
        constructor() {
            this.container = null;
            this.onCloseFn = null;

            this.isDragging = false;
            this.dragOffset = { x: 0, y: 0 };
            this.dragMoveHandler = null;
            this.dragUpHandler = null;

            this.clickOutsideHandler = null;
        }

        /**
         * Format a UTC ISO timestamp string using the user's market date/time settings
         * @param {string} isoString - ISO 8601 timestamp (e.g. "2026-02-24T16:59:59.046Z")
         * @returns {string} Formatted date/time string
         */
        formatTimestamp(isoString) {
            if (!isoString) return '';
            return formatters_js.formatDateTime(new Date(isoString));
        }

        /**
         * Open (or replace) the popup for a given channel
         * @param {Array<{sName: string, m: string, t: string}>} mentions - Mention list
         * @param {string} channelDisplayName - Human-readable channel name
         * @param {Function} onClose - Callback when popup is closed (to clear mentions)
         */
        open(mentions, channelDisplayName, onClose) {
            this.onCloseFn = onClose;

            if (this.container) {
                // Already open — replace content for new channel
                this._updateContent(mentions, channelDisplayName);
                return;
            }

            this._build(mentions, channelDisplayName);
        }

        /**
         * Close the popup and invoke the onClose callback
         */
        close() {
            if (this.onCloseFn) {
                this.onCloseFn();
                this.onCloseFn = null;
            }

            this._teardown();
        }

        /**
         * Build and insert the popup DOM
         * @param {Array} mentions
         * @param {string} channelDisplayName
         */
        _build(mentions, channelDisplayName) {
            this.container = document.createElement('div');
            this.container.id = 'mwi-mention-popup';
            this.container.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: ${config.Z_FLOATING_PANEL};
            min-width: 420px;
            max-width: 600px;
            background: rgba(0, 0, 0, 0.92);
            border: 2px solid ${config.COLOR_ACCENT};
            border-radius: 8px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.7);
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            color: #fff;
            user-select: none;
        `;

            const header = document.createElement('div');
            header.id = 'mwi-mention-popup-header';
            header.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 10px 14px;
            border-bottom: 1px solid rgba(255,255,255,0.1);
            cursor: grab;
            border-radius: 6px 6px 0 0;
            background: rgba(255,255,255,0.05);
        `;

            const title = document.createElement('span');
            title.id = 'mwi-mention-popup-title';
            title.style.cssText = `
            font-size: 0.9rem;
            font-weight: 600;
            color: ${config.COLOR_ACCENT};
        `;
            title.textContent = i18n.t('mentionPopup.titleWithChannel', { channel: channelDisplayName });

            const closeBtn = document.createElement('button');
            closeBtn.textContent = '×';
            closeBtn.style.cssText = `
            background: none;
            border: none;
            color: #aaa;
            font-size: 1.2rem;
            line-height: 1;
            cursor: pointer;
            padding: 0 2px;
        `;
            closeBtn.addEventListener('mouseenter', () => (closeBtn.style.color = '#fff'));
            closeBtn.addEventListener('mouseleave', () => (closeBtn.style.color = '#aaa'));
            closeBtn.addEventListener('click', () => this.close());

            header.appendChild(title);
            header.appendChild(closeBtn);

            const body = document.createElement('div');
            body.id = 'mwi-mention-popup-body';
            body.style.cssText = `
            max-height: 400px;
            overflow-y: auto;
            padding: 8px 0;
        `;

            this._renderMentions(body, mentions);

            this.container.appendChild(header);
            this.container.appendChild(body);
            document.body.appendChild(this.container);
            registerFloatingPanel(this.container);

            this._setupDragging(header);
            this._setupClickOutside();
        }

        /**
         * Update title and body content without rebuilding the whole popup
         * @param {Array} mentions
         * @param {string} channelDisplayName
         */
        _updateContent(mentions, channelDisplayName) {
            const title = this.container.querySelector('#mwi-mention-popup-title');
            if (title) title.textContent = i18n.t('mentionPopup.titleWithChannel', { channel: channelDisplayName });

            const body = this.container.querySelector('#mwi-mention-popup-body');
            if (body) {
                body.innerHTML = '';
                this._renderMentions(body, mentions);
            }
        }

        /**
         * Render mention rows into the body element
         * @param {HTMLElement} body
         * @param {Array<{sName: string, m: string, t: string}>} mentions
         */
        _renderMentions(body, mentions) {
            if (!mentions || mentions.length === 0) {
                const empty = document.createElement('div');
                empty.style.cssText = `
                padding: 16px 14px;
                color: #888;
                font-size: 0.85rem;
                text-align: center;
            `;
                empty.textContent = i18n.t('mentionPopup.noMentionsMessage');
                body.appendChild(empty);
                return;
            }

            for (const mention of mentions) {
                const row = document.createElement('div');
                row.style.cssText = `
                padding: 7px 14px;
                border-bottom: 1px solid rgba(255,255,255,0.06);
                font-size: 0.85rem;
                line-height: 1.4;
                user-select: text;
            `;
                row.style.cursor = 'default';

                const timestamp = document.createElement('span');
                timestamp.style.cssText = `
                color: #888;
                font-size: 0.78rem;
                margin-right: 8px;
                white-space: nowrap;
            `;
                timestamp.textContent = this.formatTimestamp(mention.t);

                const sender = document.createElement('span');
                sender.style.cssText = `
                color: ${config.COLOR_ACCENT};
                font-weight: 600;
                margin-right: 6px;
            `;
                sender.textContent = mention.sName;

                const msg = document.createElement('span');
                msg.style.cssText = `color: #e7e7e7;`;
                msg.textContent = mention.m;

                row.appendChild(timestamp);
                row.appendChild(sender);
                row.appendChild(msg);
                body.appendChild(row);
            }
        }

        /**
         * Close the popup when clicking outside of it
         */
        _setupClickOutside() {
            this.clickOutsideHandler = (e) => {
                if (this.container && !this.container.contains(e.target)) {
                    this.close();
                }
            };
            // Use mousedown so it fires before any other click handlers
            document.addEventListener('mousedown', this.clickOutsideHandler);
        }

        /**
         * Set up drag behaviour on the header element
         * @param {HTMLElement} header
         */
        _setupDragging(header) {
            header.addEventListener('mousedown', (e) => {
                if (e.target.tagName === 'BUTTON') return;
                bringPanelToFront(this.container);
                this.isDragging = true;

                // Switch from transform-based centering to explicit coordinates
                const rect = this.container.getBoundingClientRect();
                this.container.style.transform = 'none';
                this.container.style.top = `${rect.top}px`;
                this.container.style.left = `${rect.left}px`;

                this.dragOffset = {
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                };
                header.style.cursor = 'grabbing';
                e.preventDefault();
            });

            this.dragMoveHandler = (e) => {
                if (!this.isDragging) return;

                movePopup(this.container, e, this.dragOffset);
            };

            this.dragUpHandler = () => {
                if (!this.isDragging) return;
                this.isDragging = false;
                header.style.cursor = 'grab';
            };

            document.addEventListener('mousemove', this.dragMoveHandler);
            document.addEventListener('mouseup', this.dragUpHandler);
        }

        /**
         * Remove popup from DOM and clean up event listeners
         */
        _teardown() {
            if (this.dragMoveHandler) {
                document.removeEventListener('mousemove', this.dragMoveHandler);
                this.dragMoveHandler = null;
            }
            if (this.dragUpHandler) {
                document.removeEventListener('mouseup', this.dragUpHandler);
                this.dragUpHandler = null;
            }
            if (this.clickOutsideHandler) {
                document.removeEventListener('mousedown', this.clickOutsideHandler);
                this.clickOutsideHandler = null;
            }

            if (this.container) {
                unregisterFloatingPanel(this.container);
                this.container.remove();
                this.container = null;
            }

            this.isDragging = false;
        }
    }

    const mentionPopup = new MentionPopup();

    /**
     * Notification Message Formatter
     * Renders `infoNotification.*` WebSocket messages (see features/chat/notification-log.js) into
     * readable text. Templates live in the locale tables under the `notificationFormatter` namespace
     * (see src/locales/en.js) and are copied from the game client's own i18n bundle (English):
     * update these templates when the game changes message keys. Nested names use the live
     * game-i18n bridge with detail-map and humanized HRID fallbacks.
     */


    /** Variable names whose values are plain quantities, not names/codes/hrids - format with thousand separators. */
    const NUMERIC_VARS = new Set(['count', 'coins', 'filled', 'total', 'minutes', 'level', 'days', 'limit', 'boundary']);

    const CATEGORIES = {
        trading: [
            'boughtItem',
            'soldItem',
            'buyOrderCompleted',
            'sellOrderCompleted',
            'buyListingProgress',
            'sellListingProgress',
            'listingPegged',
        ],
        guild: [
            'guildCreated',
            'guildDisbanded',
            'guildLeft',
            'guildPromotedTo',
            'guildDemotedTo',
            'guildLeadershipPassed',
            'guildMemberPromoted',
            'guildMemberDemoted',
            'guildMessagePinned',
            'guildKicked',
            'kickedGuildMember',
            'guildInvited',
            'guildInviteSent',
            'guildInviteCanceled',
            'guildJoined',
            'guildInviteDeclined',
            'guildApplicationSent',
            'guildApplicationAccepted',
            'guildTrialStarted',
        ],
        party: [
            'partyCreated',
            'partyOptionsSaved',
            'partyOpenForRecruiting',
            'partyLeadershipChanged',
            'partyJoined',
            'readyToBattle',
            'notReadyToBattle',
            'partyDisbanded',
            'partyLeft',
            'partyKicked',
            'partyMemberKicked',
        ],
        progression: ['characterLeveledUp', 'achievementCompleted'],
        house: ['houseConstructed'],
        social: [
            'addedFriend',
            'removedFriend',
            'blockedCharacter',
            'unblockedCharacter',
            'chatReportSubmitted',
            'nameChanged',
        ],
        cosmetic: [
            'chatIconUnlocked',
            'nameColorUnlocked',
            'avatarUnlocked',
            'avatarOutfitUnlocked',
            'avatarBackgroundUnlocked',
            'avatarBorderUnlocked',
        ],
        loadout: ['loadoutCreated', 'loadoutUpdated', 'setupImportedToLoadout', 'loadoutEquipped', 'loadoutDeleted'],
        purchases: [
            'upgradePurchased',
            'cowbellPurchaseCompleted',
            'mooPassPurchaseCompleted',
            'mooPassGranted',
            'steamCheckoutRequested',
            'creatorCodeSet',
        ],
        community: ['communityBuffAdded'],
        referral: ['referralJoined', 'newReferralBonus'],
        labyrinth: ['labyrinthShroudFailed'],
        other: ['updateSuccessful'],
    };

    const KEY_TO_CATEGORY = new Map();
    for (const [category, keys] of Object.entries(CATEGORIES)) {
        for (const key of keys) {
            KEY_TO_CATEGORY.set(key, category);
        }
    }

    /**
     * English fallbacks for the game translator. Chat icons and name colors lack detail-map names.
     */
    const NESTED_TABLE_LOOKUPS = {
        itemNames: (hrid) => dataManager.getItemDetails(hrid)?.name ?? '',
        houseRoomNames: (hrid) => dataManager.getInitClientData()?.houseRoomDetailMap?.[hrid]?.name ?? '',
        buyableUpgradeNames: (hrid) => dataManager.getInitClientData()?.buyableUpgradeDetailMap?.[hrid]?.name ?? '',
        communityBuffTypeNames: (hrid) => dataManager.getInitClientData()?.communityBuffTypeDetailMap?.[hrid]?.name ?? '',
        guildCharacterRoleNames: (role) => dataManager.getInitClientData()?.guildCharacterRoleDetailMap?.[role]?.name ?? '',
        skillNames: (hrid) => dataManager.getInitClientData()?.skillDetailMap?.[hrid]?.name ?? '',
        achievementNames: (hrid) => dataManager.getInitClientData()?.achievementDetailMap?.[hrid]?.name ?? '',
        chatIconNames: () => '',
        nameColorNames: () => '',
    };

    /**
     * Turn a hrid (or any slash/underscore-separated identifier) into a readable label.
     * Last resort for unresolved nested names. Unknown message keys use humanizeCamelCase.
     * @param {string} value
     * @returns {string}
     */
    function humanizeHrid(value) {
        const tail =
            String(value ?? '')
                .split('/')
                .pop() || '';
        return tail
            .split('_')
            .filter(Boolean)
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    }

    /**
     * Turn a camelCase message key (e.g. "soldItem") into a readable label ("Sold Item").
     * Used only as a last resort when a message key has no known template.
     * @param {string} key
     * @returns {string}
     */
    function humanizeCamelCase(key) {
        const spaced = String(key ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2');
        return spaced.charAt(0).toUpperCase() + spaced.slice(1);
    }

    /**
     * Resolve a single `$t(table.{{var}})` reference to a display name.
     * @param {string} tableName
     * @param {string} rawValue
     * @returns {string}
     */
    function resolveNestedName(tableName, rawValue) {
        const lookup = NESTED_TABLE_LOOKUPS[tableName];
        const resolved = lookup ? translateGameName(tableName, rawValue, lookup(rawValue)) : null;
        return resolved || humanizeHrid(rawValue);
    }

    /**
     * Format an `infoNotification.*` WebSocket message into readable text.
     * @param {string} message - e.g. "infoNotification.soldItem"
     * @param {Array<{name: string, data: string}>} variables
     * @returns {string}
     */
    function formatNotificationMessage(message, variables) {
        const key = String(message || '').replace(/^infoNotification\./, '');

        const varMap = {};
        for (const variable of variables || []) {
            if (variable && variable.name !== undefined) {
                varMap[variable.name] = variable.data;
            }
        }

        const templateKey = `notificationFormatter.${key}`;
        const template = i18n.t(templateKey);
        if (!template || template === templateKey) {
            // Unrecognized key (e.g. a new game update added one): still show something useful
            // instead of dropping the notification or throwing.
            const parts = Object.entries(varMap).map(([name, data]) => `${name}: ${data}`);
            return `${humanizeCamelCase(key)}${parts.length ? ` (${parts.join(', ')})` : ''}`;
        }

        const withNested = template.replace(/\$t\(([a-zA-Z]+)\.\{\{([a-zA-Z]+)\}\}\)/g, (_match, tableName, varName) =>
            resolveNestedName(tableName, varMap[varName])
        );

        return withNested.replace(/\{\{([a-zA-Z]+)\}\}/g, (_match, varName) => {
            const value = varMap[varName];
            if (value === undefined) {
                return '';
            }
            if (NUMERIC_VARS.has(varName) && value !== '') {
                const number = Number(value);
                if (Number.isFinite(number)) return formatters_js.formatWithSeparator(number);
            }
            return String(value);
        });
    }

    /**
     * Classify a message key into a filter category.
     * @param {string} message - e.g. "infoNotification.soldItem"
     * @returns {string}
     */
    function getNotificationCategory(message) {
        const key = String(message || '').replace(/^infoNotification\./, '');
        return KEY_TO_CATEGORY.get(key) || 'other';
    }

    /**
     * All known filter categories, in a stable display order.
     * @returns {string[]}
     */
    function getAllNotificationCategories() {
        return Object.keys(CATEGORIES);
    }

    /**
     * Notification Log
     * Adds a "Log" tab to the chat panel, logging `infoNotification.*` WebSocket messages
     * (item trades, level-ups, guild events, house construction, purchases, etc.) so they aren't
     * missed once the game's own toast disappears.
     *
     * Tab injection clones a real chat tab button/panel (inheriting the game's own MUI classes
     * instead of a hand-maintained stylesheet that would drift from them) and toggles visibility
     * via one CSS class on the chat panel root - never touching the game's own React tab-selection
     * state, which fights React's own re-render of that state on every render. Any click on a real
     * game tab hands control straight back. This is the same technique the "MWI Community Guild
     * Chat" userscript uses for its own injected tab, adapted to Toolasha's domObserver/storage APIs.
     */


    const ENTRIES_KEY_PREFIX = 'notificationLog_entries';
    const FILTERS_KEY_PREFIX = 'notificationLog_filters';
    const MENTION_CATEGORY = 'mentions';

    const CATEGORY_LABEL_KEYS = {
        trading: 'notificationLog.categoryTrading',
        guild: 'notificationLog.categoryGuild',
        party: 'notificationLog.categoryParty',
        progression: 'notificationLog.categoryProgression',
        house: 'notificationLog.categoryHouse',
        social: 'notificationLog.categorySocial',
        cosmetic: 'notificationLog.categoryCosmetic',
        loadout: 'notificationLog.categoryLoadout',
        purchases: 'notificationLog.categoryPurchases',
        community: 'notificationLog.categoryCommunity',
        referral: 'notificationLog.categoryReferral',
        labyrinth: 'notificationLog.categoryLabyrinth',
        other: 'notificationLog.categoryOther',
        [MENTION_CATEGORY]: 'notificationLog.categoryMentions',
    };

    const CATEGORY_BADGE_COLOR = {
        trading: '#e3b341',
        progression: '#3fb950',
        party: '#bc8cff',
        guild: '#a371f7',
        [MENTION_CATEGORY]: '#58a6ff',
    };
    const TAB_ID = 'mwi-notification-log-tab';
    const PANEL_ID = 'mwi-notification-log-panel';
    const ACTIVE_CLASS = 'mwi-notification-log-active';
    const STYLE_ID$2 = 'mwi-notification-log-css';
    const DEFAULT_MAX_ENTRIES = 100;

    const CSS$2 = `
    #${PANEL_ID} { display: none; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; }
    [class*="GamePage_chatPanel"].${ACTIVE_CLASS} #${PANEL_ID} { display: flex; }
    [class*="GamePage_chatPanel"].${ACTIVE_CLASS} ${selectors_js.GAME.TAB_PANEL}:not(#${PANEL_ID}) { display: none !important; }
    [class*="GamePage_chatPanel"].${ACTIVE_CLASS} [class*="Chat_chatInputContainer"] { display: none !important; }
    [class*="GamePage_chatPanel"].${ACTIVE_CLASS} button[role="tab"].Mui-selected:not(#${TAB_ID}) { opacity: .5; }
    #${PANEL_ID} .mwi-notiflog-filters {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        padding: 6px 8px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.12);
        flex-shrink: 0;
    }
    #${PANEL_ID} .mwi-notiflog-filter { display: flex; align-items: center; gap: 3px; font-size: 11px; cursor: pointer; user-select: none; }
    #${PANEL_ID} .mwi-notiflog-filter input { margin: 0; cursor: pointer; }
    #${PANEL_ID} .mwi-notiflog-clear-all {
        margin-left: auto;
        background: none;
        border: 1px solid rgba(248, 113, 113, 0.4);
        color: #f87171;
        cursor: pointer;
        font-size: 11px;
        padding: 3px 8px;
        border-radius: 3px;
        line-height: 1;
        flex-shrink: 0;
    }
    #${PANEL_ID} .mwi-notiflog-clear-all:hover { background: rgba(248, 113, 113, 0.15); }
    #${PANEL_ID} .mwi-notiflog-list { flex: 1; overflow-y: auto; padding: 4px 8px; }
    #${PANEL_ID} .mwi-notiflog-row {
        display: flex;
        align-items: baseline;
        gap: 4px;
        padding: 3px 2px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.05);
        font-size: 12px;
    }
    #${PANEL_ID} .mwi-notiflog-row-text { flex: 1; }
    #${PANEL_ID} .mwi-notiflog-time { color: #8b949e; margin-right: 6px; }
    #${PANEL_ID} .mwi-notiflog-badge {
        flex-shrink: 0;
        font-size: 0.85em;
        padding: 1px 6px;
        border-radius: 3px;
        border: 1px solid currentColor;
        line-height: 1.4;
    }
    #${PANEL_ID} .mwi-notiflog-empty { color: #8b949e; font-style: italic; padding: 8px; }
    #${PANEL_ID} .mwi-notiflog-delete {
        background: none;
        border: none;
        color: #666;
        cursor: pointer;
        font-size: 12px;
        padding: 0 4px;
        border-radius: 3px;
        line-height: 1.4;
        flex-shrink: 0;
    }
    #${PANEL_ID} .mwi-notiflog-delete:hover { color: #f87171; background: rgba(248, 113, 113, 0.15); }
`;

    function getCharacterScopedKey$1(prefix) {
        const charId = dataManager.getCurrentCharacterId() || 'default';
        return `${prefix}_${charId}`;
    }

    function formatTimestamp(ts) {
        return formatters_js.formatDateTime(new Date(ts));
    }

    // Age-based color ramp for the timestamp (see #774): today is most prominent, fading over the
    // next two days, then settling to the existing muted default. Calendar-day difference (not raw
    // ms/24h) so e.g. 11pm today vs. 1am tomorrow count as different days a few hours apart.
    // Orange-to-muted hue ramp (requested follow-up) rather than gray steps - more distinguishable at
    // a glance. The 3+ day floor stays the existing muted gray (not literal white) - white would read
    // as MORE prominent than the orange "today" tone on this dark theme, inverting the intent.
    const AGE_COLOR_TODAY = '#ffa657';
    const AGE_COLOR_DAY_1 = '#ffc08a';
    const AGE_COLOR_DAY_2 = '#ffe0bd';
    const AGE_COLOR_DEFAULT = '#8b949e'; // 3+ days - matches the CSS base color for .mwi-notiflog-time
    function ageColor(ts, now = Date.now()) {
        const startOfDay = (ms) => {
            const d = new Date(ms);
            d.setHours(0, 0, 0, 0);
            return d.getTime();
        };
        const ageDays = Math.round((startOfDay(now) - startOfDay(ts)) / 86400000);
        if (ageDays <= 0) return AGE_COLOR_TODAY;
        if (ageDays === 1) return AGE_COLOR_DAY_1;
        if (ageDays === 2) return AGE_COLOR_DAY_2;
        return AGE_COLOR_DEFAULT;
    }

    /**
     * All filter categories the Log tab offers, including the "mentions" category which is Log-only
     * (mention-tracker.js's @mention detection, not an infoNotification.* WebSocket message, so it
     * lives outside notification-formatter.js's CATEGORIES).
     * @returns {string[]}
     */
    function getAllLogCategories() {
        return [...getAllNotificationCategories(), MENTION_CATEGORY];
    }

    /**
     * Resolve the filter category for a log entry - a mention entry is always "mentions",
     * everything else is an infoNotification.* message resolved through the formatter.
     * @param {Object} entry
     * @returns {string}
     */
    function getEntryCategory(entry) {
        return entry.type === 'mention' ? MENTION_CATEGORY : getNotificationCategory(entry.message);
    }

    /**
     * Human-readable label for a filter category, keyed by the same category names
     * notification-formatter.js's CATEGORIES / getAllNotificationCategories() use, plus the
     * Log-only "mentions" category.
     * @param {string} category
     * @returns {string}
     */
    function getCategoryLabel(category) {
        const key = CATEGORY_LABEL_KEYS[category];
        return key ? i18n.t(key) : category;
    }

    /**
     * Badge color per filter category (follow-up to #774) - a small set of categories get a distinct
     * accent, everything else falls back to the same muted tone used for the "system" catch-all.
     * @param {string} category
     * @returns {string}
     */
    function badgeColor(category) {
        return CATEGORY_BADGE_COLOR[category] || '#8b949e';
    }

    /**
     * Render a log entry's display text - a mention entry has no infoNotification.* template, so it
     * is formatted directly from the chat message evidence captured at the time it was mentioned.
     * @param {Object} entry
     * @returns {string}
     */
    function formatEntryText(entry) {
        if (entry.type === 'mention') {
            const channelName =
                translateGameName('chatChannelTypeNames', entry.channel, entry.channelName || '') || entry.channel;
            return i18n.t('notificationLog.mentionedByLine', {
                sender: entry.sName,
                channel: channelName,
                text: entry.text,
            });
        }
        return formatNotificationMessage(entry.message, entry.variables);
    }

    class NotificationLog {
        constructor() {
            this.isInitialized = false;
            this.pendingMentions = null;
            this.entries = [];
            this.activeFilters = new Set(getAllLogCategories());
            this.wsHandler = null;
            this.unregisterObserver = null;
            this.tabButton = null;
            this.panel = null;
            this.listEl = null;
            this.tabActive = false;
            this.pinnedToBottom = true;
            this._ageRefreshInterval = null;
            this._ageDay = null;
            this._rowFormat = null;
            this._gameTabListeners = null;
        }

        async initialize() {
            if (this.isInitialized) return;
            if (!config.getSetting('notificationLog')) return;
            this.isInitialized = true;

            // A switch can disable and restart this singleton during either read. The pending
            // array doubles as the ownership token and keeps early mentions out of the old log.
            const pending = [];
            const entriesKey = getCharacterScopedKey$1(ENTRIES_KEY_PREFIX);
            const maxEntries = this._getMaxEntries();
            this.pendingMentions = pending;
            const [entries, savedFilters] = await Promise.all([
                storage.getJSON(entriesKey, 'settings', []),
                storage.getJSON(getCharacterScopedKey$1(FILTERS_KEY_PREFIX), 'settings', null),
            ]);
            // A switch revokes UI ownership, but already captured mentions still belong
            // in the original character's log. Never resolve their key after the await.
            const merged = pending.length ? pending.concat(entries).slice(0, maxEntries) : entries;
            if (pending.length) this._persistEntries(entriesKey, merged);
            if (this.pendingMentions !== pending) return;
            this.pendingMentions = null;
            this.entries = merged;
            this.activeFilters = new Set(Array.isArray(savedFilters) ? savedFilters : getAllLogCategories());

            dom.addStyles(CSS$2, STYLE_ID$2);

            this.wsHandler = (data) => this._onInfoMessage(data);
            webSocketHook.on('info', this.wsHandler);

            this.unregisterObserver = domObserver.onClass('NotificationLog', 'Chat_tabsComponentContainer', (container) => {
                this._ensureTabInjected(container);
            });

            const existing = document.querySelector('[class*="Chat_tabsComponentContainer"]');
            if (existing) this._ensureTabInjected(existing);
        }

        disable() {
            if (this.wsHandler) {
                webSocketHook.off('info', this.wsHandler);
                this.wsHandler = null;
            }
            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }
            this._removeTab();
            dom.removeStyles(STYLE_ID$2);
            this._stopAgeRefresh();
            this._gameTabListeners?.abort();
            this._gameTabListeners = null;
            this.pendingMentions = null;
            this.entries = [];
            this.pinnedToBottom = true;
            this.isInitialized = false;
        }

        _getMaxEntries() {
            const raw = parseInt(config.getSettingValue('notificationLog_maxEntries'), 10);
            return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MAX_ENTRIES;
        }

        /**
         * Handle a captured `type: "info"` WebSocket message.
         * @param {Object} data
         */
        _onInfoMessage(data) {
            const message = data?.message;
            if (!message) return;

            this._addEntry({
                timestamp: Date.now(),
                message,
                variables: Array.isArray(data.variables) ? data.variables : [],
            });
        }

        /**
         * Log an @mention detected by mention-tracker.js. Kept as its own method (rather than
         * subscribing to chat_message_received directly) so mention detection stays single-sourced in
         * mention-tracker.js - this only mirrors what it already found, never re-derives it.
         * @param {Object} mention
         * @param {string} mention.channel - Channel HRID
         * @param {string} mention.channelName - Human-readable channel name
         * @param {string} mention.sName - Sender's character name
         * @param {string} mention.text - Full message text
         * @param {number} mention.timestamp - Epoch ms
         */
        logMention({ channel, channelName, sName, text, timestamp }) {
            if (!this.isInitialized) return;

            const entry = { timestamp, type: 'mention', channel, channelName, sName, text };
            if (this.pendingMentions) {
                this.pendingMentions.unshift(entry);
                const maxEntries = this._getMaxEntries();
                if (this.pendingMentions.length > maxEntries) this.pendingMentions.length = maxEntries;
                return;
            }
            this._addEntry(entry);
        }

        /**
         * Add an entry (info notification or mention) to the in-memory log, trim to the configured
         * cap, render immediately, and persist in the background.
         * @param {Object} entry
         */
        _addEntry(entry) {
            this.entries.unshift(entry);

            const maxEntries = this._getMaxEntries();
            const evicted = this.entries.length > maxEntries ? this.entries.splice(maxEntries) : [];
            this._renderList(entry, evicted);

            // storage.setJSON's returned promise only resolves once the debounced write actually
            // flushes (3s by default) - awaiting it here would delay the render above by that long,
            // even though rendering only ever depends on the in-memory `this.entries` array.
            this._persistEntries();
        }

        /* ------------------------------------------------------------ tab injection */

        _ensureTabInjected(container) {
            const root = container.closest('[class*="GamePage_chatPanel"]');
            if (!root) return;

            if (!document.getElementById(TAB_ID)) {
                const flexContainer = container.querySelector(selectors_js.GAME.TABS_FLEX_CONTAINER) || container;
                const template = flexContainer.querySelector('button[role="tab"]');
                if (!template) return;
                this.tabButton = this._createTabButton(template);
                flexContainer.appendChild(this.tabButton);
                this._bindGameTabs(flexContainer);
            }

            if (!document.getElementById(PANEL_ID)) {
                const panelsContainer =
                    root.querySelector(selectors_js.GAME.TAB_PANELS_CONTAINER) || root.querySelector(selectors_js.GAME.TAB_PANEL)?.parentElement;
                if (!panelsContainer) return;

                const template = panelsContainer.querySelector(selectors_js.GAME.TAB_PANEL);
                this.panel = this._createPanel(template);
                panelsContainer.appendChild(this.panel);
                this._renderList();
            }
        }

        _createTabButton(template) {
            // Cloning a real tab inherits the game's exact MUI classes/sizing, which no
            // hand-written class list keeps up with across game updates.
            const button = template.cloneNode(true);
            button.querySelectorAll('span, div').forEach((node) => {
                if (node.querySelector('span, div')) return;
                node.textContent = '';
            });
            const badge = button.querySelector('[class*="MuiBadge-badge"]');
            if (badge) badge.remove();
            const target = button.querySelector('[class*="MuiTab-wrapper"], span, div') || button;
            target.textContent = i18n.t('notificationLog.tabLabel');

            button.id = TAB_ID;
            button.style.minWidth = '0';
            button.setAttribute('role', 'tab');
            button.setAttribute('aria-selected', 'false');
            button.setAttribute('tabindex', '-1');
            button.classList.remove('Mui-selected');
            button.title = i18n.t('notificationLog.tabTooltip');
            button.addEventListener('click', (event) => {
                event.stopPropagation();
                this._activateTab();
            });
            return button;
        }

        _createPanel(template) {
            const panel = document.createElement('div');
            panel.id = PANEL_ID;
            if (template?.className) panel.className = template.className;
            panel.setAttribute('role', 'tabpanel');

            const filtersEl = this._createFilters();
            this.listEl = document.createElement('div');
            this.listEl.className = 'mwi-notiflog-list';

            panel.appendChild(filtersEl);
            panel.appendChild(this.listEl);
            return panel;
        }

        _createFilters() {
            const filtersEl = document.createElement('div');
            filtersEl.className = 'mwi-notiflog-filters';

            for (const category of getAllLogCategories()) {
                const label = document.createElement('label');
                label.className = 'mwi-notiflog-filter';

                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.checked = this.activeFilters.has(category);
                checkbox.addEventListener('change', () => {
                    if (checkbox.checked) {
                        this.activeFilters.add(category);
                    } else {
                        this.activeFilters.delete(category);
                    }
                    storage.setJSON(getCharacterScopedKey$1(FILTERS_KEY_PREFIX), [...this.activeFilters], 'settings');
                    this._renderList();
                });

                const text = document.createElement('span');
                text.textContent = getCategoryLabel(category);

                label.appendChild(checkbox);
                label.appendChild(text);
                filtersEl.appendChild(label);
            }

            const clearAllBtn = document.createElement('button');
            clearAllBtn.className = 'mwi-notiflog-clear-all';
            clearAllBtn.textContent = i18n.t('settings.clearAllButton');
            clearAllBtn.title = i18n.t('notificationLog.clearAllTooltip');
            clearAllBtn.addEventListener('click', () => this._clearAll());
            filtersEl.appendChild(clearAllBtn);

            return filtersEl;
        }

        /**
         * Remove a single entry after the user clicks its X button.
         * @param {Object} entry
         */
        _removeEntry(entry) {
            const index = this.entries.indexOf(entry);
            if (index === -1) return;
            this.entries.splice(index, 1);
            this._persistEntries();
            this._renderList();
        }

        /**
         * Delete every logged notification, after a confirmation prompt.
         */
        _clearAll() {
            if (this.entries.length === 0) return;
            const confirmed = confirm(i18n.t('notificationLog.clearAllConfirm', { count: this.entries.length }));
            if (!confirmed) return;

            this.entries = [];
            this._persistEntries();
            this._renderList();
        }

        _persistEntries(key = getCharacterScopedKey$1(ENTRIES_KEY_PREFIX), entries = this.entries) {
            storage.setJSON(key, entries, 'settings').catch((error) => {
                console.error('[NotificationLog] Failed to persist entries:', error);
            });
        }

        _bindGameTabs(flexContainer) {
            this._gameTabListeners?.abort();
            this._gameTabListeners = new AbortController();
            const { signal } = this._gameTabListeners;
            flexContainer.querySelectorAll('button[role="tab"]').forEach((button) => {
                if (button.id !== TAB_ID) button.addEventListener('click', () => this._deactivateTab(), { signal });
            });
        }

        _activateTab() {
            this.tabActive = true;
            const root = document.querySelector('[class*="GamePage_chatPanel"]');
            if (root) root.classList.add(ACTIVE_CLASS);
            if (this.tabButton) {
                this.tabButton.classList.add('Mui-selected');
                this.tabButton.setAttribute('aria-selected', 'true');
                this.tabButton.setAttribute('tabindex', '0');
            }

            // Entries added while this tab was hidden couldn't be measured for scroll position (see
            // _renderList), so re-sync now that the panel has a real layout box.
            if (this.listEl && this.pinnedToBottom) {
                this.listEl.scrollTop = this.listEl.scrollHeight;
            }

            this._refreshTimestampColors();
            this._startAgeRefresh();
        }

        /**
         * Start the periodic timestamp-color refresh (see #774) while the tab is visible - advances
         * the age-based color ramp as time passes without requiring a new entry to trigger a render.
         */
        _startAgeRefresh() {
            if (this._ageRefreshInterval) return;
            this._ageRefreshInterval = setInterval(() => this._refreshTimestampColors(), 60000);
        }

        _stopAgeRefresh() {
            if (!this._ageRefreshInterval) return;
            clearInterval(this._ageRefreshInterval);
            this._ageRefreshInterval = null;
        }

        _refreshTimestampColors() {
            if (!this.listEl) return;
            const now = Date.now();
            const day = new Date(now).toDateString();
            if (day === this._ageDay) return;
            this._ageDay = day;
            this.listEl.querySelectorAll('.mwi-notiflog-time').forEach((span) => {
                span.style.color = ageColor(Number(span.dataset.ts), now);
            });
        }

        _deactivateTab() {
            if (!this.tabActive) return;
            this.tabActive = false;
            this._stopAgeRefresh();
            const root = document.querySelector('[class*="GamePage_chatPanel"]');
            if (root) root.classList.remove(ACTIVE_CLASS);
            if (this.tabButton) {
                this.tabButton.classList.remove('Mui-selected');
                this.tabButton.setAttribute('aria-selected', 'false');
                this.tabButton.setAttribute('tabindex', '-1');
            }
        }

        _removeTab() {
            this._deactivateTab();
            document.getElementById(TAB_ID)?.remove();
            document.getElementById(PANEL_ID)?.remove();
            this.tabButton = null;
            this.panel = null;
            this.listEl = null;
        }

        /* ------------------------------------------------------------------ rendering */

        _renderList(added = null, evicted = []) {
            if (!this.listEl) return;

            // Keep the DOM current even while hidden, without rebuilding every historical row for
            // each incoming notification. Explicit filter/delete requests and format changes rebuild.
            let language;
            try {
                // Toolasha normalizes both Chinese variants, but the game translates names separately.
                language = window.localStorage.getItem('i18nextLng') || i18n.getLocale();
            } catch {
                language = i18n.getLocale();
            }
            const format = [
                language,
                config.getSettingValue('market_listingDateFormat', 'MM-DD'),
                config.getSettingValue('market_listingTimeFormat', '24hour'),
            ].join('|');
            const incremental = added && format === this._rowFormat;
            const category = added && getEntryCategory(added);
            const showAdded = added && this.activeFilters.has(category);
            const removeCount = evicted.filter((entry) => this.activeFilters.has(getEntryCategory(entry))).length;
            if (incremental && !showAdded && !removeCount) return;

            // Hidden panels report zero dimensions. Preserve the last real scroll state until activation.
            if (this.tabActive) {
                this.pinnedToBottom = this.listEl.scrollHeight - this.listEl.scrollTop - this.listEl.clientHeight < 4;
            }

            if (incremental) {
                this._refreshTimestampColors();
                // Stored newest-first, rendered oldest-first. Evicted visible rows are always a prefix.
                for (let i = 0; i < removeCount; i++) this.listEl.firstElementChild?.remove();
                if (showAdded) {
                    const first = this.listEl.firstElementChild;
                    if (first?.classList.contains('mwi-notiflog-empty')) first.remove();
                    this.listEl.appendChild(this._createRow(added, category));
                }
            } else {
                const fragment = document.createDocumentFragment();
                for (let i = this.entries.length - 1; i >= 0; i--) {
                    const entry = this.entries[i];
                    const entryCategory = getEntryCategory(entry);
                    if (this.activeFilters.has(entryCategory)) fragment.appendChild(this._createRow(entry, entryCategory));
                }
                this.listEl.replaceChildren(fragment);
                this._rowFormat = format;
                this._ageDay = new Date().toDateString();
            }

            if (!this.listEl.firstElementChild) {
                const empty = document.createElement('div');
                empty.className = 'mwi-notiflog-empty';
                empty.textContent = i18n.t('notificationLog.noEntriesMatchFilters');
                this.listEl.appendChild(empty);
            }

            if (this.tabActive && this.pinnedToBottom) this.listEl.scrollTop = this.listEl.scrollHeight;
        }

        _createRow(entry, category) {
            const row = document.createElement('div');
            row.className = 'mwi-notiflog-row';

            const time = document.createElement('span');
            time.className = 'mwi-notiflog-time';
            time.textContent = formatTimestamp(entry.timestamp);
            time.dataset.ts = String(entry.timestamp);
            time.style.color = ageColor(entry.timestamp);

            const badge = document.createElement('span');
            badge.className = 'mwi-notiflog-badge';
            badge.textContent = getCategoryLabel(category);
            badge.style.color = badgeColor(category);

            const text = document.createElement('span');
            text.className = 'mwi-notiflog-row-text';
            text.textContent = formatEntryText(entry);

            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'mwi-notiflog-delete';
            deleteBtn.textContent = '✕';
            deleteBtn.title = i18n.t('notificationLog.deleteEntryTooltip');
            deleteBtn.addEventListener('click', () => this._removeEntry(entry));

            row.appendChild(time);
            row.appendChild(badge);
            row.appendChild(text);
            row.appendChild(deleteBtn);
            return row;
        }
    }

    const notificationLog = new NotificationLog();

    /**
     * Mention Tracker
     * Tracks @mentions across all chat channels and displays badge counts on chat tabs
     */


    class MentionTracker {
        constructor() {
            this.initialized = false;
            this.mentionLog = new Map(); // channel -> Array<{ sName, m, t }>
            this.mentionPattern = null;
            this.onTabClick = (event) => this.clearMentions(event.currentTarget.dataset.mentionChannel);
            this.handlers = {};
            this.unregisterObserver = null;
        }

        /**
         * Initialize the mention tracker
         */
        async initialize() {
            if (this.initialized) return;

            if (!config.getSetting('chat_mentionTracker')) {
                return;
            }

            const name = dataManager.getCurrentCharacterName();
            if (!name) return;
            this.mentionPattern = new RegExp(`@${this.escapeRegex(name)}\\b`, 'i');
            this.initialized = true;

            this.handlers.chatMessage = (data) => this.onChatMessage(data);
            webSocketHook.on('chat_message_received', this.handlers.chatMessage);

            // Observe chat tabs to inject badges and add click handlers
            this.unregisterObserver = domObserver.onClass(
                'MentionTracker',
                'Chat_tabsComponentContainer',
                (tabsContainer) => {
                    this.setupTabBadges(tabsContainer);
                }
            );

            const existingTabs = document.querySelector('[class*="Chat_tabsComponentContainer"]');
            if (existingTabs) {
                this.setupTabBadges(existingTabs);
            }
        }

        /**
         * Handle incoming chat message
         * @param {Object} data - WebSocket message data
         */
        onChatMessage(data) {
            const message = data.message;
            if (!message) return;

            // Skip system messages
            if (message.isSystemMessage || !message.sName) return;

            const text = message.m || '';
            const channel = message.chan || '';

            if (this.isMentioned(text)) {
                const log = this.mentionLog.get(channel) || [];
                log.push({ sName: message.sName, m: text, t: message.t });
                this.mentionLog.set(channel, log);
                this.updateBadge(channel);

                notificationLog.logMention({
                    channel,
                    channelName: this.getChannelDisplayName(channel),
                    sName: message.sName,
                    text,
                    timestamp: message.t ? new Date(message.t).getTime() : Date.now(),
                });
            }
        }

        /**
         * Check if the message mentions the current player
         * @param {string} text - Message text
         * @returns {boolean} True if mentioned
         */
        isMentioned(text) {
            if (!this.mentionPattern || typeof text !== 'string' || !text.includes('@')) return false;
            return this.mentionPattern.test(text);
        }

        /**
         * Escape special regex characters
         * @param {string} str - String to escape
         * @returns {string} Escaped string
         */
        escapeRegex(str) {
            return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }

        /**
         * Get display name for a channel
         * @param {string} channel - Channel HRID
         * @returns {string} Display name
         */
        getChannelDisplayName(channel) {
            // Prefer the game's own chat-channel label: identical to the in-game chat tab
            // names, covers every channel (general/moderator/trade/...) and future ones
            // without per-language maintenance. Returns the fallback when the game i18n
            // instance is unavailable or the key is missing.
            const gameName = translateGameName('chatChannelTypeNames', channel, null);
            if (gameName) return gameName;

            // Legacy Toolasha labels: cover pre-data-load rendering and the dead
            // '/chat_channel_types/global' hrid left over from older builds.
            const channelMap = {
                '/chat_channel_types/party': i18n.t('mentionTracker.channelParty'),
                '/chat_channel_types/guild': i18n.t('mentionTracker.channelGuild'),
                '/chat_channel_types/local': i18n.t('mentionTracker.channelLocal'),
                '/chat_channel_types/whisper': i18n.t('mentionTracker.channelWhisper'),
                '/chat_channel_types/global': i18n.t('mentionTracker.channelGlobal'),
            };

            return channelMap[channel] || channel;
        }

        /**
         * Setup badges and click handlers on chat tabs
         * @param {HTMLElement} tabsContainer - The tabs container element
         */
        setupTabBadges(tabsContainer) {
            const tabButtons = tabsContainer.querySelectorAll('.MuiButtonBase-root');

            for (const button of tabButtons) {
                const tabName = button.textContent?.trim();
                if (!tabName) continue;

                const channel = this.getChannelFromTabName(tabName);
                if (!channel) continue;

                // Store reference to button for this channel
                button.dataset.mentionChannel = channel;

                // Ensure button has relative positioning for badge
                if (getComputedStyle(button).position === 'static') {
                    button.style.position = 'relative';
                }

                // Clicking the tab itself clears the mention badge for that channel
                button.addEventListener('click', this.onTabClick);

                this.updateBadgeForButton(button, channel);
            }
        }

        /**
         * Get channel HRID from tab display name
         * @param {string} tabName - Tab display name (may have number suffix like "General2")
         * @returns {string|null} Channel HRID
         */
        getChannelFromTabName(tabName) {
            // Strip trailing numbers (unread counts) from tab name
            const cleanName = tabName.replace(/\d+$/, '');

            // Resolve against the game's channel data, matching both the English
            // data name and the localized tab label (chatChannelTypeNames namespace),
            // so non-English clients resolve channels too.
            const resolved = getChatChannelHridFromName(cleanName);
            if (resolved) return resolved;

            // Fallback for before chat channel data has loaded: legacy English table.
            const nameMap = {
                Party: '/chat_channel_types/party',
                Guild: '/chat_channel_types/guild',
                Local: '/chat_channel_types/local',
                Whisper: '/chat_channel_types/whisper',
                Global: '/chat_channel_types/general',
                General: '/chat_channel_types/general',
                Trade: '/chat_channel_types/trade',
                Beginner: '/chat_channel_types/beginner',
                Recruit: '/chat_channel_types/recruit',
                Ironcow: '/chat_channel_types/ironcow',
                Mod: '/chat_channel_types/moderator',
            };
            return nameMap[cleanName] || null;
        }

        /**
         * Update badge display for a channel
         * @param {string} channel - Channel HRID
         */
        updateBadge(channel) {
            const selector = `[class*="Chat_tabsComponentContainer"] .MuiButtonBase-root[data-mention-channel="${channel}"]`;
            const button = document.querySelector(selector);

            if (button) {
                this.updateBadgeForButton(button, channel);
            }
        }

        /**
         * Update badge on a specific button
         * @param {HTMLElement} button - Tab button element
         * @param {string} channel - Channel HRID
         */
        updateBadgeForButton(button, channel) {
            const count = (this.mentionLog.get(channel) || []).length;

            // Find the MuiBadge-root wrapper inside the button (where game puts its badge)
            const badgeRoot = button.querySelector('.MuiBadge-root');
            const container = badgeRoot || button;

            // Find or create badge
            let badge = container.querySelector('.mwi-mention-badge');

            if (count === 0) {
                if (badge) {
                    badge.remove();
                }
                return;
            }

            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'mwi-mention-badge';
                badge.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                transform: translate(-6px, -6px);
                min-width: 12px;
                height: 12px;
                padding: 0 3px;
                border-radius: 6px;
                font-family: Roboto, Helvetica, Arial, sans-serif;
                font-size: 9px;
                font-weight: 500;
                line-height: 12px;
                text-align: center;
                box-sizing: border-box;
                z-index: 1;
                background-color: #d32f2f;
                color: #e7e7e7;
                cursor: pointer;
            `;
                badge.addEventListener('click', (e) => {
                    e.stopPropagation(); // Prevent tab switch
                    const mentions = this.mentionLog.get(channel) || [];
                    const displayName = this.getChannelDisplayName(channel);
                    mentionPopup.open(mentions, displayName, () => this.clearMentions(channel));
                });
                container.appendChild(badge);
            }

            const label = count > 99 ? '99+' : count.toString();
            if (badge.textContent !== label) badge.textContent = label;
        }

        /**
         * Clear mention count for a channel
         * @param {string} channel - Channel HRID
         */
        clearMentions(channel) {
            if (this.mentionLog.delete(channel)) {
                this.updateBadge(channel);
            }
        }

        /**
         * Cleanup the mention tracker
         */
        disable() {
            if (this.handlers.chatMessage) {
                webSocketHook.off('chat_message_received', this.handlers.chatMessage);
                this.handlers.chatMessage = null;
            }

            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }

            mentionPopup.close();

            document.querySelectorAll('.mwi-mention-badge').forEach((el) => el.remove());

            document.querySelectorAll('[data-mention-channel]').forEach((button) => {
                button.removeEventListener('click', this.onTabClick);
            });
            this.mentionPattern = null;
            this.mentionLog.clear();

            this.initialized = false;
        }
    }

    const mentionTracker = new MentionTracker();

    /**
     * Chat Block List
     * Maintains an in-memory set of blocked player names sourced from the game's
     * blockedCharacterMap, kept current via init_character_data and
     * character_blocks_updated WebSocket events.
     *
     * Used by pop-out-chat.js to filter blocked messages before buffering or relay.
     */


    class ChatBlockList {
        constructor() {
            this.isInitialized = false;
            this.blockedNames = new Set();
            this.syncBlockedNames = (data) => this._syncFromMap(data?.blockedCharacterMap);
        }

        /**
         * Initialize the block list — seed from current character data, then register WS listeners.
         */
        initialize() {
            if (this.isInitialized) {
                return;
            }

            this.isInitialized = true;

            // Seed from already-received init_character_data (the WS event fires before features initialize)
            this._syncFromMap(dataManager.getBlockedCharacterMap());

            webSocketHook.on('init_character_data', this.syncBlockedNames);
            webSocketHook.on('character_blocks_updated', this.syncBlockedNames);
        }

        /**
         * Disable the block list — unregister WS listeners and clear state.
         */
        disable() {
            webSocketHook.off('init_character_data', this.syncBlockedNames);
            webSocketHook.off('character_blocks_updated', this.syncBlockedNames);

            this.blockedNames.clear();
            this.isInitialized = false;
        }

        /**
         * Check if a player name is blocked.
         * @param {string} name - Player name to check
         * @returns {boolean}
         */
        isBlocked(name) {
            if (!name) {
                return false;
            }

            return this.blockedNames.has(name.toLowerCase());
        }

        /**
         * Replace the in-memory blocked names set from a blockedCharacterMap object.
         * @param {Object|null|undefined} map - { [characterId]: name } map from WS
         * @private
         */
        _syncFromMap(map) {
            this.blockedNames = new Set(Object.values(map || {}).map((n) => n.toLowerCase()));
        }
    }

    const chatBlockList = new ChatBlockList();

    var chatBlockList$1 = {
        name: 'Chat Block List',
        initialize: () => chatBlockList.initialize(),
        cleanup: () => chatBlockList.disable(),
    };

    /**
     * Pop-Out Chat Window
     * Opens game chat in a separate browser window with multi-channel split-pane support.
     * Game tab relays WebSocket messages via BroadcastChannel; pop-out is a pure UI shell.
     */


    const RELAY_CHANNEL = 'mwi-chat-relay';
    const SEND_CHANNEL = 'mwi-chat-send';
    const MAX_BUFFER = 500;
    const PING_INTERVAL_MS = 10_000;

    const CHANNELS = [
        { hrid: '/chat_channel_types/general', name: 'General' },
        { hrid: '/chat_channel_types/trade', name: 'Trade' },
        { hrid: '/chat_channel_types/global', name: 'Global' },
        { hrid: '/chat_channel_types/local', name: 'Local' },
        { hrid: '/chat_channel_types/help', name: 'Help' },
        { hrid: '/chat_channel_types/party', name: 'Party' },
        { hrid: '/chat_channel_types/guild', name: 'Guild' },
        { hrid: '/chat_channel_types/whisper', name: 'Whisper' },
        { hrid: '/chat_channel_types/beginner', name: 'Beginner' },
        { hrid: '/chat_channel_types/recruit', name: 'Recruit' },
        { hrid: '/chat_channel_types/ironcow', name: 'Ironcow' },
        { hrid: '/chat_channel_types/russian', name: 'Русский' },
        { hrid: '/chat_channel_types/chinese', name: '中文' },
        { hrid: '/chat_channel_types/korean', name: '한국어' },
        { hrid: '/chat_channel_types/japanese', name: '日本語' },
        { hrid: '/chat_channel_types/portuguese', name: 'Português' },
        { hrid: '/chat_channel_types/spanish', name: 'Español' },
        { hrid: '/chat_channel_types/french', name: 'Français' },
        { hrid: '/chat_channel_types/german', name: 'Deutsch' },
    ];

    const CHANNEL_NAME_MAP = Object.fromEntries(CHANNELS.map((c) => [c.hrid, c.name]));

    const SKILL_HRID_TO_NAME = {
        '/skills/total_level': 'Total Level',
        '/skills/milking': 'Milking',
        '/skills/foraging': 'Foraging',
        '/skills/woodcutting': 'Woodcutting',
        '/skills/cheesesmithing': 'Cheesesmithing',
        '/skills/crafting': 'Crafting',
        '/skills/tailoring': 'Tailoring',
        '/skills/cooking': 'Cooking',
        '/skills/brewing': 'Brewing',
        '/skills/alchemy': 'Alchemy',
        '/skills/enhancing': 'Enhancing',
        '/skills/stamina': 'Stamina',
        '/skills/intelligence': 'Intelligence',
        '/skills/attack': 'Attack',
        '/skills/melee': 'Melee',
        '/skills/defense': 'Defense',
        '/skills/ranged': 'Ranged',
        '/skills/magic': 'Magic',
    };

    function chatSkillName(hrid) {
        return getSkillName(hrid, SKILL_HRID_TO_NAME[hrid] || hrid.split('/').pop().replace(/_/g, ' '));
    }

    function chatItemName(hrid) {
        return getItemName(hrid, dataManager.getItemDetails(hrid)?.name || hrid.split('/').pop().replace(/_/g, ' '));
    }

    function chatItemLabel(link) {
        const enhancement = link.itemEnhancementLevel > 0 ? ` +${link.itemEnhancementLevel}` : '';
        const count = link.itemCount > 1 ? ` ×${link.itemCount}` : '';
        return `${chatItemName(link.itemHrid)}${enhancement}${count}`;
    }

    /**
     * Resolve a system message with systemMetadata into a human-readable string.
     * @param {string} messageKey - e.g. "systemChatMessage.characterLeveledUp"
     * @param {Object} meta - Parsed systemMetadata
     * @returns {string|null} Rendered string, or null if unrecognized
     */
    function resolveSystemMessage(messageKey, meta) {
        if (messageKey === 'systemChatMessage.characterLeveledUp') {
            const skillName = chatSkillName(meta.skillHrid);
            return i18n.t('popOutChat.levelUpMessage', { name: meta.name, skillName, level: meta.level });
        }
        return null;
    }

    /**
     * Resolve a single linksMetadata link entry to a display string.
     * @param {Object} link
     * @returns {string}
     */
    function resolveLink(link) {
        if (link.linkType === '/chat_link_types/market_listing') {
            const item = chatItemLabel(link);
            const price = formatters_js.formatKMB(link.price);
            const side = link.isSell ? i18n.t('popOutChat.marketLinkSellLabel') : i18n.t('popOutChat.marketLinkBuyLabel');
            return `[${item} @ ${price} ${side}]`;
        }
        if (link.linkType === '/chat_link_types/item') {
            return `[${chatItemLabel(link)}]`;
        }
        if (link.linkType === '/chat_link_types/ability') {
            const abilityDetails = dataManager.getInitClientData()?.abilityDetailMap?.[link.abilityHrid];
            const fallbackName = abilityDetails?.name || link.abilityHrid.split('/').pop().replace(/_/g, ' ');
            const abilityName = getAbilityName(link.abilityHrid, fallbackName);
            return `[${abilityName} ${i18n.t('popOutChat.levelAbbreviation')}${link.abilityLevel}]`;
        }
        if (link.linkType === '/chat_link_types/skill') {
            const skillName = chatSkillName(link.skillHrid);
            return `[${skillName} ${i18n.t('popOutChat.levelAbbreviation')}${link.skillLevel}]`;
        }
        if (link.linkType === '/chat_link_types/party') {
            const actionDetails = dataManager.getActionDetails(link.partyActionHrid);
            const fallbackName = actionDetails?.name || link.partyActionHrid.split('/').pop().replace(/_/g, ' ');
            const zoneName = getActionName(link.partyActionHrid, fallbackName);
            const tier = ` T${link.partyDifficultyTier ?? 0}`;
            return `[${i18n.t('popOutChat.partyLinkLabel')} ${zoneName}${tier}]`;
        }
        if (link.linkType === '/chat_link_types/collection') {
            const itemName = chatItemName(link.itemHrid);
            return `[${i18n.t('popOutChat.collectionLinkLabel')} ${itemName} ×${formatters_js.formatKMB(link.itemCount)}]`;
        }
        if (link.linkType === '/chat_link_types/bestiary') {
            const monsterDetails = dataManager.getInitClientData()?.combatMonsterDetailMap?.[link.monsterHrid];
            const fallbackName = monsterDetails?.name || link.monsterHrid.split('/').pop().replace(/_/g, ' ');
            const monsterName = getMonsterName(link.monsterHrid, fallbackName);
            return `[${i18n.t('popOutChat.bestiaryLinkLabel')} ${monsterName} ×${link.monsterCount}]`;
        }
        // Fallback: humanize the HRID
        return `[${link.linkType.split('/').pop().replace(/_/g, ' ')}]`;
    }

    /**
     * Resolve a raw WebSocket message into a serializable relay object.
     * @param {Object} message - Raw message from chat_message_received
     * @returns {Object}
     */
    function resolveMessage(message) {
        let renderedLinks = [];
        if (message.linksMetadata) {
            try {
                const links = JSON.parse(message.linksMetadata);
                renderedLinks = links.map(resolveLink);
            } catch {
                // ignore malformed linksMetadata
            }
        }

        let resolvedText = message.m || '';
        if (message.isSystemMessage && message.systemMetadata) {
            try {
                const meta = JSON.parse(message.systemMetadata);
                const rendered = resolveSystemMessage(message.m || '', meta);
                if (rendered !== null) {
                    resolvedText = rendered;
                }
            } catch {
                // ignore malformed systemMetadata
            }
        }

        return {
            type: 'chat_message',
            channel: message.chan || '',
            sName: message.sName || '',
            m: resolvedText,
            t: message.t || '',
            isSystem: !!message.isSystemMessage,
            renderedLinks,
        };
    }

    class PopOutChat {
        constructor() {
            this.relayChannel = null;
            this.sendChannel = null;
            this.popoutWindow = null;
            this.messageBuffer = new Map(); // hrid → Array<resolved message>
            this.discoveredChannels = new Map(); // hrid → {hrid, name} for channels seen via messages but not in DOM
            this.wsHandler = null;
            this.initialized = false;
            this.timerRegistry = timerRegistry_js.createTimerRegistry();
            this.pendingSendTimers = new Set();
            this.unregisterObserver = null;
            this.popoutBtn = null;
        }

        /**
         * Initialize the pop-out chat feature.
         */
        async initialize() {
            if (this.initialized) return;
            if (!config.getSetting('chat_popOut')) return;

            this.initialized = true;

            // Set up BroadcastChannels
            this.relayChannel = new BroadcastChannel(RELAY_CHANNEL);
            this.sendChannel = new BroadcastChannel(SEND_CHANNEL);

            // Listen for messages from pop-out
            this.sendChannel.onmessage = ({ data }) => this._onSendChannelMessage(data);

            // Listen for incoming chat messages from WebSocket
            this.wsHandler = (data) => this._onChatMessage(data);
            webSocketHook.on('chat_message_received', this.wsHandler);

            // Start keepalive ping
            const pingTimer = setInterval(() => {
                this.relayChannel?.postMessage({ type: 'ping' });
            }, PING_INTERVAL_MS);
            this.timerRegistry.registerInterval(pingTimer);

            // Inject pop-out button next to the ▼ collapse button in the chat tabs row
            this.unregisterObserver = domObserver.onClass('PopOutChat', 'Chat_tabsComponentContainer', (container) => {
                const parent = container.parentElement;
                if (parent) this._injectButton(parent);
            });

            // Handle existing container
            const existing = document.querySelector('[class*="Chat_tabsComponentContainer"]');
            if (existing?.parentElement) this._injectButton(existing.parentElement);
        }

        /**
         * Inject the pop-out button next to the overflow arrow in the chat tabs row.
         * @param {HTMLElement} container - parent of Chat_tabsComponentContainer
         */
        _injectButton(container) {
            if (container.querySelector('[data-mwi-popout-chat]')) return;

            const btn = document.createElement('button');
            btn.setAttribute('data-mwi-popout-chat', 'true');
            btn.textContent = '⧉';
            btn.title = i18n.t('popOutChat.popoutButtonTooltip');
            btn.style.cssText = `
            padding: 2px 6px;
            font-size: 13px;
            background: none;
            color: #8b949e;
            border: none;
            cursor: pointer;
            user-select: none;
            flex-shrink: 0;
            line-height: 1;
            opacity: 0.75;
        `;
            btn.addEventListener('mouseenter', () => (btn.style.opacity = '1'));
            btn.addEventListener('mouseleave', () => (btn.style.opacity = '0.75'));
            btn.addEventListener('click', () => this._openPopout());

            // Insert into the same parent as the expandCollapseButton, after it
            const collapseBtn = container.querySelector('[class*="TabsComponent_expandCollapseButton"]');
            if (collapseBtn?.parentElement) {
                collapseBtn.parentElement.insertBefore(btn, collapseBtn.nextSibling);
            } else {
                // Fallback: append to the tabsComponentContainer
                const tabsContainer = container.querySelector('[class*="Chat_tabsComponentContainer"]') || container;
                tabsContainer.appendChild(btn);
            }

            this.popoutBtn = btn;
        }

        /**
         * Handle an incoming chat_message_received WebSocket event.
         * @param {Object} data
         */
        _onChatMessage(data) {
            const message = data?.message;
            if (!message || !message.chan) return;

            // Filtering precedes metadata parsing and localization, including for the history buffer.
            if (!message.isSystemMessage && chatBlockList.isBlocked(message.sName)) return;
            const resolved = resolveMessage(message);

            // Track channels seen via messages that aren't in the hardcoded list
            if (!Object.hasOwn(CHANNEL_NAME_MAP, resolved.channel) && !this.discoveredChannels.has(resolved.channel)) {
                const name = resolved.channel
                    .split('/')
                    .pop()
                    .replace(/_/g, ' ')
                    .replace(/\b\w/g, (c) => c.toUpperCase());
                this.discoveredChannels.set(resolved.channel, { hrid: resolved.channel, name });
                // Notify pop-out of the updated channel list
                if (this.relayChannel) {
                    this.relayChannel.postMessage({ type: 'channels_updated', channels: this._getLiveChannels() });
                }
            }

            // Buffer the message
            if (!this.messageBuffer.has(resolved.channel)) {
                this.messageBuffer.set(resolved.channel, []);
            }
            const buf = this.messageBuffer.get(resolved.channel);
            buf.push(resolved);
            if (buf.length > MAX_BUFFER) buf.shift();

            // Relay to pop-out if open
            if (this.relayChannel) {
                this.relayChannel.postMessage(resolved);
            }
        }

        /**
         * Handle messages received from the pop-out window.
         * @param {Object} data
         */
        _onSendChannelMessage(data) {
            if (!data?.type) return;

            if (data.type === 'ready') {
                this._sendInit();
            } else if (data.type === 'send') {
                this._executeSend(data.channel, data.text);
            }
        }

        /**
         * Read the currently visible channel tabs from the game DOM.
         * Falls back to the hardcoded CHANNELS list if the DOM isn't ready.
         * @returns {Array<{hrid: string, name: string}>}
         */
        _getLiveChannels() {
            const tabButtons = Array.from(
                document.querySelectorAll('[class*="Chat_tabsComponentContainer"] button[role="tab"]')
            );

            let domChannels;
            if (tabButtons.length === 0) {
                domChannels = CHANNELS;
            } else {
                domChannels = tabButtons
                    .map((btn) => {
                        const hrid = btn.getAttribute('data-mention-channel');
                        const name = btn.textContent?.trim().replace(/\d+$/, '').trim();
                        if (!name) return null;
                        if (hrid) return { hrid, name };
                        // Tab without data-mention-channel: resolve the HRID from the tab's
                        // display name via the game's channel data (English or localized),
                        // since the hardcoded CHANNELS list is English-only and stale.
                        const known = getChatChannelHridFromName(name);
                        if (known) return { hrid: known, name };
                        const discovered = Array.from(this.discoveredChannels.values()).find((c) => c.name === name);
                        if (discovered) return { hrid: discovered.hrid, name };
                        return { hrid: `__label__/${name}`, name };
                    })
                    .filter(Boolean);
            }

            // Merge in discovered channels only if they correspond to a visible tab name
            const visibleHrids = new Set(domChannels.map((c) => c.hrid));
            const visibleNames = new Set(domChannels.map((c) => c.name));
            const extra = Array.from(this.discoveredChannels.values()).filter(
                (c) => !visibleHrids.has(c.hrid) && visibleNames.has(c.name)
            );

            return [...domChannels, ...extra];
        }

        /**
         * Send initialization data to the pop-out.
         */
        _sendInit() {
            if (!this.relayChannel) return;

            // Serialize buffer: Map → plain object, filtering blocked players
            const bufferSnapshot = {};
            for (const [hrid, messages] of this.messageBuffer.entries()) {
                bufferSnapshot[hrid] = messages.filter((msg) => msg.isSystem || !chatBlockList.isBlocked(msg.sName));
            }

            this.relayChannel.postMessage({
                type: 'init',
                channels: this._getLiveChannels(),
                characterName: dataManager.getCurrentCharacterName() || '',
                messageBuffer: bufferSnapshot,
            });
        }

        /**
         * Open the pop-out window and write the self-contained HTML into it.
         */
        _openPopout() {
            if (this.popoutWindow && !this.popoutWindow.closed) {
                this.popoutWindow.focus();
                return;
            }

            const html = this._buildPopoutHTML();
            const blob = new Blob([html], { type: 'text/html' });
            const url = URL.createObjectURL(blob);

            this.popoutWindow = window.open(url, 'mwi-chat-popout', 'width=960,height=720,resizable=yes');

            URL.revokeObjectURL(url);

            if (!this.popoutWindow) {
                console.error('[PopOutChat] Popup blocked by browser');
            }
        }

        // Completed timeout handles must not accumulate over the lifetime of a chat session.
        _scheduleSend(callback, delay) {
            const timer = setTimeout(() => {
                this.pendingSendTimers.delete(timer);
                callback();
            }, delay);
            this.pendingSendTimers.add(timer);
        }

        /**
         * Execute a send request from the pop-out: switch to the right channel tab,
         * set the input value, and dispatch Enter.
         * @param {string} channelHrid
         * @param {string} text
         */
        _executeSend(channelHrid, text) {
            if (!text?.trim()) return;

            const chatPanel = document.querySelector('[class*="GamePage_chatPanel"]');
            if (!chatPanel) return;

            // Resolve channel name from HRID
            let channelName;
            if (channelHrid.startsWith('__label__/')) {
                channelName = channelHrid.slice('__label__/'.length);
            } else {
                channelName = CHANNEL_NAME_MAP[channelHrid] || this.discoveredChannels.get(channelHrid)?.name;
            }
            if (!channelName) return;

            const tabButtons = Array.from(chatPanel.querySelectorAll('button[role="tab"]'));
            const tabBtn = tabButtons.find((btn) => {
                const label = btn.textContent?.trim().replace(/\d+$/, '').trim();
                return label === channelName;
            });

            const doSend = () => {
                const input = chatPanel.querySelector('[class*="Chat_chatInputContainer"] input');
                if (!input) return;

                const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                nativeSetter.call(input, text.trim());
                input.dispatchEvent(new Event('input', { bubbles: true }));

                // Yield to let React process the state update, then fire Enter
                this._scheduleSend(() => {
                    input.focus();
                    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
                }, 0);
            };

            if (tabBtn) {
                tabBtn.click();
                this._scheduleSend(doSend, 80);
            } else {
                doSend();
            }
        }

        /**
         * Build the self-contained HTML string for the pop-out window.
         * @returns {string}
         */
        _buildPopoutHTML() {
            const sendButtonLabel = i18n.t('popOutChat.sendButtonLabel');
            const addPaneButtonLabel = i18n.t('popOutChat.addPaneButtonLabel');
            const verticalLabelText = i18n.t('popOutChat.verticalLabelText');
            const disconnectBannerText = i18n.t('popOutChat.disconnectBannerText');
            const dragHandleTooltip = i18n.t('popOutChat.dragHandleTooltip');
            const closePaneTooltip = i18n.t('popOutChat.closePaneTooltip');
            const filterInputPlaceholder = i18n.t('popOutChat.filterInputPlaceholder');
            const messageInputPlaceholder = i18n.t('popOutChat.messageInputPlaceholder');
            const filterNoFilterLabel = i18n.t('popOutChat.filterNoFilter');
            const filterEnhancedBuyLabel = i18n.t('popOutChat.filterEnhancedBuy');
            const filterEnhancedSellLabel = i18n.t('popOutChat.filterEnhancedSell');
            const filterBuyOnlyLabel = i18n.t('popOutChat.filterBuyOnly');
            const filterSellOnlyLabel = i18n.t('popOutChat.filterSellOnly');
            const filterCustomLabel = i18n.t('popOutChat.filterCustom');
            return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MWI Chat</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --bg: #0b0e14;
    --topbg: #0d1117;
    --accent: #d7b7ff;
    --text: #cfd6e6;
    --muted: #8b949e;
    --border: rgba(255,255,255,0.07);
    --input-bg: #0f1216;
    --send-bg: #238636;
    --system: #8b949e;
  }
  html, body { height: 100%; background: var(--bg); color: var(--text); font-family: Inter, system-ui, sans-serif; font-size: 13px; overflow: hidden; }

  /* Top bar */
  #topbar {
    display: flex; align-items: center; gap: 10px;
    padding: 8px 14px; height: 46px;
    background: var(--topbg); border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }
  #topbar-title { font-weight: 700; color: var(--accent); font-size: 13px; }
  #topbar-name { color: var(--muted); font-size: 11px; }
  #add-pane-btn {
    margin-left: 4px; padding: 4px 10px; font-size: 11px;
    background: rgba(215,183,255,0.1); color: var(--accent);
    border: 1px solid rgba(215,183,255,0.25); border-radius: 6px; cursor: pointer;
  }
  #add-pane-btn:hover { background: rgba(215,183,255,0.2); }
  #vertical-label {
    display: flex; align-items: center; gap: 4px;
    font-size: 12px; color: #8b949e; cursor: pointer; user-select: none;
  }
  #vertical-label input { cursor: pointer; accent-color: #d7b7ff; }
  #disconnect-banner {
    display: none; margin-left: auto;
    padding: 3px 10px; background: rgba(220,50,50,0.2);
    border: 1px solid rgba(220,50,50,0.4); border-radius: 5px;
    color: #ff9999; font-size: 11px;
  }
  #disconnect-banner.visible { display: block; }

  /* Pane grid */
  #panes {
    display: grid;
    grid-template-rows: 1fr;
    height: calc(100vh - 46px);
    gap: 0;
    overflow: hidden;
  }

  /* Individual pane */
  .pane {
    display: flex; flex-direction: column;
    border-right: 1px solid var(--border);
    min-width: 0; overflow: hidden;
  }
  .pane:last-child { border-right: none; }

  /* Pane header */
  .pane-header {
    display: flex; align-items: center; gap: 6px;
    padding: 6px 10px; background: var(--topbg);
    border-bottom: 1px solid var(--border); flex-shrink: 0;
  }
  .pane-drag-handle {
    color: var(--muted); font-size: 14px; cursor: grab;
    padding: 0 2px; line-height: 1; user-select: none; flex-shrink: 0;
  }
  .pane-drag-handle:active { cursor: grabbing; }
  .pane-channel-select {
    flex: 1; background: var(--input-bg); color: var(--text);
    border: 1px solid rgba(255,255,255,0.12); border-radius: 5px;
    padding: 4px 6px; font-size: 12px; outline: none; cursor: pointer;
  }
  .pane-close-btn {
    background: none; border: none; color: var(--muted);
    font-size: 14px; cursor: pointer; padding: 0 2px; line-height: 1;
  }
  .pane-close-btn:hover { color: var(--text); }
  .pane.drag-over-before { box-shadow: -3px 0 0 0 var(--accent); }
  .pane.drag-over-after  { box-shadow:  3px 0 0 0 var(--accent); }
  .pane.drag-over-before.vertical-drop { box-shadow: 0 -3px 0 0 var(--accent); }
  .pane.drag-over-after.vertical-drop  { box-shadow: 0  3px 0 0 var(--accent); }

  /* Filter row */
  .pane-filter {
    display: flex; align-items: center; gap: 4px;
    padding: 4px 10px; background: var(--topbg);
    border-bottom: 1px solid var(--border); flex-shrink: 0;
  }
  .pane-filter-preset {
    background: var(--input-bg); color: var(--text);
    border: 1px solid rgba(255,255,255,0.12); border-radius: 5px;
    padding: 3px 5px; font-size: 11px; outline: none; cursor: pointer; flex-shrink: 0;
  }
  .pane-filter-input {
    flex: 1; background: var(--input-bg); color: var(--text);
    border: 1px solid rgba(255,255,255,0.12); border-radius: 5px;
    padding: 3px 6px; font-size: 11px; outline: none;
  }
  .pane-filter-input:focus { border-color: var(--accent); }
  .pane-filter-input.invalid { border-color: #f87171; }

  /* Message list */
  .pane-messages {
    flex: 1; overflow-y: auto; padding: 8px 10px;
    display: flex; flex-direction: column; gap: 3px;
    scroll-behavior: smooth;
  }
  .msg { line-height: 1.45; padding: 2px 4px; border-radius: 3px; word-break: break-word; }
  .msg:hover { background: rgba(255,255,255,0.03); }
  .msg-time { color: var(--muted); font-size: 10px; margin-right: 5px; }
  .msg-name { color: var(--accent); font-weight: 600; margin-right: 4px; }
  .msg-text { color: var(--text); }
  .msg-link { color: #60a5fa; font-size: 11px; margin-left: 4px; }
  .msg-system { color: var(--system); font-style: italic; }

  /* Footer / input */
  .pane-footer {
    display: flex; gap: 6px; align-items: center;
    padding: 8px 10px; border-top: 1px solid var(--border);
    background: var(--topbg); flex-shrink: 0;
  }
  .pane-input {
    flex: 1; background: var(--input-bg); color: var(--text);
    border: 1px solid #30363d; border-radius: 5px;
    padding: 7px 10px; font-size: 13px; outline: none;
    font-family: inherit;
  }
  .pane-input:focus { border-color: rgba(215,183,255,0.4); }
  .pane-send-btn {
    background: var(--send-bg); color: #fff;
    border: none; border-radius: 5px;
    padding: 7px 14px; font-size: 12px; font-weight: bold; cursor: pointer;
    white-space: nowrap;
  }
  .pane-send-btn:hover { opacity: 0.85; }

  /* Scrollbar */
  ::-webkit-scrollbar { width: 5px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 3px; }
</style>
</head>
<body>
<div id="topbar">
  <span id="topbar-title">MWI Chat</span>
  <span id="topbar-name"></span>
  <button id="add-pane-btn">${addPaneButtonLabel}</button>
  <label id="vertical-label"><input type="checkbox" id="vertical-toggle"> ${verticalLabelText}</label>
  <div id="disconnect-banner">${disconnectBannerText}</div>
</div>
<div id="panes"></div>

<script>
(function () {
  'use strict';

  const RELAY = '${RELAY_CHANNEL}';
  const SEND  = '${SEND_CHANNEL}';
  const MAX_PER_CHANNEL = ${MAX_BUFFER};
  const STORAGE_KEY = 'mwi-chat-popout-layout';

  const FILTER_PRESETS = [
    { value: 'none',         label: '${filterNoFilterLabel}',      regex: null },
    { value: 'enhanced_buy', label: '${filterEnhancedBuyLabel}',   regex: /\\+\\d+.*Buy\\]/i },
    { value: 'enhanced_sell',label: '${filterEnhancedSellLabel}',  regex: /\\+\\d+.*Sell\\]/i },
    { value: 'buy_only',     label: '${filterBuyOnlyLabel}',       regex: /Buy\\]/i },
    { value: 'sell_only',    label: '${filterSellOnlyLabel}',      regex: /Sell\\]/i },
    { value: 'custom',       label: '${filterCustomLabel}',        regex: null },
  ];

  function buildCustomRegex(text) {
    if (!text) return null;
    const m = text.match(/^\\/(.+)\\/([gimsuy]*)$/);
    if (m) {
      try { return new RegExp(m[1], m[2] || 'i'); } catch { return null; }
    }
    const esc = text.replace(/[-.*+?^\x24{}()|\\\\]/g, '\\\\$&').replace(/\\[/g, '\\\\[').replace(/\\]/g, '\\\\]');
    return new RegExp(esc, 'i');
  }

  function matchesFilter(paneObj, msg) {
    if (!paneObj.filterRegex) return true;
    const parts = [msg.m || ''];
    if (msg.renderedLinks) parts.push(...msg.renderedLinks);
    return parts.some(p => paneObj.filterRegex.test(p));
  }

  const relay  = new BroadcastChannel(RELAY);
  const sendCh = new BroadcastChannel(SEND);

  let channels     = [];
  let messageBuffer = {}; // hrid → Array<msg>
  let panes        = [];
  let pingTimeout  = null;
  let paneIdSeq    = 0;

  // ── DOM refs ──────────────────────────────────────────────────
  const panesEl        = document.getElementById('panes');
  const addPaneBtn     = document.getElementById('add-pane-btn');
  const verticalToggle = document.getElementById('vertical-toggle');
  const nameEl         = document.getElementById('topbar-name');
  const disconnectEl   = document.getElementById('disconnect-banner');

  // ── Ping watchdog ─────────────────────────────────────────────
  function resetPingWatchdog() {
    clearTimeout(pingTimeout);
    disconnectEl.classList.remove('visible');
    pingTimeout = setTimeout(() => disconnectEl.classList.add('visible'), 15000);
  }

  // ── BroadcastChannel messages ─────────────────────────────────
  relay.onmessage = ({ data }) => {
    if (data.type === 'ping') {
      resetPingWatchdog();
      return;
    }
    if (data.type === 'init') {
      channels      = data.channels || [];
      const characterName = data.characterName || '';
      messageBuffer = data.messageBuffer || {};
      nameEl.textContent = characterName ? '— ' + characterName : '';
      panes.forEach(p => {
        refreshPaneSelect(p);
        if (!p.messages.childElementCount && messageBuffer[p.channelHrid]?.length) refilterPane(p);
      });
      resetPingWatchdog();
      return;
    }
    if (data.type === 'channels_updated') {
      channels = data.channels || [];
      panes.forEach(p => refreshPaneSelect(p));
      return;
    }
    if (data.type === 'chat_message') {
      // Buffer incoming
      if (!messageBuffer[data.channel]) messageBuffer[data.channel] = [];
      messageBuffer[data.channel].push(data);
      if (messageBuffer[data.channel].length > MAX_PER_CHANNEL) {
        messageBuffer[data.channel].shift();
      }
      // Route to matching panes
      panes.forEach(p => {
        if (p.channelHrid === data.channel) appendMessage(p, data);
      });
    }
  };

  // Signal ready
  sendCh.postMessage({ type: 'ready' });
  resetPingWatchdog();

  // ── Pane management ───────────────────────────────────────────
  function createPane(initialHrid, savedFilterPreset, savedFilterCustom) {
    const id = ++paneIdSeq;
    const hrid = initialHrid || (channels[0]?.hrid || '');

    const pane = document.createElement('div');
    pane.className = 'pane';
    pane.dataset.paneId = id;

    // Header
    const header = document.createElement('div');
    header.className = 'pane-header';

    const dragHandle = document.createElement('span');
    dragHandle.className = 'pane-drag-handle';
    dragHandle.textContent = '⠿';
    dragHandle.title = '${dragHandleTooltip}';

    const select = document.createElement('select');
    select.className = 'pane-channel-select';
    populateSelect(select, channels, hrid);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'pane-close-btn';
    closeBtn.textContent = '✕';
    closeBtn.title = '${closePaneTooltip}';
    closeBtn.addEventListener('click', () => removePane(id));

    header.appendChild(dragHandle);
    header.appendChild(select);
    header.appendChild(closeBtn);

    // Filter row
    const filterRow = document.createElement('div');
    filterRow.className = 'pane-filter';

    const filterSelect = document.createElement('select');
    filterSelect.className = 'pane-filter-preset';
    FILTER_PRESETS.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.value;
      opt.textContent = p.label;
      filterSelect.appendChild(opt);
    });
    filterSelect.value = savedFilterPreset || 'none';

    const filterInput = document.createElement('input');
    filterInput.className = 'pane-filter-input';
    filterInput.type = 'text';
    filterInput.placeholder = '${filterInputPlaceholder}';
    filterInput.value = savedFilterCustom || '';

    filterRow.appendChild(filterSelect);
    filterRow.appendChild(filterInput);

    // Messages
    const messages = document.createElement('div');
    messages.className = 'pane-messages';

    // Footer
    const footer = document.createElement('div');
    footer.className = 'pane-footer';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'pane-input';
    input.placeholder = '${messageInputPlaceholder}';
    input.maxLength = 500;

    const sendBtn = document.createElement('button');
    sendBtn.className = 'pane-send-btn';
    sendBtn.textContent = '${sendButtonLabel}';

    const doSend = () => {
      const text = input.value.trim();
      if (!text || !paneObj.channelHrid) return;
      sendCh.postMessage({ type: 'send', channel: paneObj.channelHrid, text });
      input.value = '';
      input.focus();
    };

    sendBtn.addEventListener('click', doSend);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); }
    });

    footer.appendChild(input);
    footer.appendChild(sendBtn);

    pane.appendChild(header);
    pane.appendChild(filterRow);
    pane.appendChild(messages);
    pane.appendChild(footer);

    // Drag-to-reorder
    pane.draggable = true;
    pane.addEventListener('dragstart', (e) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(id));
      setTimeout(() => pane.style.opacity = '0.5', 0);
    });
    pane.addEventListener('dragend', () => {
      pane.style.opacity = '';
      clearDragOver();
    });
    function isBefore(e) {
      const rect = pane.getBoundingClientRect();
      return verticalToggle.checked ? e.clientY < rect.top + rect.height / 2 : e.clientX < rect.left + rect.width / 2;
    }
    pane.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      clearDragOver();
      pane.classList.add(isBefore(e) ? 'drag-over-before' : 'drag-over-after');
      if (verticalToggle.checked) pane.classList.add('vertical-drop');
    });
    pane.addEventListener('dragleave', () => clearDragOver());
    pane.addEventListener('drop', (e) => {
      e.preventDefault();
      const srcId = parseInt(e.dataTransfer.getData('text/plain'), 10);
      if (srcId === id) return;
      const srcIdx = panes.findIndex(p => p.id === srcId);
      const tgtIdx = panes.findIndex(p => p.id === id);
      if (srcIdx === -1 || tgtIdx === -1) return;
      const insertBefore = isBefore(e);
      // Reorder DOM
      if (insertBefore) {
        panesEl.insertBefore(panes[srcIdx].pane, pane);
      } else {
        pane.insertAdjacentElement('afterend', panes[srcIdx].pane);
      }
      // Sync panes array to match DOM order
      const [moved] = panes.splice(srcIdx, 1);
      const newTgtIdx = panes.findIndex(p => p.id === id);
      panes.splice(insertBefore ? newTgtIdx : newTgtIdx + 1, 0, moved);
      clearDragOver();
      saveLayout();
    });

    panesEl.appendChild(pane);

    const paneObj = { id, pane, select, messages, channelHrid: hrid };
    panes.push(paneObj);

    function applyFilterPreset() {
      const preset = FILTER_PRESETS.find(p => p.value === filterSelect.value) || FILTER_PRESETS[0];
      paneObj.filterPreset = preset.value;
      filterInput.style.display = preset.value === 'custom' ? '' : 'none';
      paneObj.filterRegex = preset.value === 'custom'
        ? buildCustomRegex(paneObj.filterCustom)
        : preset.regex;
    }
    paneObj.filterCustom = filterInput.value;
    applyFilterPreset();

    filterSelect.addEventListener('change', () => {
      clearTimeout(paneObj.filterDebounce);
      applyFilterPreset();
      refilterPane(paneObj);
      saveLayout();
    });

    filterInput.addEventListener('input', () => {
      clearTimeout(paneObj.filterDebounce);
      paneObj.filterCustom = filterInput.value;
      filterInput.classList.remove('invalid');
      const regex = buildCustomRegex(filterInput.value);
      if (filterInput.value && !regex) {
        filterInput.classList.add('invalid');
        return;
      }
      paneObj.filterDebounce = setTimeout(() => {
        paneObj.filterRegex = regex;
        refilterPane(paneObj);
        saveLayout();
      }, 300);
    });

    select.addEventListener('change', () => {
      paneObj.channelHrid = select.value;
      refilterPane(paneObj);
      saveLayout();
    });

    // Pre-populate with buffered messages
    if (messageBuffer[hrid]?.length) refilterPane(paneObj);

    updateGrid();
  }

  function removePane(id) {
    if (panes.length <= 1) return; // Keep at least one pane
    const idx = panes.findIndex(p => p.id === id);
    if (idx === -1) return;
    clearTimeout(panes[idx].filterDebounce);
    panes[idx].pane.remove();
    panes.splice(idx, 1);
    updateGrid();
    saveLayout();
  }

  function clearDragOver() {
    document.querySelectorAll('.pane').forEach(el => {
      el.classList.remove('drag-over-before', 'drag-over-after', 'vertical-drop');
    });
  }

  function updateGrid() {
    if (verticalToggle.checked) {
      panesEl.style.gridTemplateRows = '1fr';
      panesEl.style.gridTemplateColumns = panes.map(() => '1fr').join(' ');
    } else {
      panesEl.style.gridTemplateColumns = '1fr';
      panesEl.style.gridTemplateRows = panes.map(() => '1fr').join(' ');
    }
  }

  function populateSelect(select, channelList, activeHrid) {
    select.innerHTML = '';
    channelList.forEach(ch => {
      const opt = document.createElement('option');
      opt.value = ch.hrid;
      opt.textContent = ch.name;
      if (ch.hrid === activeHrid) opt.selected = true;
      select.appendChild(opt);
    });
  }

  function refreshPaneSelect(paneObj) {
    const current = paneObj.channelHrid;
    populateSelect(paneObj.select, channels, current);
    paneObj.select.value = current;
  }

  // ── Message rendering ─────────────────────────────────────────
  const timeFormat = new Intl.DateTimeFormat('en-US', {
    hour: '2-digit', minute: '2-digit',
    hour12: ${config.getSettingValue('market_listingTimeFormat', '24hour') === '12hour'}
  });

  function formatTime(isoString) {
    if (!isoString) return '';
    const d = new Date(isoString);
    return Number.isNaN(d.getTime()) ? d.toString() : timeFormat.format(d).trim();
  }

  function linkifyText(el, text) {
    const URL_RE = new RegExp('https?://[^ \\t\\r\\n<>\\x22\\x27]+', 'g');
    let last = 0;
    let match;
    while ((match = URL_RE.exec(text)) !== null) {
      if (match.index > last) {
        el.appendChild(document.createTextNode(text.slice(last, match.index)));
      }
      const a = document.createElement('a');
      a.href = match[0];
      a.textContent = match[0];
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.style.cssText = 'color: #60a5fa; word-break: break-all;';
      el.appendChild(a);
      last = match.index + match[0].length;
    }
    if (last < text.length) {
      el.appendChild(document.createTextNode(text.slice(last)));
    }
  }

  function refilterPane(paneObj) {
    // A fresh pane starts pinned. Commit the entire history before measuring it once.
    const fragment = document.createDocumentFragment();
    const history = messageBuffer[paneObj.channelHrid] || [];
    for (const msg of history) {
      if (matchesFilter(paneObj, msg)) fragment.appendChild(createMessageRow(msg));
    }
    paneObj.messages.replaceChildren(fragment);
    paneObj.messages.scrollTop = paneObj.messages.scrollHeight;
  }

  function appendMessage(paneObj, msg) {
    if (!matchesFilter(paneObj, msg)) return;
    const { messages } = paneObj;
    const atBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 40;

    messages.appendChild(createMessageRow(msg));

    // Trim to MAX_PER_CHANNEL rendered rows
    while (messages.children.length > MAX_PER_CHANNEL) {
      messages.removeChild(messages.firstChild);
    }

    if (atBottom) messages.scrollTop = messages.scrollHeight;
  }

  function createMessageRow(msg) {
    const row = document.createElement('div');
    row.className = msg.isSystem ? 'msg msg-system' : 'msg';

    const timeEl = document.createElement('span');
    timeEl.className = 'msg-time';
    timeEl.textContent = formatTime(msg.t);
    const textEl = document.createElement('span');
    textEl.className = 'msg-text';
    row.appendChild(timeEl);
    if (msg.isSystem) {
      textEl.textContent = msg.m;
      row.appendChild(textEl);
    } else {
      const nameEl = document.createElement('span');
      nameEl.className = 'msg-name';
      nameEl.textContent = msg.sName;

      linkifyText(textEl, msg.m);

      row.appendChild(nameEl);
      row.appendChild(textEl);

      if (msg.renderedLinks && msg.renderedLinks.length > 0) {
        msg.renderedLinks.forEach(linkStr => {
          const linkEl = document.createElement('span');
          linkEl.className = 'msg-link';
          linkEl.textContent = linkStr;
          row.appendChild(linkEl);
        });
      }
    }

    return row;
  }

  // ── Layout persistence ────────────────────────────────────────
  function saveLayout() {
    try {
      const layout = {
        vertical: verticalToggle.checked,
        panes: panes.map(p => ({
          channelHrid: p.channelHrid,
          filterPreset: p.filterPreset || 'none',
          filterCustom: p.filterCustom || '',
        })),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch { /* ignore */ }
  }

  function loadLayout() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch { return null; }
  }

  // ── Init ──────────────────────────────────────────────────────
  verticalToggle.addEventListener('change', () => { updateGrid(); saveLayout(); });

  addPaneBtn.addEventListener('click', () => {
    // Pick a channel not already in use if possible
    const usedHrids = new Set(panes.map(p => p.channelHrid));
    const next = channels.find(c => !usedHrids.has(c.hrid)) || channels[0];
    createPane(next?.hrid);
    saveLayout();
  });

  // Restore saved layout, or create a single default pane
  const savedLayout = loadLayout();
  if (savedLayout?.vertical) verticalToggle.checked = true;
  if (savedLayout?.panes?.length) {
    savedLayout.panes.forEach(p => createPane(p.channelHrid, p.filterPreset, p.filterCustom));
  } else {
    createPane('/chat_channel_types/general');
  }

})();
</script>
</body>
</html>`;
        }

        /**
         * Disable the feature and clean up all resources.
         */
        disable() {
            if (this.wsHandler) {
                webSocketHook.off('chat_message_received', this.wsHandler);
                this.wsHandler = null;
            }

            if (this.relayChannel) {
                this.relayChannel.close();
                this.relayChannel = null;
            }

            if (this.sendChannel) {
                this.sendChannel.close();
                this.sendChannel = null;
            }

            if (this.popoutWindow && !this.popoutWindow.closed) {
                this.popoutWindow.close();
            }
            this.popoutWindow = null;

            this.timerRegistry.clearAll();
            for (const timer of this.pendingSendTimers) clearTimeout(timer);
            this.pendingSendTimers.clear();

            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }

            if (this.popoutBtn && document.contains(this.popoutBtn)) {
                this.popoutBtn.remove();
            }
            this.popoutBtn = null;

            this.messageBuffer.clear();
            this.discoveredChannels.clear();
            this.initialized = false;
        }
    }

    var popOutChat = {
        name: 'Pop-Out Chat',
        initialize: async () => {
            const instance = new PopOutChat();
            await instance.initialize();
            return instance;
        },
        cleanup: (instance) => {
            if (instance) instance.disable();
        },
    };

    /**
     * Chat History Extender
     * Preserves chat messages that the game evicts from the live buffer,
     * keeping them visible in a history section above the live messages.
     * Based on the original script by SilkyPanda.
     */


    const EVENT_HANDLERS = {
        click: ['onClick'],
        contextmenu: ['onContextMenu'],
        dblclick: ['onDoubleClick'],
        mousedown: ['onMouseDown'],
        mouseup: ['onMouseUp'],
        mouseover: ['onMouseEnter', 'onMouseOver'],
        mouseout: ['onMouseLeave', 'onMouseOut'],
    };
    const EVENTS_OF_INTEREST = Object.values(EVENT_HANDLERS).flat();

    const STYLE_ID$1 = 'mwi-chat-history-extender-css';
    const CSS$1 = `
    .mwi-history-buffer {
        display: flex;
        flex-direction: column;
        width: 100%;
        background-color: rgba(0, 0, 0, 0.45);
        border-bottom: 2px dashed #555;
        margin-bottom: 5px;
    }
    .mwi-history-buffer > div { opacity: 0.9; position: relative; }
    .mwi-history-buffer > div:hover { opacity: 1; background-color: rgba(255, 255, 255, 0.05); }
    .mwi-interactive { cursor: pointer; }
`;

    /**
     * Read React props off a DOM node via the __reactProps$ key.
     * @param {Element} domNode
     * @returns {object|null}
     */
    function getReactProps(domNode) {
        if (!domNode) return null;
        const key = Object.keys(domNode).find((k) => k.startsWith('__reactProps'));
        return key ? domNode[key] : null;
    }

    /**
     * Manages the history buffer for a single chat tab container.
     */
    class ChatTabHandler {
        /**
         * @param {Element} containerEl - The ChatHistory_chatHistory element
         * @param {() => number} getMaxHistory - Returns current max history setting
         */
        constructor(containerEl, getMaxHistory) {
            this.container = containerEl;
            // Row-local indices survive cloneNode. Dropping the last live/buffered row releases
            // its callbacks, including React closures, without walking evicted subtrees.
            this.interactions = new WeakMap();
            this.getMaxHistory = getMaxHistory;

            this.bufferEl = document.createElement('div');
            this.bufferEl.className = 'mwi-history-buffer';
            this.container.insertBefore(this.bufferEl, this.container.firstChild);

            const handleEvent = this._handleEmulatedEvent.bind(this);
            for (const event of Object.keys(EVENT_HANDLERS)) this.bufferEl.addEventListener(event, handleEvent, true);

            this.observer = new MutationObserver(this._onMutation.bind(this));
            this.observer.observe(this.container, { childList: true });
        }

        /**
         * Hydrate a live message node by caching its React event handlers before the game removes it.
         * @param {Element} messageNode
         */
        hydrateMessage(messageNode) {
            if (this.interactions.has(messageNode)) return;

            const interactions = [];
            const rehydrating = messageNode.dataset.mwiHydrated;
            [messageNode, ...messageNode.querySelectorAll('*')].forEach((el) => {
                if (rehydrating && el.hasAttribute('data-mwi-uid')) {
                    el.removeAttribute('data-mwi-uid');
                    el.classList.remove('mwi-interactive');
                }
                const props = getReactProps(el);
                if (!props) return;

                const handlers = {};
                let hasHandler = false;

                EVENTS_OF_INTEREST.forEach((evtName) => {
                    if (typeof props[evtName] === 'function') {
                        handlers[evtName] = props[evtName];
                        hasHandler = true;
                    }
                });

                if (typeof props.goToMarketplaceHandler === 'function') {
                    handlers.onClick = (e) => props.goToMarketplaceHandler(e, true);
                    hasHandler = true;
                }

                if (hasHandler) {
                    el.dataset.mwiUid = String(interactions.length);
                    el.classList.add('mwi-interactive');
                    interactions.push(handlers);
                }
            });

            this.interactions.set(messageNode, interactions);
            messageNode.dataset.mwiHydrated = 'true';
        }

        /**
         * Re-emit a React synthetic event for history buffer interactions.
         * @param {Event} e
         */
        _handleEmulatedEvent(e) {
            const targetEl = e.target.closest('[data-mwi-uid]');
            if (!targetEl) return;

            const row = targetEl.closest('[data-mwi-hydrated]');
            const handlers = this.interactions.get(row)?.[targetEl.dataset.mwiUid];
            if (!handlers) return;

            const [primary, fallback] = EVENT_HANDLERS[e.type];
            const handler = handlers[primary] || handlers[fallback];
            if (typeof handler !== 'function') return;

            const fakeEvent = {
                ...e,
                nativeEvent: e,
                target: e.target,
                currentTarget: targetEl,
                preventDefault: () => e.preventDefault(),
                stopPropagation: () => e.stopPropagation(),
                persist: () => {},
                isDefaultPrevented: () => e.defaultPrevented,
                isPropagationStopped: () => e.cancelBubble,
                type: e.type,
            };

            if (e.clientX !== undefined) {
                fakeEvent.clientX = e.clientX;
                fakeEvent.clientY = e.clientY;
            }

            try {
                handler(fakeEvent);
            } catch (err) {
                console.error('[ChatHistoryExtender] Handler failed:', err);
            }
        }

        /**
         * Handle mutations on the chat container.
         * @param {MutationRecord[]} mutations
         */
        _onMutation(mutations) {
            const isAtBottom = this.container.scrollHeight - this.container.scrollTop - this.container.clientHeight < 50;
            const removed = [];
            for (const mutation of mutations) {
                for (const node of mutation.addedNodes) {
                    if (typeof node.className === 'string' && node.className.includes('ChatMessage_chatMessage')) {
                        this.hydrateMessage(node);
                    }
                }
                for (const node of mutation.removedNodes) {
                    if (typeof node.className === 'string' && node.className.includes('ChatMessage_chatMessage')) {
                        removed.push(node);
                    }
                }
            }

            if (removed.length) {
                // A tab reset can evict the entire live window in one delivery. Only clone rows
                // that can survive the cap and publish them together.
                const maxHistory = this.getMaxHistory();
                const keep = Math.max(0, maxHistory - removed.length);
                while (this.bufferEl.childElementCount > keep) this.bufferEl.firstElementChild.remove();
                const fragment = document.createDocumentFragment();
                for (let i = Math.max(0, removed.length - maxHistory); i < removed.length; i++) {
                    const node = removed[i];
                    const clone = node.cloneNode(true);
                    const interactions = this.interactions.get(node);
                    if (interactions) this.interactions.set(clone, interactions);
                    fragment.appendChild(clone);
                }
                this.bufferEl.appendChild(fragment);
            }

            if (this.container.firstChild !== this.bufferEl) this.container.prepend(this.bufferEl);

            if (isAtBottom) {
                this.container.scrollTop = this.container.scrollHeight;
            }
        }

        /**
         * Disconnect the observer and remove the buffer element.
         */
        destroy() {
            this.observer.disconnect();
            this.bufferEl.remove();
        }
    }

    class ChatHistoryExtender {
        constructor() {
            this.isInitialized = false;
            this.unregisterObserver = null;
            this.timerRegistry = timerRegistry_js.createTimerRegistry();
            this.tabHandlers = new Map();
        }

        initialize() {
            if (this.isInitialized) return;
            if (!config.getSetting('chatHistoryExtender')) return;

            this.isInitialized = true;
            dom.addStyles(CSS$1, STYLE_ID$1);

            const getMaxHistory = () => {
                const raw = parseInt(config.getSettingValue('chatHistoryExtender_maxHistory'));
                return isFinite(raw) && raw > 0 ? raw : 150;
            };

            const pruneDetachedTabs = () => {
                for (const [container, handler] of this.tabHandlers) {
                    if (container.isConnected) continue;
                    handler.destroy();
                    this.tabHandlers.delete(container);
                }
            };
            const attachHandler = (containerEl) => {
                if (!containerEl.isConnected || this.tabHandlers.has(containerEl)) return;
                pruneDetachedTabs();
                const handler = new ChatTabHandler(containerEl, getMaxHistory);
                this.tabHandlers.set(containerEl, handler);
                containerEl.querySelectorAll('[class*="ChatMessage_chatMessage"]').forEach((msg) => {
                    handler.hydrateMessage(msg);
                });
            };

            // Watch for new chat tab containers
            this.unregisterObserver = domObserver.onClass('ChatHistoryExtender', 'ChatHistory_chatHistory', attachHandler);

            // Attach to any already-open containers
            document.querySelectorAll('[class*="ChatHistory_chatHistory"]').forEach(attachHandler);

            // Also release tabs closed without a replacement. No document-wide removal observer.
            this.timerRegistry.registerInterval(setInterval(pruneDetachedTabs, 60000));
        }

        disable() {
            for (const handler of this.tabHandlers.values()) {
                handler.destroy();
            }
            this.tabHandlers.clear();
            this.unregisterObserver?.();
            this.unregisterObserver = null;
            this.timerRegistry.clearAll();
            dom.removeStyles(STYLE_ID$1);
            this.isInitialized = false;
        }
    }

    const chatHistoryExtender = new ChatHistoryExtender();

    /**
     * Chat 24hr Timestamps
     * Reformats native chat message timestamps using the user's Market date/time
     * format settings instead of the browser's default locale (which is often 12-hour AM/PM).
     * Based on the original "MilkyWayIdle 24hr Timestamps" script by Opzon.
     */


    // Matches the native client's "[M/D H:MM:SS AM/PM]" or "[H:MM:SS AM/PM]" timestamp text. The
    // client bakes a trailing space after the closing bracket into the span's own text (it builds
    // the string as "[" + time + "] "), so that trailing whitespace must be matched and preserved,
    // not treated as absent.
    const TIMESTAMP_RE = /^\[(?:(\d{1,2}\/\d{1,2})\s+)?(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)\](\s*)$/i;

    /**
     * Reformat a single timestamp span's text according to the current date/time settings.
     * No-op if the text doesn't match the expected AM/PM pattern (already reformatted, or unrecognized).
     * @param {Element} span
     */
    function processTimestampNode(span) {
        const match = span.textContent.match(TIMESTAMP_RE);
        if (!match) return;

        const [, datePart, hourStr, minuteStr, secondStr, meridiem, trailingSpace] = match;
        const use24h = config.getSettingValue('market_listingTimeFormat', '24hour') === '24hour';
        const dateFormat = config.getSettingValue('market_listingDateFormat', 'MM-DD');

        let hour = parseInt(hourStr, 10);
        if (meridiem.toUpperCase() === 'PM' && hour !== 12) hour += 12;
        if (meridiem.toUpperCase() === 'AM' && hour === 12) hour = 0;

        let timeText;
        if (use24h) {
            timeText = `${String(hour).padStart(2, '0')}:${minuteStr}:${secondStr}`;
        } else {
            const hour12 = hour % 12 === 0 ? 12 : hour % 12;
            const outMeridiem = hour < 12 ? 'AM' : 'PM';
            timeText = `${hour12}:${minuteStr}:${secondStr} ${outMeridiem}`;
        }

        let newText = `[${timeText}]`;
        if (datePart) {
            const [month, day] = datePart.split('/');
            const paddedMonth = month.padStart(2, '0');
            const paddedDay = day.padStart(2, '0');
            const dateText = dateFormat === 'DD-MM' ? `${paddedDay}-${paddedMonth}` : `${paddedMonth}-${paddedDay}`;
            newText = `[${dateText} ${timeText}]`;
        }

        span.textContent = newText + trailingSpace;
    }

    /**
     * Scan native labels on initialize and format changes. Converted 24-hour labels lack an AM/PM token.
     */
    function reprocessAllTimestamps() {
        document.querySelectorAll('[class*="ChatMessage_timestamp"]').forEach(processTimestampNode);
    }

    class Chat24hrTimestamps {
        constructor() {
            this.isInitialized = false;
            this.unregisterObserver = null;
        }

        initialize() {
            if (this.isInitialized) return;
            if (!config.getSetting('chat_24hrTimestamps')) return;

            this.isInitialized = true;

            this.unregisterObserver = domObserver.onClass(
                'Chat24hrTimestamps',
                'ChatMessage_timestamp',
                processTimestampNode
            );
            reprocessAllTimestamps();

            config.onSettingChange('market_listingTimeFormat', reprocessAllTimestamps);
            config.onSettingChange('market_listingDateFormat', reprocessAllTimestamps);
        }

        disable() {
            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }
            if (this.isInitialized) {
                config.offSettingChange('market_listingTimeFormat', reprocessAllTimestamps);
                config.offSettingChange('market_listingDateFormat', reprocessAllTimestamps);
            }
            this.isInitialized = false;
        }
    }

    const chat24hrTimestamps = new Chat24hrTimestamps();

    /**
     * Chat Message Spacing
     * Adds breathing room between the sender name and message text in native chat channels, a
     * follow-up polish request on #774. Pure CSS against the native username element - no DOM
     * mutation or observer needed, so there is no React re-render to fight.
     */


    const STYLE_ID = 'mwi-chat-message-spacing-css';
    const CSS = `
    [class*="ChatMessage_username"] { margin-right: 6px; }
`;

    class ChatMessageSpacing {
        constructor() {
            this.isInitialized = false;
        }

        initialize() {
            if (this.isInitialized) return;
            if (!config.getSetting('chat_messageSpacing')) return;

            this.isInitialized = true;
            dom.addStyles(CSS, STYLE_ID);
        }

        disable() {
            dom.removeStyles(STYLE_ID);
            this.isInitialized = false;
        }
    }

    const chatMessageSpacing = new ChatMessageSpacing();

    /**
     * Gathering Profit Calculator
     *
     * Calculates comprehensive profit/hour for gathering actions (Foraging, Woodcutting, Milking) including:
     * - All drop table items at market prices
     * - Drink consumption costs
     * - Equipment speed bonuses
     * - Efficiency buffs (level, house, tea, equipment)
     * - Market tax
     */


    /**
     * Cache for processing action conversions (inputItemHrid → conversion data)
     * Built once per game data load to avoid O(n) searches through action map
     */
    let processingConversionCache = null;

    /**
     * Build processing conversion cache from game data
     * @param {Object} gameData - Game data from dataManager
     * @returns {Map} Map of inputItemHrid → {outputItemHrid, conversionRatio}
     */
    function buildProcessingConversionCache(gameData) {
        const cache = new Map();
        const validProcessingTypes = [
            '/action_types/cheesesmithing', // Milk → Cheese conversions
            '/action_types/crafting', // Log → Lumber conversions
            '/action_types/tailoring', // Cotton/Flax/Bamboo/Cocoon/Radiant → Fabric conversions
        ];

        for (const action of Object.values(gameData.actionDetailMap)) {
            if (!validProcessingTypes.includes(action.type)) {
                continue;
            }

            const inputItem = action.inputItems?.[0];
            const outputItem = action.outputItems?.[0];

            if (inputItem && outputItem) {
                cache.set(inputItem.itemHrid, {
                    outputItemHrid: outputItem.itemHrid,
                    conversionRatio: inputItem.count,
                });
            }
        }

        return cache;
    }

    /**
     * Calculate comprehensive profit for a gathering action
     * @param {string} actionHrid - Action HRID (e.g., "/actions/foraging/asteroid_belt")
     * @param {Object} [options={}]
     * @param {{equipment: Map, drinks: Array}|null} [options.actionContext=null] - Exact live context
     *   override (e.g. from resolveCurrentActionContext) for the Current Action Bar. When omitted,
     *   uses the normal predictive live/saved action context.
     * @returns {Promise<Object|null>} Profit data or null if not applicable
     */
    async function calculateGatheringProfit(actionHrid, options = {}) {
        const { actionContext = null } = options;
        const gameData = dataManager.getInitClientData();
        const actionDetail = gameData.actionDetailMap[actionHrid];

        if (!actionDetail) {
            return null;
        }

        // Only process gathering actions (Foraging, Woodcutting, Milking) with drop tables
        if (!profitConstants_js.GATHERING_TYPES.includes(actionDetail.type)) {
            return null;
        }

        if (!actionDetail.dropTable) {
            return null; // No drop table - nothing to calculate
        }

        // Build processing conversion cache once (lazy initialization)
        if (!processingConversionCache) {
            processingConversionCache = buildProcessingConversionCache(gameData);
        }

        const getCachedPrice = profitHelpers_js.createPriceCache(marketData_js.getItemPrice);
        const getCachedPriceOutlierInfo = profitHelpers_js.createPriceCache(marketData_js.getItemPriceOutlierInfo);

        // Note: Market API is pre-loaded by caller (max-produceable.js)
        // No need to check or fetch here

        const effCtx = efficiency_js.getActionEfficiencyContext(actionDetail, {
            isProduction: false,
            gameData,
            actionContextOverride: actionContext,
        });

        const {
            equipment,
            drinkSlots,
            drinkConcentration,
            actionTime: actualTimePerActionSec,
            speedBonus,
            gourmetBonus,
            processingBonus,
            equipmentEfficiency,
            equipmentEfficiencyItems,
            houseEfficiency,
            teaEfficiency,
            achievementEfficiency,
            personalEfficiency,
            totalGathering,
            gatheringDetails,
            efficiencyBreakdown,
            efficiencyMultiplier,
        } = effCtx;

        const abundance = effCtx.talismanEffects?.abundance || 0;
        const { totalEfficiency, levelEfficiency } = efficiencyBreakdown;
        const {
            gatheringTea = 0,
            communityGathering = 0,
            achievementGathering = 0,
            personalGathering = 0,
        } = gatheringDetails ?? {};

        const teaCostData = profitHelpers_js.calculateTeaCostsPerHour({
            drinkSlots,
            drinkConcentration,
            itemDetailMap: gameData.itemDetailMap,
            getItemPrice: getCachedPrice,
            getItemPriceOutlierInfo: getCachedPriceOutlierInfo,
        });
        const drinkCostPerHour = teaCostData.totalCostPerHour;
        const drinkCosts = teaCostData.costs.map((tea) => ({
            hrid: tea.itemHrid,
            name: tea.itemName,
            priceEach: tea.pricePerDrink,
            drinksPerHour: tea.drinksPerHour,
            costPerHour: tea.totalCost,
            missingPrice: tea.missingPrice,
            isOutlier: tea.isOutlier,
        }));

        const actionsPerHour = profitHelpers_js.calculateActionsPerHour(actualTimePerActionSec);

        // Calculate revenue from drop table
        // Processing happens PER ACTION (before efficiency multiplies the count)
        // So we calculate per-action outputs, then multiply by actionsPerHour and efficiency
        let baseRevenuePerHour = 0;
        let processingRevenueBonus = 0; // Track extra revenue from Processing Tea
        let processingRevenueBonusPerAction = 0; // Per-action processing revenue
        const processingConversions = []; // Track conversion details for display
        const baseOutputs = []; // Baseline outputs (before processing)
        const dropTable = actionDetail.dropTable;

        for (const drop of dropTable) {
            const { value: rawPrice, isOutlier: rawPriceOutlier } = getCachedPriceOutlierInfo(drop.itemHrid, {
                context: 'profit',
                side: 'sell',
            });
            const rawPriceMissing = rawPrice === null;
            const resolvedRawPrice = rawPrice ?? 0;
            // Apply gathering quantity bonus to drop amounts
            const baseAvgAmount = (drop.minCount + drop.maxCount) / 2;
            // Abundance triples the gathered resources when it procs
            const avgAmountPerAction = baseAvgAmount * (1 + totalGathering) * (1 + 2 * abundance);

            // Check if this item has a Processing Tea conversion (using cache for O(1) lookup)
            // Processing Tea only applies to: Milk→Cheese, Log→Lumber, Cotton/Flax/Bamboo/Cocoon/Radiant→Fabric
            const conversionData = processingConversionCache.get(drop.itemHrid);
            const processedItemHrid = conversionData?.outputItemHrid || null;
            const rawItemName = getItemName(drop.itemHrid, gameData.itemDetailMap[drop.itemHrid]?.name || 'Unknown');
            const baseItemsPerHour = actionsPerHour * drop.dropRate * avgAmountPerAction * efficiencyMultiplier;
            const baseItemsPerAction = drop.dropRate * avgAmountPerAction;
            const baseRevenuePerAction = baseItemsPerAction * resolvedRawPrice;
            const baseRevenueLine = baseItemsPerHour * resolvedRawPrice;
            baseRevenuePerHour += baseRevenueLine;

            baseOutputs.push({
                itemHrid: drop.itemHrid,
                name: rawItemName,
                itemsPerHour: baseItemsPerHour,
                itemsPerAction: baseItemsPerAction,
                dropRate: drop.dropRate,
                priceEach: resolvedRawPrice,
                revenuePerHour: baseRevenueLine,
                revenuePerAction: baseRevenuePerAction,
                missingPrice: rawPriceMissing,
                isOutlier: rawPriceOutlier,
            });

            if (processedItemHrid && processingBonus > 0) {
                // Get conversion ratio from cache (e.g., 1 Milk → 1 Cheese)
                const conversionRatio = conversionData.conversionRatio;

                // Processing Tea check happens per action. If it procs, the whole drop converts at the
                // conversion ratio; a leftover item still yields one with proportional chance, so the
                // expected output is linear in the drop size and no raw items remain.
                const processedPerAction = processingBonus * (avgAmountPerAction / conversionRatio);

                const { value: processedPrice, isOutlier: processedPriceOutlier } = getCachedPriceOutlierInfo(
                    processedItemHrid,
                    {
                        context: 'profit',
                        side: 'sell',
                    }
                );
                const processedPriceMissing = processedPrice === null;
                const resolvedProcessedPrice = processedPrice ?? 0;

                const processedItemsPerHour = actionsPerHour * drop.dropRate * processedPerAction * efficiencyMultiplier;
                const processedItemsPerAction = drop.dropRate * processedPerAction;

                // Track processing details
                const processedItemName = getItemName(
                    processedItemHrid,
                    gameData.itemDetailMap[processedItemHrid]?.name || 'Unknown'
                );

                // Value gain per conversion = cheese value - cost of milk used
                const costOfMilkUsed = conversionRatio * resolvedRawPrice;
                const valueGainPerConversion = resolvedProcessedPrice - costOfMilkUsed;
                const revenueFromConversion = processedItemsPerHour * valueGainPerConversion;
                const rawConsumedPerHour = processedItemsPerHour * conversionRatio;
                const rawConsumedPerAction = processedItemsPerAction * conversionRatio;

                processingRevenueBonus += revenueFromConversion;
                processingRevenueBonusPerAction += processedItemsPerAction * valueGainPerConversion;
                processingConversions.push({
                    rawItem: rawItemName,
                    processedItem: processedItemName,
                    valueGain: valueGainPerConversion,
                    conversionsPerHour: processedItemsPerHour,
                    conversionsPerAction: processedItemsPerAction,
                    rawConsumedPerHour,
                    rawConsumedPerAction,
                    rawPriceEach: resolvedRawPrice,
                    processedPriceEach: resolvedProcessedPrice,
                    revenuePerHour: revenueFromConversion,
                    revenuePerAction: processedItemsPerAction * valueGainPerConversion,
                    missingPrice: rawPriceMissing || processedPriceMissing,
                    isOutlier: rawPriceOutlier || processedPriceOutlier,
                });
            }
        }

        // Calculate bonus revenue from essence and rare find drops
        const bonusRevenue = bonusRevenueCalculator_js.calculateBonusRevenue(actionDetail, actionsPerHour, equipment, gameData.itemDetailMap);

        // Apply efficiency multiplier to bonus revenue (efficiency repeats the action, including bonus rolls)
        const efficiencyBoostedBonusRevenue = bonusRevenue.totalBonusRevenue * efficiencyMultiplier;

        const revenuePerHour = baseRevenuePerHour + processingRevenueBonus + efficiencyBoostedBonusRevenue;

        const hasMissingPrices =
            drinkCosts.some((drink) => drink.missingPrice) ||
            baseOutputs.some((output) => output.missingPrice) ||
            processingConversions.some((conversion) => conversion.missingPrice) ||
            (bonusRevenue?.hasMissingPrices ?? false);

        const hasOutlierPrices =
            drinkCosts.some((drink) => drink.isOutlier) ||
            baseOutputs.some((output) => output.isOutlier) ||
            processingConversions.some((conversion) => conversion.isOutlier);

        // Calculate market tax (percentage of gross revenue) - skipped when producing for personal
        // use (excludeSellTax), since the output is never actually sold.
        const excludeSellTax = config.getSettingValue('profitCalc_excludeSellTax', false);
        const marketTax = excludeSellTax ? 0 : revenuePerHour * profitConstants_js.MARKET_TAX;

        // Calculate net profit (revenue - market tax - drink costs)
        const profitPerHour = revenuePerHour - marketTax - drinkCostPerHour;

        return {
            profitPerHour,
            profitPerAction: profitHelpers_js.calculateProfitPerAction(profitPerHour, actionsPerHour * efficiencyMultiplier), // Profit per action
            profitPerDay: profitHelpers_js.calculateProfitPerDay(profitPerHour), // Profit per day
            revenuePerHour,
            marketTax,
            excludeSellTax,
            drinkCostPerHour,
            drinkCosts, // Array of individual drink costs {name, priceEach, costPerHour}
            actionsPerHour, // Base actions per hour (without efficiency)
            baseOutputs, // Display-only base outputs {name, itemsPerHour, dropRate, priceEach, revenuePerHour}
            gourmetBonuses: [],
            totalEfficiency, // Total efficiency percentage
            efficiencyMultiplier, // Efficiency as multiplier (1 + totalEfficiency / 100)
            speedBonus,
            bonusRevenue, // Essence and rare find details
            gourmetBonus, // Gourmet bonus percentage
            processingBonus, // Processing Tea chance (as decimal)
            abundance: abundance, // Abundance talisman chance
            processingRevenueBonus, // Extra revenue from Processing conversions
            processingConversions, // Array of conversion details {rawItem, processedItem, valueGain}
            processingRevenueBonusPerAction, // Processing bonus per action
            gourmetRevenueBonus: 0,
            gourmetRevenueBonusPerAction: 0,
            gatheringQuantity: totalGathering, // Total gathering quantity bonus (as decimal) - renamed for display consistency
            hasMissingPrices,
            hasOutlierPrices,
            details: {
                levelEfficiency,
                houseEfficiency,
                teaEfficiency,
                equipmentEfficiency,
                equipmentEfficiencyItems,
                achievementEfficiency,
                personalEfficiency,
                gourmetBonus,
                communityBuffQuantity: communityGathering, // Community Buff component (as decimal)
                gatheringTeaBonus: gatheringTea, // Gathering Tea component (as decimal)
                achievementGathering: achievementGathering, // Achievement Tier component (as decimal)
                personalGathering: personalGathering, // Personal buff (seal) component (as decimal)
            },
        };
    }

    /**
     * Production Profit Calculator
     *
     * Calculates comprehensive profit/hour for production actions (Brewing, Cooking, Crafting, Tailoring, Cheesesmithing)
     * Reuses existing profit calculator from tooltip system.
     */


    /**
     * Calculate comprehensive profit for a production action
     * @param {string} actionHrid - Action HRID (e.g., "/actions/brewing/efficiency_tea")
     * @returns {Promise<Object|null>} Profit data or null if not applicable
     */
    async function calculateProductionProfit(actionHrid) {
        const gameData = dataManager.getInitClientData();
        const actionDetail = gameData.actionDetailMap[actionHrid];

        if (!actionDetail) {
            return null;
        }

        // Only process production actions with outputs
        if (!profitConstants_js.PRODUCTION_TYPES.includes(actionDetail.type)) {
            return null;
        }

        if (!actionDetail.outputItems || actionDetail.outputItems.length === 0) {
            return null; // No output - nothing to calculate
        }

        return profitCalculator.calculateProfit(actionDetail.outputItems[0].itemHrid);
    }

    /**
     * Task Profit Calculator
     * Calculates total profit for gathering and production tasks
     * Includes task rewards (coins, task tokens, Purple's Gift) + action profit
     */


    const GATHERING_TYPE_SET = new Set(profitConstants_js.GATHERING_TYPES);
    const PRODUCTION_TYPE_SET = new Set(profitConstants_js.PRODUCTION_TYPES);

    /**
     * Calculate Task Token value from Task Shop items
     * Uses same approach as Ranged Way Idle - find best Task Shop item
     * @returns {Object} Token value breakdown or error state
     */
    function calculateTaskTokenValue() {
        if (!expectedValueCalculator.isInitialized) {
            return {
                tokenValue: null,
                giftPerTask: null,
                totalPerToken: null,
                error: i18n.t('taskProfitCalculator.marketDataNotLoadedError'),
            };
        }

        const taskShopItems = [
            '/items/large_meteorite_cache',
            '/items/large_artisans_crate',
            '/items/large_treasure_chest',
        ];

        // Get expected value of each Task Shop item (all cost 30 tokens)
        const expectedValues = taskShopItems.map((itemHrid) => {
            const result = expectedValueCalculator.calculateExpectedValue(itemHrid);
            if (!result) {
                console.warn(`[TaskProfit] Expected value returned null for task shop item: ${itemHrid}`);
            }
            return result?.expectedValue || 0;
        });

        const bestValue = Math.max(...expectedValues);

        // Task Token value = best chest value / 30 (cost in tokens)
        const taskTokenValue = bestValue / 30;

        // Calculate Purple's Gift prorated value (divide by 50 tasks)
        const giftResult = expectedValueCalculator.calculateExpectedValue('/items/purples_gift');
        if (!giftResult) {
            console.warn('[TaskProfit] Expected value returned null for /items/purples_gift');
        }
        const giftValue = giftResult?.expectedValue || 0;
        const giftPerTask = giftValue / 50;

        return {
            tokenValue: taskTokenValue,
            giftPerTask: giftPerTask,
            totalPerToken: taskTokenValue + giftPerTask,
            error: null,
        };
    }

    /**
     * Calculate task reward value (coins + tokens + Purple's Gift)
     * @param {number} coinReward - Coin reward amount
     * @param {number} taskTokenReward - Task token reward amount
     * @returns {Object} Reward value breakdown
     */
    function calculateTaskRewardValue(coinReward, taskTokenReward) {
        const tokenData = calculateTaskTokenValue();

        if (tokenData.error) {
            return {
                coins: coinReward,
                taskTokens: 0,
                purpleGift: 0,
                total: coinReward,
                breakdown: {
                    tokenValue: 0,
                    tokensReceived: taskTokenReward,
                    giftPerTask: 0,
                },
                error: tokenData.error,
            };
        }

        const taskTokenValue = taskTokenReward * tokenData.tokenValue;
        const purpleGiftValue = taskTokenReward * tokenData.giftPerTask;

        return {
            coins: coinReward,
            taskTokens: taskTokenValue,
            purpleGift: purpleGiftValue,
            total: coinReward + taskTokenValue + purpleGiftValue,
            breakdown: {
                tokenValue: tokenData.tokenValue,
                tokensReceived: taskTokenReward,
                giftPerTask: tokenData.giftPerTask,
            },
            error: null,
        };
    }

    /**
     * Detect task type from locale-independent quest info
     * @param {Object} questInfo - Quest info { actionHrid, monsterHrid } from the task card's React fiber
     * @returns {string} Task type: 'gathering', 'production', 'combat', or 'unknown'
     */
    function detectTaskType(questInfo) {
        // Combat quests carry a monsterHrid
        if (questInfo?.monsterHrid) {
            return 'combat';
        }

        const actionHrid = questInfo?.actionHrid;
        if (!actionHrid) {
            return 'unknown';
        }

        const actionDetail = dataManager.getInitClientData()?.actionDetailMap?.[actionHrid];
        const actionTypeHrid = actionDetail?.actionTypeHrid || actionDetail?.type;
        if (!actionTypeHrid) {
            return 'unknown';
        }

        if (actionTypeHrid === '/action_types/combat') {
            return 'combat';
        }
        if (GATHERING_TYPE_SET.has(actionTypeHrid)) {
            return 'gathering';
        }
        if (PRODUCTION_TYPE_SET.has(actionTypeHrid)) {
            return 'production';
        }

        return 'unknown';
    }

    /**
     * Detect task type from the "Skill - Action" description text, in whatever language the game
     * client is set to (combat tasks are matched via matchDefeatDescription's locale-aware dual
     * English/translated matching; gathering/production skills still match on the English name only,
     * since quest-info-based detection is the preferred path and this is a fallback).
     * @param {string} taskDescription - Task description text (e.g., "Cheesesmithing - Holy Cheese")
     * @returns {string} Task type: 'gathering', 'production', 'combat', or 'unknown'
     */
    function detectTaskTypeFromDescription(taskDescription) {
        if (matchDefeatDescription(taskDescription) !== null) {
            return 'combat';
        }

        // Extract skill from "Skill - Action" format
        const skillMatch = taskDescription.match(/^([^-]+)\s*-/);
        if (!skillMatch) return 'unknown';

        const skill = skillMatch[1].trim().toLowerCase();

        if (profitConstants_js.GATHERING_TYPES.some((hrid) => hrid.split('/').pop() === skill)) {
            return 'gathering';
        }

        if (profitConstants_js.PRODUCTION_TYPES.some((hrid) => hrid.split('/').pop() === skill)) {
            return 'production';
        }

        return 'unknown';
    }

    /**
     * Parse task description to extract action HRID
     * Format: "Skill - Action Name" (e.g., "Cheesesmithing - Holy Cheese", "Milking - Cow")
     * @param {string} taskDescription - Task description text
     * @param {string} taskType - Task type (gathering/production)
     * @param {number} quantity - Task quantity
     * @param {number} currentProgress - Current progress (actions completed)
     * @returns {Object|null} {actionHrid, quantity, currentProgress, description} or null if parsing fails
     */
    function parseTaskDescription(taskDescription, taskType, quantity, currentProgress) {
        const gameData = dataManager.getInitClientData();
        if (!gameData) {
            console.warn('[TaskProfit] parseTaskDescription: initClientData is null', { taskDescription, taskType });
            return null;
        }

        const actionDetailMap = gameData.actionDetailMap;
        if (!actionDetailMap) {
            console.warn('[TaskProfit] parseTaskDescription: actionDetailMap missing from initClientData', {
                taskDescription,
            });
            return null;
        }

        // Extract action name from "Skill - Action" format
        const match = taskDescription.match(/^[^-]+\s*-\s*(.+)$/);
        if (!match) {
            console.warn('[TaskProfit] parseTaskDescription: regex did not match description', { taskDescription });
            return null;
        }

        const actionName = match[1].trim();

        // Find matching action HRID via the locale-aware name lookup (matches translated
        // display names as well as the client's English data names)
        const actionHrid = getActionHridFromName(actionName);
        if (actionHrid) {
            return { actionHrid, quantity, currentProgress, description: taskDescription };
        }

        console.warn('[TaskProfit] parseTaskDescription: no actionHrid found for action name', {
            taskDescription,
            extractedActionName: actionName,
            taskType,
            actionDetailMapSize: Object.keys(actionDetailMap).length,
        });
        return null;
    }

    /**
     * Calculate gathering task profit
     * @param {string} actionHrid - Action HRID
     * @param {number} quantity - Number of times to perform action
     * @returns {Promise<Object>} Profit breakdown
     */
    async function calculateGatheringTaskProfit(actionHrid, quantity) {
        let profitData;
        try {
            profitData = await calculateGatheringProfit(actionHrid);
        } catch {
            profitData = null;
        }

        if (!profitData) {
            return {
                totalValue: 0,
                breakdown: {
                    actionHrid,
                    quantity,
                    perAction: 0,
                },
            };
        }

        const hasMissingPrices = profitData.hasMissingPrices;

        const totals = profitHelpers_js.calculateGatheringActionTotalsFromBase({
            actionsCount: quantity,
            actionsPerHour: profitData.actionsPerHour,
            baseOutputs: profitData.baseOutputs,
            bonusDrops: profitData.bonusRevenue?.bonusDrops || [],
            processingRevenueBonusPerAction: profitData.processingRevenueBonusPerAction,
            gourmetRevenueBonusPerAction: profitData.gourmetRevenueBonusPerAction,
            drinkCostPerHour: profitData.drinkCostPerHour,
            efficiencyMultiplier: profitData.efficiencyMultiplier || 1,
            excludeSellTax: profitData.excludeSellTax,
        });

        return {
            totalValue: hasMissingPrices ? null : totals.totalProfit,
            hasMissingPrices,
            breakdown: {
                actionHrid,
                quantity,
                perAction: quantity > 0 ? totals.totalProfit / quantity : 0,
            },
            // Include detailed data for expandable display
            details: {
                profitPerHour: profitData.profitPerHour,
                actionsPerHour: profitData.actionsPerHour,
                baseOutputs: profitData.baseOutputs,
                gourmetBonuses: profitData.gourmetBonuses,
                bonusRevenue: profitData.bonusRevenue,
                processingConversions: profitData.processingConversions,
                processingRevenueBonusPerAction: profitData.processingRevenueBonusPerAction,
                processingBonus: profitData.processingBonus,
                gourmetRevenueBonusPerAction: profitData.gourmetRevenueBonusPerAction,
                gourmetBonus: profitData.gourmetBonus,
                efficiencyMultiplier: profitData.efficiencyMultiplier,
            },
        };
    }

    /**
     * Calculate production task profit
     * @param {string} actionHrid - Action HRID
     * @param {number} quantity - Number of times to perform action
     * @returns {Promise<Object>} Profit breakdown
     */
    async function calculateProductionTaskProfit(actionHrid, quantity) {
        let profitData;
        try {
            profitData = await calculateProductionProfit(actionHrid);
        } catch {
            profitData = null;
        }

        if (!profitData) {
            return {
                totalProfit: 0,
                breakdown: {
                    actionHrid,
                    quantity,
                    outputValue: 0,
                    materialCost: 0,
                    perAction: 0,
                },
            };
        }

        const hasMissingPrices = profitData.hasMissingPrices;

        const bonusDrops = profitData.bonusRevenue?.bonusDrops || [];
        const totals = profitHelpers_js.calculateProductionActionTotalsFromBase({
            actionsCount: quantity,
            actionsPerHour: profitData.actionsPerHour,
            outputAmount: profitData.outputAmount || 1,
            outputPrice: profitData.outputPrice,
            gourmetBonus: profitData.gourmetBonus || 0,
            prosperityCoinsPerAction: profitData.prosperityCoinsPerAction || 0,
            bonusDrops,
            materialCosts: profitData.materialCosts,
            totalTeaCostPerHour: profitData.totalTeaCostPerHour,
            efficiencyMultiplier: profitData.efficiencyMultiplier || 1,
            excludeSellTax: profitData.excludeSellTax,
        });

        return {
            totalProfit: hasMissingPrices ? null : totals.totalProfit,
            hasMissingPrices,
            breakdown: {
                actionHrid,
                quantity,
                outputValue: totals.totalBaseRevenue + totals.totalGourmetRevenue + totals.totalProsperityCoins,
                materialCost: totals.totalMaterialCost + totals.totalTeaCost,
                perAction: quantity > 0 ? totals.totalProfit / quantity : 0,
            },
            // Include detailed data for expandable display
            details: {
                profitPerHour: profitData.profitPerHour,
                materialCosts: profitData.materialCosts,
                teaCosts: profitData.teaCosts,
                outputAmount: profitData.outputAmount,
                itemName: profitData.itemName,
                itemHrid: profitData.itemHrid,
                gourmetBonus: profitData.gourmetBonus,
                prosperity: profitData.prosperity,
                prosperityCoins: totals.totalProsperityCoins,
                priceEach: profitData.outputPrice,
                outputPriceMissing: profitData.outputPriceMissing,
                actionsPerHour: profitData.actionsPerHour,
                efficiencyMultiplier: profitData.efficiencyMultiplier || 1,
                bonusRevenue: profitData.bonusRevenue,
            },
        };
    }

    /**
     * Calculate complete task profit
     * @param {Object} taskData - Task data {description, coinReward, taskTokenReward}
     * @param {Object|null} [questInfo=null] - Locale-independent quest info {actionHrid, monsterHrid}
     * resolved from the task card's React fiber. Missing action details fall back to description parsing.
     * @returns {Promise<Object|null>} Profit breakdown, error result, or null for combat
     */
    async function calculateTaskProfit(taskData, questInfo = null) {
        let taskType = questInfo ? detectTaskType(questInfo) : detectTaskTypeFromDescription(taskData.description);
        if (taskType === 'combat') return null;
        let taskInfo = null;

        if (questInfo?.actionHrid && (taskType === 'gathering' || taskType === 'production')) {
            taskInfo = {
                actionHrid: questInfo.actionHrid,
                quantity: taskData.quantity,
                currentProgress: taskData.currentProgress,
                description: taskData.description,
            };
        }
        // Fallback parsing from description text (quest info missing, or type unknown above)
        if (!taskInfo) {
            taskInfo = parseTaskDescription(taskData.description, taskType, taskData.quantity, taskData.currentProgress);
            if (!taskInfo) {
                // Return error state for UI to display "Unable to calculate"
                return {
                    type: taskType,
                    error: 'Unable to parse task description',
                    totalProfit: 0,
                };
            }

            // Text parsing resolved the action - re-derive its type from the action HRID so the
            // correct profit calculator runs even if the description-based guess was 'unknown'
            if (taskType !== 'gathering' && taskType !== 'production') {
                taskType = detectTaskType({ actionHrid: taskInfo.actionHrid });
            }
        }

        const rewardValue = calculateTaskRewardValue(taskData.coinReward, taskData.taskTokenReward);

        let actionProfit = null;
        if (taskType === 'gathering') {
            actionProfit = await calculateGatheringTaskProfit(taskInfo.actionHrid, taskInfo.quantity);
        } else if (taskType === 'production') {
            actionProfit = await calculateProductionTaskProfit(taskInfo.actionHrid, taskInfo.quantity);
        }

        if (!actionProfit) {
            return {
                type: taskType,
                error: 'Unable to calculate action profit',
                totalProfit: 0,
            };
        }

        const actionValue = taskType === 'production' ? actionProfit.totalProfit : actionProfit.totalValue;
        const hasMissingPrices = actionProfit.hasMissingPrices;
        const totalProfit = hasMissingPrices ? null : rewardValue.total + actionValue;

        return {
            type: taskType,
            totalProfit,
            hasMissingPrices,
            rewards: rewardValue,
            action: actionProfit,
            taskInfo: taskInfo,
        };
    }

    /**
     * Combat Zone Bottleneck
     *
     * Given the active combat quests mapped to one zone and that zone's combat-sim SimResult,
     * finds the quest that takes longest to finish (the "bottleneck") and the total number of
     * fights needed in the zone to clear every quest there, since the player keeps fighting at
     * the zone's natural spawn mix until the slowest-progressing quest completes.
     */

    /**
     * P(X >= k) for X ~ Binomial(n, q), 0 < q < 1. Sums the lower tail in log space so large n
     * with small q cannot underflow the starting term.
     * @param {number} n - Number of fights
     * @param {number} q - Per-fight kill probability of the bottleneck monster
     * @param {number} k - Kills needed
     * @returns {number}
     */
    function binomialAtLeast(n, q, k) {
        if (k <= 0) return 1;
        if (k > n) return 0;
        const logRatio = Math.log(q) - Math.log1p(-q);
        let logPmf = n * Math.log1p(-q);
        let lowerTail = Math.exp(logPmf);
        for (let i = 0; i < k - 1; i++) {
            logPmf += Math.log((n - i) / (i + 1)) + logRatio;
            lowerTail += Math.exp(logPmf);
        }
        return Math.max(0, 1 - lowerTail);
    }

    /**
     * Smallest number of fights after which the bottleneck monster has been killed at least
     * `remaining` times with probability >= `probability`, assuming it appears at most once per
     * fight with per-fight probability `q`.
     * @param {number} remaining - Kills still needed
     * @param {number} q - Per-fight kill probability (kills / encounters from the sim result)
     * @param {number} probability - Target coverage in (0, 1), e.g. 0.9
     * @returns {number|null} Null when the model does not apply (q <= 0 or q >= 1)
     */
    function fightsForQuantile(remaining, q, probability) {
        if (!(q > 0 && q < 1)) return null;
        if (remaining <= 0) return 0;

        let hi = Math.max(remaining, Math.ceil(remaining / q));
        for (let i = 0; i < 60 && binomialAtLeast(hi, q, remaining) < probability; i++) hi *= 2;

        let lo = remaining;
        while (lo < hi) {
            const mid = Math.floor((lo + hi) / 2);
            if (binomialAtLeast(mid, q, remaining) >= probability) hi = mid;
            else lo = mid + 1;
        }
        return lo;
    }

    /**
     * The game credits each kill to a single task, so several tasks on the same monster share one
     * kill stream: their remaining kills add up rather than progressing in parallel.
     * @param {Array<{hrid: string, name: string, remaining: number, killsPerHour: number, hoursNeeded: number}>} zoneTasks
     * @returns {Array<{hrid: string, name: string, remaining: number, killsPerHour: number, hoursNeeded: number}>}
     */
    function mergeTasksByMonster(zoneTasks) {
        const byMonster = new Map();
        for (const task of zoneTasks) {
            const existing = byMonster.get(task.hrid);
            if (!existing) {
                byMonster.set(task.hrid, { ...task });
                continue;
            }
            existing.remaining += task.remaining;
            existing.hoursNeeded = existing.killsPerHour > 0 ? existing.remaining / existing.killsPerHour : Infinity;
        }
        return [...byMonster.values()];
    }

    /**
     * @param {Array<{hrid: string, name: string, remaining: number, killsPerHour: number, hoursNeeded: number}>} zoneTasks
     *   Active combat quests mapped to this zone.
     * @param {Object} simResult - SimResult for this zone (must have an `encounters` count: total
     *   finished encounters, kill or wipe, party-wide).
     * @param {number} simHours - Hours the sim represented by simResult actually ran for.
     * @param {number|null} [percentile] - Coverage to report for the bottleneck (0.5 = median,
     *   0.9 = 90%). Omitted/null, or when the binomial model does not apply (the monster averages one
     *   or more kills per fight), reports the mean-based estimate instead.
     * @returns {{hoursNeeded: number, fightsNeeded: number, percentile: number|null, medianFightsNeeded: number|null,
     *   medianHoursNeeded: number|null, bottleneckHrid: string, bottleneckName: string}|null}
     *   Null when there are no quests in the zone. `percentile` is the coverage actually used for
     *   `fightsNeeded`/`hoursNeeded`, or null when the mean-based fallback was used.
     */
    function computeZoneBottleneck(zoneTasks, simResult, simHours, percentile = null) {
        if (!zoneTasks.length) return null;

        const bottleneck = mergeTasksByMonster(zoneTasks).reduce((a, b) => (a.hoursNeeded > b.hoursNeeded ? a : b));
        // encounters (not deaths) is the true fight count: deaths excludes wipes with zero kills and
        // includes the player's own death entries, which would otherwise inflate this total.
        const totalFightsPerHour = (simResult.encounters || 0) / simHours;
        const meanFights = totalFightsPerHour > 0 ? Math.round(totalFightsPerHour * bottleneck.hoursNeeded) : Infinity;

        const killsPerFight = totalFightsPerHour > 0 ? bottleneck.killsPerHour / totalFightsPerHour : 0;
        const medianFights = fightsForQuantile(bottleneck.remaining, killsPerFight, 0.5);
        const chosenFights =
            percentile === 0.5
                ? medianFights
                : percentile === null
                  ? null
                  : fightsForQuantile(bottleneck.remaining, killsPerFight, percentile);

        return {
            hoursNeeded: chosenFights !== null ? chosenFights / totalFightsPerHour : bottleneck.hoursNeeded,
            fightsNeeded: chosenFights !== null ? chosenFights : meanFights,
            percentile: chosenFights !== null ? percentile : null,
            medianFightsNeeded: medianFights,
            medianHoursNeeded: medianFights !== null ? medianFights / totalFightsPerHour : null,
            bottleneckHrid: bottleneck.hrid,
            bottleneckName: bottleneck.name,
        };
    }

    /**
     * Shared helpers for the percentile-based combat zone fight estimates (task cards and the
     * task statistics popup): reads the coverage setting and builds the percentile label and the
     * "median" hover hint.
     */


    const ALLOWED_PERCENTS = [50, 80, 90, 95];
    const DEFAULT_PERCENT = 90;

    /**
     * @returns {number} Selected coverage as a fraction (0.5 - 0.95)
     */
    function getZoneEstimatePercentile() {
        const raw = Number(config.getSettingValue('taskCombatEstimatePercentile', String(DEFAULT_PERCENT)));
        return (ALLOWED_PERCENTS.includes(raw) ? raw : DEFAULT_PERCENT) / 100;
    }

    /**
     * @param {number|null} percentile - Coverage actually used, or null when the mean fallback was used
     * @returns {string} Localized suffix such as " (90%)", or '' for the mean fallback
     */
    function formatPercentileSuffix(percentile) {
        if (percentile === null || percentile === undefined) return '';
        return i18n.t('taskProfitDisplay.zonePercentileSuffix', { percent: Math.round(percentile * 100) });
    }

    /**
     * Build the circled "?" indicator whose tooltip shows the median estimate next to the
     * conservative figure on the main line.
     * @param {{percentile: number|null, medianFightsNeeded: number|null, medianHoursNeeded: number|null}} estimate
     * @returns {HTMLElement|null} Null when the main line already is the median, or no median exists
     */
    function createMedianHint(estimate) {
        if (estimate.percentile === null || estimate.percentile === undefined) return null;
        if (estimate.percentile === 0.5) return null;
        if (!Number.isFinite(estimate.medianFightsNeeded) || !Number.isFinite(estimate.medianHoursNeeded)) return null;

        const hint = document.createElement('span');
        hint.className = 'mwi-zone-estimate-hint';
        hint.textContent = '?';
        hint.title = i18n.t('taskProfitDisplay.zoneMedianHint', {
            percent: Math.round(estimate.percentile * 100),
            fights: formatters_js.formatKMB(estimate.medianFightsNeeded),
            time: formatters_js.timeReadable(Math.round(estimate.medianHoursNeeded * 3600)),
        });
        hint.addEventListener('click', (e) => e.stopPropagation());
        hint.style.cssText =
            'display: inline-flex; align-items: center; justify-content: center; width: 12px; height: 12px; margin-left: 4px; border: 1px solid currentColor; border-radius: 50%; font-size: 9px; line-height: 1; cursor: help; opacity: 0.8;';
        return hint;
    }

    /**
     * Task Profit Display
     * Shows profit calculation on task cards
     * Expandable breakdown on click
     */


    // Language-neutral: matches the "current / total" progress pair regardless of the
    // localized "Progress:" label, including the full-width slash used by the zh client.
    // The non-digit boundaries avoid grabbing fragments of longer numbers (e.g. reward counts).
    const REGEX_TASK_PROGRESS = /(?:^|[^\d])(\d+)\s*[/／]\s*(\d+)(?:[^\d]|$)/;
    const RATING_MODE_TOKENS = 'tokens';
    const RATING_MODE_GOLD = 'gold';

    const HOUSE_ROOM_MAP = {
        '/action_types/cheesesmithing': '/house_rooms/forge',
        '/action_types/cooking': '/house_rooms/kitchen',
        '/action_types/crafting': '/house_rooms/workshop',
        '/action_types/foraging': '/house_rooms/garden',
        '/action_types/milking': '/house_rooms/dairy_barn',
        '/action_types/tailoring': '/house_rooms/sewing_parlor',
        '/action_types/woodcutting': '/house_rooms/log_shed',
        '/action_types/brewing': '/house_rooms/brewery',
    };

    /**
     * Apply the task badge speed to an action rate, without exceeding the game's minimum action time
     * @param {number} actionsPerHour - Rate without task speed
     * @returns {number} Rate with task speed
     */
    function applyTaskSpeed(actionsPerHour) {
        const taskSpeedBonus = dataManager.getTaskSpeedBonus();
        return Math.min(actionsPerHour * (1 + taskSpeedBonus / 100), profitHelpers_js.calculateActionsPerHour(profitConstants_js.MIN_ACTION_TIME_SECONDS));
    }

    /**
     * Calculate task completion time in seconds based on task progress and action rates
     * @param {Object} profitData - Profit calculation result
     * @returns {number|null} Completion time in seconds or null if unavailable
     */
    function calculateTaskCompletionSeconds(profitData) {
        const actionsPerHour = profitData?.action?.details?.actionsPerHour;
        const totalQuantity = profitData?.taskInfo?.quantity;

        if (!actionsPerHour || !totalQuantity) {
            return null;
        }

        const currentProgress = profitData.taskInfo.currentProgress || 0;
        const remainingActions = Math.max(totalQuantity - currentProgress, 0);
        if (remainingActions <= 0) {
            return 0;
        }

        return calculateTaskSeconds(profitData, remainingActions, actionsPerHour);
    }

    /**
     * Skill XP still to be earned by finishing a gathering or production task.
     * @param {Object} profitData - Task profit data
     * @returns {number|null} XP including current bonuses, or null when unknown or nothing remains
     */
    function calculateTaskRemainingXp(profitData) {
        const { actionHrid, quantity, currentProgress } = profitData?.taskInfo || {};
        const remainingActions = (quantity || 0) - (currentProgress || 0);
        if (!actionHrid || remainingActions <= 0) return null;

        const expData = experienceCalculator_js.calculateExpPerHour(actionHrid);
        return expData ? Math.round(remainingActions * expData.modifiedXP) : null;
    }

    function calculateTaskSeconds(profitData, quantity, actionsPerHour) {
        const multiplier = profitData.action.details.efficiencyMultiplier;
        const actions = Math.ceil(quantity / (multiplier > 0 ? multiplier : 1));
        return profitHelpers_js.calculateSecondsForActions(actions, applyTaskSpeed(actionsPerHour));
    }

    /** Rate calculations use full task time regardless of progress. */
    function calculateTaskTotalSeconds(profitData) {
        const actionsPerHour = profitData?.action?.details?.actionsPerHour;
        const quantity = profitData?.taskInfo?.quantity;
        if (!actionsPerHour || !quantity) return null;
        return calculateTaskSeconds(profitData, quantity, actionsPerHour);
    }

    /**
     * Calculate task efficiency rating data
     * @param {Object} profitData - Profit calculation result
     * @param {string} ratingMode - Rating mode (tokens or gold)
     * @returns {Object|null} Rating data or null if unavailable
     */
    function calculateTaskEfficiencyRating(profitData, ratingMode) {
        const completionSeconds = calculateTaskTotalSeconds(profitData);
        if (!completionSeconds || completionSeconds <= 0) {
            return null;
        }

        const hours = completionSeconds / 3600;

        if (ratingMode === RATING_MODE_GOLD) {
            if (profitData.rewards?.error || profitData.totalProfit === null || profitData.totalProfit === undefined) {
                return {
                    value: null,
                    unitLabel: i18n.t('taskProfitDisplay.goldPerHourUnit'),
                    error: profitData.rewards?.error || i18n.t('taskProfitDisplay.missingPriceDataError'),
                };
            }

            return {
                value: profitData.totalProfit / hours,
                unitLabel: i18n.t('taskProfitDisplay.goldPerHourUnit'),
                error: null,
            };
        }

        const tokensReceived = profitData.rewards?.breakdown?.tokensReceived ?? 0;
        return {
            value: tokensReceived / hours,
            unitLabel: i18n.t('taskProfitDisplay.tokensPerHourUnit'),
            error: null,
        };
    }

    function createRatingLine(ratingMode, ratingData) {
        const ratingLine = document.createElement('div');
        ratingLine.className = 'mwi-task-profit-rating';
        ratingLine.style.cssText = 'margin-top: 2px; font-size: 0.7rem;';

        if (!ratingData || ratingData.value === null) {
            const warningText = ratingData?.error ? ' ⚠' : '';
            ratingLine.style.color = config.COLOR_WARNING;
            ratingLine.textContent = `⚡ --${warningText} ${ratingData?.unitLabel || ''}`.trim();
        } else {
            const ratingValue = formatters_js.formatKMB(ratingData.value);
            ratingLine.dataset.ratingValue = `${ratingData.value}`;
            ratingLine.dataset.ratingMode = ratingMode;
            ratingLine.style.color = config.COLOR_ACCENT;
            ratingLine.textContent = `⚡ ${ratingValue} ${ratingData.unitLabel}`;
        }
        return ratingLine;
    }

    function getProfitColor(profitData) {
        if (profitData.hasMissingPrices) return config.COLOR_ACCENT;
        return profitData.totalProfit >= 0 ? '#4ade80' : config.COLOR_LOSS;
    }

    /**
     * Build inventory lookup map (itemHrid → count) for inventory location only
     * @returns {Object} Map of itemHrid to count
     */
    function buildInventoryMap() {
        const inventory = dataManager.getInventory();
        const invMap = {};
        if (inventory) {
            for (const item of inventory) {
                if (item.itemLocationHrid === '/item_locations/inventory') {
                    invMap[item.itemHrid] = (invMap[item.itemHrid] || 0) + item.count;
                }
            }
        }
        return invMap;
    }

    /**
     * Calculate materials availability from material list and inventory map
     * @param {Array} materials - Array of { h: itemHrid, a: amountPerAction, n: name }
     * @param {number} remaining - Remaining actions needed
     * @param {Object} invMap - Inventory map (itemHrid → count)
     * @returns {Object} { craftable, details: [{ name, have, need, enough }] }
     */
    function calcMaterialsAvailability(materials, remaining, invMap) {
        let craftable = Infinity;
        const details = [];
        for (const mat of materials) {
            const have = invMap[mat.h] || 0;
            const need = mat.a * remaining;
            const canDo = Math.floor(have / mat.a);
            if (canDo < craftable) craftable = canDo;
            details.push({ hrid: mat.h, name: mat.n, have, need, enough: have >= need });
        }
        if (craftable === Infinity) craftable = 0;
        return { craftable, details };
    }

    /**
     * Build a materials availability badge for production tasks
     * Shows how many actions the player can complete with current inventory
     * @param {Object} profitData - Profit calculation result
     * @param {Function} bindToggle - Register the collapsible section on the current display
     * @returns {HTMLElement|null} Badge element or null if not applicable
     */
    function buildMaterialsBadge(profitData, bindToggle) {
        if (profitData.type !== 'production') return null;

        const materialCosts = profitData.action?.details?.materialCosts;
        if (!materialCosts || materialCosts.length === 0) return null;

        const remaining = Math.max((profitData.taskInfo?.quantity || 0) - (profitData.taskInfo?.currentProgress || 0), 0);
        if (remaining <= 0) return null;

        const invMap = buildInventoryMap();

        // Build materials data with names for display
        const materialsJson = [];
        for (const mat of materialCosts) {
            if (!mat.amount || mat.amount <= 0) continue;
            materialsJson.push({ h: mat.itemHrid, a: mat.amount, n: mat.itemName || mat.itemHrid });
        }
        if (materialsJson.length === 0) return null;

        const { craftable, details } = calcMaterialsAvailability(materialsJson, remaining, invMap);
        const enough = craftable >= remaining;

        const container = document.createElement('div');
        container.className = 'mwi-task-materials';
        container.style.cssText = 'margin-top: 2px; font-size: 0.7rem;';

        // Store data for live inventory updates
        container.dataset.materials = JSON.stringify(materialsJson);
        container.dataset.remaining = remaining;

        // Clickable summary line
        const summary = document.createElement('div');
        summary.style.cssText = 'cursor: pointer; user-select: none;';
        summary.style.color = enough ? '#4ade80' : config.COLOR_WARNING;
        summary.textContent = `\u{1F4E6} ${craftable}/${remaining} \u25B8`;
        summary.setAttribute('data-materials-summary', 'true');
        container.appendChild(summary);

        // Expandable detail section (hidden by default)
        const detailSection = document.createElement('div');
        detailSection.setAttribute('data-materials-detail', 'true');
        detailSection.style.cssText =
            'display: none; margin-top: 4px; padding: 4px 6px; background: rgba(0,0,0,0.2); border-radius: 4px;';
        renderMaterialDetails(detailSection, details);
        container.appendChild(detailSection);

        bindToggle('materials', summary, detailSection);
        return container;
    }

    /**
     * Render material detail lines into a container
     * @param {HTMLElement} container - Detail section element
     * @param {Array} details - Array of { name, have, need, enough }
     */
    function renderMaterialDetails(container, details) {
        container.innerHTML = '';
        for (const d of details) {
            const line = document.createElement('div');
            line.style.color = d.enough ? '#4ade80' : config.COLOR_WARNING;
            line.textContent = `${getItemName(d.hrid, d.name)}: ${formatters_js.formatKMB(d.have)} / ${formatters_js.formatKMB(d.need)}`;
            container.appendChild(line);
        }
    }

    /**
     * Recalculate all visible materials badges using fresh inventory data
     */
    function refreshMaterialsBadges() {
        const containers = document.querySelectorAll('.mwi-task-materials');
        if (containers.length === 0) return;

        const invMap = buildInventoryMap();

        for (const container of containers) {
            let materials;
            try {
                materials = JSON.parse(container.dataset.materials);
            } catch {
                continue;
            }

            const remaining = parseInt(container.dataset.remaining, 10) || 0;
            const { craftable, details } = calcMaterialsAvailability(materials, remaining, invMap);
            const enough = craftable >= remaining;

            const detailSection = container.querySelector('[data-materials-detail]');
            const expanded = detailSection && detailSection.style.display !== 'none';
            const summary = container.querySelector('[data-materials-summary]');
            if (summary) {
                summary.style.color = enough ? '#4ade80' : config.COLOR_WARNING;
                summary.textContent = `\u{1F4E6} ${craftable}/${remaining} ${expanded ? '\u25BE' : '\u25B8'}`;
            }

            if (expanded) {
                renderMaterialDetails(detailSection, details);
            }
        }
    }

    const HEX_COLOR_PATTERN = /^#?[0-9a-f]{6}$/i;

    /**
     * Convert a hex color to RGB
     * @param {string} hex - Hex color string
     * @returns {Object|null} RGB values or null when invalid
     */
    function parseHexColor(hex) {
        if (!hex || !HEX_COLOR_PATTERN.test(hex)) {
            return null;
        }

        const normalized = hex.startsWith('#') ? hex.slice(1) : hex;
        return {
            r: Number.parseInt(normalized.slice(0, 2), 16),
            g: Number.parseInt(normalized.slice(2, 4), 16),
            b: Number.parseInt(normalized.slice(4, 6), 16),
        };
    }

    /**
     * Convert RGB values to a CSS color string
     * @param {Object} rgb - RGB values
     * @returns {string} CSS rgb color string
     */
    function formatRgbColor({ r, g, b }) {
        return `rgb(${r}, ${g}, ${b})`;
    }

    /**
     * Interpolate between two RGB colors
     * @param {Object} startColor - RGB start color
     * @param {Object} endColor - RGB end color
     * @param {number} ratio - Interpolation ratio
     * @returns {Object} RGB color
     */
    function interpolateRgbColor(startColor, endColor, ratio) {
        return {
            r: Math.round(startColor.r + (endColor.r - startColor.r) * ratio),
            g: Math.round(startColor.g + (endColor.g - startColor.g) * ratio),
            b: Math.round(startColor.b + (endColor.b - startColor.b) * ratio),
        };
    }

    /**
     * Convert a rating value into a relative gradient color
     * @param {number} value - Rating value
     * @param {number} minValue - Minimum rating value
     * @param {number} maxValue - Maximum rating value
     * @param {string} minColor - CSS color for lowest value
     * @param {string} maxColor - CSS color for highest value
     * @param {string} fallbackColor - Color to use when value is invalid
     * @returns {string} CSS color value
     */
    function getRelativeEfficiencyGradientColor(value, minValue, maxValue, minColor, maxColor, fallbackColor) {
        if (!Number.isFinite(value) || !Number.isFinite(minValue) || !Number.isFinite(maxValue) || maxValue <= minValue) {
            return fallbackColor;
        }

        const startColor = parseHexColor(minColor);
        const endColor = parseHexColor(maxColor);
        if (!startColor || !endColor) {
            return fallbackColor;
        }

        const normalized = (value - minValue) / (maxValue - minValue);
        const clamped = Math.min(Math.max(normalized, 0), 1);
        const blendedColor = interpolateRgbColor(startColor, endColor, clamped);
        return formatRgbColor(blendedColor);
    }

    /**
     * TaskProfitDisplay class manages task profit UI
     */
    class TaskProfitDisplay {
        constructor() {
            this.isActive = false;
            this.unregisterHandlers = []; // Store unregister functions
            this.retryHandler = null; // Retry handler reference for cleanup
            this.marketDataRetryHandler = null; // Market data retry handler
            this.pendingTaskNodes = new Set(); // Track task nodes waiting for data
            this.eventListeners = new WeakMap(); // Store listeners for cleanup
            this.profitRequests = new WeakMap(); // Latest calculation per task node
            this.isInitialized = false;
            this.pendingTimeouts = new Set();
            this.queuePassTimer = null;
            this.materialsPassPending = false;
            this.profitPassPending = false; // One update pass covers every task card that appeared in the same burst
            this.marketDataInitPromise = null; // Guard against duplicate market data inits
            this._simQueue = Promise.resolve();
        }

        /**
         * Schedule a timeout owned by this feature and remove it from the registry
         * as soon as it fires. This keeps the registry bounded during long sessions.
         * @param {Function} callback
         * @param {number} delay
         * @returns {number}
         */
        _scheduleTimeout(callback, delay) {
            const timeoutId = setTimeout(() => {
                this.pendingTimeouts.delete(timeoutId);
                callback();
            }, delay);
            this.pendingTimeouts.add(timeoutId);
            return timeoutId;
        }

        /**
         * Cancel all feature-owned timeouts.
         */
        _clearPendingTimeouts() {
            for (const timeoutId of this.pendingTimeouts) {
                clearTimeout(timeoutId);
            }
            this.pendingTimeouts.clear();
            this.queuePassTimer = null;
            this.materialsPassPending = false;
            this.profitPassPending = false;
        }

        /**
         * Schedule one profit update pass. A pass already covers every task card on the board, so cards
         * appearing together (a board opening with dozens of tasks) share a single pass.
         */
        _scheduleProfitPass() {
            if (this.profitPassPending) return;
            this.profitPassPending = true;
            this._scheduleTimeout(() => {
                this.profitPassPending = false;
                this.updateTaskProfits();
            }, 100);
        }

        /**
         * Setup settings listeners for feature toggle and color changes
         */
        setupSettingListener() {
            config.onSettingChange('taskProfitCalculator', (value) => {
                if (value) {
                    this.initialize();
                    this.updateTaskProfits(true);
                } else if (
                    config.getSetting('taskGoMerge') ||
                    config.getSetting('taskQueuedIndicator') ||
                    config.getSetting('taskMaterialsIndicator') ||
                    config.getSetting('taskEfficiencyRating')
                ) {
                    this.updateTaskProfits(true);
                } else {
                    this.disable();
                }
            });

            const refreshRatings = () => {
                if (this.isInitialized) this.updateTaskProfits(true);
            };
            config.onSettingChange('taskEfficiencyRating', refreshRatings);
            config.onSettingChange('taskEfficiencyRatingMode', refreshRatings);
            config.onSettingChange('taskXpGain', refreshRatings);

            config.onSettingChange('taskEfficiencyGradient', () => {
                if (this.isInitialized) {
                    this.updateEfficiencyGradientColors();
                }
            });

            config.onSettingChange('taskQueuedIndicator', (value) => {
                if (this.isInitialized) {
                    if (value) {
                        this.updateQueuedIndicators();
                    } else {
                        document.querySelectorAll('.mwi-task-queued-indicator').forEach((el) => el.remove());
                    }
                } else if (value) {
                    this.initialize();
                }
            });

            config.onSettingChange('color_accent', () => {
                if (this.isInitialized) {
                    this.refresh();
                }
            });
        }

        /**
         * Initialize task profit display
         */
        initialize() {
            // Guard FIRST (before feature check)
            if (this.isInitialized) {
                return;
            }

            if (
                !config.getSetting('taskProfitCalculator') &&
                !config.getSetting('taskGoMerge') &&
                !config.getSetting('taskQueuedIndicator') &&
                !config.getSetting('taskMaterialsIndicator') &&
                !config.getSetting('taskEfficiencyRating')
            ) {
                return;
            }

            // Set up retry handler for when game data loads
            if (!dataManager.getInitClientData()) {
                if (!this.retryHandler) {
                    this.retryHandler = () => {
                        // Retry all pending task nodes
                        this.retryPendingTasks();
                    };
                    dataManager.on('character_initialized', this.retryHandler);
                }
            }

            // Set up retry handler for when market data loads
            if (!this.marketDataRetryHandler) {
                this.marketDataRetryHandler = () => {
                    // Retry all pending task nodes when market data becomes available
                    this.retryPendingTasks();
                };
                dataManager.on('expected_value_initialized', this.marketDataRetryHandler);
            }

            this.registerWebSocketListeners();

            this.registerDOMObservers();

            this.updateTaskProfits();
            this.updateQueuedIndicators();

            this.isActive = true;
            this.isInitialized = true;
        }

        /**
         * Register WebSocket message listeners
         */
        registerWebSocketListeners() {
            const questsHandler = (data) => {
                if (!data.endCharacterQuests) return;

                // Wait for game to update DOM before recalculating profits
                this._scheduleTimeout(() => {
                    this.updateTaskProfits();
                    this._refreshOpenCombatEstimateResults();
                }, 250);
            };

            webSocketHook.on('quests_updated', questsHandler);

            this.unregisterHandlers.push(() => {
                webSocketHook.off('quests_updated', questsHandler);
            });

            // Listen for action queue changes to update queued indicators
            const actionsHandler = () => {
                this._scheduleTimeout(() => {
                    this.updateQueuedIndicators();
                }, 250);
            };

            dataManager.on('actions_updated', actionsHandler);

            this.unregisterHandlers.push(() => {
                dataManager.off('actions_updated', actionsHandler);
            });

            // Refresh materials badges when inventory changes
            const materialsHandler = () => {
                if (this.materialsPassPending) return;
                this.materialsPassPending = true;
                this._scheduleTimeout(() => {
                    this.materialsPassPending = false;
                    refreshMaterialsBadges();
                }, 250);
            };

            dataManager.on('items_updated', materialsHandler);

            this.unregisterHandlers.push(() => {
                dataManager.off('items_updated', materialsHandler);
            });

            // Refresh combat estimate loadout dropdowns when snapshots arrive
            const loadoutsHandler = () => {
                document.querySelectorAll('.mwi-combat-est-loadout').forEach((select) => {
                    const container = select.closest('.mwi-task-profit');
                    const taskNode = container?.closest('[class*="RandomTask_randomTask"]');
                    if (!taskNode) return;
                    const taskData = this.parseTaskData(taskNode);
                    if (taskData) {
                        const selectedLoadoutName = select.value;
                        const selectedMode = container.querySelector('.mwi-combat-est-mode')?.dataset.mode || 'solo';
                        this._renderCombatEstimateConfig(container, taskData, selectedLoadoutName, selectedMode);
                    }
                });
            };

            loadoutState.onUpdate(loadoutsHandler);

            this.unregisterHandlers.push(() => {
                loadoutState.offUpdate(loadoutsHandler);
            });
        }

        /**
         * Register DOM observers
         */
        registerDOMObservers() {
            const unregisterTaskList = domObserver.onClass('TaskProfitDisplay-TaskList', 'TasksPanel_taskList', () => {
                this.updateTaskProfits();
                this.updateQueuedIndicators();
            });
            this.unregisterHandlers.push(unregisterTaskList);

            const unregisterTask = domObserver.onClass('TaskProfitDisplay-Task', 'RandomTask_randomTask', (taskNode) => {
                this._setupTaskNode(taskNode);
                // Allow the last card's native Go button to settle before the board-wide scan.
                if (this.queuePassTimer !== null) {
                    clearTimeout(this.queuePassTimer);
                    this.pendingTimeouts.delete(this.queuePassTimer);
                }
                this.queuePassTimer = this._scheduleTimeout(() => {
                    this.queuePassTimer = null;
                    this.updateQueuedIndicators();
                }, 150);
            });
            this.unregisterHandlers.push(unregisterTask);

            // Initial scan for task nodes already in the DOM (handles race condition
            // where tasks render before observer registers)
            const existingTaskNodes = document.querySelectorAll('[class*="RandomTask_randomTask"]');
            for (const taskNode of existingTaskNodes) {
                this._setupTaskNode(taskNode);
            }
        }

        /**
         * Set up a task node with profit display and Go button merge handler
         * @param {HTMLElement} taskNode
         */
        _setupTaskNode(taskNode) {
            // Small delay to let task data settle
            this._scheduleProfitPass();

            // Merge duplicate task Go buttons: sum goalCount - currentCount across all
            // in-progress tasks with the same actionHrid/monsterHrid and overwrite the input
            const goBtn = taskNode.querySelector('button.Button_success__6d6kU');
            if (goBtn) {
                if (goBtn.dataset.mwiGoMerge) return;
                goBtn.dataset.mwiGoMerge = '1';

                goBtn.addEventListener(
                    'click',
                    () => {
                        if (!config.getSetting('taskGoMerge')) return;

                        // Extract the quest for this task card from the fiber tree
                        const rootEl = document.getElementById('root');
                        const rootFiber =
                            rootEl?._reactRootContainer?.current || rootEl?._reactRootContainer?._internalRoot?.current;
                        if (!rootFiber) return;

                        function walk(fiber, target) {
                            if (!fiber) return null;
                            if (fiber.stateNode === target) return fiber;
                            return walk(fiber.child, target) || walk(fiber.sibling, target);
                        }

                        const btnFiber = walk(rootFiber, goBtn);
                        if (!btnFiber) return;

                        let f = btnFiber.return;
                        let thisQuest = null;
                        while (f) {
                            if (f.memoizedProps?.characterQuest && f.memoizedProps?.rerollRandomTaskHandler) {
                                thisQuest = f.memoizedProps.characterQuest;
                                break;
                            }
                            f = f.return;
                        }
                        if (!thisQuest) return;

                        const hrid = thisQuest.actionHrid || thisQuest.monsterHrid;
                        if (!hrid) return;

                        const allQuests = dataManager.characterQuests || [];

                        const matchingQuests = allQuests.filter(
                            (q) =>
                                q.status === '/quest_status/in_progress' &&
                                q.category === '/quest_category/random_task' &&
                                (q.actionHrid === hrid || q.monsterHrid === hrid)
                        );

                        if (matchingQuests.length <= 1) {
                            return;
                        }

                        const total = matchingQuests.reduce((sum, q) => sum + (q.goalCount - q.currentCount), 0);
                        const isBoss = thisQuest.monsterHrid && dataManager.isBossMonster(thisQuest.monsterHrid);
                        const adjustedTotal = isBoss ? total * 10 : total;

                        // Wait for the game to navigate and render the input field
                        setTimeout(() => {
                            const inputEl = actionPanelHelper_js.findActionInput(document);
                            if (inputEl) {
                                reactInput_js.setReactInputValue(inputEl, adjustedTotal);
                            }
                        }, 300);
                    },
                    true
                );
            }
        }

        /**
         * Update all task profit displays
         */
        updateTaskProfits(forceRefresh = false) {
            const taskListNode = document.querySelector(selectors_js.GAME.TASK_LIST);
            if (!taskListNode) return;

            const taskNodes = taskListNode.querySelectorAll(selectors_js.GAME.TASK_INFO);
            const pass = new Map();
            for (const taskNode of taskNodes) {
                const taskData = this.parseTaskData(taskNode, pass);
                if (!taskData) continue;

                const currentTaskKey = `${taskData.description}|${taskData.quantity}`;

                const existingProfit = taskNode.querySelector(selectors_js.TOOLASHA.TASK_PROFIT);
                const pending = this.profitRequests.get(taskNode);
                if (pending) {
                    // Repeated board scans can observe the same progress before its calculation settles.
                    const { previous, taskData: requested } = pending;
                    if (
                        !forceRefresh &&
                        previous === existingProfit &&
                        requested.description === taskData.description &&
                        requested.quantity === taskData.quantity &&
                        requested.questKey === taskData.questKey &&
                        requested.currentProgress === taskData.currentProgress
                    ) {
                        continue;
                    }
                    this.profitRequests.delete(taskNode);
                }

                if (existingProfit) {
                    // Only skilling cards track progress here. Combat markers keep their estimates
                    // mounted so _refreshOpenCombatEstimateResults can reuse the simulation.
                    const { taskKey, lastProgress, questKey } = existingProfit.dataset;
                    const rerolled = questKey && taskData.questKey && questKey !== taskData.questKey;
                    if (!forceRefresh && taskKey === currentTaskKey && !rerolled) {
                        if (lastProgress !== undefined && Number(lastProgress) !== taskData.currentProgress) {
                            // Keep the old display interactive while the new calculation runs.
                            this.addProfitToTask(taskNode, taskData, existingProfit);
                        }
                        continue;
                    }

                    // Remove ALL old profit displays (visible + hidden markers)
                    taskNode.querySelectorAll(selectors_js.TOOLASHA.TASK_PROFIT).forEach((el) => this._removeProfitDisplay(el));
                }

                this.addProfitToTask(taskNode, taskData);
            }
        }

        _removeProfitDisplay(container) {
            this.eventListeners
                .get(container)
                ?.forEach((listener, element) => element.removeEventListener('click', listener));
            this.eventListeners.delete(container);
            container.remove();
        }

        /**
         * Retry processing pending task nodes after data becomes available
         */
        retryPendingTasks() {
            if (!dataManager.getInitClientData()) {
                return; // Data still not ready
            }

            // Remove retry handler - we're ready now
            if (this.retryHandler) {
                dataManager.off('character_initialized', this.retryHandler);
                this.retryHandler = null;
            }

            const pendingNodes = Array.from(this.pendingTaskNodes);
            this.pendingTaskNodes.clear();

            this._clearPendingTimeouts();

            for (const taskNode of pendingNodes) {
                if (document.contains(taskNode)) {
                    this.addProfitToTask(taskNode);
                }
            }
        }

        /**
         * Ensure expected value calculator is initialized when task profits need market data
         * @returns {Promise<boolean>} True if initialization completed
         */
        async ensureMarketDataInitialized() {
            if (expectedValueCalculator.isInitialized) {
                return true;
            }

            if (!this.marketDataInitPromise) {
                this.marketDataInitPromise = (async () => {
                    try {
                        return await expectedValueCalculator.initialize();
                    } catch (error) {
                        console.error('[Task Profit Display] Market data initialization failed:', error);
                        return false;
                    } finally {
                        this.marketDataInitPromise = null;
                    }
                })();
            }

            return this.marketDataInitPromise;
        }

        /**
         * Add profit display to a task card
         * @param {Element} taskNode - Task card DOM element
         * @param {Object} [parsed] Card data parsed earlier in this same pass.
         * @param {Element|null} [previous] Same task's display during a progress update.
         */
        async addProfitToTask(taskNode, parsed, previous = null) {
            const request = { previous };
            const isCurrent = () => this.profitRequests.get(taskNode) === request && taskNode.isConnected;
            try {
                if (!dataManager.getInitClientData()) {
                    this.pendingTaskNodes.add(taskNode);
                    return;
                }

                if (taskNode.querySelector(selectors_js.TOOLASHA.TASK_PROFIT) !== previous) return;
                const taskData = parsed ?? this.parseTaskData(taskNode);
                if (!taskData) return;
                request.taskData = taskData;
                this.profitRequests.set(taskNode, request);

                if (!expectedValueCalculator.isInitialized) {
                    const initialized = await this.ensureMarketDataInitialized();
                    if (!isCurrent()) return;
                    if (!initialized || !expectedValueCalculator.isInitialized) {
                        if (previous) this._removeProfitDisplay(previous);
                        this.pendingTaskNodes.add(taskNode);
                        this.displayLoadingState(taskNode, taskData);
                        return;
                    }
                }

                const profitData = await calculateTaskProfit(taskData, taskData.questInfo);
                if (!isCurrent() || taskNode.querySelector(selectors_js.TOOLASHA.TASK_PROFIT) !== previous) return;

                // Read the sections just before replacing the display to include clicks during calculation.
                const expanded = new Set();
                if (previous) {
                    previous.querySelectorAll('[data-task-section]').forEach((section) => {
                        if (section.style.display !== 'none') expanded.add(section.dataset.taskSection);
                    });
                    this._removeProfitDisplay(previous);
                }

                // Show combat estimate UI for combat tasks
                if (profitData === null) {
                    // Hidden marker for reroll detection (still needed)
                    const combatMarker = document.createElement('div');
                    combatMarker.className = 'mwi-task-profit';
                    combatMarker.style.display = 'none';
                    combatMarker.dataset.taskKey = `${taskData.description}|${taskData.quantity}`;

                    const actionNode = taskNode.querySelector(selectors_js.GAME.TASK_ACTION);
                    if (actionNode) {
                        actionNode.appendChild(combatMarker);
                    }

                    if (config.getSetting('taskCombatEstimate')) {
                        const estimateContainer = document.createElement('div');
                        estimateContainer.className = 'mwi-task-profit';
                        estimateContainer.style.cssText = 'margin-top: 4px; font-size: 0.75rem;';

                        if (config.getSetting('combatSim_autoEstimate')) {
                            const defaultLoadout = config.getSettingValue('combatSim_defaultLoadout', '');
                            this._simQueue = this._simQueue.then(() =>
                                this._runCombatSimEstimate(estimateContainer, taskData, defaultLoadout)
                            );
                        } else {
                            this._renderCombatEstimateConfig(estimateContainer, taskData);
                        }

                        if (actionNode) {
                            actionNode.appendChild(estimateContainer);
                        }
                    }
                    return;
                }

                // Handle market data not loaded - add to pending queue
                if (profitData.rewards?.error === i18n.t('taskProfitCalculator.marketDataNotLoadedError')) {
                    this.pendingTaskNodes.add(taskNode);

                    // Show loading state instead of error
                    this.displayLoadingState(taskNode, taskData);
                    return;
                }

                this.displayTaskProfit(taskNode, profitData, expanded, taskData.questKey);
            } catch (error) {
                if (!isCurrent()) return;
                if (previous?.isConnected) this._removeProfitDisplay(previous);
                console.error('[Task Profit Display] Failed to calculate profit:', error);

                this.displayErrorState(taskNode, i18n.t('taskProfitDisplay.unableToCalculateProfit'));

                this.pendingTaskNodes.delete(taskNode);
            } finally {
                if (this.profitRequests.get(taskNode) === request) this.profitRequests.delete(taskNode);
            }
        }

        /**
         * Parse task data from DOM
         * @param {Element} taskNode - Task card DOM element
         * @param {Map} [pass] Fiber lookup shared across this synchronous card pass.
         * @returns {Object|null} {description, coinReward, taskTokenReward, quantity}
         */
        parseTaskData(taskNode, pass) {
            const nameNode = taskNode.querySelector(selectors_js.GAME.TASK_NAME_DIV);
            if (!nameNode) return null;

            // Exclude zone-index spans injected by Toolasha (e.g. <span class="script_taskMapIndex">Z9</span>)
            // so they don't pollute the description with "Arcane LumberZ9"
            const zoneSpan = nameNode.querySelector('span.script_taskMapIndex');
            const description = zoneSpan
                ? nameNode.textContent.replace(zoneSpan.textContent, '').trim()
                : nameNode.textContent.trim();

            // Get quantity from the progress pair (e.g. "Progress: 0 / 1562" or zh "进度：0/1562").
            // The localized "Progress:" label varies by client language, so match the
            // language-neutral "current / total" number pair directly. Outer wrapper divs also
            // contain the pair as a substring, so pick the shortest matching div - the progress
            // div itself is the smallest element that carries exactly this pattern.
            let quantity = 0;
            let currentProgress = 0;
            const taskInfoDivs = taskNode.querySelectorAll('div');
            let progressMatch = null;
            let progressMatchLength = Infinity;
            for (const div of taskInfoDivs) {
                const text = div.textContent.trim();
                if (!text.includes('/') && !text.includes('／')) continue;
                const match = text.match(REGEX_TASK_PROGRESS);
                // Exclude the previous materials badge (e.g. 3/80) and its wrapper during a reroll.
                if (match && (div.closest(selectors_js.TOOLASHA.TASK_PROFIT) || div.querySelector(selectors_js.TOOLASHA.TASK_PROFIT))) continue;
                if (match && text.length < progressMatchLength) {
                    progressMatch = match;
                    progressMatchLength = text.length;
                }
            }
            if (progressMatch) {
                currentProgress = parseInt(progressMatch[1], 10); // Current progress
                quantity = parseInt(progressMatch[2], 10); // Total quantity
            }

            const rewardsNode = taskNode.querySelector(selectors_js.GAME.TASK_REWARDS);
            if (!rewardsNode) return null;

            let coinReward = 0;
            let taskTokenReward = 0;

            const itemContainers = rewardsNode.querySelectorAll(selectors_js.GAME.ITEM_CONTAINER);

            for (const container of itemContainers) {
                const useElement = container.querySelector('use');
                if (!useElement) continue;

                const href = useElement.href.baseVal;

                if (href.includes('coin')) {
                    const countNode = container.querySelector(selectors_js.GAME.ITEM_COUNT);
                    if (countNode) {
                        coinReward = parseItemCount(countNode.textContent, 0);
                    }
                } else if (href.includes('task_token')) {
                    const countNode = container.querySelector(selectors_js.GAME.ITEM_COUNT);
                    if (countNode) {
                        taskTokenReward = parseItemCount(countNode.textContent, 0);
                    }
                }
            }

            // Resolve locale-independent quest info {actionHrid, monsterHrid} from the card's
            // React fiber. parseTaskData may receive either the card itself or a descendant
            // task-info node, so normalize to the card element first.
            const cardEl = taskNode.closest(selectors_js.GAME.TASK_CARD) || taskNode;
            const quest = getQuestFromTaskCard(cardEl, pass);
            const questInfo = quest
                ? { actionHrid: quest.actionHrid || null, monsterHrid: quest.monsterHrid || null }
                : null;

            const taskData = {
                description,
                coinReward,
                taskTokenReward,
                quantity,
                currentProgress,
                questInfo,
                // A reroll can reuse both the card and the same action/quantity.
                questKey:
                    quest?.id != null ? `${quest.id}|${quest.coinRerollCount || 0}|${quest.cowbellRerollCount || 0}` : null,
            };

            return taskData;
        }

        /**
         * Render the pre-run config state for the combat task estimate.
         * Shows a loadout dropdown and an "Estimate" button.
         * @param {Element} container - Container element to render into
         * @param {Object} taskData - Parsed task data
         * @param {string|null} preferredLoadoutName - null = use configured default; '' = preserve Current Gear
         * @param {'solo'|'zone'} preferredMode - Current temporary estimate mode to preserve across refreshes
         * @private
         */
        _renderCombatEstimateConfig(container, taskData, preferredLoadoutName = null, preferredMode = 'solo') {
            container.innerHTML = '';
            const snapshots = loadoutState
                .getAllSnapshots()
                .filter((s) => s.isUsableForCalculation)
                .filter((s) => !s.actionTypeHrid || s.actionTypeHrid === '/action_types/combat');

            const defaultLoadout = config.getSettingValue('combatSim_defaultLoadout', '');
            const selectedLoadoutName = preferredLoadoutName === null ? defaultLoadout : preferredLoadoutName;
            const selectedMode = preferredMode === 'zone' ? 'zone' : 'solo';
            const usableLoadoutNames = new Set(snapshots.map((snapshot) => snapshot.name));

            let html = '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">';
            html +=
                '<select class="mwi-combat-est-loadout" style="font-size:11px; background:#1a1a1a; color:#ccc; border:1px solid #444; border-radius:3px; padding:2px 4px;">';
            html += `<option value=""${!selectedLoadoutName ? ' selected' : ''}>— ${i18n.t('combatSimUi.currentGearLabel')} —</option>`;
            if (selectedLoadoutName && !usableLoadoutNames.has(selectedLoadoutName)) {
                html += `<option value="${selectedLoadoutName}" selected>${i18n.t('skillingOptimizer.unavailableLabel', { name: selectedLoadoutName })}</option>`;
            }
            for (const s of snapshots) {
                const selected = s.name === selectedLoadoutName ? ' selected' : '';
                html += `<option value="${s.name}"${selected}>${s.name}</option>`;
            }
            html += '</select>';
            html += `<button class="mwi-combat-est-mode" data-mode="${selectedMode}" title="${i18n.t('taskProfitDisplay.estimateModeTooltip')}" style="font-size:11px; padding:2px 6px; background:#1a1a1a; color:${selectedMode === 'zone' ? '#aaddff' : '#ccc'}; border:1px solid ${selectedMode === 'zone' ? '#4a9eff44' : '#444'}; border-radius:3px; cursor:pointer;">${selectedMode === 'zone' ? i18n.t('taskProfitDisplay.zoneModeLabel') : i18n.t('taskProfitDisplay.soloModeLabel')}</button>`;
            html += `<button class="mwi-combat-est-btn" style="font-size:11px; padding:2px 8px; background:#1a3a5c; color:#4a9eff; border:1px solid #4a9eff44; border-radius:3px; cursor:pointer;">⚔ ${i18n.t('taskProfitDisplay.estimateButtonLabel')}</button>`;
            html += '</div>';
            container.innerHTML = html;

            const modeBtn = container.querySelector('.mwi-combat-est-mode');
            modeBtn.addEventListener('click', () => {
                const current = modeBtn.dataset.mode;
                if (current === 'solo') {
                    modeBtn.dataset.mode = 'zone';
                    modeBtn.textContent = i18n.t('taskProfitDisplay.zoneModeLabel');
                    modeBtn.style.color = '#aaddff';
                    modeBtn.style.borderColor = '#4a9eff44';
                } else {
                    modeBtn.dataset.mode = 'solo';
                    modeBtn.textContent = i18n.t('taskProfitDisplay.soloModeLabel');
                    modeBtn.style.color = '#ccc';
                    modeBtn.style.borderColor = '#444';
                }
            });

            container.querySelector('.mwi-combat-est-btn').addEventListener('click', () => {
                const loadoutName = container.querySelector('.mwi-combat-est-loadout').value;
                const mode = modeBtn.dataset.mode;
                this._runCombatSimEstimate(container, taskData, loadoutName, mode);
            });
        }

        /**
         * Run the combat sim to estimate task completion time.
         * @param {Element} container - Container element to render into
         * @param {Object} taskData - Parsed task data
         * @param {string} loadoutName - Loadout snapshot name (empty = current gear)
         * @param {string} mode - 'solo' (single monster) or 'zone' (full spawn table)
         * @private
         */
        async _runCombatSimEstimate(container, taskData, loadoutName, mode = 'solo') {
            // Resolve the target monster. Prefer the locale-independent monsterHrid straight from
            // the task card's React quest; fall back to parsing the localized "Defeat - Monster Name"
            // description when quest data is unavailable.
            let monsterName = null;
            let monsterHrid = taskData.questInfo?.monsterHrid || null;

            if (!monsterHrid) {
                monsterName = matchDefeatDescription(taskData.description);
                monsterHrid = monsterName ? dataManager.getMonsterHridFromName(monsterName) : null;
            }

            const initClientData = dataManager.getInitClientData();
            const monsterMap = initClientData?.combatMonsterDetailMap;

            if (!monsterHrid) {
                const knownNames = monsterMap
                    ? Object.values(monsterMap)
                          .map((m) => m.name)
                          .sort()
                    : null;
                console.warn('[TaskProfit] Could not identify monster', {
                    description: taskData.description,
                    extractedName: monsterName,
                    initClientDataLoaded: !!initClientData,
                    monsterMapSize: monsterMap ? Object.keys(monsterMap).length : 0,
                    closeMatches: knownNames
                        ? knownNames.filter(
                              (n) => monsterName && n.toLowerCase().includes(monsterName.toLowerCase().split(' ')[0])
                          )
                        : [],
                });
                container.innerHTML = `<span style="color:#f87171; font-size:11px;">${i18n.t('taskProfitDisplay.couldNotIdentifyMonster')}</span>`;
                return;
            }

            // The questInfo fast path leaves monsterName null; resolve the display name from the
            // now-known hrid so the summary line shows the localized monster name instead of "null".
            monsterName = getMonsterName(monsterHrid, monsterMap?.[monsterHrid]?.name || monsterHrid.split('/').pop());

            const zoneHrid = dataManager.getCombatZoneForMonster(monsterHrid);
            if (!zoneHrid) {
                container.innerHTML = `<span style="color:#f87171; font-size:11px;">${i18n.t('taskProfitDisplay.noZoneFoundForMonster')}</span>`;
                return;
            }

            container.innerHTML = `<span style="color:#888; font-size:11px;">⏳ ${i18n.t('taskProfitDisplay.simulatingLabel')}</span>`;

            try {
                const gameData = combatSimAdapter_js.buildGameDataPayload();
                if (!gameData) throw new Error('No game data');

                const { players } = await combatSimAdapter_js.buildAllPlayerDTOs();
                if (!players.length) throw new Error('No player data');

                if (loadoutName && !combatSimAdapter_js.applyLoadoutSnapshotToDTO(players[0], loadoutName, gameData)) {
                    // A configured/manual selection must not silently become Current Gear.
                    // Preserve the user's intended configuration and fail closed until they
                    // explicitly choose another loadout or Current Gear.
                    console.warn('[TaskProfit] Selected combat loadout is unavailable:', loadoutName);
                    container.innerHTML = `<span style="color:#f87171; font-size:11px;">${i18n.t('taskProfitDisplay.combatLoadoutUnavailableMessage', { loadoutName })}</span>`;
                    return;
                }

                const zoneAction = gameData.actionDetailMap[zoneHrid];
                const allSpawns = zoneAction.combatZoneInfo?.fightInfo?.randomSpawnInfo?.spawns || [];
                const bossSpawns = zoneAction.combatZoneInfo?.fightInfo?.bossSpawns || [];
                const isBossTarget = bossSpawns.some((s) => s.combatMonsterHrid === monsterHrid);

                let simGameData;
                if (mode === 'zone' || isBossTarget) {
                    // Zone mode or boss target: use full unfiltered spawn table
                    // Bosses need the full zone (9 regular fights per boss spawn)
                    simGameData = gameData;
                } else {
                    // Solo mode: filter spawn table to only the target monster
                    const monsterSpawn = allSpawns.find((s) => s.combatMonsterHrid === monsterHrid) || {
                        combatMonsterHrid: monsterHrid,
                        rate: 1,
                        strength: 1,
                        difficultyTier: 0,
                    };
                    simGameData = {
                        ...gameData,
                        actionDetailMap: {
                            ...gameData.actionDetailMap,
                            [zoneHrid]: {
                                ...zoneAction,
                                combatZoneInfo: {
                                    ...zoneAction.combatZoneInfo,
                                    fightInfo: {
                                        ...zoneAction.combatZoneInfo.fightInfo,
                                        randomSpawnInfo: {
                                            ...zoneAction.combatZoneInfo.fightInfo.randomSpawnInfo,
                                            spawns: [monsterSpawn],
                                        },
                                        bossSpawns: [],
                                    },
                                },
                            },
                        },
                    };
                }

                const SIM_HOURS = 2;
                const simResult = await combatSimRunner_js.runSimulation(
                    {
                        gameData: simGameData,
                        playerDTOs: players,
                        zoneHrid,
                        difficultyTier: 0,
                        hours: SIM_HOURS,
                        communityBuffs: combatSimAdapter_js.getCommunityBuffs(),
                    },
                    undefined,
                    // Own channel: a task estimate must not cancel (or be cancelled by) a Combat Sim run
                    { channel: combatSimRunner_js.CHANNEL_TASKS }
                );

                const kills = simResult.deaths?.[monsterHrid] ?? 0;
                const killsPerHour = Math.round(kills / SIM_HOURS);
                const remaining = Math.max((taskData.quantity ?? 0) - (taskData.currentProgress ?? 0), 0);
                const completionSeconds = killsPerHour > 0 ? Math.round((remaining / killsPerHour) * 3600) : null;
                const timeEstimate = completionSeconds !== null ? formatters_js.timeReadable(completionSeconds) : '???';

                const playerHrid = players[0]?.hrid || 'player1';
                const { netPerHour, dropEntries, consumableEntries } = combatSimAdapter_js.calculateSimRevenue(
                    simResult,
                    simGameData,
                    playerHrid,
                    SIM_HOURS
                );

                // Task completion rewards (one-time: coins + token value + Purple's Gift)
                const rewardValue = calculateTaskRewardValue(taskData.coinReward, taskData.taskTokenReward);

                this._renderCombatEstimateResult(
                    container,
                    taskData,
                    monsterName,
                    killsPerHour,
                    timeEstimate,
                    completionSeconds,
                    loadoutName,
                    netPerHour,
                    rewardValue,
                    dropEntries,
                    consumableEntries,
                    mode,
                    simResult,
                    zoneHrid,
                    SIM_HOURS,
                    monsterHrid
                );
            } catch (e) {
                console.error('[TaskProfit] Combat estimate failed:', e);
                container.innerHTML = `<span style="color:#f87171; font-size:11px;">${i18n.t('taskProfitDisplay.estimateFailedLabel')} </span>`;
                const retry = document.createElement('span');
                retry.textContent = i18n.t('taskProfitDisplay.retryLabel');
                retry.style.cssText = 'color:#4a9eff; cursor:pointer; font-size:11px;';
                retry.addEventListener('click', () => this._renderCombatEstimateConfig(container, taskData));
                container.appendChild(retry);
            }
        }

        /**
         * Render the result state after a combat sim estimate completes.
         * @param {Element} container - Container element to render into
         * @param {Object} taskData - Parsed task data
         * @param {string} monsterName - Monster display name
         * @param {number} killsPerHour - Kills per hour from sim
         * @param {string} timeEstimate - Formatted time estimate string
         * @param {number|null} completionSeconds - Seconds to completion (for task sorter)
         * @param {string} loadoutName - Loadout name used (empty = current gear)
         * @param {number} netPerHour - Net gold/hr (drops - consumable costs)
         * @param {Array} dropEntries - Array of {name, count, unitValue, totalValue, isOutlier} per drop
         * @param {Array} consumableEntries - Array of {name, count, unitCost, totalCost, isOutlier} per consumable
         * @private
         */
        _renderCombatEstimateResult(
            container,
            taskData,
            monsterName,
            killsPerHour,
            timeEstimate,
            completionSeconds,
            loadoutName,
            netPerHour,
            rewardValue,
            dropEntries,
            consumableEntries,
            mode,
            simResult,
            zoneHrid,
            simHours,
            monsterHrid
        ) {
            container.innerHTML = '';
            container.classList.add('mwi-combat-est-result');
            container.dataset.lastProgress = taskData.currentProgress ?? 0;
            // Cache every input that doesn't depend on task progress, so a later progress-only
            // change (see _refreshOpenCombatEstimateResults) can recompute remaining/time/zone-summary
            // math and re-render without re-running the sim or losing the user's loadout/mode choice.
            container._mwiEstimate = {
                monsterHrid,
                monsterName,
                loadoutName,
                netPerHour,
                rewardValue,
                dropEntries,
                consumableEntries,
                mode,
                simResult,
                zoneHrid,
                simHours,
            };
            if (completionSeconds !== null) {
                container.dataset.completionSeconds = completionSeconds;
            }

            // Convert per-hour rates to totals for the task duration (matching skilling format)
            const completionHours = completionSeconds > 0 ? completionSeconds / 3600 : 0;
            const totalDropValue = dropEntries.reduce((s, d) => s + d.totalValue * completionHours, 0);
            const totalConsumableCost = consumableEntries.reduce((s, c) => s + c.totalCost * completionHours, 0);
            const totalProfit = Math.round(totalDropValue - totalConsumableCost + rewardValue.total);

            const profitColor = totalProfit >= 0 ? '#4ade80' : config.COLOR_LOSS;

            const mainLine = document.createElement('div');
            mainLine.style.cssText = `color: ${profitColor}; cursor: pointer; user-select: none;`;
            mainLine.innerHTML = `⚔ ${formatters_js.formatKMB(totalProfit)} | <span style="display:inline-block; margin-right:0.25em;">⏱</span> ${timeEstimate} ▸`;

            const breakdown = document.createElement('div');
            breakdown.className = 'mwi-task-profit-breakdown';
            breakdown.style.cssText = `
            display: none;
            margin-top: 6px;
            padding: 8px;
            background: rgba(0, 0, 0, 0.2);
            border-radius: 4px;
            font-size: 0.7rem;
            color: #ddd;
        `;

            const remaining = Math.max((taskData.quantity ?? 0) - (taskData.currentProgress ?? 0), 0);
            const lines = [];
            lines.push(
                `<div style="font-weight: bold; margin-bottom: 4px;">${i18n.t('taskProfitDisplay.taskProfitBreakdownTitle')}</div>`
            );
            lines.push('<div style="border-bottom: 1px solid #555; margin-bottom: 4px;"></div>');
            lines.push(
                `<div style="margin-bottom: 2px; color: #aaa;">${i18n.t('taskProfitDisplay.monsterKillsSummary', {
                monsterName,
                count: remaining.toLocaleString(),
                rate: formatters_js.formatKMB(killsPerHour),
            })}</div>`
            );
            lines.push(
                `<div style="margin-bottom: 4px; color: #aaa;">${i18n.t('taskProfitDisplay.loadoutSummary', {
                loadoutName: loadoutName || i18n.t('combatSimUi.currentGearLabel'),
            })}</div>`
            );

            // Task Rewards — matching skilling section exactly
            lines.push(`<div style="margin-bottom: 4px; color: #aaa;">${i18n.t('taskProfitDisplay.taskRewardsLabel')}</div>`);
            lines.push(
                `<div style="margin-left: 10px;">${i18n.t('taskProfitDisplay.coinsLine', { value: formatters_js.formatKMB(rewardValue.coins) })}</div>`
            );
            if (!rewardValue.error) {
                lines.push(
                    `<div style="margin-left: 10px;">${i18n.t('taskProfitDisplay.taskTokensLine', { value: formatters_js.formatKMB(rewardValue.taskTokens) })}</div>`
                );
                lines.push(
                    `<div style="margin-left: 20px; font-size: 0.65rem; color: #888;">${i18n.t(
                    'taskProfitDisplay.tokensReceivedNote',
                    {
                        count: rewardValue.breakdown.tokensReceived,
                        value: formatters_js.formatKMB(Math.round(rewardValue.breakdown.tokenValue)),
                    }
                )}</div>`
                );
                // Resolve the bonus reward item name through game-i18n (falls back to the EN name).
                lines.push(
                    `<div style="margin-left: 10px;">${getItemName('/items/purples_gift', "Purple's Gift")}: ${formatters_js.formatKMB(rewardValue.purpleGift)}</div>`
                );
                lines.push(
                    `<div style="margin-left: 20px; font-size: 0.65rem; color: #888;">${i18n.t(
                    'taskProfitDisplay.giftPerTaskNote',
                    {
                        value: formatters_js.formatKMB(Math.round(rewardValue.breakdown.giftPerTask)),
                    }
                )}</div>`
                );
            }

            // Drops — total over task duration
            if (dropEntries.length > 0) {
                lines.push(
                    `<div style="margin-top: 6px; margin-bottom: 4px; color: #aaa;">${i18n.t('taskProfitDisplay.dropsLabel', { value: formatters_js.formatKMB(Math.round(totalDropValue)) })}</div>`
                );
                for (const d of dropEntries.slice(0, 8)) {
                    const taskCount = d.countPerHour * completionHours;
                    const taskTotal = d.totalValue * completionHours;
                    lines.push(
                        `<div style="margin-left: 10px;">${d.name}: ${formatters_js.formatFixed(taskCount, 1)} @ ${formatters_js.formatKMB(Math.round(d.unitValue))}${warningIcon_js.buildOutlierPriceWarningIcon(d.isOutlier)} = ${formatters_js.formatKMB(Math.round(taskTotal))}</div>`
                    );
                }
            }

            // Consumables — total over task duration
            if (consumableEntries.length > 0) {
                lines.push(
                    `<div style="margin-top: 6px; margin-bottom: 4px; color: #aaa;">${i18n.t('taskProfitDisplay.consumablesLabel', { value: `-${formatters_js.formatKMB(Math.round(totalConsumableCost))}` })}</div>`
                );
                for (const c of consumableEntries) {
                    const taskCount = c.countPerHour * completionHours;
                    const taskTotal = c.totalCost * completionHours;
                    lines.push(
                        `<div style="margin-left: 10px;">${c.name}: ${formatters_js.formatFixed(taskCount, 1)} @ ${formatters_js.formatKMB(Math.round(c.unitCost))}${warningIcon_js.buildOutlierPriceWarningIcon(c.isOutlier)} = -${formatters_js.formatKMB(Math.round(taskTotal))}</div>`
                    );
                }
            }

            breakdown.innerHTML = lines.join('');

            const rerunBtn = document.createElement('button');
            rerunBtn.textContent = i18n.t('taskProfitDisplay.rerunButtonLabel');
            rerunBtn.style.cssText =
                'margin-top:6px; font-size:11px; padding:2px 8px; background:#1a3a5c; color:#4a9eff; border:1px solid #4a9eff44; border-radius:3px; cursor:pointer;';
            rerunBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this._renderCombatEstimateConfig(container, taskData);
            });
            breakdown.appendChild(rerunBtn);

            mainLine.addEventListener('click', () => {
                const hidden = breakdown.style.display === 'none';
                breakdown.style.display = hidden ? 'block' : 'none';
                mainLine.innerHTML = `⚔ ${formatters_js.formatKMB(totalProfit)} | <span style="display:inline-block; margin-right:0.25em;">⏱</span> ${timeEstimate} ${hidden ? '▾' : '▸'}`;
            });

            container.appendChild(mainLine);

            // Efficiency rating (tokens/hr or gold/hr) — matching skilling task format
            // Use total task time (not remaining) so rate doesn't inflate as task progresses
            const totalKills = taskData.quantity ?? 0;
            const totalTaskSeconds = killsPerHour > 0 ? Math.round((totalKills / killsPerHour) * 3600) : 0;
            if (config.getSetting('taskEfficiencyRating') && totalTaskSeconds > 0) {
                const ratingMode = config.getSettingValue('taskEfficiencyRatingMode', RATING_MODE_TOKENS);
                const totalHours = totalTaskSeconds / 3600;
                let ratingValue, unitLabel;

                if (ratingMode === RATING_MODE_GOLD) {
                    const totalDropValueFull = dropEntries.reduce((s, d) => s + d.totalValue * totalHours, 0);
                    const totalConsumableCostFull = consumableEntries.reduce((s, c) => s + c.totalCost * totalHours, 0);
                    const totalProfitFull = Math.round(totalDropValueFull - totalConsumableCostFull + rewardValue.total);
                    ratingValue = totalProfitFull / totalHours;
                    unitLabel = i18n.t('taskProfitDisplay.goldPerHourUnit');
                } else {
                    const tokensReceived = rewardValue.breakdown?.tokensReceived ?? 0;
                    ratingValue = tokensReceived / totalHours;
                    unitLabel = i18n.t('taskProfitDisplay.tokensPerHourUnit');
                }

                container.appendChild(createRatingLine(ratingMode, { value: ratingValue, unitLabel }));

                this.updateEfficiencyGradientColors();
            }

            container.appendChild(breakdown);

            // Zone summary: show aggregate time to clear all tasks in this zone
            if (mode === 'zone' && simResult && zoneHrid) {
                const taskListNode = document.querySelector(selectors_js.GAME.TASK_LIST);
                const allTaskInfos = taskListNode ? taskListNode.querySelectorAll(selectors_js.GAME.TASK_INFO) : [];
                const zoneTasks = [];

                for (const node of allTaskInfos) {
                    const td = this.parseTaskData(node);
                    if (!td) continue;

                    // Resolve the monster. Prefer the locale-independent quest hrid; fall back to
                    // the localized "Defeat - Monster Name" description when quest data is missing.
                    let mHrid = td.questInfo?.monsterHrid || null;
                    let mName = null;
                    if (!mHrid) {
                        mName = matchDefeatDescription(td.description);
                        if (!mName) continue;
                        mHrid = dataManager.getMonsterHridFromName(mName);
                        if (!mHrid) continue;
                    }
                    const mZone = dataManager.getCombatZoneForMonster(mHrid);
                    if (mZone !== zoneHrid) continue;

                    // Resolve a display name for the bottleneck summary line
                    if (!mName) {
                        mName =
                            dataManager.getInitClientData()?.combatMonsterDetailMap?.[mHrid]?.name ||
                            mHrid.split('/').pop();
                    }

                    const rem = Math.max((td.quantity ?? 0) - (td.currentProgress ?? 0), 0);
                    if (rem <= 0) continue; // Completed - exclude from the bottleneck calc entirely
                    const mKills = simResult.deaths?.[mHrid] ?? 0;
                    const mKillsPerHour = mKills / simHours;
                    const hoursNeeded = mKillsPerHour > 0 ? rem / mKillsPerHour : Infinity;
                    zoneTasks.push({ hrid: mHrid, name: mName, remaining: rem, killsPerHour: mKillsPerHour, hoursNeeded });
                }

                if (zoneTasks.length > 1) {
                    const bottleneck = computeZoneBottleneck(zoneTasks, simResult, simHours, getZoneEstimatePercentile());
                    const totalSeconds = Math.round(bottleneck.hoursNeeded * 3600);

                    const summary = document.createElement('div');
                    summary.style.cssText =
                        'margin-top: 4px; font-size: 0.7rem; color: #aaddff; border-top: 1px solid #333; padding-top: 4px;';
                    const zoneName = getActionName(
                        zoneHrid,
                        dataManager.getInitClientData()?.actionDetailMap?.[zoneHrid]?.name ||
                            i18n.t('taskProfitDisplay.zoneFallbackLabel')
                    );
                    summary.textContent = i18n.t('taskProfitDisplay.zoneSummaryLine', {
                        zoneName,
                        fights: formatters_js.formatKMB(bottleneck.fightsNeeded),
                        percentSuffix: formatPercentileSuffix(bottleneck.percentile),
                        time: formatters_js.timeReadable(totalSeconds),
                        bottleneckName: getMonsterName(bottleneck.bottleneckHrid, bottleneck.bottleneckName),
                    });
                    const medianHint = createMedianHint(bottleneck);
                    if (medianHint) summary.appendChild(medianHint);
                    container.appendChild(summary);
                }
            }
        }

        /**
         * Refresh every currently-open combat-estimate result panel whose underlying task's progress
         * has changed since it was last rendered - cheaply recomputing remaining/time/zone-summary
         * math from the cached simulation without resetting the selected loadout or mode.
         */
        _refreshOpenCombatEstimateResults() {
            document.querySelectorAll('.mwi-combat-est-result').forEach((container) => {
                const cached = container._mwiEstimate;
                if (!cached) return;

                const taskNode = container.closest(selectors_js.GAME.TASK_CARD);
                if (!taskNode) return;
                const taskData = this.parseTaskData(taskNode);
                if (!taskData) return;

                if (taskData.currentProgress === Number(container.dataset.lastProgress)) return;
                container.dataset.lastProgress = taskData.currentProgress ?? 0;

                const kills = cached.simResult.deaths?.[cached.monsterHrid] ?? 0;
                const killsPerHour = Math.round(kills / cached.simHours);
                const remaining = Math.max((taskData.quantity ?? 0) - (taskData.currentProgress ?? 0), 0);
                const completionSeconds = killsPerHour > 0 ? Math.round((remaining / killsPerHour) * 3600) : null;
                const timeEstimate = completionSeconds !== null ? formatters_js.timeReadable(completionSeconds) : '???';

                this._renderCombatEstimateResult(
                    container,
                    taskData,
                    cached.monsterName,
                    killsPerHour,
                    timeEstimate,
                    completionSeconds,
                    cached.loadoutName,
                    cached.netPerHour,
                    cached.rewardValue,
                    cached.dropEntries,
                    cached.consumableEntries,
                    cached.mode,
                    cached.simResult,
                    cached.zoneHrid,
                    cached.simHours,
                    cached.monsterHrid
                );
            });
        }

        /**
         * Display profit on task card
         * @param {Element} taskNode - Task card DOM element
         * @param {Object} profitData - Profit calculation result
         * @param {Set<string>} [expanded] Open sections of the same task.
         * @param {string|null} [questKey] Quest identity and reroll counters, if available.
         */
        displayTaskProfit(taskNode, profitData, expanded = new Set(), questKey = null) {
            const actionNode = taskNode.querySelector(selectors_js.GAME.TASK_ACTION);
            if (!actionNode) return;

            const profitContainer = document.createElement('div');
            profitContainer.className = 'mwi-task-profit';
            profitContainer.style.cssText = `
            margin-top: 4px;
            font-size: 0.75rem;
        `;

            // Store task key for reroll detection
            if (profitData.taskInfo) {
                const taskKey = `${profitData.taskInfo.description}|${profitData.taskInfo.quantity}`;
                profitContainer.dataset.taskKey = taskKey;
                if (questKey) profitContainer.dataset.questKey = questKey;
                profitContainer.dataset.lastProgress = profitData.taskInfo.currentProgress ?? 0;
            }

            if (profitData.error) {
                profitContainer.innerHTML = `
                <div style="color: ${config.SCRIPT_COLOR_ALERT};">
                    ${i18n.t('taskProfitDisplay.unableToCalculateProfit')}
                </div>
            `;
                actionNode.appendChild(profitContainer);
                return;
            }

            const completionSeconds = calculateTaskCompletionSeconds(profitData);
            const timeEstimate = completionSeconds !== null ? formatters_js.timeReadable(completionSeconds) : '???';

            // Store machine-readable value for task sorter
            if (completionSeconds !== null) {
                profitContainer.dataset.completionSeconds = completionSeconds;
            }

            const showProfit = config.getSetting('taskProfitCalculator');
            const xp = config.getSetting('taskXpGain') ? calculateTaskRemainingXp(profitData) : null;
            const xpText = xp === null ? '' : ` | ${i18n.t('taskProfitDisplay.xpGain', { value: formatters_js.formatKMB(xp) })}`;
            const listeners = new Map();
            const bindToggle = (name, header, section) => {
                section.dataset.taskSection = name;
                const setOpen = (open) => {
                    section.style.display = open ? 'block' : 'none';
                    // Only replace the trailing arrow, preserving the timer icon and updated counts.
                    const label = header.lastChild;
                    label.textContent = label.textContent.replace(/[▾▸]$/, open ? '▾' : '▸');
                };
                if (expanded.has(name)) setOpen(true);
                const listener = (event) => {
                    event.stopPropagation();
                    setOpen(section.style.display === 'none');
                };
                header.addEventListener('click', listener);
                listeners.set(header, listener);
            };

            if (showProfit) {
                const profitLine = document.createElement('div');
                const profitLineColor = getProfitColor(profitData);
                profitLine.style.cssText = `
                color: ${profitLineColor};
                cursor: pointer;
                user-select: none;
            `;
                const totalProfitLabel = profitData.hasMissingPrices
                    ? '-- ⚠'
                    : formatters_js.formatKMB(Math.round(profitData.totalProfit));
                profitLine.innerHTML = `💰 ${totalProfitLabel} | <span style="display: inline-block; margin-right: 0.25em;">⏱</span> ${timeEstimate}${xpText} ▸`;

                const breakdownSection = document.createElement('div');
                breakdownSection.className = 'mwi-task-profit-breakdown';
                breakdownSection.style.cssText = `
                display: none;
                margin-top: 6px;
                padding: 8px;
                background: rgba(0, 0, 0, 0.2);
                border-radius: 4px;
                font-size: 0.7rem;
                color: #ddd;
            `;
                breakdownSection.innerHTML = this.buildBreakdownHTML(profitData);

                breakdownSection.querySelectorAll('.mwi-expandable-header').forEach((header) => {
                    const name = header.dataset.section;
                    const section = breakdownSection.querySelector(`.mwi-expandable-section[data-section="${name}"]`);
                    if (section) bindToggle(name, header, section);
                });

                bindToggle('profit', profitLine, breakdownSection);
                profitContainer.appendChild(profitLine);
                profitContainer.appendChild(breakdownSection);
            } else if (completionSeconds !== null) {
                const showSpeedBreakdown = config.getSetting('taskSpeedBreakdown');
                const speedTimeHTML = showSpeedBreakdown ? this.buildSpeedTimeHTML(profitData) : '';
                const hasSpeedBreakdown = !!speedTimeHTML;

                const timeLine = document.createElement('div');
                timeLine.style.cssText = `color: ${config.COLOR_ACCENT};${hasSpeedBreakdown ? ' cursor: pointer; user-select: none;' : ''}`;
                timeLine.innerHTML = `<span style="display: inline-block; margin-right: 0.25em;">⏱</span> ${timeEstimate}${xpText}${hasSpeedBreakdown ? ' ▸' : ''}`;

                if (hasSpeedBreakdown) {
                    const speedSection = document.createElement('div');
                    speedSection.style.cssText = `
                    display: none;
                    margin-top: 6px;
                    padding: 8px;
                    background: rgba(0, 0, 0, 0.2);
                    border-radius: 4px;
                    font-size: 0.7rem;
                    color: #ddd;
                `;
                    speedSection.innerHTML = speedTimeHTML;

                    bindToggle('speed', timeLine, speedSection);
                    profitContainer.appendChild(timeLine);
                    profitContainer.appendChild(speedSection);
                } else {
                    profitContainer.appendChild(timeLine);
                }
            }

            this.eventListeners.set(profitContainer, listeners);

            if (config.getSetting('taskMaterialsIndicator')) {
                const materialsBadge = buildMaterialsBadge(profitData, bindToggle);
                if (materialsBadge) {
                    profitContainer.appendChild(materialsBadge);
                }
            }

            if (config.getSetting('taskEfficiencyRating')) {
                const ratingMode = config.getSettingValue('taskEfficiencyRatingMode', RATING_MODE_TOKENS);
                const ratingData = calculateTaskEfficiencyRating(profitData, ratingMode);
                profitContainer.appendChild(createRatingLine(ratingMode, ratingData));
            }
            actionNode.appendChild(profitContainer);

            this.updateEfficiencyGradientColors();
        }

        /**
         * Update efficiency rating colors based on relative performance
         */
        updateEfficiencyGradientColors() {
            const ratingMode = config.getSettingValue('taskEfficiencyRatingMode', RATING_MODE_TOKENS);
            const ratingLines = Array.from(document.querySelectorAll('.mwi-task-profit-rating')).filter((line) => {
                return line.dataset.ratingMode === ratingMode && line.dataset.ratingValue;
            });

            if (ratingLines.length === 0) {
                return;
            }

            const ratingValues = ratingLines
                .map((line) => Number.parseFloat(line.dataset.ratingValue))
                .filter((value) => Number.isFinite(value));

            if (ratingValues.length === 0) {
                return;
            }

            if (!config.getSetting('taskEfficiencyGradient') || ratingValues.length === 1) {
                ratingLines.forEach((line) => {
                    const value = Number.parseFloat(line.dataset.ratingValue);
                    line.style.color = value < 0 ? config.COLOR_LOSS : config.COLOR_ACCENT;
                });
                return;
            }

            const sortedValues = ratingValues.sort((a, b) => a - b);
            const lastIndex = sortedValues.length - 1;
            const percentileLookup = new Map();
            const resolvedPercentile = (value) => {
                if (percentileLookup.has(value)) {
                    return percentileLookup.get(value);
                }

                const firstIndex = sortedValues.indexOf(value);
                const lastValueIndex = sortedValues.lastIndexOf(value);
                const averageRank = (firstIndex + lastValueIndex) / 2;
                const percentile = averageRank / lastIndex;
                percentileLookup.set(value, percentile);
                return percentile;
            };

            ratingLines.forEach((line) => {
                const value = Number.parseFloat(line.dataset.ratingValue);
                const percentile = resolvedPercentile(value);
                line.style.color = getRelativeEfficiencyGradientColor(
                    percentile,
                    0,
                    1,
                    config.COLOR_LOSS,
                    config.COLOR_ACCENT,
                    config.COLOR_ACCENT
                );
            });
        }

        /**
         * Build breakdown HTML
         * @param {Object} profitData - Profit calculation result
         * @returns {string} HTML string
         */
        buildBreakdownHTML(profitData) {
            const lines = [];
            const showTotals = !profitData.hasMissingPrices;
            const formatTotalValue = (value) => (showTotals ? formatters_js.formatKMB(value) : '-- ⚠');
            const formatPerActionValue = (value) => (showTotals ? formatters_js.formatKMB(Math.round(value)) : '-- ⚠');

            function appendPerActionNote() {
                lines.push(
                    `<div style="margin-left: 20px; font-size: 0.65rem; color: #888;">${i18n.t(
                    'taskProfitDisplay.perActionNote',
                    {
                        qty: profitData.action.breakdown.quantity,
                        value: formatPerActionValue(profitData.action.breakdown.perAction),
                    }
                )}</div>`
                );
            }

            function appendBonusDrops(drops, quantity) {
                if (!drops?.length) return;
                for (const type of ['essence', 'rare_find']) {
                    const group = drops.filter((drop) => drop.type === type);
                    if (!group.length) continue;
                    const revenue = group.reduce((sum, drop) => sum + (drop.revenuePerAction || 0) * quantity, 0);
                    const value = formatTotalValue(Math.round(revenue));
                    const label =
                        type === 'essence'
                            ? i18n.t('taskProfitDisplay.essenceDropsLabel', { value })
                            : i18n.t('taskProfitDisplay.rareFindsLabel', { value });
                    lines.push(`<div style="margin-top: 4px; color: #aaa;">${label}</div>`);
                    for (const drop of group) {
                        const dropsForTask = (drop.dropsPerAction || 0) * quantity;
                        const revenueForTask = (drop.revenuePerAction || 0) * quantity;
                        const missingPriceNote = drop.missingPrice ? ' ⚠' : '';
                        lines.push(
                            `<div>• ${i18n.t('taskProfitDisplay.dropLine', {
                            name: drop.itemName,
                            drops: formatters_js.formatFixed(dropsForTask, 2),
                            price: formatters_js.formatKMB(Math.round(drop.priceEach)),
                            missingNote: missingPriceNote,
                            total: formatters_js.formatKMB(Math.round(revenueForTask)),
                        })}</div>`
                        );
                    }
                }
            }

            lines.push(
                `<div style="font-weight: bold; margin-bottom: 4px;">${i18n.t('taskProfitDisplay.taskProfitBreakdownTitle')}</div>`
            );
            lines.push('<div style="border-bottom: 1px solid #555; margin-bottom: 4px;"></div>');

            // Show warning if market data unavailable
            if (profitData.rewards.error) {
                lines.push(
                    `<div style="color: ${config.SCRIPT_COLOR_ALERT}; margin-bottom: 6px; font-style: italic;">⚠ ${i18n.t('taskProfitDisplay.tokenValuesUnavailableNote', { error: profitData.rewards.error })}</div>`
                );
            }

            // Task Rewards section
            lines.push(`<div style="margin-bottom: 4px; color: #aaa;">${i18n.t('taskProfitDisplay.taskRewardsLabel')}</div>`);
            lines.push(
                `<div style="margin-left: 10px;">${i18n.t('taskProfitDisplay.coinsLine', { value: formatters_js.formatKMB(profitData.rewards.coins) })}</div>`
            );

            if (!profitData.rewards.error) {
                lines.push(
                    `<div style="margin-left: 10px;">${i18n.t('taskProfitDisplay.taskTokensLine', { value: formatters_js.formatKMB(profitData.rewards.taskTokens) })}</div>`
                );
                lines.push(
                    `<div style="margin-left: 20px; font-size: 0.65rem; color: #888;">${i18n.t(
                    'taskProfitDisplay.tokensReceivedNote',
                    {
                        count: profitData.rewards.breakdown.tokensReceived,
                        value: formatters_js.formatKMB(Math.round(profitData.rewards.breakdown.tokenValue)),
                    }
                )}</div>`
                );
                // Resolve the bonus reward item name through game-i18n (falls back to the EN name).
                lines.push(
                    `<div style="margin-left: 10px;">${getItemName('/items/purples_gift', "Purple's Gift")}: ${formatters_js.formatKMB(profitData.rewards.purpleGift)}</div>`
                );
                lines.push(
                    `<div style="margin-left: 20px; font-size: 0.65rem; color: #888;">${i18n.t(
                    'taskProfitDisplay.giftPerTaskNote',
                    {
                        value: formatters_js.formatKMB(Math.round(profitData.rewards.breakdown.giftPerTask)),
                    }
                )}</div>`
                );
            } else {
                lines.push(
                    `<div style="margin-left: 10px; color: #888; font-style: italic;">${i18n.t('taskProfitDisplay.taskTokensLine', { value: i18n.t('taskProfitDisplay.loadingEllipsis') })}</div>`
                );
                lines.push(
                    `<div style="margin-left: 10px; color: #888; font-style: italic;">${getItemName('/items/purples_gift', "Purple's Gift")}: ${i18n.t('taskProfitDisplay.loadingEllipsis')}</div>`
                );
            }
            // Action profit section
            lines.push(
                `<div style="margin-top: 6px; margin-bottom: 4px; color: #aaa;">${i18n.t('taskProfitDisplay.actionProfitLabel')}</div>`
            );

            if (profitData.type === 'gathering') {
                // Gathering Value (expandable)
                lines.push(
                    `<div class="mwi-expandable-header" data-section="gathering" style="margin-left: 10px; cursor: pointer; user-select: none;">${i18n.t('taskProfitDisplay.gatheringValueLabel', { value: formatTotalValue(profitData.action.totalValue) })} ▸</div>`
                );
                lines.push(
                    `<div class="mwi-expandable-section" data-section="gathering" style="display: none; margin-left: 20px; font-size: 0.65rem; color: #888; margin-top: 2px;">`
                );

                if (profitData.action.details) {
                    const details = profitData.action.details;
                    const quantity = profitData.action.breakdown.quantity;
                    const actionsPerHour = details.actionsPerHour;

                    // Primary output (base + gourmet + processing)
                    if (details.baseOutputs && details.baseOutputs.length > 0) {
                        const baseRevenueTotal = details.baseOutputs.reduce((sum, output) => {
                            const revenuePerAction = output.revenuePerAction ?? output.revenuePerHour / actionsPerHour;
                            return sum + revenuePerAction * quantity;
                        }, 0);
                        const gourmetRevenueTotal = (details.gourmetRevenueBonusPerAction || 0) * quantity;
                        const processingRevenueTotal = (details.processingRevenueBonusPerAction || 0) * quantity;
                        const primaryOutputTotal = baseRevenueTotal + gourmetRevenueTotal + processingRevenueTotal;
                        lines.push(
                            `<div style="margin-top: 2px; color: #aaa;">${i18n.t('taskProfitDisplay.primaryOutputsLabel', { value: formatTotalValue(Math.round(primaryOutputTotal)) })}</div>`
                        );
                        for (const output of details.baseOutputs) {
                            const itemsPerAction = output.itemsPerAction ?? output.itemsPerHour / actionsPerHour;
                            const revenuePerAction = output.revenuePerAction ?? output.revenuePerHour / actionsPerHour;
                            const itemsForTask = itemsPerAction * quantity;
                            const revenueForTask = revenuePerAction * quantity;
                            const dropRateText =
                                output.dropRate < 1.0
                                    ? i18n.t('taskProfitDisplay.dropRateSuffix', { pct: formatters_js.formatPercentage(output.dropRate, 1) })
                                    : '';
                            const missingPriceNote = output.missingPrice ? ' ⚠' : '';
                            lines.push(
                                `<div>• ${i18n.t('taskProfitDisplay.baseOutputItemLine', {
                                name: output.name,
                                items: formatters_js.formatFixed(itemsForTask, 1),
                                price: formatters_js.formatKMB(Math.round(output.priceEach)),
                                missingNote: missingPriceNote,
                                total: formatters_js.formatKMB(Math.round(revenueForTask)),
                            })}${dropRateText}</div>`
                            );
                        }
                    }

                    if (details.gourmetBonuses && details.gourmetBonuses.length > 0) {
                        for (const output of details.gourmetBonuses) {
                            const itemsPerAction = output.itemsPerAction ?? output.itemsPerHour / actionsPerHour;
                            const revenuePerAction = output.revenuePerAction ?? output.revenuePerHour / actionsPerHour;
                            const itemsForTask = itemsPerAction * quantity;
                            const revenueForTask = revenuePerAction * quantity;
                            const missingPriceNote = output.missingPrice ? ' ⚠' : '';
                            lines.push(
                                `<div>• ${i18n.t('taskProfitDisplay.gourmetOutputItemLine', {
                                name: output.name,
                                pct: formatters_js.formatPercentage(details.gourmetBonus || 0, 1),
                                items: formatters_js.formatFixed(itemsForTask, 1),
                                price: formatters_js.formatKMB(Math.round(output.priceEach)),
                                missingNote: missingPriceNote,
                                total: formatters_js.formatKMB(Math.round(revenueForTask)),
                            })}</div>`
                            );
                        }
                    }

                    if (details.processingConversions && details.processingConversions.length > 0) {
                        const processingBonusTotal = (details.processingRevenueBonusPerAction || 0) * quantity;
                        const processingLabel = `${processingBonusTotal >= 0 ? '+' : '-'}${formatters_js.formatKMB(Math.abs(Math.round(processingBonusTotal)))}`;
                        lines.push(
                            `<div>• ${i18n.t('taskProfitDisplay.processingNetLine', {
                            pct: formatters_js.formatPercentage(details.processingBonus || 0, 1),
                            label: processingLabel,
                        })}</div>`
                        );

                        for (const conversion of details.processingConversions) {
                            const conversionsPerAction =
                                conversion.conversionsPerAction ?? conversion.conversionsPerHour / actionsPerHour;
                            const rawConsumedPerAction =
                                conversion.rawConsumedPerAction ?? conversion.rawConsumedPerHour / actionsPerHour;
                            const totalConsumed = rawConsumedPerAction * quantity;
                            const totalProduced = conversionsPerAction * quantity;
                            const consumedRevenue = totalConsumed * conversion.rawPriceEach;
                            const producedRevenue = totalProduced * conversion.processedPriceEach;
                            const missingPriceNote = conversion.missingPrice ? ' ⚠' : '';
                            lines.push(
                                `<div style="margin-left: 10px;">• ${i18n.t('taskProfitDisplay.materialConsumedLine', {
                                name: conversion.rawItem,
                                amount: formatters_js.formatFixed(totalConsumed, 1),
                                price: formatters_js.formatKMB(Math.round(conversion.rawPriceEach)),
                                missingNote: missingPriceNote,
                                total: formatters_js.formatKMB(Math.round(consumedRevenue)),
                            })}</div>`
                            );
                            lines.push(
                                `<div style="margin-left: 10px;">• ${i18n.t('taskProfitDisplay.materialProducedLine', {
                                name: conversion.processedItem,
                                amount: formatters_js.formatFixed(totalProduced, 1),
                                price: formatters_js.formatKMB(Math.round(conversion.processedPriceEach)),
                                missingNote: missingPriceNote,
                                total: formatters_js.formatKMB(Math.round(producedRevenue)),
                            })}</div>`
                            );
                        }
                    }

                    appendBonusDrops(details.bonusRevenue?.bonusDrops, quantity);
                }

                lines.push(`</div>`);
                appendPerActionNote();
            } else if (profitData.type === 'production') {
                const details = profitData.action.details;
                const bonusDrops = details?.bonusRevenue?.bonusDrops || [];
                const netProductionValue = profitData.action.totalProfit;

                // Net Production (expandable)
                lines.push(
                    `<div class="mwi-expandable-header" data-section="production" style="margin-left: 10px; cursor: pointer; user-select: none;">${i18n.t('taskProfitDisplay.netProductionLabel', { value: formatTotalValue(netProductionValue) })} ▸</div>`
                );
                lines.push(
                    `<div class="mwi-expandable-section" data-section="production" style="display: none; margin-left: 20px; font-size: 0.65rem; color: #888; margin-top: 2px;">`
                );

                if (details) {
                    const outputAmount = details.outputAmount || 1;
                    const totalItems = outputAmount * profitData.action.breakdown.quantity;
                    const outputPriceNote = details.outputPriceMissing ? ' ⚠' : '';
                    const baseRevenueTotal = totalItems * details.priceEach;
                    const gourmetRevenueTotal = details.gourmetBonus
                        ? outputAmount * details.gourmetBonus * profitData.action.breakdown.quantity * details.priceEach
                        : 0;
                    const primaryOutputTotal = baseRevenueTotal + gourmetRevenueTotal;

                    lines.push(
                        `<div style="margin-top: 2px; color: #aaa;">${i18n.t('taskProfitDisplay.primaryOutputsLabel', { value: formatTotalValue(Math.round(primaryOutputTotal)) })}</div>`
                    );

                    lines.push(
                        `<div>• ${i18n.t('taskProfitDisplay.baseOutputItemLine', {
                        name: details.itemName,
                        items: formatters_js.formatFixed(totalItems, 1),
                        price: formatters_js.formatKMB(details.priceEach),
                        missingNote: outputPriceNote,
                        total: formatters_js.formatKMB(Math.round(baseRevenueTotal)),
                    })}</div>`
                    );

                    if (details.gourmetBonus > 0) {
                        const bonusItems = outputAmount * details.gourmetBonus * profitData.action.breakdown.quantity;
                        lines.push(
                            `<div>• ${i18n.t('taskProfitDisplay.gourmetOutputItemLinePlus', {
                            name: details.itemName,
                            pct: formatters_js.formatPercentage(details.gourmetBonus, 1),
                            items: formatters_js.formatFixed(bonusItems, 1),
                            price: formatters_js.formatKMB(details.priceEach),
                            missingNote: outputPriceNote,
                            total: formatters_js.formatKMB(Math.round(gourmetRevenueTotal)),
                        })}</div>`
                        );
                    }
                }

                appendBonusDrops(bonusDrops, profitData.action.breakdown.quantity);

                if (details?.prosperityCoins > 0) {
                    lines.push(
                        `<div style="margin-top: 4px; color: #aaa;">${i18n.t('profitDisplay.prosperityCoinsLine', {
                        pct: formatters_js.formatPercentage(details.prosperity, 1),
                        revenue: formatTotalValue(Math.round(details.prosperityCoins)),
                    })}</div>`
                    );
                }

                if (details?.materialCosts) {
                    const actionsNeeded = profitData.action.breakdown.quantity;
                    const effectiveActionsPerHour = profitHelpers_js.calculateEffectiveActionsPerHour(
                        details.actionsPerHour,
                        details.efficiencyMultiplier || 1
                    );
                    const hoursNeeded = effectiveActionsPerHour > 0 ? actionsNeeded / effectiveActionsPerHour : 0;
                    lines.push(
                        `<div style="margin-top: 4px; color: #aaa;">${i18n.t('taskProfitDisplay.materialCostsLabel', { value: formatTotalValue(profitData.action.breakdown.materialCost) })}</div>`
                    );

                    for (const mat of details.materialCosts) {
                        const totalAmount = mat.amount * actionsNeeded;
                        const totalCost = mat.totalCost * actionsNeeded;
                        const missingPriceNote = mat.missingPrice ? ' ⚠' : '';
                        lines.push(
                            `<div>• ${mat.itemName}: ${formatters_js.formatFixed(totalAmount, 1)} @ ${formatters_js.formatKMB(Math.round(mat.askPrice))}${missingPriceNote} = ${formatters_js.formatKMB(Math.round(totalCost))}</div>`
                        );
                    }

                    if (details.teaCosts && details.teaCosts.length > 0) {
                        for (const tea of details.teaCosts) {
                            const drinksNeeded = tea.drinksPerHour * hoursNeeded;
                            const totalCost = tea.totalCost * hoursNeeded;
                            const missingPriceNote = tea.missingPrice ? ' ⚠' : '';
                            lines.push(
                                `<div>• ${i18n.t('taskProfitDisplay.teaDrinksLine', {
                                name: tea.itemName,
                                drinks: formatters_js.formatFixed(drinksNeeded, 1),
                                price: formatters_js.formatKMB(Math.round(tea.pricePerDrink)),
                                missingNote: missingPriceNote,
                                total: formatters_js.formatKMB(Math.round(totalCost)),
                            })}</div>`
                            );
                        }
                    }
                }

                lines.push(`</div>`);

                appendPerActionNote();
            }

            // Action Speed & Time (expandable)
            if (config.getSetting('taskSpeedBreakdown')) {
                const speedTimeHTML = this.buildSpeedTimeHTML(profitData);
                if (speedTimeHTML) {
                    lines.push(
                        `<div class="mwi-expandable-header" data-section="speedtime" style="margin-top: 6px; cursor: pointer; user-select: none; color: #aaa;">${i18n.t('alchemyProfitDisplay.actionSpeedTimeTitle')} ▸</div>`
                    );
                    lines.push(
                        `<div class="mwi-expandable-section" data-section="speedtime" style="display: none; margin-left: 10px; font-size: 0.65rem; color: #888; margin-top: 2px;">`
                    );
                    lines.push(speedTimeHTML);
                    lines.push('</div>');
                }
            }

            // Total
            lines.push('<div style="border-top: 1px solid #555; margin-top: 6px; padding-top: 4px;"></div>');
            const totalProfitColor = getProfitColor(profitData);
            lines.push(
                `<div style="font-weight: bold; color: ${totalProfitColor};">${i18n.t('taskProfitDisplay.totalProfitLabel', { value: formatTotalValue(profitData.totalProfit) })}</div>`
            );

            return lines.join('');
        }

        /**
         * Build speed, efficiency, and timing breakdown HTML for the expandable section
         * @param {Object} profitData - Profit calculation result
         * @returns {string} HTML string or empty string if unavailable
         */
        buildSpeedTimeHTML(profitData) {
            const actionHrid = profitData.taskInfo?.actionHrid;
            if (!actionHrid) return '';

            const gameData = dataManager.getInitClientData();
            const actionDetails = gameData?.actionDetailMap?.[actionHrid];
            if (!actionDetails) return '';

            const skills = dataManager.getSkills();
            const equipment = dataManager.getEquipment();
            const itemDetailMap = gameData.itemDetailMap || {};

            const stats = actionCalculator_js.calculateActionStats(actionDetails, {
                skills,
                equipment,
                itemDetailMap,
                actionHrid: null,
                includeCommunityBuff: true,
                includeBreakdown: true,
            });
            if (!stats) return '';

            const { actionTime: timeAfterEquip, totalEfficiency, efficiencyBreakdown: eb } = stats;
            const baseTime = actionDetails.baseTimeCost / 1e9;
            const speedBonus = equipmentParser_js.parseEquipmentSpeedBonuses(equipment, actionDetails.type, itemDetailMap);
            const personalSpeedBonus = dataManager.getPersonalBuffFlatBoost(actionDetails.type, '/buff_types/action_speed');
            const displayTimeAfterEquip = Math.max(profitConstants_js.MIN_ACTION_TIME_SECONDS, timeAfterEquip);

            const isTaskAction = dataManager.isTaskAction(actionHrid);
            const taskSpeedBonus = isTaskAction ? dataManager.getTaskSpeedBonus() : 0;
            const finalActionTime =
                taskSpeedBonus > 0
                    ? Math.max(profitConstants_js.MIN_ACTION_TIME_SECONDS, timeAfterEquip / (1 + taskSpeedBonus / 100))
                    : displayTimeAfterEquip;

            const efficiencyMultiplier = 1 + totalEfficiency / 100;
            const actionsPerHour = profitHelpers_js.calculateActionsPerHour(finalActionTime);
            const effectiveAPH = actionsPerHour * efficiencyMultiplier;

            const totalQuantity = profitData.taskInfo?.quantity || 0;
            const currentProgress = profitData.taskInfo?.currentProgress || 0;
            const remaining = Math.max(totalQuantity - currentProgress, 0);
            const baseActionsNeeded = remaining > 0 ? Math.ceil(remaining / efficiencyMultiplier) : 0;
            const completionSeconds = baseActionsNeeded * finalActionTime;

            const lines = [];

            // Speed
            lines.push(
                `<div>${i18n.t('taskProfitDisplay.baseSpeedLine', { base: formatters_js.formatFixed(baseTime, 2), after: formatters_js.formatFixed(displayTimeAfterEquip, 2) })}</div>`
            );
            if (speedBonus + personalSpeedBonus > 0) {
                lines.push(
                    `<div>${i18n.t('taskProfitDisplay.speedBonusLine', {
                    pct: formatters_js.formatPercentage(speedBonus + personalSpeedBonus, 1),
                    rate: profitHelpers_js.calculateActionsPerHour(timeAfterEquip).toFixed(0),
                })}</div>`
                );
            } else {
                lines.push(`<div>${profitHelpers_js.calculateActionsPerHour(timeAfterEquip).toFixed(0)}/hr</div>`);
            }

            const allSpeedBonuses = equipmentParser_js.debugEquipmentSpeedBonuses(equipment, itemDetailMap);
            const skillName = actionDetails.type.replace('/action_types/', '');
            const skillSpecificSpeed = skillName + 'Speed';
            const relevantSpeeds = allSpeedBonuses.filter(
                (item) => item.speedType === skillSpecificSpeed || item.speedType === 'skillingSpeed'
            );
            for (const item of relevantSpeeds) {
                const enhText = item.enhancementLevel > 0 ? ` +${item.enhancementLevel}` : '';
                lines.push(
                    `<div style="margin-left: 10px;">- ${item.itemName}${enhText}: +${formatters_js.formatPercentage(item.scaledBonus, 1)}</div>`
                );
            }
            if (personalSpeedBonus > 0) {
                lines.push(
                    `<div style="margin-left: 10px;">- ${i18n.t('taskProfitDisplay.scrollOfActionSpeedLine', { pct: formatters_js.formatPercentage(personalSpeedBonus, 1) })}</div>`
                );
            }

            // Task Speed
            if (taskSpeedBonus > 0) {
                lines.push(
                    `<div style="margin-top: 4px; font-weight: 500; color: #ccc;">${i18n.t('taskProfitDisplay.taskSpeedMultiplicativeLine', { pct: formatters_js.formatFixed(taskSpeedBonus, 2) })}</div>`
                );
                lines.push(
                    `<div>${formatters_js.formatFixed(displayTimeAfterEquip, 2)}s → ${formatters_js.formatFixed(finalActionTime, 2)}s | ${actionsPerHour.toFixed(0)}/hr</div>`
                );
                const trinketSlot = equipment.get('/item_locations/trinket');
                if (trinketSlot?.itemHrid) {
                    const badgeDetails = itemDetailMap[trinketSlot.itemHrid];
                    if (badgeDetails) {
                        const enhText = trinketSlot.enhancementLevel > 0 ? ` +${trinketSlot.enhancementLevel}` : '';
                        const baseTaskSpeed = badgeDetails.equipmentDetail?.noncombatStats?.taskSpeed || 0;
                        // Whatever the badge gives beyond its base comes from enhancement
                        const enhBonus = taskSpeedBonus - baseTaskSpeed * 100;
                        const detailText =
                            enhBonus > 0 ? ` (${formatters_js.formatFixed(baseTaskSpeed * 100, 2)}% + ${formatters_js.formatFixed(enhBonus, 2)}%)` : '';
                        lines.push(
                            `<div style="margin-left: 10px;">- ${getItemName(trinketSlot.itemHrid, badgeDetails.name)}${enhText}: +${formatters_js.formatFixed(taskSpeedBonus, 2)}%${detailText}</div>`
                        );
                    }
                }
                const savedSeconds = baseActionsNeeded * (displayTimeAfterEquip - finalActionTime);
                if (savedSeconds > 0) {
                    lines.push(
                        `<div>${i18n.t('taskProfitDisplay.taskBadgeTimeSavedLine', { time: formatters_js.timeReadable(savedSeconds) })}</div>`
                    );
                }
            }

            // Efficiency
            lines.push(
                `<div style="margin-top: 4px; font-weight: 500; color: #ccc;">${i18n.t(
                'taskProfitDisplay.efficiencyOutputLine',
                {
                    pct: formatters_js.formatFixed(totalEfficiency, 2),
                    mult: formatters_js.formatFixed(efficiencyMultiplier, 2),
                    rate: Math.round(effectiveAPH),
                }
            )}</div>`
            );
            if (eb.levelEfficiency > 0 || eb.actionLevelBreakdown?.length > 0) {
                lines.push(
                    `<div style="margin-left: 10px;">- ${i18n.t('taskProfitDisplay.levelEfficiencyLine', { pct: formatters_js.formatFixed(eb.levelEfficiency, 2) })}</div>`
                );
                const rawLevelDelta = eb.skillLevel - eb.baseRequirement;
                lines.push(
                    `<div style="margin-left: 20px;">- ${i18n.t('taskProfitDisplay.rawLevelDeltaLine', {
                    pct: formatters_js.formatFixed(rawLevelDelta, 2),
                    skillLevel: eb.skillLevel,
                    baseRequirement: eb.baseRequirement,
                })}</div>`
                );
                if (eb.actionLevelBreakdown?.length > 0) {
                    for (const tea of eb.actionLevelBreakdown) {
                        lines.push(
                            `<div style="margin-left: 20px;">- ${i18n.t('taskProfitDisplay.levelImpactLine', {
                            name: tea.name,
                            pct: formatters_js.formatFixed(-tea.baseActionLevel, 2),
                        })}</div>`
                        );
                        if (tea.dcContribution > 0) {
                            lines.push(
                                `<div style="margin-left: 30px;">- ${i18n.t('taskProfitDisplay.drinkConcentrationLine', { pct: formatters_js.formatFixed(-tea.dcContribution, 2) })}</div>`
                            );
                        }
                    }
                }
            }
            if (eb.houseEfficiency > 0) {
                const roomHrid = HOUSE_ROOM_MAP[actionDetails.type];
                let roomLabel = i18n.t('taskProfitDisplay.unknownRoomLabel');
                if (roomHrid) {
                    const room = dataManager.getHouseRooms().get(roomHrid);
                    const roomName = roomHrid
                        .split('/')
                        .pop()
                        .split('_')
                        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                        .join(' ');
                    roomLabel = i18n.t('taskProfitDisplay.roomLevelLabel', { roomName, level: room?.level || 0 });
                }
                lines.push(
                    `<div style="margin-left: 10px;">- ${i18n.t('taskProfitDisplay.houseEfficiencyLine', { pct: formatters_js.formatFixed(eb.houseEfficiency, 2), roomLabel })}</div>`
                );
            }
            if (eb.equipmentEfficiency > 0) {
                lines.push(
                    `<div style="margin-left: 10px;">- ${i18n.t('taskProfitDisplay.equipmentEfficiencyLine', { pct: formatters_js.formatFixed(eb.equipmentEfficiency, 2) })}</div>`
                );
            }
            if (eb.achievementEfficiency > 0) {
                lines.push(
                    `<div style="margin-left: 10px;">- ${i18n.t('taskProfitDisplay.achievementEfficiencyLine', { pct: formatters_js.formatFixed(eb.achievementEfficiency, 2) })}</div>`
                );
            }
            if (eb.teaBreakdown?.length > 0) {
                for (const tea of eb.teaBreakdown) {
                    lines.push(
                        `<div style="margin-left: 10px;">- ${tea.name}: +${formatters_js.formatFixed(tea.baseEfficiency, 2)}%</div>`
                    );
                    if (tea.dcContribution > 0) {
                        lines.push(
                            `<div style="margin-left: 20px;">- ${i18n.t('taskProfitDisplay.drinkConcentrationLine', { pct: `+${formatters_js.formatFixed(tea.dcContribution, 2)}` })}</div>`
                        );
                    }
                }
            }
            if (eb.communityEfficiency > 0) {
                const communityBuffLevel = dataManager.getCommunityBuffLevel('/community_buff_types/production_efficiency');
                lines.push(
                    `<div style="margin-left: 10px;">- ${i18n.t('taskProfitDisplay.communityEfficiencyLine', {
                    pct: formatters_js.formatFixed(eb.communityEfficiency, 2),
                    tier: communityBuffLevel,
                })}</div>`
                );
            }
            if (eb.personalEfficiency > 0) {
                lines.push(
                    `<div style="margin-left: 10px;">- ${i18n.t('taskProfitDisplay.sealEfficiencyLine', { pct: formatters_js.formatFixed(eb.personalEfficiency, 2) })}</div>`
                );
            }

            // Total time
            lines.push(
                `<div style="margin-top: 4px; font-weight: 500; color: ${config.COLOR_INFO};">${i18n.t('taskProfitDisplay.totalTimeLine', { time: formatters_js.timeReadable(completionSeconds) })}</div>`
            );

            return lines.join('');
        }

        /**
         * Display error state when profit calculation fails
         * @param {Element} taskNode - Task card DOM element
         * @param {string} message - Error message to display
         */
        displayErrorState(taskNode, message) {
            const actionNode = taskNode.querySelector(selectors_js.GAME.TASK_ACTION);
            if (!actionNode) return;

            const errorContainer = document.createElement('div');
            errorContainer.className = 'mwi-task-profit mwi-task-profit-error';
            errorContainer.style.cssText = `
            margin-top: 4px;
            font-size: 0.75rem;
            color: ${config.SCRIPT_COLOR_ALERT};
            font-style: italic;
        `;
            errorContainer.textContent = `⚠ ${message}`;

            actionNode.appendChild(errorContainer);
        }

        /**
         * Display loading state while waiting for market data
         * @param {Element} taskNode - Task card DOM element
         * @param {Object} taskData - Task data for reroll detection
         */
        displayLoadingState(taskNode, taskData) {
            const actionNode = taskNode.querySelector(selectors_js.GAME.TASK_ACTION);
            if (!actionNode) return;

            const loadingContainer = document.createElement('div');
            loadingContainer.className = 'mwi-task-profit mwi-task-profit-loading';
            loadingContainer.style.cssText = `
            margin-top: 4px;
            font-size: 0.75rem;
            color: #888;
            font-style: italic;
        `;
            loadingContainer.textContent = `⏳ ${i18n.t('taskProfitDisplay.loadingMarketDataLabel')}`;

            // Store task key for reroll detection
            const taskKey = `${taskData.description}|${taskData.quantity}`;
            loadingContainer.dataset.taskKey = taskKey;

            actionNode.appendChild(loadingContainer);
        }

        /**
         * Update queued/active indicators on all task cards
         * Compares task action HRIDs against the player's action queue
         */
        updateQueuedIndicators() {
            if (!config.getSetting('taskQueuedIndicator')) {
                document.querySelectorAll('.mwi-task-queued-indicator').forEach((el) => el.remove());
                return;
            }

            const taskListNode = document.querySelector(selectors_js.GAME.TASK_LIST);
            if (!taskListNode) return;

            // Build a Set of actionHrids in the queue, and track which is first (active)
            const currentActions = dataManager.getCurrentActions();
            const queuedActionHrids = new Set(currentActions.map((a) => a.actionHrid));
            const activeActionHrid = currentActions.length > 0 ? currentActions[0].actionHrid : null;

            const pass = new Map();
            const taskCards = taskListNode.querySelectorAll(selectors_js.GAME.TASK_CARD);
            for (const taskCard of taskCards) {
                this._updateQueuedIndicatorForCard(taskCard, pass, queuedActionHrids, activeActionHrid);
            }
        }

        /**
         * Update queued indicator for a single task card
         * @param {HTMLElement} taskCard - Task card DOM element
         * @param {Map} pass - Host lookup for this board
         * @param {Set<string>} queuedActionHrids - Set of action HRIDs in the queue
         * @param {string|null} activeActionHrid - The first (active) action HRID
         */
        _updateQueuedIndicatorForCard(taskCard, pass, queuedActionHrids, activeActionHrid) {
            const existingIndicator = taskCard.querySelector('.mwi-task-queued-indicator');

            const quest =
                queuedActionHrids.size && taskCard.querySelector('button.Button_success__6d6kU')
                    ? getQuestFromTaskCard(taskCard, pass)
                    : null;
            if (!quest) {
                if (existingIndicator) existingIndicator.remove();
                return;
            }

            let matchActionHrid = quest.actionHrid || null;

            // For combat tasks, resolve monsterHrid to zone actionHrid
            if (!matchActionHrid && quest.monsterHrid) {
                matchActionHrid = dataManager.getCombatZoneForMonster(quest.monsterHrid);
            }

            if (!matchActionHrid || !queuedActionHrids.has(matchActionHrid)) {
                if (existingIndicator) existingIndicator.remove();
                return;
            }

            const isActive = matchActionHrid === activeActionHrid;
            const label = isActive
                ? `▶ ${i18n.t('taskProfitDisplay.activeIndicatorLabel')}`
                : `⏸ ${i18n.t('taskProfitDisplay.queuedIndicatorLabel')}`;
            const color = isActive ? config.COLOR_ACCENT : config.COLOR_TEXT_SECONDARY;

            if (existingIndicator) {
                // Update existing indicator's inner badge
                const badge = existingIndicator.querySelector('.mwi-task-queued-badge') || existingIndicator;
                badge.textContent = label;
                badge.style.color = color;
                return;
            }

            const wrapper = document.createElement('div');
            wrapper.className = 'mwi-task-queued-indicator';
            wrapper.style.cssText = `
            display: flex;
            justify-content: center;
            margin-top: 4px;
        `;

            // Create the label badge (shrink-to-fit)
            const badge = document.createElement('span');
            badge.className = 'mwi-task-queued-badge';
            badge.style.cssText = `
            font-size: 0.85rem;
            padding: 2px 8px;
            border-radius: 3px;
            background: rgba(0, 0, 0, 0.3);
        `;
            badge.style.color = color;
            badge.textContent = label;
            wrapper.appendChild(badge);

            // Insert after reroll cost display if present, otherwise as first child of content
            const taskContent = taskCard.querySelector(selectors_js.GAME.TASK_CONTENT);
            if (taskContent) {
                const rerollDisplay = taskCard.querySelector(selectors_js.TOOLASHA.REROLL_COST_DISPLAY);
                taskContent.insertBefore(wrapper, rerollDisplay ? rerollDisplay.nextSibling : taskContent.firstChild);
            }
        }

        /**
         * Refresh colors on existing task profit displays
         */
        refresh() {
            const profitLines = document.querySelectorAll('.mwi-task-profit > div:first-child');
            profitLines.forEach((line) => {
                line.style.color = config.COLOR_ACCENT;
            });

            const totalProfits = document.querySelectorAll('.mwi-task-profit-breakdown > div:last-child');
            totalProfits.forEach((total) => {
                total.style.color = config.COLOR_ACCENT;
            });
        }

        /**
         * Disable the feature
         */
        disable() {
            this.unregisterHandlers.forEach((unregister) => unregister());
            this.unregisterHandlers = [];

            if (this.retryHandler) {
                dataManager.off('character_initialized', this.retryHandler);
                this.retryHandler = null;
            }

            if (this.marketDataRetryHandler) {
                dataManager.off('expected_value_initialized', this.marketDataRetryHandler);
                this.marketDataRetryHandler = null;
            }

            this._clearPendingTimeouts();

            this.pendingTaskNodes.clear();

            this.profitRequests = new WeakMap();
            document.querySelectorAll(selectors_js.TOOLASHA.TASK_PROFIT).forEach((el) => this._removeProfitDisplay(el));

            document.querySelectorAll('.mwi-task-queued-indicator').forEach((el) => el.remove());

            this.isActive = false;
            this.isInitialized = false;
        }
    }

    const taskProfitDisplay = new TaskProfitDisplay();
    taskProfitDisplay.setupSettingListener();

    /**
     * Task Reroll Cost Tracker
     * Tracks and displays reroll costs for tasks using WebSocket messages
     */


    function rerollCost(count, cost, cap) {
        let total = 0;
        for (let i = 0; i < count; i++) {
            total += cost;
            cost = Math.min(cost * 2, cap);
        }
        return total;
    }

    class TaskRerollTracker {
        constructor() {
            this.taskRerollData = new Map(); // key: taskId, value: { coinRerollCount, cowbellRerollCount }
            this.unregisterHandlers = [];
            this.cardPassTimer = null;
            this.isInitialized = false;
            this.storeName = 'rerollSpending';
            this.timerRegistry = timerRegistry_js.createTimerRegistry();
            this.characterId = null;
            this._legacyMigrationDone = false;
        }

        /**
         * Character-scoped storage key. Falls back to 'default' if the character id isn't
         * resolvable yet, matching the fallback used elsewhere (e.g. labyrinth tracker).
         * @returns {string}
         */
        getStorageKey() {
            return `taskRerollData_${this.characterId || 'default'}`;
        }

        /**
         * One-time best-effort migration: reroll data saved before storage was character-scoped
         * lived under a single global 'taskRerollData' key shared by every character on the
         * account. There's no way to retroactively attribute old entries to a specific character,
         * so the first character to load after this upgrade claims that data; the legacy key is
         * cleared immediately after so a second character never re-claims (and duplicates) it.
         */
        async _migrateLegacyDataIfNeeded() {
            if (this._legacyMigrationDone) return;
            this._legacyMigrationDone = true;

            const legacyData = await storage.getJSON('taskRerollData', this.storeName, null);
            if (!legacyData) return;

            const scopedKey = this.getStorageKey();
            const existing = await storage.getJSON(scopedKey, this.storeName, null);
            if (existing === null) {
                await storage.setJSON(scopedKey, legacyData, this.storeName, true);
            }
            await storage.delete('taskRerollData', this.storeName);
        }

        /**
         * Initialize the tracker
         */
        async initialize() {
            if (this.isInitialized) return;

            this.characterId = dataManager.getCurrentCharacterId();

            await this.loadFromStorage();

            this.registerWebSocketListeners();

            this.registerDOMObservers();

            // Normalize task action area height so combat (1 compact row) and
            // non-combat (3 stat rows) cards stay the same overall height
            dom.addStyles('.RandomTask_action__3eC6o { min-height: 72px; }', 'mwi-task-action-min-height');

            this.isInitialized = true;
        }

        /**
         * Load task reroll data from IndexedDB
         */
        async loadFromStorage() {
            try {
                await this._migrateLegacyDataIfNeeded();

                // Fail closed against prior-character state - a stale entry left over in memory
                // from a previous character must never survive a reload for the new one.
                this.taskRerollData.clear();

                const savedData = await storage.getJSON(this.getStorageKey(), this.storeName, {});

                for (const [taskId, data] of Object.entries(savedData)) {
                    this.taskRerollData.set(parseInt(taskId), data);
                }
            } catch (error) {
                console.error('[Task Reroll Tracker] Failed to load from storage:', error);
            }
        }

        /**
         * Save task reroll data to IndexedDB
         */
        async saveToStorage() {
            try {
                const dataToSave = Object.fromEntries(this.taskRerollData);

                await storage.setJSON(this.getStorageKey(), dataToSave, this.storeName, true);
            } catch (error) {
                console.error('[Task Reroll Tracker] Failed to save to storage:', error);
            }
        }

        /**
         * Clean up observers and handlers
         */
        cleanup() {
            this.unregisterHandlers.forEach((unregister) => unregister());
            this.unregisterHandlers = [];
            clearTimeout(this.cardPassTimer);
            this.cardPassTimer = null;
            this.timerRegistry.clearAll();
            document.getElementById('mwi-task-action-min-height')?.remove();
            this.taskRerollData.clear();
            this.characterId = null;
            this.isInitialized = false;
        }

        disable() {
            this.cleanup();
        }

        /**
         * Clean up old task data that's no longer active
         * Keeps only tasks that are currently in characterQuests
         */
        cleanupOldTasks() {
            if (!dataManager.characterData || !dataManager.characterData.characterQuests) {
                return;
            }

            const activeTaskIds = new Set(dataManager.characterData.characterQuests.map((quest) => quest.id));

            let hasChanges = false;

            for (const taskId of this.taskRerollData.keys()) {
                if (!activeTaskIds.has(taskId)) {
                    this.taskRerollData.delete(taskId);
                    hasChanges = true;
                }
            }

            if (hasChanges) {
                this.saveToStorage();
            }
        }

        _mergeRerollCounts(quests) {
            let hasChanges = false;

            for (const quest of quests) {
                const existingData = this.taskRerollData.get(quest.id);
                const newCoinCount = quest.coinRerollCount || 0;
                const newCowbellCount = quest.cowbellRerollCount || 0;

                // Only update if counts increased or task is new
                if (
                    !existingData ||
                    newCoinCount > existingData.coinRerollCount ||
                    newCowbellCount > existingData.cowbellRerollCount
                ) {
                    this.taskRerollData.set(quest.id, {
                        coinRerollCount: Math.max(existingData?.coinRerollCount || 0, newCoinCount),
                        cowbellRerollCount: Math.max(existingData?.cowbellRerollCount || 0, newCowbellCount),
                        monsterHrid: quest.monsterHrid || '',
                        actionHrid: quest.actionHrid || '',
                        goalCount: quest.goalCount || 0,
                    });
                    hasChanges = true;
                }
            }

            if (hasChanges) {
                this.saveToStorage();
            }
        }

        /**
         * Register WebSocket message listeners
         */
        registerWebSocketListeners() {
            const questsHandler = (data) => {
                if (!data.endCharacterQuests) {
                    return;
                }

                this._mergeRerollCounts(data.endCharacterQuests);

                if (Math.random() < 0.1) {
                    this.cleanupOldTasks();
                }

                // Wait for game to update DOM before updating displays
                const updateTimeout = setTimeout(() => {
                    this.updateAllTaskDisplays();
                }, 250);
                this.timerRegistry.registerTimeout(updateTimeout);
            };

            webSocketHook.on('quests_updated', questsHandler);

            this.unregisterHandlers.push(() => {
                webSocketHook.off('quests_updated', questsHandler);
            });

            // Load existing quest data from DataManager (which receives init_character_data early)
            const initHandler = (data) => {
                if (!data.characterQuests) {
                    return;
                }

                this._mergeRerollCounts(data.characterQuests);

                this.cleanupOldTasks();

                // Wait for DOM to be ready before updating displays
                const initTimeout = setTimeout(() => {
                    this.updateAllTaskDisplays();
                }, 500);
                this.timerRegistry.registerTimeout(initTimeout);
            };

            dataManager.on('character_initialized', initHandler);

            // Check if character data already loaded (in case we missed the event)
            if (dataManager.characterData && dataManager.characterData.characterQuests) {
                initHandler(dataManager.characterData);
            }

            this.unregisterHandlers.push(() => {
                dataManager.off('character_initialized', initHandler);
            });
        }

        /**
         * Register DOM observers for display updates
         */
        registerDOMObservers() {
            const unregisterTaskList = domObserver.onClass('TaskRerollTracker-TaskList', 'TasksPanel_taskList', () => {
                this.updateAllTaskDisplays();
            });
            this.unregisterHandlers.push(unregisterTaskList);

            const unregisterTask = domObserver.onClass('TaskRerollTracker-Task', 'RandomTask_randomTask', () => {
                // All cards in this burst share one pass, including the claimed-id set.
                clearTimeout(this.cardPassTimer);
                this.cardPassTimer = setTimeout(() => {
                    this.cardPassTimer = null;
                    this.updateAllTaskDisplays();
                }, 100);
            });
            this.unregisterHandlers.push(unregisterTask);
        }

        /**
         * Calculate cumulative gold spent from coin reroll count
         * Formula: 10K, 20K, 40K, 80K, 160K, 320K (doubles, caps at 320K)
         * @param {number} rerollCount - Number of gold rerolls
         * @returns {number} Total gold spent
         */
        calculateGoldSpent(rerollCount) {
            return rerollCost(rerollCount, 10000, 320000);
        }

        /**
         * Calculate cumulative cowbells spent from cowbell reroll count
         * Formula: 1, 2, 4, 8, 16, 32 (doubles, caps at 32)
         * @param {number} rerollCount - Number of cowbell rerolls
         * @returns {number} Total cowbells spent
         */
        calculateCowbellSpent(rerollCount) {
            return rerollCost(rerollCount, 1, 32);
        }

        /**
         * Get task ID from DOM element by matching task description
         * @param {Element} taskElement - Task DOM element
         * @param {Set<number>} [claimedIds] - Task IDs already matched to other DOM elements this pass
         * @returns {number|null} Task ID or null if not found
         */
        getTaskIdFromElement(taskElement, claimedIds) {
            const nameEl = taskElement.querySelector(selectors_js.GAME.TASK_NAME);
            const description = nameEl ? nameEl.textContent.trim() : '';

            if (!description) {
                return null;
            }

            // Get total quantity from the progress pair (e.g. "Progress: 0 / 1562" or zh
            // "进度：0/1562"). The localized label varies, so match the language-neutral
            // "current / total" number pair directly and take the second group.
            const progressDivs = taskElement.querySelectorAll('div');
            let goalCount = 0;
            for (const div of progressDivs) {
                const text = div.textContent.trim();
                if (!text.includes('/') && !text.includes('／')) continue;
                const match = text.match(/(\d+)\s*[/／]\s*(\d+)/);
                if (match) {
                    goalCount = parseInt(match[2], 10);
                    break;
                }
            }

            const descLower = description.toLowerCase();
            for (const [taskId, taskData] of this.taskRerollData.entries()) {
                if (taskData.goalCount !== goalCount) continue;

                // Skip if already matched to another DOM element this pass
                if (claimedIds?.has(taskId)) continue;

                if (taskData.monsterHrid) {
                    const gameData = dataManager.getInitClientData();
                    const monsterDetail = gameData?.combatMonsterDetailMap?.[taskData.monsterHrid];
                    const monsterName =
                        monsterDetail?.name || taskData.monsterHrid.replace('/monsters/', '').replace(/_/g, ' ');
                    // The task card is rendered by the game, so in non-English locales the
                    // description contains the localized monster name - match either name.
                    const translatedMonsterName = getMonsterName(taskData.monsterHrid, monsterName);
                    if (
                        descLower.includes(monsterName.toLowerCase()) ||
                        descLower.includes(translatedMonsterName.toLowerCase())
                    ) {
                        claimedIds?.add(taskId);
                        return taskId;
                    }
                }

                if (taskData.actionHrid) {
                    const actionParts = taskData.actionHrid.split('/');
                    const slugName = actionParts[actionParts.length - 1].replace(/_/g, ' ');
                    const actionDetailName = dataManager.getActionDetails(taskData.actionHrid)?.name;
                    // Same locale-aware matching as the monster path: the description may
                    // contain the localized action name in non-English locales.
                    const translatedActionName = getActionName(taskData.actionHrid, actionDetailName || slugName);
                    if (
                        descLower.includes(slugName.toLowerCase()) ||
                        (actionDetailName && descLower.includes(actionDetailName.toLowerCase())) ||
                        descLower.includes(translatedActionName.toLowerCase())
                    ) {
                        claimedIds?.add(taskId);
                        return taskId;
                    }
                }
            }

            return null;
        }

        /**
         * Update display for a specific task
         * @param {Element} taskElement - Task DOM element
         * @param {Set<number>} [claimedIds] - Task IDs already matched to other DOM elements this pass
         */
        updateTaskDisplay(taskElement, claimedIds) {
            // Always ensure placeholder element exists to reserve layout space,
            // regardless of whether this task has been rerolled yet
            let displayElement = taskElement.querySelector(selectors_js.TOOLASHA.REROLL_COST_DISPLAY);
            if (!displayElement) {
                displayElement = document.createElement('div');
                displayElement.className = 'mwi-reroll-cost-display';
                displayElement.style.cssText = `
                color: ${config.COLOR_TEXT_SECONDARY};
                font-size: 0.75rem;
                margin-top: 4px;
                padding: 2px 4px;
                border-radius: 3px;
                background: rgba(0, 0, 0, 0.3);
                visibility: hidden;
            `;
                displayElement.textContent = i18n.t('taskRerollTracker.rerollSpentPlaceholder');

                const taskContent = taskElement.querySelector(selectors_js.GAME.TASK_CONTENT);
                if (taskContent) {
                    taskContent.insertBefore(displayElement, taskContent.firstChild);
                } else {
                    taskElement.insertBefore(displayElement, taskElement.firstChild);
                }
            }

            const taskId = this.getTaskIdFromElement(taskElement, claimedIds);
            if (!taskId) {
                return;
            }

            const taskData = this.taskRerollData.get(taskId);
            if (!taskData) {
                displayElement.style.visibility = 'hidden';
                return;
            }

            const goldSpent = this.calculateGoldSpent(taskData.coinRerollCount);
            const cowbellSpent = this.calculateCowbellSpent(taskData.cowbellRerollCount);

            const parts = [];
            if (cowbellSpent > 0) {
                parts.push(`${cowbellSpent}🔔`);
            }
            if (goldSpent > 0) {
                parts.push(`${formatters_js.formatKMB(goldSpent)}💰`);
            }

            if (parts.length > 0) {
                displayElement.textContent = i18n.t('taskRerollTracker.rerollSpentLabel', { value: parts.join(' + ') });
                displayElement.style.visibility = 'visible';
            } else {
                displayElement.style.visibility = 'hidden';
            }
        }

        /**
         * Update all task displays
         */
        updateAllTaskDisplays() {
            const allTasks = document.querySelectorAll(selectors_js.GAME.TASK_CARD);
            if (allTasks.length === 0) {
                return;
            }

            const claimedIds = new Set();
            allTasks.forEach((task) => {
                this.updateTaskDisplay(task, claimedIds);
            });
        }
    }

    const taskRerollTracker = new TaskRerollTracker();

    /**
     * Game Origin Utility
     *
     * The game is also served from a mainland-China mirror (milkywayidlecn.com) because the main
     * domain is sometimes blocked there. Fetches of the game's public data files must hit the
     * domain the page is on, otherwise they go cross-origin to the blocked host and fail.
     */

    const DEFAULT_ORIGIN = 'https://www.milkywayidle.com';
    const CN_DOMAIN = 'milkywayidlecn.com';

    /**
     * Resolve the origin that serves the game's public data files (game_data/*, asset-manifest.json).
     * @param {{hostname?: string, origin?: string}} [pageLocation] - Location to inspect (defaults to window.location)
     * @returns {string} Origin without a trailing slash
     */
    function getGameOrigin(pageLocation = typeof window !== 'undefined' ? window.location : null) {
        const hostname = pageLocation?.hostname || '';
        if ((hostname === CN_DOMAIN || hostname.endsWith(`.${CN_DOMAIN}`)) && pageLocation.origin) {
            return pageLocation.origin;
        }
        return DEFAULT_ORIGIN;
    }

    /**
     * Asset Manifest Utility
     *
     * Resolves current webpack hashed sprite URLs without hardcoding hashes that break
     * on game updates. The main bundle the page is running names them; asset-manifest.json
     * is the fallback, as it can still list the previous build's files after a patch.
     */


    const MANIFEST_URL = `${getGameOrigin()}/asset-manifest.json`;

    // Sprite keys to extract from the manifest (key → sprite name)
    const SPRITE_KEYS = {
        actions: 'actions_sprite',
        items: 'items_sprite',
        monsters: 'combat_monsters_sprite',
        misc: 'misc_sprite',
        abilities: 'abilities_sprite',
        skills: 'skills_sprite',
    };

    let manifestPromise = null;

    /**
     * Sprite URLs named by the main bundle this page loaded.
     * @returns {Promise<Object>} Map of sprite key → URL, empty if the bundle can't be read
     */
    async function readBundleSprites() {
        try {
            const script = globalThis.document?.querySelector('script[src*="/static/js/main."]');
            if (!script) return {};

            // The file name carries a content hash, so the browser's cached copy is always right
            const response = await fetch(script.src, { cache: 'force-cache' });
            if (!response.ok) return {};
            const source = await response.text();

            const urls = {};
            for (const [key, spriteName] of Object.entries(SPRITE_KEYS)) {
                const match = source.match(new RegExp(`static/media/${spriteName}\\.[0-9a-f]+\\.svg`));
                if (match) urls[key] = `/${match[0]}`;
            }
            return urls;
        } catch (error) {
            console.warn('[AssetManifest] Error reading the game bundle:', error);
            return {};
        }
    }

    /**
     * Parse the asset manifest.
     * @returns {Promise<Object>} Map of sprite key → URL, empty on failure
     */
    async function readManifestSprites() {
        try {
            const response = await fetch(MANIFEST_URL);
            if (!response.ok) {
                console.warn('[AssetManifest] Failed to fetch manifest:', response.status);
                return {};
            }

            const manifest = await response.json();
            const files = manifest.files || manifest; // handle both formats

            const urls = {};
            for (const [key, spriteName] of Object.entries(SPRITE_KEYS)) {
                // Find the entry whose key contains the sprite name and ends in .svg
                const entry = Object.entries(files).find(([k]) => k.includes(spriteName) && k.endsWith('.svg'));
                if (entry) {
                    // Values may be relative paths like /static/media/...
                    urls[key] = entry[1];
                }
            }
            return urls;
        } catch (error) {
            console.warn('[AssetManifest] Error fetching manifest:', error);
            return {};
        }
    }

    /**
     * Resolve a map of sprite name → URL.
     * Result is cached for the lifetime of the page.
     * @returns {Promise<Object>} Map of sprite key → full URL
     */
    async function fetchManifest() {
        if (manifestPromise) return manifestPromise;

        manifestPromise = (async () => {
            let urls = await readBundleSprites();
            const complete = Object.keys(SPRITE_KEYS).every((key) => urls[key]);
            if (!complete) urls = { ...(await readManifestSprites()), ...urls };

            if (Object.keys(urls).length === 0) manifestPromise = null;
            return urls;
        })();

        return manifestPromise;
    }

    /**
     * Get a specific sprite URL by key.
     * @param {'actions'|'items'|'monsters'|'misc'|'abilities'|'skills'} key
     * @returns {Promise<string|null>}
     */
    async function getSpriteUrl(key) {
        const urls = await fetchManifest();
        return urls[key] || null;
    }

    var assetManifest = {
        fetchManifest,
        getSpriteUrl,
    };

    /**
     * Task Icon Filters
     *
     * Adds clickable filter icons to the task panel header for controlling
     * which task icons are displayed. Based on MWI Task Manager implementation.
     *
     * Features:
     * - Battle icon toggle for dungeon badges
     * - Individual dungeon toggles (5 dungeons)
     * - Visual state indication (opacity 1.0 = active, 0.3 = inactive)
     * - Task count badges on each icon
     * - Persistent filter state across sessions
     * - Event-driven updates when filters change
     */


    const STORAGE_KEYS = {
        migration: 'taskIconsFiltersMigratedV1',
        battle: 'taskIconsFilterBattle',
        dungeonPrefix: 'taskIconsFilterDungeon:',
    };

    class TaskIconFilters {
        constructor() {
            this.filterIcons = new Map(); // Map of filter ID -> DOM element
            this.taskListObserver = null;
            this.filterBar = null;
            this.stateLoadPromise = null;
            this.manifestUrls = {}; // Sprite URLs from asset manifest
            this.state = {
                battle: true,
                dungeons: {},
            };

            // Dungeon configuration matching game data
            this.dungeonConfig = {
                '/actions/combat/chimerical_den': {
                    id: 'chimerical_den',
                    name: 'Chimerical Den',
                },
                '/actions/combat/sinister_circus': {
                    id: 'sinister_circus',
                    name: 'Sinister Circus',
                },
                '/actions/combat/enchanted_fortress': {
                    id: 'enchanted_fortress',
                    name: 'Enchanted Fortress',
                },
                '/actions/combat/pirate_cove': {
                    id: 'pirate_cove',
                    name: 'Pirate Cove',
                },
                '/actions/combat/constellation_temple': {
                    id: 'constellation_temple',
                    name: 'Constellation Temple',
                },
            };
        }

        loadState() {
            this.stateLoadPromise ??= this.loadStateInternal();
            return this.stateLoadPromise;
        }

        async loadStateInternal() {
            try {
                const migrated = await storage.get(STORAGE_KEYS.migration, 'settings', false);

                if (migrated) {
                    await this.loadStateFromStorage();
                } else {
                    this.loadStateFromLocalStorage();
                    const migrated = await this.persistStateToStorage();
                    if (migrated) {
                        await storage.set(STORAGE_KEYS.migration, true, 'settings', true);
                        this.clearLocalStorageState();
                    }
                }
            } catch (error) {
                console.error('[TaskIconFilters] Failed to load filter state:', error);
            } finally {
                this.updateAllIconStates();
                this.dispatchFilterChange('init');
            }
        }

        loadStateFromLocalStorage() {
            const storedBattle = localStorage.getItem('mwi-taskIconsFilterBattle');
            this.state.battle = storedBattle === null || storedBattle === 'true';

            Object.values(this.dungeonConfig).forEach((dungeon) => {
                const stored = localStorage.getItem(`mwi-taskIconsFilter-${dungeon.id}`);
                this.state.dungeons[dungeon.id] = stored === 'true';
            });
        }

        async loadStateFromStorage() {
            const storedBattle = await storage.get(STORAGE_KEYS.battle, 'settings', true);
            this.state.battle = storedBattle === true;

            const dungeonEntries = Object.values(this.dungeonConfig).map(async (dungeon) => {
                const key = `${STORAGE_KEYS.dungeonPrefix}${dungeon.id}`;
                const enabled = await storage.get(key, 'settings', false);
                return { id: dungeon.id, enabled: enabled === true };
            });

            const results = await Promise.all(dungeonEntries);
            results.forEach(({ id, enabled }) => {
                this.state.dungeons[id] = enabled;
            });
        }

        async persistStateToStorage() {
            const battleSaved = await storage.set(STORAGE_KEYS.battle, this.state.battle, 'settings', true);

            const dungeonWrites = Object.values(this.dungeonConfig).map((dungeon) => {
                const key = `${STORAGE_KEYS.dungeonPrefix}${dungeon.id}`;
                return storage.set(key, this.state.dungeons[dungeon.id] === true, 'settings', true);
            });

            const dungeonResults = await Promise.all(dungeonWrites);
            return battleSaved && dungeonResults.every(Boolean);
        }

        clearLocalStorageState() {
            localStorage.removeItem('mwi-taskIconsFilterBattle');
            Object.values(this.dungeonConfig).forEach((dungeon) => {
                localStorage.removeItem(`mwi-taskIconsFilter-${dungeon.id}`);
            });
        }

        /**
         * Cleanup when feature is disabled
         */
        cleanup() {
            if (this.taskListObserver) {
                this.taskListObserver();
                this.taskListObserver = null;
            }

            if (this.filterBar) {
                this.filterBar.remove();
                this.filterBar = null;
            }

            this.filterIcons.clear();
        }

        /**
         * Add filter icon bar to task panel header
         * Called by task-sorter.js when task panel appears
         * @param {HTMLElement} headerElement - Task panel header element
         */
        async addFilterBar(headerElement) {
            if (headerElement.querySelector('[data-mwi-task-filters]')) {
                return;
            }

            // Ensure state is loaded before creating icons so persisted state is reflected
            await this.loadState();

            // Ensure manifest URLs are loaded before creating icons
            this.manifestUrls = await assetManifest.fetchManifest();

            // Find the task panel container to observe task list
            // DOM structure: Grandparent > TaskBoardInfo (parent) > TaskSlotCount (header)
            //                Grandparent > TaskList (sibling to TaskBoardInfo)
            // So we need to go up two levels to find the common container
            const panel = headerElement.parentElement?.parentElement;
            if (!panel) {
                console.warn('[TaskIconFilters] Could not find task panel grandparent');
                return;
            }

            this.filterBar = document.createElement('div');
            this.filterBar.setAttribute('data-mwi-task-filters', 'true');
            this.filterBar.style.gap = '8px';
            this.filterBar.style.alignItems = 'center';
            this.filterBar.style.marginLeft = '8px';

            const isEnabled = config.getSetting('taskIconsDungeons');
            this.filterBar.style.display = isEnabled ? 'flex' : 'none';

            // Create battle icon (combat icon is in misc_sprite)
            const battleIcon = this.createFilterIcon(
                'battle',
                i18n.t('taskIconFilters.battleFilterLabel'),
                'combat',
                () => this.getBattleFilterEnabled(),
                'misc'
            );
            this.filterBar.appendChild(battleIcon);
            this.filterIcons.set('battle', battleIcon);

            // Create dungeon icons (dungeon icons are in actions_sprite)
            Object.entries(this.dungeonConfig).forEach(([hrid, dungeon]) => {
                const dungeonIcon = this.createFilterIcon(
                    dungeon.id,
                    getActionName(hrid, dungeon.name),
                    dungeon.id,
                    () => this.getDungeonFilterEnabled(hrid),
                    'actions'
                );
                this.filterBar.appendChild(dungeonIcon);
                this.filterIcons.set(dungeon.id, dungeonIcon);
            });

            // Insert filter bar after the task sort button (if it exists)
            const sortButton = headerElement.querySelector('[data-mwi-task-sort]');
            if (sortButton) {
                sortButton.parentNode.insertBefore(this.filterBar, sortButton.nextSibling);
            } else {
                headerElement.appendChild(this.filterBar);
            }

            this.updateCounts(panel);

            this.observeTaskList(panel);
        }

        /**
         * Create a clickable filter icon with count badge
         * @param {string} id - Unique identifier for this filter
         * @param {string} title - Tooltip text
         * @param {string} symbolId - Symbol ID in sprite
         * @param {Function} getEnabled - Function to check if filter is enabled
         * @param {string} spriteType - Sprite type: 'misc', 'actions', 'items' (default: 'actions')
         * @returns {HTMLElement} Filter icon container
         */
        createFilterIcon(id, title, symbolId, getEnabled, spriteType = 'actions') {
            const container = document.createElement('div');
            container.setAttribute('data-filter-id', id);
            container.style.position = 'relative';
            container.style.cursor = 'pointer';
            container.style.userSelect = 'none';
            container.title = title;

            const spriteUrl = this.manifestUrls[spriteType] || null;

            if (spriteUrl) {
                const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                svg.setAttribute('width', '24');
                svg.setAttribute('height', '24');
                svg.setAttribute('viewBox', '0 0 1024 1024');
                svg.style.display = 'block';
                svg.style.transition = 'opacity 0.2s';

                const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
                use.setAttribute('href', `${spriteUrl}#${symbolId}`);
                svg.appendChild(use);
                container.appendChild(svg);
            }

            const countBadge = document.createElement('span');
            countBadge.setAttribute('data-count-badge', 'true');
            countBadge.style.position = 'absolute';
            countBadge.style.top = '-4px';
            countBadge.style.right = '-8px';
            countBadge.style.fontSize = '11px';
            countBadge.style.fontWeight = 'bold';
            countBadge.style.color = '#fff';
            countBadge.style.textShadow = '0 0 2px #000, 0 0 2px #000';
            countBadge.style.pointerEvents = 'none';
            countBadge.style.transition = 'opacity 0.2s';
            countBadge.textContent = '*0';
            container.appendChild(countBadge);

            container.addEventListener('click', () => {
                this.handleFilterClick(id);
            });

            this.updateIconState(container, getEnabled());

            return container;
        }

        /**
         * Handle filter icon click
         * @param {string} filterId - ID of the filter that was clicked
         */
        handleFilterClick(filterId) {
            if (filterId === 'battle') {
                const currentState = this.getBattleFilterEnabled();
                this.state.battle = !currentState;
                storage.set(STORAGE_KEYS.battle, this.state.battle, 'settings', true);
            } else {
                const dungeonHrid = Object.keys(this.dungeonConfig).find(
                    (hrid) => this.dungeonConfig[hrid].id === filterId
                );
                if (dungeonHrid) {
                    const currentState = this.getDungeonFilterEnabled(dungeonHrid);
                    this.state.dungeons[filterId] = !currentState;
                    const key = `${STORAGE_KEYS.dungeonPrefix}${filterId}`;
                    storage.set(key, this.state.dungeons[filterId], 'settings', true);
                }
            }

            this.updateAllIconStates();

            this.dispatchFilterChange(filterId);
        }

        dispatchFilterChange(filterId) {
            document.dispatchEvent(
                new CustomEvent('mwi-task-icon-filter-changed', {
                    detail: {
                        filterId,
                        battleEnabled: this.getBattleFilterEnabled(),
                    },
                })
            );
        }

        /**
         * Update visual state of a filter icon
         * @param {HTMLElement} container - Filter icon container
         * @param {boolean} enabled - Whether filter is enabled
         */
        updateIconState(container, enabled) {
            const svg = container.querySelector('svg');
            const countBadge = container.querySelector('[data-count-badge]');

            // If SVG doesn't exist (sprite not loaded yet), skip update
            if (!svg || !countBadge) {
                return;
            }

            if (enabled) {
                svg.style.opacity = '1.0';
                countBadge.style.display = 'inline';
            } else {
                svg.style.opacity = '0.3';
                countBadge.style.display = 'none';
            }
        }

        /**
         * Update all icon states based on current config
         */
        updateAllIconStates() {
            const battleIcon = this.filterIcons.get('battle');
            if (battleIcon) {
                this.updateIconState(battleIcon, this.getBattleFilterEnabled());
            }

            Object.entries(this.dungeonConfig).forEach(([hrid, dungeon]) => {
                const dungeonIcon = this.filterIcons.get(dungeon.id);
                if (dungeonIcon) {
                    this.updateIconState(dungeonIcon, this.getDungeonFilterEnabled(hrid));
                }
            });
        }

        /**
         * Update task counts on all filter icons
         * @param {HTMLElement} panel - Task panel container
         */
        updateCounts(panel) {
            const taskItems = panel.querySelectorAll(selectors_js.GAME.TASK_CARD);

            const counts = { battle: 0 };
            for (const dungeon of Object.values(this.dungeonConfig)) counts[dungeon.id] = 0;

            taskItems.forEach((taskItem) => {
                const isCombatTask = this.isTaskCombat(taskItem);

                if (isCombatTask) {
                    counts.battle++;

                    const dungeonType = this.getTaskDungeonType(taskItem);
                    if (dungeonType && counts.hasOwnProperty(dungeonType)) {
                        counts[dungeonType]++;
                    }
                }
            });

            this.filterIcons.forEach((icon, filterId) => {
                const count = counts[filterId] || 0;
                const countBadge = icon.querySelector('[data-count-badge]');
                if (countBadge) {
                    countBadge.textContent = `*${count}`;
                }
            });
        }

        /**
         * Check if a task item is a combat task
         * @param {HTMLElement} taskItem - Task item element
         * @returns {boolean} True if this is a combat task
         */
        isTaskCombat(taskItem) {
            // Check for monster icon class added by task-icons.js to all combat tasks
            const monsterIcon = taskItem.querySelector('.mwi-task-icon-monster');
            return monsterIcon !== null;
        }

        /**
         * Get the dungeon type for a combat task
         * @param {HTMLElement} taskItem - Task item element
         * @returns {string|null} Dungeon ID or null if not a dungeon task
         */
        getTaskDungeonType(taskItem) {
            const badges = taskItem.querySelectorAll('.mwi-task-icon-dungeon svg use');

            for (const badge of badges) {
                const href = badge.getAttribute('href') || badge.getAttributeNS('http://www.w3.org/1999/xlink', 'href');

                if (!href) continue;

                for (const dungeon of Object.values(this.dungeonConfig)) {
                    if (href.includes(dungeon.id)) {
                        return dungeon.id;
                    }
                }
            }

            return null;
        }

        /**
         * Set up observer to watch for task list changes
         * @param {HTMLElement} panel - Task panel container
         */
        observeTaskList(panel) {
            const taskList = panel.querySelector(selectors_js.GAME.TASK_LIST);
            if (!taskList) {
                console.warn('[TaskIconFilters] Could not find task list');
                return;
            }

            if (this.taskListObserver) {
                this.taskListObserver();
            }

            this.taskListObserver = domObserverHelpers_js.createMutationWatcher(
                taskList,
                () => {
                    this.updateCounts(panel);
                },
                {
                    childList: true,
                    subtree: true,
                }
            );
        }

        /**
         * Check if battle filter is enabled
         * @returns {boolean} True if battle icons should be shown
         */
        getBattleFilterEnabled() {
            return this.state.battle !== false;
        }

        /**
         * Check if a specific dungeon filter is enabled
         * @param {string} dungeonHrid - Dungeon action HRID
         * @returns {boolean} True if this dungeon's badges should be shown
         */
        getDungeonFilterEnabled(dungeonHrid) {
            const dungeon = this.dungeonConfig[dungeonHrid];
            if (!dungeon) return false;

            return this.state.dungeons[dungeon.id] === true;
        }

        /**
         * Check if a specific dungeon badge should be shown
         * @param {string} dungeonHrid - Dungeon action HRID
         * @returns {boolean} True if badge should be shown
         */
        shouldShowDungeonBadge(dungeonHrid) {
            // Must have both battle toggle enabled AND specific dungeon toggle enabled
            return this.getBattleFilterEnabled() && this.getDungeonFilterEnabled(dungeonHrid);
        }
    }

    const taskIconFilters = new TaskIconFilters();

    /**
     * Task Icons
     * Adds visual icon overlays to task cards
     */


    class TaskIcons {
        constructor() {
            this.initialized = false;
            this.observers = [];
            this.pendingIconPass = null;
            this.characterSwitchingHandler = null;

            // Cache for parsed game data
            this.itemsByHrid = null;
            this.actionsByHrid = null;
            this.monstersByHrid = null;
            this.timerRegistry = timerRegistry_js.createTimerRegistry();

            // Cache for localized "Defeat" labels (English + translated) so the
            // isCombatTask check works under non-English clients.
            this.defeatLabels = null;

            this.manifestUrls = {};

            this.cachedSpriteUrls = {
                actions: null,
                items: null,
                monsters: null,
                misc: null,
            };

            // Track if we've already attempted to load sprites
            this.spriteLoadAttempted = {
                actions: false,
                items: false,
                monsters: false,
                misc: false,
            };

            // Track if we're currently fetching a sprite to avoid duplicate requests
            this.spriteFetchInProgress = {
                monsters: false,
            };

            // Store fetched sprite SVG content
            this.fetchedSprites = {
                monsters: null,
            };

            this.spriteWarningShown = false;
        }

        /**
         * Initialize the task icons feature
         */
        initialize() {
            if (this.initialized) {
                return;
            }

            this.loadGameData();

            this.watchTaskCards();

            this.characterSwitchingHandler = () => {
                this.cleanup();
            };

            dataManager.on('character_switching', this.characterSwitchingHandler);

            this.filterChangeHandler = () => {
                this.refreshAllIcons();
            };
            document.addEventListener('mwi-task-icon-filter-changed', this.filterChangeHandler);

            this.initialized = true;
        }

        /**
         * Load game data from DataManager
         */
        loadGameData() {
            const gameData = dataManager.getInitClientData();
            if (!gameData) {
                return;
            }

            this.itemsByHrid = new Map();
            this.actionsByHrid = new Map();
            this.monstersByHrid = new Map();
            this.locationsByHrid = new Map();

            if (gameData.itemDetailMap) {
                Object.entries(gameData.itemDetailMap).forEach(([hrid, item]) => {
                    this.itemsByHrid.set(hrid, item);
                });
            }

            if (gameData.actionDetailMap) {
                Object.entries(gameData.actionDetailMap).forEach(([hrid, action]) => {
                    this.actionsByHrid.set(hrid, action);
                });
            }

            if (gameData.combatMonsterDetailMap) {
                Object.entries(gameData.combatMonsterDetailMap).forEach(([hrid, monster]) => {
                    this.monstersByHrid.set(hrid, monster);
                });
            }
        }

        /**
         * Watch for task cards in the DOM
         */
        watchTaskCards() {
            this.processAllTaskCards();

            // A single render adds the list and every card. Finish this mutation delivery
            // before scanning them once, still before the next paint.
            const scheduleIcons = () => {
                if (this.pendingIconPass) return;
                const run = () => {
                    if (this.pendingIconPass !== run) return;
                    this.pendingIconPass = null;
                    this.processAllTaskCards();
                };
                this.pendingIconPass = run;
                queueMicrotask(run);
            };
            this.observers.push(domObserver.onClass('TaskIcons-TaskList', 'TasksPanel_taskList', scheduleIcons));
            this.observers.push(domObserver.onClass('TaskIcons-Task', 'RandomTask_randomTask', scheduleIcons));

            // Fetch all sprite URLs from manifest, then inject monster sprite and re-process
            assetManifest.fetchManifest().then((urls) => {
                this.manifestUrls = urls;
                if (!this.cachedSpriteUrls.monsters) {
                    this.fetchAndInjectMonsterSprite(urls.monsters ? [urls.monsters] : []);
                }
                // Re-process now that all sprite URLs are available
                this.refreshAllIcons();
            });

            // Watch for task rerolls via WebSocket
            const questsHandler = (data) => {
                if (!data.endCharacterQuests) {
                    return;
                }

                // Wait for game to update DOM before updating icons
                const iconsTimeout = setTimeout(() => {
                    this.refreshAllIcons();
                }, 250);
                this.timerRegistry.registerTimeout(iconsTimeout);
            };

            webSocketHook.on('quests_updated', questsHandler);

            this.observers.push(() => {
                webSocketHook.off('quests_updated', questsHandler);
            });
        }

        /**
         * Check if combat sprites are loaded and show warning if not
         */
        checkAndShowSpriteWarning() {
            if (this.spriteWarningShown) {
                return;
            }

            const monsterSpriteUrl = this.cachedSpriteUrls.monsters;
            if (monsterSpriteUrl) {
                this.removeSpriteWarning();
                return;
            }

            // Check if there are any combat tasks that would need the sprites
            const taskCards = document.querySelectorAll(selectors_js.GAME.TASK_CARD);
            let hasCombatTasks = false;

            for (const taskCard of taskCards) {
                const taskInfo = this.parseTaskCard(taskCard);
                if (taskInfo && taskInfo.isCombatTask) {
                    hasCombatTasks = true;
                    break;
                }
            }

            if (hasCombatTasks) {
                this.showSpriteWarning();
            }
        }

        /**
         * Show warning notification in Tasks panel title
         */
        showSpriteWarning() {
            const titleElement = document.querySelector('h1.TasksPanel_title__6_y-9');
            if (!titleElement) {
                return;
            }

            if (document.getElementById('mwi-sprite-warning')) {
                return;
            }

            const warning = document.createElement('div');
            warning.id = 'mwi-sprite-warning';
            warning.style.cssText = `
            color: #ef4444;
            font-size: 0.75em;
            font-weight: 500;
            margin-top: 4px;
        `;
            warning.textContent = i18n.t('taskIcons.spriteWarning');
            warning.title = i18n.t('taskIcons.spriteWarningTooltip');

            titleElement.appendChild(warning);
            this.spriteWarningShown = true;
        }

        /**
         * Remove sprite warning notification
         */
        removeSpriteWarning() {
            const warning = document.getElementById('mwi-sprite-warning');
            if (warning) {
                warning.remove();
                this.spriteWarningShown = false;
            }
        }

        /**
         * Process all task cards in the DOM
         */
        processAllTaskCards() {
            const taskList = document.querySelector(selectors_js.GAME.TASK_LIST);
            if (!taskList) {
                return;
            }

            // Ensure game data is loaded
            if (!this.itemsByHrid || this.itemsByHrid.size === 0) {
                this.loadGameData();
                if (!this.itemsByHrid || this.itemsByHrid.size === 0) {
                    return;
                }
            }

            this.checkAndShowSpriteWarning();

            const taskCards = taskList.querySelectorAll(selectors_js.GAME.TASK_CARD);
            const pass = new Map();

            taskCards.forEach((card) => {
                const nameElement = card.querySelector(selectors_js.GAME.TASK_NAME);
                if (!nameElement) return;

                const taskName = this.getTaskNameText(nameElement);

                const processedTaskName = card.getAttribute('data-mwi-task-processed');

                if (processedTaskName !== taskName) {
                    this.removeIcons(card);

                    this.addIconsToTaskCard(card, pass);

                    // Mark the card processed only once it has an icon, so a pass that found nothing to draw
                    // (sprites or game data not ready yet) is retried instead of skipped for good
                    if (card.querySelector('.mwi-task-icon')) {
                        card.setAttribute('data-mwi-task-processed', taskName);
                    }
                }
            });
        }

        /**
         * Clear all processed markers to force icon refresh
         */
        clearAllProcessedMarkers() {
            const taskList = document.querySelector(selectors_js.GAME.TASK_LIST);
            if (!taskList) {
                return;
            }

            const taskCards = taskList.querySelectorAll(selectors_js.GAME.TASK_CARD);
            taskCards.forEach((card) => {
                card.removeAttribute('data-mwi-task-processed');
            });
        }

        /**
         * Refresh all icons (called when filters change)
         */
        refreshAllIcons() {
            this.clearAllProcessedMarkers();
            this.processAllTaskCards();
        }

        /**
         * Add icon overlays to a task card
         */
        addIconsToTaskCard(taskCard, pass) {
            const taskInfo = this.parseTaskCard(taskCard);
            if (!taskInfo) {
                return;
            }

            const quest = getQuestFromTaskCard(taskCard, pass);
            if (taskInfo.isCombatTask) {
                this.addMonsterIcon(taskCard, taskInfo, quest);
            } else {
                this.addActionIcon(taskCard, taskInfo, quest);
            }
        }

        /**
         * Build a set of localized "Defeat" labels (English + translated) for the
         * isCombatTask check. The game's i18next template may be "Defeat {{count}}"
         * or a translated equivalent; we strip the {{...}} placeholder so the
         * prefix matches the task card's "Defeat - MonsterName" prefix.
         * @returns {Set<string>}
         */
        _getDefeatLabels() {
            if (this.defeatLabels) return this.defeatLabels;
            const template = translateGameName('randomTask', 'defeat', 'Defeat');
            const placeholderIndex = template.indexOf('{{');
            const translated = (placeholderIndex === -1 ? template : template.slice(0, placeholderIndex))
                .replace(/[-\s]+$/, '')
                .trim();
            this.defeatLabels = new Set(['Defeat', translated || 'Defeat']);
            return this.defeatLabels;
        }

        /**
         * Read a task card's name without the zone index badge Toolasha appends to combat tasks. React reuses
         * the card when a task is rerolled, so the badge of a previous combat task can still be in the name
         * of a skilling task and would stop its action from being found.
         * @param {HTMLElement} nameElement - The card's name element
         * @returns {string} Trimmed task name text
         */
        getTaskNameText(nameElement) {
            const badge = nameElement.querySelector('span.script_taskMapIndex');
            const text = badge ? nameElement.textContent.replace(badge.textContent, '') : nameElement.textContent;
            return text.trim();
        }

        /**
         * Parse task card to extract task information
         */
        parseTaskCard(taskCard) {
            const nameElement = taskCard.querySelector(selectors_js.GAME.TASK_NAME);
            if (!nameElement) {
                return null;
            }

            const fullText = this.getTaskNameText(nameElement);

            // Format is "SkillType - TaskName" or "Defeat - MonsterName"
            const match = fullText.match(/^(.+?)\s*-\s*(.+)$/);
            if (!match) {
                return null;
            }

            const [, skillType, taskName] = match;

            const taskInfo = {
                skillType: skillType.trim(),
                taskName: taskName.trim(),
                fullText,
                isCombatTask: this._getDefeatLabels().has(skillType.trim()),
            };

            return taskInfo;
        }

        /**
         * Find action HRID by display name
         */
        findActionHrid(actionName, quest) {
            // Resolve via the card's own quest data first - locale-independent, unlike matching
            // the card's translated task text used as a fallback below.
            const questActionHrid = quest?.actionHrid;
            return questActionHrid || getActionHridFromName(actionName);
        }

        /**
         * Find monster HRID by display name
         */
        findMonsterHrid(monsterName, quest) {
            // Resolve via the card's own quest data first - locale-independent, unlike matching
            // the card's translated task text used as a fallback below.
            const questMonsterHrid = quest?.monsterHrid;
            if (questMonsterHrid) return questMonsterHrid;

            // Strip zone tier suffix (e.g., "Grizzly BearZ8" → "Grizzly Bear")
            // Format is: MonsterNameZ# where # is the zone index
            const cleanName = monsterName.replace(/Z\d+$/, '').trim();

            for (const [hrid, monster] of this.monstersByHrid) {
                if (monster.name === cleanName) {
                    return hrid;
                }
            }
            return null;
        }

        /**
         * Add action icon to task card
         */
        addActionIcon(taskCard, taskInfo, quest) {
            const actionHrid = this.findActionHrid(taskInfo.taskName, quest);
            if (!actionHrid) {
                return;
            }

            const action = this.actionsByHrid.get(actionHrid);
            if (!action) {
                return;
            }

            let iconName;
            let spriteType = 'item'; // Default to items_sprite

            // Check if action produces a specific item (use item sprite)
            if (action.outputItems && action.outputItems.length > 0) {
                const outputItem = action.outputItems[0];
                const itemHrid = outputItem.itemHrid || outputItem.hrid;
                const item = this.itemsByHrid.get(itemHrid);
                if (item) {
                    iconName = itemHrid.split('/').pop();
                }
            }

            // If still no icon, try to find corresponding item for gathering actions
            if (!iconName) {
                // Convert action HRID to item HRID (e.g., /actions/foraging/cow → /items/cow)
                iconName = actionHrid.split('/').pop();
                if (!this.itemsByHrid.get(`/items/${iconName}`)) spriteType = 'action';
            }

            this.addIconOverlay(taskCard, iconName, spriteType, '70%');
        }

        /**
         * Add monster icon to task card
         */
        async addMonsterIcon(taskCard, taskInfo, quest) {
            const monsterHrid = this.findMonsterHrid(taskInfo.taskName, quest);
            if (!monsterHrid) {
                return;
            }

            const dungeonHrids = config.getSetting('taskIconsDungeons') ? this.getDungeonHrids(monsterHrid) : [];
            const totalIcons = 1 + dungeonHrids.length;
            let iconWidth;
            if (totalIcons <= 2) {
                iconWidth = 30;
            } else if (totalIcons <= 4) {
                iconWidth = 25;
            } else {
                iconWidth = 20;
            }

            // Position monster on the right (ends at 100%)
            const monsterPosition = 100 - iconWidth;
            const iconName = monsterHrid.split('/').pop();
            await this.addIconOverlay(taskCard, iconName, 'monster', `${monsterPosition}%`, `${iconWidth}%`);

            if (config.isFeatureEnabled('taskIconsDungeons') && dungeonHrids.length) {
                await this.addDungeonIcons(taskCard, monsterHrid, iconWidth, dungeonHrids);
            }
        }

        /**
         * @param {string} monsterHrid - Monster HRID
         * @returns {string[]} Matching dungeons in game order
         */
        getDungeonHrids(monsterHrid) {
            const dungeonHrids = [];

            for (const [actionHrid, action] of this.actionsByHrid) {
                if (!action.combatZoneInfo?.isDungeon) continue;

                const dungeonInfo = action.combatZoneInfo.dungeonInfo;
                if (!dungeonInfo) continue;

                let monsterFound = false;

                // Check random spawns (regular waves)
                if (dungeonInfo.randomSpawnInfoMap) {
                    for (const waveSpawns of Object.values(dungeonInfo.randomSpawnInfoMap)) {
                        if (waveSpawns.spawns) {
                            for (const spawn of waveSpawns.spawns) {
                                if (spawn.combatMonsterHrid === monsterHrid) {
                                    monsterFound = true;
                                    break;
                                }
                            }
                        }
                        if (monsterFound) break;
                    }
                }

                // Check fixed spawns (boss waves)
                if (!monsterFound && dungeonInfo.fixedSpawnsMap) {
                    for (const waveSpawns of Object.values(dungeonInfo.fixedSpawnsMap)) {
                        for (const spawn of waveSpawns) {
                            if (spawn.combatMonsterHrid === monsterHrid) {
                                monsterFound = true;
                                break;
                            }
                        }
                        if (monsterFound) break;
                    }
                }

                if (monsterFound) {
                    dungeonHrids.push(actionHrid);
                }
            }
            return dungeonHrids;
        }

        /**
         * Count dungeons containing a monster, including filtered badges.
         * @param {string} monsterHrid - Monster HRID
         * @returns {number} Matching dungeon count
         */
        countDungeonsForMonster(monsterHrid) {
            return this.getDungeonHrids(monsterHrid).length;
        }

        /**
         * Add dungeon icons for a monster
         * @param {HTMLElement} taskCard - Task card element
         * @param {string} monsterHrid - Monster HRID
         * @param {number} iconWidth - Width percentage for each icon
         * @param {string[]} [dungeonHrids] - Dungeons already resolved for this card
         */
        async addDungeonIcons(taskCard, monsterHrid, iconWidth, dungeonHrids = null) {
            if (!this.monstersByHrid.get(monsterHrid)) return;
            // Position dungeons right-to-left, starting from left of monster
            const monsterPosition = 100 - iconWidth;
            let position = monsterPosition - iconWidth; // Start one icon to the left of monster

            for (const dungeonHrid of dungeonHrids ?? this.getDungeonHrids(monsterHrid)) {
                // Check if this dungeon should be shown based on filter settings
                if (!taskIconFilters.shouldShowDungeonBadge(dungeonHrid)) {
                    continue;
                }

                const iconName = dungeonHrid.split('/').pop();
                await this.addIconOverlay(taskCard, iconName, 'dungeon', `${position}%`, `${iconWidth}%`);
                position -= iconWidth; // Move left for next dungeon
            }
        }

        /**
         * Get the current items sprite URL from the manifest
         * @returns {string|null} Items sprite URL or null if manifest not yet loaded
         */
        getItemsSpriteUrl() {
            return this.manifestUrls.items || null;
        }

        /**
         * Get the current combat monsters sprite URL
         * @returns {string|null} Monsters sprite URL or null if not yet injected
         */
        getMonstersSpriteUrl() {
            return this.cachedSpriteUrls.monsters || this.manifestUrls.monsters || null;
        }

        /**
         * Fetch combat_monsters_sprite and inject it into the page
         * @param {Array<string>} [manifestUrls] - Candidate sprite URLs
         * @returns {Promise<string|null>} Sprite URL if successful
         */
        async fetchAndInjectMonsterSprite(manifestUrls = []) {
            if (this.spriteFetchInProgress.monsters) {
                return null; // Already fetching, avoid duplicate requests
            }

            this.spriteFetchInProgress.monsters = true;

            // Use manifest URLs first, then plain fallbacks without hardcoded hashes
            const fallbackUrls = [
                ...manifestUrls,
                '/static/media/combat_monsters_sprite.svg',
                'combat_monsters_sprite.svg',
            ];

            try {
                for (const url of fallbackUrls) {
                    try {
                        const response = await fetch(url);

                        if (!response.ok) {
                            continue;
                        }

                        const svgText = await response.text();

                        // Parse the SVG and inject it into the page
                        const parser = new DOMParser();
                        const svgDoc = parser.parseFromString(svgText, 'image/svg+xml');

                        const parserError = svgDoc.querySelector('parsererror');
                        if (parserError) {
                            continue;
                        }

                        const svgElement = svgDoc.querySelector('svg');

                        // Try documentElement as fallback
                        const rootElement = svgDoc.documentElement;

                        // Use either querySelector result or documentElement (if it's an SVG)
                        const finalElement =
                            svgElement || (rootElement?.tagName?.toLowerCase() === 'svg' ? rootElement : null);

                        if (finalElement) {
                            // Hide the SVG (we only need it for symbol definitions)
                            finalElement.style.display = 'none';
                            finalElement.setAttribute('id', 'mwi-injected-monsters-sprite');

                            document.body.appendChild(finalElement);

                            // Cache URL and refresh task icons now that sprite is available
                            this.fetchedSprites.monsters = url;
                            this.cachedSpriteUrls.monsters = url;
                            this.removeSpriteWarning();
                            this.refreshAllIcons();
                            return url;
                        }
                    } catch {
                        // Try next URL
                        continue;
                    }
                }

                return null;
            } finally {
                this.spriteFetchInProgress.monsters = false;
            }
        }

        /**
         * Get the current actions sprite URL from the manifest (for dungeon icons)
         * @returns {string|null} Actions sprite URL or null if manifest not yet loaded
         */
        getActionsSpriteUrl() {
            return this.manifestUrls.actions || null;
        }

        /**
         * Get the current misc sprite URL from the manifest
         * @returns {string|null} Misc sprite URL or null if manifest not yet loaded
         */
        getMiscSpriteUrl() {
            return this.manifestUrls.misc || null;
        }

        /**
         * Add icon overlay to task card
         * @param {HTMLElement} taskCard - Task card element
         * @param {string} iconName - Icon name in sprite (symbol ID)
         * @param {string} type - Icon type (action/monster/dungeon)
         * @param {string} leftPosition - Left position percentage
         * @param {string} widthPercent - Width percentage (default: '30%')
         */
        async addIconOverlay(taskCard, iconName, type, leftPosition = '50%', widthPercent = '30%') {
            const iconDiv = document.createElement('div');
            iconDiv.className = `mwi-task-icon mwi-task-icon-${type}`;
            iconDiv.style.position = 'absolute';
            iconDiv.style.left = leftPosition;
            iconDiv.style.top = '50%';
            iconDiv.style.transform = 'translateY(-50%)';
            iconDiv.style.width = widthPercent;
            iconDiv.style.height = '150px';
            iconDiv.style.overflow = 'hidden';
            iconDiv.style.opacity = '0.3';
            iconDiv.style.pointerEvents = 'none';
            iconDiv.style.zIndex = '0';

            let spriteUrl;
            if (type === 'monster') {
                spriteUrl = this.getMonstersSpriteUrl();
            } else if (type === 'dungeon' || type === 'action') {
                // Dungeon icons and action icons (trees, etc.) are in actions_sprite
                spriteUrl = this.getActionsSpriteUrl();
            } else {
                // Item icons are in items_sprite (default)
                spriteUrl = this.getItemsSpriteUrl();
            }

            if (!spriteUrl) {
                return;
            }

            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('width', '100%');
            svg.setAttribute('height', '100%');
            svg.setAttribute('viewBox', '0 0 100 100');
            svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

            const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            // Set both href and xlink:href for browser compatibility
            const spriteReference = `${spriteUrl}#${iconName}`;
            use.setAttribute('href', spriteReference);
            use.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', spriteReference);
            use.setAttribute('width', '100');
            use.setAttribute('height', '100');
            svg.appendChild(use);

            iconDiv.appendChild(svg);

            taskCard.style.position = 'relative';

            const taskContent = taskCard.querySelector(selectors_js.GAME.TASK_CONTENT);
            if (taskContent) {
                taskContent.style.zIndex = '1';
                taskContent.style.position = 'relative';
            }

            taskCard.appendChild(iconDiv);
        }

        /**
         * Remove icons from task card
         */
        removeIcons(taskCard) {
            const existingIcons = taskCard.querySelectorAll('.mwi-task-icon');
            existingIcons.forEach((icon) => icon.remove());
        }

        /**
         * Cleanup
         */
        cleanup() {
            if (this.characterSwitchingHandler) {
                dataManager.off('character_switching', this.characterSwitchingHandler);
                this.characterSwitchingHandler = null;
            }

            if (this.filterChangeHandler) {
                document.removeEventListener('mwi-task-icon-filter-changed', this.filterChangeHandler);
                this.filterChangeHandler = null;
            }

            this.observers.forEach((unregister) => unregister());
            this.observers = [];
            this.pendingIconPass = null;

            this.removeSpriteWarning();

            document.querySelectorAll('.mwi-task-icon').forEach((icon) => icon.remove());
            document.querySelectorAll('[data-mwi-task-processed]').forEach((card) => {
                card.removeAttribute('data-mwi-task-processed');
            });

            this.itemsByHrid = null;
            this.actionsByHrid = null;
            this.monstersByHrid = null;

            this.timerRegistry.clearAll();

            this.initialized = false;
        }

        disable() {
            this.cleanup();
        }
    }

    const taskIcons = new TaskIcons();

    /**
     * Process the current board in one synchronous pass over the quest fibers.
     * @param {{_processTaskCard: Function}} feature - Card processor
     */
    function processTaskCards(feature) {
        const cards = document.querySelectorAll('[class*="RandomTask_randomTask"]');
        const pass = new Map();
        for (const card of cards) {
            feature._processTaskCard(card, pass);
        }
    }

    /**
     * A board mount adds many cards in one mutation delivery. Give each burst its own
     * 150 ms settling time and one synchronous pass. Never reuse fibers on a later event.
     */
    function watchTaskCards(name, feature) {
        let batch;
        let questPending = false;
        const timers = new Set();
        const unregister = domObserver.onClass(name, 'RandomTask_randomTask', (card) => {
            if (!batch) {
                const cards = new Set();
                batch = cards;
                queueMicrotask(() => {
                    batch = null;
                });
                const timer = setTimeout(() => {
                    timers.delete(timer);
                    const pass = new Map();
                    for (const node of cards) if (node.isConnected) feature._processTaskCard(node, pass);
                }, 150);
                timers.add(timer);
            }
            batch.add(card);
        });
        const onQuest = () => {
            // Only combine events from this turn. A later quest change must not postpone
            // protection on the previous one, or use its timer before the new UI settles.
            if (questPending) return;
            questPending = true;
            queueMicrotask(() => {
                questPending = false;
            });
            const timer = setTimeout(() => {
                timers.delete(timer);
                feature._processAllCards();
            }, 300);
            timers.add(timer);
        };
        webSocketHook.on('quests_updated', onQuest);
        return () => {
            unregister();
            webSocketHook.off('quests_updated', onQuest);
            for (const timer of timers) clearTimeout(timer);
            timers.clear();
        };
    }

    /**
     * Reroll controls accept more anchors than the profit display. Preserve the game's
     * first depth-first match and anchor precedence for protection. Walk only as far
     * as the requested element, remembering earlier elements for the rest of this pass.
     */
    function getRerollQuest(card, pass = new Map()) {
        const container = document.getElementById('root')?._reactRootContainer;
        const root = container?.current || container?._internalRoot?.current;
        if (!root) return null;

        if (!pass.has(root)) pass.set(root, { stack: [root], visited: new Set(), hosts: new Map() });
        const { stack, visited, hosts } = pass.get(root);
        const anchors = [
            card.querySelector('button.Button_success__6d6kU'),
            card.querySelector('button'),
            card.querySelector('[class*="RandomTask_name"]'),
            card,
        ];
        for (const target of anchors) {
            if (!target) continue;
            while (!hosts.has(target) && stack.length) {
                const fiber = stack.pop();
                if (visited.has(fiber)) continue;
                visited.add(fiber);
                const node = fiber.stateNode;
                if (node?.nodeType === 1 && !hosts.has(node)) hosts.set(node, fiber);
                if (fiber.sibling) stack.push(fiber.sibling);
                if (fiber.child) stack.push(fiber.child);
            }
            for (let parent = hosts.get(target)?.return; parent; parent = parent.return) {
                if (parent.memoizedProps?.characterQuest) return parent.memoizedProps.characterQuest;
            }
        }
        return null;
    }

    /**
     * Get a character-scoped storage key for the given prefix.
     * @param {string} prefix
     * @returns {string}
     */
    function getCharacterScopedKey(prefix) {
        const charId = dataManager.getCurrentCharacterId() || 'default';
        return `${prefix}_${charId}`;
    }

    /**
     * Add a task configuration control to its header.
     * @param {HTMLElement} panel - Task slot count
     * @param {string} className - Feature-specific control class
     * @param {string} title - Localized tooltip
     * @param {Function} onClick - Open the feature popup
     * @returns {HTMLElement|null} Newly appended control, if any
     */
    function addTaskConfigButton(panel, className, title, onClick) {
        const parent = panel.parentElement;
        if (!parent || parent.querySelector('.' + className)) return null;
        const btn = document.createElement('span');
        btn.className = className;
        btn.title = title;
        btn.style.cssText = 'cursor:pointer; font-size:16px; margin-left:6px; opacity:0.7; transition:opacity 0.1s;';
        btn.addEventListener('mouseover', () => {
            btn.style.opacity = '1';
        });
        btn.addEventListener('mouseout', () => {
            btn.style.opacity = '0.7';
        });
        btn.addEventListener('click', onClick);
        parent.appendChild(btn);
        return btn;
    }

    /**
     * Pair the popup and backdrop so every close route releases both.
     * @param {HTMLElement} popup - Task configuration popup
     * @param {string} closeSelector - Close button selector inside the popup
     * @param {Function} [onClose] - Release pending popup work
     * @returns {Function} Close the popup
     */
    function attachTaskBackdrop(popup, closeSelector, onClose) {
        const backdrop = document.createElement('div');
        backdrop.style.cssText = 'position:fixed; top:0; left:0; right:0; bottom:0; z-index:99998;';
        const close = () => {
            onClose?.();
            popup.remove();
            backdrop.remove();
        };
        backdrop.addEventListener('click', close);
        popup.querySelector(closeSelector).addEventListener('click', close);
        document.body.appendChild(backdrop);
        return close;
    }

    /**
     * Task Card Visual State
     * Shared repaint for the reroll-related border/badge on a task card. Task Reroll Protection,
     * Task Auto-Reroll Reminder, and Task Token Threshold each write their own signal to a dataset
     * flag on the card and then call repaintTaskCard — so whichever of the three DOM-mutation hooks
     * fires last still produces the correct, order-independent result: a reroll-worthy signal
     * (manual auto-reroll list match, or token threshold qualifying) always wins the red
     * border/badge, even over manual protection's green border.
     */


    // React can reuse a red card for a different quest before the deferred repaint.
    // At click time validate the active signal against the live quest or token reward.
    const autoRules = new WeakMap();
    const tokenRules = new WeakMap();

    function setAutoRerollRule(card, feature) {
        autoRules.set(card, feature);
    }

    function setTokenRule(card, feature) {
        tokenRules.set(card, feature);
    }

    function isRerollRecommended(card, quest) {
        if (card.dataset.mwiAutoReroll === '1' && (autoRules.get(card)?._isQuestFlagged(quest) ?? true)) return true;
        return card.dataset.mwiTokenFlag === '1' && (tokenRules.get(card)?.qualifiesNow(card) ?? true);
    }

    const OUTLINE_RED = '2px solid rgba(239, 68, 68, 0.7)';
    const SHADOW_RED = '0 0 8px 2px rgba(239, 68, 68, 0.3)';
    const OUTLINE_GREEN = '2px solid rgba(76, 175, 80, 0.7)';
    const SHADOW_GREEN = '0 0 8px 2px rgba(76, 175, 80, 0.3)';
    const OUTLINE_ORANGE = '2px solid rgba(251, 146, 60, 0.7)';
    const SHADOW_ORANGE = '0 0 8px 2px rgba(251, 146, 60, 0.3)';

    /**
     * Recompute and apply a task card's border/badge from its current dataset signal flags.
     * @param {HTMLElement} taskCard
     */
    function repaintTaskCard(taskCard) {
        const isAutoReroll = taskCard.dataset.mwiAutoReroll === '1';
        const isTokenFlagged = taskCard.dataset.mwiTokenFlag === '1';
        const isProtected = taskCard.dataset.mwiProtected === '1';
        const isAtCap = taskCard.dataset.mwiAtCap === '1';

        if (!isAutoReroll) _clearBadge(taskCard, 'mwi-autoreroll-badge');
        if (isAutoReroll || !isTokenFlagged) _clearBadge(taskCard, 'mwi-token-badge');

        if (isAutoReroll || isTokenFlagged) {
            _setOutline(taskCard, OUTLINE_RED, SHADOW_RED);
            if (isAutoReroll) {
                _showBadge(taskCard, 'mwi-autoreroll-badge', i18n.t('taskCardVisualState.rerollBadgeText'));
            } else {
                _showBadge(
                    taskCard,
                    'mwi-token-badge',
                    taskCard.dataset.mwiTokenFlagText || i18n.t('taskTokenThreshold.lowTokensFlag')
                );
            }
            return;
        }

        if (isProtected) {
            _setOutline(taskCard, OUTLINE_GREEN, SHADOW_GREEN);
            return;
        }

        if (isAtCap) {
            _setOutline(taskCard, OUTLINE_ORANGE, SHADOW_ORANGE);
            return;
        }

        taskCard.style.removeProperty('outline');
        taskCard.style.removeProperty('outline-offset');
        taskCard.style.removeProperty('box-shadow');
    }

    function _setOutline(taskCard, outline, boxShadow) {
        taskCard.style.setProperty('outline', outline, 'important');
        taskCard.style.setProperty('outline-offset', '-2px');
        taskCard.style.setProperty('box-shadow', boxShadow, 'important');
    }

    function _showBadge(taskCard, className, text) {
        let badge = taskCard.querySelector(`.${className}`);
        if (!badge) {
            badge = document.createElement('div');
            badge.className = className;
            badge.style.cssText = `
            position: absolute;
            top: 4px;
            right: 4px;
            font-size: 10px;
            font-weight: 700;
            color: #fff;
            background: rgba(239, 68, 68, 0.85);
            padding: 2px 6px;
            border-radius: 3px;
            z-index: 10;
            pointer-events: none;
        `;

            const currentPos = getComputedStyle(taskCard).position;
            if (currentPos === 'static') {
                taskCard.style.position = 'relative';
            }

            taskCard.appendChild(badge);
        }
        if (badge.textContent !== text) badge.textContent = text;
    }

    function _clearBadge(taskCard, className) {
        const badge = taskCard.querySelector(`.${className}`);
        if (badge) badge.remove();
    }

    /**
     * Task Skill Groups
     *
     * Shared skill-type classification for bulk "select all <Skill>" toggles in
     * Task Reroll Protection and Task Auto-Reroll. Deliberately excludes Combat —
     * combat already has its own per-zone bulk toggle in both popups.
     */


    // Same 10 non-combat skill types as task-sorter.js's TASK_ORDER, keyed by the
    // action_type HRID so classification doesn't depend on parsing display text.
    // Resolved via t() at module load — safe because MWI's own language selection
    // (which Toolasha mirrors) only changes on a full page reload, so the locale
    // active at load time is the locale active for the lifetime of this module.
    const TASK_SKILL_TYPES = {
        '/action_types/milking': i18n.t('labSim.skillMilking'),
        '/action_types/foraging': i18n.t('labSim.skillForaging'),
        '/action_types/woodcutting': i18n.t('labSim.skillWoodcutting'),
        '/action_types/cheesesmithing': i18n.t('labSim.skillCheesesmithing'),
        '/action_types/crafting': i18n.t('labSim.skillCrafting'),
        '/action_types/tailoring': i18n.t('labSim.skillTailoring'),
        '/action_types/cooking': i18n.t('labSim.skillCooking'),
        '/action_types/brewing': i18n.t('labSim.skillBrewing'),
        '/action_types/alchemy': i18n.t('labSim.skillAlchemy'),
        '/action_types/enhancing': i18n.t('labSim.skillEnhancing'),
    };

    // Display label for a task item's type slug (last segment of its action_type HRID,
    // or 'combat'/'other' for monsters/unclassified actions respectively). Shared by
    // Task Auto-Reroll and Task Reroll Protection's popup list rendering, which both
    // derive this same slug from `action.type?.split('/').pop() || 'other'`.
    const TASK_TYPE_LABELS = {
        combat: i18n.t('guildCreditValue.buffLabelCombat'),
        other: i18n.t('taskSkillGroups.otherTypeLabel'),
    };

    /**
     * Resolve a task item's type slug (e.g. 'combat', 'milking', 'other') to its display label.
     * @param {string} type
     * @returns {string}
     */
    function getTaskTypeLabel(type) {
        return (
            TASK_SKILL_TYPES[`/action_types/${type}`] ||
            TASK_TYPE_LABELS[type] ||
            type.charAt(0).toUpperCase() + type.slice(1)
        );
    }

    /**
     * Resolve a task's action HRID to its skill type HRID, or null if it isn't
     * one of the bulk-selectable skills (e.g. combat, or an unrecognized type).
     * @param {string} actionHrid
     * @param {Object} gameData - dataManager.getInitClientData() result
     * @returns {string|null} Skill type key (e.g. '/action_types/brewing') or null
     */
    function getActionSkillType(actionHrid, gameData) {
        const action = gameData?.actionDetailMap?.[actionHrid];
        const type = action?.type;
        return type && TASK_SKILL_TYPES[type] !== undefined ? type : null;
    }

    /**
     * Count how many actions currently exist for each bulk-selectable skill type.
     * @param {Object} gameData - dataManager.getInitClientData() result
     * @returns {Record<string, number>} Skill type key -> action count
     */
    function countActionsBySkillType(gameData) {
        const counts = {};
        for (const skillType of Object.keys(TASK_SKILL_TYPES)) {
            counts[skillType] = 0;
        }
        for (const action of Object.values(gameData?.actionDetailMap || {})) {
            if (action.type && TASK_SKILL_TYPES[action.type] !== undefined) {
                counts[action.type]++;
            }
        }
        return counts;
    }

    /**
     * List selectable reroll targets with each multi-monster zone's full membership.
     * @param {Object} gameData - Current client data
     * @returns {{items: Object[], zoneMonsters: Object<string,string[]>}} Localized choices in display order
     */
    function getRerollTargets(gameData) {
        const items = [];
        const zoneMonsters = {};

        for (const [hrid, action] of Object.entries(gameData.actionDetailMap || {})) {
            if (action.type === '/action_types/combat') {
                const monsterHrids = new Set();
                const fightInfo = action.combatZoneInfo?.fightInfo;
                if (fightInfo) {
                    for (const spawn of fightInfo.randomSpawnInfo?.spawns || []) {
                        if (spawn.combatMonsterHrid) monsterHrids.add(spawn.combatMonsterHrid);
                    }
                    for (const spawn of fightInfo.bossSpawns || []) {
                        if (spawn.combatMonsterHrid) monsterHrids.add(spawn.combatMonsterHrid);
                    }
                }
                const dungeonInfo = action.combatZoneInfo?.dungeonInfo;
                if (dungeonInfo) {
                    for (const wave of Object.values(dungeonInfo.fixedSpawnsMap || {})) {
                        for (const spawn of wave) {
                            if (spawn.combatMonsterHrid) monsterHrids.add(spawn.combatMonsterHrid);
                        }
                    }
                    for (const spawnInfo of Object.values(dungeonInfo.randomSpawnInfoMap || {})) {
                        for (const spawn of spawnInfo.spawns || []) {
                            if (spawn.combatMonsterHrid) monsterHrids.add(spawn.combatMonsterHrid);
                        }
                    }
                }
                if (monsterHrids.size > 1) {
                    zoneMonsters[hrid] = [...monsterHrids];
                    items.push({ hrid, name: getActionName(hrid, action.name), type: 'zone', isZone: true });
                }
                continue;
            }
            items.push({
                hrid,
                name: getActionName(hrid, action.name),
                type: action.type?.split('/').pop() || 'other',
            });
        }

        for (const [hrid, monster] of Object.entries(gameData.combatMonsterDetailMap || {})) {
            items.push({ hrid, name: getMonsterName(hrid, monster.name), type: 'combat' });
        }

        items.sort((a, b) => a.name.localeCompare(b.name));
        return { items, zoneMonsters };
    }

    /**
     * Task Reroll Protection
     * Prevents accidental rerolling of desirable tasks by highlighting protected tasks
     * and requiring a confirmation click before rerolling.
     *
     * Users configure which action/monster HRIDs to protect. When a task matches,
     * reroll choices are locked for three seconds before a confirmation click is allowed.
     */


    const STORAGE_KEY_PREFIX$2 = 'taskProtectedHrids';
    const SKILL_STORAGE_KEY_PREFIX$1 = 'taskProtectedSkillTypes';
    const CAP_ENABLED_KEY = 'taskCapProtection';
    const CAP_COIN_KEY = 'taskCapCoinThreshold';
    const CAP_COWBELL_KEY = 'taskCapCowbellThreshold';
    // storage.get's own defaultValue param defaults to null, so passing `undefined` to mean
    // "no value" would be swallowed by its own default substitution before we could inspect it.
    const NO_SCOPED_VALUE = Symbol('no-scoped-cap-protection-value');

    class TaskRerollProtection {
        constructor() {
            this.isInitialized = false;
            this.protectedHrids = new Set();
            this.protectedSkillTypes = new Set();
            this.capProtectionEnabled = false;
            this.coinThreshold = 320000;
            this.cowbellThreshold = 32;
            this.unregisterHandlers = [];
            this.confirmTimers = new WeakMap(); // taskCard → timeout ID
        }

        /**
         * Load cap protection settings for the current character. On a character's first load
         * since per-character scoping was introduced, no scoped key exists yet — migrate the
         * one-time legacy global value instead of silently resetting to defaults, then persist
         * it under the scoped key so this only runs once per character.
         * @private
         */
        async _loadCapProtection(owner = this.owner) {
            const characterId = dataManager.getCurrentCharacterId();
            const current = () => this.owner === owner && characterId === dataManager.getCurrentCharacterId();
            const scopedEnabled = await storage.get(getCharacterScopedKey(CAP_ENABLED_KEY), 'settings', NO_SCOPED_VALUE);
            if (!current()) return;
            const migrate = scopedEnabled === NO_SCOPED_VALUE;
            const [enabled, coin, cowbell] = await Promise.all([
                migrate ? storage.get(CAP_ENABLED_KEY, 'settings', false) : scopedEnabled,
                storage.get(migrate ? CAP_COIN_KEY : getCharacterScopedKey(CAP_COIN_KEY), 'settings', 320000),
                storage.get(migrate ? CAP_COWBELL_KEY : getCharacterScopedKey(CAP_COWBELL_KEY), 'settings', 32),
            ]);
            if (!current()) return;
            this.capProtectionEnabled = enabled;
            this.coinThreshold = coin;
            this.cowbellThreshold = cowbell;
            if (migrate) await this._saveCapProtection(true);
        }

        async initialize() {
            if (this.isInitialized) return;
            if (!config.getSetting('taskRerollProtection')) return;

            this.isInitialized = true;
            const owner = { characterId: dataManager.getCurrentCharacterId() };
            this.owner = owner;
            const [saved, savedSkills] = await Promise.all([
                storage.getJSON(getCharacterScopedKey(STORAGE_KEY_PREFIX$2), 'settings', []),
                storage.getJSON(getCharacterScopedKey(SKILL_STORAGE_KEY_PREFIX$1), 'settings', []),
                this._loadCapProtection(owner),
            ]);
            if (this.owner !== owner || owner.characterId !== dataManager.getCurrentCharacterId()) return;
            this.protectedHrids = new Set(saved);
            this.protectedSkillTypes = new Set(savedSkills);

            this.unregisterHandlers.push(watchTaskCards('TaskRerollProtection', this));

            const unregisterPanel = domObserver.onClass(
                'TaskRerollProtection-Panel',
                'TasksPanel_taskSlotCount',
                (panel) => {
                    this._injectConfigButton(panel);
                }
            );
            this.unregisterHandlers.push(unregisterPanel);

            this._processAllCards();
        }

        /**
         * Process all visible task cards.
         * @private
         */
        _processAllCards() {
            processTaskCards(this);
        }

        /**
         * Inject a shield config button into the task panel header.
         * @param {HTMLElement} panel - The TasksPanel_taskSlotCount element
         * @private
         */
        _injectConfigButton(panel) {
            const btn = addTaskConfigButton(
                panel,
                'mwi-task-protection-btn',
                i18n.t('taskRerollProtection.configureTooltip'),
                () => this.openConfigPopup()
            );
            if (btn) btn.textContent = '🛡️';
        }

        /**
         * Returns true if the given quest is protected — either its exact HRID was individually
         * added, or its action's skill type has a "select all <Skill>" rule active. The skill check
         * is resolved live against current game data every call, so an action added to a skill by a
         * future game update is automatically covered without needing to revisit the popup.
         * @param {Object|null} quest
         * @returns {boolean}
         * @private
         */
        _isQuestProtected(quest) {
            const hrid = quest?.actionHrid || quest?.monsterHrid || '';
            if (hrid && this.protectedHrids.has(hrid)) return true;
            if (!quest?.actionHrid || this.protectedSkillTypes.size === 0) return false;
            const skillType = getActionSkillType(quest.actionHrid, dataManager.getInitClientData());
            return skillType !== null && this.protectedSkillTypes.has(skillType);
        }

        /**
         * Update protection status and ensure the document click handler is active.
         * @param {HTMLElement} taskCard
         * @private
         */
        _processTaskCard(taskCard, pass) {
            const quest = this._getQuestFromCard(taskCard, pass);
            const isProtected = this._isQuestProtected(quest);

            const isAtCap = this.capProtectionEnabled && this._questIsAtCap(quest);

            // Write this feature's own signal; repaintTaskCard resolves the final border/badge
            // considering Task Auto-Reroll and Task Token Threshold too, so a reroll-worthy signal
            // from either of those always wins the red border/badge over this green/orange one,
            // regardless of which feature's DOM hook happens to fire last.
            taskCard.dataset.mwiProtected =
                isProtected && !config.getSetting('taskRerollProtection_hideHighlight') ? '1' : '';
            taskCard.dataset.mwiAtCap = isAtCap ? '1' : '';
            repaintTaskCard(taskCard);

            this._wireRerollInterception();
        }

        /**
         * Returns true if the quest's reroll cost meets or exceeds the configured threshold.
         * Coin progression: 10K → 20K → 40K → 80K → 160K → 320K (hard cap)
         * Cowbell progression: 1 → 2 → 4 → 8 → 16 → 32 (hard cap)
         * @param {Object|null} quest
         * @returns {boolean}
         * @private
         */
        _questIsAtCap(quest) {
            if (!quest) return false;
            const coinCost = Math.min(10000 * Math.pow(2, quest.coinRerollCount), 320000);
            const cowbellCost = Math.min(Math.pow(2, quest.cowbellRerollCount), 32);
            return coinCost >= this.coinThreshold || cowbellCost >= this.cowbellThreshold;
        }

        /**
         * Extract quest data from a task card via React fiber traversal.
         * Tries multiple anchor elements to find the quest in the fiber tree.
         * @param {HTMLElement} taskCard
         * @returns {Object|null} Quest object with actionHrid/monsterHrid
         * @private
         */
        _getQuestFromCard(taskCard, pass) {
            return getRerollQuest(taskCard, pass);
        }

        /**
         * Capture reroll choices before React delegates the click at the root.
         * @private
         */
        _wireRerollInterception() {
            if (this._documentInterceptorAttached) return;
            this._documentInterceptorAttached = true;
            const onClick = (e) => {
                if (!config.getSetting('taskRerollProtection')) return;

                const btn = e.target.closest('button');
                if (!btn) return;

                if (btn.classList.contains('Button_success__6d6kU')) return;
                if (btn.classList.contains('Button_buy__3s24l')) return;

                // Only intercept actual reroll actions (Pay / Free Reroll), not the initial "Reroll" expand button.
                // The game renders all three reroll choices (pay cowbells, pay coins, MooPass free reroll)
                // inside RandomTask_rerollOptionsContainer — use that locale-independent container first;
                // keep the English text checks as fallback (and for simpler DOM in tests).
                const btnText = btn.textContent?.trim() || '';
                const isRerollOption = !!btn.closest('[class*="RandomTask_rerollOptionsContainer"]');
                const isPayButton = btnText.startsWith('Pay');
                const isFreeReroll = btnText.toLowerCase().includes('free');
                if (!isRerollOption && !isPayButton && !isFreeReroll) return;

                const card = btn.closest('[class*="RandomTask_randomTask"]');
                if (!card) return;

                // Check if this task is protected — but a reroll-worthy signal (manual
                // auto-reroll list match, or token threshold qualifying) already overrides
                // the visual protection border, so it must also bypass the click lockdown;
                // otherwise a task shown in red would still block the very reroll it's
                // recommending. The cost-based cap lockdown below is unaffected.
                const quest = this._getQuestFromCard(card);
                const isRerollWorthy = isRerollRecommended(card, quest);
                const isPerTaskProtected = this._isQuestProtected(quest) && !isRerollWorthy;

                const isCapProtected = this.capProtectionEnabled && this._isRerollAtCap(btnText);

                if (!isPerTaskProtected && !isCapProtected) return;

                const warningMsg = isPerTaskProtected
                    ? i18n.t('taskRerollProtection.protectedTaskWarning')
                    : i18n.t('taskRerollProtection.rerollAtCapWarning');

                // Phase 2: confirmation window is open — allow the reroll through
                if (card.dataset.mwiRerollConfirmed === '1') {
                    card.dataset.mwiRerollConfirmed = '';
                    this._clearWarning(card);
                    return;
                }

                // Always block during any protection state (lockdown or waiting for confirm)
                e.preventDefault();
                e.stopImmediatePropagation();

                // Phase 1: lockdown active — absorb click silently
                if (card.dataset.mwiRerollLocked === '1') return;

                // Initial click — start 3s lockdown
                card.dataset.mwiRerollLocked = '1';
                this._showWarning(card, warningMsg);

                const existingTimer = this.confirmTimers.get(card);
                if (existingTimer) clearTimeout(existingTimer);

                // After 3s lockdown → open confirmation window
                const lockdownTimer = setTimeout(() => {
                    card.dataset.mwiRerollLocked = '';
                    card.dataset.mwiRerollConfirmed = '1';
                    this._showWarning(card, i18n.t('taskRerollProtection.confirmRerollMessage'));

                    // Auto-clear confirmation after another 3s
                    const confirmTimer = setTimeout(() => {
                        card.dataset.mwiRerollConfirmed = '';
                        this._clearWarning(card);
                    }, 3000);
                    this.confirmTimers.set(card, confirmTimer);
                }, 3000);
                this.confirmTimers.set(card, lockdownTimer);
            };
            document.addEventListener('click', onClick, true);
            this.unregisterHandlers.push(() => {
                document.removeEventListener('click', onClick, true);
                this._documentInterceptorAttached = false;
            });
        }

        /**
         * Show warning overlay on a task card.
         * @param {HTMLElement} taskCard
         * @param {string} message - Localized warning
         * @private
         */
        _showWarning(taskCard, message) {
            this._clearWarning(taskCard);

            const warning = document.createElement('div');
            warning.className = 'mwi-reroll-warning';
            warning.style.cssText = `
            position: absolute;
            bottom: 4px;
            left: 0;
            right: 0;
            text-align: center;
            font-size: 11px;
            font-weight: 700;
            color: #ff6b6b;
            background: rgba(0, 0, 0, 0.85);
            padding: 3px 8px;
            border-radius: 4px;
            z-index: 10;
            pointer-events: none;
            animation: mwi-blink 0.5s ease-in-out 2;
        `;
            warning.textContent = message;

            // Ensure task card has relative positioning for absolute child
            const currentPos = getComputedStyle(taskCard).position;
            if (currentPos === 'static') {
                taskCard.style.position = 'relative';
            }

            taskCard.appendChild(warning);
        }

        /**
         * Clear warning overlay from a task card.
         * @param {HTMLElement} taskCard
         * @private
         */
        _clearWarning(taskCard) {
            const existing = taskCard.querySelector('.mwi-reroll-warning');
            if (existing) existing.remove();
        }

        /**
         * Add an HRID to the protected list.
         * @param {string} hrid - Action or monster HRID
         */
        async addProtected(hrid) {
            this.protectedHrids.add(hrid);
            await this._save();
            this._processAllCards();
        }

        /**
         * Remove an HRID from the protected list.
         * @param {string} hrid - Action or monster HRID
         */
        async removeProtected(hrid) {
            this.protectedHrids.delete(hrid);
            await this._save();
            this._processAllCards();
        }

        /**
         * Toggle an HRID in the protected list.
         * @param {string} hrid
         * @returns {boolean} New state (true = protected)
         */
        async toggleProtected(hrid) {
            if (this.protectedHrids.has(hrid)) {
                this.protectedHrids.delete(hrid);
            } else {
                this.protectedHrids.add(hrid);
            }
            await this._save();
            this._processAllCards();
            return this.protectedHrids.has(hrid);
        }

        /**
         * Get all protected HRIDs.
         * @returns {Set<string>}
         */
        getProtectedHrids() {
            return this.protectedHrids;
        }

        /**
         * Toggle a skill type's "select all" protection rule.
         * @param {string} skillType - Skill type key (e.g. '/action_types/brewing')
         * @returns {boolean} New state (true = protected)
         */
        async toggleSkillType(skillType) {
            if (this.protectedSkillTypes.has(skillType)) {
                this.protectedSkillTypes.delete(skillType);
            } else {
                this.protectedSkillTypes.add(skillType);
            }
            await this._saveSkillTypes();
            this._processAllCards();
            return this.protectedSkillTypes.has(skillType);
        }

        /**
         * Check if a task card is protected.
         * @param {HTMLElement} taskCard
         * @returns {boolean}
         */
        isTaskProtected(taskCard, pass) {
            const quest = this._getQuestFromCard(taskCard, pass);
            return this._isQuestProtected(quest);
        }

        /**
         * Save protected list to storage.
         * @private
         */
        async _save() {
            await storage.setJSON(
                getCharacterScopedKey(STORAGE_KEY_PREFIX$2),
                Array.from(this.protectedHrids),
                'settings',
                true
            );
        }

        /**
         * Save protected skill-type list to storage.
         * @private
         */
        async _saveSkillTypes() {
            await storage.setJSON(
                getCharacterScopedKey(SKILL_STORAGE_KEY_PREFIX$1),
                Array.from(this.protectedSkillTypes),
                'settings',
                true
            );
        }

        /**
         * Returns true if the reroll button text represents a cost meeting the configured threshold.
         * Coin costs are always >= 10000 (formatted with K); cowbell costs are <= 32.
         * @param {string} btnText
         * @returns {boolean}
         * @private
         */
        _isRerollAtCap(btnText) {
            const match = normalizeGameNumbers(btnText).match(/([\d.]+)(K?)/);
            if (!match) return false;
            const raw = parseFloat(match[1]);
            const cost = match[2] === 'K' ? raw * 1000 : raw;
            if (cost >= 1000) return cost >= this.coinThreshold;
            return cost >= this.cowbellThreshold;
        }

        /**
         * Persist cap protection toggle and thresholds.
         * @private
         */
        async _saveCapProtection(immediate = false) {
            // Capture all three keys and values for the same character before awaiting storage.
            await Promise.all([
                storage.set(getCharacterScopedKey(CAP_ENABLED_KEY), this.capProtectionEnabled, 'settings', immediate),
                storage.set(getCharacterScopedKey(CAP_COIN_KEY), this.coinThreshold, 'settings', immediate),
                storage.set(getCharacterScopedKey(CAP_COWBELL_KEY), this.cowbellThreshold, 'settings', immediate),
            ]);
        }

        /**
         * Open the configuration popup for managing protected tasks.
         */
        openConfigPopup() {
            if (this.closeConfigPopup) {
                this.closeConfigPopup();
                return;
            }

            const gameData = dataManager.getInitClientData();
            if (!gameData) return;

            const { items, zoneMonsters } = getRerollTargets(gameData);

            const popup = document.createElement('div');
            popup.id = 'mwi-task-protection-popup';
            popup.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: 99999;
            background: rgba(10, 10, 20, 0.97);
            border: 2px solid rgba(74, 158, 255, 0.5);
            border-radius: 10px;
            width: 400px;
            max-height: 500px;
            display: flex;
            flex-direction: column;
            font-family: 'Segoe UI', sans-serif;
            color: #e0e0e0;
            font-size: 13px;
            box-shadow: 0 8px 24px rgba(0,0,0,0.6);
        `;

            const header = document.createElement('div');
            header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 10px 14px;
            border-bottom: 1px solid rgba(74, 158, 255, 0.3);
            flex-shrink: 0;
        `;
            header.innerHTML = `
            <span style="font-weight:700; font-size:14px; color:#4a9eff;">${i18n.t('taskRerollProtection.popupTitle')}</span>
            <button id="mwi-task-protection-close" style="
                background:none; border:none; color:#aaa; font-size:22px;
                cursor:pointer; padding:0; line-height:1;">×</button>
        `;

            const searchDiv = document.createElement('div');
            searchDiv.style.cssText = 'padding: 8px 14px; flex-shrink: 0;';
            const searchInput = document.createElement('input');
            searchInput.type = 'search';
            searchInput.placeholder = i18n.t('taskRerollProtection.searchPlaceholder');
            searchInput.style.cssText = `
            width: 100%;
            padding: 6px 10px;
            background: rgba(255,255,255,0.06);
            border: 1px solid rgba(255,255,255,0.15);
            border-radius: 6px;
            color: #e0e0e0;
            font-size: 13px;
            font-family: inherit;
            outline: none;
        `;
            searchDiv.appendChild(searchInput);

            // Skill bulk-select bar — "select all <Skill>" toggles, live against current game data
            const skillCounts = countActionsBySkillType(gameData);
            const skillBar = document.createElement('div');
            skillBar.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px; padding:0 14px 8px; flex-shrink:0;';
            const renderSkillBar = () => {
                skillBar.innerHTML = Object.entries(TASK_SKILL_TYPES)
                    .map(([skillType, label]) => {
                        const active = this.protectedSkillTypes.has(skillType);
                        const count = skillCounts[skillType] || 0;
                        return `<span data-skill="${skillType}" style="
                        cursor:pointer; user-select:none; font-size:11px; padding:3px 8px; border-radius:12px;
                        background:${active ? 'rgba(76,175,80,0.25)' : 'rgba(255,255,255,0.06)'};
                        border:1px solid ${active ? '#4caf50' : 'rgba(255,255,255,0.15)'};
                        color:${active ? '#e0e0e0' : '#aaa'};
                    ">${label} (${count})</span>`;
                    })
                    .join('');
                skillBar.querySelectorAll('[data-skill]').forEach((chip) => {
                    chip.addEventListener('click', async () => {
                        await this.toggleSkillType(chip.dataset.skill);
                        renderSkillBar();
                        renderList(searchInput.value.trim());
                    });
                });
            };
            renderSkillBar();

            const listContainer = document.createElement('div');
            listContainer.style.cssText = 'flex: 1; overflow-y: auto; padding: 4px 14px;';

            const renderList = (query) => {
                const lower = query.toLowerCase();
                const filtered = query
                    ? items.filter((i) => i.name.toLowerCase().includes(lower))
                    : items.filter((i) => {
                          if (i.isZone) {
                              // Show zone if any of its monsters are protected
                              return zoneMonsters[i.hrid]?.some((m) => this.protectedHrids.has(m));
                          }
                          if (this.protectedHrids.has(i.hrid)) return true;
                          const skillType = getActionSkillType(i.hrid, gameData);
                          return skillType !== null && this.protectedSkillTypes.has(skillType);
                      });

                let html = '';
                if (!query && filtered.length === 0) {
                    html = `<div style="color:#666; text-align:center; padding:20px 0;">${i18n.t('taskRerollProtection.noProtectedTasksMessage')}</div>`;
                }

                for (const item of filtered.slice(0, 50)) {
                    let checkmark, checkColor, nameColor, typeLabel;

                    if (item.isZone) {
                        const monsters = zoneMonsters[item.hrid] || [];
                        const protectedCount = monsters.filter((m) => this.protectedHrids.has(m)).length;
                        const allProtected = protectedCount === monsters.length;
                        checkmark = allProtected ? '✓' : protectedCount > 0 ? '~' : '';
                        checkColor = protectedCount > 0 ? '#4a9eff' : '#444';
                        nameColor = protectedCount > 0 ? '#e0e0e0' : '#aaa';
                        typeLabel = i18n.t('taskRerollProtection.zoneTypeLabel', { count: monsters.length });
                    } else {
                        const isProtected = this.protectedHrids.has(item.hrid);
                        const skillType = getActionSkillType(item.hrid, gameData);
                        const viaSkill = !isProtected && skillType !== null && this.protectedSkillTypes.has(skillType);
                        checkmark = isProtected ? '✓' : viaSkill ? '🔒' : '';
                        checkColor = isProtected || viaSkill ? '#4caf50' : '#444';
                        nameColor = isProtected || viaSkill ? '#e0e0e0' : '#aaa';
                        typeLabel = getTaskTypeLabel(item.type);
                    }

                    const borderColor = item.isZone ? '#2a2a4e' : '#1a1a2e';
                    html += `<div data-hrid="${item.hrid}" ${item.isZone ? 'data-zone="1"' : ''} style="
                    display:flex; align-items:center; gap:8px; padding:5px 4px;
                    cursor:pointer; border-bottom:1px solid ${borderColor};
                    transition: background 0.1s;
                " onmouseover="this.style.background='rgba(255,255,255,0.04)'"
                   onmouseout="this.style.background=''">
                    <span style="width:18px; text-align:center; color:${checkColor}; font-weight:700;">${checkmark}</span>
                    <span style="flex:1; color:${nameColor};">${item.name}</span>
                    <span style="color:#666; font-size:11px;">${typeLabel}</span>
                </div>`;
                }

                if (filtered.length > 50) {
                    html += `<div style="color:#666; text-align:center; padding:8px;">${i18n.t('taskRerollProtection.moreResultsRefineSearch', { count: filtered.length - 50 })}</div>`;
                }

                listContainer.innerHTML = html;

                listContainer.querySelectorAll('[data-hrid]').forEach((row) => {
                    row.addEventListener('click', async () => {
                        if (row.dataset.zone === '1') {
                            const monsters = zoneMonsters[row.dataset.hrid] || [];
                            const allProtected = monsters.every((m) => this.protectedHrids.has(m));
                            for (const m of monsters) {
                                if (allProtected) {
                                    this.protectedHrids.delete(m);
                                } else {
                                    this.protectedHrids.add(m);
                                }
                            }
                            await this._save();
                            this._processAllCards();
                        } else {
                            await this.toggleProtected(row.dataset.hrid);
                        }
                        renderList(searchInput.value.trim());
                    });
                });
            };

            let searchTimeout;
            searchInput.addEventListener('input', () => {
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => renderList(searchInput.value.trim()), 150);
            });

            popup.appendChild(header);
            popup.appendChild(searchDiv);
            popup.appendChild(skillBar);

            const capRow = document.createElement('div');
            capRow.style.cssText = `
            display: flex; align-items: center; gap: 8px;
            padding: 7px 14px;
            border-bottom: 1px solid rgba(74, 158, 255, 0.2);
            border-top: 1px solid rgba(74, 158, 255, 0.2);
            cursor: pointer;
            flex-shrink: 0;
        `;

            const COIN_OPTIONS = [10000, 20000, 40000, 80000, 160000, 320000];
            const COWBELL_OPTIONS = [1, 2, 4, 8, 16, 32];
            const selectCss = `
            background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.2);
            border-radius: 4px; color: #e0e0e0; font-size: 11px; padding: 2px 4px; cursor: pointer;
        `;

            const renderCapRow = () => {
                const on = this.capProtectionEnabled;
                if (on) {
                    const coinOpts = COIN_OPTIONS.map(
                        (v) =>
                            `<option value="${v}" ${v === this.coinThreshold ? 'selected' : ''}>${v / 1000 + 'K'}💰</option>`
                    ).join('');
                    const cowbellOpts = COWBELL_OPTIONS.map(
                        (v) => `<option value="${v}" ${v === this.cowbellThreshold ? 'selected' : ''}>${v}🔔</option>`
                    ).join('');
                    capRow.innerHTML = `
                    <span style="width:18px; text-align:center; color:#f0a830; font-weight:700;">✓</span>
                    <span style="color:#e0e0e0;">${i18n.t('taskRerollProtection.blockRerollsAtLabel')}</span>
                    <select id="mwi-cap-coin" style="${selectCss}">${coinOpts}</select>
                    <select id="mwi-cap-cowbell" style="${selectCss}">${cowbellOpts}</select>
                `;
                    for (const [id, field] of [
                        ['mwi-cap-coin', 'coinThreshold'],
                        ['mwi-cap-cowbell', 'cowbellThreshold'],
                    ]) {
                        const select = capRow.querySelector('#' + id);
                        select.addEventListener('click', (e) => e.stopPropagation());
                        select.addEventListener('change', async (e) => {
                            this[field] = parseInt(e.target.value, 10);
                            this._processAllCards();
                            await this._saveCapProtection();
                        });
                    }
                } else {
                    capRow.innerHTML = `
                    <span style="width:18px; text-align:center; color:#444; font-weight:700;"></span>
                    <span style="flex:1; color:#aaa;">${i18n.t('taskRerollProtection.blockRerollsAtCapLabel')}</span>
                    <span style="color:#888; font-size:11px;">${i18n.t('taskRerollProtection.capDisplayDefault')}</span>
                `;
                }
            };
            renderCapRow();

            capRow.addEventListener('click', async () => {
                this.capProtectionEnabled = !this.capProtectionEnabled;
                renderCapRow();
                this._processAllCards();
                await this._saveCapProtection();
            });
            capRow.addEventListener('mouseover', () => {
                capRow.style.background = 'rgba(255,255,255,0.04)';
            });
            capRow.addEventListener('mouseout', () => {
                capRow.style.background = '';
            });

            popup.appendChild(capRow);
            popup.appendChild(listContainer);
            document.body.appendChild(popup);

            renderList('');
            searchInput.focus();

            this.closeConfigPopup = attachTaskBackdrop(popup, '#mwi-task-protection-close', () => {
                clearTimeout(searchTimeout);
                this.closeConfigPopup = null;
            });
        }

        disable() {
            this.closeConfigPopup?.();
            document.querySelectorAll('.mwi-task-protection-btn').forEach((btn) => btn.remove());
            this.owner = null;
            for (const unregister of this.unregisterHandlers) {
                unregister();
            }
            this.unregisterHandlers = [];

            const cards = document.querySelectorAll('[class*="RandomTask_randomTask"]');
            for (const card of cards) {
                card.dataset.mwiProtected = '';
                card.dataset.mwiAtCap = '';
                repaintTaskCard(card);
                this._clearWarning(card);
            }

            this.isInitialized = false;
        }
    }

    const taskRerollProtection = new TaskRerollProtection();

    var taskRerollProtection$1 = {
        name: 'Task Reroll Protection',
        initialize: async () => {
            await taskRerollProtection.initialize();
        },
        cleanup: () => {
            taskRerollProtection.disable();
        },
        disable: () => {
            taskRerollProtection.disable();
        },
        openConfigPopup: () => {
            taskRerollProtection.openConfigPopup();
        },
        isTaskProtected: (taskCard, pass) => taskRerollProtection.isTaskProtected(taskCard, pass),
    };

    /**
     * Task Sorter
     * Sorts tasks in the task board by skill type
     */


    class TaskSorter {
        constructor() {
            this.initialized = false;
            this.sortButton = null;
            this.unregisterObserver = null;
            this.timerRegistry = timerRegistry_js.createTimerRegistry();

            // Cards that arrive after a sort (e.g. revealed with Read) are pinned to the top until the next sort
            this.pinnedCards = [];
            this.newCardObserver = null;

            // Task type ordering (combat tasks go to bottom)
            this.TASK_ORDER = {
                Milking: 1,
                Foraging: 2,
                Woodcutting: 3,
                Cheesesmithing: 4,
                Crafting: 5,
                Tailoring: 6,
                Cooking: 7,
                Brewing: 8,
                Alchemy: 9,
                Enhancing: 10,
                Defeat: 99, // Combat tasks at bottom
            };
        }

        /**
         * Initialize the task sorter
         */
        initialize() {
            if (this.initialized) return;

            this.watchTaskPanel();

            this.initialized = true;
        }

        /**
         * Watch for task panel to appear
         */
        watchTaskPanel() {
            this.unregisterObserver = domObserver.onClass('TaskSorter', 'TasksPanel_taskSlotCount', (headerElement) => {
                this.addSortButton(headerElement);
            });
        }

        /**
         * Add sort button to task panel header
         */
        addSortButton(headerElement) {
            if (this.sortButton && document.contains(this.sortButton)) {
                return;
            }

            // Create and insert sort button (skipped if user has chosen to hide it)
            if (!config.getSetting('taskSorter_hideButton')) {
                this.sortButton = document.createElement('button');
                this.sortButton.className = 'Button_button__1Fe9z Button_small__3fqC7';
                this.sortButton.textContent = i18n.t('taskSorter.sortTasksLabel');
                this.sortButton.style.marginLeft = '8px';
                this.sortButton.setAttribute('data-mwi-task-sort', 'true');
                this.sortButton.addEventListener('click', () => this.sortTasks());
                headerElement.appendChild(this.sortButton);
            }

            if (config.isFeatureEnabled('taskIcons')) {
                taskIconFilters.addFilterBar(headerElement);
            }

            if (config.getSetting('taskSorter_autoSort')) {
                // Delay slightly to ensure all task cards are rendered
                const autoSortTimeout = setTimeout(() => {
                    this.sortTasks();
                }, 100);
                this.timerRegistry.registerTimeout(autoSortTimeout);
            }
        }

        /**
         * Parse task card to extract skill type and task name
         */
        parseTaskCard(taskCard) {
            const nameElement = taskCard.querySelector('[class*="RandomTask_name"]');
            if (!nameElement) return null;

            const fullText = nameElement.textContent.trim();

            // Format is "SkillType - TaskName"
            const match = fullText.match(/^(.+?)\s*-\s*(.+)$/);
            if (!match) return null;

            const [, skillType, taskName] = match;

            return {
                skillType: skillType.trim(),
                taskName: taskName.trim(),
                fullText,
            };
        }

        /**
         * Check if task is completed (has Claim Reward button)
         */
        isTaskCompleted(taskCard) {
            const claimButton = taskCard.querySelector('button.Button_button__1Fe9z.Button_buy__3s24l');
            if (!claimButton) return false;
            // The button label is localized by the game (zh: 领取奖励), so match both.
            const text = claimButton.textContent;
            const translatedLabel = translateGameName('randomTask', 'claimReward', 'Claim Reward');
            return text.includes('Claim Reward') || text.includes(translatedLabel);
        }

        /**
         * Get the sort order for a parsed skill-type label. The label is the game's action
         * type display name, which is localized (zh: 挤奶, 采摘, ...), so match each English
         * TASK_ORDER key's translated name as well.
         * @param {string} skillType - Skill type label parsed from the task card name
         * @returns {number} Sort order (999 if unknown)
         */
        getSkillTypeOrder(skillType) {
            if (this.TASK_ORDER[skillType] !== undefined) {
                return this.TASK_ORDER[skillType];
            }
            if (!this.localizedSkillTypeOrder) {
                this.localizedSkillTypeOrder = new Map();
                for (const [englishName, order] of Object.entries(this.TASK_ORDER)) {
                    if (englishName === 'Defeat') continue; // Combat label handled by isCombatSkillType
                    const translated = getActionTypeName(`/action_types/${englishName.toLowerCase()}`, englishName);
                    this.localizedSkillTypeOrder.set(translated, order);
                }
            }
            return this.localizedSkillTypeOrder.get(skillType) ?? 999;
        }

        /**
         * Check whether a parsed skill-type label is the combat "Defeat" label, in English
         * or the game's current-language translation (zh: 击败, from randomTask.defeat
         * template "Defeat - {{monsterName}}").
         * @param {string} skillType - Skill type label parsed from the task card name
         * @returns {boolean}
         */
        isCombatSkillType(skillType) {
            if (!this.defeatLabels) {
                const defeatTemplate = translateGameName('randomTask', 'defeat', 'Defeat');
                const placeholderIndex = defeatTemplate.indexOf('{{');
                const translated = (placeholderIndex === -1 ? defeatTemplate : defeatTemplate.slice(0, placeholderIndex))
                    .replace(/[-\s]+$/, '')
                    .trim();
                this.defeatLabels = new Set(['Defeat', translated || 'Defeat']);
            }
            return this.defeatLabels.has(skillType);
        }

        /**
         * Get sort order for a task
         */
        getTaskOrder(taskCard) {
            const parsed = this.parseTaskCard(taskCard);
            if (!parsed) {
                return { skillOrder: 999, taskName: '', isCombat: false, monsterSortIndex: 999, isCompleted: false };
            }

            const isCombat = this.isCombatSkillType(parsed.skillType);
            const skillOrder = isCombat ? this.TASK_ORDER.Defeat : this.getSkillTypeOrder(parsed.skillType);
            const isCompleted = this.isTaskCompleted(taskCard);

            // For combat tasks, get monster sort index from game data
            let monsterSortIndex = 999;
            if (isCombat) {
                // Extract monster name from task name (e.g., "Granite GolemZ9" -> "Granite Golem")
                const monsterName = this.extractMonsterName(parsed.taskName);
                if (monsterName) {
                    const monsterHrid = dataManager.getMonsterHridFromName(monsterName);
                    if (monsterHrid) {
                        monsterSortIndex = dataManager.getMonsterSortIndex(monsterHrid);
                    }
                }
            }

            return {
                skillOrder,
                taskName: parsed.taskName,
                skillType: parsed.skillType,
                isCombat,
                monsterSortIndex,
                isCompleted,
            };
        }

        /**
         * Extract monster name from combat task name
         * @param {string} taskName - Task name (e.g., "Granite Golem Z9")
         * @returns {string|null} Monster name or null if not found
         */
        extractMonsterName(taskName) {
            // Combat task format from parseTaskCard: "[Monster Name]Z[number]" (may or may not have space)
            const match = taskName.match(/^(.+?)\s*Z\d+$/);
            if (match) {
                return match[1].trim();
            }

            return taskName.trim();
        }

        /**
         * Compare two task cards by time to completion (ascending).
         * Completed tasks come first, followed by timed tasks, then tasks without a time.
         * Combat tasks among themselves are sorted by zone (same as skill sort).
         */
        compareTaskCardsByTime(orderA, orderB) {
            if (orderA.isCompleted !== orderB.isCompleted) return orderA.isCompleted ? -1 : 1;
            const secondsA = orderA.seconds;
            const secondsB = orderB.seconds;
            const noTimeA = secondsA === null || orderA.isCombat;
            const noTimeB = secondsB === null || orderB.isCombat;

            if (noTimeA !== noTimeB) {
                return noTimeA ? 1 : -1;
            }

            // Both have no time — fall back to skill/zone sort among themselves
            if (noTimeA && noTimeB) {
                return this.compareTaskCards(orderA, orderB);
            }

            return secondsA - secondsB;
        }

        /**
         * Compare two task cards for sorting
         */
        compareTaskCards(orderA, orderB) {
            if (orderA.isCompleted !== orderB.isCompleted) {
                return orderA.isCompleted ? -1 : 1;
            }

            if (orderA.skillOrder !== orderB.skillOrder) {
                return orderA.skillOrder - orderB.skillOrder;
            }

            if (orderA.isCombat && orderB.isCombat) {
                if (orderA.monsterSortIndex !== orderB.monsterSortIndex) {
                    return orderA.monsterSortIndex - orderB.monsterSortIndex;
                }
            }

            return orderA.taskName.localeCompare(orderB.taskName);
        }

        /**
         * Sort all tasks in the task board
         */
        sortTasks() {
            const taskList = document.querySelector(selectors_js.GAME.TASK_LIST);
            if (!taskList) {
                return;
            }

            const taskCards = Array.from(taskList.querySelectorAll(selectors_js.GAME.TASK_CARD));
            if (taskCards.length === 0) {
                return;
            }

            // Read DOM and React once per card. Comparisons only use this sort's snapshots.
            const mode = config.getSettingValue('taskSorter_sortMode', 'skill');
            const pass = new Map();
            const ordered = taskCards.map((card) => {
                const order = this.getTaskOrder(card);
                if (mode === 'time') {
                    const seconds = card.querySelector(selectors_js.TOOLASHA.TASK_PROFIT)?.dataset.completionSeconds;
                    order.seconds = seconds ? parseFloat(seconds) : null;
                } else if (mode === 'protection') {
                    order.protected = taskRerollProtection$1.isTaskProtected(card, pass);
                }
                return { card, order };
            });
            ordered.sort(({ order: a }, { order: b }) => {
                if (mode === 'time') return this.compareTaskCardsByTime(a, b);
                if (mode === 'protection' && a.protected !== b.protected) return a.protected ? 1 : -1;
                return this.compareTaskCards(a, b);
            });

            // Leave already sorted trailing cards mounted, including any React state.
            let next = null;
            for (let i = ordered.length - 1; i >= 0; i--) {
                const card = ordered[i].card;
                if (card.nextElementSibling !== next || card.parentElement !== taskList) taskList.insertBefore(card, next);
                next = card;
            }

            this.watchForNewCards(taskList, taskCards);

            // After sorting, React may re-render task cards and remove our icons
            if (config.isFeatureEnabled('taskIcons')) {
                taskIcons.clearAllProcessedMarkers();

                // Use setTimeout to ensure React has finished any re-rendering
                const iconTimeout = setTimeout(() => {
                    taskIcons.processAllTaskCards();
                }, 100);
                this.timerRegistry.registerTimeout(iconTimeout);
            }
        }

        /**
         * After a sort, the game inserts new cards next to cards we have moved, which buries them.
         * Remember the sorted cards and pin any later arrival to the top of the list until the next sort.
         * @param {Element} taskList - The task list element
         * @param {Element[]} taskCards - The cards that were just sorted
         */
        watchForNewCards(taskList, taskCards) {
            this.knownCards = new WeakSet(taskCards);
            this.pinnedCards = [];
            this.newCardObserver?.disconnect();

            this.newCardObserver = new MutationObserver((mutations) => {
                const added = [];
                for (const mutation of mutations) {
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType !== Node.ELEMENT_NODE || !node.matches(selectors_js.GAME.TASK_CARD)) continue;
                        if (this.knownCards.has(node)) continue;
                        this.knownCards.add(node);
                        added.push(node);
                    }
                }
                if (added.length === 0) return;
                this.pinNewCards(taskList, added);
            });
            this.newCardObserver.observe(taskList, { childList: true });
        }

        /**
         * Move newly arrived cards to the top of the task cards, newest batch first.
         * @param {Element} taskList - The task list element
         * @param {Element[]} added - Cards that arrived in this batch
         */
        pinNewCards(taskList, added) {
            const inDomOrder = Array.from(taskList.children).filter((child) => added.includes(child));
            this.pinnedCards = [...inDomOrder, ...this.pinnedCards.filter((card) => card.parentNode === taskList)];

            // Insert from the last pinned card to the first, each in front of the current first card,
            // so the other blocks the game puts above the cards stay where they are
            for (let i = this.pinnedCards.length - 1; i >= 0; i--) {
                const card = this.pinnedCards[i];
                const firstCard = taskList.querySelector(`:scope > ${selectors_js.GAME.TASK_CARD}`);
                if (card !== firstCard) {
                    taskList.insertBefore(card, firstCard);
                }
            }
        }

        /**
         * Cleanup
         */
        cleanup() {
            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }

            if (this.sortButton && document.contains(this.sortButton)) {
                this.sortButton.remove();
            }
            this.sortButton = null;
            taskIconFilters.cleanup();
            this.newCardObserver?.disconnect();
            this.newCardObserver = null;
            this.pinnedCards = [];
            this.timerRegistry.clearAll();
            this.initialized = false;
        }

        disable() {
            this.cleanup();
        }
    }

    const taskSorter = new TaskSorter();

    /**
     * Task Inventory Highlighter
     * Dims inventory items that are NOT needed for current non-combat tasks
     */


    class TaskInventoryHighlighter {
        constructor() {
            this.initialized = false;
            this.highlightButton = null;
            this.unregisterObserver = null;
            this.isHighlightActive = false;
            this.neededItems = new Map(); // Map<itemHrid, quantity>
        }

        /**
         * Initialize the feature
         */
        initialize() {
            if (this.initialized) return;
            if (!config.getSetting('taskInventoryHighlighter')) return;

            this.watchTaskPanel();

            this.initialized = true;
        }

        /**
         * Watch for task panel to appear
         */
        watchTaskPanel() {
            this.unregisterObserver = domObserver.onClass(
                'TaskInventoryHighlighter',
                'TasksPanel_taskSlotCount',
                (headerElement) => {
                    this.addHighlightButton(headerElement);
                }
            );
        }

        /**
         * Add highlight button to task panel header
         */
        addHighlightButton(headerElement) {
            if (this.highlightButton && document.contains(this.highlightButton)) {
                return;
            }

            this.highlightButton = document.createElement('button');
            this.highlightButton.className = 'Button_button__1Fe9z Button_small__3fqC7';
            this.highlightButton.textContent = i18n.t('taskInventoryHighlighter.highlightButtonLabel');
            this.highlightButton.style.marginLeft = '8px';
            this.highlightButton.setAttribute('data-mwi-task-highlight', 'true');

            this.highlightButton.addEventListener('click', () => this.toggleHighlight());

            // Insert after Sort Tasks button if it exists, otherwise append
            const sortButton = headerElement.querySelector('[data-mwi-task-sort]');
            if (sortButton) {
                sortButton.after(this.highlightButton);
            } else {
                headerElement.appendChild(this.highlightButton);
            }
        }

        /**
         * Toggle inventory highlighting on/off
         */
        async toggleHighlight() {
            if (this.isHighlightActive) {
                this.clearHighlight();
            } else {
                await this.applyHighlight();
            }
        }

        /**
         * Apply highlighting to inventory
         */
        async applyHighlight() {
            await this.calculateNeededMaterials();

            this.applyInventoryOpacity();

            this.isHighlightActive = true;
            this.highlightButton.textContent = i18n.t('taskInventoryHighlighter.clearHighlightButtonLabel');
            this.highlightButton.style.backgroundColor = '#22c55e';
        }

        /**
         * Clear inventory highlighting
         */
        clearHighlight() {
            // Reset all inventory item opacities
            const inventoryItems = document.querySelectorAll('[class*="Inventory_items"] [class*="Item_item"]');
            for (const item of inventoryItems) {
                item.style.opacity = '';
            }

            this.neededItems.clear();

            this.isHighlightActive = false;
            if (this.highlightButton) {
                this.highlightButton.textContent = i18n.t('taskInventoryHighlighter.highlightButtonLabel');
                this.highlightButton.style.backgroundColor = '';
            }
        }

        /**
         * Calculate materials needed for all non-combat tasks
         */
        async calculateNeededMaterials() {
            this.neededItems.clear();

            const taskListNode = document.querySelector(selectors_js.GAME.TASK_LIST);
            if (!taskListNode) {
                return;
            }

            const taskNodes = taskListNode.querySelectorAll(selectors_js.GAME.TASK_INFO);

            const pass = new Map();
            for (const taskNode of taskNodes) {
                const taskData = this.parseTaskCard(taskNode, pass);

                if (!taskData || taskData.isCombat) {
                    continue; // Skip combat tasks
                }

                // Calculate profit data (which includes material costs)
                const profitData = await calculateTaskProfit(taskData, taskData.questInfo);

                if (!profitData || !profitData.action) {
                    continue;
                }

                this.extractMaterialsFromProfitData(profitData);
            }
        }

        /**
         * Extract required materials from profit calculation data
         * @param {Object} profitData - Profit calculation result
         */
        extractMaterialsFromProfitData(profitData) {
            const action = profitData.action;
            const quantity = action.breakdown?.quantity || 0;

            if (quantity <= 0) {
                return;
            }

            const details = action.details;
            if (!details) {
                return;
            }

            // Extract materials from production tasks (materialCosts)
            if (details.materialCosts) {
                for (const material of details.materialCosts) {
                    if (!material.itemHrid) {
                        continue;
                    }

                    // Material amount is per-action, multiply by task quantity
                    const neededQty = material.amount * quantity;

                    const currentQty = this.neededItems.get(material.itemHrid) || 0;
                    this.neededItems.set(material.itemHrid, currentQty + neededQty);
                }
            }

            // Extract tea/drink costs (teaCosts are per hour, need to calculate hours)
            if (details.teaCosts && details.teaCosts.length > 0) {
                // Calculate hours needed for task
                const actionsPerHour = details.actionsPerHour || 0;
                const efficiencyMultiplier = details.efficiencyMultiplier || 1;
                const effectiveActionsPerHour = actionsPerHour * efficiencyMultiplier;
                const hoursNeeded = effectiveActionsPerHour > 0 ? quantity / effectiveActionsPerHour : 0;

                for (const tea of details.teaCosts) {
                    if (!tea.itemHrid) {
                        continue;
                    }

                    const neededQty = tea.drinksPerHour * hoursNeeded;
                    const currentQty = this.neededItems.get(tea.itemHrid) || 0;
                    this.neededItems.set(tea.itemHrid, currentQty + neededQty);
                }
            }
        }

        /**
         * Apply opacity to inventory items based on needed materials
         */
        applyInventoryOpacity() {
            const inventoryItems = document.querySelectorAll('[class*="Inventory_items"] [class*="Item_itemContainer"]');

            for (const itemContainer of inventoryItems) {
                const itemHrid = this.getItemHridFromContainer(itemContainer);

                if (!itemHrid) {
                    continue;
                }

                const iconElement = itemContainer.querySelector('[class*="Item_item"]');
                if (!iconElement) {
                    continue;
                }

                if (!this.neededItems.has(itemHrid)) {
                    iconElement.style.opacity = '0.25';
                } else {
                    iconElement.style.opacity = '1';
                }
            }
        }

        /**
         * Get item HRID from inventory item container element
         * @param {HTMLElement} itemContainer - Inventory item container element
         * @returns {string|null} Item HRID or null
         */
        getItemHridFromContainer(itemContainer) {
            const useElement = itemContainer.querySelector('svg use');
            if (!useElement) {
                return null;
            }

            const href = useElement.getAttribute('href');
            if (!href) {
                return null;
            }

            // Extract item name from href (e.g., #radiant_fiber)
            const match = href.match(/#(.+)$/);
            if (!match) {
                return null;
            }

            return `/items/${match[1]}`;
        }

        /**
         * Parse task node to extract task data
         * @param {HTMLElement} taskNode - Task info node element
         * @returns {Object|null} Task data or null
         */
        parseTaskCard(taskNode, pass) {
            const nameNode = taskNode.querySelector(selectors_js.GAME.TASK_NAME_DIV);
            if (!nameNode) {
                return null;
            }

            const description = nameNode.textContent.trim();

            // Resolve locale-independent quest info from the task card's React fiber.
            // taskNode is a descendant task-info node, so normalize to the card element first.
            const cardEl = taskNode.closest(selectors_js.GAME.TASK_CARD) || taskNode;
            const quest = getQuestFromTaskCard(cardEl, pass);
            const questInfo = quest
                ? { actionHrid: quest.actionHrid || null, monsterHrid: quest.monsterHrid || null }
                : null;

            // Check if combat task: the quest's monsterHrid is locale-independent;
            // fall back to the task name's "Defeat" label (localized by the game, zh: 击败)
            // when quest data is unavailable.
            const isCombat = quest ? !!quest.monsterHrid : this._isCombatDescription(description);

            // Get quantity from the progress pair (e.g. "Progress: 0 / 1562" or zh "进度：0/1562").
            // The localized label varies, so match the language-neutral "current / total" number
            // pair directly. Pick the shortest matching div to avoid outer wrapper divs that only
            // contain the pair as a substring.
            let quantity = 0;
            let currentProgress = 0;
            const taskInfoDivs = taskNode.querySelectorAll('div');
            let progressMatch = null;
            let progressMatchLength = Infinity;
            for (const div of taskInfoDivs) {
                const text = div.textContent.trim();
                if (!text.includes('/') && !text.includes('／')) continue;
                const progressPattern = text.match(/(?:^|[^\d])(\d+)\s*[/／]\s*(\d+)(?:[^\d]|$)/);
                if (progressPattern && text.length < progressMatchLength) {
                    progressMatch = progressPattern;
                    progressMatchLength = text.length;
                }
            }
            if (progressMatch) {
                currentProgress = parseInt(progressMatch[1], 10);
                quantity = parseInt(progressMatch[2], 10);
            }

            const rewardsNode = taskNode.querySelector(selectors_js.GAME.TASK_REWARDS);
            if (!rewardsNode) {
                return null;
            }

            let coinReward = 0;
            let taskTokenReward = 0;

            const itemContainers = rewardsNode.querySelectorAll(selectors_js.GAME.ITEM_CONTAINER);

            for (const container of itemContainers) {
                const useElement = container.querySelector('use');
                if (!useElement) continue;

                const href = useElement.href.baseVal;

                if (href.includes('coin')) {
                    const countNode = container.querySelector(selectors_js.GAME.ITEM_COUNT);
                    if (countNode) {
                        coinReward = parseItemCount(countNode.textContent, 0);
                    }
                } else if (href.includes('task_token')) {
                    const countNode = container.querySelector(selectors_js.GAME.ITEM_COUNT);
                    if (countNode) {
                        taskTokenReward = parseItemCount(countNode.textContent, 0);
                    }
                }
            }

            return {
                description,
                coinReward,
                taskTokenReward,
                quantity,
                currentProgress,
                isCombat,
                questInfo,
            };
        }

        /**
         * Check whether a task card description is a combat ("Defeat - ...") task, matching
         * both the English label and the game's current-language translation (zh: 击败,
         * from the randomTask.defeat template "Defeat - {{monsterName}}").
         * @param {string} description - Task card name text
         * @returns {boolean}
         */
        _isCombatDescription(description) {
            if (description.includes('Defeat')) return true;
            const defeatTemplate = translateGameName('randomTask', 'defeat', 'Defeat');
            const placeholderIndex = defeatTemplate.indexOf('{{');
            const defeatLabel = (placeholderIndex === -1 ? defeatTemplate : defeatTemplate.slice(0, placeholderIndex))
                .replace(/[-\s]+$/, '')
                .trim();
            return defeatLabel.length > 0 && description.includes(defeatLabel);
        }

        /**
         * Cleanup when disabled
         */
        cleanup() {
            this.clearHighlight();

            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }

            if (this.highlightButton && this.highlightButton.parentElement) {
                this.highlightButton.remove();
            }

            this.highlightButton = null;
            this.initialized = false;
        }

        /**
         * Disable the feature
         */
        disable() {
            this.cleanup();
        }
    }

    const taskInventoryHighlighter = new TaskInventoryHighlighter();

    /**
     * Per-Zone Combat Task Progress
     *
     * Aggregates every active combat task by zone and computes, per zone, the total waves
     * ("fights") needed to clear every quest there and the time that will take, running one
     * combat sim per zone in parallel via the All Zones runner. Reuses the same bottleneck math
     * as the per-task "zone mode" combat estimate (see task-zone-bottleneck.js), just across every
     * zone with pending combat tasks at once instead of one zone at a time.
     */


    const SIM_HOURS = 2;

    /**
     * Build the spawn monster set for every non-dungeon combat zone.
     * A zone's set is the union of its regular spawns and boss spawns.
     * @param {Object} actionDetailMap - Game data action map
     * @returns {Map<string, Set<string>>} zoneHrid -> Set of monster HRIDs
     */
    function buildZoneSpawnSets(actionDetailMap) {
        const sets = new Map();
        for (const [zoneHrid, action] of Object.entries(actionDetailMap || {})) {
            if (action?.type !== '/action_types/combat') continue;
            if (action.combatZoneInfo?.isDungeon) continue;
            const spawns = action.combatZoneInfo?.fightInfo?.randomSpawnInfo?.spawns || [];
            const bosses = action.combatZoneInfo?.fightInfo?.bossSpawns || [];
            const set = new Set();
            for (const spawn of [...spawns, ...bosses]) {
                if (spawn.combatMonsterHrid) set.add(spawn.combatMonsterHrid);
            }
            if (set.size > 0) sets.set(zoneHrid, set);
        }
        return sets;
    }

    /**
     * A zone is a "planet" when its spawn set strictly contains another zone's spawn set
     * (the planet zone spawns every monster of its member zones, plus bosses every 10
     * fights). Planet detection is purely data-driven from the game's spawn tables.
     * @param {Map<string, Set<string>>} zoneSpawnSets - From buildZoneSpawnSets()
     * @returns {Set<string>} Planet zone HRIDs
     */
    function findPlanetHrids(zoneSpawnSets) {
        const planets = new Set();
        for (const [hrid, set] of zoneSpawnSets) {
            for (const [otherHrid, otherSet] of zoneSpawnSets) {
                if (otherHrid === hrid) continue;
                let isSubset = true;
                for (const monster of otherSet) {
                    if (!set.has(monster)) {
                        isSubset = false;
                        break;
                    }
                }
                // strict superset only: equal sets do not make planets of each other
                if (isSubset && otherSet.size < set.size) {
                    planets.add(hrid);
                    break;
                }
            }
        }
        return planets;
    }

    /**
     * Find the smallest planet zone whose spawn set contains the monster.
     * @param {string} monsterHrid - Monster HRID
     * @param {Map<string, Set<string>>} zoneSpawnSets - From buildZoneSpawnSets()
     * @returns {string|null} Planet zone HRID, or null when no planet contains it
     */
    function findPlanetForMonster(monsterHrid, zoneSpawnSets) {
        const planets = findPlanetHrids(zoneSpawnSets);
        let best = null;
        for (const planetHrid of planets) {
            if (!zoneSpawnSets.get(planetHrid).has(monsterHrid)) continue;
            if (best === null || zoneSpawnSets.get(planetHrid).size < zoneSpawnSets.get(best).size) {
                best = planetHrid;
            }
        }
        return best;
    }

    /**
     * Pick the monster that best anchors a "go fight here" jump for the planet: its game-side
     * jump handler takes a monster (not a zone), so we need a monster that lives only in this
     * planet - otherwise the game would open the window centered on a member zone instead.
     * Regular exclusive spawns win (every fight counts); exclusive bosses are the fallback
     * (only 1-in-battlesPerBoss fights spawn the boss, so counts must be converted).
     * @param {string} planetHrid - Planet zone HRID
     * @param {Object} actionDetailMap - Game data action map
     * @returns {{monsterHrid: string, isBoss: boolean, battlesPerBoss: number}|null} Anchor, or null when the planet has no exclusive monster
     */
    function findPlanetAnchorMonster(planetHrid, actionDetailMap) {
        const planet = actionDetailMap?.[planetHrid];
        const fightInfo = planet?.combatZoneInfo?.fightInfo;
        if (!fightInfo) return null;
        const spawns = (fightInfo.randomSpawnInfo?.spawns || []).map((s) => s.combatMonsterHrid).filter(Boolean);
        const bosses = (fightInfo.bossSpawns || []).map((s) => s.combatMonsterHrid).filter(Boolean);

        const others = new Set();
        for (const [zoneHrid, action] of Object.entries(actionDetailMap || {})) {
            if (zoneHrid === planetHrid || action?.type !== '/action_types/combat') continue;
            for (const spawn of action.combatZoneInfo?.fightInfo?.randomSpawnInfo?.spawns || []) {
                if (spawn.combatMonsterHrid) others.add(spawn.combatMonsterHrid);
            }
            for (const spawn of action.combatZoneInfo?.fightInfo?.bossSpawns || []) {
                if (spawn.combatMonsterHrid) others.add(spawn.combatMonsterHrid);
            }
        }

        const exclusiveSpawn = spawns.find((monster) => !others.has(monster));
        if (exclusiveSpawn) return { monsterHrid: exclusiveSpawn, isBoss: false, battlesPerBoss: 1 };
        const exclusiveBoss = bosses.find((monster) => !others.has(monster));
        if (exclusiveBoss)
            return { monsterHrid: exclusiveBoss, isBoss: true, battlesPerBoss: fightInfo.battlesPerBoss || 10 };
        return null;
    }

    /**
     * @returns {Promise<Array<{zoneHrid: string, zoneName: string, hoursNeeded: number, fightsNeeded: number, percentile: number|null, medianFightsNeeded: number|null, medianHoursNeeded: number|null, bottleneckName: string, anchor: {monsterHrid: string, isBoss: boolean, battlesPerBoss: number}}>>}
     *   Sorted ascending by hoursNeeded (soonest-to-clear zone first). Empty array when there are
     *   no active combat quests - no simulation is run in that case.
     */
    async function computeAllZoneProgress() {
        const activeCombatQuests = (dataManager.characterQuests || []).filter(
            (q) => q.category === '/quest_category/random_task' && q.status === '/quest_status/in_progress' && q.monsterHrid
        );
        if (!activeCombatQuests.length) return [];

        const gameData = combatSimAdapter_js.buildGameDataPayload();
        if (!gameData) return [];

        // Group quests by their display zone: the planet zone when one contains the
        // monster (fighting the planet progresses every member task at once), else the
        // legacy first-match combat zone for the monster.
        const zoneSpawnSets = buildZoneSpawnSets(gameData.actionDetailMap);
        const questsByZone = new Map();
        for (const quest of activeCombatQuests) {
            let zoneHrid = findPlanetForMonster(quest.monsterHrid, zoneSpawnSets);
            if (!zoneHrid) {
                zoneHrid = dataManager.getCombatZoneForMonster(quest.monsterHrid);
                if (!zoneHrid) continue;
            }
            if (!questsByZone.has(zoneHrid)) questsByZone.set(zoneHrid, []);
            questsByZone.get(zoneHrid).push(quest);
        }

        const zoneHrids = [...questsByZone.keys()];
        if (!zoneHrids.length) return [];

        const { players } = await combatSimAdapter_js.buildAllPlayerDTOs();
        if (!players.length) return [];

        const communityBuffs = combatSimAdapter_js.getCommunityBuffs();
        const monsterDetailMap = gameData.combatMonsterDetailMap || {};

        const simResults = await allZonesRunner_js.runAllZonesSimulation(
            {
                gameData,
                playerDTOs: players,
                zones: zoneHrids.map((zoneHrid) => ({ zoneHrid, difficultyTier: 0 })),
                hours: SIM_HOURS,
                communityBuffs,
                useEarlyExit: false,
            },
            undefined,
            // Own channel: a task estimate must not cancel (or be cancelled by) a Combat Sim run
            { channel: combatSimRunner_js.CHANNEL_TASKS }
        );

        const percentile = getZoneEstimatePercentile();
        const results = [];
        for (let i = 0; i < zoneHrids.length; i++) {
            const zoneHrid = zoneHrids[i];
            const simResult = simResults[i];
            if (!simResult) continue;

            const zoneTasks = questsByZone.get(zoneHrid).map((quest) => {
                const remaining = Math.max((quest.goalCount ?? 0) - (quest.currentCount ?? 0), 0);
                const killsPerHour = (simResult.deaths?.[quest.monsterHrid] ?? 0) / SIM_HOURS;
                const hoursNeeded = killsPerHour > 0 ? remaining / killsPerHour : Infinity;
                const name = monsterDetailMap[quest.monsterHrid]?.name || quest.monsterHrid.split('/').pop();
                return { hrid: quest.monsterHrid, name, remaining, killsPerHour, hoursNeeded };
            });

            const bottleneck = computeZoneBottleneck(zoneTasks, simResult, SIM_HOURS, percentile);

            const zoneName = getActionName(
                zoneHrid,
                gameData.actionDetailMap?.[zoneHrid]?.name || zoneHrid.split('/').pop()
            );
            const bottleneckName = getMonsterName(bottleneck.bottleneckHrid, bottleneck.bottleneckName);

            results.push({
                zoneHrid,
                zoneName,
                hoursNeeded: bottleneck.hoursNeeded,
                fightsNeeded: bottleneck.fightsNeeded,
                percentile: bottleneck.percentile,
                medianFightsNeeded: bottleneck.medianFightsNeeded,
                medianHoursNeeded: bottleneck.medianHoursNeeded,
                bottleneckName,
                anchor: findPlanetAnchorMonster(zoneHrid, gameData.actionDetailMap) || {
                    monsterHrid: bottleneck.bottleneckHrid,
                    isBoss: false,
                    battlesPerBoss: 1,
                },
            });
        }

        results.sort((a, b) => a.hoursNeeded - b.hoursNeeded);
        return results;
    }

    /**
     * Task Statistics
     * Adds a Statistics button to the Tasks panel tab bar
     * Shows task overflow time, expected rewards, and completion estimates
     */


    function appendSeparator(section) {
        const separator = document.createElement('div');
        separator.style.cssText = 'border-top: 1px solid #3a3a3a; margin: 6px 0;';
        section.appendChild(separator);
    }

    class TaskStatistics {
        constructor() {
            this.isInitialized = false;
            this.overlay = null;
            this.unregisterHandlers = [];
            this.popupGeneration = 0;
            this.sections = {};
        }

        /**
         * Setup setting change listener (always active)
         */
        setupSettingListener() {
            config.onSettingChange('taskStatistics', (enabled) => {
                if (enabled) {
                    this.initialize();
                } else {
                    this.disable();
                }
            });
        }

        /**
         * Initialize the task statistics feature
         */
        initialize() {
            if (!config.getSetting('taskStatistics')) {
                return;
            }

            if (this.isInitialized) {
                return;
            }

            this.isInitialized = true;

            this.injectButton();

            const unregister = domObserver.onClass('TaskStatistics', 'TasksPanel_tabsComponentContainer', () => {
                this.injectButton();
            });
            this.unregisterHandlers.push(unregister);
        }

        /**
         * Inject Statistics button into Tasks panel tab bar
         */
        injectButton() {
            const tabsComponentContainer = document.querySelector('[class*="TasksPanel_tabsComponentContainer"]');
            if (!tabsComponentContainer) {
                return;
            }

            const tabsContainer = tabsComponentContainer.querySelector(
                '[class*="TabsComponent_tabsContainer"] > div > div > div'
            );
            if (!tabsContainer) {
                return;
            }

            if (tabsContainer.querySelector(selectors_js.TOOLASHA.TASK_STATS_BTN)) {
                return;
            }

            // Create button matching MUI tab styling
            const button = document.createElement('div');
            button.className = 'MuiButtonBase-root MuiTab-root MuiTab-textColorPrimary css-1q2h7u5 toolasha-task-stats-btn';
            button.textContent = i18n.t('combatStatsUi.statisticsButtonLabel');
            button.style.cursor = 'pointer';
            button.onclick = () => this.showPopup();

            tabsContainer.insertBefore(button, tabsContainer.lastElementChild?.nextSibling ?? null);
        }

        /**
         * Remove Statistics button
         */
        removeButton() {
            const buttons = document.querySelectorAll(selectors_js.TOOLASHA.TASK_STATS_BTN);
            for (const button of buttons) {
                button.remove();
            }
        }

        /**
         * Show statistics popup: render the skeleton synchronously, then fill sections
         * progressively as their data arrives. A generation token discards stale async
         * results after the popup has been closed and reopened.
         */
        async showPopup() {
            this.closePopup();
            const generation = ++this.popupGeneration;

            this.createPopupSkeleton();

            await Promise.all([this.fillRewardSections(generation), this.fillZoneProgressSection(generation)]);
        }

        /**
         * Whether an async filler may still write to the DOM.
         * @param {number} generation - Generation captured when the filler started
         * @returns {boolean} True when this popup instance is still the current one
         */
        isGenerationCurrent(generation) {
            return generation === this.popupGeneration && this.overlay !== null;
        }

        /**
         * Build the popup skeleton: overlay, popup, header, grid content, and the five
         * sections. Task slots are filled synchronously; the rest show placeholders.
         */
        createPopupSkeleton() {
            const textColor = config.COLOR_TEXT_PRIMARY;

            const overlay = document.createElement('div');
            overlay.className = 'toolasha-task-stats-overlay';
            overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.7);
            z-index: 10000;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

            // Create popup container: responsive width, two columns on wide screens
            const popup = document.createElement('div');
            popup.style.cssText = `
            background: #1a1a1a;
            border: 2px solid #3a3a3a;
            border-radius: 8px;
            padding: 20px;
            width: min(860px, 94vw);
            max-height: 90%;
            overflow-y: auto;
            color: ${textColor};
        `;

            const header = document.createElement('div');
            header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 20px;
            border-bottom: 2px solid #3a3a3a;
            padding-bottom: 10px;
        `;

            const title = document.createElement('h2');
            title.textContent = i18n.t('taskStatistics.popupTitle');
            title.style.cssText = `margin: 0; color: ${textColor}; font-size: 24px;`;

            const closeButton = document.createElement('button');
            closeButton.textContent = '\u00d7';
            closeButton.style.cssText = `
            background: none;
            border: none;
            color: ${textColor};
            font-size: 32px;
            cursor: pointer;
            padding: 0;
            line-height: 1;
        `;
            closeButton.onclick = () => this.closePopup();

            header.appendChild(title);
            header.appendChild(closeButton);
            popup.appendChild(header);

            // Responsive grid content: two columns on wide screens, one on narrow/mobile
            const content = document.createElement('div');
            content.className = 'toolasha-task-stats-content';
            content.style.cssText = `
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
            gap: 12px;
            align-items: start;
        `;

            this.sections = {};

            // Task slots: pure sync data, real values immediately
            const overflowSection = this.createOverflowSection(this.calculateOverflowTime());
            overflowSection.style.marginBottom = '0';
            this.sections.overflow = overflowSection;
            content.appendChild(overflowSection);

            // Everything else starts as a placeholder and fills in asynchronously
            const placeholderTitles = {
                rewards: i18n.t('taskStatistics.expectedRewardsHeader'),
                actionProfit: this.notApplicableHeader(i18n.t('taskStatistics.actionProfitHeader')),
                completionTime: this.notApplicableHeader(i18n.t('taskStatistics.completionTimeHeader')),
                zoneProgress: i18n.t('taskStatistics.zoneProgressHeader'),
            };
            for (const key of ['rewards', 'actionProfit', 'completionTime', 'zoneProgress']) {
                const section = this.createSection(placeholderTitles[key]);
                section.style.marginBottom = '0';
                if (key === 'zoneProgress') {
                    section.style.gridColumn = '1 / -1';
                }
                section.appendChild(this.createPlaceholderRow());
                this.sections[key] = section;
                content.appendChild(section);
            }

            overlay.onclick = (e) => {
                if (e.target === overlay) {
                    this.closePopup();
                }
            };

            popup.appendChild(content);
            overlay.appendChild(popup);
            document.body.appendChild(overlay);
            this.overlay = overlay;
        }

        /**
         * Section header for computations that cannot cover combat tasks.
         * The bracketed suffix is part of the localized string itself (each locale
         * supplies its own punctuation/spacing), so nothing is hardcoded here.
         * @param {string} titleText - Base section title
         * @returns {string} Title with the "not applicable to combat" suffix
         */
        notApplicableHeader(titleText) {
            return `${titleText}${i18n.t('taskStatistics.combatNotApplicableLabel')}`;
        }

        /**
         * Placeholder row shown while a section's data is being computed.
         * @returns {HTMLElement} Row element
         */
        createPlaceholderRow() {
            return this.createRow('', i18n.t('taskStatistics.computingPlaceholder'), config.COLOR_TEXT_SECONDARY);
        }

        /**
         * Build an error section for a failed async computation.
         * @param {string} titleText - Section title
         * @returns {HTMLElement} Section element with an error row
         */
        createErrorSection(titleText) {
            const section = this.createSection(titleText);
            section.style.marginBottom = '0';
            section.appendChild(
                this.createRow(i18n.t('marketHistory.columnStatus'), i18n.t('taskStatistics.computeFailedMessage'), config.COLOR_LOSS)
            );
            return section;
        }

        /**
         * Replace a registered section element in the DOM and update the registry.
         * @param {string} key - Key in this.sections
         * @param {HTMLElement} newSection - Replacement section
         */
        swapSection(key, newSection) {
            const current = this.sections[key];
            if (!current) return;
            current.replaceWith(newSection);
            this.sections[key] = newSection;
        }

        /**
         * Compute the rewards summary and fill the three reward-derived sections.
         * @param {number} generation - Generation token captured at popup open
         */
        async fillRewardSections(generation) {
            try {
                // Ensure market data is loaded for token valuation
                if (!marketAPI.isLoaded()) {
                    await marketAPI.fetch();
                }
                const rewardsSummary = await this.calculateRewardsSummary();
                if (!this.isGenerationCurrent(generation)) return;

                this.swapSection('rewards', this.createRewardsSection(rewardsSummary));
                this.swapSection('actionProfit', this.createActionProfitSection(rewardsSummary));
                this.swapSection('completionTime', this.createCompletionTimeSection(rewardsSummary));
            } catch (error) {
                console.error('[TaskStatistics] Reward sections failed:', error);
                if (!this.isGenerationCurrent(generation)) return;

                this.swapSection('rewards', this.createErrorSection(i18n.t('taskStatistics.expectedRewardsHeader')));
                this.swapSection(
                    'actionProfit',
                    this.createErrorSection(this.notApplicableHeader(i18n.t('taskStatistics.actionProfitHeader')))
                );
                this.swapSection(
                    'completionTime',
                    this.createErrorSection(this.notApplicableHeader(i18n.t('taskStatistics.completionTimeHeader')))
                );
            }
        }

        /**
         * Compute per-planet combat task progress and fill (or remove) its section.
         * @param {number} generation - Generation token captured at popup open
         */
        async fillZoneProgressSection(generation) {
            try {
                const zoneProgress = await computeAllZoneProgress();
                if (!this.isGenerationCurrent(generation)) return;

                if (zoneProgress.length === 0) {
                    this.sections.zoneProgress?.remove();
                    this.sections.zoneProgress = null;
                    return;
                }
                this.swapSection('zoneProgress', this.createZoneProgressSection(zoneProgress));
            } catch (error) {
                console.error('[TaskStatistics] Zone progress section failed:', error);
                if (!this.isGenerationCurrent(generation)) return;
                this.swapSection('zoneProgress', this.createErrorSection(i18n.t('taskStatistics.zoneProgressHeader')));
            }
        }

        /**
         * Get active random tasks from characterQuests
         * @returns {Array} Active random task quests
         */
        getActiveTasks() {
            return (dataManager.characterQuests || []).filter(
                (q) => q.category === '/quest_category/random_task' && q.status === '/quest_status/in_progress'
            );
        }

        /**
         * Calculate task overflow time
         * @returns {Object} Overflow time data
         */
        calculateOverflowTime() {
            const slots = this.calculateSlotStatus();
            if (slots.error) return slots;
            const { total: taskSlotCap, used: taskCount } = slots;
            const { taskCooldownHours, lastTaskTimestamp } = dataManager.characterData.characterInfo;
            const availableSlots = taskSlotCap - taskCount;
            const taskCooldownMs = taskCooldownHours * 3.6e6;
            const lastTaskDate = new Date(lastTaskTimestamp).getTime();
            const overflowDate = new Date(lastTaskDate + (availableSlots + 1) * taskCooldownMs);

            const now = Date.now();
            const msUntilOverflow = overflowDate.getTime() - now;

            return {
                overflowDate,
                msUntilOverflow,
                isOverflowing: msUntilOverflow <= 0,
                taskSlotCap,
                taskCooldownHours,
                usedSlots: taskCount,
                availableSlots,
            };
        }

        /**
         * Calculate slot status
         * @returns {Object} Slot status data
         */
        calculateSlotStatus() {
            const characterInfo = dataManager.characterData?.characterInfo;
            if (!characterInfo) {
                return { error: i18n.t('taskStatistics.characterInfoNotAvailable') };
            }

            const unreadTaskCount = characterInfo.unreadTaskCount || 0;
            const activeTaskCount = this.getActiveTasks().length;

            return {
                used: unreadTaskCount + activeTaskCount,
                total: characterInfo.taskSlotCap,
                unread: unreadTaskCount,
                active: activeTaskCount,
            };
        }

        /**
         * Calculate aggregated rewards summary across all active tasks
         * @returns {Object} Rewards summary
         */
        async calculateRewardsSummary() {
            const activeTasks = this.getActiveTasks();

            let totalCoins = 0;
            let totalTokens = 0;
            const taskDetails = [];

            for (const quest of activeTasks) {
                let coinReward = 0;
                let tokenReward = 0;

                if (quest.itemRewardsJSON) {
                    try {
                        const rewards = JSON.parse(quest.itemRewardsJSON);
                        for (const reward of rewards) {
                            if (reward.itemHrid === '/items/coin') {
                                coinReward = reward.count;
                            } else if (reward.itemHrid === '/items/task_token') {
                                tokenReward = reward.count;
                            }
                        }
                    } catch (error) {
                        console.error('[TaskStatistics] Failed to parse itemRewardsJSON:', error);
                    }
                }

                totalCoins += coinReward;
                totalTokens += tokenReward;

                const isCombat = quest.type === '/quest_type/monster';
                const actionHrid = quest.actionHrid || '';
                const monsterHrid = quest.monsterHrid || '';

                let taskName = '';
                if (isCombat && monsterHrid) {
                    const monsterDetails = dataManager.getInitClientData()?.combatMonsterDetailMap?.[monsterHrid];
                    taskName = getMonsterName(monsterHrid, monsterDetails?.name || monsterHrid.split('/').pop());
                } else if (actionHrid) {
                    const actionDetails = dataManager.getInitClientData()?.actionDetailMap?.[actionHrid];
                    taskName = getActionName(actionHrid, actionDetails?.name || actionHrid.split('/').pop());
                }

                // Calculate action profit for non-combat tasks
                let actionProfit = null;
                let completionSeconds = null;

                if (!isCombat && actionHrid) {
                    try {
                        // Locale-independent quest info straight from the quest data
                        const questInfo = {
                            actionHrid: quest.actionHrid || null,
                            monsterHrid: quest.monsterHrid || null,
                        };

                        const actionDetails = dataManager.getInitClientData()?.actionDetailMap?.[actionHrid];
                        if (actionDetails) {
                            // Build description in format "Skill - Action Name" as a text fallback
                            const skillName = actionDetails.type?.split('/').pop() || '';
                            const formattedSkill =
                                skillName.charAt(0).toUpperCase() + skillName.slice(1).replace(/_/g, ' ');
                            const actionName = actionDetails.name;
                            const description = `${formattedSkill} - ${actionName}`;

                            const taskData = {
                                description,
                                coinReward,
                                taskTokenReward: tokenReward,
                                quantity: quest.goalCount,
                                currentProgress: quest.currentCount || 0,
                            };
                            const profitData = await calculateTaskProfit(taskData, questInfo);
                            if (profitData && profitData.action) {
                                actionProfit = profitData.action.totalValue || profitData.action.totalProfit || 0;
                                completionSeconds = calculateTaskCompletionSeconds(profitData);
                            }
                        }
                    } catch (error) {
                        console.error('[TaskStatistics] Failed to calculate profit for task:', taskName, error);
                    }
                }

                taskDetails.push({
                    name: taskName,
                    isCombat,
                    coinReward,
                    tokenReward,
                    actionProfit,
                    completionSeconds,
                    goalCount: quest.goalCount,
                    currentCount: quest.currentCount || 0,
                });
            }

            const tokenValue = calculateTaskTokenValue();
            const rewardValue = calculateTaskRewardValue(totalCoins, totalTokens);

            let totalActionProfit = 0;
            let totalCompletionSeconds = 0;
            let hasActionProfit = false;

            for (const detail of taskDetails) {
                if (detail.actionProfit !== null) {
                    totalActionProfit += detail.actionProfit;
                    hasActionProfit = true;
                }
                if (detail.completionSeconds !== null) {
                    totalCompletionSeconds += detail.completionSeconds;
                }
            }

            return {
                totalCoins,
                totalTokens,
                tokenValue,
                rewardValue,
                totalActionProfit: hasActionProfit ? totalActionProfit : null,
                totalCompletionSeconds: totalCompletionSeconds > 0 ? totalCompletionSeconds : null,
                combinedTotal: rewardValue.total + (hasActionProfit ? totalActionProfit : 0),
                taskDetails,
            };
        }

        /**
         * Create a section card element
         * @param {string} titleText - Section title
         * @returns {HTMLElement} Section container
         */
        createSection(titleText) {
            const section = document.createElement('div');
            section.style.cssText = `
            background: #2a2a2a;
            border: 1px solid #3a3a3a;
            border-radius: 6px;
            padding: 12px;
            margin-bottom: 12px;
        `;

            const sectionTitle = document.createElement('div');
            sectionTitle.textContent = titleText;
            sectionTitle.style.cssText = `
            color: ${config.COLOR_ACCENT};
            font-size: 14px;
            font-weight: bold;
            margin-bottom: 8px;
        `;
            section.appendChild(sectionTitle);

            return section;
        }

        /**
         * Create a row with label and value
         * @param {string} label - Row label
         * @param {string} value - Row value
         * @param {string} valueColor - Value text color
         * @returns {HTMLElement} Row element
         */
        createRow(label, value, valueColor = config.COLOR_TEXT_PRIMARY) {
            const row = document.createElement('div');
            row.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 3px 0;
            font-size: 13px;
        `;

            const labelSpan = document.createElement('span');
            labelSpan.textContent = label;
            labelSpan.style.color = config.COLOR_TEXT_SECONDARY;

            const valueSpan = document.createElement('span');
            valueSpan.textContent = value;
            valueSpan.style.color = valueColor;

            row.appendChild(labelSpan);
            row.appendChild(valueSpan);

            return row;
        }

        /**
         * Create overflow time section
         * @param {Object} overflow - Overflow data
         * @param {string} [textColor] - Value text color
         * @returns {HTMLElement} Section element
         */
        createOverflowSection(overflow, textColor) {
            const section = this.createSection(i18n.t('taskStatistics.taskSlotsHeader'));

            if (overflow.error) {
                section.appendChild(this.createRow(i18n.t('marketHistory.columnStatus'), overflow.error, config.COLOR_LOSS));
                return section;
            }

            section.appendChild(
                this.createRow(
                    i18n.t('taskStatistics.slotsUsedLabel'),
                    `${overflow.usedSlots} / ${overflow.taskSlotCap}`,
                    textColor
                )
            );
            section.appendChild(
                this.createRow(i18n.t('taskStatistics.availableLabel'), `${overflow.availableSlots}`, textColor)
            );
            section.appendChild(
                this.createRow(
                    i18n.t('labSim.buffCooldown'),
                    i18n.t('taskStatistics.cooldownPerTaskValue', { hours: overflow.taskCooldownHours }),
                    config.COLOR_TEXT_SECONDARY
                )
            );

            if (overflow.isOverflowing) {
                section.appendChild(
                    this.createRow(i18n.t('marketHistory.columnStatus'), i18n.t('taskStatistics.tasksFullMessage'), config.COLOR_LOSS)
                );
            } else {
                const overflowTimeStr = formatters_js.timeReadable(overflow.msUntilOverflow / 1000);
                const overflowDateStr = formatters_js.formatDateTime(overflow.overflowDate);
                section.appendChild(this.createRow(i18n.t('taskStatistics.fullInLabel'), overflowTimeStr, config.COLOR_INFO));
                section.appendChild(
                    this.createRow(i18n.t('taskStatistics.fullAtLabel'), overflowDateStr, config.COLOR_TEXT_SECONDARY)
                );
            }

            return section;
        }

        /**
         * Create rewards summary section
         * @param {Object} rewards - Rewards data
         * @param {string} [textColor] - Value text color
         * @returns {HTMLElement} Section element
         */
        createRewardsSection(rewards, textColor) {
            const section = this.createSection(i18n.t('taskStatistics.expectedRewardsHeader'));

            section.appendChild(
                this.createRow(i18n.t('taskStatistics.totalCoinsLabel'), formatters_js.formatKMB(rewards.totalCoins), config.COLOR_GOLD)
            );
            section.appendChild(
                this.createRow(i18n.t('taskStatistics.totalTaskTokensLabel'), String(rewards.totalTokens), textColor)
            );

            if (!rewards.rewardValue.error) {
                const tokenValueStr = i18n.t('taskStatistics.tokenValueEachSuffix', {
                    value: formatters_js.formatKMB(Math.round(rewards.rewardValue.breakdown.tokenValue)),
                });
                section.appendChild(
                    this.createRow(i18n.t('taskStatistics.tokenValueLabel'), tokenValueStr, config.COLOR_TEXT_SECONDARY)
                );
                section.appendChild(
                    this.createRow(
                        i18n.t('taskStatistics.tokensValueLabel'),
                        formatters_js.formatKMB(Math.round(rewards.rewardValue.taskTokens)),
                        config.COLOR_PROFIT
                    )
                );
                section.appendChild(
                    this.createRow(
                        i18n.t('taskStatistics.purpleGiftLabel'),
                        formatters_js.formatKMB(Math.round(rewards.rewardValue.purpleGift)),
                        config.COLOR_ESSENCE
                    )
                );

                appendSeparator(section);

                section.appendChild(
                    this.createRow(
                        i18n.t('taskStatistics.totalRewardValueLabel'),
                        formatters_js.formatKMB(Math.round(rewards.rewardValue.total)),
                        config.COLOR_ACCENT
                    )
                );
            } else {
                section.appendChild(
                    this.createRow(
                        i18n.t('taskStatistics.tokenValueLabel'),
                        i18n.t('taskProfitDisplay.loadingEllipsis'),
                        config.COLOR_TEXT_SECONDARY
                    )
                );
            }

            return section;
        }

        /**
         * Create action profit section with per-task breakdown
         * @param {Object} rewards - Rewards data with task details
         * @returns {HTMLElement} Section element
         */
        createActionProfitSection(rewards) {
            const section = this.createSection(this.notApplicableHeader(i18n.t('taskStatistics.actionProfitHeader')));

            // Combat tasks cannot produce action profit; they are represented by the
            // header suffix instead of individual N/A rows.
            const nonCombatDetails = rewards.taskDetails.filter((detail) => !detail.isCombat);

            const profitRow = (name, profit) => {
                if (profit === null)
                    return this.createRow(name, i18n.t('combatSimUi.notAvailableLabel'), config.COLOR_TEXT_SECONDARY);
                return this.createRow(
                    name,
                    formatters_js.formatKMB(Math.round(profit)),
                    profit >= 0 ? config.COLOR_PROFIT : config.COLOR_LOSS
                );
            };
            for (const detail of nonCombatDetails) section.appendChild(profitRow(detail.name, detail.actionProfit));

            if (nonCombatDetails.length === 0) return section;

            // Separator and total
            appendSeparator(section);

            section.appendChild(profitRow(i18n.t('taskStatistics.totalActionProfitLabel'), rewards.totalActionProfit));

            appendSeparator(section);

            section.appendChild(
                this.createRow(
                    i18n.t('taskStatistics.combinedTotalLabel'),
                    formatters_js.formatKMB(Math.round(rewards.combinedTotal)),
                    config.COLOR_ACCENT
                )
            );

            return section;
        }

        /**
         * Create completion time section
         * @param {Object} rewards - Rewards data with task details
         * @param {string} [textColor] - Value text color
         * @returns {HTMLElement} Section element
         */
        createCompletionTimeSection(rewards, textColor) {
            const section = this.createSection(this.notApplicableHeader(i18n.t('taskStatistics.completionTimeHeader')));

            // Combat tasks cannot produce completion time estimates; they are represented
            // by the header suffix instead of individual N/A rows.
            const nonCombatDetails = rewards.taskDetails.filter((detail) => !detail.isCombat);

            for (const detail of nonCombatDetails) {
                const timeStr =
                    detail.completionSeconds !== null
                        ? formatters_js.timeReadable(detail.completionSeconds)
                        : i18n.t('combatSimUi.notAvailableLabel');

                const progressStr =
                    detail.currentCount > 0
                        ? i18n.t('taskStatistics.progressSuffix', { current: detail.currentCount, goal: detail.goalCount })
                        : '';

                section.appendChild(this.createRow(detail.name + progressStr, timeStr, textColor));
            }

            if (nonCombatDetails.length === 0) return section;

            // Separator and total
            appendSeparator(section);

            const totalTimeStr =
                rewards.totalCompletionSeconds !== null
                    ? formatters_js.timeReadable(rewards.totalCompletionSeconds)
                    : i18n.t('combatSimUi.notAvailableLabel');

            section.appendChild(this.createRow(i18n.t('taskStatistics.totalNonCombatLabel'), totalTimeStr, config.COLOR_INFO));

            return section;
        }

        /**
         * Create per-zone combat task progress section: for every zone with at least one active
         * combat task, shows the total fights needed to clear everything there and the time that
         * will take. Clicking a row navigates to that zone with the fight count pre-filled.
         * @param {Array<Object>} zoneProgress - Per-zone progress data from computeAllZoneProgress()
         * @param {string} [textColor] - Value text color
         * @returns {HTMLElement} Section element
         */
        createZoneProgressSection(zoneProgress, textColor) {
            const section = this.createSection(i18n.t('taskStatistics.zoneProgressHeader'));
            // Full-width row in the popup grid: values are long and rows are clickable
            section.style.gridColumn = '1 / -1';

            for (const zone of zoneProgress) {
                const timeStr = Number.isFinite(zone.hoursNeeded)
                    ? formatters_js.timeReadable(Math.round(zone.hoursNeeded * 3600))
                    : '???';
                const fightsStr = Number.isFinite(zone.fightsNeeded) ? formatters_js.formatKMB(zone.fightsNeeded) : '???';
                const value = i18n.t('taskStatistics.zoneProgressRowValue', {
                    fights: fightsStr,
                    percentSuffix: formatPercentileSuffix(zone.percentile),
                    time: timeStr,
                    bottleneckName: zone.bottleneckName,
                });

                const row = this.createRow(zone.zoneName, value, textColor);
                const medianHint = createMedianHint(zone);
                if (medianHint) row.lastChild.appendChild(medianHint);
                row.style.cursor = 'pointer';
                row.onclick = () => {
                    this.closePopup();
                    const game = findActionNavigator();
                    if (!game) return;
                    // The combat page only opens the zone-select window for monster-based jumps;
                    // handleGoToAction merely switches to the combat tab without opening anything.
                    const anchor = zone.anchor;
                    if (typeof game.handleGoToMonster === 'function' && anchor) {
                        const count = anchor.isBoss
                            ? Math.max(1, Math.round(zone.fightsNeeded / (anchor.battlesPerBoss || 10)))
                            : Math.round(zone.fightsNeeded);
                        game.handleGoToMonster(anchor.monsterHrid, count);
                        return;
                    }
                    const numActions = Number.isFinite(zone.fightsNeeded) ? Math.round(zone.fightsNeeded) : undefined;
                    game.handleGoToAction(zone.zoneHrid, numActions);
                };
                section.appendChild(row);
            }

            return section;
        }

        /**
         * Close the statistics popup
         */
        closePopup() {
            this.sections = {};
            if (this.overlay) {
                this.overlay.remove();
                this.overlay = null;
            }
        }

        /**
         * Disable and cleanup
         */
        disable() {
            this.closePopup();
            this.removeButton();

            this.unregisterHandlers.forEach((unregister) => unregister());
            this.unregisterHandlers = [];

            this.isInitialized = false;
        }
    }

    const taskStatistics = new TaskStatistics();

    taskStatistics.setupSettingListener();

    /**
     * Task Claim Collector
     * Adds a "Claim Reward" proxy button to the task panel header next to the
     * "Highlight Task Items" button. One user click triggers one real click on the
     * first available Claim Reward button in the task list. React manages the original
     * buttons normally; this feature only reads and forwards clicks.
     */


    const PROXY_BTN_ID = 'mwi-claim-proxy-btn';
    const CLAIM_BTN_SELECTOR = 'button.Button_button__1Fe9z.Button_buy__3s24l';

    class TaskClaimCollector {
        constructor() {
            this.initialized = false;
            this.unregisterObserver = null;
            this.mutationObserver = null;
            this.proxyButton = null;
        }

        initialize() {
            if (this.initialized) return;
            if (!config.getSetting('taskClaimCollector')) return;

            this.unregisterObserver = domObserver.onClass(
                'TaskClaimCollector',
                'TasksPanel_taskSlotCount',
                (headerElement) => this._onTaskPanelAppeared(headerElement)
            );

            this.initialized = true;
        }

        _onTaskPanelAppeared(headerElement) {
            const taskList = document.querySelector(selectors_js.GAME.TASK_LIST);
            if (!taskList) return;

            this._ensureProxyButton(headerElement);
            this._updateProxyButton(taskList);

            if (this.mutationObserver) {
                this.mutationObserver.disconnect();
            }

            this.mutationObserver = new MutationObserver(() => {
                const list = document.querySelector(selectors_js.GAME.TASK_LIST);
                if (list) this._updateProxyButton(list);
            });

            this.mutationObserver.observe(taskList, { childList: true, subtree: true });
        }

        /**
         * Create the proxy button in the task panel header after "Highlight Task Items".
         */
        _ensureProxyButton(headerElement) {
            if (document.getElementById(PROXY_BTN_ID)) return;

            this.proxyButton = document.createElement('button');
            this.proxyButton.id = PROXY_BTN_ID;
            this.proxyButton.className = 'Button_button__1Fe9z Button_small__3fqC7';
            this.proxyButton.style.cssText = 'margin-left: 8px; min-width: 130px;';
            this.proxyButton.addEventListener('click', () => this._claimNext());

            const highlightBtn = headerElement.querySelector('[data-mwi-task-highlight]');
            if (highlightBtn) {
                highlightBtn.after(this.proxyButton);
            } else {
                headerElement.appendChild(this.proxyButton);
            }
        }

        /**
         * Update the proxy button label and visibility based on how many claims are available.
         */
        _updateProxyButton(taskList) {
            if (!this.proxyButton) return;

            const count = this._getClaimableButtons(taskList).length;
            if (count > 0) {
                this.proxyButton.textContent =
                    count > 1
                        ? i18n.t('taskClaimCollector.claimRewardWithCount', { count })
                        : i18n.t('taskClaimCollector.claimReward');
                this.proxyButton.style.display = '';
            } else {
                this.proxyButton.style.display = 'none';
            }
        }

        /**
         * Return all enabled Claim Reward buttons in the task list.
         */
        _getClaimableButtons(taskList) {
            // The button label is localized by the game (zh: 领取奖励), so match both.
            const claimLabels = new Set(['Claim Reward', translateGameName('randomTask', 'claimReward', 'Claim Reward')]);
            return Array.from(taskList.querySelectorAll(CLAIM_BTN_SELECTOR)).filter(
                (btn) => claimLabels.has(btn.textContent.trim()) && !btn.disabled
            );
        }

        /**
         * Click the first available claim button in the task list.
         */
        _claimNext() {
            const taskList = document.querySelector(selectors_js.GAME.TASK_LIST);
            if (!taskList) return;

            const claimable = this._getClaimableButtons(taskList);
            if (claimable.length > 0) {
                claimable[0].click();
            }
        }

        disable() {
            if (this.mutationObserver) {
                this.mutationObserver.disconnect();
                this.mutationObserver = null;
            }

            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }

            if (this.proxyButton) {
                this.proxyButton.remove();
                this.proxyButton = null;
            }

            this.initialized = false;
        }
    }

    const taskClaimCollector = new TaskClaimCollector();

    /**
     * Task Auto-Reroll Reminder
     * Highlights tasks that the user wants to reroll with a red/orange indicator.
     * Inverse of task reroll protection — instead of preventing rerolls,
     * it reminds the user to reroll unwanted tasks.
     *
     * Per-character configuration stored in IndexedDB.
     */


    const STORAGE_KEY_PREFIX$1 = 'taskAutoRerollHrids';
    const SKILL_STORAGE_KEY_PREFIX = 'taskAutoRerollSkillTypes';

    class TaskAutoReroll {
        constructor() {
            this.isInitialized = false;
            this.autoRerollHrids = new Set();
            this.autoRerollSkillTypes = new Set();
            this.unregisterHandlers = [];
        }

        async initialize() {
            if (this.isInitialized) return;
            if (!config.getSetting('taskAutoReroll')) return;

            this.isInitialized = true;

            const saved = await storage.getJSON(getCharacterScopedKey(STORAGE_KEY_PREFIX$1), 'settings', []);
            this.autoRerollHrids = new Set(saved);

            const savedSkills = await storage.getJSON(getCharacterScopedKey(SKILL_STORAGE_KEY_PREFIX), 'settings', []);
            this.autoRerollSkillTypes = new Set(savedSkills);

            this.unregisterHandlers.push(watchTaskCards('TaskAutoReroll', this));

            const unregisterPanel = domObserver.onClass('TaskAutoReroll-Panel', 'TasksPanel_taskSlotCount', (panel) => {
                this._injectConfigButton(panel);
            });
            this.unregisterHandlers.push(unregisterPanel);
        }

        _processAllCards() {
            processTaskCards(this);
        }

        _injectConfigButton(panel) {
            const btn = addTaskConfigButton(panel, 'mwi-task-autoreroll-btn', i18n.t('taskAutoReroll.configTooltip'), () =>
                this.openConfigPopup()
            );
            if (btn) btn.textContent = '🎯';
        }

        /**
         * Returns true if the given quest should be flagged for reroll — either its exact HRID was
         * individually added, or its action's skill type has a "select all <Skill>" rule active.
         * Resolved live against current game data so an action added by a future game update is
         * automatically covered.
         * @param {Object|null} quest
         * @returns {boolean}
         * @private
         */
        _isQuestFlagged(quest) {
            const hrid = quest?.actionHrid || quest?.monsterHrid || '';
            if (hrid && this.autoRerollHrids.has(hrid)) return true;
            if (!quest?.actionHrid || this.autoRerollSkillTypes.size === 0) return false;
            const skillType = getActionSkillType(quest.actionHrid, dataManager.getInitClientData());
            return skillType !== null && this.autoRerollSkillTypes.has(skillType);
        }

        _processTaskCard(taskCard, pass) {
            const quest = this._getQuestFromCard(taskCard, pass);
            const shouldReroll = this._isQuestFlagged(quest);

            // Write this feature's own signal; repaintTaskCard resolves the final border/badge
            // considering Task Reroll Protection and Task Token Threshold too — a manual reroll-list
            // match always wins the red border/badge, even over manual protection's green border.
            if (shouldReroll) setAutoRerollRule(taskCard, this);
            taskCard.dataset.mwiAutoReroll = shouldReroll ? '1' : '';
            repaintTaskCard(taskCard);
        }

        _getQuestFromCard(taskCard, pass) {
            return getRerollQuest(taskCard, pass);
        }

        async toggleHrid(hrid) {
            if (this.autoRerollHrids.has(hrid)) {
                this.autoRerollHrids.delete(hrid);
            } else {
                this.autoRerollHrids.add(hrid);
            }
            await this._save();
            this._processAllCards();
            return this.autoRerollHrids.has(hrid);
        }

        async toggleSkillType(skillType) {
            if (this.autoRerollSkillTypes.has(skillType)) {
                this.autoRerollSkillTypes.delete(skillType);
            } else {
                this.autoRerollSkillTypes.add(skillType);
            }
            await this._saveSkillTypes();
            this._processAllCards();
            return this.autoRerollSkillTypes.has(skillType);
        }

        async _save() {
            await storage.setJSON(
                getCharacterScopedKey(STORAGE_KEY_PREFIX$1),
                Array.from(this.autoRerollHrids),
                'settings',
                true
            );
        }

        async _saveSkillTypes() {
            await storage.setJSON(
                getCharacterScopedKey(SKILL_STORAGE_KEY_PREFIX),
                Array.from(this.autoRerollSkillTypes),
                'settings',
                true
            );
        }

        openConfigPopup() {
            if (this.closeConfigPopup) {
                this.closeConfigPopup();
                return;
            }

            const gameData = dataManager.getInitClientData();
            if (!gameData) return;

            const { items, zoneMonsters } = getRerollTargets(gameData);

            const popup = document.createElement('div');
            popup.id = 'mwi-task-autoreroll-popup';
            popup.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: 99999;
            background: rgba(10, 10, 20, 0.97);
            border: 2px solid rgba(239, 68, 68, 0.5);
            border-radius: 10px;
            width: 400px;
            max-height: 500px;
            display: flex;
            flex-direction: column;
            font-family: 'Segoe UI', sans-serif;
            color: #e0e0e0;
            font-size: 13px;
            box-shadow: 0 8px 24px rgba(0,0,0,0.6);
        `;

            const header = document.createElement('div');
            header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 10px 14px;
            border-bottom: 1px solid rgba(239, 68, 68, 0.3);
            flex-shrink: 0;
        `;
            header.innerHTML = `
            <span style="font-weight:700; font-size:14px; color:#ef4444;">${i18n.t('taskAutoReroll.autoRerollListTitle')}</span>
            <button id="mwi-task-autoreroll-close" style="
                background:none; border:none; color:#aaa; font-size:22px;
                cursor:pointer; padding:0; line-height:1;">\u00d7</button>
        `;

            const searchDiv = document.createElement('div');
            searchDiv.style.cssText = 'padding: 8px 14px; flex-shrink: 0;';
            const searchInput = document.createElement('input');
            searchInput.type = 'search';
            searchInput.placeholder = i18n.t('taskAutoReroll.searchPlaceholder');
            searchInput.style.cssText = `
            width: 100%;
            padding: 6px 10px;
            background: rgba(255,255,255,0.06);
            border: 1px solid rgba(255,255,255,0.15);
            border-radius: 6px;
            color: #e0e0e0;
            font-size: 13px;
            font-family: inherit;
            outline: none;
        `;
            searchDiv.appendChild(searchInput);

            // Skill bulk-select bar — "select all <Skill>" toggles, live against current game data
            const skillCounts = countActionsBySkillType(gameData);
            const skillBar = document.createElement('div');
            skillBar.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px; padding:0 14px 8px; flex-shrink:0;';
            const renderSkillBar = () => {
                skillBar.innerHTML = Object.entries(TASK_SKILL_TYPES)
                    .map(([skillType, label]) => {
                        const active = this.autoRerollSkillTypes.has(skillType);
                        const count = skillCounts[skillType] || 0;
                        return `<span data-skill="${skillType}" style="
                        cursor:pointer; user-select:none; font-size:11px; padding:3px 8px; border-radius:12px;
                        background:${active ? 'rgba(239,68,68,0.25)' : 'rgba(255,255,255,0.06)'};
                        border:1px solid ${active ? '#ef4444' : 'rgba(255,255,255,0.15)'};
                        color:${active ? '#e0e0e0' : '#aaa'};
                    ">${label} (${count})</span>`;
                    })
                    .join('');
                skillBar.querySelectorAll('[data-skill]').forEach((chip) => {
                    chip.addEventListener('click', async () => {
                        await this.toggleSkillType(chip.dataset.skill);
                        renderSkillBar();
                        renderList(searchInput.value.trim());
                    });
                });
            };
            renderSkillBar();

            const listContainer = document.createElement('div');
            listContainer.style.cssText = 'flex: 1; overflow-y: auto; padding: 4px 14px;';

            const renderList = (query) => {
                const lower = query.toLowerCase();
                const filtered = query
                    ? items.filter((i) => i.name.toLowerCase().includes(lower))
                    : items.filter((i) => {
                          if (i.isZone) {
                              return zoneMonsters[i.hrid]?.some((m) => this.autoRerollHrids.has(m));
                          }
                          if (this.autoRerollHrids.has(i.hrid)) return true;
                          const skillType = getActionSkillType(i.hrid, gameData);
                          return skillType !== null && this.autoRerollSkillTypes.has(skillType);
                      });

                let html = '';
                if (!query && filtered.length === 0) {
                    html = `<div style="color:#666; text-align:center; padding:20px 0;">${i18n.t('taskAutoReroll.noAutoRerollTasksMessage')}</div>`;
                }

                for (const item of filtered.slice(0, 50)) {
                    let checkmark, checkColor, nameColor, typeLabel;

                    if (item.isZone) {
                        const monsters = zoneMonsters[item.hrid] || [];
                        const markedCount = monsters.filter((m) => this.autoRerollHrids.has(m)).length;
                        const allMarked = markedCount === monsters.length;
                        checkmark = allMarked ? '\u2713' : markedCount > 0 ? '~' : '';
                        checkColor = markedCount > 0 ? '#ef4444' : '#444';
                        nameColor = markedCount > 0 ? '#e0e0e0' : '#aaa';
                        typeLabel = i18n.t('taskAutoReroll.zoneTypeLabel', { count: monsters.length });
                    } else {
                        const isMarked = this.autoRerollHrids.has(item.hrid);
                        const skillType = getActionSkillType(item.hrid, gameData);
                        const viaSkill = !isMarked && skillType !== null && this.autoRerollSkillTypes.has(skillType);
                        checkmark = isMarked ? '\u2713' : viaSkill ? '\u{1F512}' : '';
                        checkColor = isMarked || viaSkill ? '#ef4444' : '#444';
                        nameColor = isMarked || viaSkill ? '#e0e0e0' : '#aaa';
                        typeLabel = getTaskTypeLabel(item.type);
                    }

                    const borderColor = item.isZone ? '#2a2a4e' : '#1a1a2e';
                    html += `<div data-hrid="${item.hrid}" ${item.isZone ? 'data-zone="1"' : ''} style="
                    display:flex; align-items:center; gap:8px; padding:5px 4px;
                    cursor:pointer; border-bottom:1px solid ${borderColor};
                    transition: background 0.1s;
                " onmouseover="this.style.background='rgba(255,255,255,0.04)'"
                   onmouseout="this.style.background=''">
                    <span style="width:18px; text-align:center; color:${checkColor}; font-weight:700;">${checkmark}</span>
                    <span style="flex:1; color:${nameColor};">${item.name}</span>
                    <span style="color:#666; font-size:11px;">${typeLabel}</span>
                </div>`;
                }

                if (filtered.length > 50) {
                    html += `<div style="color:#666; text-align:center; padding:8px;">${i18n.t('taskAutoReroll.moreResultsRefineSearch', { count: filtered.length - 50 })}</div>`;
                }

                listContainer.innerHTML = html;

                listContainer.querySelectorAll('[data-hrid]').forEach((row) => {
                    row.addEventListener('click', async () => {
                        if (row.dataset.zone === '1') {
                            const monsters = zoneMonsters[row.dataset.hrid] || [];
                            const allMarked = monsters.every((m) => this.autoRerollHrids.has(m));
                            for (const m of monsters) {
                                if (allMarked) {
                                    this.autoRerollHrids.delete(m);
                                } else {
                                    this.autoRerollHrids.add(m);
                                }
                            }
                            await this._save();
                            this._processAllCards();
                        } else {
                            await this.toggleHrid(row.dataset.hrid);
                        }
                        renderList(searchInput.value.trim());
                    });
                });
            };

            let searchTimeout;
            searchInput.addEventListener('input', () => {
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => renderList(searchInput.value.trim()), 150);
            });

            popup.appendChild(header);
            popup.appendChild(searchDiv);
            popup.appendChild(skillBar);
            popup.appendChild(listContainer);
            document.body.appendChild(popup);

            renderList('');
            searchInput.focus();

            this.closeConfigPopup = attachTaskBackdrop(popup, '#mwi-task-autoreroll-close', () => {
                clearTimeout(searchTimeout);
                this.closeConfigPopup = null;
            });
        }

        disable() {
            this.closeConfigPopup?.();
            document.querySelectorAll('.mwi-task-autoreroll-btn').forEach((btn) => btn.remove());
            for (const unregister of this.unregisterHandlers) {
                unregister();
            }
            this.unregisterHandlers = [];

            const cards = document.querySelectorAll('[class*="RandomTask_randomTask"]');
            for (const card of cards) {
                card.dataset.mwiAutoReroll = '';
                repaintTaskCard(card);
            }

            this.isInitialized = false;
        }
    }

    const taskAutoReroll = new TaskAutoReroll();

    var taskAutoReroll$1 = {
        name: 'Task Auto-Reroll Reminder',
        initialize: async () => {
            await taskAutoReroll.initialize();
        },
        cleanup: () => {
            taskAutoReroll.disable();
        },
        disable: () => {
            taskAutoReroll.disable();
        },
    };

    /**
     * Task Token Threshold
     * Flags visible tasks whose Task Token reward crosses a configurable cutoff (below or above)
     * with the same red-outline/badge reminder used by the manual Task Auto-Reroll list — but
     * computed automatically per task instance instead of a hand-curated HRID list, since token
     * reward varies per task instance rather than per action/monster.
     *
     * Never clicks or rerolls anything automatically — purely a visual classification aid.
     * Per-character configuration stored in IndexedDB.
     */


    const THRESHOLD_STORAGE_KEY_PREFIX = 'taskTokenThreshold_value';
    const DIRECTION_STORAGE_KEY_PREFIX = 'taskTokenThreshold_direction';
    class TaskTokenThreshold {
        constructor() {
            this.isInitialized = false;
            this.threshold = null;
            this.direction = 'below';
            this.unregisterHandlers = [];
            this.itemSpriteUrl = null;
        }

        async initialize() {
            if (this.isInitialized) return;
            if (!config.getSetting('taskTokenThreshold')) return;

            this.isInitialized = true;

            // Pre-fetch the items sprite URL so the config button's Task Token icon is ready by
            // the time the panel renders, rather than relying on an emoji glyph that some embedded
            // browsers (e.g. Steam's client) may not have a font for.
            const spriteUrls = await assetManifest.fetchManifest();
            this.itemSpriteUrl = spriteUrls.items || null;

            this.threshold = await storage.get(getCharacterScopedKey(THRESHOLD_STORAGE_KEY_PREFIX), 'settings', null);

            const savedDirection = await storage.get(
                getCharacterScopedKey(DIRECTION_STORAGE_KEY_PREFIX),
                'settings',
                'below'
            );
            this.direction = savedDirection === 'above' ? 'above' : 'below';

            this.unregisterHandlers.push(watchTaskCards('TaskTokenThreshold', this));

            const unregisterPanel = domObserver.onClass('TaskTokenThreshold-Panel', 'TasksPanel_taskSlotCount', (panel) => {
                this._injectConfigButton(panel);
            });
            this.unregisterHandlers.push(unregisterPanel);

            this._processAllCards();
        }

        /**
         * Process all visible task cards.
         * @private
         */
        _processAllCards() {
            processTaskCards(this);
        }

        /**
         * Inject a config button into the task panel header.
         * @param {HTMLElement} panel - The TasksPanel_taskSlotCount element
         * @private
         */
        _injectConfigButton(panel) {
            const btn = addTaskConfigButton(
                panel,
                'mwi-task-token-threshold-btn',
                i18n.t('taskTokenThreshold.configureButtonTitle'),
                () => this.openConfigPopup()
            );
            if (!btn) return;
            btn.style.display = 'inline-flex';
            btn.style.alignItems = 'center';

            if (this.itemSpriteUrl) {
                const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                svg.setAttribute('width', '16');
                svg.setAttribute('height', '16');
                svg.setAttribute('viewBox', '0 0 1024 1024');
                const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
                const href = `${this.itemSpriteUrl}#task_token`;
                use.setAttribute('href', href);
                use.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', href);
                svg.appendChild(use);
                btn.appendChild(svg);
            } else {
                btn.textContent = '\u{1FA99}';
            }
        }

        qualifiesNow(card) {
            if (this.threshold === null) return false;
            const data = taskProfitDisplay.parseTaskData(card);
            return Boolean(data && this._matchesThreshold(data.taskTokenReward));
        }

        _matchesThreshold(reward) {
            return this.direction === 'above' ? reward > this.threshold : reward < this.threshold;
        }

        /**
         * Process a single task card — classify it against the configured token threshold.
         * @param {HTMLElement} taskCard
         * @private
         */
        _processTaskCard(taskCard, pass) {
            if (this.threshold === null) {
                taskCard.dataset.mwiTokenFlag = '';
                repaintTaskCard(taskCard);
                return;
            }

            const data = taskProfitDisplay.parseTaskData(taskCard, pass);
            if (!data) return;

            const qualifies = this._matchesThreshold(data.taskTokenReward);

            // Write this feature's own signal; repaintTaskCard resolves the final border/badge
            // considering Task Reroll Protection and Task Auto-Reroll Reminder too — qualifying here
            // always wins the red border/badge, even over manual protection's green border.
            if (qualifies) setTokenRule(taskCard, this);
            taskCard.dataset.mwiTokenFlag = qualifies ? '1' : '';
            taskCard.dataset.mwiTokenFlagText =
                this.direction === 'above' ? i18n.t('taskTokenThreshold.highTokensFlag') : i18n.t('taskTokenThreshold.lowTokensFlag');
            repaintTaskCard(taskCard);
        }

        /**
         * Set and persist the token threshold and direction, then re-process all visible cards.
         * @param {number|null} value
         * @param {'below'|'above'} [direction]
         */
        async setThreshold(value, direction = this.direction) {
            this.threshold = value;
            this.direction = direction === 'above' ? 'above' : 'below';
            await storage.set(getCharacterScopedKey(THRESHOLD_STORAGE_KEY_PREFIX), value, 'settings', true);
            await storage.set(getCharacterScopedKey(DIRECTION_STORAGE_KEY_PREFIX), this.direction, 'settings', true);
            this._processAllCards();
        }

        /**
         * Open the configuration popup for setting the token threshold.
         */
        openConfigPopup() {
            if (this.closeConfigPopup) {
                this.closeConfigPopup();
                return;
            }

            const popup = document.createElement('div');
            popup.id = 'mwi-task-token-threshold-popup';
            popup.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: 99999;
            background: rgba(10, 10, 20, 0.97);
            border: 2px solid rgba(239, 68, 68, 0.5);
            border-radius: 10px;
            width: 320px;
            font-family: 'Segoe UI', sans-serif;
            color: #e0e0e0;
            font-size: 13px;
            box-shadow: 0 8px 24px rgba(0,0,0,0.6);
        `;

            const header = document.createElement('div');
            header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 10px 14px;
            border-bottom: 1px solid rgba(239, 68, 68, 0.3);
        `;
            header.innerHTML = `
            <span style="font-weight:700; font-size:14px; color:#ef4444;">${i18n.t('taskTokenThreshold.popupTitle')}</span>
            <button id="mwi-task-token-threshold-close" style="
                background:none; border:none; color:#aaa; font-size:22px;
                cursor:pointer; padding:0; line-height:1;">×</button>
        `;

            const body = document.createElement('div');
            body.style.cssText = 'padding: 12px 14px; display:flex; flex-direction:column; gap:10px;';
            body.innerHTML = `
            <div style="color:#aaa;">${i18n.t('taskTokenThreshold.description')}</div>
            <div style="display:flex; align-items:center; gap:8px;">
                <select id="mwi-token-threshold-direction" style="
                    padding: 4px 6px;
                    background: rgba(255,255,255,0.08);
                    border: 1px solid rgba(255,255,255,0.2);
                    border-radius: 4px;
                    color: #e0e0e0;
                    font-size: 13px;
                    font-family: inherit;
                    cursor: pointer;
                ">
                    <option value="below">${i18n.t('taskTokenThreshold.belowOption')}</option>
                    <option value="above">${i18n.t('taskTokenThreshold.aboveOption')}</option>
                </select>
                <input id="mwi-token-threshold-input" type="number" min="0" step="1" placeholder="${i18n.t('taskTokenThreshold.thresholdPlaceholder')}" style="
                    width: 70px;
                    padding: 4px 6px;
                    background: rgba(255,255,255,0.08);
                    border: 1px solid rgba(255,255,255,0.2);
                    border-radius: 4px;
                    color: #e0e0e0;
                    font-size: 13px;
                    font-family: inherit;
                    outline: none;
                ">
                <span>${i18n.t('taskTokenThreshold.tokensLabel')}</span>
            </div>
            <div style="display:flex; gap:8px;">
                <button id="mwi-token-threshold-save" style="
                    flex:1; padding:6px 10px; background:rgba(239,68,68,0.25);
                    border:1px solid rgba(239,68,68,0.5); border-radius:6px;
                    color:#e0e0e0; cursor:pointer; font-size:13px;">${i18n.t('settings.saveButton')}</button>
                <button id="mwi-token-threshold-clear" style="
                    flex:1; padding:6px 10px; background:rgba(255,255,255,0.06);
                    border:1px solid rgba(255,255,255,0.15); border-radius:6px;
                    color:#aaa; cursor:pointer; font-size:13px;">${i18n.t('taskTokenThreshold.disableButton')}</button>
            </div>
        `;

            popup.appendChild(header);
            popup.appendChild(body);
            document.body.appendChild(popup);

            const directionSelect = popup.querySelector('#mwi-token-threshold-direction');
            directionSelect.value = this.direction;

            const input = popup.querySelector('#mwi-token-threshold-input');
            if (this.threshold !== null) input.value = String(this.threshold);
            input.focus();

            const closePopup = attachTaskBackdrop(popup, '#mwi-task-token-threshold-close', () => {
                if (this.closeConfigPopup === closePopup) this.closeConfigPopup = null;
            });
            this.closeConfigPopup = closePopup;

            popup.querySelector('#mwi-token-threshold-save').addEventListener('click', async () => {
                const value = parseInt(input.value, 10);
                if (value >= 0) {
                    await this.setThreshold(value, directionSelect.value);
                }
                closePopup();
            });

            popup.querySelector('#mwi-token-threshold-clear').addEventListener('click', async () => {
                await this.setThreshold(null, directionSelect.value);
                closePopup();
            });
        }

        disable() {
            this.closeConfigPopup?.();
            document.querySelectorAll('.mwi-task-token-threshold-btn').forEach((btn) => btn.remove());
            for (const unregister of this.unregisterHandlers) {
                unregister();
            }
            this.unregisterHandlers = [];

            const cards = document.querySelectorAll('[class*="RandomTask_randomTask"]');
            for (const card of cards) {
                card.dataset.mwiTokenFlag = '';
                repaintTaskCard(card);
            }

            this.isInitialized = false;
        }
    }

    const taskTokenThreshold = new TaskTokenThreshold();

    var taskTokenThreshold$1 = {
        name: 'Task Token Threshold',
        initialize: async () => {
            await taskTokenThreshold.initialize();
        },
        cleanup: () => {
            taskTokenThreshold.disable();
        },
        disable: () => {
            taskTokenThreshold.disable();
        },
    };

    /**
     * The XP-left and XP/hour features share a row but update independently. Keep each
     * label (and its sibling) mounted as the game updates the progress bar width.
     */

    const styles = new WeakMap();
    const BORDER = '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 0 3px #000';

    /** Resolve a bar using its own row's skill icon, including nested combat skills. */
    function getBarSkillHrid(bar) {
        const nav = bar.closest('[class*="NavigationBar_nav__"], [class*="NavigationBar_navigationLink"]');
        return getSkillHridFromIconHref(nav?.querySelector('svg use')?.getAttribute('href'));
    }

    /** Remove only this feature's label, including the row if it is now empty. */
    function removeXPLabel(label) {
        if (!label) return;
        const row = label.parentElement;
        label.remove();
        if (row?.classList.contains('mwi-remaining-xp') && !row.hasChildNodes()) row.remove();
    }

    /** Update one sidebar label without writing to the DOM when the displayed value and style are unchanged. */
    function updateXPLabel(bar, className, text, color) {
        const container = bar.parentElement;
        if (!container) return;
        let row = container.querySelector('.mwi-remaining-xp');
        let label = row?.querySelector(`.${className}`);
        if (!text) {
            removeXPLabel(label);
            return;
        }
        if (!row) {
            row = document.createElement('span');
            row.className = 'mwi-remaining-xp';
            row.style.cssText = `
            display: flex; justify-content: center; gap: 6px; font-size: 11px;
            margin-top: -8px; text-align: center; width: 100%; pointer-events: none;
        `;
            container.insertBefore(row, bar.nextSibling);
        }
        if (!label) {
            label = document.createElement('span');
            label.className = className;
            if (className === 'mwi-xp-left') row.prepend(label);
            else row.append(label);
        }

        const border = config.getSetting('skillRemainingXP_blackBorder');
        const previous = styles.get(label);
        if (!previous || previous.color !== color || previous.border !== border) {
            label.style.cssText = `font-weight: 600; color: ${color}; white-space: nowrap;`;
            if (border) label.style.textShadow = BORDER;
            styles.set(label, { color, border });
        }
        if (label.textContent !== text) label.textContent = text;
    }

    /**
     * Remaining XP Display
     * Shows remaining XP to next level on skill bars in the left navigation panel
     */


    class RemainingXP {
        constructor() {
            this.initialized = false;
            this.unregisterObservers = [];
            this.progressObserver = null;
        }

        /** Watch current and newly mounted bars, refreshing existing levels on character init. */
        initialize() {
            if (this.initialized) return;
            this.initialized = true;

            // A MutationObserver holds its observed targets weakly. Keeping a Map of bars and
            // callbacks here would retain each removed navigation subtree until feature disable.
            this.progressObserver = new MutationObserver((records) => {
                const bars = new Set(records.map((record) => record.target));
                for (const bar of bars) {
                    if (bar.isConnected) this.updateSingleSkillBar(bar);
                }
            });
            this.unregisterObservers.push(
                domObserver.onClass('RemainingXP-NavSkillBar', 'NavigationBar_currentExperience', (bar) => {
                    this.setupProgressBarObserver(bar);
                })
            );
            const owner = this.progressObserver;
            const refresh = () => {
                if (this.progressObserver !== owner) return;
                for (const bar of document.querySelectorAll('[class*="currentExperience"]')) {
                    this.setupProgressBarObserver(bar);
                }
            };
            dataManager.on('character_initialized', refresh);
            this.unregisterObservers.push(() => dataManager.off('character_initialized', refresh));
            refresh();
        }

        /** Observe style changes once per bar, even across repeated character initialization. */
        setupProgressBarObserver(progressBar) {
            this.progressObserver.observe(progressBar, { attributes: true, attributeFilter: ['style'] });
            this.updateSingleSkillBar(progressBar);
        }

        /** Refresh remaining XP without disturbing an adjacent XP/hour label. */
        updateSingleSkillBar(progressBar) {
            try {
                const skillHrid = getBarSkillHrid(progressBar);
                const xp = skillHrid ? this.calculateRemainingXPFromProgressBar(progressBar, skillHrid) : null;
                const text = xp === null ? '' : i18n.t('remainingXp.xpLeftLabel', { value: formatters_js.formatLargeNumber(xp) });
                updateXPLabel(progressBar, 'mwi-xp-left', text, config.COLOR_REMAINING_XP);
            } catch {
                // Ignore transient incomplete game markup.
            }
        }

        /**
         * Calculate remaining XP from progress bar width (real-time, like XP percentage)
         * @param {HTMLElement} progressBar - The progress bar element
         * @param {string} skillHrid - The skill's HRID (e.g., "/skills/milking")
         * @returns {number|null} Remaining XP or null if unavailable
         */
        calculateRemainingXPFromProgressBar(progressBar, skillHrid) {
            const characterData = dataManager.characterData;
            if (!characterData || !characterData.characterSkills) {
                return null;
            }

            const skill = characterData.characterSkills.find((s) => s.skillHrid === skillHrid);
            if (!skill) {
                return null;
            }

            const gameData = dataManager.getInitClientData();
            if (!gameData || !gameData.levelExperienceTable) return null;

            const currentLevel = skill.level;
            const nextLevel = currentLevel + 1;

            const expForCurrentLevel = gameData.levelExperienceTable[currentLevel] || 0;
            const expForNextLevel = gameData.levelExperienceTable[nextLevel];
            if (expForNextLevel === undefined) return null; // Max level

            const widthStyle = progressBar.style.width;
            if (!widthStyle) return null;

            const percentage = parseFloat(widthStyle);
            if (isNaN(percentage)) return null;

            const xpNeededForLevel = expForNextLevel - expForCurrentLevel;

            const currentXPInLevel = (percentage / 100) * xpNeededForLevel;

            const remainingXP = xpNeededForLevel - currentXPInLevel;

            return Math.max(0, Math.ceil(remainingXP));
        }

        /**
         * Disable the remaining XP display
         */
        disable() {
            this.progressObserver?.disconnect();
            this.progressObserver = null;
            this.unregisterObservers.forEach((unregister) => unregister());
            this.unregisterObservers = [];
            document.querySelectorAll('.mwi-xp-left').forEach(removeXPLabel);

            this.initialized = false;
        }
    }

    const remainingXP = new RemainingXP();

    const WINDOW_10M = 10 * 60 * 1000;
    const WINDOW_1H = 60 * 60 * 1000;
    const WINDOW_1D = 24 * 60 * 60 * 1000;
    const WINDOW_1W = 7 * 24 * 60 * 60 * 1000;

    /**
     * Append an XP data point to a history array, compacting as needed.
     * @param {Array} arr - Existing history array (mutated in place)
     * @param {{t: number, xp: number}} d - New data point
     */
    function pushXP(arr, d) {
        if (arr.length === 0 || d.xp >= arr[arr.length - 1].xp) {
            arr.push(d);
        } else {
            return; // XP should never decrease
        }

        if (arr.length <= 2) return;

        // Rule 1: within the last 10 minutes, keep only first + last
        let recentLength = 0;
        for (let i = arr.length - 1; i >= 0; i--) {
            if (d.t - arr[i].t <= WINDOW_10M) {
                recentLength++;
            } else {
                break;
            }
        }
        if (recentLength > 2) {
            arr.splice(arr.length - recentLength + 1, recentLength - 2);
        }

        // Rule 2: collapse consecutive same-XP entries within 1 hour
        let sameLength = 0;
        for (let i = arr.length - 1; i >= 0; i--) {
            if (arr[i].xp === d.xp && d.t - arr[i].t <= WINDOW_1H) {
                sameLength++;
            } else {
                break;
            }
        }
        if (sameLength > 1) {
            arr.splice(arr.length - sameLength, sameLength - 1);
        }

        // Rule 3: drop entries older than 1 week
        let oldLength = 0;
        for (let i = 0; i < arr.length; i++) {
            if (d.t - arr[i].t > WINDOW_1W) {
                oldLength++;
            } else {
                break;
            }
        }
        if (oldLength > 0) {
            arr.splice(0, oldLength);
        }
    }

    /**
     * XP/hr Tracker
     * Shows live XP/hr rates on skill bars and time-to-level-up in skill tooltips
     */


    const STORE_NAME$1 = 'xpHistory';

    const COMBAT_SKILL_IDS = new Set(['stamina', 'intelligence', 'attack', 'melee', 'defense', 'ranged', 'magic']);
    const SKILL_HRID_TO_ID = Object.fromEntries(
        [
            'total_level',
            'milking',
            'foraging',
            'woodcutting',
            'cheesesmithing',
            'crafting',
            'tailoring',
            'cooking',
            'brewing',
            'alchemy',
            'enhancing',
            ...COMBAT_SKILL_IDS,
        ].map((id) => [`/skills/${id}`, id])
    );

    /** Only the endpoints of the ten-minute window are used by the sidebar and tooltip. */
    function recentRate(history) {
        if (history.length < 2) return 0;
        const cutoff = Date.now() - WINDOW_10M;
        const last = history[history.length - 1];
        if (last.t < cutoff) return 0;
        let first = last;
        for (let i = history.length - 2; i >= 0 && history[i].t >= cutoff; i--) {
            first = history[i];
        }
        const elapsed = last.t - first.t;
        return elapsed > 0 ? ((last.xp - first.xp) / elapsed) * WINDOW_1H : 0;
    }

    /**
     * Format a time-to-level duration in ms to a human-readable string.
     * @param {number} ms
     * @returns {string}
     */
    function formatTimeLeft(ms) {
        const m1 = 60 * 1000;

        const w = Math.floor(ms / WINDOW_1W);
        const d = Math.floor((ms % WINDOW_1W) / WINDOW_1D);
        const h = Math.floor((ms % WINDOW_1D) / WINDOW_1H);
        const m = Math.ceil((ms % WINDOW_1H) / m1);

        const parts = [];

        if (w >= 1) parts.push(i18n.t('xpTracker.timeWeeks', { n: w }));
        if (d >= 1) parts.push(i18n.t('xpTracker.timeDays', { n: d }));
        if (ms < WINDOW_1W && h >= 1) parts.push(i18n.t('xpTracker.timeHours', { n: h }));
        if (ms < 6 * WINDOW_1H && m >= 1) parts.push(i18n.t('xpTracker.timeMinutes', { n: m }));

        if (parts.length === 0) return i18n.t('xpTracker.lessThanOneMinute');
        return parts.join(i18n.t('xpTracker.timePartSeparator'));
    }

    class XPTracker {
        constructor() {
            this.initialized = false;
            this.characterId = null;
            this.xpHistory = {}; // skillId → [{t, xp}]
            this.combatSession = {}; // skillId → { startExp, startTime, lastExp }
            this.unregisterObservers = [];
            this.lifecycle = 0;
            this.historyRequest = 0;
            this.loadingHistory = false;
        }

        async initialize() {
            if (this.initialized) return;
            if (!config.getSetting('xpTracker') && !config.getSetting('xpTracker_timeTillLevel')) return;

            const lifecycle = ++this.lifecycle;
            this.initialized = true;

            const characterInitHandler = async (data) => {
                if (lifecycle === this.lifecycle) await this._onCharacterInit(data);
            };

            const actionCompletedHandler = (data) => {
                if (lifecycle === this.lifecycle) this._onActionCompleted(data);
            };

            dataManager.on('character_initialized', characterInitHandler);
            dataManager.on('action_completed', actionCompletedHandler);

            const actionsUpdatedHandler = (data) => {
                if (!Array.isArray(data.endCharacterActions)) return;
                const combatDone = data.endCharacterActions.some(
                    (a) => a?.actionHrid?.startsWith('/actions/combat/') && a.isDone === true
                );
                if (combatDone) this._resetCombatSession();
            };

            const cancelActionHandler = () => {
                this._resetCombatSession();
            };

            webSocketHook.on('actions_updated', actionsUpdatedHandler);
            webSocketHook.on('cancel_character_action', cancelActionHandler);

            this.unregisterObservers.push(() => {
                dataManager.off('character_initialized', characterInitHandler);
                dataManager.off('action_completed', actionCompletedHandler);
                webSocketHook.off('actions_updated', actionsUpdatedHandler);
                webSocketHook.off('cancel_character_action', cancelActionHandler);
            });

            // If character data is already loaded, initialize immediately
            if (dataManager.characterData) {
                await this._onCharacterInit(dataManager.characterData);
            }

            // Watch for skill tooltip appearing
            if (lifecycle === this.lifecycle) this._watchSkillTooltip();
        }

        /**
         * Handle init_character_data — record starting XP snapshot.
         */
        async _onCharacterInit(data) {
            const charId = data?.character?.id;
            if (!charId) return;

            const request = ++this.historyRequest;
            this.characterId = charId;
            this.combatSession = {};

            // Keep actions arriving during the read isolated from the previous character.
            const pending = {};
            this.xpHistory = pending;
            this.loadingHistory = true;
            const t = data.currentTimestamp ? +new Date(data.currentTimestamp) : Date.now();
            // DataManager mutates its skill objects as actions finish during the read.
            const characterSkills = (data.characterSkills || []).map(({ skillHrid, experience }) => ({
                skillHrid,
                experience,
            }));
            const stored = await storage.get(`xpHistory_${charId}`, STORE_NAME$1, {});
            if (request !== this.historyRequest) return;
            this.xpHistory = stored;
            this.loadingHistory = false;

            characterSkills.forEach((skill) => this._recordSkill(skill, t));

            for (const [skillId, points] of Object.entries(pending)) {
                const history = (this.xpHistory[skillId] ??= []);
                for (const point of points) pushXP(history, point);
            }

            this._saveAndRefresh();
        }

        _recordSkill({ skillHrid, experience }, t) {
            const skillId = SKILL_HRID_TO_ID[skillHrid];
            if (!skillId) return;
            const history = (this.xpHistory[skillId] ||= []);
            pushXP(history, { t, xp: experience });
            return skillId;
        }

        _saveAndRefresh() {
            storage.set(`xpHistory_${this.characterId}`, this.xpHistory, STORE_NAME$1);
            this._updateNavBars();
        }

        /**
         * Handle action_completed — record updated XP for each changed skill.
         */
        _onActionCompleted(data) {
            if (!this.characterId) return;

            const skills = data.endCharacterSkills || [];
            if (skills.length === 0) return;

            const t = skills[0].updatedAt ? +new Date(skills[0].updatedAt) : Date.now();

            skills.forEach((skillEntry) => {
                const skillId = this._recordSkill(skillEntry, t);

                if (COMBAT_SKILL_IDS.has(skillId)) {
                    if (!this.combatSession[skillId]) {
                        this.combatSession[skillId] = {
                            startExp: skillEntry.experience,
                            startTime: t,
                            lastExp: skillEntry.experience,
                        };
                    } else {
                        this.combatSession[skillId].lastExp = skillEntry.experience;
                    }
                }
            });

            if (!this.loadingHistory) this._saveAndRefresh();
        }

        /**
         * Reset all combat session tracking (combat ended or cancelled).
         */
        _resetCombatSession() {
            this.combatSession = {};
        }

        /**
         * Calculate XP/hr for a combat skill from its current session.
         * @param {string} skillId
         * @returns {number} XP per hour, or 0 if no active session
         */
        _calcSessionRate(skillId) {
            const session = this.combatSession[skillId];
            if (!session || session.lastExp === session.startExp) return 0;
            const elapsed = Date.now() - session.startTime;
            if (elapsed <= 0) return 0;
            return ((session.lastExp - session.startExp) / elapsed) * WINDOW_1H;
        }

        /**
         * Inject or refresh XP/hr spans on all visible nav bar skill entries.
         */
        _updateNavBars() {
            if (!config.getSetting('xpTracker')) return;

            const bars = document.querySelectorAll('[class*="NavigationBar_currentExperience"]');
            for (const bar of bars) {
                const skillId = SKILL_HRID_TO_ID[getBarSkillHrid(bar)];
                const history = this.xpHistory[skillId];
                if (!history) continue;
                const rate = COMBAT_SKILL_IDS.has(skillId) ? this._calcSessionRate(skillId) : recentRate(history);
                updateXPLabel(bar, 'mwi-xp-rate', rate > 0 ? `${formatters_js.formatKMB(rate)} xp/h` : '', config.COLOR_XP_RATE);
            }
        }

        /**
         * Watch for skill tooltip popup and inject time-to-level.
         */
        _watchSkillTooltip() {
            const lifecycle = this.lifecycle;
            const unregister = domObserver.onClass(
                'XPTracker-SkillTooltip',
                'NavigationBar_navigationSkillTooltip',
                (tooltipEl) => {
                    this._addTimeTillLevelUp(tooltipEl);
                    // Retry after a frame in case children weren't rendered yet
                    if (tooltipEl.childElementCount < 4) {
                        requestAnimationFrame(() => {
                            if (lifecycle === this.lifecycle && tooltipEl.isConnected) this._addTimeTillLevelUp(tooltipEl);
                        });
                    }
                }
            );
            this.unregisterObservers.push(unregister);
        }

        /**
         * Inject time-to-level into a skill tooltip element.
         * @param {HTMLElement} tooltipEl
         */
        _addTimeTillLevelUp(tooltipEl) {
            if (!config.getSetting('xpTracker_timeTillLevel')) {
                return;
            }

            // Tooltip structure: div[0]=name, div[1]=level, div[2]=total XP, div[3]="XP to next level: N"
            const divs = tooltipEl.querySelectorAll(':scope > div');
            if (divs.length < 4) {
                return;
            }

            // The tooltip itself carries no icon of its own, and it's portal-rendered (no real DOM
            // ancestor relationship to the nav bar), so closest() can't reach the triggering nav
            // item. Resolve it via the MUI-generated aria-describedby link on the trigger instead -
            // the nearest ancestor with an id is the popper root, and the element that describes
            // itself via that id is the actual nav bar item being hovered.
            const popperRoot = tooltipEl.closest('[id]');
            const navEl = popperRoot?.id ? document.querySelector(`[aria-describedby="${popperRoot.id}"]`) : null;
            const useEl = navEl?.querySelector('svg use');
            const skillHrid = getSkillHridFromIconHref(useEl?.getAttribute('href'));
            const skillId = skillHrid ? SKILL_HRID_TO_ID[skillHrid] : null;
            if (!skillId) {
                return;
            }

            const history = this.xpHistory[skillId];
            if (!history) {
                return;
            }

            const rate = COMBAT_SKILL_IDS.has(skillId) ? this._calcSessionRate(skillId) : recentRate(history);
            if (rate <= 0) {
                return;
            }

            // Parse "XP to next level: 12,345" — strip all non-digit characters to handle
            // locale-specific separators (commas, periods, spaces)
            const xpText = divs[3].textContent;
            const match = xpText.match(/[\d.,\s]+$/);
            if (!match) {
                return;
            }

            const xpTillLevel = parseInt(match[0].replace(/[^\d]/g, ''), 10);
            if (isNaN(xpTillLevel) || xpTillLevel <= 0) {
                return;
            }

            tooltipEl.querySelector('.mwi-xp-time-left')?.remove();

            const msLeft = (xpTillLevel / rate) * WINDOW_1H;
            const timeStr = formatTimeLeft(msLeft);

            const div = document.createElement('div');
            div.className = 'mwi-xp-time-left';
            div.style.cssText = `font-size: 12px; color: ${config.COLOR_HOURS_TO_LEVEL}; margin-top: 4px;`;
            div.innerHTML = `<span style="font-weight:700">${i18n.t('xpTracker.tillNextLevel', { time: timeStr })}</span>`;

            divs[3].insertAdjacentElement('afterend', div);
        }

        disable() {
            this.lifecycle++;
            this.historyRequest++;
            this.loadingHistory = false;
            this.characterId = null;
            this.xpHistory = {};
            this.combatSession = {};

            this.unregisterObservers.forEach((fn) => fn());
            this.unregisterObservers = [];

            document.querySelectorAll('.mwi-xp-rate').forEach(removeXPLabel);
            document.querySelectorAll('.mwi-xp-time-left').forEach((el) => el.remove());

            this.initialized = false;
        }
    }

    const xpTracker = new XPTracker();

    var xpTracker$1 = {
        name: 'XP/hr Tracker',
        initialize: () => xpTracker.initialize(),
        cleanup: () => xpTracker.disable(),
    };

    var settingsCSS = "/* Toolasha Settings UI Styles\n * Modern, compact design\n */\n\n/* CSS Variables */\n:root {\n    --toolasha-accent: #5b8def;\n    --toolasha-accent-hover: #7aa3f3;\n    --toolasha-accent-dim: rgba(91, 141, 239, 0.15);\n    --toolasha-secondary: #8a2be2;\n    --toolasha-text: rgba(255, 255, 255, 0.9);\n    --toolasha-text-dim: rgba(255, 255, 255, 0.5);\n    --toolasha-bg: rgba(20, 25, 35, 0.6);\n    --toolasha-border: rgba(91, 141, 239, 0.2);\n}\n\n/* Settings Card Container */\n.toolasha-settings-card {\n    display: flex;\n    flex-direction: column;\n    padding: 12px 16px;\n    font-size: 12px;\n    line-height: 1.3;\n    color: var(--toolasha-text);\n    position: relative;\n    gap: 6px;\n}\n\n/* Collapsible Settings Groups */\n.toolasha-settings-group {\n    margin-bottom: 8px;\n}\n\n.toolasha-settings-group-header {\n    cursor: pointer;\n    user-select: none;\n    transition: color 0.2s ease;\n}\n\n.toolasha-settings-group-header:hover {\n    color: var(--toolasha-accent-hover);\n}\n\n.toolasha-settings-group-header .collapse-icon {\n    font-size: 10px;\n    transition: transform 0.2s ease;\n}\n\n.toolasha-settings-group.collapsed .collapse-icon {\n    transform: rotate(-90deg);\n}\n\n.toolasha-settings-group-content {\n    max-height: 5000px;\n    overflow: hidden;\n    transition: max-height 0.3s ease-out;\n}\n\n.toolasha-settings-group.collapsed .toolasha-settings-group-content {\n    max-height: 0;\n}\n\n/* Section Headers */\n.toolasha-settings-group-header,\n.toolasha-settings-card h3 {\n    margin: 10px 0 4px 0;\n    color: var(--toolasha-accent);\n    font-weight: 600;\n    font-size: 13px;\n    display: flex;\n    align-items: center;\n    gap: 6px;\n    border-bottom: 1px solid var(--toolasha-border);\n    padding-bottom: 3px;\n    text-transform: uppercase;\n    letter-spacing: 0.5px;\n}\n\n.toolasha-settings-card h3:first-child {\n    margin-top: 0;\n}\n\n.toolasha-settings-card h3 .icon {\n    font-size: 14px;\n}\n\n/* Individual Setting Row */\n.toolasha-setting {\n    display: flex;\n    align-items: center;\n    justify-content: space-between;\n    gap: 10px;\n    margin: 0;\n    padding: 6px 8px;\n    background: var(--toolasha-bg);\n    border: 1px solid var(--toolasha-border);\n    border-radius: 4px;\n    min-height: unset;\n    transition: all 0.2s ease;\n}\n\n.toolasha-setting:hover {\n    background: rgba(30, 35, 45, 0.7);\n    border-color: var(--toolasha-accent);\n}\n\n.toolasha-setting.not-implemented .toolasha-setting-label {\n    color: #ff6b6b;\n}\n\n.toolasha-setting.not-implemented .toolasha-setting-help {\n    color: rgba(255, 107, 107, 0.7);\n}\n\n.toolasha-setting-label {\n    text-align: left;\n    flex: 1;\n    margin-right: 10px;\n    line-height: 1.3;\n    font-size: 12px;\n}\n\n.toolasha-setting-help {\n    display: block;\n    font-size: 10px;\n    color: var(--toolasha-text-dim);\n    margin-top: 2px;\n    font-style: italic;\n}\n\n.toolasha-setting-input {\n    flex-shrink: 0;\n}\n\n/* Text and number inputs */\n.toolasha-text-input,\n.toolasha-number-input {\n    padding: 5px 8px;\n    border: 1px solid var(--toolasha-border);\n    border-radius: 3px;\n    background: rgba(0, 0, 0, 0.3);\n    color: var(--toolasha-text);\n    font-size: 12px;\n    transition: all 0.2s ease;\n}\n\n.toolasha-text-input {\n    min-width: 100px;\n}\n\n.toolasha-number-input {\n    min-width: 80px;\n}\n\n.toolasha-text-vars-btn,\n.toolasha-template-edit-btn,\n.toolasha-custom-price-edit-btn,\n.toolasha-scroll-defaults-btn {\n    background: #4a7c59;\n    border: 1px solid #5a8c69;\n    border-radius: 4px;\n    padding: 6px 12px;\n    color: #e0e0e0;\n    cursor: pointer;\n    font-size: 13px;\n    white-space: nowrap;\n}\n\n.toolasha-text-vars-btn {\n    flex-shrink: 0;\n}\n\n.toolasha-template-edit-btn,\n.toolasha-custom-price-edit-btn {\n    transition: all 0.2s;\n}\n\n.toolasha-scroll-defaults-btn {\n    padding: 4px 10px;\n    font-size: 12px;\n}\n\n.toolasha-template-chip,\n.toolasha-editor-cancel,\n.toolasha-editor-save {\n    background: #2a2a2a;\n    border: 1px solid #4a4a4a;\n    border-radius: 4px;\n    padding: 8px 16px;\n    color: #e0e0e0;\n    cursor: pointer;\n    font-size: 14px;\n}\n\n.toolasha-template-chip {\n    padding: 6px 12px;\n    font-size: 13px;\n    transition: all 0.2s;\n}\n\n.toolasha-template-chip:hover {\n    background: #3a3a3a;\n    border-color: #5a5a5a;\n}\n\n.toolasha-editor-footer,\n.toolasha-editor-actions {\n    display: flex;\n    gap: 10px;\n}\n\n.toolasha-editor-footer {\n    justify-content: space-between;\n    margin-top: 20px;\n}\n\n.toolasha-editor-save {\n    background: #4a7c59;\n    border-color: #5a8c69;\n}\n\n/* Select Dropdown */\n.toolasha-select-input {\n    padding: 5px 8px;\n    border: 1px solid var(--toolasha-border);\n    border-radius: 3px;\n    background: rgba(0, 0, 0, 0.3);\n    color: var(--toolasha-accent);\n    font-weight: 600;\n    min-width: 150px;\n    cursor: pointer;\n    font-size: 12px;\n    -webkit-appearance: none;\n    -moz-appearance: none;\n    appearance: none;\n    background-image: url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20width%3D%2220%22%20height%3D%2220%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M5%207l5%205%205-5z%22%20fill%3D%22%235b8def%22%2F%3E%3C%2Fsvg%3E');\n    background-repeat: no-repeat;\n    background-position: right 6px center;\n    background-size: 14px;\n    padding-right: 28px;\n    transition: all 0.2s ease;\n}\n\n.toolasha-text-input:focus,\n.toolasha-number-input:focus,\n.toolasha-select-input:focus {\n    outline: none;\n    border-color: var(--toolasha-accent);\n    box-shadow: 0 0 0 2px var(--toolasha-accent-dim);\n}\n\n.toolasha-select-input option {\n    background: #1a1a2e;\n    color: var(--toolasha-text);\n    padding: 8px;\n}\n\n/* Utility Buttons Container */\n.toolasha-utility-buttons {\n    display: flex;\n    gap: 8px;\n    margin-top: 12px;\n    padding-top: 10px;\n    border-top: 1px solid var(--toolasha-border);\n    flex-wrap: wrap;\n}\n\n.toolasha-utility-button {\n    background: linear-gradient(135deg, var(--toolasha-secondary), #6a1b9a);\n    border: 1px solid rgba(138, 43, 226, 0.4);\n    color: #ffffff;\n    padding: 6px 12px;\n    border-radius: 4px;\n    font-size: 11px;\n    font-weight: 600;\n    cursor: pointer;\n    transition: all 0.2s ease;\n    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);\n}\n\n.toolasha-utility-button:hover {\n    background: linear-gradient(135deg, #9a4bcf, var(--toolasha-secondary));\n    box-shadow: 0 0 10px rgba(138, 43, 226, 0.3);\n    transform: translateY(-1px);\n}\n\n.toolasha-utility-button:active {\n    transform: translateY(0);\n}\n\n/* Sync button - special styling for prominence */\n.toolasha-sync-button {\n    background: linear-gradient(135deg, #047857, #059669) !important;\n    border: 1px solid rgba(4, 120, 87, 0.4) !important;\n    flex: 1 1 auto; /* Allow it to grow and take more space */\n    min-width: 200px; /* Ensure it's wide enough for the text */\n}\n\n.toolasha-sync-button:hover {\n    background: linear-gradient(135deg, #059669, #10b981) !important;\n    box-shadow: 0 0 10px rgba(16, 185, 129, 0.3) !important;\n}\n\n/* Refresh Notice */\n.toolasha-refresh-notice {\n    background: rgba(255, 152, 0, 0.1);\n    border: 1px solid rgba(255, 152, 0, 0.3);\n    border-radius: 4px;\n    padding: 8px 12px;\n    margin-top: 10px;\n    color: #ffa726;\n    font-size: 11px;\n    display: flex;\n    align-items: center;\n    gap: 8px;\n}\n\n.toolasha-refresh-notice::before {\n    content: '⚠️';\n    font-size: 14px;\n}\n\n/* Tab Panel Override (for game's settings panel) */\n.TabPanel_tabPanel__tXMJF#toolasha-settings {\n    display: block !important;\n}\n\n.TabPanel_tabPanel__tXMJF#toolasha-settings.TabPanel_hidden__26UM3 {\n    display: none !important;\n}\n";

    /**
     * Scroll Simulator
     * Manages per-loadout and global default scroll selections for profit/XP simulation.
     *
     * Storage: scroll_simulation_${charId} in 'settings' store.
     * Structure: { '__default__': [buffTypeHrid, ...], 'Loadout Name': [...], ... }
     *
     * Priority when resolving scrolls for an action type:
     *   1. Loadout-specific selection (if a snapshot is active for the skill)
     *   2. Global default ('__default__')
     *   3. Empty set (if toggle is off or nothing configured)
     */


    const STORAGE_KEY_PREFIX = 'scroll_simulation';
    const DEFAULT_KEY = '__default__';

    function getStorageKey() {
        const charId = dataManager.getCurrentCharacterId() || 'default';
        return `${STORAGE_KEY_PREFIX}_${charId}`;
    }

    class ScrollSimulator {
        constructor() {
            /** @type {Object.<string, Set<string>>} loadoutName → Set of buffTypeHrids */
            this.scrollsByLoadout = {};
            this.initialized = false;
        }

        async initialize() {
            if (this.initialized) return;
            const saved = await storage.getJSON(getStorageKey(), 'settings', {});
            for (const [name, arr] of Object.entries(saved)) {
                if (Array.isArray(arr)) {
                    this.scrollsByLoadout[name] = new Set(arr);
                }
            }
            this.initialized = true;
        }

        /**
         * Returns the Set of buffTypeHrids to simulate for the given action type.
         * Respects the master toggle and loadout priority.
         * @param {string} actionTypeHrid
         * @returns {Set<string>}
         */
        getScrollSetForActionType(actionTypeHrid) {
            if (!config.getSetting('simulateScrollEffects')) return new Set();
            const loadoutName = config.getSetting('loadoutSnapshot')
                ? loadoutState.findSnapshotForActionType(actionTypeHrid)?.name
                : null;
            if (loadoutName && this.scrollsByLoadout[loadoutName]) {
                return this.scrollsByLoadout[loadoutName];
            }
            return this.scrollsByLoadout[DEFAULT_KEY] ?? new Set();
        }

        /**
         * Returns the Set of buffTypeHrids configured for a specific loadout (or the default).
         * @param {string|null} loadoutName - null for global defaults
         * @returns {Set<string>}
         */
        getScrollsForLoadout(loadoutName) {
            return this.scrollsByLoadout[loadoutName ?? DEFAULT_KEY] ?? new Set();
        }

        /**
         * Save scroll selections for a loadout (or global defaults).
         * @param {string|null} loadoutName - null for global defaults
         * @param {string[]} buffTypeHrids
         */
        async saveScrollsForLoadout(loadoutName, buffTypeHrids) {
            const key = loadoutName ?? DEFAULT_KEY;
            this.scrollsByLoadout[key] = new Set(buffTypeHrids);
            await this._persist();
        }

        async _persist() {
            const toSave = {};
            for (const [name, set] of Object.entries(this.scrollsByLoadout)) {
                toSave[name] = [...set];
            }
            await storage.setJSON(getStorageKey(), toSave, 'settings');
        }
    }

    const scrollSimulator = new ScrollSimulator();

    /**
     * Scroll Buff Values
     * Hardcoded buff definitions for Labyrinth scrolls (formerly "Seals").
     * The game JSON has no consumableDetail for scroll items — values sourced from item descriptions.
     */


    const SCROLL_BUFF_VALUES = {
        '/buff_types/efficiency': 0.14,
        '/buff_types/gathering': 0.18,
        '/buff_types/wisdom': 0.2,
        '/buff_types/action_speed': 0.15,
        '/buff_types/rare_find': 0.6,
        '/buff_types/processing': 0.16,
        '/buff_types/gourmet': 0.16,
    };

    const SCROLL_BUFF_ITEMS = {
        '/buff_types/efficiency': 'seal_of_efficiency',
        '/buff_types/gathering': 'seal_of_gathering',
        '/buff_types/wisdom': 'seal_of_wisdom',
        '/buff_types/action_speed': 'seal_of_action_speed',
        '/buff_types/rare_find': 'seal_of_rare_find',
        '/buff_types/processing': 'seal_of_processing',
        '/buff_types/gourmet': 'seal_of_gourmet',
    };

    const SCROLL_NAMES = {
        '/buff_types/efficiency': 'Scroll of Efficiency',
        '/buff_types/gathering': 'Scroll of Gathering',
        '/buff_types/wisdom': 'Scroll of Wisdom',
        '/buff_types/action_speed': 'Scroll of Action Speed',
        '/buff_types/rare_find': 'Scroll of Rare Find',
        '/buff_types/processing': 'Scroll of Processing',
        '/buff_types/gourmet': 'Scroll of Gourmet',
    };

    function withPercentage(name, buffType) {
        return name + ' (+' + Math.round((SCROLL_BUFF_VALUES[buffType] || 0) * 100) + '%)';
    }

    Object.fromEntries(
        Object.entries(SCROLL_NAMES).map(([key, name]) => [key, withPercentage(name, key)])
    );

    /**
     * Build the display label for a scroll buff, translating the scroll item name via the game's
     * own i18n (falls back to the English label when unavailable). The percentage suffix comes from
     * SCROLL_BUFF_VALUES so it always matches the simulated value.
     * @param {string} buffTypeHrid - e.g. '/buff_types/efficiency'
     * @returns {string} e.g. '效率卷轴'
     */
    function getScrollBuffLabel(buffTypeHrid) {
        const itemHrid = SCROLL_BUFF_ITEMS[buffTypeHrid];
        const englishName = SCROLL_NAMES[buffTypeHrid] || buffTypeHrid;
        const name = itemHrid ? getItemName(`/items/${itemHrid}`, englishName) : englishName;
        return withPercentage(name, buffTypeHrid);
    }

    /**
     * The name of the loadout the panel is showing. The metadata row reads: "Name" [skill svg] "<loadout name>" [Edit].
     * @param {HTMLElement|null} selectedLoadout
     * @returns {string|null}
     */
    function getShownLoadoutName(selectedLoadout) {
        const metadata = selectedLoadout?.querySelector('[class*="LoadoutsPanel_metadata"]');
        if (!metadata) return null;
        let seenSvg = false;
        for (const child of metadata.childNodes) {
            if (child.nodeType === Node.ELEMENT_NODE && child.tagName === 'svg') {
                seenSvg = true;
            } else if (seenSvg && child.nodeType === Node.TEXT_NODE) {
                const text = child.textContent.trim();
                if (text) return text;
            }
        }
        return null;
    }

    /**
     * Scroll Simulator UI
     * - Injects "Scroll Simulation" button into the LoadoutsPanel nav buttons row
     *   (between "View All Loadouts" and "Delete Loadout")
     * - Opens a popup for selecting which scrolls to simulate for the loadout
     * - Also exposes openDefaultsPopup() for the settings panel button
     */


    const BUTTON_ID = 'toolasha-scroll-sim-btn';
    const POPUP_ID = 'toolasha-scroll-sim-popup';

    const SCROLL_BUFF_ORDER = Object.keys(SCROLL_BUFF_ITEMS);
    let spriteUrl = null;

    function createScrollIcon(buffTypeHrid) {
        if (!spriteUrl) return null;
        const itemSuffix = SCROLL_BUFF_ITEMS[buffTypeHrid];
        if (!itemSuffix) return null;

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '18');
        svg.setAttribute('height', '18');
        svg.style.cssText = 'flex-shrink:0; vertical-align:middle;';

        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttribute('href', `${spriteUrl}#${itemSuffix}`);
        svg.appendChild(use);
        return svg;
    }

    class ScrollSimPopup {
        constructor() {
            this.container = null;
            this.loadoutName = null; // null = global defaults
            this.isDragging = false;
            this.dragOffset = { x: 0, y: 0 };
            this.dragMoveHandler = null;
            this.dragUpHandler = null;
            this.clickOutsideHandler = null;
        }

        /**
         * Open or re-open the popup for the given loadout (null = global defaults).
         * @param {string|null} loadoutName
         */
        open(loadoutName) {
            this.loadoutName = loadoutName;

            if (this.container) {
                bringPanelToFront(this.container);
                this._refreshBody();
                return;
            }

            this._build();
        }

        _build() {
            this.container = document.createElement('div');
            this.container.id = POPUP_ID;
            this.container.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: ${config.Z_FLOATING_PANEL};
            width: 320px;
            display: flex;
            flex-direction: column;
            background: rgba(10, 10, 20, 0.96);
            border: 2px solid ${config.COLOR_ACCENT};
            border-radius: 8px;
            box-shadow: 0 4px 24px rgba(0, 0, 0, 0.8);
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            color: #fff;
            user-select: none;
            overflow: hidden;
        `;

            const header = document.createElement('div');
            header.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 10px 14px;
            border-bottom: 1px solid rgba(255,255,255,0.1);
            cursor: grab;
            background: rgba(255,255,255,0.04);
            flex-shrink: 0;
        `;

            const title = document.createElement('span');
            title.style.cssText = `font-size: 0.9rem; font-weight: 600; color: ${config.COLOR_ACCENT};`;
            const contextLabel = this.loadoutName || 'Defaults';
            title.textContent = i18n.t('scrollSimulatorUi.headingWithDash', { contextLabel });

            const closeBtn = document.createElement('button');
            closeBtn.textContent = '×';
            closeBtn.style.cssText = `
            background: none; border: none; color: #aaa;
            font-size: 1.2rem; line-height: 1; cursor: pointer; padding: 0 2px;
        `;
            closeBtn.addEventListener('mouseenter', () => (closeBtn.style.color = '#fff'));
            closeBtn.addEventListener('mouseleave', () => (closeBtn.style.color = '#aaa'));
            closeBtn.addEventListener('click', () => this.close());

            header.appendChild(title);
            header.appendChild(closeBtn);

            const body = document.createElement('div');
            body.id = 'toolasha-scroll-sim-body';
            body.style.cssText = `flex: 1; overflow-y: auto; padding: 12px 14px;`;

            this.container.appendChild(header);
            this.container.appendChild(body);
            document.body.appendChild(this.container);
            registerFloatingPanel(this.container);

            this._renderBody(body);
            this._setupDragging(header);
            this._setupClickOutside();
        }

        _refreshBody() {
            const body = this.container?.querySelector('#toolasha-scroll-sim-body');
            if (!body) return;
            body.innerHTML = '';
            this._renderBody(body);
        }

        _renderBody(body) {
            const currentScrolls = scrollSimulator.getScrollsForLoadout(this.loadoutName);

            const note = document.createElement('div');
            note.style.cssText = `
            font-size: 0.72rem;
            color: rgba(255,255,255,0.45);
            margin-bottom: 12px;
            font-style: italic;
            line-height: 1.4;
        `;
            note.textContent = this.loadoutName
                ? i18n.t('scrollSimulatorUi.noteForLoadout')
                : i18n.t('scrollSimulatorUi.noteForDefaults');
            body.appendChild(note);

            spriteUrl ||= dom.findItemsSpriteUrl();
            for (const buffTypeHrid of SCROLL_BUFF_ORDER) {
                const row = document.createElement('label');
                row.style.cssText = `
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 6px 0;
                cursor: pointer;
                border-bottom: 1px solid rgba(255,255,255,0.06);
            `;
                row.addEventListener('mouseenter', () => (row.style.background = 'rgba(255,255,255,0.04)'));
                row.addEventListener('mouseleave', () => (row.style.background = ''));

                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.checked = currentScrolls.has(buffTypeHrid);
                checkbox.value = buffTypeHrid;
                checkbox.style.cssText = 'width:16px; height:16px; flex-shrink:0; cursor:pointer;';
                checkbox.addEventListener('change', () => this._onToggle());

                const icon = createScrollIcon(buffTypeHrid);

                const label = document.createElement('span');
                label.style.cssText = `font-size: 0.82rem; color: rgba(255,255,255,0.85);`;
                label.textContent = getScrollBuffLabel(buffTypeHrid);

                row.appendChild(checkbox);
                if (icon) row.appendChild(icon);
                row.appendChild(label);
                body.appendChild(row);
            }
        }

        async _onToggle() {
            const body = this.container?.querySelector('#toolasha-scroll-sim-body');
            if (!body) return;
            const selected = Array.from(body.querySelectorAll('input[type="checkbox"]:checked'), (cb) => cb.value);
            await scrollSimulator.saveScrollsForLoadout(this.loadoutName, selected);
        }

        _setupDragging(header) {
            header.addEventListener('mousedown', (e) => {
                if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return;
                bringPanelToFront(this.container);
                this.isDragging = true;
                const rect = this.container.getBoundingClientRect();
                this.container.style.transform = 'none';
                this.container.style.top = `${rect.top}px`;
                this.container.style.left = `${rect.left}px`;
                this.dragOffset = { x: e.clientX - rect.left, y: e.clientY - rect.top };
                header.style.cursor = 'grabbing';
                e.preventDefault();
            });

            this.dragMoveHandler = (e) => {
                if (!this.isDragging) return;
                movePopup(this.container, e, this.dragOffset);
            };

            this.dragUpHandler = () => {
                if (!this.isDragging) return;
                this.isDragging = false;
                header.style.cursor = 'grab';
            };

            document.addEventListener('mousemove', this.dragMoveHandler);
            document.addEventListener('mouseup', this.dragUpHandler);
        }

        _setupClickOutside() {
            this.clickOutsideHandler = (e) => {
                if (this.container && !this.container.contains(e.target)) {
                    this.close();
                }
            };
            document.addEventListener('mousedown', this.clickOutsideHandler);
        }

        close() {
            if (this.dragMoveHandler) {
                document.removeEventListener('mousemove', this.dragMoveHandler);
                this.dragMoveHandler = null;
            }
            if (this.dragUpHandler) {
                document.removeEventListener('mouseup', this.dragUpHandler);
                this.dragUpHandler = null;
            }
            if (this.clickOutsideHandler) {
                document.removeEventListener('mousedown', this.clickOutsideHandler);
                this.clickOutsideHandler = null;
            }
            if (this.container) {
                unregisterFloatingPanel(this.container);
                this.container.remove();
                this.container = null;
            }
            this.isDragging = false;
        }
    }

    const popup = new ScrollSimPopup();
    let unregisterObserver = null;
    let settingChangeHandler = null;

    function injectButton(navButtons) {
        if (document.getElementById(BUTTON_ID)) return;
        if (!config.getSetting('simulateScrollEffects')) return;

        const loadoutName = getShownLoadoutName(navButtons.parentElement);

        // Hide for combat loadouts — scroll buffs don't apply to combat
        const snapshot = loadoutState.getSnapshotByName(loadoutName);
        if (snapshot?.actionTypeHrid === '/action_types/combat') return;

        const button = document.createElement('button');
        button.id = BUTTON_ID;
        button.textContent = i18n.t('scrollSimulatorUi.title');
        button.className = 'Button_button__1Fe9z';
        button.style.cssText = `white-space: nowrap;`;
        button.addEventListener('click', () => popup.open(loadoutName));

        // Insert before the Delete Loadout button (Button_warning class)
        const deleteBtn = navButtons.querySelector('[class*="Button_warning"]');
        navButtons.insertBefore(button, deleteBtn);
    }

    function enable() {
        if (!unregisterObserver) {
            unregisterObserver = domObserver.onClass('ScrollSimulatorUI', 'LoadoutsPanel_buttonsContainer', (node) => {
                const panel = node.closest('[class*="LoadoutsPanel_selectedLoadout"]') || node.parentElement;
                const navButtons = panel?.querySelector('[class*="LoadoutsPanel_navButtons"]');
                if (navButtons) injectButton(navButtons);
            });
        }

        // Handle an already-open loadout panel when the setting is enabled live.
        const navButtons = document.querySelector(
            '[class*="LoadoutsPanel_selectedLoadout"] [class*="LoadoutsPanel_navButtons"]'
        );
        if (navButtons) injectButton(navButtons);
    }

    function deactivate() {
        if (unregisterObserver) {
            unregisterObserver();
            unregisterObserver = null;
        }
        document.getElementById(BUTTON_ID)?.remove();
        popup.close();
    }

    function initialize() {
        if (!settingChangeHandler) {
            settingChangeHandler = (enabled) => {
                if (enabled) {
                    enable();
                } else {
                    deactivate();
                }
            };
            config.onSettingChange('simulateScrollEffects', settingChangeHandler);
        }

        if (config.getSetting('simulateScrollEffects')) {
            enable();
        }
    }

    /**
     * Open the defaults popup — called from the settings panel button.
     */
    function openDefaultsPopup() {
        popup.open(null);
    }

    function disable() {
        deactivate();
        if (settingChangeHandler) {
            config.offSettingChange('simulateScrollEffects', settingChangeHandler);
            settingChangeHandler = null;
        }
    }

    var scrollSimulatorUI = {
        name: 'Scroll Simulator UI',
        initialize,
        openDefaultsPopup,
        disable,
    };

    /**
     * Iron Cow Mode
     * Force-disables and locks selected market/profit-related settings for players
     * who have no marketplace access.
     */


    /**
     * The complete set of setting IDs that are force-disabled in Iron Cow mode.
     */
    const IRON_COW_SETTINGS = new Set([
        // Market UI
        'networkAlert',
        'marketFilter',
        'marketSort',
        'fillMarketOrderPrice',
        'market_autoFillSellStrategy',
        'market_autoFillBuyStrategy',
        'market_autoClickMax',
        'market_instantOrderGap',
        'market_quickInputButtons',
        'market_marketplaceShortcuts',
        'market_visibleItemCount',
        'market_visibleItemCountOpacity',
        'market_visibleItemCountIncludeEquipped',
        'market_showListingPrices',
        'market_tradeHistory',
        'market_tradeHistoryComparisonMode',
        'market_listingPricePrecision',
        'market_showListingAge',
        'market_showTopOrderAge',
        'market_showEstimatedListingAge',
        'market_listingAgeFormat',
        // market_listingTimeFormat / market_listingDateFormat are excluded here on purpose: despite
        // the market_ prefix, they're general date/time display preferences also consumed by
        // formatDateTime(), Character Activity Status, Pop-out Chat, and Chat 24hr Timestamps,
        // not marketplace-only UI.
        'market_showOrderTotals',
        'market_showHistoryViewer',
        'market_showPhiloCalculator',
        'market_showQueueLength',
        // Profit / pricing calculations
        'profitCalc_pricingMode',
        'profitCalc_pricingNaming',
        'actionPanel_showProfitPerHour_gathering',
        'actionPanel_showProfitPerHour_production',
        'actionPanel_showProfitDetail',
        'actionPanel_foragingTotal',
        'actionPanel_hideNegativeProfit',
        'actionQueue_showValue',
        'actionQueue_valueMode',
        'alchemy_profitDisplay',
        'itemTooltip_profit',
        'itemTooltip_detailedProfit',
        'itemTooltip_multiActionProfit',
        'taskProfitCalculator',
        'profitCalc_keyPricingMode', // Prices in tooltips / UI
        'itemTooltip_prices',
        'itemTooltip_expectedValue',
        'expectedValue_showDrops',
        'expectedValue_respectPricingMode',
        'labyrinthShopPrices',
        // Inventory value display
        'invWorth',
        'invBadgePrices',
        'invCategoryTotals',
        'invSort_showBadges',
        'invSort_badgesOnNone',
        'invSort_netOfTax',
        // Net worth
        'networth',
        'networth_highEnhancementUseCost',
        'networth_highEnhancementMinLevel',
        'networth_historyChart',
        'networth_includeCowbells',
        'networth_includeTaskTokens',
        'networth_abilityBooksAsInventory',
        // Missing materials marketplace button
        'actions_missingMaterialsButton',
        'actions_missingMaterialsButton_ignoreQueue',
        // Color settings for market-only UI elements
        'color_invBadge_ask',
        'color_invBadge_bid',
        'color_queueLength_known',
        'color_queueLength_estimated',
    ]);

    /**
     * Returns the forced-off value for a setting when Iron Cow mode is enabled.
     * Checkboxes → false, sliders → 0, everything else → schema default.
     * @param {string} settingId
     * @returns {*}
     */
    function getIronCowDisabledValue(settingId) {
        for (const group of Object.values(settingsSchema_js.settingsGroups)) {
            const def = group.settings[settingId];
            if (!def) continue;
            const type = def.type || 'checkbox';
            if (type === 'checkbox') return false;
            if (type === 'slider') return 0;
            return def.default ?? ''; // select / number / color → schema default
        }
        return false;
    }

    class IronCowMode {
        /**
         * Per-character snapshot storage key.
         * @returns {string}
         */
        _snapshotKey() {
            const cid = dataManager.getCurrentCharacterId?.();
            return cid ? `toolasha_ironCowSnapshot_${cid}` : 'toolasha_ironCowSnapshot';
        }

        /**
         * Whether Iron Cow mode is currently enabled.
         * @returns {boolean}
         */
        isEnabled() {
            return config.getSetting('ironCow_enabled');
        }

        /**
         * Enable Iron Cow mode.
         * Saves a snapshot of current values then force-disables every affected setting.
         * @returns {Promise<void>}
         */
        async enable() {
            const snapshot = {};
            for (const id of IRON_COW_SETTINGS) {
                const entry = config.settingsMap[id];
                if (!entry) continue;
                snapshot[id] =
                    entry.type === 'checkbox'
                        ? { type: 'checkbox', value: entry.isTrue ?? false }
                        : { type: entry.type, value: entry.value };
            }
            await storage.setJSON(this._snapshotKey(), snapshot, 'settings', true);

            // 2. Force-disable each setting (fires onSettingChange callbacks automatically)
            for (const id of IRON_COW_SETTINGS) {
                const entry = config.settingsMap[id];
                if (!entry) continue;
                const val = getIronCowDisabledValue(id);
                if (entry.type === 'checkbox') {
                    config.setSetting(id, val);
                } else {
                    config.setSettingValue(id, val);
                }
            }
        }

        /**
         * Disable Iron Cow mode.
         * Restores each setting to its pre-Iron-Cow value from the snapshot.
         * @returns {Promise<void>}
         */
        async disable() {
            const snapshot = await storage.getJSON(this._snapshotKey(), 'settings', null);
            if (snapshot) {
                for (const [id, entry] of Object.entries(snapshot)) {
                    if (!IRON_COW_SETTINGS.has(id)) continue;
                    const configEntry = config.settingsMap[id];
                    if (!configEntry) continue;
                    if (entry.type === 'checkbox') {
                        config.setSetting(id, entry.value);
                    } else {
                        config.setSettingValue(id, entry.value);
                    }
                }
            }
            await storage.delete(this._snapshotKey(), 'settings');
        }
    }

    const ironCowMode = new IronCowMode();

    /**
     * PFormance Panel
     * Floating panel displaying CPU performance metrics for Toolasha features
     * and DOM observer handlers.
     */


    function getPerformanceMonitor() {
        return window.Toolasha?.Core?.performanceMonitor;
    }

    const COLORS = {
        background: 'rgba(5, 5, 15, 0.95)',
        headerBg: 'rgba(15, 5, 35, 0.7)',
        border: 'rgba(0, 255, 234, 0.4)',
        borderDim: 'rgba(0, 255, 234, 0.2)',
        text: '#e0f7ff',
        textDim: 'rgba(224, 247, 255, 0.6)',
        accent: '#00ffe7',
        danger: '#ff0055',
        warning: '#ffaa00',
        success: '#00ff99',
    };

    class PFormancePanel {
        constructor() {
            this.panel = null;
            this.timerRegistry = timerRegistry_js.createTimerRegistry();
            this.stopDrag = null;
            this.isCollapsed = false;
            this.featureSectionCollapsed = false;
            this.domSectionCollapsed = false;
        }

        initialize() {
            // No-op — panel is created on-demand via show()
        }

        show() {
            if (this.panel && document.body.contains(this.panel)) {
                bringPanelToFront(this.panel);
                return;
            }
            if (this.panel) this._removePanel();
            getPerformanceMonitor().enabled = true;
            this._createPanel();
            this._startUpdating();
        }

        disable() {
            this._removePanel();
        }

        _createPanel() {
            this.panel = document.createElement('div');
            this.panel.id = 'toolasha-pformance-panel';
            Object.assign(this.panel.style, {
                position: 'fixed',
                top: '80px',
                right: '80px',
                zIndex: String(config.Z_FLOATING_PANEL),
                width: '380px',
                background: COLORS.background,
                border: `1px solid ${COLORS.border}`,
                borderRadius: '8px',
                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.6)',
                backdropFilter: 'blur(12px)',
                color: COLORS.text,
                fontSize: '13px',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
            });

            this.panel.appendChild(this._createHeader());

            this.contentEl = document.createElement('div');
            this.contentEl.style.display = this.isCollapsed ? 'none' : '';
            this.contentEl.style.padding = '10px';
            this.contentEl.style.overflow = 'auto';
            this.contentEl.style.maxHeight = '500px';
            this.panel.appendChild(this.contentEl);

            this._makeDraggable();

            document.body.appendChild(this.panel);
            registerFloatingPanel(this.panel);
            this._updateContent();
        }

        _createHeader() {
            const header = document.createElement('div');
            header.className = 'pformance-header';
            Object.assign(header.style, {
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                cursor: 'move',
                padding: '8px 12px',
                background: COLORS.headerBg,
                borderBottom: `1px solid ${COLORS.border}`,
                userSelect: 'none',
            });
            this.headerEl = header;

            const title = document.createElement('span');
            title.textContent = i18n.t('performancePanel.title');
            title.style.fontWeight = 'bold';
            title.style.color = COLORS.accent;

            const buttons = document.createElement('div');
            buttons.style.display = 'flex';
            buttons.style.gap = '4px';

            const collapseBtn = this._headerButton(this.isCollapsed ? '▶' : '▼', () => {
                this.isCollapsed = !this.isCollapsed;
                collapseBtn.textContent = this.isCollapsed ? '▶' : '▼';
                this.contentEl.style.display = this.isCollapsed ? 'none' : '';
                if (!this.isCollapsed) this._updateContent();
            });

            const closeBtn = this._headerButton('✕', () => this._removePanel());
            closeBtn.title = 'Close';

            buttons.appendChild(collapseBtn);
            buttons.appendChild(closeBtn);

            header.appendChild(title);
            header.appendChild(buttons);
            return header;
        }

        _headerButton(text, onClick) {
            const btn = document.createElement('button');
            btn.textContent = text;
            Object.assign(btn.style, {
                background: 'none',
                border: 'none',
                color: COLORS.text,
                cursor: 'pointer',
                fontSize: '14px',
                padding: '2px 6px',
                borderRadius: '3px',
            });
            btn.addEventListener('mouseover', () => {
                btn.style.background = 'rgba(0, 255, 234, 0.15)';
            });
            btn.addEventListener('mouseout', () => {
                btn.style.background = 'none';
            });
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                onClick();
            });
            return btn;
        }

        _makeDraggable() {
            let offsetX = 0;
            let offsetY = 0;

            const onMouseMove = (e) => {
                this.panel.style.left = `${e.clientX - offsetX}px`;
                this.panel.style.right = 'auto';
                this.panel.style.top = `${e.clientY - offsetY}px`;
            };

            const onMouseUp = () => {
                this.stopDrag = null;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            };

            this.headerEl.addEventListener('mousedown', (e) => {
                bringPanelToFront(this.panel);
                this.stopDrag = onMouseUp;
                const rect = this.panel.getBoundingClientRect();
                offsetX = e.clientX - rect.left;
                offsetY = e.clientY - rect.top;
                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
            });
        }

        _startUpdating() {
            this.timerRegistry.registerInterval(setInterval(() => this._updateContent(), 1000));
        }

        _stopUpdating() {
            this.timerRegistry.clearAll();
        }

        _removePanel() {
            this._stopUpdating();
            this.stopDrag?.();
            const monitor = getPerformanceMonitor();
            if (monitor) monitor.enabled = false;
            if (this.panel) {
                unregisterFloatingPanel(this.panel);
                this.panel.remove();
                this.panel = null;
                this.contentEl = null;
                this.headerEl = null;
            }
        }

        _updateContent() {
            if (!this.contentEl) return;
            if (!this.panel?.isConnected) {
                this._removePanel();
                return;
            }
            // Leave sampling enabled while collapsed, but skip aggregation and table reconstruction.
            if (this.isCollapsed) return;
            const pm = getPerformanceMonitor();
            if (!pm) return;
            const allStats = pm.getAllStats();
            const snapshots = pm.getSnapshots();

            const initEntries = [];
            const domEntries = [];

            for (const [name, snap] of snapshots) {
                if (name.startsWith('init:')) {
                    const key = name.slice(5);
                    if (!config.isFeatureEnabled(key)) continue;
                    initEntries.push({ name: key, totalMs: snap.duration });
                }
            }

            const windowSeconds = (pm.windowMs || 5000) / 1000;
            for (const [name, stats] of allStats) {
                if (name.startsWith('dom:')) {
                    domEntries.push({ name: name.slice(4), ...stats, callsPerSec: stats.calls / windowSeconds });
                }
            }

            initEntries.sort((a, b) => b.totalMs - a.totalMs);
            domEntries.sort((a, b) => b.cpuPercent - a.cpuPercent);

            this.contentEl.innerHTML = '';
            this.contentEl.appendChild(
                this._createSection('init', initEntries, this.featureSectionCollapsed, (v) => {
                    this.featureSectionCollapsed = v;
                })
            );
            this.contentEl.appendChild(
                this._createSection('dom', domEntries, this.domSectionCollapsed, (v) => {
                    this.domSectionCollapsed = v;
                })
            );
        }

        _createSection(kind, entries, collapsed, setCollapsed) {
            const isInit = kind === 'init';
            const title = isInit ? 'Feature Init' : 'DOM Observers';
            const section = document.createElement('div');
            section.style.marginBottom = '8px';

            const header = document.createElement('div');
            Object.assign(header.style, {
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                cursor: 'pointer',
                padding: '4px 6px',
                background: COLORS.headerBg,
                borderRadius: '4px',
                marginBottom: collapsed ? '0' : '4px',
                userSelect: 'none',
            });

            const label = document.createElement('span');
            label.textContent = `${collapsed ? '▶' : '▼'} ${title}`;
            label.style.fontWeight = 'bold';
            label.style.fontSize = '12px';
            label.style.color = COLORS.accent;

            const count = document.createElement('span');
            count.textContent = `${entries.length}`;
            count.style.fontSize = '11px';
            count.style.color = COLORS.textDim;

            header.appendChild(label);
            header.appendChild(count);
            header.addEventListener('click', () => {
                setCollapsed(!collapsed);
                this._updateContent();
            });

            section.appendChild(header);

            if (collapsed) return section;

            if (entries.length === 0) {
                const empty = document.createElement('div');
                empty.textContent = i18n.t('performancePanel.noData');
                empty.style.padding = '4px 6px';
                empty.style.color = COLORS.textDim;
                empty.style.fontSize = '11px';
                section.appendChild(empty);
                return section;
            }

            const table = document.createElement('table');
            Object.assign(table.style, {
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '11px',
            });

            const thead = document.createElement('thead');
            const headRow = document.createElement('tr');
            const columns = isInit ? ['Name', 'Time (ms)'] : ['Name', 'Calls/s', 'Total ms', 'CPU %'];

            for (const col of columns) {
                const th = document.createElement('th');
                th.textContent = col;
                Object.assign(th.style, {
                    padding: '3px 5px',
                    textAlign: col === 'Name' ? 'left' : 'right',
                    borderBottom: `1px solid ${COLORS.borderDim}`,
                    color: COLORS.textDim,
                    fontWeight: 'normal',
                });
                headRow.appendChild(th);
            }
            thead.appendChild(headRow);
            table.appendChild(thead);

            const tbody = document.createElement('tbody');
            for (const entry of entries) {
                const row = document.createElement('tr');

                row.appendChild(this._cell(entry.name, 'left'));
                if (!isInit) row.appendChild(this._cell(formatters_js.formatFixed(entry.callsPerSec, 1), 'right'));
                row.appendChild(this._cell(formatters_js.formatFixed(entry.totalMs, 1), 'right'));
                if (!isInit) row.appendChild(this._cpuCell(entry.cpuPercent));

                tbody.appendChild(row);
            }
            table.appendChild(tbody);
            section.appendChild(table);

            return section;
        }

        _cell(text, align) {
            const td = document.createElement('td');
            td.textContent = text;
            Object.assign(td.style, {
                padding: '2px 5px',
                textAlign: align,
                borderBottom: `1px solid ${COLORS.borderDim}`,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: align === 'left' ? '160px' : 'auto',
            });
            return td;
        }

        _cpuCell(percent) {
            const td = document.createElement('td');
            td.textContent = formatters_js.formatFixed(percent, 2) + '%';
            Object.assign(td.style, {
                padding: '2px 5px',
                textAlign: 'right',
                borderBottom: `1px solid ${COLORS.borderDim}`,
                fontWeight: 'bold',
            });

            if (percent > 5) {
                td.style.color = COLORS.danger;
            } else if (percent > 1) {
                td.style.color = COLORS.warning;
            } else {
                td.style.color = COLORS.success;
            }

            return td;
        }
    }

    const pformancePanel = new PFormancePanel();

    /**
     * Opens the game's Send a Gift window with Toolasha's character name filled in.
     *
     * Nothing is sent to the game server: the window is opened without a recipient (naming one makes
     * the game look it up straight away) and the name is only typed into the box. Pressing Next is
     * left to the player.
     */


    // The character who receives gifts from players who want to support Toolasha
    const SUPPORT_CHARACTER_NAME = 'Celasha';

    const NAME_INPUT_SELECTOR = '[class*="GiftModal_recipientInput"] input';
    const INPUT_WAIT_STEP_MS = 100;
    const INPUT_WAIT_ATTEMPTS = 20;

    /**
     * @returns {boolean} True in the Steam client, where the game does not sell gifts
     */
    function isSteamClient() {
        const page = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
        return Boolean(page.electronAPI?.isSteam);
    }

    /**
     * Open the gift window and fill in the name
     * @returns {boolean} False if the game's gift window can't be opened from here
     */
    function openSupportGift() {
        const game = getGameObject();
        if (!game?.handleOpenGift) return false;

        game.handleOpenGift('');
        fillNameWhenShown(INPUT_WAIT_ATTEMPTS);
        return true;
    }

    // The window is rendered after the call returns, so wait briefly for its input
    function fillNameWhenShown(attemptsLeft) {
        const input = document.querySelector(NAME_INPUT_SELECTOR);
        if (input) {
            reactInput_js.setReactInputValue(input, SUPPORT_CHARACTER_NAME);
        } else if (attemptsLeft > 0) {
            setTimeout(() => fillNameWhenShown(attemptsLeft - 1), INPUT_WAIT_STEP_MS);
        }
    }

    /**
     * Settings UI Module
     * Injects Toolasha settings tab into the game's settings panel
     * Based on MWITools Extended approach
     */


    const COLLAPSED_GROUPS_KEY = 'toolasha_collapsedGroups';

    /**
     * Normalize typed hex color text to lowercase #rrggbb.
     * Accepts an optional leading '#' and 3- or 6-digit forms.
     * @param {string} text - Raw user input
     * @returns {string|null} Normalized color, or null if invalid
     */
    function normalizeHexColor(text) {
        const hex = String(text ?? '')
            .trim()
            .replace(/^#/, '')
            .toLowerCase();
        if (/^[0-9a-f]{3}$/.test(hex)) {
            return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
        }
        if (/^[0-9a-f]{6}$/.test(hex)) {
            return `#${hex}`;
        }
        return null;
    }

    /**
     * Clamp a number setting to the min/max declared on its input (empty/absent bounds are ignored).
     * @param {number} value
     * @param {string|number|null|undefined} min - The input's min attribute
     * @param {string|number|null|undefined} max - The input's max attribute
     * @returns {number}
     */
    function clampToInputRange(value, min, max) {
        const lower = min === '' || min == null ? NaN : Number(min);
        const upper = max === '' || max == null ? NaN : Number(max);
        let result = value;
        if (result < lower) result = lower;
        if (result > upper) result = upper;
        return result;
    }

    function getGearInputs(settingId) {
        return {
            enabledEl: document.getElementById(`${settingId}_enabled`),
            tierEl: document.getElementById(`${settingId}_tier`),
            levelEl: document.getElementById(`${settingId}_level`),
        };
    }

    class SettingsUI {
        constructor() {
            this.config = config;
            this.settingsTabsContainer = null;
            this.settingsButton = null;
            this.settingsPanel = null;
            this.tabListeners = null;
            this.settingsObserverCleanup = null;
            this.currentSettings = {};
            this.injection = null; // Ownership token for the pending settings read
            this.characterSwitchHandler = null; // Store listener reference to prevent duplicates
            this.settingsPanelCallbacks = []; // Callbacks to run when settings panel appears
            this.timerRegistry = timerRegistry_js.createTimerRegistry();
            this.collapsedGroups = new Set();
        }

        /**
         * Initialize the settings UI
         */
        async initialize() {
            if (!document.getElementById('toolasha-settings-styles')) {
                this.injectStyles();
            }

            await marketData_js.initCustomPriceOverrides();

            // Load current settings
            this.currentSettings = await settingsStorage.loadSettings();

            const savedCollapsed = await storage.get(COLLAPSED_GROUPS_KEY, 'settings', []);
            this.collapsedGroups = new Set(Array.isArray(savedCollapsed) ? savedCollapsed : []);

            if (!this.characterSwitchHandler) {
                this.characterSwitchHandler = () => {
                    this.handleCharacterSwitch();
                };
                dataManager.on('character_initialized', this.characterSwitchHandler);
            }

            this.observeSettingsPanel();
        }

        /**
         * Register a callback to be called when settings panel appears
         * @param {Function} callback - Function to call when settings panel is detected
         */
        onSettingsPanelAppear(callback) {
            if (typeof callback === 'function') {
                this.settingsPanelCallbacks.push(callback);
            }
        }

        /**
         * Handle character switch
         * Clean up old observers and re-initialize for new character's settings panel
         */
        handleCharacterSwitch() {
            // Clean up old DOM references and observers (but keep listener registered)
            this.cleanupDOM();

            // Wait for settings panel to stabilize before re-observing
            const reobserveTimeout = setTimeout(() => {
                this.observeSettingsPanel();
            }, 500);
            this.timerRegistry.registerTimeout(reobserveTimeout);
        }

        /**
         * Cleanup DOM elements and observers only (internal cleanup during character switch)
         */
        cleanupDOM() {
            this.timerRegistry.clearAll();

            if (this.settingsObserverCleanup) {
                this.settingsObserverCleanup();
                this.settingsObserverCleanup = null;
            }

            this.removeSettingsTab();
            this.settingsTabsContainer = null;
            this.currentSettings = {};
            this.injection = null;

            // Intentionally does NOT call config.clearSettingsCache() here. This method runs from
            // the character_initialized listener (see initialize()), independently of and
            // unsynchronized with feature-registry.js's authoritative character-switch lifecycle,
            // which owns clearing the cache on character_switching and reloading it on
            // character_switched. A second, uncoordinated clearSettingsCache() call from this path
            // has no reload of its own to repair it, and — depending on whether config.loadSettings()
            // happens to resolve via a real async storage round trip or a microtask-only fast path
            // (e.g. storage.js's !this.db fallback during a dropped IndexedDB connection) — could
            // land after feature-registry's reload has already repopulated settingsMap, wiping it
            // back to {} with nothing left to restore it. This module's own DOM rebuild
            // (injectSettingsTab()) already re-reads fresh settings via settingsStorage.loadSettings()
            // independent of config.settingsMap, so clearing config's cache here was never required
            // for this module's own correctness — only feature-registry.js should own that cache.
        }

        /**
         * Remove only the tab and listeners owned by the previous mount.
         */
        removeSettingsTab() {
            this.tabListeners?.abort();
            this.tabListeners = null;
            this.settingsButton?.remove();
            this.settingsPanel?.remove();
            this.settingsButton = null;
            this.settingsPanel = null;
        }

        /**
         * Inject CSS styles into page
         */
        injectStyles() {
            const styleEl = document.createElement('style');
            styleEl.id = 'toolasha-settings-styles';
            styleEl.textContent = settingsCSS;
            document.head.appendChild(styleEl);
        }

        /**
         * Discover settings through the shared observer. Only changes within the mounted
         * settings panel can complete a late tab bar or remove an injected button.
         */
        observeSettingsPanel() {
            this.settingsObserverCleanup?.();
            let stopWatching;
            const watch = (tabs) => {
                if (!tabs.isConnected || !tabs.matches(selectors_js.GAME.SETTINGS_TABS_CONTAINER)) return;
                stopWatching?.();
                if (tabs !== this.settingsTabsContainer) {
                    this.removeSettingsTab();
                    this.settingsTabsContainer = tabs;
                }
                const ensure = () => {
                    if (!tabs.isConnected) return;
                    if (this.settingsPanel && !tabs.contains(this.settingsPanel)) this.removeSettingsTab();
                    if (!tabs.contains(this.settingsButton) && !tabs.querySelector('#toolasha-settings-tab')) {
                        this.injectSettingsTab();
                    }
                    for (const callback of this.settingsPanelCallbacks) {
                        try {
                            callback();
                        } catch (error) {
                            console.error('[Toolasha Settings] Callback error:', error);
                        }
                    }
                };
                const panel = tabs.parentElement?.closest('[class*="SettingsPanel_"]') || tabs;
                stopWatching = domObserverHelpers_js.createMutationWatcher(panel, ensure);
                ensure();
            };
            const unregister = domObserver.onClass('SettingsUI', 'SettingsPanel_tabsComponentContainer', watch);
            const unregisterReady = domObserver.onReady('SettingsUI', () => {
                const existing = document.querySelectorAll(selectors_js.GAME.SETTINGS_TABS_CONTAINER);
                if (existing.length) watch(existing[existing.length - 1]);
            });
            this.settingsObserverCleanup = () => {
                unregister();
                unregisterReady();
                stopWatching?.();
                this.injection = null;
            };
        }

        /**
         * Inject Toolasha settings tab into game's settings panel
         */
        async injectSettingsTab() {
            if (this.injection) return;
            const request = {};
            this.injection = request;

            try {
                // A button-only remount keeps the panel, its selection and any edits in progress.
                // Otherwise share the pending read across remounts and use the latest watched root.
                const settings = this.settingsPanel ? this.currentSettings : await settingsStorage.loadSettings();
                if (this.injection !== request || !this.settingsTabsContainer?.isConnected) return;

                const tabsContainer = this.settingsTabsContainer.querySelector(selectors_js.GAME.TABS_FLEX_CONTAINER);
                const tabPanelsContainer = this.settingsTabsContainer.querySelector(selectors_js.GAME.TAB_PANELS_CONTAINER);
                if (!tabsContainer || !tabPanelsContainer || tabsContainer.querySelector('#toolasha-settings-tab')) return;
                this.currentSettings = settings;

                const existingTabs = Array.from(tabsContainer.querySelectorAll('button[role="tab"]'));
                const tabButton = this.settingsButton ?? this.createTabButton();
                const tabPanel = this.settingsPanel ?? this.createTabPanel();
                this.setupTabSwitching(tabButton, tabPanel, existingTabs, tabPanelsContainer);
                tabsContainer.appendChild(tabButton);
                if (this.settingsPanel) return;

                // An orphan already present before observation has no live button to restore.
                tabPanelsContainer.querySelector('#toolasha-settings')?.remove();
                this.settingsButton = tabButton;
                this.settingsPanel = tabPanel;
                tabPanelsContainer.appendChild(tabPanel);

                // Apply disabled state now that elements are in the document
                this.applyDisabledByState();

                // Populate auto-detected values if auto-detect is already on
                if (config.getSettingValue('enhanceSim_autoDetect', false)) {
                    this.populateEnhanceSimFromDetection();
                }
            } catch (error) {
                console.error('[Toolasha Settings] Error during tab injection:', error);
            } finally {
                if (this.injection === request) this.injection = null;
            }
        }

        /**
         * Create tab button
         * @returns {HTMLElement} Tab button element
         */
        createTabButton() {
            const button = document.createElement('button');
            button.id = 'toolasha-settings-tab';
            button.setAttribute('role', 'tab');
            button.setAttribute('aria-selected', 'false');
            button.setAttribute('tabindex', '-1');
            button.className = 'MuiButtonBase-root MuiTab-root MuiTab-textColorPrimary';
            button.style.minWidth = '90px';

            const span = document.createElement('span');
            span.className = 'MuiTab-wrapper';
            span.textContent = i18n.t('settings.tabLabel');

            button.appendChild(span);

            return button;
        }

        /**
         * Create tab panel with all settings
         * @returns {HTMLElement} Tab panel element
         */
        createTabPanel() {
            const panel = document.createElement('div');
            panel.id = 'toolasha-settings';
            panel.className = 'TabPanel_tabPanel__tXMJF TabPanel_hidden__26UM3';
            panel.setAttribute('role', 'tabpanel');
            panel.style.display = 'none';

            const card = document.createElement('div');
            card.className = 'toolasha-settings-card';
            card.id = 'toolasha-settings-content';

            this.addSupportNotice(card);

            this.addSearchBox(card);

            this.addIronCowToggle(card);

            this.generateSettings(card);

            this.addUtilityButtons(card);

            this.addRefreshNotice(card);

            panel.appendChild(card);

            card.addEventListener('change', (e) => this.handleSettingChange(e));

            // Add click listener for template edit buttons
            card.addEventListener('click', (e) => {
                if (e.target.classList.contains('toolasha-template-edit-btn')) {
                    const settingId = e.target.dataset.settingId;
                    this.openTemplateEditor(settingId);
                }
                if (e.target.classList.contains('toolasha-text-vars-btn')) {
                    const settingId = e.target.dataset.settingId;
                    this.openTextVariablesHelper(settingId);
                }
                if (e.target.classList.contains('toolasha-custom-price-edit-btn')) {
                    this.openCustomPriceOverridesEditor();
                }
                if (e.target.classList.contains('toolasha-scroll-defaults-btn')) {
                    scrollSimulatorUI.openDefaultsPopup();
                }
            });

            return panel;
        }

        /**
         * Generate all settings UI from config
         * @param {HTMLElement} container - Container element
         */
        generateSettings(container) {
            for (const [groupKey, group] of Object.entries(settingsSchema_js.settingsGroups)) {
                const groupContainer = document.createElement('div');
                groupContainer.className = 'toolasha-settings-group';
                groupContainer.dataset.group = groupKey;

                const header = document.createElement('h3');
                header.className = 'toolasha-settings-group-header';
                header.innerHTML = `
                <span class="collapse-icon">▼</span>
                <span class="icon">${group.icon}</span>
                ${i18n.t(`settingsSchema.groups.${groupKey}.title`)}
            `;
                header.addEventListener('click', this.toggleGroup.bind(this, groupContainer));

                const content = document.createElement('div');
                content.className = 'toolasha-settings-group-content';

                // Add computed stats summary for enhancement simulator group
                if (groupKey === 'enhancementSimulator') {
                    const summary = document.createElement('div');
                    summary.id = 'enhanceSim-stats-summary';
                    summary.style.cssText =
                        'padding:8px 12px; margin-bottom:8px; background:#1a1a2e; border:1px solid #333; border-radius:4px; font-size:12px; color:#aaa; line-height:1.6;';
                    summary.innerHTML = this.buildEnhanceSimSummaryHTML();
                    content.appendChild(summary);
                }

                for (const [settingId, settingDef] of Object.entries(group.settings)) {
                    if (settingDef.hidden) continue;
                    const settingEl = this.createSettingElement(settingId, settingDef);
                    content.appendChild(settingEl);
                }

                // Skip groups with no visible settings (all hidden or group is empty)
                if (content.children.length === 0) continue;

                groupContainer.appendChild(header);
                groupContainer.appendChild(content);

                if (this.collapsedGroups.has(groupKey)) {
                    groupContainer.classList.add('collapsed');
                }

                container.appendChild(groupContainer);
            }
        }

        /**
         * Apply disabled/greyed-out state for settings controlled by a parent checkbox
         * Reads disabledBy from schema and applies opacity + pointer-events
         */
        applyDisabledByState() {
            for (const group of Object.values(settingsSchema_js.settingsGroups)) {
                for (const [settingId, settingDef] of Object.entries(group.settings)) {
                    if (!settingDef.disabledBy) continue;

                    const parentEntry = this.config.settingsMap[settingDef.disabledBy];
                    const parentValue = parentEntry?.isTrue ?? false;
                    const settingEl = document.querySelector(`.toolasha-setting[data-setting-id="${settingId}"]`);
                    if (!settingEl) continue;

                    if (parentValue) {
                        settingEl.style.opacity = '0.4';
                        settingEl.style.pointerEvents = 'none';
                    } else {
                        settingEl.style.opacity = '';
                        settingEl.style.pointerEvents = '';
                    }
                }
            }

            // Iron Cow locking pass
            const ironCowActive = ironCowMode.isEnabled();
            for (const id of IRON_COW_SETTINGS) {
                const el = document.querySelector(`.toolasha-setting[data-setting-id="${id}"]`);
                if (!el) continue;
                if (ironCowActive) {
                    el.style.opacity = '0.35';
                    el.style.pointerEvents = 'none';
                    el.dataset.ironCowLocked = 'true';
                } else if (el.dataset.ironCowLocked) {
                    delete el.dataset.ironCowLocked;
                    el.style.opacity = '';
                    el.style.pointerEvents = '';
                }
            }
        }

        /**
         * Toggle group collapse/expand
         * @param {HTMLElement} groupContainer - Group container element
         */
        toggleGroup(groupContainer) {
            groupContainer.classList.toggle('collapsed');
            const groupKey = groupContainer.dataset.group;
            if (groupContainer.classList.contains('collapsed')) {
                this.collapsedGroups.add(groupKey);
            } else {
                this.collapsedGroups.delete(groupKey);
            }
            storage.set(COLLAPSED_GROUPS_KEY, [...this.collapsedGroups], 'settings');
        }

        /**
         * Create a single setting UI element
         * @param {string} settingId - Setting ID
         * @param {Object} settingDef - Setting definition
         * @returns {HTMLElement} Setting element
         */
        createSettingElement(settingId, settingDef) {
            const div = document.createElement('div');
            div.className = 'toolasha-setting';
            div.dataset.settingId = settingId;
            div.dataset.type = settingDef.type || 'checkbox';

            if (settingDef.notImplemented) {
                div.classList.add('not-implemented');
            }

            const labelContainer = document.createElement('div');
            labelContainer.className = 'toolasha-setting-label-container';
            labelContainer.style.display = 'flex';
            labelContainer.style.alignItems = 'center';
            labelContainer.style.flex = '1';
            labelContainer.style.gap = '6px';

            const label = document.createElement('span');
            label.className = 'toolasha-setting-label';
            label.textContent = i18n.t(`settingsSchema.settings.${settingId}.label`);

            if (settingDef.help) {
                const help = document.createElement('span');
                help.className = 'toolasha-setting-help';
                help.textContent = i18n.t(`settingsSchema.settings.${settingId}.help`);
                label.appendChild(help);
            }

            labelContainer.appendChild(label);

            const inputHTML = this.generateSettingInput(settingId, settingDef);
            const inputContainer = document.createElement('div');
            inputContainer.className = 'toolasha-setting-input';
            inputContainer.innerHTML = inputHTML;

            div.appendChild(labelContainer);
            div.appendChild(inputContainer);

            return div;
        }

        /**
         * Generate input HTML for a setting
         * @param {string} settingId - Setting ID
         * @param {Object} settingDef - Setting definition
         * @returns {string} Input HTML
         */
        generateSettingInput(settingId, settingDef) {
            const currentSetting = this.currentSettings[settingId];
            const type = settingDef.type || 'checkbox';

            switch (type) {
                case 'checkbox': {
                    const checked = currentSetting?.isTrue ?? settingDef.default ?? false;
                    return `
                    <input type="checkbox" id="${settingId}" ${checked ? 'checked' : ''} style="width:16px; height:16px; cursor:pointer; accent-color:#6b9fff;">
                `;
                }

                case 'text': {
                    let value = currentSetting?.value ?? settingDef.default ?? '';
                    // Migrate old template array format (previously type:'template') to plain string
                    const items =
                        Array.isArray(value) || (typeof value === 'string' && value.startsWith('['))
                            ? settingsSchema_js.resolveTemplateItems(value)
                            : null;
                    if (items) {
                        try {
                            value = items
                                .map((item) => (item.type === 'variable' ? item.key : (item.value ?? '')))
                                .join('');
                        } catch {
                            // A malformed legacy template may still be editable as plain text.
                        }
                    }
                    const hasVars = settingDef.templateVariables?.length > 0;
                    const input = `
                    <input type="text"
                        id="${settingId}"
                        class="toolasha-text-input"
                        value="${String(value).replace(/"/g, '&quot;')}"
                        placeholder="${settingDef.placeholder || ''}">
                `;
                    if (!hasVars) return input;
                    return `
                    <div style="display:flex; gap:6px; align-items:center;">
                        ${input}
                        <button type="button"
                            class="toolasha-text-vars-btn"
                            data-setting-id="${settingId}">
                            ${i18n.t('settings.editTemplateButton')}
                        </button>
                    </div>
                `;
                }

                case 'template': {
                    // Stored value is a JSON string of template items (legacy early
                    // builds stored a raw array) — normalize before serializing into
                    // the hidden input so the editor reads back the same items.
                    const items =
                        settingsSchema_js.resolveTemplateItems(currentSetting?.value) ??
                        settingsSchema_js.resolveTemplateItems(settingsSchema_js.resolveSettingDefault(settingDef)) ??
                        [];
                    const jsonValue = JSON.stringify(items);
                    const escapedValue = jsonValue.replace(/"/g, '&quot;');

                    return `
                    <input type="hidden"
                        id="${settingId}"
                        value="${escapedValue}">
                    <button type="button"
                        class="toolasha-template-edit-btn"
                        data-setting-id="${settingId}">
                        ${i18n.t('settings.editTemplateButton')}
                    </button>
                `;
                }

                case 'number': {
                    const value = currentSetting?.value ?? settingDef.default ?? 0;
                    return `
                    <input type="number"
                        id="${settingId}"
                        class="toolasha-number-input"
                        value="${value}"
                        min="${settingDef.min ?? ''}"
                        max="${settingDef.max ?? ''}"
                        step="${settingDef.step ?? '1'}">
                `;
                }

                case 'select': {
                    const value = currentSetting?.value ?? settingDef.default ?? '';
                    const options =
                        typeof settingDef.options === 'function' ? settingDef.options() : settingDef.options || [];
                    const optionsHTML = options
                        .map((option) => {
                            const optValue = typeof option === 'object' ? option.value : option;
                            const optLabel = typeof option === 'object' ? option.label : option;
                            // Dynamic option labels (e.g. saved loadout names) have no locale entry;
                            // Toolasha's t() returns the key itself when untranslated, so fall back to
                            // the raw label. '' values resolve via the conventional `_empty` key.
                            const optionKey = `settingsSchema.settings.${settingId}.options.${optValue === '' ? '_empty' : optValue}`;
                            const translated = i18n.t(optionKey);
                            let translatedLabel = translated === optionKey ? optLabel : translated;
                            if (translatedLabel.endsWith(' (Unavailable)')) {
                                translatedLabel =
                                    translatedLabel.slice(0, -' (Unavailable)'.length) +
                                    i18n.t('settingsSchema.selectUnavailableSuffix');
                            }
                            const selected = optValue === value ? 'selected' : '';
                            return `<option value="${optValue}" ${selected}>${translatedLabel}</option>`;
                        })
                        .join('');

                    return `
                    <select id="${settingId}" class="toolasha-select-input">
                        ${optionsHTML}
                    </select>
                `;
                }

                case 'color': {
                    const value = currentSetting?.value ?? settingDef.value ?? settingDef.default ?? '#000000';
                    return `
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <input type="color"
                            id="${settingId}"
                            class="toolasha-color-input"
                            value="${value}">
                        <input type="text"
                            id="${settingId}_text"
                            class="toolasha-color-text-input"
                            value="${value}"
                            maxlength="7"
                            spellcheck="false"
                            style="width: 80px; padding: 4px; background: #2a2a2a; color: white; border: 1px solid #555; border-radius: 3px;">
                    </div>
                `;
                }

                case 'enhanceGear': {
                    const val = currentSetting?.value ?? settingDef.default ?? { enabled: true, level: 0 };
                    const enabled = val.enabled ?? true;
                    const tier = val.tier || '';
                    const level = val.level ?? 0;
                    const hasTiers = settingDef.tiers && settingDef.tiers.length > 0;
                    const checkedMeansAuto = settingDef.checkedMeansAuto || false;

                    // Inputs disabled when: gear unchecked (not equipped) OR checkedMeansAuto and checked
                    const inputsDisabled = checkedMeansAuto ? enabled : !enabled;
                    const disabledStyle = inputsDisabled ? 'opacity:0.4; pointer-events:none;' : '';

                    let tierHTML = '';
                    if (hasTiers) {
                        const options = settingDef.tiers
                            .map((tierOpt) => {
                                const tierKey = `settingsSchema.tierLabels.${tierOpt.value}`;
                                const tierTranslated = i18n.t(tierKey);
                                const tierLabel = tierTranslated === tierKey ? tierOpt.label : tierTranslated;
                                return `<option value="${tierOpt.value}" ${tierOpt.value === tier ? 'selected' : ''}>${tierLabel}</option>`;
                            })
                            .join('');
                        tierHTML = `<select id="${settingId}_tier" class="toolasha-select-input" style="width:100px; font-size:12px; padding:2px 4px; ${disabledStyle}">${options}</select>`;
                    }

                    return `
                    <div style="display:flex; align-items:center; gap:6px;" data-checked-means-auto="${checkedMeansAuto}">
                        <input type="checkbox" id="${settingId}_enabled" ${enabled ? 'checked' : ''} style="width:16px; height:16px; cursor:pointer;">
                        ${tierHTML}
                        <input type="number" id="${settingId}_level" value="${level}" min="0" max="20" style="width:48px; background:#1a1a2e; color:#e0e0e0; border:1px solid #444; border-radius:3px; padding:2px 4px; font-size:12px; text-align:center; ${disabledStyle}">
                    </div>
                `;
                }

                case 'slider': {
                    const value = currentSetting?.value ?? settingDef.default ?? 0;
                    return `
                    <div style="display: flex; align-items: center; gap: 12px; width: 100%;">
                        <input type="range"
                            id="${settingId}"
                            class="toolasha-slider-input"
                            value="${value}"
                            min="${settingDef.min ?? 0}"
                            max="${settingDef.max ?? 1}"
                            step="${settingDef.step ?? 0.01}"
                            style="flex: 1;">
                        <span id="${settingId}_value" class="toolasha-slider-value" style="min-width: 50px; color: #aaa; font-size: 0.9em;">${value}</span>
                    </div>
                `;
                }

                case 'customPriceOverrides': {
                    const overrides = marketData_js.getCustomPriceOverrides();
                    const count = Object.keys(overrides).length;
                    return `
                    <input type="hidden"
                        id="${settingId}"
                        value="">
                    <button type="button"
                        class="toolasha-custom-price-edit-btn"
                        data-setting-id="${settingId}">
                        ${i18n.t('settings.manageOverridesButton', { count })}
                    </button>
                `;
                }

                case 'checkboxWithButton': {
                    const checkedCwb = currentSetting?.isTrue ?? settingDef.default ?? false;
                    const btnLabel = settingDef.buttonLabel ?? i18n.t('settings.configureButtonDefault');
                    return `
                    <div style="display:flex; align-items:center; gap:8px;">
                        <button type="button"
                            class="toolasha-scroll-defaults-btn"
                            data-setting-id="${settingId}">
                            ${btnLabel}
                        </button>
                        <input type="checkbox"
                            id="${settingId}"
                            ${checkedCwb ? 'checked' : ''}
                            style="width:18px; height:18px; cursor:pointer;">
                    </div>
                `;
                }

                default:
                    return `<span style="color: red;">${i18n.t('settings.unknownSettingType', { type })}</span>`;
            }
        }

        /**
         * Add the one-line "support Toolasha" notice. Its button opens the game's gift window with the
         * name filled in, or copies the name if the window can't be opened. Steam sells no gifts, so
         * the line has no button there.
         * @param {HTMLElement} container - Container element
         */
        addSupportNotice(container) {
            const notice = document.createElement('div');
            notice.className = 'toolasha-support-notice';
            notice.style.cssText = 'display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px;';

            const text = document.createElement('span');
            text.textContent = i18n.t('settings.supportNotice', { name: SUPPORT_CHARACTER_NAME });
            notice.appendChild(text);

            if (!isSteamClient()) {
                const giftBtn = document.createElement('button');
                giftBtn.textContent = i18n.t('settings.supportSendGift');
                giftBtn.className = 'toolasha-utility-button';
                giftBtn.addEventListener('click', async () => {
                    if (openSupportGift()) return;
                    try {
                        await navigator.clipboard.writeText(SUPPORT_CHARACTER_NAME);
                        giftBtn.textContent = i18n.t('settings.supportNameCopied');
                    } catch (error) {
                        console.error('[SettingsUI] Failed to copy the character name:', error);
                    }
                });
                notice.appendChild(giftBtn);
            }

            container.appendChild(notice);
        }

        /**
         * Add search box to filter settings
         * @param {HTMLElement} container - Container element
         */
        addSearchBox(container) {
            const searchContainer = document.createElement('div');
            searchContainer.className = 'toolasha-search-container';
            searchContainer.style.cssText = `
            margin-bottom: 20px;
            display: flex;
            gap: 8px;
            align-items: center;
        `;

            const searchInput = document.createElement('input');
            searchInput.type = 'text';
            searchInput.className = 'toolasha-search-input';
            searchInput.placeholder = i18n.t('settings.searchPlaceholder');
            searchInput.style.cssText = `
            flex: 1;
            padding: 8px 12px;
            background: #2a2a2a;
            color: white;
            border: 1px solid #555;
            border-radius: 4px;
            font-size: 14px;
        `;

            const clearButton = document.createElement('button');
            clearButton.textContent = i18n.t('settings.clearButton');
            clearButton.className = 'toolasha-search-clear';
            clearButton.style.cssText = `
            padding: 8px 16px;
            background: #444;
            color: white;
            border: 1px solid #555;
            border-radius: 4px;
            cursor: pointer;
            font-size: 14px;
        `;
            clearButton.style.display = 'none';

            const filterSettings = (query) => {
                const lowerQuery = query.toLowerCase().trim();

                if (!lowerQuery) {
                    document.querySelectorAll('.toolasha-setting').forEach((setting) => {
                        setting.style.display = 'flex';
                    });
                    document.querySelectorAll('.toolasha-settings-group').forEach((group) => {
                        group.style.display = 'block';
                    });
                    clearButton.style.display = 'none';
                    return;
                }

                clearButton.style.display = 'block';

                document.querySelectorAll('.toolasha-settings-group').forEach((group) => {
                    let visibleCount = 0;

                    group.querySelectorAll('.toolasha-setting').forEach((setting) => {
                        const label = setting.querySelector('.toolasha-setting-label');
                        const searchText = Array.from(label?.childNodes ?? [], (node) => node.textContent)
                            .join(' ')
                            .toLowerCase();

                        if (searchText.includes(lowerQuery)) {
                            setting.style.display = 'flex';
                            visibleCount++;
                        } else {
                            setting.style.display = 'none';
                        }
                    });

                    if (visibleCount === 0) {
                        group.style.display = 'none';
                    } else {
                        group.style.display = 'block';
                    }
                });
            };

            searchInput.addEventListener('input', (e) => {
                filterSettings(e.target.value);
            });

            clearButton.addEventListener('click', () => {
                searchInput.value = '';
                filterSettings('');
                searchInput.focus();
            });

            searchContainer.appendChild(searchInput);
            searchContainer.appendChild(clearButton);
            container.appendChild(searchContainer);
        }

        /**
         * Add utility buttons (Reset, Export, Import, Fetch Prices)
         * @param {HTMLElement} container - Container element
         */
        addUtilityButtons(container) {
            const buttonsDiv = document.createElement('div');
            buttonsDiv.className = 'toolasha-utility-buttons';

            function addButton(label, onClick, extraClass) {
                const button = document.createElement('button');
                button.textContent = label;
                button.className = 'toolasha-utility-button';
                if (extraClass) button.classList.add(extraClass);
                button.addEventListener('click', onClick);
                buttonsDiv.appendChild(button);
                return button;
            }

            addButton(i18n.t('settings.copySettingsToOthersButton'), () => this.handleSync(), 'toolasha-sync-button');
            addButton(
                i18n.t('settings.fetchPricesButton'),
                (event) => this.handleFetchPrices(event.currentTarget),
                'toolasha-fetch-prices-button'
            );
            addButton(i18n.t('settings.allOffButton'), () => this.handleAllOff(restoreBtn));
            const restoreBtn = addButton(i18n.t('settings.restoreButton'), () => this.handleRestore(restoreBtn));
            restoreBtn.style.display = 'none';
            addButton(i18n.t('settings.resetButton'), () => this.handleReset());
            addButton(i18n.t('settings.exportButton'), () => this.handleExport());
            addButton(i18n.t('settings.importButton'), () => this.handleImport());
            addButton(i18n.t('settings.pformanceButton'), () => pformancePanel.show());

            // Show restore immediately if a snapshot already exists from a prior All Off
            this._getAllOffSnapshotKey().then((key) =>
                storage.getJSON(key, 'settings', null).then((snap) => {
                    if (snap) restoreBtn.style.display = '';
                })
            );

            container.appendChild(buttonsDiv);
        }

        /**
         * Add refresh notice
         * @param {HTMLElement} container - Container element
         */
        addRefreshNotice(container) {
            const notice = document.createElement('div');
            notice.className = 'toolasha-refresh-notice';
            notice.textContent = i18n.t('settings.refreshNotice');
            container.appendChild(notice);
        }

        /**
         * Setup tab switching functionality
         * @param {HTMLElement} tabButton - Toolasha tab button
         * @param {HTMLElement} tabPanel - Toolasha tab panel
         * @param {HTMLElement[]} existingTabs - Existing tab buttons
         * @param {HTMLElement} tabPanelsContainer - Tab panels container
         */
        setupTabSwitching(tabButton, tabPanel, existingTabs, tabPanelsContainer) {
            const switchToTab = (targetButton, targetPanel) => {
                const allPanels = tabPanelsContainer.querySelectorAll('[class*="TabPanel_tabPanel"]');
                allPanels.forEach((panel) => {
                    panel.style.display = 'none';
                    panel.classList.add('TabPanel_hidden__26UM3');
                });

                // Deactivate this panel's own tabs only. Every other tab bar on the page (Marketplace, chat,
                // inventory) belongs to the game, which will not repaint a selection stripped from it.
                const allButtons = [...existingTabs, tabButton];
                allButtons.forEach((btn) => {
                    btn.setAttribute('aria-selected', 'false');
                    btn.setAttribute('tabindex', '-1');
                    btn.classList.remove('Mui-selected');
                });

                targetButton.setAttribute('aria-selected', 'true');
                targetButton.setAttribute('tabindex', '0');
                targetButton.classList.add('Mui-selected');
                targetPanel.style.display = 'block';
                targetPanel.classList.remove('TabPanel_hidden__26UM3');

                const titleEl = document.querySelector('[class*="SettingsPanel_title"]');
                if (titleEl) {
                    if (targetButton.id === 'toolasha-settings-tab') {
                        const ver = (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window).Toolasha?.version || '';
                        titleEl.textContent = i18n.t('settings.toolashaTabTitle', { version: ver });
                    } else {
                        titleEl.textContent = i18n.t('settings.nativeSettingsTabTitle');
                    }
                }
            };

            // React may replace the tab bar while keeping some or all native buttons.
            this.tabListeners?.abort();
            this.tabListeners = new AbortController();
            const { signal } = this.tabListeners;
            tabButton.addEventListener('click', () => switchToTab(tabButton, tabPanel), { signal });
            existingTabs.forEach((existingTab, index) => {
                const selectTab = () => {
                    const correspondingPanel = tabPanelsContainer.children[index];
                    if (correspondingPanel) {
                        switchToTab(existingTab, correspondingPanel);
                    }
                };
                existingTab.addEventListener('click', selectTab, { signal });
            });
        }

        /**
         * Handle setting change
         * @param {Event} event - Change event
         */
        async handleSettingChange(event) {
            let input = event.target;
            if (!input.id) return;

            // Typed hex box: validate, then route through the color picker so the normal color path saves it
            if (input.classList.contains('toolasha-color-text-input')) {
                const picker = document.getElementById(input.id.replace(/_text$/, ''));
                if (!picker) return;
                const normalized = normalizeHexColor(input.value);
                if (!normalized) {
                    input.value = picker.value;
                    return;
                }
                picker.value = normalized;
                input = picker;
            }

            let settingId = input.id;

            // Block changes to locked settings while Iron Cow mode is active
            if (ironCowMode.isEnabled() && IRON_COW_SETTINGS.has(settingId)) return;
            const settingEl = input.closest('.toolasha-setting');
            const type = settingEl?.dataset.type || 'checkbox';
            const isCheckboxType = type === 'checkbox' || type === 'checkboxWithButton';

            // Handle enhanceGear compound inputs
            if (type === 'enhanceGear') {
                // The real setting ID is on the container element
                settingId = settingEl?.dataset.settingId;
                if (!settingId) return;

                const { enabledEl, tierEl, levelEl } = getGearInputs(settingId);

                const value = {
                    enabled: enabledEl?.checked ?? true,
                    tier: tierEl?.value || '',
                    level: parseInt(levelEl?.value, 10) || 0,
                };

                // Update disabled state on sub-inputs
                const container = enabledEl?.parentElement;
                const checkedMeansAuto = container?.dataset.checkedMeansAuto === 'true';
                const inputsDisabled = checkedMeansAuto ? value.enabled : !value.enabled;
                const style = inputsDisabled ? 'opacity:0.4; pointer-events:none;' : '';
                for (const input of [tierEl, levelEl]) {
                    if (input)
                        input.style.cssText =
                            input.style.cssText.replace(/opacity:[^;]*;?\s*pointer-events:[^;]*;?/g, '') + style;
                }

                await settingsStorage.setSetting(settingId, value);
                if (!this.currentSettings[settingId]) this.currentSettings[settingId] = {};
                this.currentSettings[settingId].value = value;
                this.config.setSettingValue(settingId, value);
                this.updateEnhanceSimSummary();
                return;
            }

            let value;

            if (isCheckboxType) {
                value = input.checked;
            } else if (type === 'number' || type === 'slider') {
                value = parseFloat(input.value) || 0;
                if (type === 'number') {
                    // Typed values bypass the input's min/max attributes, so enforce them here and
                    // show the user the value that was actually saved.
                    value = clampToInputRange(value, input.min, input.max);
                    input.value = String(value);
                }
                if (type === 'slider') {
                    const valueDisplay = document.getElementById(`${settingId}_value`);
                    if (valueDisplay) {
                        valueDisplay.textContent = value;
                    }
                }
            } else if (type === 'color') {
                value = input.value;
                const textInput = document.getElementById(`${settingId}_text`);
                if (textInput) {
                    textInput.value = value;
                }
            } else {
                value = input.value;
            }

            await settingsStorage.setSetting(settingId, value);

            // Update local cache immediately
            if (!this.currentSettings[settingId]) {
                this.currentSettings[settingId] = {};
            }
            if (isCheckboxType) {
                this.currentSettings[settingId].isTrue = value;
            } else {
                this.currentSettings[settingId].value = value;
            }

            // Update config module (for backward compatibility)
            if (isCheckboxType) {
                this.config.setSetting(settingId, value);
            } else {
                this.config.setSettingValue(settingId, value);
            }

            if (type === 'color') {
                this.config.applyColorSettings();
            }

            // Update disabled state for dependent settings
            if (isCheckboxType) {
                this.applyDisabledByState();

                // When enhanceSim_autoDetect is toggled, manage gear input display
                if (settingId === 'enhanceSim_autoDetect') {
                    if (value) {
                        this.populateEnhanceSimFromDetection();
                    } else {
                        this.restoreEnhanceSimSavedValues();
                    }
                }
            }

            if (settingId.startsWith('enhanceSim_')) {
                this.updateEnhanceSimSummary();
            }
        }

        /**
         * Populate enhancement sim gear inputs with auto-detected values from character data.
         * Saves current values first so they can be restored when toggling off.
         */
        populateEnhanceSimFromDetection() {
            const detected = enhancementConfig_js.getDetectedGearSettings();
            if (!detected) return;

            // Save current input values before overwriting
            this._enhanceSimSavedValues = {};

            for (const [settingId, value] of Object.entries(detected)) {
                if (value && typeof value === 'object' && 'enabled' in value) {
                    // Compound gear setting
                    const { enabledEl, tierEl, levelEl } = getGearInputs(settingId);

                    // Save current state
                    this._enhanceSimSavedValues[settingId] = {
                        enabled: enabledEl?.checked ?? true,
                        tier: tierEl?.value || '',
                        level: levelEl?.value || '0',
                    };

                    // Apply detected values
                    if (enabledEl) enabledEl.checked = value.enabled;
                    if (tierEl && value.tier) tierEl.value = value.tier;
                    if (levelEl) levelEl.value = value.level;
                } else {
                    // Simple setting (checkbox or value)
                    const el = document.getElementById(settingId);
                    if (!el) continue;

                    if (typeof value === 'boolean') {
                        this._enhanceSimSavedValues[settingId] = el.checked;
                        el.checked = value;
                    } else {
                        this._enhanceSimSavedValues[settingId] = el.value;
                        el.value = value;
                    }
                }
            }
        }

        /**
         * Restore previously saved enhancement sim values when auto-detect is toggled off.
         */
        restoreEnhanceSimSavedValues() {
            if (!this._enhanceSimSavedValues) return;

            for (const [settingId, saved] of Object.entries(this._enhanceSimSavedValues)) {
                if (saved && typeof saved === 'object' && 'enabled' in saved) {
                    // Compound gear setting
                    const { enabledEl, tierEl, levelEl } = getGearInputs(settingId);

                    if (enabledEl) enabledEl.checked = saved.enabled;
                    if (tierEl) tierEl.value = saved.tier;
                    if (levelEl) levelEl.value = saved.level;
                } else if (typeof saved === 'boolean') {
                    const el = document.getElementById(settingId);
                    if (el) el.checked = saved;
                } else {
                    const el = document.getElementById(settingId);
                    if (el) el.value = saved;
                }
            }

            this._enhanceSimSavedValues = null;
        }

        /**
         * Build HTML for the enhancement sim computed stats summary.
         * @returns {string} HTML string
         */
        buildEnhanceSimSummaryHTML() {
            try {
                const params = enhancementConfig_js.getEnhancingParams();
                const fmt = (v) => (typeof v === 'number' ? formatters_js.localizeDecimal(v.toFixed(2).replace(/\.?0+$/, '')) : v);
                return `
                <span style="color:#6b9fff; font-weight:bold;">${i18n.t('settings.enhanceSimStatsHeader')}</span><br>
                ${i18n.t('settings.enhanceSimEffectiveLevel')} <span style="color:#e0e0e0;">${fmt(params.enhancingLevel)}</span> &nbsp;|&nbsp;
                ${i18n.t('settings.enhanceSimToolSuccess')} <span style="color:#e0e0e0;">${fmt(params.toolBonus)}%</span> &nbsp;|&nbsp;
                ${i18n.t('settings.enhanceSimSpeed')} <span style="color:#e0e0e0;">${fmt(params.speedBonus)}%</span><br>
                ${i18n.t('settings.enhanceSimDrinkConc')} <span style="color:#e0e0e0;">${fmt((params.guzzlingBonus - 1) * 100)}%</span> &nbsp;|&nbsp;
                ${i18n.t('settings.enhanceSimRareFind')} <span style="color:#e0e0e0;">${fmt(params.rareFindBonus)}%</span> &nbsp;|&nbsp;
                ${i18n.t('settings.enhanceSimExperience')} <span style="color:#e0e0e0;">${fmt(params.experienceBonus)}%</span>
            `;
            } catch {
                return `<span style="color:#666;">${i18n.t('settings.enhanceSimStatsUnavailable')}</span>`;
            }
        }

        /**
         * Update the enhancement sim stats summary in place.
         */
        updateEnhanceSimSummary() {
            const el = document.getElementById('enhanceSim-stats-summary');
            if (el) {
                el.innerHTML = this.buildEnhanceSimSummaryHTML();
            }
        }

        /**
         * Handle sync settings to all characters
         */
        async handleSync() {
            const knownCharacters = await this.config.getKnownCharacters();
            const currentId = String(dataManager.getCurrentCharacterId() || '');
            const others = knownCharacters.filter((c) => c.id !== currentId);

            if (others.length === 0) {
                alert(i18n.t('settings.onlyOneCharacterAlert'));
                return;
            }

            // Build a small modal with checkboxes for each character
            const overlay = document.createElement('div');
            overlay.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;`;

            const dialog = document.createElement('div');
            dialog.style.cssText = `background:#1a1a2e;border:1px solid rgba(74,158,255,0.5);border-radius:10px;padding:20px;min-width:280px;font-family:'Segoe UI',sans-serif;color:#e0e0e0;`;

            const title = document.createElement('div');
            title.style.cssText = `font-size:14px;font-weight:700;color:#4a9eff;margin-bottom:12px;`;
            title.textContent = i18n.t('settings.copySettingsToTitle');
            dialog.appendChild(title);

            const checkboxes = others.map((char) => {
                const row = document.createElement('label');
                row.style.cssText = `display:flex;align-items:center;gap:8px;padding:6px 0;cursor:pointer;`;
                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.checked = true;
                cb.value = char.id;
                const nameSpan = document.createElement('span');
                nameSpan.textContent =
                    char.name !== char.id ? char.name : i18n.t('settings.characterFallbackName', { id: char.id });
                // The end of the ID tells apart characters that share a name
                const idSpan = document.createElement('span');
                idSpan.style.cssText = 'color:#777;font-size:11px;';
                idSpan.textContent = `…${char.id.slice(-4)}`;
                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.textContent = '×';
                removeBtn.title = i18n.t('settings.removeCharacterTooltip');
                removeBtn.style.cssText =
                    'margin-left:auto;background:transparent;border:none;color:#888;font-size:16px;line-height:1;cursor:pointer;padding:0 4px;';
                removeBtn.addEventListener('click', async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (
                        !confirm(
                            i18n.t('settings.removeCharacterConfirm', { name: nameSpan.textContent, suffix: idSpan.textContent })
                        )
                    ) {
                        return;
                    }
                    if (await this.config.removeKnownCharacter(char.id)) row.remove();
                });
                row.appendChild(cb);
                row.appendChild(nameSpan);
                row.appendChild(idSpan);
                row.appendChild(removeBtn);
                dialog.appendChild(row);
                return cb;
            });

            const btnRow = document.createElement('div');
            btnRow.style.cssText = `display:flex;gap:8px;margin-top:16px;justify-content:flex-end;`;

            const cancelBtn = document.createElement('button');
            cancelBtn.textContent = i18n.t('settings.cancelButton');
            cancelBtn.style.cssText = `padding:6px 14px;border:1px solid #555;background:transparent;color:#aaa;border-radius:4px;cursor:pointer;`;

            const copyBtn = document.createElement('button');
            copyBtn.textContent = i18n.t('settings.copySettingsConfirmButton');
            copyBtn.style.cssText = `padding:6px 14px;background:#4a9eff;border:none;color:#fff;border-radius:4px;cursor:pointer;font-weight:600;`;

            btnRow.appendChild(cancelBtn);
            btnRow.appendChild(copyBtn);
            dialog.appendChild(btnRow);
            overlay.appendChild(dialog);
            document.body.appendChild(overlay);

            const close = () => overlay.remove();
            cancelBtn.addEventListener('click', close);
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) close();
            });

            copyBtn.addEventListener('click', async () => {
                const selected = checkboxes.filter((cb) => cb.isConnected && cb.checked).map((cb) => cb.value);
                close();
                if (selected.length === 0) return;
                const result = await this.config.syncSettingsToAllCharacters(selected);
                if (result.success) {
                    alert(i18n.t('settings.syncSuccessAlert', { count: result.count }));
                } else {
                    alert(i18n.t('settings.syncFailureAlert', { error: result.error || i18n.t('settings.unknownErrorFallback') }));
                }
            });
        }

        /**
         * Handle fetch latest prices
         * @param {HTMLElement} button - Button element for state updates
         */
        async handleFetchPrices(button) {
            const originalText = button.textContent;
            button.disabled = true;
            button.textContent = i18n.t('settings.fetchingStatus');
            let succeeded = false;

            try {
                const result = await marketAPI.clearCacheAndRefetch();

                if (result) {
                    // Success - clear listing price display cache to force re-render
                    document.querySelectorAll('.mwi-listing-prices-set').forEach((table) => {
                        table.classList.remove('mwi-listing-prices-set');
                    });

                    button.textContent = i18n.t('settings.updatedStatus');
                    button.style.backgroundColor = '#00ff00';
                    button.style.color = '#000';
                    succeeded = true;
                } else {
                    button.textContent = i18n.t('settings.failedStatus');
                    button.style.backgroundColor = '#ff0000';
                }
            } catch (error) {
                console.error('[SettingsUI] Fetch prices failed:', error);

                button.textContent = i18n.t('settings.errorStatus');
                button.style.backgroundColor = '#ff0000';
            }

            const resetTimeout = setTimeout(
                () => {
                    button.textContent = originalText;
                    button.style.backgroundColor = '';
                    if (succeeded) button.style.color = '';
                    button.disabled = false;
                },
                succeeded ? 2000 : 3000
            );
            this.timerRegistry.registerTimeout(resetTimeout);
        }

        /**
         * Handle reset to defaults
         */
        async handleReset() {
            if (!confirm(i18n.t('settings.resetConfirm'))) {
                return;
            }

            await settingsStorage.resetToDefaults();
            await this.config.resetToDefaults();

            alert(i18n.t('settings.resetDoneAlert'));
            window.location.reload();
        }

        /**
         * Handle export settings
         */
        async handleExport() {
            const json = await settingsStorage.exportSettings();

            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `toolasha-settings-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
        }

        /**
         * Handle import settings
         */
        async handleImport() {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.json';

            input.addEventListener('change', async (e) => {
                const file = e.target.files[0];
                if (!file) return;

                try {
                    const text = await file.text();
                    const result = await settingsStorage.importSettings(text);

                    if (result) {
                        alert(i18n.t('settings.importSuccessAlert', { imported: result.imported, skipped: result.skipped }));
                        window.location.reload();
                    } else {
                        alert(i18n.t('settings.importFailedFormatAlert'));
                    }
                } catch (error) {
                    console.error('[Toolasha Settings] Import error:', error);
                    alert(i18n.t('settings.importFailedAlert'));
                }
            });

            input.click();
        }

        /**
         * Returns the per-character storage key for the All Off snapshot.
         * @returns {Promise<string>}
         */
        async _getAllOffSnapshotKey() {
            const cid = dataManager.getCurrentCharacterId?.();
            return cid ? `toolasha_allOffSnapshot_${cid}` : 'toolasha_allOffSnapshot';
        }

        /**
         * Handle All Off — snapshots all checkbox values then sets them all to false.
         * @param {HTMLElement} restoreBtn
         */
        async handleAllOff(restoreBtn) {
            const snapshot = {};
            for (const group of Object.values(settingsSchema_js.settingsGroups)) {
                for (const [id, def] of Object.entries(group.settings)) {
                    const type = def.type || 'checkbox';
                    if (type !== 'checkbox' && type !== 'checkboxWithButton') continue;
                    if (id === 'ironCow_enabled') continue;
                    const entry = this.config.settingsMap[id];
                    if (!entry) continue;
                    snapshot[id] = entry.isTrue ?? false;
                }
            }
            const key = await this._getAllOffSnapshotKey();
            await storage.setJSON(key, snapshot, 'settings', true);

            for (const id of Object.keys(snapshot)) {
                this.config.setSetting(id, false);
                if (this.currentSettings[id]) {
                    this.currentSettings[id].isTrue = false;
                }
            }

            this._syncAllCheckboxInputs();
            this.applyDisabledByState();
            restoreBtn.style.display = '';
        }

        /**
         * Handle Restore — restores checkbox values from the All Off snapshot.
         * @param {HTMLElement} restoreBtn
         */
        async handleRestore(restoreBtn) {
            const key = await this._getAllOffSnapshotKey();
            const snapshot = await storage.getJSON(key, 'settings', null);
            if (!snapshot) return;

            for (const [id, value] of Object.entries(snapshot)) {
                const entry = this.config.settingsMap[id];
                if (!entry) continue;
                this.config.setSetting(id, value);
                if (this.currentSettings[id]) {
                    this.currentSettings[id].isTrue = value;
                }
            }
            await storage.delete(key, 'settings');

            this._syncAllCheckboxInputs();
            this.applyDisabledByState();
            restoreBtn.style.display = 'none';
        }

        /**
         * Syncs all checkbox DOM inputs to match their current config values.
         * Used after bulk changes (All Off / Restore).
         */
        _syncAllCheckboxInputs() {
            for (const group of Object.values(settingsSchema_js.settingsGroups)) {
                for (const [id, def] of Object.entries(group.settings)) {
                    const type = def.type || 'checkbox';
                    if (type !== 'checkbox' && type !== 'checkboxWithButton') continue;
                    const entry = this.config.settingsMap[id];
                    if (!entry) continue;
                    const input = document.querySelector(
                        `.toolasha-setting[data-setting-id="${id}"] input[type="checkbox"]`
                    );
                    if (input) input.checked = entry.isTrue ?? false;
                }
            }
        }

        /**
         * Open variable-helper popup for freeform text settings with templateVariables.
         * @param {string} settingId - Setting ID
         */
        openTextVariablesHelper(settingId) {
            const setting = this.findSettingDef(settingId);
            if (!setting?.templateVariables?.length) return;

            const textInput = document.getElementById(settingId);
            if (!textInput) return;

            const overlay = document.createElement('div');
            overlay.style.cssText = `
            position: fixed;
            top: 0; left: 0;
            width: 100%; height: 100%;
            background: rgba(0,0,0,0.8);
            z-index: 100000;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

            const modal = document.createElement('div');
            modal.style.cssText = `
            background: #1a1a1a;
            border: 2px solid #3a3a3a;
            border-radius: 8px;
            padding: 20px;
            max-width: 500px;
            width: 90%;
            color: #e0e0e0;
        `;

            const header = document.createElement('div');
            header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 16px;
            border-bottom: 2px solid #3a3a3a;
            padding-bottom: 10px;
        `;
            header.innerHTML = `
            <h3 style="margin:0; color:#e0e0e0;">${i18n.t('settings.editTemplateButton')}</h3>
            <button style="background:none; border:none; color:#e0e0e0; font-size:32px; cursor:pointer; padding:0; line-height:1;">×</button>
        `;
            header.querySelector('button').onclick = () => overlay.remove();

            const textareaLabel = document.createElement('p');
            textareaLabel.style.cssText = 'margin: 0 0 8px; font-size:13px; color:#9ca3af;';
            textareaLabel.textContent = i18n.t('settings.messageTextLabel');

            const textarea = document.createElement('textarea');
            textarea.value = textInput.value;
            textarea.style.cssText = `
            width: 100%;
            box-sizing: border-box;
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            color: #e0e0e0;
            font-size: 13px;
            padding: 8px;
            resize: vertical;
            min-height: 80px;
            margin-bottom: 16px;
            font-family: monospace;
        `;

            const varsLabel = document.createElement('p');
            varsLabel.style.cssText = 'margin: 0 0 8px; font-size:13px; color:#9ca3af;';
            varsLabel.textContent = i18n.t('settings.clickVariableHint');

            const chipsRow = document.createElement('div');
            chipsRow.style.cssText = 'display:flex; flex-wrap:wrap; gap:8px; margin-bottom:20px;';

            for (const v of setting.templateVariables) {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.style.cssText = `
                background: #2a4a7c;
                border: 1px solid #3a5a8c;
                border-radius: 4px;
                color: #e0e0e0;
                padding: 4px 10px;
                cursor: pointer;
                font-size: 13px;
            `;
                chip.title = settingsSchema_js.resolveTemplateVariableDescription(setting, v);
                chip.textContent = settingsSchema_js.resolveTemplateVariableLabel(setting, v);
                chip.onclick = () => {
                    const start = textarea.selectionStart;
                    const end = textarea.selectionEnd;
                    const val = textarea.value;
                    textarea.value = val.slice(0, start) + v.key + val.slice(end);
                    textarea.selectionStart = textarea.selectionEnd = start + v.key.length;
                    textarea.focus();
                };
                chipsRow.appendChild(chip);
            }

            const footer = document.createElement('div');
            footer.style.cssText = 'display:flex; justify-content:flex-end; gap:8px;';

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.textContent = i18n.t('settings.cancelButton');
            cancelBtn.style.cssText = `
            background: #3a3a3a; border: 1px solid #5a5a5a;
            border-radius: 4px; color: #e0e0e0;
            padding: 8px 16px; cursor: pointer; font-size: 13px;
        `;
            cancelBtn.onclick = () => overlay.remove();

            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.textContent = i18n.t('settings.saveButton');
            saveBtn.style.cssText = `
            background: #4a7c59; border: 1px solid #5a8c69;
            border-radius: 4px; color: #e0e0e0;
            padding: 8px 16px; cursor: pointer; font-size: 13px;
        `;
            saveBtn.onclick = () => {
                textInput.value = textarea.value;
                textInput.dispatchEvent(new Event('change', { bubbles: true }));
                overlay.remove();
            };

            footer.appendChild(cancelBtn);
            footer.appendChild(saveBtn);
            modal.appendChild(header);
            modal.appendChild(textareaLabel);
            modal.appendChild(textarea);
            modal.appendChild(varsLabel);
            modal.appendChild(chipsRow);
            modal.appendChild(footer);
            overlay.appendChild(modal);
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) overlay.remove();
            });
            document.body.appendChild(overlay);
            textarea.focus();
        }

        /**
         * Open template editor modal
         * @param {string} settingId - Setting ID
         */
        openTemplateEditor(settingId) {
            const setting = this.findSettingDef(settingId);
            if (!setting || !setting.templateVariables) {
                return;
            }

            const input = document.getElementById(settingId);
            let currentValue = settingsSchema_js.resolveTemplateItems(settingsSchema_js.resolveSettingDefault(setting)) ?? [];

            // Hidden input holds a JSON string of items. Try the single-encoded
            // shape first; fall back to one unwrap for pages rendered before the
            // storage-shape fix (double-encoded string).
            if (input && input.value) {
                try {
                    const items = settingsSchema_js.resolveTemplateItems(input.value) ?? settingsSchema_js.resolveTemplateItems(JSON.parse(input.value));
                    if (items) {
                        currentValue = items;
                    }
                } catch (e) {
                    console.error('[Settings] Failed to parse template value:', e);
                }
            }

            // Deep clone to avoid mutating original
            const templateItems = JSON.parse(JSON.stringify(currentValue));

            const overlay = document.createElement('div');
            overlay.className = 'toolasha-template-editor-overlay';
            overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.8);
            z-index: 100000;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

            const modal = document.createElement('div');
            modal.className = 'toolasha-template-editor-modal';
            modal.style.cssText = `
            background: #1a1a1a;
            border: 2px solid #3a3a3a;
            border-radius: 8px;
            padding: 20px;
            max-width: 700px;
            width: 90%;
            max-height: 90%;
            overflow-y: auto;
            color: #e0e0e0;
        `;

            // Header
            const header = document.createElement('div');
            header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 20px;
            border-bottom: 2px solid #3a3a3a;
            padding-bottom: 10px;
        `;
            header.innerHTML = `
            <h3 style="margin: 0; color: #e0e0e0;">${i18n.t('settings.editTemplateButton')}</h3>
            <button class="toolasha-template-close-btn" style="
                background: none;
                border: none;
                color: #e0e0e0;
                font-size: 32px;
                cursor: pointer;
                padding: 0;
                line-height: 1;
            ">×</button>
        `;

            const listSection = document.createElement('div');
            listSection.style.cssText = 'margin-bottom: 20px;';
            listSection.innerHTML = `<h4 style="margin: 0 0 10px 0; color: #e0e0e0;">${i18n.t('settings.templateItemsHeader')}</h4>`;

            const listContainer = document.createElement('div');
            listContainer.className = 'toolasha-template-list';
            listContainer.style.cssText = `
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            padding: 10px;
            min-height: 200px;
            max-height: 300px;
            overflow-y: auto;
        `;

            const renderList = () => {
                listContainer.innerHTML = '';
                templateItems.forEach((item, index) => {
                    const itemEl = this.createTemplateListItem(item, index, templateItems, renderList, setting);
                    listContainer.appendChild(itemEl);
                });
            };

            renderList();
            listSection.appendChild(listContainer);

            const variablesSection = document.createElement('div');
            variablesSection.style.cssText = 'margin-bottom: 20px;';
            variablesSection.innerHTML = `<h4 style="margin: 0 0 10px 0; color: #e0e0e0;">${i18n.t('settings.addVariableHeader')}</h4>`;

            const variablesContainer = document.createElement('div');
            variablesContainer.style.cssText = `
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
        `;

            for (const variable of setting.templateVariables) {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.textContent = '+ ' + settingsSchema_js.resolveTemplateVariableLabel(setting, variable);
                chip.title = settingsSchema_js.resolveTemplateVariableDescription(setting, variable);
                chip.className = 'toolasha-template-chip';
                chip.onclick = () => {
                    templateItems.push({
                        type: 'variable',
                        key: variable.key,
                        label: variable.label,
                    });
                    renderList();
                };
                variablesContainer.appendChild(chip);
            }

            const addTextBtn = document.createElement('button');
            addTextBtn.type = 'button';
            addTextBtn.textContent = i18n.t('settings.addTextButton');
            addTextBtn.className = 'toolasha-template-chip';
            addTextBtn.onclick = () => {
                const text = prompt(i18n.t('settings.enterTextPrompt'));
                if (text !== null && text !== '') {
                    templateItems.push({
                        type: 'text',
                        value: text,
                    });
                    renderList();
                }
            };

            variablesContainer.appendChild(addTextBtn);
            variablesSection.appendChild(variablesContainer);

            const buttonsSection = document.createElement('div');
            buttonsSection.className = 'toolasha-editor-footer';

            // Restore to Default button (left side)
            const restoreBtn = document.createElement('button');
            restoreBtn.type = 'button';
            restoreBtn.textContent = i18n.t('settings.restoreDefaultButton');
            restoreBtn.style.cssText = `
            background: #6b5b3a;
            border: 1px solid #8b7b5a;
            border-radius: 4px;
            padding: 8px 16px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 14px;
        `;
            restoreBtn.onclick = () => {
                if (confirm(i18n.t('settings.resetTemplateConfirm'))) {
                    templateItems.length = 0;
                    const defaultTemplate = settingsSchema_js.resolveSettingDefault(setting) || [];
                    templateItems.push(...JSON.parse(JSON.stringify(defaultTemplate)));
                    renderList();
                }
            };

            const rightButtons = document.createElement('div');
            rightButtons.className = 'toolasha-editor-actions';

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.textContent = i18n.t('settings.cancelButton');
            cancelBtn.className = 'toolasha-editor-cancel';
            cancelBtn.onclick = () => overlay.remove();

            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.textContent = i18n.t('settings.saveButton');
            saveBtn.className = 'toolasha-editor-save';
            saveBtn.onclick = () => {
                const input = document.getElementById(settingId);
                if (input) {
                    input.value = JSON.stringify(templateItems);
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }
                overlay.remove();
            };

            rightButtons.appendChild(cancelBtn);
            rightButtons.appendChild(saveBtn);

            buttonsSection.appendChild(restoreBtn);
            buttonsSection.appendChild(rightButtons);

            modal.appendChild(header);
            modal.appendChild(listSection);
            modal.appendChild(variablesSection);
            modal.appendChild(buttonsSection);
            overlay.appendChild(modal);

            header.querySelector('.toolasha-template-close-btn').onclick = () => overlay.remove();

            overlay.onclick = (e) => {
                if (e.target === overlay) {
                    overlay.remove();
                }
            };

            document.body.appendChild(overlay);
        }

        /**
         * Open custom price overrides editor modal
         */
        async openCustomPriceOverridesEditor() {
            const overrides = await marketData_js.getCustomPriceOverridesAsync();
            const gameData = dataManager.getInitClientData();
            const itemDetailMap = gameData?.itemDetailMap || {};

            // Build item list for search
            const allItems = Object.entries(itemDetailMap).map(([hrid, detail]) => {
                const enName = detail.name || hrid.replace('/items/', '');
                return { hrid, name: getItemName(hrid, enName), enName };
            });

            // Get sprite URL for item icons
            const spriteEl = document.querySelector('use[href*="items_sprite"]');
            const itemsSpriteUrl = spriteEl ? spriteEl.getAttribute('href').split('#')[0] : null;

            const createItemIcon = (itemHrid, size = 20) => {
                if (!itemsSpriteUrl) return null;
                const iconName = itemHrid.split('/').pop();
                const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                svg.setAttribute('width', String(size));
                svg.setAttribute('height', String(size));
                svg.style.flexShrink = '0';
                const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
                use.setAttribute('href', `${itemsSpriteUrl}#${iconName}`);
                svg.appendChild(use);
                return svg;
            };

            const workingOverrides = JSON.parse(JSON.stringify(overrides));

            const overlay = document.createElement('div');
            overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.8);
            z-index: 100000;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

            const modal = document.createElement('div');
            modal.style.cssText = `
            background: #1a1a1a;
            border: 2px solid #3a3a3a;
            border-radius: 8px;
            padding: 20px;
            max-width: 700px;
            width: 90%;
            max-height: 90%;
            overflow-y: auto;
            color: #e0e0e0;
        `;

            // Header
            const header = document.createElement('div');
            header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 20px;
            border-bottom: 2px solid #3a3a3a;
            padding-bottom: 10px;
        `;
            header.innerHTML = `
            <h3 style="margin: 0; color: #e0e0e0;">${i18n.t('settings.customPriceOverridesTitle')}</h3>
            <button class="toolasha-cpo-close-btn" style="
                background: none;
                border: none;
                color: #e0e0e0;
                font-size: 32px;
                cursor: pointer;
                padding: 0;
                line-height: 1;
            ">&times;</button>
        `;

            const helpText = document.createElement('div');
            helpText.style.cssText = `
            color: #888;
            font-size: 12px;
            margin-bottom: 16px;
            line-height: 1.4;
        `;
            helpText.textContent = i18n.t('settings.customPriceOverridesHelp');

            const searchSection = document.createElement('div');
            searchSection.style.cssText = `
            display: flex;
            gap: 8px;
            margin-bottom: 16px;
            align-items: flex-end;
            position: relative;
        `;

            // Search input wrapper (for dropdown positioning)
            const searchWrapper = document.createElement('div');
            searchWrapper.style.cssText = 'flex: 1; position: relative;';

            const searchLabel = document.createElement('div');
            searchLabel.style.cssText = 'font-size: 11px; color: #888; margin-bottom: 4px;';
            searchLabel.textContent = i18n.t('settings.itemLabel');

            const searchInput = document.createElement('input');
            searchInput.type = 'text';
            searchInput.placeholder = i18n.t('settings.itemSearchPlaceholder');
            searchInput.style.cssText = `
            width: 100%;
            padding: 6px 10px;
            background: #2a2a2a;
            color: #e0e0e0;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            font-size: 13px;
            box-sizing: border-box;
        `;

            const dropdown = document.createElement('div');
            dropdown.style.cssText = `
            position: absolute;
            top: 100%;
            left: 0;
            right: 0;
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 0 0 4px 4px;
            max-height: 200px;
            overflow-y: auto;
            z-index: 10;
            display: none;
        `;

            searchWrapper.appendChild(searchLabel);
            searchWrapper.appendChild(searchInput);
            searchWrapper.appendChild(dropdown);

            const enhWrapper = document.createElement('div');
            const enhLabel = document.createElement('div');
            enhLabel.style.cssText = 'font-size: 11px; color: #888; margin-bottom: 4px;';
            enhLabel.textContent = i18n.t('settings.enhLabel');

            const enhInput = document.createElement('input');
            enhInput.type = 'number';
            enhInput.min = '0';
            enhInput.max = '20';
            enhInput.value = '0';
            enhInput.style.cssText = `
            width: 50px;
            padding: 6px 6px;
            background: #2a2a2a;
            color: #e0e0e0;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            font-size: 13px;
            text-align: center;
        `;

            enhWrapper.appendChild(enhLabel);
            enhWrapper.appendChild(enhInput);

            const addBtnWrapper = document.createElement('div');
            addBtnWrapper.style.cssText = 'padding-top: 15px;';

            const addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.textContent = '+';
            addBtn.style.cssText = `
            background: #4a7c59;
            border: 1px solid #5a8c69;
            border-radius: 4px;
            padding: 6px 12px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 16px;
            font-weight: bold;
        `;

            addBtnWrapper.appendChild(addBtn);

            searchSection.appendChild(searchWrapper);
            searchSection.appendChild(enhWrapper);
            searchSection.appendChild(addBtnWrapper);

            // Selected item tracker (object to avoid no-loop-func lint warning)
            const selection = { itemHrid: null };

            searchInput.addEventListener('input', () => {
                const query = searchInput.value.toLowerCase().trim();
                if (query.length < 2) {
                    dropdown.style.display = 'none';
                    return;
                }

                const matches = allItems
                    .filter((item) => item.name.toLowerCase().includes(query) || item.enName.toLowerCase().includes(query))
                    .slice(0, 15);

                if (matches.length === 0) {
                    dropdown.style.display = 'none';
                    return;
                }

                dropdown.innerHTML = '';
                dropdown.style.display = 'block';

                for (const match of matches) {
                    const option = document.createElement('div');
                    option.style.cssText = `
                    padding: 6px 10px;
                    cursor: pointer;
                    font-size: 13px;
                    border-bottom: 1px solid #333;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                `;
                    const optIcon = createItemIcon(match.hrid, 16);
                    if (optIcon) option.appendChild(optIcon);
                    const optName = document.createElement('span');
                    optName.textContent = match.name;
                    option.appendChild(optName);
                    option.dataset.hrid = match.hrid;
                    option.addEventListener('mouseover', () => {
                        option.style.background = '#3a3a3a';
                    });
                    option.addEventListener('mouseout', () => {
                        option.style.background = 'transparent';
                    });
                    option.addEventListener('click', (e) => {
                        const clickedOption = e.currentTarget;
                        searchInput.value = clickedOption.querySelector('span').textContent;
                        selection.itemHrid = clickedOption.dataset.hrid;
                        dropdown.style.display = 'none';
                    });
                    dropdown.appendChild(option);
                }
            });

            // Hide dropdown when clicking outside
            modal.addEventListener('click', (e) => {
                if (!searchWrapper.contains(e.target)) {
                    dropdown.style.display = 'none';
                }
            });

            const tableContainer = document.createElement('div');
            tableContainer.style.cssText = `
            background: #2a2a2a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            min-height: 60px;
            max-height: 350px;
            overflow-y: auto;
        `;

            const renderTable = () => {
                tableContainer.innerHTML = '';

                const entries = Object.entries(workingOverrides);
                if (entries.length === 0) {
                    const empty = document.createElement('div');
                    empty.style.cssText = 'padding: 20px; text-align: center; color: #666; font-size: 13px;';
                    empty.textContent = i18n.t('settings.noOverridesMessage');
                    tableContainer.appendChild(empty);
                    return;
                }

                const headerRow = document.createElement('div');
                headerRow.style.cssText = `
                display: flex;
                align-items: center;
                padding: 8px 10px;
                border-bottom: 1px solid #4a4a4a;
                font-size: 11px;
                color: #888;
                font-weight: 600;
                gap: 8px;
            `;
                headerRow.innerHTML = `
                <div style="flex: 1;">${i18n.t('settings.itemLabel')}</div>
                <div style="width: 80px; text-align: center;">${i18n.t('settings.buyPriceLabel')}</div>
                <div style="width: 80px; text-align: center;">${i18n.t('settings.sellPriceLabel')}</div>
                <div style="width: 28px;"></div>
            `;
                tableContainer.appendChild(headerRow);

                for (const [key, override] of entries) {
                    const [itemHrid, enhLevel] = key.split(':');
                    const enhNum = parseInt(enhLevel) || 0;
                    const itemDetail = itemDetailMap[itemHrid];
                    const itemName = getItemName(itemHrid, itemDetail?.name || itemHrid.replace('/items/', ''));
                    const enhSuffix = enhNum > 0 ? ` +${enhNum}` : '';

                    const row = document.createElement('div');
                    row.style.cssText = `
                    display: flex;
                    align-items: center;
                    padding: 6px 10px;
                    border-bottom: 1px solid #333;
                    font-size: 13px;
                    gap: 8px;
                `;

                    const nameDiv = document.createElement('div');
                    nameDiv.style.cssText =
                        'flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: flex; align-items: center; gap: 6px;';
                    const icon = createItemIcon(itemHrid);
                    if (icon) nameDiv.appendChild(icon);
                    const nameSpan = document.createElement('span');
                    nameSpan.textContent = itemName + enhSuffix;
                    nameDiv.appendChild(nameSpan);

                    const createPriceInput = (side) => {
                        const input = document.createElement('input');
                        input.type = 'number';
                        input.min = '0';
                        input.placeholder = '--';
                        input.value = override[side] ?? '';
                        input.style.cssText = `
                    width: 80px;
                    padding: 4px 6px;
                    background: #1a1a1a;
                    color: #e0e0e0;
                    border: 1px solid #4a4a4a;
                    border-radius: 3px;
                    font-size: 13px;
                    text-align: right;
                `;
                        input.addEventListener('change', () => {
                            const val = input.value.trim();
                            if (val === '') {
                                delete workingOverrides[key][side];
                            } else {
                                workingOverrides[key][side] = Number(val);
                            }
                            // If both empty, remove the entry
                            if (!workingOverrides[key].buy && !workingOverrides[key].sell) {
                                delete workingOverrides[key];
                                renderTable();
                            }
                        });
                        return input;
                    };
                    const buyInput = createPriceInput('buy');
                    const sellInput = createPriceInput('sell');

                    const removeBtn = document.createElement('button');
                    removeBtn.type = 'button';
                    removeBtn.textContent = '\u00d7';
                    removeBtn.style.cssText = `
                    background: none;
                    border: none;
                    color: #888;
                    font-size: 18px;
                    cursor: pointer;
                    padding: 0 4px;
                    line-height: 1;
                `;
                    removeBtn.addEventListener('mouseover', () => {
                        removeBtn.style.color = '#ff6b6b';
                    });
                    removeBtn.addEventListener('mouseout', () => {
                        removeBtn.style.color = '#888';
                    });
                    removeBtn.addEventListener('click', () => {
                        delete workingOverrides[key];
                        renderTable();
                    });

                    row.appendChild(nameDiv);
                    row.appendChild(buyInput);
                    row.appendChild(sellInput);
                    row.appendChild(removeBtn);
                    tableContainer.appendChild(row);
                }
            };

            renderTable();

            addBtn.addEventListener('click', () => {
                if (!selection.itemHrid) {
                    // Try exact match from search text
                    const searchText = searchInput.value.toLowerCase().trim();
                    const exactMatch = allItems.find(
                        (item) => item.name.toLowerCase() === searchText || item.enName.toLowerCase() === searchText
                    );
                    if (exactMatch) {
                        selection.itemHrid = exactMatch.hrid;
                    } else {
                        return;
                    }
                }

                const enhLevel = parseInt(enhInput.value) || 0;
                const key = `${selection.itemHrid}:${enhLevel}`;

                if (!workingOverrides[key]) {
                    workingOverrides[key] = {};
                }

                searchInput.value = '';
                enhInput.value = '0';
                selection.itemHrid = null;
                dropdown.style.display = 'none';

                renderTable();
            });

            const buttonsSection = document.createElement('div');
            buttonsSection.className = 'toolasha-editor-footer';

            const clearAllBtn = document.createElement('button');
            clearAllBtn.type = 'button';
            clearAllBtn.textContent = i18n.t('settings.clearAllButton');
            clearAllBtn.style.cssText = `
            background: #6b3a3a;
            border: 1px solid #8b5a5a;
            border-radius: 4px;
            padding: 8px 16px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 14px;
        `;
            clearAllBtn.addEventListener('click', () => {
                if (Object.keys(workingOverrides).length === 0) return;
                if (!confirm(i18n.t('settings.clearAllOverridesConfirm'))) return;
                for (const key of Object.keys(workingOverrides)) {
                    delete workingOverrides[key];
                }
                renderTable();
            });

            const rightButtons = document.createElement('div');
            rightButtons.className = 'toolasha-editor-actions';

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.textContent = i18n.t('settings.cancelButton');
            cancelBtn.className = 'toolasha-editor-cancel';
            cancelBtn.addEventListener('click', () => overlay.remove());

            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.textContent = i18n.t('settings.saveButton');
            saveBtn.className = 'toolasha-editor-save';
            saveBtn.addEventListener('click', async () => {
                // Determine what to add, update, and remove
                const currentOverrides = marketData_js.getCustomPriceOverrides();

                // Remove overrides that are no longer in working copy
                for (const key of Object.keys(currentOverrides)) {
                    if (!workingOverrides[key]) {
                        const [itemHrid, enhLevel] = key.split(':');
                        await marketData_js.removeCustomPriceOverride(itemHrid, parseInt(enhLevel) || 0);
                    }
                }

                // Add/update overrides
                for (const [key, override] of Object.entries(workingOverrides)) {
                    const [itemHrid, enhLevel] = key.split(':');
                    await marketData_js.setCustomPriceOverride(
                        itemHrid,
                        parseInt(enhLevel) || 0,
                        override.buy ?? null,
                        override.sell ?? null
                    );
                }

                const btn = document.querySelector('.toolasha-custom-price-edit-btn');
                if (btn) {
                    const count = Object.keys(workingOverrides).length;
                    btn.textContent = i18n.t('settings.manageOverridesButton', { count });
                }

                overlay.remove();
            });

            rightButtons.appendChild(cancelBtn);
            rightButtons.appendChild(saveBtn);

            buttonsSection.appendChild(clearAllBtn);
            buttonsSection.appendChild(rightButtons);

            modal.appendChild(header);
            modal.appendChild(helpText);
            modal.appendChild(searchSection);
            modal.appendChild(tableContainer);
            modal.appendChild(buttonsSection);
            overlay.appendChild(modal);

            header.querySelector('.toolasha-cpo-close-btn').addEventListener('click', () => overlay.remove());
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    overlay.remove();
                }
            });

            document.body.appendChild(overlay);
        }

        /**
         * @param {Object} item - Template item
         * @param {number} index - Item index
         * @param {Array} items - All items
         * @param {Function} renderList - Callback to re-render list
         * @param {Object} settingDef - Setting definition for variable label resolution
         * @returns {HTMLElement} List item element
         */
        createTemplateListItem(item, index, items, renderList, settingDef) {
            const itemEl = document.createElement('div');
            itemEl.draggable = true;
            itemEl.style.cssText = `
            background: #1a1a1a;
            border: 1px solid #4a4a4a;
            border-radius: 4px;
            padding: 8px;
            margin-bottom: 6px;
            display: flex;
            align-items: center;
            gap: 8px;
            cursor: move;
            transition: all 0.2s;
        `;

            const dragHandle = document.createElement('span');
            dragHandle.textContent = '⋮⋮';
            dragHandle.style.cssText = `
            color: #666;
            font-size: 16px;
            cursor: move;
        `;

            const content = document.createElement('div');
            content.style.cssText = 'flex: 1; color: #e0e0e0; font-size: 13px;';

            if (item.type === 'variable') {
                const displayLabel = settingsSchema_js.resolveTemplateVariableLabel(settingDef, item);
                content.innerHTML = `<strong style="color: #4a9eff;">${displayLabel}</strong> <span style="color: #666; font-family: monospace;">${item.key}</span>`;
            } else {
                const textInput = document.createElement('input');
                textInput.type = 'text';
                textInput.value = item.value;
                textInput.style.cssText = `
                background: #2a2a2a;
                border: 1px solid #4a4a4a;
                border-radius: 3px;
                padding: 4px 8px;
                color: #e0e0e0;
                font-size: 13px;
                width: 100%;
            `;
                textInput.onchange = () => {
                    items[index].value = textInput.value;
                };
                content.appendChild(textInput);
            }

            const deleteBtn = document.createElement('button');
            deleteBtn.type = 'button';
            deleteBtn.textContent = '×';
            deleteBtn.title = i18n.t('settings.removeTooltip');
            deleteBtn.style.cssText = `
            background: #8b0000;
            border: 1px solid #a00000;
            border-radius: 3px;
            color: #e0e0e0;
            cursor: pointer;
            font-size: 18px;
            line-height: 1;
            padding: 4px 8px;
            transition: all 0.2s;
        `;
            deleteBtn.onmouseover = () => {
                deleteBtn.style.background = '#a00000';
            };
            deleteBtn.onmouseout = () => {
                deleteBtn.style.background = '#8b0000';
            };
            deleteBtn.onclick = () => {
                items.splice(index, 1);
                renderList();
            };

            itemEl.ondragstart = (e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', index);
                itemEl.style.opacity = '0.5';
            };

            itemEl.ondragend = () => {
                itemEl.style.opacity = '1';
            };

            itemEl.ondragover = (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                itemEl.style.borderColor = '#4a9eff';
            };

            itemEl.ondragleave = () => {
                itemEl.style.borderColor = '#4a4a4a';
            };

            itemEl.ondrop = (e) => {
                e.preventDefault();
                itemEl.style.borderColor = '#4a4a4a';

                const dragIndex = parseInt(e.dataTransfer.getData('text/plain'));
                const dropIndex = index;

                if (dragIndex !== dropIndex) {
                    const [movedItem] = items.splice(dragIndex, 1);
                    items.splice(dropIndex, 0, movedItem);
                    renderList();
                }
            };

            itemEl.appendChild(dragHandle);
            itemEl.appendChild(content);
            itemEl.appendChild(deleteBtn);

            return itemEl;
        }

        /**
         * Add Iron Cow mode toggle banner above settings groups.
         * @param {HTMLElement} container - The card/panel container
         */
        addIronCowToggle(container) {
            const enabled = ironCowMode.isEnabled();

            const wrapper = document.createElement('div');
            wrapper.id = 'toolasha-iron-cow-toggle';
            wrapper.style.cssText = `
            display: flex;
            align-items: flex-start;
            gap: 12px;
            margin: 0 0 12px 0;
            padding: 10px 14px;
            border-radius: 6px;
            cursor: default;
        `;

            const emoji = document.createElement('span');
            emoji.textContent = '🐄';
            emoji.style.cssText = 'font-size: 22px; line-height: 1; flex-shrink: 0; margin-top: 2px;';

            const textBlock = document.createElement('div');
            textBlock.style.cssText = 'flex: 1; min-width: 0;';

            const title = document.createElement('div');
            title.style.cssText = 'font-weight: 700; font-size: 14px;';
            title.textContent = i18n.t('settings.ironCowTitle');

            const desc = document.createElement('div');
            desc.style.cssText = 'font-size: 12px; color: #888; margin-top: 2px;';

            const updateAppearance = (active) => {
                wrapper.style.border = `1px solid ${active ? '#7c5c20' : '#3a3a3a'}`;
                wrapper.style.background = active ? '#2a1e0a' : '#1e1e1e';
                title.style.color = active ? '#d4900a' : '#c0c0c0';
                desc.innerHTML = active ? i18n.t('settings.ironCowDescActive') : i18n.t('settings.ironCowDescInactive');
            };
            updateAppearance(enabled);

            textBlock.appendChild(title);
            textBlock.appendChild(desc);

            const label = document.createElement('label');
            label.style.cssText =
                'display: flex; align-items: center; gap: 0; cursor: pointer; flex-shrink: 0; margin-top: 2px;';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = enabled;
            checkbox.style.cssText = 'width: 36px; height: 20px; cursor: pointer;';

            checkbox.addEventListener('change', async (e) => {
                e.stopPropagation();
                const enabling = e.target.checked;
                config.setSetting('ironCow_enabled', enabling);
                if (enabling) {
                    await ironCowMode.enable();
                } else {
                    await ironCowMode.disable();
                }
                updateAppearance(enabling);
                this._syncIronCowSettingInputs();
                this.applyDisabledByState();
            });

            label.appendChild(checkbox);

            wrapper.appendChild(emoji);
            wrapper.appendChild(textBlock);
            wrapper.appendChild(label);

            container.appendChild(wrapper);
        }

        /**
         * Sync all Iron Cow-locked setting DOM inputs to match their current config values.
         * Called after enabling or disabling Iron Cow so the UI reflects forced values.
         */
        _syncIronCowSettingInputs() {
            for (const id of IRON_COW_SETTINGS) {
                const entry = config.settingsMap[id];
                if (!entry) continue;
                const input = document.getElementById(id);
                if (!input) continue;
                if (entry.type === 'checkbox') {
                    input.checked = entry.isTrue ?? false;
                } else {
                    input.value = entry.value ?? '';
                }
            }
        }

        /**
         * Find setting definition by ID
         * @param {string} settingId - Setting ID
         * @returns {Object|null} Setting definition
         */
        findSettingDef(settingId) {
            return settingsSchema_js.getSettingDefinition(settingId);
        }

        /**
         * Cleanup for full shutdown (not character switching)
         * Unregisters event listeners and removes all DOM elements
         */
        cleanup() {
            this.cleanupDOM();

            if (this.characterSwitchHandler) {
                dataManager.off('character_initialized', this.characterSwitchHandler);
                this.characterSwitchHandler = null;
            }
        }
    }

    const settingsUI = new SettingsUI();

    /**
     * Character Select Native Resolver
     * Fail-closed access to the native Character Select page's already-loaded character list, via
     * the same bounded React-fiber-ascent pattern already used for the Marketplace resolver - no new
     * `/characters` request, no parsing of visible text. Each populated slot is bound to a character
     * purely by the exact ID captured in its native `<a href="/game?characterId=...">` link, then
     * joined against the resolved owner's live `state.characters` by that same exact ID.
     */


    const MAX_OWNER_DEPTH = 256;
    const SLOT_CLASS = 'CharacterSelectPage_slot';
    const REQUIRED_STATE_KEYS = [
        'characters',
        'availableGameModes',
        'gameModeInput',
        'showCreateCharacterModal',
        'isCreateCharacterPending',
    ];
    const REQUIRED_METHODS = ['loadCharacters', 'renderCharacterSlots', 'characterSelected'];

    function hasCharacterSelectStateSignature(state) {
        if (!state || typeof state !== 'object') return false;
        if (!Array.isArray(state.characters)) return false;
        return REQUIRED_STATE_KEYS.every((key) => key in state);
    }

    /**
     * Ascend from a DOM anchor inside Character Select to the owning page component, validated by
     * exact behavior and state shape. Accept a unique match within the bounded ancestor scan.
     * @param {Element} element - Any element inside the Character Select page
     * @returns {Object|null} The Character Select page's component instance, or null
     */
    function getCharacterSelectOwnerFromElement(element) {
        let fiber = getReactFiberFromElement(element);
        let depth = 0;
        const candidates = [];
        const seen = new Set();

        while (fiber && depth < MAX_OWNER_DEPTH) {
            const stateNode = fiber.stateNode;
            if (
                stateNode &&
                !seen.has(stateNode) &&
                typeof stateNode.setState === 'function' &&
                REQUIRED_METHODS.every((method) => typeof stateNode[method] === 'function') &&
                hasCharacterSelectStateSignature(stateNode.state)
            ) {
                seen.add(stateNode);
                candidates.push(stateNode);
            }
            fiber = fiber.return;
            depth += 1;
        }

        if (candidates.length !== 1) return null;
        return candidates[0];
    }

    /**
     * Extract the character ID from a slot's native navigation link
     * (`href="/game?characterId=<id>"`), never from visible text.
     * @param {Element} linkElement
     * @returns {string|null}
     */
    function getCharacterIdFromSlotLink(linkElement) {
        const href = linkElement?.getAttribute?.('href');
        if (!href) return null;
        try {
            const url = new URL(href, window.location.origin);
            return url.searchParams.get('characterId') || null;
        } catch {
            return null;
        }
    }

    /**
     * Find every populated Character Select slot (a slot with a real `characterId` link - the empty
     * "create character" slots use the same CSS class but have no such link) under `rootElement`.
     * Fails closed on malformed/missing IDs (skipped individually) and on a duplicate ID appearing in
     * more than one slot (all slots sharing that ID are skipped, since which one is real is
     * ambiguous).
     * @param {Element} rootElement
     * @returns {Array<{slotElement: Element, characterId: string}>}
     */
    function findPopulatedCharacterSlots(rootElement) {
        const slots = rootElement.querySelectorAll(`[class*="${SLOT_CLASS}"]`);
        const slotsById = new Map();

        for (const slot of slots) {
            // The populated native slot may be the `<a href="...characterId=...">` itself, not just a
            // wrapper containing one - querySelector alone never matches the calling element.
            const link = slot.matches?.('a[href*="characterId="]') ? slot : slot.querySelector('a[href*="characterId="]');
            if (!link) continue;

            const characterId = getCharacterIdFromSlotLink(link);
            if (!characterId) continue;

            if (!slotsById.has(characterId)) slotsById.set(characterId, []);
            slotsById.get(characterId).push(slot);
        }

        const result = [];
        for (const [characterId, slotElements] of slotsById) {
            if (slotElements.length !== 1) continue;
            result.push({ slotElement: slotElements[0], characterId });
        }
        return result;
    }

    /**
     * Resolve every populated Character Select slot to its native character data, binding purely by
     * exact ID (never position/name/order). Fails closed (excludes that slot) if the owner can't be
     * validated, the slot's ID is malformed/duplicated, or the ID isn't present in the resolved
     * owner's live character list.
     * @param {Element} rootElement - Any element inside Character Select (e.g. the mutation target)
     * @returns {Array<{slotElement: Element, character: Object}>|null} null if the owner itself
     *      couldn't be resolved at all
     */
    function resolveCharacterSelectSlots(rootElement) {
        const owner = getCharacterSelectOwnerFromElement(rootElement);
        if (!owner) return null;

        const characters = owner.state?.characters;
        if (!Array.isArray(characters)) return null;

        const charactersById = new Map(
            characters.filter((character) => character?.id != null).map((c) => [String(c.id), c])
        );

        const slots = findPopulatedCharacterSlots(rootElement);
        const resolved = [];

        for (const { slotElement, characterId } of slots) {
            const character = charactersById.get(characterId);
            if (!character) continue;
            resolved.push({ slotElement, character });
        }

        return resolved;
    }

    /**
     * Character Activity Status Storage
     * Character-scoped persistence for activity projections, plus a small account-level mirror of
     * the enable flag and date/time presentation preferences - both must be readable on Character
     * Select, where there is no active character and therefore no per-character settings context.
     */


    const STORE_NAME = 'characterActivityStatus';
    const ACCOUNT_PREFS_KEY = 'accountPreferences';
    const SCHEMA_VERSION = 1;

    const DEFAULT_ACCOUNT_PREFS = Object.freeze({
        enabled: true,
        dateFormat: 'MM-DD',
        timeFormat: '24hour',
    });

    /**
     * Load the persisted activity record for one character.
     * @param {string} characterId
     * @returns {Promise<Object|null>}
     */
    async function loadCharacterActivity(characterId) {
        const record = await storage.getJSON(characterId, STORE_NAME, null);
        if (!record || record.version !== SCHEMA_VERSION) {
            // No prior schema exists to migrate from yet - anything else (missing, or a future,
            // higher version this build doesn't understand) is treated as "never observed" rather
            // than guessed at.
            return null;
        }
        return record;
    }

    /**
     * Load the account-level presentation/enable preferences used on Character Select, where no
     * per-character settings context exists. Always returns a complete object (schema defaults
     * fill in anything missing/never-saved).
     * @returns {Promise<{enabled: boolean, dateFormat: string, timeFormat: string}>}
     */
    async function loadAccountPreferences() {
        const saved = await storage.getJSON(ACCOUNT_PREFS_KEY, STORE_NAME, null);
        return { ...DEFAULT_ACCOUNT_PREFS, ...(saved || {}) };
    }

    /**
     * Persist the account-level presentation/enable preferences. Callers should pass the character-
     * scoped values currently in effect for the active character, so Character Select later shows
     * whatever was last actually used rather than a schema default.
     * @param {Partial<{enabled: boolean, dateFormat: string, timeFormat: string}>} prefs
     * @param {boolean} [immediate=false] - Skip the normal debounce (e.g. a rare presentation-setting
     *      change made just before navigating to Character Select, where a delayed write could miss it)
     * @returns {Promise<boolean>}
     */
    async function saveAccountPreferences(prefs, immediate = false) {
        // The collector and settings sync supply the entire mirror. Only partial updates need
        // an IndexedDB read before writing, especially when several debounced saves finish together.
        const complete = Object.keys(DEFAULT_ACCOUNT_PREFS).every((key) => Object.hasOwn(prefs, key));
        const current = complete ? null : await loadAccountPreferences();
        return storage.setJSON(ACCOUNT_PREFS_KEY, { ...current, ...prefs }, STORE_NAME, immediate);
    }

    /**
     * Character Select Renderer
     * Injects the compact two-line Character Activity Status block into each populated native
     * Character Select slot. Always-on (registered outside the normal character-scoped feature
     * lifecycle, since Character Select can be the very first page shown with no character ever
     * initialized yet) but cheap when idle - the DOM watcher only does work once Character Select
     * actually appears.
     */


    const CHARACTER_SELECT_ROOT_CLASS = 'CharacterSelectPage_characterSelectPage';
    const CHARACTER_SLOTS_CLASS = 'CharacterSelectPage_characterSlots';
    const BLOCK_CLASS = 'toolasha-character-activity-status';
    const REFRESH_INTERVAL_MS = 60000;
    const ONE_HOUR_MS = 60 * 60 * 1000;
    const STALE_TOLERANCE_MS = 5000;

    // Localized future/past-tense limiter labels. Resolved as functions (not module-level consts) so
    // each call reads the current locale from localStorage via t() - a module-load-time value would
    // be baked in before i18n is ready and would never update on a locale change.
    function getFutureLabels() {
        return {
            action: i18n.t('characterActivity.futureActionEnds'),
            queue: i18n.t('characterActivity.futureQueueEnds'),
            materials: i18n.t('characterActivity.futureMaterialsRunOut'),
            coins: i18n.t('characterActivity.futureCoinsRunOut'),
            'upgrade-materials': i18n.t('characterActivity.futureUpgradeMaterialsRunOut'),
            drink: i18n.t('characterActivity.futureBuffExpiring'),
            offline: i18n.t('characterActivity.futureOfflineLimit'),
        };
    }

    function getPastLabels() {
        return {
            action: i18n.t('characterActivity.pastActionEnded'),
            queue: i18n.t('characterActivity.pastQueueEnded'),
            materials: i18n.t('characterActivity.pastMaterialsRanOut'),
            coins: i18n.t('characterActivity.pastCoinsRanOut'),
            'upgrade-materials': i18n.t('characterActivity.pastUpgradeMaterialsRanOut'),
            drink: i18n.t('characterActivity.pastBuffExpired'),
            offline: i18n.t('characterActivity.pastOfflineProgressStopped'),
        };
    }

    // Per-cause text for the neutral "unknown" branch, keyed by the active uncertain segment's own
    // `stopCause`. Locked copy per the approved UX contract - do not abbreviate the suffix. Resolved
    // at call time, not module load, for the same reason as getFutureLabels()/getPastLabels() above.
    function getUncertainReasonText() {
        return {
            combat: i18n.t('characterActivity.uncertainCombat'),
            labyrinth: i18n.t('characterActivity.uncertainLabyrinth'),
            enhancing: i18n.t('characterActivity.uncertainEnhancing'),
            special: i18n.t('characterActivity.uncertainSpecial'),
            'loadout-unavailable': i18n.t('characterActivity.uncertainLoadoutUnavailable'),
        };
    }

    // TLA-025A locked copy - see character-select-renderer.test.js. `runs-infinite` is only used when the
    // currently active segment itself is proven truly infinite; `queue-infinite` is only used when a
    // later queued segment is, reached only through structurally non-blocking steps. Exact intermediate
    // duration is never implied by either variant. Resolved at call time, not module load.
    function getInfiniteCopy() {
        return {
            'runs-infinite': {
                known: (time) => i18n.t('characterActivity.runsInfiniteKnown', { time }),
                unavailable: i18n.t('characterActivity.runsInfiniteUnavailable'),
                uncertain: i18n.t('characterActivity.runsInfiniteUncertain'),
            },
            'queue-infinite': {
                known: (time) => i18n.t('characterActivity.queueInfiniteKnown', { time }),
                unavailable: i18n.t('characterActivity.queueInfiniteUnavailable'),
                uncertain: i18n.t('characterActivity.queueInfiniteUncertain'),
            },
        };
    }

    const COLOR_HEX = {
        green: '#51cf66',
        yellow: '#f0a830',
        red: '#ff6b6b',
        neutral: '#888888',
    };

    // Native ActionTypeIcons: the 10 skilling types live in skills_sprite, Combat/Labyrinth live in
    // misc_sprite, and Special (Party Ready) has no native type icon at all.
    const MISC_SPRITE_TYPES = new Set(['/action_types/combat', '/action_types/labyrinth']);
    const NO_ICON_TYPES = new Set(['/action_types/special']);

    /** Sprite sheet for a segment's icon, or null for action types with no native icon (Special). */
    function spriteFamilyForType(actionTypeHrid) {
        if (!actionTypeHrid || NO_ICON_TYPES.has(actionTypeHrid)) return null;
        return MISC_SPRITE_TYPES.has(actionTypeHrid) ? 'misc' : 'skills';
    }

    /**
     * Find whichever segment covers a given instant (its own `startAt`-`endAt` range covers `time`,
     * or it's still open-ended). Segments are stored in chronological order with contiguous
     * boundaries, so the first match walking forward is always correct.
     * @param {Array} segments
     * @param {number} time - Epoch ms
     * @returns {{segment: Object, index: number}|null} null if every segment already ended by `time`
     */
    function findSegmentAtTime(segments, time) {
        for (let i = 0; i < segments.length; i++) {
            const segment = segments[i];
            if (segment.endAt === null || segment.endAt > time) {
                return { segment, index: i };
            }
        }
        return null;
    }

    function formatActivityLine(segment, isPaused, queuedCount) {
        let text = segment.displayName || segment.actionName;
        if (isPaused) text += ' ⏸';
        if (queuedCount > 0) text += ` ${i18n.t('characterActivity.queuedSuffix', { count: queuedCount })}`;
        return text;
    }

    /**
     * Resolve the exact two-line display state for one character from its persisted record and
     * live native data, given the current instant. Pure/testable - no DOM.
     * @param {Object|null} record - `loadCharacterActivity()` result, or null if never observed
     * @param {Object} character - Native character object (id, name, lastOfflineTime, isOnline)
     * @param {Object} prefs - Account-level date/time preferences
     * @param {number} [now]
     * @returns {{firstLineText: string, limiterColor: string, limiterText: string, activeSegment: Object|null}}
     */
    function computeSlotDisplayState(record, character, prefs, now = Date.now()) {
        if (!record) {
            return {
                firstLineText: i18n.t('characterActivity.noActivityDataYet'),
                limiterColor: 'neutral',
                limiterText: i18n.t('characterActivity.openCharacterOnceToEnableStatus'),
                activeSegment: null,
            };
        }

        // TLA-025C: native `lastOfflineTime` is not guaranteed to already be an epoch-ms number - the
        // official client explicitly wraps it in `new Date(...)` before any arithmetic. Normalize once
        // at this trust boundary; a malformed value fails closed to null, same as if it were never sent.
        const normalizedLastOfflineTime = normalizeNativeTimestamp(character.lastOfflineTime);

        if (normalizedLastOfflineTime != null && normalizedLastOfflineTime > record.observedAt + STALE_TOLERANCE_MS) {
            return {
                firstLineText: i18n.t('characterActivity.activityStatusOutdated'),
                limiterColor: 'neutral',
                limiterText: i18n.t('characterActivity.openCharacterToRefresh'),
                activeSegment: null,
            };
        }

        // A currently-online character must never get an offline deadline from a stale lastOfflineTime.
        const effectiveLastOfflineTime = character.isOnline ? null : normalizedLastOfflineTime;
        const {
            segments,
            terminalCause,
            terminalAt,
            attentionMode = null,
            offlineLimitState = null,
        } = resolveDisplayProjection(record, effectiveLastOfflineTime);

        if (terminalCause === 'idle') {
            return {
                firstLineText: i18n.t('characterActivity.noActiveAction'),
                limiterColor: 'red',
                limiterText: i18n.t('characterActivity.characterIsIdle'),
                activeSegment: null,
            };
        }

        if (terminalCause === 'unknown' || segments.length === 0) {
            const found = findSegmentAtTime(segments, now);
            const activeSegment = found ? found.segment : null;

            if (!activeSegment) {
                return {
                    firstLineText: i18n.t('characterActivity.noActiveActionExpected'),
                    limiterColor: 'neutral',
                    limiterText: i18n.t('characterActivity.endTimeUnavailable'),
                    activeSegment: null,
                };
            }

            // TLA-025A: a proven non-blocking path to a later true-infinite tail overrides the generic
            // uncertain copy for the whole span up to that tail, regardless of which segment (an
            // earlier trustworthy one, or the inventory-dependent one itself) happens to be active now.
            let limiterText;
            if (attentionMode && (offlineLimitState === 'unavailable' || offlineLimitState === 'uncertain')) {
                limiterText = getInfiniteCopy()[attentionMode][offlineLimitState];
            } else if (activeSegment.certainty === 'uncertain') {
                limiterText =
                    getUncertainReasonText()[activeSegment.stopCause] || i18n.t('characterActivity.endTimeUnavailable');
            } else {
                // The active segment is trustworthy but a later segment makes the deadline uncertain.
                limiterText = i18n.t('characterActivity.queueUncertain');
            }

            return {
                firstLineText: formatActivityLine(activeSegment, false, activeSegment.remainingQueuedCount ?? 0),
                limiterColor: 'neutral',
                limiterText,
                activeSegment,
            };
        }

        const hasPassed = terminalAt !== null && terminalAt <= now;
        const time = formatters_js.formatActivityStatusTime(terminalAt, prefs, now);

        if (hasPassed) {
            const pastLabels = getPastLabels();
            if (terminalCause === 'offline') {
                const found = findSegmentAtTime(segments, terminalAt) || {
                    segment: segments[segments.length - 1],
                    index: segments.length - 1,
                };
                return {
                    firstLineText: formatActivityLine(found.segment, true, found.segment.remainingQueuedCount ?? 0),
                    limiterColor: 'red',
                    limiterText: `${pastLabels.offline} · ${time}`,
                    activeSegment: found.segment,
                };
            }
            return {
                firstLineText: i18n.t('characterActivity.noActiveActionExpected'),
                limiterColor: 'red',
                limiterText: `${pastLabels[terminalCause]} · ${time}`,
                activeSegment: null,
            };
        }

        const found = findSegmentAtTime(segments, now);
        const color = terminalAt - now > ONE_HOUR_MS ? 'green' : 'yellow';

        return {
            firstLineText: found
                ? formatActivityLine(found.segment, false, found.segment.remainingQueuedCount ?? 0)
                : i18n.t('characterActivity.noActiveActionExpected'),
            limiterColor: color,
            limiterText:
                terminalCause === 'offline' && attentionMode && offlineLimitState === 'known'
                    ? getInfiniteCopy()[attentionMode].known(time)
                    : `${getFutureLabels()[terminalCause]} · ${time}`,
            activeSegment: found ? found.segment : null,
        };
    }

    class CharacterSelectRenderer {
        constructor() {
            this.isWatching = false;
            this.unregisterObserver = null;
            this.unregisterReady = null;
            this.refreshTimer = null;
            this.trackedSlots = new Map(); // characterId -> {slotElement, character}
            this.renderGeneration = 0;
            // TLA-025D: dedup key is the mounted root element itself, not the collector's lifecycle -
            // repeated observations of the same mount (root, then later slots-container insertion)
            // must checkpoint at most once, but a later, fresh Character Select entry (a new root node)
            // must still be able to checkpoint again.
            this.rootCheckpoints = new WeakMap();
        }

        /**
         * Start watching for Character Select. Safe to call unconditionally on every page load,
         * before any character has ever initialized - does nothing until Character Select actually
         * appears in the DOM.
         */
        startWatching() {
            if (this.isWatching) return;
            this.isWatching = true;

            // Native Character Select mounts its root with isLoading=true/characters=[] first, then
            // inserts the actual character-slots container inside that same root once the async
            // loadCharacters() call resolves. Watch for both signals on the shared observer so a
            // slots-container insertion under an already-mounted root triggers a rescan.
            this.unregisterObserver = domObserver.onClass(
                'characterActivityStatus',
                [CHARACTER_SELECT_ROOT_CLASS, CHARACTER_SLOTS_CLASS],
                (node) => this.onCharacterSelectDomReady(node)
            );

            // @run-at document-start means domObserver.start() can return before document.body exists.
            // If native Character Select fully mounts during that readiness gap, neither its root nor
            // slots insertion can be observed. Subscribe to the centralized observer's actual-ready
            // lifecycle and perform the bounded catch-up only after it is attached to the current body.
            // If it is already observing, onReady() invokes this immediately.
            this.unregisterReady = domObserver.onReady('characterActivityStatusCatchUp', () => this.catchUpExistingRoot());
        }

        /**
         * Bounded catch-up after the shared DOM observer is actually ready.
         */
        async catchUpExistingRoot() {
            if (!this.isWatching) return;
            const existingRoot = document.querySelector(`[class*="${CHARACTER_SELECT_ROOT_CLASS}"]`);
            if (existingRoot) return this.onCharacterSelectMounted(existingRoot);
        }

        /**
         * Resolve whichever Character Select root owns a newly-observed node (the root itself, or the
         * later-inserted slots container nested inside it) and (re)run discovery against that root.
         * @param {Element} node
         */
        async onCharacterSelectDomReady(node) {
            if (!node?.isConnected) return;

            const rootElement =
                (typeof node.className === 'string' && node.className.includes(CHARACTER_SELECT_ROOT_CLASS) && node) ||
                node.closest?.(`[class*="${CHARACTER_SELECT_ROOT_CLASS}"]`);
            if (!rootElement) return;

            return this.onCharacterSelectMounted(rootElement);
        }

        async onCharacterSelectMounted(rootElement) {
            // Bumped before any await - every in-flight continuation below checks it before touching
            // the DOM, so a stale render from this mount can never overwrite a newer one.
            const generation = ++this.renderGeneration;

            const resolved = resolveCharacterSelectSlots(rootElement);
            if (!resolved) return;
            if (generation !== this.renderGeneration) return;

            // TLA-025D: native Switch Character is a plain `history.push("/characterSelect")` - it
            // never fires the collector's own character_switching/beforeunload departure paths, so the
            // just-departed character's activity record can still be stale by the time slot text is
            // read below. Checkpoint the current character once per real (populated) mount, before
            // those reads - not gated on the loading-phase mount where `resolved` is an empty array.
            // The collector lives in the ui2.js bundle (loaded after this ui.js bundle), so it's reached
            // lazily via window.Toolasha.UI rather than a static import, which would bundle a second,
            // independent singleton instance here instead of the one actually running.
            if (resolved.length > 0) {
                // Multiple observer notifications for one populated root must all wait for its write.
                if (!this.rootCheckpoints.has(rootElement)) {
                    const collector = window.Toolasha?.UI?.characterActivityCollector;
                    const pending =
                        typeof collector?.checkpointForCharacterSelect === 'function'
                            ? collector.checkpointForCharacterSelect()
                            : null;
                    this.rootCheckpoints.set(rootElement, pending);
                }
                const checkpoint = this.rootCheckpoints.get(rootElement);
                if (checkpoint) await checkpoint;
                if (generation !== this.renderGeneration) return;
            }

            this.trackedSlots.clear();
            if (resolved.length === 0) {
                this.stopRefreshTimer();
                return;
            }
            for (const { slotElement, character } of resolved) {
                this.trackedSlots.set(character.id, { slotElement, character });
            }

            // Install before awaiting sprites so a slow asset load can't strand detached slots
            // or restart the interval after stopWatching().
            this.startRefreshTimer();
            await this.renderAllTrackedSlots(generation);
        }

        async renderAllTrackedSlots(generation = this.renderGeneration) {
            const prefs = await loadAccountPreferences();
            if (generation !== this.renderGeneration) return;

            if (!prefs.enabled) {
                this.clearAllInjectedBlocks();
                return;
            }

            // Sprite resolution can hit the network (asset-manifest.json) - kick it off without
            // blocking the text render below. Text must never wait on, or be suppressed by, icons.
            const spriteUrlsPromise = Promise.all([
                assetManifest.getSpriteUrl('skills'),
                assetManifest.getSpriteUrl('misc'),
            ]).then(([skills, misc]) => ({ skills, misc }));

            const rendered = [];
            for (const { slotElement, character } of this.trackedSlots.values()) {
                if (generation !== this.renderGeneration) return;
                if (!slotElement.isConnected) continue;
                const record = await loadCharacterActivity(character.id);
                if (generation !== this.renderGeneration) return;
                if (!slotElement.isConnected) continue;
                const state = computeSlotDisplayState(record, character, prefs);
                this.renderSlotBlock(slotElement, state, null);
                rendered.push({ slotElement, state });
            }

            const spriteUrls = await spriteUrlsPromise;
            if (generation !== this.renderGeneration) return;
            for (const { slotElement, state } of rendered) {
                const family = spriteFamilyForType(state.activeSegment?.actionTypeHrid);
                if (slotElement.isConnected && family && spriteUrls[family])
                    this.renderSlotBlock(slotElement, state, spriteUrls);
            }
        }

        renderSlotBlock(slotElement, state, spriteUrls) {
            let block = slotElement.querySelector(`.${BLOCK_CLASS}`);
            if (!block) {
                block = document.createElement('div');
                block.className = BLOCK_CLASS;
                block.style.cssText = 'font-size:11px; line-height:1.3; margin-top:2px;';
                slotElement.appendChild(block);
            }

            const family = spriteFamilyForType(state.activeSegment?.actionTypeHrid);
            const spriteUrl = family && spriteUrls ? spriteUrls[family] : null;
            const iconHtml = spriteUrl
                ? `<svg width="16" height="16" style="vertical-align:middle;margin-right:3px;"><use href="${spriteUrl}#${skillSlugFromSegment(state.activeSegment)}"></use></svg>`
                : '';

            block.innerHTML = `
            <div style="display:flex;align-items:center;overflow:hidden;">
                ${iconHtml}<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(state.firstLineText)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:4px;opacity:0.85;">
                <span style="width:6px;height:6px;border-radius:50%;background:${COLOR_HEX[state.limiterColor]};flex-shrink:0;"></span>
                <span style="white-space:nowrap;">${escapeHtml(state.limiterText)}</span>
            </div>
        `;
        }

        startRefreshTimer() {
            if (this.refreshTimer) return;
            this.refreshTimer = setInterval(() => {
                for (const [id, { slotElement }] of this.trackedSlots) {
                    if (!slotElement.isConnected) this.trackedSlots.delete(id);
                }
                if (!this.trackedSlots.size) {
                    this.stopRefreshTimer();
                    return;
                }
                this.renderAllTrackedSlots();
            }, REFRESH_INTERVAL_MS);
        }

        /**
         * Explicitly invalidate any in-flight render and immediately re-read the account preference
         * mirror. Used only for rare presentation-setting changes, so their effect (enabled toggle,
         * date/time format) is visible on an already-mounted Character Select without waiting for the
         * periodic refresh timer or an unrelated action event.
         */
        async refreshNow() {
            if (!this.isWatching) return;

            const generation = ++this.renderGeneration;

            if (!this.anySlotStillConnected()) {
                return;
            }

            await this.renderAllTrackedSlots(generation);
        }

        anySlotStillConnected() {
            for (const { slotElement } of this.trackedSlots.values()) {
                if (slotElement.isConnected) return true;
            }
            return false;
        }

        stopRefreshTimer() {
            if (this.refreshTimer) {
                clearInterval(this.refreshTimer);
                this.refreshTimer = null;
            }
        }

        clearAllInjectedBlocks() {
            for (const { slotElement } of this.trackedSlots.values()) {
                slotElement.querySelector(`.${BLOCK_CLASS}`)?.remove();
            }
        }

        /**
         * Stop watching and remove everything this feature owns - observers, timers, injected nodes.
         */
        stopWatching() {
            if (this.unregisterObserver) {
                this.unregisterObserver();
                this.unregisterObserver = null;
            }
            if (this.unregisterReady) {
                this.unregisterReady();
                this.unregisterReady = null;
            }
            this.stopRefreshTimer();
            this.clearAllInjectedBlocks();
            this.trackedSlots.clear();
            this.rootCheckpoints = new WeakMap();
            this.renderGeneration += 1;
            this.isWatching = false;
        }
    }

    function skillSlugFromSegment(segment) {
        return segment?.actionTypeHrid?.replace('/action_types/', '') || '';
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    const characterSelectRenderer = new CharacterSelectRenderer();

    /**
     * Character Activity Account Preferences Sync
     * Keeps the account-level preference mirror (enabled flag + date/time format) fresh independently
     * of whether the character-scoped Character Activity collector is currently running. The
     * always-on Character Select renderer reads that mirror before any character has ever connected,
     * or after the feature has been toggled off - the collector itself only writes it while active,
     * so this listens directly to settings infrastructure that stays live regardless.
     */


    function readCurrentAccountPreferences() {
        return {
            enabled: config.getSetting('characterActivityStatus'),
            dateFormat: config.getSettingValue('market_listingDateFormat', 'MM-DD'),
            timeFormat: config.getSettingValue('market_listingTimeFormat', '24hour'),
        };
    }

    // These writes are rare (a settings change, not a hot path) and should preserve callback order
    // even if IndexedDB/rendering is momentarily slow - a serialized queue keeps two rapid changes
    // from committing (or refreshing the renderer) out of order.
    let accountPreferencesSyncQueue = Promise.resolve();

    function syncAccountPreferencesMirror() {
        // Capture one coherent settings snapshot at callback time, before this task's turn in the queue.
        const prefs = readCurrentAccountPreferences();

        accountPreferencesSyncQueue = accountPreferencesSyncQueue
            .catch((error) => {
                console.warn('[Character Activity] Previous account preference sync failed:', error);
            })
            .then(async () => {
                const saved = await saveAccountPreferences(prefs, true);
                if (!saved) return;
                await characterSelectRenderer.refreshNow();
            });

        return accountPreferencesSyncQueue;
    }

    /**
     * Register the always-on listeners. Safe to call once at module/page-load time, before
     * config.initialize() has even run - onSettingChange/onSettingsLoaded only register callbacks
     * for later, and reads before initialization complete safely fall back to schema defaults.
     */
    function startAccountPreferencesSync() {
        config.onSettingsLoaded(syncAccountPreferencesMirror);
        config.onSettingChange('characterActivityStatus', syncAccountPreferencesMirror);
        config.onSettingChange('market_listingDateFormat', syncAccountPreferencesMirror);
        config.onSettingChange('market_listingTimeFormat', syncAccountPreferencesMirror);
    }

    /**
     * UI Library
     * Tasks, chat, collection, skills, and settings features. Split from the remaining UI features
     * (see ui2.js) to stay under the jsDelivr/Tampermonkey @require size cap (2 MiB).
     *
     * Exports to: window.Toolasha.UI (ui2.js merges its own features into the same namespace)
     */


    // Export to global namespace
    const toolashaRoot = window.Toolasha || {};
    window.Toolasha = toolashaRoot;

    if (typeof unsafeWindow !== 'undefined') {
        unsafeWindow.Toolasha = toolashaRoot;
    }

    toolashaRoot.UI = {
        skillExperiencePercentage,
        hideGuildBadge,
        draggableModals: draggableModals$1,
        shopMaxBuyButton,
        shopTokenValues: shopTokenValues$1,
        tooltipConsumption,
        collectionNavigation: collectionNavigation$1,
        collectionFilters,
        chatCommands,
        mentionTracker,
        popOutChat,
        chatBlockList: chatBlockList$1,
        chatHistoryExtender,
        notificationLog,
        chat24hrTimestamps,
        chatMessageSpacing,
        taskProfitDisplay,
        taskRerollTracker,
        taskSorter,
        taskIcons,
        taskInventoryHighlighter,
        taskStatistics,
        taskClaimCollector,
        taskRerollProtection: taskRerollProtection$1,
        taskAutoReroll: taskAutoReroll$1,
        taskTokenThreshold: taskTokenThreshold$1,
        remainingXP,
        xpTracker: xpTracker$1,
        settingsUI,
        pformancePanel,
        characterSelectRenderer,
        startAccountPreferencesSync,
    };

    console.log('[Toolasha] UI library loaded');

})(Toolasha.Core.domObserver, Toolasha.Core.config, Toolasha.Utils.formatters, Toolasha.Utils.dom, Toolasha.Core.storage, Toolasha.Core.i18n, Toolasha.Core.dataManager, Toolasha.Core, Toolasha.Utils.reactInput, Toolasha.Utils.tokenValuation, Toolasha.Utils.marketData, Toolasha.Market.expectedValueCalculator, Toolasha.Actions.actionTimeDisplay, Toolasha.Combat.combatStatsDataCollector, Toolasha.Core.loadoutState, Toolasha.Utils.teaParser, Toolasha.Utils.actionCalculator, Toolasha.Utils.efficiency, Toolasha.Utils.enhancementMultipliers, Toolasha.Combat.dungeonTracker, Toolasha.Combat.dungeonTrackerStorage, Toolasha.Utils.domObserverHelpers, Toolasha.Core.marketAPI, Toolasha.Core.webSocketHook, Toolasha.Utils.selectors, Toolasha.Utils.timerRegistry, Toolasha.Utils.actionPanelHelper, Toolasha.Utils.bonusRevenueCalculator, Toolasha.Utils.profitConstants, Toolasha.Utils.profitHelpers, Toolasha.Market.profitCalculator, Toolasha.Utils.warningIcon, Toolasha.Utils.experienceCalculator, Toolasha.Utils.equipmentParser, Toolasha.Sim.combatSimRunner, Toolasha.Sim.combatSimAdapter, Toolasha.Sim.allZonesRunner, Toolasha.Core, Toolasha.Core.settingsStorage, Toolasha.Utils.enhancementConfig);
