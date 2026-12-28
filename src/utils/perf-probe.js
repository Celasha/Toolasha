/**
 * Efficiency probe
 *
 * Answers "where does Toolasha's script time go, and did this change make it better?" with numbers that can be
 * compared between two builds. Off unless switched on, and switched on BEFORE the page loads so nothing is missed:
 *
 *     localStorage.setItem('toolasha_perf', '1'); location.reload();      // or Toolasha.Core.perfProbe.enable()
 *
 * While on it keeps running totals (performanceMonitor.totals) for every entry point into Toolasha's code that it
 * can see:
 *
 *     wsmsg:<type>            a game message, whole: JSON.parse plus every handler
 *     ws:<type>:<handler>     one handler of that message (nested inside wsmsg)
 *     timer: / interval: / raf: / mo: / event:<type>:   callbacks Toolasha registered, named by where they were registered
 *     dom:<handler>           a DOM observer handler (nested inside the mo: or timer: row that ran it); only with
 *                             enable({ dom: true }), because timing every handler on every added node is itself costly
 *     init:<feature>          a feature's initialize(), start to finish: ELAPSED time, waiting included, so it is
 *                             listed but never added into the script time
 *
 * It also counts slow frames and long tasks for the page as a whole, which is what a player feels.
 *
 * Two more tools sit on top of the totals:
 *
 *   - a TEST SET: every game message from a page load, with timings, saved as one file
 *     (startRecording() / saveRecording());
 *   - REPLAY: feed a test set back through the message dispatcher at a chosen speed and report the totals. The same
 *     input through two builds gives a like-for-like comparison. Meant for the standalone harness page
 *     (perf/harness.html): replaying inside the live game would write replayed events into the player's real data.
 *
 * What it cannot see: time spent after an `await` (only the synchronous part of an async callback is timed),
 * IndexedDB callbacks, and style/layout work the browser does after Toolasha's code returns.
 */

import performanceMonitor from './performance-monitor.js';

const FLAG = 'toolasha_perf';
const RECORD_FLAG = 'toolasha_perf_record';
const KEEP_CHAT_FLAG = 'toolasha_perf_keepchat';
const DOM_FLAG = 'toolasha_perf_dom';
const SLOW_FRAME_MS = 50;
const TOP_LEVEL = ['wsmsg:', 'timer:', 'interval:', 'raf:', 'mo:', 'event:'];
// How long start-up may take to go quiet before a replay carries on regardless.
const SETTLE_LIMIT_MS = 45000;
const SETTLE_QUIET_MS = 10000;

const root = typeof window !== 'undefined' ? window : globalThis;

function flag(name) {
    try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(name) === '1';
    } catch {
        return false;
    }
}

function setFlag(name, on) {
    try {
        if (on) localStorage.setItem(name, '1');
        else localStorage.removeItem(name);
    } catch {
        /* storage unavailable: the flag simply does not stick */
    }
}

/**
 * The script's own address as stack traces show it, so a callback registered by somebody else's code
 * (the game, another userscript sharing the same globals) is left alone.
 * @returns {string}
 */
function ownSource() {
    const lines = String(new Error().stack || '').split('\n');
    for (const line of lines) {
        const match = line.match(/((?:https?|file|moz-extension|chrome-extension|blob):[^\s)]+?)(?::\d+){1,2}\)?\s*$/);
        if (match) return match[1];
    }
    return '';
}

const SELF = ownSource();

// Shared helpers that register a callback on a feature's behalf: the row is named after the feature that called them
const REGISTRATION_HELPERS = new Set(['createMutationWatcher']);

/**
 * Function name of one stack frame, or '' when it has none
 * @param {string} frame
 * @returns {string}
 */
function frameName(frame) {
    const chrome = frame.match(/^\s*at\s+(?:async\s+)?(?:new\s+)?([^\s(]+)\s+\(/);
    const firefox = frame.match(/^([^@]*)@/);
    const name = chrome ? chrome[1] : firefox ? firefox[1] : '';
    return name
        .replace(/^Object\./, '')
        .replace(/\/<$/, '')
        .replace(/</g, '');
}

/**
 * Name a registration by the code that made it: "Class.method:line" of the first frame outside this file's helpers
 * and the shared registration helpers.
 * @param {number} skip - Frames of our own to skip
 * @returns {{ mine: boolean, label: string }}
 */
function callSite(skip) {
    const lines = String(new Error().stack || '').split('\n');
    // Chrome's first line is the message; Firefox has none. Drop it when it holds no location.
    const frames = lines.filter((line) => /:\d+(?::\d+)?\)?\s*$/.test(line)).slice(skip);
    const frame = frames.find((line) => !REGISTRATION_HELPERS.has(frameName(line))) || frames[0] || '';
    const mine = !SELF || frames.some((line) => line.includes(SELF));
    const location = frame.match(/:(\d+)(?::\d+)?\)?\s*$/);
    return { mine, label: `${frameName(frame) || '(anonymous)'}:${location ? location[1] : '?'}` };
}

class PerfProbe {
    constructor() {
        this.on = false;
        this.recording = false;
        this.recorded = [];
        this.recordStart = 0;
        this.recordSkipped = 0;
        this.labels = new WeakMap();
        this.dispatcher = null;
        this.wrapped = { timer: 0, interval: 0, raf: 0, mo: 0, event: 0 };
        this.frames = { count: 0, slow: 0, slowMs: 0, worstMs: 0 };
        this.longTasks = { supported: false, count: 0, totalMs: 0, worstMs: 0 };
        this.replaying = null;
        this.startedAt = 0;
        this.startedClock = 0;
    }

    /**
     * Called once, as the very first thing the core library does.
     */
    install() {
        if (this.installed) return;
        this.installed = true;
        if (!flag(FLAG) && !flag(RECORD_FLAG)) return;
        this.on = true;
        this.startedAt = Date.now();
        this.startedClock = performance.now();
        performanceMonitor.totalsEnabled = true;
        performanceMonitor.handlerTotalsEnabled = flag(DOM_FLAG);
        performanceMonitor.resetTotals();
        if (flag(RECORD_FLAG)) {
            this.recording = true;
            this.recordStart = performance.now();
        }
        this._wrapGlobals();
        this._watchFrames();
        console.log(
            `[Toolasha] Efficiency probe on${this.recording ? ', recording a test set' : ''}. Toolasha.Core.perfProbe.print() shows the totals.`
        );
    }

    // ---- switches -------------------------------------------------------------------------------------------

    /**
     * Switch the probe on from the next page load.
     * @param {{ dom?: boolean }} [options] - dom: also time every DOM observer handler (adds measurement overhead)
     */
    enable(options = {}) {
        setFlag(FLAG, true);
        setFlag(DOM_FLAG, !!options.dom);
        root.location?.reload();
    }

    /** Switch the probe (and any recording) off from the next page load. */
    disable() {
        setFlag(FLAG, false);
        setFlag(RECORD_FLAG, false);
        setFlag(DOM_FLAG, false);
        root.location?.reload();
    }

    /**
     * Record a test set from the next page load: every game message Toolasha processes, with its arrival time.
     * Chat messages are left out unless keepChat is set (they carry other players' text).
     * @param {{ keepChat?: boolean }} [options]
     */
    startRecording(options = {}) {
        setFlag(RECORD_FLAG, true);
        setFlag(KEEP_CHAT_FLAG, !!options.keepChat);
        root.location?.reload();
    }

    // ---- timing ---------------------------------------------------------------------------------------------

    /**
     * @param {string} name - Metric name
     * @param {number} durationMs - Duration in milliseconds
     */
    add(name, durationMs) {
        performanceMonitor.accumulate(name, durationMs);
    }

    /**
     * Remember where a message handler was registered, for its row name.
     * @param {Function} handler
     */
    labelHandler(handler) {
        if (!this.on || typeof handler !== 'function' || this.labels.has(handler)) return;
        const named = handler.name && handler.name !== 'bound ' ? handler.name.replace(/^bound /, '') : '';
        // skip: callSite, labelHandler, WebSocketHook.on
        this.labels.set(handler, named || callSite(3).label);
    }

    /**
     * @param {Function} handler
     * @returns {string}
     */
    labelOf(handler) {
        return this.labels.get(handler) || handler.name || '(anonymous)';
    }

    _timed(name, fn) {
        return function (...args) {
            const start = performance.now();
            try {
                return fn.apply(this, args);
            } finally {
                performanceMonitor.accumulate(name, performance.now() - start);
            }
        };
    }

    /**
     * Time every callback Toolasha hands to the browser. The replacements live on this script's own global object;
     * a registration whose stack does not pass through this script is handed to the browser untouched.
     * @private
     */
    _wrapGlobals() {
        const probe = this;
        const wrapScheduler = (key, kind) => {
            const native = root[key];
            if (typeof native !== 'function') return;
            const replacement = function (callback, ...rest) {
                if (typeof callback !== 'function') return native.call(root, callback, ...rest);
                const site = callSite(2);
                if (!site.mine) return native.call(root, callback, ...rest);
                probe.wrapped[kind]++;
                return native.call(root, probe._timed(`${kind}:${site.label}`, callback), ...rest);
            };
            try {
                root[key] = replacement;
            } catch {
                /* a frozen global: this kind stays unmeasured */
            }
        };
        wrapScheduler('setTimeout', 'timer');
        wrapScheduler('setInterval', 'interval');
        wrapScheduler('requestAnimationFrame', 'raf');
        this.nativeRaf = (callback) => this._nativeRaf.call(root, callback);

        const NativeObserver = root.MutationObserver;
        if (typeof NativeObserver === 'function') {
            try {
                root.MutationObserver = class extends NativeObserver {
                    constructor(callback) {
                        const site = callSite(2);
                        if (typeof callback === 'function' && site.mine) {
                            probe.wrapped.mo++;
                            super(probe._timed(`mo:${site.label}`, callback));
                        } else {
                            super(callback);
                        }
                    }
                };
            } catch {
                /* stays unmeasured */
            }
        }

        const proto = root.EventTarget?.prototype;
        if (proto && typeof proto.addEventListener === 'function') {
            const nativeAdd = proto.addEventListener;
            const nativeRemove = proto.removeEventListener;
            const wrappers = new WeakMap(); // listener -> Map(type -> wrapped)
            try {
                proto.addEventListener = function (type, listener, options) {
                    if (typeof listener !== 'function') return nativeAdd.call(this, type, listener, options);
                    const site = callSite(2);
                    if (!site.mine) return nativeAdd.call(this, type, listener, options);
                    let byType = wrappers.get(listener);
                    if (!byType) {
                        byType = new Map();
                        wrappers.set(listener, byType);
                    }
                    let wrapped = byType.get(type);
                    if (!wrapped) {
                        wrapped = probe._timed(`event:${type}:${site.label}`, listener);
                        byType.set(type, wrapped);
                        probe.wrapped.event++;
                    }
                    return nativeAdd.call(this, type, wrapped, options);
                };
                proto.removeEventListener = function (type, listener, options) {
                    const wrapped = typeof listener === 'function' ? wrappers.get(listener)?.get(type) : null;
                    return nativeRemove.call(this, type, wrapped || listener, options);
                };
            } catch {
                /* stays unmeasured */
            }
        }
    }

    /**
     * Slow frames and long tasks, for the page as a whole (the game and every script on it).
     * @private
     */
    _watchFrames() {
        if (typeof document === 'undefined') return;
        let last = 0;
        const tick = (now) => {
            if (!document.hidden && last) {
                const gap = now - last;
                this.frames.count++;
                if (gap > SLOW_FRAME_MS) {
                    this.frames.slow++;
                    this.frames.slowMs += gap;
                    if (gap > this.frames.worstMs) this.frames.worstMs = gap;
                }
            }
            last = document.hidden ? 0 : now;
            this._nativeRaf.call(root, tick);
        };
        if (typeof this._nativeRaf === 'function') this._nativeRaf.call(root, tick);
        try {
            if (
                typeof PerformanceObserver === 'function' &&
                PerformanceObserver.supportedEntryTypes?.includes('longtask')
            ) {
                this.longTasks.supported = true;
                new PerformanceObserver((list) => {
                    for (const entry of list.getEntries()) {
                        this.longTasks.count++;
                        this.longTasks.totalMs += entry.duration;
                        if (entry.duration > this.longTasks.worstMs) this.longTasks.worstMs = entry.duration;
                    }
                }).observe({ entryTypes: ['longtask'] });
            }
        } catch {
            /* not supported here */
        }
    }

    // ---- report ---------------------------------------------------------------------------------------------

    /** Start the totals again from zero (for "measure the next five minutes"). */
    reset() {
        performanceMonitor.resetTotals();
        this.frames = { count: 0, slow: 0, slowMs: 0, worstMs: 0 };
        this.longTasks.count = 0;
        this.longTasks.totalMs = 0;
        this.longTasks.worstMs = 0;
        this.startedAt = Date.now();
        this.startedClock = performance.now();
    }

    /**
     * The totals as data. `scriptMs` adds up the top-level rows only, so nothing is counted twice.
     * @returns {Object}
     */
    report() {
        const totals = performanceMonitor.getTotals();
        const wallMs = performance.now() - this.startedClock;
        const rows = totals.rows.map((row) => ({
            ...row,
            topLevel: TOP_LEVEL.some((prefix) => row.name.startsWith(prefix)),
        }));
        const groups = {};
        let scriptMs = 0;
        for (const row of rows) {
            if (!row.topLevel) continue;
            const kind = row.name.slice(0, row.name.indexOf(':'));
            groups[kind] = groups[kind] || { calls: 0, totalMs: 0 };
            groups[kind].calls += row.calls;
            groups[kind].totalMs += row.totalMs;
            scriptMs += row.totalMs;
        }
        return {
            format: 1,
            toolasha: root.Toolasha?.version || null,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
            on: this.on,
            domDetail: performanceMonitor.handlerTotalsEnabled,
            startedAt: this.startedAt ? new Date(this.startedAt).toISOString() : null,
            wallMs,
            scriptMs,
            scriptShare: wallMs > 0 ? scriptMs / wallMs : 0,
            groups,
            rows,
            frames: { ...this.frames },
            longTasks: { ...this.longTasks },
            wrapped: { ...this.wrapped },
            replay: this.lastReplay || null,
        };
    }

    /**
     * Print the totals to the console and return them.
     * @param {number} [top] - Rows to print
     * @returns {Object}
     */
    print(top = 40) {
        const report = this.report();
        if (!this.on) {
            console.log(
                '[Toolasha] The efficiency probe is off. Toolasha.Core.perfProbe.enable() switches it on and reloads.'
            );
            return report;
        }
        const ms = (value) => Math.round(value * 10) / 10;
        console.log(
            `[Toolasha] ${ms(report.scriptMs)} ms of script time in ${ms(report.wallMs / 1000)} s (${ms(report.scriptShare * 100)}%). ` +
                `Slow frames (> ${SLOW_FRAME_MS} ms): ${report.frames.slow} of ${report.frames.count}, worst ${ms(report.frames.worstMs)} ms.` +
                (report.longTasks.supported
                    ? ` Long tasks: ${report.longTasks.count}, ${ms(report.longTasks.totalMs)} ms.`
                    : '')
        );
        console.table(
            Object.fromEntries(
                Object.entries(report.groups).map(([kind, group]) => [
                    kind,
                    { calls: group.calls, totalMs: ms(group.totalMs) },
                ])
            )
        );
        console.table(
            report.rows.slice(0, top).map((row) => ({
                name: row.name,
                calls: row.calls,
                totalMs: ms(row.totalMs),
                avgMs: Math.round(row.avgMs * 1000) / 1000,
                maxMs: ms(row.maxMs),
                nested: row.topLevel ? '' : 'yes',
            }))
        );
        return report;
    }

    /** Save the report as a JSON file. */
    saveReport() {
        const report = this.report();
        this._download(
            `toolasha-perf-${report.toolasha || 'build'}-${this._stamp()}.json`,
            new Blob([JSON.stringify(report)], { type: 'application/json' })
        );
        return report;
    }

    // ---- test sets ------------------------------------------------------------------------------------------

    /**
     * Called by the message dispatcher for every message it processes.
     * @param {string} type - Message type
     * @param {string} raw - The message as received
     */
    noteMessage(type, raw) {
        if (!this.recording || this.replaying) return;
        if (typeof type === 'string' && type.startsWith('chat_') && !flag(KEEP_CHAT_FLAG)) {
            this.recordSkipped++;
            return;
        }
        this.recorded.push([Math.round(performance.now() - this.recordStart), raw]);
    }

    /**
     * The recording so far, as a test set.
     * @returns {Object}
     */
    testSet() {
        let clientData = null;
        try {
            const page = typeof unsafeWindow !== 'undefined' ? unsafeWindow : root;
            clientData = page.localStorageUtil?.getInitClientData?.() || null;
        } catch {
            // The recording remains usable without cached client data.
        }
        return {
            format: 1,
            kind: 'toolasha-testset',
            toolasha: root.Toolasha?.version || null,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
            recordedAt: new Date().toISOString(),
            seconds: this.recorded.length ? Math.round(this.recorded[this.recorded.length - 1][0] / 1000) : 0,
            chatLeftOut: this.recordSkipped,
            clientData,
            messages: this.recorded,
            report: this.report(),
        };
    }

    /**
     * Save the recording as one gzip file and stop recording on the next page load.
     * @returns {Promise<{ messages: number, seconds: number }>}
     */
    async saveRecording() {
        if (!this.recording)
            throw new Error('Not recording. Toolasha.Core.perfProbe.startRecording() starts one from a page load.');
        const set = this.testSet();
        const text = JSON.stringify(set);
        let blob = new Blob([text], { type: 'application/json' });
        let name = `toolasha-testset-${this._stamp()}.json`;
        if (typeof CompressionStream === 'function') {
            blob = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
            name += '.gz';
        }
        this._download(name, blob);
        setFlag(RECORD_FLAG, false);
        return { messages: set.messages.length, seconds: set.seconds };
    }

    // ---- replay ---------------------------------------------------------------------------------------------

    /**
     * The message dispatcher registers itself here (the probe must not import it: it imports the probe).
     * @param {(raw: string, socket: Object) => void} dispatch
     */
    setDispatcher(dispatch) {
        this.dispatcher = dispatch;
    }

    /**
     * Feed a test set through the message dispatcher and report the totals for exactly that stretch.
     * @param {Object} set - A test set (see testSet())
     * @param {{ speed?: number, fromMs?: number, untilMs?: number, live?: boolean, onProgress?: Function }} [options]
     *   speed: 1 = as recorded, 10 = ten times faster, 0 = as fast as the page allows
     * @returns {Promise<Object>} The report
     */
    async replay(set, options = {}) {
        if (!this.on) throw new Error('The efficiency probe is off; switch it on before the page loads.');
        if (!this.dispatcher) throw new Error('No message dispatcher registered.');
        if (!set || !Array.isArray(set.messages)) throw new Error('Not a test set.');
        if (this.replaying) throw new Error('A replay is already running.');
        const host = root.location?.hostname || '';
        if (/milkywayidle/.test(host) && !options.live) {
            throw new Error(
                'Refusing to replay inside the game: replayed messages would be written into your real Toolasha data. Use perf/harness.html.'
            );
        }
        const speed = options.speed === undefined ? 10 : Number(options.speed);
        const fromMs = Number(options.fromMs) || 0;
        const untilMs = options.untilMs === undefined ? Infinity : Number(options.untilMs);
        const messages = set.messages.filter(([at]) => at <= untilMs);
        const socket = { url: 'toolasha-perf-replay' };
        const wait = (ms) => new Promise((resolve) => this._nativeTimeout.call(root, resolve, ms));
        this.replaying = { done: 0, total: messages.length, phase: 'start-up' };

        // Start-up: everything up to the character data, then wait for the features it starts to finish
        // initialising. Reported on its own; the steady-state totals begin after it.
        const loginIndex = messages.findIndex(([, raw]) => raw.startsWith('{"type":"init_character_data"'));
        let next = 0;
        let startup = null;
        try {
            if (loginIndex >= 0) {
                this.reset();
                for (; next <= loginIndex; next++) this.dispatcher(messages[next][1], socket);
                const settleStart = performance.now();
                let quietSince = performance.now();
                let seen = -1;
                while (performance.now() - settleStart < SETTLE_LIMIT_MS) {
                    await wait(250);
                    const inits = performanceMonitor
                        .getTotals()
                        .rows.filter((row) => row.name.startsWith('init:')).length;
                    if (inits !== seen) {
                        seen = inits;
                        quietSince = performance.now();
                    } else if (seen > 0 && performance.now() - quietSince >= SETTLE_QUIET_MS) {
                        break;
                    }
                }
                startup = this.report();
                startup.features = seen;
            }

            this.replaying.phase = 'messages';
            let measuring = false;
            const begin = () => {
                this.reset();
                measuring = true;
            };
            const first = next < messages.length ? messages[next][0] : 0;
            if (fromMs <= first) begin();
            const startClock = performance.now();
            for (let i = next; i < messages.length; i++) {
                const [at, raw] = messages[i];
                if (!measuring && at >= fromMs) begin();
                if (speed > 0) {
                    const due = (at - first) / speed - (performance.now() - startClock);
                    if (due > 1) await wait(due);
                } else if (i % 50 === 49) {
                    await wait(0);
                }
                this.dispatcher(raw, socket);
                this.replaying.done = i + 1;
                if (options.onProgress && i % 100 === 99) options.onProgress(i + 1, messages.length);
            }
            // let debounced work that the last messages scheduled run before reading the totals
            await wait(speed > 0 ? Math.min(3000, 3000 / speed + 500) : 1000);
        } finally {
            this.lastReplay = {
                messages: messages.length,
                measuredFromMessage: next,
                speed,
                fromMs,
                untilMs: Number.isFinite(untilMs) ? untilMs : null,
                recordedBy: set.toolasha || null,
            };
            this.replaying = null;
        }
        const report = this.report();
        if (startup) {
            report.startup = {
                wallMs: startup.wallMs,
                scriptMs: startup.scriptMs,
                features: startup.features,
                groups: startup.groups,
                rows: startup.rows,
            };
        }
        return report;
    }

    // ---- helpers --------------------------------------------------------------------------------------------

    _stamp() {
        const d = new Date();
        const two = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
    }

    _download(name, blob) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        this._nativeTimeout.call(root, () => URL.revokeObjectURL(url), 10000);
    }
}

const perfProbe = new PerfProbe();
// The browser's own schedulers, kept before anything is replaced: the probe's own waits and frame watch use these.
perfProbe._nativeTimeout = root.setTimeout;
perfProbe._nativeRaf = root.requestAnimationFrame;
perfProbe.install();

export default perfProbe;
