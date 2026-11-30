import { describe, expect, it } from "vitest";

import type { V2Dividend } from "@/lib/api/types";

import { dividendHistory } from "@/lib/dividends/history";

const payment = (day: string, amount: number, frequency = 4, dividendType = "CD"): V2Dividend => ({
    cash_amount: amount,
    company: null,
    declaration_date: day,
    dividend_type: dividendType,
    ex_dividend_date: day,
    frequency,
    fund: null,
    pay_date: day,
    record_date: day,
    symbol: "AAPL",
});

const today = "2026-11-29";

describe("dividend history", () => {
    it("sums loaded regular and special payments by ex-date, independent of table order", () => {
        const rows = [payment("2025-12-01", 0.3), payment("2025-01-15", 0.1), payment("2025-02-15", 0.2, 0, "SC")];

        const points = dividendHistory(rows, "quarterly", { today });

        expect(points.map(point => [point.label, point.amount, point.count])).toEqual([
            ["2025 Q1", 0.3, 2],
            ["2025 Q2", null, 0],
            ["2025 Q3", null, 0],
            ["2025 Q4", 0.3, 1],
        ]);

        expect(dividendHistory([...rows].reverse(), "quarterly", { today })).toEqual(points);
    });

    it("counts annual cadence once and sums quarterly, monthly and annual payments without extrapolating", () => {
        expect(dividendHistory([
            payment("2024-12-01", 2, 1),
            payment("2025-02-01", 0.25),
            payment("2025-05-01", 0.25),
            payment("2025-08-01", 0.25),
            payment("2025-11-01", 0.25),
            payment("2026-01-01", 0.1, 12),
        ], "annual", { today }).map(point => [point.label, point.amount, point.partial])).toEqual([
            ["2024", 2, false],
            ["2025", 1, false],
            ["2026", 0.1, true],
        ]);
    });

    it("leaves missing years unknown, preserves reported zero and does not infer completeness from frequency", () => {
        expect(dividendHistory([payment("2023-01-01", 0), payment("2025-01-01", 1, 1)], "annual", { incomplete: true, today })).toEqual([
            { amount: 0, count: 1, label: "2023", partial: true },
            { amount: null, count: 0, label: "2024", partial: true },
            { amount: 1, count: 1, label: "2025", partial: true },
        ]);
    });

    it("marks the current quarter and future periods as possibly incomplete", () => {
        expect(dividendHistory([payment("2026-10-01", 0.25), payment("2027-01-01", 0.25)], "quarterly", { today }).every(point => point.partial)).toBe(true);
    });

    it("excludes invalid dates and nonfinite amounts without inventing a history", () => {
        expect(dividendHistory([payment("invalid", 1), payment("2025-02-30", 1), payment("2025-02-01", Number.NaN)], "annual", { today })).toEqual([]);

        expect(dividendHistory([], "quarterly", { today })).toEqual([]);
    });
});
