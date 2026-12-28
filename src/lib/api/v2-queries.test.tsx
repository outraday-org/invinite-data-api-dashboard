// @vitest-environment jsdom
import type * as React from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useApiKeyStore } from "@/lib/stores/api-key-store";

import { ApiRequestError } from "./errors";
import {
    invalidateInstrumentIdentityQueries,
    useFund,
    useInstrumentsInfinite,
    useV2DividendsInfinite,
    useV2DividendSummary,
    useV2SplitsInfinite,
} from "./queries";
import { getFund, getInstruments, getV2Dividends, getV2DividendSummary, getV2Splits } from "./server-functions";

vi.mock("./server-functions", () => ({
    getFund: vi.fn(),
    getInstruments: vi.fn(),
    getV2Dividends: vi.fn(),
    getV2DividendSummary: vi.fn(),
    getV2Splits: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const getDividends = vi.mocked(getV2Dividends);

function row(exDate: string) {
    return {
        cash_amount: 0.25,
        company: { cik: "0000320193", ticker: "AAPL" },
        currency: "USD",
        declaration_date: exDate,
        dividend_type: "CD",
        ex_dividend_date: exDate,
        frequency: 4,
        fund: null,
        pay_date: exDate,
        record_date: exDate,
        symbol: "AAPL",
    };
}

function wrapper({ children }: { children: React.ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    getDividends.mockReset();

    useApiKeyStore.setState({ apiKey: "test-key", hasHydrated: true });
});

describe("useV2DividendsInfinite", () => {
    it("pages by next_cursor with the same filters, and stops at a null cursor", async () => {
        getDividends
            .mockResolvedValueOnce({ data: [row("2026-08-11")], has_more: true, meta: {}, next_cursor: "c2" })
            .mockResolvedValueOnce({ data: [row("2026-05-12")], has_more: false, meta: {}, next_cursor: null });

        const { result } = renderHook(() => useV2DividendsInfinite({ limit: 1, sort: "-ex_date", symbol: "AAPL" }), { wrapper });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getDividends).toHaveBeenLastCalledWith({ data: { apiKey: "test-key", cursor: undefined, limit: 1, sort: "-ex_date", symbol: "AAPL" } });

        expect(result.current.hasNextPage).toBe(true);

        await act(() => result.current.fetchNextPage());

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));

        expect(getDividends).toHaveBeenLastCalledWith({ data: { apiKey: "test-key", cursor: "c2", limit: 1, sort: "-ex_date", symbol: "AAPL" } });

        expect(result.current.hasNextPage).toBe(false);
    });

    it("revives the problem error with its request id, never retries it and never toasts", async () => {
        const thrown = Object.assign(new Error("Unknown parameter: offset"), {
            body: { error: "unknown_parameter", message: "Unknown parameter: offset", requestId: "req_9" },
            code: "unknown_parameter",
            status: 400,
        });

        getDividends.mockRejectedValue(thrown);

        const { result } = renderHook(() => useV2DividendsInfinite({ symbol: "AAPL" }), { wrapper });

        await waitFor(() => expect(result.current.error).not.toBeNull());

        expect(result.current.error).toBeInstanceOf(ApiRequestError);

        expect((result.current.error as ApiRequestError).requestId).toBe("req_9");

        expect(getDividends).toHaveBeenCalledTimes(1);

        // The page renders the error in its table: no toast on top (task data-api-dashboard O1).
        expect(toast.error).not.toHaveBeenCalled();
    });

    it("supports instrumentId CSV lists, partitions cache from reused symbols, and invalidates stale identity entries", async () => {
        const OLD_FB_ID = "01900000000070008000000000000001";

        const SECOND_ID = "019a1234567870008000123456789abc";

        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const shared = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        getDividends
            .mockResolvedValueOnce({ data: [{ ...row("2026-08-11"), symbol: "FB" }], has_more: false, meta: {}, next_cursor: null })
            .mockResolvedValueOnce({ data: [{ ...row("2022-05-01"), currency: null, fund: null, symbol: "FB" }], has_more: true, meta: {}, next_cursor: "id_p2" })
            .mockResolvedValueOnce({ data: [{ ...row("2022-02-01"), symbol: "FB" }], has_more: false, meta: {}, next_cursor: null })
            .mockResolvedValueOnce({ data: [{ ...row("2026-09-01"), symbol: "FB" }], has_more: false, meta: {}, next_cursor: null });

        const bySymbol = renderHook(() => useV2DividendsInfinite({ symbol: "FB" }), { wrapper: shared });

        await waitFor(() => expect(bySymbol.result.current.data?.pages).toHaveLength(1));

        // Reused symbol response must never stand in for the historical permanent ID.
        const byId = renderHook(() => useV2DividendsInfinite({ instrumentId: [OLD_FB_ID, SECOND_ID], limit: 2 }), { wrapper: shared });

        await waitFor(() => expect(byId.result.current.data?.pages).toHaveLength(1));

        expect(byId.result.current.data?.pages[0].data[0].ex_dividend_date).toBe("2022-05-01");

        expect(getDividends).toHaveBeenLastCalledWith({
            data: { apiKey: "test-key", cursor: undefined, exDateGte: undefined, exDateLte: undefined, instrumentId: `${OLD_FB_ID},${SECOND_ID}`, limit: 2, sort: undefined },
        });

        await act(() => byId.result.current.fetchNextPage());

        await waitFor(() => expect(byId.result.current.data?.pages).toHaveLength(2));

        expect(getDividends).toHaveBeenLastCalledWith({
            data: { apiKey: "test-key", cursor: "id_p2", exDateGte: undefined, exDateLte: undefined, instrumentId: `${OLD_FB_ID},${SECOND_ID}`, limit: 2, sort: undefined },
        });

        // Invalidating stale symbol mapping refetches the symbol entry without clobbering the ID entry.
        await act(() => invalidateInstrumentIdentityQueries(client, { symbol: "FB" }));

        await waitFor(() => expect(bySymbol.result.current.data?.pages[0].data[0].ex_dividend_date).toBe("2026-09-01"));

        expect(byId.result.current.data?.pages[0].data[0].ex_dividend_date).toBe("2022-05-01");
    });

    it("keeps malformed or mixed selectors idle on dividends, summary, splits, instruments and funds", async () => {
        const VALID_ID = "01900000000070008000000000000001";

        vi.mocked(getV2DividendSummary).mockResolvedValue({
            annual_dividend_rate: null,
            annual_dividend_yield: null,
            as_of: null,
            company: null,
            currency: null,
            dividend_frequency: null,
            dividend_growth_3y: null,
            dividend_growth_5y: null,
            dividend_years_confirmed: null,
            instrument_id: VALID_ID,
            last_ex_date: null,
            last_payment_amount: null,
            last_payment_date: null,
            payout_ratio: null,
            symbol: "FB",
            ttm_dividends_per_share: null,
        } as never);

        vi.mocked(getV2Splits).mockResolvedValue({ data: [], has_more: false, meta: {}, next_cursor: null });

        vi.mocked(getInstruments).mockResolvedValue({ data: [], has_more: false, meta: {}, next_cursor: null });

        vi.mocked(getFund).mockResolvedValue({ fund_key: "S000002839", instrument_id: VALID_ID, symbol: "SPY" } as never);

        // Malformed uppercase / padded IDs stay idle.
        renderHook(() => useV2DividendsInfinite({ instrumentId: "019A1234567870008000123456789ABC" }), { wrapper });

        renderHook(() => useV2DividendSummary({ instrumentId: ` ${VALID_ID}` }), { wrapper });

        renderHook(() => useV2SplitsInfinite({ instrumentId: `${VALID_ID}\n` }), { wrapper });

        renderHook(() => useInstrumentsInfinite({ instrumentId: VALID_ID, q: "FB" }), { wrapper });

        renderHook(() => useFund({ instrumentId: "not-an-id" }), { wrapper });

        expect(getDividends).not.toHaveBeenCalled();

        expect(getV2DividendSummary).not.toHaveBeenCalled();

        expect(getV2Splits).not.toHaveBeenCalled();

        expect(getInstruments).not.toHaveBeenCalled();

        expect(getFund).not.toHaveBeenCalled();

        // Valid raw IDs execute without any dummy symbol.
        const summary = renderHook(() => useV2DividendSummary({ instrumentId: VALID_ID }), { wrapper });

        const splits = renderHook(() => useV2SplitsInfinite({ instrumentId: [VALID_ID], limit: 5 }), { wrapper });

        const instruments = renderHook(() => useInstrumentsInfinite({ instrumentId: VALID_ID }), { wrapper });

        const fund = renderHook(() => useFund({ instrumentId: VALID_ID }, ["coverage"]), { wrapper });

        await waitFor(() => expect(summary.result.current.data).toBeDefined());

        await waitFor(() => expect(splits.result.current.data?.pages).toHaveLength(1));

        await waitFor(() => expect(instruments.result.current.data?.pages).toHaveLength(1));

        await waitFor(() => expect(fund.result.current.data).toBeDefined());

        expect(getV2DividendSummary).toHaveBeenCalledWith({ data: { apiKey: "test-key", instrumentId: VALID_ID } });

        expect(getV2Splits).toHaveBeenCalledWith({ data: { apiKey: "test-key", cursor: undefined, instrumentId: VALID_ID, limit: 5, sort: undefined } });

        expect(getInstruments).toHaveBeenCalledWith({ data: { apiKey: "test-key", cursor: undefined, instrumentId: VALID_ID, limit: 50, query: undefined } });

        expect(getFund).toHaveBeenCalledWith({ data: { apiKey: "test-key", expand: ["coverage"], instrumentId: VALID_ID } });
    });
});
