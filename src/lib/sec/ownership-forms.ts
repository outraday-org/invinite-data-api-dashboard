/**
 * Ownership forms (Data API 11.5, tag Ownership; the `/ownership-filings` page): Schedule 13D / 13G filings
 * (`/v1/beneficial-ownership`) and Form 144 notices of a proposed sale (`/v1/insider-sale-notices`). Pure helpers: the
 * page's requests from its URL state (a company / person scope, else since 19.0 every company's filings of a filed
 * window of at most 7 days), the chain markers and how each predecessor is known, the executed Form 4 sales of a
 * notice, the percent of class in words.
 */
import type { V2BeneficialOwnershipFiling, V2BeneficialOwnershipType, V2InsiderSaleNotice, V2InsiderSaleNoticeTrade } from "@/lib/api/types";

import { formatDay, formatMoney, formatNumber, formatShares } from "@/lib/format";
import { marketWindowProblem } from "@/lib/news/market-window";
import { parseCikList } from "@/lib/sec/ownership";
import { orderedWindow } from "@/lib/url-state";

/** Rows per page of either list (the API allows up to 200). */
export const OWNERSHIP_FORMS_PAGE = 50;

/** The page's tabs: Schedule 13D / 13G (default) and Form 144. */
export const OWNERSHIP_FORM_TABS = ["schedule-13", "form-144"] as const;

export type OwnershipFormTab = (typeof OWNERSHIP_FORM_TABS)[number];

/** The URL state both requests read (`?company=&filer=&owner=&type=&chain=&from=&to=`). */
export type OwnershipFormsSearch = {
    /** "full" = the whole amendment chain (`current=false`); absent = latest filing only (the API's default). */
    chain?: "full";
    /** Tickers / CIKs, comma-joined (`CompanyFilter`). */
    company?: string;
    /** Reporting-person CIKs as typed (13D / 13G). */
    filer?: string;
    /** Filed days (`YYYY-MM-DD`), inclusive. */
    from?: string;
    /** Seller CIKs as typed (Form 144). */
    owner?: string;
    to?: string;
    type?: V2BeneficialOwnershipType;
};

/** The schedule in words: 13D = activist (may seek to influence the company), 13G = passive. */
export const SCHEDULE_LABELS: Record<V2BeneficialOwnershipFiling["schedule"], string> = {
    "13D": "13D · activist",
    "13G": "13G · passive",
};

/** A CIK list as typed → the API's comma list (digits only, ≤ 50, de-duplicated); nothing valid = undefined. */
export const cikListParam = (text: string | undefined) => parseCikList(text)?.join(",");

/** The most filed days a read without a company and a person spans (the API's market-wide window). */
export const MARKET_WIDE_WINDOW_DAYS = 7;

/**
 * Why a read without a company and a person cannot be sent as asked (its filed window spans more than 7 days, or ends
 * before it starts), else null. A company or a person scope reads any window.
 */
export function marketWideWindowProblem(search: Pick<OwnershipFormsSearch, "from" | "to">, scoped: boolean, today?: string): null | string {
    if (scoped) return null;

    return marketWindowProblem(orderedWindow({ from: search.from, to: search.to }), today)
        ? `Without a company or a CIK the list reads every company's filings of at most ${MARKET_WIDE_WINDOW_DAYS} filed days (the last ${MARKET_WIDE_WINDOW_DAYS} by default). Narrow the filed days, or pick a company or enter a CIK to read further back.`
        : null;
}

/**
 * `/v1/beneficial-ownership` for a URL state: the company list and / or the filer CIKs, the type, `current=false` for
 * the full chain, the filed days in order. Neither a company nor a filer = every company's filings of the filed window
 * (`marketWide`; default the last 7 days); null when that window spans more than 7 days (the API would refuse it).
 */
export function beneficialOwnershipRequest(search: OwnershipFormsSearch, today?: string) {
    const filer = cikListParam(search.filer);

    const marketWide = !search.company && !filer;

    if (marketWideWindowProblem(search, !marketWide, today)) return null;

    const { from, to } = orderedWindow({ from: search.from, to: search.to });

    return {
        company: search.company,
        current: search.chain === "full" ? false : undefined,
        filer,
        from,
        limit: OWNERSHIP_FORMS_PAGE,
        marketWide,
        to,
        type: search.type,
    };
}

/**
 * `/v1/insider-sale-notices` for a URL state: the company list and / or the seller CIKs; neither = every issuer's
 * notices of the filed window (`marketWide`, at most 7 days; null beyond).
 */
export function insiderSaleNoticesRequest(search: OwnershipFormsSearch, today?: string) {
    const owner = cikListParam(search.owner);

    const marketWide = !search.company && !owner;

    if (marketWideWindowProblem(search, !marketWide, today)) return null;

    const { from, to } = orderedWindow({ from: search.from, to: search.to });

    return { company: search.company, from, limit: OWNERSHIP_FORMS_PAGE, marketWide, owner, to };
}

/**
 * The `/ownership-filings` state of a 13D / 13G holder's `details` path (`/v1/beneficial-ownership?company=&filer=`,
 * `GET /v1/holders` source `13dg`): its company and reporting person; null for any other path.
 */
export function beneficialDetailsSearch(details: string): null | Pick<OwnershipFormsSearch, "company" | "filer"> {
    if (!details.startsWith("/v1/beneficial-ownership?")) return null;

    const params = new URLSearchParams(details.slice(details.indexOf("?") + 1));

    const company = params.get("company")?.trim() || undefined;

    const filer = params.get("filer")?.trim() || undefined;

    return company || filer ? { company, filer } : null;
}

/** The percent of class as filed (7.5 = 7.5 %) → "7.5%"; not stated = "—". */
export function percentOfClassText(value: null | number | undefined): string {
    return value == null ? "—" : `${formatNumber(value, { maximumFractionDigits: 2 })}%`;
}

/** `ambiguous:<n>` → n (the candidates of a predecessor none was chosen from); else null. */
const ambiguousCount = (note: null | string | undefined) => {
    const match = /^ambiguous:(\d+)$/u.exec(note ?? "");

    return match ? Number(match[1]) : null;
};

/** How a 13D / 13G predecessor (`supersedes_note`) is known, in words (an unknown note stays as served). */
export function supersedesNoteText(note: string): string {
    const candidates = ambiguousCount(note);

    if (candidates !== null) return `${candidates} possible predecessors, none chosen`;

    switch (note) {
        case "chain": return "The previous served filing of the same company, primary holder and class";
        case "none": return "An original filing: no predecessor";
        case "registry": return "The latest earlier SEC filing of the same schedule naming the company and the primary holder (it may not be served here)";
        case "stated": return "The previous filing the amendment states (it may not be served here)";
        default: return note;
    }
}

/**
 * Where a 13D / 13G filing stands in its amendment chain: the latest state or superseded, the filing it follows and how
 * that is known (`supersedes_note`: chain / stated / registry / ambiguous:<n> / none), and the next filing
 * (`superseded_by`).
 */
export function chainStatus(filing: Pick<V2BeneficialOwnershipFiling, "is_current" | "superseded_by" | "supersedes_accession" | "supersedes_note">) {
    const candidates = ambiguousCount(filing.supersedes_note);

    return {
        ambiguous: candidates,
        label: filing.is_current ? "Latest" : "Superseded",
        noteText: supersedesNoteText(filing.supersedes_note),
        supersededBy: filing.superseded_by ?? null,
        supersedes: filing.supersedes_accession ?? null,
    };
}

/** How a Form 144 amendment's replaced notice (`replaces_note`) is known, in words; null on an original notice. */
export function replacesNoteText(note: null | string | undefined): null | string {
    if (!note) return null;

    const candidates = ambiguousCount(note);

    if (candidates !== null) return `${candidates} possible replaced notices, none chosen`;

    switch (note) {
        case "matched": return "The nearest earlier served notice of the same seller and class";
        case "none": return "No replaced notice found";
        case "registry": return "The latest earlier SEC Form 144 of the same issuer and seller (it may not be served here)";
        case "stated": return "The previous notice the amendment states (it may not be served here)";
        default: return note;
    }
}

type NoticeChainMarker = { accession: null | string; kind: "replaced_by" | "replaces"; text: string; title: null | string };

/**
 * A Form 144 notice's amendment links in words: "Replaces <accession>" (an amendment; how it is known in the title,
 * `replaces_note`), "Replaces: N candidates" when ambiguous, and "Replaced by <accession>".
 */
export function noticeChainMarkers(notice: Pick<V2InsiderSaleNotice, "replaced_by" | "replaces_accession" | "replaces_note">): Array<NoticeChainMarker> {
    const markers: Array<NoticeChainMarker> = [];

    const title = replacesNoteText(notice.replaces_note);

    const candidates = ambiguousCount(notice.replaces_note);

    if (notice.replaces_accession) markers.push({ accession: notice.replaces_accession, kind: "replaces", text: `Replaces ${notice.replaces_accession}`, title });
    else if (candidates !== null) markers.push({ accession: null, kind: "replaces", text: `Replaces: ${candidates} candidates`, title });

    if (notice.replaced_by) markers.push({ accession: notice.replaced_by, kind: "replaced_by", text: `Replaced by ${notice.replaced_by}`, title: "The newest notice that replaces this one" });

    return markers;
}

/** The tooltip of every executed-trade list: how the Form 4 sales were matched (`executed_trades_match`). */
export const EXECUTED_TRADES_MATCH_TEXT = "Form 4 open-market sales by the seller of this issuer's securities, dated from the notice to 90 days after: a match, not a link the filer states.";

/** One executed sale: "Nov 10, 2026 · 2,399 sh @ $351.36 ($842,913)"; unstated parts left out. */
export function executedTradeText(trade: V2InsiderSaleNoticeTrade): string {
    const shares = trade.shares == null ? null : `${formatShares(trade.shares)} sh`;

    const price = trade.price == null ? null : `@ ${formatMoney(trade.price, { maximumFractionDigits: 2 })}`;

    const value = trade.value == null ? null : `(${formatMoney(trade.value, { maximumFractionDigits: 0 })})`;

    const amount = [shares, price, value].filter(Boolean).join(" ");

    return [formatDay(trade.transaction_date), amount || null].filter(Boolean).join(" · ");
}

/** The note on a row whose values are null because no structured document was read (`parse_state`). */
export const PARSE_STATE_NOTES: Record<V2BeneficialOwnershipFiling["parse_state"], null | string> = {
    failed: "The filing's form could not be read: open it on EDGAR",
    no_structured_document: "No structured form filed: open it on EDGAR",
    parsed: null,
};
