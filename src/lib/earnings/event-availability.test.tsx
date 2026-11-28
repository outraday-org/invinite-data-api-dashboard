// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CALENDAR_EVENT } from "./calendar-fixtures";
import { AVAILABILITY_WINDOW_MS, availabilityInterval, useCompletionRefresh, useEventAvailability } from "./event-availability";
import { liveMembership } from "./live-membership";

const event = { ...CALENDAR_EVENT, has_transcript: false };

const options = { error: null, nowMs: 1_000_000, untilMs: 1_600_000, visible: true };

beforeEach(() => {
    vi.useFakeTimers();

    vi.setSystemTime(options.nowMs);

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

afterEach(() => {
    cleanup();

    vi.useRealTimers();

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

describe("bounded event availability", () => {
    it("polls a visible missing transcript at 30 seconds, stopping on publication/deadline/hidden/denied", () => {
        expect(availabilityInterval(event, options)).toBe(30_000);

        expect(availabilityInterval({ ...event, has_transcript: true }, options)).toBe(false);

        expect(availabilityInterval(event, { ...options, nowMs: options.untilMs })).toBe(false);

        expect(availabilityInterval(event, { ...options, visible: false })).toBe(false);

        for (const status of [401, 403, 404]) expect(availabilityInterval(event, { ...options, error: { status } })).toBe(false);
    });

    it.each(["cancelled", "expired", "postponed", "no_call", "not_expected", "not_covered"] as const)("does not poll terminal %s call outcomes", (status) => {
        const calendar = { ...event.calendar!, call: { ...event.calendar!.call, status } };

        expect(availabilityInterval({ ...event, calendar }, options)).toBe(false);
    });

    it("keeps a fixed ten-minute budget across rerenders/visibility and starts a new budget only explicitly", () => {
        const { rerender, result, unmount } = renderHook(({ id }) => useEventAvailability(id), { initialProps: { id: "a" } });

        const deadline = result.current.untilMs;

        act(() => vi.advanceTimersByTime(30_000));

        rerender({ id: "a" });

        expect(result.current.untilMs).toBe(deadline);

        act(() => {
            Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });

            document.dispatchEvent(new Event("visibilitychange"));
        });

        expect(result.current.visible).toBe(false);

        expect(vi.getTimerCount()).toBe(0);

        act(() => vi.advanceTimersByTime(AVAILABILITY_WINDOW_MS));

        act(() => {
            Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });

            document.dispatchEvent(new Event("visibilitychange"));

            vi.advanceTimersByTime(0);
        });

        act(() => vi.advanceTimersByTime(0));

        expect(result.current.active).toBe(false);

        act(() => result.current.restart());

        expect(result.current.active).toBe(true);

        expect(result.current.untilMs).toBeGreaterThan(deadline);

        rerender({ id: "b" });

        expect(result.current.active).toBe(true);

        unmount();

        expect(vi.getTimerCount()).toBe(0);
    });

    it("starts a new bounded activation for an explicit key context and preserves the actual event identity", () => {
        const { rerender, result } = renderHook(({ context }) => useEventAvailability("event", context), { initialProps: { context: 1 } });

        const firstDeadline = result.current.untilMs;

        act(() => vi.advanceTimersByTime(AVAILABILITY_WINDOW_MS + 1));

        expect(result.current.active).toBe(false);

        rerender({ context: 2 });

        expect(result.current.active).toBe(true);

        expect(result.current.untilMs).toBeGreaterThan(firstDeadline);

        const secondDeadline = result.current.untilMs;

        act(() => vi.advanceTimersByTime(30_000));

        rerender({ context: 2 });

        expect(result.current.untilMs).toBe(secondDeadline);
    });
});

describe("authoritative membership", () => {
    const page = { data: [CALENDAR_EVENT], has_more: false, meta: {}, next_cursor: null };

    const observation = { data: page, error: null, fetching: false, fresh: true, success: true };

    it("accepts a positive partial page, but only a complete successful fresh negative proves absence", () => {
        expect(liveMembership(CALENDAR_EVENT.event_id, { ...observation, data: { ...page, has_more: true } }).present).toBe(true);

        expect(liveMembership("absent", observation)).toEqual({ complete: true, present: false, verified: true });

        expect(liveMembership("absent", { ...observation, data: { ...page, has_more: true } }).complete).toBe(false);

        expect(liveMembership("absent", { ...observation, fetching: true }).complete).toBe(false);

        for (const override of [{ fresh: false }, { error: new Error("offline") }, { success: false }]) {
            expect(liveMembership("absent", { ...observation, ...override }).complete).toBe(false);
        }
    });
});

describe("deferred authoritative completion", () => {
    const visibility = (value: "hidden" | "visible") => {
        Object.defineProperty(document, "visibilityState", { configurable: true, value });

        document.dispatchEvent(new Event("visibilitychange"));
    };

    it("queues one refresh while hidden and flushes once visible without restarting an expired budget", () => {
        const refresh = vi.fn();

        const { result } = renderHook(() => {
            const availability = useEventAvailability("event");

            const notify = useCompletionRefresh("event:key", { error: null, refresh, visible: availability.visible });

            return { availability, notify };
        });

        const deadline = result.current.availability.untilMs;

        act(() => visibility("hidden"));

        act(() => {
            result.current.notify();

            result.current.notify();
        });

        expect(refresh).not.toHaveBeenCalled();

        act(() => vi.advanceTimersByTime(AVAILABILITY_WINDOW_MS + 1));

        act(() => visibility("visible"));

        act(() => vi.advanceTimersByTime(0));

        expect(refresh).toHaveBeenCalledTimes(1);

        expect(result.current.availability.untilMs).toBe(deadline);

        expect(result.current.availability.active).toBe(false);

        act(() => visibility("visible"));

        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("drops queued and late callbacks across key/event changes and unmount", () => {
        const refresh = vi.fn();

        act(() => visibility("hidden"));

        const { rerender, result, unmount } = renderHook(({ identity }) => useCompletionRefresh(identity, { error: null, refresh, visible: document.visibilityState === "visible" }), { initialProps: { identity: "event:key1" } });

        const oldNotify = result.current;

        act(() => result.current());

        rerender({ identity: "event:key2" });

        act(() => oldNotify());

        act(() => visibility("visible"));

        rerender({ identity: "event:key2" });

        expect(refresh).not.toHaveBeenCalled();

        act(() => visibility("hidden"));

        rerender({ identity: "event:key2" });

        act(() => result.current());

        rerender({ identity: "another-event:key2" });

        act(() => visibility("visible"));

        rerender({ identity: "another-event:key2" });

        expect(refresh).not.toHaveBeenCalled();

        const lastNotify = result.current;

        unmount();

        act(() => lastNotify());

        expect(refresh).not.toHaveBeenCalled();
    });

    it("does not flush denied availability requests", () => {
        const refresh = vi.fn();

        act(() => visibility("hidden"));

        const initial: { error: unknown; visible: boolean } = { error: null, visible: false };

        const { rerender, result } = renderHook(props => useCompletionRefresh("event:key", { ...props, refresh }), { initialProps: initial });

        act(() => result.current());

        act(() => visibility("visible"));

        rerender({ error: { status: 403 }, visible: true });

        expect(refresh).not.toHaveBeenCalled();

        rerender({ error: null, visible: true });

        expect(refresh).not.toHaveBeenCalled();
    });
});
