import * as React from "react";

import type { LiveTradesStop } from "@/lib/live/use-live-trades";
import type { FeedTrade } from "@/lib/trades/feed";
import type { TradesFeedSearch } from "@/lib/trades/feed-search";

import { usePoliticianTradesInfinite } from "@/lib/api/people-trades-queries";
import { useApiBaseUrl, useV2InsiderTradesInfinite } from "@/lib/api/queries";
import { liveTradeKey, useLiveTrades } from "@/lib/live/use-live-trades";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { mergeFeed, withLiveRows } from "@/lib/trades/feed";
import { feedRequests, liveSubscriptions } from "@/lib/trades/feed-search";

export const FEED_PAGE_SIZE = 50;

/**
 * The Trades feed's rows: each source (insider trades, politician trades) read by its own cursor, merged by `filed_at`
 * (`mergeFeed`), the live channels' rows on top of it (newest first, one per row id; nothing live below the PRO plan:
 * `live` false opens no socket). "Load more" asks the next page of every source that has one.
 */
export function useTradesFeed({ live, onLiveStop, search }: { live: boolean; onLiveStop: (stop: LiveTradesStop) => void; search: TradesFeedSearch }) {
    const requests = feedRequests(search);

    const insiders = useV2InsiderTradesInfinite({
        company: requests.insiders.enabled ? requests.insiders.company ?? "" : "",
        feed: requests.insiders.enabled && !requests.insiders.company,
        limit: FEED_PAGE_SIZE,
        side: requests.insiders.side,
        sort: "-filed_at",
    });

    const politicians = usePoliticianTradesInfinite({
        chamber: requests.politicians.chamber,
        company: requests.politicians.company,
        enabled: requests.politicians.enabled,
        limit: FEED_PAGE_SIZE,
        side: requests.politicians.side,
        sort: "-filed_at",
    });

    const apiKey = useApiKeyStore(s => s.apiKey);

    const apiKeyUpdatedAt = useApiKeyStore(s => s.apiKeyUpdatedAt);

    const baseUrl = useApiBaseUrl();

    const { refetch: refetchInsiders } = insiders;

    const { refetch: refetchPoliticians } = politicians;

    // Trades missed while the socket was down are not replayed: the lists are read again.
    const onResubscribed = React.useCallback(() => {
        void refetchInsiders();

        void refetchPoliticians();
    }, [refetchInsiders, refetchPoliticians]);

    const subscriptions = liveSubscriptions(search);

    const stream = useLiveTrades({ apiKey, apiKeyUpdatedAt, baseUrl, enabled: live, insiders: subscriptions.insiders, onResubscribed, onStop: onLiveStop, politicians: subscriptions.politicians });

    const insiderRows = React.useMemo(() => (requests.insiders.enabled ? insiders.data?.pages.flatMap(page => page.data) ?? [] : []), [insiders.data, requests.insiders.enabled]);

    const politicianRows = React.useMemo(() => (requests.politicians.enabled ? politicians.data?.pages.flatMap(page => page.data) ?? [] : []), [politicians.data, requests.politicians.enabled]);

    const insidersMore = requests.insiders.enabled && insiders.hasNextPage;

    const politiciansMore = requests.politicians.enabled && politicians.hasNextPage;

    const merged = mergeFeed({ hasMore: insidersMore, rows: insiderRows }, { hasMore: politiciansMore, rows: politicianRows });

    const liveRows: Array<FeedTrade> = stream.items.map((row): FeedTrade => (row.kind === "insider" ? { kind: "insider", row: row.item } : { kind: "politician", row: row.item }));

    const rows = withLiveRows(liveRows, merged.rows);

    const enabledSources = [requests.insiders.enabled ? insiders : null, requests.politicians.enabled ? politicians : null].filter(source => source !== null);

    return {
        error: enabledSources.find(source => source.error)?.error ?? null,
        hasNextPage: insidersMore || politiciansMore,
        hiddenCount: merged.hiddenCount,
        isFetchingNextPage: insiders.isFetchingNextPage || politicians.isFetchingNextPage,
        isLoading: enabledSources.some(source => source.isLoading),
        liveIds: new Set(stream.items.map(liveTradeKey)),
        liveMode: stream.mode,
        onLoadMore: () => {
            if (insidersMore) void insiders.fetchNextPage();

            if (politiciansMore) void politicians.fetchNextPage();
        },
        rows,
    };
}
