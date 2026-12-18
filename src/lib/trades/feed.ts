import type { V2InsiderTrade, V2PoliticianTrade } from "@/lib/api/types";

/** One row of the Trades feed: an insider trade (Forms 3 / 4 / 5) or a politician trade (STOCK Act), each in its family's own shape. */
export type FeedTrade = { kind: "insider"; row: V2InsiderTrade } | { kind: "politician"; row: V2PoliticianTrade };

/** Ids are unique within a family only. */
export const feedKey = (trade: FeedTrade) => `${trade.kind}:${trade.row.id}`;

/** The filed day (`YYYY-MM-DD`): the politician row carries a day, the insider row an instant. */
export const filedDay = (trade: FeedTrade) => trade.row.filed_at.slice(0, 10);

/** Newest first: the filed day, then the instant of an insider row (a politician row has none: after the insiders of its day), then kind and id. */
export function compareFeed(a: FeedTrade, b: FeedTrade): number {
    const day = filedDay(b).localeCompare(filedDay(a));

    if (day !== 0) return day;

    const instant = (trade: FeedTrade) => (trade.kind === "insider" ? trade.row.filed_at : "");

    return instant(b).localeCompare(instant(a)) || a.kind.localeCompare(b.kind) || b.row.id.localeCompare(a.row.id);
}

export type FeedSource<TRow> = {
    /** More pages exist after the loaded ones. */
    hasMore: boolean;
    rows: ReadonlyArray<TRow>;
};

/**
 * The "All" tab: the two sources merged by `filed_at`, each paged by its own cursor. A merged list may only show rows
 * from the point both sources have covered: a source with more pages could still hold a row newer than the oldest one
 * loaded from the other, so rows older than the OLDEST loaded day of a source with more pages stay hidden until it
 * loads on (`hiddenCount` says how many wait). Within the day of that frontier the order may shift once more loads.
 */
export function mergeFeed(insiders: FeedSource<V2InsiderTrade>, politicians: FeedSource<V2PoliticianTrade>): { hiddenCount: number; rows: Array<FeedTrade> } {
    const all: Array<FeedTrade> = [
        ...insiders.rows.map((row): FeedTrade => ({ kind: "insider", row })),
        ...politicians.rows.map((row): FeedTrade => ({ kind: "politician", row })),
    ].sort(compareFeed);

    const frontier = (source: FeedSource<{ filed_at: string }>) => (source.hasMore && source.rows.length > 0 ? source.rows.reduce((oldest, row) => (row.filed_at.slice(0, 10) < oldest ? row.filed_at.slice(0, 10) : oldest), "9999-12-31") : "");

    const watermark = [frontier(insiders), frontier(politicians)].sort().at(-1) ?? "";

    const rows = all.filter(trade => filedDay(trade) >= watermark);

    return { hiddenCount: all.length - rows.length, rows };
}

/** Live rows on top (newest first, as they arrived), the loaded rows below; a row the page already holds is shown once. */
export function withLiveRows(live: ReadonlyArray<FeedTrade>, loaded: ReadonlyArray<FeedTrade>): Array<FeedTrade> {
    const seen = new Set<string>();

    return [...live, ...loaded].filter((trade) => {
        const key = feedKey(trade);

        if (seen.has(key)) return false;

        seen.add(key);

        return true;
    });
}
