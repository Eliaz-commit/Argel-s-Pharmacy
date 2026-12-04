import { requireUser } from '@/lib/session';
import { PageHeader } from '@/components/Card';
import { LinkButton } from '@/components/Button';
import { TransferForm } from './TransferForm';
import { can } from '@/lib/permissions';
export const metadata = { title: 'Import & export products' };
export default async function TransferPage() {
    const actor=await requireUser();
    return <>
    <PageHeader title="Import & export products"><LinkButton href="/items">Back to items</LinkButton></PageHeader>
    <section className="mb-8 rounded-xl border border-line bg-white p-5">
      <h2 className="mb-3 text-xl font-bold">Export inventory</h2>
      <p className="mb-4">Download all products, including inactive items. Each batch has its own row with its current stock and expiration date.</p>
      <div className="flex flex-wrap gap-3">
        <a className="font-bold underline" href="/api/products/export?format=xlsx">Download Excel (.xlsx)</a>
        <a className="font-bold underline" href="/api/products/export?format=csv">Download CSV (.csv)</a>
      </div>
    </section>
    {can(actor,'products_write')?<TransferForm canImportStock={can(actor,'inventory_count')}/>:<p>The owner must grant Add / update products to import products.</p>}
  </>;
}
