import * as React from "react";

import type { V2Event } from "@/lib/api/types";

export const AVAILABILITY_POLL_MS = 30_000;
export const AVAILABILITY_WINDOW_MS = 10 * 60_000;

const TERMINAL_CALLS = new Set(["cancelled", "expired", "no_call", "not_covered", "not_expected", "postponed"]);

export function terminalCall(event: Pick<V2Event, "calendar" | "date_status">): boolean {
    return TERMINAL_CALLS.has(event.date_status) || TERMINAL_CALLS.has(event.calendar?.call.status ?? "")
        || TERMINAL_CALLS.has(event.calendar?.status ?? "");
}

export function deniedAvailability(error: unknown): boolean {
    return typeof error === "object" && error !== null && "status" in error
        && (error.status === 401 || error.status === 403 || error.status === 404);
}

export function availabilityInterval(event: Pick<V2Event, "calendar" | "date_status" | "has_transcript">, options: {
    error: unknown;
    nowMs: number;
    untilMs: number;
    visible: boolean;
}): false | number {
    if (!options.visible || options.nowMs >= options.untilMs || deniedAvailability(options.error) || event.has_transcript) return false;

    if (terminalCall(event)) return false;

    return AVAILABILITY_POLL_MS;
}

const subscribeVisibility = (notify: () => void) => {
    document.addEventListener("visibilitychange", notify);

    return () => document.removeEventListener("visibilitychange", notify);
};

/** Visibility never resets an availability budget. */
export function usePageVisible(): boolean {
    return React.useSyncExternalStore(subscribeVisibility, () => document.visibilityState === "visible", () => false);
}

/** One budget per event and explicit key context, or manual refresh; passive data/focus never resets it. */
export function useEventAvailability(eventId: string, keyContext = 0) {
    const visible = usePageVisible();

    const [session, setSession] = React.useState(() => ({ eventId, keyContext, untilMs: Date.now() + AVAILABILITY_WINDOW_MS }));

    const [expired, setExpired] = React.useState(false);

    React.useEffect(() => {
        setSession({ eventId, keyContext, untilMs: Date.now() + AVAILABILITY_WINDOW_MS });

        setExpired(false);
    }, [eventId, keyContext]);

    React.useEffect(() => {
        if (!visible) return undefined;

        const timer = setTimeout(() => setExpired(true), Math.max(0, session.untilMs - Date.now()));

        return () => clearTimeout(timer);
    }, [session.untilMs, visible]);

    const restart = React.useCallback(() => {
        setSession({ eventId, keyContext, untilMs: Date.now() + AVAILABILITY_WINDOW_MS });

        setExpired(false);
    }, [eventId, keyContext]);

    return { active: !expired && session.eventId === eventId && session.keyContext === keyContext, restart, untilMs: session.untilMs, visible };
}

/** Preserve one real completion refresh while hidden without extending the availability budget. */
export function useCompletionRefresh(identity: string, { error, refresh, visible }: {
    error: unknown;
    refresh: () => unknown;
    visible: boolean;
}) {
    const pending = React.useRef<null | string>(null);

    const mounted = React.useRef(false);

    const currentIdentity = React.useRef(identity);

    React.useEffect(() => {
        mounted.current = true;

        currentIdentity.current = identity;

        return () => {
            mounted.current = false;

            pending.current = null;
        };
    }, [identity]);

    React.useEffect(() => {
        if (deniedAvailability(error)) {
            pending.current = null;

            return;
        }

        if (!visible || document.visibilityState !== "visible" || pending.current !== identity) return;

        pending.current = null;

        void refresh();
    }, [error, identity, refresh, visible]);

    return React.useCallback(() => {
        if (!mounted.current || currentIdentity.current !== identity) return;

        if (deniedAvailability(error)) {
            pending.current = null;

            return;
        }

        if (document.visibilityState !== "visible") {
            pending.current = identity;

            return;
        }

        pending.current = null;

        void refresh();
    }, [error, identity, refresh]);
}
