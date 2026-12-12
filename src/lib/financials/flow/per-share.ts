import type { FlowFact } from "./types";

/**
 * Monetary-flow exclusion, matching backend shared/per_share_concepts.py (task 8).
 * As-reported detailed facts deliberately have no unit: concept detection cannot identify an opaque custom
 * concept whose only per-share evidence is an unserved unit. Period currency is NOT a line-item unit.
 */
const PER_SHARE_CONCEPT = /Per(?:Basic|Diluted|BasicAndDiluted)?Share(?:Basic|Diluted|BasicAndDiluted|Declared|CashPaid|Paid)?$/u;

// Catalog aliases of usdPerShare metrics (all primary/alternate US-GAAP/IFRS tags, 2026-12-12).
const PER_SHARE_ALIASES = new Set(["EarningsPerShareBasic", "EarningsPerShareBasicAndDiluted", "EarningsPerShareDiluted"]);

const PER_SHARE_METRICS = new Set([
    "bs_net_debt_per_share",
    "bs_tangible_book_value_per_share",
    "bs_total_debt_per_share",
    "cfs_dividend_per_share",
    "cfs_free_cash_flow_per_share",
    "is_basic_eps",
    "is_diluted_eps",
    "is_total_revenue_per_share",
]);

export function isPerShareUnit(unit: string | undefined): boolean {
    if (!unit) return false;

    const normalized = unit.trim().toLowerCase().replaceAll("iso4217", "").replaceAll("/", "per").replace(/[\s_\-:]/gu, "");

    return /^(?:[a-z]{3})?pershares?$/u.test(normalized);
}

export function isPerShare(key: string, unit?: string): boolean {
    const tag = key.trim();

    const local = tag.split(":").at(-1)?.split("_").at(-1) ?? tag;

    return isPerShareUnit(unit) || PER_SHARE_METRICS.has(tag) || PER_SHARE_ALIASES.has(tag)
        || local.startsWith("EarningsPerShare") || PER_SHARE_CONCEPT.test(local);
}

/** Shared boundary for root selection, closure and low-level graph construction. Keeps original calculations. */
export function monetaryFlowFacts(input: ReadonlyMap<string, FlowFact>): Map<string, FlowFact> {
    return new Map([...input].filter(([key, fact]) => !isPerShare(key, fact.unit)));
}
