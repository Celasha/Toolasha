import { describe, expect, test } from 'vitest';
import { KERNEL_PIN, kernelUrl } from './kernel-pin.js';

describe('kernel pin', () => {
    test('names one exact commit and one exact file', () => {
        expect(KERNEL_PIN.repository).toBe('Celasha/Toolasha');
        expect(KERNEL_PIN.commit).toMatch(/^[0-9a-f]{40}$/);
        expect(KERNEL_PIN.commit).not.toMatch(/^0+$/);
        expect(KERNEL_PIN.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(KERNEL_PIN.sha256).not.toMatch(/^0+$/);
        expect(Number.isInteger(KERNEL_PIN.bytes) && KERNEL_PIN.bytes > 0).toBe(true);
    });

    test('is fetched from jsDelivr by commit, never by branch or tag', () => {
        expect(kernelUrl()).toBe(`https://cdn.jsdelivr.net/gh/Celasha/Toolasha@${KERNEL_PIN.commit}/metz-kernel.wasm`);
        expect(kernelUrl({ repository: 'A/B', commit: 'abc', file: 'k.wasm' })).toBe(
            'https://cdn.jsdelivr.net/gh/A/B@abc/k.wasm'
        );
    });
});
