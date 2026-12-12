/**
 * The statement's own breakdown rows in the Flow view (backend `tasks/statement-sankey/` task 5): the rows an
 * as-reported statement prints under a line (`member_facts`: AAPL's Products / Services under net sales) drawn as
 * `segment` inputs of that line. No request (they are part of the detailed record) and no value changes: a line takes
 * them only when nothing flows into it yet, and only when the rows of one axis add up to it within the residual
 * tolerance; otherwise nothing is drawn and a note says so. `withSegmentInputs` (`segments.ts`) runs after this and
 * may add a deeper level under these rows.
 */
import { formatMoneyCompact } from "@/lib/format";

import type { FlowGraph, FlowMemberRow, FlowNode, FlowNote } from "./types";

import { residualTolerance } from "./build-flow-graph";

/** The prefix of a printed row's node id (`member:<member key>`). */
export const STATEMENT_MEMBER_PREFIX = "member:";

/** A note names at most this many rows. */
const MAX_NAMED_ROWS = 4;

/**
 * The members (positive values) that make up `target`: largest first, each kept while the running sum stays within the
 * residual tolerance of the target; the set only when it reaches the target. One axis often nests members (Products =
 * iPhone + Mac + …), and the largest-first walk takes the coarsest level that fits.
 */
export function membersSumming<T extends { value: number }>(members: ReadonlyArray<T>, target: number): Array<T> | null {
    const tolerance = residualTolerance(target);

    const chosen: Array<T> = [];

    let total = 0;

    for (const member of [...members].filter(candidate => candidate.value > 0).sort((a, b) => b.value - a.value)) {
        if (total + member.value <= target + tolerance) {
            chosen.push(member);

            total += member.value;
        }
    }

    return chosen.length > 0 && Math.abs(total - target) <= tolerance ? chosen : null;
}

/** Whether a node is drawn from a printed statement row. */
export const isStatementMember = (node: FlowNode) => node.id.startsWith(STATEMENT_MEMBER_PREFIX);

const named = (labels: ReadonlyArray<string>) => {
    const unique = [...new Set(labels)];

    return unique.length > MAX_NAMED_ROWS ? `${unique.slice(0, MAX_NAMED_ROWS).join(", ")} and ${unique.length - MAX_NAMED_ROWS} more` : unique.join(", ");
};

/**
 * The graph with the printed rows of each drawn line flowing into it: per line (a fact node nothing flows into, drawn
 * as a source or a total) the rows of its concept, axis by axis in filing order; the first axis whose rows add up to
 * the line (`membersSumming`, at least two rows) is drawn. Rows of other lines (a cost line drawn as a part) are named
 * in one note.
 */
export function withStatementMembers(graph: FlowGraph, members: ReadonlyArray<FlowMemberRow>, currency = "USD"): FlowGraph {
    if (members.length === 0 || graph.nodes.length === 0) return graph;

    const money = (value: number) => formatMoneyCompact(value, currency);

    const inflows = new Set(graph.links.map(link => link.target));

    const byConcept = new Map<string, Map<string, Array<FlowMemberRow>>>();

    for (const row of members) {
        const axes = byConcept.get(row.concept) ?? new Map<string, Array<FlowMemberRow>>();

        axes.set(row.axis, [...axes.get(row.axis) ?? [], row]);

        byConcept.set(row.concept, axes);
    }

    const nodes: Array<FlowNode> = [];

    const links: FlowGraph["links"] = [];

    const notes: Array<FlowNote> = [];

    const elsewhere: Array<string> = [];

    for (const [concept, axes] of byConcept) {
        const line = graph.nodes.find(node => node.key === concept && !node.member);

        // A line the diagram does not draw: its "not drawn" note already names it.
        if (!line) continue;

        if (inflows.has(line.id)) {
            elsewhere.push(line.label);

            continue;
        }

        const sign = line.value < 0 ? -1 : 1;

        const target = Math.abs(line.value);

        // A loss, or a part drawn with weight × value (its weighted note says so): inputs of |value| would not balance it.
        const drawnOut = graph.links.filter(link => link.source === line.id).reduce((sum, link) => sum + link.value, 0);

        if ((line.kind !== "source" && line.kind !== "total") || (drawnOut > 0 && Math.abs(drawnOut - target) > residualTolerance(target))) continue;

        let drawn = false;

        // One row equal to the whole line itemizes nothing: no row drawn, and no mismatch either.
        let whole = false;

        for (const rows of axes.values()) {
            const framed = rows.map(row => ({ row, value: sign * row.value }));

            const chosen = membersSumming(framed, target);

            if (chosen?.length === 1) whole = true;

            if (!chosen || chosen.length < 2) continue;

            // Drawn in filing order (the walk picks largest first).
            for (const { row, value } of framed.filter(candidate => chosen.includes(candidate))) {
                const id = `${STATEMENT_MEMBER_PREFIX}${row.key}`;

                nodes.push({ id, key: row.key, kind: "segment", label: row.label, member: { axis: row.axis, member: row.member }, parent: line.id, value: row.value });

                links.push({ source: id, target: line.id, value });
            }

            const left = framed.filter(candidate => candidate.value > 0).length - chosen.length;

            if (left > 0) notes.push({ kind: "member", nodeId: line.id, text: `${line.label}: ${left} further printed row${left === 1 ? "" : "s"} break${left === 1 ? "s" : ""} down a drawn row and ${left === 1 ? "is" : "are"} not drawn.` });

            drawn = true;

            break;
        }

        if (drawn || whole) continue;

        const rows = [...axes.values()][0];

        const total = rows.reduce((sum, row) => sum + sign * row.value, 0);

        notes.push({
            kind: "member",
            nodeId: line.id,
            text: `${line.label}: the rows the statement prints under it (${named(rows.map(row => row.label))}; ${money(total)}) add up to no drawn line (${money(target)}); not drawn.`,
        });
    }

    if (elsewhere.length > 0) notes.push({ kind: "member", text: `The rows the statement prints under ${named(elsewhere)} are not drawn: only a line nothing flows into takes its breakdown.` });

    if (nodes.length === 0 && notes.length === 0) return graph;

    return { links: [...graph.links, ...links], nodes: [...graph.nodes, ...nodes], notes: [...graph.notes, ...notes] };
}
