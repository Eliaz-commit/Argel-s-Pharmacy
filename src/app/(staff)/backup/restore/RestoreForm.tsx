"use client";
import { useActionState, useState } from "react";
import { restoreAction } from "@/lib/actions/backup";
import { LinkButton } from "@/components/Button";
import { ConfirmButton } from "@/components/ConfirmDialog";
import { Field } from "@/components/Field";
import { Select } from "@/components/Select";
const KINDS = [["_scheduled", "Daily"], ["_manual", "Back up now"], ["_pre_restore", "Before a restore"]] as const;
export function RestoreForm({ files }: {
    files: {
        name: string;
        time: string;
    }[];
}) {
    const [state, action] = useActionState(restoreAction, null);
    const [name, setName] = useState(files[0].name);
    const chosen = files.find((f) => f.name === name) ?? files[0];
    return (<form action={action} className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 shadow-card">
      <Field id="file" label="Backup to restore" hint="Newest first">
        <Select name="file" value={name} onChange={(e) => setName(e.target.value)}>
          {files.map((f) => <option key={f.name} value={f.name}>{f.time} · {KINDS.find(([k]) => f.name.includes(k))?.[1] ?? f.name}</option>)}
        </Select>
      </Field>
      <div className="flex flex-wrap gap-3">
        <ConfirmButton triggerLabel="Continue" title="Restore this backup?" confirmLabel="Restore" errors={state?.errors} message={`This replaces all data with the copy from ${chosen.time} (${chosen.name}). Anything recorded after that will no longer show. Current data is backed up first, so this can be undone by restoring that copy.`}/>
        <LinkButton href="/backup">Cancel</LinkButton>
      </div>
    </form>);
}
