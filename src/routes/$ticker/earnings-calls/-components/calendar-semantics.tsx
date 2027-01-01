import type { V2CalendarStatus, V2Event, V2EventCalendar } from "@/lib/api/types";

import { Badge } from "@/components/ui/badge";

import { callBadgeStatus, callStatusDetail, CallStatusTag } from "./call-status-badge";
import { CallClock, CallDay } from "./call-time";

/**
 * The per-event `calendar` (2026-11) on the calendar rows: the call's day and time (viewer's timezone), marked when the
 * time may still change (`time_status`), plus the event status. A report can exist without a call; a call time is never inferred from the
 * release (the report itself is not a column since 2026-11-25).
 */

export const CALENDAR_STATUS_LABELS: Record<V2CalendarStatus, string> = {
    announced: "Announced",
    cancelled: "Cancelled",
    confirmed: "Confirmed",
    estimated: "Estimated",
    postponed: "Postponed",
    reported: "Reported",
};

const NO_CALL_STATUSES = new Set(["no_call", "not_expected"]);

/** Only an explicit public no-call outcome establishes that no call was expected. */
export function hasNoCall(calendar: null | undefined | V2EventCalendar) {
    if (!calendar) return false;

    const { call } = calendar;

    return NO_CALL_STATUSES.has(call.status ?? "");
}

/** The event status badge (`calendar.status`); nothing for an event without the field (an older API). */
export function CalendarStatusBadge({ calendar }: { calendar: null | undefined | V2EventCalendar }) {
    if (!calendar?.status) return null;

    return <Badge title="Event status (calendar)" variant="outline">{CALENDAR_STATUS_LABELS[calendar.status]}</Badge>;
}

/** Public calendar/availability status. A parent live collection may explicitly establish membership. */
export function CalendarRowStatus({ event, live = false }: { event: Pick<V2Event, "calendar" | "date_status" | "has_transcript">; live?: boolean }) {
    const eventStatus = event.calendar?.status ? CALENDAR_STATUS_LABELS[event.calendar.status] : null;

    return <CallStatusTag status={callBadgeStatus(event, live)} title={callStatusDetail(event, eventStatus)} />;
}

/** The call's day (viewer's timezone; a date-only call its stated day). A report-only event keeps its day too. */
export function CalendarDayCell({ event }: { event: V2Event }) {
    return <CallDay event={event} />;
}

/**
 * The call's start time in the viewer's timezone (an expected one is marked), or "No call" for a report-only event
 * (never a time taken from the release). The company's own zone is not shown: every time on the page is the viewer's.
 */
export function CalendarTimeCell({ event }: { event: V2Event }) {
    const { calendar } = event;

    if (hasNoCall(calendar)) {
        return (
            <div className="flex flex-col">
                <span className="text-muted-foreground">No call</span>
                {calendar?.call.status && <span className="text-muted-foreground text-xs">{calendar.call.status.replaceAll("_", " ")}</span>}
            </div>
        );
    }

    return <CallClock event={event} />;
}
