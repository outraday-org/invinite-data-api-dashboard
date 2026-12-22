import { describe, expect, it } from "vitest";

import type { StatementType } from "@/lib/api/types";

import type { FlowBasis, FlowFact, FlowMemberRow, FlowQuality } from "./types";

import { buildFlowGraph } from "./build-flow-graph";
import prunedProvenance from "./fixtures/pruned-provenance.json";
import { fixtureRow, syntheticReportedRow } from "./flow-fixtures";
import { flowFactsOf, flowMembersOf } from "./from-api";
import { isPerShare, isPerShareUnit } from "./per-share";
import { isMonetaryRootFact } from "./root-eligibility";
import { calculationRoot, flowSpecFor } from "./statement-specs";
import { statementFlowView } from "./statement-view";

const fact = (key: string, value: number, quality: FlowQuality = "reported", children: Array<string> = []): FlowFact => ({
    calculation: children.length > 0 ? children.map(childKey => ({ key: childKey, weight: 1 })) : undefined,
    key,
    label: key,
    quality,
    value,
});

const map = (...facts: Array<FlowFact>) => new Map(facts.map(row => [row.key, row]));

const withQuality = (row: FlowFact, quality: FlowQuality | undefined): FlowFact => {
    const { quality: _omitted, ...rest } = row;

    return quality === undefined ? rest : { ...rest, quality };
};

const tree = (...statuses: [] | [FlowQuality | undefined, FlowQuality | undefined]) => {
    const [root, child] = statuses.length > 0 ? statuses : ["reported" as const, "reported" as const];

    return map(withQuality(fact("Total", 100, "reported", ["Subtotal"]), root), withQuality(fact("Subtotal", 100, "reported", ["Revenue"]), child), fact("Revenue", 100));
};

const view = (facts = tree(), members: Array<FlowMemberRow> = [], basis: FlowBasis = "as-reported") => statementFlowView(facts, members, basis, "income-statement", "USD");

const member = (key: string, value: number, quality?: FlowQuality): FlowMemberRow => ({
    axis: "ProductAxis",
    concept: "Revenue",
    key,
    label: key,
    member: key,
    ...(quality !== undefined ? { quality } : {}),
    value,
});

describe("adapter provenance is explicit, never inferred from fiscal period or truthiness", () => {
    it.each([
        ["reported", "reported"],
        ["calculated", "calculated"],
        ["estimated", "estimated"],
        [null, null],
        [undefined, undefined],
        [false, undefined],
        [true, undefined],
        ["unknown", undefined],
        [0, undefined],
    ] as const)("preserves only canonical quality %s", (quality, expected) => {
        const row = fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", { Total: { quality, value: 100 } }, [
            { concept: "Total", dimensions: [{ axis: "a", member: "m" }], key: "Total|a=m", quality, value: 100 },
        ]);

        expect(flowFactsOf(row, "income-statement", "as-reported").get("Total")?.quality).toBe(expected);

        expect(flowMembersOf(row, "income-statement", "as-reported")[0]?.quality).toBe(expected);
    });

    it("legacy derived: false without quality is never upgraded to reported", () => {
        const row = fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", {
            Revenue: { derived: false, value: 100 },
            Total: { calculation: [{ concept: "Revenue", weight: 1 }], derived: false, value: 100 },
        });

        const facts = flowFactsOf(row, "income-statement", "as-reported");

        expect(facts.get("Total")?.quality).toBeUndefined();

        expect(view(facts)).toMatchObject({ kind: "totals-only", reason: "unknown" });
    });

    it("syntheticReportedRow preserves explicit null and non-reported quality defaults", () => {
        const row = syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "income-statement", {
            Calc: { quality: "calculated", value: 10 },
            Defaulted: { value: 100 },
            Est: { quality: "estimated", value: 20 },
            ExplicitNull: { quality: null, value: 30 },
        }, [
            { concept: "Defaulted", dimensions: [{ axis: "a", member: "m1" }], key: "Defaulted|a=m1", value: 60 },
            { concept: "Defaulted", dimensions: [{ axis: "a", member: "m2" }], key: "Defaulted|a=m2", quality: null, value: 40 },
            { concept: "Defaulted", dimensions: [{ axis: "a", member: "m3" }], key: "Defaulted|a=m3", quality: "estimated", value: 40 },
        ]);

        const facts = flowFactsOf(row, "income-statement", "as-reported");

        expect(facts.get("Defaulted")?.quality).toBe("reported");

        expect(facts.get("Calc")?.quality).toBe("calculated");

        expect(facts.get("Est")?.quality).toBe("estimated");

        expect(facts.get("ExplicitNull")?.quality).toBeNull();

        const members = flowMembersOf(row, "income-statement", "as-reported");

        expect(members.map(rowItem => rowItem.quality)).toEqual(["reported", null, "estimated"]);
    });

    it("the original trimmed fixture cannot prove reported status, and is not relabelled reported", () => {
        const facts = flowFactsOf(fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement"), "income-statement", "as-reported");

        expect([...facts.values()].every(row => row.quality === undefined)).toBe(true);

        expect(view(facts)).toMatchObject({ kind: "totals-only", reason: "unknown" });
    });

    it("retains supplied standardized units, never uses period currency as a unit", () => {
        const row = fixtureRow("AAPL FY2026 Q4", "standardized", "income-statement", { opaque: { unit: "EUR/shares", value: 2 } });

        expect(flowFactsOf(row, "income-statement", "standardized").get("opaque")?.unit).toBe("EUR/shares");

        expect(view(flowFactsOf(row, "income-statement", "standardized"), [], "standardized").kind).toBe("no-monetary");
    });
});

describe("statement-level monetary eligibility", () => {
    it.each([
        ["calculated", "reported", "calculated"],
        ["reported", "calculated", "calculated"],
        ["estimated", "reported", "estimated"],
        ["reported", "estimated", "estimated"],
        ["calculated", "estimated", "estimated"],
        ["estimated", "calculated", "estimated"],
        ["calculated", null, "calculated"],
        ["estimated", null, "estimated"],
        [null, "reported", "unknown"],
        ["reported", null, "unknown"],
        [undefined, "reported", "unknown"],
        ["reported", undefined, "unknown"],
    ] as const)("parent %s, child %s suppresses the WHOLE statement with reason %s", (parent, child, reason) => {
        expect(view(tree(parent, child))).toMatchObject({ kind: "totals-only", reason, totals: [{ key: "Total", value: 100 }] });
    });

    it("transitive calculated/estimated/null grandchild suppresses; unrelated non-reported fact does not", () => {
        for (const [quality, reason] of [["calculated", "calculated"], ["estimated", "estimated"], [null, "unknown"]] as const) {
            const facts = tree();

            facts.set("Revenue", fact("Revenue", 100, quality));

            expect(view(facts)).toMatchObject({ kind: "totals-only", reason });
        }

        const facts = tree();

        facts.set("UnrelatedCalc", fact("UnrelatedCalc", 200, "calculated"));

        facts.set("UnrelatedEst", fact("UnrelatedEst", 300, "estimated"));

        facts.set("UnrelatedNull", fact("UnrelatedNull", 400, null));

        expect(view(facts).kind).toBe("graph");
    });

    it.each(["calculated", "estimated", null, undefined] as const)("undrawn zero/scaled/depth descendants with quality %s do not suppress a reported graph", (quality) => {
        const zero = map(fact("Total", 100, "reported", ["Revenue", "Zero"]), fact("Revenue", 100), fact("Zero", 0, quality, ["Hidden"]), fact("Hidden", 100, quality));

        const scaled = map(fact("Total", 100, "reported", ["Subtotal"]), fact("Subtotal", 50, "reported", ["Hidden"]), fact("Hidden", 50, quality));

        scaled.get("Total")!.calculation = [{ key: "Subtotal", weight: 2 }];

        const depth = map(fact("Total", 100, "reported", ["N1"]));

        for (let level = 1; level <= 9; level += 1) depth.set(`N${level}`, fact(`N${level}`, 100, level === 9 ? quality : "reported", level < 9 ? [`N${level + 1}`] : []));

        for (const facts of [zero, scaled, depth]) {
            const result = view(facts);

            expect(result.kind).toBe("graph");

            if (result.kind === "graph") expect(result.graph.nodes.some(node => node.key === "Hidden" || node.key === "Zero" || node.key === "N9")).toBe(false);
        }
    });

    it("the actually drawn scaled fact or depth-boundary fact still suppresses when calculated or estimated", () => {
        const scaled = map(fact("Total", 100, "reported", ["Subtotal"]), fact("Subtotal", 50, "calculated", ["Hidden"]), fact("Hidden", 50));

        scaled.get("Total")!.calculation = [{ key: "Subtotal", weight: 2 }];

        expect(view(scaled)).toMatchObject({ kind: "totals-only", reason: "calculated" });

        const depth = map(fact("Total", 100, "reported", ["N1"]));

        for (let level = 1; level <= 9; level += 1) depth.set(`N${level}`, fact(`N${level}`, 100, level === 8 ? "estimated" : "reported", level < 9 ? [`N${level + 1}`] : []));

        expect(view(depth)).toMatchObject({ kind: "totals-only", reason: "estimated" });
    });

    const realCases: ReadonlyArray<{ facts: Record<string, Record<string, unknown>>; name: string; statement: StatementType }> = [
        { facts: prunedProvenance.amzn2011Q3Income.row.statements.income_statement.facts, name: "114558 AMZN FY2011 Q3 income, source 0001193125-12-436012", statement: "income-statement" },
        { facts: prunedProvenance.zeroExcessTaxCashFlow.row.statements.cash_flow.facts, name: "64348 FY2011 Q3 cash flow zero excess-tax witnesses", statement: "cash-flow" },
    ];

    it.each(realCases)("real reported graph remains drawn: $name", ({ facts: raw, statement }) => {
        // Only the envelope is supplied by the test helper; captured fact values/provenance are untouched.
        const facts = flowFactsOf(fixtureRow("AAPL FY2026 Q4", "as-reported", statement, raw), statement, "as-reported");

        const hidden = [...facts.values()].filter(row => row.quality === "calculated" && row.value === 0);

        expect(hidden.length).toBeGreaterThan(0);

        const result = statementFlowView(facts, [], "as-reported", statement, "USD");

        expect(result.kind).toBe("graph");

        if (result.kind === "graph") {
            expect(result.graph.links.length).toBeGreaterThan(0);

            expect(result.graph.nodes.some(node => hidden.some(hiddenFact => hiddenFact.key === node.key))).toBe(false);
        }
    });

    it("reported facts draw, even when the period happens to be YTD/Q1; missing child is not derived", () => {
        const facts = tree();

        facts.get("Subtotal")!.calculation = [{ key: "Revenue", weight: 1 }, { key: "Missing", weight: 1 }];

        expect(view(facts).kind).toBe("graph");
    });

    it("selected calculated/estimated/null/unknown printed rows suppress; reported draws; unselected axes/lines do not", () => {
        expect(view(tree(), [member("Products", 60, "reported"), member("Services", 40, "reported")]).kind).toBe("graph");

        for (const [quality, reason] of [["calculated", "calculated"], ["estimated", "estimated"], [null, "unknown"], [undefined, "unknown"]] as const) {
            const rows = [member("Products", 60, "reported"), member("Services", 40, quality)];

            expect(view(tree(), rows)).toMatchObject({ kind: "totals-only", reason });
        }

        expect(view(tree(), [member("Does not sum", 20, "estimated")]).kind).toBe("graph");

        expect(view(tree(), [member("Products", 60, "calculated"), member("Services", 40, "estimated")].map(row => ({ ...row, concept: "Undrawn" }))).kind).toBe("graph");
    });

    it("standardized is exempt from provenance suppression, not per-share filtering", () => {
        expect(view(tree("calculated", "estimated"), [], "standardized").kind).toBe("graph");
    });

    it("never fabricates the missing balance-sheet right total while suppressed", () => {
        const facts = map(fact("Assets", 100, "reported", ["Cash"]), fact("Cash", 100), fact("Liabilities", 70, "calculated"), fact("StockholdersEquity", 30));

        expect(statementFlowView(facts, [], "as-reported", "balance-sheet", "USD")).toMatchObject({ kind: "totals-only", reason: "calculated", totals: [{ key: "Assets", value: 100 }, { key: "Liabilities", value: 70 }, { key: "StockholdersEquity", value: 30 }] });
    });

    it("EPS-only and genuine no-calculation are different states", () => {
        expect(view(map(fact("EarningsPerShareBasic", 3, "reported", ["EPSPart"]))).kind).toBe("no-monetary");

        expect(view(map(fact("Revenue", 100))).kind).toBe("no-calculation");
    });
});

describe("per-share classification parity with backend shared/per_share_concepts.py", () => {
    it.each(["EarningsPerShareBasic", "EarningsPerShareExcludingNetEarningsAttributedToParticipatingSecuritiesBasic", "EarningsPerShareBasicIncludingExtraordinaryItems", "EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted", "us-gaap:EarningsPerShareDiluted", "custom:IncomeLossFromContinuingOperationsPerBasicShare", "CommonStockDividendsPerShareCashPaid", "TreasuryStockAcquiredAverageCostPerShare", "custom_IncomePerBasicAndDilutedShareDeclared", "is_basic_eps", "is_diluted_eps", "is_total_revenue_per_share", "bs_total_debt_per_share", "bs_net_debt_per_share", "bs_tangible_book_value_per_share", "cfs_dividend_per_share", "cfs_free_cash_flow_per_share"])("excludes %s", key => expect(isPerShare(key)).toBe(true));

    it.each(["AntidilutiveSecuritiesExcludedFromComputationOfEarningsPerShareAmount", "SharesForDilutedEarningsPerShareCalculation", "WeightedAverageNumberOfDilutedSharesOutstanding", "EntityCommonStockSharesOutstanding", "is_basic_weighted_average_shares_outstanding"])("keeps share COUNT %s", key => expect(isPerShare(key, "shares")).toBe(false));

    it.each(["usdPerShare", "USD/shares", "iso4217_USD_per_shares", "JPY_PER_shares", "PerShare"])("honors supplied unit %s", unit => expect(isPerShareUnit(unit)).toBe(true));

    it.each(["USD", "shares", "votingrightpershare", "vote_per_share", "Unit12"])("does not classify %s as a currency-per-share unit", unit => expect(isPerShareUnit(unit)).toBe(false));

    it("per-share roots cannot claim a monetary subtree or be chosen by closure size", () => {
        const facts = tree();

        facts.set("EarningsPerShareDiluted", fact("EarningsPerShareDiluted", 1000, "calculated", ["Total", "Subtotal", "Revenue"]));

        expect(calculationRoot(facts)).toBe("Total");

        expect(view(facts).kind).toBe("graph");
    });

    it.each(["as-reported", "standardized"] as const)("%s: EPS/count-only trees are not money, but a real monetary fallback remains eligible", (basis) => {
        const eps = basis === "as-reported" ? "EarningsPerShareBasic" : "is_basic_eps";

        const count = basis === "as-reported" ? "WeightedAverageNumberOfSharesOutstandingBasic" : "is_basic_weighted_average_shares_outstanding";

        const facts = map(
            { ...fact(eps, 2, "reported", [count]), unit: "usdPerShare" },
            { ...fact(count, 100, "reported", ["BasicCount", "IncrementalCount"]), unit: "shares" },
            { ...fact("BasicCount", 60), unit: "shares" },
            { ...fact("IncrementalCount", 40), unit: "xbrli:shares" },
        );

        expect(isPerShare(count, "shares")).toBe(false);

        expect(isMonetaryRootFact(facts.get(count)!)).toBe(false);

        expect(calculationRoot(facts)).toBeNull();

        expect(view(facts, [], basis).kind).toBe("no-monetary");

        facts.set("MoneyTotal", { ...fact("MoneyTotal", 200, "reported", ["Revenue"]), unit: "USD" });

        facts.set("Revenue", { ...fact("Revenue", 200), unit: "USD" });

        const result = view(facts, [], basis);

        expect(calculationRoot(facts)).toBe("MoneyTotal");

        expect(result.kind).toBe("graph");

        if (result.kind === "graph") expect(result.graph.nodes.some(node => node.key === count)).toBe(false);

        expect(facts.get(count)?.value).toBe(100);
    });

    it("only authoritative count aliases or explicit shares units reject roots; opaque ids and ambiguous words do not", () => {
        expect(isMonetaryRootFact(fact("WeightedAverageNumberOfSharesOutstandingBasic", 100))).toBe(false);

        expect(isPerShare("WeightedAverageNumberOfSharesOutstandingBasic")).toBe(false);

        expect(isMonetaryRootFact({ ...fact("AmbiguousShareAmount", 100), unit: "Unit12" })).toBe(true);
    });

    it("per-share children are excluded even with direct builder use and a bridge", () => {
        const facts = map(fact("Total", 100, "reported", ["Revenue", "EarningsPerShareBasic"]), fact("Revenue", 100), fact("EarningsPerShareBasic", 2, "calculated"));

        const spec = flowSpecFor("as-reported", "income-statement", facts);

        const graph = buildFlowGraph(facts, { ...spec, bridges: { Total: { approximate: false, terms: [{ key: "Revenue", weight: 1 }, { key: "EarningsPerShareBasic", weight: 1 }] } } });

        expect(graph.nodes.some(node => node.key === "EarningsPerShareBasic")).toBe(false);

        expect(view(facts).kind).toBe("graph");
    });
});
