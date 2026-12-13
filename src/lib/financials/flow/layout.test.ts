import { describe, expect, it } from "vitest";

import type { FlowFixtureName } from "./flow-fixtures";
import type { FlowBasis } from "./types";

import { buildFlowGraph } from "./build-flow-graph";
import { fixtureRow } from "./flow-fixtures";
import { flowFactsOf } from "./from-api";
import { fitLabel, flowHeight, LABEL_GUTTER, layoutFlow, MIN_COLUMN_SPACING, MIN_DIAGRAM_HEIGHT, MIN_DIAGRAM_WIDTH, NODE_WIDTH } from "./layout";
import { flowSpecFor } from "./statement-specs";

const balanceSheet = (name: FlowFixtureName = "AAPL FY2026 Q4", basis: FlowBasis = "as-reported") => {
    const facts = flowFactsOf(fixtureRow(name, basis, "balance-sheet"), "balance-sheet", basis);

    return buildFlowGraph(facts, flowSpecFor(basis, "balance-sheet", facts));
};

describe("layoutFlow", () => {
    it.each([
        [-5, 5, 5],
        [30, 60, 60],
        [1000, 997, 997],
        [10.75, 10.75, 10.75],
    ])("preserves served values %s / %s independently of ribbon magnitude %s", (sourceValue, targetValue, ribbonValue) => {
        const graph = {
            links: [{ source: "A", target: "T", value: ribbonValue }],
            nodes: [
                { id: "A", kind: "source" as const, label: "A", value: sourceValue },
                { id: "T", kind: "total" as const, label: "T", value: targetValue },
            ],
            notes: [],
        };

        const before = structuredClone(graph);

        const layout = layoutFlow(graph, 1000, 560)!;

        expect(layout.nodes.map(node => node.value)).toEqual([sourceValue, targetValue]);

        expect(layout.links[0]).toMatchObject({ source: { value: sourceValue }, target: { value: targetValue }, value: ribbonValue });

        expect(graph).toEqual(before);
    });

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

    it.each([320, 1600])("keeps Apple’s two component ribbons in the same order at both ends at width %i", (width) => {
        const graph = balanceSheet();

        const height = flowHeight(graph);

        const automatic = layoutFlow(graph, width, height)!;

        const layout = layoutFlow(graph, width, height, "balance-sheet")!;

        const band = (source: string) => layout.links.find(link => link.source.id === source)!;

        const noncurrent = band("MarketableSecuritiesNoncurrent");

        const current = band("OtherAssetsCurrent");

        expect(noncurrent).toMatchObject({ target: { id: "AssetsNoncurrent" }, value: 80_213_000_000 });

        expect(current).toMatchObject({ target: { id: "AssetsCurrent" }, value: 18_881_000_000 });

        expect(noncurrent.source.x0).toBe(current.source.x0);

        expect(noncurrent.target.x0).toBe(current.target.x0);

        expect(Math.sign(noncurrent.y0! - current.y0!)).toBe(Math.sign(noncurrent.y1! - current.y1!));

        expect(band("Assets")).toMatchObject({ target: { id: "LiabilitiesAndStockholdersEquity" }, value: 404_548_000_000 });

        const aoci = band("AccumulatedOtherComprehensiveIncomeLossNetOfTax");

        expect(graph.nodes.find(node => node.id === aoci.source.id)?.value).toBe(-6_422_000_000);

        expect(aoci).toMatchObject({ target: { id: "gross:StockholdersEquity" }, value: 6_422_000_000 });

        expect(aoci.path).toBe(automatic.links.find(link => link.source.id === aoci.source.id)?.path);

        const ribbonFacts = (result: typeof layout) => result.links.map(({ source, target, value, width: strokeWidth }) => [source.id, target.id, value, strokeWidth]);

        expect(ribbonFacts(layout)).toEqual(ribbonFacts(automatic));
    });

    it("keeps the standardized PNC residual and does not invent an NVDA reported non-current-assets subtotal", () => {
        const pnc = balanceSheet("PNC FY2026 Q3", "standardized");

        const pncLayout = layoutFlow(pnc, 1000, flowHeight(pnc), "balance-sheet")!;

        expect(pncLayout.links.find(link => link.source.id === "rest:bs_total_assets")).toMatchObject({
            target: { id: "bs_total_assets" }, value: 627_816_000_000 - 33_178_000_000 - 13_317_000_000,
        });

        const nvda = balanceSheet("NVDA FY2027 Q2");

        const nvdaLayout = layoutFlow(nvda, 1000, flowHeight(nvda), "balance-sheet")!;

        expect(nvdaLayout.nodes.some(node => node.id === "AssetsNoncurrent")).toBe(false);

        expect(nvdaLayout.links.find(link => link.source.id === "OtherAssetsNoncurrent")?.target.id).toBe("Assets");
    });

    it.each([
        ["AAPL FY2026 Q4", "as-reported"],
        ["AAPL FY2026 Q4", "standardized"],
        ["NVDA FY2027 Q2", "as-reported"],
        ["PNC FY2026 Q3", "standardized"],
    ] as const)("keeps %s (%s) nodes in their columns without overlap or overflow", (name, basis) => {
        const graph = balanceSheet(name, basis);

        const height = flowHeight(graph);

        const automatic = layoutFlow(graph, 320, height)!;

        const layout = layoutFlow(graph, 320, height, "balance-sheet")!;

        for (const [index, node] of layout.nodes.entries()) {
            const previous = automatic.nodes[index];

            expect(node).toMatchObject({ id: previous.id, x0: previous.x0, x1: previous.x1 });

            expect(node.y1 - node.y0).toBeCloseTo(previous.y1 - previous.y0);

            expect(node.y0).toBeGreaterThanOrEqual(8 - 1e-8);

            expect(node.y1).toBeLessThanOrEqual(height - 8 + 1e-8);
        }

        for (const x of new Set(layout.nodes.map(node => node.x0))) {
            const column = layout.nodes.filter(node => node.x0 === x).sort((a, b) => a.y0 - b.y0);

            for (const [index, node] of column.slice(1).entries()) expect(node.y0).toBeGreaterThan(column[index].y1);
        }

        for (const link of layout.links) {
            expect(link.path).toMatch(/^M[\d.,-]+C[\d.,-]+$/u);

            expect(link.source.x1).toBeLessThan(link.target.x0);
        }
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
