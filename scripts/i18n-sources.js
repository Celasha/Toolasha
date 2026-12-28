import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const HAS_ENGLISH_WORD = /[A-Za-z]{3,}/;

/** Yield production JavaScript in the same order for both translation checks. */
export function* sourceFiles(dir = 'src') {
    for (const entry of readdirSync(dir)) {
        if (entry === 'locales' || entry === 'node_modules') continue;
        const fullPath = join(dir, entry);
        if (statSync(fullPath).isDirectory()) {
            yield* sourceFiles(fullPath);
        } else if (entry.endsWith('.js') && !entry.endsWith('.test.js')) {
            yield fullPath;
        }
    }
}
