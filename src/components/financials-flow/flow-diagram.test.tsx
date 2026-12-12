// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { StatementType } from "@/lib/api/types";
import type { FlowFixtureName } from "@/lib/financials/flow/flow-fixtures";
import type { FlowBasis, FlowColorMode, FlowGraph } from "@/lib/financials/flow/types";

import { FLOW_KIND_COLORS, FLOW_NODE_PALETTE, FlowDiagram, flowNodeColor } from "@/components/financials-flow/flow-diagram";
import { buildFlowGraph } from "@/lib/financials/flow/build-flow-graph";
import { AAPL_FY2026_Q4_MEMBERS, fixtureFacts, fixtureRow } from "@/lib/financials/flow/flow-fixtures";
import { flowFactsOf, flowMembersOf } from "@/lib/financials/flow/from-api";
import { withStatementMembers } from "@/lib/financials/flow/members";
import { flowSpecFor } from "@/lib/financials/flow/statement-specs";

const FIXTURES: Array<FlowFixtureName> = ["AAPL FY2026 Q4", "NVDA FY2027 Q2", "PNC FY2026 Q3"];

const BASES: Array<FlowBasis> = ["as-reported", "standardized"];

const STATEMENTS: Array<StatementType> = ["income-statement", "balance-sheet", "cash-flow"];

const BASELINE = (JSON.parse(readFileSync(resolve(process.cwd(), "src/lib/financials/flow/fixtures/role-svg-baseline.json"), "utf8")) as { svg: Record<string, string> }).svg;

function graphOf(name: FlowFixtureName, basis: FlowBasis, statement: StatementType): FlowGraph {
    const row = fixtureRow(name, basis, statement);

    const facts = flowFactsOf(row, statement, basis);

    return buildFlowGraph(facts, flowSpecFor(basis, statement, facts));
}

const aaplIncome = () => {
    const row = fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", undefined, AAPL_FY2026_Q4_MEMBERS);

    return withStatementMembers(graphOf("AAPL FY2026 Q4", "as-reported", "income-statement"), flowMembersOf(row, "income-statement", "as-reported"));
};

const draw = (graph: FlowGraph, colors?: FlowColorMode, title = "AAPL income statement as reported, FY2026 Q4") => render(<FlowDiagram colors={colors} currency="USD" graph={graph} title={title} />);

/** The baseline's normalization (see the fixture's `_fixture`): React ids, the task-5 accessibility attributes, the gross token. */
const normalized = (svg: string) => svg
    .replace(/_r_\w+?_/gu, "ID")
    .replace(/ (tabindex|aria-label)="[^"]*"/gu, "")
    .replace(/<g role="img"/gu, "<g")
    .replace(/ role="(img|group)"/u, "")
    .replace(/var\(--series-7\)/gu, "var(--series-4)");

beforeEach(() => {
    // jsdom has no layout: a 1000 px wide frame.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 600, width: 1000 } as DOMRect);
});

afterEach(() => {
    cleanup();

    vi.restoreAllMocks();
});

describe("FlowDiagram colours", () => {
    it("role mode draws today's SVG (dashboard 1c293cc) for every fixture statement", () => {
        let compared = 0;

        for (const name of FIXTURES) {
            for (const basis of BASES) {
                for (const statement of STATEMENTS) {
                    const key = `${name}|${basis}|${statement}`;

                    if (!fixtureFacts(name, basis, statement)) continue;

                    // The baseline was drawn with the title "t".
                    const { container, unmount } = draw(graphOf(name, basis, statement), undefined, "t");

                    const svg = container.querySelector("svg")?.outerHTML ?? "";

                    expect(createHash("sha256").update(normalized(svg)).digest("hex"), key).toBe(BASELINE[key]);

                    unmount();

                    compared += 1;
                }
            }
        }

        expect(compared).toBe(Object.keys(BASELINE).length);
    });

    it("role mode: the legend names the drawn roles; no gradients", () => {
        draw(aaplIncome());

        const legend = screen.getByRole("list", { name: "Legend" });

        expect(legend).toHaveTextContent("Segment input");

        expect(legend).toHaveTextContent("Total");

        expect(document.querySelector("defs")).toBeNull();
    });

    it("node mode: one palette colour per node, a gradient per band from source to target colour, no legend", () => {
        const graph = aaplIncome();

        const { container } = draw(graph, "node");

        expect(screen.queryByRole("list", { name: "Legend" })).not.toBeInTheDocument();

        const gradients = container.querySelectorAll("linearGradient");

        const paths = container.querySelectorAll("path");

        expect(gradients).toHaveLength(graph.links.length);

        expect(paths).toHaveLength(graph.links.length);

        paths.forEach((path, index) => {
            expect(path.getAttribute("stroke")).toBe(`url(#${gradients[index].id})`);

            // The opacity rule of the role mode.
            expect(path.getAttribute("stroke-opacity")).toBe("0.35");
        });

        const first = graph.links[0];

        const stops = gradients[0].querySelectorAll("stop");

        const nodeOf = (id: string) => graph.nodes.find(node => node.id === id)!;

        expect(stops[0].getAttribute("stop-color")).toBe(flowNodeColor(nodeOf(first.source), "node"));

        expect(stops[1].getAttribute("stop-color")).toBe(flowNodeColor(nodeOf(first.target), "node"));

        for (const rect of container.querySelectorAll("rect")) expect(FLOW_NODE_PALETTE).toContain(rect.getAttribute("fill"));

        expect(new Set([...gradients].map(gradient => gradient.id)).size).toBe(gradients.length);
    });

    it("node colours are stable per key (a period change does not reshuffle); Other stays muted", () => {
        const revenue = { id: "RevenueFromContractWithCustomerExcludingAssessedTax", key: "RevenueFromContractWithCustomerExcludingAssessedTax", kind: "source" as const };

        expect(flowNodeColor(revenue, "node")).toBe(flowNodeColor({ ...revenue, kind: "total" }, "node"));

        expect(flowNodeColor({ id: "rest:x", kind: "residual" }, "node")).toBe(FLOW_KIND_COLORS.residual);

        expect(flowNodeColor(revenue, "role")).toBe(FLOW_KIND_COLORS.source);

        // The eight keys of AAPL's income statement do not all fall on one colour.
        const colors = new Set(aaplIncome().nodes.map(node => flowNodeColor(node, "node")));

        expect(colors.size).toBeGreaterThan(3);
    });

    it("gross and outflow are told apart (FU3629 7)", () => {
        expect(FLOW_KIND_COLORS.gross).not.toBe(FLOW_KIND_COLORS.outflow);

        expect(FLOW_KIND_COLORS.gross).toBe("var(--series-7)");
    });
});

describe("FlowDiagram keyboard and screen reader access (FU3629 5)", () => {
    it("every node is focusable and labelled with its value; focus shows the tooltip, Escape closes it", () => {
        const graph = aaplIncome();

        draw(graph);

        const nodes = screen.getAllByRole("img");

        expect(nodes).toHaveLength(graph.nodes.length);

        for (const node of nodes) expect(node).toHaveAttribute("tabindex", "0");

        const products = screen.getByRole("img", { name: "Products: $82,904,000,000, Segment input, 72.4 % of Net sales" });

        fireEvent.focus(products);

        expect(screen.getByRole("tooltip")).toHaveTextContent("Products$82,904,000,000Segment input72.4 % of Net sales");

        fireEvent.keyDown(document, { key: "Escape" });

        expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

        fireEvent.focus(products);

        fireEvent.blur(products);

        expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("the diagram is a labelled group (its nodes stay reachable by assistive technology)", () => {
        draw(aaplIncome());

        expect(screen.getByRole("group", { name: "AAPL income statement as reported, FY2026 Q4" }).tagName).toBe("svg");
    });
});
