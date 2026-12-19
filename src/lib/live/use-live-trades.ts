import { useEffect, useRef, useState } from "react";

import type { V2InsiderTrade, V2PoliticianTrade } from "@/lib/api/types";

import type { StreamMode, StreamStop } from "./stream-socket";
import type { InsiderTradesServerFrame, InsiderTradesSubscribeOptions, PoliticianTradesServerFrame, PoliticianTradesSubscribeOptions,
    TRADES_WS_ERROR_CODES } from "./ws-frames";

import { admissionCloses, feedMode, openStreamSocket } from "./stream-socket";
import {
    INSIDER_TRADES_LIVE_CHANNEL,
    insiderTradesSubscribeFrame,
    liveWsUrl,
    parseInsiderTradesFrame,
    parsePoliticianTradesFrame,
    POLITICIAN_TRADES_LIVE_CHANNEL,
    politicianTradesSubscribeFrame,
} from "./ws-frames";

/**
 * New insider and politician trades over the data API's `/v1/stream` channels `insider-trades.live` and
 * `politician-trades.live` (PRO; backend tasks/2-politician-trades-and-insider-portfolios task 6), for the Trades feed's
 * "Live" switch. Shaped like `use-live-news.ts`: THE BROWSER OPENS THE SOCKET WITH THE STORED API KEY (the URL carries
 * it — never logged, never put in an error), the tab's one shared socket (`stream-socket.ts`) carries both channels.
 *
 * FLOW. On `open`: one `subscribe` per wanted channel (no filter = every new trade). Each `insider_trade` /
 * `politician_trade` frame is collected newest first, one per row id and kind; the page merges them on top of its first
 * page. Missed trades are not replayed (no per-client replay): after a reconnect the next `subscribed` of a channel calls
 * `onResubscribed` (the page refetches its list).
 *
 * STOPS (no reconnect loop): `forbidden_tier` (plan), `channel_unavailable`, `not_found` / `ambiguous_name` (a person
 * filter that does not name one person), `bad_message`, close 4029 / 4001 / 4003 call `onStop` once and leave both
 * channels; the page turns its switch off. `unavailable` re-subscribes after 10 s.
 */

export type LiveTradesStop = StreamStop;

/** One live row: the REST list's row of its family. */
export type LiveTrade = { arrivedAt: string; item: V2InsiderTrade; kind: "insider" } | { arrivedAt: string; item: V2PoliticianTrade; kind: "politician" };

/** Most rows held (newest first); older ones are on the REST pages anyway. */
const MAX_LIVE_TRADES = 200;

const ADMISSION_CLOSE = admissionCloses("Your plan does not include the live trades feed");

const ERROR_STOP: Record<(typeof TRADES_WS_ERROR_CODES)[number], LiveTradesStop> = {
    ambiguous_name: { kind: "error", message: "The live feed could not tell which person the filter names; pick one from the list" },
    bad_message: { kind: "error", message: "The live feed rejected a request of this page" },
    channel_unavailable: { kind: "unavailable", message: "Live trades are not enabled on the API yet" },
    forbidden_tier: { kind: "plan", message: "Your plan does not include the live trades feed" },
    not_found: { kind: "error", message: "The live feed found no person of that name" },
    unavailable: { kind: "unavailable", message: "Live trades are unavailable" },
};

/** The key a row is held under: ids are unique within a family only. */
export const liveTradeKey = (row: Pick<LiveTrade, "item" | "kind">) => `${row.kind}:${row.item.id}`;

type UseLiveTradesInput = {
    apiKey: null | string;
    /** The key store's change stamp: a new value reopens the socket. */
    apiKeyUpdatedAt: number;
    baseUrl: null | string;
    enabled: boolean;
    /** The `insider-trades.live` subscription; null = not subscribed (the Politicians tab). */
    insiders: InsiderTradesSubscribeOptions | null;
    onResubscribed?: () => void;
    onStop: (stop: LiveTradesStop) => void;
    /** The `politician-trades.live` subscription; null = not subscribed (the Insiders tab). */
    politicians: null | PoliticianTradesSubscribeOptions;
};

export function useLiveTrades({ apiKey, apiKeyUpdatedAt, baseUrl, enabled, insiders, onResubscribed, onStop, politicians }: UseLiveTradesInput) {
    // One key per subscription set: rows of an earlier filter set are never shown under a new one.
    const filterKey = JSON.stringify([insiders && insiderTradesSubscribeFrame(insiders), politicians && politicianTradesSubscribeFrame(politicians)]);

    const sessionKey = JSON.stringify([apiKeyUpdatedAt, baseUrl, filterKey]);

    const [received, setReceived] = useState<{ items: Array<LiveTrade>; key: string }>({ items: [], key: "" });

    const [mode, setMode] = useState<StreamMode>("connecting");

    const callbacks = useRef({ onResubscribed, onStop });

    useEffect(() => {
        callbacks.current = { onResubscribed, onStop };
    }, [onResubscribed, onStop]);

    useEffect(() => {
        if (!enabled || apiKey === null || baseUrl === null) return undefined;

        const [insiderSubscribe, politicianSubscribe] = JSON.parse(filterKey) as [null | object, null | object];

        const streams: Array<{ dispose: () => void }> = [];

        let stopped = false;

        const subscribed = new Set<string>();

        let wanted = 0;

        const stopAll = (reason: LiveTradesStop) => {
            if (stopped) return;

            stopped = true;

            for (const stream of streams) stream.dispose();

            callbacks.current.onStop(reason);
        };

        const push = (row: LiveTrade) => {
            setReceived((prev) => {
                const items = prev.key === sessionKey ? prev.items : [];

                if (items.some(held => liveTradeKey(held) === liveTradeKey(row))) return prev;

                return { items: [row, ...items].slice(0, MAX_LIVE_TRADES), key: sessionKey };
            });
        };

        const join = (subscribe: object, channel: string, parse: (data: unknown) => { frame: InsiderTradesServerFrame | PoliticianTradesServerFrame; kind: "frame" } | { kind: "malformed" | "other" }) => {
            wanted += 1;

            let subscribedOnce = false;

            const stream = openStreamSocket(liveWsUrl(baseUrl, apiKey), {
                admission: ADMISSION_CLOSE,
                closeFrame: { channel, type: "unsubscribe" },
                onMessage: (data) => {
                    const parsed = parse(data);

                    if (parsed.kind !== "frame") return;

                    const frame = parsed.frame;

                    switch (frame.type) {
                        case "error": {
                            if (frame.code === "unavailable") {
                                setMode("retrying");

                                stream.resubscribeLater(() => stream.send(subscribe));

                                break;
                            }

                            // A client bug: the page sent a frame the API could not read (the message names the field).
                            if (frame.code === "bad_message") console.error("[live-trades] bad_message:", frame.message);

                            stopAll(ERROR_STOP[frame.code]);

                            break;
                        }

                        case "insider_trade": {
                            push({ arrivedAt: new Date().toISOString(), item: frame.item as unknown as V2InsiderTrade, kind: "insider" });

                            break;
                        }

                        case "politician_trade": {
                            push({ arrivedAt: new Date().toISOString(), item: frame.item as unknown as V2PoliticianTrade, kind: "politician" });

                            break;
                        }

                        case "subscribed": {
                            stream.resetTries();

                            subscribed.add(channel);

                            if (subscribed.size >= wanted) setMode("live");

                            if (subscribedOnce) callbacks.current.onResubscribed?.();

                            subscribedOnce = true;

                            break;
                        }

                        case "unsubscribed": {
                            break;
                        }
                    }
                },
                onOpen: () => {
                    setMode("connecting");

                    subscribed.delete(channel);

                    stream.send(subscribe);
                },
                onRetrying: () => setMode("retrying"),
                onStop: reason => stopAll(reason),
            });

            streams.push(stream);
        };

        // Carries the key: never logged (see the header).
        if (insiderSubscribe) join(insiderSubscribe, INSIDER_TRADES_LIVE_CHANNEL, parseInsiderTradesFrame);

        if (politicianSubscribe) join(politicianSubscribe, POLITICIAN_TRADES_LIVE_CHANNEL, parsePoliticianTradesFrame);

        return () => {
            stopped = true;

            for (const stream of streams) stream.dispose();
        };
    }, [apiKey, apiKeyUpdatedAt, baseUrl, enabled, filterKey, sessionKey]);

    const rows = enabled && apiKey !== null && baseUrl !== null && received.key === sessionKey ? received.items : [];

    return {
        arrivals: new Map(rows.map(row => [liveTradeKey(row), row.arrivedAt])),
        items: rows,
        mode: feedMode(enabled, apiKey, mode),
    };
}
