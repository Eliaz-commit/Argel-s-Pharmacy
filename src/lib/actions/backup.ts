"use server";
import { manualBackup, setBackupFolder } from "../backup";
import type { FormState } from "../form";
import { requireOwner } from "../session";
import { done, failed, text, typed } from "./common";
export async function setFolderAction(_: FormState, fd: FormData): Promise<FormState> {
    const actor = await requireOwner();
    let r: {
        ok: boolean;
        message: string;
    };
    try {
        r = await setBackupFolder(actor, text(fd, "backup_dir"));
    }
    catch (e) {
        return failed(e, typed(fd));
    }
    return (await done(r.message, "/backup", r.ok ? "ok" : "error"));
}
export async function backupNowAction() {
    const actor = await requireOwner();
    const r = await manualBackup(actor);
    await done(r.message, "/backup", r.ok ? "ok" : "error");
}
