// @vitest-environment jsdom
import type { ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { INSIDER_TRADES_CAP, MANAGERS_CAP } from "@/lib/alerts/alert-person-options";
import { V2_HOLDERS_13F, V2_INSIDER_TRADES } from "@/lib/sec/v2-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

import { useAlertPersonOptions } from "./queries";
import { getHolders, getV2InsiderTrades } from "./server-functions";

vi.mock("./server-functions", () => ({
    getHolders: vi.fn(),
    getV2InsiderTrades: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const trades = vi.mocked(getV2InsiderTrades);

const holders = vi.mocked(getHolders);

const problem = (status: number, code: string) => Object.assign(new Error(`refused: ${code}`), { body: { error: code, message: `refused: ${code}` }, code, status });

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient();

    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    vi.clearAllMocks();

    useApiKeyStore.setState({ apiKey: "fixture-key", apiKeyUpdatedAt: 7, hasHydrated: true });
});

describe("useAlertPersonOptions", () => {
    it("stays idle without an issuer", () => {
        renderHook(() => useAlertPersonOptions({ enabled: true, field: "owners", issuers: [] }), { wrapper });

        expect(trades).not.toHaveBeenCalled();
    });

    it("reads the newest capped page of each issuer's insider trades and says when the cap was reached", async () => {
        trades.mockResolvedValueOnce({ ...V2_INSIDER_TRADES, has_more: true, next_cursor: "n" });

        trades.mockRejectedValueOnce(problem(404, "not_covered"));

        const hook = renderHook(() => useAlertPersonOptions({ enabled: true, field: "owners", issuers: ["0000320193", "SPY"] }), { wrapper });

        await waitFor(() => expect(hook.result.current.data).not.toBeNull());

        expect(trades).toHaveBeenCalledWith({ data: { apiKey: "fixture-key", company: "0000320193", limit: INSIDER_TRADES_CAP, sort: "-filed_at" } });

        expect(hook.result.current.data).toEqual({
            capped: true,
            people: [{ cik: "1631982", detail: "SVP, General Counsel", name: "Adams Katherine L" }],
        });
    });

    it("reads each issuer's 13F managers (source 13f) and fails on a refusal other than 404", async () => {
        holders.mockResolvedValueOnce(V2_HOLDERS_13F);

        const hook = renderHook(() => useAlertPersonOptions({ enabled: true, field: "managers", issuers: ["AAPL"] }), { wrapper });

        await waitFor(() => expect(hook.result.current.data?.people).toHaveLength(1));

        expect(holders).toHaveBeenCalledWith({ data: { apiKey: "fixture-key", limit: MANAGERS_CAP, source: "13f", symbol: "AAPL" } });

        expect(hook.result.current.data?.capped).toBe(false);

        holders.mockRejectedValueOnce(problem(402, "insufficient_credits"));

        const refused = renderHook(() => useAlertPersonOptions({ enabled: true, field: "managers", issuers: ["MSFT"] }), { wrapper });

        await waitFor(() => expect(refused.result.current.error?.message).toBe("refused: insufficient_credits"));
    });
});
