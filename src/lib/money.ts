/** The only place pesos are parsed and formatted. Amounts are integer centavos everywhere else.
 *  No floating-point maths: amounts are parsed as text. Safe to import in client components. */
/** A mistake in a typed amount; the message is shown to staff as is. */
export class MoneyError extends Error {
}
const NUMBER = /^\+?(\d*)(?:\.(\d*))?$/;
export function parsePesos(text: string | number | null | undefined): number {
    const raw = text == null ? "" : String(text);
    let s = raw.replaceAll("₱", "").replaceAll(",", "").trim();
    if (!s)
        throw new MoneyError("Please enter an amount.");
    const negative = s.startsWith("-");
    if (negative)
        s = s.slice(1).trim();
    const m = NUMBER.exec(s);
    if (!m || (!m[1] && !m[2]))
        throw new MoneyError(`“${raw}” is not an amount. Type numbers only, like 125.50.`);
    const whole = m[1] || "0";
    const frac = (m[2] ?? "").replace(/0+$/, ""); // 5.500 is the same amount as 5.50
    if (negative && (/[1-9]/.test(whole) || frac))
        throw new MoneyError("The amount cannot be negative.");
    if (frac.length > 2)
        throw new MoneyError("Use at most 2 digits after the decimal point, like 125.50.");
    const centavos = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
    if (!Number.isSafeInteger(centavos))
        throw new MoneyError(`“${raw}” is not an amount. Type numbers only, like 125.50.`);
    return centavos;
}
function split(centavos: number) {
    const c = Math.trunc(centavos);
    return { sign: c < 0 ? "-" : "", pesos: Math.floor(Math.abs(c) / 100), cents: Math.abs(c) % 100 };
}
const commas = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export function formatPesos(centavos: number): string {
    const { sign, pesos, cents } = split(centavos);
    return `${sign}₱${commas(pesos)}.${String(cents).padStart(2, "0")}`;
}
/** Plain amount for CSV files, e.g. 1250.00 */
export function toCsv(centavos: number): string {
    const { sign, pesos, cents } = split(centavos);
    return `${sign}${pesos}.${String(cents).padStart(2, "0")}`;
}
