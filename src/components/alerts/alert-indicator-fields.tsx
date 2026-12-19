import { useState } from "react";

import type { IndicatorCatalogQuery, IndicatorOutput, IndicatorPosition, IndicatorScaleFamily } from "@/lib/alerts/indicator-capabilities";
import type { JsonValue, V2IndicatorCatalogEntry } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownMultiSelect, DropdownSelect } from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { capabilitiesNeedNewerApi, indicatorCatalogState, isRollingExtremeParameter, lifecycleOutput, outputAllowed, parameterApplies } from "@/lib/alerts/indicator-capabilities";
import { enumWords } from "@/lib/alerts/labels";
import { isTierError } from "@/lib/api/errors";
import { useIndicatorCatalogInfinite } from "@/lib/api/queries";
import { isRecord } from "@/lib/guards";
import { useCompleteCatalog } from "@/lib/reference/catalog-labels";

const UNSET = "";

type IndicatorOperand = Partial<Record<"indicator_id" | "params" | "series_key", JsonValue>> & Record<string, JsonValue>;

const triggerClass = "w-fit max-w-full self-start";
type Parameter = V2IndicatorCatalogEntry["params"][number];

const catalogLabel = (label: string, id: string) => label === id ? id : `${label} (${id})`;

const outputMatchesScale = (output: IndicatorOutput, allowedScaleFamily?: IndicatorScaleFamily) =>
    !allowedScaleFamily || output.scale_family === allowedScaleFamily;

function indicatorGroups(entries: ReadonlyArray<V2IndicatorCatalogEntry>, position: IndicatorPosition, allowedScaleFamily?: IndicatorScaleFamily) {
    const groups = new Map<string, Array<{ label: string; value: string }>>();

    for (const entry of entries) {
        if (!entry.eligible || entry.group === "drawing") continue;

        if (entry.outputs && !entry.outputs.some(output => outputAllowed(output, position) && outputMatchesScale(output, allowedScaleFamily))) continue;

        const options = groups.get(entry.group) ?? [];

        options.push({ label: catalogLabel(entry.name, entry.id), value: entry.id });

        groups.set(entry.group, options);
    }

    return [...groups].map(([group, options]) => ({ label: enumWords(group), options }));
}

const originalText = (value: JsonValue) => typeof value === "string" ? value : JSON.stringify(value);

const defaultText = (param: Parameter) => param.default == null
    ? "Not set"
    : `Default: ${Array.isArray(param.default) ? param.default.join(", ") : String(param.default)}`;

function ParameterInput({ id, onChange, param, value }: {
    id: string;
    onChange: (value: JsonValue | undefined) => void;
    param: Parameter;
    value: JsonValue | undefined;
}) {
    const options = param.options?.map(option => ({ label: option, value: option })) ?? [];

    const fallback = defaultText(param);

    const [edited, setEdited] = useState(false);

    if (param.type === "boolean" || ((param.type === "source" || param.type === "string") && options.length)) {
        const choices = param.type === "boolean" ? [{ label: "Yes", value: "true" }, { label: "No", value: "false" }] : options;

        const current = value === undefined ? UNSET : originalText(value);

        return (
            <DropdownSelect
                aria-label={param.name}
                className={triggerClass}
                id={id}
                label={current && !choices.some(option => option.value === current) ? current : undefined}
                onValueChange={next => onChange(next === UNSET ? undefined : param.type === "boolean" ? next === "true" : next)}
                options={[{ label: fallback, value: UNSET }, ...choices]}
                value={current}
            />
        );
    }

    if (param.type === "source[]" && options.length) {
        const selected = Array.isArray(value) ? value.filter(entry => typeof entry === "string") : [];

        const unknown = selected.filter(entry => !options.some(option => option.value === entry));

        return (
            <DropdownMultiSelect
                aria-label={param.name}
                className={triggerClass}
                id={id}
                onValueChange={next => onChange(next.length ? next : undefined)}
                options={[...options, ...unknown.map(entry => ({ label: `${entry} (not listed)`, value: entry }))]}
                placeholder={fallback}
                value={selected}
            />
        );
    }

    if (param.type === "number[]" || param.type === "source[]")
        return <ListParameterInput id={id} onChange={onChange} param={param} value={value} />;

    const numeric = param.type === "integer" || param.type === "number";

    return (
        <Input
            aria-label={param.name}
            data-indicator-param={numeric && edited ? "" : undefined}
            id={id}
            max={param.maximum}
            min={param.minimum}
            onChange={(event) => {
                const { value: text } = event.target;

                setEdited(true);

                onChange(text === "" ? undefined : numeric ? Number(text) : text);
            }}
            placeholder={fallback}
            step={param.type === "integer" ? 1 : "any"}
            type={numeric ? "number" : "text"}
            value={value === undefined ? "" : originalText(value)}
        />
    );
}

function ListParameterInput({ id, onChange, param, value }: {
    id: string;
    onChange: (value: JsonValue | undefined) => void;
    param: Parameter;
    value: JsonValue | undefined;
}) {
    const formatted = Array.isArray(value) ? value.join(", ") : value === undefined ? "" : originalText(value);

    const [draft, setDraft] = useState<{ display: string; text: string }>();

    const [edited, setEdited] = useState(false);

    return (
        <Input
            aria-label={param.name}
            data-indicator-param={edited ? "" : undefined}
            id={id}
            onBlur={() => setDraft(undefined)}
            onChange={(event) => {
                const { value: text } = event.target;

                const parts = text.split(",").map(part => part.trim());

                const numbers = parts.map(Number);

                const next = !text.trim()
                    ? undefined
                    : param.type === "source[]"
                        ? parts
                        : numbers.every((number, index) => parts[index] && Number.isFinite(number)
                            && number >= (param.minimum ?? -Infinity) && number <= (param.maximum ?? Infinity))
                            ? numbers
                            : text;

                setEdited(true);

                setDraft({ display: Array.isArray(next) ? next.join(", ") : next ?? "", text });

                onChange(next);
            }}
            pattern={typeof value === "string" ? "(?!)" : undefined}
            placeholder={`${defaultText(param)} (comma-separated)`}
            value={draft?.display === formatted ? draft.text : formatted}
        />
    );
}

function editableParameter(param: Parameter, value: JsonValue) {
    switch (param.type) {
        case "boolean": return typeof value === "boolean";
        case "integer": return typeof value === "number";
        case "number": return typeof value === "number";
        case "number[]": return typeof value === "string" || (Array.isArray(value) && value.every(item => typeof item === "number"));
        case "source": return typeof value === "string";
        case "source[]": return Array.isArray(value) && value.every(item => typeof item === "string");
        case "string": return typeof value === "string";
    }
}

function IndicatorParameters({ allowRollingExtreme, entry, id, onChange, value }: {
    /** The selected output's `allow_rolling_extreme`; `false` hides the rolling-extreme wrapper's parameters. */
    allowRollingExtreme: boolean;
    entry: undefined | V2IndicatorCatalogEntry;
    id: string;
    onChange: (value: JsonValue | undefined) => void;
    value: JsonValue | undefined;
}) {
    const params = isRecord<JsonValue>(value) ? value : undefined;

    const definitions = (entry?.eligible ? entry.params : []).filter(param => allowRollingExtreme || !isRollingExtremeParameter(param.name));

    const update = (name: string, next: JsonValue | undefined) => {
        const updated = { ...params, [name]: next };

        if (next === undefined) delete updated[name];

        if (name === "rollingLowest" && next !== undefined) delete updated.rollingHighest;

        if (name === "rollingHighest" && next !== undefined) delete updated.rollingLowest;

        if ((name === "rollingLowest" || name === "rollingHighest") && next === undefined && updated.rollingLowest === undefined && updated.rollingHighest === undefined)
            delete updated.rollingOffset;

        const entries = Object.entries(updated).filter((pair): pair is [string, JsonValue] => pair[1] !== undefined);

        onChange(entries.length ? Object.fromEntries(entries) : undefined);
    };

    const names = new Set(definitions.map(param => param.name));

    return (
        <fieldset aria-label="Parameters" className="flex min-w-0 flex-col gap-3">
            {value !== undefined && params === undefined
                ? (
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="wrap-anywhere">{originalText(value)}</span>
                            <Button onClick={() => onChange(undefined)} size="sm" type="button" variant="outline">Clear parameters</Button>
                        </div>
                    )
                : (
                        <>
                            {definitions.filter(param => entry && parameterApplies(param, params ?? {}, entry)).map((param) => {
                                const stored = params && Object.hasOwn(params, param.name) ? params[param.name] : undefined;

                                const inputId = `${id}-${param.name}`;

                                return (
                                    <div className="flex min-w-0 flex-col gap-1" key={param.name}>
                                        {stored !== undefined && !editableParameter(param, stored)
                                            ? (
                                                    <span className="wrap-anywhere">{`${param.name}: ${originalText(stored)} (unexpected value)`}</span>
                                                )
                                            : (
                                                    <>
                                                        <label className="text-sm font-medium" htmlFor={inputId}>{param.unit ? `${param.name} (${param.unit})` : param.name}</label>
                                                        <ParameterInput id={inputId} onChange={next => update(param.name, next)} param={param} value={stored} />
                                                        {param.description && <p className="text-muted-foreground text-xs">{param.description}</p>}
                                                    </>
                                                )}
                                        {stored !== undefined && <Button className="w-fit" onClick={() => update(param.name, undefined)} size="sm" type="button" variant="ghost">{`Clear ${param.name}`}</Button>}
                                    </div>
                                );
                            })}
                            {Object.entries(params ?? {}).filter(([name]) => !names.has(name)).map(([name, stored]) => (
                                <div className="flex flex-wrap items-center gap-2" key={name}>
                                    <span className="wrap-anywhere">{`${name}: ${originalText(stored)} (${!allowRollingExtreme && isRollingExtremeParameter(name) ? "not supported by this series" : "not verified"})`}</span>
                                    <Button onClick={() => update(name, undefined)} size="sm" type="button" variant="ghost">{`Remove ${name}`}</Button>
                                </div>
                            ))}
                            {!definitions.length && !Object.keys(params ?? {}).length && (
                                <p className="text-muted-foreground text-xs">{entry?.eligible ? "This indicator has no configurable parameters." : "Parameter choices need a verified indicator."}</p>
                            )}
                        </>
                    )}
        </fieldset>
    );
}

export function AlertIndicatorFields({ allowedScaleFamily, catalog: sharedCatalog, id, object, onChange, position = "rhs" }: {
    allowedScaleFamily?: IndicatorScaleFamily;
    catalog?: IndicatorCatalogQuery;
    position?: IndicatorPosition;
    id: string;
    object: IndicatorOperand;
    onChange: (value: JsonValue) => void;
}) {
    const [open, setOpen] = useState(false);

    const localCatalog = useIndicatorCatalogInfinite({ enabled: !sharedCatalog && open });

    const catalog = sharedCatalog ?? localCatalog;

    useCompleteCatalog(catalog, open && !catalog.protocolError);

    const { entries } = indicatorCatalogState(catalog);

    const entry = entries.find(candidate => candidate.id === object.indicator_id);

    const series = entry?.eligible
        ? entry.series_keys.filter((key) => {
                const output = entry.outputs?.find(candidate => candidate.series_key === key);

                return !output || (outputAllowed(output, position) && outputMatchesScale(output, allowedScaleFamily));
            })
        : [];

    const output = entry?.outputs?.find(candidate => candidate.series_key === object.series_key);

    const readIndicator = object.indicator_id !== undefined ? originalText(object.indicator_id) : UNSET;

    const readSeries = object.series_key !== undefined ? originalText(object.series_key) : UNSET;

    const missingStatus = open && catalog.complete && !catalog.isStale ? "not in catalog" : "not verified";

    const groups = indicatorGroups(entries, position, allowedScaleFamily);

    const offered = groups.some(group => group.options.some(option => option.value === readIndicator));

    // A stored indicator the picker does not offer (a drawing, another scale, an unsupported entry) still shows its name.
    const indicatorLabel = !readIndicator || offered
        ? undefined
        : !entry
                ? `${readIndicator} (${missingStatus})`
                : `${catalogLabel(entry.name, entry.id)} (${!entry.eligible ? "unsupported" : entry.group === "drawing" ? "drawing" : "incompatible"})`;

    const changeIndicator = (next: string) => {
        if (next === object.indicator_id) return;

        const updated = { ...object };

        delete updated.params;

        delete updated.series_key;

        delete updated.indicator_id;

        if (next) {
            updated.indicator_id = next;

            const chosen = entries.find(candidate => candidate.id === next && candidate.eligible);

            const keys = chosen?.series_keys.filter((key) => {
                const candidateOutput = chosen.outputs?.find(item => item.series_key === key);

                return !candidateOutput || (outputAllowed(candidateOutput, position) && outputMatchesScale(candidateOutput, allowedScaleFamily));
            });

            if (keys?.length === 1) updated.series_key = keys[0];
        }

        onChange(updated);
    };

    const changeField = (field: "params" | "series_key", next: JsonValue | undefined) => {
        const updated = { ...object };

        if (next === undefined) delete updated[field];
        else updated[field] = next;

        onChange(updated);
    };

    const initialError = catalog.error && !catalog.data;

    const retryPages = catalog.error && !catalog.isFetchNextPageError && catalog.data;

    const retryNextPage = catalog.hasNextPage && !catalog.protocolError && !retryPages && catalog.isFetchNextPageError;

    const incompleteCoverage = Boolean(catalog.data && !catalog.complete && !catalog.hasNextPage && !catalog.protocolError && !catalog.error && !catalog.isFetching);

    return (
        <div className="col-span-full flex min-w-0 flex-col gap-3">
            <div className="flex min-w-0 flex-col gap-1">
                <label className="text-sm font-medium" htmlFor={`${id}-indicator_id`}>Indicator</label>
                <DropdownSelect
                    aria-label="Indicator"
                    className={triggerClass}
                    groups={groups}
                    id={`${id}-indicator_id`}
                    label={indicatorLabel}
                    onOpenChange={setOpen}
                    onValueChange={changeIndicator}
                    options={object.indicator_id !== undefined ? [{ label: "Clear indicator", value: UNSET }] : []}
                    placeholder="Choose an indicator"
                    searchable
                    value={readIndicator || undefined}
                >
                    {catalog.isFetching && <p className="px-2 py-1 text-xs" role="status">Loading indicators…</p>}
                    {catalog.protocolError === "invalid_cursor" && <p className="px-2 py-1 text-xs" role="status">Catalog paging stopped because the server returned an invalid cursor.</p>}
                    {catalog.protocolError === "page_limit" && <p className="px-2 py-1 text-xs" role="status">The catalog page limit was reached. Only loaded indicators are shown.</p>}
                    {incompleteCoverage && <p className="px-2 py-1 text-xs" role="status">Catalog coverage is incomplete. Only loaded indicators are shown.</p>}
                    {catalog.error && <p className="px-2 py-1 text-xs" role="status">{isTierError(catalog.error) ? "Your plan does not include this catalog." : "The indicator catalog could not be loaded."}</p>}
                    {catalog.complete && !catalog.isStale && !entries.some(candidate => candidate.eligible) && <p className="px-2 py-1 text-xs" role="status">No eligible indicators are listed.</p>}
                    {(initialError || retryPages) && <DropdownMenuItem closeOnClick={false} disabled={catalog.isFetching} onClick={() => void catalog.refetch()}>Retry catalog</DropdownMenuItem>}
                    {retryNextPage && <DropdownMenuItem closeOnClick={false} disabled={catalog.isFetching} onClick={() => void catalog.fetchNextPage()}>Retry next page</DropdownMenuItem>}
                </DropdownSelect>
                {entry?.reason && !entry.eligible && <p className="text-muted-foreground text-xs">{entry.reason}</p>}
            </div>
            <div className="flex min-w-0 flex-col gap-1">
                <label className="text-sm font-medium" htmlFor={`${id}-series_key`}>Series</label>
                <DropdownSelect
                    aria-label="Series"
                    className={triggerClass}
                    disabled={!series.length && object.series_key === undefined}
                    id={`${id}-series_key`}
                    label={readSeries && !series.includes(readSeries) ? `${readSeries} (${entry?.eligible ? "not listed" : "not verified"})` : undefined}
                    onValueChange={next => changeField("series_key", next || undefined)}
                    options={[
                        ...(object.series_key !== undefined ? [{ label: "Clear series", value: UNSET }] : []),
                        ...series.map(key => ({ label: entry?.outputs?.find(candidate => candidate.series_key === key)?.label ?? key, value: key })),
                    ]}
                    placeholder={entry?.eligible ? "Choose a series" : "Choose a verified indicator first"}
                    value={readSeries || undefined}
                />
            </div>
            {capabilitiesNeedNewerApi(entry) && <p className="text-muted-foreground text-xs" role="status">Automatic zone capabilities are unavailable on this API version. Saved settings are kept for inspection.</p>}
            {lifecycleOutput(output) && (
                <p className="text-muted-foreground text-xs">
                    {output?.series_kind === "event"
                        ? "Event output: evaluated at bar close against Close or final-bar Last only."
                        : "Live selector: this alert follows the selected side and rank, not a pinned historical zone. Evaluated at bar close against Close or final-bar Last only; wick touches are not entries. A replacement or missing zone cannot manufacture a transition."}
                </p>
            )}
            {entry?.warmup && <p className="text-muted-foreground text-xs">{entry.warmup.description}</p>}
            {entry?.limitations?.map(note => <p className="text-muted-foreground text-xs" key={note}>{note}</p>)}
            <IndicatorParameters allowRollingExtreme={output?.allow_rolling_extreme !== false} entry={entry} id={`${id}-params`} key={readIndicator} onChange={next => changeField("params", next)} value={object.params} />
        </div>
    );
}
