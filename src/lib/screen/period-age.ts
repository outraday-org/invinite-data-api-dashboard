import { marketToday } from "@/lib/news/market-window";

/** The API's default `max_period_age_months`; also the age a Matrix result is marked against while the draft is invalid. */
export const DEFAULT_MAX_PERIOD_AGE_MONTHS = 18;

/** The draft's age when it is a positive whole number, else the default (a cleared input reads as 0). */
export function resolveMaxPeriodAge(months: number): number {
    return Number.isSafeInteger(months) && months > 0 ? months : DEFAULT_MAX_PERIOD_AGE_MONTHS;
}

/** The day period ages count from: the applied as-of date, else today's New York calendar day. */
export function periodReferenceDay(asOf: string | undefined, now = new Date()): string {
    return asOf ?? marketToday(now);
}

function calendarDay(day: string) {
    const at = new Date(`${day}T00:00:00Z`);

    if (Number.isNaN(at.getTime())) return null;

    const month = at.getUTCMonth();

    const year = at.getUTCFullYear();

    return { day: at.getUTCDate(), lastDay: new Date(Date.UTC(year, month + 1, 0)).getUTCDate(), month: year * 12 + month };
}

/**
 * The API's own period age rule (`withinAge` of its Screen queries): whole calendar months decide; in the cutoff month
 * the reference day is clamped to that month's last day (Aug 31 minus 18 months is Feb 28).
 */
export function isPeriodStale(periodEnd: null | string | undefined, referenceDay: string, maxAgeMonths: number): boolean {
    if (!periodEnd) return false;

    const end = calendarDay(periodEnd);

    const reference = calendarDay(referenceDay);

    if (!end || !reference) return false;

    const months = reference.month - end.month;

    return months > maxAgeMonths || (months === maxAgeMonths && end.day < Math.min(reference.day, end.lastDay));
}
