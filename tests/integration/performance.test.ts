import { expect, it } from 'vitest';
import { run, tx } from '@/lib/db';
import { lookupItems } from '@/lib/items';
import { makeOwner, setupDb } from '../helpers';
const t = setupDb();
it('searches 5,000 PostgreSQL products quickly', async () => {
    const owner = await makeOwner(t.db);
    await tx(t.db, async () => {
        await t.db.exec(`INSERT INTO products(brand_name,generic_name,strength_form,barcode,price_centavos,updated_at)
      SELECT 'Brand'||lpad(n::text,4,'0'),'Generic'||(n%400),'500 mg tablet','480'||lpad(n::text,7,'0'),100+n,now() FROM generate_series(0,4999) n`);
        const receipt = (await run(t.db, 'INSERT INTO stock_receipt(received_at,received_by) VALUES (now(),?)', owner)).id;
        await run(t.db, `INSERT INTO batches(item_id,lot_no,expiry_date,receipt_id) SELECT id,'L1','2030-01-01',? FROM products`, receipt);
        await run(t.db, `INSERT INTO stock_movement(batch_id,type,qty,at,user_id,receipt_id) SELECT id,'receive',50,now(),?,? FROM batches`, owner, receipt);
    });
    for (const q of ['Generic12', 'brand4', '4800004321', 'tablet']) {
        const start = performance.now();
        const rows = await lookupItems(t.db, q);
        expect(rows.length).toBeGreaterThan(0);
        expect(performance.now() - start).toBeLessThan(1000);
    }
});
