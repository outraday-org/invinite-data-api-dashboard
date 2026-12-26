import * as React from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";

import type { V2Dividend } from "@/lib/api/types";
import type { DividendPeriod } from "@/lib/dividends/history";

import { AXIS_TICK, CHART_MARGIN, ChartFrame, GRID_STROKE, TOOLTIP_CONTENT_STYLE } from "@/components/charts/chart-parts";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { dividendCurrencies, dividendCurrency, dividendHistory } from "@/lib/dividends/history";
import { formatMoney } from "@/lib/format";

const PERIOD_OPTIONS = [
    { label: "Quarterly", value: "quarterly" },
    { label: "Annual", value: "annual" },
] as const;

const CHART_OPTIONS = [
    { label: "Bar", value: "bar" },
    { label: "Line", value: "line" },
] as const;

export function DividendHistory({ incomplete = false, rows }: { incomplete?: boolean; rows: ReadonlyArray<V2Dividend> }) {
    const [period, setPeriod] = React.useState<DividendPeriod>("quarterly");

    const [chartType, setChartType] = React.useState<"bar" | "line">("bar");

    const [chosenCurrency, setCurrency] = React.useState<null | string>(null);

    const currencies = React.useMemo(() => dividendCurrencies(rows), [rows]);

    const currency = chosenCurrency !== null && currencies.includes(chosenCurrency) ? chosenCurrency : currencies[0] ?? "";

    const today = new Date().toISOString().slice(0, 10);

    const points = React.useMemo(() => dividendHistory(rows, period, { currency, incomplete, today }), [rows, period, currency, incomplete, today]);

    if (!points.length && currencies.length < 2) return null;

    const money = (value: number) => formatMoney(value, { currency, maximumFractionDigits: 4 });

    const shown = rows.filter(row => dividendCurrency(row) === currency).length;

    const Chart = chartType === "bar" ? BarChart : LineChart;

    return (
        <ChartFrame
            controls={(
                <>
                    <SegmentedButtons aria-label="Dividend history period" onChange={setPeriod} options={PERIOD_OPTIONS} value={period} />
                    <SegmentedButtons aria-label="Dividend chart type" onChange={setChartType} options={CHART_OPTIONS} value={chartType} />
                    {currencies.length > 1 && (
                        <SegmentedButtons aria-label="Dividend currency" onChange={setCurrency} options={currencies.map(value => ({ label: value || "Not stated", value }))} value={currency} />
                    )}
                </>
            )}
            description={(
                <>
                    {currency === ""
                        ? "The currency of these payments is not stated. Only single payments are shown because multiple payments cannot be added. "
                        : `Sum per share of loaded payments by ex-date, including special dividends. Amounts in ${currency}. `}
                    {currencies.length > 1 ? "Payments in another currency are never added; choose the currency to see them. " : ""}
                    {incomplete ? "Totals may be incomplete while filters, unloaded pages or coverage limit the history. " : ""}
                    {chartType === "bar" ? "Lighter bars mark possibly incomplete periods. " : "Possibly incomplete periods are marked in the tooltip. "}
                    {currency === "" ? "Gaps mean no payments or more than one payment in the period." : "Gaps mean no loaded payments."}
                </>
            )}
            height={260}
            title={(
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span>Dividend history</span>
                    <span className="text-muted-foreground text-xs font-normal">
                        {shown === rows.length ? rows.length : `${shown} of ${rows.length}`}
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
