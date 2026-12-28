import { readLibraries, namespaceMembers } from './library-checks.js';

const { libraryFiles, owner: core } = readLibraries('toolasha-core.js');

const implementationMarker = 'toolasha-core-tooltip-observer-v1';
const failures = [];

const markerFiles = libraryFiles.filter(({ text }) => text.includes(implementationMarker)).map(({ name }) => name);
if (markerFiles.length !== 1 || markerFiles[0] !== 'toolasha-core.js') {
    failures.push(
        `Core TooltipObserver implementation marker must exist only in toolasha-core.js; found in: ${markerFiles.join(', ') || 'none'}`
    );
} else if (core.text.indexOf(implementationMarker) !== core.text.lastIndexOf(implementationMarker)) {
    failures.push('toolasha-core.js contains multiple TooltipObserver implementations');
}

const requiredConsumers = ['toolasha-market.js', 'toolasha-actions.js', 'toolasha-combat.js'];
for (const name of requiredConsumers) {
    const file = libraryFiles.find((entry) => entry.name === name);
    if (!file) {
        failures.push(`Expected production artifact ${name} is missing; run the production build first.`);
        continue;
    }
    if (/class\s+TooltipObserver\b/.test(file.text) || /new\s+TooltipObserver\s*\(/.test(file.text)) {
        failures.push(`${name} embeds a private TooltipObserver implementation instead of referencing Core`);
    }
    if (!file.text.includes('Toolasha.Core.tooltipObserver')) {
        failures.push(`${name} does not resolve TooltipObserver through Toolasha.Core.tooltipObserver`);
    }
}

if (!namespaceMembers(core.text, 'Core').has('tooltipObserver')) {
    failures.push('toolasha-core.js does not expose tooltipObserver');
}

if (failures.length > 0) {
    for (const failure of failures) console.error(`❌ ${failure}`);
    process.exit(1);
}

console.log(
    '✅ TooltipObserver singleton integrity verified: one Core-owned instance, no duplicate production copies.'
);
