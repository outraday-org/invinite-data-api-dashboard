import { describe, expect, it } from "vitest";

import type { FlowGraph } from "./types";

import { buildFlowGraph, nodeBalances, residualTolerance } from "./build-flow-graph";
import { AAPL_FY2026_Q4_MEMBERS, AAPL_FY2026_Q4_SEGMENTS, fixtureRow } from "./flow-fixtures";
import { flowFactsOf, flowMembersOf } from "./from-api";
import { EXACT_SEARCH_LIMIT, membersSumming, STATEMENT_MEMBER_PREFIX, withStatementMembers } from "./members";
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
            { axis: "srt:ProductOrServiceAxis", concept: REVENUE, key: `${REVENUE}|srt:ProductOrServiceAxis=us-gaap:ProductMember`, label: "Products", member: "us-gaap:ProductMember", quality: "reported", value: 82_904_000_000 },
            { axis: "srt:ProductOrServiceAxis", concept: REVENUE, key: `${REVENUE}|srt:ProductOrServiceAxis=us-gaap:ServiceMember`, label: "Services", member: "us-gaap:ServiceMember", quality: "reported", value: 31_573_000_000 },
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
    const B = 1_000_000_000;

    const m = (label: string, value: number) => ({ label, value: value * B });

    const labels = (set: Array<{ label: string }> | null) => set?.map(member => member.label) ?? null;

    it("the fewest members first, then the larger ones; null when the target is not reached; non-positive values ignored", () => {
        expect(membersSumming([{ value: 3 }, { value: 7 }, { value: 2 }], 10)).toEqual([{ value: 7 }, { value: 3 }]);

        expect(membersSumming([{ value: 3 }, { value: 2 }], 10)).toBeNull();

        expect(membersSumming([{ value: -3 }, { value: 13 }], 10)).toBeNull();
    });

    it("never mixes two levels of one axis: Products + Services, not Products + iPhone (a part of Products)", () => {
        // The old largest-first walk took Products 52 + iPhone 48.4 = 100.4 (within the 0.5 tolerance): iPhone counted twice.
        const axis = [m("Products", 52), m("iPhone", 48.4), m("Services", 48), m("Mac", 3.6)];

        expect(labels(membersSumming(axis, 100 * B))).toEqual(["Products", "Services"]);
    });

    it("when Products + iPhone and Products + Services both reach the target, the one deeper level is taken", () => {
        // Products = iPhone + Mac, but also = Services + Mac: every two-member set mixes levels; iPhone + Services + Mac is one level.
        expect(labels(membersSumming([m("Products", 52), m("iPhone", 48), m("Services", 48), m("Mac", 4)], 100 * B))).toEqual(["iPhone", "Services", "Mac"]);
    });

    it("two equal members of one level are no level mix", () => {
        expect(labels(membersSumming([m("A", 50), m("B", 50)], 100 * B))).toEqual(["A", "B"]);
    });

    it(`more than ${EXACT_SEARCH_LIMIT} members: the largest-first walk, rejected when it mixes levels`, () => {
        const small = Array.from({ length: 10 }, (_, index) => m(`s${index}`, 0.001));

        expect(membersSumming([m("Products", 52), m("iPhone", 48.4), m("Services", 48), m("Mac", 3.6), ...small], 100 * B)).toBeNull();

        // Powers of 3: no member is the sum of others, so the walk's set stands.
        const flat = Array.from({ length: 13 }, (_, index) => m(`r${index}`, 3 ** index));

        expect(membersSumming(flat, ((3 ** 13 - 1) / 2) * B)?.length).toBe(13);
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

        // The rows named and the total are one set.
        expect(graph.notes.at(-1)?.text).toBe("Net sales: the rows the statement prints under it (Products, Services) add up to $102.9B, not $114.48B; not drawn.");
    });

    it("a negative row (eliminations): none drawn, the note names it and makes no sum claim", () => {
        const graph = withMembers([
            printed(REVENUE, "us-gaap:ProductMember", "Products", 80_000_000_000),
            printed(REVENUE, "us-gaap:ServiceMember", "Services", 44_477_000_000),
            printed(REVENUE, "us-gaap:IntersegmentEliminationMember", "Eliminations", -10_000_000_000),
        ]);

        expect(inflowsOf(graph, REVENUE)).toEqual([]);

        expect(graph.notes.at(-1)?.text).toBe("Net sales: the rows the statement prints under it include a negative row (Eliminations), so they are not drawn.");
    });

    it("rows that reach the line only as two levels: none drawn, the note says why (no '$X, not $X')", () => {
        // 57.24 = 28.62 + 28.62 (one row is the sum of two others); all three sum to net sales.
        const graph = withMembers([
            printed(REVENUE, "aapl:AMember", "A", 57_238_500_000),
            printed(REVENUE, "aapl:BMember", "B", 28_619_250_000),
            printed(REVENUE, "aapl:CMember", "C", 28_619_250_000),
        ]);

        expect(inflowsOf(graph, REVENUE)).toEqual([]);

        expect(graph.notes.at(-1)?.text).toBe("Net sales: the rows the statement prints under it (A, B, C) cannot be told apart from two levels of one breakdown (one row equals the sum of others); not drawn.");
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

        expectBalanced(graph);
    });

    const three = [
        printed(REVENUE, "aapl:IPhoneMember", "iPhone", 57_583_000_000),
        printed(REVENUE, "aapl:OtherProductsMember", "Other products", 25_321_000_000),
        printed(REVENUE, "us-gaap:ServiceMember", "Services", 31_573_000_000),
    ];

    const segmentRow = (segmentId: string, axis: string, member: string, value: number) => ({ ...AAPL_FY2026_Q4_SEGMENTS[0], dimensions: [{ axis, member }], segment_id: segmentId, value });

    it.each(["coarser", "equal"])("a %s set on another axis retains the printed rows (FU3687)", (granularity) => {
        const geography = granularity === "coarser"
            ? [
                    segmentRow("seg_revenue_geographic", "srt:StatementGeographicalAxis", "country:US", 60_000_000_000),
                    segmentRow("seg_revenue_geographic", "srt:StatementGeographicalAxis", "aapl:NonUsMember", 54_477_000_000),
                ]
            : [
                    segmentRow("seg_revenue_geographic", "srt:StatementGeographicalAxis", "country:US", 60_000_000_000),
                    segmentRow("seg_revenue_geographic", "srt:StatementGeographicalAxis", "country:CA", 30_000_000_000),
                    segmentRow("seg_revenue_geographic", "srt:StatementGeographicalAxis", "aapl:RestMember", 24_477_000_000),
                ];

        const before = withMembers(three);

        const graph = withSegmentInputs(before, geography, "income-statement", "geographic", AAPL_Q4);

        expect(graph.nodes).toEqual(before.nodes);

        expect(graph.links).toEqual(before.links);

        expect(graph.notes.at(-1)?.text).toBe("Revenue by geography (Statement Geographical) is no finer than the rows the statement prints under Net sales (iPhone, Other products, Services); the statement's rows are drawn.");

        expectBalanced(graph);
    });

    it("a set on the printed rows' own axis nests into a printed row (Mac + iPad + Wearables under Other products)", () => {
        const graph = withSegmentInputs(withMembers(three), AAPL_FY2026_Q4_SEGMENTS, "income-statement", "product", AAPL_Q4);

        const other = `${STATEMENT_MEMBER_PREFIX}${REVENUE}|srt:ProductOrServiceAxis=aapl:OtherProductsMember`;

        expect(inflowsOf(graph, other).map(link => graph.nodes.find(node => node.id === link.source)?.label)).toEqual(["Mac", "Wearables Homeand Accessories", "IPad"]);

        expect(inflowsOf(graph, REVENUE)).toHaveLength(3);
    });

    it("a coarser or equal set on the printed rows' own axis keeps the printed rows (with a note)", () => {
        const coarse = [
            segmentRow("seg_revenue_product", "srt:ProductOrServiceAxis", "aapl:HardwareMember", 60_000_000_000),
            segmentRow("seg_revenue_product", "srt:ProductOrServiceAxis", "aapl:SoftwareMember", 54_477_000_000),
        ];

        const before = withMembers(three);

        const graph = withSegmentInputs(before, coarse, "income-statement", "product", AAPL_Q4);

        expect(graph.links).toEqual(before.links);

        expect(graph.nodes).toEqual(before.nodes);

        expect(graph.notes.at(-1)?.text).toBe("Revenue by product (Product Or Service) is no finer than the rows the statement prints under Net sales (iPhone, Other products, Services); the statement's rows are drawn.");
    });

    it("an axis with a negative member (eliminations) is not drawn, and the note says why", () => {
        const regions = AAPL_FY2026_Q4_SEGMENTS.filter(row => row.segment_id === "seg_revenue_business_segment");

        const withElimination = [...regions, segmentRow("seg_revenue_business_segment", "us-gaap:StatementBusinessSegmentsAxis", "us-gaap:IntersegmentEliminationMember", -1_000_000_000)];

        const graph = withSegmentInputs(graphOf(), withElimination, "income-statement", "business", AAPL_Q4);

        expect(graph.nodes.some(node => node.kind === "segment")).toBe(false);

        expect(graph.notes.at(-1)?.text).toBe("Revenue by business segment (Statement Business Segments) includes a negative member (Intersegment Elimination), so it is not drawn.");
    });

    it("a partial segment page that matches nothing adds no 'add up to no drawn line' note (the page says it may be incomplete)", () => {
        const half = AAPL_FY2026_Q4_SEGMENTS.map(row => ({ ...row, value: row.value / 3 }));

        const base = graphOf();

        expect(withSegmentInputs(base, half, "income-statement", "business", AAPL_Q4, "USD", true)).toBe(base);

        expect(withSegmentInputs(base, half, "income-statement", "business", AAPL_Q4).notes.at(-1)?.text).toMatch(/add up to no drawn line/u);
    });
});
