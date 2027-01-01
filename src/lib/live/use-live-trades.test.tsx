// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LINGER_MS, resetStreamConnections } from "./stream-socket";
import { liveTradeKey, useLiveTrades } from "./use-live-trades";
import { INSIDER_TRADES_LIVE_CHANNEL, POLITICIAN_TRADES_LIVE_CHANNEL } from "./ws-frames";

/** A socket the test drives: `open`, `message`, `close` by hand; `sent` keeps the client frames. */
class FakeSocket {
    static all: Array<FakeSocket> = [];

    static readonly OPEN = 1;

    static get last() {
        return FakeSocket.all.at(-1)!;
    }

    closedWith: null | number = null;

    listeners = new Map<string, Array<(event: unknown) => void>>();

    readyState = 0;

    sent: Array<Record<string, unknown>> = [];

    constructor(public url: string) {
        FakeSocket.all.push(this);
    }

    addEventListener(type: string, listener: (event: unknown) => void) {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
    }

    close(code: number) {
        this.closedWith = code;

        this.readyState = 3;
    }

    emit(type: string, event: unknown = {}) {
        if (type === "open") this.readyState = 1;

        for (const listener of this.listeners.get(type) ?? []) listener(event);
    }

    frame(frame: object) {
        this.emit("message", { data: JSON.stringify(frame) });
    }

    send(text: string) {
        this.sent.push(JSON.parse(text) as Record<string, unknown>);
    }
}

const FILTERS = { chamber: null, company: [], kind: [], people: [], resolved: [], side: null };

const subscribed = (channel: string) => ({ channel, filters: FILTERS, type: "subscribed" });

const insiderFrame = (id: string) => ({ channel: INSIDER_TRADES_LIVE_CHANNEL, item: { filed_at: "2026-12-10T21:00:00.000Z", id, returns_after: null }, type: "insider_trade" });

const politicianFrame = (id: string) => ({ channel: POLITICIAN_TRADES_LIVE_CHANNEL, item: { filed_at: "2026-12-10", id, returns_after: null }, type: "politician_trade" });

beforeEach(() => {
    FakeSocket.all = [];

    vi.useFakeTimers();

    vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
    vi.useRealTimers();

    resetStreamConnections();

    vi.unstubAllGlobals();
});

type Input = Parameters<typeof useLiveTrades>[0];

const input = (overrides: Partial<Input> = {}): Input => ({
    apiKey: "k",
    apiKeyUpdatedAt: 1,
    baseUrl: "https://api.example.com",
    enabled: true,
    insiders: { company: ["AAPL"] },
    onStop: vi.fn(),
    politicians: { chamber: "senate" },
    ...overrides,
});

describe("useLiveTrades", () => {
    it("subscribes both channels on the tab's one socket and is live once both confirmed", () => {
        const { result } = renderHook(props => useLiveTrades(props), { initialProps: input() });

        expect(FakeSocket.all).toHaveLength(1);

        act(() => FakeSocket.last.emit("open"));

        expect(FakeSocket.last.sent).toEqual([
            { channel: INSIDER_TRADES_LIVE_CHANNEL, company: ["AAPL"], type: "subscribe" },
            { chamber: "senate", channel: POLITICIAN_TRADES_LIVE_CHANNEL, type: "subscribe" },
        ]);

        act(() => FakeSocket.last.frame(subscribed(INSIDER_TRADES_LIVE_CHANNEL)));

        expect(result.current.mode).toBe("connecting");

        act(() => FakeSocket.last.frame(subscribed(POLITICIAN_TRADES_LIVE_CHANNEL)));

        expect(result.current.mode).toBe("live");
    });

    it("a tab that reads one family subscribes only its channel", () => {
        renderHook(props => useLiveTrades(props), { initialProps: input({ insiders: null }) });

        act(() => FakeSocket.last.emit("open"));

        expect(FakeSocket.last.sent).toEqual([{ chamber: "senate", channel: POLITICIAN_TRADES_LIVE_CHANNEL, type: "subscribe" }]);
    });

    it("prepends frames newest first and keeps one row per kind and id (an insider and a politician row may share an id)", () => {
        const { result } = renderHook(props => useLiveTrades(props), { initialProps: input() });

        act(() => FakeSocket.last.emit("open"));

        act(() => {
            FakeSocket.last.frame(insiderFrame("7"));

            FakeSocket.last.frame(politicianFrame("7"));

            FakeSocket.last.frame(insiderFrame("8"));

            FakeSocket.last.frame(insiderFrame("7"));
        });

        expect(result.current.items.map(liveTradeKey)).toEqual(["insider:8", "politician:7", "insider:7"]);

        expect(result.current.arrivals.size).toBe(3);
    });

    it("clears the rows when the key, the origin or the filters change", () => {
        const { rerender, result } = renderHook(props => useLiveTrades(props), { initialProps: input() });

        act(() => FakeSocket.last.frame(insiderFrame("old")));

        expect(result.current.items).toHaveLength(1);

        rerender(input({ insiders: { company: ["MSFT"] } }));

        expect(result.current.items).toEqual([]);
    });

    it("forbidden_tier stops both channels once: the page switch goes off and each channel unsubscribes", () => {
        const onStop = vi.fn();

        renderHook(props => useLiveTrades(props), { initialProps: input({ onStop }) });

        act(() => {
            FakeSocket.last.emit("open");

            FakeSocket.last.frame({ channel: INSIDER_TRADES_LIVE_CHANNEL, code: "forbidden_tier", message: "PRO", type: "error" });
        });

        expect(onStop).toHaveBeenCalledTimes(1);

        expect(onStop).toHaveBeenCalledWith(expect.objectContaining({ kind: "plan" }));

        expect(FakeSocket.last.sent.slice(-2)).toEqual([
            { channel: INSIDER_TRADES_LIVE_CHANNEL, type: "unsubscribe" },
            { channel: POLITICIAN_TRADES_LIVE_CHANNEL, type: "unsubscribe" },
        ]);

        act(() => vi.advanceTimersByTime(LINGER_MS));

        expect(FakeSocket.last.closedWith).toBe(1000);
    });

    it("opens no socket below the plan (disabled) or without a key", () => {
        const { result } = renderHook(props => useLiveTrades(props), { initialProps: input({ enabled: false }) });

        expect(FakeSocket.all).toHaveLength(0);

        expect(result.current.items).toEqual([]);

        renderHook(props => useLiveTrades(props), { initialProps: input({ apiKey: null }) });

        expect(FakeSocket.all).toHaveLength(0);
    });

    it("a dropped socket reconnects and the next subscribed of each channel calls onResubscribed", () => {
        const onResubscribed = vi.fn();

        renderHook(props => useLiveTrades(props), { initialProps: input({ onResubscribed }) });

        act(() => {
            FakeSocket.last.emit("open");

            FakeSocket.last.frame(subscribed(INSIDER_TRADES_LIVE_CHANNEL));

            FakeSocket.last.frame(subscribed(POLITICIAN_TRADES_LIVE_CHANNEL));

            FakeSocket.last.emit("close", { code: 1006 });
        });

        act(() => vi.advanceTimersByTime(1000));

        expect(FakeSocket.all).toHaveLength(2);

        act(() => {
            FakeSocket.last.emit("open");

            FakeSocket.last.frame(subscribed(INSIDER_TRADES_LIVE_CHANNEL));
        });

        expect(onResubscribed).toHaveBeenCalledTimes(1);
    });
});
