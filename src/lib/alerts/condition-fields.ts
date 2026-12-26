import type {
    AlertConditionField,
    AlertTriggerField,
    AlertType,
} from "@/lib/api/types";

import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";
import { isRecord } from "@/lib/guards";

import type { AlertField } from "../../../scripts/alert-fields.mjs";

import fieldHelp from "./alert-field-help.generated.json";

export type FieldKind
    = | "template"
        | "time-of-day"
        | "weekday"
        | "weekday-list"
        | AlertField["kind"];

export type FieldSpec = {
    help: string;
    sharedHelp?: string;
    kind: FieldKind;
    label: string;
    max?: number;
    maxItems?: number;
    min?: number;
    options?: ReadonlyArray<string>;
    placeholder?: string;
    presets?: ReadonlyArray<{ label: string; value: string }>;
    required?: boolean;
    splitOnCommasOnly?: boolean;
    /** Display-only default from the normalized published schema. */
    defaultValue?: unknown;
};

type Presentation = Partial<
    Pick<
        FieldSpec,
        "help" | "kind" | "label" | "placeholder" | "splitOnCommasOnly"
    >
>;

const fieldHelpByPath = new Map(Object.entries(fieldHelp));

export const alertFieldHelpCopy = (path: string): string | undefined => fieldHelpByPath.get(path);

/** Presentation only. Applicability, shape, required fields, options and bounds come from ALERT_TYPE_FIELDS. */
export const FIELD_SPECS: Partial<Record<AlertConditionField, Presentation>> = {
    alert_ids: {
        label: "Script alert ids",
    },
    amount_change: {
        label: "Amount change",
        placeholder: "{\"direction\": \"raise\", \"min_pct\": 5}",
    },
    asset_class: {
        help: "**us_stock** (US stocks and ETFs), **crypto** (a coin by slug or ticker) or **commodity** (XAUUSD / XAGUSD).\n\n**Empty** = a stock first, then a coin.",
        label: "Asset class",
    },
    at: {
        kind: "datetime",
        label: "When",
    },
    baseline: {
        label: "From baseline",
    },
    baseline_mode: {
        label: "Compared against",
    },
    cik: { help: "The company by **CIK** (**1–10 digits**).", label: "CIK" },
    ciks: {
        help: "Companies by **CIK** (with symbols **at most 100** in all).",
        label: "CIKs",
    },
    codes: {
        label: "Transaction codes",
    },
    condition: {
        label: "Structured condition",
        placeholder:
            "{\"lhs\": {\"kind\": \"indicator\", \"indicator_id\": \"rsi\", \"series_key\": \"rsi\"}, \"comparator\": \"crossing_up\", \"rhs\": {\"kind\": \"value\", \"value\": 30}}",
    },
    crossing: {
        label: "Threshold crossing",
    },
    days: {
        kind: "weekday-list",
        label: "Days",
    },
    days_before: {
        label: "Days before",
    },
    direction: { help: "", label: "Direction" },
    dividend_types: {
        label: "Dividend types",
    },
    earnings_only: { label: "Earnings news only" },
    evaluation: {
        help: "When it evaluates: **bar_close** (default) or **pre_close** = offset_minutes before the US session close.",
        label: "Evaluation",
        placeholder: "{\"kind\": \"pre_close\", \"offset_minutes\": 15}",
    },
    event: { help: "", label: "Event" },
    events: {
        label: "Earnings calls",
    },
    filters: {
        help: "**State filters** that gate the structured condition (**at most 4 comparisons**, two levels).",
        label: "Filters",
        placeholder: "{\"op\": \"and\", \"children\": []}",
    },
    financials_stage: {
        label: "When a 10-Q / 10-K fires",
    },
    form_categories: { label: "Filing categories" },
    form_types: {
        label: "Form types",
        splitOnCommasOnly: true,
    },
    frequency: {
        help: "Reminder: **once** at At, **hourly**, **daily** or **weekly**.\n\nScript / indicator: when its alerts deliver (default **once_per_bar_close**).",
        label: "Frequency",
    },
    include_amendments: {
        label: "Include amendments",
    },
    include_derivatives: {
        label: "Include derivative transactions",
    },
    inputs: {
        label: "Script inputs",
        placeholder: "{\"length\": 14}",
    },
    interval: {
        help: "The bar evaluated **at its close**.\n\nScript / indicator: the plan's shortest is **FREE / LITE 1h**, **STANDARD 5m**, **PRO 1m**.",
        label: "Interval",
    },
    is_spac: {
        label: "SPAC",
    },
    items: {
        label: "8-K items",
    },
    keywords: {
        help: "**Whole-word**, **case-insensitive** keywords (**2–50 characters**), one per line or comma.",
        label: "Keywords",
        splitOnCommasOnly: true,
    },
    kinds: { help: "", label: "Kinds" },
    level: { help: "", label: "Price" },
    lookback_bars: {
        label: "Look-back",
    },
    macro_events: {
        label: "Publication events",
    },
    macro_families: {
        label: "Macro families",
    },
    macro_series_ids: {
        label: "Series and tenors",
    },
    macro_threshold: {
        label: "Numeric threshold",
    },
    managers: {
        help: "Pick the selected issuers’ 13F managers by name.",
        label: "Fund managers",
    },
    match: { help: "**Any** or **all** keywords (**default any**).", label: "Match" },
    mention_delta_rule: {
        label: "Mention change",
        placeholder: "{\"direction\": \"up\", \"min_delta\": 3}",
    },
    min_change_pct: {
        label: "Minimum change (%)",
    },
    min_market_value_usd: {
        label: "Minimum market value (USD)",
    },
    min_mentions: {
        label: "At least N mentions",
    },
    min_percent_of_class: {
        label: "Percent of class threshold",
    },
    min_value_usd: {
        label: "Minimum value (USD)",
    },
    minutes_before: {
        help: "Minutes **before the call starts** (event earnings_call only).",
        label: "Minutes before",
    },
    mode: { label: "Mode" },
    multiple: {
        help: "Volume multiple of the **baseline** (**relative / session**).",
        label: "Multiple",
    },
    nodes: {
        help: "**Producer scripts** a script chain reads (**producers first**).",
        label: "Script nodes",
        placeholder: "[]",
    },
    notify_on_date_change: {
        label: "Tell me when the date moves",
    },
    offsets_days: {
        label: "Also remind",
    },
    operator: {
        label: "Operator",
    },
    owners: {
        help: "Pick the selected issuers’ reporting owners by name.",
        label: "Insiders",
    },
    pct: { help: "", label: "Move (%)" },
    price_direction: {
        help: "Only bars that **closed up / down** (default any).",
        label: "Price on that bar",
    },
    reason_codes: {
        label: "Halt reasons",
    },
    relationships: {
        label: "Relationship to the issuer",
        splitOnCommasOnly: true,
    },
    report_kinds: {
        label: "Report phases",
    },
    roles: {
        label: "Insider role",
    },
    rules: {
        label: "Rules",
        placeholder:
            "[{\"metric_id\": \"is_total_revenue\", \"period_type\": \"quarterly\", \"operator\": \"gt\", \"value\": \"1000000000\"}]",
    },
    schedule: {
        label: "SEC schedule",
    },
    scope: { help: "**Where** keywords are searched.", label: "Scope" },
    script_version_id: {
        label: "Script version id",
    },
    series_inputs: {
        help: "A script chain: what feeds each **externalSeries** input, by **input key**.",
        label: "Series inputs",
        placeholder: "{}",
    },
    sides: {
        label: "Trade side",
    },
    sources: { label: "News sources" },
    speaker_roles: { label: "Who said it" },
    stage: {
        label: "Stage",
    },
    stages: {
        label: "IPO stages",
    },
    statuses: { label: "Status" },
    symbol: {
        help: "The **company by ticker**; price types, script and indicator: the **instrument** (a US stock / ETF ticker, a crypto slug or ticker, XAUUSD / XAGUSD).",
        label: "Symbol",
    },
    symbols: {
        help: "Companies by **ticker** (a US ETF **ticker** for the types that take ETFs); with CIKs **at most 100** in all.",
        label: "Symbols",
    },
    template: {
        help: "A **built-in indicator template** and its **inputs** (GET /v1/alert-templates).",
        kind: "template",
        label: "Template",
    },
    threshold: {
        help: "Bar volume threshold, **> 0** (**absolute mode**).",
        label: "Threshold",
    },
    time_of_day_minutes: {
        help: "**Local time** the reminder fires (countdown default **09:00**).",
        kind: "time-of-day",
        label: "Time of day",
    },
    timezone: {
        help: "**IANA time zone** (default **America/New_York**).",
        label: "Time zone",
    },
    weekday: {
        help: "Day of a **weekly reminder**.",
        kind: "weekday",
        label: "Weekday",
    },
    window_minutes: {
        help: "Measure the move against the price **this many minutes ago** instead of the baseline.",
        label: "Rolling window in minutes",
    },
    yield_rule: {
        label: "Yield rule",
        placeholder: "{\"comparator\": \"above\", \"pct\": 4}",
    },
    yoy_rules: {
        label: "Growth rules",
        placeholder: "[{\"metric\": \"eps\", \"comparator\": \"above\", \"pct\": 10}]",
    },
};

const TRIGGER_PRESENTATION: Partial<Record<AlertTriggerField, Presentation>> = {
    cooldown_bars: { label: "Cooldown (bars)" },
    cooldown_seconds: {
        label: "Cooldown (seconds)",
    },
    delete_on_expiry: { help: "**Delete** the alert on its expiration date instead of leaving it marked **expired**. Requires an expiration date." },
    max_fires: { label: "Max fires" },
    pause_until: { help: "**No fires** are delivered until this time." },
    rearm: { help: "Controls when a crossed level **arms again**.", label: "Re-arm" },
    rearm_distance_pct: { help: "How far, in **percent of the level**, price must move back before the alert can arm again.", label: "Re-arm distance (%)" },
};

export const fieldLabel = (name: string) =>
    name.replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase());

/** Usable defaults cover newly added schema fields without another applicability table. */
export function presentField(
    field: AlertField,
    presentation: Presentation = {},
): FieldSpec {
    return {
        help: field.description,
        kind: field.kind,
        label: fieldLabel(field.name),
        max: field.max,
        maxItems: field.maxItems,
        min: field.min,
        options: field.enum,
        required: field.required,
        ...presentation,
    };
}

const TYPE_PRESENTATION: Partial<
    Record<AlertType, Partial<Record<AlertConditionField, Presentation>>>
> = {
    holder_change: { kinds: { label: "Position changes" } },
    news_keyword: {
        earnings_only: { help: "Limit matches to earnings news. With this enabled, keywords are optional." },
    },
    politician_trade: {
        amount_gte: { help: "Fires only when the low end of the filed amount range is at least this many dollars.", label: "Minimum amount (USD)" },
        owners: { help: "Whose trade it is on the report: the member, a spouse, joint or a dependent.", label: "Whose trade" },
        politicians: { help: "Members of Congress by id (P000197) or by name; empty = every member.", label: "Politicians", placeholder: "P000197, nancy-pelosi" },
    },
};

export type ConditionFieldSpec = FieldSpec & { name: AlertConditionField };

// Schema metadata owns eligibility and validation; this roster owns the editor's reading order.
const INLINE_CONDITION_ORDER: Partial<Record<AlertType, ReadonlyArray<AlertConditionField>>> = {
    beneficial_ownership: ["schedule", "min_percent_of_class", "crossing", "include_amendments"],
    dividend: ["kinds", "amount_change", "dividend_types", "yield_rule"],
    earnings_call: ["events", "keywords"],
    earnings_call_keyword: ["keywords", "match", "scope", "speaker_roles", "min_mentions", "mention_delta_rule"],
    earnings_results: ["report_kinds", "financials_stage", "yoy_rules"],
    event_countdown: ["event", "days_before", "offsets_days", "minutes_before", "notify_on_date_change"],
    filing: ["form_categories", "form_types", "stage", "items", "include_amendments"],
    filing_keyword: ["keywords", "match", "scope", "form_types"],
    fundamental_metric: ["rules", "financials_stage"],
    halt: ["statuses", "reason_codes"],
    holder_change: ["kinds", "managers", "min_value_usd", "min_change_pct"],
    indicator: ["template", "condition", "interval", "filters", "evaluation", "frequency"],
    insider_sale_notice: ["relationships", "min_market_value_usd"],
    insider_trade: ["sides", "codes", "roles", "owners", "min_value_usd", "include_derivatives"],
    ipo_stage: ["stages", "is_spac"],
    news: ["kinds", "earnings_only", "sources"],
    news_keyword: ["earnings_only", "keywords", "match", "scope", "sources"],
    politician_trade: ["politicians", "sides", "owners", "amount_gte"],
    price: ["operator", "level"],
    price_move: ["direction", "pct", "baseline", "window_minutes"],
    price_reminder: ["frequency", "at", "days", "time_of_day_minutes", "timezone"],
    script: ["script_version_id", "alert_ids", "inputs", "series_inputs", "nodes", "interval", "evaluation", "frequency"],
    volume_spike: ["mode", "multiple", "threshold", "baseline_mode", "lookback_bars", "price_direction", "interval"],
};

export function orderedConditionSections(type: AlertType, fields: ReadonlyArray<ConditionFieldSpec>) {
    const order = INLINE_CONDITION_ORDER[type] ?? [];

    const byName = new Map(fields.map(field => [field.name, field]));

    return {
        additional: fields.filter(field => !order.includes(field.name)),
        inline: order.flatMap((name) => {
            const field = byName.get(name);

            return field ? [field] : [];
        }),
    };
}

const schemaDefaultFor = (
    type: AlertType,
    group: "condition" | "trigger",
    name: string,
): unknown => {
    const properties
        = ALERT_TYPE_FIELDS[type].requestSchema.properties[group].properties;

    const schema = Object.entries(properties).find(
        ([field]) => field === name,
    )?.[1];

    return isRecord(schema) ? schema.default : undefined;
};

export function conditionFieldsFor(
    type: AlertType,
): ReadonlyArray<ConditionFieldSpec> {
    return ALERT_TYPE_FIELDS[type].condition.map((field) => {
        const sharedHelp = alertFieldHelpCopy(`${type}.${field.name}`)
            ?? (field.name === "sources" ? alertFieldHelpCopy("news.sources") : undefined);

        return {
            ...presentField(field, {
                ...FIELD_SPECS[field.name],
                ...TYPE_PRESENTATION[type]?.[field.name],
                ...(sharedHelp ? { help: sharedHelp } : {}),
            }),
            defaultValue: schemaDefaultFor(type, "condition", field.name),
            name: field.name,
            sharedHelp,
        };
    });
}

export const CONDITION_FIELDS = Object.fromEntries(
    Object.keys(ALERT_TYPE_FIELDS).map(type => [
        type,
        conditionFieldsFor(type as AlertType),
    ]),
) as Record<AlertType, ReadonlyArray<ConditionFieldSpec>>;

/**
 * The SEC Form 8-K item codes, in item order: the `filing` condition's `items` enum (codes of
 * `GET /v1/catalog/form-8k-items`). The filings page's 8-K items filter offers the same codes, so the two never differ.
 */
export const FORM_8K_ITEM_CODES: ReadonlyArray<string>
    = CONDITION_FIELDS.filing.find(field => field.name === "items")?.options ?? [];

export const TYPE_FIELDS: Record<
    string,
    ReadonlyArray<AlertConditionField>
> = Object.fromEntries(
    Object.entries(CONDITION_FIELDS).map(([type, fields]) => [
        type,
        fields.map(field => field.name),
    ]),
);

export const INDICATOR_STRUCTURED_FIELDS: ReadonlyArray<AlertConditionField> = [
    "condition",
    "filters",
];

export type TriggerScalarField = Exclude<AlertTriggerField, "active_window">;
export type TriggerFieldSpec = FieldSpec & { name: TriggerScalarField };

export function triggerFieldsFor(
    type: AlertType,
): ReadonlyArray<TriggerFieldSpec> {
    return ALERT_TYPE_FIELDS[type].trigger
        .filter(field => field.name !== "active_window")
        .map((field) => {
            const sharedHelp = alertFieldHelpCopy(`trigger.${field.name}`);

            return {
                ...presentField(field, {
                    ...TRIGGER_PRESENTATION[field.name],
                    ...(sharedHelp ? { help: sharedHelp } : {}),
                }),
                defaultValue: schemaDefaultFor(type, "trigger", field.name),
                name: field.name,
                sharedHelp,
            };
        });
}

// The active-window editor also gets its choices from the generated trigger schema.
export const ACTIVE_WINDOW_DAYS
    = ALERT_TYPE_FIELDS.filing.requestSchema.properties.trigger.properties
        .active_window.properties.days.items.enum;
export const ACTIVE_WINDOW_UNITS
    = ALERT_TYPE_FIELDS.filing.requestSchema.properties.trigger.properties
        .active_window.properties.unit.enum;
export const WEEKDAY_LABELS = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
] as const;
