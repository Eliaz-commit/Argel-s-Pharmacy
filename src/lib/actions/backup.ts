"use server";
import { findBackup, manualBackup, restore, setBackupFolder } from "../backup";
import { getDb } from "../db";
import type { FormState } from "../form";
import { endSession, requireOwner } from "../session";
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
export async function restoreAction(_: FormState, fd: FormData): Promise<FormState> {
    const actor = await requireOwner();
    // Only a file listed in the backup folder, never a typed path.
    const chosen = (await findBackup(getDb(), text(fd, "file")));
    if (!chosen)
        return { errors: ["Pick a backup from the list."] };
    try {
        await restore(actor, chosen.path);
    }
    catch (e) {
        return failed(e);
    }
    await endSession();
    return (await done(`Restored ${chosen.name}. Please sign in again.`, "/signin"));
}
