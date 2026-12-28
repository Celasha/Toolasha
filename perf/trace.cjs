// Map executed V8 function offsets back to repository files. This separate run
// enables coverage instrumentation, so none of its timings should be compared.
const { SourceMap } = require('node:module');
const fs = require('node:fs');
const path = require('node:path');

async function collect(page, build, destination) {
    const scripts = await page.coverage.stopJSCoverage();
    const source = fs.readFileSync(build, 'utf8');
    const script = scripts.find((item) => item.source?.startsWith(source));
    if (!script) throw new Error('No V8 coverage for ' + build);
    const map = new SourceMap(JSON.parse(fs.readFileSync(build + '.map', 'utf8')));
    const offsets = [0];
    for (const match of source.matchAll(/\n/g)) offsets.push(match.index + 1);
    let line = 0;
    const reach = {};
    const starts = script.functions
        .map((f) => f.ranges[0])
        .filter((r) => r.count > 0 && r.startOffset > 0)
        .map((r) => r.startOffset)
        .sort((a, b) => a - b);
    for (const start of starts) {
        while (offsets[line + 1] <= start) line++;
        const entry = map.findEntry(line, start - offsets[line]);
        if (!entry.originalSource) continue;
        const name = path.relative(process.cwd(), path.resolve(path.dirname(build), entry.originalSource));
        if (name.startsWith('src/') && name.endsWith('.js')) reach[name] = (reach[name] || 0) + 1;
    }
    if (!Object.keys(reach).length) throw new Error('No source paths matched. Check the bundle map.');
    fs.writeFileSync(destination, JSON.stringify(reach, null, 2) + '\n');
}
module.exports = collect;
