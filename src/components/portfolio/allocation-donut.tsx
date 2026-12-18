import { Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import type { V2PortfolioSector } from "@/lib/api/types";

import { percent } from "@/lib/earnings/labels";

const COLORS = ["var(--series-3)", "var(--series-1)", "var(--series-4)", "var(--series-7)", "var(--series-5)", "var(--series-2)", "var(--series-6)", "var(--muted-foreground)"];

/** Sectors beyond this many fold into "Other sectors" so the legend stays readable. */
const MAX_SLICES = 8;

/** The sector weights as slices, largest first; the tail beyond `MAX_SLICES` is one "Other sectors" slice. */
export function sectorSlices(sectors: ReadonlyArray<V2PortfolioSector>): Array<{ fill: string; name: string; weight: number }> {
    const sorted = [...sectors.filter(sector => sector.weight > 0)].sort((a, b) => b.weight - a.weight);

    const head = sorted.slice(0, MAX_SLICES - 1);

    const tail = sorted.slice(MAX_SLICES - 1);

    const slices = tail.length > 1 ? [...head, { sector: "Other sectors", weight: tail.reduce((sum, sector) => sum + sector.weight, 0) }] : sorted.slice(0, MAX_SLICES);

    return slices.map((slice, index) => ({ fill: COLORS[index % COLORS.length], name: slice.sector, weight: slice.weight }));
}

/** The portfolio's sector donut with its legend (name, weight bar, share). `title` names the figure for assistive tech. */
export function AllocationDonut({ sectors, title = "Allocation by sector" }: { sectors: ReadonlyArray<V2PortfolioSector>; title?: string }) {
    const slices = sectorSlices(sectors);

    if (slices.length === 0) return <p className="text-muted-foreground text-sm">No sector weights at this date.</p>;

    return (
        <figure aria-label={title} className="grid max-w-3xl min-w-0 items-center gap-5 sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-8" data-testid="allocation-donut">
            <div aria-hidden className="mx-auto h-56 w-full max-w-56">
                <ResponsiveContainer height="100%" initialDimension={{ height: 224, width: 224 }} width="100%">
                    <PieChart accessibilityLayer={false}>
                        <Pie cornerRadius={3} data={slices} dataKey="weight" innerRadius="64%" isAnimationActive={false} nameKey="name" outerRadius="94%" paddingAngle={2} stroke="none" />
                        <Tooltip
                            content={({ active, payload }) => {
                                const item = payload[0];

                                if (!active || !item) return null;

                                return (
                                    <div className="bg-popover text-popover-foreground rounded-lg border px-3 py-2 text-xs shadow-lg">
                                        <span className="font-medium">{item.name}</span>
                                        {` · ${percent(Number(item.value))}`}
                                    </div>
                                );
                            }}
                            offset={16}
                        />
                    </PieChart>
                </ResponsiveContainer>
            </div>
            <ul aria-label="Sector weights" className="flex min-w-0 flex-col gap-3 text-xs">
                {slices.map(slice => (
                    <li className="min-w-0" key={slice.name}>
                        <div className="flex min-w-0 items-baseline gap-3">
                            <span className="min-w-0 flex-1 truncate font-medium" title={slice.name}>{slice.name}</span>
                            <span className="w-14 shrink-0 text-right font-medium tabular-nums">{percent(slice.weight)}</span>
                        </div>
                        <div aria-hidden className="bg-muted mt-1 h-1 overflow-hidden rounded-full">
                            <div className="h-full rounded-full" style={{ background: slice.fill, width: `${Math.min(100, slice.weight * 100)}%` }} />
                        </div>
                    </li>
                ))}
            </ul>
        </figure>
    );
}
