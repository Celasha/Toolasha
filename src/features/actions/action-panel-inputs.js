import { attachInputListeners, findActionInput, performInitialUpdate } from '../../utils/action-panel-helper.js';

/**
 * Bind an action feature to the current native amount inputs.
 * @param {(panel: HTMLElement, value: string) => void} update
 * @returns {{scan: Function, clear: Function}} Independent mount and cleanup callbacks for this feature.
 */
export function trackActionPanelInputs(update) {
    const bindings = new Map();
    function scan() {
        for (const [panel, binding] of bindings) {
            if (panel.isConnected && panel.contains(binding.input)) continue;
            binding.dispose();
            bindings.delete(panel);
        }
        for (const panel of document.querySelectorAll('[class*="SkillActionDetail_skillActionDetail"]')) {
            if (bindings.has(panel)) continue;
            const input = findActionInput(panel);
            if (!input) continue;
            const refresh = (value) => {
                // A delayed click callback can outlive its original binding.
                if (bindings.get(panel)?.refresh === refresh) update(panel, value);
            };
            bindings.set(panel, { input, refresh, dispose: attachInputListeners(panel, input, refresh) });
            performInitialUpdate(input, refresh);
        }
    }

    function clear() {
        for (const binding of bindings.values()) binding.dispose();
        bindings.clear();
    }
    return { scan, clear };
}
