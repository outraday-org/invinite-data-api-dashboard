import type { ReactNode } from "react";

import * as React from "react";

import type { PointInTime } from "@/lib/api/financial-history";
import type { DerivedFilingSource, V2FactQuality } from "@/lib/api/types";

import { QualityCellMarker, qualityDescription, QualityLegend, reasonCodeText } from "@/components/financials-presentation/formula-breakdown";
import { ChartRowButton, hasChartValues, MetricChartDialog } from "@/components/metric-chart/metric-chart-dialog";
import { useChartSelection } from "@/components/metric-chart/use-chart-selection";
import { MetricCatalogLink } from "@/components/reference/metric-catalog-link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { derivedSourceText, pointInTimeLabel } from "@/lib/financials/history-display";
import { PERIOD_CELL, STATEMENT_LABEL_CELL, STICKY_FIRST_CELL } from "@/lib/layout";
import { cn, formatNumberEnCompact } from "@/lib/utils";

import { PeriodTableFrame } from "./metrics-list-body";

export type MetricsTableRow = {
    group?: string;
    key: string;
    label: string;
    /** The catalog metric the row shows (its label links `/catalog`). */
    metricId?: string;
    formatValue?: (value: number) => string;
    /** Per-period provenance quality keyed by period label; `null` = unknown quality (never inferred as reported). */
    qualities?: Record<string, undefined | V2FactQuality>;
    /** Per-period machine reason codes keyed by period label. */
    reasonCodes?: Record<string, ReadonlyArray<string> | undefined>;
    sources?: Record<string, DerivedFilingSource | undefined>;
    values: Record<string, number | undefined>;
};

/** What a row's chart is named: the first column's text too when the table has one (ratios: the metric, then its category). */
export function chartName(row: MetricsTableRow) {
    return row.group ? `${row.group} · ${row.label}` : row.label;
}

function qualitySummaryText(quality: undefined | V2FactQuality, reasons: ReadonlyArray<string> | undefined): null | string {
    const parts: Array<string> = [];

    const description = qualityDescription(quality);

    if (description) parts.push(description);

    if (reasons && reasons.length > 0) parts.push(...reasons.map(reasonCodeText));

    return parts.length > 0 ? parts.join(". ") : null;
}

export function FinancialMetricsTable<TRow extends MetricsTableRow>({
    actions,
    connectNulls = true,
    formatValue,
    groupLabel = "Category",
    labelHeader = "Metric",
    periodLabels,
    pointInTime,
    renderCell,
    rows,
}: {
    actions?: ReactNode;
    connectNulls?: boolean;
    formatValue?: (value: number) => string;
    groupLabel?: string;
    labelHeader?: string;
    periodLabels: Array<string>;
    pointInTime?: null | PointInTime;
    rows: Array<TRow>;
    renderCell?: (row: TRow, period: string, value: number | undefined) => ReactNode;
}) {
    const hasGroupColumn = rows.some(row => row.group);

    const chartable = (row: TRow) => hasChartValues(periodLabels.map(label => row.values[label]));

    const [selectedRow, setSelectedRow] = useChartSelection(rows.filter(chartable), row => row.key);

    const tableId = React.useId();

    const visibleQualityFlags = React.useMemo(() => {
        const flags = { calculated: false, estimated: false, unknown: false };

        for (const row of rows) {
            if (!row.qualities) continue;

            for (const label of periodLabels) {
                if (row.values[label] === undefined || !Object.hasOwn(row.qualities, label)) continue;

                const quality = row.qualities[label];

                if (quality === "calculated") flags.calculated = true;
                else if (quality === "estimated") flags.estimated = true;
                else if (quality === null) flags.unknown = true;
            }
        }

        return flags;
    }, [periodLabels, rows]);

    const hasLegend = visibleQualityFlags.calculated || visibleQualityFlags.estimated || visibleQualityFlags.unknown;

    return (
        <>
            <PeriodTableFrame actions={actions} toolbar={hasLegend ? <QualityLegend flags={visibleQualityFlags} /> : undefined}>
                <Table>
                    <TableHeader>
                        <TableRow>
                            {hasGroupColumn
                                ? (
                                        <TableHead className={cn(STICKY_FIRST_CELL, STATEMENT_LABEL_CELL)}>
                                            {groupLabel}
                                        </TableHead>
                                    )
                                : null}
                            <TableHead className={cn(hasGroupColumn ? "w-[120px] min-w-[120px] max-w-[120px]" : cn(STICKY_FIRST_CELL, STATEMENT_LABEL_CELL))}>
                                {labelHeader}
                            </TableHead>
                            {periodLabels.map(label => (
                                <TableHead className={PERIOD_CELL} key={label}>
                                    {label}
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y-0">
                        {rows.map((row, rowIndex) => {
                            const canChart = chartable(row);

                            return (
                                <TableRow
                                    className={cn("group", canChart ? "clickable-financial-row" : "hover:bg-transparent")}
                                    key={row.key}
                                    onClick={canChart ? () => setSelectedRow(row) : undefined}
                                >
                                    {hasGroupColumn
                                        ? (
                                                <TableCell className={cn(STICKY_FIRST_CELL, !canChart && "group-hover:bg-background", STATEMENT_LABEL_CELL)}>
                                                    <div className="flex min-w-0 items-center gap-1">
                                                        <div className="min-w-0 flex-1 truncate" title={row.group ?? ""}>
                                                            {row.group ?? "—"}
                                                        </div>
                                                        <MetricCatalogLink label={row.group ?? row.label} metricId={row.metricId} />
                                                    </div>
                                                </TableCell>
                                            )
                                        : null}
                                    <TableCell className={cn(hasGroupColumn ? "w-[120px] min-w-[120px] max-w-[120px]" : cn(STICKY_FIRST_CELL, !canChart && "group-hover:bg-background", STATEMENT_LABEL_CELL))}>
                                        <div className="flex min-w-0 items-center gap-1">
                                            <div className="min-w-0 flex-1 truncate" title={row.label}>
                                                {row.label}
                                            </div>
                                            {!hasGroupColumn && <MetricCatalogLink label={row.label} metricId={row.metricId} />}
                                            {canChart && <ChartRowButton label={chartName(row)} onOpen={() => setSelectedRow(row)} />}
                                        </div>
                                    </TableCell>
                                    {periodLabels.map((label, periodIndex) => {
                                        const val = row.values[label];

                                        const hasQuality = val !== undefined && Boolean(row.qualities && Object.hasOwn(row.qualities, label));

                                        const cellQuality = hasQuality ? row.qualities?.[label] : undefined;

                                        const reasons = row.reasonCodes?.[label];

                                        const qualityNote = hasQuality ? qualitySummaryText(cellQuality, reasons) : null;

                                        const sourceText = derivedSourceText(row.sources?.[label]);

                                        const titleText = [qualityNote, sourceText].filter(Boolean).join(" · ") || undefined;

                                        const noteId = qualityNote ? `${tableId}-q-${rowIndex}-${periodIndex}` : undefined;

                                        return (
                                            <TableCell className={PERIOD_CELL} key={`${row.key}:${label}`} title={titleText}>
                                                {renderCell
                                                    ? renderCell(row, label, val)
                                                    : (
                                                            <span aria-describedby={noteId} className="inline-flex items-baseline tabular-nums">
                                                                <span>
                                                                    {val === undefined
                                                                        ? "—"
                                                                        : ((row.formatValue ?? formatValue)
                                                                                ? (row.formatValue ?? formatValue)!(val)
                                                                                : formatNumberEnCompact(val))}
                                                                </span>
                                                                {hasQuality ? <QualityCellMarker quality={cellQuality} /> : null}
                                                                {noteId && qualityNote
                                                                    ? <span className="sr-only" id={noteId}>{` (${qualityNote})`}</span>
                                                                    : null}
                                                            </span>
                                                        )}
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
                connectNulls={connectNulls}
                data={selectedRow
                    ? periodLabels.map(period => ({
                            period,
                            value: selectedRow.values[period],
                        }))
                    : []}
                description={pointInTimeLabel(pointInTime)}
                formatValue={selectedRow?.formatValue ?? formatValue}
                metricLabel={selectedRow ? chartName(selectedRow) : ""}
                onOpenChange={(open) => {
                    if (!open) {
                        setSelectedRow(null);
                    }
                }}
                open={Boolean(selectedRow)}
            />
        </>
    );
}
