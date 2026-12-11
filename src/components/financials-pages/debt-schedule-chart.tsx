import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";

import type { DebtScheduleBar } from "@/lib/financials/debt-schedule-totals";

import { AXIS_TICK, CHART_MARGIN, ChartFrame, GRID_STROKE, TOOLTIP_CONTENT_STYLE } from "@/components/charts/chart-parts";
import { formatNumber } from "@/lib/format";

const STATE_NOTES: Record<DebtScheduleBar["state"], string> = {
    amount: "",
    dash: "Printed as a dash: no amount",
    missing: "Not printed in every row",
};

/** The bucket's label and, under it, its exact amount ("—" for dashes only): a bar-less bucket is never read as zero. */
function BucketTick({ bars, payload, x, y }: { bars: ReadonlyArray<DebtScheduleBar>; payload?: { value: string }; x?: number; y?: number }) {
    const bar = bars.find(candidate => candidate.label === payload?.value);

    return (
        <g transform={`translate(${x ?? 0},${y ?? 0})`}>
            <text dy={12} fill="var(--muted-foreground)" fontSize={12} textAnchor="middle">{payload?.value}</text>
            <text dy={28} fill="var(--foreground)" fontSize={12} textAnchor="middle">{bar?.text ?? ""}</text>
        </g>
    );
}

/**
 * The maturity buckets of ONE printed table as bars, in printed order with the remainder last (`debtScheduleSummary`):
 * heights in the table's unit, each bucket's exact amount under its label; a bucket of dashes only (or not printed in
 * every row) has no bar and says so.
 */
export function DebtScheduleChart({ bars, title, unit }: { bars: ReadonlyArray<DebtScheduleBar>; title: string; unit: string }) {
    if (!bars.some(bar => bar.value !== null)) return null;

    const hasGap = bars.some(bar => bar.state !== "amount");

    // A negative bucket (e.g. a printed discount) needs an axis below zero; otherwise the axis starts at 0.
    const hasNegative = bars.some(bar => bar.value !== null && bar.value < 0);

    return (
        <div aria-label={`${title} maturities chart (${unit})`} role="group">
            <ChartFrame
                description={`Per printed bucket, ${unit}.${hasGap ? " — = printed as a dash (no amount); n/a = not printed in every row." : ""}`}
                height={240}
                title="Maturities by bucket"
            >
                <BarChart accessibilityLayer data={[...bars]} margin={CHART_MARGIN}>
                    <CartesianGrid stroke={GRID_STROKE} vertical={false} />
                    <XAxis axisLine={false} dataKey="label" height={40} interval={0} tick={props => <BucketTick {...props} bars={bars} />} tickLine={false} />
                    <YAxis axisLine={false} domain={hasNegative ? ["auto", "auto"] : [0, "auto"]} tick={AXIS_TICK} tickFormatter={value => formatNumber(Number(value), { maximumFractionDigits: 1, notation: "compact" })} tickLine={false} width={64} />
                    <Tooltip
                        content={({ active, label }) => {
                            const bar = active ? bars.find(candidate => candidate.label === label) : undefined;

                            if (!bar) return null;

                            return (
                                <div className="px-2.5 py-1.5" style={TOOLTIP_CONTENT_STYLE}>
                                    <div className="font-medium">{bar.label}</div>
                                    <div>{bar.state === "amount" ? `${bar.text} ${unit}` : STATE_NOTES[bar.state]}</div>
                                </div>
                            );
                        }}
                        cursor={{ fill: "var(--muted)", fillOpacity: 0.4 }}
                    />
                    <Bar dataKey="value" fill="var(--series-1)" isAnimationActive={false} maxBarSize={56} name="Matures" radius={[2, 2, 0, 0]} />
                </BarChart>
            </ChartFrame>
        </div>
    );
}
