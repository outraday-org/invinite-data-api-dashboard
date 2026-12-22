import type {
    V2AsReportedDetailedResponse,
    V2AsReportedPresentationResponse,
    V2AsReportedResponse,
} from "@/lib/api/types";

const USD_MILLIONS_REPORTED = {
    currency: "USD",
    proof_status: "complete" as const,
    quality: "reported" as const,
    reason_codes: [] as Array<string>,
    scale: 6,
    source_kind: "xbrl" as const,
    unit: "usd",
    unit_kind: "money" as const,
};

const USD_EXACT_REPORTED = {
    currency: "USD",
    proof_status: "complete" as const,
    quality: "reported" as const,
    reason_codes: [] as Array<string>,
    scale: 0,
    source_kind: "xbrl" as const,
    unit: "usd",
    unit_kind: "money" as const,
};

const USD_PER_SHARE_REPORTED = {
    currency: "USD",
    proof_status: "complete" as const,
    quality: "reported" as const,
    reason_codes: [] as Array<string>,
    scale: 0,
    source_kind: "xbrl" as const,
    unit: "usd/shares",
    unit_kind: "per_share" as const,
};

const SYNTHETIC_Q4_REVENUE_PRODUCTS_PROOF = {
    currency: "USD",
    expression: {
        args: [
            {
                args: [
                    { ref: "fy_products" },
                    { ref: "q1_products" },
                ],
                op: "subtract" as const,
            },
            { ref: "q2_products" },
        ],
        op: "subtract" as const,
    },
    method: "residual_additive",
    operands: [
        {
            accession: "0000000001-26-000002",
            coefficient: "1",
            contribution: "100",
            currency: "USD",
            effective_date: null,
            form: "10-K",
            issuer_cik: "0000000001",
            normalized_value: "100",
            period: { days: 365, end_date: "2026-09-30", start_date: "2025-10-01" },
            precision: -6,
            quality: "reported" as const,
            raw_value: "100",
            ref: "fy_products",
            scale: 6,
            sign_adjustment: "1",
            source_cell: null,
            source_id: "1|Revenue|2025-10-01|2026-09-30|-|[{\"dimension\":\"ext:Axis\",\"value\":\"ext:Products\"}]|annual",
            source_kind: "xbrl" as const,
            split_adjustment: "1",
            unit: "usd",
            unit_kind: "money" as const,
        },
        {
            accession: "0000000001-26-000001",
            coefficient: "-1",
            contribution: "-20",
            currency: "USD",
            effective_date: null,
            form: "10-Q",
            issuer_cik: "0000000001",
            normalized_value: "20",
            period: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
            precision: -6,
            quality: "reported" as const,
            raw_value: "20",
            ref: "q1_products",
            scale: 6,
            sign_adjustment: "1",
            source_cell: {
                column: "Three Months Ended Dec 31, 2025",
                printed_text: "20",
                row: "Products",
                scale: 6,
                table: "income_statement_0",
                version_ref: "0000000001-26-000001:primary",
            },
            source_id: "1|Revenue|2025-10-01|2025-12-31|-|[{\"dimension\":\"alias:ConsolidationItemsAxis\",\"value\":\"alias:OperatingSegmentsMember\"},{\"dimension\":\"alias:Axis\",\"value\":\"alias:Products\"}]|quarterly",
            source_kind: "xbrl" as const,
            split_adjustment: "1",
            unit: "usd",
            unit_kind: "money" as const,
        },
        {
            accession: null,
            coefficient: "-1",
            contribution: "-10",
            currency: "USD",
            effective_date: null,
            form: "10-Q",
            issuer_cik: "0000000001",
            normalized_value: "10",
            period: { days: 90, end_date: "2026-03-31", start_date: "2026-01-01" },
            precision: -6,
            quality: "reported" as const,
            raw_value: "10",
            ref: "q2_products",
            scale: 6,
            sign_adjustment: "1",
            source_cell: null,
            source_id: "1|Revenue|2026-01-01|2026-03-31|-|[{\"dimension\":\"alias:ConsolidationItemsAxis\",\"value\":\"alias:OperatingSegmentsMember\"},{\"dimension\":\"alias:Axis\",\"value\":\"alias:Products\"}]|quarterly",
            source_kind: "xbrl" as const,
            split_adjustment: "1",
            unit: "usd",
            unit_kind: "money" as const,
        },
    ],
    proof_status: "complete" as const,
    quality: "calculated" as const,
    reason_codes: [] as Array<string>,
    result: "70",
    rounding: { mode: "ROUND_HALF_EVEN" as const, scale: 0 },
    scale: 6,
    source_kind: "calculation" as const,
    target: { days: 92, end_date: "2026-09-30", start_date: "2026-07-01" },
    uncertainty: { disclosed_precision: -6, half_ulp_bound: "0.5", method: "residual_additive" },
    unit: "usd",
    unit_kind: "money" as const,
    version: 1 as const,
};

/** Candidate renderer (aapl-2026-q3), real Q3 filing values and native IDs. */
export const AAPL_MEMBER_PRESENTATION: V2AsReportedPresentationResponse = {
    data: [
        {
            calendar_quarter: 2,
            calendar_year: 2026,
            company: {
                cik: "0000320193",
                ticker: "AAPL",
            },
            currency: "USD",
            fiscal_quarter: 3,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-06-27",
            period_start: "2026-03-29",
            source: {
                accession: "0000320193-26-000020",
                filed_at: "2026-07-30T20:30:27Z",
                form: "10-Q",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: [
                        {
                            children: [
                                {
                                    ...USD_MILLIONS_REPORTED,
                                    accession: "0000320193-26-000020",
                                    company_label: "Products",
                                    concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                                    depth: 1,
                                    dimensions: [
                                        {
                                            axis: "srt:ProductOrServiceAxis",
                                            member: "us-gaap:ProductMember",
                                        },
                                    ],
                                    html_tag_id: "f-48",
                                    key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ProductMember",
                                    label: "Net sales",
                                    value: 78678000000,
                                },
                                {
                                    ...USD_MILLIONS_REPORTED,
                                    accession: "0000320193-26-000020",
                                    company_label: "Services",
                                    concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                                    depth: 1,
                                    dimensions: [
                                        {
                                            axis: "srt:ProductOrServiceAxis",
                                            member: "us-gaap:ServiceMember",
                                        },
                                    ],
                                    html_tag_id: "f-52",
                                    key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ServiceMember",
                                    label: "Net sales",
                                    value: 30739000000,
                                },
                                {
                                    ...USD_MILLIONS_REPORTED,
                                    accession: "0000320193-26-000020",
                                    company_label: "Total net sales",
                                    concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                                    depth: 2,
                                    html_tag_id: "f-56",
                                    is_total: true,
                                    key: "RevenueFromContractWithCustomerExcludingAssessedTax",
                                    label: "Net sales",
                                    value: 109417000000,
                                },
                            ],
                            concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                            depth: 0,
                            key: "RevenueFromContractWithCustomerExcludingAssessedTax#group",
                            label: "Net sales",
                        },
                        {
                            children: [
                                {
                                    ...USD_MILLIONS_REPORTED,
                                    accession: "0000320193-26-000020",
                                    company_label: "Products",
                                    concept: "CostOfGoodsAndServicesSold",
                                    depth: 1,
                                    dimensions: [
                                        {
                                            axis: "srt:ProductOrServiceAxis",
                                            member: "us-gaap:ProductMember",
                                        },
                                    ],
                                    html_tag_id: "f-60",
                                    key: "CostOfGoodsAndServicesSold|srt:ProductOrServiceAxis=us-gaap:ProductMember",
                                    label: "Cost of sales",
                                    value: 47153000000,
                                },
                                {
                                    ...USD_MILLIONS_REPORTED,
                                    accession: "0000320193-26-000020",
                                    company_label: "Services",
                                    concept: "CostOfGoodsAndServicesSold",
                                    depth: 1,
                                    dimensions: [
                                        {
                                            axis: "srt:ProductOrServiceAxis",
                                            member: "us-gaap:ServiceMember",
                                        },
                                    ],
                                    html_tag_id: "f-64",
                                    key: "CostOfGoodsAndServicesSold|srt:ProductOrServiceAxis=us-gaap:ServiceMember",
                                    label: "Cost of sales",
                                    value: 7494000000,
                                },
                                {
                                    ...USD_MILLIONS_REPORTED,
                                    accession: "0000320193-26-000020",
                                    company_label: "Total cost of sales",
                                    concept: "CostOfGoodsAndServicesSold",
                                    depth: 2,
                                    html_tag_id: "f-68",
                                    is_total: true,
                                    key: "CostOfGoodsAndServicesSold",
                                    label: "Cost of sales",
                                    value: 54647000000,
                                },
                            ],
                            concept: "CostOfGoodsAndServicesSold",
                            depth: 0,
                            key: "CostOfGoodsAndServicesSold#group",
                            label: "Cost of sales",
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: "USD",
        point_in_time: null,
    },
    next_cursor: null,
};

/** Candidate renderer (aapl-2026-q3), real Q3 filing values and native IDs. */
export const AAPL_MEMBER_SUMMARY: V2AsReportedResponse = {
    data: [
        {
            calendar_quarter: 2,
            calendar_year: 2026,
            company: {
                cik: "0000320193",
                ticker: "AAPL",
            },
            currency: "USD",
            fiscal_quarter: 3,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-06-27",
            period_start: "2026-03-29",
            source: {
                accession: "0000320193-26-000020",
                filed_at: "2026-07-30T20:30:27Z",
                form: "10-Q",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: {
                        CostOfGoodsAndServicesSold: {
                            ...USD_MILLIONS_REPORTED,
                            value: 54647000000,
                        },
                        RevenueFromContractWithCustomerExcludingAssessedTax: {
                            ...USD_MILLIONS_REPORTED,
                            value: 109417000000,
                        },
                    },
                    member_facts: [
                        {
                            ...USD_MILLIONS_REPORTED,
                            company_label: "Products",
                            concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                            dimensions: [
                                {
                                    axis: "srt:ProductOrServiceAxis",
                                    member: "us-gaap:ProductMember",
                                },
                            ],
                            key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ProductMember",
                            label: "Net sales",
                            value: 78678000000,
                        },
                        {
                            ...USD_MILLIONS_REPORTED,
                            company_label: "Services",
                            concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                            dimensions: [
                                {
                                    axis: "srt:ProductOrServiceAxis",
                                    member: "us-gaap:ServiceMember",
                                },
                            ],
                            key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ServiceMember",
                            label: "Net sales",
                            value: 30739000000,
                        },
                        {
                            ...USD_MILLIONS_REPORTED,
                            company_label: "Products",
                            concept: "CostOfGoodsAndServicesSold",
                            dimensions: [
                                {
                                    axis: "srt:ProductOrServiceAxis",
                                    member: "us-gaap:ProductMember",
                                },
                            ],
                            key: "CostOfGoodsAndServicesSold|srt:ProductOrServiceAxis=us-gaap:ProductMember",
                            label: "Cost of sales",
                            value: 47153000000,
                        },
                        {
                            ...USD_MILLIONS_REPORTED,
                            company_label: "Services",
                            concept: "CostOfGoodsAndServicesSold",
                            dimensions: [
                                {
                                    axis: "srt:ProductOrServiceAxis",
                                    member: "us-gaap:ServiceMember",
                                },
                            ],
                            key: "CostOfGoodsAndServicesSold|srt:ProductOrServiceAxis=us-gaap:ServiceMember",
                            label: "Cost of sales",
                            value: 7494000000,
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: "USD",
        point_in_time: null,
    },
    next_cursor: null,
};

/** Candidate renderer (aapl-2026-q3), real Q3 filing values and native IDs. */
export const AAPL_MEMBER_DETAILED: V2AsReportedDetailedResponse = {
    data: [
        {
            calendar_quarter: 2,
            calendar_year: 2026,
            company: {
                cik: "0000320193",
                ticker: "AAPL",
            },
            currency: "USD",
            fiscal_quarter: 3,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-06-27",
            period_start: "2026-03-29",
            source: {
                accession: "0000320193-26-000020",
                filed_at: "2026-07-30T20:30:27Z",
                form: "10-Q",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: {
                        CostOfGoodsAndServicesSold: {
                            ...USD_MILLIONS_REPORTED,
                            accession: "0000320193-26-000020",
                            company_label: "Total cost of sales",
                            decimals: -6,
                            formula: null,
                            html_tag_id: "f-68",
                            label: "Cost of sales",
                            original_accession: null,
                            original_filing_date: null,
                            original_label: null,
                            original_value: null,
                            source_cell: null,
                            split_factor: null,
                            value: 54647000000,
                            value_as_reported: null,
                        },
                        RevenueFromContractWithCustomerExcludingAssessedTax: {
                            ...USD_MILLIONS_REPORTED,
                            accession: "0000320193-26-000020",
                            company_label: "Total net sales",
                            decimals: -6,
                            formula: null,
                            html_tag_id: "f-56",
                            label: "Net sales",
                            original_accession: null,
                            original_filing_date: null,
                            original_label: null,
                            original_value: null,
                            source_cell: null,
                            split_factor: null,
                            value: 109417000000,
                            value_as_reported: null,
                        },
                    },
                    member_facts: [
                        {
                            ...USD_MILLIONS_REPORTED,
                            accession: "0000320193-26-000020",
                            company_label: "Products",
                            concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                            decimals: -6,
                            dimensions: [
                                {
                                    axis: "srt:ProductOrServiceAxis",
                                    member: "us-gaap:ProductMember",
                                },
                            ],
                            formula: null,
                            html_tag_id: "f-48",
                            key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ProductMember",
                            label: "Net sales",
                            source_cell: null,
                            value: 78678000000,
                        },
                        {
                            ...USD_MILLIONS_REPORTED,
                            accession: "0000320193-26-000020",
                            company_label: "Services",
                            concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                            decimals: -6,
                            dimensions: [
                                {
                                    axis: "srt:ProductOrServiceAxis",
                                    member: "us-gaap:ServiceMember",
                                },
                            ],
                            formula: null,
                            html_tag_id: "f-52",
                            key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ServiceMember",
                            label: "Net sales",
                            source_cell: null,
                            value: 30739000000,
                        },
                        {
                            ...USD_MILLIONS_REPORTED,
                            accession: "0000320193-26-000020",
                            company_label: "Products",
                            concept: "CostOfGoodsAndServicesSold",
                            decimals: -6,
                            dimensions: [
                                {
                                    axis: "srt:ProductOrServiceAxis",
                                    member: "us-gaap:ProductMember",
                                },
                            ],
                            formula: null,
                            html_tag_id: "f-60",
                            key: "CostOfGoodsAndServicesSold|srt:ProductOrServiceAxis=us-gaap:ProductMember",
                            label: "Cost of sales",
                            source_cell: null,
                            value: 47153000000,
                        },
                        {
                            ...USD_MILLIONS_REPORTED,
                            accession: "0000320193-26-000020",
                            company_label: "Services",
                            concept: "CostOfGoodsAndServicesSold",
                            decimals: -6,
                            dimensions: [
                                {
                                    axis: "srt:ProductOrServiceAxis",
                                    member: "us-gaap:ServiceMember",
                                },
                            ],
                            formula: null,
                            html_tag_id: "f-64",
                            key: "CostOfGoodsAndServicesSold|srt:ProductOrServiceAxis=us-gaap:ServiceMember",
                            label: "Cost of sales",
                            source_cell: null,
                            value: 7494000000,
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: "USD",
        point_in_time: null,
    },
    next_cursor: null,
};

/** Candidate renderer (synthetic-derived-q4), synthetic values and filings. */
export const SYNTHETIC_Q4_MEMBER_PRESENTATION: V2AsReportedPresentationResponse = {
    data: [
        {
            calendar_quarter: 3,
            calendar_year: 2026,
            company: {
                cik: "0000000001",
                ticker: "SYN",
            },
            currency: "USD",
            fiscal_quarter: 4,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-09-30",
            period_start: "2026-07-01",
            source: {
                accession: "0000000001-26-000002",
                filed_at: "2026-11-01T00:00:00Z",
                form: "10-K",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: [
                        {
                            ...USD_MILLIONS_REPORTED,
                            accession: "0000000001-26-000002",
                            children: [
                                {
                                    accession: "0000000001-26-000002",
                                    company_label: "Products",
                                    concept: "Revenue",
                                    currency: "USD",
                                    depth: 1,
                                    dimensions: [
                                        {
                                            axis: "ext:Axis",
                                            member: "ext:Products",
                                        },
                                    ],
                                    html_tag_id: null,
                                    key: "Revenue|ext:Axis=ext:Products",
                                    label: "Revenue",
                                    proof_status: "complete",
                                    quality: "calculated",
                                    reason_codes: [],
                                    scale: 6,
                                    source_kind: "calculation",
                                    unit: "usd",
                                    unit_kind: "money",
                                    value: 70,
                                },
                            ],
                            company_label: "Total revenue",
                            concept: "Revenue",
                            depth: 0,
                            html_tag_id: "total",
                            key: "Revenue",
                            label: "Revenue",
                            value: 100,
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: "USD",
        point_in_time: null,
    },
    next_cursor: null,
};

/** Candidate renderer (synthetic-derived-q4), synthetic values and filings. */
export const SYNTHETIC_Q4_MEMBER_DETAILED: V2AsReportedDetailedResponse = {
    data: [
        {
            calendar_quarter: 3,
            calendar_year: 2026,
            company: {
                cik: "0000000001",
                ticker: "SYN",
            },
            currency: "USD",
            fiscal_quarter: 4,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-09-30",
            period_start: "2026-07-01",
            source: {
                accession: "0000000001-26-000002",
                filed_at: "2026-11-01T00:00:00Z",
                form: "10-K",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: {
                        Revenue: {
                            ...USD_MILLIONS_REPORTED,
                            accession: "0000000001-26-000002",
                            company_label: "Total revenue",
                            decimals: -6,
                            formula: null,
                            html_tag_id: "total",
                            label: "Revenue",
                            original_accession: null,
                            original_filing_date: null,
                            original_label: null,
                            original_value: null,
                            source_cell: null,
                            split_factor: null,
                            value: 100,
                            value_as_reported: null,
                        },
                    },
                    member_facts: [
                        {
                            accession: "0000000001-26-000002",
                            company_label: "Products",
                            concept: "Revenue",
                            currency: "USD",
                            decimals: -6,
                            dimensions: [
                                {
                                    axis: "ext:Axis",
                                    member: "ext:Products",
                                },
                            ],
                            formula: SYNTHETIC_Q4_REVENUE_PRODUCTS_PROOF,
                            html_tag_id: null,
                            key: "Revenue|ext:Axis=ext:Products",
                            label: "Revenue",
                            proof_status: "complete",
                            quality: "calculated",
                            reason_codes: [],
                            scale: 6,
                            source_cell: null,
                            source_kind: "calculation",
                            unit: "usd",
                            unit_kind: "money",
                            value: 70,
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: "USD",
        point_in_time: null,
    },
    next_cursor: null,
};

/** Explicit quality matrix for dimensional members: reported, calculated, estimated, and null (never implicit reported). */
export const SYNTHETIC_MEMBER_QUALITY_STATES: V2AsReportedDetailedResponse = {
    data: [
        {
            calendar_quarter: 3,
            calendar_year: 2026,
            company: {
                cik: "0000000001",
                ticker: "SYN",
            },
            currency: "USD",
            fiscal_quarter: 4,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-09-30",
            period_start: "2026-07-01",
            source: {
                accession: "0000000001-26-000002",
                filed_at: "2026-11-01T00:00:00Z",
                form: "10-K",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: {},
                    member_facts: [
                        {
                            ...USD_MILLIONS_REPORTED,
                            accession: "0000000001-26-000002",
                            company_label: "Products (reported)",
                            concept: "Revenue",
                            decimals: -6,
                            dimensions: [{ axis: "ext:Axis", member: "ext:ReportedMember" }],
                            formula: null,
                            html_tag_id: "f-rep",
                            key: "Revenue|ext:Axis=ext:ReportedMember",
                            label: "Revenue",
                            source_cell: null,
                            value: 50,
                        },
                        {
                            accession: "0000000001-26-000002",
                            company_label: "Services (calculated)",
                            concept: "Revenue",
                            currency: "USD",
                            decimals: -6,
                            dimensions: [{ axis: "ext:Axis", member: "ext:CalculatedMember" }],
                            formula: SYNTHETIC_Q4_REVENUE_PRODUCTS_PROOF,
                            html_tag_id: null,
                            key: "Revenue|ext:Axis=ext:CalculatedMember",
                            label: "Revenue",
                            proof_status: "complete",
                            quality: "calculated",
                            reason_codes: [],
                            scale: 6,
                            source_cell: null,
                            source_kind: "calculation",
                            unit: "usd",
                            unit_kind: "money",
                            value: 70,
                        },
                        {
                            accession: "0000000001-26-000002",
                            company_label: "Licensing (estimated)",
                            concept: "Revenue",
                            currency: "USD",
                            decimals: -6,
                            dimensions: [{ axis: "ext:Axis", member: "ext:EstimatedMember" }],
                            formula: {
                                ...SYNTHETIC_Q4_REVENUE_PRODUCTS_PROOF,
                                method: "duration_weighted_estimate",
                                proof_status: "partial",
                                quality: "estimated",
                                reason_codes: ["estimated_member_allocation"],
                                result: "30",
                            },
                            html_tag_id: null,
                            key: "Revenue|ext:Axis=ext:EstimatedMember",
                            label: "Revenue",
                            proof_status: "partial",
                            quality: "estimated",
                            reason_codes: ["estimated_member_allocation"],
                            scale: 6,
                            source_cell: null,
                            source_kind: "calculation",
                            unit: "usd",
                            unit_kind: "money",
                            value: 30,
                        },
                        {
                            accession: null,
                            company_label: "Unverified legacy segment",
                            concept: "Revenue",
                            currency: null,
                            decimals: null,
                            dimensions: [{ axis: "ext:Axis", member: "ext:UnknownMember" }],
                            formula: null,
                            html_tag_id: null,
                            key: "Revenue|ext:Axis=ext:UnknownMember",
                            label: "Revenue",
                            proof_status: "unavailable",
                            quality: null,
                            reason_codes: ["source_unresolved"],
                            scale: null,
                            source_cell: null,
                            source_kind: null,
                            unit: null,
                            unit_kind: "unknown",
                            value: 15,
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: "USD",
        point_in_time: null,
    },
    next_cursor: null,
};

/** Candidate renderer (synthetic-two-axis), synthetic values and filings. */
export const SYNTHETIC_TWO_AXIS_MEMBER_DETAILED: V2AsReportedDetailedResponse = {
    data: [
        {
            calendar_quarter: 2,
            calendar_year: 2026,
            company: {
                cik: "0000000001",
                ticker: "SYN",
            },
            currency: "USD",
            fiscal_quarter: 3,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-06-30",
            period_start: "2026-07-01",
            source: {
                accession: "synthetic-filing",
                filed_at: "2026-11-01T00:00:00Z",
                form: "10-K",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: {
                        Revenue: {
                            ...USD_MILLIONS_REPORTED,
                            accession: "synthetic-filing",
                            company_label: "Total revenue",
                            decimals: -6,
                            formula: null,
                            html_tag_id: "total",
                            label: "Revenue",
                            original_accession: null,
                            original_filing_date: null,
                            original_label: null,
                            original_value: null,
                            source_cell: null,
                            split_factor: null,
                            value: 100,
                            value_as_reported: null,
                        },
                    },
                    member_facts: [
                        {
                            ...USD_MILLIONS_REPORTED,
                            accession: "synthetic-filing",
                            company_label: "Products",
                            concept: "Revenue",
                            decimals: -6,
                            dimensions: [
                                {
                                    axis: "ext:Axis",
                                    member: "ext:Products",
                                },
                                {
                                    axis: "ext:RegionAxis",
                                    member: "ext:US",
                                },
                            ],
                            formula: null,
                            html_tag_id: "member",
                            key: "Revenue|ext:Axis=ext:Products;ext:RegionAxis=ext:US",
                            label: "Revenue",
                            source_cell: null,
                            value: 70,
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: "USD",
        point_in_time: null,
    },
    next_cursor: null,
};

/** Candidate renderer (synthetic-balance-sheet), synthetic values and filings. */
export const SYNTHETIC_BALANCE_MEMBER_DETAILED: V2AsReportedDetailedResponse = {
    data: [
        {
            calendar_quarter: 2,
            calendar_year: 2026,
            company: {
                cik: "0000000001",
                ticker: "SYN",
            },
            currency: "USD",
            fiscal_quarter: 3,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-06-30",
            period_start: "2026-07-01",
            source: {
                accession: "synthetic-filing",
                filed_at: "2026-11-01T00:00:00Z",
                form: "10-K",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                balance_sheet: {
                    facts: {},
                    member_facts: [
                        {
                            ...USD_MILLIONS_REPORTED,
                            accession: "synthetic-filing",
                            company_label: "United States",
                            concept: "Cash",
                            decimals: -6,
                            dimensions: [
                                {
                                    axis: "ext:RegionAxis",
                                    member: "ext:US",
                                },
                            ],
                            formula: null,
                            html_tag_id: "member",
                            key: "Cash|ext:RegionAxis=ext:US",
                            label: "Cash",
                            source_cell: null,
                            value: 70,
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: "USD",
        point_in_time: null,
    },
    next_cursor: null,
};

/** API candidate `573bc8eb` capture of FVAV FY2026 Q3 10-Q (0001213900-26-114377, stored pilot period 97911):
 * basic EPS stated only per share class, so the group is member-only (header + two members, no total, no `EarningsPerShareBasic` fact). */
export const FVAV_MEMBER_ONLY_SUMMARY: V2AsReportedResponse = {
    data: [
        {
            calendar_quarter: 3,
            calendar_year: 2026,
            company: {
                cik: "0001850733",
                ticker: "FVAV",
            },
            currency: null,
            fiscal_quarter: 3,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-09-30",
            period_start: "2026-07-01",
            source: {
                accession: "0001213900-26-114377",
                filed_at: "2026-10-30T20:05:32Z",
                form: "10-Q",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: {
                        NetIncomeLoss: {
                            ...USD_EXACT_REPORTED,
                            value: -211499,
                        },
                    },
                    member_facts: [
                        {
                            ...USD_PER_SHARE_REPORTED,
                            company_label: "Basic net income (loss) per share, Class A ordinary shares subject to possible redemption",
                            concept: "EarningsPerShareBasic",
                            dimensions: [
                                {
                                    axis: "us-gaap:StatementClassOfStockAxis",
                                    member: "fvav:ClassAOrdinarySharesSubjectToPossibleRedemptionMember",
                                },
                            ],
                            key: "EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAOrdinarySharesSubjectToPossibleRedemptionMember",
                            label: "Basic net income (loss) per share (in Dollars per share)",
                            value: -0.01,
                        },
                        {
                            ...USD_PER_SHARE_REPORTED,
                            company_label: "Basic net income (loss) per share, Class A and B ordinary shares not subject to redemption",
                            concept: "EarningsPerShareBasic",
                            dimensions: [
                                {
                                    axis: "us-gaap:StatementClassOfStockAxis",
                                    member: "fvav:ClassAAndBOrdinarySharesNotSubjectToRedemptionMember",
                                },
                            ],
                            key: "EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAAndBOrdinarySharesNotSubjectToRedemptionMember",
                            label: "Basic net income (loss) per share (in Dollars per share)",
                            value: -0.01,
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: null,
        point_in_time: null,
    },
    next_cursor: null,
};

export const FVAV_MEMBER_ONLY_DETAILED: V2AsReportedDetailedResponse = {
    data: [
        {
            calendar_quarter: 3,
            calendar_year: 2026,
            company: {
                cik: "0001850733",
                ticker: "FVAV",
            },
            currency: null,
            fiscal_quarter: 3,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-09-30",
            period_start: "2026-07-01",
            source: {
                accession: "0001213900-26-114377",
                filed_at: "2026-10-30T20:05:32Z",
                form: "10-Q",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: {
                        NetIncomeLoss: {
                            ...USD_EXACT_REPORTED,
                            accession: "0001213900-26-114377",
                            company_label: "Net income (loss)",
                            decimals: 0,
                            formula: null,
                            html_tag_id: "ixv-4215",
                            label: "Net income (loss)",
                            original_accession: null,
                            original_filing_date: null,
                            original_label: null,
                            original_value: null,
                            source_cell: null,
                            split_factor: null,
                            value: -211499,
                            value_as_reported: null,
                        },
                    },
                    member_facts: [
                        {
                            ...USD_PER_SHARE_REPORTED,
                            accession: "0001213900-26-114377",
                            company_label: "Basic net income (loss) per share, Class A ordinary shares subject to possible redemption",
                            concept: "EarningsPerShareBasic",
                            decimals: 2,
                            dimensions: [
                                {
                                    axis: "us-gaap:StatementClassOfStockAxis",
                                    member: "fvav:ClassAOrdinarySharesSubjectToPossibleRedemptionMember",
                                },
                            ],
                            formula: null,
                            html_tag_id: "ixv-4219",
                            key: "EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAOrdinarySharesSubjectToPossibleRedemptionMember",
                            label: "Basic net income (loss) per share (in Dollars per share)",
                            source_cell: null,
                            value: -0.01,
                        },
                        {
                            ...USD_PER_SHARE_REPORTED,
                            accession: "0001213900-26-114377",
                            company_label: "Basic net income (loss) per share, Class A and B ordinary shares not subject to redemption",
                            concept: "EarningsPerShareBasic",
                            decimals: 2,
                            dimensions: [
                                {
                                    axis: "us-gaap:StatementClassOfStockAxis",
                                    member: "fvav:ClassAAndBOrdinarySharesNotSubjectToRedemptionMember",
                                },
                            ],
                            formula: null,
                            html_tag_id: "ixv-4223",
                            key: "EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAAndBOrdinarySharesNotSubjectToRedemptionMember",
                            label: "Basic net income (loss) per share (in Dollars per share)",
                            source_cell: null,
                            value: -0.01,
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: null,
        point_in_time: null,
    },
    next_cursor: null,
};

export const FVAV_MEMBER_ONLY_PRESENTATION: V2AsReportedPresentationResponse = {
    data: [
        {
            calendar_quarter: 3,
            calendar_year: 2026,
            company: {
                cik: "0001850733",
                ticker: "FVAV",
            },
            currency: null,
            fiscal_quarter: 3,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-09-30",
            period_start: "2026-07-01",
            source: {
                accession: "0001213900-26-114377",
                filed_at: "2026-10-30T20:05:32Z",
                form: "10-Q",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: [
                        {
                            ...USD_EXACT_REPORTED,
                            accession: "0001213900-26-114377",
                            company_label: "Net income (loss)",
                            concept: "NetIncomeLoss",
                            depth: 0,
                            html_tag_id: "ixv-4215",
                            key: "NetIncomeLoss",
                            label: "Net income (loss)",
                            value: -211499,
                        },
                        {
                            children: [
                                {
                                    ...USD_PER_SHARE_REPORTED,
                                    accession: "0001213900-26-114377",
                                    company_label: "Basic net income (loss) per share, Class A ordinary shares subject to possible redemption",
                                    concept: "EarningsPerShareBasic",
                                    depth: 1,
                                    dimensions: [
                                        {
                                            axis: "us-gaap:StatementClassOfStockAxis",
                                            member: "fvav:ClassAOrdinarySharesSubjectToPossibleRedemptionMember",
                                        },
                                    ],
                                    html_tag_id: "ixv-4219",
                                    key: "EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAOrdinarySharesSubjectToPossibleRedemptionMember",
                                    label: "Basic net income (loss) per share (in Dollars per share)",
                                    value: -0.01,
                                },
                                {
                                    ...USD_PER_SHARE_REPORTED,
                                    accession: "0001213900-26-114377",
                                    company_label: "Basic net income (loss) per share, Class A and B ordinary shares not subject to redemption",
                                    concept: "EarningsPerShareBasic",
                                    depth: 1,
                                    dimensions: [
                                        {
                                            axis: "us-gaap:StatementClassOfStockAxis",
                                            member: "fvav:ClassAAndBOrdinarySharesNotSubjectToRedemptionMember",
                                        },
                                    ],
                                    html_tag_id: "ixv-4223",
                                    key: "EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAAndBOrdinarySharesNotSubjectToRedemptionMember",
                                    label: "Basic net income (loss) per share (in Dollars per share)",
                                    value: -0.01,
                                },
                            ],
                            concept: "EarningsPerShareBasic",
                            depth: 0,
                            key: "EarningsPerShareBasic#group",
                            label: "Basic net income (loss) per share (in Dollars per share)",
                        },
                    ],
                },
            },
        },
    ],
    has_more: false,
    meta: {
        basis: "as_reported",
        currency: null,
        point_in_time: null,
    },
    next_cursor: null,
};
