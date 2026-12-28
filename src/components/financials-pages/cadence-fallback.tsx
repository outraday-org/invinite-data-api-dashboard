import * as React from "react";

import type { FiscalPeriodType, StatementType, V2DisplaySign, V2FinancialsBasis, V2FinancialsView, V2StatementPeriod, V2StatementsResponse } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useV2FinancialsInfinite } from "@/lib/api/queries";
import { hasStatement } from "@/lib/financials/statements";
import { combinedCoverage, isV2GenuineEmpty } from "@/lib/sec/readiness";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

export type CadenceFallbackNoticeData
    = | { hasAnnual: boolean; hasYtd: boolean; kind: "auto-switched"; shown: "annual" | "ytd" }
        | { hasAnnual: boolean; hasYtd: boolean; kind: "explicit-empty" };

export type CadenceFallbackInput = {
    asOf?: string;
    basis: V2FinancialsBasis;
    company: string;
    displaySign?: V2DisplaySign;
    filing?: string;
    fiscalYearGte?: number;
    fiscalYearLte?: number;
    limit: number;
    reportedOnly?: boolean;
    /** Raw URL `?period=` parameter (`undefined` = implicit default Quarterly, `"quarterly"` = explicit Quarterly). */
    requestedPeriod: FiscalPeriodType | undefined;
    statement: StatementType;
    view: V2FinancialsView;
};

type ProbeState = "available" | "empty" | "idle" | "inconclusive" | "loading";

type QuerySnapshot = {
    data: null | undefined | { pages: ReadonlyArray<V2StatementsResponse> };
    error: unknown;
    hasNextPage?: boolean;
    isFetching?: boolean;
    isLoading?: boolean;
    isPlaceholderData?: boolean;
    isStale?: boolean;
    isSuccess?: boolean;
};

const PERIOD_LABELS: Record<"annual" | "ytd", string> = {
    annual: "Annual",
    ytd: "YTD",
};

function hasPagination(query: Pick<QuerySnapshot, "hasNextPage">, pages: ReadonlyArray<V2StatementsResponse>): boolean {
    return Boolean(query.hasNextPage) || pages.some(page => page.has_more || Boolean(page.next_cursor));
}

/** Classify a bounded alternative-period probe without treating errors, denials, pending, partial, stale or paginated replies as empty. */
export function classifyProbe(query: QuerySnapshot, enabled: boolean, statement: StatementType): ProbeState {
    if (!enabled) return "idle";

    if (query.isLoading || query.isFetching) return "loading";

    if (query.error || query.isPlaceholderData || query.isStale || query.isSuccess !== true) return "inconclusive";

    const pages = query.data?.pages ?? [];

    if (pages.length === 0) return "inconclusive";

    const coverage = combinedCoverage(pages);

    if (coverage?.state === "pending") return "inconclusive";

    const rows = pages.flatMap<V2StatementPeriod>(page => page.data);

    if (hasStatement(rows, statement)) return "available";

    if (!hasPagination(query, pages) && isV2GenuineEmpty(coverage)) return "empty";

    return "inconclusive";
}

/**
 * Shared availability fallback for As-Reported and Standardized statement tables (summary, detailed, presentation):
 * when an unfiltered Quarterly query is conclusively empty, runs at most one bounded cached first-page probe for
 * Annual and YTD, preferring Annual on implicit Quarterly and offering only verified alternatives on explicit Quarterly.
 */
export function useCadenceFallback(input: CadenceFallbackInput) {
    const apiKeyUpdatedAt = useApiKeyStore(state => state.apiKeyUpdatedAt);

    const requestedPeriod = input.requestedPeriod;

    const isImplicitQuarterly = requestedPeriod === undefined;

    const isExplicitQuarterly = requestedPeriod === "quarterly";

    const isQuarterlyRequested = isImplicitQuarterly || isExplicitQuarterly;

    const hasActiveFilters = Boolean(
        input.asOf
        || input.filing
        || input.fiscalYearGte !== undefined
        || input.fiscalYearLte !== undefined
        || input.reportedOnly,
    );

    const scopeKey = JSON.stringify([
        input.company,
        input.basis,
        input.view,
        input.statement,
        input.limit,
        requestedPeriod ?? "",
        input.asOf ?? "",
        input.filing ?? "",
        input.fiscalYearGte ?? "",
        input.fiscalYearLte ?? "",
        input.reportedOnly ?? false,
        input.basis === "as-reported" ? (input.displaySign ?? "as_filed") : "",
        apiKeyUpdatedAt,
    ]);

    const baseInput = {
        asOf: input.asOf,
        basis: input.basis,
        company: input.company,
        displaySign: input.basis === "as-reported" ? input.displaySign : undefined,
        filing: input.filing,
        fiscalYearGte: input.fiscalYearGte,
        fiscalYearLte: input.fiscalYearLte,
        limit: input.limit,
        reportedOnly: input.reportedOnly,
        statement: [input.statement] as Array<StatementType>,
        view: input.view,
    };

    // Keep the requested query separate from any automatically displayed alternative to prevent auto-switch loops.
    const primaryQuery = useV2FinancialsInfinite({
        ...baseInput,
        enabled: true,
        period: requestedPeriod ?? "quarterly",
    });

    const primaryPages = React.useMemo(() => primaryQuery.data?.pages ?? [], [primaryQuery.data]);

    const primaryRows = React.useMemo(() => primaryPages.flatMap<V2StatementPeriod>(page => page.data), [primaryPages]);

    const primaryCoverage = React.useMemo(() => combinedCoverage(primaryPages), [primaryPages]);

    const emptyQuarterly = isQuarterlyRequested
        && !hasActiveFilters
        && primaryQuery.isSuccess === true
        && !primaryQuery.isPlaceholderData
        && primaryPages.length > 0
        && !hasPagination(primaryQuery, primaryPages)
        && isV2GenuineEmpty(primaryCoverage)
        && !hasStatement(primaryRows, input.statement);

    const isConfirmedEmptyQuarterly = emptyQuarterly && !primaryQuery.isFetching && !primaryQuery.isStale;

    // A probe decides which period to open, not whether an already open table can stay
    // mounted. Its query also fetches older pages and may become stale during use.
    const [selection, setSelection] = React.useState<{
        dismissed: boolean;
        period: "annual" | "ytd" | null;
        scope: string;
    }>({ dismissed: false, period: null, scope: scopeKey });

    const sameScope = selection.scope === scopeKey;

    const retained = sameScope && emptyQuarterly ? selection.period : null;

    const annualProbe = useV2FinancialsInfinite({
        ...baseInput,
        enabled: isConfirmedEmptyQuarterly && retained === null,
        period: "annual",
        probeOnly: true,
    });

    const ytdProbe = useV2FinancialsInfinite({
        ...baseInput,
        enabled: isConfirmedEmptyQuarterly && retained !== "ytd",
        period: "ytd",
        probeOnly: true,
    });

    // Even after Quarterly expires, observe a completed refresh of the displayed period.
    const annualState = classifyProbe(annualProbe, isConfirmedEmptyQuarterly || retained === "annual", input.statement);

    const ytdState = classifyProbe(ytdProbe, isConfirmedEmptyQuarterly || retained === "ytd", input.statement);

    const hasAnnual = annualState === "available";

    const hasYtd = ytdState === "available";

    const proposedPeriod: "annual" | "ytd" | null = isImplicitQuarterly && isConfirmedEmptyQuarterly
        ? hasAnnual
            ? "annual"
            : annualState === "empty" && hasYtd
                ? "ytd"
                : null
        : null;

    const refreshedEmpty = (retained === "annual" && annualState === "empty") || (retained === "ytd" && ytdState === "empty");

    const autoPeriod = refreshedEmpty ? proposedPeriod : (retained ?? proposedPeriod);

    if (!sameScope || selection.period !== autoPeriod) {
        setSelection({ dismissed: false, period: autoPeriod, scope: scopeKey });
    }

    // Restore normal polling, retry, refetch and pagination on the automatically displayed period while reusing the cached first page.
    const autoSelectedQuery = useV2FinancialsInfinite({
        ...baseInput,
        enabled: autoPeriod !== null,
        period: autoPeriod ?? "annual",
    });

    const effectivePeriod: FiscalPeriodType = autoPeriod ?? (requestedPeriod ?? "quarterly");

    const activeQuery = autoPeriod !== null ? autoSelectedQuery : primaryQuery;

    const activePages = React.useMemo(() => activeQuery.data?.pages ?? [], [activeQuery.data]);

    const probesResolving = isImplicitQuarterly
        && isConfirmedEmptyQuarterly
        && autoPeriod === null
        && (annualState === "loading" || (annualState === "empty" && ytdState === "loading"));

    const notice: CadenceFallbackNoticeData | null = autoPeriod !== null
        ? { hasAnnual, hasYtd, kind: "auto-switched", shown: autoPeriod }
        : isExplicitQuarterly && isConfirmedEmptyQuarterly && (hasAnnual || hasYtd)
            ? { hasAnnual, hasYtd, kind: "explicit-empty" }
            : null;

    const dismissed = sameScope && selection.dismissed;

    const dismiss = () => setSelection({ ...selection, dismissed: true });

    return {
        dismiss,
        dismissed,
        effectivePeriod,
        error: activeQuery.error,
        fetchNextPage: activeQuery.fetchNextPage,
        hasNextPage: Boolean(activeQuery.hasNextPage),
        isFetchingNextPage: Boolean(activeQuery.isFetchingNextPage),
        isLoading: Boolean(activeQuery.isLoading) || probesResolving,
        notice,
        pages: probesResolving ? [] : activePages,
    };
}

/** Dismissible banner for an automatic fallback, or an inline empty notice with verified alternative buttons for explicit Quarterly. */
export function CadenceFallbackNotice({
    dismissed = false,
    notice,
    onDismiss,
    onSelectPeriod,
}: {
    dismissed?: boolean;
    notice: CadenceFallbackNoticeData;
    onDismiss?: () => void;
    onSelectPeriod: (period: "annual" | "ytd") => void;
}) {
    if (notice.kind === "auto-switched") {
        if (dismissed) return null;

        const alternative: "annual" | "ytd" | null = notice.shown === "annual"
            ? (notice.hasYtd ? "ytd" : null)
            : (notice.hasAnnual ? "annual" : null);

        return (
            <div data-testid="cadence-fallback-banner">
                <Notice
                    action={(
                        <div className="flex flex-wrap items-center gap-2">
                            {alternative && (
                                <Button onClick={() => onSelectPeriod(alternative)} size="sm" type="button" variant="outline">
                                    {`View ${PERIOD_LABELS[alternative]}`}
                                </Button>
                            )}
                            {onDismiss && (
                                <Button onClick={onDismiss} size="sm" type="button" variant="ghost">
                                    Dismiss
                                </Button>
                            )}
                        </div>
                    )}
                    title={`No quarterly data available for this statement. Showing ${PERIOD_LABELS[notice.shown]}.`}
                />
            </div>
        );
    }

    return (
        <div data-testid="cadence-fallback-empty">
            <Notice
                action={(
                    <div className="flex flex-wrap items-center gap-2">
                        {notice.hasAnnual && (
                            <Button onClick={() => onSelectPeriod("annual")} size="sm" type="button" variant="outline">
                                View Annual
                            </Button>
                        )}
                        {notice.hasYtd && (
                            <Button onClick={() => onSelectPeriod("ytd")} size="sm" type="button" variant="outline">
                                View YTD
                            </Button>
                        )}
                    </div>
                )}
                title="No quarterly data available for this statement."
            />
        </div>
    );
}
