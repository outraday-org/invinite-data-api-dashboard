import type { ApiRequestError } from "@/lib/api/errors";
import type {
    Alert,
    AlertActiveWindow,
    AlertConditionField,
    AlertTemplate,
    AlertType,
    CreateAlertRequest,
    JsonValue,
    UpdateAlertRequest,
} from "@/lib/api/types";

import {
    ALERT_TYPE_FIELDS,
    MACRO_ALERT_SERIES,
} from "@/lib/api/operations.gen";
import { isRecord } from "@/lib/guards";

import type { FieldSpec, TriggerScalarField } from "./condition-fields";
import type { AlertSubjectEntry } from "./subject-selection-state";

import {
    createValidator,
    fieldValidator,
    isCreateAlertRequest,
} from "./alert-contract";
import {
    ACTIVE_WINDOW_DAYS,
    CONDITION_FIELDS,
    INDICATOR_STRUCTURED_FIELDS,
    triggerFieldsFor,
} from "./condition-fields";
import { ALERT_TYPE_INFO } from "./labels";
import {
    isMacroSeries,
    MACRO_OPERATOR_LABELS,
    readMacroThreshold,
    thresholdFields,
} from "./macro-condition";
import {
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

export type AlertFormState = {
    /** Primary targets survive type changes independently of per-type condition fields. */
    subjects?: Array<AlertSubjectEntry>;
    subjectDraft?: string;
    /** A draft-only choice. Until selected, saved and prefilled identities determine the initial scope. */
    filingScope?: "all" | "chosen";
    clientReferenceId: string;
    condition: Partial<Record<AlertConditionField, FieldText>>;
    /** Webhook ids, one per line or comma (A3 replaces the text with its picker). */
    webhookIds: string;
    externalUserId: string;
    /** `indicator`: a built-in template, or a structured condition + filters. */
    indicatorMode: "structured" | "template";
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
                : {},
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
export type FieldErrors = Record<string, string>;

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
export function instantOf(text: string): null | string {
    const date = new Date(text);

    return Number.isNaN(date.getTime()) ? null : date.toISOString();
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

const clockOf = (minutes: number) =>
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
export function readField(spec: FieldSpec, raw: FieldText | undefined): Read {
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

            const iso = instantOf(text);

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
        const iso = instantOf(window.anchorAt.trim());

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

    const enabled = state.type !== "macro" && filingScope !== "all";

    return {
        draft: enabled ? state.subjectDraft : undefined,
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
        subjects: filingScope === "chosen" ? subjectEntriesPendingVerification(subjects, false) : subjects,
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

    const filtered = CONDITION_FIELDS.filing.some((field) => {
        if (field.name !== "form_types" && field.name !== "form_categories" && field.name !== "items") return false;

        const parsed = readField(field, state.condition[field.name]);

        return "value" in parsed
            && Array.isArray(parsed.value)
            && parsed.value.some(value => typeof value === "string" && value.trim().length > 0);
    });

    return filtered ? undefined : "To watch all companies, choose a form type, category or 8-K item.";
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
                    || (entry.subject
                        && ["commodity", "crypto"].includes(entry.subject.kind)))
                ? (entry.subject?.symbol ?? entry.input.value)
                : entry.input.value;

        if (
            fields.some(field => field.name === "asset_class")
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
    const scopeError = filingScopeErrorOf(state, selection);

    if (!selection.enabled) return scopeError ? { "condition.subjects": scopeError } : {};

    const entries = state.subjects === undefined ? [] : selection.entries;

    const context = {
        event:
            typeof state.condition.event === "string"
                ? state.condition.event
                : undefined,
        type: state.type,
        volumeMode:
            typeof state.condition.mode === "string"
                ? state.condition.mode
                : undefined,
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

/** The condition / trigger / references of a form, with a message per field that cannot be read. */
function readForm(
    state: AlertFormState,
    templates: ReadonlyArray<AlertTemplate>,
) {
    const errors: FieldErrors = subjectErrorsOf(state);

    const subjectCondition = conditionWithSubjects(state);

    const condition: Record<string, JsonValue> = {};

    for (const spec of CONDITION_FIELDS[state.type]) {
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

        const read = readField(spec, subjectCondition[spec.name]);

        if ("error" in read) errors[`condition.${spec.name}`] = read.error;
        else if (read.value !== undefined) condition[spec.name] = read.value;
        else if (spec.required)
            errors[`condition.${spec.name}`]
                = `Required for ${ALERT_TYPE_INFO[state.type].label}.`;
    }

    const trigger: Record<string, JsonValue> = {};

    for (const spec of triggerFieldsFor(state.type)) {
        const read = readField(spec, state.trigger[spec.name]);

        if ("error" in read) errors[`trigger.${spec.name}`] = read.error;
        else if (read.value !== undefined) trigger[spec.name] = read.value;
    }

    const window = windowOf(state.window, errors);

    if (window) trigger.active_window = window;

    const webhookIds = listOf(state.webhookIds);

    if (webhookIds.length > 10)
        errors.webhook_ids = "At most 10 webhooks.";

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

    return { condition, errors, metadata, trigger, webhookIds };
}

/** The body of `POST /v1/alerts` (only what is set), or the field errors. */
export function toCreateBody(
    state: AlertFormState,
    templates: ReadonlyArray<AlertTemplate> = [],
): { body: CreateAlertRequest | null; errors: FieldErrors } {
    const { condition, errors, metadata, trigger, webhookIds } = readForm(
        state,
        templates,
    );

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

/**
 * The body of `PATCH /v1/alerts/{id}`: the whole condition, trigger, webhooks and metadata as the form holds them
 * (an emptied reference is sent as null = cleared), and `version` = the version the form was loaded at (a 409
 * `conflict` when the alert changed since). The stored type accompanies the condition so the API can select its typed variant.
 */
export function toUpdateBody(
    state: AlertFormState,
    version: number,
    templates: ReadonlyArray<AlertTemplate> = [],
): { body: null | UpdateAlertRequest; errors: FieldErrors } {
    const { body, errors } = toCreateBody(state, templates);

    if (!body) return { body: null, errors };

    return {
        body: {
            ...body,
            client_reference_id: state.clientReferenceId || null,
            external_user_id: state.externalUserId || null,
            metadata: body.metadata ?? {},
            trigger: body.trigger ?? {},
            version,
            webhook_ids: body.webhook_ids ?? [],
        },
        errors,
    };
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

    const nextState: AlertFormState = {
        ...state,
        condition: { ...emptyAlertForm(type).condition, ...condition },
        indicatorMode: "template",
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

        const text = fieldText(spec, stored[spec.name]);

        if (text !== undefined) state.condition[spec.name] = text;
    }

    if (alert.type === "indicator")
        state.indicatorMode
            = stored.condition !== undefined && stored.template === undefined
                ? "structured"
                : "template";

    const trigger: Record<string, unknown> = isRecord(alert.trigger)
        ? alert.trigger
        : {};

    for (const spec of triggerFieldsFor(alert.type)) {
        const text = fieldText(spec, trigger[spec.name]);

        if (typeof text === "string") state.trigger[spec.name] = text;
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
): FieldErrors {
    const out: FieldErrors = {};

    const problems = error.body.errors?.length
        ? error.body.errors
        : [
                {
                    code: error.code,
                    detail: error.message,
                    param: error.body.param ?? null,
                },
            ];

    for (const problem of problems) {
        const key = keyOf(problem.param) ?? "form";

        out[key] = out[key] ? `${out[key]} ${problem.detail}` : problem.detail;
    }

    return out;
}

/**
 * A 400's problems on the form's fields (`param` and every `errors[]` entry); what names no field goes under `form`.
 */
export function fieldErrorsOf(error: ApiRequestError): FieldErrors {
    return problemFieldErrors(error, fieldKeyOf);
}
