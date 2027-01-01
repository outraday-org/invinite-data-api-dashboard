/**
 * Two live calendar events (api.data.invinite.com, Fly v90, 2026-11-05; tests only): one with a report and a call, one
 * whose call expired date-only.
 */
import type { V2Event } from "@/lib/api/types";

export const CALENDAR_EVENT: V2Event = {
    calendar: {
        call: {
            at: "2026-11-04T13:30:00.000Z",
            date: "2026-11-04",
            status: "held",
        },
        report: {
            date: "2026-11-05",
            quality: "filing_acceptance",
            source: {
                accepted_at: "2026-11-05T11:01:59.000Z",
                accession: "0001193125-26-448358",
                form: "6-K",
            },
            time_kind: "bmo",
        },
        status: "reported",
    },
    cik: "0001381640",
    company_name: "Melco Resorts & Entertainment Limited American Depositary Shares",
    date_status: "confirmed",
    ended_at: "2026-11-04T13:56:26.186Z",
    event_id: "6c4a9af2-f9b8-4c6f-bccd-684196bab3a2",
    event_title: null,
    event_type: "earnings_call",
    exchange: "NASDAQ",
    fiscal_quarter: 3,
    fiscal_year: 2026,
    has_audio: true,
    has_documents: true,
    has_press_release: true,
    has_slides: false,
    has_transcript: true,
    results_released_at: "2026-11-05T11:01:59.000Z",
    scheduled_at: "2026-11-04T13:30:00.000Z",
    session: "bmo",
    started_at: "2026-11-04T13:34:28.764Z",
    symbol: "MLCO",
    time_status: "confirmed",
    tz: "Asia/Hong_Kong",
    video: null,
    webcast_url: null,
};

export const CALENDAR_EVENT_EXPIRED_CALL: V2Event = {
    calendar: {
        call: {
            at: null,
            date: "2026-11-05",
            status: "expired",
        },
        report: {
            date: "2026-11-05",
            quality: "filing_acceptance",
            source: {
                accepted_at: "2026-11-05T13:16:59.000Z",
                accession: "0001653558-26-000163",
                form: "8-K",
            },
            time_kind: "bmo",
        },
        status: "reported",
    },
    cik: "0001653558",
    company_name: "Priority Technology Holdings, Inc.",
    date_status: "unconfirmed",
    ended_at: null,
    event_id: "9d047f98-db37-433b-862f-bf02269b62d3",
    event_title: null,
    event_type: "earnings_call",
    exchange: "NASDAQ",
    fiscal_quarter: 3,
    fiscal_year: 2026,
    has_audio: false,
    has_documents: false,
    has_press_release: false,
    has_slides: false,
    has_transcript: false,
    results_released_at: "2026-11-05T13:16:59.000Z",
    scheduled_at: "2026-11-05T00:00:00.000Z",
    session: null,
    started_at: null,
    symbol: "PRTH",
    time_status: "date_only",
    tz: "America/New_York",
    video: null,
    webcast_url: null,
};
