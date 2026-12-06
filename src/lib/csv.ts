/** CSV text for Excel: a BOM so ₱ and ñ show correctly, CRLF line endings, and quotes only where needed. */
type Cell = string | number | null | undefined;
const cell = (v: Cell) => {
    const s = v == null ? "" : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
export function csvFile(header: string[], rows: Iterable<Cell[]>): string {
    const lines = [header.map(cell).join(",")];
    for (const r of rows)
        lines.push(r.map(cell).join(","));
    return "﻿" + lines.join("\r\n") + "\r\n";
}
