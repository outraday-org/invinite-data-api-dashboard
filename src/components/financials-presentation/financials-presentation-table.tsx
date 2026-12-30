import { ChevronDown, ChevronRight } from "lucide-react";
import * as React from "react";

import type { PointInTime } from "@/lib/api/financial-history";
import type { AsReportedDetailedPeriodTarget, AsReportedPageScope } from "@/lib/api/queries";
import type { StatementType, V2FactQuality, V2StandardizedPresentationNode } from "@/lib/api/types";

import { PeriodTableFrame } from "@/components/financial-metrics/metrics-list-body";
import { ChartRowButton, hasChartValues, MetricChartDialog } from "@/components/metric-chart/metric-chart-dialog";
import { useChartSelection } from "@/components/metric-chart/use-chart-selection";
import { MetricCatalogLink } from "@/components/reference/metric-catalog-link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { pointInTimeLabel } from "@/lib/financials/history-display";
import { PERIOD_CELL, STATEMENT_LABEL_CELL, STICKY_FIRST_CELL } from "@/lib/layout";
import { cn, formatNumberEnCompact, formatPercentCompact } from "@/lib/utils";

import type { AsReportedExplainTarget } from "./as-reported-explain-dialog";
import type { VisibleQualityFlags } from "./formula-breakdown";
import type { PresentationPeriod, TreeRow } from "./types";

import { AsReportedExplainDialog } from "./as-reported-explain-dialog";
import { ExpandCollapseButtons } from "./expand-collapse-buttons";
import { filedValuesTarget } from "./filed-values";
import {
    proofStatusLabel,
    QualityCellMarker,
    qualityDescription,
    qualityLabel,
    QualityLegend,
    reasonCodeText,
    sourceKindLabel,
} from "./formula-breakdown";
import { PeriodHeadLabel } from "./period-head";
import {
    computeReportedScales,
    formatFlatCellValue,
    formatReportedValue,
    formatStatementScaleNote,
    resolveReportedUnitKind,
    rowReportedUnitKind,
} from "./reported-format";
import { reportedTreeRows } from "./reported-tree";
import { addFactTypes, flattenToValueMap, mergedTreeRows } from "./utils";

const AS_REPORTED_HEAD_CELL = "w-[200px] min-w-[200px] max-w-[240px] sm:w-[280px] sm:min-w-[280px] sm:max-w-[320px] xl:w-[320px] xl:min-w-[320px] xl:max-w-[360px]";

const AS_REPORTED_LABEL_CELL = `${AS_REPORTED_HEAD_CELL} h-auto min-h-9 whitespace-normal align-top`;

function standardizedNodeTitle(node: undefined | V2StandardizedPresentationNode): string | undefined {
    if (!node) return undefined;

    const parts = [
        qualityLabel(node.quality),
        sourceKindLabel(node.source_kind),
        node.proof_status !== "complete" ? proofStatusLabel(node.proof_status) : null,
        node.reason_codes.length > 0 ? node.reason_codes.map(reasonCodeText).join("; ") : null,
        "Switch to Detailed view for full formula proof",
    ].filter(Boolean);

    return parts.join("\n");
}

/**
 * The presentation tree of a statement (one column per period, newest first): group rows medium weight, totals
 * semibold with a hairline above, 12 px indentation per level; a standardized tree collapses (Expand / Collapse all in
 * the toolbar row beside `toolbar`, the currency and hint line).
 *
 * Both As-Reported and Standardized presentation cells show upgraded non-color quality indicators (`◇` Calculated,
 * `≈` Estimated, `?` Unknown quality; none on directly Reported or empty cells) with accessible descriptions and a
 * conditional toolbar legend while keeping chart data strictly numeric and unscaled.
 */
export function FinancialsPresentationTable({
    actions,
    asReported = false,
    periods,
    pointInTime,
    reportedCurrency,
    reportedScope,
    statement,
    toolbar,
}: {
    actions?: React.ReactNode;
    asReported?: boolean;
    periods: Array<PresentationPeriod>;
    pointInTime?: null | PointInTime;
    reportedCurrency?: null | string;
    reportedScope?: AsReportedPageScope;
    statement: StatementType;
    toolbar?: React.ReactNode;
}) {
    const tableId = React.useId();

    const calculatedDescriptionId = `${tableId}-calculated`;

    const estimatedDescriptionId = `${tableId}-estimated`;

    const unknownDescriptionId = `${tableId}-unknown`;

    const periodLabels = React.useMemo(() => periods.map(p => p.label), [periods]);

    const typedPeriods = React.useMemo(() => {
        return periods.map(period => ({
            ...period,
            facts: addFactTypes(period.facts),
        }));
    }, [periods]);

    const reportedRows = React.useMemo(() => asReported ? reportedTreeRows(periods) : [], [asReported, periods]);

    const isCollapsible = !asReported || reportedRows.some(row => row.hasChildren);

    const rowId = (row: Omit<TreeRow, "values">) => row.id ?? row.metricId;

    const canonicalTree = React.useMemo(() => asReported ? reportedRows : mergedTreeRows(typedPeriods), [asReported, reportedRows, typedPeriods]);

    const rowById = React.useMemo(() => {
        const m = new Map<string, Omit<TreeRow, "values">>();

        for (const row of canonicalTree) {
            m.set(rowId(row), row);
        }

        return m;
    }, [canonicalTree]);

    const labelCounts = React.useMemo(() => {
        const counts = new Map<string, number>();

        for (const row of canonicalTree) {
            counts.set(row.label, (counts.get(row.label) ?? 0) + 1);
        }

        return counts;
    }, [canonicalTree]);

    const qualifiedLabel = React.useCallback((row: Omit<TreeRow, "values">) => {
        if ((labelCounts.get(row.label) ?? 0) <= 1) return row.label;

        const parts = [row.label];

        let currentParentId = row.parentId;

        while (currentParentId) {
            const parent = rowById.get(currentParentId);

            if (!parent) break;

            parts.unshift(parent.label);

            if ((labelCounts.get(parent.label) ?? 0) <= 1) break;

            currentParentId = parent.parentId;
        }

        return parts.join(" · ");
    }, [labelCounts, rowById]);

    const valueMaps = React.useMemo(() => {
        return typedPeriods.map((p) => {
            const m = new Map<string, null | number>();

            flattenToValueMap(p.facts, m);

            return m;
        });
    }, [typedPeriods]);

    const allExpandableIds = React.useMemo(() => {
        return new Set(canonicalTree.filter(r => r.hasChildren).map(rowId));
    }, [canonicalTree]);

    const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set(allExpandableIds));

    React.useEffect(() => {
        // keep expanded set in sync when switching statement/period type/ticker
        if (!asReported) setExpanded(new Set(allExpandableIds));
    }, [allExpandableIds, asReported]);

    // A new reported group starts expanded, including one found on a later page.
    const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set());

    const isExpanded = (id: string) => asReported ? !collapsed.has(id) : expanded.has(id);

    const isVisible = React.useCallback((row: Omit<TreeRow, "values">) => {
        if (!isCollapsible) return true;

        let p = row.parentId;

        while (p) {
            if (asReported ? collapsed.has(p) : !expanded.has(p)) return false;

            const nextParent = rowById.get(p)?.parentId;

            p = nextParent === undefined ? null : nextParent;
        }

        return true;
    }, [asReported, collapsed, expanded, isCollapsible, rowById]);

    const rows: Array<TreeRow> = React.useMemo(() => {
        if (asReported) return reportedRows.filter(isVisible);

        return canonicalTree
            .filter(isVisible)
            .map(r => ({
                ...r,
                values: Object.fromEntries(
                    periodLabels.map((label, idx) => [label, valueMaps[idx]?.get(r.metricId)]),
                ),
            }))
            .filter(row => row.preserve || !Object.values(row.values).every(value => value === 0));
    }, [asReported, canonicalTree, isVisible, periodLabels, reportedRows, valueMaps]);

    // A chart's key is the metric id (`?chart=` on the Financials route).
    const chartable = (row: TreeRow) => hasChartValues(periodLabels.map(label => row.values[label]));

    const [selectedRow, setSelectedRow] = useChartSelection(rows.filter(chartable), row => row.chartId ?? row.metricId);

    const [explaining, setExplaining] = React.useState<AsReportedExplainTarget | null>(null);

    const [detailedPeriod, setDetailedPeriod] = React.useState<AsReportedDetailedPeriodTarget | null>(null);

    const explain = (row: TreeRow, index: number, displayedText?: string) => {
        const node = row.nodes?.get(index);

        const period = periods[index]?.reportedPeriod;

        if (!node || !period || typeof node.value !== "number") return;

        // Ask by the page's ticker: an earlier CIK of the company (a period before a change of its legal entity) is not
        // listed any more. `cik` stays the row's own, for its filing links and the echo check.
        const scope = reportedScope ?? { company: period.company.ticker ?? period.company.cik, period: period.period, statement };

        const cik = period.company.cik;

        const needsDetailedProof = (node.quality === "calculated" || node.quality === "estimated")
            && node.proof_status !== "unavailable";

        const selectedPeriod = needsDetailedProof
            ? {
                    ...scope,
                    accession: period.source.accession,
                    cik,
                    filedAt: period.source.filed_at,
                    fiscalQuarter: period.fiscal_quarter,
                    fiscalYear: period.fiscal_year,
                    periodEnd: period.period_end,
                    periodStart: period.period_start,
                }
            : undefined;

        if (selectedPeriod) setDetailedPeriod(selectedPeriod);

        setExplaining({
            cik,
            concept: node.concept,
            detailedPeriod: selectedPeriod,
            dimensions: node.dimensions,
            displayedText: displayedText ?? null,
            fact: { ...node, value: node.value },
            memberKey: node.dimensions?.length ? node.key : undefined,
            period: `${qualifiedLabel(row)} · ${periods[index].label}`,
            scope,
            vintages: filedValuesTarget(scope.company, node.concept, period.period_end, statement === "balance-sheet" ? null : period.period_start, node.dimensions),
        });
    };

    const getFormatValue = React.useCallback(
        (metricId: string) => (metricId === "is_effective_tax_rate" ? formatPercentCompact : formatNumberEnCompact),
        [],
    );

    const reportedScales = React.useMemo(
        () => (asReported ? computeReportedScales(reportedRows) : null),
        [asReported, reportedRows],
    );

    const scaleNote = React.useMemo(
        () => (asReported && reportedScales ? formatStatementScaleNote(reportedScales, reportedCurrency ?? null) : null),
        [asReported, reportedCurrency, reportedScales],
    );

    const hasScaledRows = Boolean(reportedScales && (reportedScales.monetary.divisor > 1 || reportedScales.shares.divisor > 1));

    const cellQualityOf = React.useCallback((row: TreeRow, index: number): undefined | V2FactQuality => {
        if (asReported) {
            const node = row.nodes?.get(index);

            return node ? (node.quality ?? null) : undefined;
        }

        const stdNode = row.standardizedNodes?.get(index);

        return stdNode ? (stdNode.quality ?? null) : undefined;
    }, [asReported]);

    const visibleQuality = React.useMemo<VisibleQualityFlags>(() => {
        const flags: VisibleQualityFlags = { calculated: false, estimated: false, unknown: false };

        for (const row of rows) {
            for (let index = 0; index < periodLabels.length; index += 1) {
                const label = periodLabels[index];

                if (row.values[label] == null) continue;

                const quality = cellQualityOf(row, index);

                if (quality === "calculated") flags.calculated = true;
                else if (quality === "estimated") flags.estimated = true;
                else if (quality === null) flags.unknown = true;
            }
        }

        return flags;
    }, [cellQualityOf, periodLabels, rows]);

    const qualityDescIdOf = (quality: undefined | V2FactQuality): null | string => {
        if (quality === "calculated") return calculatedDescriptionId;

        if (quality === "estimated") return estimatedDescriptionId;

        if (quality === null) return unknownDescriptionId;

        return null;
    };

    const hasAnyQualityLegend = visibleQuality.calculated || visibleQuality.estimated || visibleQuality.unknown;

    const effectiveToolbar = scaleNote || hasAnyQualityLegend || toolbar
        ? (
                <>
                    {scaleNote && <span data-testid="financials-meta">{scaleNote}</span>}
                    <QualityLegend flags={visibleQuality} />
                    {toolbar}
                </>
            )
        : toolbar;

    return (
        <>
            {visibleQuality.calculated && <span className="sr-only" id={calculatedDescriptionId}>Calculated</span>}
            {visibleQuality.estimated && <span className="sr-only" id={estimatedDescriptionId}>Estimated</span>}
            {visibleQuality.unknown && <span className="sr-only" id={unknownDescriptionId}>Unknown quality</span>}
            <PeriodTableFrame
                actions={actions || isCollapsible
                    ? (
                            <>
                                {actions}
                                {isCollapsible && (
                                    <ExpandCollapseButtons
                                        onCollapseAll={() => asReported ? setCollapsed(new Set(allExpandableIds)) : setExpanded(new Set())}
                                        onExpandAll={() => asReported ? setCollapsed(new Set()) : setExpanded(new Set(allExpandableIds))}
                                    />
                                )}
                            </>
                        )
                    : undefined}
                toolbar={effectiveToolbar}
            >
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className={cn(STICKY_FIRST_CELL, asReported ? AS_REPORTED_HEAD_CELL : STATEMENT_LABEL_CELL)}>
                                Metric
                            </TableHead>
                            {periods.map(period => (
                                <TableHead className={PERIOD_CELL} key={period.label} title={period.title}>
                                    <PeriodHeadLabel label={period.label} note={period.preliminaryNote} preliminary={period.preliminary} />
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y-0">
                        {rows.map((row, rowIndex) => {
                            const id = rowId(row);

                            const canChart = chartable(row);

                            const accessibleLabel = qualifiedLabel(row);

                            const rowUnitKind = asReported ? rowReportedUnitKind(row) : null;

                            const isUnscaledUnknownRow = asReported
                                && hasScaledRows
                                && rowUnitKind === "unknown"
                                && Object.values(row.values).some(value => value != null);

                            return (
                                <TableRow
                                    className={cn(
                                        "group border-b-0",
                                        canChart ? "clickable-financial-row" : "hover:bg-transparent",
                                        row.isTotal && "border-border border-t",
                                    )}
                                    key={id}
                                    onClick={canChart ? () => setSelectedRow(row) : undefined}
                                >
                                    <TableCell className={cn(STICKY_FIRST_CELL, !canChart && "group-hover:bg-background", asReported ? AS_REPORTED_LABEL_CELL : STATEMENT_LABEL_CELL)}>
                                        <div className={cn("flex min-w-0 gap-1", asReported ? "items-start" : "items-center")} style={{ paddingLeft: row.depth * 12 }}>
                                            {isCollapsible
                                                ? (
                                                        allExpandableIds.has(id)
                                                            ? (
                                                                    <button
                                                                        aria-expanded={isExpanded(id)}
                                                                        aria-label={`${isExpanded(id) ? "Collapse" : "Expand"} ${accessibleLabel}`}
                                                                        className="text-muted-foreground hover:text-foreground inline-flex size-6 shrink-0 items-center justify-center rounded"
                                                                        onClick={(event) => {
                                                                            event.stopPropagation();

                                                                            const toggle = (prev: Set<string>) => {
                                                                                const next = new Set(prev);

                                                                                if (next.has(id)) next.delete(id);
                                                                                else next.add(id);

                                                                                return next;
                                                                            };

                                                                            if (asReported) setCollapsed(toggle);
                                                                            else setExpanded(toggle);
                                                                        }}
                                                                        type="button"
                                                                    >
                                                                        {isExpanded(id)
                                                                            ? <ChevronDown className="h-4 w-4" />
                                                                            : <ChevronRight className="h-4 w-4" />}
                                                                    </button>
                                                                )
                                                            : <span className="inline-block h-6 w-6 shrink-0" />
                                                    )
                                                : null}

                                            <div
                                                className={cn(
                                                    "min-w-0 flex-1",
                                                    asReported ? "whitespace-normal break-words leading-5" : "truncate",
                                                    row.isTotal ? "font-semibold" : row.hasChildren ? "font-medium" : null,
                                                )}
                                                title={row.title ? `${row.label} · ${row.title}` : row.label}
                                            >
                                                {row.label}
                                                {isUnscaledUnknownRow && (
                                                    <span className="text-muted-foreground ml-1.5 inline-block text-[11px] font-normal">
                                                        Unscaled
                                                    </span>
                                                )}
                                            </div>
                                            {!asReported && <MetricCatalogLink label={row.label} metricId={row.metricId} />}
                                            {canChart && <ChartRowButton label={accessibleLabel} onOpen={() => setSelectedRow(row)} />}
                                        </div>
                                    </TableCell>

                                    {periodLabels.map((label, index) => {
                                        const val = row.values[label];

                                        const node = row.nodes?.get(index);

                                        const stdNode = row.standardizedNodes?.get(index);

                                        const quality = val != null ? cellQualityOf(row, index) : undefined;

                                        const qualityDescId = quality !== undefined ? qualityDescIdOf(quality) : null;

                                        const showMarker = val != null && quality !== undefined && quality !== "reported";

                                        const formatted = val == null
                                            ? null
                                            : (asReported && reportedScales
                                                    ? formatReportedValue(val, resolveReportedUnitKind(node), reportedScales)
                                                    : {
                                                            isUnscaledFallback: false,
                                                            text: stdNode
                                                                ? formatFlatCellValue(row.metricId, {
                                                                        currency: stdNode.currency,
                                                                        unit: stdNode.unit,
                                                                        unitKind: stdNode.unit_kind,
                                                                        value: val,
                                                                    })
                                                                : getFormatValue(row.metricId)(val),
                                                        });

                                        const text = formatted ? formatted.text : (row.hasChildren ? "" : "—");

                                        const valueId = `${tableId}-v-${rowIndex}-${index}`;

                                        const describedBy = qualityDescId
                                            ? `${valueId} ${qualityDescId}`
                                            : (asReported && val != null ? valueId : undefined);

                                        const title = asReported
                                            ? (quality !== undefined ? (qualityDescription(quality) ?? undefined) : undefined)
                                            : (val != null ? standardizedNodeTitle(stdNode) : undefined);

                                        const className = cn("tabular-nums", row.isTotal && "font-semibold");

                                        return (
                                            <TableCell className={PERIOD_CELL} key={label}>
                                                {node && val != null && periods[index].reportedPeriod
                                                    ? (
                                                            <button
                                                                aria-describedby={describedBy}
                                                                aria-label={`Explain ${accessibleLabel}, ${label}`}
                                                                className={cn(className, "rounded-sm focus-visible:outline-2 focus-visible:outline-ring")}
                                                                onClick={(event) => {
                                                                    event.stopPropagation();

                                                                    explain(row, index, text);
                                                                }}
                                                                title={title}
                                                                type="button"
                                                            >
                                                                <span id={valueId}>{text}</span>
                                                                {showMarker && <QualityCellMarker quality={quality} />}
                                                            </button>
                                                        )
                                                    : (
                                                            <span
                                                                aria-describedby={qualityDescId ? `${valueId} ${qualityDescId}` : undefined}
                                                                className={className}
                                                                title={title}
                                                            >
                                                                <span id={qualityDescId ? valueId : undefined}>{text}</span>
                                                                {showMarker && <QualityCellMarker quality={quality} />}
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
                currencies={selectedRow
                    ? [...new Set(
                            periodLabels.flatMap((label, index) => {
                                if (selectedRow.values[label] == null) return [];

                                const cellNode = asReported ? selectedRow.nodes?.get(index) : selectedRow.standardizedNodes?.get(index);

                                const unitKind = asReported ? resolveReportedUnitKind(cellNode) : resolveReportedUnitKind(cellNode ? { concept: selectedRow.metricId, currency: cellNode.currency, unit: cellNode.unit, unit_kind: cellNode.unit_kind } : undefined);

                                if (unitKind !== "monetary" && unitKind !== "per_share") return [];

                                const currency = cellNode?.currency?.trim() || periods[index]?.reportedPeriod?.currency?.trim() || reportedCurrency || "";

                                return currency ? [currency.toUpperCase()] : [];
                            }),
                        )]
                    : undefined}
                data={selectedRow
                    ? periodLabels.map(period => ({
                            period,
                            value: selectedRow.values[period],
                        }))
                    : []}
                description={pointInTimeLabel(pointInTime)}
                formatValue={selectedRow ? getFormatValue(selectedRow.metricId) : undefined}
                metricLabel={selectedRow ? qualifiedLabel(selectedRow) : ""}
                onOpenChange={(open) => {
                    if (!open) {
                        setSelectedRow(null);
                    }
                }}
                open={Boolean(selectedRow)}
            />
            {asReported && <AsReportedExplainDialog onClose={() => setExplaining(null)} retainedPeriod={detailedPeriod} target={explaining} />}
        </>
    );
}
