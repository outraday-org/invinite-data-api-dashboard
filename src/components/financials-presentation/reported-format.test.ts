import { describe, expect, it } from "vitest";

import type { V2AsReportedPresentationNode } from "@/lib/api/types";

import type { TreeRow } from "./types";

import {
    classifyReportedConcept,
    computeReportedScales,
    formatFlatCellValue,
    formatReportedValue,
    formatStatementScaleNote,
    parseRecognizedConcept,
    resolveReportedUnitKind,
    rowReportedUnitKind,
    sharedReportedCurrency,
    statementCurrencies,
} from "./reported-format";

const makeNode = (concept: string, value: null | number, overrides: Partial<V2AsReportedPresentationNode> = {}): V2AsReportedPresentationNode => ({
    concept,
    depth: 0,
    key: concept,
    label: concept,
    value,
    ...overrides,
});

const makeRow = (concept: string, values: Array<null | number>, overrides: Partial<V2AsReportedPresentationNode> = {}): TreeRow => {
    const nodes = new Map<number, V2AsReportedPresentationNode>();

    const record: Record<string, null | number | undefined> = {};

    values.forEach((value, index) => {
        const label = `P${index + 1}`;

        record[label] = value;

        if (value !== null) nodes.set(index, makeNode(concept, value, overrides));
    });

    return {
        depth: 0,
        hasChildren: false,
        isTotal: false,
        label: overrides.company_label ?? concept,
        metricId: concept,
        nodes,
        parentId: null,
        values: record,
    };
};

describe("parseRecognizedConcept and classifyReportedConcept", () => {
    it("accepts bare and standard taxonomy prefixes and rejects custom namespaces", () => {
        expect(parseRecognizedConcept("EarningsPerShareBasic")).toBe("EarningsPerShareBasic");

        expect(parseRecognizedConcept("us-gaap:EarningsPerShareBasic")).toBe("EarningsPerShareBasic");

        expect(parseRecognizedConcept("us-gaap_Revenues")).toBe("Revenues");

        expect(parseRecognizedConcept("ifrs-full:BasicEarningsLossPerShare")).toBe("BasicEarningsLossPerShare");

        expect(parseRecognizedConcept("dei:EntityCommonStockSharesOutstanding")).toBe("EntityCommonStockSharesOutstanding");

        // Custom namespace collisions, synthetic html:* names, and bare Basic/Diluted cannot establish a unit.
        expect(parseRecognizedConcept("acme:EarningsPerShareBasic")).toBeNull();

        expect(parseRecognizedConcept("acme:CommonStockSharesOutstanding")).toBeNull();

        expect(parseRecognizedConcept("acme:Revenues")).toBeNull();

        expect(parseRecognizedConcept("ext_NetIncomeLoss")).toBeNull();

        expect(parseRecognizedConcept("html:income_statement:net_income")).toBeNull();

        expect(parseRecognizedConcept("html:income_statement:basic_eps")).toBeNull();

        expect(parseRecognizedConcept("asml:Revenues")).toBeNull();

        expect(parseRecognizedConcept("spot:BasicEarningsPerShare")).toBeNull();

        expect(classifyReportedConcept("acme:EarningsPerShareBasic")).toBe("unknown");

        expect(classifyReportedConcept("acme:CommonStockSharesOutstanding")).toBe("unknown");

        expect(classifyReportedConcept("acme:Revenues")).toBe("unknown");

        expect(classifyReportedConcept("html:income_statement:net_income")).toBe("unknown");

        expect(classifyReportedConcept("Basic")).toBe("unknown");

        expect(classifyReportedConcept("Diluted")).toBe("unknown");

        expect(classifyReportedConcept("asml:Revenues")).toBe("unknown");

        expect(classifyReportedConcept("spot:BasicEarningsPerShare")).toBe("unknown");
    });

    it("uses explicit per-value unit_kind and unit evidence before concept fallback and never infers from currency or html:*", () => {
        // Explicit unit_kind overrides concept heuristics (including html:* and explicit unknown).
        expect(resolveReportedUnitKind({ concept: "html:income_statement:net_income", currency: "EUR", unit: "eur", unit_kind: "money" })).toBe("monetary");

        expect(resolveReportedUnitKind({ concept: "html:income_statement:shares", unit: "shares", unit_kind: "shares" })).toBe("shares");

        expect(resolveReportedUnitKind({ concept: "Basic", currency: "EUR", unit: "EUR/shares", unit_kind: "per_share" })).toBe("per_share");

        expect(resolveReportedUnitKind({ concept: "us-gaap:Revenues", currency: "EUR", unit: "eur", unit_kind: "unknown" })).toBe("unknown");

        expect(resolveReportedUnitKind({ concept: "us-gaap:Revenues", unit_kind: "ratio" })).toBe("unknown");

        expect(resolveReportedUnitKind({ concept: "us-gaap:Revenues", unit_kind: "percent" })).toBe("unknown");

        // Explicit per-value unit (when unit_kind is omitted) beats concept fallback; opaque unit stays unknown.
        expect(resolveReportedUnitKind({ concept: "html:income_statement:net_income", unit: "iso4217:EUR" })).toBe("monetary");

        expect(resolveReportedUnitKind({ concept: "html:income_statement:basic_eps", unit: "EUR/shares" })).toBe("per_share");

        expect(resolveReportedUnitKind({ concept: "html:income_statement:weighted_shares", unit: "xbrli:shares" })).toBe("shares");

        expect(resolveReportedUnitKind({ concept: "us-gaap:Revenues", unit: "pure" })).toBe("unknown");

        // Period/cell currency alone without unit_kind or unit does not classify an html:* or bare Basic item.
        expect(resolveReportedUnitKind({ concept: "html:income_statement:unknown_row", currency: "EUR" })).toBe("unknown");

        expect(resolveReportedUnitKind({ concept: "Basic", currency: "EUR" })).toBe("unknown");

        // Row classification uses explicit per-value evidence and returns unknown when cells disagree.
        const htmlMoneyRow = makeRow("html:income_statement:net_income", [-150_000_000], { currency: "EUR", unit: "eur", unit_kind: "money" });

        expect(rowReportedUnitKind(htmlMoneyRow)).toBe("monetary");

        const explicitUnknownRow = makeRow("us-gaap:Revenues", [42], { unit_kind: "unknown" });

        expect(rowReportedUnitKind(explicitUnknownRow)).toBe("unknown");
    });

    it("formats flat table cells with unscaled unknowns, per-share precision, and preserved zeros", () => {
        expect(formatFlatCellValue("html:income_statement:opaque_metric", { unitKind: "unknown", value: 150_000 })).toBe("150,000");

        expect(formatFlatCellValue("html:income_statement:opaque_metric", { unitKind: "unknown", value: 0 })).toBe("0");

        expect(formatFlatCellValue("is_basic_eps", { currency: "EUR", unit: "EUR/shares", unitKind: "per_share", value: 2.4 })).toBe("2.40");

        expect(formatFlatCellValue("is_basic_eps", { currency: "EUR", unit: "EUR/shares", unitKind: "per_share", value: 0 })).toBe("0.00");

        expect(formatFlatCellValue("is_basic_eps", { currency: "EUR", unit: "EUR/shares", unitKind: "per_share", value: -0.001 })).toBe("-0.001");

        expect(formatFlatCellValue("is_net_income", { currency: "EUR", unit: "eur", unitKind: "money", value: 0 })).toBe("0");
    });

    it("classifies per-share, share counts, monetary amounts, and ratios/unknowns accurately", () => {
        // Per-share
        expect(classifyReportedConcept("EarningsPerShareBasic")).toBe("per_share");

        expect(classifyReportedConcept("us-gaap:EarningsPerShareDiluted")).toBe("per_share");

        expect(classifyReportedConcept("ifrs-full:BasicEarningsLossPerShare")).toBe("per_share");

        expect(classifyReportedConcept("CommonStockDividendsPerShareDeclared")).toBe("per_share");

        // Share counts
        expect(classifyReportedConcept("CommonStockSharesOutstanding")).toBe("shares");

        expect(classifyReportedConcept("us-gaap:CommonStockSharesIssued")).toBe("shares");

        expect(classifyReportedConcept("dei:EntityCommonStockSharesOutstanding")).toBe("shares");

        expect(classifyReportedConcept("WeightedAverageNumberOfSharesOutstandingBasic")).toBe("shares");

        expect(classifyReportedConcept("WeightedAverageNumberOfDilutedSharesOutstanding")).toBe("shares");

        expect(classifyReportedConcept("WeightedAverageNumberOfSharesOutstandingDiluted")).toBe("shares");

        // Monetary: income statement, balance sheet, cash flow
        for (const concept of [
            "RevenueFromContractWithCustomerExcludingAssessedTax",
            "us-gaap:Revenues",
            "us-gaap:ProductRevenue",
            "CostOfGoodsAndServicesSold",
            "GrossProfit",
            "ResearchAndDevelopmentExpense",
            "SellingGeneralAndAdministrativeExpense",
            "OperatingIncomeLoss",
            "IncomeTaxExpenseBenefit",
            "NetIncomeLoss",
            "RestructuringCharges",
            "Cash",
            "Assets",
            "LiabilitiesAndStockholdersEquity",
            "StockholdersEquity",
            "NetCashProvidedByUsedInOperatingActivities",
            "PaymentsToAcquirePropertyPlantAndEquipment",
            "EffectOfExchangeRateOnCashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
        ]) {
            expect(classifyReportedConcept(concept)).toBe("monetary");
        }

        // Ratios, rates, percentages, counts, and opaque concepts stay unknown
        for (const concept of [
            "EffectiveIncomeTaxRateContinuingOperations",
            "GrossProfitMargin",
            "OperatingLeaseWeightedAverageDiscountRatePercent",
            "OperatingLeaseWeightedAverageRemainingLeaseTerm1",
            "NumberOfOperatingSegments",
            "DebtToEquityRatio",
            "SomeOpaqueMetric",
            "CustomThing",
        ]) {
            expect(classifyReportedConcept(concept)).toBe("unknown");
        }
    });
});

describe("computeReportedScales and formatReportedValue", () => {
    it("chooses monetary and share scales independently across the full statement", () => {
        const rows = [
            makeRow("Revenues", [82_904_000_000, 31_573_000_000]),
            makeRow("WeightedAverageNumberOfSharesOutstandingBasic", [500_000, 480_000]),
            makeRow("EarningsPerShareBasic", [9.01, 8.5]),
            makeRow("EffectiveIncomeTaxRateContinuingOperations", [0.153, 0.148]),
        ];

        const scales = computeReportedScales(rows);

        expect(scales.monetary).toEqual({ divisor: 1_000_000, unit: "millions" });

        expect(scales.shares).toEqual({ divisor: 1_000, unit: "thousands" });

        expect(scales.hasMonetary).toBe(true);

        expect(scales.hasShares).toBe(true);

        expect(scales.hasPerShare).toBe(true);

        expect(scales.hasUnknown).toBe(true);
    });

    it("formats USD millions additivity, accounting negatives, zero, tiny nonzero unscaled fallback, and EPS precision", () => {
        const rows = [
            makeRow("RevenueFromContractWithCustomerExcludingAssessedTax", [82_904_000_000, 31_573_000_000, 114_477_000_000]),
            makeRow("OtherNonoperatingIncomeExpense", [-321_000_000, 0, -0]),
            makeRow("EarningsPerShareBasic", [9.01, 0.001, -0.001]),
            makeRow("WeightedAverageNumberOfSharesOutstandingBasic", [15_100_000_000, -250_000_000, 0]),
            makeRow("EffectiveIncomeTaxRateContinuingOperations", [0.153, -0.025, 0]),
        ];

        const scales = computeReportedScales(rows);

        // Monetary in millions
        expect(formatReportedValue(82_904_000_000, "monetary", scales).text).toBe("82,904");

        expect(formatReportedValue(31_573_000_000, "monetary", scales).text).toBe("31,573");

        expect(formatReportedValue(114_477_000_000, "monetary", scales).text).toBe("114,477");

        expect(formatReportedValue(-321_000_000, "monetary", scales).text).toBe("(321)");

        expect(formatReportedValue(1_250_000, "monetary", scales).text).toBe("1.25");

        expect(formatReportedValue(1_200_000, "monetary", scales).text).toBe("1.2");

        expect(formatReportedValue(0, "monetary", scales).text).toBe("0");

        expect(formatReportedValue(-0, "monetary", scales).text).toBe("0");

        // Tiny nonzero amount in millions falls back to explicit unscaled
        expect(formatReportedValue(4_000, "monetary", scales)).toEqual({
            isUnscaledFallback: true,
            text: "4,000 (unscaled)",
        });

        expect(formatReportedValue(-4_000, "monetary", scales)).toEqual({
            isUnscaledFallback: true,
            text: "(4,000) (unscaled)",
        });

        // Shares in millions (minus sign, not accounting parens)
        expect(formatReportedValue(15_100_000_000, "shares", scales).text).toBe("15,100");

        expect(formatReportedValue(-250_000_000, "shares", scales).text).toBe("-250");

        expect(formatReportedValue(0, "shares", scales).text).toBe("0");

        expect(formatReportedValue(-0, "shares", scales).text).toBe("0");

        // Per-share: 2 decimals, extending to first significant digit for tiny nonzero values
        expect(formatReportedValue(9.01, "per_share", scales).text).toBe("9.01");

        expect(formatReportedValue(2.4, "per_share", scales).text).toBe("2.40");

        expect(formatReportedValue(0, "per_share", scales).text).toBe("0.00");

        expect(formatReportedValue(-0, "per_share", scales).text).toBe("0.00");

        expect(formatReportedValue(0.001, "per_share", scales).text).toBe("0.001");

        expect(formatReportedValue(-0.001, "per_share", scales).text).toBe("-0.001");

        expect(formatReportedValue(-0.0004, "per_share", scales).text).toBe("-0.0004");

        // Unknown / ratios stay unscaled, never guessed as percent or dollars
        expect(formatReportedValue(0.153, "unknown", scales).text).toBe("0.153");

        expect(formatReportedValue(-0.025, "unknown", scales).text).toBe("-0.025");

        expect(formatReportedValue(0, "unknown", scales).text).toBe("0");

        expect(formatReportedValue(-0, "unknown", scales).text).toBe("0");
    });

    it("uses base units below 100 thousand", () => {
        const rows = [
            makeRow("Revenues", [99_999]),
            makeRow("CommonStockSharesOutstanding", [50_000]),
        ];

        const scales = computeReportedScales(rows);

        expect(scales.monetary).toEqual({ divisor: 1, unit: null });

        expect(scales.shares).toEqual({ divisor: 1, unit: null });

        expect(formatReportedValue(99_999, "monetary", scales).text).toBe("99,999");

        expect(formatReportedValue(-42.5, "monetary", scales).text).toBe("(42.5)");
    });
});

describe("sharedReportedCurrency and formatStatementScaleNote", () => {
    it("returns currency only when every loaded page supplies the same nonblank meta.currency", () => {
        expect(sharedReportedCurrency([{ meta: { currency: "USD" } }])).toBe("USD");

        expect(sharedReportedCurrency([{ meta: { currency: "EUR" } }, { meta: { currency: "EUR" } }])).toBe("EUR");

        expect(sharedReportedCurrency([{ meta: { currency: "USD" } }, { meta: { currency: null } }])).toBeNull();

        expect(sharedReportedCurrency([{ meta: { currency: "USD" } }, { meta: { currency: "   " } }])).toBeNull();

        expect(sharedReportedCurrency([{ meta: { currency: "USD" } }, { meta: { currency: "EUR" } }])).toBeNull();

        expect(sharedReportedCurrency([])).toBeNull();
    });

    it("states currency when consistent and neutral labels with exceptions when missing/conflicting", () => {
        const fullScales = computeReportedScales([
            makeRow("Revenues", [200_000_000]),
            makeRow("WeightedAverageNumberOfSharesOutstandingBasic", [200_000_000]),
            makeRow("EarningsPerShareBasic", [2.5]),
            makeRow("EffectiveIncomeTaxRateContinuingOperations", [0.21]),
        ]);

        expect(formatStatementScaleNote(fullScales, "USD")).toBe(
            "USD in millions · shares in millions · per-share in USD · unscaled rows as reported",
        );

        expect(formatStatementScaleNote(fullScales, "EUR")).toBe(
            "EUR in millions · shares in millions · per-share in EUR · unscaled rows as reported",
        );

        expect(formatStatementScaleNote(fullScales, null)).toBe(
            "Monetary amounts in millions · shares in millions · per-share unscaled · unscaled rows as reported",
        );

        const unknownOnly = computeReportedScales([makeRow("acme:CustomValue", [42])]);

        expect(formatStatementScaleNote(unknownOnly, null)).toBe("Values unscaled");

        expect(statementCurrencies([{ meta: { currency: "EUR" } }, { meta: { currency: "USD" } }])).toEqual(["EUR", "USD"]);
    });
});
