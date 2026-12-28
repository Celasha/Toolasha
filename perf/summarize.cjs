// Summarize two runs in argument order (the first workload, not startup, establishes order).
const fs = require('node:fs');
const assert = require('node:assert/strict');
const records = fs
    .readFileSync(process.argv[2], 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
const workloads = records.filter((row) => row.scenario || row.scroll);
const builds = [...new Set(workloads.map((row) => row.build))];
assert.equal(builds.length, 2, 'Pass a JSONL comparison with two builds');
const byBuild = builds.map((build) => workloads.filter((row) => row.build === build));
const rounds = new Set(workloads.map((row) => row.round)).size;
const median = (values) => {
    const sorted = values.sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const cases = [...new Set(workloads.map((row) => row.scenario || 'scroll'))];
const summaries = cases.map((name) => {
    const pairs = byBuild.map((rows) => rows.filter((row) => (row.scenario || 'scroll') === name));
    for (const rows of pairs) {
        assert.equal(rows.length, rounds, 'Incomplete data for ' + name);
        assert.equal(new Set(rows.map((row) => row.round)).size, rounds);
    }
    const cpu = pairs.map((rows) => median(rows.map((row) => row.ThreadTime)));
    const elapsed = pairs.map((rows) => median(rows.map((row) => row.frame ?? row.scroll.elapsed)));
    const baseline = new Map(pairs[0].map((row) => [row.round, row.ThreadTime]));
    const changes = pairs[1].map((row) => {
        assert(baseline.has(row.round), 'Missing paired round for ' + name);
        return row.ThreadTime - baseline.get(row.round);
    });
    const improved = changes.filter((change) => change < 0).length;
    const pairedChange = median(changes);
    return {
        name,
        cpu,
        elapsed,
        improved,
        pairedChange,
        reduction: 100 * (1 - cpu[1] / cpu[0]),
        ratio: cpu[0] / cpu[1],
    };
});
const cpuTotals = byBuild.map((rows) =>
    median(
        Array.from({ length: rounds }, (_, i) =>
            rows.filter((row) => row.round === i).reduce((sum, row) => sum + row.ThreadTime, 0)
        )
    )
);
const loginMs = builds.map((build) => records.find((row) => row.build === build && row.setup).setup.loginMs);
if (process.env.JSON_OUTPUT) {
    console.log(JSON.stringify({ rounds, builds, loginMs, cpuTotals, summaries }, null, 2));
} else {
    const display = (values) => values.map((v) => v.toFixed(1)).join(' → ');
    console.log(builds.join(' → '));
    console.log('First startup per build (ms)', display(loginMs));
    console.log('Median main thread CPU per complete round (ms)', display(cpuTotals));
    console.table(
        summaries.map(({ name, cpu, elapsed, ratio, improved, pairedChange }) => ({
            workload: name,
            'CPU ms': display(cpu),
            'CPU ratio': ratio.toFixed(2),
            'Reduced CPU': improved + '/' + rounds,
            'Median paired change (ms)': pairedChange.toFixed(2),
            'Elapsed ms': display(elapsed),
        }))
    );
}
