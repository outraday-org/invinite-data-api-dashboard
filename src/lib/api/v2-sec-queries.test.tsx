// @vitest-environment jsdom
import type * as React from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FILING_FACTS } from "@/lib/sec/filing-detail-fixtures";
import http from "@/lib/sec/fixtures/manager-availability-http.json";
import { V2_FILING_10K, V2_FILING_SEARCH, V2_FILINGS, V2_HOLDERS_13F, V2_HOLDERS_OVERVIEW, V2_HOLDERS_PENDING, V2_INSIDER_TRADES, V2_IPOS, V2_LATEST_FILINGS } from "@/lib/sec/v2-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

import type { V2FilerHoldingChangesResponse, V2FilerHoldingsResponse } from "./types";

import { ApiRequestError } from "./errors";
import {
    LATEST_FILINGS_PAGE,
    refetchWhileCoveragePending,
    useFilerHoldingChangesInfinite,
    useFilerHoldingsInfinite,
    useHolderChangesInfinite,
    useHoldersInfinite,
    useInstrument,
    useLatestFilingsPage,
    useV2DocumentVersion,
    useV2Filing,
    useV2FilingFactsInfinite,
    useV2FilingSearchInfinite,
    useV2FilingsInfinite,
    useV2InsiderTradesInfinite,
    useV2IposInfinite,
} from "./queries";
import {
    getFilerHoldingChanges,
    getFilerHoldings,
    getHolderChanges,
    getHolders,
    getInstrument,
    getV2DocumentVersion,
    getV2Filing,
    getV2FilingFacts,
    getV2Filings,
    getV2FilingSearch,
    getV2InsiderTrades,
    getV2Ipos,
} from "./server-functions";

vi.mock("./server-functions", () => ({
    getFilerHoldingChanges: vi.fn(),
    getFilerHoldings: vi.fn(),
    getHolderChanges: vi.fn(),
    getHolders: vi.fn(),
    getInstrument: vi.fn(),
    getV2DocumentVersion: vi.fn(),
    getV2Filing: vi.fn(),
    getV2FilingFacts: vi.fn(),
    getV2Filings: vi.fn(),
    getV2FilingSearch: vi.fn(),
    getV2InsiderTrades: vi.fn(),
    getV2Ipos: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

function wrapper({ children }: { children: React.ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

// A problem as TanStack Start revives a thrown `ApiRequestError` (own properties of a plain Error).
const revivedProblem = (status: number, code: string, detail: string) =>
    Object.assign(new Error(detail), { body: { error: code, message: detail, requestId: "req_7" }, code, status });

beforeEach(() => {
    vi.clearAllMocks();

    useApiKeyStore.setState({ apiKey: "test-key", hasHydrated: true });
});

describe("useV2FilingsInfinite", () => {
    it("sends symbol, the form list, 8-K items, the sort and the day range as days (filed_at.gte / .lte); pages by next_cursor", async () => {
        vi.mocked(getV2Filings)
            .mockResolvedValueOnce(V2_FILINGS)
            .mockResolvedValueOnce({ ...V2_FILINGS, has_more: false, next_cursor: null });

        const { result } = renderHook(() => useV2FilingsInfinite({
            form: ["10-K"],
            from: "2026-01-01",
            items: ["2.02"],
            limit: 40,
            sort: "-filed_at",
            symbol: "AAPL",
            to: "2026-11-03",
        }), { wrapper });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getV2Filings).toHaveBeenLastCalledWith({
            data: {
                apiKey: "test-key",
                cursor: undefined,
                filedFrom: "2026-01-01",
                filedTo: "2026-11-03",
                form: ["10-K"],
                items: ["2.02"],
                limit: 40,
                sort: "-filed_at",
                symbol: "AAPL",
            },
        });

        await act(() => result.current.fetchNextPage());

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));

        expect(vi.mocked(getV2Filings).mock.lastCall?.[0]?.data).toMatchObject({ cursor: "eyJ2IjoyfQ" });

        expect(result.current.hasNextPage).toBe(false);
    });

    it("a 403 excluded problem is a page state: revived, never retried, no toast", async () => {
        vi.mocked(getV2Filings).mockRejectedValue(revivedProblem(403, "excluded", "Excluded issuer"));

        const { result } = renderHook(() => useV2FilingsInfinite({ symbol: "ABSX" }), { wrapper });

        await waitFor(() => expect(result.current.error).not.toBeNull());

        expect(result.current.error).toBeInstanceOf(ApiRequestError);

        expect((result.current.error as ApiRequestError).code).toBe("excluded");

        expect(getV2Filings).toHaveBeenCalledTimes(1);

        expect(toast.error).not.toHaveBeenCalled();
    });
});

describe("useLatestFilingsPage (/filings, market-wide)", () => {
    it("sends no symbol and no window: one page of 100 at the cursor, the forms as a list", async () => {
        vi.mocked(getV2Filings).mockResolvedValue(V2_LATEST_FILINGS);

        const { rerender, result } = renderHook(({ cursor, form }) => useLatestFilingsPage({ cursor, form }), {
            initialProps: { cursor: null as null | string, form: [] as Array<string> },
            wrapper,
        });

        await waitFor(() => expect(result.current.data).toEqual(V2_LATEST_FILINGS));

        expect(LATEST_FILINGS_PAGE).toBe(100);

        expect(getV2Filings).toHaveBeenLastCalledWith({ data: { apiKey: "test-key", cursor: undefined, form: undefined, limit: 100 } });

        rerender({ cursor: "eyJ2IjoyLCJsYXRlc3QiOnRydWV9", form: ["8-K", "S-1"] });

        await waitFor(() => expect(getV2Filings).toHaveBeenCalledTimes(2));

        expect(getV2Filings).toHaveBeenLastCalledWith({ data: { apiKey: "test-key", cursor: "eyJ2IjoyLCJsYXRlc3QiOnRydWV9", form: ["8-K", "S-1"], limit: 100 } });
    });

    it("useV2FilingsInfinite with an empty symbol stays idle (never a market-wide request)", async () => {
        const { result } = renderHook(() => useV2FilingsInfinite({ symbol: " " }), { wrapper });

        await new Promise(resolve => setTimeout(resolve, 20));

        expect(result.current.fetchStatus).toBe("idle");

        expect(getV2Filings).not.toHaveBeenCalled();
    });
});

describe("useV2Filing / useV2DocumentVersion", () => {
    it("idle without an accession / version; asks with expand=documents and a block range", async () => {
        const { rerender, result } = renderHook(({ accession }: { accession: null | string }) => useV2Filing(accession, ["documents"]), {
            initialProps: { accession: null as null | string },
            wrapper,
        });

        expect(getV2Filing).not.toHaveBeenCalled();

        vi.mocked(getV2Filing).mockResolvedValue(V2_FILING_10K);

        rerender({ accession: "0000320193-26-000026" });

        await waitFor(() => expect(result.current.data).not.toBeNull());

        expect(getV2Filing).toHaveBeenCalledWith({ data: { accession: "0000320193-26-000026", apiKey: "test-key", expand: ["documents"] } });

        const version = renderHook(() => useV2DocumentVersion(null, {}), { wrapper });

        expect(version.result.current.data).toBeNull();

        expect(getV2DocumentVersion).not.toHaveBeenCalled();
    });
});

describe("holders, holder changes and a manager's portfolio", () => {
    it("one source by cursor with the picked period; an empty symbol stays idle", async () => {
        vi.mocked(getHolders).mockResolvedValue(V2_HOLDERS_13F);

        renderHook(() => useHoldersInfinite({ source: "13f", symbol: "" }), { wrapper });

        const { result } = renderHook(() => useHoldersInfinite({ limit: 100, periodEnd: "2026-06-30", source: "13f", symbol: "AAPL" }), { wrapper });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getHolders).toHaveBeenCalledTimes(1);

        expect(getHolders).toHaveBeenCalledWith({
            data: { apiKey: "test-key", cursor: undefined, instruments: undefined, limit: 100, periodEnd: "2026-06-30", source: "13f", symbol: "AAPL" },
        });

        expect(result.current.data?.pages[0].meta).toMatchObject({ counting: expect.any(String), pinned_at: "2026-11-09T06:00:00Z" });
    });

    it("issuer files never send a period; the overview sends no source and no cursor", async () => {
        vi.mocked(getHolders).mockResolvedValue(V2_HOLDERS_OVERVIEW);

        const issuer = renderHook(() => useHoldersInfinite({ periodEnd: "2026-06-30", source: "issuer_file", symbol: "NVDA" }), { wrapper });

        await waitFor(() => expect(issuer.result.current.data).not.toBeNull());

        expect(vi.mocked(getHolders).mock.lastCall?.[0]?.data).toMatchObject({ periodEnd: undefined, source: "issuer_file" });

        const overview = renderHook(() => useHoldersInfinite({ limit: 25, symbol: "NVDA" }), { wrapper });

        await waitFor(() => expect(overview.result.current.data).not.toBeNull());

        expect(vi.mocked(getHolders).mock.lastCall?.[0]?.data).toMatchObject({ cursor: undefined, limit: 25, source: undefined, symbol: "NVDA" });

        expect(overview.result.current.hasNextPage).toBe(false);
    });

    it("changes ask by symbol and the picked period; the portfolio by CIK, idle without one", async () => {
        vi.mocked(getHolderChanges).mockResolvedValue({ data: [], has_more: false, meta: {}, next_cursor: null });

        vi.mocked(getFilerHoldings).mockResolvedValue({ data: [], has_more: false, meta: {}, next_cursor: null });

        const { result } = renderHook(() => useHolderChangesInfinite({ limit: 100, symbol: "AAPL" }), { wrapper });

        await waitFor(() => expect(result.current.data).not.toBeNull());

        expect(getHolderChanges).toHaveBeenCalledWith({ data: { apiKey: "test-key", cursor: undefined, limit: 100, symbol: "AAPL" } });

        renderHook(() => useFilerHoldingsInfinite({ cik: "" }), { wrapper });

        const portfolio = renderHook(() => useFilerHoldingsInfinite({ cik: "102909", periodEnd: "2026-09-30" }), { wrapper });

        await waitFor(() => expect(portfolio.result.current.data).not.toBeNull());

        expect(getFilerHoldings).toHaveBeenCalledTimes(1);

        expect(getFilerHoldings).toHaveBeenCalledWith({ data: { apiKey: "test-key", cik: "102909", cursor: undefined, periodEnd: "2026-09-30" } });
    });

    it("starts a new cursor chain when the comparison policy changes on either route", async () => {
        const page = { data: [], has_more: true, meta: {}, next_cursor: "pinned-page" };

        vi.mocked(getHolderChanges).mockResolvedValue(page);

        vi.mocked(getFilerHoldingChanges).mockResolvedValue(page);

        const { rerender, result } = renderHook(({ optedIn }: { optedIn: boolean }) => {
            const comparison = optedIn ? "previous_available" as const : undefined;

            return {
                filer: useFilerHoldingChangesInfinite({ cik: "102909", comparison }),
                stock: useHolderChangesInfinite({ comparison, symbol: "AAPL" }),
            };
        }, { initialProps: { optedIn: false }, wrapper });

        await waitFor(() => expect(result.current.stock.data?.pages).toHaveLength(1));

        await act(async () => {
            await result.current.stock.fetchNextPage();
        });

        expect(getHolderChanges).toHaveBeenLastCalledWith({ data: expect.objectContaining({ comparison: undefined, cursor: "pinned-page" }) });

        rerender({ optedIn: true });

        await waitFor(() => {
            for (const getChanges of [getHolderChanges, getFilerHoldingChanges]) {
                expect(getChanges).toHaveBeenLastCalledWith({ data: expect.objectContaining({ comparison: "previous_available", cursor: undefined }) });
            }
        });
    });

    it("manager quarter reads issue one request each after 31 seconds, while the security read polls", async () => {
        vi.useFakeTimers();

        try {
            const cik = "1067983";

            const periodEnd = "2026-09-30";

            const portfolioPage = http.nullPeriodWait.portfolioPending.body as V2FilerHoldingsResponse;

            const changesPage = http.nullPeriodWait.changesCurrentPending.body as V2FilerHoldingChangesResponse;

            vi.mocked(getFilerHoldings).mockResolvedValue(portfolioPage);

            // Exercise the current partial reply and a pending reply so the manager Changes policy is proven
            // independently of the current status chosen for a one-sided comparison.
            vi.mocked(getFilerHoldingChanges)
                .mockResolvedValueOnce(changesPage)
                .mockResolvedValue({ ...changesPage, meta: { ...changesPage.meta, coverage: { state: "pending" } } });

            vi.mocked(getHolderChanges).mockResolvedValue({
                data: [],
                has_more: false,
                meta: { coverage: { state: "pending" } },
                next_cursor: null,
            });

            const { result, unmount } = renderHook(() => ({
                changes: useFilerHoldingChangesInfinite({ cik, periodEnd }),
                pendingChanges: useFilerHoldingChangesInfinite({ cik, periodEnd: "2026-06-30" }),
                portfolio: useFilerHoldingsInfinite({ cik, periodEnd }),
                security: useHolderChangesInfinite({ periodEnd, symbol: "AAPL" }),
            }), { wrapper });

            await act(async () => vi.advanceTimersByTimeAsync(1));

            expect(result.current.portfolio.data?.pages[0].meta.coverage?.state).toBe("pending");

            expect(result.current.changes.data?.pages[0].meta.coverage?.state).toBe("partial");

            expect(result.current.pendingChanges.data?.pages[0].meta.coverage?.state).toBe("pending");

            expect(getFilerHoldings).toHaveBeenCalledWith({ data: { apiKey: "test-key", cik, cursor: undefined, periodEnd } });

            expect(getFilerHoldingChanges).toHaveBeenCalledWith({ data: { apiKey: "test-key", cik, cursor: undefined, periodEnd } });

            expect(getHolderChanges).toHaveBeenCalledTimes(1);

            await act(async () => vi.advanceTimersByTimeAsync(31_000));

            expect(getFilerHoldings).toHaveBeenCalledTimes(1);

            expect(getFilerHoldingChanges).toHaveBeenCalledTimes(2);

            expect(getHolderChanges).toHaveBeenCalledTimes(2);

            expect(toast.error).not.toHaveBeenCalled();

            unmount();
        }
        finally {
            vi.useRealTimers();
        }
    });

    it("a pending first page is asked again every 30 s; partial / complete are not", () => {
        const state = (page: typeof V2_HOLDERS_13F) => ({ state: { data: { pageParams: [null], pages: [page] } } });

        expect(refetchWhileCoveragePending(state(V2_HOLDERS_PENDING))).toBe(30_000);

        expect(refetchWhileCoveragePending(state(V2_HOLDERS_13F))).toBe(false);

        expect(refetchWhileCoveragePending({ state: {} })).toBe(false);
    });
});

describe("useV2InsiderTradesInfinite", () => {
    it("sends side and the filed days AS DAYS (the spec's format: date; an instant was the 400 of [FU2994]); nothing unset", async () => {
        vi.mocked(getV2InsiderTrades).mockResolvedValue(V2_INSIDER_TRADES);

        const { result } = renderHook(() => useV2InsiderTradesInfinite({ company: "AAPL", from: "2026-10-01", limit: 50, side: "sell", to: "2026-11-20" }), { wrapper });

        await waitFor(() => expect(result.current.data).not.toBeNull());

        expect(getV2InsiderTrades).toHaveBeenCalledWith({
            data: {
                apiKey: "test-key",
                company: "AAPL",
                cursor: undefined,
                filedAtGte: "2026-10-01",
                filedAtLte: "2026-11-20",
                isDerivative: undefined,
                limit: 50,
                side: "sell",
                sort: undefined,
                transactionDateGte: undefined,
                transactionDateLte: undefined,
            },
        });
    });

    it("sends the transaction days, the derivative filter and the order", async () => {
        vi.mocked(getV2InsiderTrades).mockResolvedValue(V2_INSIDER_TRADES);

        const { result } = renderHook(
            () => useV2InsiderTradesInfinite({ company: "AAPL", isDerivative: false, sort: "filed_at", tradedFrom: "2026-01-01", tradedTo: "2026-03-31" }),
            { wrapper },
        );

        await waitFor(() => expect(result.current.data).not.toBeNull());

        expect(getV2InsiderTrades).toHaveBeenCalledWith({
            data: expect.objectContaining({ isDerivative: false, sort: "filed_at", transactionDateGte: "2026-01-01", transactionDateLte: "2026-03-31" }) as unknown,
        });
    });

    it("404 not_covered (no trade ever stored) stays quiet: the page shows the state", async () => {
        vi.mocked(getV2InsiderTrades).mockRejectedValue(revivedProblem(404, "not_covered", "No insider trades are stored for this company"));

        const { result } = renderHook(() => useV2InsiderTradesInfinite({ company: "ZZZZ" }), { wrapper });

        await waitFor(() => expect(result.current.error).not.toBeNull());

        expect((result.current.error as ApiRequestError).status).toBe(404);

        expect(toast.error).not.toHaveBeenCalled();
    });
});

describe("useV2IposInfinite", () => {
    it("keeps SEC metadata bounded, unpolled and keyed to the issuer; further pages require a click", async () => {
        vi.mocked(getV2Ipos).mockResolvedValue({ ...V2_IPOS, data: [], meta: { coverage: { state: "pending" } }, next_cursor: "more" });

        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const Provider = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        const { rerender, result } = renderHook(({ company }) => useV2IposInfinite({ company, limit: 50 }, { automaticRefresh: false }), { initialProps: { company: "2156369" }, wrapper: Provider });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getV2Ipos).toHaveBeenCalledTimes(1);

        const query = client.getQueryCache().getAll()[0];

        expect(query.options).toMatchObject({ refetchOnMount: false, refetchOnReconnect: false, refetchOnWindowFocus: false });

        expect(query.options).toHaveProperty("refetchInterval", undefined);

        await act(() => result.current.fetchNextPage());

        expect(getV2Ipos).toHaveBeenLastCalledWith({ data: { apiKey: "test-key", company: "2156369", cursor: "more", limit: 50 } });

        vi.mocked(getV2Ipos).mockReturnValueOnce(new Promise(() => undefined));

        rerender({ company: "2116411" });

        expect(result.current.data).toBeNull();

        await waitFor(() => expect(getV2Ipos).toHaveBeenLastCalledWith({ data: { apiKey: "test-key", company: "2116411", cursor: undefined, limit: 50 } }));

        client.clear();
    });

    it("market-wide (no company), the stage list and the sort", async () => {
        vi.mocked(getV2Ipos).mockResolvedValue(V2_IPOS);

        const { result } = renderHook(() => useV2IposInfinite({ limit: 50, sort: "-listing_date", stage: ["priced", "trading"] }), { wrapper });

        await waitFor(() => expect(result.current.data?.pages[0].data).toHaveLength(2));

        expect(getV2Ipos).toHaveBeenCalledWith({
            data: { apiKey: "test-key", cursor: undefined, limit: 50, sort: "-listing_date", stage: ["priced", "trading"] },
        });
    });
});

describe("filings depth hooks (O7 group 3)", () => {
    it("a filing's facts: idle without an accession; the accession and concepts as sent", async () => {
        vi.mocked(getV2FilingFacts).mockResolvedValue(FILING_FACTS);

        const { rerender, result } = renderHook(({ accession }) => useV2FilingFactsInfinite(accession, "Revenues"), { initialProps: { accession: "" }, wrapper });

        expect(getV2FilingFacts).not.toHaveBeenCalled();

        rerender({ accession: "0000320193-26-000020" });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getV2FilingFacts).toHaveBeenLastCalledWith({
            data: { accession: "0000320193-26-000020", apiKey: "test-key", axis: undefined, cursor: undefined, isCustom: undefined, limit: 50, member: undefined, tag: "Revenues" },
        });
    });

    it("the filing search asks without a symbol only when marketWide; filters and days as sent", async () => {
        vi.mocked(getV2FilingSearch).mockResolvedValue(V2_FILING_SEARCH);

        renderHook(() => useV2FilingSearchInfinite({ mode: "lexical", q: "tariff", symbol: "" }), { wrapper });

        expect(getV2FilingSearch).not.toHaveBeenCalled();

        const { result } = renderHook(() => useV2FilingSearchInfinite({
            form: "8-K",
            from: "2026-11-01",
            item: "2.02",
            limit: 10,
            marketWide: true,
            mode: "lexical",
            q: "tariff",
            symbol: "",
            to: "2026-11-20",
        }), { wrapper });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getV2FilingSearch).toHaveBeenLastCalledWith({
            data: {
                apiKey: "test-key",
                caseSensitive: undefined,
                cursor: undefined,
                filedFrom: "2026-11-01",
                filedTo: "2026-11-20",
                form: "8-K",
                item: "2.02",
                limit: 10,
                mode: "lexical",
                q: "tariff",
                symbol: undefined,
            },
        });
    });
});

describe("useInstrument", () => {
    it("a failed read is not asked again by a reader that mounts later (the layout ↔ page refetch loop, UI walk F007)", async () => {
        vi.mocked(getInstrument).mockRejectedValue(revivedProblem(503, "unavailable", "The instrument store is down."));

        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const shared = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        const layout = renderHook(() => useInstrument("AAPL"), { wrapper: shared });

        await waitFor(() => expect(layout.result.current.error).toBeInstanceOf(ApiRequestError));

        const page = renderHook(() => useInstrument("AAPL"), { wrapper: shared });

        await act(async () => {
            await new Promise(resolve => setTimeout(resolve, 20));
        });

        expect(page.result.current.error).toBeInstanceOf(ApiRequestError);

        expect(layout.result.current.isLoading).toBe(false);

        expect(getInstrument).toHaveBeenCalledTimes(1);
    });
});
