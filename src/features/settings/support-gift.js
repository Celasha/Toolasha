/**
 * Opens the game's Send a Gift window with Toolasha's character name filled in.
 *
 * Nothing is sent to the game server: the window is opened without a recipient (naming one makes
 * the game look it up straight away) and the name is only typed into the box. Pressing Next is
 * left to the player.
 */

import { getGameObject } from '../../utils/item-navigation.js';
import { setReactInputValue } from '../../utils/react-input.js';

// The character who receives gifts from players who want to support Toolasha
export const SUPPORT_CHARACTER_NAME = 'Celasha';

const NAME_INPUT_SELECTOR = '[class*="GiftModal_recipientInput"] input';
const INPUT_WAIT_STEP_MS = 100;
const INPUT_WAIT_ATTEMPTS = 20;

/**
 * @returns {boolean} True in the Steam client, where the game does not sell gifts
 */
export function isSteamClient() {
    const page = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    return Boolean(page.electronAPI?.isSteam);
}

/**
 * Open the gift window and fill in the name
 * @returns {boolean} False if the game's gift window can't be opened from here
 */
export function openSupportGift() {
    const game = getGameObject();
    if (!game?.handleOpenGift) return false;

    game.handleOpenGift('');
    fillNameWhenShown(INPUT_WAIT_ATTEMPTS);
    return true;
}

// The window is rendered after the call returns, so wait briefly for its input
function fillNameWhenShown(attemptsLeft) {
    const input = document.querySelector(NAME_INPUT_SELECTOR);
    if (input) {
        setReactInputValue(input, SUPPORT_CHARACTER_NAME);
    } else if (attemptsLeft > 0) {
        setTimeout(() => fillNameWhenShown(attemptsLeft - 1), INPUT_WAIT_STEP_MS);
    }
}
