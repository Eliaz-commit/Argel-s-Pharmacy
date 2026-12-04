import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { setupDb, makeOwner, makeUser, actor, count, makeItem, receive, batchId } from '../helpers';
import { exportProducts, importProducts, readProducts, inventoryFingerprint, type ProductRow } from '@/lib/product-transfer';
import { one } from '@/lib/db';
import { batchQty } from '@/lib/stock';
const t = setupDb();
const row = (cells: Record<string, string> = {}, n = 2): ProductRow => ({ row: n, cells: {
        barcode: '000123', 'product name': 'Test item', price: '12.50', stock: '5', 'product unit': 'Piece', ...cells,
    } });
describe('product transfers', () => {
    it('allows staff imports, previews without writes, and updates by barcode without duplicating stock', async () => {
        const staff = (await actor(t.db, (await makeUser(t.db))));
        const rows = [row()];
        expect((await importProducts(t.db, staff, rows, 'catalog', true)).created).toBe(1);
        expect((await count(t.db, 'SELECT COUNT(*) FROM products'))).toBe(0);
        expect((await importProducts(t.db, staff, rows, 'catalog')).created).toBe(1);
        expect((await importProducts(t.db, staff, [row({ price: '15' })], 'catalog')).updated).toBe(1);
        expect((await count(t.db, 'SELECT COUNT(*) FROM products'))).toBe(1);
        expect((await count(t.db, 'SELECT COUNT(*) FROM stock_movement'))).toBe(0);
        expect((await one<{
            barcode: string;
        }>(t.db, 'SELECT barcode FROM products'))?.barcode).toBe('000123');
    });
    it('reports missing/invalid cells, duplicate identifiers and conflicting SKU matches', async () => {
        const staff = (await actor(t.db, (await makeOwner(t.db))));
        const rows = [row(), row({}, 3), row({ barcode: '2', price: '0' }, 4), row({ barcode: '3', 'product name': '' }, 5),
            row({ barcode: '4', stock: '1.5' }, 6), row({ barcode: '5', stock: '' }, 7)];
        const result = (await importProducts(t.db, staff, rows, 'catalog'));
        expect(result).toMatchObject({ created: 1, updated: 0, failed: 5 });
        expect(result.errors.map(e => e.row)).toEqual([3, 4, 5, 6, 7]);
        (await importProducts(t.db, staff, [row({ barcode: 'other', 'stock code': 'SKU' })], 'catalog'));
        expect((await importProducts(t.db, staff, [row({ 'stock code': 'SKU' })], 'catalog')).failed).toBe(1);
    });
    it('requires expiry and lot, rolls back failed product edits, and records stock deltas', async () => {
        const staff = (await actor(t.db, (await makeOwner(t.db))));
        expect((await importProducts(t.db, staff, [row()], 'stock')).failed).toBe(1);
        expect((await count(t.db, 'SELECT COUNT(*) FROM products'))).toBe(0);
        const r = row({ 'batch number': 'A', 'expiration date': '2099-01-01' });
        expect((await importProducts(t.db, staff, [r], 'stock')).created).toBe(1);
        const id = (await count(t.db, 'SELECT id FROM products'));
        const batch = (await batchId(t.db, id, 'A'));
        (await importProducts(t.db, staff, [r], 'stock'));
        expect((await batchQty(t.db, batch))).toBe(5);
        expect((await count(t.db, 'SELECT COUNT(*) FROM stock_movement'))).toBe(1);
        (await importProducts(t.db, staff, [row({ ...r.cells, stock: '2' })], 'stock'));
        expect((await batchQty(t.db, batch))).toBe(2);
        expect((await importProducts(t.db, staff, [row({ ...r.cells, price: '99', 'expiration date': '2098-01-01' })], 'stock')).failed).toBe(1);
        expect((await count(t.db, 'SELECT price_centavos FROM products'))).toBe(1250);
    });
    it.each(['xlsx', 'csv'] as const)('round trips %s including multiple batches and literal barcodes', async (format) => {
        const staff = (await actor(t.db, (await makeOwner(t.db))));
        const id = (await makeItem(t.db, { barcode: '0000123', brand_name: 'Item, "quoted"' }));
        (await receive(t.db, id, { qty: 7, lot: 'A' }));
        (await receive(t.db, id, { qty: 3, lot: 'B' }));
        const bytes = await exportProducts(t.db, format);
        const rows = await readProducts(bytes, `products.${format}`);
        expect(rows).toHaveLength(2);
        expect(rows[0].cells.barcode).toBe('0000123');
        const result = (await importProducts(t.db, staff, rows, 'stock'));
        expect(result.failed).toBe(0);
        expect((await batchQty(t.db, (await batchId(t.db, id, 'A'))))).toBe(7);
        expect((await batchQty(t.db, (await batchId(t.db, id, 'B'))))).toBe(3);
    });
    it('reads supplied headers and strips the legacy leading barcode quote', async () => {
        const rows = await readProducts(Buffer.from('\uFEFFBarcode,Product Name,Stock,Product Unit,Price\r\n"""00001",Example,2,Piece,12.50\r\n'), 'products.csv');
        const staff = (await actor(t.db, (await makeOwner(t.db))));
        expect((await importProducts(t.db, staff, rows, 'catalog')).created).toBe(1);
        expect((await one<{
            barcode: string;
        }>(t.db, 'SELECT barcode FROM products'))?.barcode).toBe('00001');
    });
    it('rejects missing columns, malformed files and formulas', async () => {
        await expect(readProducts(Buffer.from('Name,Price\nA,2'), 'test.csv')).rejects.toThrow('Product Name');
        await expect(readProducts(Buffer.from('invalid'), 'test.xlsx')).rejects.toThrow('could not be read');
        const w = new ExcelJS.Workbook();
        const s = w.addWorksheet('Products');
        s.addRow(['Barcode', 'Product Name', 'Price', 'Stock']);
        s.addRow(['A', 'Item', { formula: '1+1' }, 1]);
        await expect(readProducts(Buffer.from(await w.xlsx.writeBuffer()), 'test.xlsx')).rejects.toThrow('formulas');
    });
    it('fingerprints inventory changes and prevents unauthenticated domain calls', async () => {
        const bytes = Buffer.from('file');
        const before = (await inventoryFingerprint(t.db, bytes, 'catalog'));
        (await makeItem(t.db));
        expect((await inventoryFingerprint(t.db, bytes, 'catalog'))).not.toBe(before);
        (await expect((async () => (await importProducts(t.db, { id: 999, name: 'Missing', role: 'cashier' }, [row()], 'catalog')))()).rejects.toThrow('active'));
    });
});
