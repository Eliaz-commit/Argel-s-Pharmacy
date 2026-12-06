import { describe, expect, it, vi } from 'vitest';
import { setupDb, makeOwner, makeUser, actor, count, makeItem, receive } from '../helpers';
import { run } from '@/lib/db';
import type { Actor } from '@/lib/auth';
import { importProductAction } from '@/lib/actions/product-transfer';
import { GET } from '@/app/api/products/export/route';
import { NextRequest } from 'next/server';
const session = vi.hoisted(() => ({ user: null as Actor | null }));
vi.mock('@/lib/session', () => ({
    getCurrentUser: async () => session.user,
    requirePermission: async (permission:string) => {
        if(!session.user)throw new Error('Sign in');
        if(session.user.role!=='owner'&&!session.user.permissions?.[permission as keyof NonNullable<Actor['permissions']>])throw new Error('Not allowed');
        return session.user;
    },
    requireUser: async () => {
        if (!session.user)
            throw new Error('Sign in');
        return session.user;
    },
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const t = setupDb();
const form = (intent = 'preview', fingerprint = '') => {
    const f = new FormData();
    f.set('file', new File(['Barcode,Product Name,Stock,Price\n001,Example,0,5'], 'products.csv'));
    f.set('mode', 'catalog');
    f.set('intent', intent);
    f.set('fingerprint', fingerprint);
    return f;
};
describe('product transfer endpoints', () => {
    it('requires sign-in for imports and exports', async () => {
        session.user = null;
        await expect(importProductAction({}, form())).rejects.toThrow('Sign in');
        expect((await GET(new NextRequest('http://localhost/api/products/export?format=csv'))).status).toBe(401);
    });
    it.each(['owner', 'cashier'])('allows %s to preview, save and download both formats', async (role) => {
        session.user = (await actor(t.db, role === 'owner' ? (await makeOwner(t.db)) : (await makeUser(t.db))));
        const preview = await importProductAction({}, form());
        expect(preview.summary?.created).toBe(1);
        expect((await count(t.db, 'SELECT COUNT(*) FROM products'))).toBe(0);
        const saved = await importProductAction({}, form('save', preview.fingerprint));
        expect(saved.saved).toBe(true);
        expect((await count(t.db, 'SELECT COUNT(*) FROM products'))).toBe(1);
        for (const format of ['csv', 'xlsx']) {
            const response = await GET(new NextRequest(`http://localhost/api/products/export?format=${format}`));
            expect(response.status).toBe(200);
            expect(response.headers.get('content-disposition')).toContain(`.${format}`);
            expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
        }
    });
    it('limits export to products_write and hides cost without purchase_full', async () => {
        await makeOwner(t.db);
        const id = await makeUser(t.db);
        await receive(t.db, await makeItem(t.db), { cost: 1234 });
        const download = async () => (await GET(new NextRequest('http://localhost/api/products/export?format=csv')));
        session.user = await actor(t.db, id);
        const text = await (await download()).text();
        expect(text).toContain('Purchase Price'); // header stays so files still import
        expect(text).not.toContain('12.34');
        await run(t.db, 'UPDATE users SET permissions=? WHERE id=?', JSON.stringify({ products_write: true, purchase_full: true }), id);
        session.user = await actor(t.db, id);
        expect(await (await download()).text()).toContain('12.34');
        await run(t.db, 'UPDATE users SET permissions=? WHERE id=?', '{}', id);
        session.user = await actor(t.db, id);
        expect((await download()).status).toBe(403);
    });
    it('rejects save without a matching preview and after inventory changes', async () => {
        session.user = (await actor(t.db, (await makeOwner(t.db))));
        expect((await importProductAction({}, form('save'))).error).toContain('Preview again');
        const preview = await importProductAction({}, form());
        await importProductAction({}, form('save', preview.fingerprint));
        expect((await importProductAction({}, form('save', preview.fingerprint))).error).toContain('Preview again');
    });
});
