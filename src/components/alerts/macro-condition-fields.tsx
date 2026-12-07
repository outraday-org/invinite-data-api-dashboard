import { useId } from "react";

import type { AlertFormState, FieldErrors } from "@/lib/alerts/alert-form";

import { Button } from "@/components/ui/button";
import { DropdownMultiSelect, DropdownSelect } from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { familyLabels, isMacroSeries, MACRO_EVENTS, MACRO_FAMILIES, MACRO_METRIC_LABELS, MACRO_OPERATOR_LABELS, readMacroThreshold, thresholdFields } from "@/lib/alerts/macro-condition";
import { ALERT_TYPE_FIELDS, MACRO_ALERT_SERIES } from "@/lib/api/operations.gen";

import { AlertFieldHelp } from "./alert-field-help";

type Condition = AlertFormState["condition"];

const eventsRequired = ALERT_TYPE_FIELDS.macro.condition.find(field => field.name === "macro_events")?.required;

const ids = Object.keys(MACRO_ALERT_SERIES).filter(isMacroSeries);

const choices = (value: unknown): Array<string> => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const seriesLabel = (id: keyof typeof MACRO_ALERT_SERIES) => `${MACRO_ALERT_SERIES[id].label} (${id})`;

const toggle = (items: Array<string>, id: string) => items.includes(id) ? items.filter(v => v !== id) : [...items, id];

export function MacroConditionFields({ condition, errors, onChange}: { condition: Condition; onChange: (value: Condition) => void; errors: FieldErrors }) {
    const fieldId = useId();
    const events = choices(condition.macro_events), families = choices(condition.macro_families), selected = choices(condition.macro_series_ids);

    const admitted = ids.filter(id => !families.length || families.includes(MACRO_ALERT_SERIES[id].family));

    const threshold = readMacroThreshold(condition.macro_threshold);

    const candidates = admitted.filter(id => !selected.length || selected.includes(id));

    const setThreshold = (value: typeof threshold) => onChange({ ...condition, macro_threshold: value ? JSON.stringify(value) : undefined });

    const changeScope = (nextFamilies: Array<string>, nextIds: Array<string>) => {
        const allowed = ids.filter(id => !nextFamilies.length || nextFamilies.includes(MACRO_ALERT_SERIES[id].family));

        const scoped = nextIds.filter(isMacroSeries).filter(id => allowed.includes(id));

        const eligible = allowed.filter(id => !scoped.length || scoped.includes(id));

        const replacement = eligible.at(0);

        const next = threshold && !eligible.includes(threshold.series_id) ? (replacement ? { field: "value", operator: threshold.operator, series_id: replacement, value: "" } : null) : threshold;

        onChange({ ...condition, macro_families: nextFamilies, macro_series_ids: scoped, macro_threshold: next ? JSON.stringify(next) : undefined });
    };

    return (
        <div className="col-span-full grid gap-4 sm:grid-cols-2">
            <fieldset aria-labelledby={`${fieldId}-events`} className="space-y-1">
                <legend className="font-medium">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span id={`${fieldId}-events`}>Publication events</span>
                        {eventsRequired && <span aria-label="Required" className="text-destructive">*</span>}
                        <AlertFieldHelp label="Publication events">
                            <p>A <strong>release</strong> publishes a new observation. A <strong>revision</strong> updates a previously published observation.</p>
                            <p>Choose which publications can fire this alert.</p>
                        </AlertFieldHelp>
                    </span>
                </legend>
                {MACRO_EVENTS.map(kind => (
                    <label className="flex items-center gap-2" key={kind}>
                        <input aria-required={eventsRequired} checked={events.includes(kind)} onChange={() => onChange({ ...condition, macro_events: toggle(events, kind) })} type="checkbox" />
                        {kind === "macro.released" ? "Releases" : "Revisions"}
                    </label>
                ))}
            </fieldset>
            <fieldset aria-labelledby={`${fieldId}-families`} className="space-y-1">
                <legend className="font-medium">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span id={`${fieldId}-families`}>Macro families</span>
                        <AlertFieldHelp label="Macro families">
                            <p>Filter by <strong>dataset</strong>, such as inflation, labour or Treasury yields.</p>
                            <p>Leave this empty to include <strong>every family</strong>.</p>
                        </AlertFieldHelp>
                    </span>
                </legend>
                {MACRO_FAMILIES.map(f => (
                    <label className="flex items-center gap-2" key={f}>
                        <input checked={families.includes(f)} onChange={() => changeScope(toggle(families, f), selected)} type="checkbox" />
                        {familyLabels[f]}
                    </label>
                ))}
            </fieldset>
            <div className="flex flex-col gap-1 sm:col-span-2">
                <div className="flex items-center gap-1 whitespace-nowrap">
                    <span className="font-medium">Series and tenors</span>
                    <AlertFieldHelp label="Series and tenors">
                        <p>Watch <strong>individual series</strong>, such as headline CPI or the 10-year Treasury yield.</p>
                        <p>An <strong>empty selection</strong> includes every series in the chosen families.</p>
                    </AlertFieldHelp>
                </div>
                <DropdownMultiSelect
                    aria-label="Series and tenors"
                    className="w-full"
                    onValueChange={next => changeScope(families, next)}
                    options={admitted.map(id => ({ label: seriesLabel(id), value: id }))}
                    placeholder="All series in the chosen families"
                    value={selected}
                />
                <span className="text-muted-foreground">Leave the selection empty to include all series in the chosen families.</span>
            </div>
            <fieldset aria-labelledby={`${fieldId}-threshold`} className="col-span-full grid gap-2 sm:grid-cols-2">
                <legend className="font-medium">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span id={`${fieldId}-threshold`}>Numeric threshold</span>
                        <AlertFieldHelp label="Numeric threshold">
                            <p>Use a <strong>numeric comparison</strong> on one series to fire only when its published value or change meets the threshold.</p>
                            <p><strong>Without a threshold</strong>, every matching publication can fire.</p>
                        </AlertFieldHelp>
                    </span>
                </legend>
                {threshold
                ? (
                        <>
                            <div className="grid gap-1">
                                <span>Threshold series</span>
                                <DropdownSelect
                                    aria-label="Threshold series"
                                    className="w-full"
                                    onValueChange={(value) => { if (isMacroSeries(value))setThreshold({ ...threshold, field: "value", series_id: value, value: "" }); }}
                                    options={candidates.map(id => ({ label: seriesLabel(id), value: id }))}
                                    value={threshold.series_id}
                                />
                            </div>
                            <div className="grid gap-1">
                                <span>Threshold field</span>
                                <DropdownSelect
                                    aria-label="Threshold field"
                                    className="w-full"
                                    onValueChange={value => setThreshold({ ...threshold, field: value, value: "" })}
                                    options={Object.entries(thresholdFields(threshold.series_id)).map(([field, unit]) => ({ label: `${MACRO_METRIC_LABELS[field]} (${unit})`, value: field }))}
                                    value={threshold.field}
                                />
                            </div>
                            <div className="grid gap-1">
                                <span>Comparison</span>
                                <DropdownSelect
                                    aria-label="Comparison"
                                    className="w-full"
                                    onValueChange={value => setThreshold({ ...threshold, operator: value })}
                                    options={Object.entries(MACRO_OPERATOR_LABELS).map(([operator, label]) => ({ label, value: operator }))}
                                    value={threshold.operator}
                                />
                            </div>
                            <label className="grid gap-1">
                                Threshold value (
                                {thresholdFields(threshold.series_id)[threshold.field]}
                                )
                                <Input inputMode="decimal" onChange={e => setThreshold({ ...threshold, value: e.target.value })} value={threshold.value} />
                            </label>
                            <Button onClick={() => setThreshold(null)} size="sm" type="button" variant="outline">Remove threshold</Button>
                        </>
                    )
                : (
                        <Button
                            className="w-fit"
                            onClick={() => {
                                const id = candidates.at(0);

                                if (id) setThreshold({ field: "value", operator: "gt", series_id: id, value: "" });
                            }}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            Add numeric threshold
                        </Button>
                    )}
            </fieldset>
            {Object.entries(errors).filter(([name]) => name.startsWith("condition.macro_")).map(([name, message]) => <p className="text-destructive" key={name} role="alert">{message}</p>)}
        </div>
    );
}
