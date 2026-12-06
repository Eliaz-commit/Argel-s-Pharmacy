import type { Metadata } from "next";
import { requireOwner } from "@/lib/session";
import { Card, PageHeader } from "@/components/Card";
import { UserForm } from "../UserForm";
export const metadata: Metadata = { title: "Add staff member" };
export default async function NewUserPage() {
    await requireOwner();
    return (<div className="max-w-5xl">
      <PageHeader title="Add staff member"/>
      <Card><UserForm /></Card>
    </div>);
}
