import { describe, expect, it } from "vitest";

import { buildFlowGraph } from "./build-flow-graph";
import { AAPL_FY2026_Q4_SEGMENTS, fixtureRow } from "./flow-fixtures";
import { flowFactsOf } from "./from-api";
import { flowSegmentId, flowSegmentOptions, withSegmentInputs } from "./segments";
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

    it("no rows of the period: a note", () => {
        const graph = withSegmentInputs(graphOf("as-reported"), AAPL_FY2026_Q4_SEGMENTS, "income-statement", "geographic", AAPL_Q4);

        expect(graph.notes.at(-1)?.text).toBe("Revenue by geography: no segment values for this period.");

        const other = withSegmentInputs(graphOf("as-reported"), AAPL_FY2026_Q4_SEGMENTS, "income-statement", "product", { ...AAPL_Q4, fiscal_quarter: 3 });

        expect(other.notes.at(-1)?.text).toBe("Revenue by product: no segment values for this period.");
    });

    it("options and ids per statement", () => {
        expect(flowSegmentOptions("income-statement").map(option => option.value)).toEqual(["off", "business", "product", "geographic"]);

        expect(flowSegmentOptions("balance-sheet").map(option => option.value)).toEqual(["off", "business"]);

        expect(flowSegmentOptions("cash-flow").map(option => option.value)).toEqual(["off"]);

        expect(flowSegmentId("balance-sheet", "business")).toBe("seg_goodwill_business_segment");

        expect(flowSegmentId("balance-sheet", "product")).toBeNull();

        expect(flowSegmentId("income-statement", "off")).toBeNull();
    });
});
