import * as React from "react";

import type { V2Event } from "@/lib/api/types";

import { useV2LiveEvents } from "@/lib/api/queries";
import { terminalCall } from "@/lib/earnings/event-availability";
import { liveMembership } from "@/lib/earnings/live-membership";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

export type RecordingWait = "gave-up" | "waiting" | null;

export type CallLiveSession = {
    sawLive: boolean;
    isLive: boolean;
    ended: boolean;
    recordingWait: RecordingWait;
    reportActive?: (active: boolean) => void;
    reportEnded?: () => void;
};

type Session = { ended: boolean; httpVerified: boolean; identity: string; lastPositiveAt: number; sawLive: boolean; transportActive: boolean };

const emptySession = (identity: string): Session => ({ ended: false, httpVerified: false, identity, lastPositiveAt: 0, sawLive: false, transportActive: false });

/** An observed session survives failed/partial refreshes; only complete fresh absence or media completion ends it. */
export function useCallLiveSession(event: null | V2Event, options: {
    availabilityActive?: boolean;
    onAvailabilityChange?: () => void;
    visible?: boolean;
} = {}): CallLiveSession {
    const auth = useApiKeyStore(state => state.apiKeyUpdatedAt);

    const identity = `${event?.event_id ?? ""}:${event?.cik ?? ""}:${auth}`;

    const [memory, setMemory] = React.useState(() => emptySession(identity));

    const current = memory.identity === identity ? memory : emptySession(identity);

    const observe = event !== null && options.visible !== false && !terminalCall(event)
        && (options.availabilityActive !== false || (!current.ended && (current.httpVerified || current.transportActive)));

    const live = useV2LiveEvents(observe, event?.cik);

    React.useEffect(() => {
        setMemory(previous => previous.identity === identity ? previous : emptySession(identity));
    }, [identity]);

    // React Query derives staleness from this exact scope/key/timestamp, including the first cached render.
    const membership = liveMembership(event?.event_id ?? "", {
        data: live.data,
        error: live.error,
        fetching: live.fetchStatus === "fetching",
        fresh: observe && live.dataUpdatedAt > 0 && live.isStale === false,
        success: live.isSuccess && !live.isPlaceholderData,
    });

    React.useEffect(() => {
        setMemory((previous) => {
            const session = previous.identity === identity ? previous : emptySession(identity);

            // This flag keeps an observer alive; it never qualifies membership or authorizes playback.
            const next = session.httpVerified === membership.present ? session : { ...session, httpVerified: membership.present };

            if (!membership.verified) return next;

            if (membership.present) {
                if (session.sawLive && !session.ended && session.lastPositiveAt === live.dataUpdatedAt) return next;

                return { ...next, ended: false, lastPositiveAt: live.dataUpdatedAt, sawLive: true };
            }

            if (membership.complete && session.sawLive && live.dataUpdatedAt > session.lastPositiveAt && !session.ended)
                return { ...next, ended: true, httpVerified: false, transportActive: false };

            return next;
        });
    }, [identity, live.dataUpdatedAt, membership.complete, membership.present, membership.verified]);

    const reportActive = React.useCallback((active: boolean) => {
        setMemory(previous => previous.identity === identity && previous.transportActive !== active
            ? { ...previous, transportActive: active }
            : previous);
    }, [identity]);

    const onAvailabilityChange = React.useRef(options.onAvailabilityChange);

    React.useEffect(() => {
        onAvailabilityChange.current = options.onAvailabilityChange;
    }, [options.onAvailabilityChange]);

    const reportEnded = React.useCallback(() => {
        setMemory(previous => previous.identity === identity && !previous.ended
            ? { ...previous, ended: true, httpVerified: false, transportActive: false }
            : previous);

        onAvailabilityChange.current?.();
    }, [identity]);

    return {
        ended: current.ended,
        isLive: !current.ended && (membership.present || current.transportActive),
        recordingWait: event === null || !current.ended || event.has_audio ? null : options.availabilityActive && !event.has_transcript ? "waiting" : "gave-up",
        reportActive,
        reportEnded,
        sawLive: current.sawLive || membership.present,
    };
}
