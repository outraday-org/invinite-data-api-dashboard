import type { LucideIcon } from "lucide-react";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import {
    Activity,
    BarChart3,
    BellRing,
    CalendarClock,
    ChartColumnIncreasing,
    ChartPie,
    ChevronDownIcon,
    ChevronRightIcon,
    CirclePause,
    Code2,
    Coins,
    FileSearch,
    FileText,
    Gauge,
    Globe,
    HandCoins,
    Landmark,
    Mic,
    MoveVertical,
    Newspaper,
    Percent,
    Receipt,
    Rocket,
    Rss,
    Scale,
    ScanText,
    TrendingUp,
    TrendingUpDown,
    UserCheck,
} from "lucide-react";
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
import type { IndicatorCatalogQuery } from "@/lib/alerts/indicator-capabilities";
import type { AlertEditorKind } from "@/lib/alerts/labels";
import type { ScriptFieldChoices } from "@/lib/alerts/scripts";
import type { AlertSubjectLookup } from "@/lib/alerts/subject-lookup";
import type {
    AlertConditionField,
    AlertTemplate,
    AlertType,
} from "@/lib/api/types";

import {
    CatalogConditionPicker,
    declaredInputsOf,
    FORM_144_RELATIONSHIP_OPTIONS,
    isCatalogConditionField,
    ScriptInputsFields,
    ScriptVersionPicker,
    WebhookPicker,
} from "@/components/alerts/alert-form-pickers";
import {
    AlertStructuredValue,
    schemaMember,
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
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { SwitchControl } from "@/components/ui/switch-control";
import { Textarea } from "@/components/ui/textarea";
import { splitTokens, TokenInput } from "@/components/ui/token-input";
import {
    activeAlertSubjects,
    changeTriggerField,
    clockOf,
    DEFAULT_STRUCTURED_INDICATOR_CONDITION,
    filingScopeErrorOf,
    growthRuleError,
    setIndicatorPreset,
    subjectErrorsOf,
    switchAlertEditorKind,
    switchFilingScope,
    triggerFieldVisible,
} from "@/lib/alerts/alert-form";
import { alertFormSummaryCard } from "@/lib/alerts/alert-form-summary";
import { personIssuersOf } from "@/lib/alerts/alert-person-options";
import {
    ACTIVE_WINDOW_DAYS,
    ACTIVE_WINDOW_UNITS,
    alertFieldHelpCopy,
    CONDITION_FIELDS,
    fieldLabel,
    INDICATOR_STRUCTURED_FIELDS,
    orderedConditionSections,
    triggerFieldsFor,
    WEEKDAY_LABELS,
} from "@/lib/alerts/condition-fields";
import {
    alertUnsetMeaning,
    effectiveAlertDefault,
    effectiveAlertValue,
} from "@/lib/alerts/effective-defaults";
import { ALERT_NEWS_SOURCES, changeEventField, earningsNeedsKeywords, earningsNeedsSubjects, eventDraftErrors, eventFieldOffered, eventFieldVisible, eventList, unavailableNewsSources } from "@/lib/alerts/event-condition";
import { filingCompatibilityOf, filingFilterLabel, isFilingFilterAxis, proposeFilingFilters } from "@/lib/alerts/filing-condition";
import { conditionEvaluationPolicies, conditionHasLifecycle, indicatorCatalogState } from "@/lib/alerts/indicator-capabilities";
import {
    ALERT_TYPE_GROUPS,
    ALERT_TYPE_INFO,
    ALERT_TYPE_PICKER_INFO,

    enumWords,
} from "@/lib/alerts/labels";
import {
    changeMarketConditionField,
    isRollingPriceMove,
    marketConditionEditingValue,
    marketConditionFieldActive,
    marketConditionSpec,
    marketVolumeMode,
    PUBLIC_SESSION_VOLUME_LABEL,
    ROLLING_PRICE_MOVE,
} from "@/lib/alerts/market-condition";
import { scriptAlertTitles, scriptFieldChoices } from "@/lib/alerts/scripts";
import { alertSubjectKinds } from "@/lib/alerts/subject-selection";
import { PRIMARY_SUBJECT_FIELDS } from "@/lib/alerts/subject-selection-state";
import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";
import { cn } from "@/lib/utils";

import { AlertFieldHelp, plainAlertHelp } from "./alert-field-help";
import { AlertFormTypePicker } from "./alert-form-type-picker";
import { AlertPersonPicker } from "./alert-person-picker";
import { AlertSubjectPicker } from "./alert-subject-picker";
import { AlertTimeZonePicker } from "./alert-time-zone-picker";
import { MacroConditionFields } from "./macro-condition-fields";

/** The select's value for "not set" (a select item needs a non-empty value). */
const UNSET = "__unset";

const fieldId = (key: string) => `alert-field-${key.replaceAll(".", "-")}`;

// A native number input erases a malformed saved value. Keep its exact text visible until repaired.
const NATIVE_NUMBER_TEXT = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/u;

const COUNTDOWN_ADVANCED_FIELDS = ["time_of_day_minutes", "timezone"] as const;

const DIVIDEND_RULES = [
    { field: "amount_change", id: `${fieldId("condition.amount_change")}-direction`, label: "Change rule" },
    { field: "dividend_types", id: fieldId("condition.dividend_types"), label: "Type filter" },
    { field: "yield_rule", id: `${fieldId("condition.yield_rule")}-comparator`, label: "Yield rule" },
] as const;

/** Kinds that take the full row of the form's 2-column grid (a checkbox group, a JSON block). */
const WIDE_KINDS = new Set<FieldSpec["kind"]>([
    "enum-list",
    "json",
    "weekday-list",
]);

/**
 * One labelled field of the alerts forms (A4's dialogs use it too; ui-redesign task 13): a 14 px label, the control, a
 * 12 px muted help line and the field's error. `helpMode="popup"` exposes the help in a popover and leaves the
 * description available to the control through `aria-describedby` (`${htmlFor}-help`). `wide` = the whole row
 * of the field grid (`col-span-full`, never an implicit column).
 */
export function FieldShell({
    children,
    error,
    help,
    helpMode = "always",
    helpPopover,
    helpRange,
    htmlFor,
    label,
    required,
    showHelpIcon = false,
    wide,
}: {
    children: React.ReactNode;
    error?: string;
    help?: React.ReactNode;
    helpMode?: "always" | "popup";
    helpPopover?: React.ReactNode;
    helpRange?: string;
    htmlFor?: string;
    label: string;
    required?: boolean;
    showHelpIcon?: boolean;
    wide?: boolean;
}) {
    const generatedId = React.useId();

    const helpId = `${htmlFor ?? generatedId}-help`;

    const tucked = helpMode === "popup" && Boolean(help) && !helpPopover;

    const hasHelpIcon = Boolean(helpPopover || (help && (showHelpIcon || tucked)));

    const labelClass = cn("text-sm font-medium", hasHelpIcon && "min-w-0 truncate");

    return (
        <div
            className={cn(
                "group/field flex min-w-0 flex-col gap-1",
                wide && "col-span-full",
            )}
            data-field={htmlFor}
        >
            <div className="flex min-h-5 min-w-0 items-center gap-1">
                {htmlFor
                    ? (
                            <label className={labelClass} htmlFor={htmlFor}>
                                {label}
                            </label>
                        )
                    : (
                            <span className={labelClass}>{label}</span>
                        )}
                {required && (
                    <span aria-label="Required" className="text-destructive shrink-0">
                        *
                    </span>
                )}
                {hasHelpIcon && (
                    <AlertFieldHelp label={label}>{helpPopover ?? help}</AlertFieldHelp>
                )}
            </div>
            {children}
            {helpRange ? <p className="text-muted-foreground text-xs" id={`${helpId}-range`}>{helpRange}</p> : null}
            {help && (
                <div
                    className={cn(
                        "text-muted-foreground text-xs",
                        (helpPopover || (tucked && !error)) && "sr-only",
                    )}
                    id={helpId}
                >
                    {plainAlertHelp(help)}
                </div>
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

const ALERT_OPTION_LABELS: Readonly<Partial<Record<string, Readonly<Partial<Record<string, string>>>>>> = {
    "condition.baseline": { gap_open: "Gap at the open", [ROLLING_PRICE_MOVE]: "Price a number of minutes ago" },
    "condition.baseline_mode": { flat_mean: "Recent bars", median: "Typical bar (median)", rvol_slot: "Same time of day" },
    "condition.direction": { both: "Either way" },
    "condition.event": { dividend_payment: "Dividend payment", earnings_call: "Earnings call", ex_dividend: "Ex-dividend" },
    "condition.events": { guidance_flash: "Guidance flash", keyword_hit: "Keyword hit" },
    "condition.financials_stage": { complete: "Everything is calculated", key_numbers: "Key numbers are there" },
    "condition.form_categories": { annual_report: "Annual reports (10-K)", current_report: "Material events (8-K)", insider_trade: "Insider trades (Forms 3/4/5)", other: "Other filings", quarterly_report: "Quarterly reports (10-Q)", registration: "Registration (S-1)" },
    "condition.kinds": { declared: "Declared", ex_date: "Ex-date", payment: "Payment", results_date: "Results date", sold_out: "Sold out" },
    "condition.mode": { absolute: "Absolute volume", relative: "Multiple of average", session: PUBLIC_SESSION_VOLUME_LABEL },
    "condition.operator": { above: "Above", below: "Below", crosses: "Crosses", crosses_above: "Crosses above", crosses_below: "Crosses below" },
    "condition.price_direction": { any: "Either way", down: "Only down bars", up: "Only up bars" },
    "condition.report_kinds": { final: "Final results", preliminary: "Preliminary results" },
    "condition.scope": { full: "Whole filing", headline: "Headline only", headline_and_description: "Headline + description", legal_proceedings: "Legal proceedings", mdna: "Management discussion", prepared: "Prepared remarks", qna: "Q&A only", risk_factors: "Risk factors" },
    "condition.sides": { buy: "Acquired", sell: "Disposed" },
    "condition.stage": { detected: "Detected (as the SEC publishes it)", processed: "Processed" },
};

const optionList = (values: ReadonlyArray<string> | undefined, fieldKey = "") =>
    (values ?? []).map(value => ({ label: ALERT_OPTION_LABELS[fieldKey]?.[value] ?? enumWords(value), value }));

const CONDITION_CHIP_LISTS = new Set(["dividend.kinds", "earnings_call.events", "earnings_results.report_kinds"]);

const CONDITION_SINGLE_CHIPS = new Set([
    "price_move.direction", "price_reminder.frequency", "volume_spike.baseline_mode", "volume_spike.mode", "volume_spike.price_direction",
]);

function ToggleChips({ label, onChange, options, required, value }: {
    label: string;
    options: ReadonlyArray<{ label: string; value: string }>;
    value: ReadonlyArray<string>;
    onChange: (value: Array<string>) => void;
    required?: boolean;
}) {
    const requiredId = React.useId();

    return (
        <div aria-describedby={required ? requiredId : undefined} aria-label={label} className="flex flex-wrap gap-2" role="group">
            {required && <span className="sr-only" id={requiredId}>Required</span>}
            {options.map((option) => {
                const selected = value.includes(option.value);

                return (
                    <Button
                        aria-pressed={selected}
                        key={option.value}
                        onClick={() => onChange(selected ? value.filter(entry => entry !== option.value) : [...value, option.value])}
                        size="sm"
                        type="button"
                        variant={selected ? "default" : "outline"}
                    >
                        {option.label}
                    </Button>
                );
            })}
        </div>
    );
}

const presetsOf = (values: ReadonlyArray<number>, label: (value: number) => string) => values.map(value => ({ label: label(value), value: String(value) }));

const COUNTDOWN_DAY_PRESETS = [
    { label: "Same day", value: "0" }, { label: "1d", value: "1" }, { label: "3d", value: "3" },
    { label: "1w", value: "7" }, { label: "2w", value: "14" }, { label: "1M", value: "30" },
];

function CountdownOffsets({ id, maxItems, onChange, primary, value }: {
    id: string;
    maxItems: number;
    onChange: (value: string) => void;
    primary: string;
    value: string;
}) {
    const [custom, setCustom] = React.useState("");

    const offsets = value.split(/[\s,]+/u).filter(entry => entry !== "" && Number(entry) !== Number(primary));

    const choices = [...COUNTDOWN_DAY_PRESETS, ...offsets.filter(offset => !COUNTDOWN_DAY_PRESETS.some(choice => choice.value === offset)).map(offset => ({ label: `${offset}d`, value: offset }))];

    const commit = (next: Array<string>) => onChange(next.length > 0 ? [primary || "0", ...next].join(", ") : "");

    const atCap = offsets.length + 1 >= maxItems;

    const customDay = Number(custom);

    const canAdd = !atCap && custom.trim() !== "" && Number.isInteger(customDay) && customDay >= 0 && customDay <= 90
        && Number(primary) !== customDay && !offsets.some(day => Number(day) === customDay);

    const add = () => {
        if (!canAdd) return;

        commit([...offsets, String(customDay)]);

        setCustom("");
    };

    return (
        <div className="flex flex-col gap-2">
            <div aria-label="Also remind" className="flex flex-wrap gap-2" role="group">
                {choices.filter(choice => Number(choice.value) !== Number(primary)).map((choice) => {
                    const selected = offsets.includes(choice.value);

                    return (
                        <Button
                            aria-label={`Also remind ${choice.label}`}
                            aria-pressed={selected}
                            disabled={!selected && atCap}
                            key={choice.value}
                            onClick={() => commit(selected ? offsets.filter(offset => offset !== choice.value) : [...offsets, choice.value])}
                            size="sm"
                            type="button"
                            variant={selected ? "default" : "outline"}
                        >
                            {choice.label}
                        </Button>
                    );
                })}
            </div>
            <div className="flex items-center gap-2">
                <Input
                    aria-label="Custom days before"
                    id={id}
                    max={90}
                    min={0}
                    onChange={event => setCustom(event.currentTarget.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();

                            add();
                        }
                    }}
                    type="number"
                    value={custom}
                />
                <Button disabled={!canAdd} onClick={add} size="sm" type="button" variant="outline">Add offset</Button>
            </div>
        </div>
    );
}

function ChoiceChips({ label, onChange, options, required, value, wrapLabels }: {
    label: string;
    options: ReadonlyArray<{ label: string; value: string }>;
    value: string | undefined;
    onChange: (value: string) => void;
    required?: boolean;
    wrapLabels?: boolean;
}) {
    return (
        <RadioGroup aria-label={label} aria-required={required} className="flex flex-wrap gap-2" onValueChange={(next) => { if (typeof next === "string") onChange(next); }} value={value ?? ""}>
            {options.map(option => (
                <Radio.Root
                    key={option.value}
                    nativeButton
                    render={(
                        <Button
                            className={wrapLabels ? "h-auto min-h-7 max-w-full py-1 text-left whitespace-normal" : undefined}
                            size="sm"
                            type="button"
                            variant={value === option.value ? "default" : "outline"}
                        />
                    )}
                    value={option.value}
                >
                    {option.label}
                </Radio.Root>
            ))}
        </RadioGroup>
    );
}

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
    closeOnly = false,
    defaultContext = {},
    error,
    evaluationPolicies,
    fieldKey,
    formCodeCompatible,
    indicatorCatalog,
    onChange,
    schema,
    scriptChoices,
    spec,
    value,
}: {
    indicatorCatalog?: IndicatorCatalogQuery;
    closeOnly?: boolean;
    evaluationPolicies?: ReadonlyArray<string>;
    schema?: unknown;
    scriptChoices?: ScriptFieldChoices;
    alertType?: AlertType;
    defaultContext?: AlertDefaultContext;
    error?: string;
    fieldKey: string;
    formCodeCompatible?: (code: string) => boolean;
    onChange: (value: FieldText) => void;
    spec: FieldSpec;
    value: FieldText | undefined;
}) {
    const id = fieldId(fieldKey);

    const helpId = `${id}-help`;

    const text = typeof value === "string" ? value : fieldKey === "condition.form_types" ? value?.join("\n") ?? "" : "";

    const dynamicallyRequired = spec.required;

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

    const sessionMultiplier = alertType === "volume_spike" && fieldKey === "condition.multiple" && defaultContext.volumeMode === "session";

    const staleSessionMode = alertType === "volume_spike" && fieldKey === "condition.mode" && text === "session"
        && !spec.options?.includes("session");

    const unavailableId = `${id}-unavailable`;

    const unitId = `${id}-unit`;

    const meaningLabel = unsetMeaning === "unlimited"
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

    const presentationKey = `${alertType}.${fieldKey.replace(/^condition\./u, "")}`;

    const chipList = CONDITION_CHIP_LISTS.has(presentationKey);

    const singleChips = CONDITION_SINGLE_CHIPS.has(presentationKey) && !staleSessionMode;

    const segmented = fieldKey === "condition.match";

    const grouped = spec.kind === "json" || chipList || singleChips || segmented || spec.kind === "weekday-list";

    const options = optionList(spec.options, fieldKey).map(option =>
        alertType === "earnings_call_keyword" && fieldKey === "condition.scope" && option.value === "full"
            ? { ...option, label: "Full transcript" }
            : option);

    const shownOptions = (presentationKey === "dividend.kinds"
        ? options.map((option) => {
                const labels: Readonly<Record<string, string>> = { declared: "Dividend declared", ex_date: "Ex-dividend date", payment: "Payment date" };

                return { ...option, label: labels[option.value] ?? option.label };
            })
        : options).map(option => ({ ...option, label: option.label.replace(/^./u, letter => letter.toUpperCase()) }));

    const invalid = error ? true : undefined;

    if (spec.kind === "boolean" && [
        "condition.earnings_only", "condition.include_amendments", "condition.include_derivatives", "condition.notify_on_date_change",
    ].includes(fieldKey)) {
        return (
            <div className="col-span-full flex flex-wrap items-center gap-2" data-field={id}>
                <label className="inline-flex items-center gap-2 text-sm" htmlFor={id}>
                    {fieldKey === "condition.earnings_only"
                        ? (
                                <SwitchControl
                                    checked={effectiveText === "true"}
                                    describedBy={error ? `${id}-error` : undefined}
                                    id={id}
                                    invalid={invalid}
                                    label={spec.label}
                                    onChange={checked => onChange(String(checked))}
                                />
                            )
                        : (
                                <input
                                    aria-describedby={error ? `${id}-error` : undefined}
                                    aria-invalid={invalid}
                                    checked={effectiveText === "true"}
                                    className="size-4 accent-primary"
                                    id={id}
                                    onChange={event => onChange(String(event.currentTarget.checked))}
                                    type="checkbox"
                                />
                            )}
                    {spec.label}
                </label>
                {spec.help ? <AlertFieldHelp label={spec.label}>{spec.help}</AlertFieldHelp> : null}
                {error && <p className="text-destructive basis-full text-xs" id={`${id}-error`} role="alert">{error}</p>}
            </div>
        );
    }

    let input: React.ReactNode;

    switch (spec.kind) {
        case "boolean": {
            input = (
                <ChoiceSelect
                    effectiveValue={defaultChoice}
                    id={id}
                    label={spec.label}
                    onChange={onChange}
                    options={[
                        { label: "Yes", value: "true" },
                        { label: "No", value: "false" },
                    ]}
                    required={dynamicallyRequired}
                    unsetLabel={fieldKey === "condition.asset_class" ? "Automatic (stock first, then crypto)" : "Any"}
                    value={text}
                />
            );

            break;
        }

        case "datetime": {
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

        case "enum": {
            if (staleSessionMode) {
                input = (
                    <DropdownSelect
                        aria-describedby={unavailableId}
                        aria-invalid
                        aria-label={spec.label}
                        className="w-fit max-w-full self-start"
                        id={id}
                        label={PUBLIC_SESSION_VOLUME_LABEL}
                        onValueChange={onChange}
                        options={options}
                        value={text}
                    />
                );

                break;
            }

            if (segmented) {
                input = <SegmentedButtons aria-label={spec.label} onChange={onChange} options={shownOptions} value={effectiveText ?? "any"} />;

                break;
            }

            if (singleChips) {
                input = (
                    <ChoiceChips
                        label={spec.label}
                        onChange={onChange}
                        options={shownOptions}
                        required={dynamicallyRequired}
                        value={effectiveText}
                        wrapLabels={presentationKey === "volume_spike.mode"}
                    />
                );

                break;
            }

            input = (
                <ChoiceSelect
                    effectiveValue={defaultChoice}
                    id={id}
                    label={spec.label}
                    onChange={onChange}
                    options={options}
                    required={dynamicallyRequired}
                    unsetLabel={fieldKey === "condition.asset_class" ? "Automatic (stock first, then crypto)" : "Any"}
                    value={text}
                />
            );

            break;
        }

        case "enum-list": {
            if (chipList) {
                const choices = new Set(shownOptions.map(option => option.value));

                input = <ToggleChips label={spec.label} onChange={onChange} options={[...shownOptions, ...picked.filter(code => !choices.has(code)).map(code => ({ label: code, value: code }))]} required={dynamicallyRequired} value={picked} />;

                break;
            }

            const available = new Set(options.map(option => option.value));

            input = (
                <DropdownMultiSelect
                    aria-describedby={`${helpId}${error ? ` ${id}-error` : ""}`}
                    aria-invalid={invalid}
                    aria-label={spec.label}
                    aria-required={dynamicallyRequired}
                    className="w-fit max-w-full self-start"
                    id={id}
                    onValueChange={onChange}
                    options={[...options, ...picked.filter(code => !available.has(code)).map(code => ({ label: code, value: code }))]}
                    placeholder={fieldKey === "condition.form_categories" ? "Any category" : "Any"}
                    value={picked}
                />
            );

            break;
        }

        case "json": {
            const requiredId = dynamicallyRequired ? `${id}-required` : undefined;

            input = (
                <div aria-describedby={requiredId} aria-label={spec.label} role="group">
                    {requiredId && <span className="sr-only" id={requiredId}>Required</span>}
                    <AlertStructuredValue
                        alertType={alertType}
                        closeOnly={closeOnly}
                        context={defaultContext}
                        evaluationPolicies={evaluationPolicies}
                        id={id}
                        indicatorCatalog={indicatorCatalog}
                        label={spec.label}
                        onChange={next =>
                            onChange(
                                next === undefined ? "" : JSON.stringify(next),
                            )}
                        path={fieldKey}
                        required={dynamicallyRequired}
                        schema={schema}
                        scriptChoices={scriptChoices}
                        value={structuredTextValue(text)}
                    />
                </div>
            );

            break;
        }

        case "string-list": {
            if (fieldKey === "condition.form_types") {
                input = (
                    <AlertFormTypePicker
                        compatible={formCodeCompatible}
                        describedBy={`${helpId}${error ? ` ${id}-error` : ""}`}
                        id={id}
                        invalid={invalid}
                        onChange={onChange}
                        required={dynamicallyRequired}
                        value={text}
                    />
                );

                break;
            }

            if (fieldKey === "condition.keywords") {
                input = (
                    <TokenInput
                        aria-describedby={helpId}
                        aria-invalid={invalid}
                        aria-required={dynamicallyRequired}
                        id={id}
                        onTokensChange={onChange}
                        placeholder="Type a phrase, then Enter"
                        separators="lines"
                        tokens={Array.isArray(value) ? value : splitTokens(text, "commas")}
                    />
                );

                break;
            }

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

        case "time-of-day": {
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
                            ? clockOf(effective)
                            : "")
                    }
                />
            );

            break;
        }

        case "weekday": {
            input = (
                <ChoiceSelect
                    effectiveValue={defaultChoice}
                    id={id}
                    label={spec.label}
                    onChange={onChange}
                    options={WEEKDAY_OPTIONS}
                    required={dynamicallyRequired}
                    unsetLabel={fieldKey === "condition.asset_class" ? "Automatic (stock first, then crypto)" : "Any"}
                    value={text}
                />
            );

            break;
        }

        case "weekday-list": {
            input = <ToggleChips label={spec.label} onChange={onChange} options={WEEKDAY_OPTIONS} value={picked} />;

            break;
        }

        default: {
            if (fieldKey.endsWith(".timezone")) {
                input = (
                    <AlertTimeZonePicker
                        aria-describedby={helpId}
                        aria-invalid={invalid}
                        clearToDefault={alertType === "price_reminder"}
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

            const numberInput = (
                <Input
                    aria-describedby={sessionMultiplier ? `${unitId} ${helpId}${error ? ` ${id}-error` : ""}` : [spec.help || (range && !spec.sharedHelp) ? helpId : undefined, spec.sharedHelp && range ? `${helpId}-range` : undefined].filter(Boolean).join(" ") || undefined}
                    aria-invalid={invalid}
                    aria-required={dynamicallyRequired}
                    id={id}
                    inputMode={numeric ? "decimal" : undefined}
                    max={numeric && !sessionMultiplier ? spec.max : undefined}
                    min={numeric && !sessionMultiplier ? spec.min : undefined}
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
                    step={spec.kind === "number" && !sessionMultiplier ? "any" : undefined}
                    type={numeric && spec.kind !== "int-list" && !sessionMultiplier && (!text || NATIVE_NUMBER_TEXT.test(text)) ? "number" : "text"}
                    value={text}
                />
            );

            const presets = spec.presets;

            input = presets
                ? (
                        <div className="flex flex-col gap-2">
                            <div aria-label={`${spec.label} presets`} className="flex flex-wrap gap-2" role="group">
                                {presets.map(({ label, value: preset }) => (
                                    <Button aria-pressed={effectiveText === preset} key={preset} onClick={() => onChange(preset)} size="sm" type="button" variant={effectiveText === preset ? "default" : "outline"}>{label}</Button>
                                ))}
                                <Button onClick={event => event.currentTarget.closest("[data-field]")?.querySelector("input")?.focus()} size="sm" type="button" variant="outline">Custom</Button>
                            </div>
                            {numberInput}
                        </div>
                    )
                : numberInput;
        }
    }

    return (
        <FieldShell
            error={error}
            help={range && !sessionMultiplier && !spec.sharedHelp ? [spec.help, `**${range.trim()}**`].filter(Boolean).join(" ") : spec.help}
            helpMode={helpIsPinned(spec) ? "always" : "popup"}
            helpPopover={!sessionMultiplier ? spec.sharedHelp : undefined}
            helpRange={!sessionMultiplier && spec.sharedHelp ? range.trim() || undefined : undefined}
            htmlFor={grouped ? undefined : id}
            label={spec.label}
            required={dynamicallyRequired}
            showHelpIcon={!sessionMultiplier && Boolean(spec.help)}
            wide={WIDE_KINDS.has(spec.kind)}
        >
            {input}
            {sessionMultiplier && <span className="text-muted-foreground text-xs" id={unitId}>×</span>}
            {staleSessionMode && (
                <p className="text-destructive text-xs" id={unavailableId}>
                    <span className="sr-only">
                        {PUBLIC_SESSION_VOLUME_LABEL}
                        {" "}
                    </span>
                    This choice is unavailable for the current configuration.
                </p>
            )}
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
                help="Fires only inside this window: **weekly** (days + from / to in a time zone) or **every** (an anchor, an interval and a duration)."
                helpMode="popup"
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

const ALERT_TYPE_PICKER_GLYPHS = {
    Activity,
    BarChart3,
    BellRing,
    CalendarClock,
    ChartColumnIncreasing,
    ChartPie,
    CirclePause,
    Code2,
    Coins,
    FileSearch,
    FileText,
    Gauge,
    Globe,
    HandCoins,
    Landmark,
    Mic,
    MoveVertical,
    Newspaper,
    Percent,
    Receipt,
    Rocket,
    Rss,
    Scale,
    ScanText,
    TrendingUp,
    TrendingUpDown,
    UserCheck,
} satisfies Record<(typeof ALERT_TYPE_PICKER_INFO)[AlertEditorKind]["glyph"], LucideIcon>;

function TypePicker({
    disabled,
    macroAvailable,
    onChange,
    preset,
    type,
}: {
    preset?: AlertFormState["indicatorPreset"];
    macroAvailable: boolean;
    disabled: boolean;
    onChange: (kind: AlertEditorKind) => void;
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
                groups={ALERT_TYPE_GROUPS.map(group => ({
                    label: group.label,
                    options: group.types
                        .filter(value => value !== "macro" || macroAvailable)
                        .map((value) => {
                            const { glyph, label } = ALERT_TYPE_PICKER_INFO[value];

                            return { icon: ALERT_TYPE_PICKER_GLYPHS[glyph], label, value };
                        }),
                })).filter(group => group.options.length > 0)}
                id={fieldId("type")}
                onValueChange={onChange}
                value={preset?.preset ?? type}
            />
        </FieldShell>
    );
}

function IndicatorPresetFields({ draft, error, onChange, onCustomize }: {
    draft: NonNullable<AlertFormState["indicatorPreset"]>;
    error?: string;
    onChange: (value: NonNullable<AlertFormState["indicatorPreset"]>) => void;
    onCustomize: () => void;
}) {
    const numberField = (id: string, label: string, value: string, change: (next: string) => void, min: number, step: "any" | number, help?: string) => (
        <FieldShell helpPopover={help} htmlFor={id} label={label} required>
            <Input id={id} min={min} onChange={event => change(event.target.value)} step={step} type="number" value={value} />
        </FieldShell>
    );

    return (
        <div className={FIELD_GRID_CLASS}>
            {draft.preset === "priceMovement" && (
                <>
                    <FieldShell label="Direction" required>
                        <SegmentedButtons<"fall" | "rise">
                            aria-label="Direction"
                            onChange={direction => onChange({ ...draft, direction })}
                            options={[{ label: "Rise", value: "rise" }, { label: "Fall", value: "fall" }]}
                            value={draft.direction}
                        />
                    </FieldShell>
                    {numberField(fieldId("preset-magnitude"), "Magnitude (%)", draft.magnitudePct, magnitudePct => onChange({ ...draft, magnitudePct }), 0, "any")}
                    {numberField(fieldId("preset-bars"), "Lookback bars", draft.bars, bars => onChange({ ...draft, bars }), 1, 1, alertFieldHelpCopy("priceMovement.window"))}
                </>
            )}
            {draft.preset === "volume" && (
                <>
                    <FieldShell helpPopover={alertFieldHelpCopy("volume.comparator")} htmlFor={fieldId("preset-volume-comparator")} label="Volume" required>
                        <DropdownSelect
                            aria-label="Volume"
                            id={fieldId("preset-volume-comparator")}
                            onValueChange={comparator => onChange({ ...draft, comparator })}
                            options={[
                                { label: "Crosses", value: "crossing" },
                                { label: "Crosses above", value: "crossing_up" },
                                { label: "Crosses below", value: "crossing_down" },
                            ]}
                            value={draft.comparator}
                        />
                    </FieldShell>
                    {numberField(fieldId("preset-volume"), "Threshold", draft.value, value => onChange({ ...draft, value }), 0, "any")}
                </>
            )}
            {draft.preset === "rangeHighLow" && (
                <>
                    <FieldShell label="Direction" required>
                        <ChoiceChips
                            label="Direction"
                            onChange={(direction) => {
                                if (direction === "high" || direction === "low") onChange({ ...draft, direction });
                            }}
                            options={[{ label: "New high", value: "high" }, { label: "New low", value: "low" }]}
                            required
                            value={draft.direction}
                        />
                    </FieldShell>
                    <FieldInput
                        fieldKey="preset-weeks"
                        onChange={(lookbackWeeks) => {
                            if (typeof lookbackWeeks === "string") onChange({ ...draft, lookbackWeeks });
                        }}
                        spec={{ help: "", kind: "integer", label: "Look-back", min: 1, presets: [{ label: "1M", value: "4" }, { label: "3M", value: "13" }, { label: "6M", value: "26" }, { label: "1Y", value: "52" }], required: true,
                            sharedHelp: alertFieldHelpCopy("rangeHighLow.lookback") }}
                        value={draft.lookbackWeeks}
                    />
                    <p className="text-muted-foreground col-span-full text-xs">Uses daily bars.</p>
                </>
            )}
            {error && <p className="text-destructive col-span-full text-sm" role="alert">{error}</p>}
            <Button className="justify-self-start" onClick={onCustomize} size="sm" type="button" variant="outline">Use structured condition</Button>
        </div>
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
    indicatorCatalog,
    macroAccess = "available",
    mode,
    notice,
    onCancel,
    onChange,
    onCheck,
    onSubmit,
    pending,
    scriptIssues = {},
    scriptOptions,
    state,
    subjectLookup,
    templates,
    validateSubjects = true,
    webhookOptions,
}: {
    indicatorCatalog?: IndicatorCatalogQuery;
    subjectLookup?: AlertSubjectLookup;
    /** The webhook picker's data (A4); absent = the id text field. */
    webhookOptions?: WebhookOptions;
    macroAccess?: MacroAccess;
    validateSubjects?: boolean;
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
    scriptIssues?: FieldErrors;
    state: AlertFormState;
    templates: TemplatesState;
}) {
    const formRef = React.useRef<HTMLFormElement>(null);

    const [openEmptyFilingPicker, setOpenEmptyFilingPicker] = React.useState(false);

    const [openedDividendRules, setOpenedDividendRules] = React.useState<Array<typeof DIVIDEND_RULES[number]["field"]>>([]);

    const dividendFocus = React.useRef<null | string>(null);

    React.useEffect(() => {
        if (!dividendFocus.current) return;

        formRef.current?.querySelector<HTMLElement>(`#${dividendFocus.current}`)?.focus();

        dividendFocus.current = null;
    }, [openedDividendRules]);

    const filingScopeHelpId = React.useId();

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

    const selection = activeAlertSubjects(state);

    const namedEarningsRequired = state.type === "earnings_call" && earningsNeedsSubjects(state.condition);

    const companyScope = selection.filingScope ?? selection.earningsScope;

    const scopeError = filingScopeErrorOf(state, selection)
        ?? (namedEarningsRequired ? "Keyword hit and Guidance flash require named companies and Pro alert access." : undefined);

    const selectionInvalid = validateSubjects && Object.keys(subjectErrorsOf(state, selection)).length > 0;

    const scriptInvalid = Object.keys(scriptIssues).length > 0;

    const scriptVersionId = typeof state.condition.script_version_id === "string" ? state.condition.script_version_id : "";

    const scriptNodes = typeof state.condition.nodes === "string" ? structuredTextValue(state.condition.nodes) : undefined;

    const scriptBindings = typeof state.condition.series_inputs === "string" ? structuredTextValue(state.condition.series_inputs) : undefined;

    const scriptChoices = scriptOptions?.verifiedVersions && scriptFieldChoices({
        nodes: scriptNodes,
        script_version_id: scriptVersionId,
        series_inputs: scriptBindings,
    }, scriptOptions.verifiedVersions);

    const blocked = selectionInvalid || scriptInvalid;

    const subjectContext = {
        event:
            typeof state.condition.event === "string"
                ? state.condition.event
                : undefined,
        type: state.type,
        volumeMode: marketVolumeMode(state),
    };

    const leadMinutes = state.type === "event_countdown" && state.condition.event === "earnings_call" && typeof state.condition.minutes_before === "string" ? state.condition.minutes_before : "";

    const countdownDays = typeof state.condition.days_before === "string" ? state.condition.days_before : "";

    const filing = state.type === "filing" ? filingCompatibilityOf(state.condition) : undefined;

    const fields: ReadonlyArray<ConditionFieldSpec> = CONDITION_FIELDS[
        state.type
    ].filter((spec) => {
        if (PRIMARY_SUBJECT_FIELDS.has(spec.name)) return false;

        if (state.type === "event_countdown" && ((spec.name === "days_before" && leadMinutes && !errors["condition.days_before"])
            || (spec.name === "minutes_before" && !leadMinutes && !errors["condition.minutes_before"]))) return false;

        if (filing && spec.name === "items" && filing.filters.items.length === 0
            && !spec.options?.some(code => filing.allows("items", code)) && !errors["condition.items"]) return false;

        if (!eventFieldVisible(state.type, state.condition, spec.name) || !eventFieldOffered(state.condition, spec.name) || !marketConditionFieldActive(state, spec.name)) return false;

        if (state.type !== "indicator") return true;

        if (state.indicatorPreset && (INDICATOR_STRUCTURED_FIELDS.includes(spec.name)
            || (state.indicatorPreset.preset === "rangeHighLow" && spec.name === "interval"))) return false;

        return state.indicatorMode === "template"
            ? !INDICATOR_STRUCTURED_FIELDS.includes(spec.name)
            : spec.name !== "template";
    });

    if (state.type === "macro" && macroAccess !== "available")
        return <MacroAvailabilityNotice access={macroAccess} />;

    const busy = pending.check || pending.submit;

    const filingOptions = (axis: "form_categories" | "items", options: ReadonlyArray<string> = []) => {
        const raw = state.condition[axis];

        const selected = Array.isArray(raw) ? raw : [];

        return filing ? [...new Set([...options.filter(value => filing.allows(axis, value)), ...selected])] : options;
    };

    const changeConditionField = (field: AlertConditionField, value: FieldText) => {
        if (filing && isFilingFilterAxis(field)) {
            const proposal = proposeFilingFilters(state.condition, field, value);

            set({
                condition: proposal.condition,
                conditionNotice: proposal.removed.map(({ axis, values }) => `Removed incompatible ${filingFilterLabel(axis).toLowerCase()}: ${values.join(", ")}.`),
            });
        }
        else if (state.type === "price" || state.type === "price_move" || state.type === "volume_spike" || state.type === "price_reminder") {
            set(changeMarketConditionField(state, field, value));
        }
        else {
            const condition = changeEventField(state, field, value);

            set({
                condition,
                ...(state.type === "earnings_call" && field === "events" && earningsNeedsSubjects(condition)
                    ? { earningsScope: "chosen" }
                    : {}),
            });
        }
    };

    const eventErrors = validateSubjects ? eventDraftErrors(state.type, state.condition) : {};

    const newsKinds = state.type === "news" ? eventList(state.condition.kinds) : [];

    const resultsDateIntersection = state.condition.earnings_only === "true" && newsKinds.length > 0 && newsKinds.every(kind => kind === "results_date");

    const catalogState = indicatorCatalog && indicatorCatalogState(indicatorCatalog);

    const conditionValue = structuredTextValue(typeof state.condition.condition === "string" ? state.condition.condition : "");

    const conditionField = (baseSpec: ConditionFieldSpec) => {
        const activeSpec = marketConditionSpec(state, baseSpec);

        const contextualPreset = state.type === "price_move" && activeSpec.name === "pct"
            ? presetsOf([2, 5, 10, 20], value => `${value}%`)
            : state.type === "event_countdown" && activeSpec.name === "days_before"
                ? COUNTDOWN_DAY_PRESETS
                : state.type === "volume_spike" && state.condition.mode !== "session"
                    ? activeSpec.name === "multiple"
                        ? presetsOf([2, 3, 5, 10], value => `${value}×`)
                        : activeSpec.name === "threshold"
                            ? [{ label: "100K", value: "100000" }, { label: "500K", value: "500000" }, { label: "1M", value: "1000000" }]
                            : activeSpec.name === "lookback_bars" ? presetsOf(state.condition.baseline_mode === "rvol_slot" ? [5, 10, 20] : [10, 20, 50], String) : undefined
                    : undefined;

        let spec = { ...activeSpec, presets: contextualPreset };

        if (spec.name === "operator" && state.type === "price") spec = { ...spec, label: "Direction" };

        const subjectKind = selection.entries[0]?.subject?.kind;

        if (spec.name === "mode" && state.type === "volume_spike" && subjectKind
            && !alertSubjectKinds({ type: state.type, volumeMode: "session" }).includes(subjectKind)) {
            spec = { ...spec, options: spec.options?.filter(value => value !== "session") };
        }

        if (spec.name === "baseline_mode" && state.type === "volume_spike" && state.condition.mode !== "session") spec = { ...spec, options: ["flat_mean", "rvol_slot", "median"].filter(value => spec.options?.includes(value)) };

        if (spec.name === "price_direction" && state.type === "volume_spike" && state.condition.mode !== "session") spec = { ...spec, options: ["any", "up", "down"].filter(value => spec.options?.includes(value)) };

        if (spec.name === "kinds" && state.type === "dividend") spec = { ...spec, label: "Dividends" };

        if (spec.name === "kinds" && state.type === "news") spec = { ...spec, label: "News kinds" };

        if (spec.name === "kinds" && state.type === "holder_change") spec = { ...spec, label: "Holding change" };

        if (spec.name === "scope") spec = { ...spec, label: state.type === "earnings_call_keyword" ? "Transcript section" : "Scan" };

        if (spec.name === "min_value_usd" && state.type === "holder_change") spec = { ...spec, label: "Minimum position value (USD)" };

        if (spec.name === "min_percent_of_class") spec = { ...spec, label: state.condition.crossing ? "Stake threshold (% of class)" : "Minimum stake (% of class)" };

        if (spec.name === "event" && selection.entries.some(entry => entry.subject && ["closed_end_fund", "etf", "etn"].includes(entry.subject.kind)) && state.condition.event !== "earnings_call") {
            spec = { ...spec, options: spec.options?.filter(value => value !== "earnings_call") };
        }

        const fieldKey = `condition.${spec.name}`;

        const rawValue = state.condition[spec.name];

        const editedRuleError = validateSubjects && (spec.name === "rules" || spec.name === "yoy_rules") && typeof rawValue === "string"
            ? growthRuleError(state.type, spec.name, structuredTextValue(rawValue))
            : undefined;

        const error = errors[fieldKey] ?? editedRuleError ?? (hasText(rawValue) ? eventErrors[fieldKey] : undefined);

        const personField = state.type === "insider_trade" && spec.name === "owners"
            ? "owners"
            : state.type === "holder_change" && spec.name === "managers" ? "managers" : undefined;

        const id = fieldId(fieldKey);

        if (spec.name === "offsets_days" && spec.maxItems) {
            return (
                <FieldShell error={error} help={spec.help} helpPopover={spec.sharedHelp} htmlFor={id} key={spec.name} label={spec.label} wide>
                    <CountdownOffsets
                        id={id}
                        maxItems={spec.maxItems}
                        onChange={value => changeConditionField(spec.name, value)}
                        primary={countdownDays}
                        value={typeof rawValue === "string" ? rawValue : rawValue?.join(", ") ?? ""}
                    />
                </FieldShell>
            );
        }

        if (personField) {
            const raw = state.condition[spec.name];

            return (
                <FieldShell error={error} help={spec.help} helpPopover={spec.sharedHelp} htmlFor={id} key={spec.name} label={spec.label} wide>
                    <AlertPersonPicker
                        describedBy={`${id}-help${error ? ` ${id}-error` : ""}`}
                        field={personField}
                        id={id}
                        invalid={Boolean(error)}
                        issuers={personIssuersOf(selection.entries, personField)}
                        maxItems={spec.maxItems}
                        onChange={value => changeConditionField(spec.name, value)}
                        required={spec.required}
                        value={typeof raw === "string" ? raw : raw?.join(", ") ?? ""}
                    />
                </FieldShell>
            );
        }

        if (spec.name === "sources" || spec.name === "relationships") {
            const isSource = spec.name === "sources";

            const values = eventList(state.condition[spec.name]);

            const stale = isSource ? unavailableNewsSources(state.condition) : [];

            const maxRelationshipLength = schemaMember(ALERT_TYPE_FIELDS.insider_sale_notice.requestSchema,
                "properties", "condition", "properties", "relationships", "items", "maxLength");

            const relationshipsFull = spec.maxItems !== undefined && values.length >= spec.maxItems;

            const choices = isSource
                ? [...ALERT_NEWS_SOURCES, ...stale.map(value => ({ label: `${value} (unavailable)`, value }))]
                : FORM_144_RELATIONSHIP_OPTIONS;

            return (
                <FieldShell error={error} help={spec.help} helpPopover={spec.sharedHelp} htmlFor={isSource ? undefined : id} key={spec.name} label={spec.label} wide>
                    {isSource
                        ? (
                                <ToggleChips label={spec.label} onChange={value => changeConditionField(spec.name, value)} options={choices} value={values} />
                            )
                        : (
                                <DropdownMultiSelect
                                    aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`}
                                    aria-invalid={Boolean(error)}
                                    aria-label={spec.label}
                                    canAddCustom={value => !relationshipsFull && (typeof maxRelationshipLength !== "number" || value.length <= maxRelationshipLength)}
                                    className="w-fit max-w-full self-start"
                                    id={id}
                                    onAddCustom={value => changeConditionField(spec.name, [...values, value])}
                                    onValueChange={value => changeConditionField(spec.name, value)}
                                    options={choices.map(option => ({ ...option, disabled: relationshipsFull && !values.includes(option.value) }))}
                                    placeholder="Any relationship"
                                    searchable
                                    value={values}
                                />
                            )}
                    {stale.length > 0 && (
                        <p className="text-muted-foreground text-xs">
                            {stale.length === values.length ? "None of these sources can match. " : "Some selected sources cannot match. "}
                            {stale.join(", ")}
                        </p>
                    )}
                </FieldShell>
            );
        }

        if (spec.kind === "template")
            return (
                <TemplatePicker
                    errors={errors}
                    key={spec.name}
                    onChange={template => set({
                        ...(template.key === "range-high-low" ? { condition: { ...state.condition, interval: "1d" } } : {}),
                        template,
                    })}
                    state={state.template}
                    templates={templates}
                />
            );

        if (isCatalogConditionField(spec.name)) {
            const selected = state.condition[spec.name];

            const codes = spec.name === "items"
                ? filingOptions("items", spec.options)
                : [...new Set([...(Array.isArray(selected) ? selected : []), ...(spec.options ?? [])])];

            return (
                <FieldShell
                    error={error}
                    help={spec.help}
                    helpPopover={spec.sharedHelp}
                    htmlFor={id}
                    key={spec.name}
                    label={spec.label}
                    required={spec.required}
                    wide
                >
                    <CatalogConditionPicker
                        codes={codes}
                        field={spec.name}
                        id={id}
                        label={spec.label}
                        onChange={value => changeConditionField(spec.name, value)}
                        required={spec.required}
                        value={Array.isArray(selected) ? selected : []}
                    />
                    {filing && spec.name === "items" && codes.length === 0 && (
                        <p className="text-muted-foreground text-xs">No 8-K items match the current SEC form filters.</p>
                    )}
                </FieldShell>
            );
        }

        const text
            = typeof state.condition[spec.name] === "string"
                ? (state.condition[spec.name] as string)
                : "";

        const setText = (value: string) =>
            set({ condition: { ...state.condition, [spec.name]: value } });

        // A4: the script version from the account's scripts, its declared inputs as fields.
        if (spec.name === "script_version_id" && scriptOptions) {
            return (
                <FieldShell
                    error={errors["condition.script_version_id"]}
                    helpPopover={spec.sharedHelp}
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

        if (state.type === "script" && spec.name === "alert_ids") {
            const version = scriptOptions?.verifiedVersions?.get(scriptVersionId);

            if (version?.id === scriptVersionId) {
                const titles = scriptAlertTitles(version, scriptVersionId);

                const selected = text.split(/[\s,]+/u).filter(Boolean);

                const ids = [...new Set([...selected, ...version.alert_ids])];

                return (
                    <FieldShell helpPopover={spec.help} key={spec.name} label="Fires on" wide>
                        <CheckboxGroup
                            label="Fires on"
                            onChange={next => setText(next.join("\n"))}
                            options={ids.map(alertId => ({
                                label: version.alert_ids.includes(alertId) ? titles.get(alertId) ?? alertId : `${alertId} (not in this version)`,
                                value: alertId,
                            }))}
                            value={selected}
                        />
                    </FieldShell>
                );
            }
        }

        const declared
            = spec.name === "inputs"
                ? declaredInputsOf(
                        scriptOptions,
                        scriptVersionId,
                    )
                : [];

        if (spec.name === "inputs" && (scriptOptions?.verifiedVersions?.has(scriptVersionId) || declared.length > 0)) {
            return (
                <FieldShell
                    error={errors["condition.inputs"]}
                    helpPopover={alertFieldHelpCopy("script.inputs")}
                    key={spec.name}
                    label="Inputs"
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
                closeOnly={conditionHasLifecycle(conditionValue, catalogState)}
                defaultContext={{
                    frequency: state.condition.frequency,
                    rearm: state.trigger.rearm,
                    triggerMode: state.trigger.mode,
                    volumeMode: state.condition.mode,
                }}
                error={error}
                evaluationPolicies={conditionEvaluationPolicies(conditionValue, catalogState)}
                fieldKey={fieldKey}
                formCodeCompatible={filing ? code => filing.allows("form_types", code) : undefined}
                indicatorCatalog={indicatorCatalog}
                key={spec.name}
                onChange={value => changeConditionField(spec.name, value)}
                schema={schemaMember(
                    ALERT_TYPE_FIELDS[state.type].requestSchema,
                    "properties",
                    "condition",
                    "properties",
                    spec.name,
                )}
                scriptChoices={scriptChoices}
                spec={filing && spec.name === "form_categories"
                    ? {
                            ...spec,
                            options: filingOptions("form_categories", spec.options),
                        }
                    : spec.name === "keywords" && (state.type === "earnings_call" || state.type === "news_keyword")
                        ? {
                                ...spec,
                                required: state.type === "earnings_call" ? earningsNeedsKeywords(state.condition) : state.condition.earnings_only !== "true",
                            }
                        : state.type === "indicator" && state.indicatorMode === "template" && state.template.key.trim() === "range-high-low" && spec.name === "interval"
                            ? {
                                    ...spec,
                                    help: "range-high-low requires the 1d interval because lookback_weeks counts daily trading bars.",
                                    options: ["1d"],
                                }
                            : spec}
                value={marketConditionEditingValue(state, spec.name)}
            />
        );
    };

    const sections = orderedConditionSections(state.type, fields);

    const rolling = isRollingPriceMove(state);

    const openingGap = state.type === "price_move" && state.condition.baseline === "gap_open";

    const priceWindow = typeof state.condition.window_minutes === "string" ? state.condition.window_minutes : "";

    const customWindow = !["60", "120", "240", "1440"].includes(priceWindow);

    const mainFields = sections.inline.filter(spec => state.type !== "price_move"
        || ((spec.name !== "baseline" || !rolling) && (spec.name !== "window_minutes" || customWindow || Boolean(errors["condition.window_minutes"]))));

    const dividendRules = state.type === "dividend" ? DIVIDEND_RULES : [];

    const dividendRuleOpen = (field: typeof DIVIDEND_RULES[number]["field"]) =>
        openedDividendRules.includes(field) || hasText(state.condition[field]) || errorUnder(errors, [`condition.${field}`]);

    const advancedCountdown = state.type === "event_countdown"
        ? COUNTDOWN_ADVANCED_FIELDS.flatMap(name => sections.additional.filter(spec => spec.name === name))
        : [];

    const moreFields = sections.additional.filter(spec => !advancedCountdown.includes(spec));

    const priceBasis = (
        <FieldShell label="Measured over" wide>
            <ChoiceChips
                label="Measured over"
                onChange={(value) => {
                    const previous = state.condition.baseline;

                    if (value === "baseline") {
                        changeConditionField("baseline", typeof previous === "string" && previous !== "" ? previous : "prior_close");

                        return;
                    }

                    const patch = changeMarketConditionField(state, "baseline", ROLLING_PRICE_MOVE);

                    set({ ...patch, condition: { ...patch.condition, window_minutes: value === "custom" ? "" : value } });
                }}
                options={[
                    { label: "Session baseline", value: "baseline" }, { label: "1h", value: "60" }, { label: "2h", value: "120" },
                    { label: "4h", value: "240" }, { label: "24h", value: "1440" }, { label: "Custom window", value: "custom" },
                ]}
                value={rolling ? customWindow ? "custom" : priceWindow : "baseline"}
            />
        </FieldShell>
    );

    const triggerFields = triggerFieldsFor(state.type).filter(spec => triggerFieldVisible(state, spec.name));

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
                    trigger: changeTriggerField(state, spec.name, typeof value === "string" ? value : value.join(",")),
                })}
            spec={spec}
            value={state.trigger[spec.name]}
        />
    );

    const validateIndicatorParams = () => {
        const invalid = formRef.current?.querySelector<HTMLInputElement>("input[data-indicator-param]:invalid");

        return invalid ? invalid.reportValidity() : true;
    };

    return (
        <div className="@container/alert-form min-w-0">
            <form
                className="grid min-w-0 gap-6 @min-[48rem]/alert-form:grid-cols-[minmax(0,1fr)_18rem] @min-[48rem]/alert-form:items-start @min-[48rem]/alert-form:gap-8"
                noValidate
                onSubmit={(event) => {
                    event.preventDefault();

                    if (!busy && !blocked && validateIndicatorParams()) onSubmit();
                }}
                ref={formRef}
            >
                <div className="flex min-w-0 flex-col gap-4">
                    <FormSection title="What to watch">
                        <TypePicker
                            disabled={mode === "edit"}
                            macroAvailable={macroAccess === "available"}
                            onChange={(type) => {
                                setOpenEmptyFilingPicker(false);

                                if (type !== "dividend") setOpenedDividendRules([]);

                                onChange(switchAlertEditorKind(state, type));
                            }}
                            preset={state.indicatorPreset}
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
                        {companyScope !== undefined && (
                            <div className="flex flex-col gap-2">
                                <span className="text-sm font-medium">Which companies</span>
                                <RadioGroup
                                    aria-describedby={scopeError ? filingScopeHelpId : undefined}
                                    aria-label="Which companies"
                                    className="flex flex-wrap gap-2"
                                    onValueChange={(scope) => {
                                        if ((scope !== "chosen" && scope !== "all") || scope === companyScope || (scope === "all" && namedEarningsRequired)) return;

                                        const next: AlertFormState = state.type === "earnings_call"
                                            ? { ...state, earningsScope: scope, subjects: state.subjects ?? selection.entries }
                                            : switchFilingScope(state, scope);

                                        setOpenEmptyFilingPicker(scope === "chosen" && !next.subjects?.length);

                                        onChange(next);
                                    }}
                                    value={companyScope}
                                >
                                    <Radio.Root
                                        nativeButton
                                        render={<Button size="sm" type="button" variant={companyScope === "chosen" ? "default" : "outline"} />}
                                        value="chosen"
                                    >
                                        These companies
                                    </Radio.Root>
                                    {!namedEarningsRequired && (
                                        <Radio.Root
                                            nativeButton
                                            render={<Button size="sm" type="button" variant={companyScope === "all" ? "default" : "outline"} />}
                                            value="all"
                                        >
                                            All companies
                                        </Radio.Root>
                                    )}
                                </RadioGroup>
                                {scopeError && (
                                    <p className="text-muted-foreground text-xs" id={filingScopeHelpId}>
                                        {scopeError}
                                    </p>
                                )}
                            </div>
                        )}
                        {selection.enabled && (
                            <AlertSubjectPicker
                                context={subjectContext}
                                defaultOpen={companyScope === "chosen" && openEmptyFilingPicker}
                                draft={selection.draft}
                                entries={selection.entries}
                                error={
                                    ["condition.subjects", "condition.symbol", "condition.symbols", "condition.cik", "condition.ciks"]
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
                                                && !nextSubjects[0]?.preserveWireIdentity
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
                                        filingScope: selection.filingScope ?? state.filingScope,
                                        subjectDraft: nextDraft,
                                        subjects: nextSubjects,
                                    });
                                }}
                                required={companyScope === "chosen" || CONDITION_FIELDS[state.type].some(
                                    field =>
                                        PRIMARY_SUBJECT_FIELDS.has(
                                            field.name,
                                        ) && field.required,
                                )}
                            />
                        )}
                        {scriptOptions?.nodeVersions?.filter(node => !scriptOptions.verifiedVersions?.has(node.id)).map(node => (
                            <FieldShell htmlFor={`script-parent-${node.id}`} key={node.id} label={`Script for node version ${node.id}`}>
                                <DropdownSelect
                                    aria-label={`Script for node version ${node.id}`}
                                    id={`script-parent-${node.id}`}
                                    onValueChange={parent => scriptOptions.onNodeParent?.(node.id, parent)}
                                    options={scriptOptions.scripts.map(script => ({ label: script.name, value: script.id }))}
                                    placeholder="Select the version's parent script"
                                    value={node.parent || undefined}
                                />
                            </FieldShell>
                        ))}
                        {scriptInvalid && (
                            <ul aria-label="Script condition needs repair" className="text-destructive list-disc pl-5 text-sm" role="status">
                                {[...new Set(Object.values(scriptIssues))].map(issue => <li key={issue}>{issue}</li>)}
                            </ul>
                        )}
                        {state.type === "indicator" && !state.indicatorPreset && (
                            <FieldShell htmlFor={fieldId("indicator-entry")} label="Start from a signal">
                                <DropdownSelect<AlertFormState["indicatorMode"]>
                                    aria-label="Start from a signal"
                                    className="w-fit max-w-full self-start"
                                    id={fieldId("indicator-entry")}
                                    onValueChange={(indicatorMode) => {
                                        const emptyStructured = typeof state.condition.condition !== "string" || !state.condition.condition.trim();

                                        set({
                                            ...(indicatorMode === "structured" && emptyStructured
                                                ? { condition: { ...state.condition, condition: JSON.stringify(DEFAULT_STRUCTURED_INDICATOR_CONDITION) } }
                                                : {}),
                                            indicatorMode,
                                        });
                                    }}
                                    options={[{ label: "Built-in template", value: "template" }, { label: "Structured condition", value: "structured" }]}
                                    value={state.indicatorMode}
                                />
                            </FieldShell>
                        )}
                        {state.indicatorPreset && (
                            <IndicatorPresetFields
                                draft={state.indicatorPreset}
                                error={errors["condition.condition"]}
                                onChange={next => onChange(setIndicatorPreset(state, next))}
                                onCustomize={() => set({ indicatorPreset: undefined })}
                            />
                        )}
                        <div className={FIELD_GRID_CLASS}>
                            {state.type === "earnings_call" && (
                                <p className="text-muted-foreground col-span-full text-xs">
                                    Transcript provisional, Transcript corrected, Documents updated, Guidance flash and Keyword hit require Pro alert access.
                                </p>
                            )}
                            {state.type === "macro" && (
                                <MacroConditionFields
                                    errors={errors}
                                    onChange={set}
                                    state={state}
                                />
                            )}
                            {filing && (
                                <fieldset className={`${FIELD_GRID_CLASS} col-span-full`}>
                                    <legend className="sr-only">Filing filters</legend>
                                    {mainFields.map(conditionField)}
                                    {filing.incompatible.map(({ axis, values }) => (
                                        <p className="col-span-full text-sm text-destructive" key={axis} role="status">
                                            {`${filingFilterLabel(axis)}: ${values.join(", ")} cannot match the other filters. Change or remove the incompatible choices.`}
                                        </p>
                                    ))}
                                </fieldset>
                            )}
                            {!filing && state.type !== "macro" && mainFields.map((spec) => {
                                const dividendRule = dividendRules.find(rule => rule.field === spec.name);

                                if (dividendRule && !dividendRuleOpen(dividendRule.field)) return null;

                                return (
                                    <React.Fragment key={spec.name}>
                                        {state.type === "event_countdown" && spec.name === "notify_on_date_change" && (
                                            <div className="col-span-full">
                                                <Disclosure
                                                    forceOpen={errorUnder(errors, advancedCountdown.map(field => `condition.${field.name}`))}
                                                    initialOpen={advancedCountdown.some(field => hasText(state.condition[field.name]))}
                                                    label="Advanced"
                                                >
                                                    {advancedCountdown.map(conditionField)}
                                                </Disclosure>
                                            </div>
                                        )}
                                        {state.type === "indicator" && spec.name === "filters"
                                            ? (
                                                    <div className="col-span-full">
                                                        <Disclosure forceOpen={errorUnder(errors, ["condition.filters"])} initialOpen={hasText(state.condition.filters)} label="Filters">
                                                            {conditionField(spec)}
                                                        </Disclosure>
                                                    </div>
                                                )
                                            : conditionField(spec)}
                                        {dividendRule && (
                                            <Button
                                                className="col-span-full w-fit"
                                                onClick={() => {
                                                    dividendFocus.current = fieldId(`add-dividend-${dividendRule.field}`);

                                                    setOpenedDividendRules(opened => opened.filter(field => field !== dividendRule.field));

                                                    if (hasText(state.condition[dividendRule.field]) || errorUnder(errors, [`condition.${dividendRule.field}`])) {
                                                        changeConditionField(dividendRule.field, "");
                                                    }
                                                }}
                                                size="sm"
                                                type="button"
                                                variant="ghost"
                                            >
                                                Remove
                                                {" "}
                                                {dividendRule.label.toLowerCase()}
                                            </Button>
                                        )}
                                        {spec.name === "earnings_only" && resultsDateIntersection && (
                                            <p className="text-muted-foreground col-span-full text-xs" role="status">
                                                A results-date notice must also be classified as earnings news to match both filters.
                                            </p>
                                        )}
                                        {state.type === "event_countdown" && spec.name === "event" && state.condition.event === "earnings_call" && (
                                            <FieldShell label="Lead time" wide>
                                                <ChoiceChips
                                                    label="Lead time"
                                                    onChange={(value) => {
                                                        const condition = changeEventField(state, "minutes_before", value === "days" ? "" : value);

                                                        if (value !== "days" && !countdownDays) condition.days_before = "0";

                                                        set({ condition });
                                                    }}
                                                    options={[{ label: "Days before", value: "days" }, ...presetsOf([15, 30, 60], value => `${value} min before`)]}
                                                    value={leadMinutes || "days"}
                                                />
                                            </FieldShell>
                                        )}
                                        {state.type === "price_move" && spec.name === "pct" && !openingGap && priceBasis}
                                    </React.Fragment>
                                );
                            })}
                            {dividendRules.some(rule => !dividendRuleOpen(rule.field)) && (
                                <div className="col-span-full flex flex-wrap gap-2">
                                    {dividendRules.filter(rule => !dividendRuleOpen(rule.field)).map(({ field, id, label }) => (
                                        <Button
                                            id={fieldId(`add-dividend-${field}`)}
                                            key={field}
                                            onClick={() => {
                                                dividendFocus.current = id;

                                                setOpenedDividendRules(opened => [...opened, field]);
                                            }}
                                            size="sm"
                                            type="button"
                                            variant="outline"
                                        >
                                            Add
                                            {" "}
                                            {label.toLowerCase()}
                                        </Button>
                                    ))}
                                </div>
                            )}
                            {dividendRules.some(rule => dividendRuleOpen(rule.field)) && (
                                <p className="text-muted-foreground col-span-full text-xs">All rules must hold.</p>
                            )}
                            {state.conditionNotice?.map(conditionNotice => (
                                <p className="col-span-full text-sm text-muted-foreground" key={conditionNotice} role="status">{conditionNotice}</p>
                            ))}
                        </div>
                        {state.type !== "macro" && moreFields.length > 0 && (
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
                            label={state.trigger.mode === "once"
                                ? "More trigger options (expiry, schedule, active window)"
                                : "More trigger options (max fires, expiry, schedule, active window)"}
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
                                help="Your end user's id **filters lists and events**. Pick an existing one or type a new id (the alert creates it)."
                                helpMode="popup"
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
                                help="Your id of the alert, **unique per account**. A second create with it returns the live alert."
                                helpMode="popup"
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
                    <Button disabled={busy || blocked} type="submit">
                        {pending.submit
                            ? "Saving…"
                            : mode === "create"
                                ? "Create alert"
                                : "Save changes"}
                    </Button>
                    {onCheck && (
                        <Button
                            disabled={busy || blocked}
                            onClick={() => {
                                if (validateIndicatorParams()) onCheck();
                            }}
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
