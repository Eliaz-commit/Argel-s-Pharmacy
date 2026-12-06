'use server';
import { revalidatePath } from 'next/cache';
import { requirePermission } from '../session';
import { getDb, tx } from '../db';
import { importProducts, inventoryFingerprint, MAX_FILE_BYTES, readProducts, TransferError, type ImportSummary } from '../product-transfer';
export type TransferState = {
    error?: string;
    summary?: ImportSummary;
    fingerprint?: string;
    saved?: boolean;
};
export async function importProductAction(_: TransferState, form: FormData): Promise<TransferState> {
    const actor = await requirePermission('products_write');
    if(form.get('mode')==='stock')await requirePermission('inventory_count');
    try {
        const file = form.get('file');
        if (!(file instanceof File) || file.size > MAX_FILE_BYTES)
            throw new TransferError('Choose an Excel or CSV file up to 5 MB.');
        const mode = form.get('mode');
        if (mode !== 'catalog' && mode !== 'stock')
            throw new TransferError('Choose an import mode.');
        const bytes = Buffer.from(await file.arrayBuffer());
        const rows = await readProducts(bytes, file.name);
        const db = getDb();
        const save = form.get('intent') === 'save';
        const {fingerprint, summary} = await tx(db, async () => {
            const fingerprint = await inventoryFingerprint(db, bytes, mode);
            if (save && form.get('fingerprint') !== fingerprint)
                throw new TransferError('The file, mode or inventory changed. Preview again before importing.');
            return {fingerprint, summary: await importProducts(db, actor, rows, mode, !save)};
        });
        if (save)
            revalidatePath('/', 'layout');
        return { summary, fingerprint: save ? undefined : fingerprint, saved: save };
    }
    catch (e) {
        if (e instanceof TransferError)
            return { error: e.message };
        console.error('Product import failed', e);
        return { error: 'The import could not finish. Please try again or ask the owner.' };
    }
}
