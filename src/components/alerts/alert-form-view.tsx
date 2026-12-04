import { Popover } from "@base-ui/react/popover";
import { ChevronDownIcon, ChevronRightIcon, InfoIcon } from "lucide-react";
import * as React from "react";

import type {
    ScriptOptions,
    WebhookOptions,
} from "@/components/alerts/alert-form-pickers";
import type { AlertUserOption } from "@/components/alerts/alert-user-picker";
import type { MacroAccess } from "@/components/macro/macro-availability";
import type {
    ActiveWindowState,
    AlertFormState,
    FieldErrors,
    FieldText,
} from "@/lib/alerts/alert-form";
import type {
    ConditionFieldSpec,
    FieldSpec,
    TriggerScalarField,
} from "@/lib/alerts/condition-fields";
import type { AlertDefaultContext } from "@/lib/alerts/effective-defaults";
import type { AlertSubjectLookup } from "@/lib/alerts/subject-lookup";
import type {
    AlertConditionField,
    AlertTemplate,
    AlertType,
} from "@/lib/api/types";

import {
    CatalogConditionPicker,
    declaredInputsOf,
    ScriptAlertIdsPicker,
    ScriptInputsFields,
    ScriptVersionPicker,
    versionAlertIdsOf,
    WebhookPicker,
} from "@/components/alerts/alert-form-pickers";
import {
    AlertStructuredValue,
    structuredTextValue,
} from "@/components/alerts/alert-structured-value";
import { AlertUserPicker } from "@/components/alerts/alert-user-picker";
import { MacroAvailabilityNotice } from "@/components/macro/macro-availability";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    DropdownMultiSelect,
    DropdownSelect,
} from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TokenInput } from "@/components/ui/token-input";
import { subjectErrorsOf, switchAlertType } from "@/lib/alerts/alert-form";
import { alertFormSummaryCard } from "@/lib/alerts/alert-form-summary";
import { personIssuersOf } from "@/lib/alerts/alert-person-options";
import {
    ACTIVE_WINDOW_DAYS,
    ACTIVE_WINDOW_UNITS,
    CONDITION_FIELDS,
    fieldInputControl,
    fieldLabel,
    INDICATOR_STRUCTURED_FIELDS,
    isCatalogConditionField,
    isMacroConditionControl,
    KNOWN_VALUE_CATALOGS,
    personPickerFieldOf,
    resolveAlertFieldControl,
    schemaMember,
    triggerFieldsFor,
    WEEKDAY_LABELS,
} from "@/lib/alerts/condition-fields";
import {
    alertUnsetMeaning,
    effectiveAlertDefault,
    effectiveAlertValue,
} from "@/lib/alerts/effective-defaults";
import {
    ALERT_TYPE_GROUPS,
    ALERT_TYPE_INFO,
    enumWords,
} from "@/lib/alerts/labels";
import {
    PRIMARY_SUBJECT_FIELDS,
    subjectEntriesOf,
} from "@/lib/alerts/subject-selection-state";
import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";
import { cn } from "@/lib/utils";

import { AlertPersonPicker } from "./alert-person-picker";
import { AlertSubjectPicker } from "./alert-subject-picker";
import { AlertTimeZonePicker } from "./alert-time-zone-picker";
import { KnownValuePicker } from "./known-value-picker";
import { MacroConditionFields } from "./macro-condition-fields";

/** The select's value for "not set" (a select item needs a non-empty value). */
const UNSET = "__unset";

const fieldId = (key: string) => `alert-field-${key.replaceAll(".", "-")}`;

/** Kinds that take the full row of the form's 2-column grid (a checkbox group, a JSON block). */
const WIDE_KINDS = new Set<FieldSpec["kind"]>([
    "enum-list",
    "json",
    "weekday-list",
]);

/**
 * One labelled field of the alerts forms (A4's dialogs use it too; ui-redesign task 13): a 14 px label, the control, a
 * 12 px muted help line and the field's error. `helpMode="focus"` (the alert form's fields whose help carries no bound
 * or format) shows the help while the field has focus, on its (i) button, or with an error — otherwise it stays in the
 * DOM as screen-reader text, linked to the control by `aria-describedby` (`${htmlFor}-help`). `wide` = the whole row
 * of the field grid (`col-span-full`, never an implicit column).
 */
export function FieldShell({
    children,
    error,
    help,
    helpMode = "always",
    helpPopover,
    htmlFor,
    label,
    required,
    wide,
}: {
    children: React.ReactNode;
    error?: string;
    help?: React.ReactNode;
    helpMode?: "always" | "focus";
    helpPopover?: React.ReactNode;
    htmlFor?: string;
    label: string;
    required?: boolean;
    wide?: boolean;
}) {
    const [helpOpen, setHelpOpen] = React.useState(false);

    const generatedId = React.useId();

    const helpId = `${htmlFor ?? generatedId}-help`;

    const tucked = helpMode === "focus" && Boolean(help) && !helpPopover;

    return (
        <div
            className={cn(
                "group/field flex min-w-0 flex-col gap-1",
                wide && "col-span-full",
            )}
            data-field={htmlFor}
        >
            <div className="flex min-h-5 items-center gap-1">
                {htmlFor
                    ? (
                            <label className="text-sm font-medium" htmlFor={htmlFor}>
                                {label}
                            </label>
                        )
                    : (
                            <span className="text-sm font-medium">{label}</span>
                        )}
                {required && (
                    <span aria-label="Required" className="text-destructive">
                        *
                    </span>
                )}
                {helpPopover && (
                    <Popover.Root>
                        <Popover.Trigger
                            aria-label={`About ${label}`}
                            className="text-muted-foreground hover:text-foreground inline-flex size-5 items-center justify-center rounded-sm max-sm:size-7"
                            type="button"
                        >
                            <InfoIcon className="size-3.5" />
                        </Popover.Trigger>
                        <Popover.Portal>
                            <Popover.Positioner className="z-50" sideOffset={6}>
                                <Popover.Popup
                                    aria-label={`About ${label}`}
                                    className="bg-popover text-popover-foreground max-w-[min(24rem,calc(100vw-2rem))] rounded-lg border p-3 text-sm shadow-md"
                                >
                                    {helpPopover}
                                </Popover.Popup>
                            </Popover.Positioner>
                        </Popover.Portal>
                    </Popover.Root>
                )}
                {tucked && (
                    <button
                        aria-controls={helpId}
                        aria-expanded={helpOpen}
                        aria-label={`About ${label}`}
                        className="text-muted-foreground hover:text-foreground inline-flex size-5 items-center justify-center rounded-sm max-sm:size-7"
                        onClick={() => setHelpOpen(open => !open)}
                        type="button"
                    >
                        <InfoIcon className="size-3.5" />
                    </button>
                )}
            </div>
            {children}
            {help && !helpPopover && (
                <p
                    className={cn(
                        "text-muted-foreground text-xs",
                        tucked
                        && !helpOpen
                        && !error
                        && "sr-only group-focus-within/field:not-sr-only",
                    )}
                    id={helpId}
                >
                    {help}
                </p>
            )}
            {error && (
                <p
                    className="text-destructive text-xs"
                    id={`${htmlFor ?? generatedId}-error`}
                    role="alert"
                >
                    {error}
                </p>
            )}
        </div>
    );
}

function ChoiceSelect({
    disabled = false,
    effectiveValue,
    id,
    label,
    onChange,
    options,
    required,
    unsetLabel = "Any",
    value,
}: {
    required?: boolean;
    id: string;
    label: string;
    onChange: (value: string) => void;
    options: ReadonlyArray<{ label: string; value: string }>;
    value: string;
    effectiveValue?: string;
    unsetLabel?: string;
    disabled?: boolean;
}) {
    const projected = value === "" ? effectiveValue : value;

    const hasDefault = effectiveValue !== undefined;

    const labelledOptions = options.map(option => ({
        ...option,
        label: option.label.replace(/^./u, letter => letter.toUpperCase()),
    }));

    const all
        = !required && !hasDefault
            ? [{ label: unsetLabel, value: UNSET }, ...labelledOptions]
            : labelledOptions;

    const selected
        = projected === undefined || projected === ""
            ? required
                ? undefined
                : UNSET
            : projected;

    return (
        <DropdownSelect
            aria-label={label}
            aria-required={required}
            className="w-fit max-w-full self-start"
            disabled={disabled}
            id={id}
            label={
                selected !== undefined
                && selected !== UNSET
                && !all.some(option => option.value === selected)
                    ? selected
                    : undefined
            }
            onValueChange={next => onChange(next === UNSET ? "" : next)}
            options={all}
            placeholder={`Select ${label.toLowerCase()}`}
            value={selected}
        />
    );
}

function CheckboxGroup({
    label,
    onChange,
    options,
    required,
    value,
}: {
    required?: boolean;
    label: string;
    onChange: (value: Array<string>) => void;
    options: ReadonlyArray<{ label: string; value: string }>;
    value: ReadonlyArray<string>;
}) {
    return (
        <div
            aria-label={label}
            className="flex flex-wrap gap-x-4 gap-y-1.5"
            role="group"
        >
            {options.map(option => (
                <label
                    className="inline-flex items-center gap-1.5 max-sm:min-h-9"
                    key={option.value}
                >
                    <input
                        aria-required={required}
                        checked={value.includes(option.value)}
                        className="size-3.5 accent-primary"
                        onChange={event =>
                            onChange(
                                event.target.checked
                                    ? [...value, option.value]
                                    : value.filter(
                                            item => item !== option.value,
                                        ),
                            )}
                        type="checkbox"
                    />
                    {option.label}
                </label>
            ))}
        </div>
    );
}

const optionList = (values: ReadonlyArray<string> | undefined) =>
    (values ?? []).map(value => ({ label: enumWords(value), value }));

const WEEKDAY_OPTIONS = WEEKDAY_LABELS.map((label, index) => ({
    label,
    value: String(index),
}));

/** A numeric field's bounds as a hint: " (1–90)", " (at least 0)", " (at most 6)"; "" without bounds (pure). */
export function rangeText({ max, min }: Pick<FieldSpec, "max" | "min">) {
    if (min !== undefined && max !== undefined) return ` (${min}–${max})`;

    if (min !== undefined) return ` (at least ${min})`;

    return max === undefined ? "" : ` (at most ${max})`;
}

/**
 * Whether a field's help must stay visible (pure): it carries a bound or a required format — a numeric range, a number
 * in the text ("1–10 digits", "at most 366 days", "HH:MM"), a list's cap, or a JSON / date / time field's shape.
 */
function helpIsPinned(
    spec: Pick<FieldSpec, "help" | "kind" | "max" | "maxItems" | "min">,
) {
    if (
        rangeText(spec) !== ""
        || spec.maxItems !== undefined
        || /\d/.test(spec.help)
    )
        return true;

    return (
        spec.kind === "json"
        || spec.kind === "datetime"
        || spec.kind === "time-of-day"
        || spec.kind === "int-list"
    );
}

/** One field's editor by its kind (the field map's `FieldSpec`). */
export function FieldInput({
    alertType = "filing",
    defaultContext = {},
    error,
    fieldKey,
    onChange,
    schema,
    spec,
    value,
}: {
    schema?: unknown;
    alertType?: AlertType;
    defaultContext?: AlertDefaultContext;
    error?: string;
    fieldKey: string;
    onChange: (value: FieldText) => void;
    spec: FieldSpec;
    value: FieldText | undefined;
}) {
    const id = fieldId(fieldKey);

    const helpId = `${id}-help`;

    const text = typeof value === "string" ? value : "";

    const dynamicallyRequired
        = spec.required
            || (alertType === "price_reminder"
                && fieldKey === "condition.time_of_day_minutes"
                && ["daily", "weekly"].includes(String(defaultContext.frequency)));

    const effective = effectiveAlertValue(
        alertType,
        fieldKey,
        text,
        { default: spec.defaultValue, required: dynamicallyRequired },
        defaultContext,
    );

    const projectedDefault = effectiveAlertDefault(
        alertType,
        fieldKey,
        { default: spec.defaultValue, required: dynamicallyRequired },
        defaultContext,
    );

    const defaultChoice
        = typeof projectedDefault === "string"
            || typeof projectedDefault === "number"
            || typeof projectedDefault === "boolean"
            ? String(projectedDefault)
            : undefined;

    const effectiveText
        = typeof effective === "string"
            || typeof effective === "number"
            || typeof effective === "boolean"
            ? String(effective)
            : undefined;

    const unsetMeaning = text === "" ? alertUnsetMeaning(fieldKey) : undefined;

    const onceInapplicable
        = defaultContext.triggerMode === "once"
            && ["trigger.cooldown_seconds", "trigger.max_fires"].includes(fieldKey);

    const sessionInapplicable
        = alertType === "volume_spike"
            && defaultContext.volumeMode === "session"
            && [
                "condition.baseline_mode",
                "condition.interval",
                "condition.lookback_bars",
                "condition.price_direction",
            ].includes(fieldKey);

    const meaningLabel = onceInapplicable
        ? "Not applicable for Once"
        : sessionInapplicable
            ? "Not applicable for Session"
            : unsetMeaning === "unlimited"
                ? "Unlimited"
                : unsetMeaning === "never_expires"
                    ? "No expiry"
                    : unsetMeaning === "starts_immediately"
                        ? "Starts immediately"
                        : unsetMeaning === "not_paused"
                            ? "Not paused"
                            : unsetMeaning === "always_active"
                                ? "Always active"
                                : unsetMeaning === "no_additional_minimum"
                                    ? "No additional minimum"
                                    : undefined;

    const picked = Array.isArray(value) ? value : [];

    const numeric
        = spec.kind === "integer"
            || spec.kind === "number"
            || spec.kind === "int-list";

    const range = numeric ? rangeText(spec) : "";

    const grouped
        = (spec.kind === "enum-list" && (spec.options?.length ?? 0) <= 8)
            || spec.kind === "weekday-list" || spec.kind === "json";

    const invalid = error ? true : undefined;

    let input: React.ReactNode;

    switch (fieldInputControl(spec, fieldKey)) {
        case "checkbox-group": {
            input = (
                <CheckboxGroup
                    label={spec.label}
                    onChange={onChange}
                    options={optionList(spec.options)}
                    required={dynamicallyRequired}
                    value={picked}
                />
            );

            break;
        }

        case "choice-select": {
            input = (
                <ChoiceSelect
                    disabled={sessionInapplicable && text === ""}
                    effectiveValue={defaultChoice}
                    id={id}
                    label={spec.label}
                    onChange={onChange}
                    options={optionList(spec.options)}
                    required={dynamicallyRequired}
                    unsetLabel={
                        sessionInapplicable
                            ? "Not applicable for Session"
                            : fieldKey === "condition.asset_class"
                                ? "Automatic (stock first, then crypto)"
                                : "Any"
                    }
                    value={text}
                />
            );

            break;
        }

        case "datetime-input": {
            input = (
                <Input
                    aria-describedby={helpId}
                    aria-invalid={invalid}
                    aria-required={dynamicallyRequired}
                    id={id}
                    onChange={event => onChange(event.target.value)}
                    step="0.001"
                    type="datetime-local"
                    value={text}
                />
            );

            break;
        }

        case "known-value-picker": {
            input = (
                <KnownValuePicker
                    catalog={KNOWN_VALUE_CATALOGS[fieldKey.replace(/^condition\./u, "")]}
                    describedBy={`${helpId}${error ? ` ${id}-error` : ""}`}
                    id={id}
                    invalid={invalid}
                    known={spec.known ?? []}
                    label={spec.label}
                    onChange={onChange}
                    required={dynamicallyRequired}
                    value={text}
                />
            );

            break;
        }

        case "multi-select": {
            input = (
                <DropdownMultiSelect
                    aria-describedby={`${helpId}${error ? ` ${id}-error` : ""}`}
                    aria-invalid={invalid}
                    aria-label={spec.label}
                    aria-required={dynamicallyRequired}
                    className="w-fit max-w-full self-start"
                    id={id}
                    onValueChange={onChange}
                    options={optionList(spec.options)}
                    placeholder="Choose values"
                    searchable
                    value={picked}
                />
            );

            break;
        }

        case "structured": {
            const requiredId = dynamicallyRequired ? `${id}-required` : undefined;

            input = (
                <div aria-describedby={requiredId} aria-label={spec.label} role="group">
                    {requiredId && <span className="sr-only" id={requiredId}>Required</span>}
                    <AlertStructuredValue
                        alertType={alertType}
                        context={defaultContext}
                        id={id}
                        label={spec.label}
                        onChange={next =>
                            onChange(
                                next === undefined ? "" : JSON.stringify(next),
                            )}
                        path={fieldKey}
                        required={dynamicallyRequired}
                        schema={schema}
                        value={structuredTextValue(text)}
                    />
                </div>
            );

            break;
        }

        case "time-input": {
            input = (
                <Input
                    aria-describedby={helpId}
                    aria-invalid={invalid}
                    aria-required={dynamicallyRequired}
                    id={id}
                    onChange={event => onChange(event.target.value)}
                    type="time"
                    value={
                        text
                        || (typeof effective === "number"
                            ? `${String(Math.floor(effective / 60)).padStart(2, "0")}:${String(effective % 60).padStart(2, "0")}`
                            : "")
                    }
                />
            );

            break;
        }

        case "timezone-picker": {
            input = (
                <AlertTimeZonePicker
                    aria-describedby={helpId}
                    aria-invalid={invalid}
                    effectiveDefault={
                        typeof projectedDefault === "string"
                            ? projectedDefault
                            : undefined
                    }
                    id={id}
                    onChange={onChange}
                    required={dynamicallyRequired}
                    value={text}
                />
            );

            break;
        }

        case "token-input": {
            // The chips read and write the very text the model splits (`alert-form.ts` unchanged): a new line between
            // keywords (they may hold spaces), ", " elsewhere — as `fieldText` writes a stored list.
            input = (
                <TokenInput
                    aria-describedby={helpId}
                    aria-invalid={invalid}
                    aria-required={dynamicallyRequired}
                    id={id}
                    joiner={spec.splitOnCommasOnly ? "\n" : ", "}
                    onChange={onChange}
                    placeholder={
                        spec.splitOnCommasOnly
                            ? "Type, then comma or Enter"
                            : "Type, then space, comma or Enter"
                    }
                    separators={
                        spec.splitOnCommasOnly ? "commas" : "commas-and-spaces"
                    }
                    value={text}
                />
            );

            break;
        }

        case "weekday-checkboxes": {
            input = (
                <CheckboxGroup
                    label={spec.label}
                    onChange={onChange}
                    options={WEEKDAY_OPTIONS}
                    required={dynamicallyRequired}
                    value={picked}
                />
            );

            break;
        }

        case "weekday-select": {
            input = (
                <ChoiceSelect
                    disabled={sessionInapplicable && text === ""}
                    effectiveValue={defaultChoice}
                    id={id}
                    label={spec.label}
                    onChange={onChange}
                    options={WEEKDAY_OPTIONS}
                    required={dynamicallyRequired}
                    unsetLabel={
                        sessionInapplicable
                            ? "Not applicable for Session"
                            : fieldKey === "condition.asset_class"
                                ? "Automatic (stock first, then crypto)"
                                : "Any"
                    }
                    value={text}
                />
            );

            break;
        }

        case "yes-no-select": {
            input = (
                <ChoiceSelect
                    disabled={sessionInapplicable && text === ""}
                    effectiveValue={defaultChoice}
                    id={id}
                    label={spec.label}
                    onChange={onChange}
                    options={[
                        { label: "Yes", value: "true" },
                        { label: "No", value: "false" },
                    ]}
                    required={dynamicallyRequired}
                    unsetLabel={
                        sessionInapplicable
                            ? "Not applicable for Session"
                            : fieldKey === "condition.asset_class"
                                ? "Automatic (stock first, then crypto)"
                                : "Any"
                    }
                    value={text}
                />
            );

            break;
        }

        // "number-input" | "text-input"
        default: {
            input = (
                <Input
                    aria-describedby={helpId}
                    aria-invalid={invalid}
                    aria-required={dynamicallyRequired}
                    disabled={
                        (onceInapplicable || sessionInapplicable) && text === ""
                    }
                    id={id}
                    inputMode={numeric ? "decimal" : undefined}
                    onChange={event => onChange(event.target.value)}
                    placeholder={
                        effectiveText
                        ?? meaningLabel
                        ?? (fieldKey === "trigger.cooldown_bars"
                            ? "No additional bar cooldown"
                            : spec.kind === "int-list"
                                ? "Comma list"
                                : undefined)
                    }
                    value={text}
                />
            );
        }
    }

    return (
        <FieldShell
            error={error}
            help={`${spec.help}${range}`}
            helpMode={helpIsPinned(spec) ? "always" : "focus"}
            helpPopover={
                fieldKey === "condition.stage" && alertType === "filing"
                    ? (
                            <div className="flex flex-col gap-2">
                                <p>
                                    <strong>Detected</strong>
                                    {" "}
                                    is the default. It fires
                                    when the SEC feed first detects the filing, before
                                    processing, across the whole market.
                                </p>
                                <p>
                                    <strong>Processed</strong>
                                    {" "}
                                    waits until Invinite has
                                    processed the filing. It is available only for
                                    filings covered by that processing.
                                </p>
                            </div>
                        )
                    : undefined
            }
            htmlFor={grouped ? undefined : id}
            label={spec.label}
            required={dynamicallyRequired}
            wide={WIDE_KINDS.has(spec.kind)}
        >
            {input}
            {spec.kind === "datetime" && meaningLabel && (
                <p className="text-muted-foreground text-xs">{meaningLabel}</p>
            )}
        </FieldShell>
    );
}

/** The indicator template picker: one of `listAlertTemplates`, its description and fidelity, a field per input. */
function TemplatePicker({
    errors,
    onChange,
    state,
    templates,
}: {
    errors: FieldErrors;
    onChange: (template: AlertFormState["template"]) => void;
    state: AlertFormState["template"];
    templates: TemplatesState;
}) {
    const template = templates.data.find(item => item.key === state.key);

    return (
        <div className="col-span-full flex flex-col gap-3">
            <FieldShell
                error={
                    errors["condition.template"]
                    ?? (templates.error
                        ? "The templates could not be loaded; type the key."
                        : undefined)
                }
                help="A built-in indicator template (GET /v1/alert-templates)."
                htmlFor={fieldId("condition.template")}
                label="Template"
            >
                {templates.data.length > 0
                    ? (
                            <ChoiceSelect
                                id={fieldId("condition.template")}
                                label="Template"
                                onChange={key => onChange({ inputs: {}, key })}
                                options={templates.data.map(item => ({
                                    label: `${item.title} (${item.key})`,
                                    value: item.key,
                                }))}
                                value={state.key}
                            />
                        )
                    : (
                            <Input
                                disabled={templates.isLoading}
                                id={fieldId("condition.template")}
                                onChange={event =>
                                    onChange({ ...state, key: event.target.value })}
                                placeholder={
                                    templates.isLoading
                                        ? "Loading templates…"
                                        : "rsi-cross"
                                }
                                value={state.key}
                            />
                        )}
            </FieldShell>
            {template && (
                <div className="flex flex-col gap-3 rounded-lg border p-3">
                    <p className="text-sm">
                        {template.description}
                        {" "}
                        <Badge
                            title={
                                template.fidelity === "exact"
                                    ? "Its state restores from a snapshot after a restart"
                                    : "It warms up from history again after a restart"
                            }
                            variant="outline"
                        >
                            {`Fidelity: ${template.fidelity}`}
                        </Badge>
                    </p>
                    <div className="grid min-w-0 gap-4 @min-[28rem]/alert-fields:grid-cols-2">
                        {template.inputs.map(input => (
                            <FieldInput
                                error={
                                    errors[
                                        `condition.template.inputs.${input.name}`
                                    ]
                                }
                                fieldKey={`condition.template.inputs.${input.name}`}
                                key={input.name}
                                onChange={value =>
                                    onChange({
                                        ...state,
                                        inputs: {
                                            ...state.inputs,
                                            [input.name]:
                                                typeof value === "string"
                                                    ? value
                                                    : value.join(","),
                                        },
                                    })}
                                spec={{
                                    defaultValue: input.default,
                                    help: `Default ${String(input.default)}.`,
                                    kind:
                                        input.kind === "bool"
                                            ? "boolean"
                                            : input.kind === "enum"
                                                ? "enum"
                                                : input.kind === "int"
                                                    ? "integer"
                                                    : "number",
                                    label: input.title,
                                    max: input.max,
                                    min: input.min,
                                    options: input.options,
                                }}
                                value={state.inputs[input.name] ?? ""}
                            />
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

function ActiveWindowFields({
    errors,
    onChange,
    window,
}: {
    errors: FieldErrors;
    onChange: (window: ActiveWindowState) => void;
    window: ActiveWindowState;
}) {
    const set = (patch: Partial<ActiveWindowState>) =>
        onChange({ ...window, ...patch });

    return (
        <div className="col-span-full flex flex-col gap-4">
            <FieldShell
                help="Fires only inside this window: weekly (days + from / to in a time zone) or every (an anchor, an interval and a duration)."
                helpMode="focus"
                htmlFor={fieldId("trigger.active_window")}
                label="Active window"
            >
                <ChoiceSelect
                    id={fieldId("trigger.active_window")}
                    label="Active window"
                    onChange={type =>
                        set({ type: type as ActiveWindowState["type"] })}
                    options={[
                        { label: "Weekly", value: "weekly" },
                        { label: "Recurring interval", value: "every" },
                    ]}
                    unsetLabel="Always active"
                    value={window.type}
                />
            </FieldShell>
            {window.type === "weekly" && (
                <div className="grid min-w-0 gap-4 @min-[28rem]/alert-fields:grid-cols-2">
                    <FieldShell label="Days" wide>
                        <CheckboxGroup
                            label="Window days"
                            onChange={days => set({ days })}
                            options={ACTIVE_WINDOW_DAYS.map(day => ({
                                label: day,
                                value: day,
                            }))}
                            value={window.days}
                        />
                    </FieldShell>
                    <FieldShell
                        help="HH:MM, 24 h."
                        htmlFor={fieldId("trigger.active_window.from")}
                        label="From"
                    >
                        <Input
                            id={fieldId("trigger.active_window.from")}
                            onChange={event =>
                                set({ from: event.target.value })}
                            type="time"
                            value={window.from}
                        />
                    </FieldShell>
                    <FieldShell
                        help="HH:MM, 24 h."
                        htmlFor={fieldId("trigger.active_window.to")}
                        label="To"
                    >
                        <Input
                            id={fieldId("trigger.active_window.to")}
                            onChange={event =>
                                set({ to: event.target.value })}
                            type="time"
                            value={window.to}
                        />
                    </FieldShell>
                    <FieldShell
                        help="IANA time zone, e.g. America/New_York."
                        htmlFor={fieldId("trigger.active_window.timezone")}
                        label="Time zone"
                    >
                        <AlertTimeZonePicker
                            id={fieldId("trigger.active_window.timezone")}
                            onChange={timezone => set({ timezone })}
                            required
                            value={window.timezone}
                        />
                    </FieldShell>
                </div>
            )}
            {window.type === "every" && (
                <div className="grid min-w-0 gap-4 @min-[28rem]/alert-fields:grid-cols-2">
                    <FieldShell
                        error={errors["trigger.active_window.anchor_at"]}
                        help="Start of the first window."
                        htmlFor={fieldId("trigger.active_window.anchor_at")}
                        label="Anchor"
                    >
                        <Input
                            id={fieldId("trigger.active_window.anchor_at")}
                            onChange={event =>
                                set({ anchorAt: event.target.value })}
                            type="datetime-local"
                            value={window.anchorAt}
                        />
                    </FieldShell>
                    <FieldShell
                        error={errors["trigger.active_window.interval"]}
                        help="Windows repeat every N units."
                        htmlFor={fieldId("trigger.active_window.interval")}
                        label="Every"
                    >
                        <Input
                            id={fieldId("trigger.active_window.interval")}
                            inputMode="numeric"
                            onChange={event =>
                                set({ interval: event.target.value })}
                            value={window.interval}
                        />
                    </FieldShell>
                    <FieldShell
                        htmlFor={fieldId("trigger.active_window.unit")}
                        label="Unit"
                    >
                        <ChoiceSelect
                            id={fieldId("trigger.active_window.unit")}
                            label="Unit"
                            onChange={unit => set({ unit })}
                            options={optionList(ACTIVE_WINDOW_UNITS)}
                            required
                            value={window.unit}
                        />
                    </FieldShell>
                    <FieldShell
                        error={
                            errors[
                                "trigger.active_window.active_duration_seconds"
                            ]
                        }
                        help="Window length, at least 60 s."
                        htmlFor={fieldId(
                            "trigger.active_window.active_duration_seconds",
                        )}
                        label="Duration (seconds)"
                    >
                        <Input
                            id={fieldId(
                                "trigger.active_window.active_duration_seconds",
                            )}
                            inputMode="numeric"
                            onChange={event =>
                                set({
                                    activeDurationSeconds: event.target.value,
                                })}
                            value={window.activeDurationSeconds}
                        />
                    </FieldShell>
                </div>
            )}
            {errors["trigger.active_window"] && (
                <p className="text-destructive text-xs" role="alert">
                    {errors["trigger.active_window"]}
                </p>
            )}
        </div>
    );
}

function TypePicker({
    disabled,
    macroAvailable,
    onChange,
    type,
}: {
    macroAvailable: boolean;
    disabled: boolean;
    onChange: (type: AlertType) => void;
    type: AlertType;
}) {
    return (
        <FieldShell
            help={ALERT_TYPE_INFO[type].summary}
            htmlFor={fieldId("type")}
            label="Type"
        >
            <DropdownSelect
                aria-label="Alert type"
                className="w-fit max-w-full self-start"
                disabled={disabled}
                groups={ALERT_TYPE_GROUPS.filter(
                    group => macroAvailable || !group.types.includes("macro"),
                ).map(group => ({
                    label: group.label,
                    options: group.types.map(item => ({
                        label: ALERT_TYPE_INFO[item].label,
                        value: item,
                    })),
                }))}
                id={fieldId("type")}
                label={ALERT_TYPE_INFO[type].label}
                onValueChange={onChange}
                value={type}
            />
        </FieldShell>
    );
}

/**
 * Section labels move left at 64rem of available form width, after the summary has moved beside the form at 48rem.
 * Field grids use their own container, so sidebars and the request panel cannot force narrow controls into columns.
 */
function FormSection({
    children,
    title,
}: {
    children: React.ReactNode;
    title: string;
}) {
    const id = React.useId();

    return (
        <section
            aria-labelledby={id}
            className="grid min-w-0 gap-3 border-t pt-4 first:border-t-0 first:pt-0 @min-[64rem]/alert-form:grid-cols-[9rem_minmax(0,1fr)] @min-[64rem]/alert-form:gap-x-6"
            data-slot="form-section"
        >
            <h3 className="text-section @min-[64rem]/alert-form:pt-0.5" id={id}>
                {title}
            </h3>
            <div className="@container/alert-fields flex min-w-0 flex-col gap-4">
                {children}
            </div>
        </section>
    );
}

/** The 2-column field grid of a form section (one column below `md`). */
const FIELD_GRID_CLASS
    = "grid min-w-0 gap-4 @min-[28rem]/alert-fields:grid-cols-2";

/**
 * A "More …" disclosure of rarely used fields: its fields stay mounted (`hidden`), so their labels, errors and the 400
 * mapping (`data-field`) work while it is closed; it opens by itself while a field in it has a value (when the form
 * opens) or an error (`forceOpen`).
 */
function Disclosure({
    children,
    forceOpen,
    initialOpen,
    label,
}: {
    children: React.ReactNode;
    forceOpen: boolean;
    initialOpen: boolean;
    label: string;
}) {
    const [open, setOpen] = React.useState(initialOpen);

    const regionId = React.useId();

    const shown = open || forceOpen;

    return (
        <div className="flex flex-col gap-3" data-slot="form-disclosure">
            <Button
                aria-controls={regionId}
                aria-expanded={shown}
                className="-ml-2 h-auto min-h-7 max-w-full self-start py-1 text-left whitespace-normal"
                onClick={() => setOpen(!shown)}
                size="sm"
                type="button"
                variant="ghost"
            >
                {shown ? <ChevronDownIcon /> : <ChevronRightIcon />}
                {label}
            </Button>
            <div className={FIELD_GRID_CLASS} hidden={!shown} id={regionId}>
                {children}
            </div>
        </div>
    );
}

/**
 * The condition fields kept in "More conditions": rarely used narrowing (a second company key, categories, amendments,
 * stage, baselines, script chains, …). The type's main fields stay in view. A set of the view, not of the field map:
 * `condition-fields.ts` describes the API, this the form's layout.
 */
const MORE_CONDITION_FIELDS: ReadonlySet<AlertConditionField>
    = new Set<AlertConditionField>([
        "alert_ids",
        "amount_change",
        "asset_class",
        "baseline",
        "baseline_mode",
        "cik",
        "ciks",
        "dividend_types",
        "earnings_only",
        "evaluation",
        "filters",
        "form_categories",
        "include_amendments",
        "lookback_bars",
        "mention_delta_rule",
        "min_mentions",
        "minutes_before",
        "nodes",
        "notify_on_date_change",
        "offsets_days",
        "price_direction",
        "reason_codes",
        "series_inputs",
        "sources",
        "speaker_roles",
        "stage",
        "window_minutes",
        "yield_rule",
        "yoy_rules",
    ]);

/** The trigger fields kept in "More trigger options" (with the active window); mode, cooldowns and re-arm stay in view. */
const MORE_TRIGGER_FIELDS: ReadonlySet<TriggerScalarField>
    = new Set<TriggerScalarField>([
        "activate_at",
        "delete_on_expiry",
        "expires_at",
        "max_fires",
        "pause_until",
    ]);

const hasText = (value: FieldText | undefined) =>
    Array.isArray(value)
        ? value.length > 0
        : typeof value === "string" && value.trim() !== "";

/** Whether `errors` names a field under one of `prefixes` (`condition.ciks`, `trigger.active_window.anchor_at`). */
const errorUnder = (errors: FieldErrors, prefixes: ReadonlyArray<string>) =>
    Object.keys(errors).some(key =>
        prefixes.some(
            prefix => key === prefix || key.startsWith(`${prefix}.`),
        ),
    );

export type TemplatesState = {
    data: ReadonlyArray<AlertTemplate>;
    error: unknown;
    isLoading: boolean;
};

/** A single responsive summary card. It moves in the grid instead of duplicating hidden markup. */
function AlertFormSummaryPanel({ state }: { state: AlertFormState }) {
    const summary = alertFormSummaryCard(state);

    return (
        <div
            className="flex min-w-0 flex-col gap-4"
            data-testid="alert-form-summary"
        >
            <div className="flex min-w-0 flex-col gap-1">
                <p
                    className="line-clamp-3 break-words text-base font-medium"
                    data-testid="alert-form-sentence"
                    title={summary.subject}
                >
                    {summary.subject}
                </p>
                <p className="text-muted-foreground text-sm">{summary.type}</p>
            </div>
            <dl className="grid gap-3 border-t pt-3 text-sm">
                <div className="flex flex-col gap-0.5">
                    <dt className="text-muted-foreground text-xs">Frequency</dt>
                    <dd>{summary.frequency}</dd>
                </div>
                <div className="flex flex-col gap-0.5">
                    <dt className="text-muted-foreground text-xs">Delivery</dt>
                    <dd>{summary.delivery}</dd>
                </div>
            </dl>
            {summary.details.length > 0 && (
                <p className="text-muted-foreground line-clamp-4 break-words text-xs leading-relaxed">
                    {summary.details.join(" · ")}
                </p>
            )}
        </div>
    );
}

/**
 * The alert form (pure; `/alerts/new` and `/alerts/$id?edit=true`; ui-redesign task 13): sections named by what they
 * do — "What to watch" (the type: 18 in 8 groups, fixed on edit), "Condition" (the type's main fields from
 * `CONDITION_FIELDS`, list fields as chip inputs, the rest under "More conditions"; the indicator's template or
 * structured condition), "When it fires" (mode, cooldowns, re-arm; "More trigger options"), "Delivery" (webhooks,
 * end user — an existing one suggested —, reference; "Metadata"). Beside it from `xl` the summary: the form in words; below `xl` a disclosure above the actions, which stay pinned to the bottom of the
 * window. Field errors sit under their field (their disclosure opens; the first one is scrolled into view); `notice`
 * above the buttons (a conflict, a quota, the Check result). "Check" = `validate_only` (nothing created).
 */
export function AlertFormView({
    endUserOptions = [],
    errors,
    macroAccess = "available",
    mode,
    notice,
    onCancel,
    onChange,
    onCheck,
    onSubmit,
    pending,
    scriptOptions,
    state,
    subjectLookup,
    templates,
    webhookOptions,
}: {
    subjectLookup?: AlertSubjectLookup;
    /** The webhook picker's data (A4); absent = the id text field. */
    webhookOptions?: WebhookOptions;
    macroAccess?: MacroAccess;
    /** Existing end users suggested for the end-user field (A4: `useAlertUserOptions`). */
    endUserOptions?: ReadonlyArray<AlertUserOption>;
    errors: FieldErrors;
    mode: "create" | "edit";
    notice?: React.ReactNode;
    onCancel?: () => void;
    onChange: (state: AlertFormState) => void;
    onCheck?: () => void;
    onSubmit: () => void;
    pending: { check: boolean; submit: boolean };
    /** The script version picker's data (A4, `script` alerts); absent = the id text field. */
    scriptOptions?: ScriptOptions;
    state: AlertFormState;
    templates: TemplatesState;
}) {
    const formRef = React.useRef<HTMLFormElement>(null);

    // The first error in view after a refused Check / Create (its disclosure is open by then: `forceOpen`).
    React.useEffect(() => {
        if (Object.keys(errors).length === 0) return;

        const first
            = formRef.current?.querySelector<HTMLElement>("[role=\"alert\"]");

        // jsdom has no `scrollIntoView`: read it as optional.
        const target:
            | null
            | Partial<Pick<HTMLElement, "scrollIntoView">>
            | undefined = first?.closest<HTMLElement>("[data-field]");

        target?.scrollIntoView?.({ block: "center" });
    }, [errors]);

    const set = (patch: Partial<AlertFormState>) =>
        onChange({ ...state, ...patch });

    const subjects = state.subjects ?? subjectEntriesOf(state.condition);

    const selectionInvalid
        = Object.keys(subjectErrorsOf({ ...state, subjects })).length > 0;

    const subjectContext = {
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

    const fields: ReadonlyArray<ConditionFieldSpec> = CONDITION_FIELDS[
        state.type
    ].filter((spec) => {
        if (PRIMARY_SUBJECT_FIELDS.has(spec.name)) return false;

        if (state.type !== "indicator") return true;

        return state.indicatorMode === "template"
            ? !INDICATOR_STRUCTURED_FIELDS.includes(spec.name)
            : spec.name !== "template";
    });

    if (state.type === "macro" && macroAccess !== "available")
        return <MacroAvailabilityNotice access={macroAccess} />;

    const busy = pending.check || pending.submit;

    // Each field's editor comes from the one resolver the parity census grades (`resolveAlertFieldControl`).
    const conditionField = (spec: ConditionFieldSpec) => {
        const control = resolveAlertFieldControl(state.type, spec.name);

        if (control === "template-picker")
            return (
                <TemplatePicker
                    errors={errors}
                    key={spec.name}
                    onChange={template => set({ template })}
                    state={state.template}
                    templates={templates}
                />
            );

        if (control === "catalog-picker" && isCatalogConditionField(spec.name)) {
            const selected = state.condition[spec.name];

            return (
                <FieldShell
                    error={errors[`condition.${spec.name}`]}
                    help={spec.help}
                    key={spec.name}
                    label={spec.label}
                    required={spec.required}
                    wide
                >
                    <CatalogConditionPicker
                        codes={spec.options ?? []}
                        field={spec.name}
                        label={spec.label}
                        onChange={value =>
                            set({
                                condition: {
                                    ...state.condition,
                                    [spec.name]: value,
                                },
                            })}
                        required={spec.required}
                        value={Array.isArray(selected) ? selected : []}
                    />
                </FieldShell>
            );
        }

        const text
            = typeof state.condition[spec.name] === "string"
                ? (state.condition[spec.name] as string)
                : "";

        const setText = (value: string) =>
            set({ condition: { ...state.condition, [spec.name]: value } });

        // Task 4: the selected companies' insiders / 13F managers by name; their CIKs are stored, none is typed.
        const personField = control === "person-picker" ? personPickerFieldOf(state.type, spec.name) : null;

        if (personField) {
            const id = fieldId(`condition.${spec.name}`);

            const error = errors[`condition.${spec.name}`];

            return (
                <FieldShell
                    error={error}
                    help={spec.help}
                    htmlFor={id}
                    key={spec.name}
                    label={spec.label}
                    required={spec.required}
                    wide
                >
                    <AlertPersonPicker
                        describedBy={`${id}-help${error ? ` ${id}-error` : ""}`}
                        field={personField}
                        id={id}
                        invalid={Boolean(error)}
                        issuers={personIssuersOf(subjects, personField)}
                        maxItems={spec.maxItems}
                        onChange={setText}
                        required={spec.required}
                        value={text}
                    />
                </FieldShell>
            );
        }

        // A4: the script version from the account's scripts, its declared inputs as fields.
        if (control === "script-version-picker" && scriptOptions) {
            return (
                <FieldShell
                    error={errors["condition.script_version_id"]}
                    help="A compiled version of one of your scripts (Scripts tab)."
                    htmlFor={fieldId("condition.script_version_id")}
                    key={spec.name}
                    label="Script version"
                    required={spec.required}
                    wide
                >
                    <ScriptVersionPicker
                        id={fieldId("condition.script_version_id")}
                        onChange={setText}
                        options={scriptOptions}
                        required={spec.required}
                        value={text}
                    />
                </FieldShell>
            );
        }

        // G9: the picked version's alert ids by title (a stored id it does not list stays removable).
        if (control === "script-alert-ids" && scriptOptions) {
            return (
                <FieldShell
                    error={errors["condition.alert_ids"]}
                    help={spec.help}
                    htmlFor={fieldId("condition.alert_ids")}
                    key={spec.name}
                    label={spec.label}
                    wide
                >
                    <ScriptAlertIdsPicker
                        choices={versionAlertIdsOf(
                            scriptOptions,
                            typeof state.condition.script_version_id === "string"
                                ? state.condition.script_version_id
                                : "",
                        )}
                        id={fieldId("condition.alert_ids")}
                        label={spec.label}
                        onChange={setText}
                        value={text}
                    />
                </FieldShell>
            );
        }

        const declared
            = control === "script-inputs"
                ? declaredInputsOf(
                        scriptOptions,
                        typeof state.condition.script_version_id === "string"
                            ? state.condition.script_version_id
                            : "",
                    )
                : [];

        if (declared.length > 0) {
            return (
                <FieldShell
                    error={errors["condition.inputs"]}
                    help="The inputs the version declares; an empty field keeps its default."
                    key={spec.name}
                    label="Script inputs"
                    wide
                >
                    <ScriptInputsFields
                        inputs={declared}
                        onChange={setText}
                        text={text}
                    />
                </FieldShell>
            );
        }

        return (
            <FieldInput
                alertType={state.type}
                defaultContext={{
                    frequency: state.condition.frequency,
                    rearm: state.trigger.rearm,
                    triggerMode: state.trigger.mode,
                    volumeMode: state.condition.mode,
                }}
                error={errors[`condition.${spec.name}`]}
                fieldKey={`condition.${spec.name}`}
                key={spec.name}
                onChange={value =>
                    set({
                        condition: { ...state.condition, [spec.name]: value },
                    })}
                schema={schemaMember(
                    ALERT_TYPE_FIELDS[state.type].requestSchema,
                    "properties",
                    "condition",
                    "properties",
                    spec.name,
                )}
                spec={spec}
                value={state.condition[spec.name]}
            />
        );
    };

    // The macro fields are drawn together by `MacroConditionFields` (their resolved controls say so).
    const macroEditor = fields.some(spec =>
        isMacroConditionControl(resolveAlertFieldControl(state.type, spec.name)),
    );

    const ownFields = fields.filter(
        spec => !isMacroConditionControl(resolveAlertFieldControl(state.type, spec.name)),
    );

    const mainFields = ownFields.filter(
        spec => !MORE_CONDITION_FIELDS.has(spec.name),
    );

    const moreFields = ownFields.filter(spec =>
        MORE_CONDITION_FIELDS.has(spec.name),
    );

    const triggerFields = triggerFieldsFor(state.type);

    const mainTrigger = triggerFields.filter(
        spec => !MORE_TRIGGER_FIELDS.has(spec.name),
    );

    const moreTrigger = triggerFields.filter(spec =>
        MORE_TRIGGER_FIELDS.has(spec.name),
    );

    const triggerField = (spec: (typeof triggerFields)[number]) => (
        <FieldInput
            alertType={state.type}
            defaultContext={{
                frequency: state.condition.frequency,
                rearm: state.trigger.rearm,
                triggerMode: state.trigger.mode,
                volumeMode: state.condition.mode,
            }}
            error={errors[`trigger.${spec.name}`]}
            fieldKey={`trigger.${spec.name}`}
            key={spec.name}
            onChange={value =>
                set({
                    trigger: {
                        ...state.trigger,
                        [spec.name]:
                            typeof value === "string" ? value : value.join(","),
                    },
                })}
            spec={spec}
            value={state.trigger[spec.name]}
        />
    );

    return (
        <div className="@container/alert-form min-w-0">
            <form
                className="grid min-w-0 gap-6 @min-[48rem]/alert-form:grid-cols-[minmax(0,1fr)_18rem] @min-[48rem]/alert-form:items-start @min-[48rem]/alert-form:gap-8"
                noValidate
                onSubmit={(event) => {
                    event.preventDefault();

                    if (!busy && !selectionInvalid) onSubmit();
                }}
                ref={formRef}
            >
                <div className="flex min-w-0 flex-col gap-4">
                    <FormSection title="What to watch">
                        <TypePicker
                            disabled={mode === "edit"}
                            macroAvailable={macroAccess === "available"}
                            onChange={type =>
                                onChange(switchAlertType(state, type))}
                            type={state.type}
                        />
                        {mode === "edit" && (
                            <p className="text-muted-foreground text-xs">
                                The type of an alert never changes; duplicate it
                                to start from another type.
                            </p>
                        )}
                    </FormSection>
                    <FormSection title="Condition">
                        {(state.type !== "macro"
                            || subjects.length > 0
                            || Boolean(state.subjectDraft?.trim())) && (
                            <AlertSubjectPicker
                                context={subjectContext}
                                draft={state.subjectDraft}
                                entries={subjects}
                                error={
                                    ["condition.symbol", "condition.symbols", "condition.cik", "condition.ciks"]
                                        .map(key => errors[key])
                                        .find(Boolean)
                                }
                                lookup={subjectLookup}
                                market={
                                    typeof state.condition.asset_class
                                    === "string"
                                        ? state.condition.asset_class
                                        : undefined
                                }
                                onChange={(
                                    nextSubjects,
                                    nextDraft,
                                    selectedMarket,
                                ) => {
                                    const selected = nextSubjects[0]?.subject;

                                    const previousSelected
                                        = state.subjects?.[0]?.subject;

                                    const identityChanged
                                        = selected?.key
                                            !== previousSelected?.key
                                            || selected?.kind
                                            !== previousSelected?.kind;

                                    const hasMarket = CONDITION_FIELDS[
                                        state.type
                                    ].some(
                                        field => field.name === "asset_class",
                                    );

                                    const nextCondition
                                        = hasMarket && selectedMarket
                                            ? {
                                                    ...state.condition,
                                                    asset_class: selectedMarket,
                                                }
                                            : selected
                                                && identityChanged
                                                && hasMarket
                                                ? {
                                                        ...state.condition,
                                                        asset_class:
                                                        selected.kind
                                                        === "crypto"
                                                        || selected.kind
                                                        === "commodity"
                                                            ? selected.kind
                                                            : "us_stock",
                                                    }
                                                : state.condition;

                                    set({
                                        condition: nextCondition,
                                        subjectDraft: nextDraft,
                                        subjects: nextSubjects,
                                    });
                                }}
                                required={CONDITION_FIELDS[state.type].some(
                                    field =>
                                        PRIMARY_SUBJECT_FIELDS.has(
                                            field.name,
                                        ) && field.required,
                                )}
                            />
                        )}
                        {state.type === "indicator" && (
                            <div
                                aria-label="Indicator condition"
                                className="flex flex-wrap gap-2"
                                role="radiogroup"
                            >
                                {(["template", "structured"] as const).map(
                                    indicatorMode => (
                                        <Button
                                            aria-checked={
                                                state.indicatorMode
                                                === indicatorMode
                                            }
                                            key={indicatorMode}
                                            onClick={() =>
                                                set({ indicatorMode })}
                                            role="radio"
                                            size="sm"
                                            type="button"
                                            variant={
                                                state.indicatorMode
                                                === indicatorMode
                                                    ? "default"
                                                    : "outline"
                                            }
                                        >
                                            {indicatorMode === "template"
                                                ? "Built-in template"
                                                : "Structured condition"}
                                        </Button>
                                    ),
                                )}
                            </div>
                        )}
                        <div className={FIELD_GRID_CLASS}>
                            {macroEditor && (
                                <MacroConditionFields
                                    condition={state.condition}
                                    errors={errors}
                                    onChange={condition => set({ condition })}
                                />
                            )}
                            {mainFields.map(conditionField)}
                        </div>
                        {moreFields.length > 0 && (
                            <Disclosure
                                forceOpen={errorUnder(
                                    errors,
                                    moreFields.map(
                                        spec => `condition.${spec.name}`,
                                    ),
                                )}
                                initialOpen={moreFields.some(spec =>
                                    hasText(state.condition[spec.name]),
                                )}
                                label={`More conditions (${moreFields.map(spec => spec.label.toLowerCase()).join(", ")})`}
                            >
                                {moreFields.map(conditionField)}
                            </Disclosure>
                        )}
                        {errors.condition && (
                            <p
                                className="text-destructive text-xs"
                                role="alert"
                            >
                                {errors.condition}
                            </p>
                        )}
                    </FormSection>
                    <FormSection title="When it fires">
                        <div className={FIELD_GRID_CLASS}>
                            {mainTrigger.map(triggerField)}
                        </div>
                        <Disclosure
                            forceOpen={errorUnder(errors, [
                                ...moreTrigger.map(
                                    spec => `trigger.${spec.name}`,
                                ),
                                "trigger.active_window",
                            ])}
                            initialOpen={
                                moreTrigger.some(spec =>
                                    hasText(state.trigger[spec.name]),
                                ) || state.window.type !== ""
                            }
                            label="More trigger options (max fires, expiry, schedule, active window)"
                        >
                            {moreTrigger.map(triggerField)}
                            <ActiveWindowFields
                                errors={errors}
                                onChange={window => set({ window })}
                                window={state.window}
                            />
                        </Disclosure>
                        {errors.trigger && (
                            <p
                                className="text-destructive text-xs"
                                role="alert"
                            >
                                {errors.trigger}
                            </p>
                        )}
                    </FormSection>
                    <FormSection title="Delivery">
                        <div className={FIELD_GRID_CLASS}>
                            {webhookOptions
                                ? (
                                        <FieldShell
                                            error={errors.webhook_ids}
                                            help="Where each fire is delivered (at most 10). None = the event feed and the live stream only."
                                            label="Webhooks"
                                            wide
                                        >
                                            <WebhookPicker
                                                onChange={webhookIds =>
                                                    set({ webhookIds })}
                                                options={webhookOptions}
                                                value={state.webhookIds}
                                            />
                                        </FieldShell>
                                    )
                                : (
                                        <FieldShell
                                            error={errors.webhook_ids}
                                            help="Webhook ids (whk_…, at most 10), one per line or comma. None = the event feed and the live stream only."
                                            htmlFor={fieldId("webhook_ids")}
                                            label="Webhooks"
                                            wide
                                        >
                                            <Textarea
                                                id={fieldId("webhook_ids")}
                                                onChange={event =>
                                                    set({
                                                        webhookIds:
                                                    event.target.value,
                                                    })}
                                                rows={2}
                                                value={state.webhookIds}
                                            />
                                        </FieldShell>
                                    )}
                            <FieldShell
                                error={errors.external_user_id}
                                help="Your end user's id (filters lists and events): pick an existing one or type a new id (the alert creates it)."
                                helpMode="focus"
                                htmlFor={fieldId("external_user_id")}
                                label="End user id"
                            >
                                <AlertUserPicker
                                    id={fieldId("external_user_id")}
                                    onChange={externalUserId =>
                                        set({ externalUserId })}
                                    options={endUserOptions}
                                    value={state.externalUserId}
                                />
                            </FieldShell>
                            <FieldShell
                                error={errors.client_reference_id}
                                help="Your id of the alert, unique per account (a second create with it returns the live alert)."
                                helpMode="focus"
                                htmlFor={fieldId("client_reference_id")}
                                label="Client reference id"
                            >
                                <Input
                                    id={fieldId("client_reference_id")}
                                    onChange={event =>
                                        set({
                                            clientReferenceId:
                                                event.target.value,
                                        })}
                                    value={state.clientReferenceId}
                                />
                            </FieldShell>
                        </div>
                        <Disclosure
                            forceOpen={Boolean(errors.metadata)}
                            initialOpen={state.metadata.length > 0}
                            label="Metadata"
                        >
                            <MetadataFields
                                error={errors.metadata}
                                onChange={metadata => set({ metadata })}
                                rows={state.metadata}
                            />
                        </Disclosure>
                    </FormSection>
                    {errors.form && (
                        <p className="text-destructive" role="alert">
                            {errors.form}
                        </p>
                    )}
                    {notice}
                </div>
                <aside
                    aria-label="Summary"
                    className="bg-card min-w-0 rounded-lg border p-4 @min-[48rem]/alert-form:sticky @min-[48rem]/alert-form:top-[calc(var(--app-topbar-height,0px)+1.5rem)]"
                >
                    <AlertFormSummaryPanel state={state} />
                </aside>
                {/* Pinned to the bottom of the window while the form is longer than it (phone, long types). */}
                <div
                    className="bg-background/95 supports-backdrop-filter:bg-background/80 sticky bottom-0 z-10 -mx-4 flex flex-wrap gap-2 border-t px-4 py-3 backdrop-blur sm:-mx-0 sm:px-0"
                    data-testid="alert-form-actions"
                >
                    <Button disabled={busy || selectionInvalid} type="submit">
                        {pending.submit
                            ? "Saving…"
                            : mode === "create"
                                ? "Create alert"
                                : "Save changes"}
                    </Button>
                    {onCheck && (
                        <Button
                            disabled={busy || selectionInvalid}
                            onClick={onCheck}
                            type="button"
                            variant="outline"
                        >
                            {pending.check ? "Checking…" : "Check"}
                        </Button>
                    )}
                    {onCancel && (
                        <Button
                            disabled={busy}
                            onClick={onCancel}
                            type="button"
                            variant="ghost"
                        >
                            Cancel
                        </Button>
                    )}
                </div>
            </form>
        </div>
    );
}

function MetadataFields({
    error,
    onChange,
    rows,
}: {
    error?: string;
    onChange: (rows: AlertFormState["metadata"]) => void;
    rows: AlertFormState["metadata"];
}) {
    return (
        <FieldShell
            error={error}
            help="Your own key / value pairs (≤ 50 keys, ≤ 8 KB), echoed in every event."
            label="Metadata"
            wide
        >
            <div className="flex flex-col gap-2">
                {rows.map((row, index) => (
                    // Rows have no id of their own; the position is the identity while the list is edited.

                    <div
                        className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)_auto]"
                        key={index}
                    >
                        <Input
                            aria-label={`Metadata key ${index + 1}`}
                            className="min-w-0"
                            onChange={event =>
                                onChange(
                                    rows.map((item, at) =>
                                        at === index
                                            ? {
                                                    ...item,
                                                    key: event.target.value,
                                                }
                                            : item,
                                    ),
                                )}
                            placeholder="key"
                            value={row.key}
                        />
                        <DropdownSelect
                            aria-label={`Metadata type ${index + 1}`}
                            onValueChange={(next) => {
                                if (
                                    next === "string"
                                    || next === "number"
                                    || next === "boolean"
                                    || next === "null"
                                )
                                    onChange(
                                        rows.map((item, at) =>
                                            at === index
                                                ? {
                                                        ...item,
                                                        type: next,
                                                        value:
                                                          next === "boolean"
                                                              ? "false"
                                                              : next === "null"
                                                                  ? ""
                                                                  : item.value,
                                                    }
                                                : item,
                                        ),
                                    );
                            }}
                            options={[
                                "string",
                                "number",
                                "boolean",
                                "null",
                            ].map(entry => ({
                                label: fieldLabel(entry),
                                value: entry,
                            }))}
                            value={row.type ?? "string"}
                        />
                        {row.type === "boolean"
                            ? (
                                    <DropdownSelect
                                        aria-label={`Metadata value ${index + 1}`}
                                        onValueChange={next =>
                                            onChange(
                                                rows.map((item, at) =>
                                                    at === index
                                                        ? { ...item, value: next }
                                                        : item,
                                                ),
                                            )}
                                        options={[
                                            { label: "Yes", value: "true" },
                                            { label: "No", value: "false" },
                                        ]}
                                        value={row.value}
                                    />
                                )
                            : (
                                    <Input
                                        aria-label={`Metadata value ${index + 1}`}
                                        disabled={row.type === "null"}
                                        onChange={event =>
                                            onChange(
                                                rows.map((item, at) =>
                                                    at === index
                                                        ? {
                                                                ...item,
                                                                value: event.target.value,
                                                            }
                                                        : item,
                                                ),
                                            )}
                                        placeholder={
                                            row.type === "null" ? "No value" : "value"
                                        }
                                        type={row.type === "number" ? "number" : "text"}
                                        value={row.value}
                                    />
                                )}
                        <Button
                            aria-label={`Remove metadata ${index + 1}`}
                            onClick={() =>
                                onChange(rows.filter((_, at) => at !== index))}
                            size="sm"
                            type="button"
                            variant="ghost"
                        >
                            Remove
                        </Button>
                    </div>
                ))}
                <Button
                    className="self-start"
                    onClick={() => onChange([...rows, { key: "", value: "" }])}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    Add a key
                </Button>
            </div>
        </FieldShell>
    );
}
