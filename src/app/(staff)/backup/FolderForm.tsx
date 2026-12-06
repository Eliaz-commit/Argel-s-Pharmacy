"use client";
import { useActionState } from "react";
import { setFolderAction } from "@/lib/actions/backup";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Input } from "@/components/Input";
export function FolderForm({ folder, keep }: {
    folder: string;
    keep: string;
}) {
    const [state, action] = useActionState(setFolderAction, null);
    return (<form action={action} className="flex flex-col gap-4">
      <Banner messages={state?.errors}/>
      <Field id="backup_dir" label="Backup folder" hint={`The newest ${keep} daily copies are kept. Copies you make with "Back up now" are never deleted.`}>
        <Input name="backup_dir" defaultValue={state?.values?.backup_dir ?? folder} placeholder="E:\TitoBackups" required autoComplete="off"/>
      </Field>
      <div><Button kind="secondary" pendingText="Checking the folder…">Save folder</Button></div>
    </form>);
}
