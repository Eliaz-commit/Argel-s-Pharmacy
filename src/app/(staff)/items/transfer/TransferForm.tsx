'use client';
import { useActionState, useRef, useState } from 'react';
import { importProductAction, type TransferState } from '@/lib/actions/product-transfer';
import { Button } from '@/components/Button';
export function TransferForm({canImportStock=true}:{canImportStock?:boolean}) {
    const [state, action, pending] = useActionState(importProductAction, {} as TransferState);
    const [changed, setChanged] = useState(false);
    const [mode, setMode] = useState('catalog');
    const fileRef = useRef<HTMLInputElement>(null);
    const file = useRef<File | null>(null);
    // React resets uncontrolled file fields after actions. Retain the selected file for confirmation.
    const submit = (form: FormData) => {
        const selected = fileRef.current?.files?.[0];
        if (selected)
            file.current = selected;
        if (file.current)
            form.set('file', file.current);
        setChanged(false);
        action(form);
    };
    const summary = state.summary;
    return <section className="rounded-xl border border-line bg-white p-5">
    <h2 className="mb-3 text-xl font-bold">Import products</h2>
    <p className="mb-3">Required columns: Product Name, Price, Stock, and Barcode or Stock Code. Price must be positive; Stock must be a whole number, zero or more. Existing barcodes or stock codes update products.</p>
    <p className="mb-4">Your original spreadsheet headers are supported. Barcode leading zeros are preserved. Extra category, tax and sales-list fields are retained for export. This POS uses peso prices; VAT and Price 2 do not change checkout calculations.</p>
    <form action={submit} onChange={() => setChanged(true)} className="grid gap-4">
      <label className="grid gap-2 font-bold">Excel or CSV file (up to 5 MB, 10,000 rows)
        <input ref={fileRef} type="file" name="file" accept=".xlsx,.csv" disabled={pending} onChange={() => { file.current = fileRef.current?.files?.[0] ?? null; }}/>
      </label>
      <label className="grid gap-2 font-bold">What to import
        <select name="mode" className="min-h-12 rounded-lg border p-2" disabled={pending} value={mode} onChange={e => setMode(e.target.value)}>
          <option value="catalog">Product details only — leave stock unchanged</option>
          <option value="stock" disabled={!canImportStock}>Product details and stock by batch (requires Inventory count)</option>
        </select>
      </label>
      <p>For stock imports, include Batch Number and Expiration Date (YYYY-MM-DD). Use Has Expiry = No only for products that do not expire. Stock replaces the quantity of that batch; other batches stay unchanged. Repeating an import does not add the stock again. Export a fresh file before updating stock.</p>
      <div className="flex flex-wrap gap-3">
        <Button name="intent" value="preview" disabled={pending} pendingText="Checking…">Preview import</Button>
        {state.fingerprint && !changed && !state.saved && summary && summary.created + summary.updated > 0 && <>
          <input type="hidden" name="fingerprint" value={state.fingerprint}/>
          <Button name="intent" value="save" disabled={pending} pendingText="Importing…">Import valid rows</Button>
        </>}
      </div>
    </form>
    <div aria-live="polite" className="mt-5">
      {state.error && <p role="alert" className="font-bold text-red-700">{state.error}</p>}
      {summary && <>
        <h3 className="text-lg font-bold">{state.saved ? 'Import complete' : 'Preview — nothing saved yet'}</h3>
        <p>{summary.created} {state.saved ? 'added' : 'to add'} · {summary.updated} {state.saved ? 'updated' : 'to update'} · {summary.failed} failed</p>
        {summary.errors.length > 0 && <div className="mt-3 max-h-96 overflow-auto"><table className="w-full text-left">
          <thead><tr><th>Row</th><th>Product</th><th>Problem</th></tr></thead>
          <tbody>{summary.errors.map(e => <tr key={e.row}><td>{e.row}</td><td>{e.name}</td><td>{e.message}</td></tr>)}</tbody>
        </table></div>}
      </>}
    </div>
  </section>;
}
