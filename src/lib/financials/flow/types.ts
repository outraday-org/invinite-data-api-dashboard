/**
 * The Flow (Sankey) view's pure model (backend `tasks/statement-sankey/` task 4): a statement's facts with their
 * `calculation` (Data API 18.6) → nodes and links that `d3-sankey` lays out. No React here.
 */

/** One term of a fact's calculation: the child's key (an as-reported concept or a standardized metric id) and its weight. */
export type FlowTerm = { key: string; weight: number };

/** One statement line of one period: key = concept (as reported) or metric id (standardized), value in the served sign. */
export type FlowFact = {
    calculation?: ReadonlyArray<FlowTerm>;
    key: string;
    label: string;
    value: number;
};

/**
 * A node's role, which picks its colour:
 * - `source`: flows into the total it belongs to (a part of an `in` expansion, not itemized further)
 * - `total`: a line drawn with its own parts
 * - `outflow`: a part a total splits into (an `out` expansion), not itemized further
 * - `loss`: a negative result drawn as a source of the deductions it could not cover (net loss, decrease in cash)
 * - `residual`: "Other (not itemized)", the difference between a total and its drawn parts, in either sign
 * - `gross`: a synthetic total of several parts ("…, before deductions", "Deductions from …")
 * - `segment`: a `/v1/segments` member flowing into the line it sums to
 */
export type FlowNodeKind = "gross" | "loss" | "outflow" | "residual" | "segment" | "source" | "total";

export type FlowNode = {
    id: string;
    /** The fact key behind the node (none for a synthetic node). */
    key?: string;
    kind: FlowNodeKind;
    label: string;
    /** The node it was drawn under: the tooltip's "share of" (none for a root). */
    parent?: string;
    /** The fact's value as served (signed); a synthetic node's value is its drawn magnitude. */
    value: number;
};

/** One flow; `value` is a magnitude (> 0). */
export type FlowLink = { source: string; target: string; value: number };

export type FlowNoteKind = "bridge" | "depth" | "duplicate" | "mismatch" | "not-drawn" | "residual" | "segment" | "weighted" | "zero";

/** A footnote under the diagram: what was not drawn, and why. */
export type FlowNote = { kind: FlowNoteKind; nodeId?: string; text: string };

export type FlowGraph = { links: Array<FlowLink>; nodes: Array<FlowNode>; notes: Array<FlowNote> };

/** How a node is drawn: `in` = its parts flow INTO it (assets, revenue, profit lines); `out` = it splits INTO its parts. */
export type FlowMode = "in" | "out";

/**
 * A calculation that replaces one node's API `calculation` (standardized only: the catalog has no relation from
 * operating income to EBT, none from CFO / CFI / CFF to the net change in cash, none for liabilities + equity).
 * `approximate` = no reporting identity: its residual reads "Not a reporting identity; the difference is shown as Other".
 */
export type FlowBridge = { approximate: boolean; note?: string; terms: ReadonlyArray<FlowTerm> };

/** The roots and bridges of one basis × statement, resolved against the period's facts (`statement-specs.ts`). */
export type FlowSpec = {
    bridges: Readonly<Partial<Record<string, FlowBridge>>>;
    /** A synthetic fact the spec needs (a right root built from its parts when the filer states none). */
    extraFacts?: ReadonlyArray<FlowFact>;
    /** A second root (the balance sheet's liabilities + equity), drawn `out` with a center link from the left root. */
    right?: string;
    /** The left (or only) root, drawn `in`. */
    root: null | string;
};

/** `?flowBasis=` and the basis segments of the Financials route. */
export type FlowBasis = "as-reported" | "standardized";
