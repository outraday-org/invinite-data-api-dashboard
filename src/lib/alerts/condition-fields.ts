import type {
    AlertConditionField,
    AlertTriggerField,
    AlertType,
} from "@/lib/api/types";

import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";
import { isRecord } from "@/lib/guards";

import type { AlertField } from "../../../scripts/alert-fields.mjs";
import type { AlertPersonField } from "./alert-person-options";

import { PRIMARY_SUBJECT_FIELDS } from "./subject-selection-state";

export type FieldKind
    = | "template"
        | "time-of-day"
        | "weekday"
        | "weekday-list"
        | AlertField["kind"];

export type FieldSpec = {
    help: string;
    kind: FieldKind;
    label: string;
    max?: number;
    maxItems?: number;
    min?: number;
    options?: ReadonlyArray<string>;
    placeholder?: string;
    required?: boolean;
    splitOnCommasOnly?: boolean;
    /** Display-only default from the normalized published schema. */
    defaultValue?: unknown;
    /**
     * The manifest's known values of an `open+known` field (label by value): offered by name, any other value the
     * schema allows still accepted (`known-value-picker`). Absent = not an open+known field.
     */
    known?: ReadonlyArray<KnownValue>;
};

/** A reference catalog that extends an open+known field's known values (paged in the picker while it is open). */
export type KnownValueCatalog = "forms";

/** The open+known fields whose known values a reference catalog extends (data, not a branch of the resolver). */
export const KNOWN_VALUE_CATALOGS: Partial<Record<string, KnownValueCatalog>> = { form_types: "forms" };

/** One known value of an `open+known` field (the manifest's `source.known`). */
export type KnownValue = { label: string; value: string };

/** The known values of a manifest source (`{ known: [...], free: true }`); null for any other source. */
export function knownValuesOf(source: unknown): null | ReadonlyArray<KnownValue> {
    if (!isRecord(source) || !Array.isArray(source.known)) return null;

    return source.known.flatMap(entry =>
        isRecord(entry) && typeof entry.value === "string"
            ? [{ label: typeof entry.label === "string" ? entry.label : entry.value, value: entry.value }]
            : []);
}

type Presentation = Partial<
    Pick<
        FieldSpec,
        "help" | "kind" | "label" | "placeholder" | "splitOnCommasOnly"
    >
>;

/** Presentation only. Applicability, shape, required fields, options and bounds come from ALERT_TYPE_FIELDS. */
export const FIELD_SPECS: Partial<Record<AlertConditionField, Presentation>> = {
    alert_ids: {
        help: "Only these of the script's alerts (its version's alert ids); empty = all.",
        label: "Script alert ids",
    },
    amount_change: {
        help: "Only a dividend whose amount moved by at least min_pct percent (direction raise / cut / any).",
        label: "Amount change",
        placeholder: "{\"direction\": \"raise\", \"min_pct\": 5}",
    },
    asset_class: {
        help: "us_stock (US stocks and ETFs), crypto (a coin by slug or ticker) or commodity (XAUUSD / XAGUSD). Empty = a stock first, then a coin.",
        label: "Asset class",
    },
    at: {
        help: "The instant of a once reminder.",
        kind: "datetime",
        label: "At",
    },
    baseline: {
        help: "What the move is measured from (ignored with a window); gap_open = the open against the prior close, once per session.",
        label: "Baseline",
    },
    baseline_mode: {
        help: "The volume baseline: mean or median of the previous bars, or rvol_slot = the same time-of-day bar of earlier sessions (default flat_mean).",
        label: "Baseline mode",
    },
    cik: { help: "The company by CIK (1–10 digits).", label: "CIK" },
    ciks: {
        help: "Companies by CIK (with symbols at most 100 in all).",
        label: "CIKs",
    },
    codes: {
        help: "Form 4 transaction codes (P purchase, S sale, A grant, M option exercise, …); the same matching transaction must carry one.",
        label: "Form 4 transaction codes",
    },
    condition: {
        help: "A structured trigger lhs <comparator> rhs at each bar close (instead of a template).",
        label: "Structured condition",
        placeholder:
            "{\"lhs\": {\"kind\": \"indicator\", \"indicator_id\": \"rsi\", \"series_key\": \"rsi\"}, \"comparator\": \"crossing_up\", \"rhs\": {\"kind\": \"value\", \"value\": 30}}",
    },
    crossing: {
        help: "Up or down across the percent threshold, compared with a known matched prior reporting person.",
        label: "Crossing",
    },
    days: {
        help: "Several weekdays of a daily / weekly reminder.",
        kind: "weekday-list",
        label: "Days",
    },
    days_before: {
        help: "Days before the event (0 = on the day).",
        label: "Days before",
    },
    direction: { help: "Which move fires.", label: "Direction" },
    dividend_types: {
        help: "Only these dividend types.",
        label: "Dividend types",
    },
    earnings_only: { help: "Only earnings news.", label: "Earnings news only" },
    evaluation: {
        help: "When it evaluates: bar_close (default) or pre_close = offset_minutes before the US session close.",
        label: "Evaluation",
        placeholder: "{\"kind\": \"pre_close\", \"offset_minutes\": 15}",
    },
    event: { help: "The event counted down to.", label: "Event" },
    events: {
        help: "Call lifecycle events (transcript_provisional / transcript_corrected / documents_updated need PRO; guidance_flash / keyword_hit PRO).",
        label: "Events",
    },
    filters: {
        help: "State filters that gate the structured condition (at most 4 comparisons, two levels).",
        label: "Filters",
        placeholder: "{\"op\": \"and\", \"children\": []}",
    },
    form_categories: { help: "Form categories.", label: "Form categories" },
    form_types: {
        help: "Choose SEC form types, or add a code. Spaces within a form name are preserved.",
        label: "Form types",
        splitOnCommasOnly: true,
    },
    frequency: {
        help: "Reminder: once at At, hourly, daily or weekly. Script / indicator: when its alerts deliver (default once_per_bar_close).",
        label: "Frequency",
    },
    include_amendments: {
        help: "Also amendments (/A).",
        label: "Include amendments",
    },
    include_derivatives: {
        help: "Include derivative transactions (default no).",
        label: "Include derivatives",
    },
    inputs: {
        help: "Values for the script's declared inputs (absent = the defaults).",
        label: "Script inputs",
        placeholder: "{\"length\": 14}",
    },
    interval: {
        help: "The bar evaluated at its close. Script / indicator: the plan's shortest is FREE / LITE 1h, STANDARD 5m, PRO 1m.",
        label: "Interval",
    },
    is_spac: {
        help: "Leave unset for either; a yes/no filter requires a known SPAC classification.",
        label: "SPAC",
    },
    items: {
        help: "8-K items the filing states (2.02 results, 5.02 officer changes, …). Implies the 8-K family; a filing whose items are not known yet never matches.",
        label: "8-K items",
    },
    keywords: {
        help: "Whole-word, case-insensitive keywords (2–50 characters), one per line or comma.",
        label: "Keywords",
        splitOnCommasOnly: true,
    },
    kinds: {
        help: "News: the news kinds. Dividend: declared / ex_date / payment.",
        label: "Kinds",
    },
    level: { help: "The price level (> 0).", label: "Level" },
    lookback_bars: {
        help: "Bars in the baseline, 5–200 (rvol_slot: sessions, 2–20).",
        label: "Lookback bars",
    },
    macro_events: {
        help: "Choose releases, revisions, or both.",
        label: "Publication events",
    },
    macro_families: {
        help: "An empty selection includes all four families.",
        label: "Macro families",
    },
    macro_series_ids: {
        help: "An empty selection includes every series in the selected families.",
        label: "Series and tenors",
    },
    macro_threshold: {
        help: "Match a published value or change.",
        label: "Numeric threshold",
    },
    managers: {
        help: "Only these 13F managers of the selected companies, picked by name (at most 100).",
        label: "Fund managers",
    },
    match: { help: "Any or all keywords (default any).", label: "Match" },
    mention_delta_rule: {
        help: "Mentions moved against the previous call (direction up / down / either, min_delta).",
        label: "Mention change",
        placeholder: "{\"direction\": \"up\", \"min_delta\": 3}",
    },
    min_change_pct: {
        help: "Absolute share change against a positive known prior holding; a complete sold-out has zero current shares.",
        label: "Minimum share change (%)",
    },
    min_market_value_usd: {
        help: "Form 144 proposed-sale value only; unknown totals cannot meet the minimum.",
        label: "Minimum proposed value (USD)",
    },
    min_mentions: {
        help: "Fire at this many mentions.",
        label: "Minimum mentions",
    },
    min_percent_of_class: {
        help: "An inclusive minimum, or the threshold crossed when Crossing is set.",
        label: "Percent of class threshold",
    },
    min_value_usd: {
        help: "Insiders: absolute shares × price; holder changes: current value, or prior value for a sold-out position. Unknown values cannot meet the minimum.",
        label: "Minimum value (USD)",
    },
    minutes_before: {
        help: "Minutes before the call starts (event earnings_call only).",
        label: "Minutes before",
    },
    mode: {
        help: "relative = a closed bar's volume ≥ multiple × its baseline; absolute = ≥ threshold; session = today's volume ≥ multiple × the 20-session average.",
        label: "Mode",
    },
    multiple: {
        help: "Volume multiple of the baseline (relative / session).",
        label: "Multiple",
    },
    nodes: {
        help: "Producer scripts a script chain reads (producers first).",
        label: "Script nodes",
        placeholder: "[]",
    },
    notify_on_date_change: {
        help: "Tell when the event date moves (default yes).",
        label: "Notify on date change",
    },
    offsets_days: {
        help: "A ladder of days before (comma list, 0–90).",
        label: "Offsets (days)",
    },
    operator: {
        help: "crosses_* fire when the price crosses the level; above / below also fire at once when it is already on that side.",
        label: "Operator",
    },
    owners: {
        help: "Only these reporting persons of the selected companies, picked by name (at most 100).",
        label: "Insiders",
    },
    pct: { help: "The move in percent of the baseline.", label: "Move (%)" },
    price_direction: {
        help: "Only bars that closed up / down (default any).",
        label: "Price direction",
    },
    reason_codes: {
        help: "Only these halt reason codes.",
        label: "Reason codes",
    },
    relationships: {
        help: "Match proposed sellers' relationships, such as Officer or Director.",
        label: "Seller relationships",
    },
    report_kinds: {
        help: "Results reports to fire on.",
        label: "Report kinds",
    },
    roles: {
        help: "The same matching transaction must name one of these roles.",
        label: "Insider roles",
    },
    rules: {
        help: "AND-combined metric thresholds (1–5; metric ids of GET /v1/catalog/metrics, value a decimal string).",
        label: "Rules",
        placeholder:
            "[{\"metric_id\": \"is_total_revenue\", \"period_type\": \"quarterly\", \"operator\": \"gt\", \"value\": \"1000000000\"}]",
    },
    schedule: {
        help: "13D or 13G; leave unset to include both.",
        label: "Ownership schedule",
    },
    scope: { help: "Where keywords are searched.", label: "Scope" },
    script_version_id: {
        help: "The script version evaluated (scv_…, status ok, of a script of this account).",
        label: "Script version id",
    },
    series_inputs: {
        help: "A script chain: what feeds each externalSeries input, by input key.",
        label: "Series inputs",
        placeholder: "{}",
    },
    sides: {
        help: "Acquired means buy; disposed means sell, using the filing's own code.",
        label: "Transaction sides",
    },
    sources: { help: "News sources.", label: "Sources" },
    speaker_roles: { help: "Only these speakers.", label: "Speaker roles" },
    stage: {
        help: "detected = the moment the SEC publishes it (every filer); processed = after Invinite's processing.",
        label: "Stage",
    },
    stages: {
        help: "Choose the IPO registration stages to follow.",
        label: "IPO stages",
    },
    statuses: { help: "Halt or resumption (empty = both).", label: "Statuses" },
    symbol: {
        help: "The company by ticker; price types, script and indicator: the instrument (a US stock / ETF ticker, a crypto slug or ticker, XAUUSD / XAGUSD).",
        label: "Symbol",
    },
    symbols: {
        help: "Companies by ticker (a US ETF ticker for the types that take ETFs); with CIKs at most 100 in all.",
        label: "Symbols",
    },
    template: {
        help: "A built-in indicator template and its inputs (GET /v1/alert-templates).",
        kind: "template",
        label: "Template",
    },
    threshold: {
        help: "Bar volume threshold, > 0 (absolute mode).",
        label: "Threshold",
    },
    time_of_day_minutes: {
        help: "Local time the reminder fires (countdown default 09:00).",
        kind: "time-of-day",
        label: "Time of day",
    },
    timezone: {
        help: "IANA time zone (default America/New_York).",
        label: "Time zone",
    },
    weekday: {
        help: "Day of a weekly reminder.",
        kind: "weekday",
        label: "Weekday",
    },
    window_minutes: {
        help: "Measure the move against the price this many minutes ago instead of the baseline.",
        label: "Window (minutes)",
    },
    yield_rule: {
        help: "Only when the yield (percent) is above / below.",
        label: "Yield rule",
        placeholder: "{\"comparator\": \"above\", \"pct\": 4}",
    },
    yoy_rules: {
        help: "Year-over-year growth gates (signed percent; at most 2).",
        label: "YoY rules",
        placeholder: "[{\"metric\": \"eps\", \"comparator\": \"above\", \"pct\": 10}]",
    },
};

const TRIGGER_PRESENTATION: Partial<Record<AlertTriggerField, Presentation>> = {
    cooldown_bars: { label: "Cooldown (bars)" },
    cooldown_seconds: { label: "Cooldown (seconds)" },
    max_fires: { label: "Max fires" },
    mode: { label: "Mode" },
    rearm: { label: "Re-arm" },
    rearm_distance_pct: { label: "Re-arm distance (%)" },
};

export const fieldLabel = (name: string) =>
    name.replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase());

/** Usable defaults cover newly added schema fields without another applicability table. */
export function presentField(
    field: AlertField & { source?: unknown; vocabulary?: string },
    presentation: Presentation = {},
): FieldSpec {
    const known = field.vocabulary === "open+known" ? knownValuesOf(field.source) : null;

    return {
        ...(known ? { known, splitOnCommasOnly: true } : {}),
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
    beneficial_ownership: {
        include_amendments: {
            help: "Include Schedule 13D / 13G amendments (default yes).",
        },
    },
    holder_change: {
        kinds: {
            help: "Choose new, increased, decreased or sold-out positions.",
            label: "Position changes",
        },
        min_value_usd: {
            help: "Current position value, or prior value for a sold-out position. An unknown value cannot meet the minimum.",
        },
    },
    insider_trade: {
        min_value_usd: {
            help: "Absolute shares × price on the same matching transaction. An unknown price cannot meet the minimum.",
        },
    },
};

export type ConditionFieldSpec = FieldSpec & { name: AlertConditionField };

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
    return ALERT_TYPE_FIELDS[type].condition.map(field => ({
        ...presentField(field, {
            ...FIELD_SPECS[field.name],
            ...TYPE_PRESENTATION[type]?.[field.name],
        }),
        defaultValue: schemaDefaultFor(type, "condition", field.name),
        name: field.name,
    }));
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
        .map(field => ({
            ...presentField(field, TRIGGER_PRESENTATION[field.name]),
            defaultValue: schemaDefaultFor(type, "trigger", field.name),
            name: field.name,
        }));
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

// ── The control each field is drawn with ────────────────────────────────────────────────────────────────────────────
// ONE resolver, read by the form itself (`alert-form-view.tsx` picks each condition field's editor through
// `resolveAlertFieldControl` and `FieldInput` through `fieldInputControl`; `alert-structured-value.tsx` picks each
// nested node's control through `structuredControlOf`). The parity census (`alert-surface-parity.test.ts`) grades
// these ids against the pinned manifest's `controlKinds`, so what it grades is what is drawn.

/**
 * The condition fields whose schema enum is a Data API reference catalog: halt `reason_codes`, dividend
 * `dividend_types`, filing `items` (8-K items) and insider_trade `codes` (Form 4 transaction codes). Each picker loads
 * only its own catalog, and only while it is mounted (`CatalogConditionPicker`).
 */
export const CATALOG_CONDITION_FIELDS = ["codes", "dividend_types", "items", "reason_codes"] as const;

export type CatalogConditionField = (typeof CATALOG_CONDITION_FIELDS)[number];

export const isCatalogConditionField = (name: string): name is CatalogConditionField =>
    (CATALOG_CONDITION_FIELDS as ReadonlyArray<string>).includes(name);

/**
 * The identifier fields a person picks by NAME among the selected issuers' filers (`AlertPersonPicker`, invinite
 * alert-surface-parity Task 4): an insider alert's reporting owners and a holder change's 13F managers.
 */
const PERSON_PICKER_FIELDS: Partial<Record<AlertType, AlertPersonField>> = {
    holder_change: "managers",
    insider_trade: "owners",
};

/** The person picker's field of `type`'s condition field `name`, else null. */
export const personPickerFieldOf = (type: AlertType, name: string): AlertPersonField | null => {
    const field = PERSON_PICKER_FIELDS[type];

    return field === name ? field : null;
};

/** `FieldInput`'s editor of one scalar / list / structured field (pure; `FieldInput` switches on it). */
export type FieldInputControl
    = | "checkbox-group"
        | "choice-select"
        | "datetime-input"
        | "known-value-picker"
        | "multi-select"
        | "number-input"
        | "structured"
        | "text-input"
        | "time-input"
        | "timezone-picker"
        | "token-input"
        | "weekday-checkboxes"
        | "weekday-select"
        | "yes-no-select";

export function fieldInputControl(
    spec: Pick<FieldSpec, "kind" | "known" | "options">,
    fieldKey: string,
): FieldInputControl {
    switch (spec.kind) {
        case "boolean":
            return "yes-no-select";

        case "datetime":
            return "datetime-input";

        case "enum":
            return "choice-select";

        case "enum-list":
            return (spec.options?.length ?? 0) > 8 ? "multi-select" : "checkbox-group";

        case "json":
            return "structured";

        case "string-list":
            return spec.known ? "known-value-picker" : "token-input";

        case "time-of-day":
            return "time-input";

        case "weekday":
            return "weekday-select";

        case "weekday-list":
            return "weekday-checkboxes";

        default:
            if (fieldKey.endsWith(".timezone")) return "timezone-picker";

            return spec.kind === "integer" || spec.kind === "number" || spec.kind === "int-list"
                ? "number-input"
                : "text-input";
    }
}

/**
 * A published schema node with its `allOf` resolved (G22, invinite alert-surface-parity Task 11): the generator wraps a
 * described object in a single-element `allOf` (the indicator `condition`, its operands, `filters`, `evaluation`), which
 * has no `type` or `properties` of its own. The members are merged — properties and `required` unioned, a member's
 * scalars first — and the wrapper keeps its own `description` / `default`. A node without `allOf` is returned as is.
 */
export function schemaNodeOf(schema: unknown): Record<string, unknown> {
    if (!isRecord(schema)) return {};

    const { allOf, ...wrapper } = schema;

    const members = Array.isArray(allOf) ? allOf.filter(isRecord).map(schemaNodeOf) : [];

    if (members.length === 0) return wrapper;

    const merged: Record<string, unknown> = {};

    const properties: Record<string, unknown> = {};

    const required = new Set<unknown>();

    for (const member of members) {
        Object.assign(merged, member);

        if (isRecord(member.properties)) Object.assign(properties, member.properties);

        if (Array.isArray(member.required)) for (const key of member.required) required.add(key);
    }

    return {
        ...merged,
        ...(Object.keys(properties).length > 0 ? { properties } : {}),
        ...(required.size > 0 ? { required: [...required] } : {}),
        ...wrapper,
    };
}

/** A published schema node's `oneOf ?? anyOf` variants (`AlertStructuredValue` picks one by its value). */
export const schemaVariantsOf = (
    schema: Record<string, unknown>,
): Array<Record<string, unknown>> => {
    const node = schemaNodeOf(schema);

    const variants = node.oneOf ?? node.anyOf;

    return Array.isArray(variants) ? variants.filter(isRecord).map(schemaNodeOf) : [];
};

/** `AlertStructuredValue`'s control of one nested node (pure; the component switches on it). */
export type StructuredControl
    = | "indicator-params"
        | "indicator-picker"
        | "indicator-series-picker"
        | "metric-picker"
        | "script-version-picker"
        | "structured-decimal"
        | "structured-list"
        | "structured-multi-select"
        | "structured-null"
        | "structured-number"
        | "structured-object"
        | "structured-select"
        | "structured-text"
        | "structured-yes-no"
        | "timezone-picker";

/** The published pattern of a decimal string (`fundamental_metric.rules[].value`): drawn as a number, sent as text. */
export const DECIMAL_STRING_PATTERN = "^-?\\d+(\\.\\d+)?$";

/**
 * The members each `kind` of a kind-discriminated object uses, keyed by the schema's `title` (presentation, like
 * `FIELD_SPECS`; the schema's descriptions say which member is whose). `AlertStructuredValue` shows the chosen kind's
 * members only and drops the others on a kind change; a kind or a title this table lacks shows every member.
 */
export const KIND_MEMBERS: Readonly<Record<string, Readonly<Record<string, ReadonlyArray<string>>>>> = {
    IndicatorFilterChildInput: {
        condition: ["kind", "condition"],
        group: ["kind", "op", "children"],
    },
    IndicatorOperandInput: {
        indicator: ["kind", "indicator_id", "series_key", "params", "label"],
        price: ["kind", "source"],
        value: ["kind", "value"],
        volume: ["kind"],
    },
    ScriptSeriesInputInput: {
        builtin_indicator: ["kind", "indicator_id", "series_key", "params"],
        ohlc: ["kind", "field"],
        script_output: ["kind", "node_key", "slot_id"],
    },
};

/** The members of `node` (a kind-discriminated object) its current `kind` uses (only `kind` until one is chosen); null = every member. */
export function kindMembersOf(node: Record<string, unknown>, value: unknown): null | ReadonlyArray<string> {
    const table = typeof node.title === "string" ? KIND_MEMBERS[node.title] : undefined;

    if (!table) return null;

    const kind = isRecord(value) && typeof value.kind === "string" ? value.kind : undefined;

    if (kind === undefined) return ["kind"];

    return table[kind] ?? null;
}

/** A kind an operand at `path` may not take: a left operand is never a constant (`value` is "right operand only"). */
export const omittedKindsAt = (node: Record<string, unknown>, path: string): ReadonlyArray<string> =>
    node.title === "IndicatorOperandInput" && /(?:^|[.-])lhs$/u.test(path) ? ["value"] : [];

/**
 * `node` = the chosen variant (else the node itself), `hasVariants` = the raw node has non-null variants, `value` = the
 * current value, `name` = the control's id (a leaf named `…metric_id` / `…timezone` gets its picker).
 */
export function structuredControlOf(
    node: Record<string, unknown>,
    hasVariants: boolean,
    value: unknown,
    name: string,
): StructuredControl {
    if (Array.isArray(node.enum)) return "structured-select";

    // An operand's / series input's indicator, its series and its parameters come from `GET /v1/catalog/indicators`;
    // a chain node's script version from the account's scripts (G8 / G9).
    if (/(?:^|[.-])indicator_id$/u.test(name)) return "indicator-picker";

    if (/(?:^|[.-])series_key$/u.test(name)) return "indicator-series-picker";

    if (/(?:^|[.-])params$/u.test(name)) return "indicator-params";

    if (/(?:^|[.-])script_version_id$/u.test(name)) return "script-version-picker";

    if (node.type === "string" && node.pattern === DECIMAL_STRING_PATTERN) return "structured-decimal";

    const type
        = typeof node.type === "string"
            ? node.type
            : Array.isArray(value)
                ? "array"
                : value === null
                    ? "null"
                    : typeof value === "object"
                        || node.properties
                        || node.additionalProperties
                        || hasVariants
                        ? "object"
                        : typeof value;

    if (type === "object") return "structured-object";

    if (type === "array") {
        const enumItems
            = isRecord(node.items) && Array.isArray(node.items.enum)
                ? node.items.enum
                : null;

        return enumItems?.every(
            (entry: unknown) =>
                entry === null || ["boolean", "number", "string"].includes(typeof entry),
        )
            ? "structured-multi-select"
            : "structured-list";
    }

    if (type === "boolean") return "structured-yes-no";

    if (type === "null") return "structured-null";

    if (/(?:^|[.-])metric_id$/u.test(name)) return "metric-picker";

    if (/(?:^|[.-])timezone$/u.test(name)) return "timezone-picker";

    return type === "number" || type === "integer" ? "structured-number" : "structured-text";
}

/**
 * What `MacroConditionFields` draws for the four macro fields and the threshold's members (its own editor: checkboxes
 * for events and families, a labelled series menu, and a threshold of three menus and a decimal value).
 */
const MACRO_CONDITION_CONTROLS = {
    "macro_events": "macro-events",
    "macro_families": "macro-families",
    "macro_series_ids": "macro-series",
    "macro_threshold": "macro-threshold",
    "macro_threshold.field": "macro-threshold-select",
    "macro_threshold.operator": "macro-threshold-select",
    "macro_threshold.series_id": "macro-threshold-select",
    "macro_threshold.value": "macro-threshold-value",
} as const;

export type MacroConditionControl = (typeof MACRO_CONDITION_CONTROLS)[keyof typeof MACRO_CONDITION_CONTROLS];

export const isMacroConditionControl = (control: AlertFieldControl): control is MacroConditionControl =>
    (Object.values(MACRO_CONDITION_CONTROLS) as ReadonlyArray<string>).includes(control);

/** `TemplatePicker`'s members: the template by title, and one field per declared input. No version is offered. */
const TEMPLATE_CONTROLS = {
    "template": "template-picker",
    "template.inputs": "template-inputs",
    "template.key": "template-select",
} as const;

/** The dashboard's editor of one condition field, top level or a nested leaf; `not-drawn` = the form draws nothing. */
export type AlertFieldControl
    = | "catalog-picker"
        | "not-drawn"
        | "person-picker"
        | "script-alert-ids"
        | "script-inputs"
        | "script-version-picker"
        | "subject-picker"
        | (typeof TEMPLATE_CONTROLS)[keyof typeof TEMPLATE_CONTROLS]
        | Exclude<FieldInputControl, "structured">
        | MacroConditionControl
        | StructuredControl;

const STRUCTURED_CONTAINERS: ReadonlySet<AlertFieldControl> = new Set([
    "structured-list",
    "structured-object",
]);

/** One schema step of a manifest path: a property, or `[]` = the list's items (variants searched for the key). */
function schemaChild(node: Record<string, unknown>, step: string): Record<string, unknown> | undefined {
    if (step === "[]") return isRecord(node.items) ? schemaNodeOf(node.items) : undefined;

    const holders = [schemaNodeOf(node), ...schemaVariantsOf(node)];

    for (const holder of holders) {
        const child = isRecord(holder.properties) ? holder.properties[step] : undefined;

        if (isRecord(child)) return schemaNodeOf(child);
    }

    return undefined;
}

/**
 * The editor the form draws for `condition.<path>` of `type`: a top-level field (`owners`) or a manifest leaf
 * (`rules[].metric_id`, `amount_change.direction`). Assumes the form's picker data is loaded (templates, scripts),
 * as on the live page. The form picks each condition field's editor through this function.
 */
export function resolveAlertFieldControl(type: AlertType, path: string): AlertFieldControl {
    const steps = path.split(".").flatMap(step => step.endsWith("[]") ? [step.slice(0, -2), "[]"] : [step]);

    const top = steps[0] ?? "";

    const spec = CONDITION_FIELDS[type].find(field => field.name === top);

    if (!spec) return "not-drawn";

    if (PRIMARY_SUBJECT_FIELDS.has(spec.name)) return steps.length === 1 ? "subject-picker" : "not-drawn";

    if (type === "macro") return (MACRO_CONDITION_CONTROLS as Partial<Record<string, MacroConditionControl>>)[path] ?? "not-drawn";

    if (spec.kind === "template") return (TEMPLATE_CONTROLS as Partial<Record<string, AlertFieldControl>>)[path] ?? "not-drawn";

    if (steps.length === 1) {
        if (isCatalogConditionField(spec.name)) return "catalog-picker";

        if (personPickerFieldOf(type, spec.name)) return "person-picker";

        if (type === "script" && spec.name === "script_version_id") return "script-version-picker";

        if (type === "script" && spec.name === "inputs") return "script-inputs";

        if (type === "script" && spec.name === "alert_ids") return "script-alert-ids";
    }

    const control = fieldInputControl(spec, `condition.${spec.name}`);

    if (control !== "structured") return steps.length === 1 ? control : "not-drawn";

    // `AlertStructuredValue` from the field's published schema down to the leaf, as each level draws its child.
    let node: unknown = schemaNodeOf(schemaMember(ALERT_TYPE_FIELDS[type].requestSchema, "properties", "condition", "properties", top));

    let drawn: AlertFieldControl = "not-drawn";

    let name = `condition.${top}`;

    for (const [index, step] of steps.entries()) {
        if (index > 0) {
            if (!STRUCTURED_CONTAINERS.has(drawn) || !isRecord(node)) return "not-drawn";

            node = schemaChild(node, step);

            name = `${name}.${step === "[]" ? "0" : step}`;
        }

        if (!isRecord(node)) return "not-drawn";

        const variants = schemaVariantsOf(node).filter(candidate => candidate.type !== "null");

        drawn = structuredControlOf(node, variants.length > 0, undefined, name);
    }

    return drawn;
}

/** Published schema objects remain local generated data; no separate roster of nested settings. */
export function schemaMember(schema: unknown, ...path: ReadonlyArray<string>): unknown {
    let member = schema;

    for (const key of path) member = isRecord(member) ? member[key] : undefined;

    return member;
}
