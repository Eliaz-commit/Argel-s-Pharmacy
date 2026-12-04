import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { choiceText, itemChoices } from "@/lib/items";
import { requirePermission } from "@/lib/session";
import { supplierNames } from "@/lib/business";
import { PageHeader } from "@/components/Card";
import { ReceiveForm } from "./ReceiveForm";
export const metadata: Metadata = { title: "Receive a delivery" };
export default async function ReceivePage() {
    await requirePermission('purchase_create');
    return (<>
      <PageHeader title="Receive a delivery"/>
      <ReceiveForm choices={(await itemChoices(getDb())).map(choiceText)} suppliers={await supplierNames(getDb())}/>
    </>);
}
