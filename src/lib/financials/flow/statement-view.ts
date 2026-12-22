import type { StatementType } from "@/lib/api/types";

import type { FlowBasis, FlowFact, FlowGraph, FlowMemberRow, FlowSpec } from "./types";

import { buildFlowGraph } from "./build-flow-graph";
import { hasCalculation } from "./from-api";
import { selectedStatementMembers, withStatementMembers } from "./members";
import { isPerShare, monetaryFlowFacts } from "./per-share";
import { monetaryRootFacts } from "./root-eligibility";
import { flowSpecFor } from "./statement-specs";

export const CALCULATED_FLOW_NOTE = "This statement contains calculated values: its parts need not add up to its total. Part links are hidden; choose reported values to view a reported breakdown.";

export const ESTIMATED_FLOW_NOTE = "This statement contains estimated values: its parts need not add up to its total. Part links are hidden; choose reported values to view a reported breakdown.";

export const UNKNOWN_FLOW_NOTE = "Value quality is unavailable for this version; its parts are not drawn.";

export type FlowTotalsOnlyReason = "calculated" | "estimated" | "unknown";

export const FLOW_TOTALS_ONLY_NOTES: Record<FlowTotalsOnlyReason, string> = {
    calculated: CALCULATED_FLOW_NOTE,
    estimated: ESTIMATED_FLOW_NOTE,
    unknown: UNKNOWN_FLOW_NOTE,
};

export type StatementFlowView
    = | { graph: FlowGraph; kind: "graph" }
        | { kind: "no-calculation" | "no-monetary" }
        | { kind: "totals-only"; reason: FlowTotalsOnlyReason; totals: Array<FlowFact> };

/**
 * Precedence for non-reported participating facts/members: estimated > calculated > unknown (null/omitted).
 * Returns undefined only when every participating fact and selected member is positively "reported".
 */
export function flowTotalsOnlyReason(participating: ReadonlyArray<Pick<FlowFact, "quality">>): FlowTotalsOnlyReason | undefined {
    if (participating.some(fact => fact.quality === "estimated")) return "estimated";

    if (participating.some(fact => fact.quality === "calculated")) return "calculated";

    if (participating.some(fact => fact.quality !== "reported")) return "unknown";

    return undefined;
}

/** Renderer-selected valued facts only: pruned zero/scaled/depth/duplicate descendants are NOT participants. */
function participatingFacts(facts: ReadonlyMap<string, FlowFact>, spec: FlowSpec, graph: FlowGraph): Array<FlowFact> {
    const keys = new Set([
        ...graph.nodes.flatMap(node => node.key && !node.member && facts.has(node.key) ? [node.key] : []),
        ...realRootTotals(facts, spec).map(fact => fact.key),
    ]);

    return [...keys].flatMap(key => facts.get(key) ?? []);
}

/** A synthetic balance-sheet right root is not a stated total: show its actual real components, never their sum. */
function realRootTotals(facts: ReadonlyMap<string, FlowFact>, spec: FlowSpec): Array<FlowFact> {
    const keys = [spec.root, spec.right].flatMap((key) => {
        if (!key) return [];

        if (facts.has(key)) return [key];

        return spec.extraFacts?.find(fact => fact.key === key)?.calculation?.map(term => term.key) ?? [];
    });

    return [...new Set(keys)].flatMap(key => facts.get(key) ?? []);
}

/**
 * Statement-level gate BEFORE either enrichment or optional requests. Provenance is fact-level, never inferred
 * from annual/Q1/YTD labels. Standardized catalog calculations are expected; their per-share exclusions are not optional.
 */
export function statementFlowView(
    input: ReadonlyMap<string, FlowFact>,
    members: ReadonlyArray<FlowMemberRow>,
    basis: FlowBasis,
    statement: StatementType,
    currency: string,
): StatementFlowView {
    const facts = monetaryFlowFacts(input);

    if (monetaryRootFacts(facts).size === 0) return { kind: "no-monetary" };

    if (!hasCalculation(facts)) return { kind: "no-calculation" };

    const monetaryMembers = members.filter(row => !isPerShare(row.concept, row.unit));

    const spec = flowSpecFor(basis, statement, facts);

    const graph = buildFlowGraph(facts, spec, currency);

    if (basis === "as-reported") {
        const participating = [...participatingFacts(facts, spec, graph), ...selectedStatementMembers(graph, monetaryMembers)];

        const reason = flowTotalsOnlyReason(participating);

        if (reason) return { kind: "totals-only", reason, totals: realRootTotals(facts, spec) };
    }

    return { graph: withStatementMembers(graph, monetaryMembers, currency), kind: "graph" };
}
