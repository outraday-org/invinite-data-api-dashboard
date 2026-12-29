/**
 * The readiness / error states of the SEC views, classified once (`/v1/filings*`, `/v1/filers*`, holdings, insider
 * trades, IPOs, document versions, filing search). A 200 carries `meta.coverage.state` (`pending` with `data: []`,
 * `partial`, `complete`) — `v2CoverageState` —, and the refusals are problems: 403 `excluded`, 404 `not_covered`,
 * 503 `unavailable` (`V2_PROBLEM_STATUS`), 400 refusals and 409 / 413; the REST plan gate is 403 `plan_required`.
 * None of these is an empty result: "no results" is only a complete answer (and, for search, complete coverage).
 */
import type { SecReadinessStatus, SecSearchCoverage, V2MetaCoverage, V2MetaPeriod, V2MetaPeriodPair, V2PeriodAvailability } from "@/lib/api/types";

import { ApiRequestError, isTierError } from "@/lib/api/errors";
import { isContractPinMismatch } from "@/lib/api/request-middleware";
import { formatDay } from "@/lib/format";

export const SEC_READINESS_STATUSES = [
    "ready",
    "partial",
    "pending",
    "excluded",
    "unknown",
    "failed",
    "not_ready",
] as const satisfies ReadonlyArray<SecReadinessStatus>;

const STATE_STATUSES: ReadonlySet<string> = new Set<string>(SEC_READINESS_STATUSES);

function isReadinessStatus(value: string): value is SecReadinessStatus {
    return STATE_STATUSES.has(value);
}

export type SecState
    = | { kind: "bad_request"; message: string }
        | { kind: "error"; error: unknown }
        | { kind: "manager_not_covered"; message: string }
        | { kind: "readiness"; message: null | string; reason: null | string; status: SecReadinessStatus }
        | { kind: "reload_required"; message: string }
        | { kind: "restart_required"; message: string }
        | { kind: "tier" }
        | { kind: "too_large"; message: string };

/**
 * The v2 problem codes of the SEC family as readiness states: 403 `excluded` keeps its name, 404 `not_covered` = not
 * known to the store, 503 `unavailable` = an outage or a provider switched off (the problem's `detail` says which).
 */
export const V2_PROBLEM_STATUS: Readonly<Partial<Record<string, SecReadinessStatus>>> = {
    excluded: "excluded",
    not_covered: "unknown",
    unavailable: "not_ready",
};

/** The state of a failed SEC request (an `ApiRequestError` revived by the hooks). */
export function secErrorState(error: unknown, scope?: "manager-quarter"): SecState {
    if (isTierError(error)) return { kind: "tier" };

    if (!(error instanceof ApiRequestError)) return { error, kind: "error" };

    // On manager-quarter reads a legacy 404 can describe unavailable data for a known manager.
    // The problem detail is the authoritative explanation in either case.
    if (scope === "manager-quarter" && error.status === 404 && error.code === "not_covered" && !error.body.readiness) {
        return { kind: "manager_not_covered", message: error.message };
    }

    const status = error.body.readiness?.status ?? V2_PROBLEM_STATUS[error.code] ?? error.code;

    if (isReadinessStatus(status)) {
        return { kind: "readiness", message: error.message, reason: error.reason ?? error.body.readiness?.reason ?? null, status };
    }

    // The dashboard's own contract-pin guard (a tab opened before a release): reload, never "run it again".
    if (isContractPinMismatch(error)) return { kind: "reload_required", message: error.message };

    if (error.code === "restart_required" || error.status === 409) return { kind: "restart_required", message: error.message };

    if (error.code === "too_large" || error.status === 413) return { kind: "too_large", message: error.message };

    if (error.status === 400) return { kind: "bad_request", message: error.message };

    return { error, kind: "error" };
}

/**
 * The state of a v2 200 by its `meta.coverage`: `pending` (the store is still filling this scope; `data` is empty) and
 * `partial` (the answer may be incomplete) are states, `complete` / no coverage = render the rows as they are (null).
 */
export function v2CoverageState(coverage: null | Pick<V2MetaCoverage, "state" | "through"> | undefined): null | SecState {
    if (!coverage || coverage.state === "complete") return null;

    const through = coverage.through ? `Complete through ${formatDay(coverage.through)}` : null;

    return { kind: "readiness", message: through, reason: null, status: coverage.state };
}

/** A real, whole calendar day; never normalize an impossible date into the following month. */
function filingDay(value: null | string | undefined): null | string {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

    const date = new Date(`${value}T00:00:00Z`);

    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

/** A maximum success date is useful even when coverage is complete, but never a complete-through boundary. */
export function latestProcessedFilingText(value: null | string | undefined): null | string {
    const date = filingDay(value);

    return date ? `Latest processed filing: ${formatDay(date)}` : null;
}

/**
 * Combine pages of ONE query/scope. Pagination completion cannot undo an earlier incomplete page. Preserve the
 * selected incomplete page's reason and boundary; the optional maximum filing date is independent of state.
 */
export function combinedCoverage(pages: ReadonlyArray<{ meta: { coverage?: null | V2MetaCoverage } }>): undefined | V2MetaCoverage {
    const rank = { complete: 0, partial: 1, pending: 2 };

    let selected: undefined | V2MetaCoverage;

    let latest: null | string = null;

    for (const page of pages) {
        const coverage = page.meta.coverage;

        if (!coverage) continue;

        if (!selected || rank[coverage.state] > rank[selected.state]) selected = coverage;

        const date = filingDay(coverage.latest_processed_filing_date);

        if (date && (!latest || date > latest)) latest = date;
    }

    return selected ? { ...selected, latest_processed_filing_date: latest ?? undefined } : undefined;
}

/** Research responses historically mislabelled maximum success as through; never reinterpret that old field. */
export function researchCoverage(coverage: null | undefined | V2MetaCoverage): undefined | V2MetaCoverage {
    if (!coverage) return undefined;

    return { ...coverage, through: undefined };
}

export type ResearchCoverageView = "changes" | "holders" | "portfolio";

export const RESEARCH_PARTIAL_TEXT: Record<ResearchCoverageView, string> = {
    changes: "13F comparisons may be incomplete.",
    holders: "13F coverage is incomplete for this quarter. Some reported holders may be missing.",
    portfolio: "13F coverage is incomplete for this quarter. Some reported positions may be missing.",
};

export const RESEARCH_COMPARISON_TEXT = "Comparisons may be omitted when current or prior snapshots, or required amounts, are unavailable.";

/** A v2 list's "no rows" is genuine only when its coverage is complete (or not stated). */
export function isV2GenuineEmpty(coverage: null | Pick<V2MetaCoverage, "state"> | undefined) {
    return !coverage || coverage.state === "complete";
}

export const READINESS_TEXT: Record<SecReadinessStatus, { badge: string; title: string }> = {
    excluded: { badge: "Excluded", title: "Outside the SEC store's coverage" },
    failed: { badge: "Failed", title: "The SEC store could not process this" },
    // 503 `unavailable` is both "switched off" and "down, retry": the API's `detail` (shown below the title) says which.
    not_ready: { badge: "Unavailable", title: "Not available right now" },
    partial: { badge: "Partial", title: "Partly available — what is shown may be incomplete" },
    pending: { badge: "Pending", title: "Being prepared — asked again in 30 s" },
    ready: { badge: "Ready", title: "Ready" },
    unknown: { badge: "Unknown", title: "Not known to the SEC store" },
};

// Reasons with their own words; any other reason is shown as its code in plain words (`reasonText`).
const REASON_TEXT: Partial<Record<string, string>> = {
    documents_not_held: "The filer's documents are not held yet",
    image_not_public: "The image has no public copy yet",
    issuer_lifecycle_provider_not_registered: "Issuer lifecycle is not switched on yet",
    lifecycle_evidence_pending: "Some lifecycle evidence is still being processed",
    lifecycle_not_reduced: "The lifecycle evidence is not reduced yet",
    missing_price: "Valuation ratios are missing for periods with no eligible closing price",
    no_market_evidence: "No market evidence for this filer yet (needs review)",
    search_provider_not_registered: "SEC filing search is not switched on yet",
    sec_store_not_configured: "The SEC store is not connected to this API",
    sections_not_projected: "The section outline is not built yet",
    upstream_unavailable: "The SEC store is temporarily unavailable",
};

/** A reason code in words: a known reason's text, else the code with spaces ("held_gap" → "held gap"). */
export function reasonText(reason: null | string): null | string {
    if (!reason) return null;

    return REASON_TEXT[reason] ?? reason.replaceAll("_", " ").replaceAll(":", ": ");
}

const COVERAGE_REASON_TEXT: Partial<Record<string, string>> = {
    candidate_cap_reached: "Too many candidate passages — narrow the query",
    coverage_unavailable: "Search coverage could not be checked — results may be incomplete",
    documents_not_held: "Some of the filer's documents are not held yet — results may be incomplete",
    form_not_indexed: "Some forms are not in the search index (by policy)",
    held_gap: "The held filing history has gaps — results may be incomplete",
    held_not_verified: "The held filing history is not verified yet — results may be incomplete",
    lexical_backfill_pending: "Search index is still being built for this company — results may be incomplete",
    no_forms_indexed: "No form of this scope is in the search index yet",
    not_held: "Some documents are not held yet — results may be incomplete",
    not_projected: "Some documents are not indexed yet — results may be incomplete",
    not_published: "Some documents are not published yet — results may be incomplete",
    older_than_index_window: "Filings older than the index window are not searched",
    projection_failed: "Some passages could not be indexed — results may be incomplete",
    scan_budget_reached: "The search stopped at its scan budget — results may be incomplete",
    scope_excluded: "Part of the scope is outside the SEC store's coverage",
    scope_needs_review: "Part of the scope awaits review — results may be incomplete",
    scope_not_current: "The scope changed while searching — results may be incomplete",
    search_projection_empty: "Nothing of this scope is indexed yet",
    search_provider_not_registered: "SEC filing search is not switched on yet",
    search_timeout: "The search timed out — results may be incomplete",
    time_budget_reached: "The search ran out of time — older filings were not read",
};

/** One line per coverage reason (earnings and SEC vocabularies); an unknown reason gets the generic line. */
export function coverageReasonText(reason: string) {
    return COVERAGE_REASON_TEXT[reason] ?? "Results may be incomplete";
}

/** A search's "no results" is genuine only for a complete page coverage AND a complete index (`meta.index`). */
export function isSearchGenuineEmpty(
    coverage: null | Pick<V2MetaCoverage, "state"> | undefined,
    index: null | Pick<SecSearchCoverage, "completeness"> | undefined,
) {
    return isV2GenuineEmpty(coverage) && index?.completeness === "complete";
}

/**
 * A 13F range quarter (Data API 15.4 `meta.periods`, `period_end.gte` / `.lte`) as a notice: null when the quarter
 * is complete (its rows are what the store holds; `complete_empty` = the manager reported no position), else the
 * readiness state with words of its own. A quarter the store does not hold is named, never a silent gap in a history.
 */
export const PERIOD_AVAILABILITY_TEXT: Record<Exclude<V2PeriodAvailability, "complete" | "complete_empty">, { message: string; status: SecReadinessStatus; title: string }> = {
    excluded: { message: "This quarter is outside the SEC store's coverage.", status: "excluded", title: "excluded" },
    partial: { message: "Some filings of this quarter may be missing.", status: "partial", title: "partly available" },
    pending: { message: "The quarter's filings are still being processed; no rows come from it yet.", status: "pending", title: "still processing" },
    quarter_unavailable: {
        message: "The store holds no 13F data for this quarter; no rows come from it. A gap is no evidence of a sale or of an empty portfolio.",
        status: "not_ready",
        title: "unavailable",
    },
};

const isCompleteAvailability = (availability: V2PeriodAvailability) => availability === "complete" || availability === "complete_empty";

/** One range notice: the quarter (or pair) it names and its state; complete quarters have none. */
export type PeriodNotice = { key: string; state: SecState; title: string };

/** The notices of a holders / holdings range: one per quarter that is not complete, newest first. */
export function periodNotices(periods: null | ReadonlyArray<V2MetaPeriod> | undefined): Array<PeriodNotice> {
    return (periods ?? []).flatMap((period) => {
        if (isCompleteAvailability(period.availability)) return [];

        const text = PERIOD_AVAILABILITY_TEXT[period.availability];

        return [{
            key: period.period_end,
            state: { kind: "readiness", message: text.message, reason: null, status: text.status },
            title: `Quarter ending ${formatDay(period.period_end)}: ${text.title}`,
        }];
    });
}

/**
 * The notices of a change history: one per compared pair with a side that is not complete. A pair with an unavailable,
 * pending or excluded side is "comparison unavailable" (it yields no buys or sells); a pair with a partial side may
 * be incomplete.
 */
export function periodPairNotices(periods: null | ReadonlyArray<V2MetaPeriodPair> | undefined): Array<PeriodNotice> {
    return (periods ?? []).flatMap((pair) => {
        const sides: Array<[string, V2PeriodAvailability]> = [[pair.period_end, pair.availability], [pair.prior_period_end, pair.prior_availability]];

        const open = sides.filter(([, availability]) => !isCompleteAvailability(availability));

        if (open.length === 0) return [];

        const missing = open.some(([, availability]) => availability !== "partial");

        const detail = open
            .map(([quarter, availability]) => `${formatDay(quarter)} ${PERIOD_AVAILABILITY_TEXT[availability as keyof typeof PERIOD_AVAILABILITY_TEXT].title}`)
            .join("; ");

        return [{
            key: `${pair.period_end}/${pair.prior_period_end}`,
            state: {
                kind: "readiness",
                message: missing
                    ? `${detail}. Without both quarters no change can be proven: this pair lists no buys or sells.`
                    : `${detail}. Changes of this pair may be incomplete.`,
                reason: null,
                status: missing ? "not_ready" : "partial",
            },
            title: `${formatDay(pair.period_end)} vs ${formatDay(pair.prior_period_end)}: ${missing ? "comparison unavailable" : "comparison may be incomplete"}`,
        }];
    });
}

const AVAILABILITIES: ReadonlySet<string> = new Set(["complete", "complete_empty", "excluded", "partial", "pending", "quarter_unavailable"]);

const isAvailability = (value: unknown): value is V2PeriodAvailability => typeof value === "string" && AVAILABILITIES.has(value);

const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * A list page's `meta.periods` (a 13F range answer, Data API 15.4) read without a cast: quarters (holders, holdings) or
 * compared pairs (changes); null without a range. An entry of an unknown shape is left out, an unknown availability
 * reads `partial` (never claims completeness).
 */
export function rangePeriodsOf(meta: unknown): null | { pairs: Array<V2MetaPeriodPair>; periods?: undefined } | { pairs?: undefined; periods: Array<V2MetaPeriod> } {
    const raw = typeof meta === "object" && meta !== null ? (meta as { periods?: unknown }).periods : undefined;

    if (!Array.isArray(raw)) return null;

    const entries = raw.filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null && isDay((entry as { period_end?: unknown }).period_end));

    const availability = (value: unknown): V2PeriodAvailability => (isAvailability(value) ? value : "partial");

    if (entries.some(entry => isDay(entry.prior_period_end))) {
        return {
            pairs: entries.filter(entry => isDay(entry.prior_period_end)).map(entry => ({
                availability: availability(entry.availability),
                period_end: entry.period_end as string,
                prior_availability: availability(entry.prior_availability),
                prior_period_end: entry.prior_period_end as string,
            })),
        };
    }

    return { periods: entries.map(entry => ({ availability: availability(entry.availability), period_end: entry.period_end as string })) };
}
