import { afterEach, describe, expect, it } from 'vitest';
import { setupDb, makeOwner, actor } from '../helpers';
import { cashAnalytics, createCashEntry } from '@/lib/business';
import { run } from '@/lib/db';
import { setNow } from '@/lib/time';
const t = setupDb();
afterEach(() => setNow(null));
const entry = (at: string, kind: string, category: string, centavos: number, user: number) =>
    run(t.db, 'INSERT INTO cash_entries(at,kind,category,amount_centavos,note,user_id) VALUES(?,?,?,?,?,?)', at, kind, category, centavos, 'test', user);
describe('income and expense analytics', () => {
    it('totals by kind, category and Philippine day', async () => {
        setNow('2026-12-04T04:00:00Z');
        const owner = await actor(t.db, await makeOwner(t.db));
        await entry('2026-12-02T15:59:00Z', 'expense', 'Rent', 500000, owner.id); // 23:59 on Dec 2 in Manila
        await entry('2026-12-02T16:00:00Z', 'expense', 'Rent', 100000, owner.id); // 00:00 on Dec 3 in Manila
        await entry('2026-12-03T02:00:00Z', 'income', 'Services', 250000, owner.id);
        await entry('2026-11-30T02:00:00Z', 'income', 'Services', 999, owner.id); // outside the range
        const r = await cashAnalytics(t.db, owner, '2026-12-02', '2026-12-04');
        expect(r.totals).toEqual({ income: 250000, expense: 600000 });
        expect(r.net).toBe(-350000);
        expect(r.categories[0]).toMatchObject({ kind: 'expense', category: 'Rent', amount: 600000, count: 2 });
        expect(r.days).toEqual([
            { day: '2026-12-02', income: 0, expense: 500000 },
            { day: '2026-12-03', income: 250000, expense: 100000 },
            { day: '2026-12-04', income: 0, expense: 0 },
        ]);
    });
    it('rejects bad ranges and categories', async () => {
        setNow('2026-12-04T04:00:00Z');
        const owner = await actor(t.db, await makeOwner(t.db));
        await expect(cashAnalytics(t.db, owner, '2026-12-05', '2026-12-05')).rejects.toThrow('valid date range');
        await expect(cashAnalytics(t.db, owner, '2025-01-01', '2026-12-04')).rejects.toThrow('at most');
        await expect(createCashEntry(t.db, owner, 'expense', '10', 'x', 'Holiday')).rejects.toThrow('category');
        await createCashEntry(t.db, owner, 'expense', '10', 'x', 'Utilities');
    });
});
