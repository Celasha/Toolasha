// @vitest-environment jsdom

import { describe, test, expect, vi, beforeEach } from 'vitest';

const gameData = { actionDetailMap: {}, skillDetailMap: {} };

vi.mock('../core/data-manager.js', () => ({
    default: { getInitClientData: vi.fn(() => gameData) },
}));

// Localized (non-English) game strings, keyed "<namespace>.<key>" / "<prefix>.<hrid>".
const gameI18nTranslations = vi.hoisted(() => ({}));

vi.mock('./game-i18n.js', () => ({
    getActionName: (hrid, fallback) => gameI18nTranslations[`action.${hrid}`] ?? fallback,
    getItemName: (hrid, fallback) => gameI18nTranslations[`item.${hrid}`] ?? fallback,
    translateGameName: (namespace, key, fallback) => gameI18nTranslations[`${namespace}.${key}`] ?? fallback,
}));

let getActionHridFromIconHref;
let getSkillHridFromIconHref;
let getActionHridFromFiber;
let getQuestFromTaskCard;
let getChatChannelHridFromName;
let matchDefeatDescription;

beforeEach(async () => {
    // Translation-dependent regular expressions are cached per module.
    vi.resetModules();
    document.body.innerHTML = '';
    for (const key of Object.keys(gameI18nTranslations)) {
        delete gameI18nTranslations[key];
    }
    ({
        getActionHridFromIconHref,
        getSkillHridFromIconHref,
        getActionHridFromFiber,
        getQuestFromTaskCard,
        getChatChannelHridFromName,
        matchDefeatDescription,
    } = await import('./game-lookups.js'));
});

// Builds a minimal React fiber tree rooted at document.getElementById('root') so
// getReactFiberFromElement (marketplace-autofill.js) can find `element` by walking
// child/sibling from the root, matching current MWI builds which expose no per-element
// __reactFiber$... key.
function attachReactRoot(element, ownerFiber) {
    const rootElement = document.createElement('div');
    rootElement.id = 'root';
    document.body.appendChild(rootElement);

    const hostFiber = { stateNode: element, child: null, sibling: null, return: ownerFiber };
    ownerFiber.child = hostFiber;
    const rootFiber = { stateNode: null, child: ownerFiber, sibling: null, return: null };

    Object.defineProperty(rootElement, '_reactRootContainer', {
        configurable: true,
        value: { current: rootFiber },
    });
}

test('sprite lookups recover after initialization and follow replaced detail maps', () => {
    gameData.actionDetailMap = null;
    gameData.skillDetailMap = null;
    expect(getActionHridFromIconHref('actions_sprite.svg#milk')).toBeNull();
    expect(getSkillHridFromIconHref('skills_sprite.svg#milk')).toBeNull();
    for (const prefix of ['first', 'next']) {
        const action = '/actions/' + prefix + '/milk';
        const skill = '/skills/' + prefix + '/milk';
        gameData.actionDetailMap = { [action]: {} };
        gameData.skillDetailMap = { [skill]: {} };
        expect(getActionHridFromIconHref('actions_sprite.svg#milk')).toBe(action);
        expect(getSkillHridFromIconHref('skills_sprite.svg#milk')).toBe(skill);
    }
});
describe('getActionHridFromIconHref', () => {
    beforeEach(() => {
        gameData.actionDetailMap = {
            '/actions/gathering/milking': { name: 'Milking' },
            '/actions/alchemy/coinify': { name: 'Coinify' },
        };
    });

    test('resolves the action hrid from the sprite fragment, regardless of locale', () => {
        const href = '/static/media/actions_sprite.e6388cbc.svg#milking';
        expect(getActionHridFromIconHref(href)).toBe('/actions/gathering/milking');
    });

    test('returns null for a non-action sprite sheet', () => {
        const href = '/static/media/skills_sprite.3bb4d936.svg#milking';
        expect(getActionHridFromIconHref(href)).toBeNull();
    });

    test('returns null when the fragment has no matching action', () => {
        const href = '/static/media/actions_sprite.e6388cbc.svg#nonexistent_action';
        expect(getActionHridFromIconHref(href)).toBeNull();
    });

    test('returns null for a missing or malformed href', () => {
        expect(getActionHridFromIconHref(null)).toBeNull();
        expect(getActionHridFromIconHref('')).toBeNull();
        expect(getActionHridFromIconHref('/static/media/actions_sprite.e6388cbc.svg')).toBeNull();
    });
});

describe('getSkillHridFromIconHref', () => {
    beforeEach(() => {
        gameData.skillDetailMap = {
            '/skills/milking': { name: 'Milking' },
            '/skills/alchemy': { name: 'Alchemy' },
        };
    });

    test('resolves the skill hrid from the sprite fragment, regardless of locale', () => {
        const href = '/static/media/skills_sprite.3bb4d936.svg#milking';
        expect(getSkillHridFromIconHref(href)).toBe('/skills/milking');
    });

    test('returns null for a non-skill sprite sheet', () => {
        const href = '/static/media/actions_sprite.e6388cbc.svg#milking';
        expect(getSkillHridFromIconHref(href)).toBeNull();
    });

    test('returns null for a missing href', () => {
        expect(getSkillHridFromIconHref(undefined)).toBeNull();
    });
});

test('action panels prefer a stable ID and ignore injected inventory text in the localized fallback', async () => {
    const { getActionHridFromPanel } = await import('./action-panel-identity.js');
    const panel = document.createElement('div');
    panel.innerHTML = '<div class="SkillActionDetail_name__test">挤奶 <span>(20)</span></div>';
    gameData.actionDetailMap = { '/actions/milking/cow': { name: 'Cow' } };
    gameI18nTranslations['action./actions/milking/cow'] = '挤奶';
    const owner = { memoizedProps: { actionDetail: { hrid: '/actions/milking/sheep' } } };
    attachReactRoot(panel, owner);

    expect(getActionHridFromPanel(panel)).toBe('/actions/milking/sheep');
    owner.memoizedProps = {};
    expect(getActionHridFromPanel(panel)).toBe('/actions/milking/cow');
});

describe('getActionHridFromFiber', () => {
    test('finds the hrid from actionDetail props on an ancestor fiber, regardless of locale', () => {
        const element = document.createElement('div');
        const ownerFiber = { stateNode: null, child: null, sibling: null, return: null };
        attachReactRoot(element, ownerFiber);
        ownerFiber.return = {
            stateNode: null,
            return: null,
            memoizedProps: { actionDetail: { hrid: '/actions/gathering/milking' } },
        };

        expect(getActionHridFromFiber(element)).toBe('/actions/gathering/milking');
    });

    test('returns null when no ancestor fiber carries actionDetail props', () => {
        const element = document.createElement('div');
        attachReactRoot(element, { stateNode: null, child: null, sibling: null, return: null });

        expect(getActionHridFromFiber(element)).toBeNull();
    });

    test('returns null for a null element', () => {
        expect(getActionHridFromFiber(null)).toBeNull();
    });
});

describe('getQuestFromTaskCard', () => {
    function buildTaskCard() {
        const card = document.createElement('div');
        const goBtn = document.createElement('button');
        goBtn.className = 'Button_success__6d6kU';
        card.appendChild(goBtn);
        return { card, goBtn };
    }

    function buildCompletedTaskCard() {
        const card = document.createElement('div');
        const claimBtn = document.createElement('button');
        claimBtn.className = 'Button_button__1Fe9z Button_buy__3s24l';
        card.appendChild(claimBtn);
        return { card, claimBtn };
    }

    test('shares one scan for a board, rejects duplicate owners and re-reads on the next pass', () => {
        const first = buildTaskCard();
        const second = buildCompletedTaskCard();
        const duplicate = buildTaskCard();
        const host = (button, id) => ({
            stateNode: button,
            return: { memoizedProps: { characterQuest: { id }, rerollRandomTaskHandler: () => {} } },
        });
        const a = host(first.goBtn, 1);
        const b = host(second.claimBtn, 2);
        const ambiguous = host(duplicate.goBtn, 3);
        a.sibling = b;
        b.sibling = ambiguous;
        ambiguous.sibling = host(duplicate.goBtn, 4);
        const scan = vi.fn(() => null);
        const root = document.body.appendChild(document.createElement('div'));
        root.id = 'root';
        root._reactRootContainer = { current: Object.defineProperty({}, 'stateNode', { get: scan }) };
        // Count visits to the root while its child provides the actual button hosts.
        root._reactRootContainer.current.child = a;
        const pass = new Map();
        expect(getQuestFromTaskCard(first.card, pass)).toEqual({ id: 1 });
        expect(getQuestFromTaskCard(second.card, pass)).toEqual({ id: 2 });
        expect(getQuestFromTaskCard(duplicate.card, pass)).toBeNull();
        expect(scan).toHaveBeenCalledTimes(1);
        root._reactRootContainer.current.child = host(first.goBtn, 5);
        expect(getQuestFromTaskCard(first.card, new Map())).toEqual({ id: 5 });
        expect(scan).toHaveBeenCalledTimes(2);
        root._reactRootContainer.current = host(first.goBtn, 6);
        expect(getQuestFromTaskCard(first.card, pass)).toEqual({ id: 6 });
    });

    test('finds characterQuest on an ancestor fiber of the Go button', () => {
        const { card, goBtn } = buildTaskCard();
        const ownerFiber = { stateNode: null, child: null, sibling: null, return: null };
        attachReactRoot(goBtn, ownerFiber);
        const quest = { actionHrid: '/actions/gathering/milking' };
        ownerFiber.return = {
            stateNode: null,
            return: null,
            memoizedProps: { characterQuest: quest, rerollRandomTaskHandler: () => {} },
        };

        expect(getQuestFromTaskCard(card)).toBe(quest);
    });

    test('returns null when the card has no Go/success button and no Claim Reward button', () => {
        const card = document.createElement('div');

        expect(getQuestFromTaskCard(card)).toBeNull();
    });

    test('returns null when no ancestor fiber carries characterQuest props', () => {
        const { card, goBtn } = buildTaskCard();
        attachReactRoot(goBtn, { stateNode: null, child: null, sibling: null, return: null });

        expect(getQuestFromTaskCard(card)).toBeNull();
    });

    test('a completed card (no Go button) falls back to the Claim Reward button and finds characterQuest without a reroll handler (#771)', () => {
        const { card, claimBtn } = buildCompletedTaskCard();
        const ownerFiber = { stateNode: null, child: null, sibling: null, return: null };
        attachReactRoot(claimBtn, ownerFiber);
        const quest = { monsterHrid: '/monsters/skeleton_king' };
        // No rerollRandomTaskHandler - a completed card may legitimately lack it.
        ownerFiber.return = {
            stateNode: null,
            return: null,
            memoizedProps: { characterQuest: quest },
        };

        expect(getQuestFromTaskCard(card)).toBe(quest);
    });

    test('returns null for a completed card when no ancestor fiber carries characterQuest', () => {
        const { card, claimBtn } = buildCompletedTaskCard();
        attachReactRoot(claimBtn, { stateNode: null, child: null, sibling: null, return: null });

        expect(getQuestFromTaskCard(card)).toBeNull();
    });
});

describe('getChatChannelHridFromName', () => {
    beforeEach(() => {
        gameData.chatChannelTypeDetailMap = {
            '/chat_channel_types/party': { name: 'Party' },
            '/chat_channel_types/guild': { name: 'Guild' },
            '/chat_channel_types/general': { name: 'Global' },
            '/chat_channel_types/moderator': { name: 'Mod' },
        };
    });

    test('resolves the English data name, including display-name quirks (Global/Mod)', () => {
        expect(getChatChannelHridFromName('Party')).toBe('/chat_channel_types/party');
        // The en data names for these channels differ from their hrid tail segment.
        expect(getChatChannelHridFromName('Global')).toBe('/chat_channel_types/general');
        expect(getChatChannelHridFromName('Mod')).toBe('/chat_channel_types/moderator');
    });

    test('resolves localized (zh-Hans) tab labels from the chatChannelTypeNames namespace', () => {
        // Real zh-Hans strings from the game's language chunk.
        gameI18nTranslations['chatChannelTypeNames./chat_channel_types/party'] = '队伍';
        gameI18nTranslations['chatChannelTypeNames./chat_channel_types/guild'] = '公会';
        gameI18nTranslations['chatChannelTypeNames./chat_channel_types/general'] = '世界';
        gameI18nTranslations['chatChannelTypeNames./chat_channel_types/moderator'] = '管理员';

        expect(getChatChannelHridFromName('队伍')).toBe('/chat_channel_types/party');
        expect(getChatChannelHridFromName('公会')).toBe('/chat_channel_types/guild');
        expect(getChatChannelHridFromName('世界')).toBe('/chat_channel_types/general');
        expect(getChatChannelHridFromName('管理员')).toBe('/chat_channel_types/moderator');
    });

    test('the English data name still resolves when a translation also exists', () => {
        gameI18nTranslations['chatChannelTypeNames./chat_channel_types/party'] = '队伍';

        expect(getChatChannelHridFromName('Party')).toBe('/chat_channel_types/party');
        expect(getChatChannelHridFromName('队伍')).toBe('/chat_channel_types/party');
    });

    test('returns null for an unrecognized or empty name', () => {
        expect(getChatChannelHridFromName('世界')).toBeNull();
        expect(getChatChannelHridFromName('')).toBeNull();
        expect(getChatChannelHridFromName(null)).toBeNull();
    });

    test('returns null before chat channel data has loaded', () => {
        delete gameData.chatChannelTypeDetailMap;

        expect(getChatChannelHridFromName('Party')).toBeNull();
    });
});

describe('matchDefeatDescription — zh client dual-match (BUG #15)', () => {
    test('matches English "Defeat - Goblin" task description', () => {
        expect(matchDefeatDescription('Defeat - Goblin')).toBe('Goblin');
    });

    test('matches Chinese "击败 - 野猪" task description', () => {
        gameI18nTranslations['randomTask.defeat'] = '击败{{monster}}';
        expect(matchDefeatDescription('击败 - 野猪')).toBe('野猪');
    });

    test('matches Chinese template "击败{{monster}}" prefix without trimming monster', () => {
        gameI18nTranslations['randomTask.defeat'] = '击败{{monster}}';
        expect(matchDefeatDescription('击败 - Skeleton King')).toBe('Skeleton King');
    });

    test('returns null for non-combat task description', () => {
        expect(matchDefeatDescription('Gather 100 Wood')).toBeNull();
    });

    test('returns null for empty input', () => {
        expect(matchDefeatDescription('')).toBeNull();
        expect(matchDefeatDescription(null)).toBeNull();
        expect(matchDefeatDescription(undefined)).toBeNull();
    });
});
