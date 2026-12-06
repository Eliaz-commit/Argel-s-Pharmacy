import { describe, expect, it } from 'vitest';
import { safeNext } from '@/lib/form';
describe('safeNext', () => {
    it('keeps same-site paths and refuses other sites', () => {
        expect(safeNext('/items?q=a')).toBe('/items?q=a');
        for (const bad of ['//evil.com', '/\\evil.com', 'https://evil.com', '', 'items'])
            expect(safeNext(bad)).toBe('/');
    });
});
