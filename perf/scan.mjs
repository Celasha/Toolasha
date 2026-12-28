// Count syntactic sites, not invocations. Without a trace this is a standalone
// static scan. An optional coverage file is produced by perf/benchmark.cjs.
import { readFileSync, readdirSync } from 'node:fs';
import { parse, VisitorKeys } from 'espree';

const files = readdirSync('src', { recursive: true })
    .filter(
        (p) =>
            p.endsWith('.js') &&
            !p.endsWith('.test.js') &&
            !p.startsWith('test-support/') &&
            !p.endsWith('-test-fixtures.js')
    )
    .sort();
const trace = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : null;
const areas = new Map();
const sites = [];
function kind(node) {
    const callee = node.callee;
    const name = callee.name || callee.property?.name;
    const receiver = callee.object?.name;
    if (name === 'setInterval') return 'Intervals';
    if (name === 'requestAnimationFrame' || name === 'setTimeout' || name === 'requestIdleCallback') return 'Scheduled';
    if (name === 'MutationObserver' || name === 'createMutationWatcher') return 'Mutation';
    if (receiver === 'domObserver')
        return name === 'onClass' || name === 'register' || name === 'onReady' ? 'Shared' : null;
    if (name === 'addEventListener' || (name === 'on' && (receiver === 'dataManager' || receiver === 'webSocketHook')))
        return 'Listeners';
    if (receiver === 'document' && (name === 'querySelector' || name === 'querySelectorAll')) return 'Queries';
    if (['getBoundingClientRect', 'getComputedStyle', 'getClientRects'].includes(name)) return 'Layout';
    if (name === 'Worker') return 'Workers';
    if (name === 'stringify' || (name === 'parse' && receiver === 'JSON')) return 'JSON';
    return null;
}
function visit(node, file, counts) {
    if (!node) return;
    if (node.type === 'CallExpression' || node.type === 'NewExpression') {
        const group = kind(node);
        if (group) {
            counts[group]++;
            sites.push({ file, line: node.loc.start.line, group });
        }
    }
    for (const key of VisitorKeys[node.type]) {
        const child = node[key];
        if (Array.isArray(child)) for (const element of child) visit(element, file, counts);
        else visit(child, file, counts);
    }
}
function empty() {
    return {
        Files: 0,
        ...(trace ? { Observed: 0 } : {}),
        Intervals: 0,
        Scheduled: 0,
        Mutation: 0,
        Shared: 0,
        Listeners: 0,
        Queries: 0,
        Layout: 0,
        Workers: 0,
        JSON: 0,
    };
}
for (const name of files) {
    const file = 'src/' + name;
    const area = name.startsWith('features/')
        ? name.split('/')[1]
        : name.includes('/')
          ? name.split('/')[0]
          : 'entrypoints';
    if (!areas.has(area)) areas.set(area, empty());
    const counts = areas.get(area);
    counts.Files++;
    if (trace?.[file]) counts.Observed++;
    const tree = parse(readFileSync(file, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', loc: true });
    visit(tree, file, counts);
}
if (process.env.SITES) {
    console.log(JSON.stringify(sites, null, 2));
} else {
    const totals = empty();
    for (const counts of areas.values()) for (const k of Object.keys(totals)) totals[k] += counts[k];
    const rows = [...areas.entries()].sort(([a], [b]) => a.localeCompare(b));
    rows.push(['**Total**', totals]);
    console.log('# Toolasha source inventory\n');
    console.log(
        'Generated with [scan.mjs](scan.mjs). Each row counts JavaScript files and direct call sites under `src`, excluding test files, test support and kernel test fixtures. Some modules are build-specific or unused. Calls in wrappers and dynamically generated workers cannot reliably be attributed to their callers. A single site can run millions of times or never run.\n'
    );
    if (trace)
        console.log(
            'Observed counts files where at least one function entry ran in the separate instrumented Chromium pass, including initialization. This measures reach only. It does not prove every feature, callback, or branch was exercised. Worker threads are outside this page trace.\n'
        );
    console.log(
        'Scheduled covers timeouts, animation and idle callbacks. Mutation counts mutation observer construction and the watcher helper. Shared counts direct shared DOM subscriptions. Listeners includes browser events and direct data manager and WebSocket subscriptions. Queries counts document selector calls. Layout counts geometry and computed style calls that may trigger layout. JSON counts parse and stringify calls.\n'
    );
    console.log('| Area | ' + Object.keys(totals).join(' | ') + ' |');
    console.log(
        '| --- | ' +
            Object.keys(totals)
                .map(() => '---:')
                .join(' | ') +
            ' |'
    );
    for (const [area, counts] of rows) console.log('| ' + area + ' | ' + Object.values(counts).join(' | ') + ' |');
}
