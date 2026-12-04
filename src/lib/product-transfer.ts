import 'server-only';
import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { all, one, run, tx, type Db } from './db';
import { type Actor } from './auth';
import { addMovement, batchQty } from './stock';
import { parsePesos, toCsv } from './money';
import { isDay, nowIso } from './time';
import { csvFile } from './csv';
import { assertPermission } from './permissions';
// The first sixteen columns match the shop's supplied export exactly.
export const PRODUCT_HEADERS = ['Barcode', 'Product Name', 'Stock', 'Product Unit', 'Price', 'VAT',
    'Purchase Price', 'Upper Group', 'Product Group', 'Price 2', 'Stock Code', 'Detail',
    'Sales List Group', 'Sales List Number', 'Critical Stock', 'Country of Origin',
    'Expiration Date', 'Batch Number', 'Generic Name', 'Strength / Form', 'Prescription Required', 'Has Expiry', 'Active'];
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 10000;
export type ImportMode = 'catalog' | 'stock';
export type ProductRow = {
    row: number;
    cells: Record<string, string>;
};
export type ImportSummary = {
    created: number;
    updated: number;
    failed: number;
    errors: {
        row: number;
        name: string;
        message: string;
    }[];
};
export class TransferError extends Error {
}
const key = (s: string) => s.trim().toLowerCase();
const cleanId = (s: string) => s.trim().replace(/^["']/, '');
export async function readProducts(bytes: Buffer, name: string): Promise<ProductRow[]> {
    if (!bytes.length || bytes.length > MAX_FILE_BYTES)
        throw new TransferError('Choose a nonempty file up to 5 MB.');
    const workbook = new ExcelJS.Workbook();
    try {
        if (/\.xlsx$/i.test(name))
            await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
        else if (/\.csv$/i.test(name)) {
            const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
            await workbook.csv.read(Readable.from([text]), { map: (value) => value,
                parserOptions: { delimiter: text.split(/\r?\n/, 1)[0].includes(';') ? ';' : ',' } });
        }
        else
            throw new TransferError('Choose an .xlsx or .csv file.');
    }
    catch (e) {
        if (e instanceof TransferError)
            throw e;
        throw new TransferError('This file could not be read. Save it as a valid Excel workbook or UTF-8 CSV and try again.');
    }
    const sheets = workbook.worksheets.filter(s => s.actualRowCount > 0);
    if (sheets.length !== 1)
        throw new TransferError('Use a workbook containing exactly one nonempty worksheet.');
    const sheet = sheets[0];
    if (sheet.rowCount > MAX_ROWS + 1 || sheet.columnCount > 100)
        throw new TransferError('Use at most 10,000 rows and 100 columns.');
    const headers: string[] = [];
    sheet.getRow(1).eachCell((cell, n) => { headers[n] = key(cell.text.replace(/^\uFEFF/, '')); });
    const used = headers.filter(Boolean);
    if (new Set(used).size !== used.length)
        throw new TransferError('Column headers must be unique.');
    for (const h of ['Product Name', 'Price', 'Stock']) {
        if (!used.includes(key(h)))
            throw new TransferError(`Missing column: ${h}.`);
    }
    if (!used.includes('barcode') && !used.includes('stock code'))
        throw new TransferError('Include Barcode or Stock Code to match products.');
    const rows: ProductRow[] = [];
    sheet.eachRow((row, n) => {
        if (n === 1 || !row.hasValues)
            return;
        const cells: Record<string, string> = {};
        for (let c = 1; c < headers.length; c++) {
            if (!headers[c])
                continue;
            const cell = row.getCell(c);
            if (cell.type === ExcelJS.ValueType.Formula || cell.type === ExcelJS.ValueType.Error)
                throw new TransferError(`Row ${n}: replace formulas and Excel errors with plain values.`);
            cells[headers[c]] = cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : cell.text.trim();
        }
        if (Object.values(cells).some(Boolean))
            rows.push({ row: n, cells });
    });
    if (!rows.length)
        throw new TransferError('The file has no product rows.');
    return rows;
}
const whole = (s: string, label: string) => {
    if (!/^\d+$/.test(s) || !Number.isSafeInteger(Number(s)))
        throw new TransferError(`${label} must be a whole number, zero or more.`);
    return Number(s);
};
const flag = (s: string | undefined, fallback: number) => {
    if (!s)
        return fallback;
    if (/^(1|yes|true)$/i.test(s))
        return 1;
    if (/^(0|no|false)$/i.test(s))
        return 0;
    throw new TransferError('Use Yes or No for Prescription Required, Has Expiry and Active.');
};
type Existing = {
    id: number;
    barcode: string | null;
    sku: string | null;
    generic_name: string;
    strength_form: string;
    rx_required: number;
    has_expiry: number;
    active: number;
    import_details: string;
};
/** Every row is atomic, including metadata and ledger changes. Preview runs the same code and rolls back. */
export async function importProducts(db: Db, actor: Actor, rows: ProductRow[], mode: ImportMode, preview = false): Promise<ImportSummary> {
    if (!actor || !['owner', 'cashier'].includes(actor.role) || !(await one(db, 'SELECT id FROM users WHERE id=? AND active=1', actor.id)))
        throw new TransferError('Sign in with an active staff or owner account.');
    assertPermission(actor,'products_write');
    if(mode==='stock')assertPermission(actor,'inventory_count');
    if (!['catalog', 'stock'].includes(mode))
        throw new TransferError('Choose an import mode.');
    const result: ImportSummary = { created: 0, updated: 0, failed: 0, errors: [] };
    const seen = new Set<string>();
    const matched = new Set<string>();
    const productDetails = new Map<number, string>();
    return (await tx(db, async () => {
        (await db.exec('SAVEPOINT product_import'));
        try {
            for (const row of rows) {
                (await db.exec('SAVEPOINT product_row'));
                try {
                    const c = row.cells;
                    const get = (h: string) => c[key(h)] ?? '';
                    const name = get('Product Name');
                    if (!name)
                        throw new TransferError('Product Name is required.');
                    const barcode = cleanId(get('Barcode')) || null;
                    const sku = cleanId(get('Stock Code')) || null;
                    if (!barcode && !sku)
                        throw new TransferError('Barcode or Stock Code is required.');
                    if (barcode && /^[=+@\-]/.test(barcode) || sku && /^[=+@\-]/.test(sku))
                        throw new TransferError('Barcode and Stock Code cannot start with a formula character.');
                    const batchKey = mode === 'stock' ? get('Batch Number').toLowerCase() : '';
                    const identifiers = [barcode && `barcode:${barcode}:${batchKey}`, sku && `sku:${sku}:${batchKey}`].filter(Boolean) as string[];
                    if (identifiers.some(id => seen.has(id)))
                        throw new TransferError('Duplicate Barcode or Stock Code in this file.');
                    identifiers.forEach(id => seen.add(id));
                    const matches = (await all<Existing>(db, 'SELECT * FROM products WHERE (barcode IS NOT NULL AND barcode=?) OR (sku IS NOT NULL AND sku=?)', barcode, sku));
                    if (matches.length > 1)
                        throw new TransferError('Barcode and Stock Code match different products.');
                    const current = matches[0];
                    if (current && matched.has(`${current.id}:${batchKey}`))
                        throw new TransferError('Another row already matches this product and batch.');
                    const price = parsePesos(get('Price'));
                    if (price <= 0)
                        throw new TransferError('Price must be greater than zero.');
                    const stock = whole(get('Stock'), 'Stock');
                    const reorder = get('Critical Stock') ? whole(get('Critical Stock'), 'Critical Stock') : null;
                    const cost = get('Purchase Price') ? parsePesos(get('Purchase Price')) : null;
                    const hasExpiry = flag(get('Has Expiry'), current?.has_expiry ?? 1);
                    const expiry = get('Expiration Date');
                    const lot = get('Batch Number');
                    if (mode === 'stock') {
                        if (!lot && (stock > 0 || current && (await one(db, 'SELECT id FROM batches WHERE item_id=?', current.id))))
                            throw new TransferError('Batch Number is required for stock imports.');
                        if (hasExpiry && (lot || stock > 0) && !isDay(expiry))
                            throw new TransferError('Expiration Date is required as YYYY-MM-DD for expiry-tracked stock.');
                        if (!hasExpiry && expiry)
                            throw new TransferError('Leave Expiration Date blank when Has Expiry is No.');
                    }
                    const metadata = { ...JSON.parse(current?.import_details ?? '{}') };
                    for (const header of PRODUCT_HEADERS.slice(5, 16))
                        if (key(header) in c)
                            metadata[header] = get(header);
                    const fields = [name, get('Product Unit'), price, reorder, barcode ?? current?.barcode ?? null, sku ?? current?.sku ?? null,
                        c['generic name'] ?? current?.generic_name ?? '', c['strength / form'] ?? current?.strength_form ?? '',
                        flag(get('Prescription Required'), current?.rx_required ?? 0), hasExpiry,
                        flag(get('Active'), current?.active ?? 1), JSON.stringify(metadata), nowIso(), actor.id];
                    const signature = JSON.stringify(fields.slice(0, 11));
                    if (current && productDetails.has(current.id) && productDetails.get(current.id) !== signature)
                        throw new TransferError('Rows for different batches of the same product must have the same product details.');
                    let id: number;
                    if (current) {
                        id = current.id;
                        // Changing expiry policy with existing batches would make the catalog contradict the ledger.
                        if (hasExpiry !== current.has_expiry && (await one(db, 'SELECT id FROM batches WHERE item_id=?', id)))
                            throw new TransferError('Cannot change Has Expiry for an item with batches.');
                        (await run(db, `UPDATE products SET brand_name=?, unit=?, price_centavos=?, reorder_level=?, barcode=?, sku=?, generic_name=?,
              strength_form=?, rx_required=?, has_expiry=?, active=?, import_details=?, updated_at=?, updated_by=?, version=version+1 WHERE id=?`, ...fields, id));
                    }
                    else {
                        id = (await run(db, `INSERT INTO products(brand_name,unit,price_centavos,reorder_level,barcode,sku,generic_name,strength_form,
              rx_required,has_expiry,active,import_details,updated_at,updated_by) VALUES (${fields.map(() => '?').join(',')})`, ...fields)).id;
                    }
                    if ('product group' in c) {
                        let categoryId: number | null = null;
                        if (get('Product Group')) {
                            categoryId = (await run(db, 'INSERT INTO categories(name) VALUES (?) ON CONFLICT(name) DO UPDATE SET name=excluded.name', get('Product Group'))).id;
                        }
                        await run(db, 'UPDATE products SET category_id=? WHERE id=?', categoryId, id);
                    }
                    if (mode === 'stock' && lot) {
                        const existingBatch = (await one<{
                            id: number;
                            expiry_date: string | null;
                        }>(db, 'SELECT id, expiry_date FROM batches WHERE item_id=? AND lower(lot_no)=lower(?)', id, lot));
                        if (existingBatch && existingBatch.expiry_date !== (expiry || null))
                            throw new TransferError('This batch already has a different expiration date.');
                        let batch = existingBatch?.id;
                        if (!batch) {
                            const receipt = (await run(db, 'INSERT INTO stock_receipt(received_at,received_by,note) VALUES (?,?,?)', nowIso(), actor.id, 'Product import')).id;
                            batch = (await run(db, 'INSERT INTO batches(item_id,lot_no,expiry_date,receipt_id,unit_cost_centavos) VALUES (?,?,?,?,?)', id, lot, expiry || null, receipt, cost)).id;
                        }
                        const diff = stock - (await batchQty(db, batch));
                        if (diff)
                            (await addMovement(db, { batchId: batch, type: 'adjust', qty: diff, userId: actor.id, reason: 'Product import: set batch stock to spreadsheet quantity' }));
                    }
                    matched.add(`${id}:${batchKey}`);
                    productDetails.set(id, signature);
                    result[current ? 'updated' : 'created']++;
                    (await db.exec('RELEASE product_row'));
                }
                catch (e) {
                    (await db.exec('ROLLBACK TO product_row; RELEASE product_row'));
                    if (!(e instanceof TransferError) && !(e instanceof Error && (e.name === 'MoneyError' || (e as Error & {code?:string}).code === '23505')))
                        throw e;
                    result.failed++;
                    result.errors.push({ row: row.row, name: row.cells['product name'] ?? '', message: (e as Error).message });
                }
            }
            if (preview)
                (await db.exec('ROLLBACK TO product_import'));
            (await db.exec('RELEASE product_import'));
            return result;
        }
        catch (e) {
            (await db.exec('ROLLBACK TO product_import; RELEASE product_import'));
            throw e;
        }
    }));
}
export async function inventoryFingerprint(db: Db, bytes: Buffer, mode: ImportMode) {
    return createHash('sha256').update(bytes).update(mode).update(JSON.stringify((await all(db, 'SELECT * FROM products ORDER BY id'))))
        .update(JSON.stringify((await all(db, 'SELECT * FROM batches ORDER BY id'))))
        .update(JSON.stringify((await all(db, 'SELECT batch_id, SUM(qty) AS qty FROM stock_movement GROUP BY batch_id ORDER BY batch_id')))).digest('hex');
}
export async function exportProducts(db: Db, format: 'xlsx' | 'csv', withCost = true): Promise<Buffer> {
    const items = (await all<Existing & {
        brand_name: string;
        unit: string;
        price_centavos: number;
        reorder_level: number | null;
    }>(db, 'SELECT * FROM products ORDER BY id'));
    const rows: (string | number | null)[][] = [];
    for (const item of items) {
        const batches = (await all<{
            id: number;
            lot_no: string;
            expiry_date: string | null;
            unit_cost_centavos: number | null;
        }>(db, 'SELECT * FROM batches WHERE item_id=? ORDER BY id', item.id));
        const details = JSON.parse(item.import_details);
        for (const batch of batches.length ? batches : [null]) {
            const record: Record<string, string | number | null> = { ...details, Barcode: item.barcode, 'Stock Code': item.sku,
                'Product Name': item.brand_name, 'Product Unit': item.unit, Price: toCsv(item.price_centavos),
                Stock: batch ? (await batchQty(db, batch.id)) : 0, 'Critical Stock': item.reorder_level,
                'Expiration Date': batch?.expiry_date ?? '', 'Batch Number': batch?.lot_no ?? '',
                'Generic Name': item.generic_name, 'Strength / Form': item.strength_form,
                'Prescription Required': item.rx_required ? 'Yes' : 'No', 'Has Expiry': item.has_expiry ? 'Yes' : 'No', Active: item.active ? 'Yes' : 'No' };
            if (batch?.unit_cost_centavos != null)
                record['Purchase Price'] = toCsv(batch.unit_cost_centavos);
            // Cost also hides in imported details, so drop the column itself.
            if (!withCost)
                delete record['Purchase Price'];
            rows.push(PRODUCT_HEADERS.map(h => record[h] ?? ''));
        }
    }
    // Prefix potential spreadsheet formulas in CSV. XLSX strings remain literal strings.
    const safe = (v: string | number | null) => typeof v === 'string' && /^\s*[=+@\-]/.test(v) ? `'${v}` : v;
    if (format === 'csv')
        return Buffer.from(csvFile(PRODUCT_HEADERS, rows.map(row => row.map(safe))), 'utf8');
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Products');
    sheet.addRow(PRODUCT_HEADERS);
    rows.forEach(row => sheet.addRow(row));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.columns.forEach(col => { col.width = 22; });
    return Buffer.from(await workbook.xlsx.writeBuffer());
}
