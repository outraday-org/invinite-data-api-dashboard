import { describe, expect, it } from "vitest";

import { isPeriodStale, periodReferenceDay, resolveMaxPeriodAge } from "./period-age";

describe("isPeriodStale (the API's withinAge rule)", () => {
    it.each([
        // The cutoff month clamps the reference day to that month's last day.
        ["2025-02-28", "2026-08-31", 18, false],
        ["2025-06-30", "2026-12-31", 18, false],
        ["2024-02-28", "2025-08-31", 18, true],
        ["2024-02-29", "2025-08-31", 18, false],
        // Inside the cutoff month the day decides.
        ["2025-06-22", "2026-12-22", 18, false],
        ["2025-06-21", "2026-12-22", 18, true],
        // Another calendar month is older or younger whatever the day.
        ["2025-05-31", "2026-12-01", 18, true],
        ["2025-07-01", "2026-12-31", 18, false],
        // A period after the reference day is not old.
        ["2027-01-31", "2026-12-22", 1, false],
    ])("period end %s at %s with %i months: %s", (end, reference, months, stale) => {
        expect(isPeriodStale(end, reference, months)).toBe(stale);
    });

    it("says nothing without a readable date", () => {
        expect(isPeriodStale(null, "2026-12-22", 18)).toBe(false);

        expect(isPeriodStale(undefined, "2026-12-22", 18)).toBe(false);

        expect(isPeriodStale("no date", "2026-12-22", 18)).toBe(false);
    });
});

describe("periodReferenceDay", () => {
    it("is the as-of date, else the New York calendar day", () => {
        const now = new Date("2026-12-23T03:00:00Z");

        expect(periodReferenceDay("2026-06-30", now)).toBe("2026-06-30");

        expect(periodReferenceDay(undefined, now)).toBe("2026-12-22");
    });
});

describe("resolveMaxPeriodAge", () => {
    it("falls back to 18 unless the draft is a positive whole number", () => {
        expect([0, Number.NaN, -3, 2.5, 6].map(resolveMaxPeriodAge)).toEqual([18, 18, 18, 18, 6]);
    });
});
