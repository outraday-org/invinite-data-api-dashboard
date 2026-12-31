import type { AlertConditionField, AlertType } from "@/lib/api/types";

import type { AlertFormState, FieldErrors, FieldText } from "./alert-form";

const EVENT_EDITOR_TYPES: ReadonlySet<AlertType> = new Set([
    "beneficial_ownership", "dividend", "earnings_call", "earnings_call_keyword",
    "earnings_results", "event_countdown", "filing_keyword", "fundamental_metric", "halt",
    "holder_change", "insider_sale_notice", "insider_trade", "ipo_stage", "news", "news_keyword",
]);

export const isEventEditorType = (type: AlertType) => EVENT_EDITOR_TYPES.has(type);

type Condition = AlertFormState["condition"];

export function eventList(value: FieldText | undefined): ReadonlyArray<string> {
    const values = typeof value === "string" ? value.split(/[,\n]/u) : value ?? [];

    return values.map(item => item.trim()).filter(Boolean);
}

const offsetList = (value: FieldText | undefined) => typeof value === "string" ? value.trim().split(/[\s,]+/u).filter(Boolean) : eventList(value);

const text = (value: FieldText | undefined) => typeof value === "string" ? value.trim() : "";

const newPositionOnly = (condition: Condition) => {
    const kinds = new Set(eventList(condition.kinds));

    return kinds.size === 1 && kinds.has("new");
};

export const earningsNeedsKeywords = (condition: Condition) => eventList(condition.events).includes("keyword_hit");

export const earningsNeedsSubjects = (condition: Condition) => eventList(condition.events).some(
    event => event === "keyword_hit" || event === "guidance_flash",
);

export function eventFieldVisible(type: AlertType, condition: Condition, field: AlertConditionField): boolean {
    if (type === "earnings_call" && field === "keywords") return earningsNeedsKeywords(condition);

    // The moment of the 10-Q / 10-K: a results 8-K has only one, and the API refuses the field beside it alone.
    if (type === "earnings_results" && field === "financials_stage") return eventList(condition.report_kinds).includes("final");

    if (type === "news_keyword" && (field === "match" || field === "scope")) return eventList(condition.keywords).length > 0;

    if (type === "beneficial_ownership" && field === "crossing") return text(condition.min_percent_of_class) !== "" || text(condition.crossing) !== "";

    if (type === "holder_change" && field === "min_change_pct") return !newPositionOnly(condition) || text(condition.min_change_pct) !== "";

    if (type === "event_countdown") {
        if (field === "minutes_before") return condition.event === "earnings_call";

        if (field === "offsets_days") return condition.event !== "earnings_call" || !text(condition.minutes_before) || offsetList(condition.offsets_days).length > 1;
    }

    return true;
}

/**
 * The editor offers the moment of a new 10-Q / 10-K (`financials_stage`) only once the backend announces key numbers
 * (`LIVE_FAST_PERIODS_MODE=on`, backend tasks/old/X-live-filing-speed task 9): until then both choices fire at the same time. Set
 * this to `true` with that switch.
 */
export const FINANCIALS_STAGE_OFFERED = false;

/** Shown by the editor? A stored value is always shown and always sent back, whatever the switch says. */
export const eventFieldOffered = (condition: Condition, field: AlertConditionField, offered = FINANCIALS_STAGE_OFFERED): boolean =>
    field !== "financials_stage" || offered || text(condition.financials_stage) !== "";

/** Clear dependent choices only on a user gesture, never on hydration. */
export function changeEventField(state: AlertFormState, field: AlertConditionField, value: FieldText): Condition {
    const { condition, type } = state;

    const next = { ...condition, [field]: value };

    if (type === "earnings_call" && field === "events" && !earningsNeedsKeywords(next)) delete next.keywords;

    if (type === "news_keyword" && field === "keywords" && eventList(next.keywords).length === 0) {
        delete next.match;

        delete next.scope;
    }

    if (type === "beneficial_ownership" && field === "min_percent_of_class" && !text(value)) delete next.crossing;

    if (type === "event_countdown") {
        if (field === "event" && value !== "earnings_call") delete next.minutes_before;

        if (field === "minutes_before" && text(value)) delete next.offsets_days;

        if (field === "days_before") {
            const previous = text(condition.days_before);

            const primary = text(value);

            const ladder = offsetList(condition.offsets_days);

            if (primary && ladder.length && !ladder.some(day => Number(day) === Number(primary)))
                next.offsets_days = [primary, ...ladder.filter(day => !previous || Number(day) !== Number(previous))].join(", ");
        }
    }

    return next;
}

// The Data alerts evaluator compares source IDs exactly and only reads the in-house EDGAR / IR feed.
export const ALERT_NEWS_SOURCES = [
    { label: "SEC EDGAR", value: "edgar" },
    { label: "Investor relations", value: "ir" },
] as const;

export const unavailableNewsSources = (condition: Condition) => eventList(condition.sources).filter(
    value => !ALERT_NEWS_SOURCES.some(source => source.value === value),
);

export function eventDraftErrors(type: AlertType, condition: Condition): FieldErrors {
    const errors: FieldErrors = {};

    if (type === "news" || type === "news_keyword") {
        const unavailable = unavailableNewsSources(condition);

        if (unavailable.length) errors["condition.sources"] = `Remove unavailable sources: ${unavailable.join(", ")}.`;

        if (type === "news_keyword" && !eventList(condition.keywords).length && condition.earnings_only !== "true")
            errors["condition.keywords"] = "Enter a keyword or choose Earnings news only.";
    }

    if (type === "earnings_call" && earningsNeedsKeywords(condition) && !eventList(condition.keywords).length)
        errors["condition.keywords"] = "Enter at least one keyword for Keyword hit.";

    if (type === "holder_change" && text(condition.min_change_pct) && newPositionOnly(condition))
        errors["condition.min_change_pct"] = "Remove the percentage threshold or select a change with a prior holding.";

    if (type === "beneficial_ownership" && text(condition.crossing) && !text(condition.min_percent_of_class))
        errors["condition.crossing"] = "Enter an ownership threshold or clear Crossing.";

    return errors;
}

export function unavailableGrowthChoices(
    field: string,
    key: string,
    row: Readonly<Record<string, unknown>>,
    siblings: ReadonlyArray<Readonly<Record<string, unknown>>>,
): ReadonlySet<unknown> {
    if (field === "yoy_rules" && key === "metric") return new Set(siblings.map(candidate => candidate.metric));

    if (field === "rules" && key === "metric_id" && row.period_type)
        return new Set(siblings.filter(candidate => candidate.period_type === row.period_type).map(candidate => candidate.metric_id));

    if (field === "rules" && key === "period_type" && row.metric_id)
        return new Set(siblings.filter(candidate => candidate.metric_id === row.metric_id).map(candidate => candidate.period_type));

    return new Set();
}
