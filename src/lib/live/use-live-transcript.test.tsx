// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useLiveTranscript } from "./use-live-transcript";

class FakeSocket {
    static all: Array<FakeSocket> = [];
    static readonly OPEN = 1;
    listeners = new Map<string, Array<(event: unknown) => void>>();
    readyState = 0;
    sent: Array<string> = [];
    constructor() { FakeSocket.all.push(this); }
    addEventListener(type: string, listener: (event: unknown) => void) {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
    }

    close() { this.readyState = 3; }
    emit(type: string, event: unknown = {}) {
        if (type === "open") this.readyState = 1;

        for (const listener of this.listeners.get(type) ?? []) listener(event);
    }

    frame(frame: object) { this.emit("message", { data: JSON.stringify(frame) }); }
    send(text: string) { this.sent.push(text); }
}

beforeEach(() => {
    FakeSocket.all = [];

    vi.useFakeTimers();

    vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
    cleanup();

    vi.useRealTimers();

    vi.unstubAllGlobals();
});

it("refreshes availability once per authoritative completion frame, keeps the same socket and stops on unmount", () => {
    const first = vi.fn();

    const latest = vi.fn();

    const input = { apiKey: "fixture-key", apiKeyUpdatedAt: 1, baseUrl: "https://mock.invalid", eventId: "event" };

    const { rerender, result, unmount } = renderHook(({ notify }) => useLiveTranscript({ ...input, onAvailabilityChange: notify }), { initialProps: { notify: first } });

    const socket = FakeSocket.all[0];

    act(() => socket.emit("open"));

    const subscription = { event_id: "event", subscription_id: "sub" };

    act(() => socket.frame({ ...subscription, cik: "0000320193", conference_date: "2026-11-28T12:00:00Z", current_seq: null, state: "capturing", symbol: "AAPL", type: "subscribed" }));

    expect(result.current.mode).toBe("live");

    rerender({ notify: latest });

    expect(FakeSocket.all).toHaveLength(1);

    act(() => socket.frame({ ...subscription, at: "2026-11-28T12:00:00Z", live_transcript_available: true, subscription_id: "foreign", type: "call_ended" }));

    expect(latest).not.toHaveBeenCalled();

    act(() => socket.frame({ ...subscription, at: "2026-11-28T12:00:00Z", live_transcript_available: true, type: "call_ended" }));

    expect(latest).toHaveBeenCalledTimes(1);

    act(() => socket.frame({ ...subscription, at: "2026-11-28T12:00:00Z", live_transcript_available: true, type: "call_ended" }));

    expect(latest).toHaveBeenCalledTimes(1);

    act(() => socket.frame({ ...subscription, at: "2026-11-28T12:01:00Z", type: "transcript_ready" }));

    expect(latest).toHaveBeenCalledTimes(2);

    expect(first).not.toHaveBeenCalled();

    expect(result.current.state.ended).toBe(true);

    unmount();

    expect(vi.getTimerCount()).toBe(0);

    act(() => socket.frame({ ...subscription, at: "2026-11-28T12:02:00Z", type: "transcript_ready" }));

    expect(latest).toHaveBeenCalledTimes(2);

    expect(vi.getTimerCount()).toBe(0);
});
