import { Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import type { OwnershipSlice } from "@/lib/sec/ownership-distribution";

import { SecurityLink } from "@/components/sec/security-link";
import { formatShares } from "@/lib/format";
import { largestOwnershipSlices } from "@/lib/sec/ownership-distribution";

const COLORS = ["var(--series-3)", "var(--series-1)", "var(--series-4)", "var(--series-7)", "var(--series-5)", "var(--muted-foreground)"];

const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, style: "percent" });

const compact = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, notation: "compact" });

type AuthoritativeParts = {
    stock: string;
    potential: string;
    target: string;
    total: string;
};

type PieSlice = OwnershipSlice & { parts?: AuthoritativeParts };

/** Validate geometry against the exact amount, including nonzero decimals that round to zero. */
function isChartMagnitude(exact: string, value: number) {
    if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) return false;

    if (value === 0) return !/[1-9]/.test(exact);

    return value !== Number.MAX_SAFE_INTEGER || !/\.[0-9]*[1-9]/.test(exact);
}

function ShareComponents({ parts }: { parts: AuthoritativeParts }) {
    return (
        <dl className="text-muted-foreground grid grid-cols-[minmax(0,1fr)_fit-content(50%)] gap-x-3 gap-y-0.5 tabular-nums [&_dd]:wrap-anywhere">
            <dt>Actual shares</dt>
            <dd className="text-right">{parts.stock}</dd>
            <dt>Other potential shares</dt>
            <dd className="text-right">{parts.potential}</dd>
            <dt>Performance target shares</dt>
            <dd className="text-right">{parts.target}</dd>
            <dt className="text-foreground font-medium">Combined chartable total</dt>
            <dd className="text-foreground text-right font-medium">{parts.total}</dd>
        </dl>
    );
}

/** Ordinary holders use loaded rows. A supplied scope preserves the publisher's full-filter slices and exact total. */
export function OwnershipPie({ description, rows, scope, title, totalLabel = "Loaded shares", unitLabel = "shares" }: {
    description: string;
    rows: ReadonlyArray<PieSlice>;
    scope?: { label?: string; total: string };
    title: string;
    totalLabel?: string;
    unitLabel?: string;
}) {
    const selected: ReadonlyArray<PieSlice> = scope ? rows : largestOwnershipSlices(rows);

    const slices = selected.map((row, index) => ({ ...row, fill: COLORS[index % COLORS.length] }));

    const total = scope ? Number(scope.total.replaceAll(",", "")) : slices.reduce((sum, row) => sum + row.value, 0);

    const chartable = !scope || (isChartMagnitude(scope.total, total) && slices.every((slice) => {
        if (!slice.parts || !isChartMagnitude(slice.parts.total, slice.value)) return false;

        return slice.value === 0 || (total > 0 && slice.value <= total && slice.value / total > 0);
    }));

    const showPie = chartable && total > 0;

    const shareText = (value: number) => scope && value > 0 && value / total < 0.0005 ? "<0.1%" : percent.format(value / total);

    return (
        <figure aria-label={title} className="mb-5 space-y-3 border-b pb-5" data-testid="ownership-pie">
            <figcaption className="text-sm font-medium">{title}</figcaption>
            {!chartable && (
                <p className="text-muted-foreground text-xs">The chart cannot represent these amounts at a safe precision. Exact amounts are shown below.</p>
            )}
            {showPie || !chartable
                ? (
                        <div className={showPie ? "grid max-w-4xl min-w-0 items-center gap-5 sm:grid-cols-[260px_minmax(0,1fr)] sm:gap-8" : "max-w-3xl"}>
                            {showPie && (
                                <div aria-hidden className="relative mx-auto h-64 w-full max-w-64">
                                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1">
                                        <span className="text-3xl font-semibold tracking-tight tabular-nums" title={scope?.total}>{compact.format(total)}</span>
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

                                                    const slice = slices.find(candidate => candidate.id === item.payload?.id);

                                                    if (slice?.parts) {
                                                        return (
                                                            <div className="bg-popover text-popover-foreground max-w-72 rounded-lg border px-3 py-2.5 text-xs shadow-lg">
                                                                <div className="mb-2 font-medium break-words">{slice.name}</div>
                                                                <ShareComponents parts={slice.parts} />
                                                            </div>
                                                        );
                                                    }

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
                            )}
                            <ul aria-label={scope ? `Share distribution over ${scope.label ?? "the full filter"}` : "Share distribution"} className="flex min-w-0 flex-col gap-3.5 text-xs">
                                {slices.map(slice => (
                                    <li className="min-w-0" key={slice.id}>
                                        <div className="flex min-w-0 items-baseline gap-3">
                                            <span className="min-w-0 flex-1 truncate font-medium" title={slice.name}>
                                                {slice.link ? <SecurityLink security={slice.link}>{slice.name}</SecurityLink> : slice.name}
                                            </span>
                                            {showPie
                                                ? (
                                                        <>
                                                            <span className="text-muted-foreground hidden shrink-0 tabular-nums min-[420px]:inline">{slice.parts?.total ?? formatShares(slice.value)}</span>
                                                            <span className="w-12 shrink-0 text-right font-medium tabular-nums">{shareText(slice.value)}</span>
                                                        </>
                                                    )
                                                : <span className="text-muted-foreground w-1/2 text-right wrap-anywhere tabular-nums">{slice.parts?.total}</span>}
                                        </div>
                                        {showPie && (
                                            <div aria-hidden className="bg-muted mt-1.5 h-1 overflow-hidden rounded-full">
                                                <div className="h-full rounded-full" style={{ background: slice.fill, width: `${slice.value / total * 100}%` }} />
                                            </div>
                                        )}
                                        {slice.parts
                                            ? (
                                                    <details className="mt-1.5">
                                                        <summary aria-label={`Share breakdown for ${slice.name}`} className="text-muted-foreground hover:text-foreground w-fit cursor-pointer">Share breakdown</summary>
                                                        <div className="mt-1 max-w-xs"><ShareComponents parts={slice.parts} /></div>
                                                    </details>
                                                )
                                            : <span className="sr-only">{`${formatShares(slice.value)} ${unitLabel}`}</span>}
                                    </li>
                                ))}
                                <li className="text-muted-foreground flex justify-between gap-3 border-t pt-2.5 tabular-nums">
                                    <span className={showPie ? undefined : "min-w-0 wrap-anywhere"}>{scope ? `${scope.total} ${unitLabel} across ${scope.label ?? "the full filter"}` : `${formatShares(total)} loaded ${unitLabel}`}</span>
                                    {showPie && <span>100%</span>}
                                </li>
                            </ul>
                        </div>
                    )
                : <p className="text-muted-foreground py-4 text-xs">{scope ? `No comparable positive shares in ${scope.label ?? "the full filter"}.` : "No comparable positive share holdings in the loaded rows."}</p>}
            <p className="text-muted-foreground max-w-[90ch] text-xs leading-relaxed">{description}</p>
        </figure>
    );
}
