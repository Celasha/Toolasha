// Debug script to check action drop table structure
// Run this in browser console when on milkywayidle.com

(function () {
    const gameData = localStorageUtil.getInitClientData();

    const action = Object.values(gameData.actionDetailMap).find(
        (entry) => entry.type === '/action_types/foraging' && entry.dropTable?.length > 0
    );

    if (action) {
        console.log('=== Action Drop Table Debug ===');
        console.log('Action:', action.name);
        console.log('Drop Table:', action.dropTable);
        console.log('\nFirst Drop Entry:');
        console.log(JSON.stringify(action.dropTable[0], null, 2));
        console.log('\nAll Fields in First Drop:');
        console.log(Object.keys(action.dropTable[0]));
    }
})();
