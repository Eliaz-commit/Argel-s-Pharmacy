import { describe, expect, it } from "vitest";
import { formatPesos, parsePesos, toCsv } from "@/lib/money";
describe("money", () => {
    it.each([["5", 500], ["5.5", 550], ["5.50", 550], ["₱1,250.00", 125000], [" 0.10 ", 10], ["0", 0], ["12.30", 1230],
        ["5.500", 550]])("parses %j", (text, centavos) => {
        expect(parsePesos(text)).toBe(centavos);
    });
    it.each(["", "  ", "abc", "-5", "1.234", "NaN", "Infinity", null, ".", "1.2.3", "99999999999999999"])("refuses %j", (text) => {
        expect(() => parsePesos(text)).toThrow();
    });
    it("uses plain messages", () => {
        expect(() => parsePesos("")).toThrow("Please enter an amount.");
        expect(() => parsePesos("-5")).toThrow("The amount cannot be negative.");
        expect(() => parsePesos("1.234")).toThrow("Use at most 2 digits after the decimal point, like 125.50.");
        expect(() => parsePesos("abc")).toThrow("“abc” is not an amount. Type numbers only, like 125.50.");
    });
    it("never rounds like floats", () => {
        // 0.1 + 0.2 != 0.3 in floats; centavos keep it exact.
        expect(parsePesos("0.1") + parsePesos("0.2")).toBe(parsePesos("0.3"));
        expect(parsePesos("19.99") * 3).toBe(5997);
        expect(parsePesos("1.15")).toBe(115); // 1.15 * 100 = 114.99999999999999 in floats
    });
    it.each([[0, "₱0.00", "0.00"], [5, "₱0.05", "0.05"], [125050, "₱1,250.50", "1250.50"], [-2000, "-₱20.00", "-20.00"],
        [123456789, "₱1,234,567.89", "1234567.89"]])("formats %i", (centavos, text, csv) => {
        expect(formatPesos(centavos)).toBe(text);
        expect(toCsv(centavos)).toBe(csv);
        if (centavos >= 0)
            expect(parsePesos(formatPesos(centavos))).toBe(centavos);
    });
});
