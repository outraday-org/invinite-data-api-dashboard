import * as React from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";

import type { V2Dividend } from "@/lib/api/types";
import type { DividendPeriod } from "@/lib/dividends/history";

import { AXIS_TICK, CHART_MARGIN, ChartFrame, GRID_STROKE, TOOLTIP_CONTENT_STYLE } from "@/components/charts/chart-parts";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { dividendHistory } from "@/lib/dividends/history";
import { formatMoney } from "@/lib/format";

const PERIOD_OPTIONS = [
    { label: "Quarterly", value: "quarterly" },
    { label: "Annual", value: "annual" },
] as const;

const CHART_OPTIONS = [
    { label: "Bar", value: "bar" },
    { label: "Line", value: "line" },
] as const;

const money = (value: number) => formatMoney(value, { maximumFractionDigits: 4 });

export function DividendHistory({ incomplete = false, rows }: { incomplete?: boolean; rows: ReadonlyArray<V2Dividend> }) {
    const [period, setPeriod] = React.useState<DividendPeriod>("quarterly");

    const [chartType, setChartType] = React.useState<"bar" | "line">("bar");

    const today = new Date().toISOString().slice(0, 10);

    const points = React.useMemo(() => dividendHistory(rows, period, { incomplete, today }), [rows, period, incomplete, today]);

    if (!points.length) return null;

    const Chart = chartType === "bar" ? BarChart : LineChart;

    return (
        <ChartFrame
            controls={(
                <>
                    <SegmentedButtons aria-label="Dividend history period" onChange={setPeriod} options={PERIOD_OPTIONS} value={period} />
                    <SegmentedButtons aria-label="Dividend chart type" onChange={setChartType} options={CHART_OPTIONS} value={chartType} />
                </>
            )}
            description={(
                <>
                    Sum per share of loaded payments by ex-date, including special dividends.
                    {" "}
                    {incomplete ? "Totals may be incomplete while filters, unloaded pages or coverage limit the history. " : ""}
                    {chartType === "bar" ? "Lighter bars mark possibly incomplete periods. " : "Possibly incomplete periods are marked in the tooltip. "}
                    Gaps mean no loaded payments.
                </>
            )}
            height={260}
            title={(
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span>Dividend history</span>
                    <span className="text-muted-foreground text-xs font-normal">
                        {rows.length}
                        {" "}
                        loaded payments
                    </span>
                </div>
            )}
        >
            <Chart accessibilityLayer data={points} margin={CHART_MARGIN}>
                <CartesianGrid stroke={GRID_STROKE} vertical={false} />
                <XAxis axisLine={false} dataKey="label" minTickGap={28} tick={AXIS_TICK} tickLine={false} />
                <YAxis axisLine={false} domain={[0, "auto"]} tick={AXIS_TICK} tickFormatter={money} tickLine={false} width={70} />
                <Tooltip
                    contentStyle={TOOLTIP_CONTENT_STYLE}
                    cursor={chartType === "bar" ? { fill: "var(--muted)", fillOpacity: 0.4 } : { stroke: "var(--muted-foreground)" }}
                    formatter={value => typeof value === "number" ? money(value) : "—"}
                    labelFormatter={label => `${label}${points.find(point => point.label === label)?.partial ? " · Possibly incomplete" : ""}`}
                />
                {chartType === "bar"
                    ? (
                            <Bar dataKey="amount" fill="var(--series-1)" isAnimationActive={false} maxBarSize={44} name="Per share" radius={[2, 2, 0, 0]}>
                                {points.map(point => <Cell fillOpacity={point.partial ? 0.45 : 1} key={point.label} />)}
                            </Bar>
                        )
                    : (
                            <Line connectNulls={false} dataKey="amount" dot={{ r: 2 }} isAnimationActive={false} name="Per share" stroke="var(--series-1)" strokeWidth={2} type="linear" />
                        )}
            </Chart>
        </ChartFrame>
    );
}
