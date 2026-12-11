/**
 * Pure view model of the Financials "Debt schedules" tab (`GET /v1/financials/debt-schedules`, backend
 * `tasks/debt-schedules/` task 7): status and label words, the printed unit, exact amounts in that unit (decimal
 * strings, never a float: an amount can exceed 2^53) and the bucket columns of a printed table. A missing amount is
 * never a zero: a printed dash, a bucket a row does not print, a filing without a table and a filing whose table could
 * not be read each have their own words.
 */
import type {
    V2DebtScheduleBucket,
    V2DebtScheduleFiling,
    V2DebtScheduleRow,
    V2DebtSchedulesResponse,
    V2DebtScheduleTable,
} from "@/lib/api/types";

import { DASH, formatDay } from "@/lib/format";

/**
 * The outcome of one filing: the API's three published statuses, plus `unsupported` = a filing read by accession whose
 * table could not be read (the API answers an empty page naming `meta.coverage.reason`; a window never lists it).
 */
export type DebtScheduleStatus = "unsupported" | V2DebtScheduleFiling["status"];

export const DEBT_SCHEDULE_STATUS_LABELS: Record<DebtScheduleStatus, string> = {
    no_disclosure: "No disclosure",
    partial: "Partial",
    ready: "Ready",
    unsupported: "Unsupported",
};

/** What each status means, for the badge's title and the tab's notices. */
export const DEBT_SCHEDULE_STATUS_MEANINGS: Record<DebtScheduleStatus, string> = {
    no_disclosure: "The filing prints no debt maturity table. Nothing is shown as zero.",
    partial: "The maturity table was read only in part: buckets or rows may be missing.",
    ready: "The maturity table was read as printed.",
    unsupported: "The maturity table of this filing could not be read, so no amounts are shown.",
};

/** The reasons the API and its door name for a filing that is not ready (else the code itself is shown). */
const REASON_TEXTS: Partial<Record<string, string>> = {
    debt_schedule_projection_unsupported: "The filing's maturity table is in a layout that is not supported yet.",
    no_maturity_disclosure: "The filing prints no maturity table.",
    primary_missing: "The filing's primary document is missing.",
    primary_too_large: "The filing's primary document is too large to read.",
    primary_unreadable: "The filing's primary document could not be read.",
    unproved_schedule: "A maturity table was found, but its amounts could not be proved against the filing.",
};

/** A reason code as words (`null` = none); an unknown code reads as itself. */
export function debtScheduleReasonText(reason: null | string | undefined): null | string {
    if (!reason) return null;

    return REASON_TEXTS[reason] ?? reason.replaceAll("_", " ");
}

const SCOPE_LABELS: Partial<Record<string, string>> = {
    aggregate_debt: "Total debt",
    borrowings_by_rate_group: "Borrowings by rate group",
    contractual_long_term_debt: "Contractual long-term debt",
    long_term_debt_excluding_finance_leases: "Long-term debt excluding finance leases",
    long_term_debt_tagged: "Long-term debt (tagged maturities)",
    secured_and_unsecured_debt: "Secured and unsecured debt",
    term_notes: "Term notes",
};

/** The borrowings a printed table covers, as words (an unknown scope reads as itself). */
export function debtScheduleScopeLabel(scope: string): string {
    return SCOPE_LABELS[scope] ?? scope.replaceAll("_", " ");
}

const BASIS_LABELS: Record<V2DebtScheduleTable["basis"], string> = {
    expected_cash_payments_excluding_noncash_debt: "Expected cash payments, excluding non-cash debt",
    principal: "Principal",
};

export function debtScheduleBasisLabel(basis: V2DebtScheduleTable["basis"]): string {
    return BASIS_LABELS[basis];
}

const SCALE_WORDS: Partial<Record<string, string>> = {
    1: "",
    1000: "thousands",
    1000000: "millions",
    1000000000: "billions",
};

/**
 * How a table's amounts are shown: in the printed scale when it is one with a name (units, thousands, millions,
 * billions: exponent + word), else unscaled in the currency (exponent 0) — the unit text and the cells never disagree.
 */
function displayScale(printedScale: string): { exponent: number; word: string } {
    const word = SCALE_WORDS[printedScale];

    return word === undefined ? { exponent: 0, word: "" } : { exponent: printedScale.length - 1, word };
}

/** The power of ten a table's amounts are divided by for display (`debtScheduleUnitText` names it). */
export function debtScheduleDisplayExponent(table: Pick<V2DebtScheduleTable, "printed_scale">): number {
    return displayScale(table.printed_scale).exponent;
}

/** The unit the table's amounts are shown in: the currency and the printed scale ("USD millions"). */
export function debtScheduleUnitText(table: Pick<V2DebtScheduleTable, "currency" | "printed_scale">): string {
    const { word } = displayScale(table.printed_scale);

    return word ? `${table.currency} ${word}` : table.currency;
}

const groupThousands = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/gu, ",");

/**
 * An exact decimal string divided by 10^`exponent` and grouped ("8784000000", 6 → "8,784"; "1250000", 6 → "1.25"),
 * by moving the decimal point — no float, so no rounding of a large amount.
 */
export function shiftDecimal(amount: string, exponent: number): string {
    const negative = amount.startsWith("-");

    const [whole = "0", fraction = ""] = (negative ? amount.slice(1) : amount).split(".");

    const padded = whole.padStart(exponent + 1, "0");

    const integer = padded.slice(0, padded.length - exponent).replace(/^0+(?=\d)/u, "");

    const decimals = `${padded.slice(padded.length - exponent)}${fraction}`.replace(/0+$/u, "");

    const text = decimals ? `${groupThousands(integer)}.${decimals}` : groupThousands(integer);

    return negative && /[1-9]/u.test(text) ? `-${text}` : text;
}

/**
 * One bucket's cell: the amount in the table's unit (`debtScheduleUnitText`), a printed dash as "—" (never 0), and
 * `title` = the exact amount in the currency, or what the dash means.
 */
export function debtScheduleAmountCell(
    bucket: Pick<V2DebtScheduleBucket, "amount" | "amount_status">,
    table: Pick<V2DebtScheduleTable, "currency" | "printed_scale">,
): { text: string; title: string } {
    if (bucket.amount === null || bucket.amount_status === "dash") return { text: DASH, title: "Printed as a dash: no amount" };

    return {
        text: shiftDecimal(bucket.amount, displayScale(table.printed_scale).exponent),
        title: `${shiftDecimal(bucket.amount, 0)} ${table.currency} (exact)`,
    };
}

/** The bucket columns of one printed table: every bucket label in printed order (first row first). */
export function debtScheduleColumns(table: Pick<V2DebtScheduleTable, "rows">): Array<string> {
    const labels: Array<string> = [];

    for (const row of table.rows) {
        for (const bucket of row.buckets) {
            if (!labels.includes(bucket.label)) labels.push(bucket.label);
        }
    }

    return labels;
}

const MAX_ROW_DEPTH = 4;

/** How deep a printed row sits under its parents (`parent_label`), 0 for a top-level row. */
export function debtScheduleRowDepth(row: Pick<V2DebtScheduleRow, "parent_label">, rows: ReadonlyArray<Pick<V2DebtScheduleRow, "label" | "parent_label">>): number {
    let depth = 0;

    let parent = row.parent_label;

    while (parent !== null && depth < MAX_ROW_DEPTH) {
        depth += 1;

        parent = rows.find(candidate => candidate.label === parent)?.parent_label ?? null;
    }

    return depth;
}

/** A filing as the report picker names it: form, period end and status. */
export function debtScheduleFilingLabel(filing: Pick<V2DebtScheduleFiling, "form" | "period_end" | "status">): string {
    return `${filing.form} · period ended ${formatDay(filing.period_end)} · ${DEBT_SCHEDULE_STATUS_LABELS[filing.status]}`;
}

/** The filing's own document on SEC EDGAR (https only; never another host). */
export function debtScheduleSourceUrl(url: null | string | undefined): null | string {
    return url?.startsWith("https://www.sec.gov/") ? url : null;
}

/** What one filing read by accession answered. */
export type DebtScheduleAccessionOutcome
    = | { filing: V2DebtScheduleFiling; kind: "filing" }
        | { kind: "not_found" }
        | { kind: "pending" }
        | { kind: "unsupported"; reason: string };

/**
 * An `accession=` answer: its row; `pending` while the store is still filling; `unsupported` = an empty page naming
 * `meta.coverage.reason` (the API's way to say the filing's table could not be read); else `not_found` (an empty page
 * without a reason: no published outcome for that accession under this company — never claimed unreadable).
 */
export function debtScheduleAccessionOutcome(page: Pick<V2DebtSchedulesResponse, "data" | "meta">): DebtScheduleAccessionOutcome {
    const filing = page.data.at(0);

    if (filing) return { filing, kind: "filing" };

    const coverage = page.meta.coverage;

    if (coverage?.state === "pending") return { kind: "pending" };

    return coverage?.reason ? { kind: "unsupported", reason: coverage.reason } : { kind: "not_found" };
}

/**
 * The API's reason on an empty pending page of a company with no stored debt maturity outcome: the reads cover a
 * limited set of large US issuers, so for every other company this answer never changes — no polling.
 */
export const DEBT_SCHEDULE_NOT_COVERED_REASON = "debt_schedule_publication_missing";

export const DEBT_SCHEDULE_NOT_COVERED_TEXT = "Debt maturity schedules are read for a limited set of large US companies; this company is not covered yet.";

/** A page that says the company is outside the debt schedule coverage: pending, no rows, the not-covered reason. */
export function isDebtScheduleNotCovered(page: null | Pick<V2DebtSchedulesResponse, "data" | "meta"> | undefined): boolean {
    return Boolean(page && page.data.length === 0 && page.meta.coverage?.state === "pending" && page.meta.coverage.reason === DEBT_SCHEDULE_NOT_COVERED_REASON);
}

/** Interval of the re-reads of a pending debt schedule answer. */
export const DEBT_SCHEDULE_PENDING_REFETCH_MS = 30 * 1000;

/** Answers read while pending before the tab stops asking (5 minutes at 30 s). */
export const DEBT_SCHEDULE_PENDING_MAX_READS = 10;

/**
 * The refetch interval of a debt schedule read (list or accession) from its first page and how many answers it has
 * had: none unless pending, none for a company outside coverage, none after `DEBT_SCHEDULE_PENDING_MAX_READS`.
 */
export function debtSchedulePendingRefetch(page: null | Pick<V2DebtSchedulesResponse, "data" | "meta"> | undefined, reads: number): false | number {
    if (page?.meta.coverage?.state !== "pending" || isDebtScheduleNotCovered(page)) return false;

    return reads < DEBT_SCHEDULE_PENDING_MAX_READS ? DEBT_SCHEDULE_PENDING_REFETCH_MS : false;
}

/**
 * The accession a deep link must read on its own: the selected `report` when the list has answered without an error
 * (a failed list never fires a second read that fails the same way), does not hold it, and does not say the company is
 * outside coverage; else "" (idle).
 */
export function debtScheduleUnlistedAccession(
    filings: ReadonlyArray<Pick<V2DebtScheduleFiling, "accession">>,
    report: string | undefined,
    list: { error: unknown; firstPage: null | Pick<V2DebtSchedulesResponse, "data" | "meta"> | undefined; isLoading: boolean },
): string {
    if (!report || list.isLoading || list.error || isDebtScheduleNotCovered(list.firstPage)) return "";

    return filings.some(filing => filing.accession === report) ? "" : report;
}
