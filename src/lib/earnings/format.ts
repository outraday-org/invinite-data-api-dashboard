import type { V2Event } from "@/lib/api/types";

import { formatDay } from "@/lib/format";
import { orderedWindow } from "@/lib/url-state";

type CallTimeFields = Pick<V2Event, "scheduled_at" | "time_status" | "tz">;

type FiscalFields = Pick<V2Event, "fiscal_quarter" | "fiscal_year">;

/**
 * "Oct 29, 2026 · 4:30 PM ET" in the viewer's timezone (`timeZone`, default = the browser's), never the
 * company's `tz`; only the date ("Oct 29, 2026") when the start time is unknown (`time_status === "date_only"`:
 * a date-only event's `scheduled_at` is midnight UTC of its calendar date — read it in UTC).
 */
export function formatCallTime(event: CallTimeFields, timeZone?: string) {
    const at = new Date(event.scheduled_at);

    if (Number.isNaN(at.getTime())) return event.scheduled_at;

    const date = new Intl.DateTimeFormat("en-US", {
        day: "numeric",
        month: "short",
        timeZone: event.time_status === "date_only" ? "UTC" : timeZone,
        year: "numeric",
    }).format(at);

    if (event.time_status === "date_only") return date;

    const time = new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone,
        timeZoneName: "shortGeneric",
    }).format(at).replace(/\u202F/g, " "); // ICU's narrow no-break space before AM / PM

    return `${date} · ${time}`;
}

/** "Q3 FY2026", "FY2026" without a quarter, "—" without a fiscal year. */
export function formatFiscalPeriod(event: FiscalFields) {
    if (event.fiscal_year === null) return "—";

    return event.fiscal_quarter === null
        ? `FY${event.fiscal_year}`
        : `Q${event.fiscal_quarter} FY${event.fiscal_year}`;
}

/**
 * The row label of an event: an earnings call's fiscal period; a non-earnings event (investor day,
 * conference, AGM, other) by its title, else its fiscal period ("—" without either).
 */
export function eventLabel(event: FiscalFields & Pick<V2Event, "event_title" | "event_type">) {
    if (event.event_type === "earnings_call") return formatFiscalPeriod(event);

    return event.event_title?.trim() || formatFiscalPeriod(event);
}

/** An `expected` call time can still change: every place that shows such a time says so. */
export const TIME_MAY_CHANGE = "may change";

export const timeMayChange = (event: Pick<V2Event, "time_status">) => event.time_status === "expected";

/** `m:ss` or `h:mm:ss` of a millisecond position (same output as the admin console's `formatClock`). */
export function formatMs(ms: number) {
    const total = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;

    const hours = Math.floor(total / 3600);

    const minutes = Math.floor((total % 3600) / 60);

    const seconds = total % 60;

    const mm = String(minutes).padStart(hours > 0 ? 2 : 1, "0");

    const ss = String(seconds).padStart(2, "0");

    return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

const NEW_YORK = "America/New_York";

/** `YYYY-MM-DD` of an instant in an IANA timezone. */
export function zonedDate(at: Date, tz: string) {
    const parts = new Intl.DateTimeFormat("en-US", {
        day: "2-digit",
        month: "2-digit",
        timeZone: tz,
        year: "numeric",
    }).formatToParts(at);

    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value ?? "";

    return `${part("year")}-${part("month")}-${part("day")}`;
}

/** `YYYY-MM-DD` plus `days` (calendar arithmetic, no timezone). */
export function addDays(date: string, days: number) {
    const at = new Date(`${date}T00:00:00Z`);

    at.setUTCDate(at.getUTCDate() + days);

    return at.toISOString().slice(0, 10);
}

/**
 * `YYYY-MM-DD` the call is on (the pipeline's `eventCalendarDate`): a date-only event's
 * `scheduled_at` is midnight UTC of its calendar date — read it in UTC, never in `tz`; a timed
 * call's date in `tz`.
 */
export function callCalendarDate(event: Pick<V2Event, "scheduled_at" | "time_status">, tz: string) {
    const at = new Date(event.scheduled_at);

    return event.time_status === "date_only" ? zonedDate(at, "UTC") : zonedDate(at, tz);
}

/** The day of a call as the viewer sees it ("Nov 19, 2026"); a date-only call is its stated day everywhere. */
export function formatCallDay(event: Parameters<typeof callCalendarDate>[0]) {
    return formatDay(callCalendarDate(event, Intl.DateTimeFormat().resolvedOptions().timeZone));
}

/**
 * `formatCallDay` for an answer that carries only `conference_date` (search hits, KPI mentions, comparisons): midnight
 * UTC is how a date-only call is stored, so it is read as that calendar day and never shifted.
 */
export function formatConferenceDay(conferenceDate: null | string) {
    return formatDay(conferenceDate !== null && /T00:00:00(?:\.0+)?(?:Z|\+00:00)$/.test(conferenceDate) ? conferenceDate.slice(0, 10) : conferenceDate);
}

/**
 * A call that has not happened yet: a timed call starts after `now`; a date-only call
 * (`time_status === "date_only"`) is on or after today in `tz` (`callCalendarDate`).
 */
export function isUpcoming(event: CallTimeFields, now: Date) {
    if (event.time_status === "date_only") return callCalendarDate(event, event.tz) >= zonedDate(now, event.tz);

    return new Date(event.scheduled_at).getTime() > now.getTime();
}

/** The call's calendar date (`callCalendarDate`) is today in `tz`. */
export function isCallToday(event: CallTimeFields, now: Date) {
    return callCalendarDate(event, event.tz) === zonedDate(now, event.tz);
}

export type CalendarWindow = { from: string; to: string };

/** The calendar's default window: yesterday … today + 14 days, New York calendar days. */
export function calendarDefaultWindow(now: Date): CalendarWindow {
    const today = zonedDate(now, NEW_YORK);

    return { from: addDays(today, -1), to: addDays(today, 14) };
}

/** The window a calendar request uses: the search's days over the default window, in order. */
export function calendarWindow(search: Partial<CalendarWindow>, now: Date): CalendarWindow {
    const defaults = calendarDefaultWindow(now);

    return orderedWindow({ from: search.from ?? defaults.from, to: search.to ?? defaults.to });
}

/** "started 12 min ago", "started 1 h 05 min ago", "started just now" (clock skew → just now). */
export function formatStartedAgo(startedAt: string, now: Date) {
    const minutes = Math.floor((now.getTime() - new Date(startedAt).getTime()) / 60_000);

    if (!Number.isFinite(minutes) || minutes < 1) return "started just now";

    if (minutes < 60) return `started ${minutes} min ago`;

    return `started ${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min ago`;
}

export const SESSION_LABELS: Record<NonNullable<V2Event["session"]>, string> = {
    amc: "After close",
    bmo: "Before open",
    intraday: "Intraday",
};

/** "812 B", "4.2 KB", "38.1 MB" (1024-based); `null` → "—". */
export function formatBytes(bytes: null | number) {
    if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return "—";

    if (bytes < 1024) return `${bytes} B`;

    const units = ["KB", "MB", "GB"];

    let value = bytes / 1024;

    let unit = 0;

    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;

        unit += 1;
    }

    return `${value.toFixed(1)} ${units[unit]}`;
}

/** An API timestamp with its time and zone: the one implementation is `src/lib/format.ts`. */
export { formatInstant } from "@/lib/format";
