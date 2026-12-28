import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Library header for standalone enhancement library (no userscript metadata)
const standaloneHeader = `/**
 * Toolasha Enhancement Calculator - Standalone Math Library
 *
 * Pure math library for MWI enhancement calculations. No game data dependencies.
 * Uses Markov Chain matrix math to calculate exact expected values.
 *
 * @version 1.0.0
 * @author Celasha
 * @license MIT
 * @repository https://github.com/Celasha/Toolasha
 *
 * Usage:
 *   const result = window.ToolashaEnhancement.calculate({
 *       baseItemPrice: 720000000,
 *       materialCostPerAttempt: 8979591,
 *       protectionPrice: 11500000,
 *       successRates: [0.55, 0.495, 0.495, ...],
 *       targetLevel: 9
 *   });
 */
`;

// Custom plugin to inject mathjs after header
function injectMathJS(headerContent) {
    return {
        name: 'inject-mathjs',
        renderChunk(code) {
            // The browser build sets the math global that the standalone calculator needs.
            const mathjs = readFileSync(join(__dirname, 'node_modules/mathjs/lib/browser/math.js'), 'utf-8');
            return `${headerContent}

// ===== MATHJS LIBRARY (vendored) =====
${mathjs}

// ===== TOOLASHA ENHANCEMENT CALCULATOR =====
${code}
`;
        },
    };
}

export default {
    input: 'src/libraries/enhancement-standalone.js',
    output: {
        file: 'dist/libraries/toolasha-enhancement-standalone.js',
        format: 'iife',
        name: 'ToolashaEnhancementBundle',
    },
    plugins: [
        resolve({
            browser: true,
            preferBuiltins: false,
        }),
        commonjs(),
        injectMathJS(standaloneHeader),
    ],
};
