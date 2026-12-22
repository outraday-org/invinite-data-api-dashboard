/**
 * Trimmed v2 Financials + Metrics + Offering answers (tests only), in the shapes of the pinned 20.0.0 contract
 * (`invinite-data-api` reference/openapi.json, Task 41).
 */
import type {
    FinancialFilingsResponse,
    V2AsReportedDetailedResponse,
    V2AsReportedPresentationResponse,
    V2AsReportedResponse,
    V2CagrResponse,
    V2FactPlacesResponse,
    V2FactResponse,
    V2FinancialVintagesResponse,
    V2GrowthResponse,
    V2IpoFinancials,
    V2RatiosResponse,
    V2SegmentsDetailedResponse,
    V2SegmentsResponse,
    V2StandardizedDetailedResponse,
    V2StandardizedResponse,
} from "@/lib/api/types";

const company = { cik: "0000320193", ticker: "AAPL" };

const coordinates = (fiscalYear: number, fiscalQuarter: number, periodEnd: string) => ({
    calendar_quarter: Number(periodEnd.slice(5, 7)) <= 3 ? 1 : Number(periodEnd.slice(5, 7)) <= 6 ? 2 : Number(periodEnd.slice(5, 7)) <= 9 ? 3 : 4,
    calendar_year: Number(periodEnd.slice(0, 4)),
    company,
    fiscal_quarter: fiscalQuarter,
    fiscal_year: fiscalYear,
    period: "quarterly" as const,
    period_end: periodEnd,
    period_start: null,
});

const source = (accession: string, restated = false, isPreliminary = false) => ({ accession, filed_at: "2026-08-01T20:30:00Z", form: "10-Q", is_preliminary: isPreliminary, restated });

const usdReported = (value: number) => ({
    currency: "USD",
    proof_status: "complete" as const,
    quality: "reported" as const,
    reason_codes: [] as Array<string>,
    scale: 6,
    source_kind: "xbrl" as const,
    unit: "usd",
    unit_kind: "money" as const,
    value,
});

const usdCalculated = (value: number) => ({
    currency: "USD",
    proof_status: "complete" as const,
    quality: "calculated" as const,
    reason_codes: [] as Array<string>,
    scale: 6,
    source_kind: "calculation" as const,
    unit: "usd",
    unit_kind: "money" as const,
    value,
});

export const V2_STANDARDIZED: V2StandardizedResponse = {
    data: [
        {
            ...coordinates(2026, 3, "2026-06-27"),
            currency: "USD",
            source: source("0000320193-26-000073"),
            statements: {
                income_statement: {
                    facts: {
                        is_net_income: usdReported(23_434_000_000),
                        is_total_revenue: usdReported(94_036_000_000),
                    },
                },
            },
        },
        {
            ...coordinates(2026, 2, "2026-03-28"),
            currency: "USD",
            source: source("0000320193-26-000052", true),
            statements: {
                income_statement: {
                    facts: {
                        is_total_revenue: usdReported(95_359_000_000),
                    },
                },
            },
        },
    ],
    has_more: true,
    meta: { basis: "standardized", coverage: { state: "complete", through: "2026-06-27" }, currency: "USD", point_in_time: null },
    next_cursor: "eyJ2IjoyfQ",
};

export const V2_STANDARDIZED_PENDING: V2StandardizedResponse = {
    data: [],
    has_more: false,
    meta: { basis: "standardized", coverage: { retry_after_s: 60, state: "pending", through: null }, currency: null, point_in_time: null },
    next_cursor: null,
};

const NET_INCOME_Q4_PROOF = {
    currency: "USD",
    expression: {
        args: [
            { ref: "fy_net_income" },
            { ref: "ytd_9m_net_income" },
        ],
        op: "subtract" as const,
    },
    method: "residual_additive",
    operands: [
        {
            accession: "0000320193-26-000026",
            coefficient: "1",
            contribution: "93736000000",
            currency: "USD",
            effective_date: null,
            form: "10-K",
            issuer_cik: "0000320193",
            normalized_value: "93736000000",
            period: { days: 364, end_date: "2026-09-26", start_date: "2025-09-28" },
            precision: -6,
            quality: "reported" as const,
            raw_value: "93736000000",
            ref: "fy_net_income",
            scale: 6,
            sign_adjustment: "1",
            source_cell: null,
            source_id: "320193|us-gaap:NetIncomeLoss|2025-09-28|2026-09-26",
            source_kind: "xbrl" as const,
            split_adjustment: "1",
            unit: "usd",
            unit_kind: "money" as const,
        },
        {
            accession: "0000320193-26-000020",
            coefficient: "-1",
            contribution: "-70302000000",
            currency: "USD",
            effective_date: null,
            form: "10-Q",
            issuer_cik: "0000320193",
            normalized_value: "70302000000",
            period: { days: 273, end_date: "2026-06-27", start_date: "2025-09-28" },
            precision: -6,
            quality: "reported" as const,
            raw_value: "70302000000",
            ref: "ytd_9m_net_income",
            scale: 6,
            sign_adjustment: "1",
            source_cell: null,
            source_id: "320193|us-gaap:NetIncomeLoss|2025-09-28|2026-06-27",
            source_kind: "xbrl" as const,
            split_adjustment: "1",
            unit: "usd",
            unit_kind: "money" as const,
        },
    ],
    proof_status: "complete" as const,
    quality: "calculated" as const,
    reason_codes: [] as Array<string>,
    result: "23434000000",
    rounding: { mode: "ROUND_HALF_EVEN" as const, scale: 0 },
    scale: 6,
    source_kind: "calculation" as const,
    target: { days: 91, end_date: "2026-09-26", start_date: "2026-06-28" },
    uncertainty: { disclosed_precision: -6, half_ulp_bound: "500000", method: "residual_additive" },
    unit: "usd",
    unit_kind: "money" as const,
    version: 1 as const,
};

export const V2_AS_REPORTED_DETAILED: V2AsReportedDetailedResponse = {
    data: [
        {
            ...coordinates(2026, 3, "2026-06-27"),
            currency: "USD",
            source: source("0000320193-26-000073"),
            statements: {
                income_statement: {
                    facts: {
                        "us-gaap:NetIncomeLoss": {
                            ...usdCalculated(23_434_000_000),
                            accession: null,
                            company_label: "Net income",
                            decimals: -6,
                            formula: NET_INCOME_Q4_PROOF,
                            html_tag_id: null,
                            label: "Net Income (Loss)",
                            original_accession: null,
                            original_filing_date: null,
                            original_label: null,
                            original_value: null,
                            source_cell: null,
                            split_factor: null,
                            value_as_reported: null,
                        },
                        "us-gaap:Revenues": {
                            ...usdReported(94_036_000_000),
                            accession: "0000320193-26-000073",
                            company_label: null,
                            decimals: -6,
                            formula: null,
                            html_tag_id: "f-12",
                            label: "Revenues",
                            original_accession: null,
                            original_filing_date: null,
                            original_label: null,
                            original_value: null,
                            source_cell: null,
                            split_factor: null,
                            value_as_reported: null,
                        },
                    },
                    member_facts: [],
                },
            },
        },
    ],
    has_more: false,
    meta: { basis: "as_reported", currency: "USD", point_in_time: null },
    next_cursor: null,
};

const REVENUE = "RevenueFromContractWithCustomerExcludingAssessedTax";

const reportedFact = (value: number, accession: null | string, htmlTagId: null | string, calculated = false) => ({
    ...(calculated ? usdCalculated(value) : usdReported(value)),
    accession,
    company_label: "Total net sales",
    decimals: -6,
    formula: null,
    html_tag_id: htmlTagId,
    label: "Revenue",
    original_accession: null,
    original_filing_date: null,
    original_label: null,
    original_value: null,
    source_cell: null,
    split_factor: null,
    value_as_reported: null,
});

const revenueOperand = (
    ref: string,
    start: string,
    end: string,
    days: number,
    value: number,
    coefficient: string,
    contribution: string,
    accession: string,
    form: string,
) => ({
    accession,
    coefficient,
    contribution,
    currency: "USD",
    effective_date: null,
    form,
    issuer_cik: "0000320193",
    normalized_value: String(value),
    period: { days, end_date: end, start_date: start },
    precision: -6,
    quality: "reported" as const,
    raw_value: String(value),
    ref,
    scale: 6,
    sign_adjustment: "1",
    source_cell: null,
    source_id: `320193|${REVENUE}|${start}|${end}`,
    source_kind: "xbrl" as const,
    split_adjustment: "1",
    unit: "usd",
    unit_kind: "money" as const,
});

/**
 * As-reported detailed, quarterly (AAPL FY2026 Q4 computed as FY − Q1 − Q2 − Q3 with canonical FormulaProof),
 * plus filed Q3 so the Q3 operand resolves without a request.
 */
export const V2_AS_REPORTED_Q4: V2AsReportedDetailedResponse = {
    data: [
        {
            ...coordinates(2026, 4, "2026-09-26"),
            currency: "USD",
            period_start: "2026-06-28",
            source: { ...source("0000320193-26-000026"), form: "10-K" },
            statements: {
                income_statement: {
                    facts: {
                        [`us-gaap:${REVENUE}`]: {
                            ...reportedFact(114_477_000_000, "0000320193-26-000026", null, true),
                            formula: {
                                currency: "USD",
                                expression: {
                                    args: [
                                        {
                                            args: [
                                                {
                                                    args: [{ ref: "fy_2026" }, { ref: "q1_2026" }],
                                                    op: "subtract",
                                                },
                                                { ref: "q2_2026" },
                                            ],
                                            op: "subtract",
                                        },
                                        { ref: "q3_2026" },
                                    ],
                                    op: "subtract",
                                },
                                method: "residual_additive",
                                operands: [
                                    revenueOperand("fy_2026", "2025-09-28", "2026-09-26", 364, 478_834_000_000, "1", "478834000000", "0000320193-26-000026", "10-K"),
                                    revenueOperand("q1_2026", "2025-09-28", "2025-12-27", 91, 143_756_000_000, "-1", "-143756000000", "0000320193-26-000007", "10-Q"),
                                    revenueOperand("q2_2026", "2025-12-28", "2026-03-28", 91, 111_184_000_000, "-1", "-111184000000", "0000320193-26-000014", "10-Q"),
                                    revenueOperand("q3_2026", "2026-03-29", "2026-06-27", 91, 109_417_000_000, "-1", "-109417000000", "0000320193-26-000020", "10-Q"),
                                ],
                                proof_status: "complete",
                                quality: "calculated",
                                reason_codes: [],
                                result: "114477000000",
                                rounding: { mode: "ROUND_HALF_EVEN", scale: 0 },
                                scale: 6,
                                source_kind: "calculation",
                                target: { days: 91, end_date: "2026-09-26", start_date: "2026-06-28" },
                                uncertainty: { disclosed_precision: -6, half_ulp_bound: "2000000", method: "residual_additive" },
                                unit: "usd",
                                unit_kind: "money",
                                version: 1,
                            },
                        },
                    },
                    member_facts: [],
                },
            },
        },
        {
            ...coordinates(2026, 3, "2026-06-27"),
            currency: "USD",
            period_start: "2026-03-29",
            source: source("0000320193-26-000020"),
            statements: { income_statement: { facts: { [`us-gaap:${REVENUE}`]: reportedFact(109_417_000_000, "0000320193-26-000020", "f-56") }, member_facts: [] } },
        },
    ],
    has_more: true,
    meta: { basis: "as_reported", currency: "USD", point_in_time: null },
    next_cursor: "eyJ2IjozfQ",
};

/** The annual as-reported detailed rows a member lookup asks (FY2026 filed in the 10-K at its element). */
export const V2_AS_REPORTED_ANNUAL_LOOKUP: V2AsReportedDetailedResponse = {
    data: [
        {
            ...coordinates(2026, 4, "2026-09-26"),
            currency: "USD",
            period: "annual",
            period_start: "2025-09-28",
            source: { ...source("0000320193-26-000026"), form: "10-K" },
            statements: { income_statement: { facts: { [`us-gaap:${REVENUE}`]: reportedFact(478_834_000_000, "0000320193-26-000026", "f-210") }, member_facts: [] } },
        },
    ],
    has_more: false,
    meta: { basis: "as_reported", currency: "USD", point_in_time: null },
    next_cursor: null,
};

export const V2_AS_REPORTED_PRESENTATION: V2AsReportedPresentationResponse = {
    data: [
        {
            ...coordinates(2026, 3, "2026-06-27"),
            currency: "USD",
            source: source("0000320193-26-000073"),
            statements: {
                income_statement: {
                    facts: [
                        {
                            ...usdReported(94_036_000_000),
                            children: [
                                { ...usdReported(66_000_000_000), concept: "us-gaap:ProductRevenue", depth: 1, key: "us-gaap:ProductRevenue", label: "Products" },
                                { ...usdReported(28_036_000_000), concept: "us-gaap:ServiceRevenue", depth: 1, key: "us-gaap:ServiceRevenue", label: "Services" },
                            ],
                            concept: "us-gaap:Revenues",
                            depth: 0,
                            is_total: true,
                            key: "us-gaap:Revenues",
                            label: "Total net sales",
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: { basis: "as_reported", currency: "USD", point_in_time: null },
    next_cursor: null,
};

export const V2_RATIOS: V2RatiosResponse = {
    data: [
        {
            ...coordinates(2026, 3, "2026-06-27"),
            quality: { debt_to_equity: "calculated", gross_margin_pct: "calculated" },
            ratios: { leverage: { debt_to_equity: 1.87 }, profitability: { gross_margin_pct: 46.9 } },
            reason_codes: {},
        },
        {
            ...coordinates(2026, 2, "2026-03-28"),
            quality: { gross_margin_pct: "estimated" },
            ratios: { profitability: { gross_margin_pct: 47.1 } },
            reason_codes: { gross_margin_pct: ["inherited_estimate"] },
        },
    ],
    has_more: false,
    meta: { coverage: { state: "complete" } },
    next_cursor: null,
};

export const V2_GROWTH: V2GrowthResponse = {
    data: [
        { ...coordinates(2026, 3, "2026-06-27"), basis: "yoy", facts: { is_total_revenue: 0.096 }, quality: { is_total_revenue: "calculated" }, reason_codes: {} },
        { ...coordinates(2026, 3, "2026-06-27"), basis: "qoq", facts: { is_total_revenue: -0.014 }, quality: { is_total_revenue: "calculated" }, reason_codes: {} },
        { ...coordinates(2026, 2, "2026-03-28"), basis: "yoy", facts: { is_total_revenue: 0.081 }, quality: { is_total_revenue: null }, reason_codes: { is_total_revenue: ["incomplete_proof"] } },
    ],
    has_more: true,
    meta: {},
    next_cursor: "eyJ2IjozfQ",
};

export const V2_CAGR: V2CagrResponse = {
    data: [
        { ...coordinates(2025, 4, "2025-09-27"), facts: { is_total_revenue: 0.087 }, horizon: 3, period: "annual", quality: { is_total_revenue: "calculated" }, reason_codes: {} },
        { ...coordinates(2025, 4, "2025-09-27"), facts: { is_total_revenue: 0.112 }, horizon: 10, period: "annual", quality: { is_total_revenue: "estimated" }, reason_codes: { is_total_revenue: ["inherited_estimate"] } },
    ],
    has_more: false,
    meta: {},
    next_cursor: null,
};

const CAGR_START = { fact_id: "selected-start-fact", fiscal_quarter: 4, fiscal_year: 2020, unit: "USD", value: 100 };

const CAGR_END = { fact_id: "selected-end-fact", fiscal_quarter: 4, fiscal_year: 2025, unit: "USD", value: 50 };

/** Every candidate outcome, raw amounts/units, diagnostic-only metrics and legacy numeric unknowns (explicit null quality). */
export const V2_CAGR_CALCULATIONS: V2CagrResponse = {
    data: [{
        ...coordinates(2025, 4, "2025-09-27"),
        calculations: {
            computed_negative: { end: CAGR_END, start: CAGR_START, status: "computed", value: -0.1 },
            computed_zero: { end: CAGR_START, start: CAGR_START, status: "computed", value: 0 },
            history: { end: CAGR_END, start: CAGR_START, status: "history_break" },
            invalid: { end: { ...CAGR_END, unit: "shares" }, invalid: ["start", "end"], start: CAGR_START, status: "invalid_input" },
            legacy: { status: "not_evaluated" },
            missing: { end: CAGR_END, missing: ["start"], start: { ...CAGR_START, fact_id: null, unit: null, value: null }, status: "missing_input" },
            negative: { end: { ...CAGR_END, value: -50 }, start: { ...CAGR_START, value: -100 }, status: "negative_endpoints" },
            numeric: { end: CAGR_END, start: CAGR_START, status: "numeric_error" },
            sign_down: { direction: "positive_to_negative", end: { ...CAGR_END, value: -50 }, start: CAGR_START, status: "sign_change" },
            sign_up: { direction: "negative_to_positive", end: CAGR_END, start: { ...CAGR_START, value: -100 }, status: "sign_change" },
            zero: { end: CAGR_END, start: { ...CAGR_START, value: 0 }, status: "zero_endpoint" },
        },
        facts: { computed_negative: -0.1, computed_zero: 0, legacy: -0.05, legacy_without_metadata: 0.02 },
        horizon: 5,
        period: "annual",
        quality: {
            computed_negative: "calculated",
            computed_zero: "calculated",
            legacy: null,
            legacy_without_metadata: null,
        },
        reason_codes: {
            legacy: ["not_evaluated"],
            legacy_without_metadata: ["insufficient_evidence"],
        },
    }],
    has_more: false,
    meta: {},
    next_cursor: null,
};

export const V2_SEGMENTS: V2SegmentsResponse = {
    data: [
        {
            ...coordinates(2026, 3, "2026-06-27"),
            dimensions: [{ axis: "srt:ProductOrServiceAxis", member: "aapl:IPhoneMember" }],
            metric_id: "is_total_revenue",
            segment_id: "seg_revenue_product",
            value: 44_582_000_000,
        },
        {
            ...coordinates(2026, 3, "2026-06-27"),
            dimensions: [{ axis: "us-gaap:StatementBusinessSegmentsAxis", member: "aapl:AmericasSegmentMember" }],
            metric_id: "is_total_revenue",
            segment_id: "seg_revenue_business_segment",
            value: 41_198_000_000,
        },
        {
            ...coordinates(2026, 2, "2026-03-28"),
            dimensions: [{ axis: "srt:ProductOrServiceAxis", member: "aapl:IPhoneMember" }],
            metric_id: "is_total_revenue",
            segment_id: "seg_revenue_product",
            value: 46_841_000_000,
        },
    ],
    has_more: false,
    meta: { coverage: { state: "complete" } },
    next_cursor: null,
};

/** A point-in-time answer (`as_of=2026-05-01`): `meta.point_in_time` names the selector. */
export const V2_STANDARDIZED_AS_OF: V2StandardizedResponse = {
    ...V2_STANDARDIZED,
    has_more: false,
    meta: { ...V2_STANDARDIZED.meta, point_in_time: { as_of: "2026-05-01", filing: null } },
    next_cursor: null,
};

const FACT_ID = "320193|is_total_revenue|quarterly|2026|3";

/** The standardized detailed view: each value carries its fact id and canonical proof metadata. */
export const V2_STANDARDIZED_DETAILED: V2StandardizedDetailedResponse = {
    data: [
        {
            ...coordinates(2026, 3, "2026-06-27"),
            currency: "USD",
            source: source("0000320193-26-000073"),
            statements: {
                income_statement: {
                    facts: {
                        is_total_revenue: {
                            ...usdReported(94_036_000_000),
                            accession: "0000320193-26-000073",
                            fact_id: FACT_ID,
                            formula: null,
                            html_tag_id: "f-76",
                            parent_id: null,
                            source_cell: null,
                            split_factor: null,
                            value_as_reported: null,
                        },
                    },
                },
            },
        },
    ],
    has_more: false,
    meta: { basis: "standardized", coverage: { state: "complete", through: "2026-06-27" }, currency: "USD", point_in_time: null },
    next_cursor: null,
};

/**
 * Standardized detailed quality matrix aligned with Task 11 `period_math.json` (`readme_worked_example_365_273_92`):
 * includes reported, calculated, estimated (duration-weighted Q4 shares), and explicit null quality (unknown source).
 */
export const V2_STANDARDIZED_QUALITY_CASES: V2StandardizedDetailedResponse = {
    data: [
        {
            ...coordinates(2025, 4, "2025-12-31"),
            company: { cik: "0000001004", ticker: "EXMP" },
            currency: "USD",
            period_start: "2025-10-01",
            source: { ...source("0001004-26-000001"), form: "10-K" },
            statements: {
                income_statement: {
                    facts: {
                        is_basic_weighted_average_shares_outstanding: {
                            accession: "0001004-26-000001",
                            currency: null,
                            fact_id: "1004|is_basic_weighted_average_shares_outstanding|quarterly|2025|4",
                            formula: {
                                currency: null,
                                expression: {
                                    args: [
                                        {
                                            args: [
                                                {
                                                    args: [{ ref: "fy_2025" }, { constant: "365", unit: "days" }],
                                                    op: "multiply",
                                                },
                                                {
                                                    args: [{ ref: "ytd_9m_2025" }, { constant: "273", unit: "days" }],
                                                    op: "multiply",
                                                },
                                            ],
                                            op: "subtract",
                                        },
                                        { constant: "92", unit: "days" },
                                    ],
                                    op: "divide",
                                },
                                method: "period_average_residual",
                                operands: [
                                    {
                                        accession: "0001004-26-000001",
                                        coefficient: "365/92",
                                        contribution: "7157173913.043478260869565217",
                                        currency: null,
                                        effective_date: null,
                                        form: "10-K",
                                        issuer_cik: "1004",
                                        normalized_value: "1804000000",
                                        period: { days: 365, end_date: "2025-12-31", start_date: "2025-01-01" },
                                        precision: -6,
                                        quality: "reported",
                                        raw_value: "1804000000",
                                        ref: "fy_2025",
                                        scale: 6,
                                        sign_adjustment: "1",
                                        source_cell: null,
                                        source_id: "1004|is_basic_weighted_average_shares_outstanding|annual|2025|4",
                                        source_kind: "xbrl",
                                        split_adjustment: "1",
                                        unit: "shares",
                                        unit_kind: "shares",
                                    },
                                    {
                                        accession: "0001004-25-000003",
                                        coefficient: "-273/92",
                                        contribution: "-5385815217.391304347826086957",
                                        currency: null,
                                        effective_date: null,
                                        form: "10-Q",
                                        issuer_cik: "1004",
                                        normalized_value: "1815000000",
                                        period: { days: 273, end_date: "2025-09-30", start_date: "2025-01-01" },
                                        precision: -6,
                                        quality: "reported",
                                        raw_value: "1815000000",
                                        ref: "ytd_9m_2025",
                                        scale: 6,
                                        sign_adjustment: "1",
                                        source_cell: null,
                                        source_id: "1004|is_basic_weighted_average_shares_outstanding|ytd|2025|3",
                                        source_kind: "xbrl",
                                        split_adjustment: "1",
                                        unit: "shares",
                                        unit_kind: "shares",
                                    },
                                ],
                                proof_status: "complete",
                                quality: "estimated",
                                reason_codes: ["estimated_residual_average_shares"],
                                result: "1771358696",
                                rounding: { mode: "ROUND_HALF_EVEN", scale: 0 },
                                scale: 6,
                                source_kind: "calculation",
                                target: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                                uncertainty: { disclosed_precision: -6, half_ulp_bound: "3467391.304347826087", method: "period_average_residual" },
                                unit: "shares",
                                unit_kind: "shares",
                                version: 1,
                            },
                            html_tag_id: null,
                            parent_id: null,
                            proof_status: "complete",
                            quality: "estimated",
                            reason_codes: ["estimated_residual_average_shares"],
                            scale: 6,
                            source_cell: null,
                            source_kind: "calculation",
                            split_factor: null,
                            unit: "shares",
                            unit_kind: "shares",
                            value: 1_771_358_696,
                            value_as_reported: null,
                        },
                        is_other_operating_income: {
                            accession: null,
                            currency: null,
                            fact_id: "1004|is_other_operating_income|quarterly|2025|4",
                            formula: null,
                            html_tag_id: null,
                            parent_id: null,
                            proof_status: "unavailable",
                            quality: null,
                            reason_codes: ["insufficient_evidence"],
                            scale: null,
                            source_cell: null,
                            source_kind: null,
                            split_factor: null,
                            unit: null,
                            unit_kind: "unknown",
                            value: 4_200_000,
                            value_as_reported: null,
                        },
                    },
                },
            },
        },
    ],
    has_more: false,
    meta: { basis: "standardized", coverage: { state: "complete", through: "2025-12-31" }, currency: "USD", point_in_time: null },
    next_cursor: null,
};

/**
 * Foreign IFRS EUR Q4 fixture aligned with Task 11 `additive_loss_accepted_eur_html_6k`:
 * FY (20-F XBRL) minus 9M (reviewed 6-K HTML with source_cell and HTML unit evidence).
 */
export const V2_FOREIGN_HTML_6K: V2StandardizedDetailedResponse = {
    data: [
        {
            ...coordinates(2024, 4, "2024-12-31"),
            company: { cik: "0001639920", ticker: "SPOT" },
            currency: "EUR",
            period_start: "2024-10-01",
            source: { ...source("0001639920-25-000010"), form: "20-F" },
            statements: {
                income_statement: {
                    facts: {
                        is_net_income: {
                            accession: "0001639920-25-000010",
                            currency: "EUR",
                            fact_id: "1639920|is_net_income|quarterly|2024|4",
                            formula: {
                                currency: "EUR",
                                expression: {
                                    args: [{ ref: "fy_2024" }, { ref: "ytd_9m_2024" }],
                                    op: "subtract",
                                },
                                method: "residual_additive",
                                operands: [
                                    {
                                        accession: "0001639920-25-000010",
                                        coefficient: "1",
                                        contribution: "-150000000",
                                        currency: "EUR",
                                        effective_date: null,
                                        form: "20-F",
                                        issuer_cik: "1639920",
                                        normalized_value: "-150000000",
                                        period: { days: 366, end_date: "2024-12-31", start_date: "2024-01-01" },
                                        precision: -6,
                                        quality: "reported",
                                        raw_value: "-150000000",
                                        ref: "fy_2024",
                                        scale: 6,
                                        sign_adjustment: "1",
                                        source_cell: null,
                                        source_id: "1639920|is_net_income|annual|2024|4",
                                        source_kind: "xbrl",
                                        split_adjustment: "1",
                                        unit: "eur",
                                        unit_kind: "money",
                                    },
                                    {
                                        accession: "0001639920-24-000033",
                                        coefficient: "-1",
                                        contribution: "90000000",
                                        currency: "EUR",
                                        effective_date: null,
                                        form: "6-K",
                                        issuer_cik: "1639920",
                                        normalized_value: "-90000000",
                                        period: { days: 274, end_date: "2024-09-30", start_date: "2024-01-01" },
                                        precision: -6,
                                        quality: "reported",
                                        raw_value: "-90000000",
                                        ref: "ytd_9m_2024",
                                        scale: 6,
                                        sign_adjustment: "1",
                                        source_cell: {
                                            column: "Nine Months Ended September 30, 2024",
                                            printed_text: "(90)",
                                            row: "Net loss attributable to owners of the parent",
                                            scale: 6,
                                            table: "income_statement_0",
                                            version_ref: "0001639920-24-000033:ex99_1",
                                        },
                                        source_id: "1639920|html:income_statement:net_income|ytd|2024|3",
                                        source_kind: "html",
                                        split_adjustment: "1",
                                        unit: "eur",
                                        unit_kind: "money",
                                    },
                                ],
                                proof_status: "complete",
                                quality: "calculated",
                                reason_codes: [],
                                result: "-60000000",
                                rounding: { mode: "ROUND_HALF_EVEN", scale: 0 },
                                scale: 6,
                                source_kind: "calculation",
                                target: { days: 92, end_date: "2024-12-31", start_date: "2024-10-01" },
                                uncertainty: { disclosed_precision: -6, half_ulp_bound: "1000000", method: "residual_additive" },
                                unit: "eur",
                                unit_kind: "money",
                                version: 1,
                            },
                            html_tag_id: null,
                            parent_id: null,
                            proof_status: "complete",
                            quality: "calculated",
                            reason_codes: [],
                            scale: 6,
                            source_cell: null,
                            source_kind: "calculation",
                            split_factor: null,
                            unit: "eur",
                            unit_kind: "money",
                            value: -60_000_000,
                            value_as_reported: null,
                        },
                    },
                },
            },
        },
    ],
    has_more: false,
    meta: { basis: "standardized", coverage: { state: "complete", through: "2024-12-31" }, currency: "EUR", point_in_time: null },
    next_cursor: null,
};

/**
 * Expanded-scope Pre-IPO offering fixture (`getIpoFinancials`):
 * - F-1/A availability with IFRS EUR HTML units and `source_cell`
 * - Nested registration proof (`FormulaOperand.nested_proof`) for derived Q4 basic EPS
 * - Explicit unknown source (`quality: null`, `source_kind: null`, `proof_status: "unavailable"`)
 */
export const V2_IPO_F1_FINANCIALS: V2IpoFinancials = {
    coverage_gaps: [],
    meta: {
        coverage: { state: "complete" },
        selector: {
            as_of: null,
            basis: "standardized",
            filing: "0001999001-26-000002",
            mode: "filing",
            reported_only: false,
            with_formula: true,
        },
    },
    periods: [
        {
            basis: "standardized",
            contributing_accessions: ["0001999001-26-000002"],
            currency: "EUR",
            derived_period_kind: "quarter",
            duration_months: 3,
            facts: [
                {
                    accounting_standard: "ifrs",
                    audit_status: "unaudited",
                    concept: "is_total_revenue",
                    currency: "EUR",
                    formula: null,
                    label: "Revenue",
                    metric_id: "is_total_revenue",
                    native_end: null,
                    native_start: null,
                    parent_attribution: "consolidated",
                    period_basis: "interim",
                    proof_status: "complete",
                    quality: "reported",
                    reason_codes: [],
                    scale: 6,
                    source_cell: {
                        column: "Three Months Ended Dec 31, 2025",
                        printed_text: "€125.4",
                        row: "Revenue",
                        scale: 6,
                        table: "f1_income_statement_0",
                        version_ref: "0001999001-26-000002:primary_html",
                    },
                    source_kind: "html",
                    unit: "EUR",
                    unit_kind: "money",
                    value: "125400000",
                },
                {
                    accounting_standard: "ifrs",
                    audit_status: "unaudited",
                    concept: "is_basic_eps",
                    currency: "EUR",
                    formula: {
                        currency: "EUR",
                        expression: {
                            args: [{ ref: "q4_net_income" }, { ref: "q4_weighted_shares" }],
                            op: "divide",
                        },
                        method: "basic_eps",
                        operands: [
                            {
                                accession: "0001999001-26-000002",
                                coefficient: null,
                                contribution: null,
                                currency: "EUR",
                                effective_date: null,
                                form: "F-1/A",
                                issuer_cik: "0001999001",
                                normalized_value: "18000000",
                                period: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                                precision: -6,
                                quality: "reported",
                                raw_value: "18000000",
                                ref: "q4_net_income",
                                scale: 6,
                                sign_adjustment: "1",
                                source_cell: {
                                    column: "Three Months Ended Dec 31, 2025",
                                    printed_text: "€18.0",
                                    row: "Profit for the period",
                                    scale: 6,
                                    table: "f1_income_statement_0",
                                    version_ref: "0001999001-26-000002:primary_html",
                                },
                                source_id: "reg:0001999001-26-000002:is_net_income:2025-10-01:2025-12-31",
                                source_kind: "html",
                                split_adjustment: "1",
                                unit: "EUR",
                                unit_kind: "money",
                            },
                            {
                                accession: "0001999001-26-000002",
                                coefficient: null,
                                contribution: null,
                                currency: null,
                                effective_date: null,
                                form: "F-1/A",
                                issuer_cik: "0001999001",
                                nested_proof: {
                                    currency: null,
                                    expression: {
                                        args: [
                                            {
                                                args: [
                                                    { args: [{ ref: "fy_shares" }, { constant: "365", unit: "days" }], op: "multiply" },
                                                    { args: [{ ref: "ytd_9m_shares" }, { constant: "273", unit: "days" }], op: "multiply" },
                                                ],
                                                op: "subtract",
                                            },
                                            { constant: "92", unit: "days" },
                                        ],
                                        op: "divide",
                                    },
                                    method: "period_average_residual",
                                    operands: [
                                        {
                                            accession: "0001999001-26-000002",
                                            coefficient: "365/92",
                                            contribution: "158695652.173913043478260870",
                                            currency: null,
                                            effective_date: null,
                                            form: "F-1/A",
                                            issuer_cik: "0001999001",
                                            normalized_value: "40000000",
                                            period: { days: 365, end_date: "2025-12-31", start_date: "2025-01-01" },
                                            precision: -3,
                                            quality: "reported",
                                            raw_value: "40000000",
                                            ref: "fy_shares",
                                            scale: 3,
                                            sign_adjustment: "1",
                                            source_cell: {
                                                column: "Year Ended Dec 31, 2025",
                                                printed_text: "40,000",
                                                row: "Weighted-average ordinary shares",
                                                scale: 3,
                                                table: "f1_income_statement_0",
                                                version_ref: "0001999001-26-000002:primary_html",
                                            },
                                            source_id: "reg:0001999001-26-000002:shares:2025-01-01:2025-12-31",
                                            source_kind: "html",
                                            split_adjustment: "1",
                                            unit: "shares",
                                            unit_kind: "shares",
                                        },
                                        {
                                            accession: "0001999001-26-000002",
                                            coefficient: "-273/92",
                                            contribution: "-118695652.173913043478260870",
                                            currency: null,
                                            effective_date: null,
                                            form: "F-1/A",
                                            issuer_cik: "0001999001",
                                            normalized_value: "40000000",
                                            period: { days: 273, end_date: "2025-09-30", start_date: "2025-01-01" },
                                            precision: -3,
                                            quality: "reported",
                                            raw_value: "40000000",
                                            ref: "ytd_9m_shares",
                                            scale: 3,
                                            sign_adjustment: "1",
                                            source_cell: {
                                                column: "Nine Months Ended Sep 30, 2025",
                                                printed_text: "40,000",
                                                row: "Weighted-average ordinary shares",
                                                scale: 3,
                                                table: "f1_income_statement_0",
                                                version_ref: "0001999001-26-000002:primary_html",
                                            },
                                            source_id: "reg:0001999001-26-000002:shares:2025-01-01:2025-09-30",
                                            source_kind: "html",
                                            split_adjustment: "1",
                                            unit: "shares",
                                            unit_kind: "shares",
                                        },
                                    ],
                                    proof_status: "complete",
                                    quality: "estimated",
                                    reason_codes: ["estimated_residual_average_shares"],
                                    result: "40000000",
                                    rounding: { mode: "ROUND_HALF_EVEN", scale: 0 },
                                    scale: 3,
                                    source_kind: "calculation",
                                    target: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                                    uncertainty: { disclosed_precision: -3, half_ulp_bound: "3467.39", method: "period_average_residual" },
                                    unit: "shares",
                                    unit_kind: "shares",
                                    version: 1,
                                },
                                normalized_value: "40000000",
                                period: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                                precision: -3,
                                quality: "estimated",
                                raw_value: "40000000",
                                ref: "q4_weighted_shares",
                                scale: 3,
                                sign_adjustment: "1",
                                source_cell: null,
                                source_id: "reg:0001999001-26-000002:shares:2025-10-01:2025-12-31",
                                source_kind: "calculation",
                                split_adjustment: "1",
                                unit: "shares",
                                unit_kind: "shares",
                            },
                        ],
                        proof_status: "complete",
                        quality: "estimated",
                        reason_codes: ["inherited_estimate"],
                        result: "0.45",
                        rounding: { mode: "ROUND_HALF_EVEN", scale: 2 },
                        scale: 0,
                        source_kind: "calculation",
                        target: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                        uncertainty: { disclosed_precision: 2, half_ulp_bound: "0.005", method: "basic_eps" },
                        unit: "EUR/shares",
                        unit_kind: "per_share",
                        version: 1,
                    },
                    label: "Basic earnings per share",
                    metric_id: "is_basic_eps",
                    native_end: null,
                    native_start: null,
                    parent_attribution: "parent",
                    period_basis: "interim",
                    proof_status: "complete",
                    quality: "estimated",
                    reason_codes: ["inherited_estimate"],
                    scale: 0,
                    source_cell: null,
                    source_kind: "calculation",
                    unit: "EUR/shares",
                    unit_kind: "per_share",
                    value: "0.45",
                },
                {
                    accounting_standard: "unknown",
                    audit_status: "unknown",
                    concept: "html:income_statement:unmapped_other_line",
                    currency: null,
                    formula: null,
                    label: "Other supplemental measure",
                    metric_id: null,
                    native_end: null,
                    native_start: null,
                    parent_attribution: "unknown",
                    period_basis: "unknown",
                    proof_status: "unavailable",
                    quality: null,
                    reason_codes: ["source_unresolved"],
                    scale: null,
                    source_cell: null,
                    source_kind: null,
                    unit: "unknown",
                    unit_kind: "unknown",
                    value: "12.5",
                },
            ],
            is_synthetic_period: true,
            period_end: "2025-12-31",
            period_kind: "duration",
            period_start: "2025-10-01",
            source: {
                accession: "0001999001-26-000002",
                filed_at: "2026-02-18T14:00:00Z",
                form: "F-1/A",
                kind: "html",
            },
            statement: "income",
            undated_positions: [],
        },
    ],
};

/** `GET /v1/facts/{fact_id}` (live AAPL shape, trimmed, 20.0.0 contract). */
export const V2_FACT: V2FactResponse = {
    company,
    currency: "USD",
    fact_id: FACT_ID,
    formula: null,
    gaps: [],
    metric_id: "is_total_revenue",
    operands: [],
    proof_status: "complete",
    quality: "reported",
    reason_codes: [],
    rule: {
        alias_role: "alternate",
        declared_alias: "RevenueFromContractWithCustomerExcludingAssessedTax",
        declared_taxonomy: "us_gaap",
        formula_definition: null,
        kind: "alias",
        metric_id: "is_total_revenue",
        metric_name: "Total Revenue",
        notes: "ASC 606 filers tag RevenueFromContractWithCustomerExcludingAssessedTax as the top line.",
        rule_id: "r_8b92b021e8bd4f2207e85b87",
        statement: "income_statement",
    },
    selector: {
        as_of: null,
        filing: null,
        mode: "current",
    },
    source_facts: [
        {
            accession: "0000320193-26-000073",
            annotated_anchor: "f-76",
            basis: "receipt",
            concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
            raw: { end_date: "2026-06-27T00:00:00", instant_date: null, start_date: "2026-03-29T00:00:00", value: "94036000000" },
            segment: null,
        },
    ],
    source_kind: "xbrl",
    unit: "usd",
    value: 94_036_000_000,
};

const place = (blockId: string, row: number, status: "derived" | "placed" = "placed") => ({
    block_id: blockId,
    concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
    document_version: "8be0b759-1a9d-5f89-8308-bd86185f5e1f",
    fact_id: FACT_ID,
    html_tag_id: "f-76",
    legacy_id: null,
    page: null,
    pdf_box: null,
    rendition_url: null,
    source_sha256: null,
    status,
    table_col: 3,
    table_row: row,
    xbrl_ordinal: 7,
    xpath: null,
});

/** `GET /v1/fact-places?fact=` (PRO): two placed spots (one repeated) and a derived one. */
export const V2_FACT_PLACES: V2FactPlacesResponse = {
    data: [place("b00407", 6), place("b00407", 6), place("b00475", 7), place("b00500", 1, "derived")],
    has_more: false,
    meta: { coverage: { state: "complete" } },
    next_cursor: null,
};

/** `GET /v1/segments/detailed` (PRO): segment facts with concept, caption and filing. */
export const V2_SEGMENTS_DETAILED: V2SegmentsDetailedResponse = {
    data: [
        {
            ...coordinates(2026, 3, "2026-06-27"),
            accession: "0000320193-26-000073",
            dimensions: [{ axis: "srt:ProductOrServiceAxis", member: "aapl:IPhoneMember" }],
            html_label: "iPhone",
            html_tag_id: "f-301",
            metric: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
            metric_id: "is_total_revenue",
            segment_id: "seg_revenue_product",
            unit: "usd",
            value: 44_582_000_000,
        },
        {
            ...coordinates(2026, 3, "2026-06-27"),
            accession: null,
            dimensions: [{ axis: "us-gaap:StatementBusinessSegmentsAxis", member: "aapl:AmericasSegmentMember" }],
            html_label: null,
            html_tag_id: null,
            metric: null,
            metric_id: "is_total_revenue",
            segment_id: "seg_revenue_business_segment",
            unit: null,
            value: 41_198_000_000,
        },
    ],
    has_more: true,
    meta: { coverage: { state: "complete" } },
    next_cursor: "eyJ2Ijo0fQ",
};

/**
 * As-reported summary, quarterly: the newest quarter preliminary (earnings release before 10-Q),
 * the older one from its 10-Q; each period with its start, for the "Filed values" request.
 */
export const V2_AS_REPORTED_SUMMARY: V2AsReportedResponse = {
    data: [
        {
            ...coordinates(2026, 4, "2026-09-26"),
            currency: "USD",
            period_start: "2026-06-28",
            source: { ...source("0000320193-26-000090", false, true), form: "8-K" },
            statements: {
                income_statement: {
                    facts: {
                        "us-gaap:Revenues": {
                            ...usdReported(102_466_000_000),
                            source_kind: "press_release",
                        },
                    },
                    member_facts: [],
                },
            },
        },
        {
            ...coordinates(2026, 3, "2026-06-27"),
            currency: "USD",
            period_start: "2026-03-29",
            source: source("0000320193-26-000073"),
            statements: {
                income_statement: {
                    facts: {
                        "us-gaap:NetIncomeLoss": usdCalculated(23_434_000_000),
                        "us-gaap:Revenues": usdReported(94_036_000_000),
                    },
                    member_facts: [],
                },
            },
        },
    ],
    has_more: false,
    meta: { basis: "as_reported", currency: "USD", point_in_time: null },
    next_cursor: null,
};

/** `GET /v1/financials/vintages`: the 10-Q's value, repeated by the 10-K, restated by a later 10-Q. */
export const V2_FINANCIAL_VINTAGES: V2FinancialVintagesResponse = {
    data: [
        { accession: "0000320193-26-000073", filing_date: "2026-08-01", form: "10-Q", is_current: false, period_end: "2026-06-27", period_start: "2026-03-29", unit: "USD", value: 94_036_000_000 },
        { accession: "0000320193-26-000100", filing_date: "2026-10-31", form: "10-K", is_current: false, period_end: "2026-06-27", period_start: "2026-03-29", unit: "USD", value: 94_036_000_000 },
        { accession: "0000320193-27-000010", filing_date: "2027-05-01", form: "10-Q", is_current: true, period_end: "2026-06-27", period_start: "2026-03-29", unit: "USD", value: 94_100_000_000 },
    ],
    has_more: false,
    meta: {},
    next_cursor: null,
};

/** As-reported summary, balance sheet (instants): the period row still names its quarter's start. */
export const V2_AS_REPORTED_BALANCE_SHEET: V2AsReportedResponse = {
    data: [
        {
            ...coordinates(2026, 3, "2026-06-27"),
            currency: "USD",
            period_start: "2026-03-29",
            source: source("0000320193-26-000073"),
            statements: { balance_sheet: { facts: { "us-gaap:Assets": usdReported(331_495_000_000) }, member_facts: [] } },
        },
    ],
    has_more: false,
    meta: { basis: "as_reported", currency: "USD", point_in_time: null },
    next_cursor: null,
};

/** Controlled rendering inventory, not general SEC filings or value-source accessions. */
export const FINANCIAL_FILINGS: FinancialFilingsResponse = {
    data: [
        { accession: "rendering-B", company, filed_at: "2026-11-06T12:00:00Z", filing_date: "2026-11-06", form: "10-K/A" },
        { accession: "rendering-A", company, filed_at: "2025-11-03T12:00:00Z", filing_date: "2025-11-03", form: null },
    ],
    has_more: false,
    meta: { coverage: { state: "complete" } },
    next_cursor: null,
};
