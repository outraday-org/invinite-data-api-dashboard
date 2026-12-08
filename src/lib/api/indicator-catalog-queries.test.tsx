// @vitest-environment jsdom
import type { ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useApiKeyStore } from "@/lib/stores/api-key-store";

import type { V2IndicatorCatalogResponse } from "./types";

import { ApiRequestError } from "./errors";
import { indicatorCatalogProgress } from "./indicator-catalog-pagination";
import { useIndicatorCatalogInfinite } from "./queries";
import { getIndicatorCatalog } from "./server-functions";

vi.mock("./server-functions", () => ({ getIndicatorCatalog: vi.fn() }));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const empty: V2IndicatorCatalogResponse = { data: [], has_more: false, meta: {}, next_cursor: null };

const first: V2IndicatorCatalogResponse = {
    data: [{ eligible: true, group: "trend", id: "sma", name: "Simple moving average", params: [], reason: null, series_keys: ["value"] }],
    has_more: true, meta: {}, next_cursor: "cursor-1",
};

function renderCatalog(initiallyEnabled = true, client = new QueryClient(), passive = false) {
    return renderHook(({ enabled }) => useIndicatorCatalogInfinite({ enabled, passive }), {
        initialProps: { enabled: initiallyEnabled },
        wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
}

beforeEach(() => {
    vi.resetAllMocks();

    useApiKeyStore.setState({ apiKey: "first-key", apiKeyUpdatedAt: 1, hasHydrated: true });
});

describe("useIndicatorCatalogInfinite", () => {
    it("only loads after enable and hydration, retains a fresh same-key cache, and isolates key changes", async () => {
        useApiKeyStore.setState({ hasHydrated: false });

        vi.mocked(getIndicatorCatalog).mockResolvedValueOnce(first).mockResolvedValueOnce(empty);

        const view = renderCatalog(false);

        view.rerender({ enabled: true });

        expect(getIndicatorCatalog).not.toHaveBeenCalled();

        view.rerender({ enabled: false });

        act(() => useApiKeyStore.setState({ hasHydrated: true }));

        expect(getIndicatorCatalog).not.toHaveBeenCalled();

        view.rerender({ enabled: true });

        await waitFor(() => expect(view.result.current.data?.pages).toEqual([first]));

        expect(getIndicatorCatalog).toHaveBeenLastCalledWith({ data: { apiKey: "first-key", cursor: undefined, limit: 200 }, signal: expect.any(AbortSignal) });

        view.rerender({ enabled: false });

        view.rerender({ enabled: true });

        expect(getIndicatorCatalog).toHaveBeenCalledTimes(1);

        act(() => useApiKeyStore.setState({ apiKey: "second-key", apiKeyUpdatedAt: 2 }));

        expect(view.result.current.data).toBeNull();

        await waitFor(() => expect(view.result.current.complete).toBe(true));

        expect(view.result.current.data?.pages).toEqual([empty]);

        expect(getIndicatorCatalog).toHaveBeenLastCalledWith({ data: { apiKey: "second-key", cursor: undefined, limit: 200 }, signal: expect.any(AbortSignal) });
    });

    it("retains rows after a failed continuation, retries only on request, and stops a repeated cursor", async () => {
        vi.mocked(getIndicatorCatalog).mockResolvedValueOnce(first).mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(first);

        const { result } = renderCatalog();

        await waitFor(() => expect(result.current.hasNextPage).toBe(true));

        await act(() => result.current.fetchNextPage());

        await waitFor(() => expect(result.current.isFetchNextPageError).toBe(true));

        expect(result.current.data?.pages).toEqual([first]);

        expect(getIndicatorCatalog).toHaveBeenCalledTimes(2);

        expect(toast.error).not.toHaveBeenCalled();

        await act(() => result.current.fetchNextPage());

        await waitFor(() => expect(result.current.protocolError).toBe("invalid_cursor"));

        expect(vi.mocked(getIndicatorCatalog).mock.calls.map(([request]) => request.data.cursor)).toEqual([undefined, "cursor-1", "cursor-1"]);

        expect(result.current.hasNextPage).toBe(false);

        expect(result.current.complete).toBe(false);
    });

    it.each([[403, "plan_required"], [503, "unavailable"]] as const)("exposes %s %s without an empty result or toast", async (status, code) => {
        vi.mocked(getIndicatorCatalog).mockRejectedValueOnce(Object.assign(new Error("API message"), { body: { code }, code, status }));

        const { result } = renderCatalog();

        await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiRequestError));

        expect(result.current.error).toMatchObject({ code, status });

        expect(result.current.data).toBeNull();

        expect(result.current.complete).toBe(false);

        expect(toast.error).not.toHaveBeenCalled();

        expect(getIndicatorCatalog).toHaveBeenCalledTimes(1);
    });

    it("loads the first page when a passive observer has no cache, but does not refresh stale cached pages", async () => {
        const client = new QueryClient();

        vi.mocked(getIndicatorCatalog).mockResolvedValue(first);

        const initial = renderCatalog(true, client, true);

        await waitFor(() => expect(initial.result.current.data?.pages).toEqual([first]));

        expect(getIndicatorCatalog).toHaveBeenCalledTimes(1);

        initial.unmount();

        client.setQueryData(["v2", "catalog", "indicators", "1"], { pageParams: [null, "cursor-1"], pages: [first, empty] }, { updatedAt: 1 });

        const cached = renderCatalog(true, client, true);

        expect(cached.result.current.isStale).toBe(true);

        expect(cached.result.current.data?.pages).toEqual([first, empty]);

        expect(getIndicatorCatalog).toHaveBeenCalledTimes(1);
    });

    it("keeps stale same-key rows visible when revalidation fails", async () => {
        const client = new QueryClient();

        client.setQueryData(["v2", "catalog", "indicators", "1"], { pageParams: [null], pages: [first] }, { updatedAt: 1 });

        vi.mocked(getIndicatorCatalog).mockRejectedValueOnce(new Error("Offline"));

        const { result } = renderCatalog(true, client);

        expect(result.current.isStale).toBe(true);

        await waitFor(() => expect(result.current.isRefetchError).toBe(true));

        expect(result.current.data?.pages).toEqual([first]);

        expect(result.current.complete).toBe(false);

        expect(getIndicatorCatalog).toHaveBeenCalledTimes(1);
    });

    it("aborts an in-flight call when the last picker unmounts", async () => {
        vi.mocked(getIndicatorCatalog).mockImplementation(() => new Promise(() => {}));

        const view = renderCatalog();

        await waitFor(() => expect(getIndicatorCatalog).toHaveBeenCalledTimes(1));

        const signal = vi.mocked(getIndicatorCatalog).mock.lastCall?.[0]?.signal;

        view.unmount();

        expect(signal?.aborted).toBe(true);
    });
});

describe("indicator catalog pagination", () => {
    it("distinguishes partial coverage from a complete empty page", () => {
        expect(indicatorCatalogProgress([empty])).toMatchObject({ complete: true, protocolError: null });

        expect(indicatorCatalogProgress([{ ...empty, meta: { coverage: { state: "partial" } } }])).toMatchObject({ complete: false, protocolError: null });
    });

    it("stops malformed continuation tokens and bounds continuously advancing cursors", () => {
        expect(indicatorCatalogProgress([{ ...first, next_cursor: " " }]).protocolError).toBe("invalid_cursor");

        expect(indicatorCatalogProgress([{ ...empty, next_cursor: "unexpected" }]).protocolError).toBe("invalid_cursor");

        expect(indicatorCatalogProgress(Array.from({ length: 25 }, (_, index) => ({ ...first, next_cursor: `cursor-${index}` })))).toEqual({ complete: false, next: undefined, protocolError: "page_limit" });
    });
});
