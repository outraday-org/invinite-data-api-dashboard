import type { ColumnDef } from "@tanstack/react-table";

import type { MetricsListState } from "@/components/financial-metrics/metrics-list-body";
import type { V2DebtScheduleFiling, V2DebtSchedulePeriod, V2DebtSchedulesResponse, V2DebtScheduleTable } from "@/lib/api/types";
import type { DebtScheduleTotal } from "@/lib/financials/debt-schedule-totals";
import type { DebtScheduleAccessionOutcome, DebtScheduleStatus } from "@/lib/financials/debt-schedules";

import { FinancialsStateNotice } from "@/components/financial-metrics/metrics-list-body";
import { Badge } from "@/components/ui/badge";
import { tierLabel } from "@/components/ui/credit-hint";
import { DataTable } from "@/components/ui/data-table";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { Notice } from "@/components/ui/notice";
import { Section } from "@/components/ui/section";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useV2DebtScheduleFiling, useV2DebtSchedulesInfinite } from "@/lib/api/queries";
import { debtScheduleSummary } from "@/lib/financials/debt-schedule-totals";
import {
    DEBT_SCHEDULE_NOT_COVERED_TEXT,
    DEBT_SCHEDULE_STATUS_LABELS,
    DEBT_SCHEDULE_STATUS_MEANINGS,
    debtScheduleAccessionOutcome,
    debtScheduleAmountCell,
    debtScheduleBasisLabel,
    debtScheduleColumns,
    debtScheduleFilingLabel,
    debtScheduleReasonText,
    debtScheduleRowDepth,
    debtScheduleScopeLabel,
    debtScheduleSourceUrl,
    debtScheduleUnitText,
    debtScheduleUnlistedAccession,
    isDebtScheduleNotCovered,
    shiftDecimal,
} from "@/lib/financials/debt-schedules";
import { DASH, formatDay, formatInstant } from "@/lib/format";
import { PERIOD_CELL, STATEMENT_LABEL_CELL, STICKY_FIRST_CELL } from "@/lib/layout";
import { isV2GenuineEmpty } from "@/lib/sec/readiness";
import { cn } from "@/lib/utils";

import type { FinancialsTabProps } from "./financials-frame";

import { DebtScheduleChart } from "./debt-schedule-chart";
import { FinancialsFrame } from "./financials-frame";
import { useFinancialsSearch } from "./financials-search";

/** Filings per page: the contract's maximum, so the default ten-year window is one request. */
const DEBT_SCHEDULES_PAGE = 50;

const ALL = "all";

const PENDING_TITLE = "Debt schedules are being prepared — asked again every 30 s for a few minutes";

/** The forms a report filter lists. */
const REPORT_FORMS: Record<typeof ALL | V2DebtSchedulePeriod, string> = { all: "10-K and 10-Q", annual: "10-K", quarterly: "10-Q" };

const reportPeriodOptions: ReadonlyArray<{ label: string; title: string; value: typeof ALL | V2DebtSchedulePeriod }> = [
    { label: "All reports", title: "10-K and 10-Q filings", value: ALL },
    { label: "Annual", title: "10-K and 10-K/A", value: "annual" },
    { label: "Quarterly", title: "10-Q and 10-Q/A", value: "quarterly" },
];

const STATUS_BADGE_VARIANTS: Record<DebtScheduleStatus, "destructive" | "outline" | "secondary"> = {
    no_disclosure: "outline",
    partial: "outline",
    ready: "secondary",
    unsupported: "destructive",
};

/** A filing's status as a badge, its meaning as the title (never a colour alone). */
export function DebtScheduleStatusBadge({ status }: { status: DebtScheduleStatus }) {
    return (
        <Badge title={DEBT_SCHEDULE_STATUS_MEANINGS[status]} variant={STATUS_BADGE_VARIANTS[status]}>
            {DEBT_SCHEDULE_STATUS_LABELS[status]}
        </Badge>
    );
}

function SourceLink({ url }: { url: null | string | undefined }) {
    const href = debtScheduleSourceUrl(url);

    if (!href) return <span>{DASH}</span>;

    return (
        <a className="text-primary underline-offset-4 hover:underline" href={href} rel="noopener noreferrer" target="_blank" title="The filing's primary document on SEC EDGAR">
            Original filing ↗
        </a>
    );
}

/** One printed maturity table: rows as printed (indented under their parent, a filer's subtotal in bold), buckets as columns. */
export function DebtScheduleTableView({ status, table }: { status: V2DebtScheduleFiling["status"]; table: V2DebtScheduleTable }) {
    const columns = debtScheduleColumns(table);

    const summary = debtScheduleSummary(table, status);

    const unit = debtScheduleUnitText(table);

    const scope = debtScheduleScopeLabel(table.scope);

    return (
        <Section
            aria-label={scope}
            description={`${debtScheduleBasisLabel(table.basis)} · ${unit} · as of ${formatDay(table.as_of)}`}
            title={scope}
        >
            <DebtScheduleTotalLine total={summary.total} unit={unit} />
            <DebtScheduleChart bars={summary.bars} title={scope} unit={unit} />
            <Table aria-label={`${scope} maturities (${unit})`}>
                <TableHeader>
                    <TableRow>
                        <TableHead className={cn(STICKY_FIRST_CELL, STATEMENT_LABEL_CELL)}>{unit}</TableHead>
                        {columns.map(label => <TableHead className={PERIOD_CELL} key={label}>{label}</TableHead>)}
                    </TableRow>
                </TableHeader>
                <TableBody className="divide-y-0">
                    {table.rows.map((row, index) => {
                        const subtotal = row.kind === "reported_subtotal";

                        const label = row.label ?? "Amount";

                        return (
                            <TableRow className={cn("group border-b-0", subtotal && "border-border border-t font-semibold")} key={`${row.label ?? ""}:${index}`}>
                                <TableCell className={cn(STICKY_FIRST_CELL, STATEMENT_LABEL_CELL)} title={subtotal ? `${label} (the filer's subtotal)` : label}>
                                    <div className="truncate" style={{ paddingLeft: debtScheduleRowDepth(row, table.rows) * 12 }}>{label}</div>
                                </TableCell>
                                {columns.map((column) => {
                                    const bucket = row.buckets.find(candidate => candidate.label === column);

                                    if (!bucket) {
                                        return (
                                            <TableCell className={PERIOD_CELL} key={column} title="Not printed in this row">
                                                <span className="sr-only">Not printed</span>
                                            </TableCell>
                                        );
                                    }

                                    const cell = debtScheduleAmountCell(bucket, table);

                                    return <TableCell className={PERIOD_CELL} key={column} title={cell.title}>{cell.text}</TableCell>;
                                })}
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </Section>
    );
}

/** A table's total in its unit, exact ("Total 78,678 USD millions"), or why it has none. */
export function DebtScheduleTotalLine({ total, unit }: { total: DebtScheduleTotal; unit: string }) {
    if (total.kind === "none") return <p className="text-muted-foreground text-xs" data-testid="debt-schedule-total">{total.reason}</p>;

    return (
        <p className="flex flex-wrap items-baseline gap-x-2" data-testid="debt-schedule-total" title={`${shiftDecimal(total.amount, 0)} (exact, in the currency)`}>
            <span className="font-semibold">{`Total ${total.text}`}</span>
            <span className="text-muted-foreground text-xs">{unit}</span>
            {total.dashes && <span className="text-muted-foreground text-xs">· printed dashes (—) add no amount</span>}
        </p>
    );
}

/** The line under a filing's heading: filed, accession, the original document. */
function FilingMeta({ filing }: { filing: Pick<V2DebtScheduleFiling, "accession" | "filed_at" | "source_url"> }) {
    return (
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {filing.filed_at && <span>{`Filed ${formatInstant(filing.filed_at)}`}</span>}
            <span className="font-mono">{filing.accession}</span>
            <SourceLink url={filing.source_url} />
        </div>
    );
}

/** One filing's outcome: its status and, for ready / partial, the printed tables; no table is ever filled with zeros. */
export function DebtScheduleFilingView({ filing }: { filing: V2DebtScheduleFiling }) {
    const reason = debtScheduleReasonText(filing.reason);

    return (
        <div className="flex flex-col gap-4" data-testid="debt-schedule-filing">
            <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-section">{`${filing.form} · period ended ${formatDay(filing.period_end)}`}</h3>
                    <DebtScheduleStatusBadge status={filing.status} />
                </div>
                <FilingMeta filing={filing} />
            </div>
            {filing.status === "partial" && (
                <Notice badge={DEBT_SCHEDULE_STATUS_LABELS.partial} title="Read only in part" tone="warn">
                    {[DEBT_SCHEDULE_STATUS_MEANINGS.partial, reason].filter(Boolean).join(" ")}
                </Notice>
            )}
            {filing.status === "no_disclosure" && (
                <Notice badge={DEBT_SCHEDULE_STATUS_LABELS.no_disclosure} title="No maturity table in this filing">
                    {DEBT_SCHEDULE_STATUS_MEANINGS.no_disclosure}
                </Notice>
            )}
            {filing.status !== "no_disclosure" && filing.schedules.map((table, index) => (
                <DebtScheduleTableView key={`${table.scope}:${index}`} status={filing.status} table={table} />
            ))}
        </div>
    );
}

/** A filing read by accession whose table could not be read: said so, with the API's reason; never an empty table. */
export function DebtScheduleUnsupportedView({ accession, reason }: { accession: string; reason: string }) {
    return (
        <div className="flex flex-col gap-2" data-testid="debt-schedule-filing">
            <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-mono text-section">{accession}</h3>
                <DebtScheduleStatusBadge status="unsupported" />
            </div>
            <Notice badge={DEBT_SCHEDULE_STATUS_LABELS.unsupported} title="The maturity table of this filing could not be read" tone="warn">
                {debtScheduleReasonText(reason) ?? DEBT_SCHEDULE_STATUS_MEANINGS.unsupported}
            </Notice>
        </div>
    );
}

const reportColumns: Array<ColumnDef<V2DebtScheduleFiling>> = [
    { cell: ({ row }) => formatDay(row.original.period_end), header: "Period end", id: "period_end" },
    { accessorKey: "form", header: "Form" },
    { cell: ({ row }) => <DebtScheduleStatusBadge status={row.original.status} />, header: "Status", id: "status" },
    { cell: ({ row }) => (row.original.status === "no_disclosure" ? DASH : String(row.original.schedules.length)), header: "Tables", id: "tables" },
    { cell: ({ row }) => (row.original.filed_at ? formatDay(row.original.filed_at) : DASH), header: "Filed", id: "filed_at" },
    { cell: ({ row }) => <SourceLink url={row.original.source_url} />, header: "Source", id: "source_url" },
];

/** What the selected filing shows: a listed row, or the `accession=` read of a filing the list does not hold. */
export type DebtScheduleSelection
    = | { error: unknown; isLoading: boolean; kind: "accession"; accession: string; outcome: DebtScheduleAccessionOutcome | null }
        | { filing: V2DebtScheduleFiling; kind: "listed" }
        | { kind: "none" };

/**
 * The tab's content (pure): the list's state (plan gate, not covered, reads switched off, pending, partial), the
 * selected filing, then every loaded report with its status (a click selects it) and "Load more".
 */
export function DebtSchedulesView({
    onSelect,
    pages,
    reportPeriod,
    selection,
    state,
    ticker,
}: {
    onSelect: (accession: string) => void;
    pages: ReadonlyArray<V2DebtSchedulesResponse>;
    reportPeriod?: V2DebtSchedulePeriod;
    selection: DebtScheduleSelection;
    state: MetricsListState;
    ticker: string;
}) {
    const { error, hasNextPage, isFetchingNextPage, isLoading, onLoadMore } = state;

    const listError = error ? <FinancialsStateNotice error={error} pendingTitle={PENDING_TITLE} title={pages.length > 0 ? "Failed to load more reports" : "Failed to load debt schedules"} /> : null;

    const filings = pages.flatMap(page => page.data);

    const coverage = pages.at(0)?.meta.coverage;

    if (error && pages.length === 0 && selection.kind !== "accession") {
        return listError;
    }

    if (isLoading && pages.length === 0 && selection.kind !== "accession") return <Skeleton className="h-64 w-full" />;

    // A company outside the coverage: one plain notice, no report table (the answer never changes, nothing is polled).
    if (filings.length === 0 && isDebtScheduleNotCovered(pages.at(0))) {
        return (
            <Notice badge="Coverage" title="Not covered">
                {DEBT_SCHEDULE_NOT_COVERED_TEXT}
            </Notice>
        );
    }

    return (
        <div className="flex flex-col gap-8">
            <FinancialsStateNotice coverage={coverage} pendingTitle={PENDING_TITLE} title="Failed to load debt schedules" />
            {selection.kind === "listed" && <DebtScheduleFilingView filing={selection.filing} />}
            {selection.kind === "accession" && <AccessionSelection selection={selection} />}
            <Section
                aria-label="Reports"
                description={`Each ${REPORT_FORMS[reportPeriod ?? ALL]} filing of the last ten years with a published outcome, newest report first.`}
                title="Reports"
            >
                <DataTable
                    columns={reportColumns}
                    emptyIsGenuine={isV2GenuineEmpty(coverage)}
                    emptyText={`No ${REPORT_FORMS[reportPeriod ?? ALL]} filing with a published debt maturity outcome in the last ten years.`}
                    errorState={listError}
                    exportConfig={{ dataset: "debt-schedules", scope: ticker }}
                    getRowId={filing => filing.accession}
                    hasNextPage={hasNextPage}
                    isFetchingNextPage={isFetchingNextPage}
                    isLoading={isLoading && pages.length === 0}
                    onLoadMore={onLoadMore}
                    onRowClick={filing => onSelect(filing.accession)}
                    operationId="listDebtSchedules"
                    rowClassName={filing => (selection.kind === "listed" && selection.filing.accession === filing.accession ? "bg-muted" : undefined)}
                    rows={filings}
                    rowSelected={filing => selection.kind === "listed" && selection.filing.accession === filing.accession}
                />
            </Section>
        </div>
    );
}

function AccessionSelection({ selection }: { selection: Extract<DebtScheduleSelection, { kind: "accession" }> }) {
    if (selection.error) return <FinancialsStateNotice error={selection.error} pendingTitle={PENDING_TITLE} title="Failed to load this filing" />;

    if (selection.isLoading || !selection.outcome) return <Skeleton className="h-32 w-full" />;

    const { outcome } = selection;

    if (outcome.kind === "filing") return <DebtScheduleFilingView filing={outcome.filing} />;

    if (outcome.kind === "pending") return <FinancialsStateNotice coverage={{ state: "pending" }} pendingTitle={PENDING_TITLE} title="Failed to load this filing" />;

    if (outcome.kind === "not_found") {
        return (
            <Notice title="No published debt maturity outcome for this filing">
                {`${selection.accession} is no 10-K or 10-Q of this company with a published outcome yet.`}
            </Notice>
        );
    }

    return <DebtScheduleUnsupportedView accession={selection.accession} reason={outcome.reason} />;
}

/**
 * The tab's selected filing: `report` when the loaded list holds it, else that filing read by accession (a deep link,
 * an older or unlisted filing); without `report` the newest loaded filing.
 */
export function debtScheduleSelection(
    filings: ReadonlyArray<V2DebtScheduleFiling>,
    report: string | undefined,
    read: { data: null | undefined | V2DebtSchedulesResponse; error: unknown; isLoading: boolean },
): DebtScheduleSelection {
    if (!report) {
        const newest = filings.at(0);

        return newest ? { filing: newest, kind: "listed" } : { kind: "none" };
    }

    const listed = filings.find(filing => filing.accession === report);

    if (listed) return { filing: listed, kind: "listed" };

    return { accession: report, error: read.error, isLoading: read.isLoading, kind: "accession", outcome: read.data ? debtScheduleAccessionOutcome(read.data) : null };
}

/** The page body of the Financials route's tab (`/$ticker/financials?view=debt-schedules`). */
export function DebtSchedulesFinancials({ tabs, ticker }: FinancialsTabProps) {
    const [search, update] = useFinancialsSearch();

    const reportPeriod = search.reportPeriod;

    // `/v1/financials/debt-schedules?company=<ticker>[&period=annual|quarterly]&limit=50`, newest report first.
    const list = useV2DebtSchedulesInfinite({ company: ticker, limit: DEBT_SCHEDULES_PAGE, period: reportPeriod });

    const pages = list.data?.pages ?? [];

    const filings = pages.flatMap(page => page.data);

    // A selected filing the loaded list lacks is read by accession — only once the list has answered without an error
    // (no duplicate charge, a 403 said once) and not for a company outside coverage.
    const listSettled = !list.isLoading && !list.error;

    const unlisted = debtScheduleUnlistedAccession(filings, search.report, { error: list.error, firstPage: pages.at(0), isLoading: list.isLoading });

    const read = useV2DebtScheduleFiling(ticker, unlisted);

    // A failed list or a company outside coverage selects nothing more: the list's own notice says it once.
    const listOnly = Boolean(list.error) || isDebtScheduleNotCovered(pages.at(0));

    const selection = listOnly && !filings.some(filing => filing.accession === search.report)
        ? { kind: "none" as const }
        : debtScheduleSelection(filings, search.report, { data: read.data, error: read.error, isLoading: read.isLoading || (Boolean(search.report) && !listSettled) });

    const selectedAccession = selection.kind === "listed" ? selection.filing.accession : search.report;

    const choices = filings.map(filing => ({ label: debtScheduleFilingLabel(filing), value: filing.accession }));

    const reportOptions = selectedAccession && !filings.some(filing => filing.accession === selectedAccession)
        ? [{ label: `${selectedAccession} (by accession)`, value: selectedAccession }, ...choices]
        : choices;

    const tier = tierLabel("listDebtSchedules");

    return (
        <FinancialsFrame
            activeCount={search.report ? 1 : 0}
            description={`Debt maturities as printed in each 10-K and 10-Q: the filing's own buckets, unit and status${tier ? ` (${tier})` : ""}.`}
            filters={null}
            onReset={() => update({ report: undefined })}
            tabs={tabs}
            what={(
                <>
                    <SegmentedButtons
                        aria-label="Reports"
                        onChange={value => update({ report: undefined, reportPeriod: value === ALL ? undefined : value })}
                        options={reportPeriodOptions}
                        value={reportPeriod ?? ALL}
                    />
                    <DropdownSelect
                        aria-label="Report"
                        className="w-[min(100%,22rem)]"
                        disabled={reportOptions.length === 0}
                        onValueChange={accession => update({ report: accession })}
                        options={reportOptions}
                        placeholder={list.isLoading ? "Loading reports…" : "No report"}
                        value={selectedAccession}
                    />
                </>
            )}
        >
            <DebtSchedulesView
                onSelect={accession => update({ report: accession })}
                pages={pages}
                reportPeriod={reportPeriod}
                selection={selection}
                state={{
                    error: list.error,
                    hasNextPage: list.hasNextPage,
                    isFetchingNextPage: list.isFetchingNextPage,
                    isLoading: list.isLoading,
                    onLoadMore: () => void list.fetchNextPage(),
                }}
                ticker={ticker}
            />
        </FinancialsFrame>
    );
}
