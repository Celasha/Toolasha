/**
 * Tests for Mention Tracker: existing @mention detection/badge behavior stays intact, and a
 * detected mention is also mirrored into the Log tab (notification-log.js) via logMention().
 */

/* @vitest-environment jsdom */

import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('../../core/config.js', () => ({
    default: {
        getSetting: vi.fn(() => true),
    },
}));

vi.mock('../../core/data-manager.js', () => ({
    default: {
        getCurrentCharacterName: vi.fn(() => 'You'),
    },
}));

const { getChatChannelHridFromNameMock } = vi.hoisted(() => ({
    getChatChannelHridFromNameMock: vi.fn(),
}));

vi.mock('../../utils/game-lookups.js', () => ({
    getChatChannelHridFromName: getChatChannelHridFromNameMock,
}));

const gameI18n = vi.hoisted(() => ({ translations: {} }));

vi.mock('../../utils/game-i18n.js', () => ({
    translateGameName: (ns, hrid, fallback = '') => gameI18n.translations[`${ns}.${hrid}`] ?? fallback,
}));

vi.mock('../../core/websocket.js', () => ({
    default: { on: vi.fn(), off: vi.fn() },
}));

vi.mock('../../core/dom-observer.js', () => ({
    default: { onClass: vi.fn(() => () => {}) },
}));

vi.mock('./mention-popup.js', () => ({
    default: { open: vi.fn(), close: vi.fn() },
}));

vi.mock('./notification-log.js', () => ({
    default: { logMention: vi.fn() },
}));

function chatMessage(overrides = {}) {
    return {
        message: {
            sName: 'Someone',
            m: 'hey @You check this out',
            chan: '/chat_channel_types/guild',
            t: '2026-09-04T12:00:00.000Z',
            ...overrides,
        },
    };
}

describe('MentionTracker - existing detection/badge behavior', () => {
    let MentionTracker;
    let feature;

    beforeEach(async () => {
        vi.resetModules();
        vi.clearAllMocks();
        const config = (await import('../../core/config.js')).default;
        config.getSetting.mockReturnValue(true);
        const dataManager = (await import('../../core/data-manager.js')).default;
        dataManager.getCurrentCharacterName.mockReturnValue('You');

        ({ default: MentionTracker } = await import('./mention-tracker.js'));
        feature = MentionTracker;
        await feature.initialize();
    });

    test('a message mentioning the character is recorded in the per-channel mention log', () => {
        feature.onChatMessage(chatMessage());

        const log = feature.mentionLog.get('/chat_channel_types/guild');
        expect(log).toHaveLength(1);
        expect(log[0]).toMatchObject({ sName: 'Someone', m: 'hey @You check this out' });
    });

    test('reuses the escaped character pattern through a burst and rebuilds it after switching', async () => {
        const dataManager = (await import('../../core/data-manager.js')).default;
        const escape = vi.spyOn(feature, 'escapeRegex');
        const testPattern = vi.spyOn(feature.mentionPattern, 'test');
        for (let i = 0; i < 20; i++) feature.onChatMessage(chatMessage({ m: 'hello' }));
        expect(testPattern).not.toHaveBeenCalled();
        expect(feature.isMentioned('hey @YOU!')).toBe(true);
        expect(feature.isMentioned('@Younger')).toBe(false);
        expect(escape).not.toHaveBeenCalled();
        feature.disable();
        expect(feature.isMentioned('@You')).toBe(false);
        dataManager.getCurrentCharacterName.mockReturnValue('A.B');
        await feature.initialize();
        expect(escape).toHaveBeenCalledOnce();
        expect(feature.isMentioned('@You')).toBe(false);
        expect(feature.isMentioned('@AxB')).toBe(false);
        expect(feature.isMentioned('@A.B')).toBe(true);
    });

    test('a repeated badge setup binds a single click handler and disable removes it', () => {
        const tabs = document.createElement('div');
        tabs.innerHTML = '<button class="MuiButtonBase-root">Guild</button>';
        document.body.appendChild(tabs);
        const clear = vi.spyOn(feature, 'clearMentions');
        feature.setupTabBadges(tabs);
        feature.setupTabBadges(tabs);
        tabs.firstElementChild.click();
        expect(clear).toHaveBeenCalledOnce();
        feature.disable();
        tabs.firstElementChild.click();
        expect(clear).toHaveBeenCalledOnce();
        tabs.remove();
    });

    test('a message not mentioning the character is not recorded', () => {
        feature.onChatMessage(chatMessage({ m: 'no mention here' }));

        expect(feature.mentionLog.get('/chat_channel_types/guild')).toBeUndefined();
    });

    test('a system message is ignored even if it contains the mention text', () => {
        feature.onChatMessage(chatMessage({ isSystemMessage: true }));

        expect(feature.mentionLog.get('/chat_channel_types/guild')).toBeUndefined();
    });
});

describe('MentionTracker - mirrors detected mentions into the Log tab', () => {
    let feature;
    let notificationLog;

    beforeEach(async () => {
        vi.resetModules();
        vi.clearAllMocks();
        const config = (await import('../../core/config.js')).default;
        config.getSetting.mockReturnValue(true);
        const dataManager = (await import('../../core/data-manager.js')).default;
        dataManager.getCurrentCharacterName.mockReturnValue('You');
        notificationLog = (await import('./notification-log.js')).default;

        ({ default: feature } = await import('./mention-tracker.js'));
        await feature.initialize();
    });

    test('a detected mention is forwarded to notificationLog.logMention with resolved channel name and timestamp', () => {
        feature.onChatMessage(chatMessage());

        expect(notificationLog.logMention).toHaveBeenCalledTimes(1);
        expect(notificationLog.logMention).toHaveBeenCalledWith({
            channel: '/chat_channel_types/guild',
            channelName: 'Guild',
            sName: 'Someone',
            text: 'hey @You check this out',
            timestamp: new Date('2026-09-04T12:00:00.000Z').getTime(),
        });
    });

    test('a message not mentioning the character never reaches logMention', () => {
        feature.onChatMessage(chatMessage({ m: 'no mention here' }));

        expect(notificationLog.logMention).not.toHaveBeenCalled();
    });

    test('a missing message timestamp falls back to the current time rather than being omitted', () => {
        feature.onChatMessage(chatMessage({ t: undefined }));

        expect(notificationLog.logMention).toHaveBeenCalledTimes(1);
        const { timestamp } = notificationLog.logMention.mock.calls[0][0];
        expect(typeof timestamp).toBe('number');
        expect(timestamp).toBeGreaterThan(0);
    });
});

describe('MentionTracker - getChannelFromTabName', () => {
    let feature;
    let getChatChannelHridFromName;

    beforeEach(async () => {
        vi.resetModules();
        vi.clearAllMocks();
        const config = (await import('../../core/config.js')).default;
        config.getSetting.mockReturnValue(true);
        const dataManager = (await import('../../core/data-manager.js')).default;
        dataManager.getCurrentCharacterName.mockReturnValue('You');
        ({ getChatChannelHridFromName } = await import('../../utils/game-lookups.js'));
        // Default: game channel data resolves nothing (e.g. not loaded yet),
        // exercising the English fallback table.
        getChatChannelHridFromName.mockReturnValue(null);

        ({ default: feature } = await import('./mention-tracker.js'));
        await feature.initialize();
    });

    test('resolves a localized (zh-Hans) tab label through the game channel data', () => {
        getChatChannelHridFromName.mockReturnValue('/chat_channel_types/party');

        expect(feature.getChannelFromTabName('队伍')).toBe('/chat_channel_types/party');
    });

    test('strips trailing unread-count digits from the tab name before resolving', () => {
        getChatChannelHridFromName.mockReturnValue('/chat_channel_types/guild');

        expect(feature.getChannelFromTabName('公会3')).toBe('/chat_channel_types/guild');
        expect(getChatChannelHridFromName).toHaveBeenCalledWith('公会');
    });

    test('falls back to the English table before game data has loaded', () => {
        expect(feature.getChannelFromTabName('Party')).toBe('/chat_channel_types/party');
        expect(feature.getChannelFromTabName('Guild')).toBe('/chat_channel_types/guild');
        // These two entries map to channels whose hrid tail differs from the label.
        expect(feature.getChannelFromTabName('Global')).toBe('/chat_channel_types/general');
        expect(feature.getChannelFromTabName('Mod')).toBe('/chat_channel_types/moderator');
    });

    test('returns null for an unrecognized tab name', () => {
        expect(feature.getChannelFromTabName('某某频道')).toBeNull();
    });
});

describe('MentionTracker - channel display names (#750 review follow-up)', () => {
    let feature;

    beforeEach(async () => {
        vi.resetModules();
        vi.clearAllMocks();
        gameI18n.translations = {};
        document.body.innerHTML = '';
        const config = (await import('../../core/config.js')).default;
        config.getSetting.mockReturnValue(true);
        const dataManager = (await import('../../core/data-manager.js')).default;
        dataManager.getCurrentCharacterName.mockReturnValue('You');

        ({ default: feature } = await import('./mention-tracker.js'));
        await feature.initialize();
    });

    test('resolves general/moderator/trade via the game chatChannelTypeNames localization', () => {
        gameI18n.translations['chatChannelTypeNames./chat_channel_types/general'] = '综合';
        gameI18n.translations['chatChannelTypeNames./chat_channel_types/moderator'] = '版主';
        gameI18n.translations['chatChannelTypeNames./chat_channel_types/trade'] = '交易';

        expect(feature.getChannelDisplayName('/chat_channel_types/general')).toBe('综合');
        expect(feature.getChannelDisplayName('/chat_channel_types/moderator')).toBe('版主');
        expect(feature.getChannelDisplayName('/chat_channel_types/trade')).toBe('交易');
    });

    test('falls back to the static Toolasha label when game i18n has no data', () => {
        expect(feature.getChannelDisplayName('/chat_channel_types/party')).toBe('Party');
        expect(feature.getChannelDisplayName('/chat_channel_types/guild')).toBe('Guild');
    });

    test('unknown channel falls back to the raw hrid', () => {
        expect(feature.getChannelDisplayName('/chat_channel_types/nonexistent')).toBe(
            '/chat_channel_types/nonexistent'
        );
    });
});
