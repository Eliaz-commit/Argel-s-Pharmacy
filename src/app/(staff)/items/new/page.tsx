import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { Card, PageHeader } from "@/components/Card";
import { ItemForm } from "@/components/ItemForm";
export const metadata: Metadata = { title: "Add item" };
export default async function NewItemPage() {
    await requirePermission('products_write');
    return (<div className="max-w-3xl">
      <PageHeader title="Add item"/>
      <Card><ItemForm initial={{ has_expiry: "1" }}/></Card>
    </div>);
}
