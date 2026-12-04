import {
    Area,
    ComposedChart,
    Line,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";

import type { V2GuidanceItem } from "@/lib/api/types";

import { AXIS_TICK } from "@/components/charts/chart-parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { LoadMoreButton } from "@/components/ui/load-more-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { guidanceKindFilter } from "@/lib/api/guidance-contract";
import { useV2GuidanceInfinite } from "@/lib/api/queries";
import { FILL_PAGES_MAX, useAutoLoadPages } from "@/lib/api/use-auto-load-pages";
import { BASIS_LABELS, formatGuidanceValue, PERIOD_KIND_LABELS, STATEMENT_KIND_HINTS, statementKindLabel } from "@/lib/earnings/labels";
import { formatDay } from "@/lib/format";
import { cn } from "@/lib/utils";

import { EventLink } from "../event-link";
import { Notice } from "../media-state";
import { DirectionChip, GuidanceValue, isQualitativeGuidance } from "./guidance-table";

export type GuidanceHistoryTarget = {
    basis: V2GuidanceItem["basis"];
    currency: V2GuidanceItem["currency"];
    label: string;
    metric: string;
    periodKind: V2GuidanceItem["period_kind"];
    periodLabel: V2GuidanceItem["period_label"];
    /** The clicked item's kind; null = unclassified (asked as the `unclassified` selector). */
    statementKind: V2GuidanceItem["statement_kind"];
    unit: V2GuidanceItem["unit"];
};

/** A signed delta in the item's unit ("+$200.00 M", "−1.5%"); null → "—". */
function formatDelta(delta: null | number, unit: null | string, currency: null | string) {
    if (delta === null) return "—";

    const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";

    return `${sign}${formatGuidanceValue(Math.abs(delta), unit, currency)}`;
}

/** The call day of a guidance row (`conference_date` is a timestamp in v2). */
const callDay = (conferenceDate: null | string) => formatDay(conferenceDate);

function HistoryBody({ company, historicalTicker, target }: { company: string; historicalTicker?: string; target: GuidanceHistoryTarget }) {
    const query = useV2GuidanceInfinite({
        basis: target.basis,
        company,
        limit: 200,
        metric: target.metric,
        periodKind: target.periodKind,
        sort: "-conference_date",
        statementKind: guidanceKindFilter(target.statementKind),
    });

    const { data, error, fetchNextPage, hasNextPage, invalidCursor, isFetching, isFetchNextPageError, refetch } = query;

    useAutoLoadPages({ ...query, hasNextPage: Boolean(hasNextPage), pageCount: data?.pages.length }, {
        enabled: !error,
        max: FILL_PAGES_MAX,
    });

    const series = data?.pages.flatMap(page => page.data) ?? [];

    // Keep same-period incompatible results on the timeline as gaps; leave successive periods in the table.
    const comparablePeriod = Boolean(target.periodLabel.trim()) && target.metric !== "";

    const points = series.filter(entry => entry.period_label === target.periodLabel).reverse().map((entry) => {
        const comparable = comparablePeriod && entry.metric_normalized === target.metric
            && entry.period_kind === target.periodKind
            && entry.basis === target.basis
            && entry.statement_kind === target.statementKind
            && entry.unit === target.unit
            && entry.currency === target.currency
            && entry.direction !== "withdrawn";

        const { high, low, midpoint } = entry;

        return {
            band: comparable && low !== null && high !== null && low !== high ? [low, high] : null,
            label: callDay(entry.conference_date),
            midpoint: comparable ? midpoint : null,
        };
    });

    const retry = (
        <Button
            disabled={isFetching}
            onClick={() => isFetchNextPageError ? void fetchNextPage() : void refetch()}
            type="button"
            variant="outline"
        >
            Retry
        </Button>
    );

    if (!data) {
        return error
            ? <ErrorState action={retry} error={error} title="Failed to load guidance history" />
            : <Skeleton className="h-64 w-full" />;
    }

    if (!error && series.length === 0 && !hasNextPage && !invalidCursor) return <Notice title="No history for this metric" />;

    const format = (value: number) => formatGuidanceValue(value, target.unit, target.currency, 4);

    return (
        <div className="flex flex-col gap-3">
            {points.some(point => point.midpoint !== null || point.band !== null) && (
                <section aria-label={`Outlook for ${target.periodLabel}`} className="flex flex-col gap-1">
                    <h3 className="text-sm font-medium">{`Outlook for ${target.periodLabel}`}</h3>
                    {target.currency && <p className="text-muted-foreground text-xs">{target.currency}</p>}
                    <div className="border-border/70 bg-muted/20 h-64 w-full rounded-lg border p-3">
                        <ResponsiveContainer height="100%" width="100%">
                            <ComposedChart data={points} margin={{ bottom: 0, left: 4, right: 20, top: 12 }}>
                                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} />
                                <YAxis tick={AXIS_TICK} tickFormatter={format} width={72} />
                                <Tooltip
                                    formatter={value => (Array.isArray(value)
                                        ? value.map(item => (typeof item === "number" ? format(item) : item)).join(" – ")
                                        : typeof value === "number" ? format(value) : value)}
                                />
                                <Area
                                    connectNulls={false}
                                    dataKey="band"
                                    fill="var(--color-chart-1)"
                                    fillOpacity={0.15}
                                    name="Range"
                                    stroke="none"
                                    type="linear"
                                />
                                <Line
                                    connectNulls={false}
                                    dataKey="midpoint"
                                    dot={{ r: 3 }}
                                    name="Point or midpoint"
                                    stroke="var(--color-chart-1)"
                                    strokeWidth={2}
                                    type="linear"
                                />
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                </section>
            )}

            {invalidCursor && <Notice title="Guidance pagination stopped before all rows loaded" />}

            {error && <ErrorState action={retry} error={error} title="Failed to load guidance history" />}

            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Call</TableHead>
                        <TableHead>Period</TableHead>
                        <TableHead>Outlook</TableHead>
                        <TableHead>Comparison</TableHead>
                        <TableHead>Δ low</TableHead>
                        <TableHead>Δ midpoint</TableHead>
                        <TableHead>Δ high</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {series.map((entry, index) => (
                        // A call can guide several periods: event id + period label + order.
                        <TableRow key={`${entry.event_id ?? ""}:${entry.period_label}:${entry.statement_kind ?? "unclassified"}:${index}`}>
                            <TableCell>
                                {entry.event_id
                                    ? (
                                            <EventLink className="underline-offset-4 hover:underline" event={{ event_id: entry.event_id, symbol: entry.company.ticker ?? company }} ticker={historicalTicker}>
                                                {callDay(entry.conference_date)}
                                            </EventLink>
                                        )
                                    : callDay(entry.conference_date)}
                            </TableCell>
                            <TableCell>{entry.period_label}</TableCell>
                            <TableCell className={cn(isQualitativeGuidance(entry) && "whitespace-normal")}><GuidanceValue item={entry} /></TableCell>
                            <TableCell><DirectionChip item={entry} /></TableCell>
                            <TableCell className="tabular-nums">{formatDelta(entry.change_vs_prior?.low_delta ?? null, entry.unit, entry.currency)}</TableCell>
                            <TableCell className="tabular-nums">{formatDelta(entry.change_vs_prior?.midpoint_delta ?? null, entry.unit, entry.currency)}</TableCell>
                            <TableCell className="tabular-nums">{formatDelta(entry.change_vs_prior?.high_delta ?? null, entry.unit, entry.currency)}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>

            <LoadMoreButton
                hasNextPage={Boolean(hasNextPage) && !isFetchNextPageError}
                isFetchingNextPage={isFetching}
                onLoadMore={() => fetchNextPage()}
            />
        </div>
    );
}

/**
 * The chart shows the clicked target period and unit. The table retains all periods of the
 * requested metric, period kind and basis, with the API's prior-call comparisons.
 */
export function GuidanceHistoryPanel({
    company,
    historicalTicker,
    onClose,
    target,
}: {
    company: string;
    historicalTicker?: string;
    onClose: () => void;
    target: GuidanceHistoryTarget | null;
}) {
    return (
        <Dialog onOpenChange={open => !open && onClose()} open={target !== null}>
            <DialogContent className="sm:max-w-3xl">
                {target && (
                    <>
                        <DialogHeader>
                            <DialogTitle>{`${target.label} guidance history`}</DialogTitle>
                            <DialogDescription>
                                {`${statementKindLabel(target.statementKind)} · ${PERIOD_KIND_LABELS[target.periodKind]} guidance · ${target.basis === "unknown" ? "basis unknown" : BASIS_LABELS[target.basis]} · newest call first in the table`}
                                {target.statementKind ? ` · ${STATEMENT_KIND_HINTS[target.statementKind]}` : ""}
                            </DialogDescription>
                        </DialogHeader>
                        <HistoryBody company={company} historicalTicker={historicalTicker} target={target} />
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
