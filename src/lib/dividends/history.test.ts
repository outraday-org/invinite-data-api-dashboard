import { describe, expect, it } from "vitest";

import type { V2Dividend } from "@/lib/api/types";

import { dividendCurrencies, dividendHistory } from "@/lib/dividends/history";

const payment = (day: string, amount: number, frequency = 4, dividendType = "CD", currency: null | string = "USD"): V2Dividend => ({
    cash_amount: amount,
    company: null,
    currency,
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

        const points = dividendHistory(rows, "quarterly", { currency: "USD", today });

        expect(points.map(point => [point.label, point.amount, point.count])).toEqual([
            ["2025 Q1", 0.3, 2],
            ["2025 Q2", null, 0],
            ["2025 Q3", null, 0],
            ["2025 Q4", 0.3, 1],
        ]);

        expect(dividendHistory([...rows].reverse(), "quarterly", { currency: "USD", today })).toEqual(points);
    });

    it("counts annual cadence once and sums quarterly, monthly and annual payments without extrapolating", () => {
        expect(dividendHistory([
            payment("2024-12-01", 2, 1),
            payment("2025-02-01", 0.25),
            payment("2025-05-01", 0.25),
            payment("2025-08-01", 0.25),
            payment("2025-11-01", 0.25),
            payment("2026-01-01", 0.1, 12),
        ], "annual", { currency: "USD", today }).map(point => [point.label, point.amount, point.partial])).toEqual([
            ["2024", 2, false],
            ["2025", 1, false],
            ["2026", 0.1, true],
        ]);
    });

    it("leaves missing years unknown, preserves reported zero and does not infer completeness from frequency", () => {
        expect(dividendHistory([payment("2023-01-01", 0), payment("2025-01-01", 1, 1)], "annual", { currency: "USD", incomplete: true, today })).toEqual([
            { amount: 0, count: 1, label: "2023", partial: true },
            { amount: null, count: 0, label: "2024", partial: true },
            { amount: 1, count: 1, label: "2025", partial: true },
        ]);
    });

    it("marks the current quarter and future periods as possibly incomplete", () => {
        expect(dividendHistory([payment("2026-10-01", 0.25), payment("2027-01-01", 0.25)], "quarterly", { currency: "USD", today }).every(point => point.partial)).toBe(true);
    });

    it("excludes invalid dates and nonfinite amounts without inventing a history", () => {
        expect(dividendHistory([payment("invalid", 1), payment("2025-02-30", 1), payment("2025-02-01", Number.NaN)], "annual", { currency: "USD", today })).toEqual([]);

        expect(dividendHistory([], "quarterly", { currency: "USD", today })).toEqual([]);
    });

    it.each(["quarterly", "annual"] as const)("withholds %s sums when the currency of multiple payments is unknown", (period) => {
        const rows = [payment("2025-01-10", 0.4, 4, "CD", null), payment("2025-02-10", 0.5, 4, "CD", null)];

        expect(dividendHistory(rows, period, { currency: "", today })).toMatchObject([{ amount: null, count: 2 }]);

        for (const currency of ["CAD", "USD"]) {
            const stated = rows.map(row => ({ ...row, currency }));

            expect(dividendHistory(stated, period, { currency, today })).toMatchObject([{ amount: 0.9, count: 2 }]);
        }
    });

    it("never adds two currencies, and keeps payments without a stated currency apart from USD", () => {
        const rows = [
            payment("2025-02-01", 0.5, 4, "CD", "USD"),
            payment("2025-02-15", 0.97, 4, "CD", "CAD"),
            payment("2025-03-01", 0.97, 4, "CD", "CAD"),
            payment("2025-03-15", 0.1, 4, "CD", null),
        ];

        const amounts = (currency: string) => dividendHistory(rows, "quarterly", { currency, today }).map(point => [point.amount, point.count]);

        expect(amounts("USD")).toEqual([[0.5, 1]]);

        expect(amounts("CAD")).toEqual([[1.94, 2]]);

        expect(amounts("")).toEqual([[0.1, 1]]);

        expect(amounts("EUR")).toEqual([]);

        expect(dividendCurrencies(rows)).toEqual(["CAD", "USD", ""]);

        expect(dividendCurrencies([])).toEqual([]);
    });
});
