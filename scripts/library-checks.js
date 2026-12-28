import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseAst } from 'rollup/parseAst';

/** Read all production libraries and require the designated owner's artifact, when supplied. */
export function readLibraries(ownerName) {
    const dir = 'dist/libraries';
    if (!existsSync(dir)) {
        console.error('❌ dist/libraries is missing; run the production build first.');
        process.exit(1);
    }
    const libraryFiles = readdirSync(dir)
        .filter((name) => name.endsWith('.js'))
        .map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));
    const owner = libraryFiles.find(({ name }) => name === ownerName);
    if (ownerName && !owner) {
        console.error(`❌ ${dir}/${ownerName} is missing; run the production build first.`);
        process.exit(1);
    }
    return { libraryFiles, owner };
}

/** Return first-party requires in metadata order. Body comments cannot supply a missing dependency. */
export function readRequires(failures) {
    const entrypoint = 'dist/Toolasha.user.js';
    if (!existsSync(entrypoint)) {
        failures.push(`${entrypoint} is missing; run the production build first.`);
        return [];
    }
    const text = readFileSync(entrypoint, 'utf8');
    const header = text.match(/^\/\/ ==UserScript==([\s\S]*?)^\/\/ ==\/UserScript==/m)?.[1] ?? '';
    let complete = true;
    const requires = Array.from(
        header.matchAll(/^\/\/\s+@require\s+\S*\/(toolasha-[a-z0-9-]+\.js)(?=[?#\s]|$)/gm),
        (m) => m[1]
    );
    for (const key of ['core', 'utils', 'market', 'sim', 'actions', 'combat', 'ui', 'ui2']) {
        const name = `toolasha-${key}.js`;
        const count = requires.filter((file) => file === name).length;
        if (count !== 1) {
            failures.push(`Toolasha.user.js must @require ${name} exactly once; found ${count}`);
            complete = false;
        }
    }
    return complete ? requires : [];
}

/** Inspect the production IIFE's namespace assignment, ignoring private declarations and worker source strings. */
export function namespaceMembers(text, namespace) {
    const statements = parseAst(text).body[0]?.expression?.callee?.body?.body ?? [];
    let root;
    for (const { expression } of statements) {
        if (expression?.type !== 'AssignmentExpression' || expression.operator !== '=') continue;
        const { left, right } = expression;
        if (left.object?.name === 'window' && left.property?.name === 'Toolasha') {
            root = right.name;
        } else if (
            root &&
            left.object?.name === root &&
            left.property?.name === namespace &&
            right.type === 'ObjectExpression'
        ) {
            return new Set(
                right.properties.filter((property) => !property.computed).map(({ key }) => key?.name ?? key?.value)
            );
        }
    }
    return new Set();
}
