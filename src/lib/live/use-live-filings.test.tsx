// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LIVE_FILING } from "@/lib/sec/filing-detail-fixtures";

import { MAX_LIVE_FILINGS } from "./live-filings";
import { resetStreamConnections } from "./stream-socket";
import { useLiveFilings } from "./use-live-filings";

/** A socket the test drives: `open`, `message`, `close` by hand. */
class FakeSocket {
    static all: Array<FakeSocket> = [];

    static last: FakeSocket | null = null;

    static readonly OPEN = 1;

    listeners = new Map<string, Array<(event: unknown) => void>>();

    readyState = 0;

    sent: Array<string> = [];

    constructor(public url: string) {
        FakeSocket.all.push(this);

        FakeSocket.last = this;
    }

    addEventListener(type: string, listener: (event: unknown) => void) {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
    }

    close() {
        this.readyState = 3;
    }

    emit(type: string, event: unknown = {}) {
        for (const listener of this.listeners.get(type) ?? []) listener(event);
    }

    send(data: string) {
        this.sent.push(data);
    }
}

beforeEach(() => {
    FakeSocket.all = [];

    FakeSocket.last = null;

    vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
    resetStreamConnections();

    vi.unstubAllGlobals();
});

const input = (enabled: boolean, onStop = vi.fn()) => ({ apiKey: "k", apiKeyUpdatedAt: 1, baseUrl: "https://api.example.com", enabled, onStop });

describe("useLiveFilings", () => {
    it("collects new_filing frames once open; switched off and on again it starts empty and connecting", () => {
        const { rerender, result } = renderHook(props => useLiveFilings(props), { initialProps: input(true) });

        expect(result.current.mode).toBe("connecting");

        act(() => FakeSocket.last?.emit("open"));

        expect(result.current.mode).toBe("live");

        act(() => FakeSocket.last?.emit("message", { data: JSON.stringify({ filing: LIVE_FILING, type: "new_filing" }) }));

        expect(result.current.filings.map(entry => entry.filing.accession_number)).toEqual([LIVE_FILING.accession_number]);

        rerender(input(false));

        rerender(input(true));

        expect(result.current.mode).toBe("connecting");

        expect(result.current.filings).toEqual([]);
    });

    it("without a stored key it opens no socket and says so (no_key), never \"connecting\" forever", () => {
        FakeSocket.last = null;

        const { rerender, result } = renderHook(props => useLiveFilings(props), { initialProps: { ...input(true), apiKey: null } });

        expect(FakeSocket.last).toBeNull();

        expect(result.current.mode).toBe("no_key");

        rerender({ ...input(false), apiKey: null });

        expect(result.current.mode).toBe("connecting");
    });

    it("close 4003 (plan) stops without a reconnect", () => {
        const onStop = vi.fn();

        renderHook(props => useLiveFilings(props), { initialProps: input(true, onStop) });

        const socket = FakeSocket.last;

        act(() => socket?.emit("close", { code: 4003 }));

        expect(onStop).toHaveBeenCalledWith(expect.objectContaining({ kind: "plan" }));

        expect(FakeSocket.last).toBe(socket);
    });

    it("a dropped socket reconnects after 1 s, sends nothing, and the reopened socket calls onReconnected", () => {
        vi.useFakeTimers();

        try {
            const onReconnected = vi.fn();

            const { result } = renderHook(props => useLiveFilings(props), { initialProps: { ...input(true), onReconnected } });

            const first = FakeSocket.last;

            act(() => first?.emit("open"));

            expect(onReconnected).not.toHaveBeenCalled();

            act(() => first?.emit("close", { code: 1006 }));

            expect(result.current.mode).toBe("retrying");

            act(() => vi.advanceTimersByTime(1_000));

            expect(FakeSocket.last).not.toBe(first);

            act(() => FakeSocket.last?.emit("open"));

            expect(onReconnected).toHaveBeenCalledTimes(1);

            expect(result.current.reconnectCount).toBe(1);

            expect(result.current.mode).toBe("live");
        }
        finally {
            vi.useRealTimers();
        }
    });

    it("tracks 201 unique arrivals saturation with zero subscribe frames and ignores duplicates and unsupported topics", () => {
        const { result } = renderHook(props => useLiveFilings(props), { initialProps: input(true) });

        expect(FakeSocket.all).toHaveLength(1);

        act(() => FakeSocket.last?.emit("open"));

        // Unsupported topics / malformed frames are ignored without changing state.
        act(() => {
            FakeSocket.last?.emit("message", { data: JSON.stringify({ channel: "transcripts", type: "transcript_published" }) });

            FakeSocket.last?.emit("message", { data: "not-json" });
        });

        expect(result.current.filings).toHaveLength(0);

        expect(result.current.overflowCount).toBe(0);

        act(() => {
            for (let index = 0; index < MAX_LIVE_FILINGS; index += 1) {
                FakeSocket.last?.emit("message", {
                    data: JSON.stringify({
                        filing: { ...LIVE_FILING, accession_number: `0000320193-26-${String(index).padStart(6, "0")}` },
                        type: "new_filing",
                    }),
                });
            }
        });

        expect(result.current.filings).toHaveLength(MAX_LIVE_FILINGS);

        expect(result.current.overflowCount).toBe(0);

        // Duplicate accession does not trigger overflow.
        act(() => {
            FakeSocket.last?.emit("message", {
                data: JSON.stringify({
                    filing: { ...LIVE_FILING, accession_number: "0000320193-26-000000" },
                    type: "new_filing",
                }),
            });
        });

        expect(result.current.overflowCount).toBe(0);

        // 201st unique filing saturates the 200-row buffer.
        act(() => {
            FakeSocket.last?.emit("message", {
                data: JSON.stringify({
                    filing: { ...LIVE_FILING, accession_number: "0000320193-26-000201" },
                    type: "new_filing",
                }),
            });
        });

        expect(result.current.filings).toHaveLength(MAX_LIVE_FILINGS);

        expect(result.current.overflowCount).toBe(1);

        expect(FakeSocket.all).toHaveLength(1);

        expect(FakeSocket.all[0].sent).toEqual([]);
    });

    it("close 4029 (connection limit) stops without reconnecting; account key switch and unmount drop callbacks", () => {
        const onStop = vi.fn();

        const onReconnected = vi.fn();

        const { rerender, result, unmount } = renderHook(props => useLiveFilings(props), {
            initialProps: { ...input(true, onStop), onReconnected },
        });

        const first = FakeSocket.last;

        act(() => first?.emit("open"));

        act(() => first?.emit("close", { code: 4029 }));

        expect(onStop).toHaveBeenCalledWith(expect.objectContaining({ kind: "limit" }));

        expect(FakeSocket.all).toHaveLength(1);

        // Switching account/key opens a clean session with reset counters.
        rerender({ ...input(true, onStop), apiKey: "k2", apiKeyUpdatedAt: 2, onReconnected });

        expect(result.current.filings).toEqual([]);

        expect(result.current.overflowCount).toBe(0);

        expect(result.current.reconnectCount).toBe(0);

        const second = FakeSocket.last;

        unmount();

        // Events after unmount do not invoke callbacks.
        act(() => second?.emit("open"));

        act(() => second?.emit("close", { code: 4029 }));

        expect(onStop).toHaveBeenCalledTimes(1);

        expect(onReconnected).not.toHaveBeenCalled();
    });
});
