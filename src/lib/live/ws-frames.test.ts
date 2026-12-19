import { describe, expect, it } from "vitest";

import { EVENT_TEST } from "@/lib/alerts/alerts-fixtures";
import { newsroomItem } from "@/lib/news/news-fixtures";
import { LIVE_FILING, LIVE_FILING_S1 } from "@/lib/sec/filing-detail-fixtures";

import {
    ALERTS_CHANNEL,
    alertsSubscribeFrame,
    EARNINGS_FRAME_TYPES,
    INSIDER_TRADES_LIVE_CHANNEL,
    insiderTradesSubscribeFrame,
    liveWsUrl,
    NEWS_LIVE_CHANNEL,
    newsSubscribeFrame,
    parseAlertsFrame,
    parseFilingFrame,
    parseInsiderTradesFrame,
    parseNewsFrame,
    parsePoliticianTradesFrame,
    parseServerFrame,
    POLITICIAN_TRADES_LIVE_CHANNEL,
    politicianTradesSubscribeFrame,
    subscribeFrame,
    toAssignments,
    toLiveSegment,
    toPriceTick,
    toSpeakerNames,
    unsubscribeFrame,
} from "./ws-frames";

const SUB = { event_id: "6f1d2c3b-0000-4000-8000-000000000001", subscription_id: "9a8b7c6d-0000-4000-8000-000000000002" };

const ASSIGNMENT = {
    confidence: 0.9,
    firm: null,
    from_seq: 3,
    name: "Jane Doe",
    role: "executive",
    source: "self_introduction",
    speaker_label: "spk0",
    title: "CFO",
    to_seq: null,
};

// One valid example of every server frame of the earnings channel.
const FRAMES: Record<string, Record<string, unknown>> = {
    call_ended: { ...SUB, at: "2026-10-09T21:55:00.000Z", live_transcript_available: true, type: "call_ended" },
    call_started: { ...SUB, at: "2026-10-09T21:00:00.000Z", type: "call_started" },
    error: { code: "forbidden_tier", message: "Live earnings-call transcripts require the PRO plan", type: "error" },
    gap: { ...SUB, after_seq: 41, next_seq: 1042, type: "gap" },
    // O4: the frames the stream sent all along and the page ignored (fields from `openapi.json`).
    guidance_flash: {
        ...SUB,
        cik: "0000320193",
        conference_date: "2026-10-09T21:00:00.000Z",
        currency: "USD",
        high: 96_000_000_000,
        low: 94_000_000_000,
        metric: "revenue",
        metric_normalized: "revenue",
        period_label: "Q4 FY2026",
        point: null,
        revision: 1,
        seq: 88,
        source_sentence: "We expect revenue between 94 and 96 billion dollars.",
        start_ms: 1_220_000,
        symbol: "AAPL",
        type: "guidance_flash",
        unit: "USD",
    },
    keyword_hit: {
        ...SUB,
        cik: "0000320193",
        conference_date: "2026-10-09T21:00:00.000Z",
        context_before: "Turning to margins.",
        end_ms: 640_000,
        keyword: "tariffs",
        latency_ms: 8_400,
        layer: "live",
        seq: 41,
        speaker_label: "spk0",
        speaker_name: "Jane Doe",
        speaker_role: "executive",
        start_ms: 636_000,
        symbol: "AAPL",
        text: "Tariffs cost us about 80 basis points.",
        type: "keyword_hit",
    },
    price_tick: {
        ...SUB,
        at: "2026-10-09T21:05:12.000Z",
        call_ms: 312_000,
        cik: "0000320193",
        conference_date: "2026-10-09T21:00:00.000Z",
        cumulative_volume: null,
        day_return_bps: -40.2,
        high: 230.5,
        low: 230.1,
        open: 230.2,
        prev_close: 231.4,
        price: 230.47,
        reference_price: 230,
        return_bps: 20.43,
        source: "stream",
        symbol: "AAPL",
        type: "price_tick",
        volume: 1200,
    },
    rescheduled: { ...SUB, at: "2026-10-09T20:00:00.000Z", new_conference_date: "2026-10-16T21:00:00.000Z", type: "rescheduled" },
    speaker_names: { ...SUB, assignments: [ASSIGNMENT], revision: 1760043600000, type: "speaker_names" },
    subscribed: {
        ...SUB,
        cik: "0000320193",
        conference_date: "2026-10-09T21:00:00.000Z",
        current_seq: null,
        state: "capturing",
        symbol: "AAPL",
        type: "subscribed",
    },
    transcript_provisional: { ...SUB, at: "2026-10-09T22:05:00.000Z", type: "transcript_provisional", version: 1, word_count: 9120 },
    transcript_ready: { ...SUB, at: "2026-10-09T22:30:00.000Z", type: "transcript_ready" },
    transcript_segment: {
        ...SUB,
        end_ms: 4200,
        is_final: true,
        seq: 7,
        speaker_label: "spk0",
        start_ms: 1500,
        text: "Good afternoon, everyone.",
        type: "transcript_segment",
    },
    unsubscribed: { reason: "transcript_ready", subscription_id: SUB.subscription_id, type: "unsubscribed" },
    warning: { code: "global_scope_degraded", message: "Cap reached", subscription_id: SUB.subscription_id, type: "warning" },
};

describe("parseServerFrame", () => {
    it("covers every frame type of the channel", () => {
        expect([...EARNINGS_FRAME_TYPES].sort()).toStrictEqual(Object.keys(FRAMES).sort());
    });

    it.each(Object.entries(FRAMES))("parses a %s frame", (type, frame) => {
        const parsed = parseServerFrame(JSON.stringify(frame));

        expect(parsed.kind).toBe("frame");

        expect(parsed.kind === "frame" && parsed.frame.type).toBe(type);
    });

    it("parses an error frame tied to a subscription and every error code", () => {
        for (const code of ["bad_message", "not_live", "not_found", "subscription_limit", "attach_failed", "resume_unavailable", "unavailable"]) {
            const parsed = parseServerFrame(JSON.stringify({ code, message: "m", subscription_id: SUB.subscription_id, type: "error" }));

            expect(parsed.kind).toBe("frame");
        }
    });

    it("reads frames of other channels and pings as other", () => {
        expect(parseServerFrame(JSON.stringify({ filing: {}, type: "new_filing" })).kind).toBe("other");

        expect(parseServerFrame(JSON.stringify({ type: "ping" })).kind).toBe("other");
    });

    it("a keyword hit of the final layer has no seq; a hit without its fields is malformed, never thrown on", () => {
        const final = parseServerFrame(JSON.stringify({ ...FRAMES.keyword_hit, end_ms: null, latency_ms: null, layer: "final", seq: null }));

        expect(final.kind === "frame" && final.frame.type === "keyword_hit" && final.frame.layer).toBe("final");

        expect(parseServerFrame(JSON.stringify({ ...SUB, keyword: "x", type: "keyword_hit" })).kind).toBe("malformed");

        expect(parseServerFrame(JSON.stringify({ code: "new_code", message: "m", subscription_id: "s", type: "warning" })).kind).toBe("frame");

        expect(parseServerFrame(JSON.stringify({ type: "replay_truncated" })).kind).toBe("other");
    });

    it("rejects malformed frames", () => {
        expect(parseServerFrame("not json").kind).toBe("malformed");

        expect(parseServerFrame(new ArrayBuffer(2)).kind).toBe("malformed");

        expect(parseServerFrame(JSON.stringify(null)).kind).toBe("malformed");

        expect(parseServerFrame(JSON.stringify({ seq: 1 })).kind).toBe("malformed");

        // An earnings frame type with a missing / mistyped field.
        expect(parseServerFrame(JSON.stringify({ ...FRAMES.transcript_segment, seq: "7" })).kind).toBe("malformed");

        expect(parseServerFrame(JSON.stringify({ ...FRAMES.gap, next_seq: undefined })).kind).toBe("malformed");

        // An error code or unsubscribe reason the API does not send.
        expect(parseServerFrame(JSON.stringify({ ...FRAMES.error, code: "teapot" })).kind).toBe("malformed");

        expect(parseServerFrame(JSON.stringify({ ...FRAMES.unsubscribed, reason: "bored" })).kind).toBe("malformed");

        expect(parseServerFrame(JSON.stringify({ ...FRAMES.subscribed, state: "live" })).kind).toBe("malformed");

        // A tick from a source the API does not send, or without a price.
        expect(parseServerFrame(JSON.stringify({ ...FRAMES.price_tick, source: "feed" })).kind).toBe("malformed");

        expect(parseServerFrame(JSON.stringify({ ...FRAMES.price_tick, price: null })).kind).toBe("malformed");
    });
});

describe("frame conversions", () => {
    it("turns a segment frame into the reducer's segment", () => {
        const parsed = parseServerFrame(JSON.stringify(FRAMES.transcript_segment));

        if (parsed.kind !== "frame" || parsed.frame.type !== "transcript_segment") throw new Error("not a segment");

        expect(toLiveSegment(parsed.frame)).toStrictEqual({
            endMs: 4200,
            seq: 7,
            speakerLabel: "spk0",
            startMs: 1500,
            text: "Good afternoon, everyone.",
        });
    });

    it("turns a speaker_names frame into assignments and a snapshot", () => {
        const parsed = parseServerFrame(JSON.stringify(FRAMES.speaker_names));

        if (parsed.kind !== "frame" || parsed.frame.type !== "speaker_names") throw new Error("not names");

        const expected = {
            confidence: 0.9,
            firm: null,
            fromSeq: 3,
            name: "Jane Doe",
            role: "executive",
            source: "self_introduction",
            speakerLabel: "spk0",
            title: "CFO",
            toSeq: null,
        };

        expect(toAssignments(parsed.frame)).toStrictEqual([expected]);

        expect(toSpeakerNames(parsed.frame)).toStrictEqual({ assignments: [expected], revision: 1760043600000 });
    });
});

describe("price ticks", () => {
    it("turns a price_tick frame into the reducer's tick", () => {
        const parsed = parseServerFrame(JSON.stringify(FRAMES.price_tick));

        if (parsed.kind !== "frame" || parsed.frame.type !== "price_tick") throw new Error("not a tick");

        expect(toPriceTick(parsed.frame)).toStrictEqual({
            at: "2026-10-09T21:05:12.000Z",
            callMs: 312_000,
            cumulativeVolume: null,
            dayReturnBps: -40.2,
            high: 230.5,
            low: 230.1,
            open: 230.2,
            prevClose: 231.4,
            price: 230.47,
            referencePrice: 230,
            returnBps: 20.43,
            source: "stream",
            volume: 1200,
        });
    });

    it("accepts a snapshot tick before the call clock is known", () => {
        const parsed = parseServerFrame(JSON.stringify({ ...FRAMES.price_tick, call_ms: null, return_bps: null, source: "snapshot" }));

        expect(parsed.kind).toBe("frame");
    });
});

describe("client frames and the socket URL", () => {
    it("builds the subscribe frame with partials, prices off by default and a since_seq ≥ -1", () => {
        expect(subscribeFrame("e1", 12)).toStrictEqual({
            channel: "events.live",
            event_id: "e1",
            partials: true,
            prices: false,
            since_seq: 12,
            type: "subscribe",
        });

        expect(subscribeFrame("e1", -5).since_seq).toBe(-1);

        expect(subscribeFrame("e1", -1, true).prices).toBe(true);
    });

    it("adds a watch list as keywords + keyword_match; an empty one sends neither", () => {
        expect(subscribeFrame("e1", 3, true, { keywords: ["tariffs", "buyback"], match: "stem" })).toMatchObject({
            keyword_match: "stem",
            keywords: ["tariffs", "buyback"],
        });

        expect(subscribeFrame("e1", 3, true, { keywords: [], match: "exact" })).not.toHaveProperty("keywords");
    });

    it("builds the unsubscribe frame", () => {
        expect(unsubscribeFrame("s1")).toStrictEqual({ subscription_id: "s1", type: "unsubscribe" });
    });

    it("maps the API base URL to the WebSocket URL", () => {
        expect(liveWsUrl("https://api.data.invinite.com", "k 1")).toBe("wss://api.data.invinite.com/v1/stream?api_key=k+1");

        expect(liveWsUrl("http://localhost:3000/", "abc")).toBe("ws://localhost:3000/v1/stream?api_key=abc");
    });
});

describe("news frames (mirrors IDA types/newsMessages.ts)", () => {
    const raw = (frame: object) => JSON.stringify(frame);

    it("parses every news server frame by its channel", () => {
        const frames = [
            { channel: NEWS_LIVE_CHANNEL, filters: { ciks: [], earnings_only: false, kinds: [], sources: [], tickers: ["NVDA"] }, type: "subscribed" },
            { channel: NEWS_LIVE_CHANNEL, item: newsroomItem(), type: "news_item" },
            { channel: NEWS_LIVE_CHANNEL, type: "unsubscribed" },
            { channel: NEWS_LIVE_CHANNEL, code: "forbidden_tier", message: "news needs the STANDARD plan", type: "error" },
            { channel: NEWS_LIVE_CHANNEL, code: "channel_unavailable", message: "off", type: "error" },
        ];

        for (const frame of frames) expect(parseNewsFrame(raw(frame)).kind, frame.type).toBe("frame");
    });

    it("keeps the whole pushed item (a GET /v1/news row)", () => {
        const parsed = parseNewsFrame(raw({ channel: NEWS_LIVE_CHANNEL, item: newsroomItem(), type: "news_item" }));

        expect(parsed.kind === "frame" && parsed.frame.type === "news_item" && parsed.frame.item).toMatchObject({
            attribution: { publisher: "NVIDIA Corporation" },
            publications: [{ publication_type: "press_release" }],
        });
    });

    it("leaves earnings frames, filings and pings alone; the earnings parser treats news frames as foreign", () => {
        expect(parseNewsFrame(raw({ code: "forbidden_tier", message: "PRO", type: "error" })).kind).toBe("other");

        expect(parseNewsFrame(raw({ type: "new_filing" })).kind).toBe("other");

        expect(parseNewsFrame("not json").kind).toBe("other");

        expect(parseNewsFrame(raw({ channel: NEWS_LIVE_CHANNEL, code: "nope", message: "x", type: "error" })).kind).toBe("malformed");

        expect(parseServerFrame(raw({ channel: NEWS_LIVE_CHANNEL, item: newsroomItem(), type: "news_item" })).kind).toBe("other");
    });

    it("builds the subscribe frame without empty filters (no filter = the whole market)", () => {
        expect(newsSubscribeFrame({ ciks: ["320193"] })).toEqual({ channel: NEWS_LIVE_CHANNEL, ciks: ["320193"], type: "subscribe" });

        expect(newsSubscribeFrame({ ciks: ["320193"], tickers: ["MSFT"] })).toEqual({ channel: NEWS_LIVE_CHANNEL, ciks: ["320193"], tickers: ["MSFT"], type: "subscribe" });

        expect(newsSubscribeFrame()).toStrictEqual({ channel: NEWS_LIVE_CHANNEL, type: "subscribe" });

        expect(newsSubscribeFrame({ earningsOnly: true, kinds: ["guidance"], sources: [], tickers: ["NVDA"] })).toStrictEqual({
            channel: NEWS_LIVE_CHANNEL,
            earnings_only: true,
            kinds: ["guidance"],
            tickers: ["NVDA"],
            type: "subscribe",
        });
    });
});

describe("filings frames (mirrors the spec's WebSocketNewFilingEvent)", () => {
    it("a new_filing frame is read whole: ticker, form, proposed symbols", () => {
        const parsed = parseFilingFrame(JSON.stringify({ filing: LIVE_FILING_S1, type: "new_filing" }));

        expect(parsed).toEqual({ frame: { filing: LIVE_FILING_S1, type: "new_filing" }, kind: "frame" });
    });

    it("anything else on the socket is not a filing; a new_filing without its required fields is malformed", () => {
        expect(parseFilingFrame(JSON.stringify({ channel: NEWS_LIVE_CHANNEL, type: "subscribed" })).kind).toBe("other");

        expect(parseFilingFrame(JSON.stringify({ type: "ping" })).kind).toBe("other");

        expect(parseFilingFrame("not json").kind).toBe("other");

        expect(parseFilingFrame(JSON.stringify({ filing: { ...LIVE_FILING, accession_number: undefined }, type: "new_filing" })).kind).toBe("malformed");
    });

    it("the earnings parser keeps classing new_filing as `other` (one socket, two readers)", () => {
        expect(parseServerFrame(JSON.stringify({ filing: LIVE_FILING, type: "new_filing" })).kind).toBe("other");
    });
});

describe("alerts frames (mirrors the spec's WebSocket*Alerts* schemas and IDA types/alertMessages.ts)", () => {
    const raw = (frame: object) => JSON.stringify(frame);

    it("parses every alerts server frame by its channel; the event is the REST row, payload kept whole", () => {
        const frames = [
            { channel: ALERTS_CHANNEL, filters: { alert_ids: [], external_user_id: null, types: [] }, type: "subscribed" },
            { channel: ALERTS_CHANNEL, event: EVENT_TEST, type: "alert_event" },
            { channel: ALERTS_CHANNEL, last_event_id: "evt_9", type: "replay_truncated" },
            { channel: ALERTS_CHANNEL, type: "unsubscribed" },
            { channel: ALERTS_CHANNEL, code: "channel_unavailable", message: "Alerts are not available yet", type: "error" },
            { channel: ALERTS_CHANNEL, code: "a_new_code", message: "still parses", type: "error" },
        ];

        for (const frame of frames) expect(parseAlertsFrame(raw(frame)).kind, frame.type).toBe("frame");

        const parsed = parseAlertsFrame(raw({ channel: ALERTS_CHANNEL, event: EVENT_TEST, type: "alert_event" }));

        expect(parsed.kind === "frame" && parsed.frame.type === "alert_event" && parsed.frame.event).toEqual(EVENT_TEST);
    });

    it("an unknown type of the channel is counted (unknown), a broken known frame is malformed, other channels are other", () => {
        expect(parseAlertsFrame(raw({ channel: ALERTS_CHANNEL, type: "alert_digest" }))).toEqual({ kind: "unknown", type: "alert_digest" });

        expect(parseAlertsFrame(raw({ channel: ALERTS_CHANNEL, event: { id: 1 }, type: "alert_event" })).kind).toBe("malformed");

        expect(parseAlertsFrame(raw({ channel: NEWS_LIVE_CHANNEL, item: newsroomItem(), type: "news_item" })).kind).toBe("other");

        expect(parseAlertsFrame(raw({ type: "ping" })).kind).toBe("other");

        expect(parseAlertsFrame("not json").kind).toBe("other");

        // The other parsers leave the alerts frames alone.
        expect(parseNewsFrame(raw({ channel: ALERTS_CHANNEL, type: "subscribed" })).kind).toBe("other");
    });

    it("the subscribe frame leaves empty filters out and caps alert_ids at 100", () => {
        expect(alertsSubscribeFrame()).toStrictEqual({ channel: ALERTS_CHANNEL, type: "subscribe" });

        expect(alertsSubscribeFrame({ after: "evt_3", alertIds: [], externalUserId: "u1", types: ["alert.fired"] })).toStrictEqual({
            after: "evt_3",
            channel: ALERTS_CHANNEL,
            external_user_id: "u1",
            type: "subscribe",
            types: ["alert.fired"],
        });

        const many = Array.from({ length: 150 }, (_, index) => `alt_${index}`);

        expect(alertsSubscribeFrame({ alertIds: many }).alert_ids).toHaveLength(100);
    });
});

describe("trades frames (mirrors the spec's Stream*Trade* schemas)", () => {
    const insiderItem = { filed_at: "2026-12-10T21:00:00Z", id: "it-1", returns_after: null };

    it("parses the item, subscribed, unsubscribed and error frames of each channel; other channels are 'other'", () => {
        expect(parseInsiderTradesFrame(JSON.stringify({ channel: INSIDER_TRADES_LIVE_CHANNEL, item: insiderItem, type: "insider_trade" }))).toEqual({
            frame: { channel: INSIDER_TRADES_LIVE_CHANNEL, item: insiderItem, type: "insider_trade" },
            kind: "frame",
        });

        expect(parsePoliticianTradesFrame(JSON.stringify({ channel: POLITICIAN_TRADES_LIVE_CHANNEL, filters: { chamber: null, company: ["AAPL"], people: [], resolved: [], side: null }, type: "subscribed" })).kind).toBe("frame");

        expect(parsePoliticianTradesFrame(JSON.stringify({ channel: POLITICIAN_TRADES_LIVE_CHANNEL, type: "unsubscribed" })).kind).toBe("frame");

        const ambiguous = parseInsiderTradesFrame(JSON.stringify({ candidates: [{ detail: null, id: "1", name: "A" }], channel: INSIDER_TRADES_LIVE_CHANNEL, code: "ambiguous_name", message: "m", type: "error" }));

        expect(ambiguous.kind).toBe("frame");

        // One channel's parser leaves the other's frames alone.
        expect(parseInsiderTradesFrame(JSON.stringify({ channel: POLITICIAN_TRADES_LIVE_CHANNEL, type: "unsubscribed" })).kind).toBe("other");

        expect(parseInsiderTradesFrame(JSON.stringify({ channel: "news", type: "unsubscribed" })).kind).toBe("other");

        expect(parseInsiderTradesFrame("not json").kind).toBe("other");

        expect(parseInsiderTradesFrame(JSON.stringify({ channel: INSIDER_TRADES_LIVE_CHANNEL, item: {}, type: "insider_trade" })).kind).toBe("malformed");
    });

    it("subscribe frames leave an empty filter out", () => {
        expect(insiderTradesSubscribeFrame()).toEqual({ channel: INSIDER_TRADES_LIVE_CHANNEL, type: "subscribe" });

        expect(insiderTradesSubscribeFrame({ company: ["AAPL"], owner: ["steven-jobs"], side: "sell" })).toEqual({ channel: INSIDER_TRADES_LIVE_CHANNEL, company: ["AAPL"], owner: ["steven-jobs"], side: "sell", type: "subscribe" });

        expect(politicianTradesSubscribeFrame({ chamber: "senate", company: [], politician: ["P000197"], side: "purchase" })).toEqual({ chamber: "senate", channel: POLITICIAN_TRADES_LIVE_CHANNEL, politician: ["P000197"], side: "purchase", type: "subscribe" });
    });
});
