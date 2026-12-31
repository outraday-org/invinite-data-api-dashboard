import { QueryClientContext } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ExternalLink, FileText, Layers } from "lucide-react";
import * as React from "react";

import type { DiscoveryEvidenceSelection } from "@/components/search/discovery-preview";
import type {
    SecSearchMode,
    V2FilingGroupRow,
    V2FilingGroupSearchResponse,
    V2FilingSearchHit,
    V2FilingSearchMatches,
    V2FilingSearchResponse,
} from "@/lib/api/types";
import type { LiveFilingsSignal, LiveFilingsStalenessBaseline } from "@/lib/live/live-filings";

import { DiscoveryPresetBar } from "@/components/search/discovery-preset-bar";
import { DiscoveryEvidencePreview } from "@/components/search/discovery-preview";
import { searchBaseCostText, SearchChip, SearchCostNote, SearchModeChips, SearchQueryForm } from "@/components/search/search-box";
import { HighlightedText, SearchCoverageNote, SpanHighlightedText } from "@/components/search/search-highlight";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DayRange } from "@/components/ui/day-range";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import {
    classifyDiscoveryError,
    invalidateDiscoveryQueries,
    isDiscoveryOperationAvailable,
} from "@/lib/api/discovery";
import { useV2FilingGroupsInfinite, useV2FilingSearchInfinite } from "@/lib/api/queries";
import { MATCH_TYPE_LABELS } from "@/lib/earnings/labels";
import { formatDay } from "@/lib/format";
import { evaluateLiveFilingsStaleness, snapshotLiveFilingsBaseline } from "@/lib/live/live-filings";
import { revalidatePresetForRestore } from "@/lib/search/discovery-presets";
import { isSearchGenuineEmpty } from "@/lib/sec/readiness";
import { toSecHitView } from "@/lib/sec/source";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { cn } from "@/lib/utils";

import type { SecPanelTarget } from "./sec-source-panel";

import { SecReadinessNotice } from "./sec-readiness-notice";

const SEARCH_LIMIT = 10;

const GROUPED_SEARCH_LIMIT = 20;

const ACCESSION_RE = /^\d{10}-\d{2}-\d{6}$/u;

/** The lead of every SEC answer: cited passages, never facts or a prose answer. */
export const SEC_SEARCH_LEAD = "Passages from SEC filings as filed, cited by document version and block — not verified facts.";

/** 503 `unavailable`: search is off (or down) until the index is built. */
export const SEC_SEARCH_OFF = "SEC filing search is not switched on yet";

const linkClass = "inline-flex items-center gap-1 underline-offset-4 hover:underline";

/**
 * The filters of a search (all optional): `form`, `item` (section ids, comma list), `exhibitType` (exhibit document
 * types, comma list: `EX-21.1`; Data API 19.0), `from` / `to` (filing days, inclusive), and optional direct `accession`.
 */
export type SecSearchFilters = { accession?: string; exhibitType?: string; form?: string; from?: string; item?: string; to?: string };

export type SecSearchViewMode = "flat" | "grouped";

export type SecSearchSubmittedState = {
    caseSensitive: boolean;
    filters: SecSearchFilters;
    mode: SecSearchMode;
    query: string;
    view: SecSearchViewMode;
};

export type SecFilingSearchController = {
    markStale: (reason?: string) => void;
    restoreFilters: (next: { caseSensitive?: boolean; filters?: SecSearchFilters; mode?: SecSearchMode; query?: string; view?: SecSearchViewMode }) => void;
    submitCurrent: () => void;
};

/** A company search read in parts, older filings left: nothing to narrow (`narrow_with` empty), the next pages read them. */
const readsOlderNext = (matches: null | Pick<V2FilingSearchMatches, "capped" | "narrow_with" | "total"> | undefined) =>
    Boolean(matches) && !matches?.capped && matches?.total === null && matches.narrow_with.length === 0;

/**
 * The index coverage as the note shows it: with older filings on the next page, `SearchMatchesNote` says so in place of
 * "older filings were not read" (`time_budget_reached`); every other reason stays.
 */
const coverageNote = (index: NonNullable<(V2FilingGroupSearchResponse | V2FilingSearchResponse)["meta"]["index"]>) => {
    if (!readsOlderNext(index.matches)) return index;

    const reasons = index.reasons.filter(reason => reason !== "time_budget_reached");

    return reasons.length > 0 ? { completeness: index.completeness, reasons } : { completeness: "complete" as const, reasons };
};

/** "Examined 300 of at least 301 matching passages …": the match read of a search that did not read everything (`meta.index.matches`). */
export function matchesText(matches: V2FilingSearchMatches, moreLabel = "More results"): string {
    // Not capped and no total: not everything was read, so "of N" would claim that it was.
    if (!matches.capped && matches.total === null) {
        const back = matches.complete_since ? ` back to ${formatDay(matches.complete_since)}` : "";

        const found = matches.total_at_least ?? matches.examined;

        return readsOlderNext(matches)
            ? `Newest filings first: ${found} matching passages found${back}; "${moreLabel}" goes on with older filings.`
            : `The search ran out of time: ${found} matching passages found${back}; older filings were not read.`;
    }

    const total = matches.capped
        ? (matches.total_at_least === null ? "more" : `at least ${matches.total_at_least}`)
        : String(matches.total ?? matches.examined);

    const order = matches.order === "newest_first"
        ? (matches.complete_since ? `, newest filings first — complete since ${formatDay(matches.complete_since)}` : ", newest filings first")
        : "";

    const range = matches.filed_from && matches.filed_to ? ` Filed ${formatDay(matches.filed_from)} to ${formatDay(matches.filed_to)}.` : "";

    return `Examined ${matches.examined} of ${total} matching passages (cap ${matches.cap}${order}).${range}`;
}

const NARROW_LABELS: Partial<Record<string, string>> = { company: "a company", filed_at: "a filing date range", form: "a form" };

/** The completeness of a search without a company filter: what was examined of how many matches, and how to narrow it. */
export function SearchMatchesNote({ hint, matches, moreLabel }: { hint: null | string | undefined; matches: null | undefined | V2FilingSearchMatches; moreLabel?: string }) {
    if (!matches) return null;

    const narrow = matches.narrow_with.map(value => NARROW_LABELS[value] ?? value);

    return (
        <div className="text-muted-foreground flex flex-col gap-0.5 text-xs" data-testid="search-matches" role="status">
            <span>{matchesText(matches, moreLabel)}</span>
            {(matches.capped || matches.total === null) && (hint ? <span>{hint}</span> : narrow.length > 0 && <span>{`For a complete answer narrow by ${narrow.join(", ")}.`}</span>)}
        </div>
    );
}

function SecHitCard({ hit, mode, onOpen, query, renderFilingLink }: {
    hit: V2FilingSearchHit;
    mode: SecSearchMode;
    onOpen: (target: SecPanelTarget) => void;
    query: string;
    renderFilingLink?: (accession: string, pin?: { blockId?: string; versionId?: string }) => React.ReactNode;
}) {
    const view = toSecHitView(hit);

    const spans = hit.match?.spans ?? [];

    const text = hit.text ?? "";

    const source = [view.form, view.filingDate && formatDay(view.filingDate), view.filename].filter(Boolean).join(" · ");

    // The relevance goes into the badge's tooltip, as on every other search (no visible score).
    const relevance = mode === "lexical" && typeof hit.score === "number" ? ` · relevance ${hit.score.toFixed(4)}` : "";

    const { blockId, versionId } = view;

    return (
        <li className="flex flex-col gap-1.5 rounded-md border p-3">
            <div className="flex flex-wrap items-center gap-2">
                {hit.match && <Badge title={`How the passage matched${relevance}`} variant="secondary">{MATCH_TYPE_LABELS[hit.match.type]}</Badge>}
                <span className="font-medium">{source}</span>
            </div>
            {spans.length > 0 ? <SpanHighlightedText spans={spans} text={text} /> : <HighlightedText query={query} text={text} />}
            <div className="flex flex-wrap items-center gap-3">
                {versionId && blockId && (
                    <Button
                        onClick={() => onOpen({ blockId, kind: "citation", title: source, versionId })}
                        size="xs"
                        type="button"
                        variant="outline"
                    >
                        <FileText />
                        Open cited passage
                    </Button>
                )}
                {view.publicUrl
                    ? (
                            <a className={linkClass} href={view.publicUrl} rel="noopener noreferrer" target="_blank">
                                <ExternalLink className="size-3" />
                                Original
                            </a>
                        )
                    : <span className="text-muted-foreground text-xs">No public copy yet</span>}
                {renderFilingLink && view.accession && renderFilingLink(view.accession, versionId && blockId ? { blockId, versionId } : undefined)}
                {versionId && blockId && (
                    <span className="text-muted-foreground text-[0.625rem]">{`version ${versionId} · block ${blockId}`}</span>
                )}
            </div>
        </li>
    );
}

/** A timed-out search's advice: a search across every filer is narrowed by a company, a company's by its filters. */
export const SEARCH_TIMEOUT_ADVICE = {
    marketWide: "A search across every filer took too long. Search one company instead (its Filings page has \"Search text\"), or try again later. A timed-out search costs no credits.",
    scoped: "Try fewer or more specific words, a form or a filed range, or try again later. A timed-out search costs no credits.",
} as const;

/**
 * The answer body (pure): every loaded page's hits, the index coverage note of the last page (`meta.index`), a notice
 * for a pending / partial page (`meta.coverage`), "No passages found" only for a complete answer with a complete
 * index, "More results" while `next_cursor` is set. An error is its state (503 `unavailable` = search not switched
 * on), never an empty list. A search without a company states its cap (`meta.index.matches`, `SearchMatchesNote`).
 */
export function SecSearchResults({
    error,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    onMore,
    onOpen,
    pages,
    query,
    renderFilingLink,
    scoped = true,
}: {
    error: unknown;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    onMore: () => void;
    onOpen: (target: SecPanelTarget) => void;
    pages: ReadonlyArray<V2FilingSearchResponse>;
    query: string;
    /** A hit's link to its filing (the market-wide search: a hit names no company). */
    renderFilingLink?: (accession: string, pin?: { blockId?: string; versionId?: string }) => React.ReactNode;
    /** False = a search without a company (the timeout advice differs). */
    scoped?: boolean;
}) {
    if (error && pages.length === 0) {
        return <SecReadinessNotice error={error} title="SEC filing search failed" titles={{ not_ready: SEC_SEARCH_OFF }} />;
    }

    if (isLoading && pages.length === 0) return <Skeleton className="h-24 w-full" />;

    const last = pages.at(-1);

    if (!last) return null;

    const hits = pages.flatMap(page => page.data);

    const searchIndex = last.meta.index ?? null;

    const mode = last.meta.mode ?? "lexical";

    // An empty part with older filings left is not a timeout: its note and "More results" go on.
    if (hits.length === 0 && !readsOlderNext(searchIndex?.matches) && searchIndex?.reasons.some(reason => reason === "search_timeout" || reason === "time_budget_reached")) {
        const since = searchIndex.matches?.complete_since;

        return (
            <Notice title={since ? `The search timed out — nothing found back to ${formatDay(since)}, older filings were not read` : "The search timed out — no results"} tone="warn">
                {scoped ? SEARCH_TIMEOUT_ADVICE.scoped : SEARCH_TIMEOUT_ADVICE.marketWide}
            </Notice>
        );
    }

    return (
        <>
            <SecReadinessNotice coverage={last.meta.coverage} />
            <SearchMatchesNote hint={searchIndex?.hint} matches={searchIndex?.matches} />
            {hits.length === 0
                ? (isSearchGenuineEmpty(last.meta.coverage, searchIndex) && <div className="text-muted-foreground">No passages found</div>)
                : (
                        <ul className="flex flex-col gap-2">
                            {hits.map((hit, index) => (
                                <SecHitCard
                                    hit={hit}
                                    key={`${hit.version_id ?? ""}:${index}`}
                                    mode={mode}
                                    onOpen={onOpen}
                                    query={query}
                                    renderFilingLink={renderFilingLink}
                                />
                            ))}
                        </ul>
                    )}
            <SearchCoverageNote coverage={searchIndex ? coverageNote(searchIndex) : { completeness: "unknown", reasons: [] }} />
            {error ? <SecReadinessNotice error={error} title="Failed to load more results" /> : null}
            {hasNextPage && (
                <Button className="self-center" disabled={isFetchingNextPage} onClick={onMore} size="sm" type="button" variant="outline">
                    {isFetchingNextPage ? "Loading…" : "More results"}
                </Button>
            )}
        </>
    );
}

function GroupedFilingCard({
    evidenceAvailable,
    group,
    onExpandAll,
    onOpen,
    onOpenEvidence,
    renderFilingLink,
    selected,
}: {
    evidenceAvailable: boolean;
    group: V2FilingGroupRow;
    onExpandAll: (accession: string) => void;
    onOpen: (target: SecPanelTarget) => void;
    onOpenEvidence: (selection: DiscoveryEvidenceSelection) => void;
    renderFilingLink?: (accession: string, pin?: { blockId?: string; versionId?: string }) => React.ReactNode;
    selected: boolean;
}) {
    const [showExtra, setShowExtra] = React.useState(false);

    const best = group.best_hit;

    const extraHits = group.hits.slice(1);

    const primaryBlock = group.target.block_ids[0] ?? best.block_ids[0];

    const pinned = group.target.status === "pinned" && Boolean(group.target.version_id && primaryBlock);

    const filerLabel = group.filer?.name ?? (group.filer?.cik ? `CIK ${group.filer.cik}` : null);

    const title = [group.form, filerLabel, group.filing_date && formatDay(group.filing_date)].filter(Boolean).join(" · ");

    const pinLabel = group.target.pin_state === "superseded"
        ? "Historical version (superseded)"
        : group.target.pin_state === "unavailable"
            ? "Pin unavailable"
            : null;

    return (
        <li
            className={cn("flex flex-col gap-2 rounded-md border p-3", selected && "border-primary bg-primary/5")}
            data-accession={group.accession}
        >
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{title || group.accession}</span>
                <Badge variant="outline">{`${group.matched_units} ${group.matched_units === 1 ? "passage" : "passages"}`}</Badge>
                {best.exhibit_type && <Badge variant="secondary">{best.exhibit_type}</Badge>}
                {best.section.status === "verified" && (best.section.title || best.section.item) && (
                    <Badge variant="outline">{best.section.title ?? `Item ${best.section.item}`}</Badge>
                )}
                <Badge variant="secondary">{MATCH_TYPE_LABELS[best.match.type]}</Badge>
                {pinLabel && <Badge variant="outline">{pinLabel}</Badge>}
                <span className="text-muted-foreground font-mono text-xs">{best.filename}</span>
            </div>

            <SpanHighlightedText spans={best.match.spans} text={best.text} />

            <div className="flex flex-wrap items-center gap-3 text-xs">
                {pinned && (
                    <Button
                        onClick={() => onOpen({
                            blockId: primaryBlock,
                            kind: "citation",
                            title: [group.form, best.filename].filter(Boolean).join(" · "),
                            versionId: group.target.version_id,
                        })}
                        size="xs"
                        type="button"
                        variant="outline"
                    >
                        <FileText />
                        Open cited passage
                    </Button>
                )}

                {pinned
                    ? (
                            <Link
                                className={cn("text-primary", linkClass)}
                                params={{ accession: group.accession }}
                                search={{ block: primaryBlock, version: group.target.version_id }}
                                to="/filings/$accession"
                            >
                                <ExternalLink className="size-3" />
                                {`Open ${best.filename} (${primaryBlock})`}
                            </Link>
                        )
                    : (
                            <span className="text-muted-foreground">
                                {group.target.reason ? `Fallback (${group.target.reason.replaceAll("_", " ")})` : "Fallback to filing"}
                            </span>
                        )}

                {group.target.source_url
                    ? (
                            <a className={linkClass} href={group.target.source_url} rel="noopener noreferrer" target="_blank">
                                <ExternalLink className="size-3" />
                                Original
                            </a>
                        )
                    : <span className="text-muted-foreground">No public copy yet</span>}

                {renderFilingLink && renderFilingLink(group.accession, pinned ? { blockId: primaryBlock, versionId: group.target.version_id } : undefined)}

                {extraHits.length > 0 && (
                    <Button onClick={() => setShowExtra(value => !value)} size="xs" type="button" variant="ghost">
                        <ChevronDown className={cn("size-3 transition-transform", !showExtra && "-rotate-90")} />
                        {showExtra ? "Hide extra passages" : `Show ${extraHits.length} more loaded`}
                    </Button>
                )}

                {group.more_hits > 0 && (
                    <Button
                        onClick={() => onExpandAll(group.accession)}
                        size="xs"
                        title={searchBaseCostText("searchFilingGroups")}
                        type="button"
                        variant="outline"
                    >
                        {`Load ${group.more_hits_is_lower_bound ? `${group.more_hits}+` : group.more_hits} more passages`}
                    </Button>
                )}

                {evidenceAvailable && (
                    <Button
                        onClick={() => onOpenEvidence({
                            accession: group.accession,
                            blockId: primaryBlock,
                            filename: best.filename,
                            title: title || group.accession,
                            versionId: group.target.version_id,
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
                    {extraHits.map((hit, index) => {
                        const hitBlock = hit.block_ids[0];

                        return (
                            <li className="flex flex-col gap-1 text-xs" key={`${hit.version_id}:${hit.unit_id}:${index}`}>
                                <div className="text-muted-foreground flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono">{hit.filename}</span>
                                    {hit.exhibit_type && <Badge variant="secondary">{hit.exhibit_type}</Badge>}
                                    {hitBlock && <span className="tabular-nums">{hitBlock}</span>}
                                </div>
                                <SpanHighlightedText spans={hit.match.spans} text={hit.text} />
                                {hitBlock && (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Button
                                            onClick={() => onOpen({ blockId: hitBlock, kind: "citation", title: hit.filename, versionId: hit.version_id })}
                                            size="xs"
                                            type="button"
                                            variant="ghost"
                                        >
                                            Open cited passage
                                        </Button>
                                        <Link
                                            className={cn("text-primary", linkClass)}
                                            params={{ accession: group.accession }}
                                            search={{ block: hitBlock, version: hit.version_id }}
                                            to="/filings/$accession"
                                        >
                                            {`Open ${hit.filename} (${hitBlock})`}
                                        </Link>
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </li>
    );
}

function GroupedSecSearchResults({
    error,
    evidenceAvailable,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    onExpandAll,
    onMore,
    onOpen,
    onOpenEvidence,
    pages,
    renderFilingLink,
    selectedAccession,
}: {
    error: unknown;
    evidenceAvailable: boolean;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    onExpandAll: (accession: string) => void;
    onMore: () => void;
    onOpen: (target: SecPanelTarget) => void;
    onOpenEvidence: (selection: DiscoveryEvidenceSelection) => void;
    pages: ReadonlyArray<V2FilingGroupSearchResponse>;
    renderFilingLink?: (accession: string, pin?: { blockId?: string; versionId?: string }) => React.ReactNode;
    selectedAccession: null | string;
}) {
    if (error && pages.length === 0) {
        const kind = classifyDiscoveryError(error);

        const message = error instanceof Error ? error.message : "Grouped SEC filing search failed.";

        if (kind === "rate_limited") return <Notice badge="Rate limited" title="Too many discovery requests">{message}</Notice>;

        if (kind === "plan_required") return <Notice badge="Plan" title="Your plan does not include grouped filing search">{message}</Notice>;

        if (kind === "insufficient_credits") return <Notice badge="Credits" title="Not enough credits for grouped filing search">{message}</Notice>;

        if (kind === "forbidden" || kind === "missing_api_key") return <Notice badge="Access" title="Access required for grouped filing search">{message}</Notice>;

        if (kind === "cursor_mismatch") return <Notice badge="Expired cursor" title="Search cursor expired — submit again to reload">{message}</Notice>;

        return <SecReadinessNotice error={error} title="Grouped SEC filing search failed" titles={{ not_ready: SEC_SEARCH_OFF }} />;
    }

    if (isLoading && pages.length === 0) return <Skeleton className="h-24 w-full" />;

    const last = pages.at(-1);

    if (!last) return null;

    const groups = pages.flatMap(page => page.data);

    const searchIndex = last.meta.index ?? null;

    return (
        <div className="flex flex-col gap-2">
            <SecReadinessNotice coverage={last.meta.coverage} />
            {groups.length === 0
                ? (isSearchGenuineEmpty(last.meta.coverage, searchIndex ? { completeness: searchIndex.completeness } : null) && (
                        <div className="text-muted-foreground">No matching filings found</div>
                    ))
                : (
                        <ul className="flex flex-col gap-2">
                            {groups.map(group => (
                                <GroupedFilingCard
                                    evidenceAvailable={evidenceAvailable}
                                    group={group}
                                    key={group.accession}
                                    onExpandAll={onExpandAll}
                                    onOpen={onOpen}
                                    onOpenEvidence={onOpenEvidence}
                                    renderFilingLink={renderFilingLink}
                                    selected={selectedAccession === group.accession}
                                />
                            ))}
                        </ul>
                    )}
            {/* The grouped index types `order` as any string; the values are the flat search's. */}
            {readsOlderNext(searchIndex?.matches as V2FilingSearchMatches) && <SearchMatchesNote hint={searchIndex?.hint} matches={searchIndex?.matches as V2FilingSearchMatches} moreLabel="More filings" />}
            <SearchCoverageNote coverage={searchIndex ? coverageNote(searchIndex) : { completeness: "unknown", reasons: [] }} />
            {hasNextPage && (
                <Button className="self-center" disabled={isFetchingNextPage} onClick={onMore} size="sm" type="button" variant="outline">
                    {isFetchingNextPage ? "Loading…" : "More filings"}
                </Button>
            )}
        </div>
    );
}

/** The search box's label without a symbol: every filer's filings (`/filings`), else a box waiting for a symbol. */
const searchLabelUnscoped = (marketWide: boolean) => (marketWide ? "Search every filer's SEC filings" : "Search SEC filings");

/**
 * SEC filing search (`/v1/search/filings/grouped` or `/v1/search/filings`): keywords (`lexical`, default) or exact
 * text (`literal`, + "Match case"), with form, section items, exhibit types, filing-date range, and optional direct
 * accession. Every draft control — query, filters, mode, Match case, and grouped/flat view — applies ONLY on explicit
 * Search submit (never auto-dispatches on toggle, focus, restore, or URL change).
 */
export function SecFilingSearch({
    alertsEnabled,
    controllerRef,
    defaultView,
    filters: committedFilters,
    liveSignal,
    marketWide = false,
    onFiltersChange,
    onOpen,
    onOpenAlertEditor,
    onSubmittedChange,
    renderFilingLink,
    symbol,
}: {
    alertsEnabled?: boolean;
    controllerRef?: React.RefObject<null | SecFilingSearchController>;
    defaultView?: SecSearchViewMode;
    filters?: SecSearchFilters;
    /** Optional observation of the page's already-mounted live filings feed (never opens a socket). */
    liveSignal?: LiveFilingsSignal;
    marketWide?: boolean;
    onFiltersChange?: (filters: SecSearchFilters) => void;
    onOpen: (target: SecPanelTarget) => void;
    onOpenAlertEditor?: React.ComponentProps<typeof DiscoveryPresetBar>["onOpenAlertEditor"];
    onSubmittedChange?: (submitted: null | SecSearchSubmittedState) => void;
    renderFilingLink?: (accession: string, pin?: { blockId?: string; versionId?: string }) => React.ReactNode;
    symbol: string;
}) {
    const queryClient = React.useContext(QueryClientContext);

    const apiKeyUpdatedAt = useApiKeyStore(state => state.apiKeyUpdatedAt);

    const groupedAvailable = isDiscoveryOperationAvailable("searchFilingGroups");

    const evidenceAvailable = isDiscoveryOperationAvailable("getDiscoveryEvidence");

    const initialView: SecSearchViewMode = defaultView && (defaultView === "flat" || groupedAvailable)
        ? defaultView
        : (groupedAvailable ? "grouped" : "flat");

    const [draft, setDraft] = React.useState("");

    const [modeDraft, setModeDraft] = React.useState<SecSearchMode>("lexical");

    const [matchCaseDraft, setMatchCaseDraft] = React.useState(true);

    const [viewDraft, setViewDraft] = React.useState<SecSearchViewMode>(initialView);

    const [filterDraft, setFilterDraft] = React.useState<SecSearchFilters>(committedFilters ?? {});

    // Submitted state: ONLY updated on explicit Search submit (never on mode/case/filter/view draft edits).
    const [submitted, setSubmitted] = React.useState<null | SecSearchSubmittedState>(null);

    const [expandedAccession, setExpandedAccession] = React.useState<null | string>(null);

    const [evidenceSelection, setEvidenceSelection] = React.useState<DiscoveryEvidenceSelection | null>(null);

    const [staleNotice, setStaleNotice] = React.useState<null | string>(null);

    const liveSignalRef = React.useRef<LiveFilingsSignal | undefined>(liveSignal);

    React.useEffect(() => {
        liveSignalRef.current = liveSignal;
    }, [liveSignal]);

    const [liveBaseline, setLiveBaseline] = React.useState<LiveFilingsStalenessBaseline>(() => snapshotLiveFilingsBaseline(liveSignal));

    const prevKeyStamp = React.useRef(apiKeyUpdatedAt);

    React.useEffect(() => {
        if (prevKeyStamp.current === apiKeyUpdatedAt) return;

        prevKeyStamp.current = apiKeyUpdatedAt;

        setSubmitted(null);

        setEvidenceSelection(null);

        setExpandedAccession(null);

        setStaleNotice(null);

        setLiveBaseline(snapshotLiveFilingsBaseline(undefined));

        if (queryClient) void invalidateDiscoveryQueries(queryClient);
    }, [apiKeyUpdatedAt, queryClient]);

    React.useEffect(() => {
        onSubmittedChange?.(submitted);
    }, [onSubmittedChange, submitted]);

    const scoped = symbol.trim().length > 0;

    const draftFilters = cleanFilters(filterDraft);

    const accessionInvalid = Boolean(draftFilters.accession && !ACCESSION_RE.test(draftFilters.accession));

    const submit = React.useCallback(
        (trimmed: string, overrideAccession?: string) => {
            const original = overrideAccession ? submitted : null;

            const nextFilters = original ? { ...original.filters, accession: overrideAccession } : cleanFilters(filterDraft);

            if (nextFilters.accession && !ACCESSION_RE.test(nextFilters.accession)) return;

            const nextView: SecSearchViewMode = groupedAvailable && viewDraft === "grouped" ? "grouped" : "flat";

            const nextSubmitted: SecSearchSubmittedState = {
                caseSensitive: original?.caseSensitive ?? matchCaseDraft,
                filters: nextFilters,
                mode: original?.mode ?? modeDraft,
                query: trimmed,
                view: original?.view ?? nextView,
            };

            setSubmitted(nextSubmitted);

            setExpandedAccession(overrideAccession ?? null);

            setStaleNotice(null);

            setLiveBaseline(snapshotLiveFilingsBaseline(liveSignalRef.current));

            onFiltersChange?.(nextFilters);
        },
        [filterDraft, groupedAvailable, matchCaseDraft, modeDraft, onFiltersChange, submitted, viewDraft],
    );

    React.useImperativeHandle(
        controllerRef,
        () => ({
            markStale: (reason?: string) => {
                setStaleNotice(reason ?? "Newer SEC filings may be available. Click Refresh to re-run this search.");
            },
            restoreFilters: (next) => {
                if (next.query !== undefined) setDraft(next.query);

                if (next.filters !== undefined) setFilterDraft(next.filters);

                if (next.mode !== undefined) setModeDraft(next.mode);

                if (next.caseSensitive !== undefined) setMatchCaseDraft(next.caseSensitive);

                if (next.view !== undefined) setViewDraft(groupedAvailable && next.view === "grouped" ? "grouped" : "flat");

                setStaleNotice(null);
            },
            submitCurrent: () => {
                const trimmed = draft.trim();

                if (trimmed.length >= 2) submit(trimmed);
            },
        }),
        [draft, groupedAvailable, submit],
    );

    const groupedEnabled = Boolean(submitted && submitted.view === "grouped" && (scoped || marketWide));

    const flatEnabled = Boolean(submitted && submitted.view === "flat" && (scoped || marketWide));

    // Mutually exclusive: a grouped submit NEVER also issues a legacy flat search.
    const groupedResult = useV2FilingGroupsInfinite({
        accession: expandedAccession ?? submitted?.filters.accession,
        caseSensitive: submitted?.mode === "literal" ? submitted.caseSensitive : undefined,
        enabled: groupedEnabled,
        exhibitType: submitted?.filters.exhibitType,
        filedFrom: submitted?.filters.from,
        filedTo: submitted?.filters.to,
        form: submitted?.filters.form,
        item: submitted?.filters.item,
        limit: GROUPED_SEARCH_LIMIT,
        mode: submitted?.mode ?? "lexical",
        q: groupedEnabled && submitted ? submitted.query : "",
        symbol: scoped ? symbol.trim() : undefined,
    });

    const flatResult = useV2FilingSearchInfinite({
        caseSensitive: submitted?.mode === "literal" ? submitted.caseSensitive : undefined,
        exhibitType: submitted?.filters.exhibitType,
        form: submitted?.filters.form,
        from: submitted?.filters.from,
        item: submitted?.filters.item,
        limit: SEARCH_LIMIT,
        marketWide,
        mode: submitted?.mode ?? "lexical",
        q: flatEnabled && submitted ? submitted.query : "",
        symbol,
        to: submitted?.filters.to,
    });

    React.useEffect(() => {
        if (!submitted || !liveSignal?.enabled) return;

        const decision = evaluateLiveFilingsStaleness(
            liveSignal,
            liveBaseline,
            submitted.filters,
            scoped ? symbol.trim() : undefined,
        );

        if (decision.kind === "stale") setStaleNotice(decision.reason);
    }, [liveBaseline, liveSignal, scoped, submitted, symbol]);

    const refreshSubmitted = React.useCallback(() => {
        if (!submitted) return;

        setStaleNotice(null);

        setLiveBaseline(snapshotLiveFilingsBaseline(liveSignalRef.current));

        if (submitted.view === "grouped") void groupedResult.refetch();
        else void flatResult.refetch();
    }, [flatResult, groupedResult, submitted]);

    React.useEffect(() => {
        if (!groupedResult.error) return;

        const kind = classifyDiscoveryError(groupedResult.error);

        if (kind === "forbidden" || kind === "missing_api_key") {
            setEvidenceSelection(null);

            if (queryClient) void invalidateDiscoveryQueries(queryClient);
        }
    }, [groupedResult.error, queryClient]);

    const isFetching = groupedEnabled ? groupedResult.isFetching : flatEnabled ? flatResult.isFetching : false;

    const label = scoped ? `Search ${symbol.trim()}'s SEC filings` : searchLabelUnscoped(marketWide);

    const setFilter = (patch: SecSearchFilters) => setFilterDraft(prev => ({ ...prev, ...patch }));

    const activeFilters = [
        draftFilters.form,
        draftFilters.item,
        draftFilters.exhibitType,
        draftFilters.accession,
        draftFilters.from ?? draftFilters.to,
    ].filter(Boolean).length;

    const activeCostOp = groupedAvailable && viewDraft === "grouped" ? "searchFilingGroups" : "searchFilings";

    return (
        <section className="flex flex-col gap-2 rounded-md border p-3">
            <SearchQueryForm
                busy={isFetching}
                canSubmit={(scoped || marketWide) && !accessionInvalid}
                label={label}
                onClear={() => {
                    setSubmitted(null);

                    setEvidenceSelection(null);

                    setExpandedAccession(null);
                }}
                onSubmit={trimmed => submit(trimmed)}
                onValueChange={setDraft}
                placeholder={`${label} — e.g. supply chain risk`}
                value={draft}
            >
                <FilterBar activeCount={activeFilters} label="Search filters" onReset={() => setFilterDraft({})}>
                    <FilterField label="Form">
                        {id => (
                            <Input
                                aria-label="Form"
                                className="w-full"
                                id={id}
                                maxLength={20}
                                onChange={event => setFilter({ form: event.target.value })}
                                placeholder="e.g. 10-K"
                                value={filterDraft.form ?? ""}
                            />
                        )}
                    </FilterField>
                    <FilterField label="Section items">
                        {id => (
                            <Input
                                aria-label="Section items"
                                className="w-full"
                                id={id}
                                maxLength={200}
                                onChange={event => setFilter({ item: event.target.value })}
                                placeholder="e.g. 1A,7"
                                title="Section ids, comma list"
                                value={filterDraft.item ?? ""}
                            />
                        )}
                    </FilterField>
                    <FilterField label="Exhibits">
                        {id => (
                            <Input
                                aria-label="Exhibit types"
                                className="w-full"
                                id={id}
                                maxLength={200}
                                onChange={event => setFilter({ exhibitType: event.target.value })}
                                placeholder="e.g. EX-21.1"
                                title="Exhibit document types, comma list (EX-21.1 subsidiaries, EX-10.1 a material contract): only those exhibits are searched, and the search is never capped"
                                value={filterDraft.exhibitType ?? ""}
                            />
                        )}
                    </FilterField>
                    <FilterField label="Filed" span={2}>
                        <DayRange from={filterDraft.from} labels={{ from: "Search filed from", to: "Search filed to" }} onChange={setFilter} to={filterDraft.to} />
                    </FilterField>
                    {groupedAvailable && (
                        <FilterField label="Accession">
                            {id => (
                                <Input
                                    aria-invalid={accessionInvalid}
                                    aria-label="Direct accession"
                                    className="w-full font-mono text-xs"
                                    id={id}
                                    maxLength={20}
                                    onChange={event => setFilter({ accession: event.target.value })}
                                    placeholder="0000320193-25-000079"
                                    value={filterDraft.accession ?? ""}
                                />
                            )}
                        </FilterField>
                    )}
                </FilterBar>
            </SearchQueryForm>

            <div className="flex flex-wrap items-center gap-1">
                {groupedAvailable && (
                    <>
                        <SearchChip onClick={() => setViewDraft("grouped")} pressed={viewDraft === "grouped"}>Grouped by filing</SearchChip>
                        <SearchChip onClick={() => setViewDraft("flat")} pressed={viewDraft === "flat"}>Flat passages</SearchChip>
                    </>
                )}
                <SearchModeChips mode={modeDraft} onModeChange={setModeDraft} />
                {modeDraft === "literal" && (
                    <SearchChip onClick={() => setMatchCaseDraft(value => !value)} pressed={matchCaseDraft}>Match case</SearchChip>
                )}
                <SearchCostNote operationId={activeCostOp}>. No charge if there are no hits and no lexical index coverage. Filters apply on Search.</SearchCostNote>
            </div>

            {accessionInvalid && (
                <Notice badge="Invalid ID" title="Accession must match 0000000000-00-000000">
                    Clear or correct the Accession filter before running Search.
                </Notice>
            )}

            <DiscoveryPresetBar
                alertsEnabled={alertsEnabled}
                current={{
                    filter: {
                        accession: draftFilters.accession && ACCESSION_RE.test(draftFilters.accession) ? draftFilters.accession : undefined,
                        caseSensitive: matchCaseDraft,
                        companyScope: scoped ? { companies: [symbol.trim()], mode: "explicit" } : { mode: "all" },
                        dateRange: draftFilters.from || draftFilters.to
                            ? { from: draftFilters.from, kind: "absolute", to: draftFilters.to }
                            : { kind: "none" },
                        exhibitType: draftFilters.exhibitType,
                        form: draftFilters.form,
                        item: draftFilters.item,
                        mode: modeDraft,
                        q: draft,
                        view: viewDraft,
                    },
                    surface: "filings",
                }}
                invalidOwner={accessionInvalid}
                onOpenAlertEditor={onOpenAlertEditor}
                onRestore={(preset) => {
                    const checked = revalidatePresetForRestore(preset);

                    if (!checked.ok || checked.surface !== "filings") return;

                    const next = checked.restored;

                    setDraft(next.query);

                    setFilterDraft(next.filters);

                    setModeDraft(next.mode);

                    setMatchCaseDraft(next.caseSensitive);

                    setViewDraft(groupedAvailable && next.view === "grouped" ? "grouped" : "flat");

                    setStaleNotice(null);
                }}
            />

            {staleNotice && (
                <Notice
                    action={(
                        <div className="flex items-center gap-1.5">
                            <Button disabled={isFetching} onClick={refreshSubmitted} size="xs" type="button">Refresh results</Button>
                            <Button
                                onClick={() => {
                                    setStaleNotice(null);

                                    if (liveSignalRef.current) {
                                        setLiveBaseline(snapshotLiveFilingsBaseline(liveSignalRef.current));
                                    }
                                }}
                                size="xs"
                                type="button"
                                variant="ghost"
                            >
                                Dismiss
                            </Button>
                        </div>
                    )}
                    badge="Stale"
                    title="Results may be outdated"
                >
                    {staleNotice}
                </Notice>
            )}

            {submitted && (
                <div className={cn("grid gap-4", evidenceSelection && "lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]")}>
                    <div className="flex min-w-0 flex-col gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-muted-foreground text-xs">{SEC_SEARCH_LEAD}</div>
                            <Button disabled={isFetching} onClick={refreshSubmitted} size="xs" type="button" variant="outline">
                                Refresh
                            </Button>
                        </div>
                        {submitted.view === "grouped"
                            ? (
                                    <GroupedSecSearchResults
                                        error={groupedResult.error}
                                        evidenceAvailable={evidenceAvailable}
                                        hasNextPage={groupedResult.hasNextPage}
                                        isFetchingNextPage={groupedResult.isFetchingNextPage}
                                        isLoading={groupedResult.isFetching}
                                        onExpandAll={accession => submit(submitted.query, accession)}
                                        onMore={() => void groupedResult.fetchNextPage()}
                                        onOpen={onOpen}
                                        onOpenEvidence={sel => setEvidenceSelection({ ...sel, q: submitted.query })}
                                        pages={groupedResult.data?.pages ?? []}
                                        renderFilingLink={renderFilingLink}
                                        selectedAccession={evidenceSelection?.accession ?? null}
                                    />
                                )
                            : (
                                    <SecSearchResults
                                        error={flatResult.error}
                                        hasNextPage={flatResult.hasNextPage}
                                        isFetchingNextPage={flatResult.isFetchingNextPage}
                                        isLoading={flatResult.isFetching}
                                        onMore={() => void flatResult.fetchNextPage()}
                                        onOpen={onOpen}
                                        pages={flatResult.data?.pages ?? []}
                                        query={submitted.query}
                                        renderFilingLink={renderFilingLink}
                                        scoped={scoped}
                                    />
                                )}
                    </div>

                    {evidenceSelection && (
                        <DiscoveryEvidencePreview
                            key={`${evidenceSelection.accession ?? ""}:${evidenceSelection.blockId ?? ""}`}
                            onClose={() => setEvidenceSelection(null)}
                            onOpenCitation={onOpen}
                            selection={evidenceSelection}
                        />
                    )}
                </div>
            )}
        </section>
    );
}

/** The filters as sent: trimmed, an empty value dropped (the plain search sends none). */
export function cleanFilters(filters: SecSearchFilters): SecSearchFilters {
    const clean = (value: string | undefined) => value?.trim() || undefined;

    return {
        accession: clean(filters.accession),
        exhibitType: clean(filters.exhibitType),
        form: clean(filters.form),
        from: clean(filters.from),
        item: clean(filters.item),
        to: clean(filters.to),
    };
}
