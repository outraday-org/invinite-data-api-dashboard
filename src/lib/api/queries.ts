import type { InfiniteData, QueryClient, UseQueryOptions } from "@tanstack/react-query";

import { keepPreviousData, useInfiniteQuery, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";

import type { AlertPersonField, AlertPersonFold } from "@/lib/alerts/alert-person-options";
import type { PointInTime, PointInTimeSelection } from "@/lib/api/financial-history";
import type { AssetGroupCategory } from "@/lib/earnings/documents";
import type { ValueLookup } from "@/lib/financials/value-ref";
import type { SecState } from "@/lib/sec/readiness";

import { INSIDER_TRADES_CAP, MANAGERS_CAP, managersOfHolders, mergePeople, ownersOfTrades } from "@/lib/alerts/alert-person-options";
import { exclusivePointInTime, filingAccession, matchesFactSelector, matchesIpoSelector, matchesPointInTime, requireHistoricalEcho } from "@/lib/api/financial-history";
import { deniedAvailability } from "@/lib/earnings/event-availability";
import { LIVE_MEMBERSHIP_MAX_AGE_MS } from "@/lib/earnings/live-membership";
import { debtSchedulePendingRefetch } from "@/lib/financials/debt-schedules";
import { sourceInScope } from "@/lib/financials/value-ref";
import { isInstrumentId, isSymbolParam, parseInstrumentIdList } from "@/lib/instruments";
import { marketWindowAnchor, marketWindowBounds, marketWindowProblem, newsSearchWindowProblem } from "@/lib/news/market-window";
import { isOpenExport } from "@/lib/sec/bulk";
import { secErrorState, v2CoverageState } from "@/lib/sec/readiness";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

import type { BulkFilesQuery } from "./bulk-requests";
import type {
    DiscoveryEvidenceInput,
    DiscoveryFilingGroupsInput,
    DiscoveryTranscriptGroupsInput,
} from "./discovery";
import type { GuidanceKindFilter } from "./guidance-contract";
import type {
    Alert,
    AlertEvent,
    AlertEventsResponse,
    AlertEventType,
    AlertsListResponse,
    AlertStatus,
    AlertTemplatesResponse,
    AlertType,
    AlertUser,
    AlertUserDefaults,
    AlertUsersListResponse,
    AlertUserStatus,
    BulkExport,
    BulkExportsResponse,
    BulkFilesResponse,
    CompanyFiscalPeriod,
    FinancialFilingBasis,
    FinancialFilingPeriod,
    FinancialFilingsResponse,
    FiscalPeriodType,
    InsiderPositionDetailResponse,
    InsiderPositionListFilters,
    InsiderPositionObservationsResponse,
    InsiderPositionsResponse,
    InsiderPositionStateFilter,
    Script,
    ScriptsListResponse,
    ScriptVersionsResponse,
    SearchMode,
    SecSearchMode,
    StatementType,
    V2ActiveFilter,
    V2AlertTypeCatalogResponse,
    V2AnnouncementsResponse,
    V2AnnouncementsSort,
    V2ApiStatus,
    V2AsReportedDetailedResponse,
    V2AudioResponse,
    V2BeneficialOwnershipResponse,
    V2BeneficialOwnershipType,
    V2CagrExpansion,
    V2CagrHorizon,
    V2CagrResponse,
    V2CompaniesResponse,
    V2CompaniesSort,
    V2CompanyExpand,
    V2CompanyResponse,
    V2DatasetsResponse,
    V2DateKind,
    V2DebtSchedulePeriod,
    V2DebtSchedulesResponse,
    V2DiscoveryEvidenceResponse,
    V2DisplaySign,
    V2DividendsResponse,
    V2DividendsSort,
    V2DividendSummary,
    V2DividendTypeCatalogResponse,
    V2DocumentFigureResponse,
    V2DocumentKindCatalogResponse,
    V2DocumentSectionsResponse,
    V2DocumentVersionResponse,
    V2Event,
    V2EventComparisonResponse,
    V2EventOutlineResponse,
    V2EventsResponse,
    V2EventsSort,
    V2EventStatsResponse,
    V2EventStatus,
    V2EventType,
    V2EventTypeCatalogResponse,
    V2ExchangeCatalogResponse,
    V2FactPlacesResponse,
    V2FactPlaceStatus,
    V2FactResponse,
    V2FilerExpand,
    V2FilerHoldingChangesResponse,
    V2FilerHoldingsResponse,
    V2FilerPhase,
    V2FilerResponse,
    V2FilersResponse,
    V2FilersSort,
    V2FilingDetailResponse,
    V2FilingExpand,
    V2FilingFactsResponse,
    V2FilingGroupSearchResponse,
    V2FilingHoldingsResponse,
    V2FilingItemCatalogResponse,
    V2FilingNotesResponse,
    V2FilingSearchResponse,
    V2FilingsResponse,
    V2FilingsSort,
    V2FinancialsBasis,
    V2FinancialsView,
    V2FinancialVintagesResponse,
    V2FormCatalogResponse,
    V2Fund,
    V2FundExpand,
    V2FundPositionsResponse,
    V2FundsResponse,
    V2FundsSort,
    V2FundStructure,
    V2FundType,
    V2FundWeightsResponse,
    V2GrowthBasis,
    V2GrowthResponse,
    V2GuidanceBasis,
    V2GuidancePeriodKind,
    V2GuidanceResponse,
    V2HaltReasonCatalogResponse,
    V2HolderChangesResponse,
    V2HolderChangeType,
    V2HolderComparison,
    V2HoldersInstruments,
    V2HolderSource,
    V2HoldersResponse,
    V2IndicatorCatalogResponse,
    V2InsiderHoldingsResponse,
    V2InsiderHoldingsSort,
    V2InsiderSaleNoticesResponse,
    V2InsiderSide,
    V2InsiderTradeDetail,
    V2InsiderTradesResponse,
    V2InsiderTradesSort,
    V2InsiderTransactionCodeCatalogResponse,
    V2Instrument,
    V2InstrumentsResponse,
    V2InstrumentsSort,
    V2InstrumentType,
    V2InvestorDocumentResponse,
    V2InvestorDocumentSearchResponse,
    V2InvestorDocumentsResponse,
    V2InvestorDocumentsSort,
    V2IpoDetail,
    V2IpoFinancialBasis,
    V2IpoFinancials,
    V2IpoFinancialStatement,
    V2IposResponse,
    V2IposSort,
    V2IpoStage,
    V2KpiCatalogResponse,
    V2KpiSeriesResponse,
    V2KpisResponse,
    V2Licensing,
    V2LiveAudioResponse,
    V2MappingRulesResponse,
    V2MarketHolidaysResponse,
    V2MarketHolidaysSort,
    V2Me,
    V2MetricCatalogResponse,
    V2NewsItem,
    V2NewsKindCatalogResponse,
    V2NewsListResponse,
    V2NewsSearchField,
    V2NewsSearchResponse,
    V2NewsSort,
    V2NewsText,
    V2NonGaapResponse,
    V2NoteDetailResponse,
    V2NoteDiffResponse,
    V2NoteLevel,
    V2NotesResponse,
    V2NoteTopicCatalogResponse,
    V2OfferingDetail,
    V2OfferingsResponse,
    V2ParticipantsResponse,
    V2PeopleResponse,
    V2PeopleSort,
    V2Person,
    V2PersonRole,
    V2PressReleaseResponse,
    V2PriceAttributionResponse,
    V2ProsodyResponse,
    V2ProsodySection,
    V2QaResponse,
    V2RatioCategory,
    V2RatiosResponse,
    V2ReviewChainResponse,
    V2ReviewDirection,
    V2SectionCatalogResponse,
    V2SectionOutline,
    V2SectorCatalogResponse,
    V2SegmentsDetailedResponse,
    V2SegmentsResponse,
    V2SlidesInclude,
    V2SlidesResponse,
    V2SplitsResponse,
    V2SplitsSort,
    V2StatementsResponse,
    V2TranscriptDiffResponse,
    V2TranscriptGroupSearchResponse,
    V2TranscriptLayer,
    V2TranscriptResponse,
    V2TranscriptSearchResponse,
    V2TranscriptSearchType,
    V2TranscriptSplit,
    V2TranscriptTextResponse,
    V2TranscriptVersionsResponse,
    V2Usage,
    V2XbrlConceptKind,
    V2XbrlConceptsResponse,
    V2XbrlDimensionsFilter,
    V2XbrlDuration,
    V2XbrlFactsResponse,
    V2XbrlSelect,
    Webhook,
    WebhookDeliveriesResponse,
    WebhooksListResponse,
} from "./types";

import {
    discoveryEvidenceQueryKey,
    discoveryFilingGroupsQueryKey,
    discoveryTranscriptGroupsQueryKey,
    isDiscoveryOperationAvailable,
} from "./discovery";
import { ApiRequestError, errorDescription, fromSerialized, isUnauthorized, rethrowApiError, retrySearchTimeoutOnce, retryUnlessApiError, SEARCH_RETRY_DELAY_MS } from "./errors";
import { GUIDANCE_CONTRACT_STAMP, GUIDANCE_KEY_ROOT } from "./guidance-contract";
import { indicatorCatalogProgress } from "./indicator-catalog-pagination";
import { fileRequests, requestsOf } from "./request-meta";
import { FINANCIAL_CONTRACT_PIN } from "./request-middleware";
import {
    getAlertTypeCatalog,
    getApiBaseUrl,
    getApiLicensing,
    getApiStatus,
    getCompanies,
    getCompanyFiscalPeriods,
    getDividendTypeCatalog,
    getDocumentKindCatalog,
    getEventTypeCatalog,
    getExchangeCatalog,
    getFilerHoldingChanges,
    getFilerHoldings,
    getFilingItemCatalog,
    getFinancialFilings,
    getFinancialVintages,
    getFormCatalog,
    getFund,
    getFundPositions,
    getFunds,
    getFundWeights,
    getHaltReasonCatalog,
    getHolderChanges,
    getHolders,
    getIndicatorCatalog,
    getInsiderPosition,
    getInsiderTrade,
    getInsiderTransactionCodeCatalog,
    getInstrument,
    getInstruments,
    getIpo,
    getIpoFinancials,
    getKpiCatalog,
    getMappingRules,
    getMe,
    getMetricCatalog,
    getMyUsage,
    getNewsKindCatalog,
    getOffering,
    getSectionCatalog,
    getSectorCatalog,
    getV2Announcements,
    getV2AnnouncementsList,
    getV2AsReported,
    getV2AsReportedDetailed,
    getV2AsReportedPresentation,
    getV2Audio,
    getV2BeneficialOwnership,
    getV2Cagr,
    getV2Company,
    getV2Datasets,
    getV2DebtSchedules,
    getV2DiscoveryEvidence,
    getV2Dividends,
    getV2DividendSummary,
    getV2DocumentFigure,
    getV2DocumentSections,
    getV2DocumentVersion,
    getV2Event,
    getV2EventComparison,
    getV2EventOutline,
    getV2Events,
    getV2EventStats,
    getV2Fact,
    getV2FactPlaces,
    getV2Filer,
    getV2Filers,
    getV2Filing,
    getV2FilingFacts,
    getV2FilingGroups,
    getV2FilingHoldings,
    getV2FilingNotes,
    getV2Filings,
    getV2FilingSearch,
    getV2Growth,
    getV2Guidance,
    getV2InsiderHoldings,
    getV2InsiderSaleNotices,
    getV2InsiderTrades,
    getV2InvestorDocument,
    getV2InvestorDocuments,
    getV2InvestorDocumentSearch,
    getV2Ipos,
    getV2Kpis,
    getV2KpiSeries,
    getV2LiveAudio,
    getV2MarketHolidays,
    getV2News,
    getV2NewsItem,
    getV2NewsSearch,
    getV2NewsText,
    getV2NonGaap,
    getV2Note,
    getV2NoteDiff,
    getV2Notes,
    getV2NoteTopicCatalog,
    getV2Offerings,
    getV2Participants,
    getV2People,
    getV2Person,
    getV2PersonParticipations,
    getV2PressRelease,
    getV2PriceAttribution,
    getV2Prosody,
    getV2Qa,
    getV2Ratios,
    getV2ReviewChain,
    getV2Segments,
    getV2SegmentsDetailed,
    getV2Slides,
    getV2Splits,
    getV2Standardized,
    getV2StandardizedDetailed,
    getV2StandardizedPresentation,
    getV2Transcript,
    getV2TranscriptDiff,
    getV2TranscriptGroups,
    getV2TranscriptSearch,
    getV2TranscriptText,
    getV2TranscriptVersions,
    getV2XbrlConcepts,
    getV2XbrlFacts,
    listInsiderPositionObservations,
    listInsiderPositions,
} from "./server-functions";
import { getAlertUser, getAlertUserDefaults, listAlertUsers } from "./server-functions-alert-users";
import {
    getAlert,
    getAlertEvent,
    listAlertEvents,
    listAlertEventsForAlert,
    listAlerts,
    listAlertTemplates,
} from "./server-functions-alerts";
import { getBulkExport, getBulkExports, getBulkFiles } from "./server-functions-bulk";
import { getScript, listScripts, listScriptVersions } from "./server-functions-scripts";
import { getWebhook, listWebhookDeliveries, listWebhooks } from "./server-functions-webhooks";
import { useAutoLoadPages } from "./use-auto-load-pages";

function useApiKey() {
    const apiKey = useApiKeyStore(s => s.apiKey);

    const apiKeyUpdatedAt = useApiKeyStore(s => s.apiKeyUpdatedAt);

    const hasHydrated = useApiKeyStore(s => s.hasHydrated);

    return {
        apiKey,
        apiKeyUpdatedAt,
        hasHydrated,
    };
}

// Helper to show error toast (a v2 problem's request id appended: `errorDescription`)
function useErrorToast(error: Error | null, message: string) {
    React.useEffect(() => {
        if (error) {
            toast.error(message, {
                description: errorDescription(error),
            });
        }
    }, [error, message]);
}

/** The toast's error: none when the hook keeps quiet (`errorMessage: null`) or the API's status is a page state. */
function toastableError(error: Error | null, errorMessage: null | string, quietStatuses: ReadonlyArray<number> = []) {
    if (errorMessage === null) return null;

    return error instanceof ApiRequestError && quietStatuses.includes(error.status) ? null : error;
}

// Shared hook shapes (the earnings family began on v1; every status-aware hook uses them)

const EARNINGS_LIST_STALE_MS = 60 * 1000;

const EARNINGS_EVENT_STALE_MS = 10 * 60 * 1000;

type EarningsQueryExtras<T> = Pick<
    UseQueryOptions<T, Error, T, ReadonlyArray<unknown>>,
    "gcTime" | "placeholderData" | "refetchInterval" | "refetchOnReconnect" | "refetchOnWindowFocus" | "retry" | "retryDelay" | "retryOnMount"
>;

/**
 * Shared shape of the earnings hooks. Every earnings server function throws an
 * `ApiRequestError` (`throwApiError`), revived here by `rethrowApiError`, and an API answer is
 * never retried (`retryUnlessApiError`). `errorMessage: null` = status-aware: no toast, the
 * page classifies `error` (`status`, `code`); a string = toast with that title, except for an
 * `ApiRequestError` whose status is in `quietStatuses` (a page state, e.g. 404 "No transcript").
 */
export function useEarningsQuery<T>(options: EarningsQueryExtras<T> & {
    enabled: boolean;
    errorMessage: null | string;
    cancelable?: boolean;
    load: (apiKey: string | undefined, signal?: AbortSignal) => Promise<T>;
    queryKey: ReadonlyArray<unknown>;
    quietStatuses?: ReadonlyArray<number>;
    staleTime: number;
}) {
    const { apiKey, apiKeyUpdatedAt, hasHydrated } = useApiKey();

    const { cancelable, enabled, errorMessage, load, queryKey, quietStatuses, ...rest } = options;

    const result = useQuery<T, Error, T, ReadonlyArray<unknown>>({
        ...rest,
        enabled: hasHydrated && enabled,
        queryFn: context => load(apiKey ?? undefined, cancelable ? context.signal : undefined).catch(rethrowApiError),
        queryKey: [...queryKey, String(apiKeyUpdatedAt)],
        retry: rest.retry ?? retryUnlessApiError,
    });

    useErrorToast(toastableError(result.error, errorMessage, quietStatuses), errorMessage ?? "");

    return {
        ...result,
        data: result.data ?? null,
    };
}

/** The next page's cursor of a v2-style list (`next_cursor`); undefined = the last page. */
const nextCursorOf = (lastPage: { next_cursor?: null | string }) => lastPage.next_cursor ?? undefined;

/**
 * The infinite twin of `useEarningsQuery` over a cursor list: the first page asks without a cursor, the next ones with
 * the last page's `next_cursor` (`/v1/news` pages by cursor with a pager instead: `useNewsPage`).
 */
export function useEarningsInfinite<TPage extends { next_cursor?: null | string }>(options: {
    enabled: boolean;
    getNextPageParam?: (last: TPage, pages: Array<TPage>) => null | string | undefined;
    errorMessage: null | string;
    cancelable?: boolean;
    retry?: false | typeof retryUnlessApiError;
    retryDelay?: number;
    retryOnMount?: boolean;
    fetchPage: (cursor: null | string, apiKey: string | undefined, signal?: AbortSignal) => Promise<TPage>;
    queryKey: ReadonlyArray<unknown>;
    quietStatuses?: ReadonlyArray<number>;
    /** Opt out of automatic refresh of already loaded pages while still allowing an uncached first read. */
    refetchCachedPages?: false;
    /** Asked again while the loaded pages say so (e.g. `meta.coverage.state` pending: `refetchWhileCoveragePending`). */
    refetchInterval?: (query: { state: { data?: InfiniteData<TPage, null | string>; dataUpdateCount: number } }) => false | number;
    staleTime: number;
}) {
    const { apiKey, apiKeyUpdatedAt, hasHydrated } = useApiKey();

    const { enabled, errorMessage, fetchPage, queryKey, quietStatuses, refetchInterval, staleTime } = options;

    const result = useInfiniteQuery<TPage, Error, InfiniteData<TPage, null | string>, ReadonlyArray<unknown>, null | string>({
        enabled: hasHydrated && enabled,
        getNextPageParam: options.getNextPageParam ?? nextCursorOf,
        initialPageParam: null,
        queryFn: context => fetchPage(context.pageParam, apiKey ?? undefined, options.cancelable ? context.signal : undefined).catch(rethrowApiError),
        queryKey: [...queryKey, String(apiKeyUpdatedAt)],
        ...(options.refetchCachedPages === false ? { refetchOnMount: false, refetchOnReconnect: false, refetchOnWindowFocus: false } : {}),
        refetchInterval,
        retry: options.retry ?? retryUnlessApiError,
        retryDelay: options.retryDelay,
        retryOnMount: options.retryOnMount,
        staleTime,
    });

    useErrorToast(toastableError(result.error, errorMessage, quietStatuses), errorMessage ?? "");

    return {
        ...result,
        data: result.data ?? null,
    };
}

// News (IDA `/v1/news*`, backend tasks/data-api-v2 task 8; the page since backend earnings inhouse-news-pipeline task 17)

export type NewsListInput = {
    company?: string;
    /** Explicit opt-in to the seven-day market-wide feed. */
    market?: true;
    /** An event id: the news linked to that call. */
    event?: string;
    /** Day (`YYYY-MM-DD`, UTC): `published_at.gte` its midnight. */
    from?: string;
    kind?: Array<string>;
    limit: number;
    /** Omitted = newest first. */
    sort?: V2NewsSort;
    /** Day (`YYYY-MM-DD`, UTC), inclusive: `published_at.lt` the next midnight. */
    to?: string;
    topic?: Array<string>;
};

/** A UTC day's first instant; `next` = the following day's (an inclusive `to` day as an exclusive bound). */
export function dayStartInstant(day: string, next = false): string {
    const start = new Date(`${day}T00:00:00.000Z`);

    if (next) start.setUTCDate(start.getUTCDate() + 1);

    return start.toISOString();
}

/**
 * One page of a company's news, newest first, at the API's keyset cursor (`null` = the first page; the page's
 * `next_cursor` is the next one, an item published meanwhile never shifts a page). Without `from` / `to` the API pages
 * back through the company's whole history. Status-aware: the News page renders the plan / error state. A visited page
 * stays cached, so the pager's Previous does not refetch.
 */
export function useNewsPage(input: NewsListInput & { cursor: null | string; enabled?: boolean; recovery?: number }) {
    const market = input.market === true && !input.company?.trim();

    const bounds = market ? marketWindowBounds(input) : { gte: input.from ? dayStartInstant(input.from) : undefined, lt: input.to ? dayStartInstant(input.to, true) : undefined };

    const anchor = marketWindowAnchor(input, market);

    return useEarningsQuery<V2NewsListResponse>({
        enabled: input.enabled !== false && (market ? !marketWindowProblem(input) : Boolean(input.company?.trim())),
        errorMessage: null,
        load: apiKey =>
            getV2News({
                data: {
                    apiKey,
                    company: input.company?.trim() || undefined,
                    cursor: input.cursor ?? undefined,
                    event: input.event,
                    kind: input.kind,
                    limit: input.limit,
                    publishedAtGte: bounds.gte,
                    publishedAtLt: bounds.lt,
                    sort: input.sort,
                    topic: input.topic,
                },
            }),
        queryKey: [
            "news",
            "v2",
            "list",
            market ? "market" : "companies",
            anchor,
            input.recovery ?? 0,
            input.company ?? "",
            input.from ?? "",
            input.to ?? "",
            input.kind?.join(",") ?? "",
            input.topic?.join(",") ?? "",
            input.limit,
            input.cursor ?? "",
            input.event ?? "",
            input.sort ?? "",
        ],
        // The route handles visibility after checking the current market day. A network reconnect
        // may also recover page one while Live is off, provided the cached window is still valid.
        refetchOnReconnect: () => input.cursor === null && (!market || (marketWindowAnchor(input, market) === anchor && !marketWindowProblem(input))),
        refetchOnWindowFocus: false,
        staleTime: EARNINGS_LIST_STALE_MS,
    });
}

/** One news item, the list row; a null id keeps it idle. Status-aware: 404 / plan are panel states. */
export function useNewsItem(id: null | string) {
    return useEarningsQuery<V2NewsItem>({
        enabled: Boolean(id),
        errorMessage: null,
        load: apiKey => getV2NewsItem({ data: { apiKey, id: id ?? "" } }),
        queryKey: ["news", "v2", "item", id ?? ""],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/** Invinite's summary of an item in blocks, every page joined; a null id keeps it idle. */
export function useNewsText(id: null | string) {
    return useEarningsQuery<V2NewsText>({
        enabled: Boolean(id),
        errorMessage: null,
        load: apiKey => getV2NewsText({ data: { apiKey, id: id ?? "" } }),
        queryKey: ["news", "v2", "text", id ?? ""],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/** The announcements (v1 "developments") read from one item; a null id keeps it idle. */
export function useNewsAnnouncements(id: null | string) {
    return useEarningsQuery<V2AnnouncementsResponse>({
        enabled: Boolean(id),
        errorMessage: null,
        load: apiKey => getV2Announcements({ data: { apiKey, item: id ?? "", limit: 50 } }),
        queryKey: ["news", "v2", "announcements", id ?? ""],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/** The API base URL (not a secret) for the browser's own live-transcript WebSocket; asked once. */
export function useApiBaseUrl(enabled = true) {
    const result = useQuery({
        enabled,
        gcTime: Number.POSITIVE_INFINITY,
        queryFn: () => getApiBaseUrl(),
        queryKey: ["api-base-url"],
        staleTime: Number.POSITIVE_INFINITY,
    });

    return result.data?.url ?? null;
}

// SEC family (filers, filing search; the filings / documents / holdings hooks are further down). Every hook is
// status-aware (`errorMessage: null`, no toast): 403 `excluded` / 404 `not_covered` / 503 `unavailable` are page
// states (`SecReadinessNotice`), never an empty result.

const SEC_STALE_MS = 10 * 60 * 1000;

const SEC_PENDING_REFETCH_MS = 30 * 1000;

/** The filer registry by name (`GET /v1/filers?q=`, one page of ≤ 50): idle until `q` has ≥ 2 characters. */
export function useV2Filers(input: { limit?: number; minLength?: number; phase?: V2FilerPhase; q: string }) {
    const q = input.q.trim();

    return useEarningsQuery<V2FilersResponse>({
        enabled: q.length >= (input.minLength ?? 2),
        errorMessage: null,
        load: apiKey => getV2Filers({ data: { apiKey, limit: input.limit, phase: input.phase, q } }),
        placeholderData: keepPreviousData,
        queryKey: ["v2", "filers", q, input.limit ?? "", input.phase ?? ""],
        staleTime: SEC_STALE_MS,
    });
}

/** Every fiscal period of a company, once per identifier: labels `/v1/filings` rows by `report_date`. */
export function useCompanyFiscalPeriods(identifier: string) {
    return useEarningsQuery<Array<CompanyFiscalPeriod>>({
        enabled: identifier.trim().length > 0,
        errorMessage: null,
        load: apiKey => getCompanyFiscalPeriods({ data: { apiKey, identifier } }),
        queryKey: ["company", "fiscal-periods", identifier],
        staleTime: SEC_STALE_MS,
    });
}

export type SecSearchInput = {
    /** `mode=literal` only. */
    caseSensitive?: boolean;
    /** Exhibit document types, comma list (`EX-21.1`): only those exhibits are searched. */
    exhibitType?: string;
    form?: string;
    /** Day (`YYYY-MM-DD`), inclusive: `filed_at.gte`. */
    from?: string;
    /** Section ids, comma list. */
    item?: string;
    limit?: number;
    /** true = search every filer when `symbol` is empty (`meta.index.matches` caps the read); else no symbol = no request. */
    marketWide?: boolean;
    mode: SecSearchMode;
    q: string;
    /** Ticker, fund key or CIK; empty = no request unless `marketWide` (a company's search stays scoped to it). */
    symbol: string;
    /** Day (`YYYY-MM-DD`), inclusive: `filed_at.lte`. */
    to?: string;
};

/** SEC filing search (`GET /v1/search/filings`): runs once `q` and `symbol` (or `marketWide`) are set (on submit); "More results" follows `next_cursor`. */
export function useV2FilingSearchInfinite(input: SecSearchInput) {
    const symbol = input.symbol.trim();

    return useEarningsInfinite<V2FilingSearchResponse>({
        enabled: input.q.trim().length > 0 && (symbol.length > 0 || input.marketWide === true),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2FilingSearch({
            data: {
                apiKey,
                caseSensitive: input.caseSensitive,
                cursor: cursor ?? undefined,
                exhibitType: input.exhibitType,
                filedFrom: input.from,
                filedTo: input.to,
                form: input.form,
                item: input.item,
                limit: input.limit,
                mode: input.mode,
                q: input.q,
                symbol: symbol || undefined,
            },
        }),
        queryKey: [
            "v2",
            "search-filings",
            input.q,
            input.mode,
            input.mode === "literal" ? String(input.caseSensitive ?? "") : "",
            input.symbol,
            input.form ?? "",
            input.limit ?? "",
            input.item ?? "",
            input.exhibitType ?? "",
            input.from ?? "",
            input.to ?? "",
        ],
        staleTime: SEC_STALE_MS,
    });
}

// Data API (`/v1/*`, the redesigned contract of backend tasks/data-api-v2, served under `/v1` since task 12). Every hook revives the problem+json error
// (`ApiRequestError` with `code` / `requestId`) and never retries an API answer. The lists page by `next_cursor`
// (`useEarningsInfinite`: the cursor is the page param and never part of the key; the filters are, so a changed
// filter starts over at page 1 and never sends an old cursor = 400 `cursor_mismatch`).

const V2_STALE_MS = 10 * 60 * 1000;

/** One company (ticker or CIK), `expand: ["coverage"]` adds the data families and their `through` day. */
export function useV2Company(company: string, { expand = [] }: { expand?: ReadonlyArray<V2CompanyExpand> } = {}) {
    return useEarningsQuery<V2CompanyResponse>({
        enabled: company.trim().length > 0,
        errorMessage: "Failed to load company details",
        load: apiKey => getV2Company({ data: { apiKey, company, expand: [...expand] } }),
        queryKey: ["v2", "company", company, [...expand].sort().join(",")],
        quietStatuses: [404],
        staleTime: V2_STALE_MS,
    });
}

/**
 * Instrument search (`GET /v1/instruments?q=`, one page of 10): idle for an empty query; a failure toasts. `isActive`
 * unset = the API default, listed today (the company picker); the top-bar search sends `all` to find old tickers too.
 */
export function useInstrumentSearch(query: string, type?: ReadonlyArray<V2InstrumentType>, options: { isActive?: V2ActiveFilter } = {}) {
    const q = query.trim();

    const { isActive } = options;

    return useEarningsQuery<V2InstrumentsResponse>({
        enabled: q.length > 0,
        errorMessage: "Failed to search instruments",
        load: apiKey => getInstruments({ data: { apiKey, isActive, query: q, type: type ? [...type] : undefined } }),
        // The previous hits stay while the next query loads (the search list does not flash empty).
        placeholderData: keepPreviousData,
        queryKey: ["v2", "instruments", "search", q, key(type), isActive ?? ""],
        staleTime: 5 * 60 * 1000,
    });
}

/** Exclusive selector for single-security operations (`getInstrument`, `getV2DividendSummary`, `getHolders`, `getHolderChanges`). */
export type InstrumentSelector = { instrumentId: string; symbol?: never } | { instrumentId?: never; symbol: string };

/** Exclusive selector for multi-security operations (`getV2Dividends`, `getV2Splits`: single ID or 1–50 raw IDs). */
export type MultiInstrumentSelector = { instrumentId: ReadonlyArray<string> | string; symbol?: never } | { instrumentId?: never; symbol: string };

/** Exclusive selector for fund path operations (`getFund`, `getFundPositions`, `getFundWeights`). */
export type FundSelector = { fund: string; instrumentId?: never } | { fund?: never; instrumentId: string };

type NormalizedSingleSelector = { enabled: boolean; kind: "instrument_id" | "symbol"; value: string };

function normalizeInstrumentSelector(subject: InstrumentSelector | string, checkSymbol: (symbol: string) => boolean): NormalizedSingleSelector {
    if (typeof subject === "string") {
        return { enabled: checkSymbol(subject), kind: "symbol", value: subject };
    }

    const hasId = subject.instrumentId !== undefined;

    const hasSymbol = subject.symbol !== undefined;

    if (hasId && hasSymbol) return { enabled: false, kind: "instrument_id", value: "" };

    if (hasId) {
        return { enabled: isInstrumentId(subject.instrumentId), kind: "instrument_id", value: subject.instrumentId };
    }

    return { enabled: checkSymbol(subject.symbol), kind: "symbol", value: subject.symbol };
}

function normalizeMultiInstrumentSelector(input: MultiInstrumentSelector): { enabled: boolean; kind: "instrument_id" | "symbol"; wire: string } {
    const hasId = input.instrumentId !== undefined;

    const hasSymbol = input.symbol !== undefined;

    if (hasId && hasSymbol) return { enabled: false, kind: "instrument_id", wire: "" };

    if (hasId) {
        const serialized = parseInstrumentIdList(input.instrumentId);

        return { enabled: serialized !== null, kind: "instrument_id", wire: serialized ?? "" };
    }

    return { enabled: input.symbol.trim().length > 0, kind: "symbol", wire: input.symbol };
}

function normalizeFundSelector(subject: FundSelector | string): { enabled: boolean; kind: "fund" | "instrument_id"; value: string } {
    if (typeof subject === "string") {
        return { enabled: subject.trim().length > 0, kind: "fund", value: subject };
    }

    const hasId = subject.instrumentId !== undefined;

    const hasFund = subject.fund !== undefined;

    if (hasId && hasFund) return { enabled: false, kind: "instrument_id", value: "" };

    if (hasId) {
        return { enabled: isInstrumentId(subject.instrumentId), kind: "instrument_id", value: subject.instrumentId };
    }

    return { enabled: subject.fund.trim().length > 0, kind: "fund", value: subject.fund };
}

const IDENTITY_DEPENDENT_ROOTS = new Set([
    "dividend-summary",
    "dividends",
    "fund",
    "fund-positions",
    "fund-weights",
    "holder-changes",
    "holders",
    "instrument",
    "instruments",
    "splits",
]);

/**
 * Invalidate stale identity-dependent cache entries on symbol→instrument mapping changes (rename or ticker reuse).
 * Scopes to matching symbol / instrument_id keys when provided, or invalidates all Task 7 identity-dependent families.
 */
export function invalidateInstrumentIdentityQueries(
    queryClient: QueryClient,
    options?: { instrumentId?: string; symbol?: string },
) {
    const symbolUpper = options?.symbol?.trim().toUpperCase();

    const instrumentId = options?.instrumentId;

    return queryClient.invalidateQueries({
        predicate: (query) => {
            const [version, family, kind, value] = query.queryKey;

            if (version !== "v2" || typeof family !== "string" || !IDENTITY_DEPENDENT_ROOTS.has(family)) return false;

            if (!symbolUpper && !instrumentId) return true;

            if (family === "instruments") return true;

            if (symbolUpper && (kind === "symbol" || kind === "fund") && typeof value === "string" && value.toUpperCase() === symbolUpper) {
                return true;
            }

            if (instrumentId && kind === "instrument_id" && typeof value === "string" && value.split(",").includes(instrumentId)) {
                return true;
            }

            return false;
        },
    });
}

/**
 * One instrument (type, structure, company / fund link, `datasets`): the layout reads it once per symbol and every
 * page under it shares the answer. Status-aware: 404 `not_covered` = the symbol is not known (a page state).
 * A failed read is never asked again by a newly mounted reader (`retryOnMount: false`): the layout renders the page
 * under a failed (non-404) read, the page's own `useInstrument` would refetch, the refetch resets the query to
 * pending, the layout shows its skeleton, unmounting the page, and so on — a request a second (UI walk F007).
 */
export function useInstrument(subject: InstrumentSelector | string) {
    const selector = normalizeInstrumentSelector(subject, isSymbolParam);

    const cacheValue = selector.kind === "symbol" ? selector.value.toUpperCase() : selector.value;

    return useEarningsQuery<V2Instrument>({
        enabled: selector.enabled,
        errorMessage: null,
        load: apiKey => getInstrument({
            data: selector.kind === "instrument_id" ? { apiKey, instrumentId: selector.value } : { apiKey, symbol: selector.value },
        }),
        queryKey: ["v2", "instrument", selector.kind, cacheValue],
        retryOnMount: false,
        staleTime: V2_STALE_MS,
    });
}

export type FundsInput = { exchange?: string; isActive?: V2ActiveFilter; limit?: number; q?: string; sort?: V2FundsSort; structure?: Array<V2FundStructure>; type?: Array<V2FundType> };

/** The funds by cursor (`GET /v1/funds`, filters `type` / `structure` / `q` / `is_active`; unset = listed today). */
export function useFunds(input: FundsInput) {
    const q = input.q?.trim() || undefined;

    return useEarningsInfinite<V2FundsResponse>({
        enabled: true,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getFunds({
            data: { apiKey, cursor: cursor ?? undefined, exchange: input.exchange, isActive: input.isActive, limit: input.limit, q, sort: input.sort, structure: input.structure, type: input.type },
        }),
        queryKey: ["v2", "funds", q ?? "", key(input.type), key(input.structure), input.limit ?? "", input.exchange ?? "", input.sort ?? "", input.isActive ?? ""],
        staleTime: V2_STALE_MS,
    });
}

/** One fund's profile (ticker, fund key, or permanent instrument ID), `expand=coverage` when asked; idle for "" (a stock or an ETN never asks). */
export function useFund(subject: FundSelector | string, expand: ReadonlyArray<V2FundExpand> = []) {
    const selector = normalizeFundSelector(subject);

    const cacheValue = selector.kind === "fund" ? selector.value.toUpperCase() : selector.value;

    return useEarningsQuery<V2Fund>({
        enabled: selector.enabled,
        errorMessage: null,
        load: apiKey => getFund({
            data: selector.kind === "instrument_id"
                ? { apiKey, expand: [...expand], instrumentId: selector.value }
                : { apiKey, expand: [...expand], fund: selector.value },
        }),
        queryKey: ["v2", "fund", selector.kind, cacheValue, key(expand)],
        staleTime: V2_STALE_MS,
    });
}

/** One filer by CIK with its expansions (status-aware: 403 excluded / 404 not_covered / 503 unavailable are states). */
export function useV2Filer(cik: string, expand: ReadonlyArray<V2FilerExpand> = []) {
    return useEarningsQuery<V2FilerResponse>({
        enabled: cik.length > 0,
        errorMessage: null,
        load: apiKey => getV2Filer({ data: { apiKey, cik, expand: [...expand] } }),
        queryKey: ["v2", "filer", cik, [...expand].sort().join(",")],
        staleTime: V2_STALE_MS,
    });
}

type V2DividendsInput = MultiInstrumentSelector & { exDateGte?: string; exDateLte?: string; limit?: number; sort?: V2DividendsSort };

export function useV2DividendsInfinite(input: V2DividendsInput) {
    const selector = normalizeMultiInstrumentSelector(input);

    return useEarningsInfinite<V2DividendsResponse>({
        enabled: selector.enabled,
        // The page renders the error (`ErrorState` in its table): no toast on top.
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2Dividends({
            data: selector.kind === "instrument_id"
                ? { apiKey, cursor: cursor ?? undefined, exDateGte: input.exDateGte, exDateLte: input.exDateLte, instrumentId: selector.wire, limit: input.limit, sort: input.sort }
                : { apiKey, cursor: cursor ?? undefined, exDateGte: input.exDateGte, exDateLte: input.exDateLte, limit: input.limit, sort: input.sort, symbol: selector.wire },
        }),
        queryKey: ["v2", "dividends", selector.kind, selector.wire, input.exDateGte ?? "", input.exDateLte ?? "", input.sort ?? "", input.limit ?? ""],
        staleTime: V2_STALE_MS,
    });
}

/** The prepared summary of one listing; a 404 `not_covered` or a plan refusal is a state of the card. */
export function useV2DividendSummary(subject: InstrumentSelector | string) {
    const selector = normalizeInstrumentSelector(subject, value => value.trim().length > 0);

    return useEarningsQuery<V2DividendSummary>({
        enabled: selector.enabled,
        errorMessage: null,
        load: apiKey => getV2DividendSummary({
            data: selector.kind === "instrument_id" ? { apiKey, instrumentId: selector.value } : { apiKey, symbol: selector.value },
        }),
        queryKey: ["v2", "dividend-summary", selector.kind, selector.value],
        staleTime: V2_STALE_MS,
    });
}

type V2SplitsInput = MultiInstrumentSelector & { limit?: number; sort?: V2SplitsSort };

export function useV2SplitsInfinite(input: V2SplitsInput) {
    const selector = normalizeMultiInstrumentSelector(input);

    return useEarningsInfinite<V2SplitsResponse>({
        enabled: selector.enabled,
        // The page renders the error (`ErrorState` in its table): no toast on top.
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2Splits({
            data: selector.kind === "instrument_id"
                ? { apiKey, cursor: cursor ?? undefined, instrumentId: selector.wire, limit: input.limit, sort: input.sort }
                : { apiKey, cursor: cursor ?? undefined, limit: input.limit, sort: input.sort, symbol: selector.wire },
        }),
        queryKey: ["v2", "splits", selector.kind, selector.wire, input.sort ?? "", input.limit ?? ""],
        staleTime: V2_STALE_MS,
    });
}

type V2MarketHolidaysInput = { dateGte?: string; dateLte?: string; limit?: number; sort?: V2MarketHolidaysSort };

export function useV2MarketHolidaysInfinite(input: V2MarketHolidaysInput) {
    return useEarningsInfinite<V2MarketHolidaysResponse>({
        enabled: true,
        // The page renders the error (`ErrorState` in its table): no toast on top.
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2MarketHolidays({ data: { ...input, apiKey, cursor: cursor ?? undefined } }),
        queryKey: ["v2", "market-holidays", input.dateGte ?? "", input.dateLte ?? "", input.sort ?? "", input.limit ?? ""],
        staleTime: V2_STALE_MS,
    });
}

// Events family (`/v1/events*`, `/v1/guidance`, `/v1/kpis`, `/v1/participants`, `/v1/investor-documents*`,
// `/v1/search/*`, backend tasks/data-api-v2 task 7). Every per-event hook takes the event id ("" keeps it idle); a
// status-aware one (`errorMessage: null`) leaves 404 `not_found` ("not derived yet"), 403 `forbidden` (audio) and 503
// `unavailable` (media) to the page (`MediaState`).

const key = (values: ReadonlyArray<string> | undefined) => [...(values ?? [])].sort().join(",");

export type V2EventsInput = {
    callAtGt?: string;
    callAtGte?: string;
    callAtLt?: string;
    callAtLte?: string;
    company?: string;
    dateKind?: V2DateKind;
    /** `false` keeps the list idle. */
    enabled?: boolean;
    expand?: Array<"calendar">;
    fiscalQuarter?: number;
    fiscalYear?: number;
    limit: number;
    scheduledAtGte?: string;
    scheduledAtLte?: string;
    sort?: V2EventsSort;
    status?: Array<V2EventStatus>;
    /** `false` when the page renders the error itself (calendar, calls list): no toast on top. Default true. */
    toastErrors?: boolean;
    transcriptPublishedAtGt?: string;
    transcriptPublishedAtGte?: string;
    transcriptPublishedAtLt?: string;
    transcriptPublishedAtLte?: string;
    /** Omitted = the API's default `earnings_call`; `all` = every event type. */
    type?: V2EventType;
};

/**
 * `GET /v1/events` by cursor: a company's events (`company`) or the calendar window (no company, ≤ 92 days). A 404
 * `not_covered` (company outside the coverage) is a page state, never a toast.
 */
export function useV2EventsInfinite(input: V2EventsInput) {
    const { enabled = true, toastErrors = true, ...query } = input;

    const hasInstantBounds = Boolean(
        query.callAtGte || query.callAtGt || query.callAtLte || query.callAtLt
        || query.transcriptPublishedAtGte || query.transcriptPublishedAtGt || query.transcriptPublishedAtLte || query.transcriptPublishedAtLt,
    );

    return useEarningsInfinite<V2EventsResponse>({
        enabled: enabled && (query.company === undefined || query.company.trim().length > 0),
        errorMessage: toastErrors ? "Failed to load events" : null,
        fetchPage: (cursor, apiKey) => getV2Events({ data: { ...query, apiKey, cursor: cursor ?? undefined } }),
        queryKey: [
            "v2",
            "events",
            query.company ?? "",
            query.type ?? "",
            key(query.status),
            query.scheduledAtGte ?? "",
            query.scheduledAtLte ?? "",
            query.dateKind ?? "",
            key(query.expand),
            query.sort ?? "",
            query.limit,
            query.fiscalYear ?? "",
            query.fiscalQuarter ?? "",
            ...(hasInstantBounds
                ? [
                        query.callAtGte ?? "",
                        query.callAtGt ?? "",
                        query.callAtLte ?? "",
                        query.callAtLt ?? "",
                        query.transcriptPublishedAtGte ?? "",
                        query.transcriptPublishedAtGt ?? "",
                        query.transcriptPublishedAtLte ?? "",
                        query.transcriptPublishedAtLt ?? "",
                    ]
                : []),
        ],
        quietStatuses: [404],
        staleTime: EARNINGS_LIST_STALE_MS,
    });
}

/** Authoritative live membership. The API already excludes replay captures; a partial page proves presence only. */
export function useV2LiveEvents(enabled = true, company?: string) {
    return useEarningsQuery<V2EventsResponse>({
        enabled,
        errorMessage: null,
        load: apiKey => getV2Events({ data: { apiKey, company, limit: 200, status: ["live"], type: "all" } }),
        queryKey: ["v2", "events", "live", company ?? ""],
        refetchInterval: query => deniedAvailability(query.state.error) ? false : 15 * 1000,
        staleTime: LIVE_MEMBERSHIP_MAX_AGE_MS,
    });
}

/** One event, sharing its cache with list/navigation reads. Only the active detail opts into bounded polling. */
export function useV2Event(eventId: string, options?: {
    active?: boolean;
    canAutoRefresh?: () => boolean;
    refetchInterval?: (event: V2Event, error: unknown) => false | number;
    visible?: boolean;
}) {
    const client = useQueryClient();

    const stamp = useApiKeyStore(state => state.apiKeyUpdatedAt);

    const forced = React.useRef(false);

    const result = useEarningsQuery<V2Event>({
        enabled: eventId.length > 0 && options?.active !== false && options?.visible !== false,
        errorMessage: null,
        load: async (apiKey) => {
            const explicit = forced.current;

            forced.current = false;

            const cached = client.getQueryData<V2Event>(["v2", "event", eventId, String(stamp)]);

            // An interval can already be queued when the deadline/visibility changes. Check before network work.
            if (!explicit && cached && options?.canAutoRefresh?.() === false) return cached;

            return getV2Event({ data: { apiKey, eventId, expand: ["calendar", "observations"] } });
        },
        queryKey: ["v2", "event", eventId],
        refetchInterval: query => query.state.data ? (options?.refetchInterval?.(query.state.data, query.state.error) ?? false) : false,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        staleTime: EARNINGS_EVENT_STALE_MS,
    });

    const { refetch: refetchQuery } = result;

    const refetch = React.useCallback((...args: Parameters<typeof refetchQuery>) => {
        forced.current = true;

        return refetchQuery(...args).finally(() => {
            forced.current = false;
        });
    }, [refetchQuery]);

    return { ...result, refetch };
}

type V2TranscriptInput = { eventId: string; layer?: V2TranscriptLayer; version?: number; words?: boolean };

/** The turns of a version. Status-aware: a 404 is a state (no cleaned layer for this version, no transcript yet). */
export function useV2Transcript(input: V2TranscriptInput) {
    return useEarningsQuery<V2TranscriptResponse>({
        enabled: input.eventId.length > 0,
        errorMessage: null,
        load: apiKey => getV2Transcript({ data: { ...input, apiKey } }),
        queryKey: ["v2", "transcript", input.eventId, input.layer ?? "", input.version ?? "", input.words ?? false],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

type V2TranscriptTextInput = { eventId: string; split?: V2TranscriptSplit; version?: number };

/** The transcript as text blocks (`split: "sections"` = prepared remarks + Q&A). Status-aware like the turns. */
export function useV2TranscriptText(input: V2TranscriptTextInput) {
    return useEarningsQuery<V2TranscriptTextResponse>({
        enabled: input.eventId.length > 0,
        errorMessage: null,
        load: apiKey => getV2TranscriptText({ data: { ...input, apiKey } }),
        queryKey: ["v2", "transcript-text", input.eventId, input.split ?? "", input.version ?? ""],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/** Every published version (one page of 200: a call has a handful). */
export function useV2TranscriptVersions(eventId: string) {
    return useEarningsQuery<V2TranscriptVersionsResponse>({
        enabled: eventId.length > 0,
        errorMessage: "Failed to load transcript versions",
        load: apiKey => getV2TranscriptVersions({ data: { apiKey, eventId, limit: 200 } }),
        queryKey: ["v2", "transcript-versions", eventId],
        quietStatuses: [404],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

export function useV2TranscriptDiff(input: { eventId: string; from: number; to: number }) {
    return useEarningsQuery<V2TranscriptDiffResponse>({
        enabled: input.eventId.length > 0,
        errorMessage: "Failed to compare transcript versions",
        load: apiKey => getV2TranscriptDiff({ data: { ...input, apiKey } }),
        queryKey: ["v2", "transcript-diff", input.eventId, input.from, input.to],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/** The Q&A pairs with their scores (`include=scores`: `scores` null while a pair is unscored). */
export function useV2QaInfinite(input: { eventId: string; limit: number }) {
    return useEarningsInfinite<V2QaResponse>({
        enabled: input.eventId.length > 0,
        errorMessage: "Failed to load Q&A",
        fetchPage: (cursor, apiKey) => getV2Qa({ data: { ...input, apiKey, cursor: cursor ?? undefined, include: "scores" } }),
        queryKey: ["v2", "qa", input.eventId, input.limit, "scores"],
        quietStatuses: [404],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/** The speakers of one event (one page of 200), each with the quotes its name was resolved from. */
export function useV2Participants(eventId: string) {
    return useEarningsQuery<V2ParticipantsResponse>({
        enabled: eventId.length > 0,
        errorMessage: "Failed to load participants",
        load: apiKey => getV2Participants({ data: { apiKey, event: eventId, limit: 200 } }),
        queryKey: ["v2", "participants", eventId],
        quietStatuses: [404],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/** Status-aware: a 404 = no press release stored for this event. The body is always in the answer. */
export function useV2PressRelease(eventId: string) {
    return useEarningsQuery<V2PressReleaseResponse>({
        enabled: eventId.length > 0,
        errorMessage: null,
        load: apiKey => getV2PressRelease({ data: { apiKey, eventId } }),
        queryKey: ["v2", "press-release", eventId],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

export type V2GuidanceInput = {
    basis?: V2GuidanceBasis;
    company?: string;
    /** The event id (one call's guidance). */
    event?: string;
    limit: number;
    metric?: string;
    periodKind?: V2GuidancePeriodKind;
    sort?: "-conference_date" | "conference_date";
    /** The exact server-side kind; `unclassified` = a null `statement_kind`. Omitted = every kind. */
    statementKind?: GuidanceKindFilter;
};

/** Drops (and cancels) the Guidance entries of any other contract stamp; other caches stay. */
export function removeStaleGuidanceQueries(client: QueryClient) {
    const stale = {
        predicate: (query: { queryKey: ReadonlyArray<unknown> }) =>
            query.queryKey[0] === GUIDANCE_KEY_ROOT[0] && query.queryKey[1] === GUIDANCE_KEY_ROOT[1]
            && query.queryKey[2] !== GUIDANCE_CONTRACT_STAMP,
    };

    void client.cancelQueries(stale);

    client.removeQueries(stale);
}

function hasInvalidGuidanceCursor(last: V2GuidanceResponse, pages: Array<V2GuidanceResponse>) {
    const next = last.next_cursor;

    return last.has_more !== Boolean(next) || Boolean(next && pages.slice(0, -1).some(page => page.next_cursor === next));
}

/** Guidance items of one event or one company (a metric's history); the API default served population. */
export function useV2GuidanceInfinite(input: V2GuidanceInput) {
    const client = useQueryClient();

    React.useEffect(() => removeStaleGuidanceQueries(client), [client]);

    const result = useEarningsInfinite<V2GuidanceResponse>({
        cancelable: true,
        enabled: Boolean(input.event || input.company?.trim()),
        errorMessage: "Failed to load guidance",
        fetchPage: (cursor, apiKey, signal) => getV2Guidance({ data: { ...input, apiKey, cursor: cursor ?? undefined }, signal }),
        getNextPageParam: (last, pages) => hasInvalidGuidanceCursor(last, pages) ? undefined : last.next_cursor,
        queryKey: [
            ...GUIDANCE_KEY_ROOT,
            GUIDANCE_CONTRACT_STAMP,
            input.event ?? "",
            input.company ?? "",
            input.metric ?? "",
            input.periodKind ?? "",
            input.basis ?? "",
            input.statementKind ?? "",
            input.sort ?? "",
            input.limit,
        ],
        quietStatuses: [404],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });

    const pages = result.data?.pages ?? [];

    const last = pages.at(-1);

    return { ...result, invalidCursor: last ? hasInvalidGuidanceCursor(last, pages) : false };
}

export function useV2KpisInfinite(input: { eventId: string; limit: number }) {
    return useEarningsInfinite<V2KpisResponse>({
        enabled: input.eventId.length > 0,
        errorMessage: "Failed to load KPIs",
        fetchPage: (cursor, apiKey) =>
            getV2Kpis({ data: { apiKey, cursor: cursor ?? undefined, event: input.eventId, limit: input.limit } }),
        queryKey: ["v2", "kpis", input.eventId, input.limit],
        quietStatuses: [404],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/**
 * The adjusted (non-GAAP) figures of one call's results release (`/v1/non-gaap?event=`, Data API 12.1), 200 a
 * page. Status-aware: the tab renders the plan gate / error (no toast).
 */
export function useV2NonGaapInfinite(input: { eventId: string }) {
    return useEarningsInfinite<V2NonGaapResponse>({
        enabled: input.eventId.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2NonGaap({ data: { apiKey, cursor: cursor ?? undefined, event: input.eventId, limit: 200 } }),
        queryKey: ["v2", "non-gaap", input.eventId],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/**
 * A company's KPI series (`/v1/kpi-series?company=`, Data API 12.1), oldest period first, 200 a page; "" keeps it
 * idle. Status-aware: the tab renders the plan gate / error (no toast).
 */
export function useV2KpiSeriesInfinite(input: { company: string }) {
    return useEarningsInfinite<V2KpiSeriesResponse>({
        enabled: input.company.trim().length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2KpiSeries({ data: { apiKey, company: input.company, cursor: cursor ?? undefined, limit: 200, sort: "period_end" } }),
        queryKey: ["v2", "kpi-series", input.company],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/** Status-aware: a 404 until the call's metrics are derived. */
export function useV2EventStats(eventId: string) {
    return useEarningsQuery<V2EventStatsResponse>({
        enabled: eventId.length > 0,
        errorMessage: null,
        load: apiKey => getV2EventStats({ data: { apiKey, eventId } }),
        queryKey: ["v2", "stats", eventId],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/**
 * Status-aware: a 404 = first call on record / the comparison is not derived yet / `prior` is not the derived previous
 * call (the `detail` names it). `prior` absent = the API's default (the previous call).
 */
export function useV2EventComparison(eventId: string, prior?: string) {
    return useEarningsQuery<V2EventComparisonResponse>({
        enabled: eventId.length > 0,
        errorMessage: null,
        load: apiKey => getV2EventComparison({ data: { apiKey, eventId, prior } }),
        queryKey: ["v2", "comparison", eventId, prior ?? ""],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/**
 * The call's outline (1 credit). Most calls have none (404), which is no error to show: asked once per visit, and an
 * answer without an outline is kept over tab changes and window focus. `mayFollow` (a call of the last day): opening the tab again
 * asks again.
 */
export function useV2EventOutline(eventId: string, { mayFollow = false }: { mayFollow?: boolean } = {}) {
    return useEarningsQuery<V2EventOutlineResponse>({
        enabled: eventId.length > 0,
        errorMessage: null,
        load: apiKey => getV2EventOutline({ data: { apiKey, eventId } }),
        queryKey: ["v2", "outline", eventId],
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        retry: false,
        retryOnMount: mayFollow,
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/** Status-aware: a 404 until the call's prosody is derived. */
export function useV2Prosody(input: { eventId: string; section?: V2ProsodySection }) {
    return useEarningsQuery<V2ProsodyResponse>({
        enabled: input.eventId.length > 0,
        errorMessage: null,
        load: apiKey => getV2Prosody({ data: { ...input, apiKey } }),
        queryKey: ["v2", "prosody", input.eventId, input.section ?? ""],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/**
 * Status-aware: a 404 until the first minute row exists. While the call is live (`live: true` — the caller passes
 * the shared live session) the minute rows grow once a minute: refetched every 60 s (same query key, so the live
 * player's seed and the Price moves tab share the answer).
 */
export function useV2PriceAttribution(eventId: string, { live = false }: { live?: boolean } = {}) {
    return useEarningsQuery<V2PriceAttributionResponse>({
        enabled: eventId.length > 0,
        errorMessage: null,
        load: apiKey => getV2PriceAttribution({ data: { apiKey, eventId } }),
        queryKey: ["v2", "price-attribution", eventId],
        refetchInterval: live ? 60 * 1000 : false,
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/**
 * The recording at its permanent public URL, in one request (no polling: an event without a servable recording
 * answers `403 forbidden`).
 */
export function useV2Audio(eventId: string) {
    return useEarningsQuery<V2AudioResponse>({
        enabled: eventId.length > 0,
        errorMessage: null,
        load: apiKey => getV2Audio({ data: { apiKey, eventId } }),
        queryKey: ["v2", "audio", eventId],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/** The deck and its page images; `include` adds the player-slide `timeline` (opt-in in v2) and page `markdown`. */
export function useV2Slides(input: { eventId: string; include?: Array<V2SlidesInclude>; pages?: string }) {
    return useEarningsQuery<V2SlidesResponse>({
        enabled: input.eventId.length > 0,
        errorMessage: null,
        // Keep decks across tab changes; the default 5-minute GC discarded still-fresh slide data.
        gcTime: 30 * 60 * 1000,
        load: apiKey => getV2Slides({ data: { ...input, apiKey } }),
        queryKey: ["v2", "slides", input.eventId, key(input.include), input.pages ?? ""],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

/**
 * The live HLS stream URL of an event (the live player). Never cached (`gcTime: 0`), never retried, never polled: ONE
 * call per live event view. The player asks again itself only for a fresh URL — once after a 403 (an expired token) and
 * before the loaded URL expires (it lives 2 h, so only a call longer than that). An empty id keeps it idle.
 */
export function useV2LiveAudio(eventId: string) {
    return useEarningsQuery<V2LiveAudioResponse>({
        enabled: eventId.length > 0,
        errorMessage: null,
        gcTime: 0,
        load: apiKey => getV2LiveAudio({ data: { apiKey, eventId } }),
        queryKey: ["v2", "live-audio", eventId],
        // At most ONE call per live event view (5 credits each; lead decision 10, backend tasks/data-api-v2 task
        // 7): no polling while `not_started`, never stale (no refetch on window focus / remount). The only other call
        // is `refreshStream`'s one fresh URL after a 403 (an expired token).
        retry: false,
        staleTime: Number.POSITIVE_INFINITY,
    });
}

export type V2InvestorDocumentsInput = {
    category?: AssetGroupCategory;
    company?: string;
    /** The event id (one call's documents). */
    event?: string;
    fiscalYear?: number;
    kind?: Array<string>;
    limit?: number;
    sort?: V2InvestorDocumentsSort;
};

/** The IR library and every call's documents (`source: company | call`); status-aware (the pages render the error). */
export function useV2InvestorDocumentsInfinite(input: V2InvestorDocumentsInput) {
    return useEarningsInfinite<V2InvestorDocumentsResponse>({
        enabled: Boolean(input.event || input.company?.trim()),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2InvestorDocuments({ data: { ...input, apiKey, cursor: cursor ?? undefined } }),
        queryKey: [
            "v2",
            "investor-documents",
            input.company ?? "",
            input.event ?? "",
            input.category ?? "",
            key(input.kind),
            input.fiscalYear ?? "",
            input.sort ?? "",
            input.limit ?? "",
        ],
        staleTime: EARNINGS_LIST_STALE_MS,
    });
}

/** One document of either source; `pages` inlines the per-page text (≤ 2 MB) and the body. A null id keeps it idle. */
export function useV2InvestorDocument(documentId: null | string, { pages = false }: { pages?: boolean } = {}) {
    return useEarningsQuery<V2InvestorDocumentResponse>({
        enabled: Boolean(documentId),
        errorMessage: null,
        load: apiKey => getV2InvestorDocument({ data: { apiKey, documentId: documentId ?? "", pages } }),
        queryKey: ["v2", "investor-document", documentId ?? "", pages],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

export type V2TranscriptSearchInput = {
    company?: string;
    /** The call-date window (days); none without a company or event = the API's last 365 days. */
    conferenceDateGte?: string;
    conferenceDateLte?: string;
    /** The event id ("Search this call"). */
    event?: string;
    limit?: number;
    mode?: SearchMode;
    q: string;
    type?: V2TranscriptSearchType;
};

/**
 * "Search this call" (`AskThisCall`) and `/search`: runs once `q` is non-empty (set it on submit, not per keystroke).
 * A timed-out search (503, not billed) is asked once more after the API's `Retry-After` (`retrySearchTimeoutOnce`).
 */
export function useV2TranscriptSearch(input: V2TranscriptSearchInput) {
    return useEarningsQuery<V2TranscriptSearchResponse>({
        enabled: input.q.trim().length > 0,
        errorMessage: null,
        load: apiKey => getV2TranscriptSearch({ data: { ...input, apiKey } }),
        queryKey: [
            "v2",
            "search-transcripts",
            input.q,
            input.mode ?? "",
            input.event ?? "",
            input.company ?? "",
            input.type ?? "",
            input.limit ?? "",
            input.conferenceDateGte ?? "",
            input.conferenceDateLte ?? "",
        ],
        retry: retrySearchTimeoutOnce,
        retryDelay: SEARCH_RETRY_DELAY_MS,
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

export type V2InvestorDocumentSearchInput = { company?: string; kind?: Array<string>; limit?: number; mode?: SearchMode; q: string };

/** Document search (passages with page numbers): runs once `q` is non-empty (set it on submit). */
export function useV2InvestorDocumentSearch(input: V2InvestorDocumentSearchInput) {
    return useEarningsQuery<V2InvestorDocumentSearchResponse>({
        enabled: input.q.trim().length > 0,
        errorMessage: null,
        load: apiKey => getV2InvestorDocumentSearch({ data: { ...input, apiKey } }),
        queryKey: [
            "v2",
            "search-investor-documents",
            input.q,
            input.mode ?? "",
            input.company ?? "",
            key(input.kind),
            input.limit ?? "",
        ],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

// SEC family on v2 (`/v1/filings*`, `/v1/document-versions/*`, `/v1/holders`, `/v1/holder-changes`,
// `/v1/insider-trades`, `/v1/ipos`, backend tasks/data-api-v2 task 6). Every hook is status-aware (`errorMessage:
// null`): 403 `excluded` / 404 `not_covered` / 503 `unavailable` and the plan gate are page states
// (`SecReadinessNotice`, `secErrorState`). A list whose first page says `meta.coverage.state: pending` (`data: []`)
// can opt into a 30 s interval. Manager portfolios and changes are explicit reads without that interval.

/** 30 s while the first loaded page's `meta.coverage.state` is `pending`, else no refetch. */
export function refetchWhileCoveragePending<TPage extends { meta: { coverage?: { state: string } } }>(
    query: { state: { data?: InfiniteData<TPage, null | string> } },
) {
    return query.state.data?.pages.at(0)?.meta.coverage?.state === "pending" ? SEC_PENDING_REFETCH_MS : false;
}

export type V2FilingsInput = {
    /** Forms (any of). */
    form?: Array<string>;
    /** Day (`YYYY-MM-DD`), inclusive: `filed_at.gte` (the spec's `format: date`). */
    from?: string;
    /** 8-K items (any of). */
    items?: Array<string>;
    limit?: number;
    /** Opt-in merged multi-subject order (Task 4; requires `sort=-filed_at` or omitted). */
    merge?: boolean;
    sort?: V2FilingsSort;
    /** Ticker of any instrument, a fund key or a company CIK (its primary listing). */
    symbol: string;
    /** Day (`YYYY-MM-DD`), inclusive: `filed_at.lte`. */
    to?: string;
};

/** An instrument's filings by cursor; `meta.form_facet` of the first page = the form picker. */
export function useV2FilingsInfinite(input: V2FilingsInput) {
    return useEarningsInfinite<V2FilingsResponse>({
        enabled: input.symbol.trim().length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2Filings({
            data: {
                apiKey,
                cursor: cursor ?? undefined,
                filedFrom: input.from,
                filedTo: input.to,
                form: input.form,
                items: input.items,
                limit: input.limit,
                merge: input.merge,
                sort: input.sort,
                symbol: input.symbol,
            },
        }),
        queryKey: [
            "v2",
            "filings",
            input.symbol,
            key(input.form),
            input.from ?? "",
            input.to ?? "",
            input.sort ?? "",
            input.limit ?? "",
            key(input.items),
            ...(input.merge === true ? ["merge"] : []),
        ],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

/** Guard before scheduling another paid request; retain original pages when a chain is malformed. */
export function financialInventoryProgress(pages: ReadonlyArray<FinancialFilingsResponse>) {
    const seen = new Set<string>();

    for (const page of pages) {
        const next = page.next_cursor;

        if ((page.has_more && !next) || (!page.has_more && next) || (next && seen.has(next))) {
            return { complete: false, error: "The rendering inventory pagination is incomplete. Restart the list.", next: null };
        }

        if (next) seen.add(next);
    }

    const last = pages.at(-1);

    return { complete: Boolean(last && !last.has_more), error: null, next: last?.next_cursor ?? null };
}

/** Authoritative rendering inventory: one independent cache per effective Financials scope and key context. */
export function useFinancialStatementFilings(input: {
    company: string;
    basis: FinancialFilingBasis;
    enabled?: boolean;
    period: FinancialFilingPeriod;
    statement?: ReadonlyArray<StatementType>;
}) {
    const { apiKeyUpdatedAt, hasHydrated } = useApiKey();

    const client = useQueryClient();

    const statement = [...new Set(input.statement)].sort();

    const queryKey = ["v2", "financial-filings", input.company, input.basis, statement.join(","), input.period];

    const query = useEarningsInfinite<FinancialFilingsResponse>({
        cancelable: true,
        enabled: input.enabled !== false && input.company.trim().length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey, signal) => getFinancialFilings({ data: {
            apiKey, basis: input.basis, company: input.company, cursor: cursor ?? undefined,
            limit: 200, period: input.period, statement: statement.length ? statement : undefined,
        }, signal }),
        getNextPageParam: (_last, pages) => financialInventoryProgress(pages).next,
        queryKey,
        retry: false,
        retryOnMount: false,
        staleTime: SEC_STALE_MS,
    });

    const pages = query.data?.pages ?? [];

    const progress = financialInventoryProgress(pages);

    useAutoLoadPages({
        fetchNextPage: query.fetchNextPage,
        hasNextPage: query.hasNextPage,
        isFetching: query.isFetching,
        isFetchNextPageError: query.isFetchNextPageError,
        pageCount: pages.length,
    }, { enabled: hasHydrated && input.enabled !== false && input.company.trim().length > 0 && !query.error && !progress.error });

    return {
        ...query,
        complete: progress.complete && !query.error && !progress.error && pages.every(page => !page.meta.coverage?.state || page.meta.coverage.state === "complete"),
        protocolError: progress.error,
        restart: () => client.resetQueries({ exact: true, queryKey: [...queryKey, String(apiKeyUpdatedAt)] }),
    };
}

/** Rows of one page of the market-wide filings list (`/filings`). */
export const LATEST_FILINGS_PAGE = 100;

/** The API answers the market-wide list from a 30-s cache: a page is stale after that, so a tab shown again refetches it. */
const LATEST_FILINGS_STALE_MS = 30 * 1000;

/**
 * One page of every filer's filings (`GET /v1/filings` without `symbol`, Data API 12.3), newest first, at the API's
 * keyset cursor (`null` = page 1), like `useNewsPage`. No window is sent: the API's default (the last 7 New York days,
 * open end) makes page 1 the newest filings. Status-aware (`errorMessage: null`): the page renders the error state.
 * React Query's focus refetch re-reads a stale page when the tab is shown again; no polling.
 */
export function useLatestFilingsPage(input: { cursor: null | string; form: ReadonlyArray<string> }) {
    return useEarningsQuery<V2FilingsResponse>({
        enabled: true,
        errorMessage: null,
        load: apiKey => getV2Filings({
            data: {
                apiKey,
                cursor: input.cursor ?? undefined,
                form: input.form.length > 0 ? [...input.form] : undefined,
                limit: LATEST_FILINGS_PAGE,
            },
        }),
        queryKey: ["v2", "filings", "latest", key(input.form), input.cursor ?? ""],
        staleTime: LATEST_FILINGS_STALE_MS,
    });
}

/** One filing's manifest with its expansions; idle for a null accession (the dialog is closed). */
export function useV2Filing(accession: null | string, expand: ReadonlyArray<V2FilingExpand> = []) {
    return useEarningsQuery<V2FilingDetailResponse>({
        enabled: Boolean(accession),
        errorMessage: null,
        load: apiKey => getV2Filing({ data: { accession: accession ?? "", apiKey, expand: [...expand] } }),
        queryKey: ["v2", "filing", accession ?? "", key(expand)],
        staleTime: SEC_STALE_MS,
    });
}

export type V2BlockSelection = { blocks?: string; footnotes?: boolean; neighbors?: number };

/** The selected blocks of one document version; idle for a null version id. */
export function useV2DocumentVersion(versionId: null | string, selection: V2BlockSelection) {
    return useEarningsQuery<V2DocumentVersionResponse>({
        enabled: Boolean(versionId),
        errorMessage: null,
        load: apiKey => getV2DocumentVersion({ data: { ...selection, apiKey, versionId: versionId ?? "" } }),
        queryKey: ["v2", "document-version", versionId ?? "", selection.blocks ?? "", selection.footnotes ?? "", selection.neighbors ?? ""],
        staleTime: SEC_STALE_MS,
    });
}

/** A figure of a document version (`image.url` = its permanent public image, or null). */
export function useV2DocumentFigure(target: null | { blockId: string; versionId: string }) {
    return useEarningsQuery<V2DocumentFigureResponse>({
        enabled: target !== null,
        errorMessage: null,
        load: apiKey => getV2DocumentFigure({ data: { apiKey, blockId: target?.blockId ?? "", versionId: target?.versionId ?? "" } }),
        queryKey: ["v2", "document-figure", target?.versionId ?? "", target?.blockId ?? ""],
        staleTime: SEC_STALE_MS,
    });
}

/**
 * A 13F quarter range (Data API 15.4, `period_end.gte` / `.lte`; quarter ends, ≤ 40 quarters): every quarter of the
 * range, newest first, with `meta.periods`; replaces `periodEnd` (and `priorPeriodEnd` on changes). 13F only.
 */
export type QuarterRange = { from?: string; to?: string };

/** The range's request fields (nothing without a range: the one-quarter request stays byte for byte). */
const rangeInput = (range: QuarterRange | undefined) =>
    range && (range.from || range.to) ? { periodEndGte: range.from || undefined, periodEndLte: range.to || undefined } : {};

/**
 * An input with its range turned into the request fields: a range replaces `periodEnd` / `priorPeriodEnd` (the API
 * refuses both together).
 */
function withoutRange<T extends { periodEnd?: string; priorPeriodEnd?: string; range?: QuarterRange }>(input: T) {
    const { range, ...rest } = input;

    return rangeKey(range) ? { ...rest, periodEnd: undefined, priorPeriodEnd: undefined, ...rangeInput(range) } : rest;
}

/** A one-quarter day as the query key names it: "" when absent or replaced by a range (what `withoutRange` sends). */
function sentDay(input: { periodEnd?: string; priorPeriodEnd?: string; range?: QuarterRange }, field: "periodEnd" | "priorPeriodEnd") {
    return rangeKey(input.range) ? "" : (input[field] ?? "");
}

/** The range's query-key part ("" without one). */
const rangeKey = (range: QuarterRange | undefined) => (range && (range.from || range.to) ? `${range.from ?? ""}..${range.to ?? ""}` : "");

export type HoldersInput = InstrumentSelector & {
    instruments?: V2HoldersInstruments;
    limit?: number;
    /** 13F quarter end / N-PORT "latest report on or before" (`YYYY-MM-DD`); omitted = the server's default; never sent with `issuer_file` or `13dg`. */
    periodEnd?: string;
    /** 13F only (with `source` "13f"): a quarter range instead of `periodEnd`. */
    range?: QuarterRange;
    /** One source's full list by cursor; omitted = the overview of every source (`meta.sections`, no cursor). */
    source?: V2HolderSource;
};

/** Who holds one instrument (`GET /v1/holders`): one source by cursor, or the overview (one page, `has_more` false). */
export function useHoldersInfinite(input: HoldersInput) {
    const selector = normalizeInstrumentSelector(input, value => value.trim().length > 0);

    const range = input.source === "13f" ? input.range : undefined;

    const periodEnd = input.source === "issuer_file" || input.source === "13dg" || rangeKey(range) ? undefined : input.periodEnd;

    const enabled = selector.enabled && !(selector.kind === "instrument_id" && input.source === "13dg");

    return useEarningsInfinite<V2HoldersResponse>({
        enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getHolders({
            data: selector.kind === "instrument_id"
                ? {
                        apiKey,
                        cursor: input.source ? (cursor ?? undefined) : undefined,
                        instrumentId: selector.value,
                        instruments: input.instruments,
                        limit: input.limit,
                        periodEnd,
                        ...rangeInput(range),
                        source: input.source,
                    }
                : {
                        apiKey,
                        cursor: input.source ? (cursor ?? undefined) : undefined,
                        instruments: input.instruments,
                        limit: input.limit,
                        periodEnd,
                        ...rangeInput(range),
                        source: input.source,
                        symbol: selector.value,
                    },
        }),
        queryKey: ["v2", "holders", selector.kind, selector.value, input.source ?? "overview", periodEnd ?? "", input.instruments ?? "", input.limit ?? "", rangeKey(range)],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

export type HolderChangesInput = InstrumentSelector & {
    comparison?: V2HolderComparison;
    /** Only these managers' changes (CIKs, 1–50). */
    filer?: Array<string>;
    limit?: number;
    periodEnd?: string;
    /** The quarter compared against (default the previous one). */
    priorPeriodEnd?: string;
    /** A change history: every quarter of the range against the quarter before it (no `periodEnd` / `priorPeriodEnd`, ≤ 1 filer). */
    range?: QuarterRange;
    /** Omitted = every change but `unchanged`. */
    type?: Array<V2HolderChangeType>;
};

/** The proven 13F position changes of one security's holders vs the prior quarter, by cursor. */
export function useHolderChangesInfinite(input: HolderChangesInput) {
    const selector = normalizeInstrumentSelector(input, value => value.trim().length > 0);

    return useEarningsInfinite<V2HolderChangesResponse>({
        enabled: selector.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => {
            const { instrumentId: _id, symbol: _symbol, ...rest } = withoutRange(input);

            return getHolderChanges({
                data: selector.kind === "instrument_id"
                    ? { ...rest, apiKey, cursor: cursor ?? undefined, instrumentId: selector.value }
                    : { ...rest, apiKey, cursor: cursor ?? undefined, symbol: selector.value },
            });
        },
        // The key names what is sent: a range drops `periodEnd` / `priorPeriodEnd`.
        queryKey: ["v2", "holder-changes", selector.kind, selector.value, input.comparison ?? "", sentDay(input, "periodEnd"), input.limit ?? "", key(input.type), key(input.filer), sentDay(input, "priorPeriodEnd"), rangeKey(input.range)],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

/** A 13F manager's portfolio by cursor (`GET /v1/filers/{cik}/holdings`); idle for "" (asked on a click). */
export function useFilerHoldingsInfinite(input: { cik: string; instruments?: V2HoldersInstruments; limit?: number; periodEnd?: string; range?: QuarterRange }) {
    return useEarningsInfinite<V2FilerHoldingsResponse>({
        enabled: input.cik.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getFilerHoldings({ data: { ...withoutRange(input), apiKey, cursor: cursor ?? undefined } }),
        queryKey: ["v2", "filer-holdings", input.cik, sentDay(input, "periodEnd"), input.limit ?? "", input.instruments ?? "", rangeKey(input.range)],
        staleTime: SEC_STALE_MS,
    });
}

/** A listed fund's composition by cursor (the freshest one, or the one stored on or before `asOf`); idle for "". */
export function useFundPositionsInfinite(input: FundSelector & { asOf?: string; limit?: number }) {
    const selector = normalizeFundSelector(input);

    const cacheValue = selector.kind === "fund" ? selector.value.toUpperCase() : selector.value;

    return useEarningsInfinite<V2FundPositionsResponse>({
        enabled: selector.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getFundPositions({
            data: selector.kind === "instrument_id"
                ? { apiKey, asOf: input.asOf, cursor: cursor ?? undefined, instrumentId: selector.value, limit: input.limit }
                : { apiKey, asOf: input.asOf, cursor: cursor ?? undefined, fund: selector.value, limit: input.limit },
        }),
        queryKey: ["v2", "fund-positions", selector.kind, cacheValue, input.asOf ?? "", input.limit ?? ""],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

/** A listed fund's sector / country / asset-class weights by cursor (the composition `useFundPositionsInfinite` shows). */
export function useFundWeightsInfinite(input: FundSelector & { asOf?: string; dimension?: string; limit?: number }) {
    const selector = normalizeFundSelector(input);

    const cacheValue = selector.kind === "fund" ? selector.value.toUpperCase() : selector.value;

    return useEarningsInfinite<V2FundWeightsResponse>({
        enabled: selector.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getFundWeights({
            data: selector.kind === "instrument_id"
                ? { apiKey, asOf: input.asOf, cursor: cursor ?? undefined, dimension: input.dimension, instrumentId: selector.value, limit: input.limit }
                : { apiKey, asOf: input.asOf, cursor: cursor ?? undefined, dimension: input.dimension, fund: selector.value, limit: input.limit },
        }),
        queryKey: ["v2", "fund-weights", selector.kind, cacheValue, input.dimension ?? "", input.asOf ?? "", input.limit ?? ""],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

export type InsiderPositionsInput = Pick<InsiderPositionListFilters, "company" | "limit" | "owner"> & {
    enabled: boolean;
    includeUnresolved?: InsiderPositionListFilters["include_unresolved"];
    isDerivative?: InsiderPositionListFilters["is_derivative"];
    securityClass?: InsiderPositionListFilters["security_class"];
    state?: InsiderPositionStateFilter;
};

export type InsiderPositionSelection = {
    id: string;
    observationLimit?: number;
    observationsEnabled?: boolean;
    walkKey: string;
};

function isPositionsRestart(error: unknown): error is ApiRequestError {
    return error instanceof ApiRequestError && error.status === 409 && error.code === "restart_required";
}

function positionsErrorState(error: unknown): null | SecState {
    if (!error) return null;

    // Other conflicts keep their actual problem. Only the specific Positions response retires a walk.
    if (error instanceof ApiRequestError && (error.status === 409 || error.code === "restart_required") && !isPositionsRestart(error)) {
        return { error, kind: "error" };
    }

    return secErrorState(error);
}

function positionsCoverage(readiness: InsiderPositionsResponse["meta"]["readiness"] | undefined): null | SecState {
    if (readiness?.status === "pending") return v2CoverageState({ state: "pending" });

    if (readiness?.status === "partial" || readiness?.missing_history || readiness?.pending_rebuild) {
        return v2CoverageState({ state: "partial" });
    }

    return readiness?.status === "ready" ? null : { kind: "readiness", message: null, reason: null, status: "unknown" };
}

function retireOnPositionsFailure(error: unknown, signal: AbortSignal, retire: (error: ApiRequestError) => void): never {
    const revived = fromSerialized(error);

    if (isPositionsRestart(revived) && !signal.aborted) retire(revived);

    throw revived ?? error;
}

type PositionsPageParam = { cursor: string; snapshot: string };

type PositionsPage = Pick<InsiderPositionsResponse, "has_more" | "next_cursor">;

function usePositionsPages<T extends PositionsPage>(options: {
    enabled: boolean;
    load: (page: null | PositionsPageParam, signal: AbortSignal) => Promise<T>;
    queryKey: ReadonlyArray<unknown>;
    snapshotOf: (first: T) => string;
    retire: (error: ApiRequestError) => void;
    refetchInterval?: (query: { state: { data?: InfiniteData<T, null | PositionsPageParam>; error: Error | null } }) => false | number;
}) {
    return useInfiniteQuery<T, Error, InfiniteData<T, null | PositionsPageParam>, ReadonlyArray<unknown>, null | PositionsPageParam>({
        enabled: options.enabled,
        getNextPageParam: (last, pages, _lastParam, pageParams) => {
            const cursor = last.next_cursor;

            // Both the list and its drilldowns keep the originating pin. A renewed signature can differ.
            const snapshot = options.snapshotOf(pages[0]);

            if (last.has_more && cursor && snapshot && !pageParams.some(page => page?.cursor === cursor)) {
                return { cursor, snapshot };
            }

            return undefined;
        },
        initialPageParam: null,
        queryFn: ({ pageParam, signal }) => options.load(pageParam, signal)
            .catch(error => retireOnPositionsFailure(error, signal, options.retire)),
        queryKey: options.queryKey,
        refetchInterval: options.refetchInterval,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        retry: retryUnlessApiError,
        retryOnMount: false,
        staleTime: Infinity,
    });
}

type PinnedPositionInput = {
    apiKey?: string;
    id: string;
    queryKey: ReadonlyArray<unknown>;
    snapshot: null | string;
    retire: (error: ApiRequestError) => void;
};

function useInsiderPosition({ apiKey, id, queryKey, retire, snapshot }: PinnedPositionInput) {
    return useQuery<InsiderPositionDetailResponse>({
        enabled: Boolean(id && snapshot),
        queryFn: ({ signal }) => getInsiderPosition({ data: { apiKey, id, snapshot: snapshot ?? undefined }, signal })
            .catch(error => retireOnPositionsFailure(error, signal, retire)),
        queryKey: [...queryKey, "detail", snapshot, id],
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        retry: retryUnlessApiError,
        retryOnMount: false,
        staleTime: Infinity,
    });
}

function useInsiderPositionObservations({ apiKey, enabled, id, limit, queryKey, retire, snapshot }: PinnedPositionInput & {
    enabled: boolean;
    limit?: number;
}) {
    return usePositionsPages<InsiderPositionObservationsResponse>({
        enabled: enabled && Boolean(id && snapshot),
        load: (page, signal) => listInsiderPositionObservations({
            data: { apiKey, cursor: page?.cursor, id, limit, snapshot: snapshot ?? undefined },
            signal,
        }),
        queryKey: [...queryKey, "observations", snapshot, id, limit ?? 25],
        retire,
        snapshotOf: () => snapshot ?? "",
    });
}

const POSITIONS_QUERY_KEY = ["v2", "insider-positions"] as const;

/** One active Positions walk, with the full-filter summary and every open drilldown on the same origin pin. */
export function useInsiderPositions(input: InsiderPositionsInput, selection?: InsiderPositionSelection | null) {
    const { apiKey, apiKeyUpdatedAt, hasHydrated } = useApiKey();

    const client = useQueryClient();

    const { enabled, ...filters } = input;

    // Only the presence of the opt-in matters for cache isolation. Explicit false still reaches the API.
    const scope = JSON.stringify([
        filters.company, filters.owner, filters.isDerivative, filters.securityClass, filters.state ?? "open",
        filters.includeUnresolved ?? false, filters.limit ?? 25, apiKeyUpdatedAt,
    ]);

    const queryKey = [...POSITIONS_QUERY_KEY, scope];

    const [retired, setRetired] = React.useState<null | { error: ApiRequestError; scope: string }>(null);

    const [restartVersion, setRestartVersion] = React.useState(0);

    const blocked = retired?.scope === scope ? retired.error : null;

    const active = hasHydrated && enabled && Boolean(filters.company?.trim() || filters.owner?.trim());

    const retire = (error: ApiRequestError) => setRetired({ error, scope });

    const list = usePositionsPages<InsiderPositionsResponse>({
        enabled: active && !blocked,
        load: (page, signal) => listInsiderPositions({ data: { ...filters, apiKey: apiKey ?? undefined, ...page }, signal }),
        queryKey: [...queryKey, "list"],
        refetchInterval: ({ state }) => {
            const pages = state.data?.pages;

            const first = pages?.at(0);

            // Retry incomplete preparation, without rewalking already loaded pages or polling after an error.
            if (state.error || pages?.length !== 1 || first?.data.length !== 0 || first.has_more) return false;

            const coverage = positionsCoverage(first.meta.readiness);

            return coverage?.kind === "readiness" && coverage.status === "pending" ? SEC_PENDING_REFETCH_MS : false;
        },
        retire,
        snapshotOf: first => first.meta.snapshot,
    });

    const listExpired = isPositionsRestart(list.error) ? list.error : null;

    const first = active && !blocked && !listExpired ? list.data?.pages.at(0) : undefined;

    const snapshot = first?.meta.snapshot ?? null;

    const walkKey = snapshot ? JSON.stringify([...queryKey, snapshot, restartVersion]) : null;

    const selected = selection?.walkKey === walkKey ? selection : null;

    const resource = { apiKey: apiKey ?? undefined, id: selected?.id ?? "", queryKey, retire, snapshot };

    const detail = useInsiderPosition(resource);

    const observations = useInsiderPositionObservations({
        ...resource,
        enabled: Boolean(selected?.observationsEnabled) && !isPositionsRestart(detail.error),
        limit: selected?.observationLimit,
    });

    const restartError = blocked ?? listExpired
        ?? (isPositionsRestart(detail.error) ? detail.error : null)
        ?? (isPositionsRestart(observations.error) ? observations.error : null);

    React.useEffect(() => {
        if (blocked) {
            // All observers are disabled before their pages and cached drilldowns are reset together.
            void client.resetQueries({ queryKey: [...POSITIONS_QUERY_KEY, scope] });
        }
    }, [blocked, client, scope]);

    function restart() {
        if (!active) return;

        setRestartVersion(version => version + 1);

        if (blocked) {
            setRetired(null);
        }
        else {
            // A manual fresh start removes old drilldown caches and resets the list to its first query.
            client.removeQueries({ predicate: query => query.queryKey[queryKey.length] !== "list", queryKey });

            void client.resetQueries({ queryKey: [...queryKey, "list"] });
        }
    }

    const current = active && !restartError;

    const meta = current ? first?.meta ?? null : null;

    const coverage = meta ? positionsCoverage(meta.readiness) : null;

    const listError = active ? restartError ?? list.error : null;

    return {
        ...list,
        coverage,
        data: current ? list.data ?? null : null,
        detail: { ...detail, data: current ? detail.data ?? null : null, errorState: positionsErrorState(detail.error) },
        error: listError,
        errorState: positionsErrorState(listError),
        hasNextPage: current && list.hasNextPage,
        isGenuineEmpty: Boolean(meta && meta.unresolved_count === 0 && !coverage && !listError && first?.data.length === 0 && !first.has_more),
        meta,
        observations: {
            ...observations,
            data: current && selected?.observationsEnabled ? observations.data ?? null : null,
            errorState: selected?.observationsEnabled ? positionsErrorState(observations.error) : null,
            hasNextPage: current && Boolean(selected?.observationsEnabled) && observations.hasNextPage,
        },
        restart,
        walkKey: current ? walkKey : null,
    };
}

export type V2InsiderTradesInput = {
    /** Ticker or CIK; "" = none (then `owner` alone scopes the list). */
    company: string;
    /** Day (`YYYY-MM-DD`): `filed_at.gte` (the spec's `format: date`; an instant is a 400, [FU2994]). */
    from?: string;
    /** true = derivative lines only, false = non-derivative only; omitted = both. */
    isDerivative?: boolean;
    limit?: number;
    /** Reporting-owner CIKs or names, comma-joined (`owner=`): with a company, that company's lines of these insiders. */
    owner?: string;
    /** true = no company and no owner: the newest trades of every covered company (Data API 19.7.0). */
    feed?: boolean;
    side?: V2InsiderSide;
    sort?: V2InsiderTradesSort;
    /** Day (`YYYY-MM-DD`), inclusive: `filed_at.lte`. */
    to?: string;
    /** Days (`YYYY-MM-DD`), inclusive: `transaction_date.gte` / `.lte` (rows without a transaction date drop out). */
    tradedFrom?: string;
    tradedTo?: string;
};

/** A company's insider trades, newest filed first, by cursor. A 404 `not_covered` (none ever stored) is a page state. */
export function useV2InsiderTradesInfinite(input: V2InsiderTradesInput) {
    const company = input.company.trim() || undefined;

    return useEarningsInfinite<V2InsiderTradesResponse>({
        enabled: Boolean(company || input.owner || input.feed),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2InsiderTrades({
            data: {
                apiKey,
                company,
                cursor: cursor ?? undefined,
                filedAtGte: input.from,
                filedAtLte: input.to,
                isDerivative: input.isDerivative,
                limit: input.limit,
                owner: input.owner,
                side: input.side,
                sort: input.sort,
                transactionDateGte: input.tradedFrom,
                transactionDateLte: input.tradedTo,
            },
        }),
        queryKey: [
            "v2",
            "insider-trades",
            input.company,
            input.owner ?? "",
            input.side ?? "",
            input.from ?? "",
            input.to ?? "",
            input.limit ?? "",
            input.tradedFrom ?? "",
            input.tradedTo ?? "",
            input.isDerivative ?? "",
            input.sort ?? "",
            input.feed ?? "",
        ],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

export type V2InsiderHoldingsInput = {
    /** Ticker or CIK; "" = none (then `owner` alone scopes the list). */
    company: string;
    /** true = derivative lines only, false = non-derivative only; omitted = both. */
    isDerivative?: boolean;
    limit?: number;
    /** Reporting-owner CIKs, comma-joined (`owner=`). */
    owner?: string;
    sort?: V2InsiderHoldingsSort;
};

/** Form 3 / 4 / 5 holding lines (no transaction), newest reported first, by cursor; status-aware like the trades. */
export function useV2InsiderHoldingsInfinite(input: V2InsiderHoldingsInput) {
    const company = input.company.trim() || undefined;

    return useEarningsInfinite<V2InsiderHoldingsResponse>({
        enabled: Boolean(company || input.owner),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2InsiderHoldings({
            data: { apiKey, company, cursor: cursor ?? undefined, isDerivative: input.isDerivative, limit: input.limit, owner: input.owner, sort: input.sort },
        }),
        queryKey: ["v2", "insider-holdings", input.company, input.owner ?? "", input.isDerivative ?? "", input.sort ?? "", input.limit ?? ""],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

export type V2BeneficialOwnershipInput = {
    /** Tickers / CIKs, comma-joined (`company=`); undefined = none (then `filer` alone scopes the list). */
    company?: string;
    /** false = the whole amendment chain; undefined = the API's default (latest filing per company / holder / class). */
    current?: boolean;
    /** Reporting-person CIKs, comma-joined (`filer=`). */
    filer?: string;
    /** Days (`YYYY-MM-DD`), inclusive: `filed_at.gte` / `.lte`. */
    from?: string;
    limit?: number;
    /** true = every company's filings of the filed window (≤ 7 days) when neither `company` nor `filer` is named. */
    marketWide?: boolean;
    to?: string;
    type?: V2BeneficialOwnershipType;
};

/** Schedule 13D / 13G filings by cursor (Data API 11.5); idle until a company, a filer or the market-wide read is asked. */
export function useV2BeneficialOwnershipInfinite(input: V2BeneficialOwnershipInput) {
    return useEarningsInfinite<V2BeneficialOwnershipResponse>({
        enabled: Boolean(input.company || input.filer || input.marketWide),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2BeneficialOwnership({
            data: {
                apiKey,
                company: input.company,
                current: input.current,
                cursor: cursor ?? undefined,
                filedAtGte: input.from,
                filedAtLte: input.to,
                filer: input.filer,
                limit: input.limit,
                type: input.type,
            },
        }),
        queryKey: [
            "v2",
            "beneficial-ownership",
            input.company ?? "",
            input.filer ?? "",
            input.type ?? "",
            input.current ?? "",
            input.from ?? "",
            input.to ?? "",
            input.limit ?? "",
        ],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

export type V2InsiderSaleNoticesInput = {
    /** Tickers / CIKs, comma-joined (`company=`); undefined = none (then `owner` alone scopes the list). */
    company?: string;
    /** Days (`YYYY-MM-DD`), inclusive: `filed_at.gte` / `.lte`. */
    from?: string;
    limit?: number;
    /** true = every issuer's notices of the filed window (≤ 7 days) when neither `company` nor `owner` is named. */
    marketWide?: boolean;
    /** Seller CIKs, comma-joined (`owner=`). */
    owner?: string;
    to?: string;
};

/** Form 144 notices of a proposed sale by cursor (Data API 11.5); idle until a company, a seller or the market-wide read is asked. */
export function useV2InsiderSaleNoticesInfinite(input: V2InsiderSaleNoticesInput) {
    return useEarningsInfinite<V2InsiderSaleNoticesResponse>({
        enabled: Boolean(input.company || input.owner || input.marketWide),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2InsiderSaleNotices({
            data: { apiKey, company: input.company, cursor: cursor ?? undefined, filedAtGte: input.from, filedAtLte: input.to, limit: input.limit, owner: input.owner },
        }),
        queryKey: ["v2", "insider-sale-notices", input.company ?? "", input.owner ?? "", input.from ?? "", input.to ?? "", input.limit ?? ""],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

export type V2IposInput = {
    company?: string;
    isSpac?: boolean;
    limit?: number;
    /** `YYYY-MM-DD`: `listing_date.gte`. */
    listingDateGte?: string;
    /** `YYYY-MM-DD`: `listing_date.lte`. */
    listingDateLte?: string;
    sort?: V2IposSort;
    stage?: Array<V2IpoStage>;
};

/** Offerings by cursor (one row per offering: registration track + listing-calendar row). `enabled: false` holds the
 * first request (the Upcoming tab's undated tail waits for the dated list). SEC filer metadata opts out of automatic
 * refresh: one bounded page, then only explicit paging. */
export function useV2IposInfinite(input: V2IposInput, { automaticRefresh = true, enabled = true }: { automaticRefresh?: boolean; enabled?: boolean } = {}) {
    return useEarningsInfinite<V2IposResponse>({
        enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2Ipos({ data: { ...input, apiKey, cursor: cursor ?? undefined } }),
        queryKey: [
            "v2",
            "ipos",
            input.company ?? "",
            key(input.stage),
            input.sort ?? "",
            input.limit ?? "",
            String(input.isSpac ?? ""),
            input.listingDateGte ?? "",
            input.listingDateLte ?? "",
        ],
        refetchCachedPages: automaticRefresh ? undefined : false,
        refetchInterval: automaticRefresh ? refetchWhileCoveragePending : undefined,
        staleTime: SEC_STALE_MS,
    });
}

export type OfferingsInput = {
    /** ONE issuer CIK or listed ticker; omitted = every offering (`/offerings`). */
    company?: string;
    enabled?: boolean;
    exemption?: string;
    /** Days (`YYYY-MM-DD`), inclusive: the latest filing's `filed_at.gte` / `.lte`. */
    filedFrom?: string;
    filedTo?: string;
    industry?: string;
    isAmendment?: boolean;
    limit?: number;
    /** USD: `total_sold.gte`. */
    totalSoldGte?: number;
};

/** Form D private offerings by cursor (a filer's with `company` = its CIK; every issuer's without); idle while `enabled` is false. */
export function useV2OfferingsInfinite(input: OfferingsInput) {
    const { enabled = true, filedFrom, filedTo, ...query } = input;

    return useEarningsInfinite<V2OfferingsResponse>({
        enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2Offerings({ data: { ...query, apiKey, cursor: cursor ?? undefined, filedGte: filedFrom, filedLte: filedTo } }),
        queryKey: [
            "v2",
            "offerings",
            query.company ?? "",
            query.limit ?? "",
            filedFrom ?? "",
            filedTo ?? "",
            query.exemption ?? "",
            query.industry ?? "",
            query.isAmendment ?? "",
            query.totalSoldGte ?? "",
        ],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

// Financials + Metrics groups on v2 (`/v1/financials/*`, `/v1/metrics/*`, `/v1/segments*`, `/v1/facts/*`, backend
// tasks/data-api-v2 task 5). Status-aware (`errorMessage: null`): the plan gate of a view (403 `plan_required`) and
// 404 `not_covered` are page states. A first page with `meta.coverage.state: pending` (`data: []`: the statement table
// is filled after a release) is asked again every 30 s.

const FINANCIALS_STALE_MS = 10 * 60 * 1000;

export type V2FinancialsInput = {
    /** Point in time (`YYYY-MM-DD`): the newest rendering filed on or before it. */
    asOf?: string;
    basis: V2FinancialsBasis;
    company: string;
    /** As-reported only (never sent on standardized: an unknown parameter is a 400). */
    displaySign?: V2DisplaySign;
    /** Optional enable gate (default true), composed with company, key hydration and point-in-time guards. */
    enabled?: boolean;
    /** Accession: pin one filing's rendering. */
    filing?: string;
    /** `fiscal_year.gte` / `fiscal_year.lte`: the fiscal-year window. */
    fiscalYearGte?: number;
    fiscalYearLte?: number;
    limit?: number;
    period: FiscalPeriodType;
    /** Bounded first-page availability probe: no retry, no polling, no automatic refetch, never refreshes a stale multipage cache. */
    probeOnly?: boolean;
    /** Both bases: include only directly reported values (`quality === "reported"`), plus necessary structural ancestors. */
    reportedOnly?: boolean;
    /** Any of; omitted = all three. */
    statement?: Array<StatementType>;
    view: V2FinancialsView;
};

/** One page of the statement operation that `basis` × `view` names. */
function fetchStatementsPage(input: V2FinancialsInput, cursor: null | string, apiKey: string | undefined): Promise<V2StatementsResponse> {
    const base = {
        apiKey,
        asOf: input.asOf,
        company: input.company,
        cursor: cursor ?? undefined,
        filing: input.filing,
        fiscalYearGte: input.fiscalYearGte,
        fiscalYearLte: input.fiscalYearLte,
        limit: input.limit,
        period: input.period,
        reportedOnly: input.reportedOnly,
        statement: input.statement,
    };

    if (input.basis === "standardized") {
        switch (input.view) {
            case "detailed":
                return getV2StandardizedDetailed({ data: base });
            case "presentation":
                return getV2StandardizedPresentation({ data: base });
            case "summary":
                return getV2Standardized({ data: base });
        }
    }

    const data = { ...base, displaySign: input.displaySign };

    switch (input.view) {
        case "detailed":
            return getV2AsReportedDetailed({ data });
        case "presentation":
            return getV2AsReportedPresentation({ data });
        case "summary":
            return getV2AsReported({ data });
    }
}

/** A company's statements (one row per fiscal period, newest first) by cursor, in the basis × view's shape. */
export function useV2FinancialsInfinite(input: V2FinancialsInput) {
    const asReported = input.basis === "as-reported";

    const probeOnly = input.probeOnly === true;

    const client = useQueryClient();

    const { apiKeyUpdatedAt } = useApiKey();

    const normalKey = [
        "v2",
        "financials",
        FINANCIAL_CONTRACT_PIN,
        input.basis,
        input.view,
        input.company,
        key(input.statement),
        input.period,
        input.asOf ?? "",
        input.filing ?? "",
        String(input.reportedOnly ?? ""),
        asReported ? input.displaySign ?? "" : "",
        input.limit ?? "",
        input.fiscalYearGte ?? "",
        input.fiscalYearLte ?? "",
    ];

    const fullNormalKey = [...normalKey, String(apiKeyUpdatedAt)];

    const cachedNormalQuery = probeOnly
        ? client.getQueryCache().find<InfiniteData<V2StatementsResponse, null | string>>({ exact: true, queryKey: fullNormalKey })
        : undefined;

    const hasCachedNormal = Boolean(cachedNormalQuery?.state.data && cachedNormalQuery.state.data.pages.length > 0);

    const normalCacheIsFresh = hasCachedNormal && !cachedNormalQuery!.isStaleByTime(FINANCIALS_STALE_MS);

    // Never refresh a stale multipage cache as a probe: use a bounded isolated first-page read instead,
    // seeding the normal cache only if it cannot overwrite newer data or discard older pages.
    const isolatedProbe = probeOnly && hasCachedNormal && !normalCacheIsFresh;

    const queryKey = isolatedProbe
        ? ["v2", "financials-probe", ...normalKey.slice(2)]
        : normalKey;

    return useEarningsInfinite<V2StatementsResponse>({
        enabled: (input.enabled ?? true) && input.company.trim().length > 0 && exclusivePointInTime(input),
        errorMessage: null,
        fetchPage: async (cursor, apiKey) => {
            const startedAt = Date.now();

            const response = await fetchStatementsPage(input, isolatedProbe ? null : cursor, apiKey);

            if ((input.filing || input.asOf) && !matchesReportedScope(response, input)) {
                rejectReportedResponse(response, "The statement response did not identify the selected filing or date.");
            }

            if (isolatedProbe) {
                const current = client.getQueryState<InfiniteData<V2StatementsResponse, null | string>>(fullNormalKey);

                const canSeed = !current?.data
                    || (
                        current.data.pages.length <= 1
                        && current.fetchStatus !== "fetching"
                        && (current.isInvalidated || current.dataUpdatedAt < startedAt)
                    );

                if (canSeed) {
                    client.setQueryData<InfiniteData<V2StatementsResponse, null | string>>(fullNormalKey, {
                        pageParams: [null],
                        pages: [response],
                    });
                }
            }

            return response;
        },
        queryKey,
        refetchCachedPages: probeOnly ? false : undefined,
        refetchInterval: probeOnly ? undefined : refetchWhileCoveragePending,
        retry: probeOnly ? false : undefined,
        retryOnMount: probeOnly ? false : undefined,
        staleTime: FINANCIALS_STALE_MS,
    });
}

type V2PeriodListInput = PointInTimeSelection & { company: string; fiscalYearGte?: number; fiscalYearLte?: number; limit?: number; period: FiscalPeriodType };

/** The fiscal-year window's query-key entries ("" = unset). */
const fiscalYearKey = (input: V2PeriodListInput) => [input.fiscalYearGte ?? "", input.fiscalYearLte ?? ""];

/** A historical page must echo its selection before any rows enter the query cache. */
async function readDerivedPage<T extends {
    data: ReadonlyArray<{ source?: { accession: string; filed_at: string } }>;
    meta: { point_in_time?: null | PointInTime };
}>(result: Promise<T>, input: PointInTimeSelection): Promise<T> {
    const page = await result;

    const filing = input.filing ? filingAccession.safeParse(input.filing).data : undefined;

    const sourcesMatch = (!input.asOf && !input.filing) || page.data.every(({ source }) =>
        source && sourceInScope(source, input) && (!filing || source.accession === filing));

    return requireHistoricalEcho(page, matchesPointInTime(page.meta.point_in_time, input) && sourcesMatch);
}

const pointInTimeKey = (input: PointInTimeSelection) => [input.asOf ?? "", input.filing ?? ""];

/** Ratios per period by cursor (`category` any of). */
export function useV2RatiosInfinite(input: V2PeriodListInput & { category?: Array<V2RatioCategory> }) {
    return useEarningsInfinite<V2RatiosResponse>({
        enabled: input.company.trim().length > 0 && exclusivePointInTime(input),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => readDerivedPage(getV2Ratios({ data: { ...input, apiKey, cursor: cursor ?? undefined } }), input),
        queryKey: ["v2", "metrics", "ratios", input.company, input.period, key(input.category), input.limit ?? "", ...fiscalYearKey(input), ...pointInTimeKey(input)],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: FINANCIALS_STALE_MS,
    });
}

/** Growth per period by cursor (`basis` omitted = both bases, one row each). */
export function useV2GrowthInfinite(input: V2PeriodListInput & { basis?: V2GrowthBasis }) {
    return useEarningsInfinite<V2GrowthResponse>({
        enabled: input.company.trim().length > 0 && exclusivePointInTime(input),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => readDerivedPage(getV2Growth({ data: { ...input, apiKey, cursor: cursor ?? undefined } }), input),
        queryKey: ["v2", "metrics", "growth", input.company, input.period, input.basis ?? "", input.limit ?? "", ...fiscalYearKey(input), ...pointInTimeKey(input)],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: FINANCIALS_STALE_MS,
    });
}

/** CAGR per period by cursor (`horizon` omitted = every horizon, one row each). */
export function useV2CagrInfinite(input: V2PeriodListInput & { expand?: V2CagrExpansion; horizon?: V2CagrHorizon }) {
    return useEarningsInfinite<V2CagrResponse>({
        enabled: input.company.trim().length > 0 && exclusivePointInTime(input),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => readDerivedPage(getV2Cagr({ data: { ...input, apiKey, cursor: cursor ?? undefined } }), input),
        queryKey: ["v2", "metrics", "cagr", input.company, input.period, input.horizon ?? "", input.expand ?? "", input.limit ?? "", ...fiscalYearKey(input), ...pointInTimeKey(input)],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: FINANCIALS_STALE_MS,
    });
}

export type V2SegmentsInput = V2PeriodListInput & {
    axis?: Array<string>;
    /** One quarter of ONE fiscal year (`fiscalYearGte` = `fiscalYearLte`), period quarterly / ytd / ttm. */
    fiscalQuarter?: number;
    followLinks?: boolean;
    metric?: Array<string>;
    segmentIds?: Array<string>;
};

/** Segment facts by cursor (one row per fact). */
export function useV2SegmentsInfinite(input: V2SegmentsInput) {
    return useEarningsInfinite<V2SegmentsResponse>({
        enabled: input.company.trim().length > 0 && exclusivePointInTime(input),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => readDerivedPage(getV2Segments({ data: { ...input, apiKey, cursor: cursor ?? undefined } }), input),
        queryKey: ["v2", "segments", input.company, input.period, key(input.metric), key(input.axis), key(input.segmentIds), input.followLinks ?? false, input.limit ?? "", ...fiscalYearKey(input), input.fiscalQuarter ?? "", ...pointInTimeKey(input)],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: FINANCIALS_STALE_MS,
    });
}

/** Segment facts with lineage by cursor. */
export function useV2SegmentsDetailedInfinite(input: V2SegmentsInput) {
    return useEarningsInfinite<V2SegmentsDetailedResponse>({
        enabled: input.company.trim().length > 0 && exclusivePointInTime(input),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => readDerivedPage(getV2SegmentsDetailed({ data: { ...input, apiKey, cursor: cursor ?? undefined } }), input),
        queryKey: ["v2", "segments", "detailed", input.company, input.period, key(input.metric), key(input.axis), key(input.segmentIds), input.followLinks ?? false, input.limit ?? "", ...fiscalYearKey(input), input.fiscalQuarter ?? "", ...pointInTimeKey(input)],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: FINANCIALS_STALE_MS,
    });
}

/** Column, cutoff, and filter scope bound to a standardized fact explanation or place lookup. */
export type V2FactScope = PointInTimeSelection & {
    basis?: V2FinancialsBasis;
    company?: string;
    displaySign?: V2DisplaySign;
    maxDepth?: number;
    maxMembers?: number;
    member?: string;
    period?: FiscalPeriodType | string;
    reportedOnly?: boolean;
    statement?: StatementType;
};

const factScopeKey = (options: V2FactScope) => [
    options.company ?? "",
    options.statement ?? "",
    options.basis ?? "standardized",
    options.period ?? "",
    options.member ?? "",
    options.asOf ?? "",
    options.filing ?? "",
    options.displaySign ?? "",
    String(options.reportedOnly ?? ""),
    options.maxDepth ?? "",
    options.maxMembers ?? "",
];

/** Why a standardized fact has its value; idle for a null id or conflicting selectors; fails closed on selector mismatch. */
export function useV2Fact(factId: null | string, options: V2FactScope = {}) {
    return useEarningsQuery<V2FactResponse>({
        enabled: Boolean(factId) && exclusivePointInTime(options),
        errorMessage: null,
        load: async (apiKey) => {
            const response = await getV2Fact({
                data: {
                    apiKey,
                    asOf: options.asOf,
                    factId: factId ?? "",
                    filing: options.filing,
                    maxDepth: options.maxDepth,
                    maxMembers: options.maxMembers,
                },
            });

            return requireHistoricalEcho(response, response.fact_id === factId && matchesFactSelector(response.selector, options));
        },
        queryKey: ["v2", "fact", FINANCIAL_CONTRACT_PIN, factId ?? "", ...factScopeKey(options)],
        staleTime: FINANCIALS_STALE_MS,
    });
}

/** One as-reported concept and period of a company: the "Filed values" panel's request. */
export type FinancialVintagesTarget = { company: string; concept: string; member?: string; periodEnd: string; periodStart?: null | string };

/**
 * Every filing that stated a value for the concept and period, oldest first (`GET /v1/financials/vintages`, one page of
 * 200: a value is rarely filed more than a handful of times); null = idle. Status-aware: the panel renders the error.
 */
export function useFinancialVintages(target: FinancialVintagesTarget | null) {
    return useEarningsQuery<V2FinancialVintagesResponse>({
        enabled: target !== null,
        errorMessage: null,
        load: apiKey => getFinancialVintages({
            data: {
                apiKey,
                company: target?.company ?? "",
                concept: target?.concept ?? "",
                limit: 200,
                member: target?.member,
                periodEnd: target?.periodEnd ?? "",
                periodStart: target?.periodStart ?? undefined,
            },
        }),
        queryKey: ["v2", "financial-vintages", FINANCIAL_CONTRACT_PIN, target?.company ?? "", target?.concept ?? "", target?.member ?? "", target?.periodEnd ?? "", target?.periodStart ?? ""],
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        staleTime: FINANCIALS_STALE_MS,
    });
}

export type V2DebtSchedulesInput = { company: string; limit?: number; period?: V2DebtSchedulePeriod };

/**
 * The published debt maturity outcomes of one company's 10-K / 10-Q filings, newest report first, by cursor
 * (`GET /v1/financials/debt-schedules`, the API's default window of 3,660 days). Status-aware: the tab renders the
 * plan gate, 404 `not_covered` and 503 `unavailable` (reads switched off); a pending first page is asked again a few
 * times (`debtSchedulePendingRefetch`), never for a company outside coverage (`debt_schedule_publication_missing`).
 */
export function useV2DebtSchedulesInfinite(input: V2DebtSchedulesInput) {
    return useEarningsInfinite<V2DebtSchedulesResponse>({
        enabled: input.company.trim().length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2DebtSchedules({ data: { ...input, apiKey, cursor: cursor ?? undefined } }),
        queryKey: ["v2", "debt-schedules", input.company, input.period ?? "", input.limit ?? ""],
        refetchInterval: query => debtSchedulePendingRefetch(query.state.data?.pages.at(0), query.state.dataUpdateCount),
        staleTime: FINANCIALS_STALE_MS,
    });
}

/**
 * One filing's debt maturity outcome by accession (`accession=`; "" = idle): its row, or — for a filing whose table
 * could not be read (`unsupported`, never listed in a window) — an empty page whose `meta.coverage.reason` says why.
 */
export function useV2DebtScheduleFiling(company: string, accession: string) {
    return useEarningsQuery<V2DebtSchedulesResponse>({
        enabled: company.trim().length > 0 && accession.length > 0,
        errorMessage: null,
        load: apiKey => getV2DebtSchedules({ data: { accession, apiKey, company, limit: 1 } }),
        queryKey: ["v2", "debt-schedule", company, accession],
        // A filing the store is still reading is asked again, like a pending list (capped, never outside coverage).
        refetchInterval: query => debtSchedulePendingRefetch(query.state.data, query.state.dataUpdateCount),
        staleTime: FINANCIALS_STALE_MS,
    });
}

export type ReportedLookupScope = Pick<V2FinancialsInput, "asOf" | "displaySign" | "filing" | "reportedOnly">;

export type AsReportedPageScope = Pick<V2FinancialsInput, "company" | "period"> & ReportedLookupScope & { statement: StatementType };

export type AsReportedDetailedPeriodTarget = AsReportedPageScope & {
    accession: string;
    cik: string;
    filedAt: string;
    fiscalQuarter: number;
    fiscalYear: number;
    periodEnd: string;
    periodStart: null | string;
};

/** `meta.point_in_time` identifies the rendering. `row.source` identifies the filing carrying the statement. */
function matchesReportedScope(response: V2StatementsResponse, scope: ReportedLookupScope | undefined) {
    const actual = response.meta.point_in_time;

    return matchesPointInTime(actual, scope ?? {})
        && response.data.every(row => sourceInScope(row.source, scope));
}

function rejectReportedResponse(response: V2StatementsResponse, message: string): never {
    const error = new ApiRequestError(502, { error: "statement_rendition_mismatch", message });

    fileRequests(error, requestsOf(response));
    throw error;
}

/** Formula data is shared by the explained cells of one exact rendition. */
export function useAsReportedDetailedPeriod(target: AsReportedDetailedPeriodTarget | null) {
    return useEarningsQuery({
        enabled: target !== null && exclusivePointInTime(target),
        errorMessage: null,
        load: async (apiKey) => {
            if (!target) throw new Error("No period selected.");

            const response = await getV2AsReportedDetailed({
                data: {
                    apiKey,
                    asOf: target.asOf,
                    company: target.company,
                    displaySign: target.displaySign,
                    filing: target.filing,
                    fiscalQuarter: target.period === "annual" ? undefined : target.fiscalQuarter,
                    fiscalYear: target.fiscalYear,
                    limit: 1,
                    period: target.period,
                    reportedOnly: target.reportedOnly,
                    statement: [target.statement],
                },
            });

            const row = response.data[0];

            if (!matchesReportedScope(response, target) || response.data.length !== 1
                || row.company.cik !== target.cik || row.period !== target.period
                || row.fiscal_year !== target.fiscalYear || row.fiscal_quarter !== target.fiscalQuarter
                || row.period_start !== target.periodStart || row.period_end !== target.periodEnd
                || row.source.accession !== target.accession || row.source.filed_at !== target.filedAt) {
                rejectReportedResponse(response, "The detailed response did not identify the selected period and filing.");
            }

            return response;
        },
        queryKey: ["v2", "financials-detailed-period", FINANCIAL_CONTRACT_PIN, target],
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        retry: false,
        staleTime: FINANCIALS_STALE_MS,
    });
}

/**
 * The as-reported detailed rows that hold a formula member's filed value (`company` = a CIK or ticker; null = idle):
 * one request of the member's period type over the fiscal years around its end, every statement — the member's own
 * filing and inline-XBRL element are read from them (`findValueSource`).
 */
export function useReportedValueLookup(company: null | string, lookup: null | ValueLookup, scope?: ReportedLookupScope) {
    return useEarningsQuery<V2AsReportedDetailedResponse>({
        enabled: Boolean(company) && lookup !== null && exclusivePointInTime(scope ?? {}),
        errorMessage: null,
        load: async (apiKey) => {
            const response = await getV2AsReportedDetailed({
                data: {
                    apiKey,
                    asOf: scope?.asOf,
                    company: company ?? "",
                    displaySign: scope?.displaySign,
                    filing: scope?.filing,
                    fiscalYearGte: lookup?.fiscalYearGte,
                    fiscalYearLte: lookup?.fiscalYearLte,
                    limit: 20,
                    period: lookup?.period ?? "annual",
                    reportedOnly: scope?.reportedOnly,
                },
            });

            if (!matchesReportedScope(response, scope)) {
                rejectReportedResponse(response, "The response did not identify the selected filing or date.");
            }

            return response;
        },
        queryKey: ["v2", "financials-value-lookup", FINANCIAL_CONTRACT_PIN, company ?? "", lookup?.period ?? "", lookup?.fiscalYearGte ?? "", lookup?.fiscalYearLte ?? "", scope?.asOf ?? "", scope?.filing ?? "", scope?.displaySign ?? "", scope?.reportedOnly ?? false],
        retry: false,
        staleTime: FINANCIALS_STALE_MS,
    });
}

// Account (`/v1/me`, `/v1/me/usage`, 0 credits) and the IPO detail (backend tasks/data-api-dashboard O5).

/** The query key prefix of `useMe` (the root's query cache asks it again after any 401). */
export const ME_QUERY_KEY = ["v2", "me"] as const;

/**
 * Who the caller is (plan, limits, credits, allowed families): the key validator of the key gate and the plan source of
 * product badges. Status-aware (a 401 = no or an invalid key, the gate's onboarding card; no toast) and never retried on an
 * API answer.
 */
export function useMe() {
    return useEarningsQuery<V2Me>({
        enabled: true,
        errorMessage: null,
        load: apiKey => getMe({ data: { apiKey } }),
        queryKey: ME_QUERY_KEY,
        staleTime: 5 * 60 * 1000,
    });
}

export type KeyState = "checking" | "invalid" | "ready" | "unavailable";

/**
 * The key gate's state from `useMe`: `checking` until the store is hydrated and `/v1/me` answered, `invalid` on a 401
 * (no key at all is a 401 too, answered without a network call), `unavailable` on any other failure (the pages still
 * render and show their own errors), else `ready`.
 */
export function useKeyState(): { me: null | V2Me; state: KeyState } {
    const hasHydrated = useApiKeyStore(s => s.hasHydrated);

    const { data, error, isLoading } = useMe();

    return keyStateOf({ data, error, hasHydrated, isLoading });
}

/**
 * `useKeyState`'s rule (pure). A 401 wins over an earlier answer: a key revoked mid-session keeps the old `me` in the
 * cache while its refetch (asked again after any 401, `__root.tsx`) is refused, and the gate must show the card.
 */
export function keyStateOf({ data, error, hasHydrated, isLoading }: { data: null | V2Me; error: unknown; hasHydrated: boolean; isLoading: boolean }): { me: null | V2Me; state: KeyState } {
    if (isUnauthorized(error)) return { me: null, state: "invalid" };

    if (data) return { me: data, state: "ready" };

    if (error) return { me: null, state: "unavailable" };

    return { me: null, state: !hasHydrated || isLoading ? "checking" : "unavailable" };
}

/** Whether a query key is `useMe`'s (`[...ME_QUERY_KEY, <key version>]`), not another `/v1/me*` query. */
export function isMeQueryKey(queryKey: ReadonlyArray<unknown>) {
    return queryKey.length === ME_QUERY_KEY.length + 1 && ME_QUERY_KEY.every((part, index) => queryKey[index] === part);
}

/** Whether requests outside the gated page (top bar, sidebar) may run: the key answered `/v1/me`. */
export function useKeyReady() {
    return useKeyState().state === "ready";
}

/** The caller's usage over a window of days (`/v1/me/usage?days=`). */
export function useMyUsage(days: number) {
    return useEarningsQuery<V2Usage>({
        enabled: true,
        errorMessage: null,
        load: apiKey => getMyUsage({ data: { apiKey, days } }),
        queryKey: ["v2", "me", "usage", days],
        staleTime: 60 * 1000,
    });
}

/** One offering (`/v1/ipos/{ipo_id}`, the IPO calendar's row detail); idle for "". */
export function useIpo(ipoId: string) {
    return useEarningsQuery<V2IpoDetail>({
        enabled: ipoId.length > 0,
        errorMessage: null,
        load: apiKey => getIpo({ data: { apiKey, ipoId } }),
        queryKey: ["v2", "ipo", ipoId],
        staleTime: SEC_STALE_MS,
    });
}

export type V2IpoFinancialsOptions = PointInTimeSelection & {
    basis?: V2IpoFinancialBasis;
    reportedOnly?: boolean;
    statement?: V2IpoFinancialStatement;
    /** Offering registration track key (e.g. `333-299903`); included in the query key to prevent prior-track cache reuse. */
    trackKey?: string;
    withFormula?: boolean;
};

export const ipoFinancialsQueryKey = (ipoId: string, options: V2IpoFinancialsOptions = {}) => [
    "v2",
    "ipo-financials",
    FINANCIAL_CONTRACT_PIN,
    ipoId,
    options.trackKey ?? "",
    options.basis ?? "as_reported",
    options.statement ?? "",
    options.filing ?? "",
    options.asOf ?? "",
    String(options.reportedOnly ?? false),
    String(options.withFormula ?? false),
] as const;

/** Fetch only when the Financials tab is opened; scoped by offering, track, basis, statement, cutoff, filters and proof. */
export function useIpoFinancials(ipoId: string, options: V2IpoFinancialsOptions = {}) {
    const enabled = ipoId.length > 0 && !ipoId.startsWith("l-") && exclusivePointInTime(options);

    return useEarningsQuery<V2IpoFinancials>({
        enabled,
        errorMessage: null,
        load: async (apiKey) => {
            const response = await getIpoFinancials({
                data: {
                    apiKey,
                    asOf: options.asOf,
                    basis: options.basis,
                    filing: options.filing,
                    ipoId,
                    reportedOnly: options.reportedOnly,
                    statement: options.statement,
                    withFormula: options.withFormula,
                },
            });

            return requireHistoricalEcho(response, matchesIpoSelector(response.meta.selector, options));
        },
        queryKey: ipoFinancialsQueryKey(ipoId, options),
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        staleTime: SEC_STALE_MS,
    });
}

export const useV2IpoFinancials = useIpoFinancials;

// Browse lists (backend tasks/data-api-dashboard O5): `/instruments` and `/institutions` by cursor.

export type InstrumentsListInput = {
    /** A 9-character CUSIP (`cusip=`, Data API 19.0); not with `isin` or `instrumentId`. */
    cusip?: string;
    exchange?: string;
    /** Exact permanent 32-char lowercase hex UUIDv7 ID (`instrument_id=`); mutually exclusive with `q`, `cusip`, `isin`. */
    instrumentId?: string;
    /** Unset = the API default (listed today). */
    isActive?: V2ActiveFilter;
    /** A 12-character US ISIN (`isin=`); not with `cusip` or `instrumentId`. */
    isin?: string;
    limit?: number;
    q?: string;
    sort?: V2InstrumentsSort;
    structure?: Array<V2FundStructure>;
    type?: Array<V2InstrumentType>;
};

/** Every exchange-traded symbol (`GET /v1/instruments`, filters + sort) by cursor; status-aware (the page renders errors). */
export function useInstrumentsInfinite(input: InstrumentsListInput) {
    const q = input.q?.trim() || undefined;

    const instrumentId = input.instrumentId;

    const enabled = instrumentId === undefined || (isInstrumentId(instrumentId) && !q && !input.cusip && !input.isin);

    const selectorKind = instrumentId !== undefined ? "instrument_id" : (input.isin ? "isin" : (input.cusip ? "cusip" : "browse"));

    const selectorValue = instrumentId ?? input.isin ?? input.cusip ?? q ?? "";

    return useEarningsInfinite<V2InstrumentsResponse>({
        enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getInstruments({
            data: { ...input, apiKey, cursor: cursor ?? undefined, limit: input.limit ?? 50, query: q },
        }),
        queryKey: ["v2", "instruments", "list", selectorKind, selectorValue, key(input.type), key(input.structure), input.exchange ?? "", input.isActive ?? "", input.sort ?? "", input.limit ?? ""],
        staleTime: V2_STALE_MS,
    });
}

export type FilersListInput = { limit?: number; phase?: V2FilerPhase; q?: string; sort?: V2FilersSort };

/** The filer registry by cursor (`GET /v1/filers`, 1 credit a page): `phase=manager` = the 13F institutions. */
export function useV2FilersInfinite(input: FilersListInput) {
    const q = input.q?.trim() || undefined;

    return useEarningsInfinite<V2FilersResponse>({
        enabled: true,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2Filers({ data: { ...input, apiKey, cursor: cursor ?? undefined, q } }),
        queryKey: ["v2", "filers", "list", input.phase ?? "", q ?? "", input.sort ?? "", input.limit ?? ""],
        staleTime: SEC_STALE_MS,
    });
}

// People (backend tasks/data-api-dashboard O7 group 1): `/people`, `/people/$personId` and the search's People group.

const PEOPLE_STALE_MS = 10 * 60 * 1000;

export type PeopleInput = { company?: string; event?: string; limit?: number; q?: string; role?: V2PersonRole; sort?: V2PeopleSort };

/** People who appear on calls (`GET /v1/people`, 1 credit a page) by cursor; status-aware (the page renders errors). */
export function useV2PeopleInfinite(input: PeopleInput) {
    const q = input.q?.trim() || undefined;

    const company = input.company?.trim() || undefined;

    return useEarningsInfinite<V2PeopleResponse>({
        enabled: true,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2People({ data: { ...input, apiKey, company, cursor: cursor ?? undefined, limit: input.limit ?? 50, q } }),
        queryKey: ["v2", "people", "list", q ?? "", company ?? "", input.event ?? "", input.role ?? "", input.sort ?? "", input.limit ?? ""],
        staleTime: PEOPLE_STALE_MS,
    });
}

/** The top-bar search's People group (`GET /v1/people?q=`, one page): idle until `q` has `minLength` characters. */
export function useV2PeopleSearch(input: { limit: number; minLength: number; q: string }) {
    const q = input.q.trim();

    return useEarningsQuery<V2PeopleResponse>({
        enabled: q.length >= input.minLength,
        errorMessage: null,
        load: apiKey => getV2People({ data: { apiKey, limit: input.limit, q } }),
        placeholderData: keepPreviousData,
        queryKey: ["v2", "people", "search", q, input.limit],
        staleTime: PEOPLE_STALE_MS,
    });
}

/** One person (`GET /v1/people/{person_id}`); idle for "". Status-aware: a 404 is the page's "not found". */
export function useV2Person(personId: string) {
    return useEarningsQuery<V2Person>({
        enabled: personId.length > 0,
        errorMessage: null,
        load: apiKey => getV2Person({ data: { apiKey, personId } }),
        queryKey: ["v2", "person", personId],
        staleTime: PEOPLE_STALE_MS,
    });
}

/** The calls one person spoke on (`GET /v1/participants?person=`, one participation per call) by cursor; idle for "". */
export function useV2PersonParticipationsInfinite(input: { limit: number; personId: string }) {
    return useEarningsInfinite<V2ParticipantsResponse>({
        enabled: input.personId.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2PersonParticipations({ data: { apiKey, cursor: cursor ?? undefined, limit: input.limit, person: input.personId } }),
        queryKey: ["v2", "participants", "person", input.personId, input.limit],
        staleTime: PEOPLE_STALE_MS,
    });
}

/**
 * Several events by id (`GET /v1/events/{event_id}` each, 1 credit): a participation names its event only by id. The
 * query is `useV2Event`'s (same key, same expansions), so a call page opened from the list is already cached.
 */
export function useV2EventsById(eventIds: ReadonlyArray<string>) {
    const { apiKey, apiKeyUpdatedAt, hasHydrated } = useApiKey();

    return useQueries({
        queries: eventIds.map(eventId => ({
            enabled: hasHydrated && eventId.length > 0,
            queryFn: () => getV2Event({ data: { apiKey: apiKey ?? undefined, eventId, expand: ["calendar", "observations"] } }).catch(rethrowApiError),
            queryKey: ["v2", "event", eventId, String(apiKeyUpdatedAt)],
            retry: retryUnlessApiError,
            staleTime: EARNINGS_EVENT_STALE_MS,
        })),
    });
}

export type V2FactPlacesOptions = V2FactScope & { limit?: number; status?: Array<V2FactPlaceStatus> };

/** The places of one standardized fact's source facts (`/v1/fact-places?fact=`; one page); idle for a null id or conflicting selectors. */
export function useV2FactPlaces(factId: null | string, options: V2FactPlacesOptions = {}) {
    return useEarningsQuery<V2FactPlacesResponse>({
        enabled: Boolean(factId) && exclusivePointInTime(options),
        errorMessage: null,
        load: apiKey => getV2FactPlaces({
            data: {
                apiKey,
                asOf: options.asOf,
                fact: factId ?? "",
                filing: options.filing,
                limit: options.limit,
                maxDepth: options.maxDepth,
                maxMembers: options.maxMembers,
                status: options.status,
            },
        }),
        queryKey: ["v2", "fact-places", FINANCIAL_CONTRACT_PIN, factId ?? "", ...factScopeKey(options), key(options.status), options.limit ?? ""],
        staleTime: FINANCIALS_STALE_MS,
    });
}
// News search and announcements by company (backend tasks/data-api-dashboard O7 group 2).

export type NewsSearchInput = {
    /** A ticker or a comma list; omitted = the whole market. */
    company?: string;
    field?: V2NewsSearchField;
    /** Day (`YYYY-MM-DD`, UTC): `published_at.gte` its midnight. */
    from?: string;
    limit: number;
    mode: SearchMode;
    /** The submitted query; empty = no request. */
    q: string;
    /** Day (`YYYY-MM-DD`, UTC), inclusive: `published_at.lt` the next midnight. */
    to?: string;
};

/** News search returns one page of up to eight hits; UTC search days default to the last 365, at most 731. */
export function useV2NewsSearchInfinite(input: NewsSearchInput) {
    const q = input.q.trim();

    return useEarningsInfinite<V2NewsSearchResponse>({
        enabled: q.length >= 2 && !newsSearchWindowProblem(input) && !(input.mode === "literal" && !input.company && Array.from(q).length < 3),
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2NewsSearch({
            data: {
                apiKey,
                company: input.company || undefined,
                cursor: cursor ?? undefined,
                field: input.field,
                limit: input.limit,
                mode: input.mode,
                publishedAtGte: input.from ? dayStartInstant(input.from) : undefined,
                publishedAtLt: input.to ? dayStartInstant(input.to, true) : undefined,
                q,
            },
        }),
        queryKey: ["news", "v2", "search", q, input.company ?? "", input.field ?? "", input.mode, input.from ?? "", input.to ?? "", input.limit],
        retry: retrySearchTimeoutOnce,
        retryDelay: SEARCH_RETRY_DELAY_MS,
        staleTime: EARNINGS_LIST_STALE_MS,
    });
}

export type AnnouncementsInput = {
    company: string;
    /** Effective on or after this day (`effective_from.gte`). */
    effectiveFrom?: string;
    /** Effective until on or before this day (`effective_to.lte`). */
    effectiveTo?: string;
    /** Day (`YYYY-MM-DD`, UTC): `announced_at.gte` its midnight. */
    from?: string;
    limit: number;
    sort?: V2AnnouncementsSort;
    /** Day (`YYYY-MM-DD`, UTC), inclusive: `announced_at.lt` the next midnight. */
    to?: string;
    topic?: Array<string>;
};

/** A company's announcements (`GET /v1/announcements?company=`) by cursor; status-aware (the tab renders errors). */
export function useV2AnnouncementsInfinite(input: AnnouncementsInput) {
    return useEarningsInfinite<V2AnnouncementsResponse>({
        enabled: input.company.trim().length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2AnnouncementsList({
            data: {
                announcedAtGte: input.from ? dayStartInstant(input.from) : undefined,
                announcedAtLt: input.to ? dayStartInstant(input.to, true) : undefined,
                apiKey,
                company: input.company,
                cursor: cursor ?? undefined,
                effectiveFromGte: input.effectiveFrom,
                effectiveToLte: input.effectiveTo,
                limit: input.limit,
                sort: input.sort,
                topic: input.topic,
            },
        }),
        queryKey: [
            "news",
            "v2",
            "announcements-list",
            input.company,
            key(input.topic),
            input.from ?? "",
            input.to ?? "",
            input.effectiveFrom ?? "",
            input.effectiveTo ?? "",
            input.sort ?? "",
            input.limit,
        ],
        staleTime: EARNINGS_LIST_STALE_MS,
    });
}

// Filings depth (backend tasks/data-api-dashboard O7 group 3): the filing detail page's tabs (each asked only while its
// tab is open: an empty accession / version id keeps the hook idle), a document version's sections and fact places,
// the SEC data sets.

/** Rows per page of the filing detail's lists. */
const FILING_TAB_PAGE = 50;

export type FilingXbrlFilter = {
    axis?: string;
    isCustom?: boolean;
    member?: string;
    tag?: string;
};

function normalizeFilingXbrlFilter(filter: FilingXbrlFilter | string | undefined): FilingXbrlFilter {
    if (typeof filter === "string") return { tag: filter.trim() || undefined };

    if (!filter) return {};

    return {
        axis: filter.axis?.trim() || undefined,
        isCustom: filter.isCustom,
        member: filter.member?.trim() || undefined,
        tag: filter.tag?.trim() || undefined,
    };
}

/** A filing's numeric XBRL facts by cursor; all filters participate in the key so paging resets on change. */
export function useV2FilingFactsInfinite(accession: string, filter?: FilingXbrlFilter | string) {
    const normalized = normalizeFilingXbrlFilter(filter);

    return useEarningsInfinite<V2FilingFactsResponse>({
        enabled: accession.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2FilingFacts({
            data: {
                accession,
                apiKey,
                axis: normalized.axis,
                cursor: cursor ?? undefined,
                isCustom: normalized.isCustom,
                limit: FILING_TAB_PAGE,
                member: normalized.member,
                tag: normalized.tag,
            },
        }),
        queryKey: [
            "v2",
            "filing-facts",
            FINANCIAL_CONTRACT_PIN,
            accession,
            normalized.tag ?? "",
            normalized.axis ?? "",
            normalized.member ?? "",
            normalized.isCustom === undefined ? "" : String(normalized.isCustom),
        ],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

/** A filing's text facts (XBRL text blocks) by cursor; all filters participate in the key so paging resets on change. */
export function useV2FilingNotesInfinite(accession: string, filter?: FilingXbrlFilter | string) {
    const normalized = normalizeFilingXbrlFilter(filter);

    return useEarningsInfinite<V2FilingNotesResponse>({
        enabled: accession.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2FilingNotes({
            data: {
                accession,
                apiKey,
                axis: normalized.axis,
                cursor: cursor ?? undefined,
                isCustom: normalized.isCustom,
                limit: FILING_TAB_PAGE,
                member: normalized.member,
                tag: normalized.tag,
            },
        }),
        queryKey: [
            "v2",
            "filing-notes",
            FINANCIAL_CONTRACT_PIN,
            accession,
            normalized.tag ?? "",
            normalized.axis ?? "",
            normalized.member ?? "",
            normalized.isCustom === undefined ? "" : String(normalized.isCustom),
        ],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

// Company raw XBRL concepts, fact history, notes by topic and note diffs (backend tasks/2-raw-xbrl-facts-and-notes task 11).

export type XbrlConceptsFilter = {
    axis?: string;
    isCustom?: boolean;
    kind?: V2XbrlConceptKind;
    q?: string;
};

/** Company raw XBRL concept search by cursor, strictly isolated by company and filter values. */
export function useV2XbrlConceptsInfinite(
    company: string,
    filter: XbrlConceptsFilter = {},
    options: { enabled?: boolean } = {},
) {
    const subject = company.trim().toUpperCase();

    const q = filter.q?.trim() || undefined;

    const axis = filter.axis?.trim() || undefined;

    const kind = filter.kind;

    const isCustom = filter.isCustom;

    return useEarningsInfinite<V2XbrlConceptsResponse>({
        enabled: (options.enabled ?? true) && subject.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2XbrlConcepts({
            data: {
                apiKey,
                axis,
                company: subject,
                cursor: cursor ?? undefined,
                isCustom,
                kind,
                limit: FILING_TAB_PAGE,
                q,
            },
        }),
        queryKey: [
            "v2",
            "xbrl-concepts",
            FINANCIAL_CONTRACT_PIN,
            subject,
            q ?? "",
            kind ?? "",
            isCustom === undefined ? "" : String(isCustom),
            axis ?? "",
        ],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

export type XbrlFactsFilter = {
    asOf?: string;
    axis?: string;
    concept?: string;
    dimensions?: V2XbrlDimensionsFilter;
    duration?: V2XbrlDuration;
    filing?: string;
    filingDateGte?: string;
    member?: string;
    periodEndGte?: string;
    periodEndLte?: string;
    select?: V2XbrlSelect;
    unit?: string;
};

/** Company raw XBRL fact history over time by cursor, isolated by company and all active filters. */
export function useV2XbrlFactsInfinite(
    company: string,
    filter: XbrlFactsFilter = {},
    options: { enabled?: boolean } = {},
) {
    const subject = company.trim().toUpperCase();

    const concept = filter.concept?.trim() || undefined;

    const axis = filter.axis?.trim() || undefined;

    const member = filter.member?.trim() || undefined;

    const unit = filter.unit?.trim() || undefined;

    const filing = filter.filing?.trim() || undefined;

    const asOf = filter.asOf?.trim() || undefined;

    const periodEndGte = filter.periodEndGte?.trim() || undefined;

    const periodEndLte = filter.periodEndLte?.trim() || undefined;

    const filingDateGte = filter.filingDateGte?.trim() || undefined;

    return useEarningsInfinite<V2XbrlFactsResponse>({
        enabled: (options.enabled ?? true) && subject.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2XbrlFacts({
            data: {
                apiKey,
                asOf,
                axis,
                company: subject,
                concept,
                cursor: cursor ?? undefined,
                dimensions: filter.dimensions,
                duration: filter.duration,
                filing,
                filingDateGte,
                limit: FILING_TAB_PAGE,
                member,
                periodEndGte,
                periodEndLte,
                select: filter.select,
                unit,
            },
        }),
        queryKey: [
            "v2",
            "xbrl-facts",
            FINANCIAL_CONTRACT_PIN,
            subject,
            concept ?? "",
            axis ?? "",
            member ?? "",
            filter.dimensions ?? "",
            filter.duration ?? "",
            filter.select ?? "",
            asOf ?? "",
            filing ?? "",
            periodEndGte ?? "",
            periodEndLte ?? "",
            filingDateGte ?? "",
            unit ?? "",
        ],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

export type XbrlNotesFilter = {
    asOf?: string;
    concept?: string;
    filing?: string;
    filingDateGte?: string;
    form?: string;
    level?: V2NoteLevel;
    periodEndGte?: string;
    periodEndLte?: string;
    q?: string;
    topic?: string;
};

/** Company XBRL notes by topic/level/concept by cursor, isolated by company and all active filters. */
export function useV2NotesInfinite(
    company: string,
    filter: XbrlNotesFilter = {},
    options: { enabled?: boolean } = {},
) {
    const subject = company.trim().toUpperCase();

    const topic = filter.topic?.trim() || undefined;

    const concept = filter.concept?.trim() || undefined;

    const form = filter.form?.trim() || undefined;

    const q = filter.q?.trim() || undefined;

    const asOf = filter.asOf?.trim() || undefined;

    const filing = filter.filing?.trim() || undefined;

    const periodEndGte = filter.periodEndGte?.trim() || undefined;

    const periodEndLte = filter.periodEndLte?.trim() || undefined;

    const filingDateGte = filter.filingDateGte?.trim() || undefined;

    return useEarningsInfinite<V2NotesResponse>({
        enabled: (options.enabled ?? true) && subject.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2Notes({
            data: {
                apiKey,
                asOf,
                company: subject,
                concept,
                cursor: cursor ?? undefined,
                filing,
                filingDateGte,
                form,
                level: filter.level,
                limit: FILING_TAB_PAGE,
                periodEndGte,
                periodEndLte,
                q,
                topic,
            },
        }),
        queryKey: [
            "v2",
            "xbrl-notes",
            FINANCIAL_CONTRACT_PIN,
            subject,
            topic ?? "",
            filter.level ?? "",
            concept ?? "",
            form ?? "",
            q ?? "",
            asOf ?? "",
            filing ?? "",
            periodEndGte ?? "",
            periodEndLte ?? "",
            filingDateGte ?? "",
        ],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

/** One XBRL note with its full Markdown body. */
export function useV2Note(noteId: null | string, options: { enabled?: boolean } = {}) {
    const id = noteId?.trim() ?? "";

    return useEarningsQuery<V2NoteDetailResponse>({
        enabled: (options.enabled ?? true) && id.length > 0,
        errorMessage: null,
        load: apiKey => getV2Note({ data: { apiKey, noteId: id } }),
        queryKey: ["v2", "xbrl-note", FINANCIAL_CONTRACT_PIN, id],
        staleTime: SEC_STALE_MS,
    });
}

/** Paragraph and table-row comparison of one XBRL note against its prior-period counterpart (or an explicit `against`). */
export function useV2NoteDiff(noteId: null | string, against?: null | string, options: { enabled?: boolean } = {}) {
    const id = noteId?.trim() ?? "";

    const counterpart = against?.trim() || undefined;

    return useEarningsQuery<V2NoteDiffResponse>({
        enabled: (options.enabled ?? true) && id.length > 0,
        errorMessage: null,
        load: apiKey => getV2NoteDiff({ data: { against: counterpart, apiKey, noteId: id } }),
        queryKey: ["v2", "xbrl-note-diff", FINANCIAL_CONTRACT_PIN, id, counterpart ?? ""],
        staleTime: SEC_STALE_MS,
    });
}

/** Canonical catalog of XBRL note topics and their caveats (`GET /v1/catalog/note-topics`). */
export function useV2NoteTopicCatalogInfinite(options: { enabled?: boolean } = {}) {
    return useEarningsInfinite<V2NoteTopicCatalogResponse>({
        enabled: options.enabled ?? true,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2NoteTopicCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: 200 } }),
        queryKey: ["v2", "catalog-note-topics", FINANCIAL_CONTRACT_PIN],
        staleTime: SEC_STALE_MS,
    });
}

/** The comment-letter graph around a filing (`maxDepth` hops, `direction`). */
export function useV2ReviewChain(accession: string, options: { direction?: V2ReviewDirection; maxDepth?: number }) {
    return useEarningsQuery<V2ReviewChainResponse>({
        enabled: accession.length > 0,
        errorMessage: null,
        load: apiKey => getV2ReviewChain({ data: { accession, apiKey, direction: options.direction, maxDepth: options.maxDepth } }),
        queryKey: ["v2", "review-chain", accession, options.direction ?? "", options.maxDepth ?? ""],
        staleTime: SEC_STALE_MS,
    });
}

/** The reported lines of one 13F-HR / NPORT-P filing by cursor. */
export function useV2FilingHoldingsInfinite(accession: string) {
    return useEarningsInfinite<V2FilingHoldingsResponse>({
        enabled: accession.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2FilingHoldings({ data: { accession, apiKey, cursor: cursor ?? undefined, limit: FILING_TAB_PAGE } }),
        queryKey: ["v2", "filing-holdings", accession],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

/** The section outline of one document version by cursor (`outline`: generic headings by default). */
export function useV2DocumentSectionsInfinite(versionId: string, outline?: V2SectionOutline) {
    return useEarningsInfinite<V2DocumentSectionsResponse>({
        enabled: versionId.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2DocumentSections({ data: { apiKey, cursor: cursor ?? undefined, limit: FILING_TAB_PAGE, outline, versionId } }),
        queryKey: ["v2", "document-sections", versionId, outline ?? ""],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

/** Where facts sit in one document version by cursor. */
export function useV2FactPlacesInfinite(versionId: string) {
    return useEarningsInfinite<V2FactPlacesResponse>({
        enabled: versionId.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2FactPlaces({ data: { apiKey, cursor: cursor ?? undefined, documentVersion: versionId, limit: FILING_TAB_PAGE } }),
        queryKey: ["v2", "fact-places", "version", versionId],
        refetchInterval: refetchWhileCoveragePending,
        staleTime: SEC_STALE_MS,
    });
}

/** The SEC data set releases the filings routes serve (one short list); idle while `enabled` is false (the plan gate). */
export function useV2DatasetsInfinite(enabled = true) {
    return useEarningsInfinite<V2DatasetsResponse>({
        enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2Datasets({ data: { apiKey, cursor: cursor ?? undefined, limit: 100 } }),
        queryKey: ["v2", "datasets"],
        staleTime: SEC_STALE_MS,
    });
}

// SEC bulk data (Data API 12.2, backend tasks/sec-bulk-downloads task 8; Enterprise, 0 credits). Status-aware (no
// toast: the views render `SecReadinessNotice`); idle while `enabled` is false (the plan gate: a key without the
// Enterprise plan sends nothing). The two downloads and the create are writes (`mutations.ts`), never queries.

/** The query key prefixes of the bulk reads (a created export invalidates `exports` and `export`). */
export const BULK_QUERY_KEYS = {
    /** One export (`["v2", "bulk", "export", id]`). */
    export: ["v2", "bulk", "export"],
    /** The account's exports. */
    exports: ["v2", "bulk", "exports"],
    /** The files list, by its filters. */
    files: ["v2", "bulk", "files"],
} as const;

/** Rows per page of the bulk lists (0 credits a page). */
export const BULK_PAGE = 100;

/** How often a shown export that is still queued / running is asked again. */
export const BULK_EXPORT_POLL_MS = 5 * 1000;

const BULK_STALE_MS = 60 * 1000;

/** 5 s while a loaded export is `queued` / `running`, else no refetch (the list settles by itself). */
export function refetchWhileExportsOpen(query: { state: { data?: InfiniteData<BulkExportsResponse, null | string> } }) {
    return query.state.data?.pages.some(page => page.data.some(isOpenExport)) ? BULK_EXPORT_POLL_MS : false;
}

/** The bulk files by cursor, filtered on the server; a changed filter starts at page 1 (the cursor is never in the key). */
export function useBulkFilesInfinite(filters: Omit<BulkFilesQuery, "cursor" | "limit">, enabled: boolean) {
    return useEarningsInfinite<BulkFilesResponse>({
        enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getBulkFiles({ data: { ...filters, apiKey, cursor: cursor ?? undefined, limit: BULK_PAGE } }),
        queryKey: [...BULK_QUERY_KEYS.files, filters.dataset ?? "", filters.kind ?? "", filters.format ?? "", filters.releasedFrom ?? "", filters.releasedTo ?? "", filters.includeSuperseded ? "superseded" : ""],
        staleTime: BULK_STALE_MS,
    });
}

/** The account's company exports, newest first; asked again every 5 s while a loaded one is queued / running. */
export function useBulkExportsInfinite(enabled: boolean) {
    return useEarningsInfinite<BulkExportsResponse>({
        enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getBulkExports({ data: { apiKey, cursor: cursor ?? undefined, limit: BULK_PAGE } }),
        queryKey: [...BULK_QUERY_KEYS.exports],
        refetchInterval: refetchWhileExportsOpen,
        staleTime: BULK_STALE_MS,
    });
}

/** One export (the `?export=` detail); asked again every 5 s while it is queued / running; "" = idle. */
export function useBulkExport(exportId: string, enabled: boolean) {
    return useEarningsQuery<BulkExport>({
        enabled: enabled && exportId !== "",
        errorMessage: null,
        load: apiKey => getBulkExport({ data: { apiKey, exportId } }),
        queryKey: [...BULK_QUERY_KEYS.export, exportId],
        refetchInterval: query => (query.state.data && isOpenExport(query.state.data) ? BULK_EXPORT_POLL_MS : false),
        staleTime: BULK_STALE_MS,
    });
}

// O7 group 5 (backend tasks/data-api-dashboard 1-overhaul task 7): a company's KPI history.

export type V2KpiHistoryInput = { company: string; metric: string; sort?: "-conference_date" | "conference_date" };

/**
 * One normalized KPI across a company's calls (`/v1/kpis?company=&metric=&sort=`, 200 a page). "" company or metric
 * keeps it idle; the dialog renders the error (no toast).
 */
export function useV2KpiHistoryInfinite(input: V2KpiHistoryInput) {
    return useEarningsInfinite<V2KpisResponse>({
        enabled: input.company.trim().length > 0 && input.metric.trim().length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getV2Kpis({ data: { ...input, apiKey, cursor: cursor ?? undefined, limit: 200 } }),
        queryKey: ["v2", "kpis", "history", input.company, input.metric, input.sort ?? ""],
        staleTime: EARNINGS_EVENT_STALE_MS,
    });
}

// Reference (backend tasks/data-api-dashboard O7 group 7): the catalogs, the companies list and the API's status. The
// catalogs are reference data: cached for an hour, a tab's hook only runs while its tab is open (`enabled`).

const REFERENCE_STALE_MS = 60 * 60 * 1000;

/** Rows per catalog page (the contract's maximum: the whole metric catalog is 2 pages, the mapping rules 5). */
const CATALOG_PAGE_LIMIT = 200;

type CatalogStatementInput = { enabled: boolean; statement?: Array<StatementType> };

export function useMetricCatalogInfinite(input: CatalogStatementInput) {
    return useEarningsInfinite<V2MetricCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getMetricCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT, statement: input.statement } }),
        queryKey: ["v2", "catalog", "metrics", key(input.statement)],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useSectionCatalogInfinite(input: { enabled: boolean; form?: Array<string> }) {
    return useEarningsInfinite<V2SectionCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getSectionCatalog({ data: { apiKey, cursor: cursor ?? undefined, form: input.form, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "sections", key(input.form)],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useFormCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2FormCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getFormCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "forms"],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useEventTypeCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2EventTypeCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getEventTypeCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "event-types"],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useDocumentKindCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2DocumentKindCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getDocumentKindCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "document-kinds"],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useExchangeCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2ExchangeCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getExchangeCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "exchanges"],
        staleTime: REFERENCE_STALE_MS,
    });
}

/** The sectors with their industries: the `/catalog` tab and the `/instruments` Companies tab's sector choices. */
export function useSectorCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2SectorCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getSectorCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "sectors"],
        staleTime: REFERENCE_STALE_MS,
    });
}

/** The KPIs of every sector catalog (Data API 12.1): the `/catalog` KPIs tab (its sector picker filters in the page). */
export function useKpiCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2KpiCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getKpiCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "kpis"],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useAlertTypeCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2AlertTypeCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getAlertTypeCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "alert-types"],
        staleTime: REFERENCE_STALE_MS,
    });
}

/** Indicator operands share the reference cache; the caller explicitly requests more pages or retries. */
export function useIndicatorCatalogInfinite({ enabled, passive = false }: { enabled: boolean; passive?: boolean }) {
    const query = useEarningsInfinite<V2IndicatorCatalogResponse>({
        cancelable: true,
        enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey, signal) => getIndicatorCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT }, signal }),
        getNextPageParam: (_last, pages) => indicatorCatalogProgress(pages).next,
        queryKey: ["v2", "catalog", "indicators"],
        refetchCachedPages: passive ? false : undefined,
        retry: false,
        retryOnMount: false,
        staleTime: REFERENCE_STALE_MS,
    });

    const { complete, protocolError } = indicatorCatalogProgress(query.data?.pages ?? []);

    return { ...query, complete: complete && !query.error, protocolError };
}

export function useNewsKindCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2NewsKindCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getNewsKindCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "news-kinds"],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useHaltReasonCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2HaltReasonCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getHaltReasonCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "halt-reasons"],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useDividendTypeCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2DividendTypeCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getDividendTypeCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "dividend-types"],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useFilingItemCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2FilingItemCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getFilingItemCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "form-8k-items"],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useInsiderTransactionCodeCatalogInfinite(input: { enabled: boolean }) {
    return useEarningsInfinite<V2InsiderTransactionCodeCatalogResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getInsiderTransactionCodeCatalog({ data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT } }),
        queryKey: ["v2", "catalog", "form4-transaction-codes"],
        staleTime: REFERENCE_STALE_MS,
    });
}

export function useMappingRulesInfinite(input: CatalogStatementInput & { metricId?: Array<string> }) {
    return useEarningsInfinite<V2MappingRulesResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getMappingRules({
            data: { apiKey, cursor: cursor ?? undefined, limit: CATALOG_PAGE_LIMIT, metricId: input.metricId, statement: input.statement },
        }),
        queryKey: ["v2", "catalog", "mapping-rules", key(input.statement), key(input.metricId)],
        staleTime: REFERENCE_STALE_MS,
    });
}

export type CompaniesInput = { enabled: boolean; exchange?: Array<string>; limit?: number; q?: string; sector?: Array<string>; sort?: V2CompaniesSort };

/** Operating companies with a US listing by cursor (`GET /v1/companies`); status-aware (the list renders errors). */
export function useCompaniesInfinite(input: CompaniesInput) {
    const q = input.q?.trim() || undefined;

    return useEarningsInfinite<V2CompaniesResponse>({
        enabled: input.enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getCompanies({
            data: { apiKey, cursor: cursor ?? undefined, exchange: input.exchange, limit: input.limit, q, sector: input.sector, sort: input.sort },
        }),
        queryKey: ["v2", "companies", q ?? "", key(input.exchange), key(input.sector), input.sort ?? "", input.limit ?? ""],
        staleTime: V2_STALE_MS,
    });
}

/** How long the account card can reuse the API’s product and group metrics. */
const STATUS_STALE_MS = 5 * 60 * 1000;

/** `GET /status` (no credits): status and uptime per product family and docs group. Status-aware, no toast. */
export function useApiStatus(enabled = true) {
    return useEarningsQuery<V2ApiStatus>({
        enabled,
        errorMessage: null,
        load: apiKey => getApiStatus({ data: { apiKey } }),
        queryKey: ["status"],
        staleTime: STATUS_STALE_MS,
    });
}

/** `GET /status/licensing` (no credits): rights per tier, the right and tier of every route. */
export function useApiLicensing(enabled = true) {
    return useEarningsQuery<V2Licensing>({
        enabled,
        errorMessage: null,
        load: apiKey => getApiLicensing({ data: { apiKey } }),
        queryKey: ["status", "licensing"],
        staleTime: REFERENCE_STALE_MS,
    });
}

// Alerts (backend tasks/data-api-dashboard 2-alerts task 2): the alert rules, the event log, the indicator templates.
// Status-aware (no toast: the pages render `AlertsState`); writes go through `useApiMutation` (`mutations.ts`), which
// refetches by these key prefixes.

/** The query key prefixes of the alert reads (a write invalidates them; A3 / A4 add theirs beside). */
export const ALERT_QUERY_KEYS = {
    /** One alert (`["v2", "alert", id]`). */
    alert: ["v2", "alert"],
    /** One event (`["v2", "alert-event", id]`). */
    event: ["v2", "alert-event"],
    /** The event feed and every alert's events. */
    events: ["v2", "alert-events"],
    /** The alerts list and the quota read. */
    list: ["v2", "alerts"],
    templates: ["v2", "alert-templates"],
} as const;

const ALERTS_STALE_MS = 30 * 1000;

/** Alerts per page of `/v1/alerts` (0 credits). */
export const ALERTS_PAGE = 100;

/** Events per page of `/v1/alert-events` (the most the API gives, 0 credits). */
export const ALERT_EVENTS_PAGE = 200;

/** The filters of `GET /v1/alerts` (7.1 adds `symbol` / `webhookId`); unset = not sent. */
export type AlertsFilters = {
    clientReferenceId?: string;
    webhookId?: string;
    externalUserId?: string;
    status?: AlertStatus;
    symbol?: string;
    type?: AlertType;
};

/** The account's alerts by cursor (oldest first, as the API lists them), filtered on the server. */
export function useAlertsInfinite(filters: AlertsFilters) {
    return useEarningsInfinite<AlertsListResponse>({
        enabled: true,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => listAlerts({ data: { ...filters, apiKey, cursor: cursor ?? undefined, limit: ALERTS_PAGE } }),
        queryKey: [...ALERT_QUERY_KEYS.list, "list", filters.status ?? "", filters.type ?? "", filters.externalUserId ?? "", filters.clientReferenceId ?? "", filters.symbol ?? "", filters.webhookId ?? ""],
        staleTime: ALERTS_STALE_MS,
    });
}

/** The account's alert quota (`meta.quota` of one `limit=1` page: 0 credits); idle until `enabled` (a quota refusal). */
export function useAlertsQuota(enabled: boolean) {
    return useEarningsQuery<AlertsListResponse>({
        enabled,
        errorMessage: null,
        load: apiKey => listAlerts({ data: { apiKey, limit: 1 } }),
        queryKey: [...ALERT_QUERY_KEYS.list, "quota"],
        staleTime: ALERTS_STALE_MS,
    });
}

/** One alert by id; idle for "". */
export function useAlert(id: string) {
    return useEarningsQuery<Alert>({
        enabled: id.length > 0,
        errorMessage: null,
        load: apiKey => getAlert({ data: { apiKey, id } }),
        queryKey: [...ALERT_QUERY_KEYS.alert, id],
        staleTime: ALERTS_STALE_MS,
    });
}

/** The filters of `GET /v1/alert-events`. */
export type AlertEventsFilters = { alertId?: string; externalUserId?: string; type?: AlertEventType };

/** The account's event log by cursor (the API lists it oldest first; the feed shows the loaded events newest first). */
export function useAlertEventsInfinite(filters: AlertEventsFilters) {
    return useEarningsInfinite<AlertEventsResponse>({
        enabled: true,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => listAlertEvents({ data: { ...filters, apiKey, cursor: cursor ?? undefined, limit: ALERT_EVENTS_PAGE } }),
        queryKey: [...ALERT_QUERY_KEYS.events, "feed", filters.alertId ?? "", filters.type ?? "", filters.externalUserId ?? ""],
        staleTime: ALERTS_STALE_MS,
    });
}

/** One alert's events by cursor (oldest first); idle for "". */
export function useAlertEventsForAlertInfinite(id: string) {
    return useEarningsInfinite<AlertEventsResponse>({
        enabled: id.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => listAlertEventsForAlert({ data: { apiKey, cursor: cursor ?? undefined, id, limit: ALERT_EVENTS_PAGE } }),
        queryKey: [...ALERT_QUERY_KEYS.events, "alert", id],
        staleTime: ALERTS_STALE_MS,
    });
}

/** One event by id (`/alerts/events?event=`); idle for "". */
export function useAlertEvent(id: string) {
    return useEarningsQuery<AlertEvent>({
        enabled: id.length > 0,
        errorMessage: null,
        load: apiKey => getAlertEvent({ data: { apiKey, id } }),
        queryKey: [...ALERT_QUERY_KEYS.event, id],
        retry: false,
        staleTime: ALERTS_STALE_MS,
    });
}

/** The indicator templates (one page of up to 200: the API has four today); idle until `enabled`. */
export function useAlertTemplates(enabled: boolean) {
    return useEarningsQuery<AlertTemplatesResponse>({
        enabled,
        errorMessage: null,
        load: apiKey => listAlertTemplates({ data: { apiKey, limit: 200 } }),
        queryKey: [...ALERT_QUERY_KEYS.templates],
        staleTime: 10 * 60 * 1000,
    });
}

// Ownership and offerings (backend tasks/data-api-dashboard O7 group 6): one insider transaction (row detail), one Form D
// offering (`/offerings/$offeringId`), a 13F manager's position changes (`/sec/$cik`). Status-aware: the page renders errors.

/** One insider transaction line (the insider table's row detail); idle for "". */
export function useInsiderTrade(id: string) {
    return useEarningsQuery<V2InsiderTradeDetail>({
        enabled: id.length > 0,
        errorMessage: null,
        load: apiKey => getInsiderTrade({ data: { apiKey, id } }),
        queryKey: ["v2", "insider-trade", id],
        staleTime: SEC_STALE_MS,
    });
}

/** One Form D offering; idle for "". */
export function useOffering(offeringId: string) {
    return useEarningsQuery<V2OfferingDetail>({
        enabled: offeringId.length > 0,
        errorMessage: null,
        load: apiKey => getOffering({ data: { apiKey, offeringId } }),
        queryKey: ["v2", "offering", offeringId],
        staleTime: SEC_STALE_MS,
    });
}

export type FilerHoldingChangesInput = {
    comparison?: V2HolderComparison;
    /** The manager's CIK; "" = idle (asked on a click). */
    cik: string;
    limit?: number;
    periodEnd?: string;
    priorPeriodEnd?: string;
    /** A change history: every quarter of the range against the quarter before it (no `periodEnd` / `priorPeriodEnd`). */
    range?: QuarterRange;
    /** Omitted = every change but `unchanged`. */
    type?: Array<V2HolderChangeType>;
};

/** A 13F manager's position changes vs the prior quarter by cursor (`GET /v1/filers/{cik}/holding-changes`). */
export function useFilerHoldingChangesInfinite(input: FilerHoldingChangesInput) {
    return useEarningsInfinite<V2FilerHoldingChangesResponse>({
        enabled: input.cik.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => getFilerHoldingChanges({ data: { ...withoutRange(input), apiKey, cursor: cursor ?? undefined } }),
        queryKey: ["v2", "filer-holding-changes", input.cik, input.comparison ?? "", sentDay(input, "periodEnd"), sentDay(input, "priorPeriodEnd"), key(input.type), input.limit ?? "", rangeKey(input.range)],
        staleTime: SEC_STALE_MS,
    });
}

// Webhooks (backend tasks/data-api-dashboard 2-alerts task 3): where alerts are delivered and their delivery log.
// Status-aware like the alert reads (no toast); writes through `useApiMutation`. A read answer never carries a secret
// (`withoutSecrets` on the server).

/** The query key prefixes of the webhook reads (a webhook write invalidates them). */
export const WEBHOOK_QUERY_KEYS = {
    /** Every webhook's delivery log (`["v2", "webhook-deliveries", id]`). */
    deliveries: ["v2", "webhook-deliveries"],
    /** The webhooks list (and the alert form's picker). */
    list: ["v2", "webhooks"],
    /** One webhook (`["v2", "webhook", id]`). */
    webhook: ["v2", "webhook"],
} as const;

/** Webhooks per page of `/v1/webhooks` (the most the API gives, 0 credits). */
export const WEBHOOKS_PAGE = 200;

/** Deliveries per page of `/v1/webhooks/{id}/deliveries`. */
export const DELIVERIES_PAGE = 100;

/** The account's webhooks by cursor (oldest first, as the API lists them). */
export function useWebhooksInfinite(enabled = true) {
    return useEarningsInfinite<WebhooksListResponse>({
        enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => listWebhooks({ data: { apiKey, cursor: cursor ?? undefined, limit: WEBHOOKS_PAGE } }),
        queryKey: [...WEBHOOK_QUERY_KEYS.list],
        staleTime: ALERTS_STALE_MS,
    });
}

/** One webhook by id; idle for "". */
export function useWebhook(id: string) {
    return useEarningsQuery<Webhook>({
        enabled: id.length > 0,
        errorMessage: null,
        load: apiKey => getWebhook({ data: { apiKey, id } }),
        queryKey: [...WEBHOOK_QUERY_KEYS.webhook, id],
        staleTime: ALERTS_STALE_MS,
    });
}

/**
 * One webhook's delivery log by cursor (newest first); idle for "". `poll` (a test delivery being watched) says,
 * from the loaded pages, after how many ms to ask them again, or false (no polling; the default).
 */
export function useWebhookDeliveriesInfinite(id: string, poll?: (pages: ReadonlyArray<WebhookDeliveriesResponse>) => false | number) {
    return useEarningsInfinite<WebhookDeliveriesResponse>({
        enabled: id.length > 0,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => listWebhookDeliveries({ data: { apiKey, cursor: cursor ?? undefined, id, limit: DELIVERIES_PAGE } }),
        queryKey: [...WEBHOOK_QUERY_KEYS.deliveries, id],
        refetchInterval: query => (poll ? poll(query.state.data?.pages ?? []) : false),
        staleTime: ALERTS_STALE_MS,
    });
}

// Alert end users, their defaults, scripts (backend tasks/data-api-dashboard 2-alerts task 4). Status-aware like the
// alert reads (no toast: the pages render `AlertsState`); their writes refetch by these key prefixes.

/** The query key prefixes of the end-user reads (beside `ALERT_QUERY_KEYS`). */
export const ALERT_USER_QUERY_KEYS = {
    /** The account's end-user defaults. */
    defaults: ["v2", "alert-user-defaults"],
    /** The end users list, its picker search and one end user. */
    users: ["v2", "alert-users"],
} as const;

/** The query key prefixes of the script reads. */
export const SCRIPT_QUERY_KEYS = {
    /** The scripts list, one script and its versions. */
    scripts: ["v2", "scripts"],
} as const;

/** End users per page of `/v1/alert-users`. */
export const ALERT_USERS_PAGE = 100;

/** The filters of `GET /v1/alert-users` (`q` = an id prefix); unset = not sent. */
export type AlertUsersFilters = { q?: string; status?: AlertUserStatus };

/** The account's end users by cursor (ordered by id), filtered on the server. */
export function useAlertUsersInfinite(filters: AlertUsersFilters) {
    return useEarningsInfinite<AlertUsersListResponse>({
        enabled: true,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => listAlertUsers({ data: { ...filters, apiKey, cursor: cursor ?? undefined, limit: ALERT_USERS_PAGE } }),
        queryKey: [...ALERT_USER_QUERY_KEYS.users, "list", filters.status ?? "", filters.q ?? ""],
        staleTime: ALERTS_STALE_MS,
    });
}

/** The alert form's end-user suggestions: one page of up to 20 ids starting with `prefix` ("" = the first 20). */
export function useAlertUserSuggestions(prefix: string, enabled: boolean) {
    return useEarningsQuery<AlertUsersListResponse>({
        enabled,
        errorMessage: null,
        load: apiKey => listAlertUsers({ data: { apiKey, limit: 20, q: prefix || undefined } }),
        placeholderData: keepPreviousData,
        queryKey: [...ALERT_USER_QUERY_KEYS.users, "suggest", prefix],
        staleTime: ALERTS_STALE_MS,
    });
}

/** One end user by its id (any text); idle for "". */
export function useAlertUser(externalUserId: string) {
    return useEarningsQuery<AlertUser>({
        enabled: externalUserId.length > 0,
        errorMessage: null,
        load: apiKey => getAlertUser({ data: { apiKey, externalUserId } }),
        queryKey: [...ALERT_USER_QUERY_KEYS.users, "one", externalUserId],
        staleTime: ALERTS_STALE_MS,
    });
}

/** The account's end-user defaults (`GET /v1/me/alert-user-defaults`). */
export function useAlertUserDefaults() {
    return useEarningsQuery<AlertUserDefaults>({
        enabled: true,
        errorMessage: null,
        load: apiKey => getAlertUserDefaults({ data: { apiKey } }),
        queryKey: [...ALERT_USER_QUERY_KEYS.defaults],
        staleTime: ALERTS_STALE_MS,
    });
}

/** Scripts per page of `/v1/scripts`. */
export const SCRIPTS_PAGE = 100;

/** The account's scripts by cursor (oldest first); idle while `enabled` is false (the alert form's script picker). */
export function useScriptsInfinite(enabled = true) {
    return useEarningsInfinite<ScriptsListResponse>({
        enabled,
        errorMessage: null,
        fetchPage: (cursor, apiKey) => listScripts({ data: { apiKey, cursor: cursor ?? undefined, limit: SCRIPTS_PAGE } }),
        queryKey: [...SCRIPT_QUERY_KEYS.scripts, "list"],
        staleTime: ALERTS_STALE_MS,
    });
}

/** One script with its latest version; idle for "". */
export function useScript(id: string) {
    return useEarningsQuery<Script>({
        enabled: id.length > 0,
        errorMessage: null,
        load: apiKey => getScript({ data: { apiKey, id } }),
        queryKey: [...SCRIPT_QUERY_KEYS.scripts, "one", id],
        staleTime: ALERTS_STALE_MS,
    });
}

const scriptVersionsQueryKey = (id: string) => [...SCRIPT_QUERY_KEYS.scripts, "versions", id];

const loadScriptVersions = (id: string, apiKey: string | undefined) => listScriptVersions({ data: { apiKey, id, limit: 50 } });

/** Every version of a script: one page (a script has at most 20); idle for "". */
export function useScriptVersions(id: string) {
    return useEarningsQuery<ScriptVersionsResponse>({
        enabled: id.length > 0,
        errorMessage: null,
        load: apiKey => loadScriptVersions(id, apiKey),
        queryKey: scriptVersionsQueryKey(id),
        staleTime: ALERTS_STALE_MS,
    });
}

/** Only named dependency parents; never hunt through every uploaded script for an opaque version ID. */
export function useScriptVersionsByParent(parentIds: ReadonlyArray<string>) {
    const { apiKey, apiKeyUpdatedAt, hasHydrated } = useApiKey();

    return useQueries({ queries: parentIds.map(id => ({
        enabled: hasHydrated,
        queryFn: () => loadScriptVersions(id, apiKey ?? undefined).catch(rethrowApiError),
        queryKey: [...scriptVersionsQueryKey(id), String(apiKeyUpdatedAt)],
        retry: retryUnlessApiError,
        staleTime: ALERTS_STALE_MS,
    })) });
}

/** How many alerts name `symbol`: one `listAlerts?symbol=` page (`has_more` = "N+"); cached per ticker; idle for "". */
export function useSymbolAlertCount(symbol: string, enabled: boolean) {
    return useEarningsQuery<AlertsListResponse>({
        enabled: enabled && symbol.length > 0,
        errorMessage: null,
        load: apiKey => listAlerts({ data: { apiKey, limit: ALERTS_PAGE, symbol } }),
        queryKey: [...ALERT_QUERY_KEYS.list, "symbol-count", symbol],
        staleTime: 5 * 60 * 1000,
    });
}

/**
 * The person picker's choices (invinite alert-surface-parity Task 4): per selected issuer, the distinct reporting
 * owners of its newest `INSIDER_TRADES_CAP` insider trades (`owners`) or the 13F managers of its largest
 * `MANAGERS_CAP` positions (`managers`), merged. One request per issuer; an issuer the family does not cover (404)
 * contributes nobody, any other refusal fails the list. Reference data: cached for an hour, idle without an issuer.
 */
export function useAlertPersonOptions(input: { enabled: boolean; field: AlertPersonField; issuers: ReadonlyArray<string> }) {
    const { field, issuers } = input;

    const nobodyWhenNotCovered = (error: unknown) => {
        const revived = fromSerialized(error);

        if (revived?.status === 404) return null;

        throw error;
    };

    return useEarningsQuery<AlertPersonFold>({
        enabled: input.enabled && issuers.length > 0,
        errorMessage: null,
        load: async (apiKey) => {
            const reads = await Promise.all(issuers.map(issuer => field === "owners"
                ? getV2InsiderTrades({ data: { apiKey, company: issuer, limit: INSIDER_TRADES_CAP, sort: "-filed_at" } })
                        .then(page => ({ capped: page.has_more, people: ownersOfTrades(page.data) }), nobodyWhenNotCovered)
                : getHolders({ data: { apiKey, limit: MANAGERS_CAP, source: "13f", symbol: issuer } })
                        .then(page => ({ capped: page.has_more, people: managersOfHolders(page.data) }), nobodyWhenNotCovered)));

            const answered = reads.filter(read => read !== null);

            return {
                capped: answered.some(read => read.capped),
                people: mergePeople(answered.map(read => read.people)),
            };
        },
        queryKey: ["v2", "alert-person-options", field, ...issuers],
        staleTime: REFERENCE_STALE_MS,
    });
}

// Call and filing discovery (Data API 21.2.0 candidate, backend tasks/2-call-filing-discovery task 11):
// explicit, account-scoped, cancelable paid reads with automatic retries, focus/reconnect/mount refetch disabled.

/**
 * Grouped earnings-call transcript search (`GET /v1/search/transcripts/grouped`).
 * Runs only on explicit submit (`enabled: true`); never auto-retries or refetches on focus/reconnect/mount.
 */
export function useV2TranscriptGroupsInfinite(input: DiscoveryTranscriptGroupsInput) {
    const { apiKey, apiKeyUpdatedAt, hasHydrated } = useApiKey();

    const { enabled, ...params } = input;

    const available = isDiscoveryOperationAvailable("searchTranscriptGroups");

    const result = useInfiniteQuery<
        V2TranscriptGroupSearchResponse,
        Error,
        InfiniteData<V2TranscriptGroupSearchResponse, null | string>,
        ReadonlyArray<unknown>,
        null | string
    >({
        enabled: hasHydrated && available && enabled && params.q.trim().length > 0,
        getNextPageParam: nextCursorOf,
        initialPageParam: null,
        queryFn: context => getV2TranscriptGroups({
            data: { ...params, apiKey: apiKey ?? undefined, cursor: context.pageParam ?? undefined },
            signal: context.signal,
        }).catch(rethrowApiError),
        queryKey: discoveryTranscriptGroupsQueryKey(params, apiKeyUpdatedAt),
        refetchOnMount: false,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        retry: false,
        retryOnMount: false,
        staleTime: Number.POSITIVE_INFINITY,
    });

    return {
        ...result,
        data: result.data ?? null,
    };
}

/**
 * Grouped SEC filing search (`GET /v1/search/filings/grouped`).
 * Runs only on explicit submit (`enabled: true`); never auto-retries or refetches on focus/reconnect/mount.
 */
export function useV2FilingGroupsInfinite(input: DiscoveryFilingGroupsInput) {
    const { apiKey, apiKeyUpdatedAt, hasHydrated } = useApiKey();

    const { enabled, ...params } = input;

    const available = isDiscoveryOperationAvailable("searchFilingGroups");

    const result = useInfiniteQuery<
        V2FilingGroupSearchResponse,
        Error,
        InfiniteData<V2FilingGroupSearchResponse, null | string>,
        ReadonlyArray<unknown>,
        null | string
    >({
        enabled: hasHydrated && available && enabled && params.q.trim().length > 0,
        getNextPageParam: nextCursorOf,
        initialPageParam: null,
        queryFn: context => getV2FilingGroups({
            data: { ...params, apiKey: apiKey ?? undefined, cursor: context.pageParam ?? undefined },
            signal: context.signal,
        }).catch(rethrowApiError),
        queryKey: discoveryFilingGroupsQueryKey(params, apiKeyUpdatedAt),
        refetchOnMount: false,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        retry: false,
        retryOnMount: false,
        staleTime: Number.POSITIVE_INFINITY,
    });

    return {
        ...result,
        data: result.data ?? null,
    };
}

/**
 * Cross-source discovery evidence (`GET /v1/discovery/evidence`).
 * Runs only on explicit user action (`enabled: true`); never auto-retries or refetches on focus/reconnect/mount.
 */
export function useV2DiscoveryEvidence(input: DiscoveryEvidenceInput) {
    const { apiKey, apiKeyUpdatedAt, hasHydrated } = useApiKey();

    const { enabled, ...params } = input;

    const available = isDiscoveryOperationAvailable("getDiscoveryEvidence");

    const hasOwner = Boolean(params.eventId?.trim()) !== Boolean(params.accession?.trim());

    const result = useQuery<V2DiscoveryEvidenceResponse, Error, V2DiscoveryEvidenceResponse, ReadonlyArray<unknown>>({
        enabled: hasHydrated && available && enabled && hasOwner,
        queryFn: context => getV2DiscoveryEvidence({
            data: { ...params, apiKey: apiKey ?? undefined },
            signal: context.signal,
        }).catch(rethrowApiError),
        queryKey: discoveryEvidenceQueryKey(params, apiKeyUpdatedAt),
        refetchOnMount: false,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        retry: false,
        retryOnMount: false,
        staleTime: Number.POSITIVE_INFINITY,
    });

    return {
        ...result,
        data: result.data ?? null,
    };
}
