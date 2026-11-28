import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Each stateful feature service is initialised by exactly one library, so a second copy bundled into
 * another library is never initialised: it silently reports "no dungeon running", "no combat data" and
 * so on. It also adds hundreds of KB to a bundle that may already sit near the 2 MiB @require cap.
 *
 * A library that needs one of these services must reach the owner through its `Toolasha.<Namespace>.*`
 * global (a Rollup external in rollup.config.js), and the owner must be @required before it. The
 * simulator and loadout state have their own stricter checks; this one covers the remaining services.
 */

const librariesDir = 'dist/libraries';
if (!existsSync(librariesDir)) {
    console.error('❌ dist/libraries is missing; run the production build first.');
    process.exit(1);
}

const libraryFiles = readdirSync(librariesDir)
    .filter((name) => name.endsWith('.js'))
    .map((name) => ({ name, text: readFileSync(join(librariesDir, name), 'utf8') }));

// The library that owns each service, with the implementation marker that must appear only there and
// the global the other libraries must use instead
const services = [
    { label: 'DataManager', marker: /class\s+DataManager\b/, owner: 'toolasha-core.js', consumers: [] },
    {
        label: 'ActionTimeDisplay',
        marker: /class\s+ActionTimeDisplay\b/,
        owner: 'toolasha-actions.js',
        global: 'Toolasha.Actions.actionTimeDisplay',
        consumers: ['toolasha-ui.js', 'toolasha-ui2.js'],
    },
    {
        label: 'DungeonTracker',
        marker: /class\s+DungeonTracker\b/,
        owner: 'toolasha-combat.js',
        global: 'Toolasha.Combat.dungeonTracker',
        consumers: ['toolasha-ui.js'],
    },
    {
        label: 'DungeonTrackerStorage',
        marker: /class\s+DungeonTrackerStorage\b/,
        owner: 'toolasha-combat.js',
        global: 'Toolasha.Combat.dungeonTrackerStorage',
        consumers: ['toolasha-ui.js'],
    },
    {
        label: 'CombatStatsDataCollector',
        marker: /class\s+CombatStatsDataCollector\b/,
        owner: 'toolasha-combat.js',
        global: 'Toolasha.Combat.combatStatsDataCollector',
        consumers: ['toolasha-ui.js'],
    },
];

const failures = [];

for (const service of services) {
    const owners = libraryFiles.filter(({ text }) => service.marker.test(text)).map(({ name }) => name);
    if (owners.length !== 1 || owners[0] !== service.owner) {
        failures.push(
            `${service.label} must exist only in ${service.owner}; found in: ${owners.join(', ') || 'none'}. ` +
                `Import it through the ${service.global ?? 'owner'} external in rollup.config.js instead of bundling it.`
        );
    }

    for (const consumer of service.consumers) {
        const file = libraryFiles.find((entry) => entry.name === consumer);
        if (!file) {
            failures.push(`Expected production artifact ${consumer} is missing; run the production build first.`);
        } else if (!file.text.includes(service.global)) {
            failures.push(`${consumer} does not resolve ${service.label} through ${service.global}`);
        }
    }
}

// The owner must load before every library that reads its global at load time
const entrypoint = 'dist/Toolasha.user.js';
if (!existsSync(entrypoint)) {
    failures.push(`${entrypoint} is missing; run the production build first.`);
} else {
    const requires = [...readFileSync(entrypoint, 'utf8').matchAll(/@require\s+\S*\/(toolasha-[a-z0-9-]+\.js)/g)].map(
        (match) => match[1]
    );
    for (const service of services) {
        for (const consumer of service.consumers) {
            if (requires.indexOf(consumer) !== -1 && requires.indexOf(consumer) < requires.indexOf(service.owner)) {
                failures.push(`${consumer} must be @required after ${service.owner} (it uses ${service.global})`);
            }
        }
    }
}

// The dev standalone bundles every library into one file, so each service must still appear exactly once
const devBundle = 'dist/Toolasha-dev.user.js';
if (existsSync(devBundle)) {
    const devText = readFileSync(devBundle, 'utf8');
    for (const service of services) {
        const copies = devText.match(new RegExp(service.marker.source, 'g'))?.length ?? 0;
        if (copies !== 1) failures.push(`${devBundle} contains ${copies} copies of ${service.label}; expected 1`);
    }
}

if (failures.length > 0) {
    for (const failure of failures) console.error(`❌ ${failure}`);
    process.exit(1);
}

console.log('✅ Feature singleton integrity verified: each stateful service lives only in its owning library.');
