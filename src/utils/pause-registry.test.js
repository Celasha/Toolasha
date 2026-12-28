import { describe, expect, test, vi } from 'vitest';

import { createPauseRegistry } from './pause-registry.js';

const createConnectionStateStub = () => {
    const handlers = {};

    return {
        handlers,
        connectionState: {
            on: vi.fn((event, handler) => {
                handlers[event] = handler;
            }),
            off: vi.fn((event, handler) => {
                if (handlers[event] === handler) delete handlers[event];
            }),
        },
    };
};

describe('pause registry', () => {
    test('pauses and resumes registered work on connection events', () => {
        const { handlers, connectionState } = createConnectionStateStub();
        const pauseFn = vi.fn();
        const resumeFn = vi.fn();
        const registry = createPauseRegistry({ connectionState });

        registry.register(' work ', pauseFn, resumeFn);
        handlers.disconnected();
        handlers.disconnected();
        expect(pauseFn).toHaveBeenCalledTimes(1);
        expect(resumeFn).not.toHaveBeenCalled();
        handlers.reconnected();
        handlers.reconnected();
        expect(resumeFn).toHaveBeenCalledTimes(1);

        registry.unregister('work');
        handlers.disconnected();
        expect(pauseFn).toHaveBeenCalledTimes(1);
        registry.cleanup();
        expect(handlers).toEqual({});
    });

    test('registers new work in paused state by invoking pause', () => {
        const { handlers, connectionState } = createConnectionStateStub();
        const pauseFn = vi.fn();
        const resumeFn = vi.fn();
        const registry = createPauseRegistry({ connectionState });

        handlers.disconnected();

        registry.register('late-work', pauseFn, resumeFn);

        expect(pauseFn).toHaveBeenCalledTimes(1);
        expect(resumeFn).not.toHaveBeenCalled();
    });
});
