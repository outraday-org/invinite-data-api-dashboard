import * as React from "react";

import type { PointInTime } from "@/lib/api/financial-history";
import type { AsReportedPageScope } from "@/lib/api/queries";
import type { V2FactQuality, V2StatementPeriod } from "@/lib/api/types";
import type { StatementColumn, StatementLine } from "@/lib/financials/statements";

import { ExportMenu } from "@/components/api/export-menu";
import { PeriodTableFrame } from "@/components/financial-metrics/metrics-list-body";
import { ChartRowButton, hasChartValues, MetricChartDialog } from "@/components/metric-chart/metric-chart-dialog";
import { useChartSelection } from "@/components/metric-chart/use-chart-selection";
import { MetricCatalogLink } from "@/components/reference/metric-catalog-link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { exportHistory, pointInTimeLabel } from "@/lib/financials/history-display";
import { statementExportRows } from "@/lib/financials/statements";
import { PERIOD_CELL, STATEMENT_LABEL_CELL, STICKY_FIRST_CELL } from "@/lib/layout";
import { cn, formatNumberEnCompact, formatPercentCompact } from "@/lib/utils";

import type { AsReportedExplainTarget } from "./as-reported-explain-dialog";
import type { ExplainTarget } from "./fact-explain-dialog";
import type { FiledValuesDialogTarget } from "./filed-values";
import type { VisibleQualityFlags } from "./formula-breakdown";

import { AsReportedExplainDialog } from "./as-reported-explain-dialog";
import { FactExplainDialog } from "./fact-explain-dialog";
import { FiledValuesDialog, filedValuesTarget } from "./filed-values";
import {
    proofStatusLabel,
    QualityCellMarker,
    qualityLabel,
    QualityLegend,
    reasonCodeText,
    sourceKindLabel,
} from "./formula-breakdown";
import { PeriodHeadLabel } from "./period-head";
import { formatFlatCellValue, resolveReportedUnitKind } from "./reported-format";

const formatterOf = (id: string) => (id === "is_effective_tax_rate" ? formatPercentCompact : formatNumberEnCompact);

/** A cell's tooltip: canonical quality, source kind, proof availability, reason codes, unit and filing. */
function cellTitle(cell: NonNullable<StatementLine["values"][number]>, isSummaryWithoutExplain: boolean) {
    const parts = [
        qualityLabel(cell.quality),
        sourceKindLabel(cell.sourceKind),
        cell.proofStatus !== "complete" ? proofStatusLabel(cell.proofStatus) : null,
        cell.reasonCodes.length > 0 ? cell.reasonCodes.map(reasonCodeText).join("; ") : null,
        cell.unit ? `Unit: ${cell.unit}` : null,
        cell.accession ? `Filing ${cell.accession}` : null,
        isSummaryWithoutExplain ? "Switch to Detailed view for full formula proof" : null,
    ].filter(Boolean);

    return parts.length > 0 ? parts.join("\n") : undefined;
}

/**
 * The flat statement table of the summary / detailed views: one line per metric / concept, one column per period
 * (newest first). Every numeric cell displays its canonical quality indicator (`◇` Calculated, `≈` Estimated,
 * `?` Unknown quality; none on directly Reported or empty cells) with accessible descriptions and a conditional
 * legend while keeping chart and export values numeric.
 *
 * A detailed value is a button ("Explain this number" without charting the line) bound to the active cutoff `reportedScope`:
 * a standardized one by its fact id (`/v1/facts/{id}`), an as-reported one from the fact itself. In `filedValues`
 * (as-reported summary), only directly reported (`quality === "reported"`) cells open "Filed values".
 */
export function FinancialsFlatTable({ cik = null, columns, filedValues = false, lines, pointInTime, reportedScope, rows, toolbar }: {
    cik?: null | string;
    columns: Array<StatementColumn>;
    filedValues?: boolean;
    lines: Array<StatementLine>;
    pointInTime?: null | PointInTime;
    reportedScope?: AsReportedPageScope;
    rows?: ReadonlyArray<V2StatementPeriod>;
    toolbar?: React.ReactNode;
}) {
    const tableId = React.useId();

    const calculatedDescriptionId = `${tableId}-calculated`;

    const estimatedDescriptionId = `${tableId}-estimated`;

    const unknownDescriptionId = `${tableId}-unknown`;

    const chartable = (line: StatementLine) => hasChartValues(columns.map((_, index) => line.values[index]?.value));

    const [selected, setSelected] = useChartSelection(lines.filter(chartable), line => line.id);

    const [explaining, setExplaining] = React.useState<ExplainTarget | null>(null);

    const [explainingReported, setExplainingReported] = React.useState<AsReportedExplainTarget | null>(null);

    const [filed, setFiled] = React.useState<null | { open: boolean; target: FiledValuesDialogTarget }>(null);

    const selection = exportHistory(pointInTime);

    const canExport = filedValues || selection !== undefined;

    const exportRows = React.useMemo(() => canExport ? statementExportRows(lines, columns) : [], [canExport, columns, lines]);

    const visibleQuality = React.useMemo<VisibleQualityFlags>(() => {
        const flags: VisibleQualityFlags = { calculated: false, estimated: false, unknown: false };

        for (const line of lines) {
            for (const cell of line.values) {
                if (!cell) continue;

                if (cell.quality === "calculated") flags.calculated = true;
                else if (cell.quality === "estimated") flags.estimated = true;
                else if (cell.quality === null) flags.unknown = true;
            }
        }

        return flags;
    }, [lines]);

    const qualityDescIdOf = (quality: V2FactQuality): null | string => {
        if (quality === "calculated") return calculatedDescriptionId;

        if (quality === "estimated") return estimatedDescriptionId;

        if (quality === null) return unknownDescriptionId;

        return null;
    };

    const hasLegend = visibleQuality.calculated || visibleQuality.estimated || visibleQuality.unknown;

    const effectiveToolbar = hasLegend || toolbar
        ? (
                <>
                    <QualityLegend flags={visibleQuality} />
                    {toolbar}
                </>
            )
        : undefined;

    return (
        <>
            {visibleQuality.calculated && <span className="sr-only" id={calculatedDescriptionId}>Calculated</span>}
            {visibleQuality.estimated && <span className="sr-only" id={estimatedDescriptionId}>Estimated</span>}
            {visibleQuality.unknown && <span className="sr-only" id={unknownDescriptionId}>Unknown quality</span>}
            <PeriodTableFrame
                actions={canExport && (
                    <ExportMenu config={{ dataset: reportedScope?.statement ?? (filedValues ? "as-reported" : "standardized"), scope: reportedScope?.company ?? cik ?? "financials", selection }} failed={false} hasNextPage={false} isFetchingNextPage={false} rows={exportRows} />
                )}
                toolbar={effectiveToolbar}
            >
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className={cn(STICKY_FIRST_CELL, STATEMENT_LABEL_CELL)}>Metric</TableHead>
                            {columns.map(column => (
                                <TableHead className={PERIOD_CELL} key={column.label} title={column.title}>
                                    <PeriodHeadLabel label={column.label} note={column.preliminaryNote} preliminary={column.preliminary} />
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y-0">
                        {lines.map((line, rowIndex) => {
                            const canChart = chartable(line);

                            return (
                                <TableRow
                                    className={cn("group", canChart ? "clickable-financial-row" : "hover:bg-transparent")}
                                    key={line.id}
                                    onClick={canChart ? () => setSelected(line) : undefined}
                                >
                                    <TableCell className={cn(STICKY_FIRST_CELL, !canChart && "group-hover:bg-background", STATEMENT_LABEL_CELL)}>
                                        <div className="flex min-w-0 items-center gap-1">
                                            <div className="min-w-0 flex-1 truncate" title={line.title ?? line.label}>{line.label}</div>
                                            {!filedValues && <MetricCatalogLink label={line.label} metricId={line.id} />}
                                            {canChart && <ChartRowButton label={line.label} onOpen={() => setSelected(line)} />}
                                        </div>
                                    </TableCell>
                                    {columns.map((column, index) => {
                                        const cell = line.values[index];

                                        const concept = line.concept ?? line.id;

                                        // The value's own filer (filing links); reads by company ask with the page's
                                        // ticker, because an earlier CIK of the company is not listed any more.
                                        const columnCik = column.cik ?? cik;

                                        const company = reportedScope?.company ?? columnCik;

                                        // Only a directly reported as-reported summary value opens its filed values.
                                        const vintages = filedValues && cell && cell.quality === "reported" && !cell.factId && !cell.reported
                                            ? filedValuesTarget(company, concept, column.periodEnd, column.periodStart ?? null, line.dimensions)
                                            : null;

                                        const valueId = `${tableId}-v-${rowIndex}-${index}`;

                                        const qualityDescId = cell ? qualityDescIdOf(cell.quality) : null;

                                        const showMarker = Boolean(cell && cell.quality !== "reported");

                                        const text = cell ? formatFlatCellValue(line.id, cell) : null;

                                        return (
                                            <TableCell className={PERIOD_CELL} key={`${line.id}:${column.label}`}>
                                                {cell?.factId || cell?.reported
                                                    ? (
                                                            <button
                                                                aria-describedby={qualityDescId ? `${valueId} ${qualityDescId}` : undefined}
                                                                aria-label={`Explain ${line.label}, ${column.label}`}
                                                                className="tabular-nums rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                                                                onClick={(event) => {
                                                                    event.stopPropagation();

                                                                    const period = `${line.label} · ${column.label}`;

                                                                    if (cell.factId) {
                                                                        setExplaining({
                                                                            accession: cell.accession ?? null,
                                                                            displayedText: text,
                                                                            factId: cell.factId,
                                                                            formula: cell.formula ?? null,
                                                                            htmlTagId: cell.htmlTagId ?? null,
                                                                            period,
                                                                            quality: cell.quality,
                                                                            scope: reportedScope,
                                                                        });
                                                                    }
                                                                    else if (cell.reported) {
                                                                        setExplainingReported({
                                                                            cik: columnCik,
                                                                            concept,
                                                                            dimensions: line.dimensions,
                                                                            displayedText: text,
                                                                            fact: cell.reported,
                                                                            memberKey: line.dimensions ? line.id : undefined,
                                                                            period,
                                                                            rows,
                                                                            scope: reportedScope,
                                                                            vintages: filedValuesTarget(company, concept, column.periodEnd, column.periodStart ?? null, line.dimensions),
                                                                        });
                                                                    }
                                                                }}
                                                                title={[cellTitle(cell, false), "Click: explain this number"].filter(Boolean).join("\n")}
                                                                type="button"
                                                            >
                                                                <span id={qualityDescId ? valueId : undefined}>{text}</span>
                                                                {showMarker && <QualityCellMarker quality={cell.quality} />}
                                                            </button>
                                                        )
                                                    : cell && vintages
                                                        ? (
                                                                <button
                                                                    aria-describedby={qualityDescId ? `${valueId} ${qualityDescId}` : undefined}
                                                                    aria-label={`Filed values of ${line.label}, ${column.label}`}
                                                                    className="tabular-nums rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                                                                    onClick={(event) => {
                                                                        event.stopPropagation();

                                                                        setFiled({ open: true, target: { ...vintages, title: `${line.label} · ${column.label}` } });
                                                                    }}
                                                                    title={[cellTitle(cell, false), "Click: every filing that stated this value"].filter(Boolean).join("\n")}
                                                                    type="button"
                                                                >
                                                                    <span id={qualityDescId ? valueId : undefined}>{text}</span>
                                                                    {showMarker && <QualityCellMarker quality={cell.quality} />}
                                                                </button>
                                                            )
                                                        : cell
                                                            ? (
                                                                    <span
                                                                        aria-describedby={qualityDescId ? `${valueId} ${qualityDescId}` : undefined}
                                                                        className="tabular-nums"
                                                                        title={cellTitle(cell, true)}
                                                                    >
                                                                        <span id={qualityDescId ? valueId : undefined}>{text}</span>
                                                                        {showMarker && <QualityCellMarker quality={cell.quality} />}
                                                                    </span>
                                                                )
                                                            : <span className="tabular-nums">—</span>}
                                            </TableCell>
                                        );
                                    })}
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </PeriodTableFrame>
            <MetricChartDialog
                currencies={selected
                    ? [...new Set(
                            selected.values.flatMap((cell, index) => {
                                if (!cell) return [];

                                const unitKind = resolveReportedUnitKind({
                                    concept: selected.concept ?? selected.id,
                                    currency: cell.currency,
                                    unit: cell.unit,
                                    unit_kind: cell.unitKind,
                                });

                                if (unitKind !== "monetary" && unitKind !== "per_share") return [];

                                const currency = cell.currency?.trim() || rows?.[index]?.currency?.trim() || "";

                                return currency ? [currency.toUpperCase()] : [];
                            }),
                        )]
                    : undefined}
                data={selected ? columns.map((column, index) => ({ period: column.label, value: selected.values[index]?.value })) : []}
                description={pointInTimeLabel(pointInTime)}
                formatValue={selected ? formatterOf(selected.id) : undefined}
                metricLabel={selected?.label ?? ""}
                onOpenChange={(open) => {
                    if (!open) setSelected(null);
                }}
                open={Boolean(selected)}
            />
            <FactExplainDialog onClose={() => setExplaining(null)} rows={rows} scope={reportedScope} target={explaining} />
            {filedValues && <AsReportedExplainDialog onClose={() => setExplainingReported(null)} target={explainingReported} />}
            <FiledValuesDialog onClose={() => setFiled(current => current && { ...current, open: false })} open={filed?.open ?? false} target={filed?.target ?? null} />
        </>
    );
}
