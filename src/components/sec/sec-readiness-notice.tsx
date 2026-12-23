import type { OperationId } from "@/lib/api/operations.gen";
import type { SecReadinessStatus, V2MetaCoverage, V2MetaPeriod, V2MetaPeriodPair } from "@/lib/api/types";
import type { ResearchCoverageView, SecState } from "@/lib/sec/readiness";

import { Button } from "@/components/ui/button";
import { tierLabel } from "@/components/ui/credit-hint";
import { ErrorState } from "@/components/ui/error-state";
import { Notice } from "@/components/ui/notice";
import {
    periodNotices,
    periodPairNotices,
    READINESS_TEXT,
    reasonText,
    RESEARCH_COMPARISON_TEXT,
    RESEARCH_PARTIAL_TEXT,
    secErrorState,
    v2CoverageState,
} from "@/lib/sec/readiness";

/** Per-view words for a state (e.g. search's 503 not_ready = "SEC filing search is not switched on yet"). */
export type SecStateTitles = Partial<Record<SecReadinessStatus, string>>;

function SecStateNotice({ operationId, state, tierTitle, title, titles }: { operationId?: OperationId; state: SecState; tierTitle?: string; title: string; titles?: SecStateTitles }) {
    switch (state.kind) {
        case "bad_request":
            return <Notice badge="Invalid request" title={state.message} />;
        case "error":
            return <ErrorState error={state.error} title={title} />;
        case "manager_not_covered":
            return <Notice badge="Not covered" title="13F data unavailable">{state.message}</Notice>;
        case "readiness": {
            const text = READINESS_TEXT[state.status];

            const heading = titles?.[state.status] ?? text.title;

            const detail = reasonText(state.reason) ?? state.message;

            // The detail line only when it adds something to the title.
            // A partial / pending answer shows rows that may be incomplete: the warn accent.
            const tone = state.status === "partial" || state.status === "pending" ? "warn" : "neutral";

            return <Notice badge={text.badge} title={heading} tone={tone}>{detail && detail !== heading ? detail : undefined}</Notice>;
        }
        case "reload_required":
            return (
                <Notice
                    action={<Button onClick={() => window.location.reload()} size="sm" variant="outline">Reload page</Button>}
                    badge="Reload"
                    title="This tab is running an older dashboard version"
                >
                    {state.message}
                </Notice>
            );
        case "restart_required":
            return <Notice badge="Start over" title="The results changed since the first page — run it again" />;
        case "tier":
            // The request's own `x-tier` when the caller names its operation (holder changes are PRO), else the store's STANDARD.
            return <Notice badge={(operationId && tierLabel(operationId)) || "STANDARD"} title={tierTitle ?? "Your plan does not include the SEC document store"} />;
        case "too_large":
            return <Notice badge="Too large" title={state.message} />;
    }
}

/**
 * The honest state of an SEC request — never an empty result: a failed request (`error`: 403 `excluded` / 404
 * `not_covered` / 503 `unavailable`, 400 / 409 / 413, the plan gate) or a 200's `coverage` (`meta.coverage`: pending /
 * partial). Renders nothing for a complete answer.
 */
export function SecReadinessNotice({
    coverage,
    error,
    operationId,
    researchView,
    tierTitle,
    title = "Failed to load from the SEC store",
    titles,
}: {
    coverage?: null | Pick<V2MetaCoverage, "state" | "through">;
    error?: unknown;
    /** The operation asked: its `x-tier` is the plan badge of a plan refusal. */
    operationId?: OperationId;
    /** Research has quarter/comparison limits, with no promise of automatic completion or polling. */
    researchView?: ResearchCoverageView;
    tierTitle?: string;
    title?: string;
    titles?: SecStateTitles;
}) {
    const managerQuarter = operationId === "listFilerHoldings" || operationId === "listFilerHoldingChanges";

    const reportedState = error ? secErrorState(error, managerQuarter ? "manager-quarter" : undefined) : v2CoverageState(coverage);

    if (!reportedState) return null;

    const state = !error && researchView && reportedState.kind === "readiness"
        ? { ...reportedState, message: researchView === "changes" ? RESEARCH_COMPARISON_TEXT : null }
        : reportedState;

    const stateTitles = researchView
        ? {
                partial: RESEARCH_PARTIAL_TEXT[researchView],
                pending: researchView === "portfolio" ? "The portfolio is not yet available for this quarter." : "13F coverage is not ready for this quarter.",
                ...titles,
            }
        : titles;

    return <SecStateNotice operationId={operationId} state={state} tierTitle={tierTitle} title={title} titles={stateTitles} />;
}

/**
 * The quarters of a 13F range (Data API 15.4 `meta.periods`) that are not complete: one notice per quarter (holders,
 * holdings) or per compared pair (changes, "comparison unavailable" when a side is missing), each in the state's own
 * notice — never a blank gap in the history. Renders nothing without a range or when every quarter is complete.
 */
export function QuarterRangeNotices({ pairs, periods }: { pairs?: null | ReadonlyArray<V2MetaPeriodPair>; periods?: null | ReadonlyArray<V2MetaPeriod> }) {
    const notices = pairs ? periodPairNotices(pairs) : periodNotices(periods);

    if (notices.length === 0) return null;

    return (
        <div className="flex flex-col gap-2" data-testid="quarter-range-notices">
            {notices.map(notice => (
                <SecStateNotice key={notice.key} state={notice.state} title={notice.title} titles={{ [notice.state.kind === "readiness" ? notice.state.status : "ready"]: notice.title }} />
            ))}
        </div>
    );
}
