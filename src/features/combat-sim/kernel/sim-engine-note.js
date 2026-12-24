/**
 * "Which simulator ran" note
 *
 * A short piece of text for the end of a result's status line, saying whether the Metz kernel or
 * the built-in simulator produced it and, when the kernel was asked for and did not run, why.
 * A result from a run with the kernel setting off carries no mark and gets no note.
 */

import { t } from '../../../core/i18n.js';
import { SIM_ENGINE_KERNEL } from './kernel-result.js';
import { KERNEL_SKIP } from './kernel-skip.js';

function reasonText(engine) {
    switch (engine.reason) {
        case KERNEL_SKIP.UNAVAILABLE:
            return t('combatSimUi.simEngineReasonUnavailable');
        case KERNEL_SKIP.GAME_DATA:
            return t('combatSimUi.simEngineReasonGameData', { detail: engine.detail });
        case KERNEL_SKIP.SETUP:
            return t('combatSimUi.simEngineReasonSetup');
        default:
            return t('combatSimUi.simEngineReasonFailed');
    }
}

/**
 * @param {Object|Array<Object|null>} results - One SimResult, or the results of a multi-zone run
 * @returns {string} Text to append to a status line ('' when there is nothing to say)
 */
export function simEngineNote(results) {
    const engines = (Array.isArray(results) ? results : [results]).map((result) => result?.simEngine).filter(Boolean);
    if (engines.length === 0) return '';

    const builtin = engines.filter((engine) => engine.name !== SIM_ENGINE_KERNEL);
    if (builtin.length === 0) return t('combatSimUi.simEngineKernel');

    const reason = reasonText(builtin[0]);
    if (builtin.length === engines.length) return t('combatSimUi.simEngineBuiltin', { reason });
    return t('combatSimUi.simEngineMixed', {
        kernel: engines.length - builtin.length,
        total: engines.length,
        reason,
    });
}
