import type {
    AlertConditionField,
    AlertTriggerField,
    AlertType,
} from "@/lib/api/types";

import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";
import { isRecord } from "@/lib/guards";

import type { AlertField } from "../../../scripts/alert-fields.mjs";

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

/** Presentation only. Applicability, shape, required fields, options and bounds come from ALERT_TYPE_FIELDS. */
export const FIELD_SPECS: Partial<Record<AlertConditionField, Presentation>> = {
    alert_ids: {
        help: "Only these of the **script's alerts** (its version's alert ids); **empty = all**.",
        label: "Script alert ids",
    },
    amount_change: {
        help: "Only a dividend whose amount moved by **at least min_pct percent** (direction **raise / cut / any**).",
        label: "Amount change",
        placeholder: "{\"direction\": \"raise\", \"min_pct\": 5}",
    },
    asset_class: {
        help: "**us_stock** (US stocks and ETFs), **crypto** (a coin by slug or ticker) or **commodity** (XAUUSD / XAGUSD).\n\n**Empty** = a stock first, then a coin.",
        label: "Asset class",
    },
    at: {
        help: "The date and time of the **once reminder**, in this device’s time zone.",
        kind: "datetime",
        label: "When",
    },
    baseline: {
        help: "The opening gap compares the open with the prior close, once per session. A rolling window compares with an earlier price.",
        label: "From baseline",
    },
    baseline_mode: {
        help: "The volume baseline: **mean or median** of the previous bars, or **rvol_slot** = the same time-of-day bar of earlier sessions (default **flat_mean**).",
        label: "Compared against",
    },
    cik: { help: "The company by **CIK** (**1–10 digits**).", label: "CIK" },
    ciks: {
        help: "Companies by **CIK** (with symbols **at most 100** in all).",
        label: "CIKs",
    },
    codes: {
        help: "Form 4 transaction codes (**P purchase**, **S sale**, **A grant**, **M option exercise**, …); the same matching transaction must carry one.",
        label: "Transaction codes",
    },
    condition: {
        help: "A structured trigger lhs <comparator> rhs at **each bar close** (instead of a template).",
        label: "Structured condition",
        placeholder:
            "{\"lhs\": {\"kind\": \"indicator\", \"indicator_id\": \"rsi\", \"series_key\": \"rsi\"}, \"comparator\": \"crossing_up\", \"rhs\": {\"kind\": \"value\", \"value\": 30}}",
    },
    crossing: {
        help: "Up or down across the **percent threshold**, compared with a **known matched prior reporting person**.",
        label: "Threshold crossing",
    },
    days: {
        help: "Choose the local days for this reminder. Daily with no selection means every day.",
        kind: "weekday-list",
        label: "Days",
    },
    days_before: {
        help: "Days before the event (**0 = on the day**).",
        label: "Days before",
    },
    direction: { help: "Which **move** fires.", label: "Direction" },
    dividend_types: {
        help: "Only these **dividend types**.",
        label: "Dividend types",
    },
    earnings_only: { help: "Only **earnings news**.", label: "Earnings news only" },
    evaluation: {
        help: "When it evaluates: **bar_close** (default) or **pre_close** = offset_minutes before the US session close.",
        label: "Evaluation",
        placeholder: "{\"kind\": \"pre_close\", \"offset_minutes\": 15}",
    },
    event: { help: "The **event** counted down to.", label: "Event" },
    events: {
        help: "**Call lifecycle events** (transcript_provisional / transcript_corrected / documents_updated need **PRO**; guidance_flash / keyword_hit **PRO**).",
        label: "Earnings calls",
    },
    filters: {
        help: "**State filters** that gate the structured condition (**at most 4 comparisons**, two levels).",
        label: "Filters",
        placeholder: "{\"op\": \"and\", \"children\": []}",
    },
    form_categories: { help: "**Filing categories**.", label: "Filing categories" },
    form_types: {
        help: "Choose **SEC form types**, or add a code.\n\n**Spaces within a form name** are preserved.",
        label: "Form types",
        splitOnCommasOnly: true,
    },
    frequency: {
        help: "Reminder: **once** at At, **hourly**, **daily** or **weekly**.\n\nScript / indicator: when its alerts deliver (default **once_per_bar_close**).",
        label: "Frequency",
    },
    include_amendments: {
        help: "Also **amendments** (/A).",
        label: "Include amendments",
    },
    include_derivatives: {
        help: "Include **derivative transactions** (**default no**).",
        label: "Include derivative transactions",
    },
    inputs: {
        help: "Values for the script's **declared inputs** (absent = the **defaults**).",
        label: "Script inputs",
        placeholder: "{\"length\": 14}",
    },
    interval: {
        help: "The bar evaluated **at its close**.\n\nScript / indicator: the plan's shortest is **FREE / LITE 1h**, **STANDARD 5m**, **PRO 1m**.",
        label: "Interval",
    },
    is_spac: {
        help: "Leave unset for either; a yes/no filter requires a **known SPAC classification**.",
        label: "SPAC",
    },
    items: {
        help: "**8-K items** the filing states (2.02 results, 5.02 officer changes, …).\n\nImplies the 8-K family; a filing whose items are **not known yet** never matches.",
        label: "8-K items",
    },
    keywords: {
        help: "**Whole-word**, **case-insensitive** keywords (**2–50 characters**), one per line or comma.",
        label: "Keywords",
        splitOnCommasOnly: true,
    },
    kinds: {
        help: "**News**: the news kinds. **Dividend**: declared / ex_date / payment.",
        label: "Kinds",
    },
    level: { help: "The **price level** (**> 0**).", label: "Price" },
    lookback_bars: {
        help: "Bars in the baseline, **5–200** (rvol_slot: sessions, **2–20**).",
        label: "Look-back",
    },
    macro_events: {
        help: "Choose **releases**, **revisions**, or both.",
        label: "Publication events",
    },
    macro_families: {
        help: "An empty selection includes **all four families**.",
        label: "Macro families",
    },
    macro_series_ids: {
        help: "An empty selection includes **every series** in the selected families.",
        label: "Series and tenors",
    },
    macro_threshold: {
        help: "Match a **published value or change**.",
        label: "Numeric threshold",
    },
    managers: {
        help: "Pick the selected issuers’ 13F managers by name.",
        label: "Fund managers",
    },
    match: { help: "**Any** or **all** keywords (**default any**).", label: "Match" },
    mention_delta_rule: {
        help: "Requires a comparable **previous call**. Choose the direction and the minimum change in mentions. No previous call means no match.",
        label: "Mention change",
        placeholder: "{\"direction\": \"up\", \"min_delta\": 3}",
    },
    min_change_pct: {
        help: "Absolute share change against a positive **known prior holding**; a complete sold-out has **zero current shares**.",
        label: "Minimum change (%)",
    },
    min_market_value_usd: {
        help: "**Form 144 proposed-sale value** only; **unknown totals** cannot meet the minimum.",
        label: "Minimum market value (USD)",
    },
    min_mentions: {
        help: "Fire at **this many mentions**.",
        label: "At least N mentions",
    },
    min_percent_of_class: {
        help: "An **inclusive minimum**, or the threshold crossed when **Crossing** is set.",
        label: "Percent of class threshold",
    },
    min_value_usd: {
        help: "Insiders: **absolute shares × price**; holder changes: **current value**, or **prior value** for a sold-out position.\n\nUnknown values cannot meet the minimum.",
        label: "Minimum value (USD)",
    },
    minutes_before: {
        help: "Minutes **before the call starts** (event earnings_call only).",
        label: "Minutes before",
    },
    mode: {
        help: "**relative** = a closed bar's volume ≥ multiple × its baseline; **absolute** = ≥ threshold; **session** = today's volume ≥ multiple × the 20-**session** average.",
        label: "Mode",
    },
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
        help: "Tell when the **event date moves** (**default yes**).",
        label: "Tell me when the date moves",
    },
    offsets_days: {
        help: "A ladder of days before (comma list, **0–90**).",
        label: "Also remind",
    },
    operator: {
        help: "Crossing requires a move through the level. **Above** and **Below** can also fire at once if the price is already on that side.",
        label: "Operator",
    },
    owners: {
        help: "Pick the selected issuers’ reporting owners by name.",
        label: "Insiders",
    },
    pct: { help: "The move in **percent of the baseline**.", label: "Move (%)" },
    price_direction: {
        help: "Only bars that **closed up / down** (default any).",
        label: "Price on that bar",
    },
    reason_codes: {
        help: "Only these **halt reason codes**.",
        label: "Halt reasons",
    },
    relationships: {
        help: "Match the relationship as filed. Choose a suggestion or add custom text.",
        label: "Relationship to the issuer",
        splitOnCommasOnly: true,
    },
    report_kinds: {
        help: "**Results reports** to fire on.",
        label: "Report phases",
    },
    roles: {
        help: "The **same matching transaction** must name one of these roles.",
        label: "Insider role",
    },
    rules: {
        help: "**AND-combined** metric thresholds (**1–5**; metric ids of GET /v1/catalog/metrics, value a decimal string).",
        label: "Rules",
        placeholder:
            "[{\"metric_id\": \"is_total_revenue\", \"period_type\": \"quarterly\", \"operator\": \"gt\", \"value\": \"1000000000\"}]",
    },
    schedule: {
        help: "**13D** or **13G**; leave unset to **include both**.",
        label: "SEC schedule",
    },
    scope: { help: "**Where** keywords are searched.", label: "Scope" },
    script_version_id: {
        help: "The **script version** evaluated (scv_…, **status ok**, of a script of this account).",
        label: "Script version id",
    },
    series_inputs: {
        help: "A script chain: what feeds each **externalSeries** input, by **input key**.",
        label: "Series inputs",
        placeholder: "{}",
    },
    sides: {
        help: "**Acquired** means buy; **disposed** means sell, using the filing's own code.",
        label: "Trade side",
    },
    sources: { help: "**News sources**.", label: "News sources" },
    speaker_roles: { help: "Only these **speakers**.", label: "Who said it" },
    stage: {
        help: "**detected** = the moment the SEC publishes it (every filer); **processed** = after Invinite's processing.",
        label: "Stage",
    },
    stages: {
        help: "Choose the **IPO registration stages** to follow.",
        label: "IPO stages",
    },
    statuses: { help: "**Halt** or **resumption** (**empty = both**).", label: "Status" },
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
        help: "Only when the yield (percent) is **above / below**.",
        label: "Yield rule",
        placeholder: "{\"comparator\": \"above\", \"pct\": 4}",
    },
    yoy_rules: {
        help: "**Year-over-year** growth gates (signed percent; **at most 2**).",
        label: "Growth rules",
        placeholder: "[{\"metric\": \"eps\", \"comparator\": \"above\", \"pct\": 10}]",
    },
};

const TRIGGER_PRESENTATION: Partial<Record<AlertTriggerField, Presentation>> = {
    activate_at: { help: "The alert stays **scheduled** until this time." },
    cooldown_bars: {
        help: "Minimum **bars between fires**, measured by the bar start times and the interval. Overnight gaps and weekends count as elapsed time.\n\nFor calendar bars (**1d**, **1w**, or **1mo**), a bar shorter than its nominal interval still counts if it falls within half a bar of the interval.",
        label: "Cooldown (bars)",
    },
    cooldown_seconds: {
        help: "Minimum **seconds between fires**, up to **366 days**.",
        label: "Cooldown (seconds)",
    },
    delete_on_expiry: { help: "**Delete** the alert on its expiration date instead of leaving it marked **expired**. Requires an expiration date." },
    expires_at: { help: "The alert becomes **expired** at this time." },
    max_fires: { help: "The alert becomes **triggered** after this many fires.", label: "Max fires" },
    mode: {
        help: "**Once** stops the alert after the first fire.\n\n**Every time** keeps it active for future matches and is the default.",
        label: "Mode",
    },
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
    beneficial_ownership: {
        include_amendments: {
            help: "Include **Schedule 13D / 13G amendments** (default yes).",
        },
    },
    holder_change: {
        kinds: {
            help: "Choose **new**, **increased**, **decreased** or **sold-out** positions.",
            label: "Position changes",
        },
        min_change_pct: {
            help: "Compares the current and prior 13F snapshots. A **new position** has no prior percentage baseline. A complete **sold-out position** has zero current shares.",
        },
        min_value_usd: {
            help: "**Current position value**, or **prior value** for a sold-out position.\n\nAn **unknown value** cannot meet the minimum.",
        },
    },
    insider_trade: {
        min_value_usd: {
            help: "Absolute **shares × price** on the **same matching transaction**.\n\nAn **unknown price** cannot meet the minimum.",
        },
    },
    news: {
        earnings_only: { help: "Use with **Results date** to match results-date stories classified as earnings news." },
    },
};

export type ConditionFieldSpec = FieldSpec & { name: AlertConditionField };

// Schema metadata owns eligibility and validation; this roster owns the editor's reading order.
const INLINE_CONDITION_ORDER: Partial<Record<AlertType, ReadonlyArray<AlertConditionField>>> = {
    beneficial_ownership: ["schedule", "min_percent_of_class", "crossing", "include_amendments"],
    dividend: ["kinds", "amount_change", "dividend_types", "yield_rule"],
    earnings_call: ["events", "keywords"],
    earnings_call_keyword: ["keywords", "match", "scope", "speaker_roles", "min_mentions", "mention_delta_rule"],
    earnings_results: ["report_kinds", "yoy_rules"],
    event_countdown: ["event", "days_before", "offsets_days", "minutes_before", "notify_on_date_change"],
    filing: ["form_categories", "form_types", "stage", "items", "include_amendments"],
    filing_keyword: ["keywords", "match", "scope", "form_types"],
    fundamental_metric: ["rules"],
    halt: ["statuses", "reason_codes"],
    holder_change: ["kinds", "managers", "min_value_usd", "min_change_pct"],
    indicator: ["template", "condition", "interval", "filters", "evaluation", "frequency"],
    insider_sale_notice: ["relationships", "min_market_value_usd"],
    insider_trade: ["sides", "codes", "roles", "owners", "min_value_usd", "include_derivatives"],
    ipo_stage: ["stages", "is_spac"],
    news: ["kinds", "earnings_only", "sources"],
    news_keyword: ["earnings_only", "keywords", "match", "scope", "sources"],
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
