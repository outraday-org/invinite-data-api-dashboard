/**
 * Segment inputs of the Flow view (`?flowSegments=`): the `/v1/segments` members of one family and one axis drawn as
 * `segment` nodes flowing into the drawn line they sum to. Segments never alter a value: when no drawn line equals
 * their sum within the residual tolerance, nothing is attached and a note says so.
 *
 * One axis often holds nested members (AAPL's products: Product + Service = revenue, and iPhone / Mac / iPad /
 * Wearables = Product), so the members are taken largest first while the running sum stays within the tolerance of
 * the target, and the set is accepted only when it reaches the target.
 */
import type { StatementType, V2Segment } from "@/lib/api/types";

import { xbrlNameText } from "@/lib/financials/statements";
import { formatMoneyCompact } from "@/lib/format";

import type { FlowGraph, FlowNode } from "./types";

import { residualTolerance } from "./build-flow-graph";

/** `?flowSegments=`. */
export const FLOW_SEGMENT_CHOICES = ["off", "business", "product", "geographic"] as const;

export type FlowSegmentChoice = (typeof FLOW_SEGMENT_CHOICES)[number];

type SegmentFamily = { label: string; preferred: string; segmentId: string; word: RegExp };

const FAMILIES: Record<StatementType, Partial<Record<FlowSegmentChoice, SegmentFamily>>> = {
    "balance-sheet": {
        business: { label: "Goodwill by business segment", preferred: "bs_goodwill", segmentId: "seg_goodwill_business_segment", word: /goodwill/iu },
    },
    "cash-flow": {},
    "income-statement": {
        business: { label: "Revenue by business segment", preferred: "is_total_revenue", segmentId: "seg_revenue_business_segment", word: /revenue|sales/iu },
        geographic: { label: "Revenue by geography", preferred: "is_total_revenue", segmentId: "seg_revenue_geographic", word: /revenue|sales/iu },
        product: { label: "Revenue by product", preferred: "is_total_revenue", segmentId: "seg_revenue_product", word: /revenue|sales/iu },
    },
};

/** The selector's options of a statement (Off first); a statement without segment inputs has only Off. */
export function flowSegmentOptions(statement: StatementType): Array<{ label: string; value: FlowSegmentChoice }> {
    const labels: Record<FlowSegmentChoice, string> = { business: "Business segments", geographic: "Geography", off: "Off", product: "Products" };

    return FLOW_SEGMENT_CHOICES.filter(choice => choice === "off" || FAMILIES[statement][choice]).map(value => ({ label: labels[value], value }));
}

/** The `/v1/segments` `segment_id` a choice asks for on a statement (null = none: no request). */
export function flowSegmentId(statement: StatementType, choice: FlowSegmentChoice): null | string {
    return FAMILIES[statement][choice]?.segmentId ?? null;
}

/** The fiscal coordinates of the drawn period. */
export type FlowPeriod = { fiscal_quarter: number; fiscal_year: number; period: string };

const samePeriod = (row: FlowPeriod, period: FlowPeriod) =>
    row.period === period.period && row.fiscal_year === period.fiscal_year && (period.period === "annual" || row.fiscal_quarter === period.fiscal_quarter);

type Member = { axis: string; member: string; value: number };

/** Largest first, kept while the running sum stays within the tolerance; the set only when it reaches the target. */
function membersSumming(members: ReadonlyArray<Member>, target: number): Array<Member> | null {
    const tolerance = residualTolerance(target);

    const chosen: Array<Member> = [];

    let total = 0;

    for (const member of [...members].sort((a, b) => b.value - a.value)) {
        if (total + member.value <= target + tolerance) {
            chosen.push(member);

            total += member.value;
        }
    }

    return chosen.length > 0 && Math.abs(total - target) <= tolerance ? chosen : null;
}

/**
 * The graph with the chosen family's members of the drawn period flowing into the line they sum to (a drawn node
 * without inflows: the preferred metric first — standardized `is_total_revenue` / `bs_goodwill` —, then a line named
 * like the family, then any other), or the graph with a note when nothing matches.
 */
export function withSegmentInputs(
    graph: FlowGraph,
    rows: ReadonlyArray<V2Segment>,
    statement: StatementType,
    choice: FlowSegmentChoice,
    period: FlowPeriod,
    currency = "USD",
): FlowGraph {
    const family = FAMILIES[statement][choice];

    if (!family || graph.nodes.length === 0) return graph;

    const note = (text: string): FlowGraph => ({ ...graph, notes: [...graph.notes, { kind: "segment", text }] });

    const byAxis = new Map<string, Map<string, Member>>();

    for (const row of rows) {
        if (row.segment_id !== family.segmentId || !samePeriod(row, period) || row.dimensions.length !== 1 || !(row.value > 0)) continue;

        const [{ axis, member }] = row.dimensions;

        const members = byAxis.get(axis) ?? new Map<string, Member>();

        // A member answered twice (two source rows) counts once.
        if (!members.has(member)) members.set(member, { axis, member, value: row.value });

        byAxis.set(axis, members);
    }

    if (byAxis.size === 0) return note(`${family.label}: no segment values for this period.`);

    const inflows = new Set(graph.links.map(link => link.target));

    const rank = (node: FlowNode) => (node.key === family.preferred ? 0 : family.word.test(`${node.key ?? ""} ${node.label}`) ? 1 : 2);

    const targets = graph.nodes
        .filter(node => !inflows.has(node.id) && (node.kind === "source" || node.kind === "total"))
        .sort((a, b) => rank(a) - rank(b));

    const axes = [...byAxis.values()].map(members => [...members.values()]).sort((a, b) => b.length - a.length);

    for (const target of targets) {
        for (const members of axes) {
            const chosen = membersSumming(members, Math.abs(target.value));

            if (!chosen) continue;

            const nodes: Array<FlowNode> = chosen.map(member => ({
                id: `segment:${member.axis}:${member.member}`,
                kind: "segment",
                label: xbrlNameText(member.member) || member.member,
                parent: target.id,
                value: member.value,
            }));

            const left = members.length - chosen.length;

            return {
                links: [...graph.links, ...nodes.map(node => ({ source: node.id, target: target.id, value: node.value }))],
                nodes: [...graph.nodes, ...nodes],
                notes: [...graph.notes, {
                    kind: "segment",
                    nodeId: target.id,
                    text: `${family.label} (${xbrlNameText(chosen[0].axis)}) flows into ${target.label}${left > 0 ? `; ${left} further member${left === 1 ? "" : "s"} of the axis break${left === 1 ? "s" : ""} down a drawn member and ${left === 1 ? "is" : "are"} not drawn` : ""}.`,
                }],
            };
        }
    }

    const total = Math.max(...axes.map(members => members.reduce((sum, member) => sum + member.value, 0)));

    return note(`${family.label}: the members (up to ${formatMoneyCompact(total, currency)}) add up to no drawn line; not drawn.`);
}
