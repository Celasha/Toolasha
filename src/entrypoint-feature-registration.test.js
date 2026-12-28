import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

function makeLibraries() {
    // Registered feature modules only run after a character arrives.
    const stubLibrary = (services) => new Proxy(services, { get: (target, key) => target[key] ?? {} });
    const noop = () => {};
    return {
        Core: {
            featureRegistry: { replaceFeatures: vi.fn(), setupCharacterSwitchHandler: noop },
            config: { initialize: noop, getSetting: vi.fn() },
            dataManager: { initialize: noop, on: noop },
            loadoutState: { startCapture: noop, hydratePersistence: noop },
            storage: { initialize: noop },
            webSocketHook: { install: vi.fn(), captureClientDataFromLocalStorage: noop },
            domObserver: { start: noop },
            marketAPI: { startAutoRefresh: noop },
            marketValuesAPI: { fetch: async () => {}, startAutoRefresh: noop },
        },
        Utils: { dom: { setupScrollTooltipDismissal: noop } },
        Market: stubLibrary({ networkAlert: { initialize: noop } }),
        Actions: stubLibrary({ initActionPanelObserver: noop }),
        Combat: stubLibrary({ startMetzLoadoutPublisher: noop, combatSimIntegrationMetz: { initialize: vi.fn() } }),
        UI: stubLibrary({ characterSelectRenderer: { startWatching: noop }, startAccountPreferencesSync: noop }),
        Sim: {},
    };
}

test('Expected Value Calculator follows both consumers while analytics follows its own setting (OA-RUNTIME-2)', async () => {
    const Toolasha = makeLibraries();
    const { config, featureRegistry } = Toolasha.Core;
    const settings = {};
    config.getSetting.mockImplementation((key) => settings[key]);
    vi.stubGlobal('window', {
        Toolasha,
        location: { href: 'https://www.milkywayidle.com/game' },
        addEventListener() {},
    });
    await import('./entrypoint.js');

    const [features] = featureRegistry.replaceFeatures.mock.calls[0];
    const calculator = features.find((feature) => feature.key === 'expectedValueCalculator');
    const analytics = features.find((feature) => feature.key === 'openableAnalytics');
    // Settings can change between characters without another registration.
    for (const tooltip of [false, true]) {
        for (const enabled of [false, true]) {
            settings.itemTooltip_expectedValue = tooltip;
            settings.openableAnalytics = enabled;
            expect(calculator.customCheck()).toBe(tooltip || enabled);
            expect(analytics.customCheck()).toBe(enabled);
        }
    }
});

test('Metz starts the simulator integration without game hooks or registration', async () => {
    const Toolasha = makeLibraries();
    vi.stubGlobal('window', { Toolasha, location: { href: 'https://metzlii.github.io/metz-combat-simulator/' } });
    await import('./entrypoint.js');
    expect(Toolasha.Combat.combatSimIntegrationMetz.initialize).toHaveBeenCalledOnce();
    expect(Toolasha.Core.webSocketHook.install).not.toHaveBeenCalled();
    expect(Toolasha.Core.featureRegistry.replaceFeatures).not.toHaveBeenCalled();
});
