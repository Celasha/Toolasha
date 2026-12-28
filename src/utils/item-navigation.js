/**
 * Item Navigation Utilities
 * Handles Alt+click navigation to crafting/gathering actions or item dictionary
 */

import dataManager from '../core/data-manager.js';

/**
 * Get game object via React fiber tree traversal
 * @returns {Object|null} Game component instance
 */
export function getGameObject() {
    const rootEl = document.getElementById('root');
    const rootFiber = rootEl?._reactRootContainer?.current || rootEl?._reactRootContainer?._internalRoot?.current;
    if (!rootFiber) return null;

    function find(fiber) {
        if (!fiber) return null;
        if (fiber.stateNode?.handleGoToMarketplace) return fiber.stateNode;
        return find(fiber.child) || find(fiber.sibling);
    }

    return find(rootFiber);
}

/**
 * Find which action produces a given item
 * Prioritizes production actions over gathering actions
 * @param {string} itemHrid - Item HRID to search for
 * @returns {Object|null} { actionHrid, type: 'production'|'gathering' } or null
 */
export function findActionForItem(itemHrid) {
    const gameData = dataManager.getInitClientData();
    if (!gameData?.actionDetailMap) {
        return null;
    }

    const itemSlug = itemHrid.split('/').pop();

    const actions = Object.entries(gameData.actionDetailMap);
    for (const [field, type] of [
        ['outputItems', 'production'],
        ['dropTable', 'gathering'],
    ]) {
        let first = null;
        for (const [actionHrid, action] of actions) {
            if (!action[field]?.some((item) => item.itemHrid === itemHrid)) continue;
            if (actionHrid.split('/').pop() === itemSlug) return { actionHrid, type };
            first ??= actionHrid;
        }
        if (first !== null) return { actionHrid: first, type };
    }

    return null;
}

/**
 * Navigate to the action page for an item, or item dictionary if no action found
 * @param {string} itemHrid - Item HRID to navigate to
 * @returns {boolean} True if navigation was attempted, false if game API unavailable
 */
export function navigateToItem(itemHrid) {
    const game = getGameObject();
    if (!game) {
        return false;
    }

    // Try to find action that produces this item
    const actionInfo = findActionForItem(itemHrid);

    if (actionInfo && game.handleGoToAction) {
        // Navigate to the action page
        game.handleGoToAction(actionInfo.actionHrid);
        return true;
    } else if (game.handleOpenItemDictionary) {
        // Validate HRID exists before passing to game (invalid HRIDs crash renderDescription)
        const itemDetails = dataManager.getItemDetails(itemHrid);
        if (!itemDetails) {
            return false;
        }
        game.handleOpenItemDictionary(itemHrid);
        return true;
    }

    return false;
}

/**
 * The return tabs and task rows need a component with action navigation.
 * Marketplace navigation can be exposed by a different node.
 * @returns {Object|null}
 */
export function findActionNavigator() {
    const root = document.getElementById('root');
    const rootFiber = root?._reactRootContainer?.current || root?._reactRootContainer?._internalRoot?.current;
    if (!rootFiber) return null;

    const stack = [rootFiber];
    while (stack.length > 0) {
        const fiber = stack.pop();
        if (typeof fiber?.stateNode?.handleGoToAction === 'function') return fiber.stateNode;
        if (fiber?.sibling) stack.push(fiber.sibling);
        if (fiber?.child) stack.push(fiber.child);
    }
    return null;
}
