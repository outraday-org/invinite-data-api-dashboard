import { QueryClientContext } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronDown, ExternalLink, FileText, ImageIcon, Layers, Play } from "lucide-react";
import * as React from "react";
import { z } from "zod";

import type { DiscoveryEvidenceSelection } from "@/components/search/discovery-preview";
import type { SecPanelTarget } from "@/components/sec/sec-source-panel";
import type {
    SearchMode,
    V2TranscriptGroupRow,
    V2TranscriptGroupSearchResponse,
    V2TranscriptGroupSection,
    V2TranscriptGroupSource,
    V2TranscriptSearchResponse,
    V2TranscriptSearchType,
} from "@/lib/api/types";

import { ExportMenu } from "@/components/api/export-menu";
import { CompanyFilter } from "@/components/search/company-filter";
import { DiscoveryPresetBar } from "@/components/search/discovery-preset-bar";
import { DiscoveryEvidencePreview } from "@/components/search/discovery-preview";
import { searchBaseCostText, SearchChip, SearchCostNote, SearchModeChips, SearchQueryForm } from "@/components/search/search-box";
import { SearchCoverageNote, SpanHighlightedText } from "@/components/search/search-highlight";
import { SearchNarrowHint, SearchTimeoutNotice } from "@/components/search/search-timeout-notice";
import { SecSourceDialog } from "@/components/sec/sec-source-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DayRange } from "@/components/ui/day-range";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import {
    classifyDiscoveryError,
    discoveryTranscriptGroupsQueryKey,
    invalidateDiscoveryQueries,
    isDiscoveryOperationAvailable,
} from "@/lib/api/discovery";
import { isSearchTimeout } from "@/lib/api/errors";
import { useV2TranscriptGroupsInfinite, useV2TranscriptSearch } from "@/lib/api/queries";
import { joinCompanyList, parseCompanyList } from "@/lib/company-list";
import { formatConferenceDay, formatFiscalPeriod, formatMs } from "@/lib/earnings/format";
import { MATCH_TYPE_LABELS, SEARCH_MODES } from "@/lib/earnings/labels";
import { formatDay } from "@/lib/format";
import { READING_COLUMN_CLASS, titleHead } from "@/lib/layout";
import { revalidatePresetForRestore } from "@/lib/search/discovery-presets";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { IN_PLACE, optionalCompanyList, optionalDay, optionalEnum, optionalText } from "@/lib/url-state";
import { cn } from "@/lib/utils";
import { AskResults, TYPE_LABELS, TYPES } from "@/routes/$ticker/earnings-calls/-components/ask-this-call";

/** The operation's page size: ONE page of at most 8 passages (`has_more` is always false). */
export const TRANSCRIPT_SEARCH_LIMIT = 8;

/** Grouped transcript search page size (distinct events per page). */
export const TRANSCRIPT_GROUPS_LIMIT = 20;

/** The API's scope rule (`LITERAL_MIN_UNSCOPED_CODE_POINTS`): an exact pattern shorter than this needs a company. */
export const EXACT_MIN_UNSCOPED = 3;

/** The `type` values in the URL (the operation's `type` enum; `TYPES` of the hit labels follows the same order). */
const TYPE_VALUES = ["transcript", "qa", "prepared", "presentation"] as const satisfies ReadonlyArray<V2TranscriptSearchType>;

const VIEW_VALUES = ["grouped", "flat"] as const;

const SOURCE_VALUES = ["spoken", "slides", "both"] as const;

const SECTION_VALUES = ["prepared", "qa"] as const satisfies ReadonlyArray<V2TranscriptGroupSection>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * `/transcript-search` URL state: `q` = the submitted query (written on submit, never per keystroke),
 * `mode` (absent = keyword), `type` (absent = every type), `company` (one ticker or CIK), `from` / `to` (call days),
 * plus additive discovery parameters (`event`, `view`, `source`, `section`).
 */
const searchPageSchema = z.object({
    company: optionalCompanyList(),
    event: z.uuid().optional().catch(undefined),
    from: optionalDay(),
    mode: optionalEnum(SEARCH_MODES),
    q: optionalText(500),
    section: optionalEnum(SECTION_VALUES),
    source: optionalEnum(SOURCE_VALUES),
    to: optionalDay(),
    type: optionalEnum(TYPE_VALUES),
    view: optionalEnum(VIEW_VALUES),
});

export type TranscriptSearchPageSearch = z.infer<typeof searchPageSchema>;

export type TranscriptDiscoverySubmittedState = {
    company?: string;
    event?: string;
    from?: string;
    mode: SearchMode;
    q: string;
    section?: V2TranscriptGroupSection;
    source: "both" | "slides" | "spoken";
    to?: string;
    type?: V2TranscriptSearchType;
    view: "flat" | "grouped";
};

export type TranscriptDiscoveryController = {
    markStale: (reason?: string) => void;
    restoreFilters: (next: Partial<TranscriptSearchPageSearch>) => void;
    submitCurrent: () => void;
};

export const Route = createFileRoute("/transcript-search")({
    component: SearchPage,
    head: () => titleHead("Transcript search"),
    validateSearch: searchPageSchema,
});

/** An exact pattern the API refuses without a company (fewer than 3 code points). */
export const exactTooShort = (search: Pick<TranscriptSearchPageSearch, "company" | "mode" | "q">) =>
    search.mode === "literal" && !search.company && search.q !== undefined && Array.from(search.q).length < EXACT_MIN_UNSCOPED;

/** The call window in words: the API defaults to the last 365 days without a company (pure). */
export function windowText(search: Pick<TranscriptSearchPageSearch, "company" | "from" | "to">) {
    if (search.from && search.to) return `Calls from ${formatDay(search.from)} to ${formatDay(search.to)}`;

    if (search.from) return `Calls from ${formatDay(search.from)} on`;

    if (!search.company) {
        return search.to ? `Calls in the 365 days to ${formatDay(search.to)} (the API's default window)` : "Calls of the last 365 days (the API's default window)";
    }

    return search.to ? `Calls up to ${formatDay(search.to)}` : (search.company.includes(",") ? "Every call of the chosen companies" : "Every call of the company");
}

function resolveSources(source: "both" | "slides" | "spoken"): Array<V2TranscriptGroupSource> {
    if (source === "both") return ["spoken", "slides"];

    return [source];
}

function toSubmittedState(
    draft: {
        company?: string;
        event?: string;
        from?: string;
        mode: SearchMode;
        q: string;
        section?: V2TranscriptGroupSection;
        source: "both" | "slides" | "spoken";
        to?: string;
        type?: V2TranscriptSearchType;
        view: "flat" | "grouped";
    },
    groupedAvailable: boolean,
): TranscriptDiscoverySubmittedState {
    const trimmedEvent = draft.event?.trim();

    return {
        company: draft.company?.trim() || undefined,
        event: trimmedEvent && UUID_RE.test(trimmedEvent) ? trimmedEvent : undefined,
        from: draft.from || undefined,
        mode: draft.mode,
        q: draft.q.trim(),
        section: draft.section,
        source: draft.source,
        to: draft.to || undefined,
        type: draft.type,
        view: groupedAvailable && draft.view === "grouped" ? "grouped" : "flat",
    };
}

/**
 * The answer (pure): the hits of every company with their call (`AskResults`, market scope), the one-page rule and, at
 * the cap, how to narrow. A page of 8 says so — the API pages no further.
 */
export function TranscriptSearchView({
    data,
    error,
    isLoading,
    search,
}: {
    data: null | V2TranscriptSearchResponse;
    error: unknown;
    isLoading: boolean;
    search: TranscriptSearchPageSearch;
}) {
    if (!search.q) return <Notice title="Search what was said on every company's earnings calls">Type a phrase and press Search.</Notice>;

    if (exactTooShort(search)) {
        return <Notice badge="Exact" title={`Exact search needs ${EXACT_MIN_UNSCOPED} characters or a company`}>Nothing was sent: the API refuses a shorter exact pattern without a company.</Notice>;
    }

    if (isSearchTimeout(error)) {
        return <SearchTimeoutNotice narrowBy="a company, a shorter call window or one type" scoped={Boolean(search.company)} />;
    }

    const capped = (data?.data.length ?? 0) >= TRANSCRIPT_SEARCH_LIMIT;

    return (
        <div className={cn("flex flex-col gap-2", READING_COLUMN_CLASS)}>
            <AskResults data={data} error={error} isLoading={isLoading} scope={{ kind: "market" }} />
            {data && capped && (
                <SearchNarrowHint limit={TRANSCRIPT_SEARCH_LIMIT} narrowBy="a company, a shorter call window or one type (Q&A, prepared remarks, slides)" />
            )}
        </div>
    );
}

const linkClass = "text-primary inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline";

function TranscriptHitActionLink({
    eventId,
    hit,
    symbol,
}: {
    eventId: string;
    hit: V2TranscriptGroupRow["best_hit"];
    symbol: string;
}) {
    const hasStartMs = hit.start_ms !== null;

    if (hit.slide) {
        return (
            <Link
                className={linkClass}
                params={{ eventId, ticker: symbol }}
                search={{ slide: hit.slide.page, tab: "slides" }}
                to="/$ticker/earnings-calls/$eventId"
            >
                <ImageIcon className="size-3" />
                {`Open slide ${hit.slide.page}`}
            </Link>
        );
    }

    if (hasStartMs) {
        const seconds = Math.floor((hit.start_ms ?? 0) / 1000);

        return (
            <Link
                className={linkClass}
                params={{ eventId, ticker: symbol }}
                search={{ play: hit.audio_url ? true : undefined, t: seconds, tab: "transcript" }}
                state={{ transcriptSearchAudioUrl: hit.audio_url ?? undefined }}
                to="/$ticker/earnings-calls/$eventId"
            >
                {hit.audio_url ? <Play className="size-3" /> : <FileText className="size-3" />}
                {hit.audio_url ? `Play from ${formatMs(hit.start_ms ?? 0)}` : `Open transcript at ${formatMs(hit.start_ms ?? 0)}`}
            </Link>
        );
    }

    return (
        <Link
            className={linkClass}
            params={{ eventId, ticker: symbol }}
            search={{ tab: "transcript" }}
            to="/$ticker/earnings-calls/$eventId"
        >
            <FileText className="size-3" />
            Open transcript
        </Link>
    );
}

function GroupedEventCard({
    evidenceAvailable,
    group,
    onExpandAll,
    onOpenEvidence,
    selected,
}: {
    evidenceAvailable: boolean;
    group: V2TranscriptGroupRow;
    onExpandAll: (eventId: string) => void;
    onOpenEvidence: (selection: DiscoveryEvidenceSelection) => void;
    selected: boolean;
}) {
    const [showExtra, setShowExtra] = React.useState(false);

    const best = group.best_hit;

    const extraHits = group.hits.slice(1);

    const hasStartMs = best.start_ms !== null;

    const title = [group.event.symbol, formatConferenceDay(group.event.conference_date), formatFiscalPeriod(group.event)].filter(Boolean).join(" · ");

    return (
        <li
            className={cn("flex flex-col gap-2 rounded-md border p-3", selected && "border-primary bg-primary/5")}
            data-event-id={group.event_id}
        >
            <div className="flex flex-wrap items-center gap-2">
                <Link
                    className="font-semibold underline-offset-4 hover:underline"
                    params={{ eventId: group.event_id, ticker: group.event.symbol }}
                    to="/$ticker/earnings-calls/$eventId"
                >
                    {title}
                </Link>
                <Badge variant="outline">{`${group.matched_passages} ${group.matched_passages === 1 ? "passage" : "passages"}`}</Badge>
                {best.section && <Badge variant="secondary">{best.section === "qa" ? "Q&A" : "Prepared remarks"}</Badge>}
                {best.qa_role && <Badge variant="outline">{best.qa_role === "question" ? "Analyst question" : "Management answer"}</Badge>}
                <Badge variant="secondary">{MATCH_TYPE_LABELS[best.match.type]}</Badge>
                {best.speaker.name && (
                    <span className="text-muted-foreground text-xs">
                        {best.speaker.title ? `${best.speaker.name} (${best.speaker.title})` : best.speaker.name}
                    </span>
                )}
                {hasStartMs && <span className="text-muted-foreground ml-auto text-xs tabular-nums">{formatMs(best.start_ms ?? 0)}</span>}
            </div>

            <SpanHighlightedText spans={best.match.spans} text={best.text} />

            <div className="flex flex-wrap items-center gap-3 text-xs">
                <TranscriptHitActionLink eventId={group.event_id} hit={best} symbol={group.event.symbol} />

                {group.filings.results_filing && (
                    <Link
                        className={linkClass}
                        params={{ accession: group.filings.results_filing.accession }}
                        to="/filings/$accession"
                    >
                        <ExternalLink className="size-3" />
                        {`Results ${group.filings.results_filing.form}`}
                    </Link>
                )}

                {group.filings.periodic_report && (
                    <Link
                        className={linkClass}
                        params={{ accession: group.filings.periodic_report.accession }}
                        to="/filings/$accession"
                    >
                        <ExternalLink className="size-3" />
                        {`Report ${group.filings.periodic_report.form}`}
                    </Link>
                )}

                {extraHits.length > 0 && (
                    <Button onClick={() => setShowExtra(value => !value)} size="xs" type="button" variant="ghost">
                        <ChevronDown className={cn("size-3 transition-transform", !showExtra && "-rotate-90")} />
                        {showExtra ? "Hide extra passages" : `Show ${extraHits.length} more loaded`}
                    </Button>
                )}

                {group.more_hits > 0 && (
                    <Button
                        onClick={() => onExpandAll(group.event_id)}
                        size="xs"
                        title={searchBaseCostText("searchTranscriptGroups")}
                        type="button"
                        variant="outline"
                    >
                        {`Load ${group.more_hits} more passages`}
                    </Button>
                )}

                {evidenceAvailable && (
                    <Button
                        onClick={() => onOpenEvidence({
                            chunkIndex: best.chunk_index ?? undefined,
                            eventId: group.event_id,
                            relatedLinkKind: group.filings.results_filing ? "results_filing" : group.filings.periodic_report ? "periodic_report" : undefined,
                            symbol: group.event.symbol,
                            title,
                            transcriptVersion: group.event.transcript_version,
                        })}
                        size="xs"
                        type="button"
                        variant="outline"
                    >
                        <Layers />
                        Compare &amp; evidence
                    </Button>
                )}
            </div>

            {showExtra && extraHits.length > 0 && (
                <ul className="border-muted flex flex-col gap-2 border-l-2 pl-3">
                    {extraHits.map((hit, index) => (
                        <li className="flex flex-col gap-1 text-xs" key={`${group.event_id}:${hit.chunk_index ?? index}`}>
                            <div className="text-muted-foreground flex flex-wrap items-center gap-1.5">
                                {hit.speaker.name && <span className="text-foreground font-medium">{hit.speaker.name}</span>}
                                {hit.section && <Badge variant="outline">{hit.section === "qa" ? "Q&A" : "Prepared remarks"}</Badge>}
                                {hit.start_ms !== null && <span className="tabular-nums">{formatMs(hit.start_ms)}</span>}
                            </div>
                            <SpanHighlightedText spans={hit.match.spans} text={hit.text} />
                            <TranscriptHitActionLink eventId={group.event_id} hit={hit} symbol={group.event.symbol} />
                        </li>
                    ))}
                </ul>
            )}
        </li>
    );
}

function GroupedTranscriptResults({
    error,
    evidenceAvailable,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    onExpandAll,
    onMore,
    onOpenEvidence,
    pages,
    selectedEventId,
}: {
    error: unknown;
    evidenceAvailable: boolean;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    onExpandAll: (eventId: string) => void;
    onMore: () => void;
    onOpenEvidence: (selection: DiscoveryEvidenceSelection) => void;
    pages: ReadonlyArray<V2TranscriptGroupSearchResponse>;
    selectedEventId: null | string;
}) {
    if (error && pages.length === 0) {
        const kind = classifyDiscoveryError(error);

        const message = error instanceof Error ? error.message : "Grouped transcript search failed.";

        if (kind === "rate_limited") return <Notice badge="Rate limited" title="Too many discovery requests">{message}</Notice>;

        if (kind === "plan_required") return <Notice badge="Plan" title="Your plan does not include grouped transcript search">{message}</Notice>;

        if (kind === "insufficient_credits") return <Notice badge="Credits" title="Not enough credits for grouped transcript search">{message}</Notice>;

        if (kind === "forbidden" || kind === "missing_api_key") return <Notice badge="Access" title="Access required for grouped transcript search">{message}</Notice>;

        if (kind === "cursor_mismatch") return <Notice badge="Expired cursor" title="Search cursor expired — submit again to reload">{message}</Notice>;

        if (kind === "unavailable" || kind === "coverage_unavailable") return <Notice badge="Unavailable" title="Grouped transcript search is unavailable">{message}</Notice>;

        return <Notice badge="Error" title="Grouped transcript search failed">{message}</Notice>;
    }

    if (isLoading && pages.length === 0) return <Skeleton className="h-28 w-full" />;

    const last = pages.at(-1);

    if (!last) return null;

    const groups = pages.flatMap(page => page.data);

    const index = last.meta.index ?? null;

    return (
        <div className="flex flex-col gap-2">
            {index?.candidate_cap_reached && (
                <Notice badge="Capped" title="Candidate limit reached — narrow by company, date range or section">
                    Results reflect the top candidate events within the request budget.
                </Notice>
            )}

            {groups.length === 0
                ? (index === null || index.completeness === "complete"
                        ? <div className="text-muted-foreground text-sm">No matching calls found.</div>
                        : null)
                : (
                        <ul className="flex flex-col gap-2">
                            {groups.map(group => (
                                <GroupedEventCard
                                    evidenceAvailable={evidenceAvailable}
                                    group={group}
                                    key={group.event_id}
                                    onExpandAll={onExpandAll}
                                    onOpenEvidence={onOpenEvidence}
                                    selected={selectedEventId === group.event_id}
                                />
                            ))}
                        </ul>
                    )}

            {index && <SearchCoverageNote coverage={{ completeness: index.completeness, reasons: index.reasons }} />}

            {hasNextPage && (
                <Button className="self-center" disabled={isFetchingNextPage} onClick={onMore} size="sm" type="button" variant="outline">
                    {isFetchingNextPage ? "Loading…" : "Load more calls"}
                </Button>
            )}
        </div>
    );
}

export function TranscriptSearchHeader() {
    return (
        <PageHeader
            description={`What was said on every company's earnings calls: transcripts, Q&A and slide text. One page of at most ${TRANSCRIPT_SEARCH_LIMIT} passages per search (${searchBaseCostText("searchTranscripts")}); narrow it to find more.`}
            title="Transcript search"
        />
    );
}

/**
 * Interactive transcript search workspace (used by `/transcript-search` and directly mountable by Task 12–14 tests).
 * Draft filters are strictly separated from submitted queries: URL edits, mode/type/company/date changes, restored
 * filters, focus, and stale markers NEVER dispatch a paid search.
 */
export function TranscriptSearchWorkspace({
    alertsEnabled,
    controllerRef,
    onNavigateSearch,
    onOpenAlertEditor,
    onSubmittedChange,
    search,
}: {
    alertsEnabled?: boolean;
    controllerRef?: React.RefObject<null | TranscriptDiscoveryController>;
    onNavigateSearch: (patch: Partial<TranscriptSearchPageSearch>, options?: { push?: boolean }) => void;
    onOpenAlertEditor?: React.ComponentProps<typeof DiscoveryPresetBar>["onOpenAlertEditor"];
    onSubmittedChange?: (submitted: null | TranscriptDiscoverySubmittedState) => void;
    search: TranscriptSearchPageSearch;
}) {
    const queryClient = React.useContext(QueryClientContext);

    const apiKeyUpdatedAt = useApiKeyStore(state => state.apiKeyUpdatedAt);

    const groupedAvailable = isDiscoveryOperationAvailable("searchTranscriptGroups");

    const evidenceAvailable = isDiscoveryOperationAvailable("getDiscoveryEvidence");

    const defaultView: "flat" | "grouped" = groupedAvailable ? (search.view ?? "grouped") : "flat";

    const [draft, setDraft] = React.useState({
        company: search.company,
        event: search.event ?? "",
        from: search.from,
        mode: (search.mode ?? "lexical") as SearchMode,
        q: search.q ?? "",
        section: search.section,
        source: (search.source ?? "spoken"),
        to: search.to,
        type: search.type,
        view: defaultView,
    });

    // Restore authorized cached in-memory state on back navigation without dispatching a paid request.
    const [submitted, setSubmitted] = React.useState<null | TranscriptDiscoverySubmittedState>(() => {
        if (!search.q?.trim()) return null;

        const candidate = toSubmittedState(
            {
                company: search.company,
                event: search.event,
                from: search.from,
                mode: search.mode ?? "lexical",
                q: search.q,
                section: search.section,
                source: search.source ?? "spoken",
                to: search.to,
                type: search.type,
                view: defaultView,
            },
            groupedAvailable,
        );

        if (candidate.view === "grouped" && queryClient) {
            const cached = queryClient.getQueryData(
                discoveryTranscriptGroupsQueryKey(
                    {
                        company: candidate.company,
                        conferenceDateGte: candidate.from,
                        conferenceDateLte: candidate.to,
                        event: candidate.event,
                        limit: TRANSCRIPT_GROUPS_LIMIT,
                        mode: candidate.mode,
                        q: candidate.q,
                        section: candidate.section ? [candidate.section] : undefined,
                        source: resolveSources(candidate.source),
                    },
                    apiKeyUpdatedAt,
                ),
            );

            return cached ? candidate : null;
        }

        return null;
    });

    const [staleNotice, setStaleNotice] = React.useState<null | string>(null);

    const [evidenceSelection, setEvidenceSelection] = React.useState<DiscoveryEvidenceSelection | null>(null);

    const [citationTarget, setCitationTarget] = React.useState<null | SecPanelTarget>(null);

    const [expandedEventId, setExpandedEventId] = React.useState<null | string>(null);

    // Account / API key change: reset submitted search & cached evidence immediately (no automatic re-query).
    const prevKeyStamp = React.useRef(apiKeyUpdatedAt);

    React.useEffect(() => {
        if (prevKeyStamp.current === apiKeyUpdatedAt) return;

        prevKeyStamp.current = apiKeyUpdatedAt;

        setSubmitted(null);

        setEvidenceSelection(null);

        setExpandedEventId(null);

        setStaleNotice(null);

        if (queryClient) void invalidateDiscoveryQueries(queryClient);
    }, [apiKeyUpdatedAt, queryClient]);

    // Notify Tasks 13–14 whenever submitted state changes.
    React.useEffect(() => {
        onSubmittedChange?.(submitted);
    }, [onSubmittedChange, submitted]);

    const applySubmit = React.useCallback(
        (overrideQ?: string, overrideEvent?: string) => {
            const nextDraft = {
                ...draft,
                event: overrideEvent ?? draft.event,
                q: overrideQ ?? draft.q,
            };

            const next = overrideEvent && submitted
                ? { ...submitted, event: overrideEvent }
                : toSubmittedState(nextDraft, groupedAvailable);

            if (!next.q) return;

            setSubmitted(next);

            setStaleNotice(null);

            setExpandedEventId(overrideEvent ?? null);

            onNavigateSearch(
                {
                    company: next.company,
                    event: next.event,
                    from: next.from,
                    mode: next.mode === "lexical" ? undefined : next.mode,
                    q: next.q,
                    section: next.section,
                    source: next.source === "spoken" ? undefined : next.source,
                    to: next.to,
                    type: next.type,
                    view: groupedAvailable && next.view === "grouped" ? undefined : next.view,
                },
                { push: overrideEvent === undefined },
            );
        },
        [draft, groupedAvailable, onNavigateSearch, submitted],
    );

    React.useImperativeHandle(
        controllerRef,
        () => ({
            markStale: (reason?: string) => {
                setStaleNotice(reason ?? "Newer call transcripts may be available. Click Refresh to re-run this search.");
            },
            restoreFilters: (next: Partial<TranscriptSearchPageSearch>) => {
                // Restoring saved filters updates drafts only and NEVER dispatches a paid request.
                setDraft(prev => ({
                    ...prev,
                    company: next.company,
                    event: next.event ?? "",
                    from: next.from,
                    mode: next.mode ?? "lexical",
                    q: next.q ?? prev.q,
                    section: next.section,
                    source: next.source ?? "spoken",
                    to: next.to,
                    type: next.type,
                    view: groupedAvailable ? (next.view ?? "grouped") : "flat",
                }));

                setStaleNotice(null);
            },
            submitCurrent: () => applySubmit(),
        }),
        [applySubmit, groupedAvailable],
    );

    const blocked = submitted ? exactTooShort(submitted) : false;

    const groupedEnabled = Boolean(submitted && submitted.view === "grouped" && !blocked);

    const flatEnabled = Boolean(submitted && submitted.view === "flat" && !blocked);

    // Mutually exclusive: a grouped submit NEVER also issues a legacy flat search.
    const groupedQuery = useV2TranscriptGroupsInfinite({
        company: submitted?.company,
        conferenceDateGte: submitted?.from,
        conferenceDateLte: submitted?.to,
        enabled: groupedEnabled,
        event: expandedEventId ?? submitted?.event,
        limit: TRANSCRIPT_GROUPS_LIMIT,
        mode: submitted?.mode ?? "lexical",
        q: groupedEnabled && submitted ? submitted.q : "",
        section: submitted?.section ? [submitted.section] : undefined,
        source: submitted ? resolveSources(submitted.source) : undefined,
    });

    const flatQuery = useV2TranscriptSearch({
        company: submitted?.company,
        conferenceDateGte: submitted?.from,
        conferenceDateLte: submitted?.to,
        limit: TRANSCRIPT_SEARCH_LIMIT,
        mode: submitted?.mode ?? "lexical",
        q: flatEnabled && submitted ? submitted.q : "",
        type: submitted?.type,
    });

    React.useEffect(() => {
        if (!groupedQuery.error) return;

        const kind = classifyDiscoveryError(groupedQuery.error);

        if (kind === "forbidden" || kind === "missing_api_key") {
            setEvidenceSelection(null);

            if (queryClient) void invalidateDiscoveryQueries(queryClient);
        }
    }, [groupedQuery.error, queryClient]);

    const isFetching = groupedEnabled ? groupedQuery.isFetching : flatEnabled ? flatQuery.isFetching : false;

    const refreshSubmitted = React.useCallback(() => {
        if (!submitted || blocked) return;

        setStaleNotice(null);

        if (submitted.view === "grouped") void groupedQuery.refetch();
        else void flatQuery.refetch();
    }, [blocked, flatQuery, groupedQuery, submitted]);

    const activeCount = [
        draft.mode !== "lexical" ? draft.mode : undefined,
        draft.type,
        draft.company,
        draft.from ?? draft.to,
        draft.event.trim() || undefined,
        draft.source !== "spoken" ? draft.source : undefined,
        draft.section,
    ].filter(value => value !== undefined).length;

    const eventIdInvalid = draft.event.trim().length > 0 && !UUID_RE.test(draft.event.trim());

    const flatHits = flatQuery.data?.data ?? [];

    const hasPendingUrlQuery = Boolean(search.q?.trim()) && submitted === null;

    const activeOp = groupedAvailable && draft.view === "grouped" ? "searchTranscriptGroups" : "searchTranscripts";

    return (
        <PageContainer>
            <SecSourceDialog onClose={() => setCitationTarget(null)} target={citationTarget} />

            <TranscriptSearchHeader />

            <SearchQueryForm
                busy={isFetching}
                canSubmit={!eventIdInvalid}
                label="Search every call"
                onClear={() => {
                    setDraft(prev => ({ ...prev, q: "" }));

                    setSubmitted(null);

                    setEvidenceSelection(null);

                    setExpandedEventId(null);

                    onNavigateSearch({ q: undefined });
                }}
                onSubmit={q => applySubmit(q)}
                onValueChange={q => setDraft(prev => ({ ...prev, q }))}
                placeholder="e.g. gross margin, tariffs, &quot;free cash flow&quot;"
                size="lg"
                value={draft.q}
            />

            <div className="flex flex-wrap items-center gap-1.5">
                {groupedAvailable && (
                    <>
                        <SearchChip
                            onClick={() => setDraft(prev => ({ ...prev, view: "grouped" }))}
                            pressed={draft.view === "grouped"}
                        >
                            Grouped by call
                        </SearchChip>
                        <SearchChip
                            onClick={() => setDraft(prev => ({ ...prev, view: "flat" }))}
                            pressed={draft.view === "flat"}
                        >
                            Flat passages
                        </SearchChip>
                    </>
                )}
                <SearchCostNote operationId={activeOp}>. Filters apply on Search.</SearchCostNote>
            </div>

            <FilterBar
                activeCount={activeCount}
                onReset={() => setDraft(prev => ({
                    ...prev,
                    company: undefined,
                    event: "",
                    from: undefined,
                    mode: "lexical",
                    section: undefined,
                    source: "spoken",
                    to: undefined,
                    type: undefined,
                }))}
            >
                <FilterField label="Match">
                    <div className="flex flex-wrap gap-1">
                        <SearchModeChips mode={draft.mode} onModeChange={mode => setDraft(prev => ({ ...prev, mode }))} />
                    </div>
                </FilterField>

                {draft.view === "grouped" && groupedAvailable
                    ? (
                            <>
                                <FilterField label="Source" span={2}>
                                    <div className="flex flex-wrap gap-1">
                                        <SearchChip onClick={() => setDraft(prev => ({ ...prev, source: "spoken" }))} pressed={draft.source === "spoken"}>Spoken</SearchChip>
                                        <SearchChip onClick={() => setDraft(prev => ({ ...prev, source: "slides" }))} pressed={draft.source === "slides"}>Slides</SearchChip>
                                        <SearchChip onClick={() => setDraft(prev => ({ ...prev, source: "both" }))} pressed={draft.source === "both"}>Spoken + Slides</SearchChip>
                                    </div>
                                </FilterField>
                                <FilterField label="Section">
                                    <div className="flex flex-wrap gap-1">
                                        <SearchChip onClick={() => setDraft(prev => ({ ...prev, section: undefined }))} pressed={draft.section === undefined}>All</SearchChip>
                                        <SearchChip onClick={() => setDraft(prev => ({ ...prev, section: "prepared" }))} pressed={draft.section === "prepared"}>Prepared</SearchChip>
                                        <SearchChip onClick={() => setDraft(prev => ({ ...prev, section: "qa" }))} pressed={draft.section === "qa"}>Q&amp;A</SearchChip>
                                    </div>
                                </FilterField>
                            </>
                        )
                    : (
                            <FilterField label="In" span={3}>
                                <div className="flex flex-wrap gap-1">
                                    <SearchChip onClick={() => setDraft(prev => ({ ...prev, type: undefined }))} pressed={draft.type === undefined}>All</SearchChip>
                                    {TYPES.map(type => (
                                        <SearchChip key={type} onClick={() => setDraft(prev => ({ ...prev, type }))} pressed={draft.type === type}>
                                            {TYPE_LABELS[type]}
                                        </SearchChip>
                                    ))}
                                </div>
                            </FilterField>
                        )}

                <FilterField label="Companies" span={2}>
                    {id => (
                        <CompanyFilter
                            id={id}
                            onChange={companies => setDraft(prev => ({ ...prev, company: joinCompanyList(companies) }))}
                            value={parseCompanyList(draft.company)}
                        />
                    )}
                </FilterField>

                <FilterField label="Calls" span={2}>
                    <DayRange
                        from={draft.from}
                        labels={{ from: "Calls from", to: "Calls to" }}
                        onChange={patch => setDraft(prev => ({ ...prev, ...patch }))}
                        to={draft.to}
                    />
                </FilterField>

                {groupedAvailable && (
                    <FilterField label="Event ID" span={2}>
                        {id => (
                            <Input
                                aria-invalid={eventIdInvalid}
                                aria-label="Direct event ID"
                                className="w-full font-mono text-xs"
                                id={id}
                                onChange={event => setDraft(prev => ({ ...prev, event: event.target.value }))}
                                placeholder="Optional event UUID"
                                value={draft.event}
                            />
                        )}
                    </FilterField>
                )}
            </FilterBar>

            {eventIdInvalid && (
                <Notice badge="Invalid ID" title="Event ID must be a valid UUID">
                    Clear or correct the Event ID before running Search.
                </Notice>
            )}

            <DiscoveryPresetBar
                alertsEnabled={alertsEnabled}
                current={{
                    filter: {
                        companyScope: parseCompanyList(draft.company).length > 0
                            ? { companies: parseCompanyList(draft.company), mode: "explicit" }
                            : { mode: "all" },
                        dateRange: draft.from || draft.to
                            ? { from: draft.from, kind: "absolute", to: draft.to }
                            : { kind: "none" },
                        event: draft.event.trim() && UUID_RE.test(draft.event.trim()) ? draft.event.trim() : undefined,
                        mode: draft.mode,
                        q: draft.q,
                        section: draft.section,
                        source: draft.source,
                        type: draft.type,
                        view: draft.view,
                    },
                    surface: "transcripts",
                }}
                invalidOwner={eventIdInvalid}
                onOpenAlertEditor={onOpenAlertEditor}
                onRestore={(preset) => {
                    const checked = revalidatePresetForRestore(preset);

                    if (!checked.ok || checked.surface !== "transcripts") return;

                    const next = checked.restored;

                    setDraft(prev => ({
                        ...prev,
                        company: next.company,
                        event: next.event ?? "",
                        from: next.from,
                        mode: next.mode,
                        q: next.q,
                        section: next.section,
                        source: next.source,
                        to: next.to,
                        type: next.type,
                        view: groupedAvailable ? next.view : "flat",
                    }));

                    setStaleNotice(null);
                }}
            />

            {staleNotice && (
                <Notice
                    action={(
                        <div className="flex items-center gap-1.5">
                            <Button disabled={isFetching} onClick={refreshSubmitted} size="xs" type="button">Refresh results</Button>
                            <Button onClick={() => setStaleNotice(null)} size="xs" type="button" variant="ghost">Dismiss</Button>
                        </div>
                    )}
                    badge="Stale"
                    title="Results may be outdated"
                >
                    {staleNotice}
                </Notice>
            )}

            {hasPendingUrlQuery && (
                <Notice
                    action={<Button onClick={() => applySubmit()} size="xs" type="button">Run search</Button>}
                    badge="Saved query"
                    title={`Ready to search “${search.q}”`}
                >
                    {`Nothing was sent automatically (${searchBaseCostText(activeOp)}). Click Run search to execute.`}
                </Notice>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground text-xs" data-testid="search-window">{windowText(draft)}</span>
                <div className="flex items-center gap-2">
                    {submitted && !blocked && (
                        <>
                            <span className="text-muted-foreground text-xs">Manual refresh only (no live transcript feed)</span>
                            <Button disabled={isFetching} onClick={refreshSubmitted} size="xs" type="button" variant="outline">
                                Refresh
                            </Button>
                        </>
                    )}
                    {submitted?.view === "flat" && flatHits.length > 0 && (
                        <ExportMenu
                            config={{ dataset: "transcript-search", scope: submitted.company ?? "all-companies" }}
                            failed={false}
                            hasNextPage={false}
                            isFetchingNextPage={false}
                            operationId="searchTranscripts"
                            rows={flatHits}
                        />
                    )}
                </div>
            </div>

            {submitted && blocked && (
                <Notice badge="Exact" title={`Exact search needs ${EXACT_MIN_UNSCOPED} characters or a company`}>
                    Nothing was sent: the API refuses a shorter exact pattern without a company.
                </Notice>
            )}

            {!submitted && !hasPendingUrlQuery && (
                <Notice title="Search what was said on every company's earnings calls">
                    Type a phrase and press Search.
                </Notice>
            )}

            {submitted && !blocked && (
                <div className={cn("grid gap-4", evidenceSelection && "lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]")}>
                    <div className="min-w-0">
                        {submitted.view === "grouped"
                            ? (
                                    <GroupedTranscriptResults
                                        error={groupedQuery.error}
                                        evidenceAvailable={evidenceAvailable}
                                        hasNextPage={Boolean(groupedQuery.hasNextPage)}
                                        isFetchingNextPage={groupedQuery.isFetchingNextPage}
                                        isLoading={groupedQuery.isFetching}
                                        onExpandAll={eventId => applySubmit(submitted.q, eventId)}
                                        onMore={() => void groupedQuery.fetchNextPage()}
                                        onOpenEvidence={sel => setEvidenceSelection({ ...sel, q: submitted.q })}
                                        pages={groupedQuery.data?.pages ?? []}
                                        selectedEventId={evidenceSelection?.eventId ?? null}
                                    />
                                )
                            : (
                                    <TranscriptSearchView
                                        data={flatQuery.data}
                                        error={flatQuery.error}
                                        isLoading={flatQuery.isFetching}
                                        search={{
                                            company: submitted.company,
                                            from: submitted.from,
                                            mode: submitted.mode,
                                            q: submitted.q,
                                            to: submitted.to,
                                            type: submitted.type,
                                        }}
                                    />
                                )}
                    </div>

                    {evidenceSelection && (
                        <DiscoveryEvidencePreview
                            key={`${evidenceSelection.eventId ?? ""}:${evidenceSelection.chunkIndex ?? ""}`}
                            onClose={() => setEvidenceSelection(null)}
                            onOpenCitation={setCitationTarget}
                            selection={evidenceSelection}
                        />
                    )}
                </div>
            )}
        </PageContainer>
    );
}

/**
 * Cross-company transcript search (`/v1/search/transcripts/grouped` or `/v1/search/transcripts`):
 * explicit submit only, grouped by event with passage expansion and on-demand cross-source evidence.
 */
function SearchPage() {
    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onNavigateSearch = React.useCallback(
        (patch: Partial<TranscriptSearchPageSearch>, options?: { push?: boolean }) => {
            if (options?.push && patch.q !== undefined && Object.keys(patch).length === 1) {
                const { q } = patch;

                void navigate({ resetScroll: false, search: prev => ({ ...prev, q }) });

                return;
            }

            void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });
        },
        [navigate],
    );

    return <TranscriptSearchWorkspace onNavigateSearch={onNavigateSearch} search={search} />;
}
