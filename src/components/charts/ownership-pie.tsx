import { Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import type { OwnershipSlice } from "@/lib/sec/ownership-distribution";

import { formatShares } from "@/lib/format";
import { largestOwnershipSlices } from "@/lib/sec/ownership-distribution";

const COLORS = ["var(--series-3)", "var(--series-1)", "var(--series-4)", "var(--series-7)", "var(--series-5)", "var(--muted-foreground)"];

const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, style: "percent" });

const compact = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, notation: "compact" });

/** A donut and a text legend share the same denominator: loaded eligible shares, never shares outstanding. */
export function OwnershipPie({ description, rows, title, totalLabel = "Loaded shares", unitLabel = "shares" }: {
    description: string;
    rows: ReadonlyArray<OwnershipSlice>;
    title: string;
    totalLabel?: string;
    unitLabel?: string;
}) {
    const slices = largestOwnershipSlices(rows).map((row, index) => ({ ...row, fill: COLORS[index % COLORS.length] }));

    const total = slices.reduce((sum, row) => sum + row.value, 0);

    return (
        <figure aria-label={title} className="mb-5 space-y-3 border-b pb-5" data-testid="ownership-pie">
            <figcaption className="text-sm font-medium">{title}</figcaption>
            {total > 0
                ? (
                        <div className="grid max-w-4xl min-w-0 items-center gap-5 sm:grid-cols-[260px_minmax(0,1fr)] sm:gap-8">
                            <div aria-hidden className="relative mx-auto h-64 w-full max-w-64">
                                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1">
                                    <span className="text-3xl font-semibold tracking-tight tabular-nums">{compact.format(total)}</span>
                                    <span className="text-muted-foreground text-xs">{totalLabel}</span>
                                </div>
                                <ResponsiveContainer height="100%" initialDimension={{ height: 256, width: 256 }} width="100%">
                                    <PieChart accessibilityLayer={false}>
                                        <Pie
                                            cornerRadius={3}
                                            data={slices}
                                            dataKey="value"
                                            innerRadius="70%"
                                            isAnimationActive={false}
                                            nameKey="name"
                                            outerRadius="94%"
                                            paddingAngle={2}
                                            stroke="none"
                                        />
                                        <Tooltip
                                            content={({ active, payload }) => {
                                                const item = payload[0];

                                                if (!active || !item) return null;

                                                const value = Number(item.value);

                                                return (
                                                    <div className="bg-popover text-popover-foreground max-w-72 rounded-lg border px-3 py-2.5 text-xs shadow-lg">
                                                        <div className="mb-2 font-medium break-words">{item.name}</div>
                                                        <div className="flex items-center justify-between gap-6 tabular-nums">
                                                            <span>{`${formatShares(value)} ${unitLabel}`}</span>
                                                            <span className="font-semibold">{percent.format(value / total)}</span>
                                                        </div>
                                                    </div>
                                                );
                                            }}
                                            offset={16}
                                        />
                                    </PieChart>
                                </ResponsiveContainer>
                            </div>
                            <ul aria-label="Share distribution" className="flex min-w-0 flex-col gap-3.5 text-xs">
                                {slices.map(slice => (
                                    <li className="min-w-0" key={slice.id}>
                                        <div className="flex min-w-0 items-baseline gap-3">
                                            <span className="min-w-0 flex-1 truncate font-medium" title={slice.name}>{slice.name}</span>
                                            <span className="text-muted-foreground hidden shrink-0 tabular-nums min-[420px]:inline">{formatShares(slice.value)}</span>
                                            <span className="w-12 shrink-0 text-right font-medium tabular-nums">{percent.format(slice.value / total)}</span>
                                        </div>
                                        <div aria-hidden className="bg-muted mt-1.5 h-1 overflow-hidden rounded-full">
                                            <div className="h-full rounded-full" style={{ background: slice.fill, width: `${slice.value / total * 100}%` }} />
                                        </div>
                                        <span className="sr-only">{`${formatShares(slice.value)} ${unitLabel}`}</span>
                                    </li>
                                ))}
                                <li className="text-muted-foreground flex justify-between gap-3 border-t pt-2.5 tabular-nums">
                                    <span>{`${formatShares(total)} loaded ${unitLabel}`}</span>
                                    <span>100%</span>
                                </li>
                            </ul>
                        </div>
                    )
                : <p className="text-muted-foreground py-4 text-xs">No comparable positive share holdings in the loaded rows.</p>}
            <p className="text-muted-foreground max-w-[90ch] text-xs leading-relaxed">{description}</p>
        </figure>
    );
}
