import { describe, expect, it } from "vitest";

import type { FlowFact } from "./types";

import { buildFlowGraph } from "./build-flow-graph";
import { AAPL_FY2026_Q4_SEGMENTS, fixtureRow } from "./flow-fixtures";
import { flowFactsOf } from "./from-api";
import { attachSegmentInputs, flowSegmentId, flowSegmentOptions, withSegmentInputs } from "./segments";
import { flowSpecFor } from "./statement-specs";

const AAPL_Q4 = { fiscal_quarter: 4, fiscal_year: 2026, period: "quarterly" };

const graphOf = (basis: "as-reported" | "standardized") => {
    const facts = flowFactsOf(fixtureRow("AAPL FY2026 Q4", basis, "income-statement"), "income-statement", basis);

    return buildFlowGraph(facts, flowSpecFor(basis, "income-statement", facts));
};

describe("withSegmentInputs", () => {
    it("products: Product + Service flow into net sales (the nested iPhone / Mac / iPad / Wearables are left out)", () => {
        const graph = withSegmentInputs(graphOf("as-reported"), AAPL_FY2026_Q4_SEGMENTS, "income-statement", "product", AAPL_Q4);

        const segments = graph.nodes.filter(node => node.kind === "segment");

        expect(segments.map(node => node.label).sort()).toEqual(["Product", "Service"]);

        expect(graph.links.filter(link => link.target === "RevenueFromContractWithCustomerExcludingAssessedTax").reduce((sum, link) => sum + link.value, 0)).toBe(114_477_000_000);

        expect(graph.notes.at(-1)?.text).toMatch(/^Revenue by product \(Product Or Service\) flows into Net sales; 4 further members/u);
    });

    it("business segments on the standardized basis: the five regions, each once (the API answers them twice)", () => {
        const graph = withSegmentInputs(graphOf("standardized"), AAPL_FY2026_Q4_SEGMENTS, "income-statement", "business", AAPL_Q4);

        const segments = graph.nodes.filter(node => node.kind === "segment");

        expect(segments).toHaveLength(5);

        expect(new Set(graph.links.filter(link => link.source.startsWith("segment:")).map(link => link.target))).toEqual(new Set(["is_revenue_from_contract_with_customer"]));
    });

    it("a sum that matches no drawn line: nothing attached, a note; values never change", () => {
        const base = graphOf("as-reported");

        const rows = AAPL_FY2026_Q4_SEGMENTS.filter(row => row.segment_id === "seg_revenue_business_segment").map(row => ({ ...row, value: row.value / 2 }));

        const graph = withSegmentInputs(base, rows, "income-statement", "business", AAPL_Q4);

        expect(graph.nodes).toEqual(base.nodes);

        expect(graph.links).toEqual(base.links);

        expect(graph.notes.at(-1)?.text).toMatch(/add up to no drawn line/u);
    });

    it.each([1, 2])("segment inputs respect the drawn outflow magnitude of a leaf with weight %s", (weight) => {
        const facts = new Map<string, FlowFact>([
            ["A", { key: "A", label: "Revenue", value: 30 }],
            ["B1", { key: "B1", label: "Other component 1", value: 5 }],
            ["B2", { key: "B2", label: "Other component 2", value: 5 }],
            ["B", { calculation: [{ key: "B1", weight: 1 }, { key: "B2", weight: 1 }], key: "B", label: "Other", value: 10 }],
            ["Total", { calculation: [{ key: "A", weight }, { key: "B", weight: 1 }], key: "Total", label: "Total", value: weight * 30 + 10 }],
        ]);

        const base = buildFlowGraph(facts, { bridges: {}, root: "Total" });

        const rows = [10, 20].map((value, index) => ({
            ...AAPL_FY2026_Q4_SEGMENTS[0],
            dimensions: [{ axis: "srt:ProductOrServiceAxis", member: `example:Product${index}Member` }],
            segment_id: "seg_revenue_product",
            value,
        }));

        expect(base.nodes.find(node => node.id === "A")?.value).toBe(30);

        expect(base.links.find(link => link.source === "A")?.value).toBe(weight * 30);

        const result = attachSegmentInputs(base, rows, "income-statement", "product", AAPL_Q4);

        if (weight === 2) {
            expect(result.status).toBe("unreconciled");

            expect(result.graph.nodes).toEqual(base.nodes);

            expect(result.graph.links).toEqual(base.links);

            return;
        }

        expect(result.status).toBe("attached");

        expect(result.graph.nodes.filter(node => node.kind === "segment")).toHaveLength(2);

        expect(result.graph.nodes.filter(node => node.kind !== "segment")).toEqual(base.nodes);

        expect(result.graph.links.filter(link => !link.source.startsWith("segment:"))).toEqual(base.links);

        expect(result.graph.links.filter(link => link.target === "A").reduce((sum, link) => sum + link.value, 0)).toBe(30);
    });

    it("no rows of the period: a note", () => {
        const graph = withSegmentInputs(graphOf("as-reported"), AAPL_FY2026_Q4_SEGMENTS, "income-statement", "geographic", AAPL_Q4);

        expect(graph.notes.at(-1)?.text).toBe("Revenue by geography: no segment values for this period.");

        const other = withSegmentInputs(graphOf("as-reported"), AAPL_FY2026_Q4_SEGMENTS, "income-statement", "product", { ...AAPL_Q4, fiscal_quarter: 3 });

        expect(other.notes.at(-1)?.text).toBe("Revenue by product: no segment values for this period.");
    });

    it("never mixes two levels of the axis (the shared nesting-safe search): Product + Service, not Product + iPhone", () => {
        const graph = {
            links: [{ source: "Revenue", target: "GrossProfit", value: 100_000_000_000 }],
            nodes: [
                { id: "Revenue", key: "Revenue", kind: "source" as const, label: "Revenue", value: 100_000_000_000 },
                { id: "GrossProfit", key: "GrossProfit", kind: "total" as const, label: "Gross profit", value: 100_000_000_000 },
            ],
            notes: [],
        };

        const row = (member: string, value: number) => ({ ...AAPL_FY2026_Q4_SEGMENTS[0], dimensions: [{ axis: "srt:ProductOrServiceAxis", member }], value });

        const rows = [row("us-gaap:ProductMember", 52_000_000_000), row("aapl:IPhoneMember", 48_400_000_000), row("us-gaap:ServiceMember", 48_000_000_000), row("aapl:MacMember", 3_600_000_000)];

        const drawn = withSegmentInputs(graph, rows, "income-statement", "product", AAPL_Q4);

        expect(drawn.nodes.filter(node => node.kind === "segment").map(node => node.label)).toEqual(["Product", "Service"]);
    });

    it("distinguishes attached, missing-period, inactive and unreconciled outcomes without changing graphs", () => {
        const base = graphOf("as-reported");

        const attached = attachSegmentInputs(base, AAPL_FY2026_Q4_SEGMENTS, "income-statement", "product", AAPL_Q4);

        expect(attached.status).toBe("attached");

        expect(attached.graph).toEqual(withSegmentInputs(base, AAPL_FY2026_Q4_SEGMENTS, "income-statement", "product", AAPL_Q4));

        expect(attachSegmentInputs(base, AAPL_FY2026_Q4_SEGMENTS, "income-statement", "geographic", AAPL_Q4).status).toBe("missing-period");

        expect(attachSegmentInputs(base, AAPL_FY2026_Q4_SEGMENTS, "income-statement", "product", { ...AAPL_Q4, fiscal_quarter: 3 }).status).toBe("missing-period");

        expect(attachSegmentInputs(base, [], "income-statement", "off", AAPL_Q4)).toEqual({ graph: base, status: "inactive" });

        const mismatch = AAPL_FY2026_Q4_SEGMENTS.map(row => ({ ...row, value: row.value / 2 }));

        const result = attachSegmentInputs(base, mismatch, "income-statement", "business", AAPL_Q4);

        expect(result.status).toBe("unreconciled");

        expect(result.graph.nodes).toEqual(base.nodes);

        expect(result.graph.links).toEqual(base.links);
    });

    it.each([0, -1])("present values of %s are not missing even when they cannot be drawn", (value) => {
        const base = graphOf("as-reported");

        const rows = AAPL_FY2026_Q4_SEGMENTS.map(row => ({ ...row, value }));

        const result = attachSegmentInputs(base, rows, "income-statement", "business", AAPL_Q4);

        expect(result.status).toBe("unreconciled");

        expect(result.graph.nodes).toEqual(base.nodes);

        expect(result.graph.links).toEqual(base.links);
    });

    it("multidimensional selected-period values are present but not drawable", () => {
        const rows = AAPL_FY2026_Q4_SEGMENTS.map(row => ({ ...row, dimensions: [...row.dimensions, { axis: "OtherAxis", member: "OtherMember" }] }));

        expect(attachSegmentInputs(graphOf("as-reported"), rows, "income-statement", "business", AAPL_Q4).status).toBe("unreconciled");
    });

    it("an incomplete answer cannot establish missing selected-period values", () => {
        expect(attachSegmentInputs(graphOf("as-reported"), [], "income-statement", "business", AAPL_Q4, "USD", true).status).toBe("unreconciled");
    });

    it("options and ids per statement", () => {
        expect(flowSegmentOptions("income-statement")).toEqual([
            { label: "Off", value: "off" },
            { label: "Reported operating segments", value: "business" },
            { label: "Products", value: "product" },
            { label: "Geography", value: "geographic" },
        ]);

        expect(flowSegmentOptions("balance-sheet")).toEqual([
            { label: "Off", value: "off" },
            { label: "Goodwill by business segment", value: "business" },
        ]);

        expect(flowSegmentOptions("cash-flow")).toEqual([{ label: "Off", value: "off" }]);

        expect(flowSegmentId("balance-sheet", "business")).toBe("seg_goodwill_business_segment");

        expect(flowSegmentId("balance-sheet", "product")).toBeNull();

        expect(flowSegmentId("cash-flow", "business")).toBeNull();

        expect(flowSegmentId("income-statement", "business")).toBe("seg_revenue_business_segment");

        expect(flowSegmentId("income-statement", "product")).toBe("seg_revenue_product");

        expect(flowSegmentId("income-statement", "geographic")).toBe("seg_revenue_geographic");

        expect(flowSegmentId("income-statement", "off")).toBeNull();
    });
});
