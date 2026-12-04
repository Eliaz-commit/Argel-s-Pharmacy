import "server-only";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "./db";
/** The key that signs session cookies, kept next to the database. Rotating it signs everyone out. */
const file = () => join(dataDir(), "secret_key.txt");
export function getSecret(): string {
    const configured = process.env.TITOPOS_SESSION_SECRET;
    if (configured) {
        if (!/^[a-f0-9]{64,}$/i.test(configured)) throw new Error('TITOPOS_SESSION_SECRET must be at least 64 random hex characters.');
        return configured;
    }
    const f = file();
    if (!existsSync(f))
        writeFileSync(f, randomBytes(32).toString("hex"), "utf8");
    return readFileSync(f, "utf8").trim();
}
export function rotateSecret() {
    writeFileSync(file(), randomBytes(32).toString("hex"), "utf8");
}
