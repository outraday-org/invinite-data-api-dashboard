import { describe, expect, it } from "vitest";

import type { FlowGraph } from "./types";

import { buildFlowGraph, nodeBalances, residualTolerance } from "./build-flow-graph";
import { AAPL_FY2026_Q4_MEMBERS, AAPL_FY2026_Q4_SEGMENTS, fixtureRow } from "./flow-fixtures";
import { flowFactsOf, flowMembersOf } from "./from-api";
import { membersSumming, STATEMENT_MEMBER_PREFIX, withStatementMembers } from "./members";
import { withSegmentInputs } from "./segments";
import { flowSpecFor } from "./statement-specs";

const REVENUE = "RevenueFromContractWithCustomerExcludingAssessedTax";

const COST = "CostOfGoodsAndServicesSold";

const AAPL_Q4 = { fiscal_quarter: 4, fiscal_year: 2026, period: "quarterly" };

const aaplRow = (members: ReadonlyArray<Record<string, unknown>> = AAPL_FY2026_Q4_MEMBERS) => fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", undefined, members);

const graphOf = (row = aaplRow()) => {
    const facts = flowFactsOf(row, "income-statement", "as-reported");

    return buildFlowGraph(facts, flowSpecFor("as-reported", "income-statement", facts));
};

const withMembers = (members: ReadonlyArray<Record<string, unknown>> = AAPL_FY2026_Q4_MEMBERS) => {
    const row = aaplRow(members);

    return withStatementMembers(graphOf(row), flowMembersOf(row, "income-statement", "as-reported"));
};

const printed = (concept: string, member: string, label: string, value: number, axis = "srt:ProductOrServiceAxis") => ({
    company_label: label,
    concept,
    dimensions: [{ axis, member }],
    key: `${concept}|${axis}=${member}`,
    value,
});

const inflowsOf = (graph: FlowGraph, target: string) => graph.links.filter(link => link.target === target);

/** Every node with both inflows and outflows balances within the residual tolerance. */
function expectBalanced(graph: FlowGraph) {
    for (const [id, { in: inflow, out }] of nodeBalances(graph)) {
        if (inflow > 0 && out > 0) expect(Math.abs(inflow - out), id).toBeLessThanOrEqual(residualTolerance(Math.max(inflow, out)));
    }
}

describe("flowMembersOf", () => {
    it("reads the single-axis rows of the as-reported record in filing order", () => {
        const members = flowMembersOf(aaplRow(), "income-statement", "as-reported");

        expect(members).toEqual([
            { axis: "srt:ProductOrServiceAxis", concept: REVENUE, key: `${REVENUE}|srt:ProductOrServiceAxis=us-gaap:ProductMember`, label: "Products", member: "us-gaap:ProductMember", value: 82_904_000_000 },
            { axis: "srt:ProductOrServiceAxis", concept: REVENUE, key: `${REVENUE}|srt:ProductOrServiceAxis=us-gaap:ServiceMember`, label: "Services", member: "us-gaap:ServiceMember", value: 31_573_000_000 },
        ]);
    });

    it("skips headers, two-axis rows, rows without a value and repeated keys; the member name when no caption", () => {
        const rows = [
            { concept: REVENUE, dimensions: [], key: `${REVENUE}#group`, value: null },
            { ...printed(REVENUE, "us-gaap:ProductMember", "Products", 1), dimensions: [{ axis: "a", member: "b" }, { axis: "c", member: "d" }] },
            printed(REVENUE, "us-gaap:ServiceMember", "Services", Number.NaN),
            { ...printed(REVENUE, "aapl:IPhoneMember", "", 5), company_label: null },
            { ...printed(REVENUE, "aapl:IPhoneMember", "", 6), company_label: null },
        ];

        expect(flowMembersOf(aaplRow(rows), "income-statement", "as-reported")).toEqual([
            expect.objectContaining({ label: "IPhone", member: "aapl:IPhoneMember", value: 5 }),
        ]);
    });

    it("standardized and records without member_facts: none", () => {
        expect(flowMembersOf(aaplRow(), "income-statement", "standardized")).toEqual([]);

        expect(flowMembersOf(fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement"), "income-statement", "as-reported")).toEqual([]);

        expect(flowMembersOf(undefined, "income-statement", "as-reported")).toEqual([]);
    });
});

describe("membersSumming", () => {
    it("largest first within the tolerance; null when the target is not reached; non-positive values ignored", () => {
        expect(membersSumming([{ value: 3 }, { value: 7 }, { value: 2 }], 10)).toEqual([{ value: 7 }, { value: 3 }]);

        expect(membersSumming([{ value: 3 }, { value: 2 }], 10)).toBeNull();

        expect(membersSumming([{ value: -3 }, { value: 13 }], 10)).toBeNull();
    });
});

describe("withStatementMembers", () => {
    it("AAPL FY2026 Q4: Products and Services flow into net sales; the diagram still balances; no value changes", () => {
        const base = graphOf();

        const graph = withMembers();

        const inputs = inflowsOf(graph, REVENUE);

        expect(inputs.map(link => graph.nodes.find(node => node.id === link.source)?.label)).toEqual(["Products", "Services"]);

        expect(inputs.reduce((sum, link) => sum + link.value, 0)).toBe(114_477_000_000);

        expect(graph.nodes.filter(node => node.id.startsWith(STATEMENT_MEMBER_PREFIX)).every(node => node.kind === "segment" && node.parent === REVENUE)).toBe(true);

        // Everything that was drawn before is drawn unchanged.
        expect(graph.links.slice(0, base.links.length)).toEqual(base.links);

        expect(graph.nodes.slice(0, base.nodes.length)).toEqual(base.nodes);

        expect(graph.notes).toEqual(base.notes);

        expectBalanced(graph);
    });

    it("a statement without member rows: the graph as it was", () => {
        const base = graphOf();

        expect(withStatementMembers(base, [])).toBe(base);
    });

    it("rows that do not sum to the line: none drawn, a note says so", () => {
        const graph = withMembers([printed(REVENUE, "us-gaap:ProductMember", "Products", 82_904_000_000), printed(REVENUE, "us-gaap:ServiceMember", "Services", 20_000_000_000)]);

        expect(inflowsOf(graph, REVENUE)).toEqual([]);

        expect(graph.notes.at(-1)?.text).toBe("Net sales: the rows the statement prints under it (Products, Services; $102.9B) add up to no drawn line ($114.48B); not drawn.");
    });

    it("a difference inside the tolerance is drawn as the rows (no Other)", () => {
        const graph = withMembers([printed(REVENUE, "us-gaap:ProductMember", "Products", 82_904_000_000), printed(REVENUE, "us-gaap:ServiceMember", "Services", 31_500_000_000)]);

        expect(inflowsOf(graph, REVENUE)).toHaveLength(2);

        expect(graph.nodes.some(node => node.kind === "residual" && node.parent === REVENUE)).toBe(false);
    });

    it("nested printed rows: the coarsest level that sums is drawn, the rest named in a note", () => {
        const graph = withMembers([
            ...AAPL_FY2026_Q4_MEMBERS,
            printed(REVENUE, "aapl:IPhoneMember", "iPhone", 57_583_000_000),
            printed(REVENUE, "aapl:MacMember", "Mac", 10_792_000_000),
        ]);

        expect(inflowsOf(graph, REVENUE).map(link => link.source)).toEqual([`${STATEMENT_MEMBER_PREFIX}${REVENUE}|srt:ProductOrServiceAxis=us-gaap:ProductMember`, `${STATEMENT_MEMBER_PREFIX}${REVENUE}|srt:ProductOrServiceAxis=us-gaap:ServiceMember`]);

        expect(graph.notes.at(-1)?.text).toBe("Net sales: 2 further printed rows break down a drawn row and are not drawn.");
    });

    it("rows of a line drawn as a part (cost of sales) are not drawn; one note names the line", () => {
        const graph = withMembers([...AAPL_FY2026_Q4_MEMBERS, printed(COST, "us-gaap:ProductMember", "Products", 50_000_000_000), printed(COST, "us-gaap:ServiceMember", "Services", 9_657_000_000)]);

        expect(graph.nodes.filter(node => node.key?.startsWith(COST) && node.member)).toEqual([]);

        expect(graph.notes.at(-1)?.text).toBe("The rows the statement prints under Cost of sales are not drawn: only a line nothing flows into takes its breakdown.");
    });

    it("the first axis that sums wins (filing order); a single row equal to the line itemizes nothing", () => {
        const geography = [printed(REVENUE, "aapl:AmericasMember", "Americas", 60_000_000_000, "srt:StatementGeographicalAxis"), printed(REVENUE, "aapl:RestMember", "Rest", 54_477_000_000, "srt:StatementGeographicalAxis")];

        const graph = withMembers([...geography, ...AAPL_FY2026_Q4_MEMBERS]);

        expect(inflowsOf(graph, REVENUE).map(link => graph.nodes.find(node => node.id === link.source)?.label)).toEqual(["Americas", "Rest"]);

        const single = withMembers([printed(REVENUE, "us-gaap:ProductMember", "Products", 114_477_000_000)]);

        expect(inflowsOf(single, REVENUE)).toEqual([]);

        expect(single.notes.some(note => note.kind === "member")).toBe(false);
    });

    it("a line drawn with weight × value (not ±1) takes no rows: they would not balance it", () => {
        const row = aaplRow();

        const facts = flowFactsOf(row, "income-statement", "as-reported");

        const gross = facts.get("GrossProfit")!;

        facts.set("GrossProfit", { ...gross, calculation: gross.calculation!.map(term => (term.key === REVENUE ? { ...term, weight: 0.5 } : term)) });

        const base = buildFlowGraph(facts, flowSpecFor("as-reported", "income-statement", facts));

        const graph = withStatementMembers(base, flowMembersOf(row, "income-statement", "as-reported"));

        expect(inflowsOf(graph, REVENUE)).toEqual([]);

        expectBalanced(graph);
    });
});

describe("statement rows nested with segment inputs", () => {
    it("Segments = Products: iPhone / Mac / iPad / Wearables flow into Products; Product and Service are not drawn twice", () => {
        const graph = withSegmentInputs(withMembers(), AAPL_FY2026_Q4_SEGMENTS, "income-statement", "product", AAPL_Q4);

        const products = `${STATEMENT_MEMBER_PREFIX}${REVENUE}|srt:ProductOrServiceAxis=us-gaap:ProductMember`;

        expect(inflowsOf(graph, products).map(link => graph.nodes.find(node => node.id === link.source)?.label)).toEqual(["IPhone", "Mac", "Wearables Homeand Accessories", "IPad"]);

        expect(inflowsOf(graph, products).reduce((sum, link) => sum + link.value, 0)).toBe(82_904_000_000);

        // Net sales keeps exactly the printed rows; no segment Product / Service node exists.
        expect(inflowsOf(graph, REVENUE)).toHaveLength(2);

        const members = graph.nodes.flatMap(node => (node.member ? [`${node.member.axis}=${node.member.member}`] : []));

        expect(new Set(members).size).toBe(members.length);

        expect(graph.notes.at(-1)?.text).toBe("Revenue by product (Product Or Service) breaks down Products.");

        expectBalanced(graph);
    });

    it("a finer set on another axis (five regions) replaces the two printed rows", () => {
        const graph = withSegmentInputs(withMembers(), AAPL_FY2026_Q4_SEGMENTS, "income-statement", "business", AAPL_Q4);

        expect(inflowsOf(graph, REVENUE)).toHaveLength(5);

        expect(graph.nodes.some(node => node.id.startsWith(STATEMENT_MEMBER_PREFIX))).toBe(false);

        expect(graph.notes.at(-1)?.text).toBe("Revenue by business segment (Statement Business Segments) flows into Net sales in place of the rows the statement prints under it (Products, Services).");
    });

    it("a segment axis coarser than the printed rows keeps the printed rows (with a note)", () => {
        const regions = [
            printed(REVENUE, "aapl:AmericasMember", "Americas", 48_680_000_000, "srt:StatementGeographicalAxis"),
            printed(REVENUE, "aapl:EuropeMember", "Europe", 32_008_000_000, "srt:StatementGeographicalAxis"),
            printed(REVENUE, "aapl:AsiaMember", "Asia", 33_789_000_000, "srt:StatementGeographicalAxis"),
        ];

        const twoSegments = AAPL_FY2026_Q4_SEGMENTS.filter(row => row.segment_id === "seg_revenue_business_segment").slice(0, 2).map((row, index) => ({ ...row, value: index === 0 ? 64_000_000_000 : 50_477_000_000 }));

        const before = withMembers(regions);

        const graph = withSegmentInputs(before, twoSegments, "income-statement", "business", AAPL_Q4);

        expect(graph.links).toEqual(before.links);

        expect(graph.nodes).toEqual(before.nodes);

        expect(graph.notes.at(-1)?.text).toBe("Revenue by business segment (Statement Business Segments) is no finer than the rows the statement prints under Net sales (Americas, Europe, Asia); the statement's rows are drawn.");
    });
});
