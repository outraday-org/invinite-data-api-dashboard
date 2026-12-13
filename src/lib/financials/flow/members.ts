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
import { isPerShare } from "./per-share";

/** The prefix of a printed row's node id (`member:<member key>`). */
export const STATEMENT_MEMBER_PREFIX = "member:";

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** A note names at most this many rows. */
const MAX_NAMED_ROWS = 4;

/** Up to this many members, every subset is searched (2^12 sums); beyond it the largest-first walk. */
export const EXACT_SEARCH_LIMIT = 12;

/** The most subsets the level-mix check walks for one member (positive values prune it; a cap keeps it bounded). */
const MIX_CHECK_STEPS = 50_000;

/**
 * Whether `parent` equals (within its residual tolerance) the sum of two or more OTHER members of the axis, at least one
 * of them in `chosen`: then `parent` and that member are two levels of one breakdown (Products and iPhone), and the
 * set counts a value twice. `others` sorted largest first.
 */
function mixesLevels<T extends { value: number }>(parent: T, others: ReadonlyArray<T>, chosen: ReadonlySet<T>): boolean {
    const target = parent.value;

    const tolerance = residualTolerance(target);

    let steps = 0;

    const walk = (start: number, sum: number, count: number, withChosen: boolean): boolean => {
        if (count >= 2 && withChosen && Math.abs(sum - target) <= tolerance) return true;

        for (let index = start; index < others.length; index += 1) {
            steps += 1;

            if (steps > MIX_CHECK_STEPS) return false;

            const next = sum + others[index].value;

            // Positive values only: a larger sum never comes back.
            if (next > target + tolerance) continue;

            if (walk(index + 1, next, count + 1, withChosen || chosen.has(others[index]))) return true;
        }

        return false;
    };

    return walk(0, 0, 0, false);
}

/** Whether no chosen member is a parent of another chosen member (see `mixesLevels`). */
function levelPure<T extends { value: number }>(set: ReadonlyArray<T>, positives: ReadonlyArray<T>): boolean {
    const chosen = new Set(set);

    return set.every(parent => !mixesLevels(parent, positives.filter(member => member !== parent), chosen));
}

/** Largest first, each kept while the running sum stays within the tolerance; the set when it reaches the target. */
function greedySet<T extends { value: number }>(positives: ReadonlyArray<T>, target: number): Array<T> | null {
    const tolerance = residualTolerance(target);

    const chosen: Array<T> = [];

    let total = 0;

    for (const member of positives) {
        if (total + member.value <= target + tolerance) {
            chosen.push(member);

            total += member.value;
        }
    }

    return chosen.length > 0 && Math.abs(total - target) <= tolerance ? chosen : null;
}

/**
 * The members (positive values) that make up `target` within its residual tolerance, one level of the axis only. One
 * axis often nests members (Products = iPhone + Mac + …), so:
 * - up to `EXACT_SEARCH_LIMIT` members every subset is searched: the fewest members first (the coarsest level), then
 *   the larger members (compared largest first), then the input order; the first set that mixes no levels wins;
 * - more members: the largest-first walk, kept only when it mixes no levels.
 * A set mixes levels when one chosen member equals the sum of two or more other members that include another chosen
 * one (`mixesLevels`). Null when no level-pure set reaches the target. Returned largest first.
 */
export function membersSumming<T extends { value: number }>(members: ReadonlyArray<T>, target: number): Array<T> | null {
    // Stable: equal values keep the input order.
    const positives = members.filter(member => member.value > 0).sort((a, b) => b.value - a.value);

    if (positives.length === 0) return null;

    if (positives.length > EXACT_SEARCH_LIMIT) {
        const set = greedySet(positives, target);

        return set && levelPure(set, positives) ? set : null;
    }

    const tolerance = residualTolerance(target);

    const candidates: Array<{ mask: number; set: Array<T> }> = [];

    for (let mask = 1; mask < 1 << positives.length; mask += 1) {
        const set = positives.filter((_, index) => (mask & (1 << index)) !== 0);

        if (Math.abs(set.reduce((sum, member) => sum + member.value, 0) - target) <= tolerance) candidates.push({ mask, set });
    }

    const larger = (a: ReadonlyArray<T>, b: ReadonlyArray<T>) => {
        for (let index = 0; index < a.length; index += 1) {
            if (a[index].value !== b[index].value) return b[index].value - a[index].value;
        }

        return 0;
    };

    // Lowest index list first among equal values: the set of the earlier members (positions sorted largest first).
    const order = (a: number, b: number) => {
        const low = (mask: number) => mask & -mask;

        let left = a;

        let right = b;

        while (left !== 0 && right !== 0 && low(left) === low(right)) {
            left -= low(left);

            right -= low(right);
        }

        return low(left) - low(right);
    };

    candidates.sort((a, b) => a.set.length - b.set.length || larger(a.set, b.set) || order(a.mask, b.mask));

    return candidates.find(candidate => levelPure(candidate.set, positives))?.set ?? null;
}

/** Whether a node is drawn from a printed statement row. */
export const isStatementMember = (node: FlowNode) => node.id.startsWith(STATEMENT_MEMBER_PREFIX);

const named = (labels: ReadonlyArray<string>) => {
    const unique = [...new Set(labels)];

    return unique.length > MAX_NAMED_ROWS ? `${unique.slice(0, MAX_NAMED_ROWS).join(", ")} and ${unique.length - MAX_NAMED_ROWS} more` : unique.join(", ");
};

/** One shared selection rule for provenance preflight and enrichment; no graph mutation or new links. */
function selectMemberAxis(axes: Iterable<Array<FlowMemberRow>>, sign: number, target: number) {
    let whole = false;

    let negative: Array<FlowMemberRow> | undefined;

    for (const rows of axes) {
        const framed = rows.map(row => ({ row, value: sign * row.value }));

        if (framed.some(candidate => candidate.value < 0)) {
            negative ??= rows;

            continue;
        }

        const chosen = membersSumming(framed, target);

        if (chosen?.length === 1) whole = true;

        if (chosen && chosen.length >= 2) return { chosen: framed.filter(candidate => chosen.includes(candidate)), framed, negative, whole };
    }

    return { chosen: undefined, framed: undefined, negative, whole };
}

function memberAxes(members: ReadonlyArray<FlowMemberRow>) {
    const byConcept = new Map<string, Map<string, Array<FlowMemberRow>>>();

    for (const row of members) {
        if (isPerShare(row.concept, row.unit)) continue;

        const axes = byConcept.get(row.concept) ?? new Map<string, Array<FlowMemberRow>>();

        axes.set(row.axis, [...axes.get(row.axis) ?? [], row]);

        byConcept.set(row.concept, axes);
    }

    return byConcept;
}

/** Whether breakdown inputs at the fact's own magnitude can balance its drawn outflow. */
export function hasUnweightedOutflow(graph: FlowGraph, line: FlowNode): boolean {
    const target = Math.abs(line.value);

    const drawnOut = graph.links.filter(link => link.source === line.id).reduce((sum, link) => sum + link.value, 0);

    return !(drawnOut > 0 && Math.abs(drawnOut - target) > residualTolerance(target));
}

function acceptsMemberInputs(graph: FlowGraph, line: FlowNode): boolean {
    return !graph.links.some(link => link.target === line.id)
        && (line.kind === "source" || line.kind === "total")
        && hasUnweightedOutflow(graph, line);
}

/** Only rows actually selected for enrichment participate in the provenance decision. */
export function selectedStatementMembers(graph: FlowGraph, members: ReadonlyArray<FlowMemberRow>): Array<FlowMemberRow> {
    const selected: Array<FlowMemberRow> = [];

    for (const [concept, axes] of memberAxes(members)) {
        const line = graph.nodes.find(node => node.key === concept && !node.member);

        if (!line || !acceptsMemberInputs(graph, line)) continue;

        const selection = selectMemberAxis(axes.values(), line.value < 0 ? -1 : 1, Math.abs(line.value));

        selected.push(...selection.chosen?.map(candidate => candidate.row) ?? []);
    }

    return selected;
}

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

    const byConcept = memberAxes(members);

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

        // A loss or weighted part cannot take breakdown inputs at its unweighted value.
        if (!acceptsMemberInputs(graph, line)) continue;

        const { chosen, framed, negative, whole } = selectMemberAxis(axes.values(), sign, target);

        if (chosen) {
            for (const { row, value } of chosen) {
                const id = `${STATEMENT_MEMBER_PREFIX}${row.key}`;

                nodes.push({ id, key: row.key, kind: "segment", label: row.label, member: { axis: row.axis, member: row.member }, parent: line.id, value: row.value });

                links.push({ source: id, target: line.id, value });
            }

            const left = framed.filter(candidate => candidate.value > 0).length - chosen.length;

            if (left > 0) notes.push({ kind: "member", nodeId: line.id, text: `${line.label}: ${left} further printed row${left === 1 ? "" : "s"} break${left === 1 ? "s" : ""} down a drawn row and ${left === 1 ? "is" : "are"} not drawn.` });
        }

        if (chosen || whole) continue;

        if (negative) {
            const below = negative.filter(row => sign * row.value < 0).map(row => row.label);

            notes.push({
                kind: "member",
                nodeId: line.id,
                text: `${line.label}: the rows the statement prints under it include ${plural(below.length, "a negative row", "negative rows")} (${named(below)}), so they are not drawn.`,
            });

            continue;
        }

        // The rows named and the total are the same set: the first axis, all of its rows.
        const rows = [...axes.values()][0];

        const total = rows.reduce((sum, row) => sum + sign * row.value, 0);

        const listed = named(rows.map(row => row.label));

        notes.push({
            kind: "member",
            nodeId: line.id,
            // All rows reach the line, but one is the sum of others (two levels): no one-level set to draw.
            text: Math.abs(total - target) <= residualTolerance(target)
                ? `${line.label}: the rows the statement prints under it (${listed}) cannot be told apart from two levels of one breakdown (one row equals the sum of others); not drawn.`
                : `${line.label}: the rows the statement prints under it (${listed}) add up to ${money(total)}, not ${money(target)}; not drawn.`,
        });
    }

    if (elsewhere.length > 0) notes.push({ kind: "member", text: `The rows the statement prints under ${named(elsewhere)} are not drawn: only a line nothing flows into takes its breakdown.` });

    if (nodes.length === 0 && notes.length === 0) return graph;

    return { links: [...graph.links, ...links], nodes: [...graph.nodes, ...nodes], notes: [...graph.notes, ...notes] };
}
