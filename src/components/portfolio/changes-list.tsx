import type { V2InsiderChangeKind, V2InsiderPortfolioChange, V2InsiderPortfolioChangeItem } from "@/lib/api/types";

import { SecurityLink } from "@/components/sec/security-link";
import { Badge } from "@/components/ui/badge";
import { LoadMoreButton } from "@/components/ui/load-more-button";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { Skeleton } from "@/components/ui/skeleton";
import { percent } from "@/lib/earnings/labels";
import { DASH, formatDay, formatMoneyCompact, formatShares } from "@/lib/format";

export type ChangeFilter = "all" | V2InsiderChangeKind;

export const CHANGE_FILTER_OPTIONS: ReadonlyArray<{ label: string; value: ChangeFilter }> = [
    { label: "All", value: "all" },
    { label: "New", value: "new" },
    { label: "Increased", value: "increased" },
    { label: "Decreased", value: "decreased" },
    { label: "Closed", value: "closed" },
    { label: "Unchanged", value: "unchanged" },
];

const CHANGE_LABELS: Record<V2InsiderChangeKind, string> = { closed: "Closed", decreased: "Decreased", increased: "Increased", new: "New", unchanged: "Unchanged" };

/** The two bars of a change: the weight before and after, on one scale per row (the larger of the two is full). */
function WeightBars({ after, before }: { after: null | number; before: null | number }) {
    const scale = Math.max(before ?? 0, after ?? 0, 0.0001);

    const bar = (weight: null | number, label: string, color: string) => (
        <div aria-hidden className="bg-muted h-1.5 w-24 overflow-hidden rounded-full" title={`${label} ${percent(weight)}`}>
            <div className="h-full rounded-full" style={{ background: color, width: `${((weight ?? 0) / scale) * 100}%` }} />
        </div>
    );

    return (
        <div className="flex flex-col gap-1">
            {bar(before, "Before", "var(--muted-foreground)")}
            {bar(after, "After", "var(--series-1)")}
        </div>
    );
}

function ChangeRow({ item }: { item: V2InsiderPortfolioChangeItem }) {
    return (
        <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b py-2.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]" data-testid="portfolio-change">
            <div className="min-w-0">
                <SecurityLink className="font-medium" security={{ cik: item.company.cik, symbol: item.ticker ?? item.company.ticker }}>{item.company.name}</SecurityLink>
                <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
                    <span>{item.name ?? ""}</span>
                    {item.codes.length > 0 && <span title="Transaction codes behind the change">{`Code ${item.codes.join(", ")}`}</span>}
                </div>
            </div>
            <div className="text-xs tabular-nums max-sm:hidden">
                <div className="text-muted-foreground">Shares</div>
                <div>
                    {item.before.shares === null ? DASH : formatShares(item.before.shares)}
                    {" "}
                    →
                    {" "}
                    {item.after.shares === null ? DASH : formatShares(item.after.shares)}
                </div>
            </div>
            <div className="text-xs tabular-nums max-sm:hidden">
                <div className="text-muted-foreground">Weight</div>
                <div>
                    {percent(item.before.weight)}
                    {" "}
                    →
                    {" "}
                    {percent(item.after.weight)}
                </div>
                {item.after.value !== null && <div className="text-muted-foreground">{formatMoneyCompact(item.after.value)}</div>}
            </div>
            <div className="flex items-center gap-3">
                <WeightBars after={item.after.weight} before={item.before.weight} />
                <Badge className="w-20 justify-center" variant={item.change === "unchanged" ? "outline" : "secondary"}>{CHANGE_LABELS[item.change]}</Badge>
            </div>
        </li>
    );
}

/**
 * An insider's position changes, grouped by transaction date: exact shares and weights before / after, the two-bar mini
 * chart and a filter (All / New / Increased / Decreased / Closed / Unchanged). The filter is the API's `change=`.
 */
export function ChangesList({ changes, filter, hasNextPage, isFetchingNextPage, isLoading, onFilter, onLoadMore }: {
    changes: ReadonlyArray<V2InsiderPortfolioChange>;
    filter: ChangeFilter;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    onFilter: (filter: ChangeFilter) => void;
    onLoadMore: () => void;
}) {
    return (
        <div className="flex flex-col gap-4">
            <SegmentedButtons aria-label="Change filter" onChange={onFilter} options={CHANGE_FILTER_OPTIONS} value={filter} />
            {isLoading && changes.length === 0 && <Skeleton className="h-32 w-full" />}
            {!isLoading && changes.length === 0 && <p className="text-muted-foreground text-sm">{filter === "all" ? "No position changes reported." : "No position change of this kind."}</p>}
            {changes.map(change => (
                <section aria-label={`Changes on ${formatDay(change.date)}`} key={change.date}>
                    <h4 className="text-muted-foreground mb-1 text-xs font-medium">{formatDay(change.date)}</h4>
                    <ul>{change.items.map(item => <ChangeRow item={item} key={`${item.company.cik}:${item.name ?? ""}:${item.transaction_ids.join(",")}`} />)}</ul>
                </section>
            ))}
            <LoadMoreButton hasNextPage={hasNextPage} isFetchingNextPage={isFetchingNextPage} onLoadMore={onLoadMore} operationId="listInsiderPortfolioChanges" />
        </div>
    );
}
