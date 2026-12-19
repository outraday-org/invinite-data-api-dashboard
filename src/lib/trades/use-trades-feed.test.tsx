// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { V2InsiderTrade, V2PoliticianTrade } from "@/lib/api/types";

import { feedKey } from "./feed";
import { tradesFeedSearchSchema } from "./feed-search";
import { INSIDER_GRANT, INSIDER_TRADE, POLITICIAN_SALE, POLITICIAN_TRADE } from "./trades-fixtures";
import { useTradesFeed } from "./use-trades-feed";

const h = vi.hoisted(() => ({
    insiders: vi.fn(),
    live: vi.fn(),
    politicians: vi.fn(),
}));

vi.mock("@/lib/api/queries", () => ({ useApiBaseUrl: () => "https://api.example.com", useV2InsiderTradesInfinite: h.insiders }));

vi.mock("@/lib/api/people-trades-queries", () => ({ usePoliticianTradesInfinite: h.politicians }));

vi.mock("@/lib/live/use-live-trades", () => ({ liveTradeKey: (row: { item: { id: string }; kind: string }) => `${row.kind}:${row.item.id}`, useLiveTrades: h.live }));

vi.mock("@/lib/stores/api-key-store", () => ({ useApiKeyStore: (select: (state: { apiKey: string; apiKeyUpdatedAt: number }) => unknown) => select({ apiKey: "k", apiKeyUpdatedAt: 1 }) }));

function page<TRow>(rows: Array<TRow>, hasNextPage = false) {
    return { data: { pages: [{ data: rows }] }, error: null, fetchNextPage: vi.fn(), hasNextPage, isFetchingNextPage: false, isLoading: false, refetch: vi.fn() };
}

beforeEach(() => {
    h.insiders.mockReset().mockReturnValue(page<V2InsiderTrade>([INSIDER_TRADE, INSIDER_GRANT]));

    h.politicians.mockReset().mockReturnValue(page<V2PoliticianTrade>([POLITICIAN_TRADE, POLITICIAN_SALE]));

    h.live.mockReset().mockReturnValue({ arrivals: new Map(), items: [], mode: "live" });
});

describe("useTradesFeed", () => {
    it("merges both sources newest filed first and puts live rows on top, one per kind and id", () => {
        const liveNew: V2PoliticianTrade = { ...POLITICIAN_TRADE, filed_at: "2026-12-10", id: "live-1" };

        // A live frame of a row the REST page already holds is not shown twice.
        h.live.mockReturnValue({ arrivals: new Map(), items: [{ arrivedAt: "t", item: liveNew, kind: "politician" }, { arrivedAt: "t", item: INSIDER_TRADE, kind: "insider" }], mode: "live" });

        const { result } = renderHook(() => useTradesFeed({ live: true, onLiveStop: vi.fn(), search: tradesFeedSearchSchema.parse({}) }));

        expect(result.current.rows.map(feedKey)).toEqual(["politician:live-1", "insider:it-1", "insider:it-2", "politician:pt-1", "politician:pt-2"]);

        expect(result.current.liveIds).toEqual(new Set(["insider:it-1", "politician:live-1"]));
    });

    it("asks the insider feed without a company (feed) and Load more asks every source with a next page", () => {
        const insiders = page<V2InsiderTrade>([INSIDER_TRADE], true);

        const politicians = page<V2PoliticianTrade>([POLITICIAN_TRADE], true);

        h.insiders.mockReturnValue(insiders);

        h.politicians.mockReturnValue(politicians);

        const { result } = renderHook(() => useTradesFeed({ live: false, onLiveStop: vi.fn(), search: tradesFeedSearchSchema.parse({}) }));

        expect(h.insiders).toHaveBeenLastCalledWith(expect.objectContaining({ company: "", feed: true, sort: "-filed_at" }));

        expect(h.live).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));

        expect(result.current.hasNextPage).toBe(true);

        result.current.onLoadMore();

        expect(insiders.fetchNextPage).toHaveBeenCalledTimes(1);

        expect(politicians.fetchNextPage).toHaveBeenCalledTimes(1);
    });

    it("a tab reads its source only: the other hook stays idle", () => {
        renderHook(() => useTradesFeed({ live: false, onLiveStop: vi.fn(), search: tradesFeedSearchSchema.parse({ tab: "politicians" }) }));

        expect(h.insiders).toHaveBeenLastCalledWith(expect.objectContaining({ company: "", feed: false }));

        expect(h.politicians).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }));

        renderHook(() => useTradesFeed({ live: false, onLiveStop: vi.fn(), search: tradesFeedSearchSchema.parse({ company: "aapl", tab: "insiders" }) }));

        expect(h.insiders).toHaveBeenLastCalledWith(expect.objectContaining({ company: "AAPL", feed: false }));

        expect(h.politicians).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
    });
});
