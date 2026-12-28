import { translateGameName } from '../../utils/game-i18n.js';

/**
 * Resolve English and game-translated prefixes from the current system chat templates.
 * @returns {{battleStarted: string[], battleEnded: string[], keyCounts: string[], waveFailed: RegExp[]}}
 */
export function buildChatMarkers() {
    const prefixOf = (key, enPrefix) => {
        const template = translateGameName('systemChatMessage', key, enPrefix);
        const placeholderIndex = template.search(/\$t\(|\{\{/);
        const prefix = (placeholderIndex === -1 ? template : template.slice(0, placeholderIndex))
            // At runtime i18next consumes the nesting wrapper around the inner key
            // (the $t syntax) while translating, so the battle-started/battle-ended
            // templates come back with a leaked "actionNames." namespace segment
            // before the placeholder. Cutting at the placeholder alone leaves that
            // segment in the prefix, which never matches the rendered message
            // ("战斗开始: 地狱深渊"). Strip a trailing ASCII dotted path to recover
            // the real visible prefix.
            .replace(/[A-Za-z][A-Za-z0-9_]*\.[A-Za-z0-9_.]*$/, '')
            .trimEnd();
        return prefix || enPrefix;
    };
    const waveFailedRegexes = [/Party failed on wave \d+/];
    const waveTemplate = translateGameName('systemChatMessage', 'partyWaveFailed', 'Party failed on wave {{wave}}.');
    if (waveTemplate !== 'Party failed on wave {{wave}}.') {
        waveFailedRegexes.push(
            new RegExp(
                waveTemplate
                    .split('{{wave}}')
                    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
                    .join('\\d+')
            )
        );
    }
    return {
        battleStarted: [...new Set(['Battle started:', prefixOf('partyBattleStarted', 'Battle started:')])],
        battleEnded: [...new Set(['Battle ended:', prefixOf('partyBattleEnded', 'Battle ended:')])],
        keyCounts: [...new Set(['Key counts:', prefixOf('partyKeyCount', 'Key counts:')])],
        waveFailed: waveFailedRegexes,
    };
}
