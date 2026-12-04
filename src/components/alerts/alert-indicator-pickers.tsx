import type * as React from "react";

import type { JsonValue, V2IndicatorCatalogEntry, V2IndicatorCatalogParam } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import { DropdownMultiSelect, DropdownSelect } from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { isRecord } from "@/lib/guards";
import { useIndicatorCatalog } from "@/lib/reference/catalog-labels";

/**
 * The indicator operand's pickers (invinite alert-surface-parity Task 11, G8), over `GET /v1/catalog/indicators`
 * (`useIndicatorCatalog`, the hour-cached reference query): the indicator by name, one of its series keys, and its
 * parameters typed from the catalog. Drawn by `AlertStructuredValue` for every `…indicator_id` / `…series_key` /
 * `…params` leaf (an `indicator` condition's operands and filters, a script's `builtin_indicator` series inputs). Without
 * the catalog (loading, failed) a stored value stays visible and the field is typed text, so nothing is lost.
 */

const UNSET = "__unset";

const indicatorLabel = (entry: Pick<V2IndicatorCatalogEntry, "id" | "name">) =>
    entry.name && entry.name !== entry.id ? `${entry.name} (${entry.id})` : entry.id;

/** The eligible indicators grouped by family (the API's order within a family). */
function indicatorGroups(entries: ReadonlyArray<V2IndicatorCatalogEntry>) {
    const groups = new Map<string, Array<{ label: string; value: string }>>();

    for (const entry of entries) {
        const list = groups.get(entry.group) ?? [];

        list.push({ label: indicatorLabel(entry), value: entry.id });

        groups.set(entry.group, list);
    }

    return [...groups].map(([group, options]) => ({ label: group.replaceAll("_", " "), options }));
}

export function IndicatorPicker({
    id,
    label,
    onPick,
    required,
    value,
}: {
    id: string;
    label: string;
    /** The picked id and its catalog entry (the operand then resets its series and parameters). */
    onPick: (id: string | undefined, entry: undefined | V2IndicatorCatalogEntry) => void;
    required?: boolean;
    value: string;
}) {
    const catalog = useIndicatorCatalog(true);

    if (catalog.error && catalog.entries.length === 0) {
        return (
            <div className="flex flex-col gap-1">
                <Input aria-label={label} id={id} onChange={event => onPick(event.target.value.trim() || undefined, undefined)} placeholder="rsi" value={value} />
                <p className="text-destructive text-xs" role="alert">The indicator catalog could not be loaded; type the indicator id.</p>
            </div>
        );
    }

    const listed = catalog.entries.some(entry => entry.id === value);

    return (
        <DropdownSelect
            aria-label={label}
            aria-required={required}
            className="w-fit max-w-full self-start"
            groups={indicatorGroups(catalog.entries)}
            id={id}
            label={
                value && !listed
                    ? catalog.nameOf(value) === value ? value : indicatorLabel({ id: value, name: catalog.nameOf(value) })
                    : catalog.isLoading && !value ? "Loading indicators…" : undefined
            }
            onValueChange={next => onPick(next === UNSET ? undefined : next, catalog.entryOf(next))}
            options={required ? [] : [{ label: "No indicator", value: UNSET }]}
            placeholder="Choose an indicator"
            searchable
            value={value || undefined}
        />
    );
}

export function IndicatorSeriesPicker({
    id,
    indicatorId,
    label,
    onChange,
    required,
    value,
}: {
    id: string;
    indicatorId: string;
    label: string;
    onChange: (value: string | undefined) => void;
    required?: boolean;
    value: string;
}) {
    const catalog = useIndicatorCatalog(true);

    const entry = indicatorId ? catalog.entryOf(indicatorId) : undefined;

    if (!entry) {
        if (indicatorId && (catalog.error || (!catalog.isLoading && catalog.complete)))
            return <Input aria-label={label} id={id} onChange={event => onChange(event.target.value.trim() || undefined)} placeholder="Series key" value={value} />;

        return (
            <DropdownSelect
                aria-label={label}
                className="w-fit max-w-full self-start"
                disabled
                id={id}
                label={value || (indicatorId ? "Loading series…" : "Choose an indicator first")}
                onValueChange={() => undefined}
                options={[]}
                value={undefined}
            />
        );
    }

    return (
        <DropdownSelect
            aria-label={label}
            aria-required={required}
            className="w-fit max-w-full self-start"
            id={id}
            label={value && !entry.series_keys.includes(value) ? value : undefined}
            onValueChange={next => onChange(next === UNSET ? undefined : next)}
            options={[
                ...(required ? [] : [{ label: "Not set", value: UNSET }]),
                ...entry.series_keys.map(key => ({ label: key.replaceAll("_", " "), value: key })),
            ]}
            placeholder="Choose a series"
            value={value || undefined}
        />
    );
}

/** Numbers of a `number[]` parameter typed as a comma list ("" = the default; anything not a number is kept as text). */
const numberListOf = (text: string): Array<number> | string => {
    const parts = text.split(",").map(part => part.trim()).filter(Boolean);

    const numbers = parts.map(Number);

    return numbers.every(Number.isFinite) ? numbers : text;
};

const defaultWords = (param: V2IndicatorCatalogParam) =>
    param.default === null ? "Off" : `Default ${Array.isArray(param.default) ? param.default.join(", ") : String(param.default)}`;

const boundsText = (param: V2IndicatorCatalogParam) =>
    param.minimum !== undefined && param.maximum !== undefined
        ? `${param.minimum}–${param.maximum}`
        : param.minimum === undefined
            ? param.maximum === undefined ? "" : `≤ ${param.maximum}`
            : `≥ ${param.minimum}`;

function ParamField({
    id,
    onChange,
    param,
    value,
}: {
    id: string;
    onChange: (value: JsonValue | undefined) => void;
    param: V2IndicatorCatalogParam;
    value: JsonValue | undefined;
}) {
    const options = param.options ?? [];

    if (param.type === "boolean") {
        return (
            <DropdownSelect
                aria-label={param.name}
                className="w-fit max-w-full self-start"
                id={id}
                onValueChange={next => onChange(next === UNSET ? undefined : next === "true")}
                options={[{ label: defaultWords(param), value: UNSET }, { label: "Yes", value: "true" }, { label: "No", value: "false" }]}
                value={typeof value === "boolean" ? String(value) : UNSET}
            />
        );
    }

    if (param.type === "source[]") {
        const picked = Array.isArray(value) ? value.map(String) : [];

        return (
            <DropdownMultiSelect
                aria-label={param.name}
                className="w-fit max-w-full self-start"
                id={id}
                onValueChange={next => onChange(next.length > 0 ? next : undefined)}
                options={options.map(option => ({ label: option, value: option }))}
                placeholder={defaultWords(param)}
                value={picked}
            />
        );
    }

    if ((param.type === "source" || param.type === "string") && options.length > 0) {
        return (
            <DropdownSelect
                aria-label={param.name}
                className="w-fit max-w-full self-start"
                id={id}
                label={typeof value === "string" && !options.includes(value) ? value : undefined}
                onValueChange={next => onChange(next === UNSET ? undefined : next)}
                options={[{ label: defaultWords(param), value: UNSET }, ...options.map(option => ({ label: option, value: option }))]}
                value={typeof value === "string" ? value : UNSET}
            />
        );
    }

    if (param.type === "number[]") {
        return (
            <Input
                aria-label={param.name}
                id={id}
                inputMode="decimal"
                onChange={event => onChange(event.target.value.trim() === "" ? undefined : numberListOf(event.target.value))}
                placeholder={`${defaultWords(param)} (comma list)`}
                value={Array.isArray(value) ? value.join(", ") : typeof value === "string" ? value : ""}
            />
        );
    }

    const numeric = param.type === "integer" || param.type === "number";

    return (
        <Input
            aria-label={param.name}
            id={id}
            max={param.maximum}
            min={param.minimum}
            onChange={event =>
                onChange(event.target.value === "" ? undefined : numeric ? Number(event.target.value) : event.target.value)}
            placeholder={defaultWords(param)}
            step={param.type === "integer" ? 1 : "any"}
            type={numeric ? "number" : "text"}
            value={typeof value === "number" || typeof value === "string" ? value : ""}
        />
    );
}

/**
 * An indicator operand's `params`: one field per parameter the catalog lists for the picked indicator (its type,
 * bounds and default; empty = the default). A stored parameter the catalog does not list is kept and removable. With
 * no indicator picked or no catalog entry, `fallback` (the generic object editor) is drawn instead.
 */
export function IndicatorParamsEditor({
    fallback,
    id,
    indicatorId,
    label,
    onChange,
    value,
}: {
    fallback: React.ReactNode;
    id: string;
    indicatorId: string;
    label: string;
    onChange: (value: JsonValue | undefined) => void;
    value: JsonValue | undefined;
}) {
    const catalog = useIndicatorCatalog(true);

    const entry = indicatorId ? catalog.entryOf(indicatorId) : undefined;

    if (!entry) return <>{fallback}</>;

    const object = isRecord<JsonValue>(value) ? value : {};

    const write = (name: string, next: JsonValue | undefined) => {
        const updated = { ...object };

        if (next === undefined) delete updated[name];
        else updated[name] = next;

        onChange(Object.keys(updated).length > 0 ? updated : undefined);
    };

    const declared = new Set(entry.params.map(param => param.name));

    const others = Object.keys(object).filter(name => !declared.has(name));

    if (entry.params.length === 0 && others.length === 0)
        return <p className="text-muted-foreground">{`${entry.name} takes no parameters.`}</p>;

    return (
        <fieldset aria-label={label} className="grid min-w-0 gap-3 sm:grid-cols-2" data-testid="indicator-params">
            {entry.params.map((param) => {
                const fieldId = `${id}-${param.name}`;

                const bounds = boundsText(param);

                return (
                    <div className="flex min-w-0 flex-col gap-1" key={param.name}>
                        <label className="text-sm font-medium" htmlFor={fieldId}>{param.name}</label>
                        <ParamField id={fieldId} onChange={next => write(param.name, next)} param={param} value={object[param.name]} />
                        <p className="text-muted-foreground text-xs">{[param.description, bounds].filter(Boolean).join(" · ")}</p>
                    </div>
                );
            })}
            {others.map(name => (
                <div className="col-span-full flex flex-wrap items-center gap-2" key={name}>
                    <span className="text-muted-foreground">{`${name} = ${JSON.stringify(object[name])} (not a parameter of ${entry.name})`}</span>
                    <Button onClick={() => write(name, undefined)} size="sm" type="button" variant="ghost">Remove</Button>
                </div>
            ))}
        </fieldset>
    );
}
