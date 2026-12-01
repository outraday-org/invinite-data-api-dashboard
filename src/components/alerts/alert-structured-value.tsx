import * as React from "react";

import type { AlertDefaultContext } from "@/lib/alerts/effective-defaults";
import type { JsonValue } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import {
    DropdownMultiSelect,
    DropdownSelect,
} from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { fieldLabel } from "@/lib/alerts/condition-fields";
import { effectiveAlertDefault } from "@/lib/alerts/effective-defaults";
import { enumWords } from "@/lib/alerts/labels";
import { isRecord } from "@/lib/guards";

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

function initialValue(schema: unknown): JsonValue {
    const node = isRecord(schema) ? schema : {};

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
    context = {},
    id,
    label,
    onChange,
    path = "",
    required = false,
    schema,
    value,
}: {
    id: string;
    alertType?: string;
    path?: string;
    required?: boolean;
    context?: AlertDefaultContext;
    label: string;
    onChange: (value: JsonValue | undefined) => void;
    schema: unknown;
    value: JsonValue | undefined;
}) {
    const [name, setName] = React.useState("");

    const [kind, setKind] = React.useState("string");

    const raw = isRecord(schema) ? schema : {};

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

    const options = Array.isArray(node.enum) ? node.enum : null;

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

    if (type === "object") {
        const declared = isRecord(node.properties) ? node.properties : {};

        const properties = {
            ...Object.fromEntries(
                Object.entries(object).map(([key, entry]) => [
                    key,
                    {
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
                                        onChange={(next) => {
                                            const updated = { ...object };

                                            if (next === undefined)
                                                delete updated[key];
                                            else updated[key] = next;

                                            onChange(updated);
                                        }}
                                        path={path ? `${path}.${key}` : key}
                                        required={
                                            Array.isArray(node.required)
                                            && node.required.includes(key)
                                        }
                                        schema={child}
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
                                <Button
                                    disabled={
                                        !name.trim()
                                        || Object.hasOwn(object, name.trim())
                                    }
                                    onClick={() => {
                                        onChange({
                                            ...object,
                                            [name.trim()]: initialValue({
                                                type: kind,
                                            }),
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

/** Stored nested settings in labelled rows; user-provided strings remain verbatim. */
export function AlertStructuredDetails({
    value,
    verbatimKeys = false,
}: {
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
                                value={entry}
                                verbatimKeys={verbatimKeys}
                            />
                        </dd>
                    </div>
                ))}
            </dl>
        );

    return (
        <span className="break-words">
            {typeof value === "boolean"
                ? value
                    ? "Yes"
                    : "No"
                : String(value)}
        </span>
    );
}
