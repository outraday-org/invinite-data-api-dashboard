import * as React from "react";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import type { V2InsiderTrade } from "@/lib/api/types";
import type { InsiderBarPoint, InsiderHistoryPoint } from "@/lib/insiders/trade-history";

import { AXIS_TICK, CHART_MARGIN, ChartFrame, GRID_STROKE, LINE_CURSOR } from "@/components/charts/chart-parts";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { formatDay, formatShares } from "@/lib/format";
import { insiderBarHistory, insiderTradeHistory } from "@/lib/insiders/trade-history";

const compact = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, notation: "compact" });

const CHART_OPTIONS = [{ label: "Line", value: "line" }, { label: "Bar", value: "bar" }] as const;

const MODE_OPTIONS = [{ label: "Cumulative", value: "cumulative" }, { label: "Daily", value: "daily" }] as const;

/** Identity-derived colors stay stable when filters, ordering or additional pages change the visible owners. */
export function insiderHistoryColor(id: string) {
    let hash = 0;

    for (const character of id) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;

    hash ^= hash >>> 16;

    hash = Math.imul(hash, 0x7feb352d);

    hash ^= hash >>> 15;

    hash = Math.imul(hash, 0x846ca68b);

    hash ^= hash >>> 16;

    return `hsl(${(hash >>> 0) % 360} 62% 48%)`;
}

export function InsiderHistoryTooltip({ cumulative = true, point }: { cumulative?: boolean; point: InsiderHistoryPoint }) {
    return (
        <div className="bg-popover text-popover-foreground w-80 max-w-[calc(100vw-2rem)] rounded-lg border p-3 text-xs shadow-lg">
            <div className="mb-2 font-medium">{point.day ? formatDay(point.day) : "Start · 0"}</div>
            <dl className="grid grid-cols-[1fr_auto] gap-x-5 gap-y-1 tabular-nums">
                <dt>Bought</dt>
                <dd className="text-right">{formatShares(point.bought)}</dd>
                <dt>Sold</dt>
                <dd className="text-right">{formatShares(point.sold)}</dd>
                <dt className="font-medium">{cumulative ? "Cumulative net quantity" : "Daily net quantity"}</dt>
                <dd className="text-right font-medium">{formatShares(cumulative ? point.cumulative : point.bought - point.sold)}</dd>
            </dl>
            {point.insiders.length > 0 && (
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users need to scroll long daily contributor lists.
                <ul aria-label="Insider activity on this day" className="mt-3 max-h-52 space-y-2 overflow-y-auto border-t pt-2" tabIndex={0}>
                    {point.insiders.map(insider => (
                        <li key={insider.id}>
                            <div className="font-medium break-words">{insider.name}</div>
                            <div className="text-muted-foreground flex flex-wrap justify-between gap-x-3 tabular-nums">
                                <span>{`Bought ${formatShares(insider.bought)}`}</span>
                                <span>{`Sold ${formatShares(insider.sold)}`}</span>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

export function InsiderTradeHistory({ rows }: { rows: ReadonlyArray<V2InsiderTrade> }) {
    const [chartType, setChartType] = React.useState<"bar" | "line">("line");

    const [mode, setMode] = React.useState<"cumulative" | "daily">("cumulative");

    const [shareClass, setShareClass] = React.useState<string>();

    const history = React.useMemo(() => insiderTradeHistory(rows, shareClass), [rows, shareClass]);

    const bars = React.useMemo(() => insiderBarHistory(history.points), [history.points]);

    const points = React.useMemo(() => mode === "cumulative" ? bars.points : bars.points.filter(point => point.day !== null).map(point => ({ ...point, disposed: -point.sold })), [bars.points, mode]);

    const Chart = chartType === "line" ? LineChart : ComposedChart;

    if (!rows.length) return null;

    const description = (
        <>
            <span className="tabular-nums">{`${formatShares(rows.length)} loaded ${rows.length === 1 ? "row" : "rows"} · ${formatShares(history.plottedCount)} plotted`}</span>
            {history.otherCount > 0 && <span>{` · ${formatShares(history.otherCount)} not an open-market purchase or sale`}</span>}
            {history.classes.length > 1 && <span>{` · ${formatShares(history.otherClassCount)} of another share class`}</span>}
            {history.jointCount > 0 && <span>{` · ${formatShares(history.jointCount)} further ${history.jointCount === 1 ? "report" : "reports"} of a trade counted once`}</span>}
            {history.notSharesCount > 0 && <span>{` · ${formatShares(history.notSharesCount)} options, warrants or convertibles (no shares)`}</span>}
            {history.skippedCount > 0 && <span>{` · ${formatShares(history.skippedCount)} excluded: transaction date or valid quantity unavailable`}</span>}
            <span className="mt-1 block">
                {mode === "cumulative" ? "Cumulative shares bought minus sold from 0" : "Daily shares bought (positive) and sold (negative)"}
                , by traded day, for the table’s current filters. Open-market purchases and sales only: grants, exercises, tax withholding and gifts are not counted; not an ownership balance.
            </span>
            {chartType === "bar" && <span className="block">{mode === "cumulative" ? "Bars show each insider’s cumulative net quantity; the line shows the total net." : "Bars are colored by insider; buys stack above 0 and sells below 0."}</span>}
            {history.classes.length > 1 && <span className="block">{`${history.classes.find(one => one.key === history.selected)?.label} only: share counts of different classes are not added.`}</span>}
        </>
    );

    if (!history.points.length) {
        return (
            <div className="space-y-1 py-3">
                <div className="text-sm font-medium">Insider trading history</div>
                <p className="text-muted-foreground text-xs">{description}</p>
                <p className="text-muted-foreground text-xs">No loaded open-market purchase or sale has a valid traded date and quantity to plot.</p>
            </div>
        );
    }

    return (
        <div className="my-4">
            <ChartFrame
                controls={(
                    <>
                        {history.classes.length > 1 && <SegmentedButtons aria-label="Share class" onChange={setShareClass} options={history.classes.map(one => ({ label: one.label, value: one.key }))} value={history.selected} />}
                        <SegmentedButtons aria-label="Insider history aggregation" onChange={setMode} options={MODE_OPTIONS} value={mode} />
                        <SegmentedButtons aria-label="Insider history chart type" onChange={setChartType} options={CHART_OPTIONS} value={chartType} />
                    </>
                )}
                description={description}
                height={260}
                title="Insider trading history"
            >
                <Chart accessibilityLayer data={points} margin={CHART_MARGIN} stackOffset="sign">
                    <CartesianGrid stroke={GRID_STROKE} vertical={false} />
                    <XAxis axisLine={false} dataKey={(point: InsiderHistoryPoint) => point.day ?? "Start"} minTickGap={32} tick={AXIS_TICK} tickFormatter={day => day === "Start" ? "Start" : formatDay(String(day))} tickLine={false} />
                    <YAxis axisLine={false} domain={["auto", "auto"]} tick={AXIS_TICK} tickFormatter={value => compact.format(Number(value))} tickLine={false} width={70} />
                    <ReferenceLine stroke="var(--muted-foreground)" strokeDasharray="3 3" y={0} />
                    <Tooltip
                        content={({ active, payload }) => {
                            const point: unknown = payload[0]?.payload;

                            if (!active || !point || typeof point !== "object" || !("day" in point)) return null;

                            const known = history.points.find(candidate => candidate.day === point.day);

                            return known ? <InsiderHistoryTooltip cumulative={mode === "cumulative"} point={known} /> : null;
                        }}
                        cursor={LINE_CURSOR}
                        wrapperStyle={{ pointerEvents: "auto" }}
                    />
                    {chartType === "bar"
                        ? (
                                <>
                                    <Legend content={() => (
                                        <ul aria-label="Insider colors" className="flex max-h-20 flex-wrap justify-center gap-x-4 gap-y-1 overflow-y-auto pt-2 text-xs">
                                            {bars.owners.map(owner => (
                                                <li className="inline-flex items-center gap-1.5" key={owner.id}>
                                                    <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-sm" style={{ background: insiderHistoryColor(owner.id) }} />
                                                    <span>{owner.name}</span>
                                                </li>
                                            ))}
                                            {mode === "cumulative" && (
                                                <li className="inline-flex items-center gap-1.5">
                                                    <span aria-hidden className="bg-foreground inline-block h-0.5 w-3" />
                                                    Total net
                                                </li>
                                            )}
                                        </ul>
                                    )}
                                    />
                                    {bars.owners.flatMap(owner => mode === "cumulative"
                                        ? [<Bar dataKey={(point: InsiderBarPoint) => point.values[`net:${owner.id}`] ?? 0} fill={insiderHistoryColor(owner.id)} isAnimationActive={false} key={`net:${owner.id}`} maxBarSize={44} name={owner.name} stackId="insiders" />]
                                        : [
                                                <Bar dataKey={(point: InsiderBarPoint) => point.values[`bought:${owner.id}`] ?? 0} fill={insiderHistoryColor(owner.id)} isAnimationActive={false} key={`bought:${owner.id}`} maxBarSize={44} name={owner.name} stackId="insiders" />,
                                                <Bar dataKey={(point: InsiderBarPoint) => point.values[`disposed:${owner.id}`] ?? 0} fill={insiderHistoryColor(owner.id)} isAnimationActive={false} key={`disposed:${owner.id}`} maxBarSize={44} name={owner.name} stackId="insiders" />,
                                            ])}
                                    {mode === "cumulative" && <Line dataKey="cumulative" dot={false} isAnimationActive={false} name="Total net" stroke="var(--foreground)" strokeWidth={1.5} type="stepAfter" />}
                                </>
                            )
                        : mode === "cumulative"
                            ? <Line dataKey="cumulative" dot={points.length < 32} isAnimationActive={false} name="Cumulative net" stroke="var(--series-1)" strokeWidth={2} type="stepAfter" />
                            : (
                                    <>
                                        <Legend wrapperStyle={{ fontSize: 12 }} />
                                        <Line dataKey="bought" dot={points.length < 32} isAnimationActive={false} name="Bought" stroke="var(--series-3)" strokeWidth={2} type="linear" />
                                        <Line dataKey="disposed" dot={points.length < 32} isAnimationActive={false} name="Sold" stroke="var(--series-2)" strokeWidth={2} type="linear" />
                                    </>
                                )}
                </Chart>
            </ChartFrame>
        </div>
    );
}
