import { notFound } from "next/navigation";
import { getStaffProfile } from "@/lib/staff";
import { activateUserAction, deactivateUserAction } from "@/lib/actions/users";
import { getDb } from "@/lib/db";
import { requireOwner } from "@/lib/session";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card, PageHeader } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { UserForm } from "../../UserForm";
export const metadata = { title: "Edit staff member" };
export default async function EditUserPage({ params }: {
    params: Promise<{
        id: string;
    }>;
}) {
    await requireOwner();
    const user = (await getStaffProfile(getDb(), Number((await params).id)));
    if (!user)
        notFound();
    return (<div className="max-w-5xl">
      <PageHeader title={<>Edit {user.name} {!user.active && <Badge tone="neutral">Inactive</Badge>}</>}/>
      <Card><UserForm user={user}/></Card>
      <div className="mt-6">
        {user.active ? (<ConfirmDialog action={deactivateUserAction} hidden={{ id: user.id }} triggerLabel={`Deactivate ${user.name}`} title={`Deactivate ${user.name}?`} confirmLabel="Deactivate" message={`${user.name} will no longer be able to sign in. Their past sales and stock records stay, with their name.`}/>) : (<form action={activateUserAction}>
            <input type="hidden" name="id" value={user.id}/>
            <Button kind="secondary">Reactivate {user.name}</Button>
          </form>)}
      </div>
    </div>);
}
