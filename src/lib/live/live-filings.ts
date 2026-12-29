import type { V2Filing } from "@/lib/api/types";
import type { FilingListRow } from "@/lib/sec/parity";

import type { StreamMode, StreamStop } from "./stream-socket";
import type { LiveFiling } from "./ws-frames";

/**
 * The live filings list (pure; backend tasks/data-api-dashboard O7 group 3): every `new_filing` frame since the page
 * opened, newest first, one per accession, at most `MAX_LIVE_FILINGS`. The stream replays nothing: what arrived while
 * the page was closed (or the socket down) is not here.
 */

/** Most filings held (newest first). */
export const MAX_LIVE_FILINGS = 200;

export type ReceivedFiling = { filing: LiveFiling; receivedAt: string };

/** `filing` on top of `held` (an accession already held is kept where it is), capped at `max`. */
export function addLiveFiling(held: ReadonlyArray<ReceivedFiling>, filing: LiveFiling, receivedAt: string, max = MAX_LIVE_FILINGS): Array<ReceivedFiling> {
    if (held.some(entry => entry.filing.accession_number === filing.accession_number)) return [...held];

    return [{ filing, receivedAt }, ...held].slice(0, max);
}

/**
 * Push a unique `new_filing` onto `held`, reporting whether it was added and whether the `max`-row buffer overflowed
 * (evicting an older entry). Duplicate accessions are no-ops and preserve the existing array reference.
 */
export function pushLiveFiling(
    held: ReadonlyArray<ReceivedFiling>,
    filing: LiveFiling,
    receivedAt: string,
    max = MAX_LIVE_FILINGS,
): { added: boolean; filings: ReadonlyArray<ReceivedFiling>; overflowed: boolean } {
    if (held.some(entry => entry.filing.accession_number === filing.accession_number)) {
        return { added: false, filings: held, overflowed: false };
    }

    const overflowed = held.length >= max;

    return {
        added: true,
        filings: [{ filing, receivedAt }, ...held].slice(0, max),
        overflowed,
    };
}

/** Observed state of an already-mounted live filings feed (never opens a socket or subscription). */
export type LiveFilingsSignal = {
    enabled: boolean;
    filings: ReadonlyArray<ReceivedFiling>;
    mode?: StreamMode;
    overflowCount?: number;
    reconnectCount?: number;
    stop?: null | StreamStop;
};

/** Subset of submitted SEC filing search filters relevant to live `new_filing` staleness checks. */
export type SecSearchStalenessFilter = {
    accession?: string;
    form?: string;
    from?: string;
    to?: string;
};

/** Snapshot taken at submit/refresh time so pre-existing arrivals and duplicate arrays never falsely mark stale. */
export type LiveFilingsStalenessBaseline = {
    overflowCount: number;
    reconnectCount: number;
    seenAccessions: ReadonlySet<string>;
};

export type LiveFilingsStalenessDecision
    = | { kind: "fresh" }
        | { kind: "stale"; reason: string; trigger: "arrival" | "overflow" | "reconnect" };

/** Snapshot the live feed's unique accessions and gap counters at the moment a search is submitted or refreshed. */
export function snapshotLiveFilingsBaseline(signal: LiveFilingsSignal | undefined): LiveFilingsStalenessBaseline {
    if (!signal || !signal.enabled) {
        return { overflowCount: 0, reconnectCount: 0, seenAccessions: new Set<string>() };
    }

    return {
        overflowCount: signal.overflowCount ?? 0,
        reconnectCount: signal.reconnectCount ?? 0,
        seenAccessions: new Set(signal.filings.map(entry => entry.filing.accession_number)),
    };
}

/**
 * Whether a live `new_filing` frame could affect a submitted SEC filing search.
 * Conservatively ignores `item` and `exhibitType` filters because `new_filing` frames carry neither.
 */
export function liveFilingMatchesSecSearch(
    filing: LiveFiling,
    filters: SecSearchStalenessFilter,
    scopedSymbol?: string,
): boolean {
    const scope = scopedSymbol?.trim() ?? "";

    if (scope.length > 0) {
        const paddedScope = padCik(scope);

        if (paddedScope !== null) {
            if (padCik(filing.cik) !== paddedScope) return false;
        }
        else if (!isFilingOf(filing, scope)) {
            return false;
        }
    }

    const wantedAccession = filters.accession?.trim();

    if (wantedAccession && filing.accession_number !== wantedAccession) return false;

    const wantedForms = commaList(filters.form);

    if (wantedForms.length > 0) {
        const formUpper = filing.form_type.toUpperCase();

        const formMatched = wantedForms.some((wanted) => {
            const upper = wanted.toUpperCase();

            return formUpper === upper || formUpper.startsWith(`${upper}/`);
        });

        if (!formMatched) return false;
    }

    const filedDay = filing.filing_date.slice(0, 10);

    if (filters.from && filedDay < filters.from) return false;

    if (filters.to && filedDay > filters.to) return false;

    return true;
}

/**
 * Evaluate whether an already-mounted live filings feed indicates a submitted SEC search snapshot may be stale.
 * Observes unique `accession_number` values rather than array identity, and conservatively flags reconnects without
 * replay or 200-row buffer saturation. Never merges live payloads or triggers fetches.
 */
export function evaluateLiveFilingsStaleness(
    signal: LiveFilingsSignal | undefined,
    baseline: LiveFilingsStalenessBaseline,
    filters: SecSearchStalenessFilter,
    scopedSymbol?: string,
): LiveFilingsStalenessDecision {
    if (!signal || !signal.enabled) return { kind: "fresh" };

    if (signal.mode === "retrying" || signal.stop) {
        return { kind: "stale", reason: "Live feed interrupted. Refresh results to check for missed filings.", trigger: "reconnect" };
    }

    if ((signal.reconnectCount ?? 0) > baseline.reconnectCount) {
        return {
            kind: "stale",
            reason: "Live feed reconnected without replay; newer matching filings may have arrived. Click Refresh results to check.",
            trigger: "reconnect",
        };
    }

    const unseen: Array<ReceivedFiling> = [];

    const matching: Array<LiveFiling> = [];

    const seenInBatch = new Set<string>();

    for (const entry of signal.filings) {
        const accession = entry.filing.accession_number;

        if (baseline.seenAccessions.has(accession) || seenInBatch.has(accession)) continue;

        seenInBatch.add(accession);

        unseen.push(entry);

        if (liveFilingMatchesSecSearch(entry.filing, filters, scopedSymbol)) {
            matching.push(entry.filing);
        }
    }

    if (matching.length > 0) {
        const forms = [...new Set(matching.map(filing => filing.form_type))].slice(0, 3).join(", ");

        const count = matching.length;

        const summary = count === 1
            ? `1 new matching SEC filing arrived (${forms})`
            : `${count} new matching SEC filings arrived (${forms})`;

        return {
            kind: "stale",
            reason: `${summary}. Click Refresh results to re-run this search.`,
            trigger: "arrival",
        };
    }

    const reachedCapacity = signal.filings.length >= MAX_LIVE_FILINGS && unseen.length > 0;

    if ((signal.overflowCount ?? 0) > baseline.overflowCount || reachedCapacity) {
        return {
            kind: "stale",
            reason: `Live filing buffer reached capacity (${MAX_LIVE_FILINGS} filings); newer matching filings may have arrived. Click Refresh results to check.`,
            trigger: "overflow",
        };
    }

    return { kind: "fresh" };
}

/** Whether a live filing belongs to an instrument page: the frame's `ticker` is the company's primary listing. */
export function isFilingOf(filing: LiveFiling, symbol: string) {
    return filing.ticker !== null && filing.ticker.toUpperCase() === symbol.toUpperCase();
}

/** Whether a live filing has one of `forms` (case-insensitive; empty = every form). */
export function hasLiveForm(filing: LiveFiling, forms: ReadonlyArray<string>) {
    if (forms.length === 0) return true;

    const form = filing.form_type.toUpperCase();

    return forms.some(wanted => wanted.toUpperCase() === form);
}

/** The comma list of a text filter ("8-K, 10-Q" → ["8-K", "10-Q"]). */
export function commaList(value: string | undefined): Array<string> {
    return (value ?? "").split(",").map(part => part.trim()).filter(Boolean);
}

/** The fields every row model reads off a `new_filing` frame: accession, form, the filing and period days. */
function liveFrameFields(filing: LiveFiling) {
    return {
        accession: filing.accession_number,
        filedDay: filing.filing_date.slice(0, 10),
        form: filing.form_type,
        periodEnd: filing.period_end ? filing.period_end.slice(0, 10) : null,
    };
}

/** The live rows on top of the listed ones; an accession in both is shown once, as listed (both list models). */
function mergeByAccession<T>(live: ReadonlyArray<T>, listed: ReadonlyArray<T>, accessionOf: (row: T) => string): Array<T> {
    const listedIds = new Set(listed.map(accessionOf));

    return [...live.filter(row => !listedIds.has(accessionOf(row))), ...listed];
}

/** A live filing as a row of the filings list (`live: true`; the frame names no items or primary document). */
export function toLiveFilingRow(filing: LiveFiling): FilingListRow {
    const { accession, filedDay, form, periodEnd } = liveFrameFields(filing);

    return {
        accessionNumber: accession,
        calendarQuarter: filing.calendar_quarter,
        calendarYear: filing.calendar_year,
        edgarIndexUrl: null,
        filingDate: filedDay,
        fiscalQuarter: filing.fiscal_quarter,
        fiscalYear: filing.fiscal_year,
        formType: form,
        items: [],
        live: true,
        periodEnd,
        primaryDocument: null,
    };
}

/** The live rows on top of the listed ones; a live accession already listed is shown once, as listed. */
export function mergeLiveRows(live: ReadonlyArray<FilingListRow>, listed: ReadonlyArray<FilingListRow>): Array<FilingListRow> {
    return mergeByAccession(live, listed, row => row.accessionNumber);
}

// ── The market-wide list (`/filings`, Data API 12.3) ──────────────────────────────────────────────────────────────
// `GET /v1/filings` without `symbol` (REST, newest first) prefills the list; `new_filing` frames go on top, once per
// accession. One row type for both sources, so the page renders and exports one shape.

/** One row of `/filings`, from the REST list (`listed`) or a live frame (`live`). */
export type LatestFilingRow = {
    accession: string;
    /** When the row's live frame arrived (a listed row keeps it when the same accession also arrived live); null = REST only. */
    arrivedAt: null | string;
    /** The filer's CIK, 10 digits; null = unknown. */
    cik: null | string;
    /** `filing_date` (`YYYY-MM-DD`): EDGAR dates an after-hours filing with the next business day. */
    filedDay: string;
    /** The acceptance instant when known (REST `filed_at`); null on live rows. */
    filedAt: null | string;
    filerName: null | string;
    form: string;
    periodEnd: null | string;
    /** Tickers a registration statement proposes (live frames only; REST rows carry none). */
    proposedTickers: ReadonlyArray<string>;
    source: "listed" | "live";
    /** The filer's instrument (null: a pre-IPO issuer, a Form D filer, a 13F manager, an insider). */
    ticker: null | string;
};

/** A CIK as 10 digits ("320193" → "0000320193"); null for anything that is not a CIK. */
export function padCik(cik: null | string | undefined): null | string {
    return cik && /^\d{1,10}$/.test(cik) ? cik.padStart(10, "0") : null;
}

/** The filer prefix of an accession number ("0001493152-26-054062" → "0001493152"): the filing agent or the filer. */
function accessionPrefix(accession: string): null | string {
    return /^\d{10}-/.test(accession) ? accession.slice(0, 10) : null;
}

/** A `/v1/filings` row: `ticker` = `symbol`, the filer from `filer`, else `company`, else the accession's prefix. */
export function fromRestFiling(filing: V2Filing): LatestFilingRow {
    return {
        accession: filing.accession,
        arrivedAt: null,
        cik: padCik(filing.filer?.cik ?? filing.company?.cik) ?? accessionPrefix(filing.accession),
        filedAt: filing.filed_at ?? null,
        filedDay: filing.filing_date.slice(0, 10),
        filerName: filing.filer?.name ?? null,
        form: filing.form,
        periodEnd: filing.report_date ? filing.report_date.slice(0, 10) : null,
        proposedTickers: [],
        source: "listed",
        ticker: filing.symbol,
    };
}

/** A `new_filing` frame received at `receivedAt`. */
export function fromLiveFiling(filing: LiveFiling, receivedAt: string): LatestFilingRow {
    return {
        ...liveFrameFields(filing),
        arrivedAt: receivedAt,
        cik: padCik(filing.cik),
        filedAt: null,
        filerName: null,
        proposedTickers: (filing.proposed_symbols ?? []).map(symbol => symbol.symbol),
        source: "live",
        ticker: filing.ticker,
    };
}

/**
 * The list shown: on page 1 the live rows whose accession is not listed (newest arrival first, as held — the hook caps
 * them at `MAX_LIVE_FILINGS`), then the listed rows in API order (never cut, never re-sorted). An accession in both is
 * shown once, as listed, with the frame's `arrivedAt` (it can still flash). Later pages are the listed rows alone.
 */
export function mergeLatest(live: ReadonlyArray<ReceivedFiling>, listed: ReadonlyArray<V2Filing>, page = 1): Array<LatestFilingRow> {
    const listedRows = listed.map(fromRestFiling);

    if (page !== 1) return listedRows;

    const arrivals = new Map(live.map(entry => [entry.filing.accession_number, entry.receivedAt]));

    return mergeByAccession(
        live.map(entry => fromLiveFiling(entry.filing, entry.receivedAt)),
        listedRows.map(row => ({ ...row, arrivedAt: arrivals.get(row.accession) ?? null })),
        row => row.accession,
    );
}
