// Starts the backup timer once per server start: a check now, then every hour (research decision 7).
// Not during `next build` and not in tests.
export async function register() {
    if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.TITOPOS_NO_BACKUPS)
        return;
    if (process.env.NEXT_PHASE === "phase-production-build")
        return;
    const { startScheduler } = await import("./lib/backup");
    startScheduler();
}
