import type { AlertConditionField } from "@/lib/api/types";

import type { AlertFormState, FieldText } from "./alert-form";
import type { ConditionFieldSpec } from "./condition-fields";

import { activeAlertSubjects, clockOf, conditionWithSubjects, instantOf, readField, triggerProposalOf } from "./alert-form";
import { CONDITION_FIELDS, WEEKDAY_LABELS } from "./condition-fields";
import { REMINDER_DEFAULT_ZONE } from "./effective-defaults";
import { ALERT_TYPE_INFO, enumWords } from "./labels";
import { isRollingPriceMove, marketConditionEditingValue, marketConditionFieldActive, marketConditionSpec } from "./market-condition";

const REMINDER_FIELDS = new Set(["at", "days", "frequency", "time_of_day_minutes", "timezone", "weekday"]);

function reminderCadence(state: AlertFormState): string | undefined {
    if (state.type !== "price_reminder") return undefined;

    const { at, frequency, time_of_day_minutes: localTime, timezone } = state.condition;

    if (frequency === "hourly") return "Every hour, on the hour (UTC)";

    if (frequency === "once") {
        const instant = typeof at === "string" && instantOf(at, state.storedReminderInstant);

        return instant ? `Once · ${new Date(instant).toISOString().replace("T", " ").replace(/(?:\.000)?Z$/u, " UTC")}` : "Once · choose a date and time";
    }

    if (frequency !== "daily" && frequency !== "weekly") return "Choose a frequency";

    const timeSpec = CONDITION_FIELDS.price_reminder.find(spec => spec.name === "time_of_day_minutes");

    const daysSpec = CONDITION_FIELDS.price_reminder.find(spec => spec.name === "days");

    const readTime = timeSpec && readField(timeSpec, localTime);

    const readDays = daysSpec && readField(daysSpec, marketConditionEditingValue(state, "days"));

    const days = readDays && "value" in readDays && Array.isArray(readDays.value) ? readDays.value : [];

    const prefix = days.length > 0
        ? days.flatMap(day => typeof day === "number" ? WEEKDAY_LABELS[day] ?? [] : []).join(", ")
        : frequency === "daily" ? "Every day" : "Weekly · choose weekdays";

    const zone = typeof timezone === "string" && timezone.trim() ? timezone.trim() : REMINDER_DEFAULT_ZONE;

    return readTime && "value" in readTime && typeof readTime.value === "number"
        ? `${prefix} at ${clockOf(readTime.value)} (${zone}, local time)`
        : `${prefix} · choose a local time (${zone})`;
}

/** The summary's title ("SEC filing on AAPL, MSFT") and its detail phrases, shown joined by " · ". */
export type AlertFormSummary = { details: Array<string>; title: string };

const TARGET_FIELDS: ReadonlyArray<AlertConditionField> = [
    "symbols",
    "symbol",
    "ciks",
    "cik",
];

/** How many targets the title names before "+N". */
const TARGETS_SHOWN = 3;

/** How many condition details the summary names before "and N more". */
const DETAILS_SHOWN = 3;

function entriesOf(
    spec: ConditionFieldSpec,
    value: FieldText | undefined,
): Array<string> {
    if (value === undefined) return [];

    if (Array.isArray(value)) return value.map(String).filter(Boolean);

    const text = value.trim();

    if (text === "") return [];

    if (spec.kind === "string-list" || spec.kind === "int-list")
        return text
            .split(spec.splitOnCommasOnly ? /[,\n]/ : /[\s,]+/)
            .map(item => item.trim())
            .filter(Boolean);

    return [text];
}

function targetText(entries: ReadonlyArray<string>) {
    const shown = entries.slice(0, TARGETS_SHOWN).join(", ");

    return entries.length > TARGETS_SHOWN
        ? `${shown} +${entries.length - TARGETS_SHOWN}`
        : shown;
}

/** One condition field in words: "form types 8-K, 10-K"; a JSON field only says that it is set. */
function detailText(spec: ConditionFieldSpec, entries: ReadonlyArray<string>) {
    const label = spec.label.toLowerCase();

    if (spec.kind === "json" || spec.kind === "template") return `${label} set`;

    if (spec.name === "financials_stage")
        return entries[0] === "complete" ? "10-Q / 10-K once everything is calculated" : "10-Q / 10-K on its key numbers";

    if (spec.kind === "boolean")
        return entries[0] === "true" ? label : `not ${label}`;

    const words
        = spec.kind === "enum" || spec.kind === "enum-list"
            ? entries.map(enumWords)
            : entries;

    return `${label} ${words.join(", ")}`;
}

/**
 * The alert form's summary in plain words (ui-redesign task 13; pure): what it watches — the type and its companies or
 * instrument — then the other condition fields that hold a value, the trigger mode and where it is delivered. Read from
 * the form STATE (the text the fields write), so it follows the current draft. The visual card separately projects
 * effective frequency and delivery without writing defaults into the form or its request.
 */
export function alertFormSummary(incoming: AlertFormState): AlertFormSummary {
    const state = { ...incoming, condition: conditionWithSubjects(incoming) };

    const condition = state.condition;

    const targets = CONDITION_FIELDS[state.type]
        .filter(spec => TARGET_FIELDS.includes(spec.name))
        .flatMap(spec => entriesOf(spec, condition[spec.name]));

    const typeLabel = ALERT_TYPE_INFO[state.type].label;

    const title
        = targets.length > 0
            ? `${typeLabel} on ${targetText(targets)}`
            : typeLabel;

    const conditionDetails = CONDITION_FIELDS[state.type]
        .filter(spec => !TARGET_FIELDS.includes(spec.name) && marketConditionFieldActive(state, spec.name)
            && !(state.type === "price_reminder" && REMINDER_FIELDS.has(spec.name))
            && !(isRollingPriceMove(state) && spec.name === "baseline"))
        .sort((left, right) => Number(right.name === "window_minutes") - Number(left.name === "window_minutes"))
        .flatMap((baseSpec) => {
            const spec = marketConditionSpec(state, baseSpec);

            const entries = entriesOf(spec, condition[spec.name]);

            return entries.length > 0 ? [detailText(spec, entries)] : [];
        });

    if (
        state.type === "indicator"
        && state.indicatorMode === "template"
        && state.template.key
    )
        conditionDetails.unshift(`template ${state.template.key}`);

    const details
        = conditionDetails.length > DETAILS_SHOWN
            ? [
                    ...conditionDetails.slice(0, DETAILS_SHOWN),
                    `and ${conditionDetails.length - DETAILS_SHOWN} more`,
                ]
            : conditionDetails;

    const trigger = triggerProposalOf(state);

    if (trigger.mode === "once") details.push("fires once");

    if (trigger.rearm === "cross_back") {
        const distance = trigger.rearm_distance_pct;

        details.push(typeof distance === "number" ? `re-arms after crossing back by ${distance}%` : "re-arms after crossing back");
    }

    const webhooks = state.webhookIds
        .split(/[\s,]+/)
        .filter(Boolean).length;

    details.push(
        webhooks === 0
            ? "event feed and live stream only"
            : `delivered to ${webhooks} webhook${webhooks === 1 ? "" : "s"}`,
    );

    if (state.externalUserId.trim())
        details.push(`for end user ${state.externalUserId.trim()}`);

    return { details, title };
}

/** The visual card separates the watched subject from effective frequency and delivery, without editing the draft. */
export function alertFormSummaryCard(incoming: AlertFormState) {
    const { filingScope } = activeAlertSubjects(incoming);

    const state = { ...incoming, condition: conditionWithSubjects(incoming) };

    const targets = CONDITION_FIELDS[state.type]
        .filter(spec => TARGET_FIELDS.includes(spec.name))
        .flatMap(spec =>
            entriesOf(spec, state.condition[spec.name]).map(entry =>
                spec.name.startsWith("cik") ? `CIK ${entry}` : entry,
            ),
        );

    const summary = alertFormSummary(state);

    const single = [
        "earnings_results",
        "event_countdown",
        "fundamental_metric",
        "indicator",
        "price",
        "price_move",
        "price_reminder",
        "script",
        "volume_spike",
    ].includes(state.type);

    const subject = targets.length
        ? targetText(targets)
        : state.type === "macro"
            ? "US macro"
            : single || filingScope === "chosen"
                ? "Choose a company or instrument"
                : state.type === "filing" || state.type === "filing_keyword"
                    ? "All matching filers"
                    : "All matching companies";

    const mode = triggerProposalOf(state).mode || "every_time";

    const frequencyField = CONDITION_FIELDS[state.type].find(
        spec => spec.name === "frequency",
    );

    const rawFrequency = state.condition.frequency;

    const cadence = reminderCadence(state);

    const frequency
        = mode === "once"
            ? cadence && rawFrequency !== "once" ? `Once · ${cadence}` : cadence ?? "Once"
            : typeof mode === "string" && mode !== "every_time"
                ? enumWords(mode)
                : cadence ?? (["indicator", "script"].includes(state.type)
                    ? typeof rawFrequency === "string" && rawFrequency
                        ? enumWords(rawFrequency)
                        : typeof frequencyField?.defaultValue === "string"
                            ? enumWords(frequencyField.defaultValue)
                            : "Choose a frequency"
                    : "Every matching event");

    const count = state.webhookIds.split(/[\s,]+/u).filter(Boolean).length;

    const delivery
        = count === 0
            ? "Event feed and live stream"
            : `${count} webhook${count === 1 ? "" : "s"}`;

    const details = summary.details.filter(
        detail =>
            detail !== "fires once"
            && detail !== "event feed and live stream only"
            && !detail.startsWith("delivered to ")
            && !detail.startsWith("frequency "),
    );

    return {
        delivery,
        details,
        frequency: frequency.replace(/^./u, letter => letter.toUpperCase()),
        subject,
        type: ALERT_TYPE_INFO[state.type].label,
    };
}
