import { describe, expect, it } from "vitest";

import { buildFlowGraph } from "./build-flow-graph";
import { fixtureRow } from "./flow-fixtures";
import { flowFactsOf } from "./from-api";
import { fitLabel, flowHeight, LABEL_GUTTER, layoutFlow, MIN_COLUMN_SPACING, MIN_DIAGRAM_HEIGHT, MIN_DIAGRAM_WIDTH, NODE_WIDTH } from "./layout";
import { flowSpecFor } from "./statement-specs";

const balanceSheet = () => {
    const facts = flowFactsOf(fixtureRow("AAPL FY2026 Q4", "as-reported", "balance-sheet"), "balance-sheet", "as-reported");

    return buildFlowGraph(facts, flowSpecFor("as-reported", "balance-sheet", facts));
};

describe("layoutFlow", () => {
    it("lays the AAPL balance sheet out: assets' parts in the first column, the AOCI deduction next to equity", () => {
        const graph = balanceSheet();

        const layout = layoutFlow(graph, 1600, flowHeight(graph))!;

        expect(layout.width).toBe(1600);

        expect(layout.height).toBeGreaterThanOrEqual(MIN_DIAGRAM_HEIGHT);

        const x = (id: string) => layout.nodes.find(node => node.id === id)!.x0;

        expect(x("CashAndCashEquivalentsAtCarryingValue")).toBe(LABEL_GUTTER);

        expect(x("Assets")).toBeLessThan(x("LiabilitiesAndStockholdersEquity"));

        // A node with outflows only sits one column left of its target, not in the first column.
        expect(x("AccumulatedOtherComprehensiveIncomeLossNetOfTax")).toBeGreaterThan(x("Assets"));

        expect(x("AccumulatedOtherComprehensiveIncomeLossNetOfTax")).toBeLessThan(x("gross:StockholdersEquity"));

        for (const link of layout.links) expect(link.path).toMatch(/^M/u);
    });

    it("keeps a minimum width (narrow frames scroll) and draws nothing for an empty graph or no width", () => {
        const graph = balanceSheet();

        const narrow = layoutFlow(graph, 320, 600)!;

        // The minimum width, or wider when its columns need the room (the frame scrolls either way).
        expect(narrow.width).toBe(Math.max(MIN_DIAGRAM_WIDTH, 2 * LABEL_GUTTER + NODE_WIDTH + (narrow.columns - 1) * MIN_COLUMN_SPACING));

        expect(narrow.width).toBeGreaterThan(320);

        expect(layoutFlow({ links: [{ source: "A", target: "B", value: 1 }], nodes: [{ id: "A", kind: "source", label: "A", value: 1 }, { id: "B", kind: "total", label: "B", value: 1 }], notes: [] }, 320, 600)!.width).toBe(MIN_DIAGRAM_WIDTH);

        expect(layoutFlow(graph, 0, 600)).toBeNull();

        expect(layoutFlow({ links: [], nodes: [], notes: [] }, 800, 600)).toBeNull();
    });

    it("a graph with more columns than the frame has room for is laid out wider (each column gap ≥ MIN_COLUMN_SPACING)", () => {
        const chain = ["A", "B", "C", "D", "E", "F", "G"];

        const graph = {
            links: chain.slice(1).map((target, index) => ({ source: chain[index], target, value: 10 })),
            nodes: chain.map(id => ({ id, kind: "total" as const, label: id, value: 10 })),
            notes: [],
        };

        const layout = layoutFlow(graph, 800, 600)!;

        expect(layout.columns).toBe(7);

        expect(layout.width).toBe(2 * LABEL_GUTTER + NODE_WIDTH + 6 * MIN_COLUMN_SPACING);

        const xs = [...new Set(layout.nodes.map(node => node.x0))].sort((a, b) => a - b);

        for (let index = 1; index < xs.length; index += 1) expect(xs[index] - xs[index - 1]).toBeGreaterThanOrEqual(MIN_COLUMN_SPACING - 1);
    });
});

describe("fitLabel", () => {
    it("a cut synthetic hub label keeps its ', before deductions' suffix; another label is cut at the end", () => {
        const hub = fitLabel("Total shareholders' equity, before deductions", "", 200).label;

        expect(hub.endsWith("…, before deductions")).toBe(true);

        expect(hub.length).toBeLessThanOrEqual(Math.floor(200 / 6.6));

        expect(fitLabel("Total shareholders' equity and something longer still", "", 100).label).toMatch(/^Total sha.*…$/u);
    });
});
