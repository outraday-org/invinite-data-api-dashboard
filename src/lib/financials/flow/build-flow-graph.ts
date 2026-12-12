import { formatMoneyCompact } from "@/lib/format";

/**
 * `buildFlowGraph(facts, spec)`: one statement period's facts + their `calculation` → the nodes and links of a Sankey
 * diagram (backend `tasks/statement-sankey/` task 4). Pure; the layout is `d3-sankey`'s (`flow-diagram.tsx`).
 *
 * The algorithm:
 *
 * 1. **Expansion modes.** A node is expanded either `in` (its calculation parts flow INTO it: assets, revenue, profit
 *    lines) or `out` (it splits INTO its parts: liabilities & equity, expenses, cost lines). A spec's bridge replaces
 *    one node's API `calculation`.
 * 2. **Frames.** Every node is drawn by a magnitude, its *frame value* `f = frame × value` (frame ±1). A part's
 *    contribution is `k = frame × weight × value(part)`; `k > 0` = a same-direction part, `k < 0` = an opposite
 *    (offset) part. Each placed part gets the frame that makes its own frame value positive (a same-direction part
 *    `frame × sign(weight)`, an offset part the opposite), so below the roots every frame value is positive. Only a
 *    root can be negative: an `out` root is then drawn by its magnitude (frame −1); an `in` root uses the loss rule
 *    (step 4).
 * 3. **Residual first.** After the parts with a value are collected, `rest = f − Σ k`. When
 *    `|rest| > max(0.005 × |value|, 1)`, a residual part "Other (not itemized)" (kind `residual`, muted) is added with
 *    `k = rest` BEFORE the shape is chosen: a positive rest is one more inflow, a negative rest one more offset, so
 *    every drawn node balances in either sign (PNC's standardized total assets: 627.8 B vs current + noncurrent
 *    46.5 B). A note records it. Calculation children with no value this period are skipped and end in the residual;
 *    a zero-valued part draws nothing (one aggregated note). A node none of whose parts has a value stays a leaf.
 * 4. **`in` expansion of N** (`P` = same-direction parts, `Q` = offsets):
 *    - no offsets: every part → N (`k`).
 *    - with offsets, `f ≥ 0`: the hub (the ONE same-direction part, else a synthetic `gross:N` "N, before deductions"
 *      fed by all of them) → N (`f`) and hub → each offset (`|k|`). Revenue → Gross profit + Cost of revenue, PreTax →
 *      Net income + Tax, PPE gross → PPE net + accumulated depreciation.
 *    - `f < 0` (a loss, a decrease in cash; only a root): N becomes the `loss` node (red) and flows, beside the hub
 *      (`Σ P`), into the offsets (one offset directly, several through a synthetic `deductions:N`).
 *    Same-direction parts are expanded `in`, offsets `out`.
 * 5. **`out` expansion of N** mirrors it: no offsets: N → every part. With offsets: N and the offsets flow into the
 *    hub (the ONE same-direction part, else `gross:N`), which splits into the same-direction parts (treasury stock
 *    under equity, a negative AOCI). Same-direction parts are expanded `out`, offsets `in`.
 * 6. **Guards.** A part whose weight is not ±1 is drawn with `|weight × value|` and not itemized further (a note).
 *    Each key is placed once: all parts of a node are placed before any of them is expanded (siblings
 *    claim themselves first), and a later occurrence becomes a note and part of that total's residual. That also
 *    stops a cycle. Depth is capped at 8 (a note). A link value ≤ 0 is never drawn.
 * 7. **Losses below a root** (`spec.lossSubtotals`: income statement, balance sheet): an expanded line whose served
 *    value is negative is coloured `loss` (an operating loss under pretax income, a deficit under equity); its flows are
 *    drawn as before. Never on the cash flow, where a negative investing / financing total is a direction.
 * 8. **Roots.** The spec's root is drawn `in`; a balance sheet's right root (liabilities + equity) is drawn `out`
 *    with a center link root → right root (`|value(root)|`). Facts with a value that no path reaches are listed in a
 *    "not drawn" note. A rendering without any `calculation` (stored before Data API 18.6) draws nothing.
 */
import type { FlowBridge, FlowFact, FlowGraph, FlowLink, FlowMode, FlowNode, FlowNodeKind, FlowNote, FlowSpec, FlowTerm } from "./types";

import { hasCalculation } from "./from-api";
import { isPerShare, monetaryFlowFacts } from "./per-share";

/** The "not drawn" note names at most this many lines (a standardized statement has many derived metrics). */
export const MAX_NOT_DRAWN_NAMES = 8;

/** Below the roots, the deepest expansion. */
export const MAX_FLOW_DEPTH = 8;

export const RESIDUAL_LABEL = "Other (not itemized)";

/** The suffix of a synthetic hub's label ("Equity, before deductions"); a cut label keeps it (`layout.fitLabel`). */
export const BEFORE_DEDUCTIONS = ", before deductions";

export const NO_CALCULATION_TEXT = "No calculation relationships are stored for this version of the statement: older point-in-time versions carry none, and a filing whose filer states none has none. Try the latest filings, another period or the Standardized basis.";

/** The difference a total may have from its parts before a residual node is drawn: 0.5 % of it, at least 1. */
export function residualTolerance(value: number): number {
    return Math.max(0.005 * Math.abs(value), 1);
}

type Frame = -1 | 1;

/**
 * One collected part of a node's expansion (a fact, or the residual). `scaled` = its weight is not ±1: it is drawn with
 * `|weight × value|`, so it is not itemized further (its own parts sum to its value, not to the drawn amount).
 */
type Part = { frame: Frame; id: string; k: number; residual: boolean; scaled: boolean };

const sum = (parts: ReadonlyArray<Part>) => parts.reduce((total, part) => total + Math.abs(part.k), 0);

class FlowBuilder {
    readonly links: Array<FlowLink> = [];

    readonly nodes = new Map<string, FlowNode>();

    readonly notes: Array<FlowNote> = [];

    /** Parts drawn as nothing because their value (or weight) is zero, by key. */
    private readonly zero = new Map<string, string>();

    constructor(
        private readonly facts: ReadonlyMap<string, FlowFact>,
        private readonly bridges: Readonly<Partial<Record<string, FlowBridge>>>,
        private readonly currency: string,
        private readonly lossSubtotals = false,
    ) {}

    finish(): FlowGraph {
        if (this.zero.size > 0) this.notes.push({ kind: "zero", text: `Zero this period, not drawn: ${[...new Set(this.zero.values())].join(", ")}.` });

        const notDrawn = [...this.facts.values()].filter(fact => !this.nodes.has(fact.key) && fact.value !== 0 && !this.zero.has(fact.key));

        if (notDrawn.length > 0) {
            const named = notDrawn.slice(0, MAX_NOT_DRAWN_NAMES).map(fact => fact.label).join(", ");

            const more = notDrawn.length > MAX_NOT_DRAWN_NAMES ? ` and ${notDrawn.length - MAX_NOT_DRAWN_NAMES} more` : "";

            this.notes.push({ kind: "not-drawn", text: `Not part of the drawn calculation: ${named}${more}.` });
        }

        const linked = new Set(this.links.flatMap(link => [link.source, link.target]));

        return { links: this.links, nodes: [...this.nodes.values()].filter(node => linked.has(node.id)), notes: this.notes };
    }

    link(source: string, target: string, value: number) {
        if (value > 0 && Number.isFinite(value)) this.links.push({ source, target, value });
    }

    money(value: number) {
        return formatMoneyCompact(Math.abs(value), this.currency);
    }

    place(key: string, kind: FlowNodeKind, parent?: string): FlowNode {
        const fact = this.facts.get(key);

        const node: FlowNode = { id: key, key, kind, label: fact?.label ?? key, parent, value: fact?.value ?? 0 };

        this.nodes.set(key, node);

        return node;
    }

    /** Draw one root and everything below it. */
    root(key: string, mode: FlowMode) {
        const fact = this.facts.get(key);

        if (!fact) return;

        const frame: Frame = mode === "out" && fact.value < 0 ? -1 : 1;

        this.expand(key, mode, frame, 0);
    }

    private drawIn(node: FlowNode, f: number, same: ReadonlyArray<Part>, offsets: ReadonlyArray<Part>) {
        if (offsets.length === 0) {
            for (const part of same) this.link(part.id, node.id, part.k);

            return;
        }

        if (f >= 0) {
            const hub = this.hub(node, same, `gross:${node.id}`, `${node.label}${BEFORE_DEDUCTIONS}`, true);

            this.link(hub, node.id, f);

            for (const part of offsets) this.link(hub, part.id, -part.k);

            return;
        }

        // A loss: N itself is the red source that, beside the hub, covers the deductions.
        node.kind = "loss";

        let target = offsets[0].id;

        if (offsets.length > 1) {
            target = `deductions:${node.id}`;

            this.nodes.set(target, { id: target, kind: "gross", label: `Deductions from ${node.label}`, parent: node.id, value: sum(offsets) });

            for (const part of offsets) this.link(target, part.id, -part.k);
        }

        if (same.length > 0) this.link(this.hub(node, same, `gross:${node.id}`, `${node.label}${BEFORE_DEDUCTIONS}`, true), target, sum(same));

        this.link(node.id, target, -f);
    }

    private drawOut(node: FlowNode, f: number, same: ReadonlyArray<Part>, offsets: ReadonlyArray<Part>) {
        if (offsets.length === 0) {
            for (const part of same) this.link(node.id, part.id, part.k);

            return;
        }

        if (same.length === 0) return;

        const hub = this.hub(node, same, `gross:${node.id}`, `${node.label}${BEFORE_DEDUCTIONS}`, false);

        this.link(node.id, hub, f);

        for (const part of offsets) this.link(part.id, hub, -part.k);
    }

    private expand(id: string, mode: FlowMode, frame: Frame, depth: number) {
        const node = this.nodes.get(id);

        const fact = this.facts.get(id);

        const terms = this.terms(id);

        if (!node || !fact || !terms || terms.length === 0) return;

        if (depth >= MAX_FLOW_DEPTH) {
            this.notes.push({ kind: "depth", nodeId: id, text: `${node.label}: not itemized further (more than ${MAX_FLOW_DEPTH} levels deep).` });

            return;
        }

        const f = frame * fact.value;

        const parts: Array<Part> = [];

        let missing = 0;

        for (const term of terms) {
            const child = this.facts.get(term.key);

            if (!child) {
                missing += 1;

                continue;
            }

            if (child.value === 0 || term.weight === 0) {
                this.zero.set(child.key, child.label);

                continue;
            }

            const placed = this.nodes.get(term.key);

            if (placed) {
                const under = placed.parent ? this.nodes.get(placed.parent)?.label : undefined;

                this.notes.push({ kind: "duplicate", nodeId: term.key, text: `${child.label} is also part of ${node.label}; drawn once${under ? `, under ${under}` : ""}.` });

                continue;
            }

            const k = frame * term.weight * child.value;

            const childFrame = (frame * Math.sign(term.weight)) as Frame;

            parts.push({ frame: k > 0 ? childFrame : (-childFrame as Frame), id: term.key, k, residual: false, scaled: Math.abs(term.weight) !== 1 });

            // Claimed now, so a sibling's subtree cannot take it.
            this.place(term.key, (mode === "in") === (k > 0) ? "source" : "outflow", id);
        }

        // No part with a value: the node is drawn as a leaf (a 100 % "Other" would itemize nothing).
        if (parts.length === 0) return;

        const rest = f - parts.reduce((total, part) => total + part.k, 0);

        if (Math.abs(rest) > residualTolerance(fact.value)) {
            const restId = `rest:${id}`;

            parts.push({ frame: 1, id: restId, k: rest, residual: true, scaled: false });

            this.nodes.set(restId, { id: restId, kind: "residual", label: RESIDUAL_LABEL, parent: id, value: frame * rest });

            const bridge = this.bridges[id];

            const missingText = missing > 0 ? ` (${missing} of its terms have no value this period)` : "";

            const text = bridge?.approximate
                ? `${node.label}: Not a reporting identity; the difference (${this.money(rest)}) is shown as Other.`
                : bridge?.note
                    ? `${node.label}: ${this.money(rest)} shown as Other — ${bridge.note}.`
                    : `${node.label}: ${this.money(rest)} is not itemized by its calculation${missingText}; shown as Other.`;

            this.notes.push({ kind: bridge?.approximate ? "bridge" : "residual", nodeId: restId, text });
        }

        // A negative expanded line below a root (an operating loss under pretax income) is a loss where the spec says so.
        if (node.kind !== "loss") node.kind = this.lossSubtotals && depth > 0 && fact.value < 0 ? "loss" : "total";

        const same = parts.filter(part => part.k > 0);

        const offsets = parts.filter(part => part.k < 0);

        if (mode === "in") this.drawIn(node, f, same, offsets);
        else this.drawOut(node, f, same, offsets);

        for (const part of parts) {
            if (part.residual) continue;

            if (part.scaled) {
                const label = this.nodes.get(part.id)?.label ?? part.id;

                this.notes.push({ kind: "weighted", nodeId: part.id, text: `${label} counts ${this.money(part.k)} toward ${node.label} (a weight other than ±1); not itemized further.` });

                continue;
            }

            const partMode: FlowMode = part.k > 0 ? mode : mode === "in" ? "out" : "in";

            this.expand(part.id, partMode, part.frame, depth + 1);
        }
    }

    /** The node of several parts' total ("…, before deductions"), or the one part itself (the hub). */
    private hub(node: FlowNode, parts: ReadonlyArray<Part>, id: string, label: string, into: boolean): string {
        if (parts.length === 1) return parts[0].id;

        this.nodes.set(id, { id, kind: "gross", label, parent: node.id, value: sum(parts) });

        for (const part of parts) {
            if (into) this.link(part.id, id, part.k);
            else this.link(id, part.id, part.k);
        }

        return id;
    }

    private terms(key: string): ReadonlyArray<FlowTerm> | undefined {
        return this.bridges[key]?.terms ?? this.facts.get(key)?.calculation;
    }
}

/** The Sankey graph of one statement period (see the file header for the rules). */
export function buildFlowGraph(input: ReadonlyMap<string, FlowFact>, spec: FlowSpec, currency = "USD"): FlowGraph {
    const facts = monetaryFlowFacts(input);

    if (!hasCalculation(facts)) return { links: [], nodes: [], notes: [{ kind: "not-drawn", text: NO_CALCULATION_TEXT }] };

    const all = new Map(facts);

    for (const fact of spec.extraFacts ?? []) {
        if (!isPerShare(fact.key, fact.unit)) all.set(fact.key, fact);
    }

    const builder = new FlowBuilder(all, spec.bridges, currency, spec.lossSubtotals);

    if (!spec.root || !all.has(spec.root)) return builder.finish();

    builder.place(spec.root, "total");

    const right = spec.right && spec.right !== spec.root && all.has(spec.right) ? spec.right : undefined;

    if (right) builder.place(right, "total");

    builder.root(spec.root, "in");

    if (right) {
        const left = all.get(spec.root)!;

        const target = all.get(right)!;

        builder.link(spec.root, right, Math.abs(left.value));

        if (Math.abs(Math.abs(left.value) - Math.abs(target.value)) > residualTolerance(left.value)) {
            builder.notes.push({ kind: "mismatch", nodeId: right, text: `${left.label} (${builder.money(left.value)}) and ${target.label} (${builder.money(target.value)}) differ.` });
        }

        builder.root(right, "out");
    }

    return builder.finish();
}

/** Σ in and Σ out per node (a node with both sides is balanced when they agree within the residual tolerance). */
export function nodeBalances(graph: FlowGraph): Map<string, { in: number; out: number }> {
    const balances = new Map(graph.nodes.map(node => [node.id, { in: 0, out: 0 }]));

    for (const link of graph.links) {
        balances.get(link.source)!.out += link.value;

        balances.get(link.target)!.in += link.value;
    }

    return balances;
}
