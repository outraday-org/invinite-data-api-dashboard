import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";

import type { V2PersonPerformance } from "@/lib/api/types";

import { AXIS_TICK, CHART_MARGIN, ChartFrame, GRID_STROKE, TOOLTIP_CONTENT_STYLE } from "@/components/charts/chart-parts";
import { Stat, StatGrid } from "@/components/ui/stat";
import { formatDay } from "@/lib/format";
import { formatReturn } from "@/lib/trades/returns";

const PERIODS = [
    { key: "m1", label: "1 month" },
    { key: "m3", label: "3 months" },
    { key: "ytd", label: "Year to date" },
    { key: "y1", label: "1 year" },
    { key: "since_start", label: "Since start" },
] as const;

/**
 * The index line (base 100 at the first valued day) with the period returns under it. `estimated` (politicians) says the
 * index is built from disclosed ranges; `note` names what an insider with one position follows ("follows AAPL").
 */
export function PerformanceChart({ estimated, method, note, performance }: { estimated: boolean; method: string; note?: React.ReactNode; performance: V2PersonPerformance }) {
    const { returns, series } = performance;

    return (
        <div className="flex flex-col gap-4" data-testid="performance-chart">
            {series.length < 2
                ? <p className="text-muted-foreground text-sm">Not enough priced days to draw an index yet.</p>
                : (
                        <ChartFrame
                            description={(
                                <>
                                    {estimated && <strong className="font-medium">Estimated from disclosed ranges. </strong>}
                                    {method}
                                    {performance.priced_weight !== null && ` Priced share of the positions: ${(performance.priced_weight * 100).toFixed(0)}%.`}
                                </>
                            )}
                            height={260}
                            title="Portfolio index (base 100)"
                        >
                            <LineChart accessibilityLayer data={series} margin={CHART_MARGIN}>
                                <CartesianGrid stroke={GRID_STROKE} vertical={false} />
                                <XAxis axisLine={false} dataKey="date" minTickGap={48} tick={AXIS_TICK} tickFormatter={(value: string) => formatDay(value)} tickLine={false} />
                                <YAxis axisLine={false} domain={["auto", "auto"]} tick={AXIS_TICK} tickFormatter={(value: number) => value.toFixed(0)} tickLine={false} width={48} />
                                <Tooltip contentStyle={TOOLTIP_CONTENT_STYLE} cursor={{ stroke: "var(--muted-foreground)" }} formatter={value => typeof value === "number" ? value.toFixed(2) : "—"} labelFormatter={label => formatDay(String(label))} />
                                <Line dataKey="index" dot={false} isAnimationActive={false} name="Index" stroke="var(--series-1)" strokeWidth={2} type="linear" />
                            </LineChart>
                        </ChartFrame>
                    )}
            <StatGrid>
                {PERIODS.map(period => <Stat key={period.key} label={period.label} value={formatReturn(returns[period.key])} />)}
                {performance.positions_count !== null && <Stat label="Positions" sub={note} value={performance.positions_count} />}
            </StatGrid>
        </div>
    );
}
