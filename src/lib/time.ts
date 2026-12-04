/** Timestamps are stored as UTC ISO-8601 text ("2026-12-03T05:00:00+00:00", the same format as the
 *  Python build). A business day is a Philippine calendar day, a fixed UTC+08:00 (no daylight saving).
 *  Days are "YYYY-MM-DD" strings. */
const PH_MS = 8 * 3600 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
let frozen: number | null = null;
/** Tests move the clock with this; null returns to real time. */
export function setNow(when: string | Date | null) {
    frozen = when == null ? null : new Date(when).getTime();
}
export function utcNow(): Date {
    return new Date(frozen ?? Date.now());
}
export const iso = (d: Date) => d.toISOString().slice(0, 19) + "+00:00";
export const nowIso = () => iso(utcNow());
const ph = (d: Date) => new Date(d.getTime() + PH_MS); // read with getUTC* to get Philippine wall time
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const todayPh = () => ymd(ph(utcNow()));
export function isDay(s: string | null | undefined): s is string {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s))
        return false;
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && ymd(d) === s;
}
export function addDays(day: string, n: number): string {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return ymd(d);
}
/** Whole days from a to b (b - a). */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
/** [start, end) of a Philippine day as UTC ISO strings; use start <= t < end. */
export function phDayBounds(day: string): [
    string,
    string
] {
    const start = Date.parse(`${day}T00:00:00Z`) - PH_MS;
    return [iso(new Date(start)), iso(new Date(start + 86400000))];
}
export const phDayOf = (s: string) => ymd(ph(new Date(s)));
function clock(d: Date) {
    const h = d.getUTCHours();
    return `${h % 12 || 12}:${pad(d.getUTCMinutes())} ${h < 12 ? "AM" : "PM"}`;
}
/** "3 Dec 2026, 2:05 PM" */
export function fmt(s: string | null | undefined): string {
    if (!s)
        return "";
    const d = ph(new Date(s));
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${clock(d)}`;
}
/** "2:05 PM" */
export const fmtTime = (s: string) => clock(ph(new Date(s)));
/** "3 Dec 2026" from a day string */
export function fmtDate(day: string | null | undefined): string {
    if (!day)
        return "";
    const d = new Date(`${day.slice(0, 10)}T00:00:00Z`);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** "2026-12-03 14:05" in Philippine time, for CSV files */
export function csvTime(s: string | null | undefined): string {
    if (!s)
        return "";
    const d = ph(new Date(s));
    return `${ymd(d)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
