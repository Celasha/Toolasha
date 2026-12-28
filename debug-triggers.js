/**
 * Debug script to extract trigger data from profile
 *
 * Usage:
 * 1. Open someone's profile in game
 * 2. Paste this into browser console
 * 3. Copy the output
 */

(function () {
    console.log('=== Trigger Data Extractor ===');

    function printProfile(profile) {
        const triggerData = {
            abilities: profile?.equippedAbilities,
            abilityTriggers: profile?.abilityCombatTriggersMap,
            consumableTriggers: profile?.consumableCombatTriggersMap,
        };
        console.log('Player Name:', profile?.sharableCharacter?.name);
        console.log('\n--- Equipped Abilities ---');
        console.log(JSON.stringify(triggerData.abilities, null, 2));
        console.log('\n--- Ability Combat Triggers Map ---');
        console.log(JSON.stringify(triggerData.abilityTriggers, null, 2));
        console.log('\n--- Consumable Combat Triggers Map ---');
        console.log(JSON.stringify(triggerData.consumableTriggers, null, 2));
        console.log('\n--- Full Trigger Data (Copy This) ---');
        console.log(JSON.stringify(triggerData, null, 2));
    }

    const core = window.Toolasha?.Core;
    const getCurrentProfile = core?.profileManager?.getCurrentProfile;
    if (getCurrentProfile) {
        const profile = getCurrentProfile()?.profile;
        if (profile) {
            console.log('\n--- Profile Data Found ---');
            printProfile(profile);
        } else {
            console.error('No profile data found. Make sure you have a profile open.');
        }
        return;
    }

    console.error('Toolasha not loaded or profile manager not available.');
    console.log('Trying direct WebSocket hook approach...');
    const hook = core?.webSocketHook;
    if (!hook) {
        console.error('WebSocket hook not available either. Is Toolasha loaded?');
        return;
    }

    console.log('Listening for next profile_shared message...');
    console.log('(Open a profile now)');
    function onProfile(data) {
        hook.off?.('profile_shared', onProfile);
        console.log('\n--- Profile Shared Data Received ---');
        printProfile(data.profile);
    }
    hook.on('profile_shared', onProfile);
})();
