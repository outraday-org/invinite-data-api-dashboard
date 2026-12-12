import { describe, expect, it } from "vitest";

import type { StatementType } from "@/lib/api/types";

import type { FlowBasis, FlowFact, FlowMemberRow } from "./types";

import { buildFlowGraph } from "./build-flow-graph";
import prunedProvenance from "./fixtures/pruned-provenance.json";
import { fixtureRow } from "./flow-fixtures";
import { flowFactsOf, flowMembersOf } from "./from-api";
import { isPerShare, isPerShareUnit } from "./per-share";
import { isMonetaryRootFact } from "./root-eligibility";
import { calculationRoot, flowSpecFor } from "./statement-specs";
import { statementFlowView } from "./statement-view";

const fact = (key: string, value: number, derived: boolean | undefined = false, children: Array<string> = []): FlowFact => ({
    calculation: children.length > 0 ? children.map(childKey => ({ key: childKey, weight: 1 })) : undefined,
    derived,
    key,
    label: key,
    value,
});

const map = (...facts: Array<FlowFact>) => new Map(facts.map(row => [row.key, row]));

const tree = (...statuses: [] | [boolean | undefined, boolean | undefined]) => {
    const [root, child] = statuses.length > 0 ? statuses : [false, false];

    return map({ ...fact("Total", 100, false, ["Subtotal"]), derived: root }, { ...fact("Subtotal", 100, false, ["Revenue"]), derived: child }, fact("Revenue", 100));
};

const view = (facts = tree(), members: Array<FlowMemberRow> = [], basis: FlowBasis = "as-reported") => statementFlowView(facts, members, basis, "income-statement", "USD");

const member = (key: string, value: number, derived?: boolean): FlowMemberRow => ({ axis: "ProductAxis", concept: "Revenue", derived, key, label: key, member: key, value });

describe("adapter provenance is explicit, never inferred from fiscal period or truthiness", () => {
    it.each([false, true, undefined, null, "false", 0])("preserves only the actual boolean %s", (derived) => {
        const row = fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", { Total: { derived, value: 100 } }, [
            { concept: "Total", derived, dimensions: [{ axis: "a", member: "m" }], key: "Total|a=m", value: 100 },
        ]);

        const expected = typeof derived === "boolean" ? derived : undefined;

        expect(flowFactsOf(row, "income-statement", "as-reported").get("Total")?.derived).toBe(expected);

        expect(flowMembersOf(row, "income-statement", "as-reported")[0]?.derived).toBe(expected);
    });

    it("the original trimmed fixture cannot prove reported status, and is not relabelled false", () => {
        const facts = flowFactsOf(fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement"), "income-statement", "as-reported");

        expect([...facts.values()].every(row => row.derived === undefined)).toBe(true);

        expect(view(facts)).toMatchObject({ kind: "totals-only", reason: "unknown" });
    });

    it("retains supplied standardized units, never uses period currency as a unit", () => {
        const row = fixtureRow("AAPL FY2026 Q4", "standardized", "income-statement", { opaque: { unit: "EUR/shares", value: 2 } });

        expect(flowFactsOf(row, "income-statement", "standardized").get("opaque")?.unit).toBe("EUR/shares");

        expect(view(flowFactsOf(row, "income-statement", "standardized"), [], "standardized").kind).toBe("no-monetary");
    });
});

describe("statement-level monetary eligibility", () => {
    it.each([[true, false], [false, true], [true, true], [undefined, false], [false, undefined]] as const)("parent %s, child %s suppresses the WHOLE statement", (parent, child) => {
        expect(view(tree(parent, child))).toMatchObject({ kind: "totals-only", reason: parent === true || child === true ? "derived" : "unknown", totals: [{ key: "Total", value: 100 }] });
    });

    it("transitive derived grandchild suppresses, unrelated derived fact does not", () => {
        const facts = tree();

        facts.set("Revenue", fact("Revenue", 100, true));

        expect(view(facts)).toMatchObject({ kind: "totals-only", reason: "derived" });

        facts.set("Revenue", fact("Revenue", 100));

        facts.set("Unrelated", fact("Unrelated", 200, true));

        expect(view(facts).kind).toBe("graph");
    });

    it.each([true, undefined])("undrawn zero/scaled/depth descendants with status %s do not suppress a reported graph", (derived) => {
        const zero = map(fact("Total", 100, false, ["Revenue", "Zero"]), fact("Revenue", 100), { ...fact("Zero", 0, true, ["Hidden"]), derived }, { ...fact("Hidden", 100), derived });

        const scaled = map(fact("Total", 100, false, ["Subtotal"]), fact("Subtotal", 50, false, ["Hidden"]), { ...fact("Hidden", 50), derived });

        scaled.get("Total")!.calculation = [{ key: "Subtotal", weight: 2 }];

        const depth = map(fact("Total", 100, false, ["N1"]));

        for (let level = 1; level <= 9; level += 1) depth.set(`N${level}`, { ...fact(`N${level}`, 100, false, level < 9 ? [`N${level + 1}`] : []), ...(level === 9 ? { derived } : {}) });

        for (const facts of [zero, scaled, depth]) {
            const result = view(facts);

            expect(result.kind).toBe("graph");

            if (result.kind === "graph") expect(result.graph.nodes.some(node => node.key === "Hidden" || node.key === "Zero" || node.key === "N9")).toBe(false);
        }
    });

    it("the actually drawn scaled fact or depth-boundary fact still suppresses when derived", () => {
        const scaled = map(fact("Total", 100, false, ["Subtotal"]), fact("Subtotal", 50, true, ["Hidden"]), fact("Hidden", 50));

        scaled.get("Total")!.calculation = [{ key: "Subtotal", weight: 2 }];

        expect(view(scaled)).toMatchObject({ kind: "totals-only", reason: "derived" });

        const depth = map(fact("Total", 100, false, ["N1"]));

        for (let level = 1; level <= 9; level += 1) depth.set(`N${level}`, fact(`N${level}`, 100, level === 8, level < 9 ? [`N${level + 1}`] : []));

        expect(view(depth)).toMatchObject({ kind: "totals-only", reason: "derived" });
    });

    const realCases: ReadonlyArray<{ facts: Record<string, Record<string, unknown>>; name: string; statement: StatementType }> = [
        { facts: prunedProvenance.amzn2011Q3Income.row.statements.income_statement.facts, name: "114558 AMZN FY2011 Q3 income, source 0001193125-12-436012", statement: "income-statement" },
        { facts: prunedProvenance.zeroExcessTaxCashFlow.row.statements.cash_flow.facts, name: "64348 FY2011 Q3 cash flow zero excess-tax witnesses", statement: "cash-flow" },
    ];

    it.each(realCases)("real reported graph remains drawn: $name", ({ facts: raw, statement }) => {
        // Only the envelope is supplied by the test helper; captured fact values/provenance are untouched.
        const facts = flowFactsOf(fixtureRow("AAPL FY2026 Q4", "as-reported", statement, raw), statement, "as-reported");

        const hidden = [...facts.values()].filter(row => row.derived === true && row.value === 0);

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

    it("selected derived/unknown printed rows suppress; unselected axes/lines do not", () => {
        const rows = [member("Products", 60, false), member("Services", 40, true)];

        expect(view(tree(), rows)).toMatchObject({ kind: "totals-only", reason: "derived" });

        rows[1].derived = undefined;

        expect(view(tree(), rows)).toMatchObject({ kind: "totals-only", reason: "unknown" });

        expect(view(tree(), [member("Does not sum", 20, true)]).kind).toBe("graph");

        expect(view(tree(), rows.map(row => ({ ...row, concept: "Undrawn" }))).kind).toBe("graph");
    });

    it("standardized is exempt from provenance suppression, not per-share filtering", () => {
        expect(view(tree(true, true), [], "standardized").kind).toBe("graph");
    });

    it("never fabricates the missing balance-sheet right total while suppressed", () => {
        const facts = map(fact("Assets", 100, false, ["Cash"]), fact("Cash", 100), fact("Liabilities", 70, true), fact("StockholdersEquity", 30));

        expect(statementFlowView(facts, [], "as-reported", "balance-sheet", "USD")).toMatchObject({ kind: "totals-only", totals: [{ key: "Assets", value: 100 }, { key: "Liabilities", value: 70 }, { key: "StockholdersEquity", value: 30 }] });
    });

    it("EPS-only and genuine no-calculation are different states", () => {
        expect(view(map(fact("EarningsPerShareBasic", 3, false, ["EPSPart"]))).kind).toBe("no-monetary");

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

        facts.set("EarningsPerShareDiluted", fact("EarningsPerShareDiluted", 1000, true, ["Total", "Subtotal", "Revenue"]));

        expect(calculationRoot(facts)).toBe("Total");

        expect(view(facts).kind).toBe("graph");
    });

    it.each(["as-reported", "standardized"] as const)("%s: EPS/count-only trees are not money, but a real monetary fallback remains eligible", (basis) => {
        const eps = basis === "as-reported" ? "EarningsPerShareBasic" : "is_basic_eps";

        const count = basis === "as-reported" ? "WeightedAverageNumberOfSharesOutstandingBasic" : "is_basic_weighted_average_shares_outstanding";

        const facts = map(
            { ...fact(eps, 2, false, [count]), unit: "usdPerShare" },
            { ...fact(count, 100, false, ["BasicCount", "IncrementalCount"]), unit: "shares" },
            { ...fact("BasicCount", 60), unit: "shares" },
            { ...fact("IncrementalCount", 40), unit: "xbrli:shares" },
        );

        expect(isPerShare(count, "shares")).toBe(false);

        expect(isMonetaryRootFact(facts.get(count)!)).toBe(false);

        expect(calculationRoot(facts)).toBeNull();

        expect(view(facts, [], basis).kind).toBe("no-monetary");

        facts.set("MoneyTotal", { ...fact("MoneyTotal", 200, false, ["Revenue"]), unit: "USD" });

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
        const facts = map(fact("Total", 100, false, ["Revenue", "EarningsPerShareBasic"]), fact("Revenue", 100), fact("EarningsPerShareBasic", 2, true));

        const spec = flowSpecFor("as-reported", "income-statement", facts);

        const graph = buildFlowGraph(facts, { ...spec, bridges: { Total: { approximate: false, terms: [{ key: "Revenue", weight: 1 }, { key: "EarningsPerShareBasic", weight: 1 }] } } });

        expect(graph.nodes.some(node => node.key === "EarningsPerShareBasic")).toBe(false);

        expect(view(facts).kind).toBe("graph");
    });
});
