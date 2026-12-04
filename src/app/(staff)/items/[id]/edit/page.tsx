import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getItem, itemValues, label } from "@/lib/items";
import { requirePermission } from "@/lib/session";
import { Card, PageHeader } from "@/components/Card";
import { ItemForm } from "@/components/ItemForm";
export const metadata = { title: "Edit item" };
export default async function EditItemPage({ params }: {
    params: Promise<{
        id: string;
    }>;
}) {
    await requirePermission('products_write');
    const item = (await getItem(getDb(), Number((await params).id)));
    if (!item)
        notFound();
    return (<div className="max-w-3xl">
      <PageHeader title={`Edit ${label(item)}`}/>
      <Card><ItemForm id={item.id} initial={itemValues(item)}/></Card>
    </div>);
}
