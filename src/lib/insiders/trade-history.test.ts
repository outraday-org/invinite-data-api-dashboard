import { describe, expect, it } from "vitest";

import type { V2InsiderTrade } from "@/lib/api/types";

import { insiderBarHistory, insiderTradeHistory } from "@/lib/insiders/trade-history";
import { V2_INSIDER_TRADES } from "@/lib/sec/v2-fixtures";

let nextTrade = 0;

// Every row its own trade unless a test says otherwise.
const trade = (patch: Partial<V2InsiderTrade>): V2InsiderTrade => ({ ...V2_INSIDER_TRADES.data[0], trade_id: `t${++nextTrade}`, transaction_date: "2026-11-02", ...patch });

describe("insiderTradeHistory", () => {
    it("keeps per-owner daily buy/sell stacks separate and cumulative contributions equal to the total net", () => {
        const history = insiderTradeHistory([
            trade({ kind: "purchase", owner_cik: "1", reporting_person_name: "Buyer", shares: 20 }),
            trade({ kind: "sale", owner_cik: "1", reporting_person_name: "Buyer", shares: 5 }),
            trade({ kind: "sale", owner_cik: "2", reporting_person_name: "Seller", shares: 10 }),
            trade({ kind: "purchase", owner_cik: "2", reporting_person_name: "Seller", shares: 3, transaction_date: "2026-11-03" }),
        ]);

        const bars = insiderBarHistory(history.points);

        expect(bars.points[1].values).toMatchObject({ "bought:1": 20, "disposed:1": -5, "net:1": 15, "net:2": -10 });

        expect(bars.points[2].values).toMatchObject({ "bought:1": 0, "disposed:1": -0, "net:1": 15, "net:2": -7 });

        for (const point of bars.points) {
            expect(bars.owners.reduce((sum, owner) => sum + point.values[`net:${owner.id}`], 0)).toBe(point.cumulative);
        }
    });

    it("starts at zero and adds daily buys minus sells in traded-day order regardless of filing order", () => {
        const rows = [
            trade({ kind: "purchase", reporting_person_name: "Later", shares: 3, transaction_date: "2026-11-03" }),
            trade({ kind: "sale", reporting_person_name: "Seller", shares: 10 }),
            trade({ kind: "purchase", reporting_person_name: "Buyer", shares: 4 }),
        ];

        const history = insiderTradeHistory(rows);

        expect(history.points.map(point => [point.day, point.cumulative])).toEqual([[null, 0], ["2026-11-02", -6], ["2026-11-03", -3]]);

        expect(history.points[1]).toMatchObject({ bought: 4, sold: 10 });

        expect(history.plottedCount).toBe(3);

        expect(rows[0].reporting_person_name).toBe("Later");

        expect(insiderTradeHistory([...rows].reverse())).toEqual(history);
    });

    it("keeps both sides for each insider, uses CIK identities, and includes gifts and reported derivative quantities", () => {
        const rows = [
            trade({ coding_code: "G", kind: "sale", owner_cik: "1", reporting_person_name: "Same name", shares: 20 }),
            trade({ kind: "purchase", owner_cik: "1", reporting_person_name: "Same name", shares: 5 }),
            trade({ kind: "purchase", owner_cik: "1", reporting_person_name: "Same name", shares: 2 }),
            trade({ is_derivative: true, kind: "purchase", owner_cik: "2", reporting_person_name: "Same name", share_class: null, shares: 50, underlying_shares: 500 }),
        ];

        const history = insiderTradeHistory(rows);

        expect(history.points[1]).toMatchObject({ bought: 7, cumulative: -13, sold: 20 });

        expect(history.points[1].insiders).toEqual([{ bought: 7, id: "1", name: "Same name", sold: 20 }]);

        expect(history.notSharesCount).toBe(1);
    });

    // BRK-B: class A is filed with the derivative securities; 25 class A shares are worth far more than 1,445 class B.
    it("never adds two share classes: one at a time, the largest by value first", () => {
        const rows = [
            trade({ kind: "purchase", share_class: "Class B", shares: 1445, total: 750_825 }),
            trade({ is_derivative: true, kind: "purchase", share_class: "Class A", shares: 25, total: 18_600_000 }),
        ];

        const history = insiderTradeHistory(rows);

        expect(history.classes.map(one => one.key)).toEqual(["Class A", "Class B"]);

        expect(history.points.at(-1)).toMatchObject({ bought: 25 });

        expect(history.otherClassCount).toBe(1);

        expect(insiderTradeHistory(rows, "Class B").points.at(-1)).toMatchObject({ bought: 1445 });
    });

    it("counts a trade that several owners report once", () => {
        const joint = { kind: "purchase", shares: 500, trade_id: "joint" } as const;

        const history = insiderTradeHistory([trade({ ...joint, owner_cik: "1" }), trade({ ...joint, owner_cik: "2" }), trade({ kind: "purchase", shares: 500 })]);

        expect(history.points.at(-1)).toMatchObject({ bought: 1000 });

        expect(history.jointCount).toBe(1);
    });

    it("does not plot a warrant and looks as before for a company with one class", () => {
        const history = insiderTradeHistory([
            trade({ kind: "purchase", share_class: null, shares: 10 }),
            trade({ is_derivative: true, kind: "purchase", security_title: "Pre-Funded Warrant", share_class: null, shares: 73_399_882 }),
        ]);

        expect(history.points.at(-1)).toMatchObject({ bought: 10 });

        expect(history).toMatchObject({ notSharesCount: 1, otherClassCount: 0 });

        expect(history.classes).toHaveLength(1);
    });

    it("counts undated, invalid dates and invalid quantities as exclusions without using filing dates", () => {
        const rows = [
            trade({ transaction_date: null }),
            trade({ transaction_date: "2026-02-30" }),
            trade({ shares: Number.NaN }),
            trade({ shares: -5 }),
            trade({ shares: Number.POSITIVE_INFINITY }),
            trade({ kind: "purchase", shares: 0 }),
        ];

        const history = insiderTradeHistory(rows);

        expect(history.skippedCount).toBe(5);

        expect(history.plottedCount).toBe(1);

        expect(history.points.map(point => point.cumulative)).toEqual([0, 0]);

        expect(insiderTradeHistory(rows.slice(0, 5)).points).toEqual([]);

        expect(insiderTradeHistory([])).toMatchObject({ plottedCount: 0, points: [], skippedCount: 0 });
    });

    it("recalculates from zero when more history is loaded or a filter replaces the rows", () => {
        const current = trade({ kind: "sale", shares: 10 });

        const previous = trade({ kind: "purchase", shares: 20, transaction_date: "2026-10-01" });

        expect(insiderTradeHistory([current]).points.at(-1)?.cumulative).toBe(-10);

        expect(insiderTradeHistory([current, previous]).points.map(point => point.cumulative)).toEqual([0, 20, 10]);

        expect(insiderTradeHistory([previous]).points.map(point => point.cumulative)).toEqual([0, 20]);
    });
});
