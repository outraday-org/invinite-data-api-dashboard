export const REMINDER_DEFAULT_ZONE = "America/New_York";

export function isValidAlertTimeZone(value: string): boolean {
    try {
        new Intl.DateTimeFormat("en", { timeZone: value });

        return Boolean(value.trim());
    }
    catch {
        return false;
    }
}

/** Display-only projection. A projected value is never written back into a draft. */
export type AlertDefaultMetadata = { readonly default?: unknown; readonly required?: boolean };
export type AlertDefaultContext = Readonly<Record<string, unknown>>;

/** Runtime fallbacks verified against the alert evaluator, only for optional omitted fields. */
export const effectiveAlertDefault = (
    type: string,
    path: string,
    metadata: AlertDefaultMetadata = {},
    context: AlertDefaultContext = {},
): unknown => {
    if (metadata.default !== undefined) return metadata.default;

    if (metadata.required) return undefined;

    if (path === "trigger.mode") return "every_time";

    if (path === "trigger.delete_on_expiry") return false;

    if (path === "trigger.cooldown_seconds") return context.triggerMode === "once" ? undefined : 0;

    if (path === "trigger.rearm" && ["price", "price_move", "volume_spike"].includes(type)) return "auto";

    if (path === "trigger.rearm_distance_pct" && context.rearm === "cross_back") return 0.1;

    if (type === "filing" && path === "condition.stage") return "detected";

    if (["earnings_results", "fundamental_metric"].includes(type) && path === "condition.financials_stage") return "key_numbers";

    if (["beneficial_ownership", "filing"].includes(type) && path === "condition.include_amendments") return true;

    if (type === "volume_spike" && context.volumeMode !== "session" && path === "condition.baseline_mode")
        return "flat_mean";

    if (type === "volume_spike" && context.volumeMode !== "session" && path === "condition.price_direction")
        return "any";

    if (type === "price_reminder" && path === "condition.timezone") return REMINDER_DEFAULT_ZONE;

    if (type === "event_countdown") {
        if (path === "condition.notify_on_date_change") return true;

        if (path === "condition.time_of_day_minutes") return 540;

        if (path === "condition.timezone") return REMINDER_DEFAULT_ZONE;
    }

    if (["news", "news_keyword"].includes(type) && path === "condition.earnings_only") return false;

    if (["indicator", "script"].includes(type) && path === "condition.evaluation") return { kind: "bar_close" };

    return undefined;
};

/** Empty form strings represent omission; explicit false, zero, null and unknown strings remain explicit. */
export const effectiveAlertValue = (
    type: string,
    path: string,
    raw: unknown,
    metadata: AlertDefaultMetadata = {},
    context: AlertDefaultContext = {},
): unknown => (raw === undefined || raw === "" ? effectiveAlertDefault(type, path, metadata, context) : raw);

export type AlertUnsetMeaning
    = | "always_active"
        | "never_expires"
        | "no_additional_minimum"
        | "not_paused"
        | "starts_immediately"
        | "unlimited";
export const alertUnsetMeaning = (path: string): AlertUnsetMeaning | undefined => {
    switch (path) {
        case "condition.min_mentions":
            return "no_additional_minimum";
        case "trigger.activate_at":
            return "starts_immediately";
        case "trigger.active_window":
            return "always_active";
        case "trigger.expires_at":
            return "never_expires";
        case "trigger.max_fires":
            return "unlimited";
        case "trigger.pause_until":
            return "not_paused";
        default:
            return undefined;
    }
};
