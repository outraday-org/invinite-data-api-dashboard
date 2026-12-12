import { describe, expect, it } from "vitest";

import type { StatementType } from "@/lib/api/types";

import type { FlowFixtureName } from "./flow-fixtures";
import type { FlowBasis, FlowFact, FlowGraph, FlowSpec } from "./types";

import { buildFlowGraph, MAX_FLOW_DEPTH, MAX_NOT_DRAWN_NAMES, NO_CALCULATION_TEXT, nodeBalances, RESIDUAL_LABEL, residualTolerance } from "./build-flow-graph";
import { fixtureRow } from "./flow-fixtures";
import { flowCurrency, flowFactsOf, hasCalculation } from "./from-api";
import { flowSpecFor } from "./statement-specs";

const facts = (...list: Array<FlowFact>) => new Map(list.map(fact => [fact.key, fact]));

const fact = (key: string, value: number, calculation?: Array<[string, number]>): FlowFact => ({
    calculation: calculation?.map(([child, weight]) => ({ key: child, weight })),
    key,
    label: key,
    value,
});

const spec = (root: string, extra: Partial<FlowSpec> = {}): FlowSpec => ({ bridges: {}, root, ...extra });

const linkValue = (graph: FlowGraph, source: string, target: string) => graph.links.find(link => link.source === source && link.target === target)?.value;

const real = (name: FlowFixtureName, basis: FlowBasis, statement: StatementType) => {
    const map = flowFactsOf(fixtureRow(name, basis, statement), statement, basis);

    return { facts: map, graph: buildFlowGraph(map, flowSpecFor(basis, statement, map)) };
};

/** Every node with both inflows and outflows has them equal within the residual tolerance of its value. */
function expectBalanced(graph: FlowGraph) {
    for (const [id, { in: inflow, out: outflow }] of nodeBalances(graph)) {
        if (inflow === 0 || outflow === 0) continue;

        const node = graph.nodes.find(candidate => candidate.id === id)!;

        expect(Math.abs(inflow - outflow), `${id}: in ${inflow} out ${outflow}`).toBeLessThanOrEqual(residualTolerance(node.value) + 1);
    }

    for (const link of graph.links) expect(link.value).toBeGreaterThan(0);
}

describe("buildFlowGraph on real detailed records (Data API 18.6 candidate)", () => {
    const cases: Array<[FlowFixtureName, FlowBasis, StatementType]> = [
        ["AAPL FY2026 Q4", "as-reported", "balance-sheet"],
        ["AAPL FY2026 Q4", "as-reported", "income-statement"],
        ["AAPL FY2026 Q4", "as-reported", "cash-flow"],
        ["AAPL FY2026 Q4", "standardized", "balance-sheet"],
        ["AAPL FY2026 Q4", "standardized", "income-statement"],
        ["AAPL FY2026 Q4", "standardized", "cash-flow"],
        ["NVDA FY2027 Q2", "as-reported", "balance-sheet"],
        ["NVDA FY2027 Q2", "as-reported", "cash-flow"],
        ["NVDA FY2027 Q2", "standardized", "balance-sheet"],
        ["NVDA FY2027 Q2", "standardized", "income-statement"],
        ["NVDA FY2027 Q2", "standardized", "cash-flow"],
        ["PNC FY2026 Q3", "as-reported", "balance-sheet"],
        ["PNC FY2026 Q3", "as-reported", "income-statement"],
        ["PNC FY2026 Q3", "standardized", "balance-sheet"],
        ["PNC FY2026 Q3", "standardized", "income-statement"],
    ];

    it.each(cases)("%s %s %s: draws, every node balanced, no negative link", (name, basis, statement) => {
        const { graph } = real(name, basis, statement);

        expect(graph.links.length).toBeGreaterThan(0);

        expectBalanced(graph);
    });

    it("AAPL balance sheet as reported: assets left, liabilities + equity right, the center link = total assets", () => {
        const { graph } = real("AAPL FY2026 Q4", "as-reported", "balance-sheet");

        expect(linkValue(graph, "Assets", "LiabilitiesAndStockholdersEquity")).toBe(404_548_000_000);

        expect(graph.links.filter(link => link.target === "AssetsCurrent")).toHaveLength(6);

        expect(linkValue(graph, "AssetsCurrent", "Assets")).toBe(173_857_000_000);

        expect(linkValue(graph, "LiabilitiesAndStockholdersEquity", "Liabilities")).toBe(292_455_000_000);

        // Equity 112.093 B with a negative AOCI (−6.422 B): equity and AOCI flow into "…, before deductions", which splits.
        expect(linkValue(graph, "StockholdersEquity", "gross:StockholdersEquity")).toBe(112_093_000_000);

        expect(linkValue(graph, "AccumulatedOtherComprehensiveIncomeLossNetOfTax", "gross:StockholdersEquity")).toBe(6_422_000_000);

        expect(linkValue(graph, "gross:StockholdersEquity", "CommonStocksIncludingAdditionalPaidInCapital")).toBe(104_815_000_000);

        expect(graph.nodes.some(node => node.kind === "residual")).toBe(false);
    });

    it("AAPL income statement as reported: revenue → gross margin + cost of sales → operating income → … → net income", () => {
        const { graph } = real("AAPL FY2026 Q4", "as-reported", "income-statement");

        const revenue = "RevenueFromContractWithCustomerExcludingAssessedTax";

        expect(linkValue(graph, revenue, "GrossProfit")).toBe(54_820_000_000);

        expect(linkValue(graph, revenue, "CostOfGoodsAndServicesSold")).toBe(59_657_000_000);

        expect(linkValue(graph, "GrossProfit", "OperatingIncomeLoss")).toBe(35_631_000_000);

        expect(linkValue(graph, "GrossProfit", "OperatingExpenses")).toBe(19_189_000_000);

        expect(linkValue(graph, "OperatingExpenses", "ResearchAndDevelopmentExpense")).toBe(11_730_000_000);

        expect(linkValue(graph, "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "NetIncomeLoss")).toBe(30_711_000_000);

        expect(linkValue(graph, "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "IncomeTaxExpenseBenefit")).toBe(5_424_000_000);

        expect(graph.nodes.find(node => node.id === "NetIncomeLoss")?.kind).toBe("total");

        // Share counts remain visible in the not-drawn note; per-share facts never enter the monetary builder.
        expect(graph.notes.find(note => note.kind === "not-drawn")?.text).toContain("Basic (in shares)");

        expect(graph.notes.find(note => note.kind === "not-drawn")?.text).not.toContain("dollars per share");
    });

    it("AAPL cash flow as reported: a net DEcrease is the loss source that, with CFO + CFI, covers financing", () => {
        const { graph } = real("AAPL FY2026 Q4", "as-reported", "cash-flow");

        const root = "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect";

        expect(graph.nodes.find(node => node.id === root)?.kind).toBe("loss");

        expect(linkValue(graph, root, "NetCashProvidedByUsedInFinancingActivities")).toBe(3_239_000_000);

        expect(linkValue(graph, `gross:${root}`, "NetCashProvidedByUsedInFinancingActivities")).toBe(28_101_000_000 + 1_531_000_000);

        // Financing (−32.871 B) splits OUT into its payments (each weight −1, and "Other" −51 M weight +1: all uses).
        expect(linkValue(graph, "NetCashProvidedByUsedInFinancingActivities", "PaymentsForRepurchaseOfCommonStock")).toBe(24_296_000_000);

        expect(linkValue(graph, "NetCashProvidedByUsedInFinancingActivities", "ProceedsFromPaymentsForOtherFinancingActivities")).toBe(51_000_000);

        // Operating cash: net income and the add-backs flow in; the working-capital increases are offsets.
        expect(linkValue(graph, "NetIncomeLoss", "gross:NetCashProvidedByUsedInOperatingActivities")).toBe(30_711_000_000);
    });

    it("PNC standardized balance sheet: total assets far above current + noncurrent → a residual inflow, still balanced", () => {
        const { graph } = real("PNC FY2026 Q3", "standardized", "balance-sheet");

        const rest = graph.nodes.find(node => node.id === "rest:bs_total_assets");

        expect(rest?.kind).toBe("residual");

        expect(rest?.label).toBe(RESIDUAL_LABEL);

        expect(linkValue(graph, "rest:bs_total_assets", "bs_total_assets")).toBe(627_816_000_000 - 33_178_000_000 - 13_317_000_000);

        expect(graph.notes.some(note => note.nodeId === "rest:bs_total_assets")).toBe(true);
    });

    it("PNC standardized income statement: the approximate EBT bridge's NEGATIVE difference is an offset 'Other'", () => {
        const { graph } = real("PNC FY2026 Q3", "standardized", "income-statement");

        // EBT 2.622 B < operating income 6.393 B: operating income → EBT + Other (3.771 B).
        expect(linkValue(graph, "is_operating_income", "is_ebt")).toBe(2_622_000_000);

        expect(linkValue(graph, "is_operating_income", "rest:is_ebt")).toBe(3_771_000_000);

        expect(graph.notes.find(note => note.nodeId === "rest:is_ebt")?.text).toContain("Not a reporting identity");

        // The net-income bridge is exact: no residual.
        expect(graph.nodes.some(node => node.id === "rest:is_net_income")).toBe(false);
    });
});

describe("buildFlowGraph rules (synthetic)", () => {
    it("an expanded line below the root with a negative value is a loss where the spec says so (FU3629 3); its flows are unchanged", () => {
        const list = [
            fact("Ebt", 2, [["OperatingIncome", 1], ["Nonoperating", 1]]),
            fact("OperatingIncome", -3, [["GrossProfit", 1], ["Opex", -1]]),
            fact("GrossProfit", 7),
            fact("Opex", 10),
            fact("Nonoperating", 5),
        ];

        const plain = buildFlowGraph(facts(...list), spec("Ebt"));

        const losses = buildFlowGraph(facts(...list), spec("Ebt", { lossSubtotals: true }));

        expect(plain.nodes.find(node => node.id === "OperatingIncome")?.kind).toBe("total");

        expect(losses.nodes.find(node => node.id === "OperatingIncome")?.kind).toBe("loss");

        // A leaf part (never expanded) keeps its role; the root keeps the root rule.
        expect(losses.nodes.find(node => node.id === "Ebt")?.kind).toBe("total");

        expect(losses.links).toEqual(plain.links);

        expectBalanced(losses);
    });

    it("the specs: income statement and balance sheet colour negative subtotals as losses, the cash flow never", () => {
        const map = facts(fact("Root", 1));

        expect(flowSpecFor("as-reported", "income-statement", map).lossSubtotals).toBe(true);

        expect(flowSpecFor("standardized", "balance-sheet", map).lossSubtotals).toBe(true);

        expect(flowSpecFor("as-reported", "cash-flow", map).lossSubtotals).toBeUndefined();

        expect(flowSpecFor("standardized", "cash-flow", map).lossSubtotals).toBeUndefined();
    });

    it("a net loss: the loss node (red) flows into the costs beside revenue; no negative link", () => {
        const graph = buildFlowGraph(facts(
            fact("NetIncome", -5, [["Revenue", 1], ["Costs", -1]]),
            fact("Revenue", 10),
            fact("Costs", 15, [["Cogs", 1], ["Opex", 1]]),
            fact("Cogs", 9),
            fact("Opex", 6),
        ), spec("NetIncome"));

        expect(graph.nodes.find(node => node.id === "NetIncome")?.kind).toBe("loss");

        expect(linkValue(graph, "Revenue", "Costs")).toBe(10);

        expect(linkValue(graph, "NetIncome", "Costs")).toBe(5);

        expect(linkValue(graph, "Costs", "Cogs")).toBe(9);

        expectBalanced(graph);
    });

    it("a loss with several deductions: they are reached through one 'Deductions from …' node", () => {
        const graph = buildFlowGraph(facts(
            fact("NetIncome", -2, [["Revenue", 1], ["Cogs", -1], ["Opex", -1]]),
            fact("Revenue", 10),
            fact("Cogs", 7),
            fact("Opex", 5),
        ), spec("NetIncome"));

        expect(linkValue(graph, "Revenue", "deductions:NetIncome")).toBe(10);

        expect(linkValue(graph, "NetIncome", "deductions:NetIncome")).toBe(2);

        expect(linkValue(graph, "deductions:NetIncome", "Opex")).toBe(5);

        expectBalanced(graph);
    });

    it("a cash flow with negative CFI / CFF: the gross node takes the inflows, the magnitudes are right", () => {
        const graph = buildFlowGraph(facts(
            fact("NetChange", 10, [["Cfo", 1], ["Cfi", 1], ["Cff", 1]]),
            fact("Cfo", 100),
            fact("Cfi", -60, [["Capex", -1], ["Proceeds", 1]]),
            fact("Capex", 70),
            fact("Proceeds", 10),
            fact("Cff", -30),
        ), spec("NetChange"));

        // One inflow (CFO) is the hub; with a second one it would be gross:NetChange.
        expect(linkValue(graph, "Cfo", "NetChange")).toBe(10);

        expect(linkValue(graph, "Cfo", "Cfi")).toBe(60);

        expect(linkValue(graph, "Cfo", "Cff")).toBe(30);

        // CFI (−60) splits out: proceeds offset the capex through "CFI, before deductions" (the one payment is the hub).
        expect(linkValue(graph, "Cfi", "Capex")).toBe(60);

        expect(linkValue(graph, "Proceeds", "Capex")).toBe(10);

        const two = buildFlowGraph(facts(
            fact("NetChange", 10, [["Cfo", 1], ["Fx", 1], ["Cff", 1]]),
            fact("Cfo", 35),
            fact("Fx", 5),
            fact("Cff", -30),
        ), spec("NetChange"));

        expect(linkValue(two, "Cfo", "gross:NetChange")).toBe(35);

        expect(linkValue(two, "gross:NetChange", "NetChange")).toBe(10);

        expect(linkValue(two, "gross:NetChange", "Cff")).toBe(30);

        expectBalanced(graph);

        expectBalanced(two);
    });

    it("PPE net = gross − accumulated depreciation: gross is the hub; several gross lines meet in a gross node", () => {
        const hub = buildFlowGraph(facts(
            fact("PpeNet", 40, [["PpeGross", 1], ["AccDep", -1]]),
            fact("PpeGross", 100),
            fact("AccDep", 60),
        ), spec("PpeNet"));

        expect(linkValue(hub, "PpeGross", "PpeNet")).toBe(40);

        expect(linkValue(hub, "PpeGross", "AccDep")).toBe(60);

        const gross = buildFlowGraph(facts(
            fact("PpeNet", 40, [["Land", 1], ["Buildings", 1], ["AccDep", -1]]),
            fact("Land", 30),
            fact("Buildings", 70),
            fact("AccDep", 60),
        ), spec("PpeNet"));

        expect(gross.nodes.find(node => node.id === "gross:PpeNet")?.label).toBe("PpeNet, before deductions");

        expect(linkValue(gross, "gross:PpeNet", "PpeNet")).toBe(40);

        expect(linkValue(gross, "gross:PpeNet", "AccDep")).toBe(60);

        expectBalanced(gross);
    });

    it("a missing child ends in the residual, with a note", () => {
        const graph = buildFlowGraph(facts(
            fact("Total", 100, [["A", 1], ["B", 1], ["Missing", 1]]),
            fact("A", 50),
            fact("B", 20),
        ), spec("Total"));

        expect(linkValue(graph, "rest:Total", "Total")).toBe(30);

        expect(graph.notes.find(note => note.nodeId === "rest:Total")?.text).toContain("1 of its terms have no value");
    });

    it("a total none of whose parts has a value stays a leaf (no 100 % 'Other')", () => {
        const graph = buildFlowGraph(facts(
            fact("Total", 100, [["Cash", 1], ["B", 1]]),
            fact("Cash", 60, [["Gone", 1], ["AlsoGone", 1]]),
            fact("B", 40),
        ), spec("Total"));

        expect(graph.nodes.find(node => node.id === "Cash")?.kind).toBe("source");

        expect(graph.nodes.some(node => node.id === "rest:Cash")).toBe(false);
    });

    it("parts that EXCEED the total: the residual is an offset (hub → total + Other)", () => {
        const graph = buildFlowGraph(facts(fact("Total", 100, [["A", 1]]), fact("A", 130)), spec("Total"));

        expect(linkValue(graph, "A", "Total")).toBe(100);

        expect(linkValue(graph, "A", "rest:Total")).toBe(30);

        expectBalanced(graph);
    });

    it("a weight other than ±1: the part is drawn with weight × value and not itemized further (a note); ±1 parts still are", () => {
        const graph = buildFlowGraph(
            facts(fact("Total", 70, [["A", 2], ["B", 1]]), fact("A", 30, [["A1", 1], ["A2", 1]]), fact("A1", 20), fact("A2", 10), fact("B", 10, [["B1", 1]]), fact("B1", 10)),
            spec("Total"),
        );

        expect(linkValue(graph, "A", "Total")).toBe(60);

        expect(linkValue(graph, "A1", "A")).toBeUndefined();

        expect(linkValue(graph, "B1", "B")).toBe(10);

        expect(graph.notes.find(note => note.kind === "weighted")?.nodeId).toBe("A");

        expectBalanced(graph);
    });

    it("the 'not drawn' note names at most MAX_NOT_DRAWN_NAMES lines, then counts the rest", () => {
        const extra = Array.from({ length: MAX_NOT_DRAWN_NAMES + 3 }, (_, index) => fact(`X${index}`, 5));

        const graph = buildFlowGraph(facts(fact("Total", 10, [["A", 1]]), fact("A", 10), ...extra), spec("Total"));

        const note = graph.notes.find(entry => entry.kind === "not-drawn")!.text;

        expect(note).toContain(`X${MAX_NOT_DRAWN_NAMES - 1}`);

        expect(note).not.toContain(`X${MAX_NOT_DRAWN_NAMES},`);

        expect(note.endsWith(" and 3 more.")).toBe(true);
    });

    it("a difference within 0.5 % draws no residual", () => {
        const graph = buildFlowGraph(facts(fact("Total", 1000, [["A", 1], ["B", 1]]), fact("A", 600), fact("B", 397)), spec("Total"));

        expect(graph.nodes.some(node => node.kind === "residual")).toBe(false);
    });

    it("a child under two parents is placed once, with a note", () => {
        const graph = buildFlowGraph(facts(
            fact("Total", 100, [["X", 1], ["Y", 1]]),
            fact("X", 60, [["Shared", 1], ["A", 1]]),
            fact("Y", 40, [["Shared", 1], ["B", 1]]),
            fact("Shared", 10),
            fact("A", 50),
            fact("B", 30),
        ), spec("Total"));

        expect(graph.links.filter(link => link.source === "Shared")).toHaveLength(1);

        expect(graph.notes.some(note => note.kind === "duplicate" && note.nodeId === "Shared")).toBe(true);

        expect(linkValue(graph, "rest:Y", "Y")).toBe(10);
    });

    it("a cycle terminates", () => {
        const graph = buildFlowGraph(facts(fact("A", 10, [["B", 1]]), fact("B", 10, [["A", 1]])), spec("A"));

        expect(linkValue(graph, "B", "A")).toBe(10);

        expect(graph.notes.some(note => note.kind === "duplicate")).toBe(true);
    });

    it(`stops below ${MAX_FLOW_DEPTH} levels with a note`, () => {
        const chain = Array.from({ length: 12 }, (_, index) => fact(`L${index}`, 10, index < 11 ? [[`L${index + 1}`, 1]] : undefined));

        const graph = buildFlowGraph(facts(...chain), spec("L0"));

        expect(graph.links).toHaveLength(MAX_FLOW_DEPTH);

        expect(graph.notes.some(note => note.kind === "depth")).toBe(true);
    });

    it("zero-valued parts draw no link (one note)", () => {
        const graph = buildFlowGraph(facts(fact("T", 10, [["A", 1], ["Z", 1]]), fact("A", 10), fact("Z", 0)), spec("T"));

        expect(graph.links).toEqual([{ source: "A", target: "T", value: 10 }]);

        expect(graph.notes.find(note => note.kind === "zero")?.text).toBe("Zero this period, not drawn: Z.");
    });

    it("a rendering without `calculation` → an empty graph and the 'no relationships' text", () => {
        const map = facts(fact("Assets", 10), fact("Cash", 10));

        expect(hasCalculation(map)).toBe(false);

        expect(buildFlowGraph(map, spec("Assets"))).toEqual({ links: [], nodes: [], notes: [{ kind: "not-drawn", text: NO_CALCULATION_TEXT }] });

        // The real AAPL statement with every `calculation` stripped (a rendering stored before the field).
        const stripped = Object.fromEntries(Object.entries(fixtureRow("AAPL FY2026 Q4", "as-reported", "balance-sheet").statements.balance_sheet!.facts as Record<string, Record<string, unknown>>)
            .map(([key, { calculation: _calculation, ...rest }]) => [key, rest]));

        const old = flowFactsOf(fixtureRow("AAPL FY2026 Q4", "as-reported", "balance-sheet", stripped), "balance-sheet", "as-reported");

        expect(buildFlowGraph(old, flowSpecFor("as-reported", "balance-sheet", old)).links).toEqual([]);
    });

    it("an out root with a negative value is drawn by its magnitude", () => {
        const graph = buildFlowGraph(facts(
            fact("Assets", 10, [["Cash", 1]]),
            fact("Cash", 10),
            fact("LiabEq", -10, [["Liab", 1], ["Equity", 1]]),
            fact("Liab", -4),
            fact("Equity", -6),
        ), spec("Assets", { right: "LiabEq" }));

        expect(linkValue(graph, "LiabEq", "Liab")).toBe(4);

        expect(linkValue(graph, "LiabEq", "Equity")).toBe(6);

        expect(graph.notes.some(note => note.kind === "mismatch")).toBe(false);
    });
});

describe("flowCurrency (the period's `currency`, both bases)", () => {
    it("reads the row's reporting currency, the filer's own as reported (a 20-F filer in EUR)", () => {
        expect(flowCurrency({ currency: "USD" })).toBe("USD");

        expect(flowCurrency({ currency: "EUR" })).toBe("EUR");

        expect(flowCurrency({ currency: "jpy" })).toBe("JPY");
    });

    it("none stated (null: no monetary line or mixed currencies) or no row: \"\" = plain numbers, never a USD default", () => {
        expect(flowCurrency({ currency: null })).toBe("");

        expect(flowCurrency(undefined)).toBe("");
    });
});
