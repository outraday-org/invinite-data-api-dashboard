import * as React from "react";

import type { AlertDefaultContext } from "@/lib/alerts/effective-defaults";
import type { IndicatorCatalogQuery, IndicatorPosition, IndicatorScaleFamily } from "@/lib/alerts/indicator-capabilities";
import type { ScriptFieldChoices } from "@/lib/alerts/scripts";
import type { JsonValue } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import {
    DropdownMultiSelect,
    DropdownSelect,
} from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { indicatorComparatorsFor } from "@/lib/alerts/alert-form";
import { fieldLabel } from "@/lib/alerts/condition-fields";
import { effectiveAlertDefault } from "@/lib/alerts/effective-defaults";
import { unavailableGrowthChoices } from "@/lib/alerts/event-condition";
import { comparisonPairingErrors, indicatorCatalogState, operandScaleFamily } from "@/lib/alerts/indicator-capabilities";
import { enumWords } from "@/lib/alerts/labels";
import { isRecord } from "@/lib/guards";

import { AlertIndicatorFields } from "./alert-indicator-fields";
import { AlertMetricPicker } from "./alert-metric-picker";
import { AlertTimeZonePicker } from "./alert-time-zone-picker";

/** Published schema objects remain local generated data; no separate roster of nested settings. */
export function schemaMember(
    schema: unknown,
    ...path: ReadonlyArray<string>
): unknown {
    let member = schema;

    for (const key of path) member = isRecord(member) ? member[key] : undefined;

    return member;
}

export function structuredTextValue(text: string): JsonValue | undefined {
    try {
        return text.trim() ? JSON.parse(text) : undefined;
    }
    catch {
        return undefined;
    }
}

const variantsOf = (
    schema: Record<string, unknown>,
): Array<Record<string, unknown>> => {
    const variants = schema.oneOf ?? schema.anyOf;

    return Array.isArray(variants) ? variants.filter(isRecord) : [];
};

const SERIES_FIELDS = {
    builtin_indicator: ["indicator_id", "series_key", "params"],
    ohlc: ["field"],
    script_output: ["node_key", "slot_id"],
};

const INDICATOR_OPERAND_FIELDS = {
    indicator: ["indicator_id", "series_key", "params", "label"],
    price: ["source", "label"],
    value: ["value", "label"],
    volume: ["label"],
};

function variantFields(alertType: string, path: string, value: unknown): ReadonlyArray<string> | undefined {
    if (path === "condition.evaluation") return value === "pre_close" ? ["offset_minutes", "exchange"] : [];

    if (alertType === "indicator" && /\.(?:lhs|rhs)$/u.test(path))
        return value === "indicator" || value === "price" || value === "value" || value === "volume" ? INDICATOR_OPERAND_FIELDS[value] : [];

    if (!/\.series_inputs\.[^.]+$/u.test(path)) return undefined;

    return value === "ohlc" || value === "builtin_indicator" || value === "script_output" ? SERIES_FIELDS[value] : [];
}

const INLINE_OPTIONAL_RULES = new Set(["condition.amount_change", "condition.mention_delta_rule", "condition.yield_rule"]);

const STRUCTURED_CHILDREN: Readonly<Partial<Record<string, ReadonlyArray<readonly [string, string]>>>> = {
    "condition.amount_change": [["direction", "Only when the dividend"], ["min_pct", "At least %"]],
    "condition.condition": [["lhs", "Trigger"], ["comparator", "is"], ["rhs", "compared to"]],
    "condition.evaluation": [["kind", "Evaluate"], ["offset_minutes", "Offset minutes"], ["exchange", "Exchange"]],
    "condition.mention_delta_rule": [["direction", "vs. last quarter"], ["min_delta", "Mentions"]],
    "condition.nodes.#": [["node_key", "Node"], ["script_version_id", "Script version"], ["inputs", "Inputs"], ["series_inputs", "Series inputs"]],
    "condition.rules.#": [["metric_id", "Metric"], ["period_type", "Period"], ["operator", "Operator"], ["value", "Threshold value"]],
    "condition.yield_rule": [["comparator", "Only when the yield"], ["pct", "Yield (%)"]],
    "condition.yoy_rules.#": [["metric", "Only when"], ["comparator", "Growth"], ["pct", "Percent"]],
};

const COMPARISON_CHILDREN = [["lhs", "Trigger"], ["comparator", "is"], ["rhs", "compared to"], ["timeframe", "Timeframe"]] as const;

const GROUP_CHILDREN = [["op", "Combine"], ["children", "Filters"]] as const;

function structuredChildren(alertType: string, path: string, properties: Record<string, unknown>, variant: unknown) {
    const roster = STRUCTURED_CHILDREN[path.replace(/\.\d+(?=\.|$)/gu, ".#")]
        ?? (path.startsWith("condition.filters") ? Object.hasOwn(properties, "op") ? GROUP_CHILDREN : COMPARISON_CHILDREN : undefined);

    const preferred = roster ?? (variantFields(alertType, path, variant)?.map(key => [key, fieldLabel(key)] as const) ?? []);

    const labels = new Map(preferred);

    const order = [...labels.keys(), ...Object.keys(properties).filter(key => !labels.has(key))];

    return order.flatMap(key => Object.hasOwn(properties, key) ? [{ child: properties[key], key, label: labels.get(key) ?? fieldLabel(key) }] : []);
}

function isScalarChoice(value: unknown): value is boolean | null | number | string {
    return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

const STRUCTURED_OPTION_LABELS: Readonly<Partial<Record<string, Readonly<Partial<Record<string, string>>>>>> = {
    "condition.amount_change.direction": { any: "changes by", cut: "is cut by", raise: "is raised by" },
    "condition.mention_delta_rule.direction": { down: "fell by", either: "changed by", up: "rose by" },
    "condition.rules.#.period_type": { annual: "Annual", quarterly: "Quarterly" },
    "condition.yield_rule.comparator": { above: "is above", below: "is below" },
    "condition.yoy_rules.#.comparator": { above: "grows more than", below: "grows less than" },
    "condition.yoy_rules.#.metric": { eps: "EPS", revenue: "Revenue" },
};

const STRUCTURED_OPTION_ORDER: Readonly<Partial<Record<string, ReadonlyArray<string>>>> = {
    "condition.amount_change.direction": ["cut", "raise", "any"],
    "condition.rules.#.period_type": ["quarterly", "annual"],
    "condition.yoy_rules.#.comparator": ["below", "above"],
};

// The local schema generator wraps a referenced shape in a singleton allOf when it adds field documentation.
function structuredNode(schema: unknown): Record<string, unknown> {
    const node = isRecord(schema) ? schema : {};

    const members = node.allOf;

    return Array.isArray(members) && members.length === 1 ? { ...structuredNode(members[0]), ...node } : node;
}

function excludedChoices(schema: unknown, allowed: ReadonlyArray<string>): ReadonlySet<unknown> {
    const choices = structuredNode(schema).enum;

    return new Set(Array.isArray(choices) ? choices.filter(entry => typeof entry === "string" && !allowed.includes(entry)) : []);
}

function unavailableIndicatorChoices({ alertType, allowedScaleFamily, catalog, child, closeOnly, evaluationPolicies, key, object, path }: {
    alertType: string;
    allowedScaleFamily?: IndicatorScaleFamily;
    catalog?: IndicatorCatalogQuery;
    child: unknown;
    closeOnly: boolean;
    evaluationPolicies?: ReadonlyArray<string>;
    key: string;
    object: Record<string, JsonValue>;
    path: string;
}): ReadonlySet<unknown> | undefined {
    if (path === "condition.condition.lhs" && closeOnly) {
        if (key === "source") return new Set(["high", "low", "open"]);

        if (key === "kind") return new Set(["indicator", "value", "volume"]);
    }

    if (alertType === "indicator" && path.endsWith(".lhs") && key === "kind") return new Set(["value"]);

    if (alertType === "indicator" && path.endsWith(".rhs") && key === "kind" && allowedScaleFamily) {
        const excluded = new Set<string>();

        if (allowedScaleFamily !== "price") excluded.add("price");

        if (allowedScaleFamily !== "volume") excluded.add("volume");

        if (excluded.size > 0) return excluded;
    }

    if (path === "condition.condition" && key === "comparator")
        return excludedChoices(child, indicatorComparatorsFor(object.rhs, catalog && indicatorCatalogState(catalog)));

    if (path === "condition.evaluation" && key === "kind" && evaluationPolicies) return excludedChoices(child, evaluationPolicies);

    return undefined;
}

/** Where an indicator operand stands, by its path in the condition: the catalog says what each output may do there. */
function indicatorPositionOf(path: string): IndicatorPosition {
    if (path.includes(".filters")) return "filter";

    if (path.includes(".series_inputs.")) return "feed";

    return path.endsWith(".lhs") ? "lhs" : "rhs";
}

function initialValue(schema: unknown): JsonValue {
    const node = structuredNode(schema);

    const variant = variantsOf(node).find(
        candidate => candidate.type !== "null",
    );

    if (variant) return initialValue(variant);

    if (Array.isArray(node.enum))
        return node.enum.length === 1 ? (node.enum[0] ?? "") : "";

    if (node.type === "array") return [];

    if (node.type === "number" || node.type === "integer") return 0;

    if (node.type === "boolean") return false;

    if (node.type === "null") return null;

    if (node.type === "object" || isRecord(node.properties)) {
        const properties = isRecord(node.properties) ? node.properties : {};

        return Object.fromEntries(
            Object.entries(properties).flatMap(([key, child]) => {
                const options = schemaMember(child, "enum");

                return Array.isArray(options) && options.length === 1
                    ? [[key, options[0]]]
                    : [];
            }),
        );
    }

    return "";
}

/** Native controls for a nested published value; JSON exists only inside the form serializer. */
export function AlertStructuredValue({
    alertType = "filing",
    allowedScaleFamily,
    closeOnly = false,
    context = {},
    evaluationPolicies,
    id,
    indicatorCatalog,
    label,
    onChange,
    path = "",
    required = false,
    schema,
    scriptChoices,
    unavailableByField,
    unavailableChoices,
    value,
}: {
    allowedScaleFamily?: IndicatorScaleFamily;
    id: string;
    indicatorCatalog?: IndicatorCatalogQuery;
    closeOnly?: boolean;
    /** The evaluation kinds every catalogued output of the condition accepts (undefined: no output resolved). */
    evaluationPolicies?: ReadonlyArray<string>;
    unavailableChoices?: ReadonlySet<unknown>;
    unavailableByField?: (name: string) => ReadonlySet<unknown>;
    alertType?: string;
    path?: string;
    required?: boolean;
    context?: AlertDefaultContext;
    label: string;
    onChange: (value: JsonValue | undefined) => void;
    schema: unknown;
    scriptChoices?: ScriptFieldChoices;
    value: JsonValue | undefined;
}) {
    const [name, setName] = React.useState("");

    const [kind, setKind] = React.useState("string");

    const raw = structuredNode(schema);

    const variants = variantsOf(raw).filter(
        candidate => candidate.type !== "null",
    );

    const object = isRecord<JsonValue>(value) ? value : {};

    const variantIndex = variants.findIndex((candidate) => {
        const properties = isRecord(candidate.properties)
            ? candidate.properties
            : {};

        return Object.entries(properties).some(([key, child]) => {
            const options = schemaMember(child, "enum");

            return (
                Array.isArray(options)
                && options.length === 1
                && options.includes(object[key])
            );
        });
    });

    const selectedVariant
        = variantIndex >= 0 ? variants.at(variantIndex) : undefined;

    const node = selectedVariant ?? raw;

    const fallback = effectiveAlertDefault(
        alertType,
        path,
        {
            default: Object.hasOwn(node, "default")
                ? node.default
                : raw.default,
            required,
        },
        context,
    );

    const displayed = value === undefined ? fallback : value;

    const displayedScalar
        = displayed === null
            || typeof displayed === "string"
            || typeof displayed === "number"
            || typeof displayed === "boolean"
            ? displayed
            : undefined;

    const unsetLabel = path.endsWith(".asset_class")
        ? "Automatic (stock first, then crypto)"
        : "Any";

    const contextualChoices = scriptChoices?.(path);

    const recordKeys = contextualChoices && path.endsWith(".series_inputs") ? contextualChoices : undefined;

    const optionPath = path.replace(/\.\d+(?=\.|$)/gu, ".#");

    const availableOptions = contextualChoices && !recordKeys
        ? contextualChoices
        : Array.isArray(node.enum) ? node.enum.filter(isScalarChoice).filter(option => !unavailableChoices?.has(option)) : null;

    const optionOrder = STRUCTURED_OPTION_ORDER[optionPath];

    const slots = new Map(optionOrder?.map((entry, index) => [entry, index]));

    const position = (entry: unknown) => slots.get(String(entry)) ?? slots.size;

    const options = optionOrder && availableOptions ? [...availableOptions].sort((first, second) => position(first) - position(second)) : availableOptions;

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
                        || variants.length > 0
                        ? "object"
                        : typeof value;

    if (options)
        return (
            <DropdownSelect
                aria-label={label}
                className="w-fit max-w-full self-start"
                id={id}
                label={
                    displayedScalar !== undefined
                    && !options.some(
                        entry => String(entry) === String(displayedScalar),
                    )
                        ? displayedScalar === null
                            ? "No value"
                            : String(displayedScalar)
                        : undefined
                }
                onValueChange={next =>
                    onChange(options.find(entry => String(entry) === next))}
                options={[
                    ...(!required && fallback === undefined
                        ? [{ label: unsetLabel, value: "__unset" }]
                        : []),
                    ...options.map(entry => ({
                        label: contextualChoices ? String(entry) : STRUCTURED_OPTION_LABELS[optionPath]?.[String(entry)] ?? enumWords(String(entry)),
                        value: String(entry),
                    })),
                ]}
                placeholder={`Select ${label.toLowerCase()}`}
                value={
                    displayedScalar === undefined
                        ? required
                            ? undefined
                            : "__unset"
                        : String(displayedScalar)
                }
            />
        );

    if (type === "object") {
        const declared = isRecord(node.properties) ? node.properties : {};

        const entrySchema = path.endsWith(".series_inputs") && isRecord(node.additionalProperties) ? node.additionalProperties : undefined;

        const editableScriptMap = alertType === "script" && (path.endsWith(".inputs") || path.endsWith(".series_inputs"));

        const availableKeys = recordKeys?.filter(key => !Object.hasOwn(object, key));

        const properties = {
            ...Object.fromEntries(
                Object.entries(object).map(([key, entry]) => [
                    key,
                    entrySchema ?? {
                        type: Array.isArray(entry)
                            ? "array"
                            : entry === null
                                ? "null"
                                : typeof entry,
                    },
                ]),
            ),
            ...declared,
        };

        // The published flat evaluation object has a control even when omitted. A projected value is never drafted.
        const evaluationInline = path === "condition.evaluation" && variants.length === 0 && Object.hasOwn(declared, "kind");

        const optionalInline = INLINE_OPTIONAL_RULES.has(path);

        const showFieldActions = optionalInline
            ? path === "condition.mention_delta_rule" && value !== undefined
            : !evaluationInline || value !== undefined;

        const projectedKind = evaluationInline && value === undefined && isRecord(fallback) && fallback.kind === "bar_close"
            ? fallback.kind
            : undefined;

        const activeFields = variantFields(alertType, path, object.kind ?? projectedKind);

        const visibleProperties = structuredChildren(alertType, path, properties, object.kind).filter(({ key }) => !activeFields || key === "kind" || activeFields.includes(key));

        const builtIn = activeFields?.includes("indicator_id") && Object.hasOwn(declared, "indicator_id");

        const fields = builtIn ? visibleProperties.filter(({ key }) => key !== "series_key" && key !== "params") : visibleProperties;

        const catalogState = indicatorCatalog ? indicatorCatalogState(indicatorCatalog) : undefined;

        const isComparison = alertType === "indicator" && (path === "condition.condition" || (path.startsWith("condition.filters") && Object.hasOwn(declared, "lhs") && Object.hasOwn(declared, "rhs")));

        const lhsScaleFamily = isComparison ? operandScaleFamily(object.lhs, catalogState) : undefined;

        const pairingErrors = isComparison ? comparisonPairingErrors(object, catalogState) : [];

        return (
            <fieldset
                aria-label={label}
                className="flex min-w-0 flex-col gap-3 rounded-md border p-3"
            >
                {value === undefined
                    && path === "condition.evaluation"
                    && !evaluationInline
                    && isRecord(fallback)
                    && fallback.kind === "bar_close" && (
                    <p className="text-muted-foreground text-xs">
                        At bar close
                    </p>
                )}
                {showFieldActions && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium">{label}</span>
                        <Button onClick={() => onChange(value === undefined ? initialValue(node) : undefined)} size="sm" type="button" variant="ghost">
                            {value === undefined ? "Configure" : "Clear"}
                        </Button>
                    </div>
                )}
                {(value !== undefined || optionalInline || evaluationInline) && (
                    <>
                        {variants.length > 1 && (
                            <DropdownSelect
                                aria-label={`${label} variant`}
                                className="w-fit max-w-full self-start"
                                onValueChange={next =>
                                    onChange(
                                        initialValue(variants[Number(next)]),
                                    )}
                                options={variants.map((candidate, index) => {
                                    const discriminator = Object.values(
                                        isRecord(candidate.properties)
                                            ? candidate.properties
                                            : {},
                                    )
                                        .map(child =>
                                            schemaMember(child, "enum"),
                                        )
                                        .find(
                                            items =>
                                                Array.isArray(items)
                                                && items.length === 1,
                                        );

                                    return {
                                        label: Array.isArray(discriminator)
                                            ? enumWords(
                                                    String(discriminator[0]),
                                                )
                                            : `Option ${index + 1}`,
                                        value: String(index),
                                    };
                                })}
                                placeholder="Choose a configuration"
                                value={
                                    variantIndex >= 0
                                        ? String(variantIndex)
                                        : undefined
                                }
                            />
                        )}
                        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                            {fields.map(({ child, key, label: childLabel }) => builtIn && key === "indicator_id"
                                ? (
                                        <AlertIndicatorFields allowedScaleFamily={allowedScaleFamily} catalog={indicatorCatalog} id={id} key={key} object={object} onChange={onChange} position={indicatorPositionOf(path)} />
                                    )
                                : (
                                        <div
                                            className="col-span-full flex min-w-0 flex-col gap-1"
                                            key={key}
                                        >
                                            <label
                                                className="text-sm font-medium"
                                                htmlFor={`${id}-${key}`}
                                            >
                                                {childLabel}
                                            </label>
                                            <AlertStructuredValue
                                                alertType={alertType}
                                                allowedScaleFamily={key === "rhs" ? lhsScaleFamily : undefined}
                                                closeOnly={closeOnly}
                                                context={context}
                                                evaluationPolicies={evaluationPolicies}
                                                id={`${id}-${key}`}
                                                indicatorCatalog={indicatorCatalog}
                                                label={childLabel}
                                                onChange={(next) => {
                                                    const nextFields = key === "kind" ? variantFields(alertType, path, next) : undefined;

                                                    const updated = nextFields
                                                        ? Object.fromEntries(Object.entries(object).filter(([field]) => nextFields.includes(field)))
                                                        : { ...object };

                                                    if (next === undefined)
                                                        delete updated[key];
                                                    else updated[key] = next;

                                                    if (key === "rhs" && path === "condition.condition" && next !== undefined) {
                                                        const allowed = indicatorComparatorsFor(next, indicatorCatalog && indicatorCatalogState(indicatorCatalog));

                                                        const [fallbackComparator] = allowed;

                                                        // No allowed comparator: keep the person's choice for Check to name, never write an empty one.
                                                        if (fallbackComparator && typeof updated.comparator === "string" && !allowed.includes(updated.comparator)) updated.comparator = fallbackComparator;
                                                    }

                                                    onChange(optionalInline && Object.keys(updated).length === 0 ? undefined : updated);
                                                }}
                                                path={path ? `${path}.${key}` : key}
                                                required={
                                                    (Array.isArray(node.required) && node.required.includes(key))
                                                    || (path === "condition.evaluation" && object.kind === "pre_close" && key === "offset_minutes")
                                                }
                                                schema={child}
                                                scriptChoices={scriptChoices}
                                                unavailableChoices={
                                                    unavailableIndicatorChoices({ alertType, allowedScaleFamily, catalog: indicatorCatalog, child, closeOnly, evaluationPolicies, key, object, path }) ?? unavailableByField?.(key)
                                                }
                                                value={value === undefined && key === "kind" ? projectedKind : object[key]}
                                            />
                                            {editableScriptMap && Object.hasOwn(object, key) && !Object.hasOwn(declared, key) && (
                                                <Button
                                                    className="w-fit"
                                                    onClick={() => {
                                                        const updated = { ...object };

                                                        delete updated[key];

                                                        onChange(Object.keys(updated).length ? updated : undefined);
                                                    }}
                                                    size="sm"
                                                    type="button"
                                                    variant="outline"
                                                >
                                                    {`Remove ${key}`}
                                                </Button>
                                            )}
                                        </div>
                                    ))}
                        </div>
                        {pairingErrors.map(message => (
                            <p className="text-destructive text-xs" key={message} role="alert">{message}</p>
                        ))}
                        {(node.additionalProperties
                            || Object.keys(properties).length === 0) && (
                            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                                {availableKeys
                                    ? (
                                            <DropdownSelect
                                                aria-label={`${label} field name`}
                                                onValueChange={setName}
                                                options={availableKeys.map(key => ({ label: key, value: key }))}
                                                placeholder="Select a declared external input"
                                                value={availableKeys.includes(name) ? name : undefined}
                                            />
                                        )
                                    : (
                                            <Input aria-label={`${label} field name`} onChange={event => setName(event.target.value)} placeholder="Field name" value={name} />
                                        )}
                                {!entrySchema && (
                                    <DropdownSelect
                                        aria-label={`${label} value type`}
                                        onValueChange={setKind}
                                        options={["string", "number", "boolean", "null", "object", "array"].map(entry => ({ label: fieldLabel(entry), value: entry }))}
                                        value={kind}
                                    />
                                )}
                                <Button
                                    disabled={
                                        !name.trim()
                                        || Object.hasOwn(object, name.trim())
                                        || (availableKeys !== undefined && !availableKeys.includes(name))
                                    }
                                    onClick={() => {
                                        onChange({
                                            ...object,
                                            [name.trim()]: initialValue(entrySchema ?? { type: kind }),
                                        });

                                        setName("");
                                    }}
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                >
                                    Add field
                                </Button>
                            </div>
                        )}
                    </>
                )}
            </fieldset>
        );
    }

    if (type === "array") {
        const entries = Array.isArray(value) ? value : [];

        const ruleLabel = path === "condition.yoy_rules"
            ? "growth rule"
            : path === "condition.rules" ? "rule" : undefined;

        const enumItems
            = isRecord(node.items) && Array.isArray(node.items.enum)
                ? node.items.enum
                : null;

        if (enumItems) {
            const declared = enumItems.filter(
                (entry: unknown): entry is boolean | null | number | string =>
                    entry === null
                    || ["boolean", "number", "string"].includes(typeof entry),
            );

            if (declared.length === enumItems.length) {
                const keyOf = (entry: JsonValue): string =>
                    `${typeof entry}:${JSON.stringify(entry)}`;

                const choices = [
                    ...new Map(
                        [...declared, ...entries].map(entry => [
                            keyOf(entry),
                            {
                                label: enumWords(String(entry)),
                                original: entry,
                                value: keyOf(entry),
                            },
                        ]),
                    ).values(),
                ];

                const byKey = new Map(
                    choices.map(choice => [choice.value, choice.original]),
                );

                return (
                    <DropdownMultiSelect
                        aria-label={label}
                        className="w-fit max-w-full self-start"
                        id={id}
                        onValueChange={next =>
                            onChange(
                                next
                                    .map(key => byKey.get(key))
                                    .filter(
                                        (entry): entry is JsonValue =>
                                            entry !== undefined,
                                    ),
                            )}
                        options={choices}
                        placeholder="Choose values"
                        searchable={choices.length > 8}
                        value={entries.map(keyOf)}
                    />
                );
            }
        }

        return (
            <div
                aria-label={label}
                className="flex min-w-0 flex-col gap-3"
                role="group"
            >
                {entries.map((entry, index) => (
                    <div
                        className="flex min-w-0 items-start gap-2 rounded-md border p-3"
                        key={index}
                    >
                        <div className="min-w-0 flex-1">
                            <AlertStructuredValue
                                alertType={alertType}
                                closeOnly={closeOnly}
                                context={context}
                                evaluationPolicies={evaluationPolicies}
                                id={`${id}-${index}`}
                                indicatorCatalog={indicatorCatalog}
                                label={`${label} ${index + 1}`}
                                onChange={next =>
                                    onChange(
                                        entries.map((existing, at) =>
                                            at === index
                                                ? (next ?? null)
                                                : existing,
                                        ),
                                    )}
                                path={`${path}.${index}`}
                                required
                                schema={node.items}
                                scriptChoices={scriptChoices}
                                unavailableByField={isRecord(entry) && (path === "condition.yoy_rules" || path === "condition.rules")
                                    ? key => unavailableGrowthChoices(path.slice("condition.".length), key, entry, entries.filter((_, at) => at !== index).filter(isRecord<JsonValue>))
                                    : undefined}
                                value={entry}
                            />
                        </div>
                        <Button
                            aria-label={`Remove ${ruleLabel ?? label} ${index + 1}`}
                            onClick={() =>
                                onChange(
                                    !required && entries.length === 1 ? undefined : entries.filter((_, at) => at !== index),
                                )}
                            size="sm"
                            type="button"
                            variant="ghost"
                        >
                            Remove
                        </Button>
                    </div>
                ))}
                <div className="flex flex-wrap gap-2">
                    <Button
                        disabled={
                            typeof node.maxItems === "number"
                            && entries.length >= node.maxItems
                        }
                        onClick={() =>
                            onChange([...entries, initialValue(node.items)])}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        Add
                        {" "}
                        {ruleLabel ?? label.toLowerCase()}
                    </Button>
                    {value !== undefined && !ruleLabel && (
                        <Button
                            onClick={() => onChange(undefined)}
                            size="sm"
                            type="button"
                            variant="ghost"
                        >
                            Clear
                            {" "}
                            {label.toLowerCase()}
                        </Button>
                    )}
                </div>
            </div>
        );
    }

    if (type === "boolean")
        return (
            <DropdownSelect
                aria-label={label}
                className="w-fit max-w-full self-start"
                id={id}
                label={
                    displayedScalar !== undefined
                    && !["false", "true"].includes(String(displayedScalar))
                        ? displayedScalar === null
                            ? "No value"
                            : String(displayedScalar)
                        : undefined
                }
                onValueChange={next =>
                    onChange(next === "__unset" ? undefined : next === "true")}
                options={[
                    ...(!required && fallback === undefined
                        ? [{ label: unsetLabel, value: "__unset" }]
                        : []),
                    { label: "Yes", value: "true" },
                    { label: "No", value: "false" },
                ]}
                placeholder={`Select ${label.toLowerCase()}`}
                value={
                    displayedScalar === undefined
                        ? required
                            ? undefined
                            : "__unset"
                        : String(displayedScalar)
                }
            />
        );

    if (type === "null")
        return <span className="text-muted-foreground">No value</span>;

    const numeric = type === "number" || type === "integer";

    if (/(?:^|[.-])metric_id$/u.test(id))
        return (
            <AlertMetricPicker
                id={id}
                label={label}
                onChange={next => onChange(next || undefined)}
                unavailableChoices={unavailableChoices}
                value={typeof value === "string" ? value : ""}
            />
        );

    if (/(?:^|[.-])timezone$/u.test(id))
        return (
            <AlertTimeZonePicker
                effectiveDefault={
                    typeof fallback === "string" ? fallback : undefined
                }
                id={id}
                onChange={next => onChange(next || undefined)}
                required={required || path === "trigger.active_window.timezone"}
                value={typeof value === "string" ? value : ""}
            />
        );

    return (
        <Input
            aria-label={label}
            id={id}
            max={typeof node.maximum === "number" ? node.maximum : undefined}
            min={typeof node.minimum === "number" ? node.minimum : undefined}
            onChange={event =>
                onChange(
                    event.target.value === ""
                        ? undefined
                        : numeric
                            ? Number(event.target.value)
                            : event.target.value,
                )}
            placeholder={
                value === undefined
                && (typeof fallback === "string" || typeof fallback === "number")
                    ? String(fallback)
                    : undefined
            }
            step={type === "integer" ? 1 : "any"}
            type={numeric ? "number" : "text"}
            value={
                typeof value === "string" || typeof value === "number"
                    ? value
                    : ""
            }
        />
    );
}

const detailOptionLabels = new Map(Object.entries(STRUCTURED_OPTION_LABELS).map(([path, labels]) => [path, new Map(Object.entries(labels ?? {}))]));

const noDetailLabel = () => undefined;

/** Use the stored discriminator to label only codes in its published variant. */
function storedDetailSchema(schema: unknown, value: unknown): Record<string, unknown> {
    const node = structuredNode(schema);

    const variants = variantsOf(node).map(structuredNode).filter(variant => variant.type !== "null");

    if (variants.length === 1) return storedDetailSchema(variants[0], value);

    if (!isRecord(value)) return node;

    return variants.find(variant => isRecord(variant.properties) && Object.entries(variant.properties).some(([key, member]) => {
        const field = structuredNode(member);

        return (Object.hasOwn(field, "const") && field.const === value[key])
            || (Array.isArray(field.enum) && field.enum.length === 1 && field.enum.includes(value[key]));
    })) ?? node;
}

/** Stored nested settings in labelled rows; user-provided strings remain verbatim. */
export function AlertStructuredDetails({
    labelCode = noDetailLabel,
    path = "",
    schema,
    value,
    verbatimKeys = false,
}: {
    labelCode?: (path: string, value: string) => string | undefined;
    path?: string;
    schema?: unknown;
    value: unknown;
    verbatimKeys?: boolean;
}) {
    if (value === undefined || value === null)
        return <span className="text-muted-foreground">No value</span>;

    const node = storedDetailSchema(schema, value);

    if (Array.isArray(value))
        return value.length === 0
            ? (
                    <span className="text-muted-foreground">None</span>
                )
            : (
                    <ul className="flex min-w-0 flex-col gap-2">
                        {value.map((entry, index) => (
                            <li className="min-w-0" key={index}>
                                <AlertStructuredDetails
                                    labelCode={labelCode}
                                    path={`${path}[]`}
                                    schema={node.items}
                                    value={entry}
                                    verbatimKeys={verbatimKeys}
                                />
                            </li>
                        ))}
                    </ul>
                );

    if (isRecord(value))
        return (
            <dl className="flex min-w-0 flex-col divide-y">
                {Object.entries(value).map(([key, entry]) => (
                    <div
                        className="grid min-w-0 gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-3"
                        key={key}
                    >
                        <dt className="text-muted-foreground">
                            {verbatimKeys ? key : fieldLabel(key)}
                        </dt>
                        <dd className="min-w-0 break-words">
                            <AlertStructuredDetails
                                labelCode={labelCode}
                                path={path ? `${path}.${key}` : key}
                                schema={schemaMember(node, "properties", key) ?? node.additionalProperties}
                                value={entry}
                                verbatimKeys={verbatimKeys}
                            />
                        </dd>
                    </div>
                ))}
            </dl>
        );

    if (typeof value === "string" && !verbatimKeys) {
        const label = labelCode(path, value);

        const currentOption = (Object.hasOwn(node, "const") && node.const === value)
            || (Array.isArray(node.enum) && node.enum.includes(value));

        const optionPath = `condition.${path.replaceAll("[]", ".#")}`;

        const optionLabel = detailOptionLabels.get(optionPath)?.get(value);

        return <span className="break-words">{label ?? (currentOption ? optionLabel ?? enumWords(value) : value)}</span>;
    }

    return <span className="break-words">{typeof value === "boolean" ? value ? "Yes" : "No" : String(value)}</span>;
}
