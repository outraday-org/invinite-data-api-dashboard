import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import type {
    CompanyFiscalPeriod,
    FinancialFilingsResponse,
    InsiderPositionDetailResponse,
    InsiderPositionObservationsResponse,
    InsiderPositionsResponse,
    InsiderPositionStateFilter,
    V2ActiveFilter,
    V2AlertTypeCatalogResponse,
    V2AnnouncementsResponse,
    V2ApiStatus,
    V2AsReportedDetailedResponse,
    V2AsReportedPresentationResponse,
    V2AsReportedResponse,
    V2AudioResponse,
    V2BeneficialOwnershipResponse,
    V2BeneficialOwnershipType,
    V2CagrResponse,
    V2CompaniesResponse,
    V2CompaniesSort,
    V2CompanyResponse,
    V2DatasetsResponse,
    V2DateKind,
    V2DebtSchedulePeriod,
    V2DebtSchedulesResponse,
    V2DiscoveryEvidenceResponse,
    V2DividendsResponse,
    V2DividendsSort,
    V2DividendSummary,
    V2DividendTypeCatalogResponse,
    V2DocumentFigureResponse,
    V2DocumentKindCatalogResponse,
    V2DocumentSectionsResponse,
    V2DocumentVersionResponse,
    V2EventComparisonResponse,
    V2EventOutlineResponse,
    V2EventResponse,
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
    V2FilerHoldingChangesResponse,
    V2FilerHoldingsResponse,
    V2FilerPhase,
    V2FilerResponse,
    V2FilersResponse,
    V2FilersSort,
    V2FilingDetailResponse,
    V2FilingFactsResponse,
    V2FilingGroupSearchResponse,
    V2FilingHoldingsResponse,
    V2FilingItemCatalogResponse,
    V2FilingNotesResponse,
    V2FilingSearchResponse,
    V2FilingsResponse,
    V2FilingsSort,
    V2FinancialVintagesResponse,
    V2FormCatalogResponse,
    V2Fund,
    V2FundPositionsResponse,
    V2FundsResponse,
    V2FundsSort,
    V2FundStructure,
    V2FundType,
    V2FundWeightsResponse,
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
    V2IpoFinancials,
    V2IposResponse,
    V2IposSort,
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
    V2NewsSearchResponse,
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
    V2RatiosResponse,
    V2ReviewChainResponse,
    V2ReviewDirection,
    V2SectionCatalogResponse,
    V2SectionOutline,
    V2SectorCatalogResponse,
    V2SegmentsDetailedResponse,
    V2SegmentsResponse,
    V2SlidesResponse,
    V2SplitsResponse,
    V2SplitsSort,
    V2StandardizedDetailedResponse,
    V2StandardizedPresentationResponse,
    V2StandardizedResponse,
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
} from "./types";

import { ASSET_GROUP_CATEGORIES } from "../earnings/documents";
import { SEARCH_MODES } from "../earnings/labels";
import { env } from "../env";
import { isInstrumentId, parseInstrumentIdList, SYMBOL_MAX_LENGTH } from "../instruments";
import { OFFERING_ID_PATTERN } from "../sec/ownership";
import { cagrCalculationsSupported } from "./cagr-capability";
import { createApiClient } from "./client.server";
import {
    assertDiscoveryOperationAvailable,
    discoveryEvidenceSchema,
    discoveryFilingGroupsSchema,
    discoveryTranscriptGroupsSchema,
} from "./discovery";
import { throwApiError } from "./errors";
import { asOfDay, exclusivePointInTime, filingAccession, pointInTimeValidation } from "./financial-history";
import { GUIDANCE_KIND_FILTERS } from "./guidance-contract";
import { isIndicatorCatalogCursor } from "./indicator-catalog-pagination";
import { apiKeySchema, cursorSchema, pageLimitSchema } from "./server-schemas";
import {
    V2_COMPANY_EXPANDS,
    V2_EVENT_EXPANDS,
    V2_FILER_EXPANDS,
    V2_FILING_EXPANDS,
    V2_FUND_EXPANDS,
    V2_IPO_STAGES,
    V2_RATIO_CATEGORIES,
    V2_SLIDES_INCLUDES,
    V2_STATEMENTS,
    v2Expand,
    v2Query,
} from "./v2";
import { readWithInstantFallback } from "./vintages-fallback";

const instrumentTypeSchema = z.enum(["stock", "etf", "closed_end_fund", "etn"] as const satisfies ReadonlyArray<V2InstrumentType>);

const fundTypeSchema = z.enum(["etf", "closed_end_fund"] as const satisfies ReadonlyArray<V2FundType>);

const fundStructureSchema = z.enum(["registered_fund", "exchange_traded_trust"] as const satisfies ReadonlyArray<V2FundStructure>);

/** A bare US ticker (`BRK.B`, `BF-B`); `TICKER.<MIC>` is refused by the API. */
const symbolSchema = z.string().trim().min(1).max(SYMBOL_MAX_LENGTH);

/** `is_active` of the two symbol lists (Data API 12.0); unset = the API default, listed today. */
const activeFilterSchema = z.enum(["true", "false", "all"] as const satisfies ReadonlyArray<V2ActiveFilter>);

/** A fund's ticker or fund key (`S000024908`, `cik:884394`). */
const fundSchema = z.string().trim().min(1).max(20);

/** Strict raw 32-char lowercase hex UUIDv7 permanent instrument ID (never trimmed or uppercased). */
const instrumentIdSchema = z.string().refine(isInstrumentId, "Invalid instrument_id: expected 32 lowercase hex UUIDv7 characters");

/** 1–50 strict raw permanent instrument IDs (single string, raw CSV string, or array), serialized as one CSV string. */
const instrumentIdListSchema = z.union([z.string(), z.array(z.string())]).transform((value, ctx) => {
    const serialized = parseInstrumentIdList(value);

    if (serialized === null) {
        ctx.addIssue({ code: "custom", message: "Invalid instrument_id list: expected 1–50 raw 32-char lowercase hex UUIDv7 values" });

        return z.NEVER;
    }

    return serialized;
});

/**
 * Search everything exchange-traded by ticker prefix or name (`GET /v1/instruments?q=`, one page), or look a security
 * up by its `cusip` / `isin` (Data API 19.0, one of the two; the API checks the check digit) or exact `instrument_id`.
 */
export const getInstruments = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        cursor: cursorSchema,
        cusip: z.string().trim().min(1).max(20).optional(),
        exchange: z.string().trim().min(1).max(10).optional(),
        instrumentId: instrumentIdSchema.optional(),
        isActive: activeFilterSchema.optional(),
        isin: z.string().trim().min(1).max(20).optional(),
        limit: pageLimitSchema,
        query: z.string().optional(),
        sort: z.enum(["symbol", "-symbol", "name", "-name"] as const satisfies ReadonlyArray<V2InstrumentsSort>).optional(),
        structure: z.array(fundStructureSchema).optional(),
        type: z.array(instrumentTypeSchema).optional(),
    }).refine(data => !data.instrumentId || (!data.query?.trim() && !data.cusip && !data.isin), "instrumentId is mutually exclusive with query, cusip and isin"))
    .handler(async ({ data }): Promise<V2InstrumentsResponse> => {
        const { apiKey, cursor, cusip, exchange, instrumentId, isActive, isin, limit = 10, query, sort, structure, type } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/instruments", {
            params: {
                query: v2Query({
                    cursor,
                    cusip,
                    exchange,
                    instrument_id: instrumentId,
                    is_active: isActive,
                    isin,
                    limit,
                    q: query?.trim() || undefined,
                    sort,
                    structure: v2Expand(structure),
                    type: v2Expand(type),
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** One instrument: its type, structure, company or fund link and `datasets` (404 `not_covered` = not known). */
export const getInstrument = createServerFn({ method: "POST" })
    .inputValidator(z.union([
        z.object({ apiKey: apiKeySchema, instrumentId: z.undefined().optional(), symbol: symbolSchema }).strict(),
        z.object({ apiKey: apiKeySchema, instrumentId: instrumentIdSchema, symbol: z.undefined().optional() }).strict(),
    ]))
    .handler(async ({ data }): Promise<V2Instrument> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/instruments/{symbol}", {
            params: { path: { symbol: data.instrumentId ?? data.symbol } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The listed funds (ETFs and closed-end funds; an ETN is no fund) by cursor. */
export const getFunds = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        cursor: cursorSchema,
        exchange: z.string().trim().min(1).max(10).optional(),
        isActive: activeFilterSchema.optional(),
        limit: pageLimitSchema,
        q: z.string().trim().min(1).optional(),
        sort: z.enum(["symbol", "-symbol", "name", "-name"] as const satisfies ReadonlyArray<V2FundsSort>).optional(),
        structure: z.array(fundStructureSchema).optional(),
        type: z.array(fundTypeSchema).optional(),
    }))
    .handler(async ({ data }): Promise<V2FundsResponse> => {
        const { apiKey, cursor, exchange, isActive, limit, q, sort, structure, type } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/funds", {
            params: { query: v2Query({ cursor, exchange, is_active: isActive, limit, q, sort, structure: v2Expand(structure), type: v2Expand(type) }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** One fund's profile (ticker, fund key, or permanent instrument ID): net assets with date and scope, expense ratio, registrant, classes. */
export const getFund = createServerFn({ method: "POST" })
    .inputValidator(z.union([
        z.object({ apiKey: apiKeySchema, expand: z.array(z.enum(V2_FUND_EXPANDS)).optional(), fund: fundSchema, instrumentId: z.undefined().optional() }).strict(),
        z.object({ apiKey: apiKeySchema, expand: z.array(z.enum(V2_FUND_EXPANDS)).optional(), fund: z.undefined().optional(), instrumentId: instrumentIdSchema }).strict(),
    ]))
    .handler(async ({ data }): Promise<V2Fund> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/funds/{fund}", {
            params: { path: { fund: data.instrumentId ?? data.fund }, query: v2Query({ expand: v2Expand(data.expand) }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const fiscalPeriodsSchema = z.object({
    apiKey: apiKeySchema,
    identifier: z.string().trim().min(1),
});

/** Pages `/v1/fiscal-periods` stops after this many pages (200 periods each: 50 years of quarters ×10). */
const FISCAL_PERIOD_MAX_PAGES = 10;

/**
 * Every fiscal period of a company (`GET /v1/fiscal-periods?company=`, every cursor page): the filings list labels a
 * row's `report_date` with its fiscal / calendar quarter by `period_end`. A company the financial data does not cover
 * (a pre-IPO CIK, 404 `not_covered`) has none → [].
 */
export const getCompanyFiscalPeriods = createServerFn({ method: "POST" })
    .inputValidator(fiscalPeriodsSchema)
    .handler(async ({ data }): Promise<Array<CompanyFiscalPeriod>> => {
        const api = createApiClient(data.apiKey);

        const periods: Array<CompanyFiscalPeriod> = [];

        let cursor: string | undefined;

        for (let page = 0; page < FISCAL_PERIOD_MAX_PAGES; page++) {
            const { data: res, error, response } = await api.GET("/v1/fiscal-periods", {
                params: { query: v2Query({ company: data.identifier, cursor, limit: 200, sort: "-period_end" as const }) },
            });

            if (response.status === 404) return periods;

            if (error) throwApiError(error, response);

            periods.push(...res.data);

            cursor = res.next_cursor ?? undefined;

            if (!res.has_more || !cursor) break;
        }

        return periods;
    });

// News (IDA /v1/news*, backend tasks/data-api-v2 task 8; the page since backend earnings inhouse-news-pipeline task 17)

const newsListSchema = z.object({
    apiKey: apiKeySchema,
    /** Omitting company and event lists every company in a seven-day New York window. */
    company: z.string().trim().min(1).optional(),
    cursor: z.string().optional(),
    /** An event id: the news linked to that call (O7 group 2). */
    event: z.string().trim().min(1).max(100).optional(),
    kind: z.array(z.string()).optional(),
    limit: pageLimitSchema,
    /** ISO instants: `published_at.gte` / `published_at.lt`. */
    publishedAtGte: z.string().optional(),
    publishedAtLt: z.string().optional(),
    /** Omitted = the API's `-published_at` (newest first). */
    sort: z.enum(["published_at", "-published_at"]).optional(),
    topic: z.array(z.string()).optional(),
});

export const getV2News = createServerFn({ method: "POST" })
    .inputValidator(newsListSchema)
    .handler(async ({ data }): Promise<V2NewsListResponse> => {
        const { apiKey, company, cursor, event, kind, limit, publishedAtGte, publishedAtLt, sort, topic } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/news", {
            params: {
                query: v2Query({
                    company,
                    cursor,
                    event,
                    "kind": v2Expand(kind),
                    limit,
                    "published_at.gte": publishedAtGte,
                    "published_at.lt": publishedAtLt,
                    sort,
                    "topic": v2Expand(topic),
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const newsItemInputSchema = z.object({ apiKey: apiKeySchema, id: z.string().uuid() });

export const getV2NewsItem = createServerFn({ method: "POST" })
    .inputValidator(newsItemInputSchema)
    .handler(async ({ data }): Promise<V2NewsItem> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/news/{id}", {
            params: { path: { id: data.id } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Pages of a summary read at most (each up to 20,000 characters; a summary is far shorter). */
const NEWS_TEXT_MAX_PAGES = 10;

/**
 * `GET /v1/news/{id}/text`, every page (`next_cursor`; lead decision G2). The blocks of all pages are joined into one
 * answer.
 */
export const getV2NewsText = createServerFn({ method: "POST" })
    .inputValidator(newsItemInputSchema)
    .handler(async ({ data }): Promise<V2NewsText> => {
        const api = createApiClient(data.apiKey);

        let cursor: string | undefined;

        let joined: undefined | V2NewsText;

        for (let page = 0; page < NEWS_TEXT_MAX_PAGES; page += 1) {
            const { data: res, error, response } = await api.GET("/v1/news/{id}/text", {
                params: { path: { id: data.id }, query: v2Query({ cursor }) },
            });

            if (error) throwApiError(error, response);

            joined = joined ? { ...res, blocks: [...joined.blocks, ...res.blocks] } : res;

            cursor = res.next_cursor ?? undefined;

            if (!cursor) break;
        }

        if (!joined) throw new Error("No news text page was read");

        return joined;
    });

export const getV2Announcements = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, item: z.string().uuid(), limit: pageLimitSchema }))
    .handler(async ({ data }): Promise<V2AnnouncementsResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/announcements", {
            params: { query: v2Query({ item: data.item, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

// The API base URL (not a secret) for the browser's own WebSocket to `/v1/stream`.
export const getApiBaseUrl = createServerFn({ method: "GET" })
    .handler((): { url: string } => ({ url: env.INVINITE_DATA_API_URL }));

// SEC family helpers (filers, filings, document versions, holdings, filing search). The refusals are problems:
// 403 `excluded`, 404 `not_covered`, 503 `unavailable` (`ApiRequestError`, classified by `src/lib/sec/readiness.ts`).

const cikSchema = z.string().trim().regex(/^\d{1,10}$/);

// Every search route: `mode` = the exhaustive `SEARCH_MODES`.
const searchModeSchema = z.enum(SEARCH_MODES);

const accessionSchema = z.string().trim().regex(/^(\d{10}-\d{2}-\d{6}|\d{18})$/);

const versionIdSchema = z.uuid();

/**
 * The filer registry (`GET /v1/filers`, 1 credit a page): by name or ticker (`q`), by `phase` (`manager` = the 13F
 * institutions), sorted, by cursor.
 */
export const getV2Filers = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        cursor: cursorSchema,
        limit: pageLimitSchema,
        phase: z.enum(["pre_ipo", "public", "former", "manager", "other"] as const satisfies ReadonlyArray<V2FilerPhase>).optional(),
        q: z.string().trim().min(1).max(200).optional(),
        sort: z.enum(["name", "-name", "cik", "-cik"] as const satisfies ReadonlyArray<V2FilersSort>).optional(),
    }))
    .handler(async ({ data }): Promise<V2FilersResponse> => {
        const { apiKey, cursor, limit, phase, q, sort } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/filers", {
            params: { query: v2Query({ cursor, limit, phase, q, sort }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const filingSearchSchema = z.object({
    apiKey: apiKeySchema,
    caseSensitive: z.boolean().optional(),
    cursor: cursorSchema,
    /** Exhibit document types, comma list of up to 20 (`EX-21.1`); a malformed list is the API's 400 (its own message). */
    exhibitType: z.string().trim().min(1).max(200).optional(),
    /** Days (`YYYY-MM-DD`), inclusive: `filed_at.gte` / `filed_at.lte` (the spec's `format: date`). */
    filedFrom: z.iso.date().optional(),
    filedTo: z.iso.date().optional(),
    form: z.string().trim().min(1).optional(),
    /** Section ids, comma list. */
    item: z.string().trim().min(1).max(200).optional(),
    limit: z.number().int().min(1).max(50).optional(),
    mode: searchModeSchema.optional(),
    q: z.string().trim().min(1).max(500),
    /** Ticker, fund key or company CIK; none = every filer (`meta.index.matches` caps the read). */
    symbol: z.string().trim().min(1).optional(),
});

/**
 * Ranked, cited passages from SEC documents (`GET /v1/search/filings`, one index page per request).
 * `case_sensitive` is sent with `mode=literal` only.
 */
export const getV2FilingSearch = createServerFn({ method: "POST" })
    .inputValidator(filingSearchSchema)
    .handler(async ({ data }): Promise<V2FilingSearchResponse> => {
        const { apiKey, caseSensitive, cursor, exhibitType, filedFrom, filedTo, form, item, limit, mode, q, symbol } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/search/filings", {
            params: {
                query: v2Query({
                    "case_sensitive": mode === "literal" ? caseSensitive : undefined,
                    cursor,
                    "exhibit_type": exhibitType,
                    "filed_at.gte": filedFrom,
                    "filed_at.lte": filedTo,
                    form,
                    item,
                    limit,
                    mode,
                    q,
                    symbol,
                }),
            },
        });

        if (error) throwApiError(error, response);

        // `document_spans` / `citation` are free JSON in the spec (see `SecJson` in types.ts).
        return res as V2FilingSearchResponse;
    });

// Data API (`/v1/*`, the redesigned contract of backend tasks/data-api-v2, served under `/v1` since task 12). An unknown query parameter is a 400 `unknown_parameter`,
// so each function sends only the operation's declared parameters and drops the unset ones (`v2Query`). Lists page by
// `cursor` (= the previous page's `next_cursor`, with the SAME filters; changed filters + an old cursor = 400
// `cursor_mismatch`). Errors are RFC 9457 problems, thrown as `ApiRequestError` (`code`, `requestId`).

const v2CompanySchema = z.object({
    apiKey: apiKeySchema,
    company: z.string().trim().min(1),
    expand: z.array(z.enum(V2_COMPANY_EXPANDS)).optional(),
});

export const getV2Company = createServerFn({ method: "POST" })
    .inputValidator(v2CompanySchema)
    .handler(async ({ data }): Promise<V2CompanyResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/companies/{company}", {
            params: { path: { company: data.company }, query: v2Query({ expand: v2Expand(data.expand) }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2DividendsBase = {
    apiKey: apiKeySchema,
    cursor: cursorSchema,
    exDateGte: z.iso.date().optional(),
    exDateLte: z.iso.date().optional(),
    limit: pageLimitSchema,
    sort: z.enum(["ex_date", "-ex_date", "pay_date", "-pay_date"] as const satisfies ReadonlyArray<V2DividendsSort>).optional(),
};

const v2DividendsSchema = z.union([
    z.object({ ...v2DividendsBase, instrumentId: z.undefined().optional(), symbol: symbolSchema }).strict(),
    z.object({ ...v2DividendsBase, instrumentId: instrumentIdListSchema, symbol: z.undefined().optional() }).strict(),
]);

export const getV2Dividends = createServerFn({ method: "POST" })
    .inputValidator(v2DividendsSchema)
    .handler(async ({ data }): Promise<V2DividendsResponse> => {
        const { apiKey, cursor, exDateGte, exDateLte, instrumentId, limit, sort, symbol } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/dividends", {
            params: { query: v2Query({ cursor, "ex_date.gte": exDateGte, "ex_date.lte": exDateLte, "instrument_id": instrumentId, limit, sort, symbol }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2DividendSummary = createServerFn({ method: "POST" })
    .inputValidator(z.union([
        z.object({ apiKey: apiKeySchema, instrumentId: z.undefined().optional(), symbol: symbolSchema }).strict(),
        z.object({ apiKey: apiKeySchema, instrumentId: instrumentIdSchema, symbol: z.undefined().optional() }).strict(),
    ]))
    .handler(async ({ data }): Promise<V2DividendSummary> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/dividends/summary", {
            params: { query: v2Query({ instrument_id: data.instrumentId, symbol: data.symbol }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2SplitsBase = {
    apiKey: apiKeySchema,
    cursor: cursorSchema,
    limit: pageLimitSchema,
    sort: z.enum(["execution_date", "-execution_date"] as const satisfies ReadonlyArray<V2SplitsSort>).optional(),
};

const v2SplitsSchema = z.union([
    z.object({ ...v2SplitsBase, instrumentId: z.undefined().optional(), symbol: symbolSchema }).strict(),
    z.object({ ...v2SplitsBase, instrumentId: instrumentIdListSchema, symbol: z.undefined().optional() }).strict(),
]);

export const getV2Splits = createServerFn({ method: "POST" })
    .inputValidator(v2SplitsSchema)
    .handler(async ({ data }): Promise<V2SplitsResponse> => {
        const { apiKey, cursor, instrumentId, limit, sort, symbol } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/splits", {
            params: { query: v2Query({ cursor, instrument_id: instrumentId, limit, sort, symbol }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2MarketHolidaysSchema = z.object({
    apiKey: apiKeySchema,
    cursor: cursorSchema,
    dateGte: z.iso.date().optional(),
    dateLte: z.iso.date().optional(),
    limit: pageLimitSchema,
    sort: z.enum(["date", "-date"] as const satisfies ReadonlyArray<V2MarketHolidaysSort>).optional(),
});

export const getV2MarketHolidays = createServerFn({ method: "POST" })
    .inputValidator(v2MarketHolidaysSchema)
    .handler(async ({ data }): Promise<V2MarketHolidaysResponse> => {
        const { apiKey, cursor, dateGte, dateLte, limit, sort } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/market-holidays", {
            params: { query: v2Query({ cursor, "date.gte": dateGte, "date.lte": dateLte, limit, sort }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2FilerSchema = z.object({
    apiKey: apiKeySchema,
    cik: cikSchema,
    expand: z.array(z.enum(V2_FILER_EXPANDS)).optional(),
});

export const getV2Filer = createServerFn({ method: "POST" })
    .inputValidator(v2FilerSchema)
    .handler(async ({ data }): Promise<V2FilerResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/filers/{cik}", {
            params: { path: { cik: data.cik }, query: v2Query({ expand: v2Expand(data.expand) }) },
        });

        if (error) throwApiError(error, response);

        return res as V2FilerResponse;
    });

// Events family (`/v1/events*`, `/v1/guidance`, `/v1/kpis`, `/v1/investor-documents*`, `/v1/search/*`, backend
// tasks/data-api-v2 task 7). Every per-event read names the event by id; "not derived yet" is a 404 `not_found` with
// the reason in `detail`, audio refused = 403 `forbidden`, a media outage = 503 `unavailable` (page states).

const eventIdSchema = z.uuid();

const eventInputSchema = z.object({ apiKey: apiKeySchema, eventId: eventIdSchema });

const v2EventTypeSchema = z.enum(["earnings_call", "investor_day", "conference", "agm", "other", "all"] as const satisfies ReadonlyArray<V2EventType>);

const v2EventsSchema = z.object({
    apiKey: apiKeySchema,
    callAtGt: z.iso.datetime({ offset: true }).optional(),
    callAtGte: z.iso.datetime({ offset: true }).optional(),
    callAtLt: z.iso.datetime({ offset: true }).optional(),
    callAtLte: z.iso.datetime({ offset: true }).optional(),
    company: z.string().trim().min(1).optional(),
    cursor: cursorSchema,
    dateKind: z.enum(["confirmed", "estimated", "any"] as const satisfies ReadonlyArray<V2DateKind>).optional(),
    expand: z.array(z.literal("calendar")).optional(),
    fiscalQuarter: z.number().int().min(1).max(4).optional(),
    fiscalYear: z.number().int().min(1900).max(2200).optional(),
    limit: pageLimitSchema,
    scheduledAtGte: z.iso.date().optional(),
    scheduledAtLte: z.iso.date().optional(),
    sort: z.enum(["scheduled_at", "-scheduled_at", "call_at", "-transcript_published_at"] as const satisfies ReadonlyArray<V2EventsSort>).optional(),
    status: z.array(z.enum(["upcoming", "live", "ended"] as const satisfies ReadonlyArray<V2EventStatus>)).optional(),
    transcriptPublishedAtGt: z.iso.datetime({ offset: true }).optional(),
    transcriptPublishedAtGte: z.iso.datetime({ offset: true }).optional(),
    transcriptPublishedAtLt: z.iso.datetime({ offset: true }).optional(),
    transcriptPublishedAtLte: z.iso.datetime({ offset: true }).optional(),
    type: v2EventTypeSchema.optional(),
});

/** `GET /v1/events`: without `company` a calendar window (≤ 92 days; `status=live` alone needs none). */
export const getV2Events = createServerFn({ method: "POST" })
    .inputValidator(v2EventsSchema)
    .handler(async ({ data }): Promise<V2EventsResponse> => {
        const {
            apiKey,
            callAtGt,
            callAtGte,
            callAtLt,
            callAtLte,
            company,
            cursor,
            dateKind,
            expand,
            fiscalQuarter,
            fiscalYear,
            limit,
            scheduledAtGte,
            scheduledAtLte,
            sort,
            status,
            transcriptPublishedAtGt,
            transcriptPublishedAtGte,
            transcriptPublishedAtLt,
            transcriptPublishedAtLte,
            type,
        } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/events", {
            params: {
                query: v2Query({
                    "call_at.gt": callAtGt,
                    "call_at.gte": callAtGte,
                    "call_at.lt": callAtLt,
                    "call_at.lte": callAtLte,
                    company,
                    cursor,
                    "date_kind": dateKind,
                    "expand": v2Expand(expand),
                    "fiscal_quarter": fiscalQuarter,
                    "fiscal_year": fiscalYear,
                    limit,
                    "scheduled_at.gte": scheduledAtGte,
                    "scheduled_at.lte": scheduledAtLte,
                    sort,
                    "status": v2Expand(status),
                    "transcript_published_at.gt": transcriptPublishedAtGt,
                    "transcript_published_at.gte": transcriptPublishedAtGte,
                    "transcript_published_at.lt": transcriptPublishedAtLt,
                    "transcript_published_at.lte": transcriptPublishedAtLte,
                    type,
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2Event = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema.extend({ expand: z.array(z.enum(V2_EVENT_EXPANDS)).optional() }))
    .handler(async ({ data }): Promise<V2EventResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/events/{event_id}", {
            params: { path: { event_id: data.eventId }, query: v2Query({ expand: v2Expand(data.expand) }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2PressRelease = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema)
    .handler(async ({ data }): Promise<V2PressReleaseResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/events/{event_id}/press-release", {
            params: { path: { event_id: data.eventId } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2Qa = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema.extend({ cursor: cursorSchema, include: z.literal("scores").optional(), limit: pageLimitSchema }))
    .handler(async ({ data }): Promise<V2QaResponse> => {
        const { apiKey, cursor, eventId, include, limit } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/events/{event_id}/qa", {
            params: { path: { event_id: eventId }, query: v2Query({ cursor, include, limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2Slides = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema.extend({ include: z.array(z.enum(V2_SLIDES_INCLUDES)).optional(), pages: z.string().trim().min(1).optional() }))
    .handler(async ({ data }): Promise<V2SlidesResponse> => {
        const { apiKey, eventId, include, pages } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/events/{event_id}/slides", {
            params: { path: { event_id: eventId }, query: v2Query({ include: v2Expand(include), pages }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2Audio = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema)
    .handler(async ({ data }): Promise<V2AudioResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/events/{event_id}/audio", {
            params: { path: { event_id: data.eventId } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2LiveAudio = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema)
    .handler(async ({ data }): Promise<V2LiveAudioResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/events/{event_id}/live-audio", {
            params: { path: { event_id: data.eventId } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2EventStats = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema)
    .handler(async ({ data }): Promise<V2EventStatsResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/events/{event_id}/stats", {
            params: { path: { event_id: data.eventId } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/**
 * The comparison with the previous call (the one the pipeline derives). `prior` may name that call; any other event id
 * answers 404 `not_found` whose `detail` names the derived prior (O7 group 5's picker shows it).
 */
export const getV2EventComparison = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema.extend({ prior: eventIdSchema.optional() }))
    .handler(async ({ data }): Promise<V2EventComparisonResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/events/{event_id}/comparison", {
            params: { path: { event_id: data.eventId }, query: v2Query({ prior: data.prior }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The outline of the current transcript version; 404 `not_found` while a call has none (the `detail` says why). */
export const getV2EventOutline = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema)
    .handler(async ({ data }): Promise<V2EventOutlineResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/events/{event_id}/outline", {
            params: { path: { event_id: data.eventId } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2Prosody = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema.extend({ section: z.enum(["prepared", "qa", "all"] as const satisfies ReadonlyArray<V2ProsodySection>).optional() }))
    .handler(async ({ data }): Promise<V2ProsodyResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/events/{event_id}/prosody", {
            params: { path: { event_id: data.eventId }, query: v2Query({ section: data.section }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2PriceAttribution = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema)
    .handler(async ({ data }): Promise<V2PriceAttributionResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/events/{event_id}/price-attribution", {
            params: { path: { event_id: data.eventId } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const transcriptVersionSchema = z.number().int().min(1).optional();

/** The turns of one version (`layer` raw | cleaned; `words` adds each turn's timed words). */
export const getV2Transcript = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema.extend({
        layer: z.enum(["raw", "cleaned"] as const satisfies ReadonlyArray<V2TranscriptLayer>).optional(),
        version: transcriptVersionSchema,
        words: z.boolean().optional(),
    }))
    .handler(async ({ data }): Promise<V2TranscriptResponse> => {
        const { apiKey, eventId, layer, version, words } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/events/{event_id}/transcript", {
            params: { path: { event_id: eventId }, query: v2Query({ include: words ? "words" as const : undefined, layer, version }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The transcript as text blocks (`split=sections`: prepared remarks + Q&A). */
export const getV2TranscriptText = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema.extend({
        split: z.enum(["none", "sections"] as const satisfies ReadonlyArray<V2TranscriptSplit>).optional(),
        version: transcriptVersionSchema,
    }))
    .handler(async ({ data }): Promise<V2TranscriptTextResponse> => {
        const { apiKey, eventId, split, version } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/events/{event_id}/transcript-text", {
            params: { path: { event_id: eventId }, query: v2Query({ split, version }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2TranscriptVersions = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema.extend({ cursor: cursorSchema, limit: pageLimitSchema }))
    .handler(async ({ data }): Promise<V2TranscriptVersionsResponse> => {
        const { apiKey, cursor, eventId, limit } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/events/{event_id}/transcript-versions", {
            params: { path: { event_id: eventId }, query: v2Query({ cursor, limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getV2TranscriptDiff = createServerFn({ method: "POST" })
    .inputValidator(eventInputSchema.extend({ from: z.number().int().min(1), to: z.number().int().min(1) }))
    .handler(async ({ data }): Promise<V2TranscriptDiffResponse> => {
        const { apiKey, eventId, from, to } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/events/{event_id}/transcript-diff", {
            params: { path: { event_id: eventId }, query: { from, to } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/**
 * One page of ranked passages (the API answers ≤ 8 hits, `has_more: false`); `meta.index` = the index coverage. `type`
 * is a hit's type (one spelling since lead decision 11: `prepared`).
 */
export const getV2TranscriptSearch = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        company: z.string().trim().min(1).optional(),
        // The call-date window (`conference_date.gte` / `.lte`, days); none without a company = the API's last 365 days.
        conferenceDateGte: z.iso.date().optional(),
        conferenceDateLte: z.iso.date().optional(),
        event: eventIdSchema.optional(),
        limit: pageLimitSchema,
        mode: searchModeSchema.optional(),
        q: z.string().trim().min(1),
        type: z.enum(["transcript", "qa", "prepared", "presentation"] as const satisfies ReadonlyArray<V2TranscriptSearchType>).optional(),
    }))
    .handler(async ({ data }): Promise<V2TranscriptSearchResponse> => {
        const { apiKey, company, conferenceDateGte, conferenceDateLte, event, limit, mode, q, type } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/search/transcripts", {
            params: {
                query: v2Query({
                    company,
                    "conference_date.gte": conferenceDateGte,
                    "conference_date.lte": conferenceDateLte,
                    event,
                    limit,
                    mode,
                    q,
                    type,
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2GuidanceSchema = z.object({
    apiKey: apiKeySchema,
    basis: z.enum(["gaap", "non_gaap", "unknown"] as const satisfies ReadonlyArray<V2GuidanceBasis>).optional(),
    company: z.string().trim().min(1).optional(),
    cursor: cursorSchema,
    event: eventIdSchema.optional(),
    limit: pageLimitSchema,
    metric: z.string().trim().min(1).optional(),
    periodKind: z.enum(["quarter", "fiscal_year", "half", "other"] as const satisfies ReadonlyArray<V2GuidancePeriodKind>).optional(),
    sort: z.enum(["conference_date", "-conference_date"]).optional(),
    statementKind: z.enum(GUIDANCE_KIND_FILTERS).optional(),
});

/** `GET /v1/guidance` (`company` or `event`), using the API default served population. */
export const getV2Guidance = createServerFn({ method: "POST" })
    .inputValidator(v2GuidanceSchema)
    .handler(async ({ data }): Promise<V2GuidanceResponse> => {
        const { apiKey, basis, company, cursor, event, limit, metric, periodKind, sort, statementKind } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/guidance", {
            params: { query: v2Query({ basis, company, cursor, event, limit, metric, period_kind: periodKind, sort, statement_kind: statementKind }) },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** `GET /v1/kpis`: one call's KPIs (`event`) or a company's history of one metric (`company` + `metric`, O7 group 5). */
export const getV2Kpis = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        company: z.string().trim().min(1).optional(),
        cursor: cursorSchema,
        event: eventIdSchema.optional(),
        limit: pageLimitSchema,
        metric: z.string().trim().min(1).optional(),
        sort: z.enum(["conference_date", "-conference_date"]).optional(),
    }))
    .handler(async ({ data }): Promise<V2KpisResponse> => {
        const { apiKey, company, cursor, event, limit, metric, sort } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/kpis", {
            params: { query: v2Query({ company, cursor, event, limit, metric, sort }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/**
 * `GET /v1/non-gaap` (Data API 12.1): the adjusted figures of the results releases of one call (`event`) or of
 * companies (`company`), each with its GAAP start, adjustment lines and whether they add up (`reconciled`).
 */
export const getV2NonGaap = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        company: z.string().trim().min(1).optional(),
        cursor: cursorSchema,
        event: eventIdSchema.optional(),
        limit: pageLimitSchema,
        metric: z.array(z.string().trim().min(1).max(200)).optional(),
        sort: z.enum(["period_end", "-period_end"]).optional(),
    }))
    .handler(async ({ data }): Promise<V2NonGaapResponse> => {
        const { apiKey, company, cursor, event, limit, metric, sort } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/non-gaap", {
            params: { query: v2Query({ company, cursor, event, limit, metric: v2Expand(metric), sort }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/**
 * `GET /v1/kpi-series` (Data API 12.1): a company's catalog KPIs as series (`kpi` = catalog keys; `segment`
 * `consolidated` = company-wide only).
 */
export const getV2KpiSeries = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        company: z.string().trim().min(1),
        cursor: cursorSchema,
        kpi: z.array(z.string().trim().regex(/^[a-z0-9_]{1,120}$/)).optional(),
        limit: pageLimitSchema,
        segment: z.string().trim().min(1).max(200).optional(),
        sort: z.enum(["period_end", "-period_end"]).optional(),
    }))
    .handler(async ({ data }): Promise<V2KpiSeriesResponse> => {
        const { apiKey, company, cursor, kpi, limit, segment, sort } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/kpi-series", {
            params: { query: v2Query({ company, cursor, kpi: v2Expand(kpi), limit, segment, sort }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The speakers of one event (`/v1/participants?event=`), with the quotes each name was resolved from. */
export const getV2Participants = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, cursor: cursorSchema, event: eventIdSchema, limit: pageLimitSchema }))
    .handler(async ({ data }): Promise<V2ParticipantsResponse> => {
        const { apiKey, cursor, event, limit } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/participants", {
            params: { query: v2Query({ cursor, event, limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2InvestorDocumentsSchema = z.object({
    apiKey: apiKeySchema,
    category: z.enum(ASSET_GROUP_CATEGORIES).optional(),
    company: z.string().trim().min(1).optional(),
    cursor: cursorSchema,
    event: eventIdSchema.optional(),
    fiscalYear: z.number().int().optional(),
    kind: z.array(z.string().trim().min(1)).optional(),
    limit: pageLimitSchema,
    sort: z.enum(["filing_date", "-filing_date", "event_date", "-event_date"] as const satisfies ReadonlyArray<V2InvestorDocumentsSort>).optional(),
});

/** The IR library and every call's documents in one list (`source: company | call`); `pages` is null in lists. */
export const getV2InvestorDocuments = createServerFn({ method: "POST" })
    .inputValidator(v2InvestorDocumentsSchema)
    .handler(async ({ data }): Promise<V2InvestorDocumentsResponse> => {
        const { apiKey, category, company, cursor, event, fiscalYear, kind, limit, sort } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/investor-documents", {
            params: {
                query: v2Query({ category, company, cursor, event, fiscal_year: fiscalYear, kind: v2Expand(kind), limit, sort }),
            },
        });

        if (error) throwApiError(error, response);

        // `pages[]` is free JSON in the spec (see `SecJson` in types.ts).
        return res as V2InvestorDocumentsResponse;
    });

/** One document of either source; `pages` inlines the per-page text (`expand=pages`, ≤ 2 MB) and `body_text`. */
export const getV2InvestorDocument = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, documentId: z.uuid(), pages: z.boolean().optional() }))
    .handler(async ({ data }): Promise<V2InvestorDocumentResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/investor-documents/{document_id}", {
            params: { path: { document_id: data.documentId }, query: v2Query({ expand: data.pages ? "pages" : undefined }) },
        });

        if (error) throwApiError(error, response);

        return res as V2InvestorDocumentResponse;
    });

/** One page of passages (≤ 20, `has_more: false`); no source filter and no case switch in v2. */
export const getV2InvestorDocumentSearch = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        company: z.string().trim().min(1).optional(),
        kind: z.array(z.string().trim().min(1)).optional(),
        limit: pageLimitSchema,
        mode: searchModeSchema.optional(),
        q: z.string().trim().min(1),
    }))
    .handler(async ({ data }): Promise<V2InvestorDocumentSearchResponse> => {
        const { apiKey, company, kind, limit, mode, q } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/search/investor-documents", {
            params: { query: v2Query({ company, kind: v2Expand(kind), limit, mode, q }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

// SEC family (`/v1/filings*`, `/v1/document-versions/*`, `/v1/holders`, `/v1/holder-changes`, `/v1/insider-trades`,
// `/v1/ipos`, backend tasks/data-api-v2 task 6). Readiness is `meta.coverage.state` on a 200 (`data: []` while
// pending); 403 `excluded`, 404 `not_covered` and 503 `unavailable` are problems (page states, `secErrorState`).

const v2FilingsSchema = z.object({
    apiKey: apiKeySchema,
    cursor: cursorSchema,
    /** Days (`YYYY-MM-DD`), inclusive: `filed_at.gte` / `filed_at.lte` (the spec's `format: date`; an instant is a 400). */
    filedFrom: z.iso.date().optional(),
    filedTo: z.iso.date().optional(),
    form: z.array(z.string().trim().min(1)).optional(),
    /** 8-K items (any of). */
    items: z.array(z.string().trim().min(1).max(10)).optional(),
    limit: pageLimitSchema,
    /** Opt-in merged multi-subject / market-wide order (Task 4; requires `sort=-filed_at` or omitted). */
    merge: z.boolean().optional(),
    sort: z.enum(["filed_at", "-filed_at"] as const satisfies ReadonlyArray<V2FilingsSort>).optional(),
    /**
     * Ticker of any instrument, a fund key, a company / filer CIK or a proposed ticker; absent = not sent: every filer's
     * filings, newest first, in the last 7 New York days (Data API 12.3; `meta.form_facet` omitted then).
     */
    symbol: symbolSchema.optional(),
}).refine(data => !(data.merge === true && data.sort === "filed_at"), "merge=true requires sort=-filed_at (default)");

/** Filings by cursor: one subject's (`meta.form_facet` = its forms with counts) or, without `symbol`, every filer's. */
export const getV2Filings = createServerFn({ method: "POST" })
    .inputValidator(v2FilingsSchema)
    .handler(async ({ data }): Promise<V2FilingsResponse> => {
        const { apiKey, cursor, filedFrom, filedTo, form, items, limit, merge, sort, symbol } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/filings", {
            params: {
                query: v2Query({
                    cursor,
                    "filed_at.gte": filedFrom,
                    "filed_at.lte": filedTo,
                    "form": v2Expand(form),
                    "items": v2Expand(items),
                    limit,
                    "merge": merge === true ? true : undefined,
                    sort,
                    symbol,
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** One filing's manifest; `expand: ["documents"]` lists its documents (`current_version_id`, public `source_url`). */
export const getV2Filing = createServerFn({ method: "POST" })
    .inputValidator(z.object({ accession: accessionSchema, apiKey: apiKeySchema, expand: z.array(z.enum(V2_FILING_EXPANDS)).optional() }))
    .handler(async ({ data }): Promise<V2FilingDetailResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/filings/{accession}", {
            params: { path: { accession: data.accession }, query: v2Query({ expand: v2Expand(data.expand) }) },
        });

        if (error) throwApiError(error, response);

        // `parties` / `relations` are free JSON in the spec (see `SecJson` in types.ts).
        return res as V2FilingDetailResponse;
    });

/** One immutable document version: a block range (`b00107-b00244`), with its footnotes / neighbours. */
export const getV2DocumentVersion = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        blocks: z.string().regex(/^b\d+(-b\d+)?$/).optional(),
        footnotes: z.boolean().optional(),
        neighbors: z.number().int().min(0).max(20).optional(),
        versionId: versionIdSchema,
    }))
    .handler(async ({ data }): Promise<V2DocumentVersionResponse> => {
        const { apiKey, blocks, footnotes, neighbors, versionId } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/document-versions/{version_id}", {
            params: { path: { version_id: versionId }, query: v2Query({ blocks, footnotes, neighbors }) },
        });

        if (error) throwApiError(error, response);

        return res as V2DocumentVersionResponse;
    });

/** A figure of a document version (`image.url` = its permanent public image, or `image: null`). */
export const getV2DocumentFigure = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, blockId: z.string().regex(/^b\d+$/), versionId: versionIdSchema }))
    .handler(async ({ data }): Promise<V2DocumentFigureResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/document-versions/{version_id}/figures/{block_id}", {
            params: { path: { block_id: data.blockId, version_id: data.versionId } },
        });

        if (error) throwApiError(error, response);

        return res as V2DocumentFigureResponse;
    });

// Holder rows (13F, N-PORT, issuer files, 13D / 13G): up to 1 000 per page.
const holdersLimitSchema = z.number().int().min(1).max(1000).optional();

const holderSourceSchema = z.enum(["13f", "nport", "issuer_file", "13dg"] as const satisfies ReadonlyArray<V2HolderSource>);

const holdersInstrumentsSchema = z.enum(["shares", "all"] as const satisfies ReadonlyArray<V2HoldersInstruments>);

/**
 * A 13F quarter range (Data API 15.4, `period_end.gte` / `.lte`: calendar quarter ends, ≤ 40 quarters, 13F managers
 * only; the API refuses any misuse as 400 `invalid_parameter`): every quarter of the range, newest first, and
 * `meta.periods`. Never together with `periodEnd` / `priorPeriodEnd`.
 */
const quarterRangeFields = {
    periodEndGte: z.iso.date().optional(),
    periodEndLte: z.iso.date().optional(),
};

const hasQuarterRange = (data: { periodEndGte?: string; periodEndLte?: string }) =>
    data.periodEndGte !== undefined || data.periodEndLte !== undefined;

const holderChangeTypeSchema = z.enum(["new", "added", "reduced", "sold_out", "unchanged"] as const satisfies ReadonlyArray<V2HolderChangeType>);

const holdersBase = {
    apiKey: apiKeySchema,
    cursor: cursorSchema,
    instruments: holdersInstrumentsSchema.optional(),
    limit: holdersLimitSchema,
    periodEnd: z.iso.date().optional(),
    ...quarterRangeFields,
    source: holderSourceSchema.optional(),
};

/**
 * Who holds ONE instrument (`GET /v1/holders?symbol=` or `?instrument_id=`): with `source` the full list of that
 * source by cursor; without it the overview (owner decision 12): one door page per source in `data`, one after
 * another, `meta.sections[]` naming each one's state, as-of, total and `has_more` (no cursor). `periodEnd` is never
 * sent with `source=issuer_file` or `source=13dg` (both read the current state; 400). `source=13dg` refuses
 * `instrument_id`.
 */
export const getHolders = createServerFn({ method: "POST" })
    .inputValidator(z.union([
        z.object({ ...holdersBase, instrumentId: z.undefined().optional(), symbol: symbolSchema }).strict(),
        z.object({ ...holdersBase, instrumentId: instrumentIdSchema, symbol: z.undefined().optional() }).strict(),
    ])
        .refine(data => !hasQuarterRange(data) || (data.source === "13f" && !data.periodEnd), "a quarter range reads 13F managers only (source 13f, no periodEnd)")
        .refine(data => !(data.instrumentId && data.source === "13dg"), "instrument_id is not supported for source=13dg"))
    .handler(async ({ data }): Promise<V2HoldersResponse> => {
        const { apiKey, cursor, instrumentId, instruments, limit, periodEnd, periodEndGte, periodEndLte, source, symbol } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/holders", {
            params: {
                query: v2Query({
                    cursor,
                    "instrument_id": instrumentId,
                    instruments,
                    limit,
                    "period_end": source === "issuer_file" || source === "13dg" ? undefined : periodEnd,
                    "period_end.gte": periodEndGte,
                    "period_end.lte": periodEndLte,
                    source,
                    symbol,
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const holderChangesBase = {
    apiKey: apiKeySchema,
    comparison: z.literal("previous_available" satisfies V2HolderComparison).optional(),
    cursor: cursorSchema,
    filer: z.array(cikSchema).min(1).max(50).optional(),
    limit: holdersLimitSchema,
    periodEnd: z.iso.date().optional(),
    ...quarterRangeFields,
    priorPeriodEnd: z.iso.date().optional(),
    type: z.array(holderChangeTypeSchema).optional(),
};

/**
 * The proven 13F position changes of one security's holders vs the prior quarter (`unchanged` only when `type` asks);
 * `filer` = only those managers (CIKs, 1–50), `priorPeriodEnd` = the quarter compared against (default the previous).
 */
export const getHolderChanges = createServerFn({ method: "POST" })
    .inputValidator(z.union([
        z.object({ ...holderChangesBase, instrumentId: z.undefined().optional(), symbol: symbolSchema }).strict(),
        z.object({ ...holderChangesBase, instrumentId: instrumentIdSchema, symbol: z.undefined().optional() }).strict(),
    ])
        .refine(data => !hasQuarterRange(data) || (!data.periodEnd && !data.priorPeriodEnd && (data.filer?.length ?? 0) <= 1), "a quarter range takes no periodEnd / priorPeriodEnd and at most one filer")
        .refine(data => !data.comparison || (!data.priorPeriodEnd && (data.filer?.length ?? 0) <= 1), "previous_available takes no explicit prior and at most one filer"))
    .handler(async ({ data }): Promise<V2HolderChangesResponse> => {
        const { apiKey, comparison, cursor, filer, instrumentId, limit, periodEnd, periodEndGte, periodEndLte, priorPeriodEnd, symbol, type } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/holder-changes", {
            params: {
                query: v2Query({
                    comparison,
                    cursor,
                    "filer": v2Expand(filer),
                    "instrument_id": instrumentId,
                    limit,
                    "period_end": periodEnd,
                    "period_end.gte": periodEndGte,
                    "period_end.lte": periodEndLte,
                    "prior_period_end": priorPeriodEnd,
                    symbol,
                    "type": v2Expand(type),
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** A 13F manager's portfolio for one quarter (`period_end` omitted = the newest quarter whose 13F deadline passed). */
export const getFilerHoldings = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        cik: cikSchema,
        cursor: cursorSchema,
        instruments: holdersInstrumentsSchema.optional(),
        limit: holdersLimitSchema,
        periodEnd: z.iso.date().optional(),
        ...quarterRangeFields,
    }).refine(data => !hasQuarterRange(data) || !data.periodEnd, "a quarter range takes no periodEnd"))
    .handler(async ({ data }): Promise<V2FilerHoldingsResponse> => {
        const { apiKey, cik, cursor, instruments, limit, periodEnd, periodEndGte, periodEndLte } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/filers/{cik}/holdings", {
            params: {
                path: { cik },
                query: v2Query({ cursor, instruments, limit, "period_end": periodEnd, "period_end.gte": periodEndGte, "period_end.lte": periodEndLte }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const fundPositionsBase = {
    apiKey: apiKeySchema,
    asOf: z.iso.date().optional(),
    cursor: cursorSchema,
    limit: pageLimitSchema,
};

/**
 * A listed fund's composition from the freshest source (the issuer's daily / monthly file, else its latest N-PORT
 * report; `meta.source` / `meta.as_of` name it), largest weight first; `asOf` = the composition stored on or before it.
 */
export const getFundPositions = createServerFn({ method: "POST" })
    .inputValidator(z.union([
        z.object({ ...fundPositionsBase, fund: fundSchema, instrumentId: z.undefined().optional() }).strict(),
        z.object({ ...fundPositionsBase, fund: z.undefined().optional(), instrumentId: instrumentIdSchema }).strict(),
    ]))
    .handler(async ({ data }): Promise<V2FundPositionsResponse> => {
        const { apiKey, asOf, cursor, fund, instrumentId, limit } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/funds/{fund}/holdings", {
            params: { path: { fund: instrumentId ?? fund }, query: v2Query({ as_of: asOf, cursor, limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const fundWeightsBase = {
    apiKey: apiKeySchema,
    asOf: z.iso.date().optional(),
    cursor: cursorSchema,
    dimension: z.string().trim().regex(/^(sector|country|asset_class)(,(sector|country|asset_class))*$/).optional(),
    limit: pageLimitSchema,
};

/** A fund's sector / country / asset-class weights of the composition `getFundPositions` serves (`basis` per bucket). */
export const getFundWeights = createServerFn({ method: "POST" })
    .inputValidator(z.union([
        z.object({ ...fundWeightsBase, fund: fundSchema, instrumentId: z.undefined().optional() }).strict(),
        z.object({ ...fundWeightsBase, fund: z.undefined().optional(), instrumentId: instrumentIdSchema }).strict(),
    ]))
    .handler(async ({ data }): Promise<V2FundWeightsResponse> => {
        const { apiKey, asOf, cursor, dimension, fund, instrumentId, limit } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/funds/{fund}/weights", {
            params: { path: { fund: instrumentId ?? fund }, query: v2Query({ as_of: asOf, cursor, dimension, limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** 1–50 tickers / CIKs, comma-joined by the caller (`company=`). */
const companyListSchema = z.string().trim().min(1).max(800).optional();

/** Reporting-owner CIKs (`owner=`, 1–50 CIKs of digits, comma-joined by the caller). */
const ownerSchema = z.string().trim().regex(/^\d{1,10}(,\d{1,10}){0,49}$/).optional();

/** A person list for the trades: reporting-owner CIKs and / or names (Data API 19.7.0: "owner" takes a name too; 409 `ambiguous_name`). */
const ownerOrNameSchema = z.string().trim().min(1).max(800).optional();

/** One of `company` / `owner` is required by the insider lists (both together narrow to both). */
const companyOrOwner = (data: { company?: string; owner?: string }) => Boolean(data.company || data.owner);

const v2InsiderTradesSchema = z.object({
    apiKey: apiKeySchema,
    company: z.string().trim().min(1).optional(),
    cursor: cursorSchema,
    /** Days (`YYYY-MM-DD`): the spec declares every `filed_at.*` as `format: date` (an instant is a 400, [FU2994]). */
    filedAtGte: z.iso.date().optional(),
    filedAtLte: z.iso.date().optional(),
    /** true = derivative-security lines only, false = non-derivative only; omitted = both. */
    isDerivative: z.boolean().optional(),
    limit: pageLimitSchema,
    owner: ownerOrNameSchema,
    side: z.enum(["buy", "sell"] as const satisfies ReadonlyArray<V2InsiderSide>).optional(),
    sort: z.enum(["filed_at", "-filed_at"] as const satisfies ReadonlyArray<V2InsiderTradesSort>).optional(),
    transactionDateGte: z.iso.date().optional(),
    transactionDateLte: z.iso.date().optional(),
});

/**
 * Insider trades, newest filed first (`side` buy = acquired, sell = disposed): a company's, a reporting owner's (CIK or
 * name) or, without either, every covered company's (Data API 19.7.0).
 */
export const getV2InsiderTrades = createServerFn({ method: "POST" })
    .inputValidator(v2InsiderTradesSchema)
    .handler(async ({ data }): Promise<V2InsiderTradesResponse> => {
        const { apiKey, company, cursor, filedAtGte, filedAtLte, isDerivative, limit, owner, side, sort, transactionDateGte, transactionDateLte } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/insider-trades", {
            params: {
                query: v2Query({
                    company,
                    cursor,
                    "filed_at.gte": filedAtGte,
                    "filed_at.lte": filedAtLte,
                    "is_derivative": isDerivative,
                    limit,
                    owner,
                    side,
                    sort,
                    "transaction_date.gte": transactionDateGte,
                    "transaction_date.lte": transactionDateLte,
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** A company's (or reporting owner's) Form 3 / 4 / 5 holding lines, newest reported first (Data API 11.2). */
export const getV2InsiderHoldings = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        company: z.string().trim().min(1).optional(),
        cursor: cursorSchema,
        /** true = derivative-security lines only, false = non-derivative only; omitted = both. */
        isDerivative: z.boolean().optional(),
        limit: pageLimitSchema,
        owner: ownerSchema,
        sort: z.enum(["as_of", "-as_of"] as const satisfies ReadonlyArray<V2InsiderHoldingsSort>).optional(),
    }).refine(companyOrOwner, "company or owner is required"))
    .handler(async ({ data }): Promise<V2InsiderHoldingsResponse> => {
        const { apiKey, company, cursor, isDerivative, limit, owner, sort } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/insider-holdings", {
            params: { query: v2Query({ company, cursor, is_derivative: isDerivative, limit, owner, sort }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const positionIdentifier = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/);

const positionToken = z.string().max(4096).regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);

const positionCursor = cursorSchema.pipe(positionToken.optional());

const positionResourceInput = z.strictObject({
    apiKey: apiKeySchema,
    id: positionIdentifier.refine(id => id !== "." && id !== "..", "Invalid Positions resource ID"),
    snapshot: positionToken.optional(),
});

export const listInsiderPositions = createServerFn({ method: "POST" })
    .inputValidator(z.strictObject({
        apiKey: apiKeySchema,
        company: companyListSchema.refine((company) => {
            const subjects = company?.split(",") ?? [];

            return subjects.length <= 50 && subjects.every(subject => subject.trim().length > 0);
        }, "Use up to 50 nonempty company identifiers"),
        cursor: positionCursor,
        includeUnresolved: z.boolean().optional(),
        isDerivative: z.boolean().optional(),
        limit: pageLimitSchema,
        owner: ownerSchema.refine(owner => !owner?.split(",").some(cik => /^0+$/.test(cik)), "Use a positive SEC reporting-owner CIK"),
        securityClass: positionIdentifier.optional(),
        snapshot: positionToken.optional(),
        state: z.enum(["open", "closed", "all"] as const satisfies ReadonlyArray<InsiderPositionStateFilter>).optional(),
    }).refine(companyOrOwner, "company or owner is required"))
    .handler(async ({ data }): Promise<InsiderPositionsResponse> => {
        const { apiKey, company, cursor, includeUnresolved, isDerivative, limit, owner, securityClass, snapshot, state } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/insider-positions", {
            params: { query: v2Query({
                company, cursor, include_unresolved: includeUnresolved, is_derivative: isDerivative,
                limit, owner, security_class: securityClass, snapshot, state,
            }) },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getInsiderPosition = createServerFn({ method: "POST" })
    .inputValidator(positionResourceInput)
    .handler(async ({ data }): Promise<InsiderPositionDetailResponse> => {
        const { apiKey, id, snapshot } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/insider-positions/{id}", {
            params: { path: { id }, query: v2Query({ snapshot }) },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const listInsiderPositionObservations = createServerFn({ method: "POST" })
    .inputValidator(positionResourceInput.extend({ cursor: positionCursor, limit: pageLimitSchema }))
    .handler(async ({ data }): Promise<InsiderPositionObservationsResponse> => {
        const { apiKey, cursor, id, limit, snapshot } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/insider-positions/{id}/observations", {
            params: { path: { id }, query: v2Query({ cursor, limit, snapshot }) },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2IposSchema = z.object({
    apiKey: apiKeySchema,
    company: z.string().trim().min(1).optional(),
    cursor: cursorSchema,
    isSpac: z.boolean().optional(),
    limit: pageLimitSchema,
    listingDateGte: z.iso.date().optional(),
    listingDateLte: z.iso.date().optional(),
    sort: z.enum(["listing_date", "-listing_date", "first_public_at", "-first_public_at"] as const satisfies ReadonlyArray<V2IposSort>).optional(),
    stage: z.array(z.enum(V2_IPO_STAGES)).optional(),
});

/** Offerings, one row each (registration track + listing-calendar row); `company` optional (pre-listing offerings have none). */
export const getV2Ipos = createServerFn({ method: "POST" })
    .inputValidator(v2IposSchema)
    .handler(async ({ data }): Promise<V2IposResponse> => {
        const { apiKey, company, cursor, isSpac, limit, listingDateGte, listingDateLte, sort, stage } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/ipos", {
            params: {
                query: v2Query({
                    company,
                    cursor,
                    "is_spac": isSpac,
                    limit,
                    "listing_date.gte": listingDateGte,
                    "listing_date.lte": listingDateLte,
                    sort,
                    "stage": v2Expand(stage),
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2OfferingsSchema = z.object({
    apiKey: apiKeySchema,
    company: z.string().trim().min(1).optional(),
    cursor: cursorSchema,
    /** As filed: `06b`, `06c`, `04`, `3C.7`, … */
    exemption: z.string().regex(/^[A-Za-z0-9.()]{1,12}$/).optional(),
    filedGte: z.iso.date().optional(),
    filedLte: z.iso.date().optional(),
    /** Industry group as filed (case-insensitive exact match). */
    industry: z.string().trim().min(2).max(80).optional(),
    isAmendment: z.boolean().optional(),
    limit: pageLimitSchema,
    totalSoldGte: z.number().min(0).optional(),
});

/**
 * Form D private offerings, newest latest filing first (`-filed_latest`, the one order); `company` = ONE issuer CIK (any
 * Form D issuer) or a listed ticker, omitted = every offering; the filters narrow by latest filing day, exemption,
 * industry group, amount sold and amendment.
 */
export const getV2Offerings = createServerFn({ method: "POST" })
    .inputValidator(v2OfferingsSchema)
    .handler(async ({ data }): Promise<V2OfferingsResponse> => {
        const { apiKey, company, cursor, exemption, filedGte, filedLte, industry, isAmendment, limit, totalSoldGte } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/offerings", {
            params: {
                query: v2Query({
                    company,
                    cursor,
                    exemption,
                    "filed_at.gte": filedGte,
                    "filed_at.lte": filedLte,
                    industry,
                    "is_amendment": isAmendment,
                    limit,
                    "total_sold.gte": totalSoldGte,
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

// Financials + Metrics groups (`/v1/financials/*`, `/v1/metrics/*`, `/v1/segments*`, `/v1/facts/*`, backend
// tasks/data-api-v2 task 5). One row per fiscal period (segments: per segment fact), newest `period_end` first, by
// cursor. A first page whose `meta.coverage.state` is `pending` (`data: []`) = the statements are being prepared.

const periodTypeSchema = z.enum(["annual", "quarterly", "ytd", "ttm"]);

const fiscalYearSchema = z.number().int().min(1900).max(2200).optional();

const v2PeriodListSchema = z.object({
    apiKey: apiKeySchema,
    asOf: asOfDay.optional(),
    company: z.string().trim().min(1),
    cursor: cursorSchema,
    filing: filingAccession.optional(),
    fiscalYearGt: fiscalYearSchema,
    fiscalYearGte: fiscalYearSchema,
    fiscalYearLt: fiscalYearSchema,
    fiscalYearLte: fiscalYearSchema,
    limit: pageLimitSchema,
    period: periodTypeSchema,
    sort: z.enum(["period_end", "-period_end"]).optional(),
});

type V2PeriodListInput = z.infer<typeof v2PeriodListSchema>;

/** The shared query of every period list: company, period type, the fiscal-year window, sort, limit, cursor. */
const periodListQuery = (data: V2PeriodListInput) => ({
    "as_of": data.asOf,
    "company": data.company,
    "cursor": data.cursor,
    "filing": data.filing,
    "fiscal_year.gt": data.fiscalYearGt,
    "fiscal_year.gte": data.fiscalYearGte,
    "fiscal_year.lt": data.fiscalYearLt,
    "fiscal_year.lte": data.fiscalYearLte,
    "limit": data.limit,
    "period": data.period,
    "sort": data.sort,
});

const v2StandardizedSchema = v2PeriodListSchema.extend({
    fiscalQuarter: z.number().int().min(1).max(4).optional(),
    fiscalYear: fiscalYearSchema,
    reportedOnly: z.boolean().optional(),
    /** Any of; omitted = all three. */
    statement: z.array(z.enum(V2_STATEMENTS)).optional(),
});

type V2StandardizedInput = z.infer<typeof v2StandardizedSchema>;

const v2AsReportedSchema = v2StandardizedSchema.extend({
    displaySign: z.enum(["as_filed", "cash_flow_direction"]).optional(),
});

type V2AsReportedInput = z.infer<typeof v2AsReportedSchema>;

const standardizedQuery = (data: V2StandardizedInput) => v2Query({
    ...periodListQuery(data),
    fiscal_quarter: data.fiscalQuarter,
    fiscal_year: data.fiscalYear,
    reported_only: data.reportedOnly,
    statement: v2Expand(data.statement),
});

const asReportedQuery = (data: V2AsReportedInput) => v2Query({
    ...standardizedQuery(data),
    display_sign: data.displaySign,
});

/** Inventory accepts no selected filing, As-of or value/table filters. */
export const financialFilingsInputSchema = z.object({
    apiKey: apiKeySchema,
    basis: z.enum(["standardized", "as_reported"]),
    company: z.string().trim().min(1).max(800),
    cursor: cursorSchema,
    limit: pageLimitSchema,
    period: periodTypeSchema,
    statement: z.array(z.enum(V2_STATEMENTS)).optional(),
}).strict();

export const getFinancialFilings = createServerFn({ method: "POST" })
    .inputValidator(financialFilingsInputSchema)
    .handler(async ({ data }): Promise<FinancialFilingsResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/financials/filings", {
            params: { query: {
                basis: data.basis,
                company: data.company,
                cursor: data.cursor,
                limit: data.limit,
                period: data.period,
                statement: v2Expand(data.statement),
            } },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Standardized statements, summary: `facts` = `{metric_id: value}`. */
export const getV2Standardized = createServerFn({ method: "POST" })
    .inputValidator(v2StandardizedSchema.refine(exclusivePointInTime, pointInTimeValidation))
    .handler(async ({ data }): Promise<V2StandardizedResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/financials/standardized", {
            params: { query: standardizedQuery(data) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Standardized statements with lineage: `facts` = `{metric_id: {value, unit, fact_id, formula, …}}`. */
export const getV2StandardizedDetailed = createServerFn({ method: "POST" })
    .inputValidator(v2StandardizedSchema.refine(exclusivePointInTime, pointInTimeValidation))
    .handler(async ({ data }): Promise<V2StandardizedDetailedResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/financials/standardized/detailed", {
            params: { query: standardizedQuery(data) },
        });

        if (error) throwApiError(error, response);

        return res as V2StandardizedDetailedResponse;
    });

/** Standardized statements as a presentation tree: `facts` = `[{metric_id, value, children?}]`. */
export const getV2StandardizedPresentation = createServerFn({ method: "POST" })
    .inputValidator(v2StandardizedSchema.refine(exclusivePointInTime, pointInTimeValidation))
    .handler(async ({ data }): Promise<V2StandardizedPresentationResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/financials/standardized/presentation", {
            params: { query: standardizedQuery(data) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** As-reported statements, summary: `facts` = `{concept: {value, derived}}`. */
export const getV2AsReported = createServerFn({ method: "POST" })
    .inputValidator(v2AsReportedSchema.refine(exclusivePointInTime, pointInTimeValidation))
    .handler(async ({ data }): Promise<V2AsReportedResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/financials/as-reported", {
            params: { query: asReportedQuery(data) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** As-reported statements with labels and lineage. */
export const getV2AsReportedDetailed = createServerFn({ method: "POST" })
    .inputValidator(v2AsReportedSchema.refine(exclusivePointInTime, pointInTimeValidation))
    .handler(async ({ data }): Promise<V2AsReportedDetailedResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/financials/as-reported/detailed", {
            params: { query: asReportedQuery(data) },
        });

        if (error) throwApiError(error, response);

        return res as V2AsReportedDetailedResponse;
    });

/** As-reported statements as the filer's presentation tree: `[{concept, label, value?, depth, is_total?, children?}]`. */
export const getV2AsReportedPresentation = createServerFn({ method: "POST" })
    .inputValidator(v2AsReportedSchema.refine(exclusivePointInTime, pointInTimeValidation))
    .handler(async ({ data }): Promise<V2AsReportedPresentationResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/financials/as-reported/presentation", {
            params: { query: asReportedQuery(data) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Ratios per period, `{category: {metric_id: value}}` (`category` any of; v1's `solvency` = `leverage`). */
export const getV2Ratios = createServerFn({ method: "POST" })
    .inputValidator(v2PeriodListSchema.extend({ category: z.array(z.enum(V2_RATIO_CATEGORIES)).optional() }).refine(exclusivePointInTime, pointInTimeValidation))
    .handler(async ({ data }): Promise<V2RatiosResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/metrics/ratios", {
            params: { query: v2Query({ ...periodListQuery(data), category: v2Expand(data.category) }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Growth per period and basis (`basis` yoy | qoq, v1 `growth_type`; omitted = both, one row each). */
export const getV2Growth = createServerFn({ method: "POST" })
    .inputValidator(v2PeriodListSchema.extend({ basis: z.enum(["yoy", "qoq"]).optional() }).refine(exclusivePointInTime, pointInTimeValidation))
    .handler(async ({ data }): Promise<V2GrowthResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/metrics/growth", {
            params: { query: v2Query({ ...periodListQuery(data), basis: data.basis }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** CAGR per period and horizon (`horizon` 3 | 5 | 10 years, v1 `period_years`; omitted = every horizon). */
export const getV2Cagr = createServerFn({ method: "POST" })
    .inputValidator(v2PeriodListSchema.extend({
        expand: z.literal("calculations").optional().refine(value => value === undefined || cagrCalculationsSupported(), "CAGR explanations are not supported by the installed API contract"),
        horizon: z.union([z.literal(3), z.literal(5), z.literal(10)]).optional(),
    }).refine(exclusivePointInTime, pointInTimeValidation))
    .handler(async ({ data }): Promise<V2CagrResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/metrics/cagr", {
            params: { query: v2Query({ ...periodListQuery(data), expand: data.expand, horizon: data.horizon }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2SegmentsSchema = v2PeriodListSchema.extend({
    /** XBRL axes (any of). */
    axis: z.array(z.string().trim().min(1)).optional(),
    /** One quarter (1-4) of ONE fiscal year, `period` quarterly / ytd / ttm (Data API 19.1.0; `segmentsQuarterRule`). */
    fiscalQuarter: z.number().int().min(1).max(4).optional(),
    followLinks: z.boolean().optional(),
    /** Metric ids (any of). */
    metric: z.array(z.string().trim().min(1)).optional(),
    segmentIds: z.array(z.string().trim().min(1)).optional(),
});

/**
 * The Data API's `fiscal_quarter` rule of `/v1/segments*` (its `singleFiscalYear`), checked before the request (the API
 * answers 400 otherwise): the window names one fiscal year (the tightest lower bound, max of `gte` and `gt + 1`, equals
 * the tightest upper bound, min of `lte` and `lt - 1`) and the period is not annual.
 */
export function segmentsQuarterRule(data: Pick<V2SegmentsInput, "fiscalQuarter" | "fiscalYearGt" | "fiscalYearGte" | "fiscalYearLt" | "fiscalYearLte" | "period">): boolean {
    if (data.fiscalQuarter === undefined) return true;

    const lower = [data.fiscalYearGte, data.fiscalYearGt === undefined ? undefined : data.fiscalYearGt + 1].filter(bound => bound !== undefined);

    const upper = [data.fiscalYearLte, data.fiscalYearLt === undefined ? undefined : data.fiscalYearLt - 1].filter(bound => bound !== undefined);

    return data.period !== "annual" && lower.length > 0 && upper.length > 0 && Math.max(...lower) === Math.min(...upper);
}

const segmentsQuarterValidation = { message: "A fiscal quarter needs one fiscal year and a quarterly, YTD or TTM period.", path: ["fiscalQuarter"] };

const v2SegmentsInputSchema = v2SegmentsSchema.refine(exclusivePointInTime, pointInTimeValidation).refine(segmentsQuarterRule, segmentsQuarterValidation);

type V2SegmentsInput = z.infer<typeof v2SegmentsSchema>;

const segmentsQuery = (data: V2SegmentsInput) => v2Query({
    ...periodListQuery(data),
    axis: v2Expand(data.axis),
    fiscal_quarter: data.fiscalQuarter,
    follow_links: data.followLinks,
    metric: v2Expand(data.metric),
    segment_id: v2Expand(data.segmentIds),
});

/** Segment facts, one row each (`metric_id`, `segment_id`, `value`, `dimensions[]`). */
export const getV2Segments = createServerFn({ method: "POST" })
    .inputValidator(v2SegmentsInputSchema)
    .handler(async ({ data }): Promise<V2SegmentsResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/segments", {
            params: { query: segmentsQuery(data) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Segment facts with lineage: adds `metric` (the XBRL concept), `accession`, `html_tag_id`, `html_label`, `unit`. */
export const getV2SegmentsDetailed = createServerFn({ method: "POST" })
    .inputValidator(v2SegmentsInputSchema)
    .handler(async ({ data }): Promise<V2SegmentsDetailedResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/segments/detailed", {
            params: { query: segmentsQuery(data) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2FactInputSchema = z.object({
    apiKey: apiKeySchema,
    asOf: asOfDay.optional(),
    factId: z.string().trim().min(1).max(200),
    filing: filingAccession.optional(),
    maxDepth: z.number().int().min(1).max(6).optional(),
    maxMembers: z.number().int().min(1).max(200).optional(),
}).strict().refine(exclusivePointInTime, pointInTimeValidation);

/** Why a standardized fact has its value (`fact_id` of a detailed standardized fact), bound to the selected cutoff. */
export const getV2Fact = createServerFn({ method: "POST" })
    .inputValidator(v2FactInputSchema)
    .handler(async ({ data }): Promise<V2FactResponse> => {
        const query = v2Query({
            as_of: data.asOf,
            filing: data.filing,
            max_depth: data.maxDepth,
            max_members: data.maxMembers,
        });

        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/facts/{fact_id}", {
            params: {
                path: { fact_id: data.factId },
                ...(Object.keys(query).length > 0 ? { query } : {}),
            },
        });

        if (error) throwApiError(error, response);

        return res as V2FactResponse;
    });

/**
 * Every filing that stated a value for one as-reported concept and period, oldest first (`GET /v1/financials/vintages`):
 * the original filing and each later one that repeated or restated it; `is_current` = the value the statements serve.
 */
export const getFinancialVintages = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        company: z.string().trim().min(1),
        /** The filed concept, local name (`Revenues`) or with its prefix (`us-gaap:Revenues`). */
        concept: z.string().trim().regex(/^(?:[A-Z][\w.-]{0,60}:)?[A-Z_][\w.-]{0,200}$/i),
        cursor: cursorSchema,
        limit: pageLimitSchema,
        member: z.string().trim().min(1).optional(),
        periodEnd: z.iso.date(),
        /** Omitted = every duration ending on `periodEnd`, and instants. */
        periodStart: z.iso.date().optional(),
    }))
    .handler(async ({ data }): Promise<V2FinancialVintagesResponse> => {
        const read = (periodStart: string | undefined) => createApiClient(data.apiKey).GET("/v1/financials/vintages", {
            params: {
                query: v2Query({
                    company: data.company,
                    concept: data.concept,
                    cursor: data.cursor,
                    limit: data.limit,
                    member: data.member,
                    period_end: data.periodEnd,
                    period_start: periodStart,
                }),
            },
        });

        const { data: res, error, response } = await readWithInstantFallback(read, data.periodStart, data.cursor);

        if (error) throwApiError(error, response);

        return res;
    });

/** The contract's page cap of `/v1/financials/debt-schedules` (`limit` 1–50). */
const DEBT_SCHEDULES_MAX_LIMIT = 50;

/**
 * The printed debt maturity schedules of ONE company's 10-K / 10-Q filings, newest report first
 * (`GET /v1/financials/debt-schedules`): without `accession` the window of published outcomes (the API's default: the
 * 3,660 days ending today), with it one filing — an unread table answers an empty page naming `meta.coverage.reason`.
 */
export const getV2DebtSchedules = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        accession: filingAccession.optional(),
        apiKey: apiKeySchema,
        company: z.string().trim().min(1),
        cursor: cursorSchema,
        limit: z.number().int().min(1).max(DEBT_SCHEDULES_MAX_LIMIT).optional(),
        period: z.enum(["annual", "quarterly"] as const satisfies ReadonlyArray<V2DebtSchedulePeriod>).optional(),
    }))
    .handler(async ({ data }): Promise<V2DebtSchedulesResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/financials/debt-schedules", {
            params: { query: v2Query({ accession: data.accession, company: data.company, cursor: data.cursor, limit: data.limit, period: data.period }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

// Account and IPO detail (backend tasks/data-api-dashboard O5). `/v1/me` (0 credits) is the key validator.

/** Who the caller is: plan, rate limits, credits, allowed families (0 credits; 401 = no or an invalid key). */
export const getMe = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema }))
    .handler(async ({ data }): Promise<V2Me> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/me");

        if (error) throwApiError(error, response);

        return res;
    });

/** The caller's usage over the last `days` UTC days (1–90; the API answers a 7 / 30 / 90 window; 0 credits). */
export const getMyUsage = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, days: z.number().int().min(1).max(90).optional() }))
    .handler(async ({ data }): Promise<V2Usage> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/me/usage", {
            params: { query: v2Query({ days: data.days }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** One offering by its id (the IPO calendar's row detail). */
export const getIpo = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, ipoId: z.string().trim().min(1).max(200) }))
    .handler(async ({ data }): Promise<V2IpoDetail> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/ipos/{ipo_id}", {
            params: { path: { ipo_id: data.ipoId } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const v2IpoFinancialsInputSchema = z.object({
    apiKey: apiKeySchema,
    asOf: asOfDay.optional(),
    basis: z.enum(["as_reported", "standardized"]).optional(),
    filing: filingAccession.optional(),
    ipoId: z.string().regex(/^[rl]-[A-Za-z0-9.-]{1,80}$/u),
    reportedOnly: z.boolean().optional(),
    statement: z.enum(["income", "balance", "cash_flow"]).optional(),
    withFormula: z.boolean().optional(),
}).strict().refine(exclusivePointInTime, pointInTimeValidation);

/** Offering-scoped registration statements (as-reported or standardized), looked up by offering ID rather than symbol. */
export const getIpoFinancials = createServerFn({ method: "POST" })
    .inputValidator(v2IpoFinancialsInputSchema)
    .handler(async ({ data }): Promise<V2IpoFinancials> => {
        const query = v2Query({
            as_of: data.asOf,
            basis: data.basis,
            filing: data.filing,
            reported_only: data.reportedOnly,
            statement: data.statement,
            with_formula: data.withFormula,
        });

        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/ipos/{ipo_id}/financials", {
            params: {
                path: { ipo_id: data.ipoId },
                ...(Object.keys(query).length > 0 ? { query } : {}),
            },
        });

        if (error) throwApiError(error, response);

        return res as V2IpoFinancials;
    });

// People (backend tasks/data-api-dashboard O7 group 1): `/v1/people` (search), `/v1/people/{person_id}`, and the calls
// of one person (`/v1/participants?person=`). 1 credit a request each.

const personIdSchema = z.uuid();

/** People who appear on calls (`GET /v1/people`): by name (`q`), company, event, role; sorted; by cursor. */
export const getV2People = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        company: z.string().trim().min(1).max(800).optional(),
        cursor: cursorSchema,
        event: eventIdSchema.optional(),
        limit: pageLimitSchema,
        q: z.string().trim().min(1).max(200).optional(),
        role: z.enum(["executive", "analyst", "operator", "other"] as const satisfies ReadonlyArray<V2PersonRole>).optional(),
        sort: z.enum(["name", "-name", "last_seen", "-last_seen"] as const satisfies ReadonlyArray<V2PeopleSort>).optional(),
    }))
    .handler(async ({ data }): Promise<V2PeopleResponse> => {
        const { apiKey, company, cursor, event, limit, q, role, sort } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/people", {
            params: { query: v2Query({ company, cursor, event, limit, q, role, sort }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** One person (`GET /v1/people/{person_id}`). */
export const getV2Person = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, personId: personIdSchema }))
    .handler(async ({ data }): Promise<V2Person> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/people/{person_id}", {
            params: { path: { person_id: data.personId } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Every call one person spoke on (`GET /v1/participants?person=`), one participation per call, by cursor. */
export const getV2PersonParticipations = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, cursor: cursorSchema, limit: pageLimitSchema, person: personIdSchema }))
    .handler(async ({ data }): Promise<V2ParticipantsResponse> => {
        const { apiKey, cursor, limit, person } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/participants", {
            params: { query: v2Query({ cursor, limit, person }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

// Fact places (backend tasks/data-api-dashboard O7 group 4, "Explain this number").

const FACT_PLACE_STATUSES = ["placed", "hidden", "not_in_document", "derived", "unmatched"] as const satisfies ReadonlyArray<V2FactPlaceStatus>;

const v2FactPlacesInputSchema = z.object({
    apiKey: apiKeySchema,
    asOf: asOfDay.optional(),
    cursor: cursorSchema,
    documentVersion: z.string().trim().min(1).max(200).optional(),
    fact: z.string().trim().min(1).max(200).optional(),
    filing: filingAccession.optional(),
    limit: pageLimitSchema,
    maxDepth: z.number().int().min(1).max(6).optional(),
    maxMembers: z.number().int().min(1).max(200).optional(),
    status: z.array(z.enum(FACT_PLACE_STATUSES)).optional(),
})
    .strict()
    .refine(data => Boolean(data.fact) !== Boolean(data.documentVersion), "Exactly one of fact / documentVersion")
    .refine(exclusivePointInTime, pointInTimeValidation)
    .refine(data => !data.documentVersion || (!data.asOf && !data.filing && data.maxDepth === undefined && data.maxMembers === undefined), {
        message: "Fact selectors apply only to fact place lookups.",
        path: ["documentVersion"],
    });

/** Where facts sit in a document version: by `fact` (with optional historical selectors) or `documentVersion`. */
export const getV2FactPlaces = createServerFn({ method: "POST" })
    .inputValidator(v2FactPlacesInputSchema)
    .handler(async ({ data }): Promise<V2FactPlacesResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/fact-places", {
            params: {
                query: v2Query({
                    as_of: data.asOf,
                    cursor: data.cursor,
                    document_version: data.documentVersion,
                    fact: data.fact,
                    filing: data.filing,
                    limit: data.limit,
                    max_depth: data.maxDepth,
                    max_members: data.maxMembers,
                    status: v2Expand(data.status),
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });
// News search and announcements by company (backend tasks/data-api-dashboard O7 group 2).

/**
 * `GET /v1/search/news`: headlines, ledes and summary passages; `company` (a ticker or a
 * comma list) is optional — without it the whole market is searched. The window = `published_at.gte` / `.lt`.
 */
export const getV2NewsSearch = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        company: z.string().trim().min(1).optional(),
        cursor: z.string().optional(),
        field: z.enum(["title", "lede", "summary", "any"]).optional(),
        limit: pageLimitSchema,
        mode: z.enum(["lexical", "literal"]).optional(),
        publishedAtGte: z.string().optional(),
        publishedAtLt: z.string().optional(),
        q: z.string().trim().min(1).max(500),
    }))
    .handler(async ({ data }): Promise<V2NewsSearchResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/search/news", {
            params: {
                query: v2Query({
                    "company": data.company,
                    "cursor": data.cursor,
                    "field": data.field,
                    "limit": data.limit,
                    "mode": data.mode,
                    "published_at.gte": data.publishedAtGte,
                    "published_at.lt": data.publishedAtLt,
                    "q": data.q,
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/**
 * `GET /v1/announcements?company=` (2 credits a page): a company's announcements with the topic, the
 * announced window (`announced_at.gte` / `.lt`) and the effective range (`effective_from.gte`, `effective_to.lte`).
 */
export const getV2AnnouncementsList = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        announcedAtGte: z.string().optional(),
        announcedAtLt: z.string().optional(),
        apiKey: apiKeySchema,
        company: z.string().trim().min(1),
        cursor: z.string().optional(),
        effectiveFromGte: z.iso.date().optional(),
        effectiveToLte: z.iso.date().optional(),
        limit: pageLimitSchema,
        sort: z.enum(["announced_at", "-announced_at"]).optional(),
        topic: z.array(z.string()).optional(),
    }))
    .handler(async ({ data }): Promise<V2AnnouncementsResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/announcements", {
            params: {
                query: v2Query({
                    "announced_at.gte": data.announcedAtGte,
                    "announced_at.lt": data.announcedAtLt,
                    "company": data.company,
                    "cursor": data.cursor,
                    "effective_from.gte": data.effectiveFromGte,
                    "effective_to.lte": data.effectiveToLte,
                    "limit": data.limit,
                    "sort": data.sort,
                    "topic": v2Expand(data.topic),
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

// Filings depth (backend tasks/data-api-dashboard O7 group 3): the filing detail page's tabs, a document version's
// sections and fact places, the SEC data sets. Each list pages by `cursor` with the same filters.

const filingFilterFields = {
    accession: accessionSchema,
    apiKey: apiKeySchema,
    axis: z.string().trim().min(1).max(300).optional(),
    cursor: cursorSchema,
    isCustom: z.boolean().optional(),
    limit: pageLimitSchema,
    member: z.string().trim().min(1).max(300).optional(),
    tag: z.string().trim().min(1).max(500).optional(),
};

/** A filing's numeric XBRL facts, with concept (`tag`), dimension (`axis`, `member`) and `is_custom` filters. */
export const getV2FilingFacts = createServerFn({ method: "POST" })
    .inputValidator(z.object(filingFilterFields))
    .handler(async ({ data }): Promise<V2FilingFactsResponse> => {
        const { accession, apiKey, axis, cursor, isCustom, limit, member, tag } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/filings/{accession}/facts", {
            params: { path: { accession }, query: v2Query({ axis, cursor, is_custom: isCustom, limit, member, tag }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** A filing's text facts (XBRL text blocks), with concept (`tag`), dimension (`axis`, `member`) and `is_custom` filters. */
export const getV2FilingNotes = createServerFn({ method: "POST" })
    .inputValidator(z.object(filingFilterFields))
    .handler(async ({ data }): Promise<V2FilingNotesResponse> => {
        const { accession, apiKey, axis, cursor, isCustom, limit, member, tag } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/filings/{accession}/notes", {
            params: { path: { accession }, query: v2Query({ axis, cursor, is_custom: isCustom, limit, member, tag }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

const xbrlDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).optional();

const xbrlConceptKindSchema = z.enum(["numeric", "text"] as const satisfies ReadonlyArray<V2XbrlConceptKind>);

const xbrlDimensionsFilterSchema = z.enum(["any", "none"] as const satisfies ReadonlyArray<V2XbrlDimensionsFilter>);

const xbrlDurationSchema = z.enum(["instant", "quarter", "half_year", "nine_months", "year", "other"] as const satisfies ReadonlyArray<V2XbrlDuration>);

const xbrlSelectSchema = z.enum(["latest", "first", "all"] as const satisfies ReadonlyArray<V2XbrlSelect>);

const xbrlNoteLevelSchema = z.enum(["note", "policy", "table", "detail", "cover", "statement"] as const satisfies ReadonlyArray<V2NoteLevel>);

const xbrlNoteIdSchema = z.string().trim().min(1).max(200);

/** Search raw XBRL concepts reported by one company (`GET /v1/xbrl/concepts`). */
export const getV2XbrlConcepts = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        axis: z.string().trim().min(1).max(300).optional(),
        company: symbolSchema,
        cursor: cursorSchema,
        isCustom: z.boolean().optional(),
        kind: xbrlConceptKindSchema.optional(),
        limit: pageLimitSchema,
        q: z.string().trim().min(1).max(200).optional(),
    }))
    .handler(async ({ data }): Promise<V2XbrlConceptsResponse> => {
        const { apiKey, axis, company, cursor, isCustom, kind, limit, q } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/xbrl/concepts", {
            params: { query: v2Query({ axis, company, cursor, is_custom: isCustom, kind, limit, q }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Raw XBRL fact history over time for one company (`GET /v1/xbrl/facts`). */
export const getV2XbrlFacts = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        asOf: xbrlDaySchema,
        axis: z.string().trim().min(1).max(300).optional(),
        company: symbolSchema,
        concept: z.string().trim().min(1).max(500).optional(),
        cursor: cursorSchema,
        dimensions: xbrlDimensionsFilterSchema.optional(),
        duration: xbrlDurationSchema.optional(),
        filing: accessionSchema.optional(),
        filingDateGte: xbrlDaySchema,
        limit: pageLimitSchema,
        member: z.string().trim().min(1).max(300).optional(),
        periodEndGte: xbrlDaySchema,
        periodEndLte: xbrlDaySchema,
        select: xbrlSelectSchema.optional(),
        unit: z.string().trim().min(1).max(64).optional(),
    }))
    .handler(async ({ data }): Promise<V2XbrlFactsResponse> => {
        const {
            apiKey,
            asOf,
            axis,
            company,
            concept,
            cursor,
            dimensions,
            duration,
            filing,
            filingDateGte,
            limit,
            member,
            periodEndGte,
            periodEndLte,
            select,
            unit,
        } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/xbrl/facts", {
            params: {
                query: v2Query({
                    "as_of": asOf,
                    axis,
                    company,
                    concept,
                    cursor,
                    dimensions,
                    duration,
                    filing,
                    "filing_date.gte": filingDateGte,
                    limit,
                    member,
                    "period_end.gte": periodEndGte,
                    "period_end.lte": periodEndLte,
                    select,
                    unit,
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** XBRL filing notes for one company, filterable by topic, level, concept, form and text (`GET /v1/notes`). */
export const getV2Notes = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        asOf: xbrlDaySchema,
        company: symbolSchema,
        concept: z.string().trim().min(1).max(300).optional(),
        cursor: cursorSchema,
        filing: accessionSchema.optional(),
        filingDateGte: xbrlDaySchema,
        form: z.string().trim().min(1).max(32).optional(),
        level: xbrlNoteLevelSchema.optional(),
        limit: pageLimitSchema,
        periodEndGte: xbrlDaySchema,
        periodEndLte: xbrlDaySchema,
        q: z.string().trim().min(1).max(200).optional(),
        topic: z.string().trim().min(1).max(100).optional(),
    }))
    .handler(async ({ data }): Promise<V2NotesResponse> => {
        const {
            apiKey,
            asOf,
            company,
            concept,
            cursor,
            filing,
            filingDateGte,
            form,
            level,
            limit,
            periodEndGte,
            periodEndLte,
            q,
            topic,
        } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/notes", {
            params: {
                query: v2Query({
                    "as_of": asOf,
                    company,
                    concept,
                    cursor,
                    filing,
                    "filing_date.gte": filingDateGte,
                    form,
                    level,
                    limit,
                    "period_end.gte": periodEndGte,
                    "period_end.lte": periodEndLte,
                    q,
                    topic,
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** One XBRL note with its Markdown text (`GET /v1/notes/{note_id}`). */
export const getV2Note = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        noteId: xbrlNoteIdSchema,
    }))
    .handler(async ({ data }): Promise<V2NoteDetailResponse> => {
        const { apiKey, noteId } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/notes/{note_id}", {
            params: { path: { note_id: noteId } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Paragraph and table-row comparison of one XBRL note against its prior counterpart (`GET /v1/notes/{note_id}/diff`). */
export const getV2NoteDiff = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        against: xbrlNoteIdSchema.optional(),
        apiKey: apiKeySchema,
        noteId: xbrlNoteIdSchema,
    }))
    .handler(async ({ data }): Promise<V2NoteDiffResponse> => {
        const { against, apiKey, noteId } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/notes/{note_id}/diff", {
            params: { path: { note_id: noteId }, query: v2Query({ against }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Catalog of canonical XBRL note topics and their caveats (`GET /v1/catalog/note-topics`). */
export const getV2NoteTopicCatalog = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        cursor: cursorSchema,
        limit: pageLimitSchema,
    }))
    .handler(async ({ data }): Promise<V2NoteTopicCatalogResponse> => {
        const { apiKey, cursor, limit } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/catalog/note-topics", {
            params: { query: v2Query({ cursor, limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The comment-letter graph around a filing (`max_depth` hops, `direction`); one answer, no cursor. */
export const getV2ReviewChain = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        accession: accessionSchema,
        apiKey: apiKeySchema,
        direction: z.enum(["both", "up", "down"] as const satisfies ReadonlyArray<V2ReviewDirection>).optional(),
        maxDepth: z.number().int().min(1).max(6).optional(),
    }))
    .handler(async ({ data }): Promise<V2ReviewChainResponse> => {
        const { accession, apiKey, direction, maxDepth } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/filings/{accession}/review-chain", {
            params: { path: { accession }, query: v2Query({ direction, max_depth: maxDepth }) },
        });

        if (error) throwApiError(error, response);

        // `nodes` / `edges` / `twins` / `completeness` are free JSON in the spec (see `SecJson` in types.ts).
        return res as V2ReviewChainResponse;
    });

/** The reported lines of one 13F-HR or NPORT-P filing as filed (`meta.family`), in the filing's line order. */
export const getV2FilingHoldings = createServerFn({ method: "POST" })
    .inputValidator(z.object({ accession: accessionSchema, apiKey: apiKeySchema, cursor: cursorSchema, limit: z.number().int().min(1).max(1000).optional() }))
    .handler(async ({ data }): Promise<V2FilingHoldingsResponse> => {
        const { accession, apiKey, cursor, limit } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/filings/{accession}/holdings", {
            params: { path: { accession }, query: v2Query({ cursor, limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The section outline of a document version (`generic` headings by default, `legacy` = the old section ids). */
export const getV2DocumentSections = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        cursor: cursorSchema,
        limit: pageLimitSchema,
        outline: z.enum(["legacy", "generic"] as const satisfies ReadonlyArray<V2SectionOutline>).optional(),
        versionId: versionIdSchema,
    }))
    .handler(async ({ data }): Promise<V2DocumentSectionsResponse> => {
        const { apiKey, cursor, limit, outline, versionId } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/document-versions/{version_id}/sections", {
            params: { path: { version_id: versionId }, query: v2Query({ cursor, limit, outline }) },
        });

        if (error) throwApiError(error, response);

        // `block_spans` is free JSON in the spec (see `SecJson` in types.ts).
        return res as V2DocumentSectionsResponse;
    });

/** The SEC data set releases the filings routes serve (newest release per data set). */
export const getV2Datasets = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, cursor: cursorSchema, limit: pageLimitSchema }))
    .handler(async ({ data }): Promise<V2DatasetsResponse> => {
        const { apiKey, cursor, limit } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/datasets", {
            params: { query: v2Query({ cursor, limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

// Reference (backend tasks/data-api-dashboard O7 group 7): the six catalogs (`/v1/catalog/*`, FREE, one credit a page,
// by cursor), the companies list (`/v1/companies`) and the API's status (`/status`, `/status/licensing`: no key needed,
// 0 credits; the key is sent like on every call).

const catalogPageSchema = z.object({ apiKey: apiKeySchema, cursor: cursorSchema, limit: pageLimitSchema });

const catalogStatementSchema = z.array(z.enum(V2_STATEMENTS)).optional();

/** The standardized metrics (`GET /v1/catalog/metrics`, `statement` comma list). */
export const getMetricCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema.extend({ statement: catalogStatementSchema }))
    .handler(async ({ data }): Promise<V2MetricCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/metrics", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit, statement: v2Expand(data.statement) }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The sections of each form (`GET /v1/catalog/sections`, `form` comma list). */
export const getSectionCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema.extend({ form: z.array(z.string().trim().min(1).max(20)).optional() }))
    .handler(async ({ data }): Promise<V2SectionCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/sections", {
            params: { query: v2Query({ cursor: data.cursor, form: v2Expand(data.form), limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The SEC forms the API serves (`GET /v1/catalog/forms`). */
export const getFormCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2FormCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/forms", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The event types (`GET /v1/catalog/event-types`). */
export const getEventTypeCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2EventTypeCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/event-types", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The exchanges of the served instruments with their counts (`GET /v1/catalog/exchanges`). */
export const getExchangeCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2ExchangeCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/exchanges", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The sectors of the operating companies with their industries (`GET /v1/catalog/sectors`). */
export const getSectorCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2SectorCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/sectors", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The KPIs of each sector catalog (`GET /v1/catalog/kpis`, `sector` comma list; Data API 12.1). */
export const getKpiCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema.extend({ sector: z.array(z.string().trim().regex(/^[a-z0-9_-]{1,60}$/)).optional() }))
    .handler(async ({ data }): Promise<V2KpiCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/kpis", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit, sector: v2Expand(data.sector) }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The investor-document kinds (`GET /v1/catalog/document-kinds`). */
export const getDocumentKindCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2DocumentKindCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/document-kinds", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getAlertTypeCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2AlertTypeCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/alert-types", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res as V2AlertTypeCatalogResponse;
    });

export const getNewsKindCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2NewsKindCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/news-kinds", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res as V2NewsKindCatalogResponse;
    });

export const getHaltReasonCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2HaltReasonCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/halt-reasons", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res as V2HaltReasonCatalogResponse;
    });

export const getDividendTypeCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2DividendTypeCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/dividend-types", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res as V2DividendTypeCatalogResponse;
    });

export const getFilingItemCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2FilingItemCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/form-8k-items", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res as V2FilingItemCatalogResponse;
    });

export const getInsiderTransactionCodeCatalog = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema)
    .handler(async ({ data }): Promise<V2InsiderTransactionCodeCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/form4-transaction-codes", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
        });

        if (error) throwApiError(error, response);

        return res as V2InsiderTransactionCodeCatalogResponse;
    });

const indicatorCatalogInputSchema = catalogPageSchema.extend({
    cursor: z.string().refine(isIndicatorCatalogCursor).optional(),
}).strict();

const indicatorParamDefault = z.json();

/** Read full catalog entries; `fields` projection would omit required picker metadata. */
export const getIndicatorCatalog = createServerFn({ method: "POST" })
    .inputValidator(indicatorCatalogInputSchema)
    .handler(async ({ data }): Promise<V2IndicatorCatalogResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/indicators", {
            params: { query: v2Query({ cursor: data.cursor, limit: data.limit }) },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        // OpenAPI leaves parameter defaults as unknown; only JSON crosses the Start boundary.
        return {
            ...res,
            data: res.data.map(row => ({
                ...row,
                params: row.params.map(param => ({ ...param, default: indicatorParamDefault.parse(param.default) })),
            })),
        };
    });

/** The standardized metrics' mapping rules (`GET /v1/catalog/mapping-rules`, `statement` / `metric_id` comma lists). */
export const getMappingRules = createServerFn({ method: "POST" })
    .inputValidator(catalogPageSchema.extend({
        metricId: z.array(z.string().trim().regex(/^[a-z0-9_]{1,120}$/)).optional(),
        statement: catalogStatementSchema,
    }))
    .handler(async ({ data }): Promise<V2MappingRulesResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/mapping-rules", {
            params: {
                query: v2Query({
                    cursor: data.cursor,
                    limit: data.limit,
                    metric_id: v2Expand(data.metricId),
                    statement: v2Expand(data.statement),
                }),
            },
        });

        if (error) throwApiError(error, response);

        // `rule` is free JSON in the spec (see `SecJson` in types.ts).
        return res as V2MappingRulesResponse;
    });

/** Operating companies with a US listing (`GET /v1/companies`: `q` name / ticker prefix, `exchange` / `sector` lists). */
export const getCompanies = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        cursor: cursorSchema,
        exchange: z.array(z.string().trim().regex(/^[A-Z]{4}$/)).optional(),
        limit: pageLimitSchema,
        q: z.string().trim().min(1).max(100).optional(),
        sector: z.array(z.string().trim().min(1).max(60)).optional(),
        sort: z.enum(["ticker", "-ticker", "name", "-name"] as const satisfies ReadonlyArray<V2CompaniesSort>).optional(),
    }))
    .handler(async ({ data }): Promise<V2CompaniesResponse> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/companies", {
            params: {
                query: v2Query({
                    cursor: data.cursor,
                    exchange: v2Expand(data.exchange),
                    limit: data.limit,
                    q: data.q,
                    sector: v2Expand(data.sector),
                    sort: data.sort,
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Whether each product works (`GET /status`): status and uptime per family and per docs group, the universe. */
export const getApiStatus = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema }))
    .handler(async ({ data }): Promise<V2ApiStatus> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/status");

        if (error) throwApiError(error, response);

        return res;
    });

/** The licensing policy (`GET /status/licensing`): rights per tier and the right and tier of every route. */
export const getApiLicensing = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema }))
    .handler(async ({ data }): Promise<V2Licensing> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/status/licensing");

        if (error) throwApiError(error, response);

        return res;
    });

// Ownership and offerings (backend tasks/data-api-dashboard O7 group 6): one insider transaction, one Form D offering, a
// 13F manager's position changes. 1 credit a request each.

/** One insider transaction line (`GET /v1/insider-trades/{id}`): 10b5-1 flag, ownership nature, derivative fields, footnotes. */
export const getInsiderTrade = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, id: z.string().trim().min(1).max(200) }))
    .handler(async ({ data }): Promise<V2InsiderTradeDetail> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/insider-trades/{id}", {
            params: { path: { id: data.id } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** One Form D offering (`GET /v1/offerings/{offering_id}`): amounts, commissions, investors, related persons, filings. */
export const getOffering = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, offeringId: z.string().regex(OFFERING_ID_PATTERN) }))
    .handler(async ({ data }): Promise<V2OfferingDetail> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/offerings/{offering_id}", {
            params: { path: { offering_id: data.offeringId } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

// Ownership forms (Data API 11.5, tag Ownership; `/ownership-filings`): Schedule 13D / 13G filings and Form 144 notices,
// newest filed first (`-filed_at`, the one order), 1 credit a page. A company list and / or a person list (both = that
// person's filings on those companies); neither = every company's filings of a filed window of at most 7 days (19.0;
// default the last 7 days, the API refuses a longer one).

const v2BeneficialOwnershipSchema = z.object({
    apiKey: apiKeySchema,
    company: companyListSchema,
    /** false = the whole amendment chain (linked by `supersedes_accession`); omitted = the API's default, latest only. */
    current: z.boolean().optional(),
    cursor: cursorSchema,
    filedAtGte: z.iso.date().optional(),
    filedAtLte: z.iso.date().optional(),
    /** Reporting-person CIKs (`filer=`). */
    filer: ownerSchema,
    limit: pageLimitSchema,
    type: z.enum(["activist", "passive"] as const satisfies ReadonlyArray<V2BeneficialOwnershipType>).optional(),
});

/** Schedule 13D (activist) / 13G (passive) filings of holders above 5 % of a class (`GET /v1/beneficial-ownership`). */
export const getV2BeneficialOwnership = createServerFn({ method: "POST" })
    .inputValidator(v2BeneficialOwnershipSchema)
    .handler(async ({ data }): Promise<V2BeneficialOwnershipResponse> => {
        const { apiKey, company, current, cursor, filedAtGte, filedAtLte, filer, limit, type } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/beneficial-ownership", {
            params: { query: v2Query({ company, current, cursor, "filed_at.gte": filedAtGte, "filed_at.lte": filedAtLte, filer, limit, type }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** Form 144 notices of a PROPOSED sale of restricted or control securities (`GET /v1/insider-sale-notices`). */
export const getV2InsiderSaleNotices = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        company: companyListSchema,
        cursor: cursorSchema,
        filedAtGte: z.iso.date().optional(),
        filedAtLte: z.iso.date().optional(),
        limit: pageLimitSchema,
        /** Seller CIKs (`owner=`). */
        owner: ownerSchema,
    }))
    .handler(async ({ data }): Promise<V2InsiderSaleNoticesResponse> => {
        const { apiKey, company, cursor, filedAtGte, filedAtLte, limit, owner } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/insider-sale-notices", {
            params: { query: v2Query({ company, cursor, "filed_at.gte": filedAtGte, "filed_at.lte": filedAtLte, limit, owner }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** A 13F manager's position changes vs the prior quarter (`GET /v1/filers/{cik}/holding-changes`; `unchanged` only when `type` asks). */
export const getFilerHoldingChanges = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        cik: cikSchema,
        comparison: z.literal("previous_available" satisfies V2HolderComparison).optional(),
        cursor: cursorSchema,
        limit: holdersLimitSchema,
        periodEnd: z.iso.date().optional(),
        ...quarterRangeFields,
        priorPeriodEnd: z.iso.date().optional(),
        type: z.array(holderChangeTypeSchema).optional(),
    }).refine(data => !hasQuarterRange(data) || (!data.periodEnd && !data.priorPeriodEnd), "a quarter range takes no periodEnd / priorPeriodEnd")
        .refine(data => !data.comparison || (!data.priorPeriodEnd), "previous_available takes no explicit prior"))
    .handler(async ({ data }): Promise<V2FilerHoldingChangesResponse> => {
        const { apiKey, cik, comparison, cursor, limit, periodEnd, periodEndGte, periodEndLte, priorPeriodEnd, type } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/filers/{cik}/holding-changes", {
            params: {
                path: { cik },
                query: v2Query({
                    comparison,
                    cursor,
                    limit,
                    "period_end": periodEnd,
                    "period_end.gte": periodEndGte,
                    "period_end.lte": periodEndLte,
                    "prior_period_end": priorPeriodEnd,
                    "type": v2Expand(type),
                }),
            },
        });

        if (error) throwApiError(error, response);

        return res;
    });

// Call and filing discovery (Data API 21.2.0 candidate, backend tasks/2-call-filing-discovery task 11):
// keyed, strictly validated, cancelable RPCs for grouped transcript search, grouped filing search, and evidence.

/** Grouped earnings-call transcript search (`GET /v1/search/transcripts/grouped`, 2 base credits). */
export const getV2TranscriptGroups = createServerFn({ method: "POST" })
    .inputValidator(discoveryTranscriptGroupsSchema)
    .handler(async ({ data }): Promise<V2TranscriptGroupSearchResponse> => {
        assertDiscoveryOperationAvailable("searchTranscriptGroups");

        const {
            apiKey,
            company,
            conferenceDateGt,
            conferenceDateGte,
            conferenceDateLt,
            conferenceDateLte,
            cursor,
            event,
            fields,
            fiscalQuarter,
            fiscalYear,
            hitsPerGroup,
            limit,
            mode,
            q,
            section,
            source,
            speaker,
        } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/search/transcripts/grouped", {
            params: {
                query: v2Query({
                    company,
                    "conference_date.gt": conferenceDateGt,
                    "conference_date.gte": conferenceDateGte,
                    "conference_date.lt": conferenceDateLt,
                    "conference_date.lte": conferenceDateLte,
                    cursor,
                    event,
                    fields,
                    "fiscal_quarter": fiscalQuarter,
                    "fiscal_year": fiscalYear,
                    "hits_per_group": hitsPerGroup,
                    limit,
                    mode,
                    q,
                    "section": v2Expand(section),
                    "source": v2Expand(source),
                    speaker,
                }),
            },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return res as V2TranscriptGroupSearchResponse;
    });

/** Grouped SEC filing search (`GET /v1/search/filings/grouped`, 2 base credits). */
export const getV2FilingGroups = createServerFn({ method: "POST" })
    .inputValidator(discoveryFilingGroupsSchema)
    .handler(async ({ data }): Promise<V2FilingGroupSearchResponse> => {
        assertDiscoveryOperationAvailable("searchFilingGroups");

        const {
            accession,
            apiKey,
            caseSensitive,
            cursor,
            exhibitType,
            filedFrom,
            filedGt,
            filedLt,
            filedTo,
            filename,
            form,
            item,
            limit,
            mode,
            q,
            symbol,
            versionId,
        } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/search/filings/grouped", {
            params: {
                query: v2Query({
                    accession,
                    "case_sensitive": mode === "literal" ? caseSensitive : undefined,
                    cursor,
                    "exhibit_type": exhibitType,
                    "filed_at.gt": filedGt,
                    "filed_at.gte": filedFrom,
                    "filed_at.lt": filedLt,
                    "filed_at.lte": filedTo,
                    filename,
                    form,
                    item,
                    limit,
                    mode,
                    q,
                    symbol,
                    "version_id": versionId,
                }),
            },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return res as V2FilingGroupSearchResponse;
    });

/** Cross-source discovery evidence (`GET /v1/discovery/evidence`, 1 base credit + requested parts). */
export const getV2DiscoveryEvidence = createServerFn({ method: "POST" })
    .inputValidator(discoveryEvidenceSchema)
    .handler(async ({ data }): Promise<V2DiscoveryEvidenceResponse> => {
        assertDiscoveryOperationAvailable("getDiscoveryEvidence");

        const {
            accession,
            apiKey,
            blockId,
            chunkIndex,
            eventId,
            filename,
            fingerprint,
            include,
            maxCredits,
            q,
            relatedLinkKind,
            sectionKey,
            sourceType,
            spanEnd,
            spanStart,
            transcriptVersion,
            versionId,
        } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/discovery/evidence", {
            params: {
                query: v2Query({
                    accession,
                    block_id: blockId,
                    chunk_index: chunkIndex,
                    event_id: eventId,
                    filename,
                    fingerprint,
                    include: v2Expand(include),
                    max_credits: maxCredits,
                    q,
                    related_link_kind: relatedLinkKind,
                    section_key: sectionKey,
                    source_type: sourceType,
                    span_end: spanEnd,
                    span_start: spanStart,
                    transcript_version: transcriptVersion,
                    version_id: versionId,
                }),
            },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return res as V2DiscoveryEvidenceResponse;
    });
