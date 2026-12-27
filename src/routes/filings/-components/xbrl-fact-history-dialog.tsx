import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import * as React from "react";
import {
    Bar,
    BarChart,
    CartesianGrid,
    Line,
    LineChart,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";

import type { OperationId } from "@/lib/api/operations.gen";
import type { V2FilingFact, V2XbrlDimensionsFilter, V2XbrlDuration, V2XbrlFact } from "@/lib/api/types";

import { AXIS_TICK, CHART_MARGIN, GRID_STROKE, LINE_CURSOR } from "@/components/charts/chart-parts";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { usePlanAllows } from "@/components/ui/credit-hint";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LoadMoreButton } from "@/components/ui/load-more-button";
import { Notice } from "@/components/ui/notice";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiRequestError } from "@/lib/api/errors";
import { useV2XbrlFactsInfinite } from "@/lib/api/queries";
import { DASH, formatDay, formatMoneyCompact, formatNumber } from "@/lib/format";
import { combinedCoverage, isV2GenuineEmpty } from "@/lib/sec/readiness";
import { cn, formatNumberEnCompact } from "@/lib/utils";

type DurationFilter = "all" | Exclude<V2XbrlDuration, "other">;

type DimensionMode = "any" | "matched" | "none";

type ChartType = "bar" | "line";

type PeriodFact = Pick<V2FilingFact, "instant" | "period_end" | "period_start">;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const MS_PER_DAY = 86_400_000;

const ISO_CURRENCY = /^[A-Z]{3}$/;

const DURATION_PILLS: ReadonlyArray<{ label: string; value: DurationFilter }> = [
    { label: "All", value: "all" },
    { label: "Annual", value: "year" },
    { label: "Quarterly", value: "quarter" },
    { label: "Half-Year", value: "half_year" },
    { label: "Nine Months", value: "nine_months" },
    { label: "Instant", value: "instant" },
];

const CHART_TYPE_OPTIONS: ReadonlyArray<{ label: string; value: ChartType }> = [
    { label: "Bar", value: "bar" },
    { label: "Line", value: "line" },
];

const DURATION_SHORT_LABELS: Record<V2XbrlDuration, string> = {
    half_year: "6M",
    instant: "Instant",
    nine_months: "9M",
    other: "Period",
    quarter: "Q",
    year: "1Y",
};

const linkClass = "text-primary inline-flex items-center gap-1 underline-offset-4 hover:underline";

/** Calendar day span between `period_start` and `period_end` for duration facts; `null` for instants or invalid dates. */
export function factPeriodDays(fact: PeriodFact): null | number {
    if (fact.instant || !fact.period_start || !fact.period_end) return null;

    if (!DATE_ONLY.test(fact.period_start) || !DATE_ONLY.test(fact.period_end)) return null;

    const startMs = Date.parse(`${fact.period_start}T00:00:00Z`);

    const endMs = Date.parse(`${fact.period_end}T00:00:00Z`);

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null;

    return Math.round((endMs - startMs) / MS_PER_DAY);
}

/** Compact duration badge for a duration fact (`Q`, `6M`, `9M`, `1Y`, `Period`); `null` for instant facts. */
export function factDurationBadge(fact: PeriodFact): null | string {
    const days = factPeriodDays(fact);

    if (days === null) return null;

    if (days <= 105) return "Q";

    if (days <= 200) return "6M";

    if (days <= 295) return "9M";

    if (days <= 385) return "1Y";

    return "Period";
}

/** Infers the `GET /v1/xbrl/facts` `duration` filter from a clicked filing fact row. */
export function inferXbrlDuration(fact: PeriodFact): DurationFilter {
    if (fact.instant) return "instant";

    const days = factPeriodDays(fact);

    if (days === null) return "all";

    if (days <= 105) return "quarter";

    if (days <= 200) return "half_year";

    if (days <= 295) return "nine_months";

    if (days <= 385) return "year";

    return "all";
}

function periodText(fact: PeriodFact): string {
    if (fact.instant) return formatDay(fact.instant);

    if (fact.period_start && fact.period_end) return `${formatDay(fact.period_start)} – ${formatDay(fact.period_end)}`;

    return formatDay(fact.period_end);
}

function exactFactValue(fact: Pick<V2XbrlFact, "text" | "value" | "value_text">): string {
    if (fact.value_text !== null && fact.value_text !== "") return fact.value_text;

    if (fact.value !== null) return formatNumber(fact.value, { maximumFractionDigits: 6 });

    if (fact.text !== null && fact.text !== "") {
        return fact.text.length > 120 ? `${fact.text.slice(0, 120)}…` : fact.text;
    }

    return "nil";
}

/** Compact axis formatting respecting ISO currency codes (`USD`, `EUR`, …) or plain compact numbers. */
export function formatChartUnitValue(value: number, unit: null | string): string {
    const trimmed = unit?.trim().toUpperCase() ?? "";

    if (ISO_CURRENCY.test(trimmed)) return formatMoneyCompact(value, trimmed);

    return formatNumberEnCompact(value);
}

function tierGateError(operationId: OperationId): ApiRequestError {
    return new ApiRequestError(403, {
        error: "plan_required",
        message: `Your current plan does not include ${operationId}.`,
    });
}

function factSortDate(fact: Pick<V2XbrlFact, "filing_date" | "instant" | "period_end">): string {
    return fact.period_end ?? fact.instant ?? fact.filing_date;
}

type ChartPoint = {
    accession: string;
    exactValue: string;
    filingDate: string;
    form: string;
    label: string;
    period: string;
    unit: string;
    value: number;
};

function HistoryTooltip({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload?: ChartPoint }> }) {
    const point = active ? payload?.at(0)?.payload : undefined;

    if (!point) return null;

    return (
        <div className="bg-popover text-popover-foreground border-border flex flex-col gap-0.5 rounded-lg border px-3 py-2 text-xs shadow-md">
            <div className="font-medium">{point.period}</div>
            <div className="font-mono tabular-nums">
                {point.unit ? `${point.exactValue} ${point.unit}` : point.exactValue}
            </div>
            <div className="text-muted-foreground">{`${point.form} · Filed ${formatDay(point.filingDate)}`}</div>
        </div>
    );
}

export type XbrlFactHistoryDialogProps = {
    company: string;
    fact: null | V2FilingFact;
    onOpenChange: (open: boolean) => void;
    open: boolean;
    ticker?: null | string;
};

/**
 * Interactive historical chart + table dialog for a clicked XBRL fact row from `/filings/$accession`.
 * Queries `GET /v1/xbrl/facts` (`useV2XbrlFactsInfinite`) with inferred duration and dimension filters.
 */
export function XbrlFactHistoryDialog({
    company,
    fact,
    onOpenChange,
    open,
    ticker,
}: XbrlFactHistoryDialogProps) {
    const concept = fact ? (fact.concept ?? fact.tag) : "";

    const primaryDimension = fact?.dimensions.at(0) ?? null;

    const hasDimensions = primaryDimension !== null;

    const [duration, setDuration] = React.useState<DurationFilter>(() => (fact ? inferXbrlDuration(fact) : "all"));

    const [dimensionMode, setDimensionMode] = React.useState<DimensionMode>(() => (hasDimensions ? "matched" : "none"));

    const [selectedUnit, setSelectedUnit] = React.useState<null | string>(() => fact?.unit ?? null);

    const [chartType, setChartType] = React.useState<ChartType>("bar");

    const factKey = fact
        ? `${fact.concept ?? fact.tag}|${fact.instant ?? ""}|${fact.period_start ?? ""}|${fact.period_end ?? ""}|${fact.unit ?? ""}|${primaryDimension ? `${primaryDimension.axis}=${primaryDimension.member}` : ""}`
        : "";

    React.useEffect(() => {
        if (!fact || !open) return;

        setDuration(inferXbrlDuration(fact));

        setDimensionMode(fact.dimensions.length > 0 ? "matched" : "none");

        setSelectedUnit(fact.unit ?? null);

        setChartType("bar");
    }, [fact, factKey, open]);

    const allowed = usePlanAllows("listXbrlFacts");

    const dimensionsParam: undefined | V2XbrlDimensionsFilter = dimensionMode === "matched" ? undefined : dimensionMode;

    const axisParam = dimensionMode === "matched" ? primaryDimension?.axis : undefined;

    const memberParam = dimensionMode === "matched" ? primaryDimension?.member : undefined;

    const query = useV2XbrlFactsInfinite(
        company,
        {
            axis: axisParam,
            concept,
            dimensions: dimensionsParam,
            duration: duration === "all" ? undefined : duration,
            member: memberParam,
        },
        { enabled: open && Boolean(fact) && Boolean(company) && allowed !== false },
    );

    const pages = React.useMemo(() => query.data?.pages ?? [], [query.data?.pages]);

    const firstMeta = pages.at(0)?.meta;

    const coverage = combinedCoverage(pages);

    const allRows = React.useMemo(() => pages.flatMap(page => page.data), [pages]);

    const distinctUnits = React.useMemo(() => {
        const units = new Set<string>();

        for (const row of allRows) {
            if (row.unit) units.add(row.unit);
        }

        return [...units].sort();
    }, [allRows]);

    const activeUnit = React.useMemo(() => {
        if (distinctUnits.length === 0) return selectedUnit;

        if (selectedUnit && distinctUnits.includes(selectedUnit)) return selectedUnit;

        return distinctUnits[0];
    }, [distinctUnits, selectedUnit]);

    const unitRows = React.useMemo(() => {
        if (distinctUnits.length <= 1 || !activeUnit) return allRows;

        return allRows.filter(row => row.unit === activeUnit);
    }, [activeUnit, allRows, distinctUnits.length]);

    const tableRows = React.useMemo(
        () => [...unitRows].sort((a, b) => {
            const byPeriod = factSortDate(b).localeCompare(factSortDate(a));

            if (byPeriod !== 0) return byPeriod;

            return b.filing_date.localeCompare(a.filing_date);
        }),
        [unitRows],
    );

    const chartPoints = React.useMemo<Array<ChartPoint>>(() => {
        const chronological = [...unitRows]
            .filter((row): row is V2XbrlFact & { value: number } => typeof row.value === "number" && Number.isFinite(row.value))
            .sort((a, b) => {
                const byPeriod = factSortDate(a).localeCompare(factSortDate(b));

                if (byPeriod !== 0) return byPeriod;

                return a.filing_date.localeCompare(b.filing_date);
            });

        return chronological.map(row => ({
            accession: row.accession,
            exactValue: exactFactValue(row),
            filingDate: row.filing_date,
            form: row.form,
            label: formatDay(row.period_end ?? row.instant ?? row.filing_date),
            period: periodText(row),
            unit: row.unit ?? "",
            value: row.value,
        }));
    }, [unitRows]);

    const hasNegativeValues = React.useMemo(
        () => chartPoints.some(point => point.value < 0),
        [chartPoints],
    );

    const dimensionOptions = React.useMemo<Array<{ label: string; title?: string; value: DimensionMode }>>(() => {
        const options: Array<{ label: string; title?: string; value: DimensionMode }> = [];

        if (primaryDimension) {
            options.push({
                label: "Selected segment",
                title: `${primaryDimension.axis} = ${primaryDimension.member}`,
                value: "matched",
            });
        }

        options.push(
            { label: "Company total", title: "Consolidated facts only (dimensions=none)", value: "none" },
            { label: "All dimensions", title: "All dimensioned and consolidated facts", value: "any" },
        );

        return options;
    }, [primaryDimension]);

    const formatYAxis = React.useCallback(
        (value: number) => formatChartUnitValue(value, activeUnit),
        [activeUnit],
    );

    const xbrlSearch = React.useMemo(() => ({
        axis: axisParam,
        concept: concept || undefined,
        dimensions: dimensionsParam,
        duration: duration === "all" ? undefined : duration,
        member: memberParam,
        tab: "facts" as const,
    }), [axisParam, concept, dimensionsParam, duration, memberParam]);

    const missingAccessions = firstMeta?.missing_accessions;

    const showEmpty = !query.isLoading && !query.error && tableRows.length === 0 && isV2GenuineEmpty(coverage);

    return (
        <Dialog onOpenChange={onOpenChange} open={open}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
                <DialogHeader>
                    <div className="flex flex-wrap items-start justify-between gap-2 pr-8">
                        <div className="flex min-w-0 flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <DialogTitle className="pr-0 break-all">{concept}</DialogTitle>
                                {fact?.is_custom && <Badge variant="outline">Custom</Badge>}
                                {activeUnit && <Badge variant="secondary">{activeUnit}</Badge>}
                            </div>
                            {fact?.label && <DialogDescription>{fact.label}</DialogDescription>}
                            {dimensionMode === "matched" && primaryDimension && (
                                <div className="text-muted-foreground text-xs break-all">
                                    {`Segment: ${primaryDimension.axis} = ${primaryDimension.member}`}
                                </div>
                            )}
                        </div>
                        {ticker && concept && (
                            <Link
                                className={cn(buttonVariants({ size: "sm", variant: "outline" }), "shrink-0")}
                                params={{ ticker }}
                                search={xbrlSearch}
                                to="/$ticker/xbrl"
                            >
                                Open in XBRL
                                <ExternalLink className="size-3.5" />
                            </Link>
                        )}
                    </div>
                </DialogHeader>

                {allowed === false
                    ? <SecReadinessNotice error={tierGateError("listXbrlFacts")} operationId="listXbrlFacts" />
                    : (
                            <div className="flex flex-col gap-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div aria-label="Duration filter" className="flex flex-wrap items-center gap-1" role="group">
                                        {DURATION_PILLS.map((pill) => {
                                            const active = duration === pill.value;

                                            return (
                                                <button
                                                    aria-pressed={active}
                                                    className={cn(
                                                        "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                                                        active
                                                            ? "bg-primary text-primary-foreground border-primary"
                                                            : "bg-background text-muted-foreground border-border hover:text-foreground hover:bg-muted/60",
                                                    )}
                                                    key={pill.value}
                                                    onClick={() => setDuration(pill.value)}
                                                    type="button"
                                                >
                                                    {pill.label}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    <SegmentedButtons
                                        aria-label="Dimension scope"
                                        onChange={setDimensionMode}
                                        options={dimensionOptions}
                                        value={dimensionMode}
                                    />
                                </div>

                                {distinctUnits.length > 1 && (
                                    <div aria-label="Unit filter" className="flex flex-wrap items-center gap-1.5" role="group">
                                        <span className="text-muted-foreground text-xs font-medium">Unit:</span>
                                        {distinctUnits.map((unit) => {
                                            const active = activeUnit === unit;

                                            return (
                                                <button
                                                    aria-pressed={active}
                                                    className={cn(
                                                        "rounded-md border px-2 py-0.5 text-xs font-medium transition-colors",
                                                        active
                                                            ? "bg-secondary text-secondary-foreground border-border"
                                                            : "bg-background text-muted-foreground border-border/60 hover:text-foreground",
                                                    )}
                                                    key={unit}
                                                    onClick={() => setSelectedUnit(unit)}
                                                    type="button"
                                                >
                                                    {unit}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                {query.error && (
                                    <SecReadinessNotice
                                        error={query.error}
                                        operationId="listXbrlFacts"
                                        title="Failed to load XBRL fact history"
                                    />
                                )}

                                <SecReadinessNotice coverage={coverage} />

                                {missingAccessions && missingAccessions.length > 0 && (
                                    <Notice badge="Partial pack" title={`${missingAccessions.length} recent filing${missingAccessions.length === 1 ? "" : "s"} not yet included`} tone="warn">
                                        {`Not yet in the company pack: ${missingAccessions.join(", ")}.`}
                                    </Notice>
                                )}

                                {firstMeta?.basis === "as_filed" && (
                                    <div className="text-muted-foreground text-xs">
                                        {`Basis: as filed (unadjusted for splits)${firstMeta.select ? ` · Selection: ${firstMeta.select}` : ""}.`}
                                    </div>
                                )}

                                {query.isLoading && pages.length === 0
                                    ? <Skeleton className="h-[260px] w-full" />
                                    : chartPoints.length > 0
                                        ? (
                                                <figure aria-label={`${concept} historical chart`} className="flex flex-col gap-2">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <figcaption className="text-muted-foreground text-xs">
                                                            {`${chartPoints.length} ${chartPoints.length === 1 ? "period" : "periods"} plotted${activeUnit ? ` (${activeUnit})` : ""}`}
                                                        </figcaption>
                                                        <SegmentedButtons
                                                            aria-label="Chart type"
                                                            onChange={setChartType}
                                                            options={CHART_TYPE_OPTIONS}
                                                            value={chartType}
                                                        />
                                                    </div>
                                                    <div className="h-[260px] w-full" data-testid="xbrl-fact-history-chart">
                                                        <ResponsiveContainer height="100%" initialDimension={{ height: 260, width: 640 }} width="100%">
                                                            {chartType === "bar"
                                                                ? (
                                                                        <BarChart data={chartPoints} margin={CHART_MARGIN}>
                                                                            <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                                                                            <XAxis
                                                                                dataKey="label"
                                                                                tick={AXIS_TICK}
                                                                                tickLine={false}
                                                                            />
                                                                            <YAxis
                                                                                tick={AXIS_TICK}
                                                                                tickFormatter={formatYAxis}
                                                                                width={72}
                                                                            />
                                                                            {hasNegativeValues && <ReferenceLine stroke="var(--foreground)" strokeOpacity={0.35} y={0} />}
                                                                            <Tooltip content={<HistoryTooltip />} cursor={{ fill: "var(--muted)" }} />
                                                                            <Bar
                                                                                dataKey="value"
                                                                                fill="var(--color-chart-1)"
                                                                                name={concept}
                                                                                radius={[4, 4, 0, 0]}
                                                                            />
                                                                        </BarChart>
                                                                    )
                                                                : (
                                                                        <LineChart data={chartPoints} margin={CHART_MARGIN}>
                                                                            <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                                                                            <XAxis
                                                                                dataKey="label"
                                                                                tick={AXIS_TICK}
                                                                                tickLine={false}
                                                                            />
                                                                            <YAxis
                                                                                tick={AXIS_TICK}
                                                                                tickFormatter={formatYAxis}
                                                                                width={72}
                                                                            />
                                                                            {hasNegativeValues && <ReferenceLine stroke="var(--foreground)" strokeOpacity={0.35} y={0} />}
                                                                            <Tooltip content={<HistoryTooltip />} cursor={LINE_CURSOR} />
                                                                            <Line
                                                                                dataKey="value"
                                                                                dot={{ fill: "var(--color-chart-1)", r: 3 }}
                                                                                name={concept}
                                                                                stroke="var(--color-chart-1)"
                                                                                strokeWidth={2}
                                                                                type="monotone"
                                                                            />
                                                                        </LineChart>
                                                                    )}
                                                        </ResponsiveContainer>
                                                    </div>
                                                </figure>
                                            )
                                        : !showEmpty && tableRows.length > 0 && (
                                                <div className="text-muted-foreground rounded-md border px-4 py-6 text-center text-xs">
                                                    No numeric values to plot for the current filters.
                                                </div>
                                            )}

                                {showEmpty && (
                                    <div className="text-muted-foreground rounded-md border px-4 py-8 text-center text-sm">
                                        No historical XBRL facts match these filters.
                                    </div>
                                )}

                                {tableRows.length > 0 && (
                                    <div className="flex flex-col gap-2">
                                        <div className="overflow-x-auto rounded-md border">
                                            <Table>
                                                <TableHeader>
                                                    <TableRow>
                                                        <TableHead>Period</TableHead>
                                                        <TableHead className="text-right">Value</TableHead>
                                                        <TableHead>Unit</TableHead>
                                                        <TableHead>Form</TableHead>
                                                        <TableHead>Filed</TableHead>
                                                        <TableHead>Filing</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {tableRows.map((row, index) => {
                                                        const badge = factDurationBadge(row) ?? DURATION_SHORT_LABELS[row.duration];

                                                        return (
                                                            <TableRow key={`${row.accession}-${row.period_start ?? ""}-${row.period_end ?? row.instant ?? ""}-${row.unit ?? ""}-${index}`}>
                                                                <TableCell>
                                                                    <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                                                        <span className="tabular-nums">{periodText(row)}</span>
                                                                        <Badge className="px-1.5 py-0 text-[10px]" variant="secondary">{badge}</Badge>
                                                                    </div>
                                                                </TableCell>
                                                                <TableCell className="text-right">
                                                                    <div className="flex flex-col items-end gap-0.5">
                                                                        <span className="font-mono text-xs tabular-nums">{exactFactValue(row)}</span>
                                                                        {row.is_exact && row.value_text && (
                                                                            <span className="text-muted-foreground text-[10px]">Exact</span>
                                                                        )}
                                                                    </div>
                                                                </TableCell>
                                                                <TableCell>{row.unit ?? DASH}</TableCell>
                                                                <TableCell>{row.form}</TableCell>
                                                                <TableCell className="tabular-nums whitespace-nowrap">{formatDay(row.filing_date)}</TableCell>
                                                                <TableCell>
                                                                    <Link
                                                                        className={linkClass}
                                                                        params={{ accession: row.accession }}
                                                                        to="/filings/$accession"
                                                                    >
                                                                        {row.accession}
                                                                    </Link>
                                                                </TableCell>
                                                            </TableRow>
                                                        );
                                                    })}
                                                </TableBody>
                                            </Table>
                                        </div>

                                        {query.hasNextPage && (
                                            <LoadMoreButton
                                                hasNextPage={query.hasNextPage}
                                                isFetchingNextPage={query.isFetchingNextPage}
                                                onLoadMore={() => void query.fetchNextPage()}
                                                operationId="listXbrlFacts"
                                            />
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
            </DialogContent>
        </Dialog>
    );
}
