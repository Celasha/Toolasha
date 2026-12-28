import CombatEvent from './combat-event.js';

class DamageOverTimeEvent extends CombatEvent {
    static type = 'damageOverTime';

    constructor(time, sourceRef, target, damage, totalTicks, currentTick) {
        super(DamageOverTimeEvent.type, time);

        // Calling it 'source' would wrongly clear Damage Over Time when the source dies
        this.sourceRef = sourceRef;
        this.target = target;
        this.damage = damage;
        this.totalTicks = totalTicks;
        this.currentTick = currentTick;
    }
}

export default DamageOverTimeEvent;
