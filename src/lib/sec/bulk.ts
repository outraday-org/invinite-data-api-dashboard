import type { FieldErrors } from "@/lib/alerts/alert-form";
import type { StatusTone } from "@/lib/alerts/labels";
import type { BulkFilesQuery } from "@/lib/api/bulk-requests";
import type {
    BulkDownload,
    BulkExport,
    BulkExportDataset,
    BulkExportDateField,
    BulkExportFormat,
    BulkExportStatus,
    BulkFile,
    BulkFileDataset,
    BulkFileFormat,
    BulkFileKind,
    BulkMetricsBasis,
    BulkSecExportDataset,
    BulkSecExportFormat,
    CreateBulkExportRequest,
} from "@/lib/api/types";
import type { ScreenColumnDraft, ScreenField } from "@/lib/screen/screen-state";

import { problemFieldErrors } from "@/lib/alerts/alert-form";
import { ApiRequestError, errorDescription } from "@/lib/api/errors";
import { REDACTED } from "@/lib/api/request-meta";
import { MAX_COMPANIES } from "@/lib/company-list";
import { formatDay } from "@/lib/format";
import { DEBT_MATURITY_HISTORY_KEYS, projectionOutputKey, SCREEN_BASES, screenFieldHasHistory } from "@/lib/screen/screen-state";
import { parseCikList } from "@/lib/sec/ownership";
import { orderedWindow } from "@/lib/url-state";

/**
 * The pure rules of `/sec/datasets` "Bulk data": the tabs, the Files filters ↔ URL ↔ `GET /v1/bulk/files`,
 * the words of every contract enum, the export form (Metrics + SEC company exports) → `POST /v1/bulk/exports`,
 * incremental update rules (60-day bound, removal-only vs empty wording), credit estimation, refusals,
 * and signed download URL redaction.
 */

// ── Identifiers ──────────────────────────────────────────────────────────────────────────────────────────────────

const ULID_PATTERN = "[0-9A-HJKMNP-TV-Z]{26}";

/** A bulk file's id (`bf_` + ULID). */
export const BULK_FILE_ID_PATTERN = new RegExp(`^bf_${ULID_PATTERN}$`);

/** An export's id (`bx_` + ULID). */
export const BULK_EXPORT_ID_PATTERN = new RegExp(`^bx_${ULID_PATTERN}$`);

// ── Tabs ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** `?tab=` (absent = Files). */
export const BULK_TABS = ["files", "exports", "releases"] as const;

export type BulkTab = (typeof BULK_TABS)[number];

export const BULK_TAB_LABELS: Record<BulkTab, string> = { exports: "Exports", files: "Files", releases: "Releases" };

// ── Words of the contract's enums ────────────────────────────────────────────────────────────────────────────────

/** The eight SEC data sets of `GET /v1/bulk/files` (`BulkFile.dataset`). */
export const BULK_FILE_DATASETS = ["f13", "f345", "formd", "fsn", "icsc", "ncen", "nport", "rr"] as const satisfies ReadonlyArray<BulkFileDataset>;

/** The four parsed SEC data sets a company export reads. */
export const BULK_SEC_EXPORT_DATASETS = ["f13", "f345", "formd", "nport"] as const satisfies ReadonlyArray<BulkSecExportDataset>;

/** All five export data sets (`CreateBulkExportRequest.dataset`), with `metrics` first. */
export const BULK_EXPORT_DATASETS = ["metrics", "f13", "f345", "formd", "nport"] as const satisfies ReadonlyArray<BulkExportDataset>;

export const BULK_KINDS = ["parsed", "raw"] as const satisfies ReadonlyArray<BulkFileKind>;

export const KIND_LABELS: Record<BulkFileKind, string> = { parsed: "Parsed", raw: "Raw SEC file" };

/** Every format of `BulkFile.format` (the `?format=` values). */
export const BULK_FILE_FORMATS = ["zip", "csv", "csv_gz", "parquet"] as const satisfies ReadonlyArray<BulkFileFormat>;

export const FORMAT_LABELS: Record<BulkFileFormat, string> = { csv: "CSV", csv_gz: "CSV.gz", parquet: "Parquet", zip: "Zip" };

/** The formats of a kind: parsed files are `csv_gz` / `parquet`, raw files the SEC's `zip` (`icsc`: a bare `csv`). */
export const FORMATS_BY_KIND: Record<BulkFileKind, ReadonlyArray<BulkFileFormat>> = { parsed: ["csv_gz", "parquet"], raw: ["zip", "csv"] };

/** The Format picker's choices: the kind's formats, or all four without a kind. */
export function formatsOf(kind: BulkFileKind | undefined): ReadonlyArray<BulkFileFormat> {
    return kind ? FORMATS_BY_KIND[kind] : [...FORMATS_BY_KIND.parsed, ...FORMATS_BY_KIND.raw];
}

export const BULK_EXPORT_FORMATS = ["csv", "csv_gz", "parquet"] as const satisfies ReadonlyArray<BulkExportFormat>;

export const BULK_SEC_EXPORT_FORMATS = ["csv_gz", "parquet"] as const satisfies ReadonlyArray<BulkSecExportFormat>;

export function formatsForExportDataset(dataset: BulkExportDataset): ReadonlyArray<BulkExportFormat> {
    return dataset === "metrics" ? BULK_EXPORT_FORMATS : BULK_SEC_EXPORT_FORMATS;
}

export const BULK_METRICS_BASES = SCREEN_BASES satisfies ReadonlyArray<BulkMetricsBasis>;

export const METRICS_EXPORT_MODES = ["today", "as_of", "range"] as const;

export type MetricsExportMode = (typeof METRICS_EXPORT_MODES)[number];

export const METRICS_EXPORT_MODE_LABELS: Record<MetricsExportMode, string> = {
    as_of: "On a day",
    range: "Filing range",
    today: "Today",
};

export const BULK_EXPORT_DATE_FIELDS = [
    "filed_date",
    "period_of_report",
    "transaction_date",
    "first_sale_date",
    "report_date",
] as const satisfies ReadonlyArray<BulkExportDateField>;

export const DATE_FIELD_LABELS: Record<BulkExportDateField, string> = {
    filed_date: "Filed date",
    first_sale_date: "First sale date",
    period_of_report: "Period of report",
    report_date: "Report date",
    transaction_date: "Transaction date",
};

/** The dates a SEC data set's range may apply to; the first is the API's default (`filed_date`). */
export const DATE_FIELDS_BY_DATASET: Record<BulkSecExportDataset, ReadonlyArray<BulkExportDateField>> = {
    f13: ["filed_date", "period_of_report"],
    f345: ["filed_date", "transaction_date"],
    formd: ["filed_date", "first_sale_date"],
    nport: ["filed_date", "report_date"],
};

/** Whether a SEC data set takes a filer list (`filer` is not available for Form D or metrics). */
export const takesFilers = (dataset: BulkExportDataset): dataset is Exclude<BulkSecExportDataset, "formd"> =>
    dataset !== "formd" && dataset !== "metrics";

/** What a filer CIK means per SEC data set (the field's help). */
export const FILER_MEANING: Record<Exclude<BulkSecExportDataset, "formd">, string> = {
    f13: "the 13F manager",
    f345: "any reporting owner",
    nport: "the fund registrant",
};

export const EXPORT_STATUS_INFO: Record<BulkExportStatus, { label: string; meaning: string; tone: StatusTone }> = {
    expired: { label: "Expired", meaning: "Its file was deleted (24 hours after it finished); create the export again.", tone: "outline" },
    failed: { label: "Failed", meaning: "The export failed and has no file; its error code says why.", tone: "destructive" },
    queued: { label: "Queued", meaning: "Waiting for a worker; this list refreshes every 5 seconds.", tone: "secondary" },
    ready: { label: "Ready", meaning: "The file is ready to download until it expires (24 hours after finishing).", tone: "default" },
    running: { label: "Running", meaning: "Being written; this list refreshes every 5 seconds.", tone: "secondary" },
};

/** An export still to settle (the list and its detail refresh every 5 s while one is shown). */
export const isOpenExport = (row: Pick<BulkExport, "status">) => row.status === "queued" || row.status === "running";

/** A ready export whose file is not past its expiry (the hourly sweep may not have marked it `expired` yet). */
export function isExportDownloadable(row: Pick<BulkExport, "expires_at" | "status">, now: Date = new Date()) {
    return row.status === "ready" && (row.expires_at === null || new Date(row.expires_at).getTime() > now.getTime());
}

/** The sentence of an N-PORT export's narrower scope (`coverage.scope` set; shown in the form too). */
export const NPORT_EXPORT_SCOPE_TEXT = "N-PORT exports cover listed funds in full and unlisted funds as holders only (equity and fund shares). The period files on the Files tab hold every fund.";

/** The sentences under an export's row: why its range was cut and an N-PORT export's scope. */
export function exportCoverageNotes(row: Pick<BulkExport, "coverage" | "dataset">): Array<string> {
    const notes: Array<string> = [];

    const reason = row.coverage?.reason;

    if (reason === "before_postgres_window") notes.push("Older periods are available as raw SEC zips on the Files tab.");
    else if (reason === "capped_window") notes.push("The range was cut: a period date range reads the releases filed up to one year after its end.");
    else if (reason) notes.push(`The range was cut (${reason}).`);

    if (row.coverage?.scope) notes.push(NPORT_EXPORT_SCOPE_TEXT);

    return notes;
}

/** "2026q3 · Jul 1 – Sep 30, 2026" (the period key alone without coverage days). */
export function periodText(file: Pick<BulkFile, "coverage_end" | "coverage_start" | "period_key">) {
    if (!file.coverage_start || !file.coverage_end) return file.period_key;

    return `${file.period_key} · ${formatDay(file.coverage_start)} – ${formatDay(file.coverage_end)}`;
}

/** "Parsed · CSV.gz". */
export const kindFormatText = (file: Pick<BulkFile, "format" | "kind">) => `${KIND_LABELS[file.kind]} · ${FORMAT_LABELS[file.format]}`;

/** Format a credit count with singular/plural ("1 credit", "5 credits", "0 credits"). */
export const formatCredits = (credits: number) => `${credits.toLocaleString("en-US")} ${credits === 1 ? "credit" : "credits"}`;

// ── Metrics export estimation & updates ──────────────────────────────────────────────────────────────────────────

/** Default estimated universe size (companies) for full-file credit estimates when no company filter is set. */
export const DEFAULT_METRICS_ESTIMATE_ROWS = 5_500;

/** Minimum credits for any non-empty bulk export (1 credit per 1,000 values, minimum 5). */
export const MIN_EXPORT_CREDITS = 5;

/** Maximum age (days) of a base latest-metrics export for an incremental `update_of` export. */
export const MAX_UPDATE_BASE_AGE_DAYS = 60;

/** Maximum columns in a single `metrics` export request. */
export const MAX_METRICS_EXPORT_COLUMNS = 500;

/**
 * Estimates credits for a full `metrics` export: `max(5, ceil(rows * columns / 1000))`.
 * Returns `null` when either rows or columns is not positive.
 */
export function estimateMetricsCredits(rows: number, columns: number): null | number {
    if (!Number.isFinite(rows) || !Number.isFinite(columns) || rows <= 0 || columns <= 0) return null;

    return Math.max(MIN_EXPORT_CREDITS, Math.ceil((rows * columns) / 1000));
}

/** Whether a Screen field is eligible in historical (`as_of` / `range`) metrics exports (excludes the 6 debt maturity keys). */
export function metricsFieldSupportsHistory(field: Pick<ScreenField, "key" | "time_basis">): boolean {
    if (DEBT_MATURITY_HISTORY_KEYS.has(field.key)) return false;

    return screenFieldHasHistory(field);
}

/**
 * Whether an export can serve as the base for `"Get changes since this export"` (ignoring the 60-day age bound):
 * must be a `metrics` export of today's values (`as_of === null && from === null && to === null`) and finished
 * (`ready` or `expired`).
 */
export function isUpdateBaseCandidate(row: Pick<BulkExport, "as_of" | "dataset" | "from" | "status" | "to">): boolean {
    return row.dataset === "metrics"
        && (row.status === "ready" || row.status === "expired")
        && row.as_of === null
        && row.from === null
        && row.to === null;
}

/**
 * Whether a candidate base export is within the 60-day window (`snapshot_at ?? finished_at ?? created_at`).
 * Beyond 60 days, updates are disabled and the user must create a new full export.
 */
export function isUpdateBaseWithin60Days(
    row: Pick<BulkExport, "created_at" | "finished_at" | "snapshot_at">,
    now: Date = new Date(),
): boolean {
    const anchor = row.snapshot_at ?? row.finished_at ?? row.created_at;

    const timestamp = Date.parse(anchor);

    if (Number.isNaN(timestamp)) return false;

    return now.getTime() - timestamp <= MAX_UPDATE_BASE_AGE_DAYS * 86_400_000;
}

/**
 * Human summary of an update export's outcome once ready.
 * Never merges a removal-only update (`changed_rows === 0 && removed_rows > 0`) into `"No changes, 0 credits"`.
 */
export function updateOutcomeText(row: Pick<BulkExport, "changed_rows" | "credits" | "removed_rows">): string {
    const changed = row.changed_rows ?? 0;

    const removed = row.removed_rows ?? 0;

    const credits = row.credits;

    if (changed === 0 && removed === 0) {
        return credits === null ? "No changes" : `No changes, ${formatCredits(credits)}`;
    }

    if (changed === 0 && removed > 0) {
        const creditPart = credits === null ? "" : ` (${formatCredits(credits)})`;

        return `0 changed, ${removed.toLocaleString("en-US")} removed${creditPart} — apply this update to remove departed companies`;
    }

    const counts = `${changed.toLocaleString("en-US")} changed, ${removed.toLocaleString("en-US")} removed`;

    return credits === null ? counts : `${counts} · ${formatCredits(credits)}`;
}

/** Display title for an export row in the list: `"Update of <id>"` for updates so nobody mistakes one for a full file. */
export function exportRowTitle(row: Pick<BulkExport, "dataset" | "kind" | "update_of">, datasetLabel: string): string {
    if (row.kind === "update" && row.update_of) return `Update of ${row.update_of}`;

    return datasetLabel;
}

// ── Files filters (URL state) ────────────────────────────────────────────────────────────────────────────────────

/** `?dataset=&kind=&format=&from=&to=&superseded=true` of the Files tab. */
export type BulkFilesSearch = {
    dataset?: BulkFileDataset;
    format?: BulkFileFormat;
    from?: string;
    kind?: BulkFileKind;
    superseded?: boolean;
    to?: string;
};

/** The request of the Files filters (the cursor is the hook's page param, never a filter; a reversed range in order). */
export function bulkFilesQuery(search: BulkFilesSearch): Omit<BulkFilesQuery, "cursor" | "limit"> {
    const released = orderedWindow({ from: search.from, to: search.to });

    return {
        dataset: search.dataset,
        format: search.format && formatsOf(search.kind).includes(search.format) ? search.format : undefined,
        includeSuperseded: search.superseded === true ? true : undefined,
        kind: search.kind,
        releasedFrom: released.from,
        releasedTo: released.to,
    };
}

/** The filters set (the release day range counts once): the bar's "Reset filters" count. */
export const bulkFilesFilterCount = (search: BulkFilesSearch) =>
    [search.dataset, search.kind, search.format, search.from ?? search.to, search.superseded].filter(Boolean).length;

/** A changed kind keeps the format only when the new kind has it (raw `zip` never stays under "Parsed"). */
export function kindPatch(search: BulkFilesSearch, kind: BulkFileKind | undefined): Pick<BulkFilesSearch, "format" | "kind"> {
    return { format: search.format && formatsOf(kind).includes(search.format) ? search.format : undefined, kind };
}

/** The URL patch that clears every Files filter. */
export const CLEAR_FILES_FILTERS: BulkFilesSearch = { dataset: undefined, format: undefined, from: undefined, kind: undefined, superseded: undefined, to: undefined };

// ── Export form (Metrics + SEC company exports) ──────────────────────────────────────────────────────────────────

/** The form as typed: supports both `metrics` (full) and SEC company exports. */
export type BulkExportFormState = {
    allFields: boolean;
    asOf: string;
    basis: BulkMetricsBasis;
    columns: ReadonlyArray<ScreenColumnDraft>;
    company: Array<string>;
    dataset: BulkExportDataset;
    dateField: BulkExportDateField;
    filer: string;
    format: BulkExportFormat;
    from: string;
    includeDelisted: boolean;
    maxCredits: string;
    metricsMode: MetricsExportMode;
    to: string;
};

export const DEFAULT_MAX_CREDITS = "100";

export const emptyBulkExportForm = (dataset: BulkExportDataset = "metrics"): BulkExportFormState => ({
    allFields: false,
    asOf: "",
    basis: "ttm",
    columns: [],
    company: [],
    dataset,
    dateField: "filed_date",
    filer: "",
    format: dataset === "metrics" ? "csv" : "csv_gz",
    from: "",
    includeDelisted: false,
    maxCredits: DEFAULT_MAX_CREDITS,
    metricsMode: "today",
    to: "",
});

/** A changed data set adjusts format and date field to valid defaults for that set. */
export function withDataset(state: BulkExportFormState, dataset: BulkExportDataset): BulkExportFormState {
    const allowedFormats = formatsForExportDataset(dataset);

    const nextFormat = allowedFormats.includes(state.format)
        ? state.format
        : dataset === "metrics"
            ? "csv"
            : "csv_gz";

    const nextDateField = dataset === "metrics"
        ? "filed_date"
        : DATE_FIELDS_BY_DATASET[dataset].includes(state.dateField)
            ? state.dateField
            : "filed_date";

    return { ...state, dataset, dateField: nextDateField, format: nextFormat };
}

/** Parse a required positive integer credit ceiling (`max_credits`); returns null when invalid or <= 0. */
export function parsePositiveCredits(raw: string): null | number {
    const trimmed = raw.trim();

    if (!/^\d+$/.test(trimmed)) return null;

    const value = Number(trimmed);

    return Number.isSafeInteger(value) && value >= 1 ? value : null;
}

/** Serialize Screen column drafts (`ScreenColumnDraft`) into bulk `columns` tokens (`key` or `key@basis`). */
export function serializeMetricsColumns(columns: ReadonlyArray<ScreenColumnDraft>): Array<string> {
    return columns.map(column => projectionOutputKey(column));
}

/** Parse prefilled `columns` query tokens (`key` or `key@basis`) back into `ScreenColumnDraft` entries. */
export function parsePrefillColumns(raw: string | undefined): Array<ScreenColumnDraft> {
    if (!raw) return [];

    const out: Array<ScreenColumnDraft> = [];

    const seen = new Set<string>();

    for (const [index, part] of raw.split(",").entries()) {
        const token = part.trim();

        if (!token || seen.has(token)) continue;

        seen.add(token);

        const at = token.indexOf("@");

        if (at !== -1) {
            const field = token.slice(0, at);

            const suffix = token.slice(at + 1);

            if (field && (suffix === "ttm" || suffix === "annual" || suffix === "quarterly")) {
                out.push({ basis: suffix, field, id: `prefill-${index}-${token}` });
            }
        }
        else {
            out.push({ field: token, id: `prefill-${index}-${token}` });
        }
    }

    return out;
}

/** At most 3,660 days from `from` to `to` (the API's bound). */
export const MAX_EXPORT_DAYS = 3660;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/** At most 50 filer CIKs per company export (the API's bound). */
export const MAX_BULK_FILERS = 50;

/**
 * The form → the create body (pure), with the errors the API would answer (the same field keys as a 400's `param`).
 * Requires an explicit positive integer `max_credits` ceiling — never submits an unlimited request.
 */
export function toCreateBulkExportBody(state: BulkExportFormState): { body: CreateBulkExportRequest; errors: FieldErrors } {
    const errors: FieldErrors = {};

    const maxCredits = parsePositiveCredits(state.maxCredits);

    if (maxCredits === null) errors.max_credits = "Enter a positive whole number of credits.";

    if (state.company.length > MAX_COMPANIES) errors.company = `At most ${MAX_COMPANIES} companies.`;

    if (state.dataset === "metrics") {
        const tokens = state.allFields ? ["*"] : serializeMetricsColumns(state.columns);

        if (tokens.length === 0) errors.columns = "Pick at least one column or choose All fields.";
        else if (tokens.length > MAX_METRICS_EXPORT_COLUMNS) errors.columns = `At most ${MAX_METRICS_EXPORT_COLUMNS} columns.`;

        if (state.metricsMode === "as_of") {
            if (!DAY.test(state.asOf) || Number.isNaN(dayNumber(state.asOf))) errors.as_of = "Pick an as-of date.";
        }
        else if (state.metricsMode === "range") {
            if (!DAY.test(state.from) || Number.isNaN(dayNumber(state.from))) errors.from = "Pick the first day of the range.";

            if (!DAY.test(state.to) || Number.isNaN(dayNumber(state.to))) errors.to = "Pick the last day of the range.";
            else if (!errors.from) {
                const days = dayNumber(state.to) - dayNumber(state.from);

                if (days < 0) errors.to = "The last day is before the first day.";
            }
        }

        const body: CreateBulkExportRequest = {
            basis: state.basis,
            columns: tokens,
            dataset: "metrics",
            format: state.format,
            ...(state.metricsMode === "as_of" ? { as_of: state.asOf } : {}),
            ...(state.metricsMode === "range" ? { from: state.from, to: state.to } : {}),
            ...(state.company.length > 0 ? { company: state.company } : {}),
            ...(state.includeDelisted ? { include_delisted: true } : {}),
            max_credits: maxCredits ?? 1,
        };

        return { body, errors };
    }

    const allFilers = takesFilers(state.dataset) ? (parseCikList(state.filer, Number.POSITIVE_INFINITY) ?? []) : [];

    if (takesFilers(state.dataset) && state.filer.trim() !== "" && allFilers.length === 0) errors.filer = "No CIK in this list (digits only).";
    else if (allFilers.length > MAX_BULK_FILERS) errors.filer = `At most ${MAX_BULK_FILERS} filers.`;

    const filers = allFilers.slice(0, MAX_BULK_FILERS);

    if (state.company.length === 0 && filers.length === 0 && !errors.filer) errors.company = "Pick at least one company or enter a filer CIK.";

    if (!DAY.test(state.from) || Number.isNaN(dayNumber(state.from))) errors.from = "Pick the first day of the range.";

    if (!DAY.test(state.to) || Number.isNaN(dayNumber(state.to))) errors.to = "Pick the last day of the range.";
    else if (!errors.from) {
        const days = dayNumber(state.to) - dayNumber(state.from);

        if (days < 0) errors.to = "The last day is before the first day.";
        else if (days > MAX_EXPORT_DAYS) errors.to = `At most ${MAX_EXPORT_DAYS.toLocaleString("en-US")} days.`;
    }

    const secFormat: BulkSecExportFormat = state.format === "parquet" ? "parquet" : "csv_gz";

    const body: CreateBulkExportRequest = {
        dataset: state.dataset,
        date_field: state.dateField,
        format: secFormat,
        from: state.from,
        max_credits: maxCredits ?? 1,
        to: state.to,
        ...(state.company.length > 0 ? { company: state.company } : {}),
        ...(filers.length > 0 ? { filer: filers } : {}),
    };

    return { body, errors };
}

/** Build a validated incremental update export body (`update_of`), requiring a positive `max_credits` ceiling. */
export function buildMetricsUpdateBody(input: {
    format: BulkExportFormat;
    maxCredits: string;
    updateOf: string;
}): { body: CreateBulkExportRequest; errors: FieldErrors } {
    const errors: FieldErrors = {};

    const maxCredits = parsePositiveCredits(input.maxCredits);

    if (maxCredits === null) errors.max_credits = "Enter a positive whole number of credits.";

    if (!BULK_EXPORT_ID_PATTERN.test(input.updateOf)) errors.update_of = "Invalid base export id.";

    return {
        body: {
            dataset: "metrics",
            format: input.format,
            max_credits: maxCredits ?? 1,
            update_of: input.updateOf,
        },
        errors,
    };
}

const FORM_FIELDS = new Set(["as_of", "basis", "columns", "company", "dataset", "date_field", "filer", "format", "from", "include_delisted", "max_credits", "to", "update_of"]);

/** A 400's `param` → the form field (`company[3]` → `company`, `date_field`, …); anything else is the form's. */
export function bulkExportFieldKeyOf(param: null | string | undefined): null | string {
    if (!param) return null;

    const top = param.replace(/\[\d+\]$/, "");

    return FORM_FIELDS.has(top) ? top : null;
}

/** A refused create's problems on the form's fields (`param` and every `errors[]` entry), the rest under `form`. */
export const bulkExportFieldErrorsOf = (error: ApiRequestError): FieldErrors => problemFieldErrors(error, bulkExportFieldKeyOf);

// ── Refusals and the download URL ────────────────────────────────────────────────────────────────────────────────

/** "4 h 12 min" until the next 00:00 UTC (the daily caps' reset). */
export function untilUtcMidnight(now: Date): string {
    const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);

    const minutes = Math.max(1, Math.ceil((midnight - now.getTime()) / 60_000));

    const hours = Math.floor(minutes / 60);

    return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

/** Daily-cap 429 `limit` extension values that reset at 00:00 UTC (`open_exports` is concurrent, not daily). */
const DAILY_CAP_LIMITS = new Set(["bulk_bytes_per_day", "bulk_downloads_per_day", "bulk_exports_per_day"]);

/**
 * A refused download or create in words (the toast's description): a 429 of a daily cap (`extensions.limit`) names
 * the cap (the API's detail) and when it resets (00:00 UTC); the open-exports 429 and every other refusal say the
 * API's detail with its code and request id (`errorDescription`).
 */
export function bulkRefusalText(error: unknown, now: Date = new Date()): string {
    if (!(error instanceof ApiRequestError)) return error instanceof Error ? error.message : "The request failed.";

    const limit = typeof error.extensions.limit === "string" ? error.extensions.limit : null;

    if (error.status === 429 && limit !== null && DAILY_CAP_LIMITS.has(limit)) {
        return `${error.message.replace(/\.$/, "")}. It resets at 00:00 UTC, in ${untilUtcMidnight(now)}.`;
    }

    return errorDescription(error);
}

/**
 * Takes the signed `url` out of a download answer (in place): the answer no longer carries it,
 * so neither the cache nor the request panel can show it.
 */
export function takeDownloadUrl(answer: BulkDownload): null | string {
    const url = typeof answer.url === "string" && answer.url !== REDACTED ? answer.url : null;

    Reflect.deleteProperty(answer, "url");

    return url;
}
