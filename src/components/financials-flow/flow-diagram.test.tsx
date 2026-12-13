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

import { FLOW_KIND_COLORS, FLOW_NODE_PALETTE, FlowDiagram, flowNodeColor, flowNodeColors } from "@/components/financials-flow/flow-diagram";
import { buildFlowGraph } from "@/lib/financials/flow/build-flow-graph";
import { AAPL_FY2026_Q4_MEMBERS, fixtureFacts, fixtureRow } from "@/lib/financials/flow/flow-fixtures";
import { flowFactsOf, flowMembersOf } from "@/lib/financials/flow/from-api";
import { withStatementMembers } from "@/lib/financials/flow/members";
import { flowSpecFor } from "@/lib/financials/flow/statement-specs";

const FIXTURES: Array<FlowFixtureName> = ["AAPL FY2026 Q4", "NVDA FY2027 Q2", "PNC FY2026 Q3"];

const BASES: Array<FlowBasis> = ["as-reported", "standardized"];

const STATEMENTS: Array<StatementType> = ["income-statement", "balance-sheet", "cash-flow"];

const LEGACY_BYTES = readFileSync(resolve(process.cwd(), "src/lib/financials/flow/fixtures/role-svg-baseline.json"), "utf8");

const BASELINE = (JSON.parse(LEGACY_BYTES) as { svg: Record<string, string> }).svg;

// Independently validated financial-label corrections are explicit; the historical baseline is never overwritten.
const SERVED_VALUES = JSON.parse(readFileSync(resolve(process.cwd(), "src/lib/financials/flow/fixtures/role-svg-served-values.json"), "utf8")) as { corrections: Record<string, string>; legacySha256: string };

const expectedRoleSvg = (key: string) => SERVED_VALUES.corrections[key] ?? BASELINE[key];

function graphOf(name: FlowFixtureName, basis: FlowBasis, statement: StatementType): FlowGraph {
    const row = fixtureRow(name, basis, statement);

    const facts = flowFactsOf(row, statement, basis);

    return buildFlowGraph(facts, flowSpecFor(basis, statement, facts));
}

const aaplIncome = () => {
    const row = fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", undefined, AAPL_FY2026_Q4_MEMBERS);

    return withStatementMembers(graphOf("AAPL FY2026 Q4", "as-reported", "income-statement"), flowMembersOf(row, "income-statement", "as-reported"));
};

const draw = (graph: FlowGraph, colors?: FlowColorMode, title = "AAPL income statement as reported, FY2026 Q4", statement?: StatementType) => render(<FlowDiagram colors={colors} currency="USD" graph={graph} statement={statement} title={title} />);

/** A synthetic income statement whose operating loss is an expanded line below pretax income (`lossSubtotals`). */
const LOSS_SUBTOTAL = "synthetic: an operating loss below pretax income";

function lossSubtotalGraph(): FlowGraph {
    const fact = (key: string, value: number, calculation?: Array<[string, number]>) => ({ calculation: calculation?.map(([child, weight]) => ({ key: child, weight })), key, label: key, value });

    const list = [
        fact("Ebt", 2_000_000_000, [["OperatingIncome", 1], ["Nonoperating", 1]]),
        fact("OperatingIncome", -3_000_000_000, [["GrossProfit", 1], ["Opex", -1]]),
        fact("GrossProfit", 7_000_000_000),
        fact("Opex", 10_000_000_000),
        fact("Nonoperating", 5_000_000_000),
    ];

    const facts = new Map(list.map(item => [item.key, item]));

    return buildFlowGraph(facts, { ...flowSpecFor("as-reported", "income-statement", facts), root: "Ebt" });
}

/**
 * The baseline's normalization (see the fixture's `_fixture`): React ids and the task-5 accessibility attributes taken
 * out; the deliberate colour changes mapped back ONLY where they apply — a gross node's rect and the bands leaving a
 * gross node (`--series-7` → `--series-4`, FU3629 7), and with `lossSubtotals` the loss subtotals (FU3629 3: `loss` /
 * `--destructive` → `total` / `--series-3`). Any other changed colour fails the hash.
 */
function normalized(svg: null | SVGSVGElement, graph: FlowGraph, lossSubtotals = false): string {
    if (!svg) return "";

    const copy = svg.cloneNode(true) as SVGSVGElement;

    const grossLinks = graph.links.filter(link => graph.nodes.find(node => node.id === link.source)?.kind === "gross").length;

    const recolored = [...copy.querySelectorAll("path")].filter(path => path.getAttribute("stroke") === FLOW_KIND_COLORS.gross);

    // Every band in the gross colour leaves a gross node (role mode colours a band by its source).
    expect(recolored).toHaveLength(grossLinks);

    for (const path of recolored) path.setAttribute("stroke", "var(--series-4)");

    for (const rect of copy.querySelectorAll("rect[data-kind=gross]")) rect.setAttribute("fill", "var(--series-4)");

    if (lossSubtotals) {
        // The graph's only loss is a subtotal (its root is a profit): every --destructive mark is that subtotal.
        expect(graph.nodes.filter(node => node.kind === "loss").every(node => node.parent !== undefined)).toBe(true);

        for (const rect of copy.querySelectorAll("rect[data-kind=loss]")) {
            rect.setAttribute("data-kind", "total");

            rect.setAttribute("fill", "var(--series-3)");
        }

        for (const path of copy.querySelectorAll(`path[stroke="${FLOW_KIND_COLORS.loss}"]`)) path.setAttribute("stroke", "var(--series-3)");
    }

    return copy.outerHTML
        .replace(/_r_\w+?_/gu, "ID")
        .replace(/ (tabindex|aria-label)="[^"]*"/gu, "")
        .replace(/<g role="img"/gu, "<g")
        .replace(/ role="(img|group)"/u, "");
}

beforeEach(() => {
    // jsdom has no layout: a 1000 px wide frame.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 600, width: 1000 } as DOMRect);
});

afterEach(() => {
    cleanup();

    vi.restoreAllMocks();
});

describe("FlowDiagram colours", () => {
    it("keeps the immutable legacy baseline and limits financial-label corrections to the reviewed coordinates", () => {
        expect(createHash("sha256").update(LEGACY_BYTES).digest("hex")).toBe(SERVED_VALUES.legacySha256);

        expect(Object.keys(SERVED_VALUES.corrections)).toHaveLength(14);

        for (const [key, hash] of Object.entries(SERVED_VALUES.corrections)) {
            expect(BASELINE).toHaveProperty(key);

            expect(hash).toMatch(/^[a-f0-9]{64}$/u);

            expect(hash).not.toBe(BASELINE[key]);
        }
    });

    it("role mode preserves the baseline except for reviewed served-value labels and expected ordering/colours", () => {
        let compared = 0;

        for (const name of FIXTURES) {
            for (const basis of BASES) {
                for (const statement of STATEMENTS) {
                    const key = `${name}|${basis}|${statement}`;

                    if (!fixtureFacts(name, basis, statement)) continue;

                    const graph = graphOf(name, basis, statement);

                    // The baseline was drawn with the title "t".
                    const { container, unmount } = draw(graph, undefined, "t", statement);

                    expect.soft(createHash("sha256").update(normalized(container.querySelector("svg"), graph)).digest("hex"), key).toBe(expectedRoleSvg(key));

                    unmount();

                    compared += 1;
                }
            }
        }

        // Every fixture statement plus the synthetic loss subtotal below.
        expect(compared).toBe(Object.keys(BASELINE).length - 1);
    });

    it("role mode: negative subtotal keeps its served sign and reviewed loss colour", () => {
        const graph = lossSubtotalGraph();

        expect(graph.nodes.find(node => node.id === "OperatingIncome")?.kind).toBe("loss");

        const { container } = draw(graph, undefined, "t");

        expect(container.querySelector("rect[data-kind=loss]")).toHaveAttribute("fill", "var(--destructive)");

        expect(createHash("sha256").update(normalized(container.querySelector("svg"), graph, true)).digest("hex")).toBe(expectedRoleSvg(LOSS_SUBTOTAL));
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

    it("node mode: no --series-8 (it reads as the loss red); a loss stays red; Other stays muted", () => {
        expect(FLOW_NODE_PALETTE).not.toContain("var(--series-8)");

        expect(FLOW_NODE_PALETTE).toHaveLength(7);

        const graph = lossSubtotalGraph();

        const colors = flowNodeColors(graph);

        expect(colors.get("OperatingIncome")).toBe("var(--destructive)");

        expect(flowNodeColor({ id: "x", kind: "loss" }, "node")).toBe("var(--destructive)");

        const { container } = draw(graph, "node");

        const fills = [...container.querySelectorAll("rect")].map(rect => rect.getAttribute("fill"));

        expect(fills).toContain("var(--destructive)");

        expect(fills).not.toContain("var(--series-8)");
    });

    it("node mode: actual neighbour changes never repaint surviving identities (FU3686)", () => {
        const nodes = ["b", "e"].map(id => ({ id, key: id, kind: "source" as const, label: id, value: 100 }));

        const before = { links: [], nodes, notes: [] };

        const after = { ...before, links: [{ source: "b", target: "e", value: 100 }] };

        // Both keys hash to slot 6. Adding b → e used to nudge e to slot 0.
        expect(nodes.map(node => flowNodeColor(node, "node"))).toEqual([FLOW_NODE_PALETTE[6], FLOW_NODE_PALETTE[6]]);

        expect(flowNodeColors(before).get("e")).toBe(FLOW_NODE_PALETTE[6]);

        expect(flowNodeColors(after)).toEqual(flowNodeColors(before));

        expect(flowNodeColors({ ...after, nodes: [...nodes].reverse().map(node => ({ ...node, parent: node.id === "e" ? "b" : undefined, value: 200 })) })).toEqual(flowNodeColors(before));
    });

    it.each([
        { theme: "light", thin: false },
        { theme: "dark", thin: false },
        { theme: "light", thin: true },
        { theme: "dark", thin: true },
    ])("same-colour bands retain a node-mode-only separator without covering thin fills, including export ($theme, thin=$thin)", async ({ theme, thin }) => {
        const { inlineSvgStyles } = await import("@/lib/financials/flow/export-png");

        const graph: FlowGraph = {
            links: [
                { source: "b", target: "e", value: 100 },
                ...thin ? [{ source: "bulk-source", target: "bulk-target", value: 1_000_000_000 }] : [],
            ],
            nodes: [
                ...["b", "e"].map(id => ({ id, key: id, kind: "source" as const, label: id, value: 100 })),
                ...thin ? ["bulk-source", "bulk-target"].map(id => ({ id, key: "b", kind: "source" as const, label: id, value: 1_000_000_000 })) : [],
            ],
            notes: [],
        };

        const background = theme === "dark" ? "rgb(20, 20, 20)" : "rgb(255, 255, 255)";

        document.documentElement.dataset.theme = theme;

        for (const mode of ["node", "role"] as const) {
            const { container, unmount } = draw(graph, mode);

            const svg = container.querySelector("svg")!;

            const rects = [...svg.querySelectorAll("rect")];

            for (const rect of rects) {
                expect(rect.getAttribute("paint-order")).toBe(mode === "node" ? "stroke" : null);

                expect(rect.getAttribute("stroke")).toBe(mode === "node" ? "var(--background)" : null);

                expect(rect.getAttribute("stroke-width")).toBe(mode === "node" ? "2" : null);

                expect(rect.getAttribute("fill")).toBe(mode === "node" ? FLOW_NODE_PALETTE[6] : FLOW_KIND_COLORS.source);
            }

            if (thin) {
                for (const id of ["b", "e"]) {
                    const rect = svg.querySelector(`[role="img"][aria-label^="${id}:"] rect`)!;

                    // This is the actual 1px rendering floor, not a synthetic rect: the 2px
                    // centred stroke would erase its whole inner fill if painted last.
                    expect(rect.getAttribute("height")).toBe("1");

                    expect(Number(rect.getAttribute("width"))).toBeGreaterThan(2);

                    if (mode === "node") expect(Number(rect.getAttribute("height"))).toBeLessThan(Number(rect.getAttribute("stroke-width")));
                }
            }

            if (mode === "node") {
                for (const stop of svg.querySelectorAll("stop")) expect(stop.getAttribute("stop-color")).toBe(FLOW_NODE_PALETTE[6]);
            }

            // jsdom does not resolve SVG presentation attributes or CSS variables. Resolve the
            // surface token as a browser would, then exercise the real export inliner.
            const computed = vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
                const style = document.createElement("span").style;

                vi.spyOn(style, "getPropertyValue").mockImplementation((name: string) => {
                    const value = element.getAttribute(name) ?? "";

                    if (value === "var(--background)") return background;

                    if (value.startsWith("var(--series-")) return "rgb(100, 50, 180)";

                    return value;
                });

                return style;
            });

            const exported = inlineSvgStyles(svg);

            for (const [index, rect] of [...exported.querySelectorAll("rect")].entries()) {
                expect(rect.getAttribute("height")).toBe(rects[index].getAttribute("height"));

                expect(rect.getAttribute("style")).toContain("fill:rgb(100, 50, 180)");

                // SVG paint-order="stroke" paints the fill last across the original shape,
                // preserving the full 1px centre as well as the normal-height rectangles.
                expect(rect.getAttribute("paint-order")).toBe(mode === "node" ? "stroke" : null);

                if (mode === "node") {
                    expect(rect.getAttribute("style")).toContain(`stroke:${background}`);

                    expect(rect.getAttribute("style")).toContain("stroke-width:2");
                }
                else expect(rect.getAttribute("style") ?? "").not.toContain("stroke:");
            }

            computed.mockRestore();

            unmount();
        }

        delete document.documentElement.dataset.theme;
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

    it.each([360, 1600])("keeps Apple’s maturity labels distinct and fully accessible in a %i px frame", (width) => {
        vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValue({ height: 600, width } as DOMRect);

        const graph = graphOf("AAPL FY2026 Q4", "as-reported", "balance-sheet");

        const { container } = draw(graph, undefined, "AAPL balance sheet", "balance-sheet");

        const svg = container.querySelector("svg");

        expect(svg?.parentElement).toHaveClass("overflow-x-auto");

        if (width === 360) expect(Number(svg?.getAttribute("width"))).toBeGreaterThan(width);
        else expect(svg).toHaveAttribute("width", String(width));

        for (const maturity of ["Current", "Non-current"]) {
            const label = `${maturity}: Marketable securities`;

            const node = screen.getByRole("img", { name: new RegExp(`^${label}:`, "u") });

            expect(node.querySelector("text")?.textContent.startsWith(`${maturity}:`)).toBe(true);

            fireEvent.focus(node);

            expect(screen.getByRole("tooltip")).toHaveTextContent(label);
        }

        fireEvent.click(screen.getByText("Flows as a table"));

        expect(screen.getByRole("cell", { name: "Current: Marketable securities" })).toBeVisible();

        expect(screen.getByRole("cell", { name: "Non-current: Marketable securities" })).toBeVisible();
    });

    it("Escape meant for a dialog or already handled leaves the tooltip open", () => {
        const graph = aaplIncome();

        draw(graph);

        const products = screen.getByRole("img", { name: /^Products:/u });

        fireEvent.focus(products);

        // Handled elsewhere (a popover that called preventDefault).
        const handled = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape" });

        handled.preventDefault();

        document.dispatchEvent(handled);

        expect(screen.getByRole("tooltip")).toBeInTheDocument();

        // Pressed inside an open dialog.
        const dialog = document.createElement("div");

        dialog.setAttribute("role", "dialog");

        dialog.setAttribute("data-state", "open");

        const field = document.createElement("input");

        dialog.append(field);

        document.body.append(dialog);

        fireEvent.keyDown(field, { key: "Escape" });

        expect(screen.getByRole("tooltip")).toBeInTheDocument();

        dialog.remove();

        fireEvent.keyDown(document, { key: "Escape" });

        expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("the diagram is a labelled group (its nodes stay reachable by assistive technology)", () => {
        draw(aaplIncome());

        expect(screen.getByRole("group", { name: "AAPL income statement as reported, FY2026 Q4" }).tagName).toBe("svg");
    });
});
