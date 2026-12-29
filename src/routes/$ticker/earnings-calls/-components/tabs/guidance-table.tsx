import { ChartLine, ExternalLink } from "lucide-react";

import type { V2GuidanceItem } from "@/lib/api/types";

import { Badge } from "@/components/ui/badge";
import { LoadMoreButton } from "@/components/ui/load-more-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useV2GuidanceInfinite } from "@/lib/api/queries";
import { QUALIFIER_LABELS } from "@/lib/earnings/extraction";
import {
    BASIS_LABELS,
    DIRECTION_STYLES,
    formatGuidanceRange,
    formatGuidanceValue,
    guidanceCanonicalNote,
    guidanceComparison,
    guidanceHistoryMetric,
    guidanceMetricLabel,
    PERIOD_KIND_LABELS,
    STATEMENT_KIND_HINTS,
    statementKindLabel,
} from "@/lib/earnings/labels";
import { cn } from "@/lib/utils";

import type { CallTabProps } from "../call-tabs";

import { MediaState, NO_TRANSCRIPT_TITLE, Notice } from "../media-state";

export const EXTRACTIONS_PAGE_LIMIT = 50;

export function DirectionChip({ item }: { item: V2GuidanceItem }) {
    const style = DIRECTION_STYLES[guidanceComparison(item)];

    return <Badge className={style.className} variant="outline">{style.label}</Badge>;
}

type GuidanceNumbers = Pick<V2GuidanceItem, "high" | "low" | "midpoint">;

const hasGuidanceNumbers = ({ high, low, midpoint }: GuidanceNumbers) =>
    low !== null || high !== null || midpoint !== null;

export const isQualitativeGuidance = (item: GuidanceNumbers & Pick<V2GuidanceItem, "statement_text">) =>
    !hasGuidanceNumbers(item) && Boolean(item.statement_text?.trim());

export function GuidanceValue({ item }: { item: V2GuidanceItem }) {
    if (isQualitativeGuidance(item)) {
        return (
            <div className="flex max-w-[24rem] flex-col items-start gap-1">
                {item.qualifier && <Badge variant="outline">{QUALIFIER_LABELS[item.qualifier]}</Badge>}
                <span className="leading-snug">{item.statement_text?.trim()}</span>
            </div>
        );
    }

    if (!hasGuidanceNumbers(item)) {
        return item.direction === "withdrawn" && item.prior_item_id
            ? <span>Guidance withdrawn</span>
            : <span className="text-muted-foreground">Not available</span>;
    }

    return (
        <div className="flex flex-col whitespace-nowrap tabular-nums">
            <span>{formatGuidanceRange(item)}</span>
            {item.midpoint !== null && item.low !== null && item.high !== null && item.low !== item.high && (
                <span className="text-muted-foreground">
                    mid
                    {" "}
                    {formatGuidanceValue(item.midpoint, item.unit, item.currency)}
                </span>
            )}
        </div>
    );
}

/** What the statement is: an outlook, an intention, a declared dividend or an authorized repurchase; null stays unclassified. */
export function StatementKindBadge({ kind }: { kind: V2GuidanceItem["statement_kind"] }) {
    return (
        <Badge className={kind ? undefined : "text-muted-foreground"} title={kind ? STATEMENT_KIND_HINTS[kind] : "The statement type is not resolved."} variant="outline">
            {statementKindLabel(kind)}
        </Badge>
    );
}

function GuidanceSources({ item }: { item: V2GuidanceItem }) {
    const origins = [...new Set((item.sources ?? []).map(src => (src.origin === "press_release" ? "Release" : "Transcript")))];

    const hasAccession = Boolean(item.source_accession);

    if (origins.length === 0 && !hasAccession && !item.source_url) return null;

    return (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {origins.map(origin => <Badge key={origin} variant="outline">{origin}</Badge>)}
            {item.source_accession && (
                <a
                    className="text-primary inline-flex items-center gap-1 underline-offset-4 hover:underline"
                    href={`/filings/${encodeURIComponent(item.source_accession)}`}
                >
                    <ExternalLink className="size-3" />
                    Filing
                </a>
            )}
            {!item.source_accession && item.source_url && (
                <a className="text-primary inline-flex items-center gap-1 underline-offset-4 hover:underline" href={item.source_url} rel="noopener noreferrer" target="_blank">
                    <ExternalLink className="size-3" />
                    Release
                </a>
            )}
        </div>
    );
}

function GuidanceRow({ item, onMetricClick, showBasis, showKind }: { item: V2GuidanceItem; onMetricClick: (item: V2GuidanceItem) => void; showBasis: boolean; showKind: boolean }) {
    const label = guidanceMetricLabel(item);

    const note = guidanceCanonicalNote(item);

    return (
        <TableRow>
            <TableCell>
                {guidanceHistoryMetric(item)
                    ? (
                            <button
                                className="inline-flex items-center gap-1 text-left hover:underline"
                                onClick={() => onMetricClick(item)}
                                title="Guidance history for this metric"
                                type="button"
                            >
                                <span>{label}</span>
                                <ChartLine aria-hidden className="text-muted-foreground size-3 shrink-0" />
                            </button>
                        )
                    : label}
                {note && <div className="text-muted-foreground text-xs">{note}</div>}
            </TableCell>
            {showKind && <TableCell><StatementKindBadge kind={item.statement_kind} /></TableCell>}
            <TableCell>
                <div className="flex flex-col">
                    <span>{item.period_label}</span>
                    <span className="text-muted-foreground">{PERIOD_KIND_LABELS[item.period_kind]}</span>
                </div>
            </TableCell>
            <TableCell className={cn(isQualitativeGuidance(item) && "whitespace-normal")}>
                <GuidanceValue item={item} />
            </TableCell>
            {showBasis && <TableCell>{item.basis === "unknown" ? "Unknown" : BASIS_LABELS[item.basis]}</TableCell>}
            <TableCell>
                <div className="flex flex-col items-start gap-1">
                    <DirectionChip item={item} />
                    <GuidanceSources item={item} />
                </div>
            </TableCell>
        </TableRow>
    );
}

/** Forward guidance of the call: one consolidated item per metric, period and basis. */
export function GuidanceTable({
    eventId,
    onMetricClick,
}: Pick<CallTabProps, "eventId"> & { onMetricClick: (item: V2GuidanceItem) => void }) {
    const {
        data,
        error,
        fetchNextPage,
        hasNextPage,
        invalidCursor,
        isFetchingNextPage,
        isLoading,
    } = useV2GuidanceInfinite({ event: eventId, limit: EXTRACTIONS_PAGE_LIMIT });

    const items = data?.pages.flatMap(page => page.data) ?? [];

    const showBasis = items.some(item => item.basis !== "unknown");

    // A Type column only where it tells something: any statement besides a plain outlook.
    const showKind = items.some(item => item.statement_kind !== "outlook");

    if (error) return <MediaState error={error} notFound={NO_TRANSCRIPT_TITLE} operationId="listGuidance" title="Failed to load guidance" />;

    return (
        <div className="flex flex-col gap-2">
            {isLoading
                ? <Skeleton className="h-40 w-full" />
                : items.length === 0 && !hasNextPage && !invalidCursor
                    ? <Notice title="No guidance extracted" />
                    : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Metric</TableHead>
                                        {showKind && <TableHead>Type</TableHead>}
                                        <TableHead>Period</TableHead>
                                        <TableHead>Outlook</TableHead>
                                        {showBasis && <TableHead>Basis</TableHead>}
                                        <TableHead>Comparison</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {items.map((item, index) => {
                                        // `id` is nullable in v2: the row's position is the fallback key.
                                        const rowKey = item.id ?? `row-${index}`;

                                        return (
                                            <GuidanceRow
                                                item={item}
                                                key={rowKey}
                                                onMetricClick={onMetricClick}
                                                showBasis={showBasis}
                                                showKind={showKind}
                                            />
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        )}

            {invalidCursor && <Notice title="Guidance pagination stopped before all rows loaded" />}

            <LoadMoreButton
                hasNextPage={Boolean(hasNextPage)}
                isFetchingNextPage={isFetchingNextPage}
                onLoadMore={() => fetchNextPage()}
            />
        </div>
    );
}
