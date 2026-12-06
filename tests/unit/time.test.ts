import { describe, expect, it } from "vitest";
import { addDays, csvTime, daysBetween, fmt, fmtDate, isDay, iso, phDayBounds, phDayOf } from "@/lib/time";
describe("time", () => {
    it("day bounds are Philippine midnights", () => {
        expect(phDayBounds("2026-12-03")).toEqual(["2026-12-02T16:00:00+00:00", "2026-12-03T16:00:00+00:00"]);
    });
    it("a late UTC time falls on the next Philippine day", () => {
        const t = iso(new Date(Date.UTC(2026, 11, 3, 16, 30))); // 00:30 on 4 Dec in Manila
        const [s3, e3] = phDayBounds("2026-12-03");
        const [s4, e4] = phDayBounds("2026-12-04");
        expect(s3 <= t && t < e3).toBe(false);
        expect(s4 <= t && t < e4).toBe(true);
        expect(phDayOf(t)).toBe("2026-12-04");
    });
    it("formats like the Python build", () => {
        expect(fmt("2026-12-03T06:05:00+00:00")).toBe("3 Dec 2026, 2:05 PM");
        expect(fmt("2026-12-02T16:00:00+00:00")).toBe("3 Dec 2026, 12:00 AM");
        expect(csvTime("2026-12-03T06:05:00+00:00")).toBe("2026-12-03 14:05");
        expect(fmtDate("2026-11-01")).toBe("1 Nov 2026");
    });
    it("does day arithmetic across months and years", () => {
        expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
        expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
        expect(daysBetween("2026-12-03", "2027-01-02")).toBe(30);
        expect(isDay("2026-02-30")).toBe(false);
        expect(isDay("2026-02-28")).toBe(true);
    });
});
