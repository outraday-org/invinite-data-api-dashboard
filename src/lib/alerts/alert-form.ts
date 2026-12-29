import type { ApiRequestError } from "@/lib/api/errors";
import type {
    Alert,
    AlertActiveWindow,
    AlertConditionField,
    AlertTemplate,
    AlertType,
    CreateAlertRequest,
    JsonValue,
    ScriptVersion,
    UpdateAlertRequest,
} from "@/lib/api/types";

import { paramProblemsOf, paramProblemText } from "@/lib/api/errors";
import {
    ALERT_TYPE_FIELDS,
    MACRO_ALERT_SERIES,
} from "@/lib/api/operations.gen";
import { isRecord } from "@/lib/guards";

import type { FieldSpec, TriggerScalarField } from "./condition-fields";
import type { IndicatorCatalogState } from "./indicator-capabilities";
import type { IndicatorPreset, IndicatorPresetSettings } from "./indicator-presets";
import type { AlertSubjectEntry } from "./subject-selection-state";

import {
    createValidator,
    fieldValidator,
    isCreateAlertRequest,
    isTypedUpdate,
    requestMemberValidator,
} from "./alert-contract";
import {
    ACTIVE_WINDOW_DAYS,
    CONDITION_FIELDS,
    INDICATOR_STRUCTURED_FIELDS,
    triggerFieldsFor,
} from "./condition-fields";
import { isValidAlertTimeZone } from "./effective-defaults";
import { earningsNeedsSubjects, eventDraftErrors, eventFieldVisible, unavailableGrowthChoices } from "./event-condition";
import { FILING_FILTER_AXES, filingCompatibilityOf, filingFilterLabel } from "./filing-condition";
import { conditionHasLifecycle, indicatorComparators as indicatorComparatorsFor, prepareIndicatorCondition } from "./indicator-capabilities";
import { indicatorPresetCondition, indicatorPresetOf } from "./indicator-presets";
import { ALERT_TYPE_INFO } from "./labels";
import {
    isMacroSeries,
    MACRO_OPERATOR_LABELS,
    macroScopeOf,
    readMacroThreshold,
    thresholdFields,
} from "./macro-condition";
import { isRollingPriceMove, marketConditionFieldActive, marketConditionSpec, marketVolumeMode, reminderDays } from "./market-condition";
import { scriptConditionErrors, withoutResolvedScriptBindings } from "./scripts";
import {
    PRIMARY_SUBJECT_FIELDS,
    subjectEntriesOf,
    subjectEntriesPendingVerification,
    subjectEntryMessage,
} from "./subject-selection-state";

/**
 * The alert form's model (pure, tested): the form keeps text as typed; `toAlertBody` turns it into the request body of
 * `createAlert` / `updateAlert` (only the fields of the chosen type, unset ones left out) with a message per field that
 * cannot be read; `fromAlert` fills the form from a stored alert (edit, duplicate); `fieldErrorsOf` maps the API's 400
 * (`param`, `errors[]`) onto the same field keys (`condition.<field>`, `trigger.<field>`, `webhook_ids`, …).
 */

/** A field's text: one string, or the picked values of a multi choice. */
export type FieldText = Array<string> | string;

export type ActiveWindowState = {
    activeDurationSeconds: string;
    anchorAt: string;
    days: Array<string>;
    from: string;
    interval: string;
    timezone: string;
    to: string;
    /** "" = no window. */
    type: "" | AlertActiveWindow["type"];
    unit: string;
};

type IndicatorPresetDraft
    = | { preset: "priceMovement"; direction: "fall" | "rise"; magnitudePct: string; bars: string }
        | { preset: "rangeHighLow"; direction: "high" | "low"; lookbackWeeks: string }
        | { preset: "volume"; comparator: "crossing" | "crossing_down" | "crossing_up"; value: string };

export const DEFAULT_STRUCTURED_INDICATOR_CONDITION: JsonValue = {
    comparator: "crossing_up",
    lhs: { kind: "price", source: "close" },
    rhs: { indicator_id: "sma", kind: "indicator", params: { length: 200 }, series_key: "sma" },
};

const DEFAULT_INDICATOR_PRESETS = {
    priceMovement: { bars: "1", direction: "rise", magnitudePct: "5", preset: "priceMovement" },
    rangeHighLow: { direction: "high", lookbackWeeks: "52", preset: "rangeHighLow" },
    volume: { comparator: "crossing_up", preset: "volume", value: "" },
} satisfies Record<IndicatorPreset, IndicatorPresetDraft>;

function presetDraftOf(settings: IndicatorPresetSettings): IndicatorPresetDraft {
    switch (settings.preset) {
        case "priceMovement": return { ...settings, bars: String(settings.bars), magnitudePct: String(settings.magnitudePct) };
        case "rangeHighLow": return { ...settings, lookbackWeeks: String(settings.lookbackWeeks) };
        case "volume": return { ...settings, value: String(settings.value) };
    }
}

const presetNumber = (value: string) => value.trim() ? Number(value) : Number.NaN;

function presetConditionOf(draft: IndicatorPresetDraft) {
    switch (draft.preset) {
        case "priceMovement": return indicatorPresetCondition({ ...draft, bars: presetNumber(draft.bars), magnitudePct: presetNumber(draft.magnitudePct) });
        case "rangeHighLow": return indicatorPresetCondition({ ...draft, lookbackWeeks: presetNumber(draft.lookbackWeeks) });
        case "volume": return indicatorPresetCondition({ ...draft, value: presetNumber(draft.value) });
    }
}

export type AlertFormState = {
    /** Primary targets survive type changes independently of per-type condition fields. */
    subjects?: Array<AlertSubjectEntry>;
    subjectDraft?: string;
    /** A draft-only choice. Until selected, saved and prefilled identities determine the initial scope. */
    filingScope?: "all" | "chosen";
    earningsScope?: "all" | "chosen";
    /** Stage-less duplicates retain Detected even if the type is switched away and back. */
    duplicatedFiling?: { stage?: string };
    /** No valid intersection is not the same as any series. Never serialized. */
    macroSeriesConflict?: boolean;
    conditionNotice?: Array<string>;
    clientReferenceId: string;
    condition: Partial<Record<AlertConditionField, FieldText>>;
    /** Webhook ids, one per line or comma (A3 replaces the text with its picker). */
    webhookIds: string;
    externalUserId: string;
    /** `indicator`: a built-in template, or a structured condition + filters. */
    indicatorMode: "structured" | "template";
    indicatorPreset?: IndicatorPresetDraft;
    /** Draft-only choice; a blank rolling window remains required instead of silently becoming a baseline. */
    rollingPriceMove?: boolean;
    storedReminderInstant?: string;
    storedTriggerInstants?: Partial<Record<"anchor_at" | TriggerScalarField, string>>;
    /** Values retain their scalar type through create, duplicate and edit. */
    metadata: Array<{
        type?: "boolean" | "null" | "number" | "string";
        key: string;
        value: string;
    }>;
    template: { inputs: Record<string, string>; key: string };
    trigger: Partial<Record<TriggerScalarField, string>>;
    type: AlertType;
    window: ActiveWindowState;
};

const EMPTY_WINDOW: ActiveWindowState = {
    activeDurationSeconds: "",
    anchorAt: "",
    days: [],
    from: "",
    interval: "",
    timezone: "",
    to: "",
    type: "",
    unit: "",
};

export function emptyAlertForm(type: AlertType = "filing"): AlertFormState {
    return {
        clientReferenceId: "",
        condition:
            type === "macro"
                ? { macro_events: ["macro.released", "macro.revised"] }
                : type === "filing" ? { stage: "processed" } : {},
        externalUserId: "",
        indicatorMode: "template",
        metadata: [],
        template: { inputs: {}, key: "" },
        trigger: {},
        type,
        webhookIds: "",
        window: EMPTY_WINDOW,
    };
}

/** Field errors by key (`condition.level`, `trigger.max_fires`, `webhook_ids`, `metadata`, `form`). */
export type FieldErrors = Partial<Record<string, string>>;

export function setIndicatorPreset(state: AlertFormState, preset: IndicatorPresetDraft): AlertFormState {
    const condition = presetConditionOf(preset);

    return {
        ...state,
        condition: {
            ...state.condition,
            condition: condition ? JSON.stringify(condition) : "",
            filters: undefined,
            ...(preset.preset === "rangeHighLow" ? { interval: "1d" } : {}),
        },
        indicatorMode: "structured",
        indicatorPreset: preset,
    };
}

export function switchAlertEditorKind(state: AlertFormState, kind: AlertType | IndicatorPreset): AlertFormState {
    switch (kind) {
        case "priceMovement":
        case "rangeHighLow":
        case "volume":
            return setIndicatorPreset(switchAlertType(state, "indicator"), DEFAULT_INDICATOR_PRESETS[kind]);
        default:
            return { ...switchAlertType(state, kind), indicatorPreset: undefined };
    }
}

// ── Text → JSON ───────────────────────────────────────────────────────────────────────────────────────────────────

const textOf = (value: FieldText | undefined) =>
    typeof value === "string" ? value.trim() : "";

const listOf = (
    value: FieldText | undefined,
    commasOnly = false,
): Array<string> => {
    if (Array.isArray(value)) return value;

    return textOf(value)
        .split(commasOnly ? /[,\n]/ : /[\s,]+/)
        .map(item => item.trim())
        .filter(Boolean);
};

/** `datetime-local` text (the viewer's zone) → ISO 8601 with offset; an ISO text passes as is. */
export function instantOf(text: string, stored?: string): null | string {
    if (stored && text === localDateTimeOf(stored)) return stored;

    const date = new Date(text);

    if (Number.isNaN(date.getTime())) return null;

    const iso = date.toISOString();

    const localInput = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/u.test(text);

    // Date silently advances nonexistent local times during the spring-forward gap.
    return localInput && localDateTimeOf(iso).slice(0, 16) !== text.slice(0, 16) ? null : iso;
}

/** ISO 8601 → the `datetime-local` text of the viewer's zone (minutes; seconds too when the instant has them). */
export function localDateTimeOf(iso: string): string {
    const date = new Date(iso);

    if (Number.isNaN(date.getTime())) return "";

    const pad = (n: number) => String(n).padStart(2, "0");

    const milliseconds
        = date.getMilliseconds() === 0
            ? ""
            : `.${String(date.getMilliseconds()).padStart(3, "0")}`;

    const seconds
        = date.getSeconds() === 0 && !milliseconds
            ? ""
            : `:${pad(date.getSeconds())}${milliseconds}`;

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}${seconds}`;
}

const minutesOf = (text: string): null | number => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(text);

    if (!match) return null;

    const minutes = Number(match[1]) * 60 + Number(match[2]);

    return Number(match[1]) < 24 && Number(match[2]) < 60 ? minutes : null;
};

export const clockOf = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

type Read = { error: string } | { value: JsonValue | undefined };

const inBounds = (
    n: number,
    spec: Pick<FieldSpec, "max" | "min">,
): null | string => {
    if (spec.min !== undefined && n < spec.min) return `At least ${spec.min}.`;

    if (spec.max !== undefined && n > spec.max) return `At most ${spec.max}.`;

    return null;
};

/** One field's text as its JSON value (undefined = not set), or why it cannot be read. */
export function readField(spec: FieldSpec, raw: FieldText | undefined, storedInstant?: string): Read {
    switch (spec.kind) {
        case "boolean": {
            const text = textOf(raw);

            if (text && text !== "true" && text !== "false")
                return { error: "Choose Yes or No." };

            return { value: text === "" ? undefined : text === "true" };
        }

        case "datetime": {
            const text = textOf(raw);

            if (text === "") return { value: undefined };

            const iso = instantOf(text, storedInstant);

            return iso ? { value: iso } : { error: "Not a date and time." };
        }

        case "enum":
        case "string": {
            const text = textOf(raw);

            if (text && spec.options && !spec.options.includes(text))
                return { error: `One of ${spec.options.join(", ")}.` };

            return { value: text === "" ? undefined : text };
        }

        case "enum-list":
        case "string-list": {
            const items = listOf(raw, spec.splitOnCommasOnly);

            if (
                spec.options
                && items.some(item => !spec.options!.includes(item))
            )
                return { error: `One of ${spec.options.join(", ")}.` };

            if (spec.maxItems !== undefined && items.length > spec.maxItems)
                return { error: `At most ${spec.maxItems} entries.` };

            return { value: items.length > 0 ? items : undefined };
        }

        case "int-list":
        case "weekday-list": {
            const items = listOf(raw);

            const numbers = items.map(Number);

            if (numbers.some(n => !Number.isInteger(n)))
                return { error: "Whole numbers only, separated by commas." };

            const bad = numbers.map(n => inBounds(n, spec)).find(Boolean);

            if (bad) return { error: bad };

            if (spec.maxItems !== undefined && numbers.length > spec.maxItems)
                return { error: `At most ${spec.maxItems} entries.` };

            return { value: numbers.length > 0 ? numbers : undefined };
        }

        case "integer":
        case "number":
        case "weekday": {
            const text = textOf(raw);

            if (text === "") return { value: undefined };

            const n = Number(text);

            if (
                !Number.isFinite(n)
                || (spec.kind !== "number" && !Number.isInteger(n))
            )
                return {
                    error:
                        spec.kind === "number"
                            ? "Not a number."
                            : "Not a whole number.",
                };

            const bad = inBounds(n, spec);

            return bad ? { error: bad } : { value: n };
        }

        case "json": {
            const text = textOf(raw);

            if (text === "") return { value: undefined };

            try {
                const value = JSON.parse(text) as JsonValue;

                if (value === null || typeof value !== "object")
                    return { error: "Must be a JSON object or list." };

                if (
                    spec.maxItems !== undefined
                    && Array.isArray(value)
                    && value.length > spec.maxItems
                )
                    return { error: `At most ${spec.maxItems} entries.` };

                return { value };
            }
            catch {
                return { error: "Not valid JSON." };
            }
        }

        case "template": {
            return { value: undefined };
        }

        case "time-of-day": {
            const text = textOf(raw);

            if (text === "") return { value: undefined };

            const minutes = minutesOf(text);

            return minutes === null
                ? { error: "A time as HH:MM." }
                : { value: minutes };
        }
    }
}

/** A template's input text as its value (int / float / bool / enum); undefined = the template's default. */
function templateInputValue(
    input: AlertTemplate["inputs"][number],
    text: string,
): Read {
    const trimmed = text.trim();

    if (trimmed === "") return { value: undefined };

    if (input.kind === "bool") return { value: trimmed === "true" };

    if (input.kind === "enum")
        return input.options && !input.options.includes(trimmed)
            ? { error: `One of ${input.options.join(", ")}.` }
            : { value: trimmed };

    const n = Number(trimmed);

    if (!Number.isFinite(n) || (input.kind === "int" && !Number.isInteger(n)))
        return {
            error:
                input.kind === "int" ? "Not a whole number." : "Not a number.",
        };

    return inBounds(n, { max: input.max, min: input.min })
        ? { error: inBounds(n, { max: input.max, min: input.min })! }
        : { value: n };
}

function windowOf(
    window: ActiveWindowState,
    errors: FieldErrors,
    storedAnchor?: string,
): AlertActiveWindow | undefined {
    if (window.type === "") return undefined;

    if (window.type === "weekly") {
        return {
            type: "weekly",
            ...(window.timezone.trim()
                ? { timezone: window.timezone.trim() }
                : {}),
            ...(window.days.length > 0
                ? {
                        days: window.days.filter(
                            (
                                day,
                            ): day is NonNullable<
                                AlertActiveWindow["days"]
                            >[number] =>
                                (
                                    ACTIVE_WINDOW_DAYS as ReadonlyArray<string>
                                ).includes(day),
                        ),
                    }
                : {}),
            ...(window.from.trim() ? { from: window.from.trim() } : {}),
            ...(window.to.trim() ? { to: window.to.trim() } : {}),
        };
    }

    const out: AlertActiveWindow = { type: "every" };

    if (window.anchorAt.trim()) {
        const iso = instantOf(window.anchorAt.trim(), storedAnchor);

        if (iso) out.anchor_at = iso;
        else errors["trigger.active_window.anchor_at"] = "Not a date and time.";
    }

    for (const [key, text, min] of [
        ["interval", window.interval, 1],
        ["active_duration_seconds", window.activeDurationSeconds, 60],
    ] as const) {
        if (!text.trim()) continue;

        const n = Number(text);

        if (!Number.isInteger(n) || n < min)
            errors[`trigger.active_window.${key}`]
                = `A whole number of at least ${min}.`;
        else out[key] = n;
    }

    if (window.unit)
        out.unit = window.unit as NonNullable<AlertActiveWindow["unit"]>;

    return out;
}

/** The visible portion of the subject ledger. Macro and wide Filing keep it for later. */
export function activeAlertSubjects(state: AlertFormState) {
    const subjects = state.subjects ?? subjectEntriesOf(state.condition);

    const filingScope = state.type === "filing"
        ? (state.filingScope ?? (subjects.length ? "chosen" : "all"))
        : undefined;

    const earningsScope = state.type === "earnings_call"
        ? (earningsNeedsSubjects(state.condition) ? "chosen" : state.earningsScope ?? (subjects.length ? "chosen" : "all"))
        : undefined;

    const enabled = state.type !== "macro" && filingScope !== "all" && earningsScope !== "all";

    return {
        draft: enabled ? state.subjectDraft : undefined,
        earningsScope,
        enabled,
        entries: enabled ? subjects : [],
        filingScope,
    };
}

export function switchFilingScope(
    state: AlertFormState,
    filingScope: NonNullable<AlertFormState["filingScope"]>,
): AlertFormState {
    const subjects = state.subjects ?? subjectEntriesOf(state.condition);

    return {
        ...state,
        filingScope,
        subjects,
    };
}

/** Filing scope has its own readiness rules in addition to the selected type's field schema. */
export function filingScopeErrorOf(
    state: AlertFormState,
    selection = activeAlertSubjects(state),
): string | undefined {
    if (selection.filingScope === "chosen")
        return selection.entries.length ? undefined : "Choose at least one company or filer.";

    if (selection.filingScope !== "all") return undefined;

    return filingCompatibilityOf(state.condition).hasFilters
        ? undefined
        : "To watch all companies, choose a form type, category or 8-K item.";
}

/** Overlay active selections onto the existing API wire fields. */
export function conditionWithSubjects(
    state: AlertFormState,
): AlertFormState["condition"] {
    const selection = activeAlertSubjects(state);

    if (selection.enabled && state.subjects === undefined) return state.condition;

    const fields = CONDITION_FIELDS[state.type];

    const condition = { ...state.condition };

    delete condition.symbol;

    delete condition.symbols;

    delete condition.cik;

    delete condition.ciks;

    const multiple = fields.some(field => field.name === "symbols");

    if (multiple) {
        const symbols = selection.entries
            .filter(entry => entry.input.kind === "symbol")
            .map(entry => entry.input.value);

        const ciks = selection.entries
            .filter(entry => entry.input.kind === "cik")
            .map(entry => entry.input.value);

        if (symbols.length) condition.symbols = symbols.join(", ");

        if (ciks.length) condition.ciks = ciks.join(", ");
    }
    else if (selection.entries[0]) {
        const entry = selection.entries[0];

        const target
            = entry.input.kind === "cik"
                && !fields.some(field => field.name === "cik")
                ? "symbol"
                : entry.input.kind;

        condition[target]
            = target === "symbol"
                && (entry.input.kind === "cik"
                    || (!entry.preserveWireIdentity && entry.subject
                        && ["commodity", "crypto"].includes(entry.subject.kind)))
                ? (entry.subject?.symbol ?? entry.input.value)
                : entry.input.value;

        if (
            fields.some(field => field.name === "asset_class")
            && !entry.preserveWireIdentity
            && entry.subject
        )
            condition.asset_class
                = entry.subject.kind === "crypto"
                    ? "crypto"
                    : entry.subject.kind === "commodity"
                        ? "commodity"
                        : "us_stock";
    }

    return condition;
}

export function subjectErrorsOf(
    state: AlertFormState,
    selection = activeAlertSubjects(state),
): FieldErrors {
    const scopeError = filingScopeErrorOf(state, selection)
        ?? (selection.earningsScope === "chosen" && !selection.entries.length
            ? "Choose at least one company for these earnings events."
            : undefined);

    if (!selection.enabled) return scopeError ? { "condition.subjects": scopeError } : {};

    const entries = state.subjects === undefined ? [] : selection.entries;

    const context = {
        event:
            typeof state.condition.event === "string"
                ? state.condition.event
                : undefined,
        type: state.type,
        volumeMode: marketVolumeMode(state),
    };

    const messages = entries
        .map((entry, index) => subjectEntryMessage(entry, context, index))
        .filter((message): message is string => Boolean(message));

    const requestedMarket
        = typeof state.condition.asset_class === "string"
            ? state.condition.asset_class
            : "";

    if (
        requestedMarket
        && entries.some(
            entry =>
                entry.subject
                && (entry.subject.kind === "crypto"
                    || entry.subject.kind === "commodity"
                    ? entry.subject.kind
                    : "us_stock") !== requestedMarket,
        )
    )
        messages.push(
            "The selected market changed; verify the instrument again.",
        );

    if (selection.draft?.trim())
        messages.push("Press Enter to verify the entered ticker or CIK.");

    if (scopeError) messages.push(scopeError);

    return messages.length ? { "condition.subjects": messages.join(" ") } : {};
}

/** Row validation reads the same published field schema before either Check or Save. */
export function growthRuleError(type: AlertType, field: AlertConditionField, rows: unknown): string | undefined {
    const yoy = type === "earnings_results" && field === "yoy_rules";

    const metric = type === "fundamental_metric" && field === "rules";

    if ((!yoy && !metric) || !Array.isArray(rows) || !rows.length) return undefined;

    const result = fieldValidator(type, "condition", field)?.safeParse(rows);

    const issue = result?.success === false ? result.error.issues[0] : undefined;

    if (issue && typeof issue.path[0] === "number") {
        const name = typeof issue.path[1] === "string" ? issue.path[1].replaceAll("_", " ") : "details";

        return `Rule ${issue.path[0] + 1}: enter valid ${name}.`;
    }

    const key = yoy ? "metric" : "metric_id";

    const preceding: Array<Readonly<Record<string, unknown>>> = [];

    for (const [index, row] of rows.entries()) {
        if (!isRecord(row)) continue;

        if (row[key] && unavailableGrowthChoices(field, key, row, preceding).has(row[key]))
            return `Rule ${index + 1}: ${yoy ? "choose a different growth metric" : "choose an unused metric and period pair"}.`;

        if (metric && typeof row[key] === "string" && /^(?:cagr_|seg_)/u.test(row[key]))
            return `Rule ${index + 1}: choose an addressable statement, ratio or growth metric.`;

        preceding.push(row);
    }

    return undefined;
}

export function scriptDraftErrors(state: AlertFormState, versions: ReadonlyMap<string, ScriptVersion> = new Map()): FieldErrors {
    if (state.type !== "script") return {};

    const projected = conditionWithSubjects(state);

    const condition = Object.fromEntries(CONDITION_FIELDS.script.flatMap((spec) => {
        const read = readField(spec, projected[spec.name]);

        return "value" in read && read.value !== undefined ? [[spec.name, read.value]] : [];
    }));

    return scriptConditionErrors(condition, versions);
}

export { indicatorComparators as indicatorComparatorsFor } from "./indicator-capabilities";

function readCondition(
    state: AlertFormState,
    templates: ReadonlyArray<AlertTemplate>,
    errors: FieldErrors,
    now: number,
    scriptVersions: ReadonlyMap<string, ScriptVersion>,
    indicatorCatalog?: IndicatorCatalogState,
) {
    Object.assign(errors, subjectErrorsOf(state), eventDraftErrors(state.type, state.condition));

    const filing = state.type === "filing" ? filingCompatibilityOf(state.condition) : undefined;

    if (filing?.conflict) {
        for (const { axis, values } of filing.incompatible) {
            errors[`condition.${axis}`] = `Incompatible ${filingFilterLabel(axis).toLowerCase()}: ${values.join(", ")}.`;
        }
    }

    const macro = state.type === "macro" ? macroScopeOf(state) : undefined;

    if (macro?.conflict) errors["condition.macro_series_ids"] = "Choose compatible series or explicitly allow any series.";

    const subjectCondition = { ...conditionWithSubjects(state), ...filing?.filters };

    const condition: Record<string, JsonValue> = {};

    for (const baseSpec of CONDITION_FIELDS[state.type]) {
        if (!marketConditionFieldActive(state, baseSpec.name)) continue;

        const spec = marketConditionSpec(state, baseSpec);

        // The indicator shows one of its two ways; the other's fields are never sent.
        if (state.type === "indicator") {
            if (
                state.indicatorMode === "template"
                && INDICATOR_STRUCTURED_FIELDS.includes(spec.name)
            )
                continue;

            if (
                state.indicatorMode === "structured"
                && spec.name === "template"
            )
                continue;
        }

        if (spec.kind === "template") {
            const key = state.template.key.trim();

            if (!key) continue;

            const template = templates.find(item => item.key === key);

            const inputs: Record<string, JsonValue> = {};

            for (const input of template?.inputs ?? []) {
                const read = templateInputValue(
                    input,
                    state.template.inputs[input.name] ?? "",
                );

                if ("error" in read)
                    errors[`condition.template.inputs.${input.name}`]
                        = read.error;
                else if (read.value !== undefined)
                    inputs[input.name] = read.value;
            }

            if (key === "ema-cross" || key === "macd-signal-cross") {
                const effectiveNumber = (name: string): number | undefined => {
                    if (typeof inputs[name] === "number") return inputs[name];

                    const fallback = template?.inputs.find(candidate => candidate.name === name)?.default;

                    return typeof fallback === "number" ? fallback : undefined;
                };

                const fast = effectiveNumber("fast");

                const slow = effectiveNumber("slow");

                if (fast !== undefined && slow !== undefined && fast >= slow) {
                    errors["condition.template.inputs.fast"] = key === "ema-cross"
                        ? "The fast moving average must be shorter than the slow one."
                        : "The MACD fast length must be shorter than the slow one.";
                }
            }

            condition.template = {
                key,
                ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
            };

            continue;
        }

        if (
            spec.name === "macro_threshold"
            && state.condition.macro_threshold
        ) {
            const threshold = readMacroThreshold(
                state.condition.macro_threshold,
            );

            if (
                !threshold
                || !macro?.candidates.includes(threshold.series_id)
                || !Object.hasOwn(MACRO_OPERATOR_LABELS, threshold.operator)
                || !Object.hasOwn(
                    thresholdFields(threshold.series_id),
                    threshold.field,
                )
                || threshold.value.trim() === ""
                || !Number.isFinite(Number(threshold.value))
            ) {
                errors["condition.macro_threshold"]
                    = "Choose a series, a published field, an operator and a finite number.";
            }
            else {
                condition.macro_threshold = {
                    ...threshold,
                    value: Number(threshold.value),
                };
            }

            continue;
        }

        // Preserve a producer-valid singleton ladder on an already saved minutes rule.
        if (spec.name !== "offsets_days" && !eventFieldVisible(state.type, subjectCondition, spec.name)) continue;

        const reminder = state.type === "price_reminder";

        const raw = reminder && spec.name === "days" ? reminderDays(subjectCondition) : subjectCondition[spec.name];

        const read = readField(spec, raw, reminder && spec.name === "at" ? state.storedReminderInstant : undefined);

        if ("error" in read) errors[`condition.${spec.name}`] ??= read.error;
        else if (read.value !== undefined) condition[spec.name] = read.value;
        else if (spec.required)
            errors[`condition.${spec.name}`]
                = `Required for ${ALERT_TYPE_INFO[state.type].label}.`;
    }

    if (state.type === "indicator") {
        if (state.indicatorMode === "template" && state.template.key.trim() === "range-high-low" && Object.hasOwn(condition, "interval") && condition.interval !== "1d")
            errors["condition.interval"] = "range-high-low requires the 1d interval because lookback_weeks counts daily trading bars.";

        if (state.indicatorPreset && !presetConditionOf(state.indicatorPreset))
            errors["condition.condition"] = "Enter a valid threshold and lookback for this preset.";

        const comparison = condition.condition;

        if (isRecord(comparison)) {
            if (isRecord(comparison.lhs) && comparison.lhs.kind === "value")
                errors["condition.condition"] = "Choose an indicator, price or volume on the left side.";
            else if (typeof comparison.comparator === "string" && !indicatorComparatorsFor(comparison.rhs, indicatorCatalog).includes(comparison.comparator))
                errors["condition.condition"] = "Use entering or exiting for a validated band; use a crossing for a scalar or edge.";
        }
    }

    if ((state.type === "script" || state.type === "indicator") && isRecord(condition.evaluation)) {
        const evaluation = condition.evaluation;

        if (evaluation.kind === "bar_close") condition.evaluation = { kind: "bar_close" };

        if (evaluation.kind === "pre_close") {
            if (typeof evaluation.offset_minutes !== "number") errors["condition.evaluation"] = "Enter the minutes before the exchange close.";
            else if (!Object.hasOwn(evaluation, "exchange")) {
                const market = activeAlertSubjects(state).entries[0]?.subject?.kind ?? condition.asset_class;

                if (market === "crypto" || market === "commodity")
                    errors["condition.evaluation"] = "Choose the exchange that anchors the pre-close evaluation.";
            }
        }
    }

    if ((state.type === "indicator" && state.indicatorMode === "structured") || state.type === "script") {
        // A catalog that failed to load cannot vouch for anything, so only a live-selector operand (which the server
        // refuses without verified capabilities) holds back an ordinary indicator alert the server would accept.
        if ((indicatorCatalog?.fresh && !state.indicatorPreset) || conditionHasLifecycle(condition, indicatorCatalog)) {
            const prepared = prepareIndicatorCondition(condition, indicatorCatalog, condition.evaluation);

            for (const { message, path } of prepared.errors) {
                const key = fieldKeyOf(path) ?? "condition";

                errors[key] = [errors[key], message].filter(Boolean).join(" ");
            }

            if (isRecord<JsonValue>(prepared.value)) Object.assign(condition, prepared.value);
        }
    }

    if (state.type === "script") {
        Object.assign(errors, scriptConditionErrors(condition, scriptVersions));

        return withoutResolvedScriptBindings(condition);
    }

    if (state.type === "price_reminder") {
        if (typeof condition.at === "string" && Date.parse(condition.at) <= now)
            errors["condition.at"] = "Choose a date and time in the future.";

        if (typeof condition.timezone === "string" && !isValidAlertTimeZone(condition.timezone))
            errors["condition.timezone"] = "Choose a valid time zone.";
    }

    if (state.type === "event_countdown" && Array.isArray(condition.offsets_days)) {
        if (Object.hasOwn(condition, "minutes_before") && condition.offsets_days.length > 1)
            errors["condition.offsets_days"] ??= "Choose either minutes or a multi-day ladder.";
        else if (typeof condition.days_before === "number" && !condition.offsets_days.includes(condition.days_before))
            errors["condition.offsets_days"] ??= "Include the primary day in the ladder.";
    }

    for (const field of ["yoy_rules", "rules"] as const) {
        const problem = growthRuleError(state.type, field, condition[field]);

        if (problem) errors[`condition.${field}`] ??= problem;
    }

    return condition;
}

/** These are the level legs in the producer's target.ts, not the set of schemas accepting re-arm. */
export function canRearm(state: AlertFormState): boolean {
    return state.trigger.mode !== "once" && (state.type === "price"
        || (state.type === "price_move" && state.condition.baseline !== "gap_open")
        || (state.type === "volume_spike" && state.condition.mode === "session"));
}

export function triggerFieldVisible(state: AlertFormState, field: TriggerScalarField): boolean {
    if (field === "cooldown_seconds" || field === "max_fires") return state.trigger.mode !== "once";

    if (field === "rearm") return canRearm(state);

    if (field === "rearm_distance_pct") return canRearm(state) && state.trigger.rearm === "cross_back";

    if (field === "delete_on_expiry") return Boolean(textOf(state.trigger.expires_at));

    return true;
}

export function changeTriggerField(state: AlertFormState, field: TriggerScalarField, value: string): AlertFormState["trigger"] {
    const trigger = { ...state.trigger, [field]: value };

    if (!value) delete trigger[field];

    if (field === "mode" && (state.trigger.mode === "once" || value === "once")) {
        delete trigger.cooldown_seconds;

        delete trigger.max_fires;

        delete trigger.rearm;

        delete trigger.rearm_distance_pct;
    }

    if (field === "rearm" && (state.trigger.rearm !== "cross_back" || value !== "cross_back")) delete trigger.rearm_distance_pct;

    if (field === "expires_at" && (!textOf(state.trigger.expires_at) || !value) && trigger.delete_on_expiry === "true")
        delete trigger.delete_on_expiry;

    return trigger;
}

export function triggerProposalOf(state: AlertFormState, errors: FieldErrors = {}) {
    const trigger: Record<string, JsonValue> = {};

    for (const spec of triggerFieldsFor(state.type)) {
        // Explicit false is meaningful even without expiry; hidden true without expiry is not applicable.
        if (!triggerFieldVisible(state, spec.name)
            && !(spec.name === "delete_on_expiry" && state.trigger.delete_on_expiry === "false")) continue;

        const read = readField(spec, state.trigger[spec.name], state.storedTriggerInstants?.[spec.name]);

        if ("error" in read) errors[`trigger.${spec.name}`] = read.error;
        else if (read.value !== undefined) trigger[spec.name] = read.value;
    }

    const window = windowOf(state.window, errors, state.storedTriggerInstants?.anchor_at);

    if (window) trigger.active_window = window;

    return trigger;
}

function readWebhookIds(state: AlertFormState, errors: FieldErrors) {
    const webhookIds = listOf(state.webhookIds);

    if (webhookIds.length > 10)
        errors.webhook_ids = "At most 10 webhooks.";

    return webhookIds;
}

function readMetadata(state: AlertFormState, errors: FieldErrors) {
    const metadata: Record<string, JsonValue> = {};

    for (const { key, type = "string", value } of state.metadata) {
        if (!key && !value.trim()) continue;

        const name = key;

        if (!["boolean", "null", "number", "string"].includes(type))
            errors.metadata
                = "Metadata accepts only string, number, boolean or null values.";
        else if (!name) errors.metadata = "Every value needs a key.";
        else if (name.length > 40)
            errors.metadata = "Metadata keys contain at most 40 characters.";
        else if (Object.hasOwn(metadata, name))
            errors.metadata = `The key ${name} is given twice.`;
        else if (
            type === "number"
            && (!value.trim() || !Number.isFinite(Number(value)))
        )
            errors.metadata = `The value of ${name} must be a finite number.`;
        else if (type === "boolean" && value !== "true" && value !== "false")
            errors.metadata = `Choose Yes or No for ${name}.`;
        else {
            const parsed
                = type === "null"
                    ? null
                    : type === "boolean"
                        ? value === "true"
                        : type === "number"
                            ? Number(value)
                            : value;

            Object.defineProperty(metadata, name, {
                configurable: true,
                enumerable: true,
                value: parsed,
            });
        }
    }

    if (Object.keys(metadata).length > 50) errors.metadata = "At most 50 keys.";

    if (new TextEncoder().encode(JSON.stringify(metadata)).length > 8192)
        errors.metadata = "Metadata must fit within 8 KiB.";

    return metadata;
}

/** The body of `POST /v1/alerts` (only what is set), or the field errors. */
export function toCreateBody(
    state: AlertFormState,
    templates: ReadonlyArray<AlertTemplate> = [],
    now = Date.now(),
    scriptVersions: ReadonlyMap<string, ScriptVersion> = new Map(),
    indicatorCatalog?: IndicatorCatalogState,
): { body: CreateAlertRequest | null; errors: FieldErrors } {
    const errors: FieldErrors = {};

    const condition = readCondition(state, templates, errors, now, scriptVersions, indicatorCatalog);

    const trigger = triggerProposalOf(state, errors);

    const metadata = readMetadata(state, errors);

    const webhookIds = readWebhookIds(state, errors);

    const body = {
        condition,
        type: state.type,
        ...(Object.keys(trigger).length > 0 ? { trigger } : {}),
        ...(webhookIds.length > 0
            ? { webhook_ids: webhookIds }
            : {}),
        ...(state.clientReferenceId.trim()
            ? { client_reference_id: state.clientReferenceId }
            : {}),
        ...(state.externalUserId.trim()
            ? { external_user_id: state.externalUserId }
            : {}),
        ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
    };

    const validation = createValidator(state.type).safeParse(body);

    if (!validation.success) {
        for (const issue of validation.error.issues) {
            const key = fieldKeyOf(issue.path.map(String).join(".")) ?? "form";

            errors[key] ??= issue.message;
        }
    }

    return {
        body:
            Object.keys(errors).length === 0 && isCreateAlertRequest(body)
                ? body
                : null,
        errors,
    };
}

const sameDraftValue = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

function conditionDraftOf(state: AlertFormState) {
    const selection = activeAlertSubjects(state);

    return {
        earningsScope: selection.earningsScope,
        fields: CONDITION_FIELDS[state.type].filter(({ name }) => !PRIMARY_SUBJECT_FIELDS.has(name)).map(({ name }) => {
            const value = state.condition[name];

            return (Array.isArray(value) && !value.length) || value === "" ? undefined : value;
        }),
        filingScope: selection.filingScope,
        indicator: state.type === "indicator" ? [state.indicatorMode, state.template] : undefined,
        macroSeriesConflict: Boolean(state.macroSeriesConflict),
        rollingPriceMove: isRollingPriceMove(state),
        subjectDraft: selection.enabled ? state.subjectDraft?.trim() || undefined : undefined,
        // Only authored values can make a section dirty: lookups enrich entries without editing them.
        subjects: selection.entries.map(entry => entry.input),
    };
}

export const alertConditionChanged = (state: AlertFormState, saved: AlertFormState) =>
    !sameDraftValue(conditionDraftOf(state), conditionDraftOf(saved));

/** Validate and replace changed sections only. Legacy condition/trigger values are not part of a settings PATCH. */
export function toUpdateBody(
    state: AlertFormState,
    saved: { state: AlertFormState; version: number },
    templates: ReadonlyArray<AlertTemplate> = [],
    now = Date.now(),
    scriptVersions: ReadonlyMap<string, ScriptVersion> = new Map(),
    indicatorCatalog?: IndicatorCatalogState,
): { body: null | UpdateAlertRequest; errors: FieldErrors } {
    const type = saved.state.type;

    const errors: FieldErrors = {};

    if (state.type !== type) return { body: null, errors: { form: "An existing alert's type cannot be changed." } };

    const condition = alertConditionChanged(state, saved.state) ? readCondition(state, templates, errors, now, scriptVersions, indicatorCatalog) : undefined;

    const triggerDraftOf = (draft: AlertFormState) => [triggerFieldsFor(type).map(spec => draft.trigger[spec.name] || undefined), draft.window];

    const trigger = !sameDraftValue(triggerDraftOf(state), triggerDraftOf(saved.state))
        ? triggerProposalOf(state, errors)
        : undefined;

    const settings = {
        version: saved.version,
        ...(state.clientReferenceId !== saved.state.clientReferenceId ? { client_reference_id: state.clientReferenceId || null } : {}),
        ...(state.externalUserId !== saved.state.externalUserId ? { external_user_id: state.externalUserId || null } : {}),
        ...(!sameDraftValue(state.metadata, saved.state.metadata) ? { metadata: readMetadata(state, errors) } : {}),
        ...(state.webhookIds !== saved.state.webhookIds ? { webhook_ids: readWebhookIds(state, errors) } : {}),
    };

    const validate = (member: "client_reference_id" | "condition" | "external_user_id" | "metadata" | "trigger" | "webhook_ids", value: unknown) => {
        if (value === undefined || value === null) return;

        const result = requestMemberValidator(type, member).safeParse(value);

        if (!result.success) {
            for (const issue of result.error.issues) {
                const key = fieldKeyOf([member, ...issue.path].map(String).join(".")) ?? "form";

                errors[key] ??= issue.message;
            }
        }
    };

    validate("metadata", settings.metadata);

    validate("client_reference_id", settings.client_reference_id);

    validate("external_user_id", settings.external_user_id);

    if (settings.webhook_ids?.length) validate("webhook_ids", settings.webhook_ids);

    if (Object.keys(errors).length) return { body: null, errors };

    if (condition === undefined && trigger === undefined) return { body: settings, errors };

    const body = {
        ...settings,
        type,
        ...(condition === undefined ? {} : { condition }),
        ...(trigger === undefined ? {} : { trigger }),
    };

    const valid = isTypedUpdate(body, (member, issue) => {
        const key = fieldKeyOf([member, ...issue.path].map(String).join(".")) ?? "form";

        errors[key] ??= issue.message;
    });

    return { body: valid ? body : null, errors };
}

/** Name only filters whose saved restricting axis the proposed wire condition removes. */
export function removedAlertFilters(saved: AlertFormState, condition: unknown): Array<string> {
    if (!isRecord(condition)) return [];

    const labels: Array<string> = [];

    const removed = (axis: "macro_families" | "macro_series_ids" | typeof FILING_FILTER_AXES[number]) =>
        listOf(saved.condition[axis], axis === "form_types").length > 0 && !condition[axis];

    if (saved.type === "filing") {
        for (const axis of FILING_FILTER_AXES) {
            if (removed(axis)) labels.push(filingFilterLabel(axis));
        }

        if (activeAlertSubjects(saved).filingScope === "chosen" && !condition.symbols && !condition.ciks) labels.push("These companies");

        if (saved.condition.include_amendments === "false" && condition.include_amendments !== false) labels.push("Exclude amendments");
    }
    else if (saved.type === "earnings_call" && activeAlertSubjects(saved).earningsScope === "chosen" && !condition.symbols && !condition.ciks) {
        labels.push("These companies");
    }
    else if ((saved.type === "news" || saved.type === "news_keyword") && listOf(saved.condition.sources).length && !condition.sources) {
        labels.push("Sources");
    }
    else if (saved.type === "dividend") {
        if (saved.condition.amount_change && !condition.amount_change) labels.push("Change rule");

        if (listOf(saved.condition.dividend_types).length && !condition.dividend_types) labels.push("Type filter");

        if (saved.condition.yield_rule && !condition.yield_rule) labels.push("Yield rule");
    }
    else if (saved.type === "macro") {
        if (removed("macro_families")) labels.push("Macro families");

        if (removed("macro_series_ids")) labels.push("Series and tenors");

        if (saved.condition.macro_threshold && !condition.macro_threshold) labels.push("Numeric threshold");
    }

    return labels;
}

/** Keep shared values only when both editors and the new schema accept them. Delivery stays intact. */
export function switchAlertType(
    state: AlertFormState,
    type: AlertType,
): AlertFormState {
    const retain = (
        group: "condition" | "trigger",
        before: ReadonlyArray<FieldSpec & { name: string }>,
        after: ReadonlyArray<FieldSpec & { name: string }>,
        values: Partial<Record<string, FieldText>>,
    ) => {
        const kept: Partial<Record<string, FieldText>> = {};

        for (const field of after) {
            const previous = before.find(
                candidate => candidate.name === field.name,
            );

            if (
                !previous
                || previous.kind !== field.kind
                || values[field.name] === undefined
            )
                continue;

            // JSON objects with different referenced schemas may share an editor but not a shape.
            const priorRaw = ALERT_TYPE_FIELDS[state.type].condition.find(
                candidate => candidate.name === field.name,
            );

            const nextRaw = ALERT_TYPE_FIELDS[type].condition.find(
                candidate => candidate.name === field.name,
            );

            if (
                field.kind === "json"
                && JSON.stringify(priorRaw) !== JSON.stringify(nextRaw)
            )
                continue;

            const read = readField(field, values[field.name]);

            if (
                !("error" in read)
                && read.value !== undefined
                && fieldValidator(type, group, field.name)?.safeParse(read.value)
                    .success
            )
                kept[field.name] = values[field.name];
        }

        return kept;
    };

    if (state.type === type) return state;

    const condition = retain(
        "condition",
        CONDITION_FIELDS[state.type],
        CONDITION_FIELDS[type],
        state.condition,
    );

    const trigger = retain(
        "trigger",
        triggerFieldsFor(state.type),
        triggerFieldsFor(type),
        state.trigger,
    );

    const previousSelection = activeAlertSubjects(state);

    const freshCondition = emptyAlertForm(type).condition;

    if (type === "filing" && state.duplicatedFiling) {
        freshCondition.stage = state.duplicatedFiling.stage;
    }

    const nextState: AlertFormState = {
        ...state,
        condition: { ...freshCondition, ...condition },
        conditionNotice: undefined,
        indicatorMode: "template",
        indicatorPreset: undefined,
        macroSeriesConflict: undefined,
        rollingPriceMove: undefined,
        storedReminderInstant: undefined,
        subjects: state.subjects ?? subjectEntriesOf(state.condition),
        template: { inputs: {}, key: "" },
        trigger,
        type,
    };

    if (previousSelection.enabled || !activeAlertSubjects(nextState).enabled) return nextState;

    return { ...nextState, subjects: subjectEntriesPendingVerification(nextState.subjects ?? []) };
}

// ── JSON → text (edit, duplicate) ────────────────────────────────────────────────────────────────────────────────

/** A stored value as the field's text. */
export function fieldText(
    spec: FieldSpec,
    value: unknown,
): FieldText | undefined {
    if (value === undefined || value === null) return undefined;

    switch (spec.kind) {
        case "boolean":
            return value === true ? "true" : "false";

        case "datetime":
            return typeof value === "string"
                ? localDateTimeOf(value)
                : undefined;

        case "enum-list":
        case "weekday-list":
            return Array.isArray(value) ? value.map(String) : undefined;

        case "int-list":
        case "string-list":
            return Array.isArray(value)
                ? value.map(String).join(spec.splitOnCommasOnly ? "\n" : ", ")
                : undefined;

        case "json":
            return JSON.stringify(value, null, 2);

        case "template":
            return undefined;

        case "time-of-day":
            return typeof value === "number" ? clockOf(value) : undefined;

        default:
            return String(value);
    }
}

/**
 * The form of a stored alert (edit; `duplicate` drops the client reference id, which is unique per account). Fields of
 * the condition the type does not take (`resolved`) are not read.
 */
export function fromAlert(
    alert: Alert,
    { duplicate = false }: { duplicate?: boolean } = {},
): AlertFormState {
    const state = emptyAlertForm(alert.type);

    // Hydration reads stored intent, not the defaults for a new alert.
    state.condition = {};

    const stored: Record<string, unknown> = isRecord(alert.condition)
        ? alert.condition
        : {};

    for (const spec of CONDITION_FIELDS[alert.type]) {
        if (spec.kind === "template") {
            const template = stored.template;

            if (isRecord(template) && typeof template.key === "string") {
                const inputs = isRecord(template.inputs) ? template.inputs : {};

                state.template = {
                    inputs: Object.fromEntries(
                        Object.entries(inputs).map(([name, value]) => [
                            name,
                            String(value),
                        ]),
                    ),
                    key: template.key,
                };
            }

            continue;
        }

        const storedValue = stored[spec.name];

        const literalList = spec.name === "keywords" || spec.name === "relationships";

        const draftValue = literalList && Array.isArray(storedValue)
            ? storedValue.map(String)
            : fieldText(spec, storedValue);

        if (draftValue !== undefined) state.condition[spec.name] = draftValue;
    }

    if (alert.type === "price_reminder" && typeof stored.at === "string") state.storedReminderInstant = stored.at;

    if (alert.type === "filing" && duplicate) state.duplicatedFiling = { stage: typeof stored.stage === "string" ? stored.stage : undefined };

    if (alert.type === "indicator") {
        state.indicatorMode = stored.condition !== undefined && stored.template === undefined ? "structured" : "template";

        // `resolved` is a producer-owned evaluator cache, not an authored condition field.
        if (typeof stored.interval === "string" && Object.keys(stored).every(key => key === "resolved" || CONDITION_FIELDS.indicator.some(field => field.name === key))) {
            const preset = indicatorPresetOf(stored);

            if (preset) state.indicatorPreset = presetDraftOf(preset);
        }
    }

    const trigger: Record<string, unknown> = isRecord(alert.trigger)
        ? alert.trigger
        : {};

    for (const spec of triggerFieldsFor(alert.type)) {
        const text = fieldText(spec, trigger[spec.name]);

        if (typeof text === "string") state.trigger[spec.name] = text;

        const raw = trigger[spec.name];

        if (spec.kind === "datetime" && typeof raw === "string") {
            state.storedTriggerInstants ??= {};

            state.storedTriggerInstants[spec.name] = raw;
        }
    }

    const window = trigger.active_window;

    if (
        isRecord(window)
        && (window.type === "weekly" || window.type === "every")
    ) {
        state.window = {
            activeDurationSeconds:
                window.active_duration_seconds === undefined
                    ? ""
                    : String(window.active_duration_seconds),
            anchorAt:
                typeof window.anchor_at === "string"
                    ? localDateTimeOf(window.anchor_at)
                    : "",
            days: Array.isArray(window.days) ? window.days.map(String) : [],
            from: typeof window.from === "string" ? window.from : "",
            interval:
                window.interval === undefined ? "" : String(window.interval),
            timezone:
                typeof window.timezone === "string" ? window.timezone : "",
            to: typeof window.to === "string" ? window.to : "",
            type: window.type,
            unit: typeof window.unit === "string" ? window.unit : "",
        };
    }

    if (isRecord(window) && typeof window.anchor_at === "string") {
        state.storedTriggerInstants ??= {};

        state.storedTriggerInstants.anchor_at = window.anchor_at;
    }

    state.webhookIds = alert.webhook_ids.join("\n");

    state.externalUserId = alert.external_user_id ?? "";

    state.clientReferenceId = duplicate
        ? ""
        : (alert.client_reference_id ?? "");

    state.metadata = Object.entries(
        isRecord(alert.metadata) ? alert.metadata : {},
    ).map(([key, value]) => ({
        key,
        type:
            value === null
                ? "null"
                : typeof value === "number"
                    ? "number"
                    : typeof value === "boolean"
                        ? "boolean"
                        : "string",
        value: value === null ? "" : String(value),
    }));

    return state;
}

/**
 * The pre-filled form of `/alerts/new?type=&symbol=` (A4's entry points): the symbol in the type's company field.
 * `version` (a script version id, "Create alert from this version") makes it a `script` alert of that version;
 * `template` (a template key, "Use template") an `indicator` alert of that built-in template.
 */
export function prefilledForm(
    type: AlertType | undefined,
    symbol: string | undefined,
    {
        series,
        template,
        version,
    }: { template?: string; version?: string; series?: string } = {},
): AlertFormState {
    const state = emptyAlertForm(
        version ? "script" : template ? "indicator" : type,
    );

    if (version) state.condition.script_version_id = version;
    else if (template) state.template = { inputs: {}, key: template };

    if (state.type === "macro" && isMacroSeries(series)) {
        state.condition.macro_series_ids = [series];

        state.condition.macro_families = [MACRO_ALERT_SERIES[series].family];
    }

    if (!symbol) return state;

    const names = CONDITION_FIELDS[state.type].map(spec => spec.name);

    if (names.includes("symbols")) state.condition.symbols = symbol;
    else if (names.includes("symbol")) state.condition.symbol = symbol;

    return state;
}

export type DiscoveryAlertPrefillInput = {
    condition: Readonly<Record<string, unknown>>;
    explicitSubjects: boolean;
    type: AlertType;
};

/**
 * Hydrate an `AlertFormState` from a validated discovery alert prefill, preserving the entire condition and
 * explicitly rejecting empty explicit subject sets BEFORE `activeAlertSubjects` can default to `"all"`.
 */
export function prefilledDiscoveryAlertForm(
    prefill: DiscoveryAlertPrefillInput,
): { ok: false; reason: string } | { ok: true; state: AlertFormState } {
    const state = emptyAlertForm(prefill.type);

    state.condition = {};

    const source = prefill.condition;

    for (const spec of CONDITION_FIELDS[prefill.type]) {
        const value = source[spec.name];

        if (value === undefined || value === null) continue;

        const literalList = spec.name === "keywords" || spec.name === "relationships";

        const draftValue = literalList && Array.isArray(value)
            ? value.map(String)
            : fieldText(spec, value);

        if (draftValue !== undefined) state.condition[spec.name] = draftValue;
    }

    const subjects = subjectEntriesOf(state.condition);

    if (prefill.explicitSubjects && subjects.length === 0) {
        return {
            ok: false,
            reason: "Explicit company selection cannot be empty; refused to prevent falling back to all companies.",
        };
    }

    state.subjects = subjects;

    if (prefill.type === "filing") {
        state.filingScope = prefill.explicitSubjects ? "chosen" : "all";
    }
    else if (prefill.type === "earnings_call") {
        state.earningsScope = prefill.explicitSubjects ? "chosen" : "all";
    }

    return { ok: true, state };
}

// ── API errors → fields ──────────────────────────────────────────────────────────────────────────────────────────

// `type` and `version` have no editable field (fixed on edit, sent by the form): their problems go under `form`.
const TOP_LEVEL_KEYS = new Set([
    "client_reference_id",
    "external_user_id",
    "metadata",
    "webhook_ids",
]);

/** The form key a problem `param` names (`condition.rules.0.value` → `condition.rules`); null = no field of the form. */
export function fieldKeyOf(param: null | string | undefined): null | string {
    if (!param) return null;

    const parts = param.split(".");

    if (parts[0] === "condition" || parts[0] === "trigger") {
        if (parts[1] === "template" || parts[1] === "active_window")
            return parts.slice(0, parts[2] === "inputs" ? 4 : 2).join(".");

        return parts.length > 1
            ? `${parts[0]}.${parts[1].replace(/\[\d+\]$/, "")}`
            : parts[0];
    }

    const top = parts[0].replace(/\[\d+\]$/, "");

    return TOP_LEVEL_KEYS.has(top) ? top : null;
}

/**
 * A problem answer on a form's fields (`param` and every `errors[]` entry, joined per field); `keyOf` names the field
 * of a `param` (null = none: the problem goes under `form`). Shared by the alert form and A4's end-user / script forms.
 */
export function problemFieldErrors(
    error: ApiRequestError,
    keyOf: (param: null | string | undefined) => null | string,
): Record<string, string> {
    const out: Record<string, string> = {};

    for (const problem of paramProblemsOf(error)) {
        const key = keyOf(problem.param) ?? "form";

        const text = paramProblemText(problem);

        out[key] = out[key] ? `${out[key]} ${text}` : text;
    }

    return out;
}

/**
 * A 400's problems on the form's fields (`param` and every `errors[]` entry); what names no field goes under `form`.
 */
export function fieldErrorsOf(error: ApiRequestError): FieldErrors {
    return problemFieldErrors(error, fieldKeyOf);
}
