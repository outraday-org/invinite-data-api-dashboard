import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { V2StatementPeriod } from "@/lib/api/types";

import { OPERATIONS } from "@/lib/api/operations.gen";
import { FINANCIAL_CONTRACT_PIN } from "@/lib/api/request-middleware";
import { toCsv } from "@/lib/export";

import alertFieldManifest from "../../../alert-field-manifest.json";
import filingFormSelection from "../../../filing-form-selection.json";
import sdkContract from "../../../sdk-contract.json";
import periodMathFixtures from "./fixtures/period_math.json";
import {
    AAPL_MEMBER_DETAILED,
    AAPL_MEMBER_PRESENTATION,
    AAPL_MEMBER_SUMMARY,
    FVAV_MEMBER_ONLY_DETAILED,
    FVAV_MEMBER_ONLY_PRESENTATION,
    FVAV_MEMBER_ONLY_SUMMARY,
    SYNTHETIC_BALANCE_MEMBER_DETAILED,
    SYNTHETIC_MEMBER_QUALITY_STATES,
    SYNTHETIC_Q4_MEMBER_DETAILED,
    SYNTHETIC_Q4_MEMBER_PRESENTATION,
    SYNTHETIC_TWO_AXIS_MEMBER_DETAILED,
} from "./member-fixtures";
import {
    hasStatement,
    periodIntervalDays,
    periodIntervalText,
    periodLabel,
    standardizedColumnNodes,
    statementColumns,
    statementExportRows,
    statementLines,
} from "./statements";
import {
    V2_AS_REPORTED_ANNUAL_LOOKUP,
    V2_AS_REPORTED_BALANCE_SHEET,
    V2_AS_REPORTED_DETAILED,
    V2_AS_REPORTED_PRESENTATION,
    V2_AS_REPORTED_Q4,
    V2_AS_REPORTED_SUMMARY,
    V2_CAGR,
    V2_CAGR_CALCULATIONS,
    V2_FACT,
    V2_FOREIGN_HTML_6K,
    V2_GROWTH,
    V2_IPO_F1_FINANCIALS,
    V2_RATIOS,
    V2_STANDARDIZED,
    V2_STANDARDIZED_DETAILED,
    V2_STANDARDIZED_QUALITY_CASES,
} from "./v2-fixtures";

function findForbiddenKeys(value: unknown, forbidden: ReadonlySet<string>, path = "$"): Array<string> {
    if (!value || typeof value !== "object") return [];

    if (Array.isArray(value)) {
        return value.flatMap((item, index) => findForbiddenKeys(item, forbidden, `${path}[${index}]`));
    }

    const hits: Array<string> = [];

    for (const [key, child] of Object.entries(value)) {
        const nextPath = `${path}.${key}`;

        if (forbidden.has(key)) hits.push(nextPath);

        hits.push(...findForbiddenKeys(child, forbidden, nextPath));
    }

    return hits;
}

describe("flat as-reported statements", () => {
    it("places members before their totals and preserves their own columns and native IDs", () => {
        const row = AAPL_MEMBER_DETAILED.data[0];

        const old = { ...AAPL_MEMBER_SUMMARY.data[0], fiscal_quarter: 2, period_end: "2026-03-28", statements: { income_statement: { facts: {}, member_facts: [] } } };

        const rows = [row, old];

        const lines = statementLines(rows, "income-statement", false);

        const total = lines.findIndex(line => line.id === "RevenueFromContractWithCustomerExcludingAssessedTax");

        const products = lines[total - 2];

        const services = lines[total - 1];

        expect([products.label, services.label]).toEqual(["Products", "Services"]);

        expect(products.values[0]).toMatchObject({ htmlTagId: "f-48", value: 78_678_000_000 });

        expect(products.values[1]).toBeUndefined();

        expect(services.values[0]).toMatchObject({ htmlTagId: "f-52", value: 30_739_000_000 });

        const csv = toCsv(statementExportRows(lines, statementColumns(rows, "income-statement")));

        expect(csv.split("\r\n")[0]).toBe("dimensions,key,label,Q3 2026,Q2 2026");

        expect(csv).toContain(`srt:ProductOrServiceAxis=us-gaap:ProductMember,${products.id},Products,78678000000,\r\n`);
    });

    it.each([["summary", FVAV_MEMBER_ONLY_SUMMARY], ["detailed", FVAV_MEMBER_ONLY_DETAILED]] as const)("appends the API's member-only group (FVAV %s) after the consolidated lines with no total line", (_view, page) => {
        const lines = statementLines(page.data, "income-statement", false);

        expect(lines.map(line => [line.id, line.values[0]?.value])).toEqual([
            ["NetIncomeLoss", -211_499],
            ["EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAOrdinarySharesSubjectToPossibleRedemptionMember", -0.01],
            ["EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAAndBOrdinarySharesNotSubjectToRedemptionMember", -0.01],
        ]);

        expect(toCsv(statementExportRows(lines, statementColumns(page.data, "income-statement")))).toContain("us-gaap:StatementClassOfStockAxis=fvav:ClassAOrdinarySharesSubjectToPossibleRedemptionMember,");
    });

    it("retains a member-only statement and exports zero and quoted captions", () => {
        const row = SYNTHETIC_BALANCE_MEMBER_DETAILED.data[0];

        const source = row.statements.balance_sheet?.member_facts.at(0);

        if (!source) throw new Error("Missing balance-sheet fixture");

        const rows = [{ ...row, statements: { balance_sheet: { facts: {}, member_facts: [{ ...source, company_label: "States, \"US\"", value: 0 }] } } }];

        const lines = statementLines(rows, "balance-sheet", false);

        expect(hasStatement(rows, "balance-sheet")).toBe(true);

        expect(lines).toHaveLength(1);

        expect(statementColumns(rows, "balance-sheet")[0].periodStart).toBeNull();

        expect(toCsv(statementExportRows(lines, statementColumns(rows, "balance-sheet")))).toContain(`${source.key},"States, ""US""",`);

        expect(toCsv(statementExportRows(lines, statementColumns(rows, "balance-sheet")))).toContain(",0\r\n");
    });
});

describe("pinned reference bundle and shared proof fixtures", () => {
    it("aligns OpenAPI, SDK contract, alert manifest, and filing selector hashes with generated regular and offering operations", () => {
        const specBytes = readFileSync(resolve(__dirname, "../../../openapi.json"));

        const specSha256 = createHash("sha256").update(specBytes).digest("hex");

        expect(sdkContract.provenance.specSha256).toBe(specSha256);

        expect(alertFieldManifest.provenance.specSha256).toBe(specSha256);

        expect(filingFormSelection.provenance.specSha256).toBe(specSha256);

        expect(FINANCIAL_CONTRACT_PIN).toBe(`21.0.0:${specSha256.slice(0, 16)}`);

        expect(OPERATIONS.getStandardizedFinancials.sdk.params).toHaveProperty("reported_only");

        expect(OPERATIONS.getAsReportedFinancialsDetailed.sdk.params).toHaveProperty("reported_only");

        expect(OPERATIONS.getFact.sdk.params).toMatchObject({
            as_of: { kind: "date" },
            filing: { kind: "string" },
            max_depth: { kind: "number" },
            max_members: { kind: "number" },
        });

        expect(OPERATIONS.getIpoFinancials).toMatchObject({
            method: "GET",
            path: "/v1/ipos/{ipo_id}/financials",
        });

        expect(OPERATIONS.getIpoFinancials.sdk.params).toMatchObject({
            as_of: { kind: "date" },
            basis: { kind: "string" },
            filing: { kind: "string" },
            ipo_id: { kind: "string" },
            reported_only: { kind: "boolean" },
            statement: { kind: "string" },
            with_formula: { kind: "boolean" },
        });
    });

    it("contains zero legacy derived or formula_str keys across all shared statement and member fixtures", () => {
        const forbidden = new Set(["derived", "formula_str"]);

        const fixtures = [
            AAPL_MEMBER_DETAILED,
            AAPL_MEMBER_PRESENTATION,
            AAPL_MEMBER_SUMMARY,
            FVAV_MEMBER_ONLY_DETAILED,
            FVAV_MEMBER_ONLY_PRESENTATION,
            FVAV_MEMBER_ONLY_SUMMARY,
            SYNTHETIC_BALANCE_MEMBER_DETAILED,
            SYNTHETIC_MEMBER_QUALITY_STATES,
            SYNTHETIC_Q4_MEMBER_DETAILED,
            SYNTHETIC_Q4_MEMBER_PRESENTATION,
            SYNTHETIC_TWO_AXIS_MEMBER_DETAILED,
            V2_AS_REPORTED_ANNUAL_LOOKUP,
            V2_AS_REPORTED_BALANCE_SHEET,
            V2_AS_REPORTED_DETAILED,
            V2_AS_REPORTED_PRESENTATION,
            V2_AS_REPORTED_Q4,
            V2_AS_REPORTED_SUMMARY,
            V2_CAGR,
            V2_CAGR_CALCULATIONS,
            V2_FACT,
            V2_FOREIGN_HTML_6K,
            V2_GROWTH,
            V2_IPO_F1_FINANCIALS,
            V2_RATIOS,
            V2_STANDARDIZED,
            V2_STANDARDIZED_DETAILED,
            V2_STANDARDIZED_QUALITY_CASES,
        ];

        expect(fixtures.flatMap(fixture => findForbiddenKeys(fixture, forbidden))).toEqual([]);
    });

    it("preserves explicit null, calculated, estimated, and reported quality states without implicit reported fallback", () => {
        const memberQualities = SYNTHETIC_MEMBER_QUALITY_STATES.data[0].statements.income_statement?.member_facts.map(fact => fact.quality);

        expect(memberQualities).toEqual(["reported", "calculated", "estimated", null]);

        const stdFacts = V2_STANDARDIZED_QUALITY_CASES.data[0].statements.income_statement?.facts;

        expect(stdFacts?.is_basic_weighted_average_shares_outstanding.quality).toBe("estimated");

        expect(stdFacts?.is_other_operating_income.quality).toBeNull();

        expect(stdFacts?.is_other_operating_income.source_kind).toBeNull();

        expect(stdFacts?.is_other_operating_income.proof_status).toBe("unavailable");

        expect(V2_CAGR_CALCULATIONS.data[0].quality.legacy).toBeNull();

        expect(V2_GROWTH.data[2].quality.is_total_revenue).toBeNull();

        expect(V2_RATIOS.data[1].quality.gross_margin_pct).toBe("estimated");
    });

    it("matches Task 11 period_math.json vectors for duration-weighted Q4 shares and foreign EUR 6-K HTML subtraction", () => {
        const sharesVector = periodMathFixtures.vectors.find(vector => vector.id === "readme_worked_example_365_273_92");

        const foreignVector = periodMathFixtures.vectors.find(vector => vector.id === "additive_loss_accepted_eur_html_6k");

        expect(sharesVector?.expected.result).toBe("1771358696");

        expect(V2_STANDARDIZED_QUALITY_CASES.data[0].statements.income_statement?.facts.is_basic_weighted_average_shares_outstanding.formula?.result).toBe(sharesVector?.expected.result);

        expect(foreignVector?.expected.result).toBe("-60000000");

        const foreignFact = V2_FOREIGN_HTML_6K.data[0].statements.income_statement?.facts.is_net_income;

        expect(foreignFact?.formula?.result).toBe(foreignVector?.expected.result);

        expect(foreignFact?.formula?.operands[1]).toMatchObject({
            currency: "EUR",
            form: "6-K",
            source_cell: { scale: 6, version_ref: "0001639920-24-000033:ex99_1" },
            source_kind: "html",
            unit_kind: "money",
        });
    });

    it("exercises expanded-scope F-1 availability, HTML units, nested registration proof, and unknown sources in offering fixtures", () => {
        const period = V2_IPO_F1_FINANCIALS.periods[0];

        expect(period.source).toMatchObject({ form: "F-1/A", kind: "html" });

        expect(period.currency).toBe("EUR");

        const [revenue, eps, unknown] = period.facts;

        expect(revenue).toMatchObject({
            accounting_standard: "ifrs",
            currency: "EUR",
            quality: "reported",
            scale: 6,
            source_cell: { printed_text: "€125.4", scale: 6, table: "f1_income_statement_0" },
            source_kind: "html",
            unit: "EUR",
            unit_kind: "money",
        });

        expect(eps).toMatchObject({
            quality: "estimated",
            reason_codes: ["inherited_estimate"],
            unit_kind: "per_share",
            value: "0.45",
        });

        const sharesOperand = eps.formula?.operands.find(operand => operand.ref === "q4_weighted_shares");

        expect(sharesOperand?.nested_proof).toMatchObject({
            method: "period_average_residual",
            quality: "estimated",
            result: "40000000",
            version: 1,
        });

        expect(sharesOperand?.nested_proof?.operands).toHaveLength(2);

        expect(unknown).toMatchObject({
            currency: null,
            formula: null,
            proof_status: "unavailable",
            quality: null,
            reason_codes: ["source_unresolved"],
            scale: null,
            source_cell: null,
            source_kind: null,
            unit_kind: "unknown",
        });
    });
});

describe("Task 43 per-column Standardized node maps, summary zero cells, and numeric exports", () => {
    it("builds per-column Standardized presentation node maps preserving quality, source, zero, and structural null ancestors", () => {
        const base = V2_STANDARDIZED.data[0];

        const col0 = {
            ...base,
            fiscal_quarter: 4,
            statements: {
                income_statement: {
                    facts: [
                        {
                            children: [
                                {
                                    currency: "USD",
                                    metric_id: "is_product_revenue",
                                    proof_status: "complete" as const,
                                    quality: "reported" as const,
                                    reason_codes: [],
                                    scale: 6,
                                    source_kind: "xbrl" as const,
                                    unit: "usd",
                                    unit_kind: "money" as const,
                                    value: 0,
                                },
                            ],
                            currency: "USD",
                            metric_id: "is_total_revenue",
                            proof_status: "unavailable" as const,
                            quality: null,
                            reason_codes: ["structural_ancestor"],
                            scale: 6,
                            source_kind: null,
                            unit: "usd",
                            unit_kind: "money" as const,
                            value: null,
                        },
                    ],
                },
            },
        };

        const col1 = {
            ...base,
            fiscal_quarter: 3,
            statements: {
                income_statement: {
                    facts: [
                        {
                            currency: "USD",
                            metric_id: "is_total_revenue",
                            proof_status: "complete" as const,
                            quality: "estimated" as const,
                            reason_codes: ["weighted_average_assumption"],
                            scale: 6,
                            source_kind: "calculation" as const,
                            unit: "usd",
                            unit_kind: "money" as const,
                            value: 94_036_000_000,
                        },
                    ],
                },
            },
        };

        const maps = standardizedColumnNodes([col0, col1], "income-statement");

        expect(maps).toHaveLength(2);

        expect(maps[0].get("is_total_revenue")).toMatchObject({ quality: null, value: null });

        expect(maps[0].get("is_product_revenue")).toMatchObject({ quality: "reported", source_kind: "xbrl", value: 0 });

        expect(maps[1].get("is_total_revenue")).toMatchObject({ quality: "estimated", source_kind: "calculation", value: 94_036_000_000 });

        expect(maps[1].get("is_product_revenue")).toBeUndefined();
    });

    it("preserves column-level quality and source for Standardized summary zero cells and As-Reported member cells with numeric CSV exports", () => {
        const stdRow = {
            ...V2_STANDARDIZED.data[0],
            statements: {
                income_statement: {
                    facts: {
                        is_other_operating_income: {
                            currency: "USD",
                            proof_status: "complete" as const,
                            quality: "reported" as const,
                            reason_codes: [],
                            scale: 6,
                            source_kind: "html" as const,
                            unit: "usd",
                            unit_kind: "money" as const,
                            value: 0,
                        },
                        is_total_revenue: {
                            currency: "USD",
                            proof_status: "complete" as const,
                            quality: "estimated" as const,
                            reason_codes: ["inherited_estimate"],
                            scale: 6,
                            source_kind: "calculation" as const,
                            unit: "usd",
                            unit_kind: "money" as const,
                            value: 114_477_000_000,
                        },
                    },
                },
            },
        };

        const stdLines = statementLines([stdRow], "income-statement", true);

        const zeroLine = stdLines.find(line => line.id === "is_other_operating_income");

        expect(zeroLine?.values[0]).toMatchObject({
            proofStatus: "complete",
            quality: "reported",
            sourceKind: "html",
            unitKind: "money",
            value: 0,
        });

        const stdCsv = toCsv(statementExportRows(stdLines, statementColumns([stdRow], "income-statement")));

        expect(stdCsv).toContain("is_other_operating_income");

        expect(stdCsv).toContain(",0\r\n");

        const memberLines = statementLines(SYNTHETIC_MEMBER_QUALITY_STATES.data, "income-statement", false);

        expect(memberLines.map(line => [line.values[0]?.quality, line.values[0]?.sourceKind])).toEqual([
            ["reported", "xbrl"],
            ["calculated", "calculation"],
            ["estimated", "calculation"],
            [null, null],
        ]);
    });
});

describe("Task 46 exact period intervals, foreign identity, and Task 11 vectors", () => {
    it("distinguishes annual, YTD H1, 9M, quarterly, TTM, and short periods without inventing Q2/Q4", () => {
        expect(periodIntervalDays("2024-01-01", "2024-12-31")).toBe(366);

        expect(periodIntervalDays("2024-01-01", "2024-06-30")).toBe(182);

        expect(periodIntervalDays("2024-01-01", "2024-09-30")).toBe(274);

        expect(periodIntervalText("2024-01-01", "2024-06-30")).toBe("Jan 1, 2024 – Jun 30, 2024 (182 days)");

        expect(periodLabel({ fiscal_quarter: 4, fiscal_year: 2024, period: "annual", period_end: "2024-12-31", period_start: "2024-01-01" })).toBe("2024");

        // Short inception / stub annual period is never labeled as a full year.
        expect(periodLabel({ fiscal_quarter: 4, fiscal_year: 2024, period: "annual", period_end: "2024-12-31", period_start: "2024-07-05" })).toBe("Short 2024 (180d)");

        // Six-month YTD H1 is never invented as Q2.
        expect(periodLabel({ fiscal_quarter: 2, fiscal_year: 2024, period: "ytd", period_end: "2024-06-30", period_start: "2024-01-01" })).toBe("YTD H1 2024");

        expect(periodLabel({ fiscal_quarter: 2, fiscal_year: 2024, period: "ytd" })).toBe("YTD H1 2024");

        // Nine-month YTD is labeled 9M, never Q3.
        expect(periodLabel({ fiscal_quarter: 3, fiscal_year: 2024, period: "ytd", period_end: "2024-09-30", period_start: "2024-01-01" })).toBe("9M 2024");

        // Half-year 6-month row on quarterly slot is never invented as Q2 or Q4.
        expect(periodLabel({ fiscal_quarter: 2, fiscal_year: 2024, period: "quarterly", period_end: "2024-06-30", period_start: "2024-01-01" })).toBe("H1 2024");

        expect(periodLabel({ fiscal_quarter: 4, fiscal_year: 2024, period: "quarterly", period_end: "2024-12-31", period_start: "2024-07-01" })).toBe("6M 2024 (184d)");

        // Normal standalone quarter and TTM remain distinct.
        expect(periodLabel({ fiscal_quarter: 4, fiscal_year: 2024, period: "quarterly", period_end: "2024-12-31", period_start: "2024-10-01" })).toBe("Q4 2024");

        expect(periodLabel({ fiscal_quarter: 4, fiscal_year: 2024, period: "ttm" })).toBe("TTM Q4 2024");

        // Short standalone period preserves day count.
        expect(periodLabel({ fiscal_quarter: 1, fiscal_year: 2025, period: "quarterly", period_end: "2025-02-14", period_start: "2025-01-01" })).toBe("Short Q1 2025 (45d)");
    });

    it("keeps label changes separate from proven identity in flat lines and preserves unchanged numeric CSV export", () => {
        const base = V2_AS_REPORTED_DETAILED.data[0];

        const row2024 = {
            ...base,
            company: { cik: "0001639920", ticker: "SPOT" },
            currency: "EUR",
            fiscal_quarter: 4,
            fiscal_year: 2024,
            period: "annual" as const,
            period_end: "2024-12-31",
            period_start: "2024-01-01",
            source: { ...base.source, form: "20-F" },
            statements: {
                income_statement: {
                    facts: {
                        "ifrs-full:Revenue": {
                            accession: "0001639920-25-000010",
                            company_label: "Total revenue",
                            currency: "EUR",
                            formula: null,
                            html_tag_id: "ix-rev-2024",
                            label: "Revenue",
                            original_accession: null,
                            original_filing_date: null,
                            original_label: null,
                            original_value: null,
                            proof_status: "complete" as const,
                            quality: "reported" as const,
                            reason_codes: [],
                            scale: 6,
                            source_cell: null,
                            source_kind: "xbrl" as const,
                            split_factor: null,
                            unit: "eur",
                            unit_kind: "money" as const,
                            value: 15_673_000_000,
                            value_as_reported: 15_673_000_000,
                        },
                    },
                    member_facts: [],
                },
            },
        };

        const row9m = {
            ...row2024,
            fiscal_quarter: 3,
            period: "ytd" as const,
            period_end: "2024-09-30",
            period_start: "2024-01-01",
            source: { ...base.source, accession: "0001639920-24-000033", form: "6-K" },
            statements: {
                income_statement: {
                    facts: {
                        "html:income_statement:revenue": {
                            ...row2024.statements.income_statement.facts["ifrs-full:Revenue"],
                            accession: "0001639920-24-000033",
                            company_label: "Total revenue",
                            html_tag_id: null,
                            source_kind: "html" as const,
                            value: 11_430_000_000,
                            value_as_reported: 11_430_000_000,
                        },
                        "ifrs-full:Revenue": {
                            ...row2024.statements.income_statement.facts["ifrs-full:Revenue"],
                            accession: "0001639920-24-000033",
                            company_label: "Revenues",
                            value: 11_430_000_000,
                            value_as_reported: 11_430_000_000,
                        },
                    },
                    member_facts: [],
                },
            },
        };

        const lines = statementLines([row2024, row9m], "income-statement", false);

        expect(lines.map(line => line.id)).toEqual(["ifrs-full:Revenue", "html:income_statement:revenue"]);

        expect(lines[0].title).toContain("Previously: Revenues");

        const columns = statementColumns([row2024, row9m], "income-statement");

        expect(columns.map(col => col.label)).toEqual(["2024", "9M 2024"]);

        expect(columns[1].title).toContain("Jan 1, 2024 – Sep 30, 2024 (274 days)");

        expect(columns[1].title).toContain("EUR");

        const csv = toCsv(statementExportRows(lines, columns));

        expect(csv).toContain("15673000000,,ifrs-full:Revenue,Total revenue,11430000000\r\n");

        expect(csv).toContain(",,html:income_statement:revenue,Total revenue,11430000000\r\n");
    });

    it("verifies Task 11 foreign IFRS, split, rounding, and half-year refusal vectors remain aligned", () => {
        const byId = new Map(periodMathFixtures.vectors.map(vector => [vector.id, vector]));

        expect(byId.get("ifrs_adjusted_weighted_average_shares")?.expected).toMatchObject({
            method: "period_average_residual",
            ok: true,
            quality: "calculated",
            result: "210956522",
            unit_kind: "shares",
        });

        expect(byId.get("repeating_split_and_cutoff_frozen")?.expected).toMatchObject({
            ok: true,
            result: "94043478",
            unit_kind: "shares",
        });

        expect(byId.get("rounding_half_even_boundary_ties_to_even")?.expected).toMatchObject({
            ok: true,
            result: "12",
        });

        expect(byId.get("refuse_fy_minus_h1_is_not_q4")?.expected).toMatchObject({
            ok: false,
            reason_code: "coverage_gap",
        });

        expect(byId.get("refuse_ambiguous_basic_diluted_ifrs")?.expected).toMatchObject({
            ok: false,
            reason_code: "ambiguous_share_basis",
        });
    });
});

describe("statementColumns across a company's legal entities", () => {
    it("keeps each period's own CIK, so a period before the change links its own filer", () => {
        const row = (cik: string, year: number) => ({
            company: { cik, ticker: "XOM" },
            currency: "USD",
            period_end: `${year}-12-31`,
            period_start: `${year}-01-01`,
            source: { accession: "0000000000-26-000001", filed_at: "2026-02-01T00:00:00Z", form: "10-K" },
            statements: {},
        }) as unknown as V2StatementPeriod;

        expect(statementColumns([row("0002115436", 2026), row("0000034088", 2025)], "income-statement").map(column => column.cik))
            .toEqual(["0002115436", "0000034088"]);
    });
});
