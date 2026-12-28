import type { ColumnDef } from "@tanstack/react-table";

import { Link } from "@tanstack/react-router";
import { RefreshCwIcon, XIcon } from "lucide-react";
import * as React from "react";

import type { FieldErrors } from "@/lib/alerts/alert-form";
import type {
    BulkExport,
    BulkExportDataset,
    BulkExportDateField,
    BulkExportFormat,
    BulkExportsResponse,
    BulkMetricsBasis,
    BulkSecExportDataset,
} from "@/lib/api/types";
import type { ScreenBasis, ScreenField } from "@/lib/screen/screen-state";
import type { BulkExportFormState, MetricsExportMode } from "@/lib/sec/bulk";

import { FieldShell } from "@/components/alerts/alert-form-view";
import { CompanyFilter } from "@/components/search/company-filter";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { DataTable } from "@/components/ui/data-table";
import { DateInput } from "@/components/ui/date-input";
import { DayRange } from "@/components/ui/day-range";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { FilterSelect } from "@/components/ui/filter-select";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/ui/section";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { StatusBadge } from "@/components/ui/status-badge";
import { SwitchControl } from "@/components/ui/switch-control";
import { TokenInput } from "@/components/ui/token-input";
import { formatBytes } from "@/lib/earnings/format";
import { DASH, formatDay, formatDayTimeShort, formatNumber } from "@/lib/format";
import { screenFieldName } from "@/lib/screen/screen-field-names";
import { createScreenColumn, fieldAllowsBasisPin, groupScreenFields, SCREEN_BASES, screenFieldGroup } from "@/lib/screen/screen-state";
import {
    BULK_EXPORT_DATASETS,
    DATE_FIELD_LABELS,
    DATE_FIELDS_BY_DATASET,
    DEFAULT_METRICS_ESTIMATE_ROWS,
    estimateMetricsCredits,
    EXPORT_STATUS_INFO,
    exportCoverageNotes,
    exportRowTitle,
    FILER_MEANING,
    FORMAT_LABELS,
    formatCredits,
    formatsForExportDataset,
    isExportDownloadable,
    isUpdateBaseCandidate,
    isUpdateBaseWithin60Days,
    MAX_UPDATE_BASE_AGE_DAYS,
    METRICS_EXPORT_MODE_LABELS,
    METRICS_EXPORT_MODES,
    metricsFieldSupportsHistory,
    NPORT_EXPORT_SCOPE_TEXT,
    takesFilers,
    updateOutcomeText,
    withDataset,
} from "@/lib/sec/bulk";
import { DATASET_LABELS } from "@/lib/sec/datasets";
import { ignoredCikTokens } from "@/lib/sec/ownership";
import { isV2GenuineEmpty } from "@/lib/sec/readiness";

import { BulkExportDownloadButton } from "./bulk-download-button";

/** What the company list means per SEC data set (the field's help). */
const COMPANY_MEANING: Record<BulkSecExportDataset, string> = {
    f13: "13F holdings of these issuers",
    f345: "the insider filings of these issuers",
    formd: "the Form D offerings of these issuers",
    nport: "N-PORT holdings of these issuers",
};

const DATASET_OPTIONS: Array<{ label: string; value: BulkExportDataset }> = BULK_EXPORT_DATASETS.map(dataset => ({
    label: DATASET_LABELS[dataset] ?? dataset,
    value: dataset,
}));

const BASIS_OPTIONS: Array<{ label: string; value: BulkMetricsBasis }> = [
    { label: "TTM", value: "ttm" },
    { label: "Annual", value: "annual" },
    { label: "Quarterly", value: "quarterly" },
];

const BASIS_LABELS: Record<BulkMetricsBasis, string> = {
    annual: "Annual",
    quarterly: "Quarterly",
    ttm: "TTM",
};

const MODE_OPTIONS: Array<{ label: string; value: MetricsExportMode }> = METRICS_EXPORT_MODES.map(mode => ({
    label: METRICS_EXPORT_MODE_LABELS[mode],
    value: mode,
}));

const FORMAT_TITLES: Record<BulkExportFormat, string> = {
    csv: "Plain CSV",
    csv_gz: "Gzip-compressed CSV",
    parquet: "Typed columns, for data frames and warehouses",
};

const fieldId = (key: string) => `bulk-export-${key.replace("_", "-")}`;

type PeriodChoice = "default" | ScreenBasis;

function buildMetricsFieldGroups(fields: ReadonlyArray<ScreenField>) {
    const grouped = new Map<string, Array<{ detail: string; label: string; value: string }>>();

    for (const field of groupScreenFields(fields)) {
        const group = screenFieldGroup(field.kind);

        const list = grouped.get(group) ?? [];

        list.push({
            detail: field.key,
            label: field.label || screenFieldName(field.key),
            value: field.key,
        });

        grouped.set(group, list);
    }

    return [...grouped.entries()].map(([label, options]) => ({ label, options }));
}

function pinOptionsForField(field: ScreenField | undefined, defaultBasis: ScreenBasis): Array<{ label: string; value: PeriodChoice }> {
    const supported = field?.supported_bases ?? SCREEN_BASES;

    const options: Array<{ label: string; value: PeriodChoice }> = [
        { label: `Default · ${BASIS_LABELS[defaultBasis]}`, value: "default" },
    ];

    for (const candidate of SCREEN_BASES) {
        if (supported.includes(candidate)) {
            options.push({ label: BASIS_LABELS[candidate], value: candidate });
        }
    }

    return options;
}

/**
 * The export form (pure): supports `"Metrics (all companies)"` (with searchable Screen field catalog picker,
 * `"All fields"`, mixed-period pins, period, mode, optional companies, delisted, format, estimate, and credit limit)
 * and the four SEC company exports. Every submission requires a positive `max_credits` ceiling.
 */
export function BulkExportForm({
    catalog = [],
    catalogLoading = false,
    errors,
    isPending,
    onChange,
    onSubmit,
    state,
}: {
    catalog?: ReadonlyArray<ScreenField>;
    catalogLoading?: boolean;
    errors: FieldErrors;
    isPending: boolean;
    onChange: (next: BulkExportFormState) => void;
    onSubmit: () => void;
    state: BulkExportFormState;
}) {
    const isMetrics = state.dataset === "metrics";

    const formatOptions: Array<{ label: string; title: string; value: BulkExportFormat }> = formatsForExportDataset(state.dataset).map(format => ({
        label: FORMAT_LABELS[format],
        title: FORMAT_TITLES[format],
        value: format,
    }));

    const dateFieldOptions: Array<{ label: string; value: BulkExportDateField }> = state.dataset === "metrics"
        ? []
        : DATE_FIELDS_BY_DATASET[state.dataset].map(field => ({ label: DATE_FIELD_LABELS[field], value: field }));

    const ignored = isMetrics ? [] : ignoredCikTokens(state.filer);

    const catalogByKey = React.useMemo(() => new Map(catalog.map(field => [field.key, field])), [catalog]);

    const eligibleFields = React.useMemo(
        () => catalog.filter(field => field.projectable && (state.metricsMode === "today" || metricsFieldSupportsHistory(field))),
        [catalog, state.metricsMode],
    );

    const pickerGroups = React.useMemo(() => buildMetricsFieldGroups(eligibleFields), [eligibleFields]);

    const estimatedRows = state.company.length > 0 ? state.company.length : DEFAULT_METRICS_ESTIMATE_ROWS;

    const estimatedColumnCount = state.allFields
        ? (eligibleFields.length > 0 ? eligibleFields.length : 465)
        : state.columns.length;

    const estimatedCredits = isMetrics ? estimateMetricsCredits(estimatedRows, estimatedColumnCount) : null;

    const addColumn = (fieldKey: string) => {
        if (!fieldKey) return;

        const field = catalogByKey.get(fieldKey);

        const defaultSupported = !field || field.kind === "identity" || field.supported_bases.includes(state.basis);

        const autoBasis = defaultSupported ? undefined : (field.default_basis ?? field.supported_bases[0]);

        const alreadyExact = state.columns.some(col => col.field === fieldKey && col.basis === autoBasis);

        if (alreadyExact) return;

        onChange({ ...state, allFields: false, columns: [...state.columns, createScreenColumn(fieldKey, autoBasis)] });
    };

    return (
        <form
            aria-label="Create a bulk export"
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(event) => {
                event.preventDefault();

                onSubmit();
            }}
        >
            <div className="grid gap-4 md:grid-cols-2">
                <FieldShell error={errors.dataset} htmlFor={fieldId("dataset")} label="Data set">
                    <FilterSelect aria-label="Data set" className="w-full" id={fieldId("dataset")} onValueChange={value => onChange(withDataset(state, value))} options={DATASET_OPTIONS} value={state.dataset} />
                </FieldShell>
                <FieldShell error={errors.format} label="Format">
                    <SegmentedButtons aria-label="Format" onChange={value => onChange({ ...state, format: value })} options={formatOptions} value={state.format} />
                </FieldShell>

                {state.dataset === "metrics"
                    ? (
                            <>
                                <FieldShell error={errors.basis} htmlFor={fieldId("basis")} label="Default period">
                                    <FilterSelect aria-label="Default period" className="w-full" id={fieldId("basis")} onValueChange={value => onChange({ ...state, basis: value })} options={BASIS_OPTIONS} value={state.basis} />
                                </FieldShell>
                                <FieldShell label="Mode">
                                    <SegmentedButtons aria-label="Export mode" onChange={value => onChange({ ...state, metricsMode: value })} options={MODE_OPTIONS} value={state.metricsMode} />
                                </FieldShell>

                                {state.metricsMode === "as_of" && (
                                    <FieldShell error={errors.as_of} help="Point-in-time New York filing day (one row per company)." htmlFor={fieldId("as_of")} label="As-of date">
                                        <DateInput className="w-full" id={fieldId("as_of")} onValueCommit={value => onChange({ ...state, asOf: value })} value={state.asOf} />
                                    </FieldShell>
                                )}

                                {state.metricsMode === "range" && (
                                    <FieldShell error={[errors.from, errors.to].filter(Boolean).join(" ") || undefined} help="New York filing days, inclusive (one row per company and filing)." label="Filing range">
                                        <DayRange from={state.from || undefined} labels={{ from: "From", to: "To" }} onChange={patch => onChange({ ...state, ...("from" in patch ? { from: patch.from ?? "" } : { to: patch.to ?? "" }) })} to={state.to || undefined} />
                                    </FieldShell>
                                )}

                                <FieldShell
                                    error={errors.columns}
                                    help={state.metricsMode === "today" ? "Pick up to 500 Screen fields (period pins preserved) or export all fields." : "Historical exports exclude fields without archive history (such as price-based and debt-maturity fields)."}
                                    label="Columns"
                                >
                                    <div className="flex flex-col gap-2">
                                        <div className="flex flex-wrap items-center gap-3">
                                            <SwitchControl
                                                checked={state.allFields}
                                                id={fieldId("all_fields")}
                                                label="All fields"
                                                onChange={allFields => onChange({ ...state, allFields })}
                                            />
                                            <span className="text-muted-foreground text-xs">
                                                {state.allFields ? `All fields (${eligibleFields.length > 0 ? eligibleFields.length : "every published"} supported fields)` : "Pick specific fields"}
                                            </span>
                                        </div>

                                        {!state.allFields && (
                                            <>
                                                <DropdownSelect
                                                    aria-label="Add metric column"
                                                    className="w-full"
                                                    disabled={catalogLoading}
                                                    groups={pickerGroups}
                                                    onValueChange={addColumn}
                                                    options={[]}
                                                    placeholder={catalogLoading ? "Loading fields…" : "Search and add a field…"}
                                                    searchable
                                                    value=""
                                                />
                                                {state.columns.length > 0 && (
                                                    <ul aria-label="Selected export columns" className="flex flex-wrap gap-1.5">
                                                        {state.columns.map((column) => {
                                                            const field = catalogByKey.get(column.field);

                                                            const label = field?.label ?? screenFieldName(column.field);

                                                            const allowsPin = field ? fieldAllowsBasisPin(field) : true;

                                                            return (
                                                                <li className="bg-card flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs" key={column.id}>
                                                                    <span className="font-medium">{label}</span>
                                                                    {allowsPin && (
                                                                        <DropdownSelect
                                                                            aria-label={`${label} period`}
                                                                            className="h-6 text-xs"
                                                                            onValueChange={(choice: PeriodChoice) => onChange({
                                                                                ...state,
                                                                                columns: state.columns.map(item =>
                                                                                    item.id === column.id
                                                                                        ? { ...item, basis: choice === "default" ? undefined : choice }
                                                                                        : item,
                                                                                ),
                                                                            })}
                                                                            options={pinOptionsForField(field, state.basis)}
                                                                            size="sm"
                                                                            value={column.basis ?? "default"}
                                                                        />
                                                                    )}
                                                                    <Button
                                                                        aria-label={`Remove ${label}`}
                                                                        onClick={() => onChange({ ...state, columns: state.columns.filter(item => item.id !== column.id) })}
                                                                        size="icon-xs"
                                                                        type="button"
                                                                        variant="ghost"
                                                                    >
                                                                        <XIcon className="size-3" />
                                                                    </Button>
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </FieldShell>

                                <FieldShell error={errors.company} help="Optional: leave blank for the whole universe, or pick up to 50 tickers or CIKs." htmlFor={fieldId("company")} label="Companies (optional)">
                                    <CompanyFilter id={fieldId("company")} onChange={company => onChange({ ...state, company })} placeholder="All companies (or pick up to 50)" value={state.company} />
                                </FieldShell>

                                <FieldShell label="Include delisted">
                                    <div className="flex min-h-8 items-center gap-2">
                                        <SwitchControl
                                            checked={state.includeDelisted}
                                            id={fieldId("include_delisted")}
                                            label="Include delisted"
                                            onChange={includeDelisted => onChange({ ...state, includeDelisted })}
                                        />
                                        <span className="text-muted-foreground text-xs">{state.includeDelisted ? "Included" : "Active companies only"}</span>
                                    </div>
                                </FieldShell>
                            </>
                        )
                    : (
                            <>
                                <FieldShell error={errors.company} help={`Tickers or CIKs, up to 50: ${COMPANY_MEANING[state.dataset]}.`} htmlFor={fieldId("company")} label="Companies">
                                    <CompanyFilter id={fieldId("company")} onChange={company => onChange({ ...state, company })} placeholder="Pick companies" value={state.company} />
                                </FieldShell>
                                {takesFilers(state.dataset)
                                    ? (
                                            <FieldShell
                                                error={errors.filer}
                                                help={ignored.length > 0 ? `Ignored (no CIK): ${ignored.join(", ")}` : `CIKs only, up to 50: ${FILER_MEANING[state.dataset]}.`}
                                                htmlFor={fieldId("filer")}
                                                label="Filer CIKs"
                                            >
                                                <TokenInput aria-invalid={Boolean(errors.filer)} aria-label="Filer CIKs" id={fieldId("filer")} onChange={filer => onChange({ ...state, filer })} placeholder="e.g. 102909" value={state.filer} />
                                            </FieldShell>
                                        )
                                    : (
                                            <FieldShell label="Filer CIKs">
                                                <p className="text-muted-foreground text-sm">A Form D export takes companies only.</p>
                                            </FieldShell>
                                        )}
                                <FieldShell error={errors.date_field} help="The date the range applies to." htmlFor={fieldId("date_field")} label="Date field">
                                    <FilterSelect aria-label="Date field" className="w-full" id={fieldId("date_field")} onValueChange={value => onChange({ ...state, dateField: value })} options={dateFieldOptions} value={state.dateField} />
                                </FieldShell>
                                <FieldShell error={[errors.from, errors.to].filter(Boolean).join(" ") || undefined} help="Both days inclusive, at most 3,660 days." label="Range">
                                    <DayRange from={state.from || undefined} labels={{ from: "From", to: "To" }} onChange={patch => onChange({ ...state, ...("from" in patch ? { from: patch.from ?? "" } : { to: patch.to ?? "" }) })} to={state.to || undefined} />
                                </FieldShell>
                            </>
                        )}

                <FieldShell
                    error={errors.max_credits}
                    help="Required ceiling: if the finished export costs more, you are charged nothing and no download starts."
                    htmlFor={fieldId("max_credits")}
                    label="Credit limit (max credits)"
                >
                    <Input
                        aria-invalid={Boolean(errors.max_credits)}
                        id={fieldId("max_credits")}
                        inputMode="numeric"
                        min={1}
                        onChange={event => onChange({ ...state, maxCredits: event.target.value })}
                        placeholder="e.g. 100"
                        type="number"
                        value={state.maxCredits}
                    />
                </FieldShell>
            </div>

            {isMetrics && estimatedCredits !== null && (
                <p className="text-muted-foreground text-sm" data-testid="metrics-credit-estimate">
                    {`Estimate: ~${formatCredits(estimatedCredits)} (1 credit per 1,000 values, min 5; based on ~${formatNumber(estimatedRows)} ${estimatedRows === 1 ? "company" : "companies"} × ${formatNumber(estimatedColumnCount)} ${estimatedColumnCount === 1 ? "column" : "columns"}). Final credits are shown once ready.`}
                </p>
            )}

            {state.dataset === "nport" && <p className="text-muted-foreground text-sm" data-testid="nport-scope-note">{NPORT_EXPORT_SCOPE_TEXT}</p>}

            {errors.form && <p className="text-destructive text-sm" role="alert">{errors.form}</p>}

            <div>
                <Button disabled={isPending} type="submit">{isPending ? "Creating…" : "Create export"}</Button>
            </div>
        </form>
    );
}

/** A CIK as typed by a person (no padding) for `/sec/$cik`. */
const plainCik = (cik: string) => String(Number(cik));

/** At most `max` CIK links, then "+N". */
function CikLinks({ ciks, label, max = 3 }: { ciks: ReadonlyArray<string>; label: string; max?: number }) {
    if (ciks.length === 0) return null;

    const shown = ciks.slice(0, max);

    return (
        <span className="text-xs">
            <span className="text-muted-foreground">{`${label}: `}</span>
            {shown.map((cik, index) => (
                <React.Fragment key={cik}>
                    {index > 0 && ", "}
                    <Link className="underline-offset-4 hover:underline" params={{ cik: plainCik(cik) }} to="/sec/$cik">{plainCik(cik)}</Link>
                </React.Fragment>
            ))}
            {ciks.length > max && ` +${ciks.length - max}`}
        </span>
    );
}

/** Scope / range cell text for either SEC or metrics exports. */
function scopeText(row: BulkExport): string {
    if (row.dataset === "metrics") {
        const basisText = row.basis ? BASIS_LABELS[row.basis] : "";

        if (row.kind === "update") return basisText ? `${basisText} · Changes` : "Changes";

        if (row.as_of) return `${basisText ? `${basisText} · ` : ""}As of ${formatDay(row.as_of)}`;

        if (row.from && row.to) return `${basisText ? `${basisText} · ` : ""}${formatDay(row.from)} – ${formatDay(row.to)}`;

        return basisText ? `${basisText} · Today` : "Today";
    }

    if (row.date_field && row.from && row.to) {
        return `${DATE_FIELD_LABELS[row.date_field]} · ${formatDay(row.from)} – ${formatDay(row.to)}`;
    }

    return DASH;
}

function ExportStatus({ row }: { row: BulkExport }) {
    const info = EXPORT_STATUS_INFO[row.status];

    return <StatusBadge label={info.label} reason={row.status === "failed" ? row.error_code : null} tone={info.tone} tooltip={info.meaning} />;
}

function ExportActions({
    approvedMaxCredits,
    now,
    onApprovedDownload,
    onRequestUpdate,
    row,
}: {
    approvedMaxCredits?: number;
    now: Date;
    onApprovedDownload?: (exportId: string) => void;
    onRequestUpdate?: (row: BulkExport) => void;
    row: BulkExport;
}) {
    const downloadable = isExportDownloadable(row, now);

    const updateCandidate = isUpdateBaseCandidate(row);

    const within60d = updateCandidate && isUpdateBaseWithin60Days(row, now);

    return (
        <div className="flex flex-wrap items-center gap-1.5">
            {downloadable
                ? (
                        <BulkExportDownloadButton
                            approvedMaxCredits={approvedMaxCredits}
                            credits={row.credits}
                            exportId={row.export_id}
                            filename={row.filename}
                            onApprovedDownload={onApprovedDownload}
                        />
                    )
                : (!updateCandidate && <span className="text-muted-foreground">{DASH}</span>)}
            {updateCandidate && onRequestUpdate && (
                <Button
                    disabled={!within60d}
                    onClick={() => onRequestUpdate(row)}
                    size="sm"
                    title={within60d ? "Fetch only rows that changed since this export" : `Updates are only available within ${MAX_UPDATE_BASE_AGE_DAYS} days; create a new full export.`}
                    type="button"
                    variant="outline"
                >
                    <RefreshCwIcon className="size-3.5" />
                    Get changes since this export
                </Button>
            )}
        </div>
    );
}

function exportColumns(
    onOpen: (exportId: string) => void,
    options: {
        approvedMaxCreditsById?: Readonly<Record<string, number>>;
        now: Date;
        onApprovedDownload?: (exportId: string) => void;
        onRequestUpdate?: (row: BulkExport) => void;
    },
): Array<ColumnDef<BulkExport>> {
    return [
        {
            cell: ({ row }) => (
                <button className="text-left tabular-nums underline-offset-4 hover:underline" onClick={() => onOpen(row.original.export_id)} title={`Details of ${row.original.export_id}`} type="button">
                    {formatDayTimeShort(row.original.created_at)}
                </button>
            ),
            header: "Created",
            id: "created_at",
        },
        {
            cell: ({ row }) => {
                const label = DATASET_LABELS[row.original.dataset] ?? row.original.dataset;

                const title = exportRowTitle(row.original, label);

                return (
                    <div className="flex max-w-80 flex-col gap-0.5">
                        <span className="font-medium">{title}</span>
                        <span className="text-muted-foreground text-xs">{`${row.original.dataset} · ${FORMAT_LABELS[row.original.format]}`}</span>
                        {row.original.kind === "update" && row.original.status === "ready" && (
                            <span className="text-muted-foreground text-xs" data-testid="update-counts">
                                {updateOutcomeText(row.original)}
                            </span>
                        )}
                        {exportCoverageNotes(row.original).map(note => <span className="text-muted-foreground text-xs" key={note}>{note}</span>)}
                    </div>
                );
            },
            header: "Data set",
            id: "dataset",
        },
        {
            cell: ({ row }) => (
                <div className="flex flex-col">
                    {row.original.dataset === "metrics" && row.original.company_ciks.length === 0
                        ? <span className="text-muted-foreground text-xs">All companies</span>
                        : (
                                <>
                                    <CikLinks ciks={row.original.company_ciks} label="Companies" />
                                    <CikLinks ciks={row.original.filer_ciks} label="Filers" />
                                </>
                            )}
                </div>
            ),
            header: "Subjects",
            id: "subjects",
        },
        { cell: ({ row }) => <span className="tabular-nums">{scopeText(row.original)}</span>, header: "Scope / range", id: "range" },
        { cell: ({ row }) => <ExportStatus row={row.original} />, header: "Status", id: "status" },
        { cell: ({ row }) => <span className="tabular-nums">{row.original.row_count === null ? DASH : formatNumber(row.original.row_count)}</span>, header: "Rows", id: "rows" },
        { cell: ({ row }) => <span className="tabular-nums">{row.original.credits === null ? DASH : formatCredits(row.original.credits)}</span>, header: "Credits", id: "credits" },
        { cell: ({ row }) => <span className="tabular-nums">{formatBytes(row.original.bytes)}</span>, header: "Size", id: "bytes" },
        { cell: ({ row }) => <span className="tabular-nums">{row.original.expires_at ? formatDayTimeShort(row.original.expires_at) : DASH}</span>, header: "Expires", id: "expires_at" },
        {
            cell: ({ row }) => (
                <ExportActions
                    approvedMaxCredits={options.approvedMaxCreditsById?.[row.original.export_id]}
                    now={options.now}
                    onApprovedDownload={options.onApprovedDownload}
                    onRequestUpdate={options.onRequestUpdate}
                    row={row.original}
                />
            ),
            header: "",
            id: "download",
        },
    ];
}

/**
 * The account's exports (pure but for Download writes), newest first.
 */
export function BulkExportsView({
    approvedMaxCreditsById,
    error,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    now,
    onApprovedDownload,
    onLoadMore,
    onOpen,
    onRequestUpdate,
    pages,
}: {
    approvedMaxCreditsById?: Readonly<Record<string, number>>;
    error: unknown;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    now?: Date;
    onApprovedDownload?: (exportId: string) => void;
    onLoadMore: () => void;
    onOpen: (exportId: string) => void;
    onRequestUpdate?: (row: BulkExport) => void;
    pages: ReadonlyArray<BulkExportsResponse>;
}) {
    const referenceNow = React.useMemo(() => now ?? new Date(), [now]);

    const columns = React.useMemo(
        () => exportColumns(onOpen, { approvedMaxCreditsById, now: referenceNow, onApprovedDownload, onRequestUpdate }),
        [approvedMaxCreditsById, onApprovedDownload, onOpen, onRequestUpdate, referenceNow],
    );

    if (error && pages.length === 0) return <SecReadinessNotice error={error} operationId="listBulkExports" title="Failed to load exports" />;

    const meta = pages.at(0)?.meta;

    return (
        <div className="flex flex-col gap-2">
            <SecReadinessNotice coverage={meta?.coverage} />
            <DataTable
                columns={columns}
                emptyIsGenuine={isV2GenuineEmpty(meta?.coverage)}
                emptyText="No exports yet: create one above."
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                isLoading={isLoading}
                onLoadMore={onLoadMore}
                operationId="listBulkExports"
                rows={pages.flatMap(page => page.data)}
            />
        </div>
    );
}

function DetailRow({ children, label }: { children: React.ReactNode; label: string }) {
    return (
        <div className="grid grid-cols-1 gap-0.5 border-b py-2 last:border-b-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">{children}</dd>
        </div>
    );
}

const cikList = (ciks: ReadonlyArray<string>) => (ciks.length > 0 ? ciks.map(plainCik).join(", ") : DASH);

/** One export in full (`GET /v1/bulk/exports/{export_id}`, the `?export=` detail): every field, coverage, Download, Update. */
export function BulkExportDetail({
    approvedMaxCredits,
    error,
    now,
    onApprovedDownload,
    onClose,
    onRequestUpdate,
    row,
}: {
    approvedMaxCredits?: number;
    error: unknown;
    now?: Date;
    onApprovedDownload?: (exportId: string) => void;
    onClose: () => void;
    onRequestUpdate?: (row: BulkExport) => void;
    row: BulkExport | null;
}) {
    const referenceNow = React.useMemo(() => now ?? new Date(), [now]);

    const close = (
        <Button aria-label="Close the export" onClick={onClose} size="icon-sm" type="button" variant="ghost">
            <XIcon />
        </Button>
    );

    if (!row) {
        return (
            <Section actions={close} aria-label="Export detail" title="Export detail">
                {error ? <SecReadinessNotice error={error} operationId="getBulkExport" title="Failed to load the export" /> : <p className="text-muted-foreground text-sm">Loading…</p>}
            </Section>
        );
    }

    const coverage = row.coverage;

    const label = DATASET_LABELS[row.dataset] ?? row.dataset;

    const title = row.kind === "update" && row.update_of ? `Update of ${row.update_of}` : `${label} export`;

    return (
        <Section
            actions={(
                <div className="flex flex-wrap items-center gap-2">
                    <ExportActions
                        approvedMaxCredits={approvedMaxCredits}
                        now={referenceNow}
                        onApprovedDownload={onApprovedDownload}
                        onRequestUpdate={onRequestUpdate}
                        row={row}
                    />
                    {close}
                </div>
            )}
            aria-label="Export detail"
            description={exportCoverageNotes(row).join(" ") || undefined}
            title={title}
        >
            <dl className="text-sm">
                <DetailRow label="Export id">
                    <span className="inline-flex items-center gap-1 font-mono text-xs">
                        {row.export_id}
                        <CopyButton label="Copy the export id" value={row.export_id} />
                    </span>
                </DetailRow>
                <DetailRow label="Status"><ExportStatus row={row} /></DetailRow>
                {row.kind && <DetailRow label="Kind">{row.kind === "update" ? `Update of ${row.update_of ?? DASH}` : "Full export"}</DetailRow>}
                {row.kind === "update" && (
                    <DetailRow label="Changes">{updateOutcomeText(row)}</DetailRow>
                )}
                {row.error_code && <DetailRow label="Error code">{row.error_code}</DetailRow>}
                <DetailRow label="Credits">{row.credits === null ? DASH : formatCredits(row.credits)}</DetailRow>
                {row.value_count !== null && <DetailRow label="Values">{formatNumber(row.value_count)}</DetailRow>}
                <DetailRow label="Companies">{row.dataset === "metrics" && row.company_ciks.length === 0 ? "All companies" : cikList(row.company_ciks)}</DetailRow>
                {row.dataset !== "metrics" && <DetailRow label="Filers">{cikList(row.filer_ciks)}</DetailRow>}
                <DetailRow label="Scope / range">{scopeText(row)}</DetailRow>
                {row.columns && row.columns.length > 0 && <DetailRow label="Columns">{row.columns.join(", ")}</DetailRow>}
                <DetailRow label="Format">{FORMAT_LABELS[row.format]}</DetailRow>
                <DetailRow label="Created">{formatDayTimeShort(row.created_at)}</DetailRow>
                <DetailRow label="Started">{row.started_at ? formatDayTimeShort(row.started_at) : DASH}</DetailRow>
                <DetailRow label="Finished">{row.finished_at ? formatDayTimeShort(row.finished_at) : DASH}</DetailRow>
                <DetailRow label="Expires">{row.expires_at ? formatDayTimeShort(row.expires_at) : DASH}</DetailRow>
                <DetailRow label="File">{row.filename ?? DASH}</DetailRow>
                <DetailRow label="Rows">{row.row_count === null ? DASH : formatNumber(row.row_count)}</DetailRow>
                <DetailRow label="Size">{formatBytes(row.bytes)}</DetailRow>
                <DetailRow label="SHA-256">
                    {row.sha256
                        ? (
                                <span className="inline-flex items-center gap-1 font-mono text-xs break-all">
                                    {row.sha256}
                                    <CopyButton label="Copy the SHA-256" value={row.sha256} />
                                </span>
                            )
                        : DASH}
                </DetailRow>
                <DetailRow label="Schema">{row.schema_version ?? DASH}</DetailRow>
                <DetailRow label="Covered">
                    {coverage ? `${formatDay(coverage.from)} – ${formatDay(coverage.through)} · releases ${coverage.releases.join(", ") || DASH}` : DASH}
                </DetailRow>
            </dl>
        </Section>
    );
}
