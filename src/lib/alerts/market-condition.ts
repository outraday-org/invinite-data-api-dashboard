import type { AlertConditionField } from "@/lib/api/types";

import type { AlertFormState, FieldText } from "./alert-form";
import type { ConditionFieldSpec } from "./condition-fields";

import { CONDITION_FIELDS } from "./condition-fields";

export const ROLLING_PRICE_MOVE = "rolling_window";

const OPENING_GAP = "gap_open";

const PRIOR_CLOSE = "prior_close";

const SAME_TIME_OF_DAY = "rvol_slot";

const MAX_LOOKBACK_SESSIONS = 20;

const MIN_LOOKBACK_BARS = 5;

export const PUBLIC_SESSION_VOLUME_LABEL = "Today's volume against the 20-day average (US stocks)";

const PUBLIC_SESSION_VOLUME_HELP = "Compares today's cumulative volume with the average daily volume of the previous 20 trading sessions.";

const SESSION_BAR_FIELDS = new Set<AlertConditionField>(["baseline_mode", "interval", "lookback_bars", "price_direction"]);

const REMINDER_SCHEDULE_FIELDS = new Set<AlertConditionField>(["at", "days", "time_of_day_minutes", "timezone", "weekday"]);

/** The producer admits the same resolved subjects for both bar modes. */
export function marketVolumeMode(state: AlertFormState): "session" | undefined {
    return state.type === "volume_spike" && state.condition.mode === "session" ? "session" : undefined;
}

export function isRollingPriceMove(state: AlertFormState): boolean {
    return state.type === "price_move" && state.condition.baseline !== OPENING_GAP
        && (state.rollingPriceMove ?? Boolean(state.condition.window_minutes));
}

export function reminderDays(condition: AlertFormState["condition"]): FieldText | undefined {
    return condition.days ?? (condition.frequency === "weekly" && typeof condition.weekday === "string" ? [condition.weekday] : undefined);
}

export function marketConditionFieldActive(state: AlertFormState, field: AlertConditionField): boolean {
    const condition = state.condition;

    if (state.type === "price_move" && field === "window_minutes") return isRollingPriceMove(state);

    if (state.type === "volume_spike") {
        if (field === "multiple") return condition.mode === "relative" || condition.mode === "session";

        if (field === "threshold") return condition.mode === "absolute";

        if (SESSION_BAR_FIELDS.has(field)) return condition.mode === "relative" || condition.mode === "absolute";
    }

    if (state.type === "price_reminder" && REMINDER_SCHEDULE_FIELDS.has(field)) {
        if (field === "weekday") return false;

        if (field === "at") return condition.frequency === "once";

        return condition.frequency === "daily" || condition.frequency === "weekly";
    }

    return true;
}

/** Mirrors the public producer: omitted class has the US stock default; explicit non-US-stock classes do not. */
function offersSessionVolume(assetClass: FieldText | undefined): boolean {
    return assetClass === undefined || assetClass === "" || assetClass === "us_stock";
}

/** Contextual constraints on the same form field used by the renderer and the serializer. */
export function marketConditionSpec(state: AlertFormState, spec: ConditionFieldSpec): ConditionFieldSpec {
    if (!marketConditionFieldActive(state, spec.name)) return spec;

    if (state.type === "volume_spike") {
        if (spec.name === "mode") return {
            ...spec,
            help: "",
            label: "Spike measured as",
            options: spec.options?.filter(option => option !== "session" || offersSessionVolume(state.condition.asset_class)),
        };

        if (spec.name === "multiple" && marketVolumeMode(state) === "session") return {
            ...spec, help: PUBLIC_SESSION_VOLUME_HELP, required: true,
        };

        if (spec.name === "lookback_bars") {
            return state.condition.baseline_mode === SAME_TIME_OF_DAY
                ? { ...spec, help: "Compare against the same time of day in earlier sessions.", label: "Sessions compared", max: MAX_LOOKBACK_SESSIONS, required: true }
                : { ...spec, help: "Number of previous bars in the baseline.", min: MIN_LOOKBACK_BARS, required: true };
        }

        if (spec.name === "interval" || spec.name === "multiple" || spec.name === "threshold") return { ...spec, required: true };
    }

    if (state.type === "price_move" && spec.name === "window_minutes") return { ...spec, required: true };

    if (state.type === "price_reminder") {
        if (spec.name === "at" || spec.name === "time_of_day_minutes") return { ...spec, required: true };

        if (spec.name === "days") return { ...spec, required: state.condition.frequency === "weekly" };
    }

    return spec;
}

export function marketConditionEditingValue(state: AlertFormState, field: AlertConditionField): FieldText | undefined {
    if (state.type === "price_move" && field === "baseline" && isRollingPriceMove(state)) return ROLLING_PRICE_MOVE;

    if (state.type === "price_reminder" && field === "days") return reminderDays(state.condition);

    return state.condition[field];
}

export function changeMarketConditionField(state: AlertFormState, field: AlertConditionField, value: FieldText): Partial<AlertFormState> {
    const condition = { ...state.condition, [field]: value };

    if (state.type === "price_move" && field === "baseline") {
        if (value === ROLLING_PRICE_MOVE) {
            const previous = state.condition.baseline;

            const options = CONDITION_FIELDS.price_move.find(spec => spec.name === "baseline")?.options;

            condition.baseline = typeof previous === "string" && previous !== OPENING_GAP && options?.includes(previous) ? previous : PRIOR_CLOSE;

            if (!isRollingPriceMove(state)) delete condition.window_minutes;

            return { condition, rollingPriceMove: true };
        }

        delete condition.window_minutes;

        return { condition, rollingPriceMove: false };
    }

    if (state.type === "volume_spike") {
        if (field === "baseline_mode" && (state.condition.baseline_mode === SAME_TIME_OF_DAY) !== (value === SAME_TIME_OF_DAY))
            delete condition.lookback_bars;

        if (field === "mode") {
            const next = { ...state, condition };

            for (const candidate of CONDITION_FIELDS.volume_spike) {
                if (!marketConditionFieldActive(state, candidate.name) || !marketConditionFieldActive(next, candidate.name))
                    delete condition[candidate.name];
            }
        }
    }

    if (state.type === "price_reminder") {
        if (field === "at") return { condition, storedReminderInstant: undefined };

        if (field === "days") delete condition.weekday;

        if (field === "frequency") {
            const next = { ...state, condition };

            const days = reminderDays(state.condition);

            for (const candidate of REMINDER_SCHEDULE_FIELDS) {
                if (!marketConditionFieldActive(state, candidate) || !marketConditionFieldActive(next, candidate))
                    delete condition[candidate];
            }

            if (marketConditionFieldActive(state, "days") && marketConditionFieldActive(next, "days") && days !== undefined)
                condition.days = days;
        }
    }

    return { condition };
}
