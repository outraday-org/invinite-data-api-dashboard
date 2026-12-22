import { describe, expect, it } from "vitest";

import type { V2IpoFinancialFact, V2IpoFinancialPeriod } from "@/lib/api/types";

import {
    buildIpoStatementRows,
    computeIpoStatementScales,
    formatIpoDecimalValue,
    formatIpoExactValue,
    ipoFilingOptions,
    ipoPeriodMetaLabels,
    ipoScaleNote,
    ipoStatementCurrencies,
    parseDecimalString,
} from "./ipo-statement-rows";

function makeFact(overrides: Partial<V2IpoFinancialFact> = {}): V2IpoFinancialFact {
    return {
        concept: "us-gaap:Revenues",
        currency: "USD",
        formula: null,
        label: "Revenue",
        metric_id: "is_total_revenue",
        native_end: null,
        native_start: null,
        proof_status: "complete",
        quality: "reported",
        reason_codes: [],
        scale: 3,
        source_cell: null,
        source_kind: "xbrl",
        unit: "USD",
        unit_kind: "money",
        value: "1000000",
        ...overrides,
    };
}

function makePeriod(overrides: Partial<V2IpoFinancialPeriod> = {}): V2IpoFinancialPeriod {
    return {
        basis: "as_reported",
        currency: "USD",
        duration_months: 12,
        facts: [makeFact()],
        period_end: "2025-12-31",
        period_kind: "duration",
        period_start: "2025-01-01",
        source: {
            accession: "0001999001-26-000002",
            filed_at: "2026-03-04T22:00:00Z",
            form: "S-1/A",
            kind: "inline_xbrl",
        },
        statement: "income",
        ...overrides,
    };
}

describe("ipo-statement-rows", () => {
    it("parses and formats >15-digit signed decimals without lossy Number conversion", () => {
        const huge = "-1234567890123456789.1200";

        expect(parseDecimalString(huge)).toMatchObject({
            fracDigits: "1200",
            intDigits: "1234567890123456789",
            isZero: false,
            negative: true,
        });

        expect(formatIpoExactValue(huge)).toBe("-1,234,567,890,123,456,789.1200");

        const unscaled = computeIpoStatementScales([]);

        expect(formatIpoDecimalValue(huge, "monetary", unscaled).text).toBe("-1,234,567,890,123,456,789.1200");

        const millionScales = computeIpoStatementScales([makePeriod({ facts: [makeFact({ value: huge })] })]);

        expect(millionScales.monetary).toEqual({ divisor: 1_000_000, unit: "millions" });

        // Exact BigInt division by 10^6 with half-even rounding preserves all high digits accurately.
        const formatted = formatIpoDecimalValue(huge, "monetary", millionScales);

        expect(formatted.text).toBe("-1,234,567,890,123.46");

        expect(formatted.exactText).toBe("-1,234,567,890,123,456,789.1200");
    });

    it("preserves zero, negative signs, scale exceptions, and keeps per-share/ratio/percent/unknown unscaled", () => {
        const scales = computeIpoStatementScales([
            makePeriod({
                facts: [
                    makeFact({ value: "250000000" }),
                    makeFact({ concept: "us-gaap:OtherIncome", label: "Other", value: "-420" }),
                    makeFact({ concept: "us-gaap:ZeroLine", label: "Zero", value: "-0.00" }),
                    makeFact({ concept: "us-gaap:EarningsPerShareBasic", label: "EPS", unit: "USD/shares", unit_kind: "per_share", value: "-0.05" }),
                    makeFact({ concept: "us-gaap:ZeroEps", label: "Zero EPS", unit: "USD/shares", unit_kind: "per_share", value: "0" }),
                    makeFact({ concept: "html:unknown_metric", currency: null, label: "Custom", unit: "units", unit_kind: "unknown", value: "1234567" }),
                    makeFact({ concept: "is_gross_margin", currency: null, label: "Margin", unit: "percent", unit_kind: "percent", value: "42.5" }),
                ],
            }),
        ]);

        expect(scales.monetary).toEqual({ divisor: 1_000_000, unit: "millions" });

        // Scale exception: -420 in a millions table would round to 0.00, so it stays unscaled.
        const small = formatIpoDecimalValue("-420", "monetary", scales);

        expect(small.isUnscaledFallback).toBe(true);

        expect(small.text).toBe("-420 (unscaled)");

        expect(formatIpoDecimalValue("-0.00", "monetary", scales).text).toBe("0");

        expect(formatIpoDecimalValue("-0.05", "per_share", scales).text).toBe("-0.05");

        expect(formatIpoDecimalValue("0", "per_share", scales).text).toBe("0.00");

        expect(formatIpoDecimalValue("1234567", "unknown", scales, "unknown").text).toBe("1,234,567");

        expect(formatIpoDecimalValue("42.5", "unknown", scales, "percent").text).toBe("42.5%");

        expect(ipoScaleNote(scales, ["USD"])).toBe("USD in millions (except per-share data and ratios / unproved units)");
    });

    it("aligns by proven identity within an offering and never merges by caption alone", () => {
        const p1 = makePeriod({
            facts: [
                makeFact({ concept: "us-gaap:Revenues", label: "Total revenues", value: "100" }),
                makeFact({ concept: "us-gaap:OtherRevenues", label: "Total revenues", metric_id: null, value: "25" }),
            ],
            period_end: "2025-12-31",
        });

        const p2 = makePeriod({
            facts: [
                // Same proven concept, renamed caption in prior year -> stays aligned and tracks previous label.
                makeFact({ concept: "us-gaap:Revenues", label: "Revenue", value: "80" }),
            ],
            period_end: "2024-12-31",
        });

        const rows = buildIpoStatementRows([p1, p2]);

        expect(rows).toHaveLength(2);

        expect(rows[0].concept).toBe("us-gaap:Revenues");

        expect(rows[0].factByPeriod.get(0)?.value).toBe("100");

        expect(rows[0].factByPeriod.get(1)?.value).toBe("80");

        expect(rows[0].previousLabels).toEqual(["Revenue"]);

        // Different concept with identical caption is NEVER merged into row 0.
        expect(rows[1].concept).toBe("us-gaap:OtherRevenues");

        expect(rows[1].factByPeriod.get(0)?.value).toBe("25");

        expect(rows[1].factByPeriod.get(1)).toBeUndefined();
    });

    it("marks totals only when proved, never from caption text", () => {
        const captionOnlyTotal = makeFact({ label: "Total revenue", value: "500" });

        const provedTotal = makeFact({
            concept: "us-gaap:OperatingExpenses",
            formula: {
                currency: "USD",
                expression: { args: [{ ref: "a" }, { ref: "b" }], op: "add" },
                method: "subtotal",
                operands: [],
                proof_status: "complete",
                quality: "calculated",
                reason_codes: [],
                result: "300",
                rounding: { mode: "ROUND_HALF_EVEN", scale: 0 },
                scale: 0,
                source_kind: "calculation",
                target: { days: 365, end_date: "2025-12-31", start_date: "2025-01-01" },
                uncertainty: { disclosed_precision: null, half_ulp_bound: null, method: null },
                unit: "USD",
                unit_kind: "money",
                version: 1,
            },
            label: "Operating expenses",
            proof_status: "complete",
            quality: "calculated",
            value: "300",
        });

        const rows = buildIpoStatementRows([makePeriod({ facts: [captionOnlyTotal, provedTotal] })]);

        expect(rows[0].isTotal).toBe(false);

        expect(rows[1].isTotal).toBe(true);
    });

    it("preserves inception windows, derived periods, currencies, and filing options", () => {
        const original = makePeriod({
            currency: "EUR",
            facts: [makeFact({ currency: "EUR", period_basis: "inception", unit: "EUR" })],
            source: { accession: "0001999001-26-000001", filed_at: "2026-01-15T18:00:00Z", form: "F-1", kind: "html" },
        });

        const amendment = makePeriod({
            basis: "standardized",
            currency: "EUR",
            derived_period_kind: "quarter",
            facts: [makeFact({ currency: "EUR", unit: "EUR" })],
            is_synthetic_period: true,
            source: { accession: "0001999001-26-000002", filed_at: "2026-03-04T22:00:00Z", form: "F-1/A", kind: "html" },
        });

        expect(ipoPeriodMetaLabels(original)).toEqual({ derivedBadge: null, isInception: true });

        expect(ipoPeriodMetaLabels(amendment)).toEqual({ derivedBadge: "Derived quarter", isInception: false });

        expect(ipoStatementCurrencies([original, amendment])).toEqual(["EUR"]);

        expect(ipoFilingOptions([original, amendment]).map(item => item.accession)).toEqual([
            "0001999001-26-000002",
            "0001999001-26-000001",
        ]);
    });
});
