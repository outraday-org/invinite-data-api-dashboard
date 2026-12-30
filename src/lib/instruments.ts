import type { V2ActiveFilter, V2Dataset, V2Event, V2FundStructure, V2Instrument, V2InstrumentType } from "@/lib/api/types";

/**
 * The dashboard's view of an instrument (Data API 7.0): its type badge and which sections of `/$ticker` exist for it.
 * The API's `datasets` is the ONLY source of that answer; no per-type list lives here, only the section → dataset map.
 */

/** The longest symbol the dashboard sends (`symbolSchema` of the server functions). */
export const SYMBOL_MAX_LENGTH = 15;

/** Strict permanent instrument ID grammar: 32 lowercase hex chars, UUIDv7 version nibble 7, RFC 4122 variant 8/9/a/b. */
export const INSTRUMENT_ID_PATTERN = /^[0-9a-f]{12}7[0-9a-f]{3}[89ab][0-9a-f]{15}$/;

/** Maximum raw IDs accepted by multi-instrument query operations (`listDividends`, `listSplits`). */
export const MAX_INSTRUMENT_IDS = 50;

/**
 * Strict raw permanent instrument ID check: exact length 32, lowercase hex UUIDv7 only.
 * Never trims, lowercases, or accepts hyphens or trailing newlines.
 */
export function isInstrumentId(value: string): boolean {
    return value.length === 32 && INSTRUMENT_ID_PATTERN.test(value);
}

/**
 * Parses and validates 1–50 raw permanent instrument IDs (either a raw CSV string or an array of raw strings).
 * Returns the exact comma-separated wire string (no trimming, no case-folding, no empty items) or `null` when invalid.
 */
export function parseInstrumentIdList(input: ReadonlyArray<string> | string): null | string {
    const items = typeof input === "string" ? input.split(",") : input;

    if (items.length === 0 || items.length > MAX_INSTRUMENT_IDS) return null;

    for (const item of items) {
        if (!isInstrumentId(item)) return null;
    }

    return items.join(",");
}

/**
 * Whether a `$ticker` URL segment can be a symbol at all: a longer one (`/this-route-does-not-exist`) is answered
 * "not known" without a request, never a validation error (UI walk F008).
 */
export function isSymbolParam(symbol: string) {
    const trimmed = symbol.trim();

    return trimmed.length > 0 && trimmed.length <= SYMBOL_MAX_LENGTH;
}

export const INSTRUMENT_TYPE_LABELS: Record<V2InstrumentType, string> = {
    closed_end_fund: "Closed-end fund",
    etf: "ETF",
    etn: "ETN",
    stock: "Stock",
};

export const FUND_STRUCTURE_LABELS: Record<V2FundStructure, string> = {
    exchange_traded_trust: "Exchange-traded trust",
    registered_fund: "Registered fund",
};

/** The article-led noun of a type for sentences ("an ETF", "a closed-end fund"). */
const TYPE_NOUNS: Record<V2InstrumentType, string> = {
    closed_end_fund: "a closed-end fund",
    etf: "an ETF",
    etn: "an ETN",
    stock: "a stock",
};

/** The badges of a search hit / header: the type, plus "Trust" for an exchange-traded trust and "Delisted". */
export function instrumentBadges(instrument: Pick<V2Instrument, "is_active" | "structure" | "type">): Array<string> {
    const badges = [INSTRUMENT_TYPE_LABELS[instrument.type]];

    if (instrument.structure === "exchange_traded_trust") badges.push("Trust");

    if (!instrument.is_active) badges.push("Delisted");

    return badges;
}

export const isFundType = (type: V2InstrumentType): boolean => type === "etf" || type === "closed_end_fund";

/**
 * The API's `datasets`: for a delisted symbol the families that hold its history (Data API 13.3.0).
 * Every navigation reads this authoritative list.
 */
export function servedDatasets(instrument: Pick<V2Instrument, "datasets">): ReadonlyArray<V2Dataset> {
    return instrument.datasets;
}

/** Stable company identity for historical reads; listed requests keep their existing ticker. */
export function instrumentSubject(instrument: Pick<V2Instrument, "company" | "is_active" | "symbol">): string {
    return !instrument.is_active && instrument.company?.cik ? instrument.company.cik : instrument.symbol;
}

/**
 * `company=` of a call page's history reads (guidance, KPIs, KPI series): the ticker, so a company's earlier legal
 * entities come along (the API reads a CIK exactly). A delisted page keeps the CIK: its ticker may be reused.
 */
export function callHistoryCompany(event: Pick<V2Event, "cik" | "symbol">, historicalTicker: string | undefined): string {
    return historicalTicker ? event.cik : event.symbol;
}

/** Keep historical event links under the current subject's URL; listed pages keep each event's own symbol. */
export function historicalPageTicker(instrument: null | Pick<V2Instrument, "is_active"> | undefined, ticker: string): string | undefined {
    return instrument?.is_active === false ? ticker : undefined;
}

/** The delisted state's sentence: only the historical families advertised by the API. */
export function delistedText(instrument: Pick<V2Instrument, "company" | "datasets" | "symbol" | "type">): string {
    const filer = instrument.company ? " Its SEC filer record stays available." : "";

    const families = instrument.datasets.filter(dataset => dataset !== "profile").map(dataset => DATASET_WORDS[dataset] ?? dataset.replaceAll("_", " "));

    const history = families.length > 0 ? `Its eligible history (${families.join(", ")}) is still served` : "No eligible historical data is served";

    const profile = instrument.type === "stock" ? "; the company profile is not." : ". Its instrument record stays available.";

    return `${instrument.symbol} is delisted. ${history}${profile}${filer}`;
}

/**
 * The "Listed" filter of `/instruments` and `/funds` (Data API 12.0), the URL's `?active=`: absent = listed today (the
 * API's default, nothing sent), `all` = listed and delisted, `delisted` = delisted only. An old `?active=listed` reads
 * as absent (the routes' `.catch(undefined)`).
 */
export const LISTED_FILTERS = ["all", "delisted"] as const;

export type ListedFilter = (typeof LISTED_FILTERS)[number];

/** The select's value of the default (never written to the URL). */
export const LISTED_TODAY = "listed";

export const LISTED_FILTER_OPTIONS: Array<{ label: string; value: ListedFilter | typeof LISTED_TODAY }> = [
    { label: "Listed today", value: LISTED_TODAY },
    { label: "Listed and delisted", value: "all" },
    { label: "Delisted", value: "delisted" },
];

/** The `is_active` a URL's `?active=` sends: `all` → `all`, `delisted` → `false`, absent → unset (listed today). */
export function activeFilterValue(active: ListedFilter | undefined): undefined | V2ActiveFilter {
    if (active === "all") return "all";

    return active === "delisted" ? "false" : undefined;
}

/**
 * The `$ticker` section (the first path segment after the ticker; "" = the overview) → the dataset it shows; a list =
 * any of them (Financials: statements, metrics or segments, one tab each). The market-wide pages are top-level routes
 * (`/earnings-calendar`, `/ipo-calendar`, `/market-holidays`); their former `/$ticker/...` paths redirect there.
 */
export const SECTION_DATASETS: Record<string, ReadonlyArray<V2Dataset> | V2Dataset> = {
    "": "profile",
    "dividends": "dividends",
    "documents": "investor_documents",
    "earnings-calls": "events",
    "filings": "filings",
    "financials": ["financials", "metrics", "segments"],
    "holders": "holders",
    "holdings": "fund_holdings",
    // The trades tab and the holdings tab (Data API 11.2).
    "insider-trades": ["insider_trades", "insider_holdings"],
    "news": "news",
    "politician-trades": "politician_trades",
    "stock-splits": "splits",
    "xbrl": "financials",
};

/** The datasets behind a section (empty = an unknown section). */
export function sectionDatasets(section: string): ReadonlyArray<V2Dataset> {
    if (!(section in SECTION_DATASETS)) return [];

    const dataset = SECTION_DATASETS[section];

    return typeof dataset === "string" ? [dataset] : dataset;
}

/** The section of a `/$ticker/...` path ("" = the overview); undefined outside `$ticker`. */
export function sectionOf(pathname: string): string | undefined {
    const parts = pathname.split("/").filter(Boolean);

    if (parts.length === 0) return undefined;

    return parts[1] ?? "";
}

/** Whether a section exists for an instrument: an unknown section never, else by `datasets` (any of a list). */
export function servesSection(datasets: ReadonlyArray<V2Dataset>, section: string): boolean {
    if (!(section in SECTION_DATASETS)) return false;

    return sectionDatasets(section).some(dataset => datasets.includes(dataset));
}

const DATASET_WORDS: Partial<Record<V2Dataset, string>> = {
    events: "earnings calls and events",
    financials: "financial statements",
    fund_holdings: "fund holdings",
    insider_holdings: "insider holdings",
    insider_trades: "insider trades",
    investor_documents: "company documents",
    metrics: "financial metrics",
    segments: "segment financials",
};

/**
 * The sentence for a section the instrument has no data family for (a typed URL; the navigation hides it): "SPY is an
 * ETF: financial statements are not served for it." An exchange-traded trust's holdings name its structure (owner
 * decision 11): it files no holdings report.
 */
export function datasetGateText(instrument: Pick<V2Instrument, "structure" | "symbol" | "type">, dataset: V2Dataset): string {
    const words = DATASET_WORDS[dataset] ?? dataset.replaceAll("_", " ");

    if (instrument.structure === "exchange_traded_trust" && (dataset === "fund_holdings" || dataset === "fund_weights")) {
        return `${instrument.symbol} is an ETF structured as an exchange-traded trust: it files no holdings report (N-PORT), so no holdings or weights are reported.`;
    }

    return `${instrument.symbol} is ${TYPE_NOUNS[instrument.type]}: ${words} are not served for it.`;
}

/** The US venues of `exchange=` (a MIC) on `/v1/instruments` and `/v1/funds`, for the browse filters. */
export const EXCHANGE_LABELS: Readonly<Record<string, string>> = {
    ARCX: "NYSE Arca",
    BATS: "Cboe BZX",
    XASE: "NYSE American",
    XNAS: "Nasdaq",
    XNYS: "NYSE",
};

/** The type tabs of `/instruments` (`all` = no `type`). */
export const INSTRUMENT_TABS = ["all", "stock", "etf", "closed_end_fund", "etn"] as const;

export type InstrumentTab = (typeof INSTRUMENT_TABS)[number];

/** "Stocks", "ETFs", "Closed-end funds", "ETNs" (the tab and pill labels). */
export const INSTRUMENT_TYPE_PLURALS: Record<V2InstrumentType, string> = {
    closed_end_fund: "Closed-end funds",
    etf: "ETFs",
    etn: "ETNs",
    stock: "Stocks",
};

/**
 * A typed security identifier → the `/v1/instruments` lookup (Data API 19.0): 12 characters = `isin` (a US ISIN, `US` +
 * the CUSIP + a check digit), anything else = `cusip` (9 characters with its check digit); spaces dropped, upper case.
 * The API checks the format and the check digit (400 with its own message); none typed = undefined.
 */
export function instrumentIdentifier(text: string | undefined): undefined | { cusip: string } | { isin: string } {
    const value = text?.replace(/\s+/gu, "").toUpperCase();

    if (!value) return undefined;

    return value.length === 12 ? { isin: value } : { cusip: value };
}
