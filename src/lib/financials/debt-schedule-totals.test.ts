import { describe, expect, it } from "vitest";

import type { V2DebtScheduleTable } from "@/lib/api/types";

import { AAPL_DEBT_SCHEDULE_10K_2026, KO_DEBT_SCHEDULE_10K_2025, PLD_DEBT_SCHEDULE_10Q_2026 } from "./debt-schedule-fixtures";
import { debtScheduleAddedRows, debtScheduleSummary } from "./debt-schedule-totals";

const table = (rows: V2DebtScheduleTable["rows"], printedScale = "1000000"): V2DebtScheduleTable => ({
    as_of: "2026-09-30",
    basis: "principal",
    currency: "USD",
    printed_scale: printedScale,
    rows,
    scope: "aggregate_debt",
});

const reported = (label: string, amount: string, kind: "fiscal_year" | "printed_range" | "printed_year" | "rolling" | "thereafter" = "printed_year") => ({ amount, amount_status: "reported" as const, concept: null, kind, label });

const dash = (label: string, kind: "printed_year" | "thereafter" = "printed_year") => ({ amount: null, amount_status: "dash" as const, concept: null, kind, label });

const row = (label: null | string, buckets: V2DebtScheduleTable["rows"][number]["buckets"], kind: "reported_category" | "reported_subtotal" = "reported_category", parent: null | string = null) => ({ buckets, kind, label, parent_label: parent });

describe("debt schedule chart and total (one printed table)", () => {
    it("AAPL FY2026 10-K: six bars in printed order and the exact total 78,678 million", () => {
        const [schedule] = AAPL_DEBT_SCHEDULE_10K_2026.schedules;

        const { bars, total } = debtScheduleSummary(schedule, "ready");

        expect(bars.map(bar => [bar.label, bar.text])).toEqual([["2027", "9,991"], ["2028", "9,300"], ["2029", "5,175"], ["2030", "4,956"], ["2031", "3,750"], ["Thereafter", "45,506"]]);

        expect(total).toEqual({ amount: "78678000000", dashes: false, kind: "total", text: "78,678" });
    });

    it("PLD: one total per table; the filer's subtotal and the rate group are never added twice; dashes add nothing", () => {
        const [byMaturity, byRate] = PLD_DEBT_SCHEDULE_10Q_2026.schedules;

        expect(debtScheduleSummary(byMaturity, "ready").total).toEqual({ amount: "37350491000", dashes: false, kind: "total", text: "37,350,491" });

        expect(debtScheduleAddedRows(byRate.rows).map(entry => entry.label)).toEqual(["Fixed rate debt", "Credit facilities and commercial paper", "Secured mortgage debt", "Term loans"]);

        const rate = debtScheduleSummary(byRate, "ready");

        expect(rate.bars.map(bar => [bar.label, bar.text])).toEqual([["2026", "1,191"], ["2027", "2,046"], ["2028", "2,728"], ["2029", "3,392"], ["Thereafter", "27,993"]]);

        // Thousands vs millions of the same debt: the two tables agree once the subtotal is left out.
        expect(rate.total).toEqual({ amount: "37350000000", dashes: true, kind: "total", text: "37,350" });

        // A partial read: bars, but no total.
        expect(debtScheduleSummary(byRate, "partial").total).toMatchObject({ kind: "none", reason: expect.stringContaining("read only in part") });
    });

    it("KO: ranges with dashes add up; five tagged years without a remainder give no total", () => {
        const [contractual, tagged] = KO_DEBT_SCHEDULE_10K_2025.schedules;

        const summary = debtScheduleSummary(contractual, "ready");

        expect(summary.bars.map(bar => [bar.label, bar.text])).toEqual([["2026", "1,763"], ["2027-2028", "7,702"], ["2029-2030", "6,547"], ["2031 and Thereafter", "28,374"]]);

        expect(summary.total).toEqual({ amount: "44386000000", dashes: true, kind: "total", text: "44,386" });

        expect(debtScheduleSummary(tagged, "ready").total).toMatchObject({ kind: "none", reason: expect.stringContaining("no remainder") });
    });

    it("a bucket of dashes only has no bar and reads as a dash, never 0", () => {
        const { bars } = debtScheduleSummary(table([row(null, [reported("2027", "5000000"), dash("2028"), reported("Thereafter", "1000000", "thereafter")])]), "ready");

        expect(bars[1]).toEqual({ amount: null, label: "2028", state: "dash", text: "—", value: null });
    });

    it("puts the remainder last and leaves a printed Total column out", () => {
        const { bars, total } = debtScheduleSummary(table([row(null, [reported("Thereafter", "3000000", "thereafter"), reported("2027", "1000000"), reported("2028", "2000000"), reported("Total", "6000000")])]), "ready");

        expect(bars.map(bar => bar.label)).toEqual(["2027", "2028", "Thereafter"]);

        expect(total).toMatchObject({ kind: "total", text: "6" });
    });

    it("no total when a row does not print a bucket or buckets overlap", () => {
        const missing = debtScheduleSummary(table([
            row("Notes", [reported("2027", "1000000"), reported("Thereafter", "1000000", "thereafter")]),
            row("Loans", [reported("2027", "1000000")]),
        ]), "ready");

        expect(missing.bars.at(-1)).toMatchObject({ state: "missing", text: "n/a", value: null });

        expect(missing.total).toMatchObject({ kind: "none", reason: expect.stringContaining("every bucket") });

        const overlap = debtScheduleSummary(table([row(null, [reported("2027", "1000000"), reported("2027-2028", "2000000", "printed_range"), reported("Thereafter", "1000000", "thereafter")])]), "ready");

        expect(overlap.total).toMatchObject({ kind: "none", reason: expect.stringContaining("overlap") });

        const rolling = debtScheduleSummary(table([row(null, [reported("Within one year", "1000000", "rolling"), reported("2028", "1000000"), reported("Thereafter", "1000000", "thereafter")])]), "ready");

        expect(rolling.total).toMatchObject({ kind: "none" });
    });

    it("adds exactly beyond 2^53 and with fractions (no float)", () => {
        const { total } = debtScheduleSummary(table([row(null, [reported("2027", "9007199254740993.5"), reported("Thereafter", "0.75", "thereafter")])], "1"), "ready");

        expect(total).toMatchObject({ amount: "9007199254740994.25", kind: "total", text: "9,007,199,254,740,994.25" });
    });
});
