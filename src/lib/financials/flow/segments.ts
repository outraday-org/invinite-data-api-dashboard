/**
 * Segment inputs of the Flow view (`?flowSegments=`): the `/v1/segments` members of one family and one axis drawn as
 * `segment` nodes flowing into the drawn line they sum to. Segments never alter a value: when no drawn line equals
 * their sum within the residual tolerance, nothing is attached and a note says so.
 *
 * One axis often holds nested members (AAPL's products: Product + Service = revenue, and iPhone / Mac / iPad /
 * Wearables = Product), so the members are taken largest first while the running sum stays within the tolerance of
 * the target, and the set is accepted only when it reaches the target (`membersSumming`).
 *
 * Over the statement's own printed rows (`members.ts`, drawn first) a family never draws a member twice:
 * 1. **Deeper level**: members of a printed row's axis that sum to that row flow INTO it (iPhone / Mac / iPad /
 *    Wearables under Products); a member equal to a printed row (Product, Service) is that row.
 * 2. **Another breakdown of the same line**: a set that sums to a line the printed rows already feed replaces them when
 *    it has more members (finer); a coarser or equal set keeps the printed rows, with a note.
 */
import type { StatementType, V2Segment } from "@/lib/api/types";

import { xbrlNameText } from "@/lib/financials/statements";
import { formatMoneyCompact } from "@/lib/format";

import type { FlowGraph, FlowLink, FlowMemberRef, FlowNode } from "./types";

import { isStatementMember, membersSumming, STATEMENT_MEMBER_PREFIX } from "./members";
import { FLOW_SEGMENT_MESSAGES } from "./segment-messages";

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
    const families = FAMILIES[statement];

    return FLOW_SEGMENT_CHOICES.filter(choice => choice === "off" || families[choice]).map(value => ({
        label: (statement === "balance-sheet" ? families[value]?.label : undefined) ?? FLOW_SEGMENT_MESSAGES.labels[value],
        value,
    }));
}

/** The `/v1/segments` `segment_id` a choice asks for on a statement (null = none: no request). */
export function flowSegmentId(statement: StatementType, choice: FlowSegmentChoice): null | string {
    return FAMILIES[statement][choice]?.segmentId ?? null;
}

/** The fiscal coordinates of the drawn period. */
export type FlowPeriod = { fiscal_quarter: number; fiscal_year: number; period: string };

const samePeriod = (row: FlowPeriod, period: FlowPeriod) =>
    row.period === period.period && row.fiscal_year === period.fiscal_year && (period.period === "annual" || row.fiscal_quarter === period.fiscal_quarter);

type Member = FlowMemberRef & { value: number };

const memberId = (member: FlowMemberRef) => `${member.axis}=${member.member}`;

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

export type SegmentAttachment = { graph: FlowGraph; status: "attached" | "inactive" | "missing-period" | "unreconciled" };

/**
 * The graph with the chosen family's members of the drawn period: under the printed rows they break down, else flowing
 * into the line they sum to (a drawn node nothing but printed rows flows into: the preferred metric first —
 * standardized `is_total_revenue` / `bs_goodwill` —, then a line named like the family, then any other), or the graph
 * with a note when nothing matches.
 */
export function attachSegmentInputs(
    graph: FlowGraph,
    rows: ReadonlyArray<V2Segment>,
    statement: StatementType,
    choice: FlowSegmentChoice,
    period: FlowPeriod,
    currency = "USD",
    partial = false,
): SegmentAttachment {
    const family = FAMILIES[statement][choice];

    if (!family || graph.nodes.length === 0) return { graph, status: "inactive" };

    const note = (text: string): FlowGraph => ({ ...graph, notes: [...graph.notes, { kind: "segment", text }] });

    const byAxis = new Map<string, Map<string, Member>>();

    let hasPeriodValues = false;

    // An axis with a negative member (eliminations, corporate) needs an opposite flow segment inputs do not draw.
    const negatives = new Map<string, Set<string>>();

    for (const row of rows) {
        if (row.segment_id !== family.segmentId || !samePeriod(row, period)) continue;

        // Availability is separate from eligibility for a drawable, reconciling breakdown.
        if (Number.isFinite(row.value)) hasPeriodValues = true;

        if (row.dimensions.length !== 1 || !Number.isFinite(row.value) || row.value === 0) continue;

        const [{ axis, member }] = row.dimensions;

        if (row.value < 0) {
            negatives.set(axis, (negatives.get(axis) ?? new Set<string>()).add(xbrlNameText(member) || member));

            continue;
        }

        const members = byAxis.get(axis) ?? new Map<string, Member>();

        // A member answered twice (two source rows) counts once.
        if (!members.has(member)) members.set(member, { axis, member, value: row.value });

        byAxis.set(axis, members);
    }

    if (byAxis.size === 0 && negatives.size === 0) return {
        graph: note(`${family.label}: no segment values for this period.`),
        status: hasPeriodValues || partial ? "unreconciled" : "missing-period",
    };

    for (const axis of negatives.keys()) byAxis.delete(axis);

    // A member the graph already draws (a printed row) is never drawn again.
    const drawn = new Set(graph.nodes.flatMap(node => (node.member ? [memberId(node.member)] : [])));

    const fresh = (members: Iterable<Member>) => [...members].filter(member => !drawn.has(memberId(member)));

    const segmentNode = (member: Member, parent: string): FlowNode => ({
        id: `segment:${member.axis}:${member.member}`,
        kind: "segment",
        label: xbrlNameText(member.member) || member.member,
        member: { axis: member.axis, member: member.member },
        parent,
        value: member.value,
    });

    const inflows = new Map<string, Array<FlowLink>>();

    for (const link of graph.links) inflows.set(link.target, [...inflows.get(link.target) ?? [], link]);

    // 1. A deeper level under the printed rows of the same axis.
    const nested: Array<{ chosen: Array<Member>; row: FlowNode }> = [];

    const used = new Set<string>();

    for (const row of graph.nodes) {
        if (!isStatementMember(row) || !row.member || inflows.has(row.id)) continue;

        const members = byAxis.get(row.member.axis);

        const chosen = members ? membersSumming(fresh(members.values()).filter(member => !used.has(memberId(member))), Math.abs(row.value)) : null;

        if (!chosen || chosen.length < 2) continue;

        for (const member of chosen) used.add(memberId(member));

        nested.push({ chosen, row });
    }

    if (nested.length > 0) {
        const nodes = nested.flatMap(({ chosen, row }) => chosen.map(member => segmentNode(member, row.id)));

        const axis = nested[0].row.member!.axis;

        const left = fresh(byAxis.get(axis)!.values()).filter(member => !used.has(memberId(member))).length;

        return { graph: {
            links: [...graph.links, ...nodes.map(node => ({ source: node.id, target: node.parent!, value: node.value }))],
            nodes: [...graph.nodes, ...nodes],
            notes: [...graph.notes, {
                kind: "segment",
                nodeId: nested[0].row.id,
                text: `${family.label} (${xbrlNameText(axis)}) breaks down ${nested.map(({ row }) => row.label).join(", ")}${left > 0 ? `; ${left} further member${plural(left, "", "s")} of the axis ${plural(left, "is", "are")} not drawn` : ""}.`,
            }],
        }, status: "attached" };
    }

    // 2. A line nothing but printed rows flows into.
    const printedInputs = (node: FlowNode) => (inflows.get(node.id) ?? []).filter(link => link.source.startsWith(STATEMENT_MEMBER_PREFIX));

    const open = (node: FlowNode) => !node.member && (node.kind === "source" || node.kind === "total") && printedInputs(node).length === (inflows.get(node.id)?.length ?? 0);

    const rank = (node: FlowNode) => (node.key === family.preferred ? 0 : family.word.test(`${node.key ?? ""} ${node.label}`) ? 1 : 2);

    const targets = graph.nodes.filter(open).sort((a, b) => rank(a) - rank(b));

    const axes = [...byAxis.values()].map(members => fresh(members.values())).sort((a, b) => b.length - a.length);

    for (const target of targets) {
        for (const members of axes) {
            const chosen = membersSumming(members, Math.abs(target.value));

            if (!chosen) continue;

            const axisText = xbrlNameText(chosen[0].axis);

            const printed = printedInputs(target);

            const printedLabels = printed.map(link => graph.nodes.find(node => node.id === link.source)?.label ?? link.source).join(", ");

            const printedAxis = printed.map(link => graph.nodes.find(node => node.id === link.source)?.member?.axis).find(Boolean);

            // The printed rows' own axis: a coarser or equal set keeps them. Another axis the user picked replaces them.
            if (printed.length > 0 && printedAxis === chosen[0].axis && chosen.length <= printed.length) {
                return { graph: note(`${family.label} (${axisText}) is no finer than the rows the statement prints under ${target.label} (${printedLabels}); the statement's rows are drawn.`), status: "attached" };
            }

            const replaced = new Set(printed.map(link => link.source));

            const nodes = chosen.map(member => segmentNode(member, target.id));

            const left = members.length - chosen.length;

            const tail = printed.length > 0
                ? ` in place of the rows the statement prints under it (${printedLabels})`
                : left > 0 ? `; ${left} further member${plural(left, "", "s")} of the axis break${plural(left, "s", "")} down a drawn member and ${plural(left, "is", "are")} not drawn` : "";

            return { graph: {
                links: [...graph.links.filter(link => !replaced.has(link.source)), ...nodes.map(node => ({ source: node.id, target: target.id, value: node.value }))],
                nodes: [...graph.nodes.filter(node => !replaced.has(node.id)), ...nodes],
                notes: [...graph.notes, { kind: "segment", nodeId: target.id, text: `${family.label} (${axisText}) flows into ${target.label}${tail}.` }],
            }, status: "attached" };
        }
    }

    // A partial page (more segment values than one page): the flow view says so; no second, contradictory note.
    if (partial) return { graph, status: "unreconciled" };

    if (byAxis.size === 0) {
        const [axis, members] = [...negatives][0];

        return { graph: note(`${family.label} (${xbrlNameText(axis)}) includes ${plural(members.size, "a negative member", "negative members")} (${[...members].join(", ")}), so it is not drawn.`), status: "unreconciled" };
    }

    const total = Math.max(...[...byAxis.values()].map(members => [...members.values()].reduce((sum, member) => sum + member.value, 0)));

    return { graph: note(`${family.label}: the members (up to ${formatMoneyCompact(total, currency)}) add up to no drawn line; not drawn.`), status: "unreconciled" };
}

/** Compatibility helper for callers that only need the graph. */
export function withSegmentInputs(
    graph: FlowGraph,
    rows: ReadonlyArray<V2Segment>,
    statement: StatementType,
    choice: FlowSegmentChoice,
    period: FlowPeriod,
    currency = "USD",
    partial = false,
): FlowGraph {
    return attachSegmentInputs(graph, rows, statement, choice, period, currency, partial).graph;
}
