import type { StatementType } from "@/lib/api/types";

import type { FlowBasis, FlowFact, FlowGraph, FlowMemberRow, FlowSpec } from "./types";

import { buildFlowGraph } from "./build-flow-graph";
import { hasCalculation } from "./from-api";
import { selectedStatementMembers, withStatementMembers } from "./members";
import { isPerShare, monetaryFlowFacts } from "./per-share";
import { monetaryRootFacts } from "./root-eligibility";
import { flowSpecFor } from "./statement-specs";

export const DERIVED_FLOW_NOTE = "This statement contains derived values: its parts need not add up to its total. Part links are hidden; choose reported values to view a reported breakdown.";

export const UNKNOWN_FLOW_NOTE = "Derivation status is unavailable for this version; its parts are not drawn";

export type StatementFlowView
    = | { graph: FlowGraph; kind: "graph" }
        | { kind: "no-calculation" | "no-monetary" }
        | { kind: "totals-only"; reason: "derived" | "unknown"; totals: Array<FlowFact> };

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

        const reason = participating.some(fact => fact.derived === true)
            ? "derived"
            : participating.some(fact => fact.derived !== false) ? "unknown" : undefined;

        if (reason) return { kind: "totals-only", reason, totals: realRootTotals(facts, spec) };
    }

    return { graph: withStatementMembers(graph, monetaryMembers, currency), kind: "graph" };
}
