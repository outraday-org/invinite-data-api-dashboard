import type { FlowFact } from "./types";

import { isPerShare } from "./per-share";

/** Authoritative ids/tags of the four backend catalog metrics declared `shares` (2026-12-12). No name heuristic. */
const SHARE_COUNT_METRICS = new Set([
    "bs_common_stock_shares_issued",
    "bs_common_stock_shares_outstanding",
    "is_basic_weighted_average_shares_outstanding",
    "is_diluted_weighted_average_shares_outstanding",
]);

const SHARE_COUNT_CONCEPTS = new Set([
    "CommonStockSharesIssued",
    "CommonStockSharesOutstanding",
    "EntityCommonStockSharesOutstanding",
    "WeightedAverageNumberOfDilutedSharesOutstanding",
    "WeightedAverageNumberOfShareOutstandingBasicAndDiluted",
    "WeightedAverageNumberOfSharesOutstandingBasic",
]);

/** Authoritative share-count concept tags (US-GAAP / DEI). Namespace validation belongs to the caller. */
export function isShareCountConcept(concept: string): boolean {
    const trimmed = concept.trim();

    const local = trimmed.split(":").at(-1)?.split("_").at(-1) ?? trimmed;

    return SHARE_COUNT_CONCEPTS.has(local);
}

/** A count is NOT per-share, but it is also NOT an eligible currency root. Opaque unit ids imply nothing. */
export function isMonetaryRootFact(fact: FlowFact): boolean {
    return !isPerShare(fact.key, fact.unit)
        && !/^(?:xbrli[:_])?shares$/iu.test(fact.unit?.trim() ?? "")
        && !SHARE_COUNT_METRICS.has(fact.key)
        && !isShareCountConcept(fact.key);
}

/** Root resolution only. Keep original count facts/terms available to existing graph diagnostics and the adapter. */
export function monetaryRootFacts(facts: ReadonlyMap<string, FlowFact>): Map<string, FlowFact> {
    return new Map([...facts].filter(([, fact]) => isMonetaryRootFact(fact)));
}
