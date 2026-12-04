import * as React from "react";

import type { AlertDefaultContext } from "@/lib/alerts/effective-defaults";
import type { JsonValue } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import {
    DropdownMultiSelect,
    DropdownSelect,
} from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import {
    fieldLabel,
    kindMembersOf,
    omittedKindsAt,
    schemaMember,
    schemaNodeOf,
    schemaVariantsOf,
    structuredControlOf,
} from "@/lib/alerts/condition-fields";
import { effectiveAlertDefault } from "@/lib/alerts/effective-defaults";
import { enumWords } from "@/lib/alerts/labels";
import { isRecord } from "@/lib/guards";

import { NodeScriptVersionPicker } from "./alert-form-pickers";
import { IndicatorParamsEditor, IndicatorPicker, IndicatorSeriesPicker } from "./alert-indicator-pickers";
import { AlertMetricPicker } from "./alert-metric-picker";
import { AlertTimeZonePicker } from "./alert-time-zone-picker";

export function structuredTextValue(text: string): JsonValue | undefined {
    try {
        return text.trim() ? JSON.parse(text) : undefined;
    }
    catch {
        return undefined;
    }
}

function initialValue(schema: unknown): JsonValue {
    const node = schemaNodeOf(schema);

    const variant = schemaVariantsOf(node).find(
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
    context = {},
    generic = false,
    id,
    label,
    omitOptions = [],
    onChange,
    onPickIndicator,
    path = "",
    required = false,
    schema,
    siblings = {},
    value,
}: {
    id: string;
    alertType?: string;
    path?: string;
    required?: boolean;
    context?: AlertDefaultContext;
    /** Draw this node by its schema alone (no named picker): an indicator's params before the catalog names them. */
    generic?: boolean;
    label: string;
    /** Enum values this node may not take here (a left operand is never a constant). */
    omitOptions?: ReadonlyArray<string>;
    onChange: (value: JsonValue | undefined) => void;
    /** An `indicator_id` leaf: the parent operand takes the pick (and resets its series and parameters). */
    onPickIndicator?: (id: string | undefined, seriesKeys: ReadonlyArray<string>) => void;
    schema: unknown;
    /** The parent object's value (a series key / params leaf reads its operand's `indicator_id`). */
    siblings?: Readonly<Record<string, JsonValue>>;
    value: JsonValue | undefined;
}) {
    const [name, setName] = React.useState("");

    const [kind, setKind] = React.useState("string");

    const raw = schemaNodeOf(schema);

    const variants = schemaVariantsOf(raw).filter(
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

    const options = Array.isArray(node.enum)
        ? node.enum.filter(entry => !omitOptions.includes(String(entry)))
        : [];

    // The one decision of which control a node gets (`condition-fields.ts`; the parity census grades it).
    const control = structuredControlOf(node, variants.length > 0, value, generic ? "" : id);

    const indicatorId = typeof siblings.indicator_id === "string" ? siblings.indicator_id : "";

    if (control === "indicator-picker")
        return (
            <IndicatorPicker
                id={id}
                label={label}
                onPick={(picked, entry) =>
                    onPickIndicator
                        ? onPickIndicator(picked, entry?.series_keys ?? [])
                        : onChange(picked)}
                required={required}
                value={typeof value === "string" ? value : ""}
            />
        );

    if (control === "indicator-series-picker")
        return (
            <IndicatorSeriesPicker
                id={id}
                indicatorId={indicatorId}
                label={label}
                onChange={onChange}
                required={required}
                value={typeof value === "string" ? value : ""}
            />
        );

    if (control === "indicator-params")
        return (
            <IndicatorParamsEditor
                fallback={(
                    <AlertStructuredValue
                        alertType={alertType}
                        context={context}
                        generic
                        id={id}
                        label={label}
                        onChange={onChange}
                        path={path}
                        required={required}
                        schema={schema}
                        value={value}
                    />
                )}
                id={id}
                indicatorId={indicatorId}
                label={label}
                onChange={onChange}
                value={value}
            />
        );

    if (control === "script-version-picker")
        return (
            <NodeScriptVersionPicker
                id={id}
                onChange={next => onChange(next || undefined)}
                required={required}
                value={typeof value === "string" ? value : ""}
            />
        );

    if (control === "structured-decimal")
        return (
            <div className="flex flex-wrap items-center gap-2">
                <Input
                    aria-label={label}
                    className="w-40"
                    id={id}
                    inputMode="decimal"
                    onChange={event =>
                        onChange(event.target.value.trim() === "" ? undefined : event.target.value.trim())}
                    pattern={typeof node.pattern === "string" ? node.pattern : undefined}
                    placeholder="0"
                    value={typeof value === "string" || typeof value === "number" ? String(value) : ""}
                />
                <span className="text-muted-foreground text-xs">in the metric&apos;s unit</span>
            </div>
        );

    if (control === "structured-select")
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
                        label: enumWords(String(entry)),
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

    if (control === "structured-object") {
        const declared = isRecord(node.properties) ? node.properties : {};

        // A map whose values have one published schema (`series_inputs` → `ScriptSeriesInputInput`) draws every entry
        // with it, and adds an entry by its key alone; a free map (`inputs`) keeps the value-type choice.
        const entrySchema = isRecord(node.additionalProperties) ? node.additionalProperties : undefined;

        const allProperties: Record<string, unknown> = {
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

        // A kind-discriminated object shows the chosen kind's members (`KIND_MEMBERS`); a kind change drops the rest.
        const members = kindMembersOf(node, object);

        const properties = members
            ? Object.fromEntries(Object.entries(allProperties).filter(([key]) => members.includes(key)))
            : allProperties;

        const setMember = (key: string, next: JsonValue | undefined) => {
            const updated = { ...object };

            if (next === undefined) delete updated[key];
            else updated[key] = next;

            const kept = key === "kind" ? kindMembersOf(node, updated) : null;

            onChange(kept ? Object.fromEntries(Object.entries(updated).filter(([member]) => kept.includes(member))) : updated);
        };

        const pickIndicator = (picked: string | undefined, seriesKeys: ReadonlyArray<string>) => {
            const { indicator_id: _id, params: _params, series_key: _series, ...rest } = object;

            onChange({
                ...rest,
                ...(picked ? { indicator_id: picked } : {}),
                ...(picked && seriesKeys.length === 1 ? { series_key: seriesKeys[0] } : {}),
            });
        };

        return (
            <fieldset
                aria-label={label}
                className="flex min-w-0 flex-col gap-3 rounded-md border p-3"
            >
                {value === undefined
                    && path === "condition.evaluation"
                    && isRecord(fallback)
                    && fallback.kind === "bar_close" && (
                    <p className="text-muted-foreground text-xs">
                        At bar close
                    </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium">{label}</span>
                    <Button
                        onClick={() =>
                            onChange(
                                value === undefined
                                    ? initialValue(node)
                                    : undefined,
                            )}
                        size="sm"
                        type="button"
                        variant="ghost"
                    >
                        {value === undefined ? "Configure" : "Clear"}
                    </Button>
                </div>
                {value !== undefined && (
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
                            {Object.entries(properties).map(([key, child]) => (
                                <div
                                    className="col-span-full flex min-w-0 flex-col gap-1"
                                    key={key}
                                >
                                    <label
                                        className="text-sm font-medium"
                                        htmlFor={`${id}-${key}`}
                                    >
                                        {fieldLabel(key)}
                                    </label>
                                    <AlertStructuredValue
                                        alertType={alertType}
                                        context={context}
                                        id={`${id}-${key}`}
                                        label={fieldLabel(key)}
                                        omitOptions={key === "kind" ? omittedKindsAt(node, path) : undefined}
                                        onChange={next => setMember(key, next)}
                                        onPickIndicator={key === "indicator_id" ? pickIndicator : undefined}
                                        path={path ? `${path}.${key}` : key}
                                        required={
                                            Array.isArray(node.required)
                                            && node.required.includes(key)
                                        }
                                        schema={child}
                                        siblings={object}
                                        value={object[key]}
                                    />
                                </div>
                            ))}
                        </div>
                        {(node.additionalProperties
                            || Object.keys(properties).length === 0) && (
                            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                                <Input
                                    aria-label={`${label} field name`}
                                    onChange={event =>
                                        setName(event.target.value)}
                                    placeholder="Field name"
                                    value={name}
                                />
                                {!entrySchema && (
                                    <DropdownSelect
                                        aria-label={`${label} value type`}
                                        onValueChange={setKind}
                                        options={[
                                            "string",
                                            "number",
                                            "boolean",
                                            "null",
                                            "object",
                                            "array",
                                        ].map(entry => ({
                                            label: fieldLabel(entry),
                                            value: entry,
                                        }))}
                                        value={kind}
                                    />
                                )}
                                <Button
                                    disabled={
                                        !name.trim()
                                        || Object.hasOwn(object, name.trim())
                                    }
                                    onClick={() => {
                                        onChange({
                                            ...object,
                                            [name.trim()]: initialValue(
                                                entrySchema ?? { type: kind },
                                            ),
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

    if (control === "structured-multi-select" || control === "structured-list") {
        const entries = Array.isArray(value) ? value : [];

        const enumItems
            = isRecord(node.items) && Array.isArray(node.items.enum)
                ? node.items.enum
                : [];

        if (control === "structured-multi-select") {
            const declared = enumItems.filter(
                (entry: unknown): entry is boolean | null | number | string =>
                    entry === null
                    || ["boolean", "number", "string"].includes(typeof entry),
            );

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
                                context={context}
                                id={`${id}-${index}`}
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
                                value={entry}
                            />
                        </div>
                        <Button
                            aria-label={`Remove ${label} ${index + 1}`}
                            onClick={() =>
                                onChange(
                                    entries.filter((_, at) => at !== index),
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
                        {label.toLowerCase()}
                    </Button>
                    {value !== undefined && (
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

    if (control === "structured-yes-no")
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

    if (control === "structured-null")
        return <span className="text-muted-foreground">No value</span>;

    const numeric = control === "structured-number";

    if (control === "metric-picker")
        return (
            <AlertMetricPicker
                id={id}
                label={label}
                onChange={next => onChange(next || undefined)}
                value={typeof value === "string" ? value : ""}
            />
        );

    if (control === "timezone-picker")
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
            step={node.type === "integer" ? 1 : "any"}
            type={numeric ? "number" : "text"}
            value={
                typeof value === "string" || typeof value === "number"
                    ? value
                    : ""
            }
        />
    );
}

/** The published schema of one member of a stored object (a declared property, else the map's entry schema). */
function memberSchemaOf(schema: unknown, key: string): unknown {
    const node = schemaNodeOf(schema);

    const holders = [node, ...schemaVariantsOf(node)];

    for (const holder of holders) {
        const child = isRecord(holder.properties) ? holder.properties[key] : undefined;

        if (child !== undefined) return child;
    }

    return isRecord(node.additionalProperties) ? node.additionalProperties : undefined;
}

/**
 * Stored nested settings in labelled rows; user-provided strings remain verbatim. With the published `schema`, an enum
 * leaf reads in the form's words (`crossing_up` → "crossing up") and an `indicator_id` by its catalog name (`names`), as
 * the form shows them (X29).
 */
export function AlertStructuredDetails({
    field,
    names,
    schema,
    value,
    verbatimKeys = false,
}: {
    /** The member this value is (`indicator_id` is named through `names`). */
    field?: string;
    names?: { indicator: (id: string) => string };
    schema?: unknown;
    value: unknown;
    verbatimKeys?: boolean;
}) {
    if (value === undefined || value === null)
        return <span className="text-muted-foreground">No value</span>;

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
                                    names={names}
                                    schema={schema === undefined ? undefined : schemaNodeOf(schema).items}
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
                                field={key}
                                names={names}
                                schema={schema === undefined ? undefined : memberSchemaOf(schema, key)}
                                value={entry}
                                verbatimKeys={verbatimKeys}
                            />
                        </dd>
                    </div>
                ))}
            </dl>
        );

    const node = schema === undefined ? {} : schemaNodeOf(schema);

    const text = typeof value === "boolean"
        ? value
            ? "Yes"
            : "No"
        : typeof value === "string" && field === "indicator_id" && names
            ? names.indicator(value)
            : typeof value === "string" && Array.isArray(node.enum)
                ? enumWords(value)
                : String(value);

    return <span className="break-words">{text}</span>;
}
