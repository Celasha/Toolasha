import { t } from '../../core/i18n.js';
import { formatKMB, formatFixed } from '../../utils/formatters.js';

// Markers are appended as their own text node to preserve the nested sell-tax warning.
function updateMarker(span, marker, enabled) {
    if (!span) return false;
    const hasMarker = span.textContent.endsWith(marker);
    if (hasMarker === enabled) return false;
    if (enabled) {
        span.append(marker);
    } else {
        const last = span.lastChild;
        if (last.textContent === marker) last.remove();
        else last.textContent = last.textContent.slice(0, -marker.length);
    }
    return true;
}

/**
 * Update the existing stats on a gathering or production tile. Only visible text
 * changes require fitting the font again. A tooltip change alone doesn't.
 * @returns {boolean} Whether any visible text changed.
 */
export function updateActionStatIndicators(
    data,
    { bestProfit, bestProfitExp, bestProfitName, isBestProfit, isBestExp, isBestOverall }
) {
    const display = data.displayElement;
    const profitChanged = updateMarker(display.querySelector('[data-stat="profit"]'), ' 💰', isBestProfit);
    const expChanged = updateMarker(display.querySelector('[data-stat="exp"]'), ' 🧠', isBestExp);
    const overall = display.querySelector('[data-stat="overall"]');
    if (!overall) return profitChanged || expChanged;

    const effXp = data.effectiveXpPerHour;
    const label = t('maxProduceable.effXpPerHourLine', { value: formatKMB(effXp ?? data.expPerHour) });
    const text = label + (isBestOverall ? ' 🏆' : '');
    const overallChanged = overall.textContent !== text;
    if (overallChanged) overall.textContent = text;

    let title = '';
    if (data.profitPerHour < 0 && bestProfit > 0 && effXp != null) {
        const loss = Math.abs(data.profitPerHour);
        const ratio = loss / bestProfit;
        title = t('maxProduceable.goldNeutralTooltip', {
            expPerHour: formatKMB(data.expPerHour),
            loss: formatKMB(loss),
            bestProfitName,
            bestProfit: formatKMB(bestProfit),
            bestProfitExp: formatKMB(bestProfitExp || 0),
            ratio: formatFixed(ratio, 2),
            ratioPlus1: formatFixed(1 + ratio, 2),
            effXp: formatKMB(effXp),
        });
    }
    if (overall.title !== title) overall.title = title;
    return profitChanged || expChanged || overallChanged;
}
