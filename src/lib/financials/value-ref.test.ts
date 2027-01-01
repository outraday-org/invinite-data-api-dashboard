import { describe, expect, it } from "vitest";

import type { V2FactResponse, V2FormulaProof } from "@/lib/api/types";

import { asReportedExplanation } from "./as-reported-explanation";
import { factExplanationModel, factIdText } from "./fact-explanation";
import { buildProofModel, exactScalarNumber, exactScalarText, formulaTerms, MAX_EXPRESSION_DEPTH, parseExactScalar } from "./formula-terms";
import { AAPL_MEMBER_DETAILED, SYNTHETIC_Q4_MEMBER_DETAILED, SYNTHETIC_TWO_AXIS_MEMBER_DETAILED } from "./member-fixtures";
import { V2_AS_REPORTED_ANNUAL_LOOKUP, V2_AS_REPORTED_Q4, V2_FACT, V2_STANDARDIZED_QUALITY_CASES } from "./v2-fixtures";
import { findValueSource, refMonths, refOfFactId, refOfMember, refOfOperand, refPeriodText, valueLookupOf } from "./value-ref";

const REVENUE = "RevenueFromContractWithCustomerExcludingAssessedTax";

const fy = { concept: REVENUE, dimensions: null, end: "2026-09-26", instant: null, start: "2025-09-28" };

const q3 = { concept: REVENUE, dimensions: null, end: "2026-06-27", instant: null, start: "2026-03-29" };

describe("value references", () => {
    it("reads a raw fact id, legacy member shape, and canonical FormulaOperand; an id without a start is an instant", () => {
        expect(refOfFactId(`320193|${REVENUE}|2025-09-28T00:00:00|2026-09-26T00:00:00|-|-`)).toMatchObject(fy);

        expect(refOfFactId("320193|Assets|-|2026-09-26T00:00:00|-|-")).toMatchObject({ concept: "Assets", dimensions: null, end: null, instant: "2026-09-26", start: null });

        expect(refOfFactId("is_revenue_q1")).toBeNull();

        expect(refOfMember({ concept: REVENUE, end_date: "2026-06-27", start_date: "2026-03-29" })).toEqual(q3);

        expect(refOfMember({ concept: null })).toBeNull();

        const q4Formula = V2_AS_REPORTED_Q4.data[0].statements.income_statement!.facts[`us-gaap:${REVENUE}`].formula!;

        expect(refOfOperand(q4Formula.operands[3])).toMatchObject(q3);

        // A standardized operand is a computed row, never a filing value: no "Open source value" link (FU3914).
        const standardized = { ...q4Formula.operands[3], source_id: "320193|is_net_income|ttm|2024|4" };

        expect(refOfOperand(standardized)).toBeNull();

        expect(refOfOperand({ ...q4Formula.operands[3], source_id: "320193|not-a-fact" })).toBeNull();

        expect(refPeriodText(fy)).toBe("Sep 28, 2025 – Sep 26, 2026");

        expect([refMonths(fy), refMonths(q3)]).toEqual([12, 3]);
    });

    it("finds a member's filing and element in the loaded rows using canonical quality === 'reported' (not derived)", () => {
        expect(findValueSource(V2_AS_REPORTED_Q4.data, q3)).toEqual({ accession: "0000320193-26-000020", elementId: "f-56" });

        expect(findValueSource(V2_AS_REPORTED_Q4.data, { ...q3, concept: `us-gaap:${REVENUE}` })).toEqual({ accession: "0000320193-26-000020", elementId: "f-56" });

        expect(findValueSource(V2_AS_REPORTED_Q4.data, { concept: REVENUE, dimensions: null, end: "2026-09-26", instant: null, start: "2026-06-28" })).toEqual({ accession: "0000320193-26-000026", elementId: null });

        expect(findValueSource(V2_AS_REPORTED_Q4.data, fy)).toBeNull();

        expect(findValueSource(V2_AS_REPORTED_ANNUAL_LOOKUP.data, fy)).toEqual({ accession: "0000320193-26-000026", elementId: "f-210" });
    });

    it("asks the period type of the member's length over the fiscal years around its end", () => {
        expect(valueLookupOf(fy)).toEqual({ fiscalYearGte: 2025, fiscalYearLte: 2027, period: "annual" });

        expect(valueLookupOf(q3)?.period).toBe("quarterly");

        expect(valueLookupOf({ concept: REVENUE, dimensions: null, end: "2026-06-27", instant: null, start: "2025-09-28" })?.period).toBe("ytd");

        expect(valueLookupOf({ concept: "Assets", dimensions: null, end: null, instant: "2026-06-27", start: null })?.period).toBe("quarterly");
    });
});

describe("canonical FormulaProof and formulaTerms", () => {
    it("renders validated AST terms with operand indices, operators, rounding, uncertainty, and exact strings", () => {
        const proof = V2_AS_REPORTED_Q4.data[0].statements.income_statement!.facts[`us-gaap:${REVENUE}`].formula!;

        const model = buildProofModel(proof);

        expect(model).not.toBeNull();

        expect(model?.expressionValid).toBe(true);

        expect(model?.result).toBe("114477000000");

        expect(model?.rounding).toEqual({ mode: "ROUND_HALF_EVEN", scale: 0 });

        expect(model?.uncertainty).toEqual({ disclosed_precision: -6, half_ulp_bound: "2000000", method: "residual_additive" });

        expect(formulaTerms(proof).map(term => (term.kind === "operand" ? term.member : term.text))).toEqual([0, "−", 1, "−", 2, "−", 3]);
    });

    it("preserves exact rational coefficients without floating-point loss and rejects non-finite or zero-denominator values", () => {
        expect(parseExactScalar({ denominator: "92", numerator: "365" })).toEqual({ denominator: "92", numerator: "365" });

        expect(exactScalarText({ denominator: "92", numerator: "365" })).toBe("365 / 92");

        expect(exactScalarNumber({ denominator: "92", numerator: "365" })).toBeCloseTo(365 / 92, 10);

        expect(parseExactScalar({ denominator: "0", numerator: "365" })).toBeNull();

        expect(parseExactScalar("NaN")).toBeNull();

        expect(parseExactScalar("Infinity")).toBeNull();
    });

    it("rejects unknown AST nodes, missing operand refs, non-finite constants, and depth overflow", () => {
        const base = V2_AS_REPORTED_Q4.data[0].statements.income_statement!.facts[`us-gaap:${REVENUE}`].formula!;

        const missingRef: NonNullable<V2FormulaProof> = { ...base, expression: { ref: "missing_operand" } };

        expect(buildProofModel(missingRef)).toMatchObject({ expressionValid: false, terms: [] });

        const badConst: NonNullable<V2FormulaProof> = { ...base, expression: { constant: "NaN", unit: "usd" } };

        expect(buildProofModel(badConst)).toMatchObject({ expressionValid: false, terms: [] });

        let deep: NonNullable<V2FormulaProof>["expression"] = { ref: "fy_2026" };

        for (let i = 0; i <= MAX_EXPRESSION_DEPTH; i += 1) {
            deep = { args: [deep, { constant: "1", unit: "usd" }], op: "add" };
        }

        expect(buildProofModel({ ...base, expression: deep })).toMatchObject({ expressionValid: false, terms: [] });
    });

    it("expands Standardized EPS through numerator adjustments, denominator, and nested filing inputs", () => {
        const sharesProof = V2_STANDARDIZED_QUALITY_CASES.data[0].statements.income_statement!.facts.is_basic_weighted_average_shares_outstanding.formula!;

        const epsFact: V2FactResponse = {
            ...V2_FACT,
            fact_id: "0000320193|is_diluted_eps|quarterly|2025|4",
            formula: {
                currency: "USD",
                expression: { args: [{ ref: "numerator" }, { ref: "denominator" }], op: "divide" },
                method: "eps_ratio",
                operands: [
                    {
                        accession: "0000320193-26-000026",
                        coefficient: null,
                        contribution: null,
                        currency: "USD",
                        effective_date: null,
                        form: "10-K",
                        issuer_cik: "0000320193",
                        nested_proof: {
                            currency: "USD",
                            expression: { args: [{ ref: "net_income" }, { ref: "pref_div" }], op: "subtract" },
                            method: "eps_numerator_adjusted",
                            operands: [
                                {
                                    accession: "0000320193-26-000026",
                                    coefficient: "1",
                                    contribution: "36000000000",
                                    currency: "USD",
                                    effective_date: null,
                                    form: "10-K",
                                    issuer_cik: "0000320193",
                                    normalized_value: "36000000000",
                                    period: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                                    precision: -6,
                                    quality: "reported",
                                    raw_value: "36000000000",
                                    ref: "net_income",
                                    scale: 6,
                                    sign_adjustment: "1",
                                    source_cell: { printed_text: "$36,000", scale: 6, table: "income_statement_0", version_ref: "0000320193-26-000026:primary" },
                                    source_id: "0000320193|NetIncomeLoss|2025-10-01|2025-12-31|-|-",
                                    source_kind: "xbrl",
                                    split_adjustment: "1",
                                    unit: "usd",
                                    unit_kind: "money",
                                },
                                {
                                    accession: "0000320193-26-000026",
                                    coefficient: "-1",
                                    contribution: "-500000000",
                                    currency: "USD",
                                    effective_date: null,
                                    form: "10-K",
                                    issuer_cik: "0000320193",
                                    normalized_value: "500000000",
                                    period: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                                    precision: -6,
                                    quality: "reported",
                                    raw_value: "500000000",
                                    ref: "pref_div",
                                    scale: 6,
                                    sign_adjustment: "1",
                                    source_cell: null,
                                    source_id: "0000320193|PreferredStockDividendsIncomeStatementImpact|2025-10-01|2025-12-31|-|-",
                                    source_kind: "xbrl",
                                    split_adjustment: "1",
                                    unit: "usd",
                                    unit_kind: "money",
                                },
                            ],
                            proof_status: "complete",
                            quality: "calculated",
                            reason_codes: [],
                            result: "35500000000",
                            rounding: { mode: "ROUND_HALF_EVEN", scale: 0 },
                            scale: 6,
                            source_kind: "calculation",
                            target: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                            uncertainty: { disclosed_precision: -6, half_ulp_bound: "1000000", method: "residual_additive" },
                            unit: "usd",
                            unit_kind: "money",
                            version: 1,
                        },
                        normalized_value: "35500000000",
                        period: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                        precision: -6,
                        quality: "calculated",
                        raw_value: "35500000000",
                        ref: "numerator",
                        scale: 6,
                        sign_adjustment: "1",
                        source_cell: null,
                        source_id: "0000320193|is_net_income_available_to_common|quarterly|2025|4",
                        source_kind: "calculation",
                        split_adjustment: "1",
                        unit: "usd",
                        unit_kind: "money",
                    },
                    {
                        accession: null,
                        coefficient: null,
                        contribution: null,
                        currency: null,
                        effective_date: null,
                        form: null,
                        issuer_cik: "0000320193",
                        nested_proof: sharesProof,
                        normalized_value: "1771358696",
                        period: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                        precision: -6,
                        quality: "estimated",
                        raw_value: "1771358696",
                        ref: "denominator",
                        scale: 6,
                        sign_adjustment: "1",
                        source_cell: null,
                        source_id: "0000320193|is_basic_weighted_average_shares_outstanding|quarterly|2025|4",
                        source_kind: "calculation",
                        split_adjustment: "1",
                        unit: "shares",
                        unit_kind: "shares",
                    },
                ],
                proof_status: "complete",
                quality: "estimated",
                reason_codes: ["inherited_estimate"],
                result: "20.04",
                rounding: { mode: "ROUND_HALF_EVEN", scale: 2 },
                scale: 0,
                source_kind: "calculation",
                target: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                uncertainty: { disclosed_precision: -2, half_ulp_bound: "0.01", method: "ratio_propagation" },
                unit: "usd/shares",
                unit_kind: "per_share",
                version: 1,
            },
            metric_id: "is_diluted_eps",
            proof_status: "complete",
            quality: "estimated",
            reason_codes: ["inherited_estimate"],
            selector: { as_of: "2026-02-01", filing: null, mode: "as_of" },
            source_kind: "calculation",
            unit: "usd/shares",
            value: 20.04,
        };

        const model = factExplanationModel(epsFact);

        expect(model.selector).toEqual({ as_of: "2026-02-01", filing: null, mode: "as_of" });

        expect(model.quality).toBe("estimated");

        expect(model.formulaTerms.map(term => (term.kind === "operand" ? term.refId : term.text))).toEqual(["numerator", "÷", "denominator"]);

        const [num, den] = model.operands;

        expect(num.nestedProof?.operands.map(o => o.ref)).toEqual(["net_income", "pref_div"]);

        expect(num.nestedProof?.operands[0].sourceCell?.printed_text).toBe("$36,000");

        expect(den.nestedProof?.method).toBe("period_average_residual");

        expect(den.nestedProof?.operands.map(o => o.days)).toEqual([365, 273]);

        expect(factIdText("not|a fact id")).toBeNull();
    });
});

describe("qualified member lineage", () => {
    it("matches a complete qualified, order-independent dimension set and never substitutes a total or another namespace", () => {
        const row = SYNTHETIC_TWO_AXIS_MEMBER_DETAILED.data[0];

        const member = row.statements.income_statement?.member_facts[0];

        if (!member) throw new Error("Missing synthetic two-axis member");

        const ref = {
            concept: member.concept,
            dimensions: [...member.dimensions].reverse(),
            end: row.period_end,
            instant: null,
            start: row.period_start,
        };

        expect(findValueSource([row], ref)).toEqual({ accession: member.accession, elementId: member.html_tag_id });

        expect(findValueSource([row], { ...ref, dimensions: ref.dimensions.slice(0, 1) })).toBeNull();

        expect(findValueSource([row], { ...ref, dimensions: ref.dimensions.map(d => ({ ...d, axis: d.axis.replace(/^.*?:/, "other:") })) })).toBeNull();

        expect(findValueSource([row], { ...ref, end: "2026-01-01" })).toBeNull();
    });

    it("validates and preserves raw qualifiers, source_cell, and unresolved operands without alias lookup", () => {
        const fact = SYNTHETIC_Q4_MEMBER_DETAILED.data[0].statements.income_statement?.member_facts[0];

        if (!fact || fact.value === null) throw new Error("Missing computed member fixture");

        const model = asReportedExplanation(fact.concept, { ...fact, value: fact.value });

        expect(model.quality).toBe("calculated");

        expect(model.proof?.sourceKind).toBe("calculation");

        expect(model.proof?.result).toBe("70");

        const [fyProducts, q1Products, q2Unresolved] = model.operands;

        expect(q1Products.valueRef?.dimensions).toEqual([
            { axis: "alias:ConsolidationItemsAxis", member: "alias:OperatingSegmentsMember" },
            { axis: "alias:Axis", member: "alias:Products" },
        ]);

        expect(q1Products.sourceCell?.printed_text).toBe("20");

        expect(findValueSource([], q1Products.valueRef!)).toEqual({ accession: "0000000001-26-000001", elementId: null });

        expect(findValueSource([], fyProducts.valueRef!)).toEqual({ accession: "0000000001-26-000002", elementId: null });

        expect(findValueSource(AAPL_MEMBER_DETAILED.data, q2Unresolved.valueRef!)).toBeNull();

        expect(valueLookupOf(q2Unresolved.valueRef!)).toBeNull();
    });
});
