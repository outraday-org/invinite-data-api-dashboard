import { describe, expect, it } from "vitest";

import type { V2AsReportedPresentationNode } from "@/lib/api/types";

import { AAPL_MEMBER_PRESENTATION, FVAV_MEMBER_ONLY_PRESENTATION, SYNTHETIC_Q4_MEMBER_PRESENTATION } from "@/lib/financials/member-fixtures";

import { reportedTreeRows } from "./reported-tree";

const [sales, cost] = AAPL_MEMBER_PRESENTATION.data[0].statements.income_statement?.facts ?? [];

const [products, services, total] = sales.children ?? [];

const period = (label: string, facts: Array<V2AsReportedPresentationNode>) => ({ facts, label });

describe("reported presentation alignment", () => {
    it("keeps the full report's member hierarchy and the original preliminary column indexes", () => {
        const releaseTotal = { ...total, accession: "release", html_tag_id: "release-total", value: 15 };

        const reportTotal = { ...total, accession: "report", html_tag_id: "report-total", value: 12 };

        const releaseOnly = { concept: "PreliminaryOnly", depth: 0, key: "PreliminaryOnly", label: "Preliminary only", value: 5 };

        const branch = { children: [{ ...sales, children: [{ ...products, value: 8 }, reportTotal] }], concept: "Reported", depth: 0, key: "Reported", label: "Reported" };

        const rows = reportedTreeRows([
            { ...period("Q3", [releaseTotal, releaseOnly]), preliminary: true },
            period("Q2", [branch]),
        ]);

        expect(rows.map(row => row.metricId)).toEqual([branch.key, sales.key, products.key, total.key, releaseOnly.key]);

        expect(rows[1].parentId).toBe(rows[0].id);

        expect(rows[2].values).toEqual({ Q2: 8, Q3: undefined });

        expect(rows[3]).toMatchObject({ chartId: total.key, parentId: rows[1].id, values: { Q2: 12, Q3: 15 } });

        expect(rows[3].nodes?.get(0)).toBe(releaseTotal);

        expect(rows[3].nodes?.get(1)).toBe(reportTotal);

        expect(rows[4].values).toEqual({ Q2: undefined, Q3: 5 });
    });

    it("keeps filed group order and aligns values by the complete member key", () => {
        const olderOnly = { ...services, company_label: "Support", key: `${services.key}Legacy`, value: 0 };

        const rows = reportedTreeRows([
            period("Q3", [{ ...sales, children: [products, services, total] }, cost]),
            period("Q2", [{ ...sales, children: [{ ...products, value: 10 }, olderOnly, { ...total, value: 15 }] }]),
        ]);

        expect(rows.map(row => row.label)).toEqual([
            "Net sales", "Products", "Services", "Support", "Total net sales", "Cost of sales", "Products", "Services", "Total cost of sales",
        ]);

        expect(rows[1].values).toEqual({ Q2: 10, Q3: 78_678_000_000 });

        expect(rows[2].values).toEqual({ Q2: undefined, Q3: 30_739_000_000 });

        expect(rows[3]).toMatchObject({ preserve: true, values: { Q2: 0, Q3: undefined } });

        expect(rows[4].values).toEqual({ Q2: 15, Q3: 109_417_000_000 });

        expect(rows[0].nodes?.size).toBe(0);
    });

    it("places a group introduced by an older period around only its matching parent occurrence", () => {
        const a = { children: [total], concept: "first", depth: 0, key: "first", label: "First" };

        const b = { children: [{ ...total, value: 2 }], concept: "second", depth: 0, key: "second", label: "Second" };

        const rows = reportedTreeRows([
            period("Q3", [a, b]),
            period("Q2", [{ ...a, children: [{ ...total, value: 3 }] }, { ...b, children: [sales] }]),
        ]);

        const totals = rows.filter(row => row.metricId === total.key);

        expect(totals.map(row => row.values)).toEqual([{ Q2: 3, Q3: 109_417_000_000 }, { Q2: 109_417_000_000, Q3: 2 }]);

        expect(new Set(rows.map(row => row.id)).size).toBe(rows.length);

        expect(new Set(rows.map(row => row.chartId)).size).toBe(rows.length);

        expect(rows.find(row => row.id === totals[0].parentId)?.metricId).toBe("first");

        expect(rows.find(row => row.id === totals[1].parentId)?.metricId).toBe(sales.key);

        expect(totals[0].chartId).toBe(total.key);

        expect(totals[1].chartId).toMatch(/^path:/);
    });

    it("keeps a leading total and renders a member-only group without making up a total", () => {
        const leading = SYNTHETIC_Q4_MEMBER_PRESENTATION.data[0].statements.income_statement?.facts ?? [];

        const [costProducts] = cost.children ?? [];

        const rows = reportedTreeRows([period("Q4", [...leading, { ...cost, children: [costProducts] }])]);

        expect(rows.map(row => [row.label, row.isTotal, row.depth])).toEqual([
            ["Total revenue", true, 0], ["Products", false, 1], ["Cost of sales", false, 0], ["Products", false, 1],
        ]);
    });

    it("renders the API's captured member-only example (FVAV EPS per share class) as header and members only", () => {
        const facts = FVAV_MEMBER_ONLY_PRESENTATION.data[0].statements.income_statement?.facts ?? [];

        const rows = reportedTreeRows([period("Q3", facts)]);

        expect(rows.map(row => [row.metricId, row.isTotal, row.depth, row.values.Q3])).toEqual([
            ["NetIncomeLoss", false, 0, -211_499],
            ["EarningsPerShareBasic#group", false, 0, undefined],
            ["EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAOrdinarySharesSubjectToPossibleRedemptionMember", false, 1, -0.01],
            ["EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAAndBOrdinarySharesNotSubjectToRedemptionMember", false, 1, -0.01],
        ]);

        expect(rows[2].parentId).toBe(rows[1].id);

        expect(rows[3].parentId).toBe(rows[1].id);

        expect(rows.some(row => row.metricId === "EarningsPerShareBasic")).toBe(false);
    });

    it("keeps newer consolidated rows when they never had members", () => {
        const unrelated = { ...total, concept: "unrelated", key: "unrelated", label: "Unrelated" };

        const rows = reportedTreeRows([period("Q3", [unrelated, total]), period("Q2", [sales])]);

        expect(rows.map(row => row.metricId)).toEqual([unrelated.key, sales.key, products.key, services.key, total.key]);

        expect(rows[4].values).toEqual({ Q2: 109_417_000_000, Q3: 109_417_000_000 });
    });
});

describe("matching uniquely moved rows", () => {
    const parent = { concept: "Parent", depth: 0, key: "Parent", label: "Parent" };

    const nested = (key: string, children: Array<V2AsReportedPresentationNode>) => ({ ...parent, children, concept: key, key, label: key });

    it.each([true, false])("aligns a uniquely moved consolidated key and preserves its original period node (newest nested: %s)", (newestNested) => {
        const newest = { ...total, html_tag_id: "new-native-cell", value: 12 };

        const older = { ...total, accession: "older-source", html_tag_id: "old-native-cell", value: 11 };

        const rows = reportedTreeRows([
            period("Q3", newestNested ? [nested("Parent", [newest])] : [parent, newest]),
            period("Q2", newestNested ? [parent, older] : [nested("Parent", [older])]),
        ]);

        expect(rows.map(row => row.metricId)).toEqual(["Parent", total.key]);

        expect(rows[1].values).toEqual({ Q2: 11, Q3: 12 });

        expect(rows[1].nodes?.get(1)).toBe(older);

        expect(rows[1].parentId).toBe(newestNested ? rows[0].id : null);
    });

    it.each([true, false])("reconciles an older moved member group beside the current total (newest nested: %s)", (newestNested) => {
        const newest = { ...total, value: 12 };

        const olderTotal = { ...total, html_tag_id: "old-total", value: 11 };

        const older = { ...sales, children: [products, olderTotal] };

        const rows = reportedTreeRows([
            period("Q3", newestNested ? [nested("Parent", [newest])] : [parent, newest]),
            period("Q2", newestNested ? [parent, older] : [nested("MovedParent", [older])]),
        ]);

        expect(rows.map(row => row.metricId)).toEqual(["Parent", sales.key, products.key, total.key]);

        expect(rows[1].parentId).toBe(newestNested ? rows[0].id : null);

        expect(rows[2].values).toEqual({ Q2: products.value, Q3: undefined });

        expect(rows[3].values).toEqual({ Q2: 11, Q3: 12 });

        expect(rows[3].nodes?.get(1)).toBe(olderTotal);
    });

    it("does not carry repeated descendant keys through a uniquely moved ancestor", () => {
        const currentA = { ...total, value: 12 };

        const currentB = { ...total, value: 22 };

        const ancestor = nested("Moved", [nested("A", [currentA]), nested("B", [currentB])]);

        const recent = [nested("Parent", [ancestor])];

        const older = [nested("Moved", [nested("A", [{ ...currentA, value: 11 }]), nested("B", [{ ...currentB, value: 21 }])])];

        const values = reportedTreeRows([period("Q3", recent), period("Q2", older)])
            .filter(row => row.metricId === total.key).map(row => row.values);

        expect(values).toEqual([{ Q2: undefined, Q3: 12 }, { Q2: undefined, Q3: 22 }]);
    });

    it("matches a repeated key only at its exact path and never falls back when either period repeats it", () => {
        const a = { ...total, value: 12 };

        const b = { ...total, value: 22 };

        const rows = reportedTreeRows([
            period("Q3", [nested("A", [a]), nested("B", [b])]),
            period("Q2", [nested("A", [{ ...a, value: 11 }]), nested("C", [{ ...b, value: 21 }])]),
            period("Q1", [nested("C", [{ ...b, value: 20 }])]),
        ]).filter(row => row.metricId === total.key);

        expect(rows.map(row => row.values)).toEqual([{ Q1: undefined, Q2: 11, Q3: 12 }, { Q1: undefined, Q2: undefined, Q3: 22 }]);

        const [unique] = reportedTreeRows([
            period("Q3", [a]),
            period("Q2", [nested("A", [a]), nested("B", [b])]),
        ]);

        expect(unique.values).toEqual({ Q2: undefined, Q3: 12 });
    });

    it("disables cross-parent fallback when only an intermediate period repeats the consolidated key", () => {
        const a = { ...total, value: 12 };

        const b = { ...total, value: 22 };

        const rows = reportedTreeRows([
            period("Q3", [nested("A", [a]), nested("B", [])]),
            period("Q2", [nested("A", [{ ...a, value: 11 }]), nested("B", [{ ...b, value: 21 }])]),
            period("Q1", [nested("B", [{ ...b, value: 20 }])]),
        ]);

        const totals = rows.filter(row => row.metricId === total.key);

        expect(totals.map(row => row.values)).toEqual([{ Q1: undefined, Q2: 11, Q3: 12 }]);

        expect(totals[0].parentId).toBe(rows.find(row => row.metricId === "A")?.id);

        expect(totals[0].nodes?.has(2)).toBe(false);
    });

    it("keeps one member chart when the API's first concept placement switches parents", () => {
        const a = { ...total, value: 12 };

        const b = { ...total, value: 22 };

        const newest = { ...products, value: 8 };

        const older = { ...products, accession: "older-source", html_tag_id: "old-member", value: 7 };

        const recent = [nested("A", [{ ...sales, children: [newest, a] }]), nested("B", [b])];

        const rows = reportedTreeRows([
            period("Q3", recent),
            period("Q2", [nested("B", [{ ...sales, children: [older, { ...b, value: 21 }] }]), nested("A", [{ ...a, value: 11 }])]),
        ]);

        const [aRow, group, member, aTotal, bRow, bTotal] = rows;

        expect(rows.map(row => row.metricId)).toEqual(["A", sales.key, products.key, total.key, "B", total.key]);

        expect(group.parentId).toBe(aRow.id);

        expect(member).toMatchObject({
            chartId: products.key,
            id: reportedTreeRows([period("Q3", recent)])[2].id,
            parentId: group.id,
            values: { Q2: 7, Q3: 8 },
        });

        expect(member.nodes?.get(0)).toBe(newest);

        expect(member.nodes?.get(1)).toBe(older);

        expect(aTotal).toMatchObject({ chartId: total.key, parentId: group.id, values: { Q2: 11, Q3: 12 } });

        expect(bTotal).toMatchObject({ chartId: expect.stringMatching(/^path:/), parentId: bRow.id, values: { Q2: 21, Q3: 22 } });
    });

    it("retains an older-only subgroup under a wrapper whose direct member moved", () => {
        const newest = { ...products, value: 8 };

        const older = { ...products, accession: "older-source", html_tag_id: "old-member", value: 7 };

        const olderServices = { ...services, accession: "older-source", concept: "Z", html_tag_id: "old-nested-member", key: "Z|srt:ProductOrServiceAxis=us-gaap:ServiceMember", value: 500 };

        const subgroup = { ...sales, children: [olderServices], concept: "Z", key: "Z#group", label: "Nested revenue" };

        const rows = reportedTreeRows([
            period("Q3", [nested("A", [{ ...sales, children: [newest, { ...total, value: 12 }] }]), nested("B", [])]),
            period("Q2", [nested("B", [{ ...sales, children: [older, subgroup] }]), nested("A", [{ ...total, value: 11 }])]),
        ]);

        const [a, aGroup, member, aTotal, b, bGroup, zGroup, nestedMember] = rows;

        expect(rows.map(row => row.metricId)).toEqual(["A", sales.key, products.key, total.key, "B", sales.key, subgroup.key, olderServices.key]);

        expect(rows.map(row => row.parentId)).toEqual([null, a.id, aGroup.id, aGroup.id, null, b.id, bGroup.id, zGroup.id]);

        expect(new Set(rows.map(row => row.id)).size).toBe(rows.length);

        expect(new Set(rows.map(row => row.chartId)).size).toBe(rows.length);

        expect(member).toMatchObject({ chartId: products.key, values: { Q2: 7, Q3: 8 } });

        expect(member.nodes?.get(1)).toBe(older);

        expect(aTotal).toMatchObject({ chartId: total.key, values: { Q2: 11, Q3: 12 } });

        expect(nestedMember).toMatchObject({ chartId: olderServices.key, values: { Q2: 500, Q3: undefined } });

        expect(nestedMember.nodes?.get(1)).toBe(olderServices);
    });
});

describe("anchored historical union, captions, and pagination", () => {
    const leaf = (
        concept: string,
        label: string,
        value: null | number | undefined,
        extra: Partial<V2AsReportedPresentationNode> = {},
    ): V2AsReportedPresentationNode => ({
        concept,
        depth: 0,
        key: concept,
        label,
        value,
        ...extra,
    });

    function aaplQuarterFacts(
        quarter: number,
        year: number,
        options: { eps?: { basic: number; diluted: number }; zeroLine?: boolean } = {},
    ): Array<V2AsReportedPresentationNode> {
        const accession = `0000320193-${String(year).slice(-2)}-00000${quarter}`;

        const epsBlock = options.eps
            ? [
                    leaf("EarningsPerShareAbstract", "Earnings per share (Abstract)", null, {
                        children: [
                            leaf("EarningsPerShareBasic", "Earnings Per Share, Basic", options.eps.basic, {
                                accession,
                                company_label: "Basic",
                                depth: 1,
                                html_tag_id: `eps-basic-${year}-q${quarter}`,
                                proof_status: "complete",
                                quality: "reported",
                                source_kind: "xbrl",
                            }),
                            leaf("EarningsPerShareDiluted", "Earnings Per Share, Diluted", options.eps.diluted, {
                                accession,
                                company_label: "Diluted",
                                depth: 1,
                                html_tag_id: `eps-diluted-${year}-q${quarter}`,
                                proof_status: "complete",
                                quality: "reported",
                                source_kind: "xbrl",
                            }),
                        ],
                        company_label: "Earnings per share:",
                    }),
                ]
            : [];

        const zeroRow = options.zeroLine
            ? [
                    leaf("RestructuringCharges", "Restructuring Charges", 0, {
                        accession,
                        company_label: "Restructuring",
                        html_tag_id: `zero-${year}-q${quarter}`,
                        proof_status: "complete",
                        quality: "reported",
                        source_kind: "xbrl",
                    }),
                ]
            : [];

        return [
            sales,
            cost,
            leaf("GrossProfit", "Gross Profit", 54_770_000_000, { accession, company_label: "Gross margin", is_total: true }),
            leaf("OperatingExpensesAbstract", "Operating Expenses [Abstract]", null, {
                children: [
                    leaf("ResearchAndDevelopmentExpense", "Research and Development Expense", 8_000_000_000, { accession, company_label: "Research and development", depth: 1 }),
                    leaf("SellingGeneralAndAdministrativeExpense", "Selling, General and Administrative Expense", 6_500_000_000, { accession, company_label: "Selling, general and administrative", depth: 1 }),
                    leaf("OperatingExpenses", "Operating Expenses", 14_500_000_000, { accession, company_label: "Total operating expenses", depth: 1, is_total: true }),
                ],
                company_label: "Operating expenses:",
            }),
            leaf("OperatingIncomeLoss", "Operating Income (Loss)", 40_270_000_000, { accession, company_label: "Operating income", is_total: true }),
            ...zeroRow,
            leaf("NonoperatingIncomeExpense", "Nonoperating Income (Expense)", 250_000_000, { accession, company_label: "Other income/(expense), net" }),
            leaf("IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "Income (Loss) before Income Taxes", 40_520_000_000, {
                accession,
                company_label: "Income before provision for income taxes",
                is_total: true,
            }),
            leaf("IncomeTaxExpenseBenefit", "Income Tax Expense (Benefit)", 6_200_000_000, { accession, company_label: "Provision for income taxes" }),
            leaf("NetIncomeLoss", "Net Income (Loss)", 34_320_000_000, { accession, company_label: "Net income", is_total: true }),
            ...epsBlock,
            leaf("WeightedAverageNumberOfSharesOutstandingAbstract", "Weighted Average Shares [Abstract]", null, {
                children: [
                    leaf("WeightedAverageNumberOfSharesOutstandingBasic", "Weighted Average Number of Shares Outstanding, Basic", 15_100_000_000, {
                        accession,
                        company_label: "Basic",
                        depth: 1,
                        html_tag_id: quarter === 4 ? null : `shares-basic-${year}-q${quarter}`,
                        proof_status: "complete",
                        quality: quarter === 4 ? "calculated" : "reported",
                        source_kind: quarter === 4 ? "calculation" : "xbrl",
                    }),
                    leaf("WeightedAverageNumberOfSharesOutstandingDiluted", "Weighted Average Number of Shares Outstanding, Diluted", 15_200_000_000, {
                        accession,
                        company_label: "Diluted",
                        depth: 1,
                        html_tag_id: quarter === 4 ? null : `shares-diluted-${year}-q${quarter}`,
                        proof_status: "complete",
                        quality: quarter === 4 ? "calculated" : "reported",
                        source_kind: quarter === 4 ? "calculation" : "xbrl",
                    }),
                ],
                company_label: "Shares used in computing earnings per share:",
            }),
        ];
    }

    it.each([4, 8] as const)("places historical Q1–Q3 EPS after Net income and before Shares across %i columns when Q4 omits EPS", (count) => {
        const specs = [
            { label: "Q4 2026", quarter: 4, year: 2026 },
            { eps: { basic: 1.85, diluted: 1.84 }, label: "Q3 2026", quarter: 3, year: 2026 },
            { eps: { basic: 1.65, diluted: 1.64 }, label: "Q2 2026", quarter: 2, year: 2026 },
            { eps: { basic: 2.41, diluted: 2.4 }, label: "Q1 2026", quarter: 1, year: 2026 },
            { label: "Q4 2025", quarter: 4, year: 2025 },
            { eps: { basic: 1.57, diluted: 1.56 }, label: "Q3 2025", quarter: 3, year: 2025 },
            { eps: { basic: 1.53, diluted: 1.52 }, label: "Q2 2025", quarter: 2, year: 2025 },
            { eps: { basic: 2.19, diluted: 2.18 }, label: "Q1 2025", quarter: 1, year: 2025 },
        ].slice(0, count);

        const periods = specs.map(spec => period(spec.label, aaplQuarterFacts(spec.quarter, spec.year, { eps: spec.eps })));

        const rows = reportedTreeRows(periods);

        const keys = rows.map(row => row.metricId);

        expect(keys.filter(key => key === "EarningsPerShareAbstract")).toHaveLength(1);

        const netIncomeIndex = keys.indexOf("NetIncomeLoss");

        const epsAbstractIndex = keys.indexOf("EarningsPerShareAbstract");

        const sharesAbstractIndex = keys.indexOf("WeightedAverageNumberOfSharesOutstandingAbstract");

        expect(epsAbstractIndex).toBe(netIncomeIndex + 1);

        expect(sharesAbstractIndex).toBe(epsAbstractIndex + 3);

        const epsAbstract = rows[epsAbstractIndex];

        const epsBasic = rows[epsAbstractIndex + 1];

        const epsDiluted = rows[epsAbstractIndex + 2];

        const sharesBasic = rows[sharesAbstractIndex + 1];

        expect(epsBasic).toMatchObject({ depth: 1, label: "Basic", metricId: "EarningsPerShareBasic", parentId: epsAbstract.id });

        expect(epsDiluted).toMatchObject({ depth: 1, label: "Diluted", metricId: "EarningsPerShareDiluted", parentId: epsAbstract.id });

        expect(epsBasic.values["Q4 2026"]).toBeUndefined();

        expect(epsBasic.nodes?.has(0)).toBe(false);

        expect(epsBasic.values["Q3 2026"]).toBe(1.85);

        expect(epsBasic.nodes?.get(1)).toBe(periods[1].facts.find(f => f.concept === "EarningsPerShareAbstract")?.children?.[0]);

        if (count === 8) {
            expect(epsBasic.values["Q4 2025"]).toBeUndefined();

            expect(epsBasic.nodes?.has(4)).toBe(false);

            expect(epsBasic.values["Q1 2025"]).toBe(2.19);
        }

        // Identical "Basic" captions under EPS and Shares have distinct paths, links, and cells.
        expect(epsBasic.id).not.toBe(sharesBasic.id);

        expect(epsBasic.parentId).not.toBe(sharesBasic.parentId);

        expect(epsBasic.chartId).not.toBe(sharesBasic.chartId);

        expect(epsBasic.values["Q3 2026"]).not.toBe(sharesBasic.values["Q3 2026"]);

        // Subtotals from Task 2 carry isTotal.
        expect(rows.find(row => row.metricId === "OperatingIncomeLoss")?.isTotal).toBe(true);

        expect(rows.find(row => row.metricId === "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest")?.isTotal).toBe(true);

        expect(rows.find(row => row.metricId === "NetIncomeLoss")?.isTotal).toBe(true);
    });

    it("covers Q1-newest, annual, explicit Q4 EPS, legitimate zero rows, and empty or preliminary newest periods", () => {
        // Q1-newest with older Q4 missing EPS
        const q1Newest = reportedTreeRows([
            period("Q1 2027", aaplQuarterFacts(1, 2027, { eps: { basic: 2.5, diluted: 2.48 } })),
            period("Q4 2026", aaplQuarterFacts(4, 2026)),
        ]);

        const q1Eps = q1Newest.find(row => row.metricId === "EarningsPerShareBasic")!;

        expect(q1Eps.values).toEqual({ "Q1 2027": 2.5, "Q4 2026": undefined });

        expect(q1Eps.nodes?.has(1)).toBe(false);

        // Annual with older-only line
        const annual = reportedTreeRows([
            period("2026", aaplQuarterFacts(4, 2026)),
            period("2025", aaplQuarterFacts(4, 2025, { zeroLine: true })),
        ]);

        const zeroAnnual = annual.find(row => row.metricId === "RestructuringCharges")!;

        expect(zeroAnnual.values).toEqual({ 2025: 0, 2026: undefined });

        expect(zeroAnnual.nodes?.has(1)).toBe(true);

        // Explicit Q4 EPS value shown alongside Q1–Q3
        const explicitQ4 = reportedTreeRows([
            period("Q4 2026", aaplQuarterFacts(4, 2026, { eps: { basic: 1.92, diluted: 1.91 } })),
            period("Q3 2026", aaplQuarterFacts(3, 2026, { eps: { basic: 1.85, diluted: 1.84 } })),
        ]);

        expect(explicitQ4.find(row => row.metricId === "EarningsPerShareBasic")?.values).toEqual({ "Q3 2026": 1.85, "Q4 2026": 1.92 });

        // Empty newest period falls back to next full period and still merges older-only EPS
        const emptyNewest = reportedTreeRows([
            period("Q4 2026", []),
            period("Q3 2026", aaplQuarterFacts(3, 2026)),
            period("Q2 2026", aaplQuarterFacts(2, 2026, { eps: { basic: 1.65, diluted: 1.64 } })),
        ]);

        expect(emptyNewest.find(row => row.metricId === "EarningsPerShareBasic")?.values).toEqual({
            "Q2 2026": 1.65,
            "Q3 2026": undefined,
            "Q4 2026": undefined,
        });

        // Preliminary newest period keeps its column 0 cells while Q2 EPS merges into Q3 baseline
        const prelimNode = leaf("NetIncomeLoss", "Net Income (Loss)", 35_000_000_000, { company_label: "Net income" });

        const prelimNewest = reportedTreeRows([
            { ...period("Q4 2026", [prelimNode]), preliminary: true },
            period("Q3 2026", aaplQuarterFacts(3, 2026)),
            period("Q2 2026", aaplQuarterFacts(2, 2026, { eps: { basic: 1.65, diluted: 1.64 } })),
        ]);

        expect(prelimNewest.find(row => row.metricId === "NetIncomeLoss")?.nodes?.get(0)).toBe(prelimNode);

        expect(prelimNewest.find(row => row.metricId === "EarningsPerShareBasic")?.values["Q2 2026"]).toBe(1.65);
    });

    it("inserts missing runs after nearest predecessor, before next successor, or appended with no anchors, never reordering existing siblings", () => {
        const a = leaf("A", "A", 1);

        const b = leaf("B", "B", 2);

        const c = leaf("C", "C", 3);

        const beforeA1 = leaf("X1", "X1", 10);

        const beforeA2 = leaf("X2", "X2", 11);

        const afterA1 = leaf("Y1", "Y1", 20);

        const afterA2 = leaf("Y2", "Y2", 21);

        const afterB = leaf("Z1", "Z1", 30);

        // Successor-only run [X1, X2] before A; predecessor runs [Y1, Y2] after A and [Z1] after B
        const anchored = reportedTreeRows([
            period("Q4", [a, b, c]),
            period("Q3", [beforeA1, beforeA2, a, afterA1, afterA2, b, afterB, c]),
        ]);

        expect(anchored.map(row => row.metricId)).toEqual(["X1", "X2", "A", "Y1", "Y2", "B", "Z1", "C"]);

        // Reversed anchors in older period never reorder existing siblings [A, B]
        const reversed = reportedTreeRows([
            period("Q4", [a, b]),
            period("Q3", [b, afterB, a]),
        ]);

        expect(reversed.map(row => row.metricId)).toEqual(["A", "B", "Z1"]);

        // No shared anchors at all -> appended in original sibling order
        const noAnchors = reportedTreeRows([
            period("Q4", [a, b]),
            period("Q3", [beforeA1, beforeA2]),
        ]);

        expect(noAnchors.map(row => row.metricId)).toEqual(["A", "B", "X1", "X2"]);
    });

    it("prunes historical wrappers left empty when all descendants align elsewhere and never reintroduces suppressed repeated keys", () => {
        const netIncome = leaf("NetIncomeLoss", "Net income", 100);

        const movedWrapper = leaf("OldWrapperAbstract", "Old wrapper", null, { children: [leaf("NetIncomeLoss", "Net income", 90, { depth: 1 })] });

        const rows = reportedTreeRows([
            period("Q4", [netIncome]),
            period("Q3", [movedWrapper]),
        ]);

        expect(rows.map(row => row.metricId)).toEqual(["NetIncomeLoss"]);

        expect(rows[0].values).toEqual({ Q3: 90, Q4: 100 });

        // Repeated key with a unique child on a different path is never reintroduced as a detached parent
        const dupA = leaf("DupTotal", "Dup", 10);

        const dupB = leaf("DupTotal", "Dup", 20);

        const uniqueChild = leaf("UniqueChild", "Unique child", 5, { depth: 2 });

        const repeatedGuard = reportedTreeRows([
            period("Q4", [leaf("P1", "P1", null, { children: [dupA] }), leaf("P2", "P2", null, { children: [dupB] })]),
            period("Q3", [leaf("P3", "P3", null, { children: [leaf("DupTotal", "Dup", 30, { children: [uniqueChild], depth: 1 })] })]),
        ]);

        expect(repeatedGuard.filter(row => row.metricId === "DupTotal")).toHaveLength(2);

        expect(repeatedGuard.some(row => row.metricId === "P3")).toBe(false);
    });

    it("aligns older-only grouped members (FVAV member-only EPS) and keeps #group promotion IDs stable on pagination", () => {
        const fvavFacts = FVAV_MEMBER_ONLY_PRESENTATION.data[0].statements.income_statement?.facts ?? [];

        const fvavNetIncome = fvavFacts[0];

        const shares = leaf("WeightedAverageNumberOfSharesOutstandingBasic", "Basic shares", 1_000_000);

        const rows = reportedTreeRows([
            period("Q4", [fvavNetIncome, shares]),
            period("Q3", [...fvavFacts, shares]),
        ]);

        expect(rows.map(row => row.metricId)).toEqual([
            "NetIncomeLoss",
            "EarningsPerShareBasic#group",
            "EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAOrdinarySharesSubjectToPossibleRedemptionMember",
            "EarningsPerShareBasic|us-gaap:StatementClassOfStockAxis=fvav:ClassAAndBOrdinarySharesNotSubjectToRedemptionMember",
            "WeightedAverageNumberOfSharesOutstandingBasic",
        ]);

        expect(rows.some(row => row.metricId === "EarningsPerShareBasic")).toBe(false);

        // #group promotion across pages updates parentId and depth together while retaining consolidated id and chartId
        const page1 = [period("Q4", [total])];

        const page1Rows = reportedTreeRows(page1);

        const page2Rows = reportedTreeRows([...page1, period("Q3", [sales])]);

        const promotedTotal = page2Rows.find(row => row.metricId === total.key)!;

        const groupHeader = page2Rows.find(row => row.metricId === sales.key)!;

        expect(promotedTotal.id).toBe(page1Rows[0].id);

        expect(promotedTotal.chartId).toBe(page1Rows[0].chartId);

        expect(promotedTotal.parentId).toBe(groupHeader.id);

        expect(promotedTotal.depth).toBe(groupHeader.depth + 1);
    });

    it("keeps earlier inserts stable on pagination and withdraws unsafe matches when a later page proves a key repeated", () => {
        const page1Periods = [
            period("Q4 2026", aaplQuarterFacts(4, 2026)),
            period("Q3 2026", aaplQuarterFacts(3, 2026, { eps: { basic: 1.85, diluted: 1.84 } })),
            period("Q2 2026", aaplQuarterFacts(2, 2026, { eps: { basic: 1.65, diluted: 1.64 } })),
            period("Q1 2026", aaplQuarterFacts(1, 2026, { eps: { basic: 2.41, diluted: 2.4 } })),
        ];

        const page2Periods = [
            ...page1Periods,
            period("Q4 2025", aaplQuarterFacts(4, 2025)),
            period("Q3 2025", aaplQuarterFacts(3, 2025, { eps: { basic: 1.57, diluted: 1.56 } })),
        ];

        const firstPageRows = reportedTreeRows(page1Periods);

        const twoPageRows = reportedTreeRows(page2Periods);

        expect(twoPageRows.map(row => [row.id, row.parentId, row.chartId])).toEqual(
            firstPageRows.map(row => [row.id, row.parentId, row.chartId]),
        );

        // Pagination ambiguity exception: page 2 repeats K (moved in Q3) and H (historical-only under W)
        const p1 = [
            period("Q4", [leaf("ParentA", "Parent A", null, { children: [leaf("K", "K", 10, { depth: 1 })] })]),
            period("Q3", [
                leaf("ParentA", "Parent A", null, { children: [leaf("K", "K", 11, { depth: 1 })] }),
                leaf("WrapperW", "Wrapper W", null, { children: [leaf("H", "H", 50, { depth: 1 })] }),
            ]),
            period("Q2", [leaf("ParentB", "Parent B", null, { children: [leaf("K", "K", 12, { depth: 1 })] })]),
        ];

        const beforePage2 = reportedTreeRows(p1);

        expect(beforePage2.find(row => row.metricId === "K")?.values).toEqual({ Q2: 12, Q3: 11, Q4: 10 });

        expect(beforePage2.some(row => row.metricId === "WrapperW")).toBe(true);

        expect(beforePage2.some(row => row.metricId === "H")).toBe(true);

        const p2 = [
            ...p1,
            period("Q1", [
                leaf("ParentA", "Parent A", null, { children: [leaf("K", "K", 13, { depth: 1 }), leaf("H", "H", 60, { depth: 1 })] }),
                leaf("ParentC", "Parent C", null, { children: [leaf("K", "K", 14, { depth: 1 }), leaf("H", "H", 61, { depth: 1 })] }),
            ]),
        ];

        const afterPage2 = reportedTreeRows(p2);

        const kRow = afterPage2.find(row => row.metricId === "K")!;

        // Exact-path cells (Q4, Q3, Q1 under ParentA) preserved; unsafe cross-parent Q2 match withdrawn
        expect(kRow.values).toEqual({ Q1: 13, Q2: undefined, Q3: 11, Q4: 10 });

        expect(kRow.nodes?.has(2)).toBe(false);

        // Unsafe historical-only H withdrawn and emptied WrapperW pruned
        expect(afterPage2.some(row => row.metricId === "H")).toBe(false);

        expect(afterPage2.some(row => row.metricId === "WrapperW")).toBe(false);
    });

    it("prefers nonblank company_label over label over concept and preserves alternate taxonomy label in title", () => {
        const printed = leaf("OperatingIncomeLoss", "Operating Income (Loss)", 40, { company_label: "Operating income" });

        const blankCompany = leaf("GrossProfit", "Gross Profit", 50, { company_label: "   " });

        const conceptOnly = leaf("CustomConcept", "  ", 60, { company_label: "" });

        const sameLabel = leaf("NetIncomeLoss", "Net income", 30, { company_label: "Net income" });

        const rows = reportedTreeRows([period("Q3", [printed, blankCompany, conceptOnly, sameLabel, sales])]);

        expect(rows.find(row => row.metricId === "OperatingIncomeLoss")).toMatchObject({
            label: "Operating income",
            title: "Operating Income (Loss)",
        });

        expect(rows.find(row => row.metricId === "GrossProfit")).toMatchObject({
            label: "Gross Profit",
            title: undefined,
        });

        expect(rows.find(row => row.metricId === "CustomConcept")).toMatchObject({
            label: "CustomConcept",
            title: undefined,
        });

        expect(rows.find(row => row.metricId === "NetIncomeLoss")).toMatchObject({
            label: "Net income",
            title: undefined,
        });

        // Member row keeps both alternate taxonomy label and dimension text
        expect(rows.find(row => row.metricId === products.key)).toMatchObject({
            label: "Products",
            title: "Net sales · Product",
        });
    });

    it("keeps label changes separate from proven key identity and never collapses html:* and XBRL lines by label", () => {
        const periods = [
            {
                facts: [
                    {
                        company_label: "Total net sales",
                        concept: "ifrs-full:Revenue",
                        currency: "EUR",
                        depth: 0,
                        is_total: true,
                        key: "ifrs-full:Revenue",
                        label: "Revenue",
                        proof_status: "complete" as const,
                        quality: "reported" as const,
                        source_kind: "xbrl" as const,
                        unit: "eur",
                        unit_kind: "money" as const,
                        value: 15_673_000_000,
                    },
                ],
                label: "2024",
            },
            {
                facts: [
                    {
                        company_label: "Revenue",
                        concept: "ifrs-full:Revenue",
                        currency: "EUR",
                        depth: 0,
                        is_total: true,
                        key: "ifrs-full:Revenue",
                        label: "Revenue",
                        proof_status: "complete" as const,
                        quality: "reported" as const,
                        source_kind: "xbrl" as const,
                        unit: "eur",
                        unit_kind: "money" as const,
                        value: 13_247_000_000,
                    },
                    {
                        company_label: "Total net sales",
                        concept: "html:income_statement:revenue",
                        currency: "EUR",
                        depth: 0,
                        is_total: false,
                        key: "html:income_statement:revenue",
                        label: "Total net sales",
                        proof_status: "complete" as const,
                        quality: "reported" as const,
                        source_kind: "html" as const,
                        unit: "eur",
                        unit_kind: "money" as const,
                        value: 11_727_000_000,
                    },
                ],
                label: "9M 2024",
            },
        ];

        const rows = reportedTreeRows(periods);

        // Same proven key aligns across periods; unmapped html:* stays separate even with identical caption.
        expect(rows.map(row => [row.metricId, row.label, row.values])).toEqual([
            ["ifrs-full:Revenue", "Total net sales", { "9M 2024": 13_247_000_000, "2024": 15_673_000_000 }],
            ["html:income_statement:revenue", "Total net sales", { "9M 2024": 11_727_000_000, "2024": undefined }],
        ]);

        // Prior caption change is preserved separately in title when different from label/taxonomy label.
        const renamed = reportedTreeRows([
            {
                facts: [
                    {
                        company_label: "Total net sales",
                        concept: "us-gaap:Revenues",
                        depth: 0,
                        key: "us-gaap:Revenues",
                        label: "Revenues",
                        value: 28_263_000_000,
                    },
                ],
                label: "2024",
            },
            {
                facts: [
                    {
                        company_label: "Net system and service sales",
                        concept: "us-gaap:Revenues",
                        depth: 0,
                        key: "us-gaap:Revenues",
                        label: "Revenues",
                        value: 27_559_000_000,
                    },
                ],
                label: "2023",
            },
        ]);

        expect(renamed).toHaveLength(1);

        expect(renamed[0].title).toContain("Previously: Net system and service sales");
    });

    it("aligns a SPOT-shaped API facts[].children fixture with root removed, two depth-0 headers, and separate depth-1 Basic/Diluted children", () => {
        const spotQuarter = (
            q: string,
            values: { epsBasic: number; epsDiluted: number; sharesBasic: number; sharesDiluted: number },
        ): Array<V2AsReportedPresentationNode> => [
            {
                company_label: "Revenue",
                concept: "html:revenue",
                currency: "EUR",
                depth: 0,
                key: "html:revenue",
                label: "Revenue",
                proof_status: "complete",
                quality: "reported",
                source_kind: "html",
                unit: "eur",
                unit_kind: "money",
                value: q === "Q3 2025" ? 4_272_000_000 : 4_193_000_000,
            },
            {
                children: [
                    {
                        company_label: "Basic",
                        concept: "html:earnings_per_share_basic",
                        currency: "EUR",
                        depth: 1,
                        key: "html:earnings_per_share_basic",
                        label: "Basic",
                        proof_status: "complete",
                        quality: "reported",
                        source_kind: "html",
                        unit: "eur/shares",
                        unit_kind: "per_share",
                        value: values.epsBasic,
                    },
                    {
                        company_label: "Diluted",
                        concept: "html:earnings_per_share_diluted",
                        currency: "EUR",
                        depth: 1,
                        key: "html:earnings_per_share_diluted",
                        label: "Diluted",
                        proof_status: "complete",
                        quality: "reported",
                        source_kind: "html",
                        unit: "eur/shares",
                        unit_kind: "per_share",
                        value: values.epsDiluted,
                    },
                ],
                company_label: "Earnings per share",
                concept: "html:earnings_per_share",
                depth: 0,
                key: "html:earnings_per_share",
                label: "Earnings per share",
                value: null,
            },
            {
                children: [
                    {
                        company_label: "Basic",
                        concept: "html:weighted_average_ordinary_shares_basic",
                        depth: 1,
                        key: "html:weighted_average_ordinary_shares_basic",
                        label: "Basic",
                        proof_status: "complete",
                        quality: "reported",
                        source_kind: "html",
                        unit: "shares",
                        unit_kind: "shares",
                        value: values.sharesBasic,
                    },
                    {
                        company_label: "Diluted",
                        concept: "html:weighted_average_ordinary_shares_diluted",
                        depth: 1,
                        key: "html:weighted_average_ordinary_shares_diluted",
                        label: "Diluted",
                        proof_status: "complete",
                        quality: "reported",
                        source_kind: "html",
                        unit: "shares",
                        unit_kind: "shares",
                        value: values.sharesDiluted,
                    },
                ],
                company_label: "Weighted-average ordinary shares",
                concept: "html:weighted_average_ordinary_shares",
                depth: 0,
                key: "html:weighted_average_ordinary_shares",
                label: "Weighted-average ordinary shares",
                value: null,
            },
        ];

        const rows = reportedTreeRows([
            period("Q3 2025", spotQuarter("Q3 2025", { epsBasic: 3.28, epsDiluted: 3.19, sharesBasic: 205_100_000, sharesDiluted: 210_900_000 })),
            period("Q2 2025", spotQuarter("Q2 2025", { epsBasic: 1.48, epsDiluted: 1.44, sharesBasic: 204_200_000, sharesDiluted: 209_800_000 })),
        ]);

        // Statement root is absent; two depth-0 headers each own separate depth-1 Basic/Diluted children.
        expect(rows.map(row => [row.metricId, row.label, row.depth])).toEqual([
            ["html:revenue", "Revenue", 0],
            ["html:earnings_per_share", "Earnings per share", 0],
            ["html:earnings_per_share_basic", "Basic", 1],
            ["html:earnings_per_share_diluted", "Diluted", 1],
            ["html:weighted_average_ordinary_shares", "Weighted-average ordinary shares", 0],
            ["html:weighted_average_ordinary_shares_basic", "Basic", 1],
            ["html:weighted_average_ordinary_shares_diluted", "Diluted", 1],
        ]);

        const [, epsHeader, epsBasic, epsDiluted, sharesHeader, sharesBasic, sharesDiluted] = rows;

        expect(epsHeader.parentId).toBeNull();

        expect(sharesHeader.parentId).toBeNull();

        expect(epsBasic.parentId).toBe(epsHeader.id);

        expect(epsDiluted.parentId).toBe(epsHeader.id);

        expect(sharesBasic.parentId).toBe(sharesHeader.id);

        expect(sharesDiluted.parentId).toBe(sharesHeader.id);

        expect(new Set(rows.map(row => row.id)).size).toBe(rows.length);

        expect(new Set(rows.map(row => row.chartId)).size).toBe(rows.length);

        expect(epsBasic.values).toEqual({ "Q2 2025": 1.48, "Q3 2025": 3.28 });

        expect(epsDiluted.values).toEqual({ "Q2 2025": 1.44, "Q3 2025": 3.19 });

        expect(sharesBasic.values).toEqual({ "Q2 2025": 204_200_000, "Q3 2025": 205_100_000 });

        expect(sharesDiluted.values).toEqual({ "Q2 2025": 209_800_000, "Q3 2025": 210_900_000 });
    });
});
