import { useId } from "react";

import type { AlertFormState, FieldErrors } from "@/lib/alerts/alert-form";

import { Button } from "@/components/ui/button";
import { DropdownMultiSelect, DropdownSelect } from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { familyLabels, isMacroSeries, MACRO_EVENTS, MACRO_FAMILIES, MACRO_METRIC_LABELS, MACRO_OPERATOR_LABELS, macroChoices, macroScopeOf, proposeMacroScope, readMacroThreshold, thresholdFields } from "@/lib/alerts/macro-condition";
import { ALERT_TYPE_FIELDS, MACRO_ALERT_SERIES } from "@/lib/api/operations.gen";

import { AlertFieldHelp } from "./alert-field-help";

const eventsRequired = ALERT_TYPE_FIELDS.macro.condition.find(field => field.name === "macro_events")?.required;

const seriesLabel = (id: keyof typeof MACRO_ALERT_SERIES) => `${MACRO_ALERT_SERIES[id].label} (${id})`;

export function MacroConditionFields({ errors, onChange, state }: { state: AlertFormState; onChange: (patch: Partial<AlertFormState>) => void; errors: FieldErrors }) {
    const fieldId = useId();

    const controlClass = "w-fit max-w-full self-start";

    const { condition } = state;

    const events = macroChoices(condition.macro_events);

    const { admitted, candidates, conflict, families, incompatible, selected } = macroScopeOf(state);

    const threshold = readMacroThreshold(condition.macro_threshold);

    const fields = threshold ? thresholdFields(threshold.series_id) : {};

    const thresholdFieldSelected = Boolean(threshold && Object.hasOwn(fields, threshold.field));

    const thresholdUnavailable = Boolean(condition.macro_threshold && (!threshold || !candidates.includes(threshold.series_id)
        || (threshold.field !== "" && !thresholdFieldSelected)));

    const seriesError = errors["condition.macro_series_ids"];

    const thresholdError = errors["condition.macro_threshold"];

    const setThreshold = (value: typeof threshold) => onChange({ condition: { ...condition, macro_threshold: value ? JSON.stringify(value) : undefined } });

    const changeScope = (nextFamilies: Array<string>, nextIds: Array<string>, intent: "any" | "filtered") =>
        onChange(proposeMacroScope(condition, nextFamilies, nextIds, intent));

    return (
        <div className="col-span-full grid gap-4 sm:grid-cols-2">
            <fieldset aria-labelledby={`${fieldId}-events`} className="space-y-1">
                <legend className="font-medium">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span id={`${fieldId}-events`}>Events</span>
                        {eventsRequired && <span aria-label="Required" className="text-destructive">*</span>}
                        <AlertFieldHelp label="Events">
                            <p>
                                A
                                <strong>release</strong>
                                {" "}
                                publishes a new observation. A
                                <strong>revision</strong>
                                {" "}
                                updates a previously published observation.
                            </p>
                            <p>Choose which publications can fire this alert.</p>
                        </AlertFieldHelp>
                    </span>
                </legend>
                <DropdownMultiSelect
                    aria-label="Events"
                    aria-required={eventsRequired}
                    className={controlClass}
                    onValueChange={next => onChange({ condition: { ...condition, macro_events: next } })}
                    options={MACRO_EVENTS.map(value => ({ label: value === "macro.released" ? "Releases" : "Revisions", value }))}
                    placeholder="Choose events"
                    value={events}
                />
                {errors["condition.macro_events"] && <p className="text-destructive" role="alert">{errors["condition.macro_events"]}</p>}
            </fieldset>
            <fieldset aria-labelledby={`${fieldId}-families`} className="space-y-1">
                <legend className="font-medium">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span id={`${fieldId}-families`}>Families</span>
                        <AlertFieldHelp label="Families">
                            <p>
                                Filter by
                                <strong>dataset</strong>
                                , such as inflation, labour or Treasury yields.
                            </p>
                            <p>
                                Leave this empty to include
                                <strong>every family</strong>
                                .
                            </p>
                        </AlertFieldHelp>
                    </span>
                </legend>
                <DropdownMultiSelect
                    aria-label="Families"
                    className={controlClass}
                    onValueChange={next => changeScope(next, selected, selected.length || conflict ? "filtered" : "any")}
                    options={MACRO_FAMILIES.map(value => ({ label: familyLabels[value], value }))}
                    placeholder="All families"
                    value={families}
                />
                {errors["condition.macro_families"] && <p className="text-destructive" role="alert">{errors["condition.macro_families"]}</p>}
            </fieldset>
            <div className="flex flex-col gap-1 sm:col-span-2">
                <div className="flex items-center gap-1 whitespace-nowrap">
                    <span className="font-medium">Series</span>
                    <AlertFieldHelp label="Series">
                        <p>
                            Watch
                            <strong>individual series</strong>
                            , such as headline CPI or the 10-year Treasury yield.
                        </p>
                        <p>To remove the series filter, explicitly allow any series. This does not remove a family filter.</p>
                    </AlertFieldHelp>
                </div>
                <DropdownMultiSelect
                    aria-describedby={conflict || seriesError ? `${fieldId}-series-status` : undefined}
                    aria-invalid={Boolean(conflict || seriesError)}
                    aria-label="Series"
                    className={controlClass}
                    onValueChange={next => changeScope(families, next, "filtered")}
                    options={[...new Set([...admitted, ...selected])].map(id => ({ label: isMacroSeries(id) ? seriesLabel(id) : id, value: id }))}
                    placeholder={conflict ? "Choose compatible series" : families.length ? "All series in selected families" : "All series across all families"}
                    searchable
                    value={selected}
                />
                {(conflict || seriesError) && (
                    <p className="text-destructive" id={`${fieldId}-series-status`} role={seriesError ? "alert" : "status"}>
                        {incompatible.length ? `Outside the selected families: ${incompatible.join(", ")}. ` : ""}
                        {seriesError ?? "Choose compatible series or explicitly allow any series."}
                    </p>
                )}
                {!admitted.length && <p role="status">No compatible series are in the pinned catalog.</p>}
                {(families.length > 0 || selected.length > 0 || conflict) && (
                    <div className="flex flex-wrap gap-2">
                        {families.length > 0 && (selected.length > 0 || conflict) && <Button onClick={() => changeScope(families, [], "any")} size="sm" type="button" variant="outline">Allow any series in the selected families</Button>}
                        <Button onClick={() => changeScope([], [], "any")} size="sm" type="button" variant="outline">Allow any series across all families</Button>
                    </div>
                )}
            </div>
            <fieldset aria-labelledby={`${fieldId}-threshold`} className="col-span-full grid gap-2 sm:grid-cols-2">
                <legend className="font-medium">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span id={`${fieldId}-threshold`}>Numeric threshold</span>
                        <AlertFieldHelp label="Numeric threshold">
                            <p>
                                Use a
                                <strong>numeric comparison</strong>
                                {" "}
                                on one series to fire only when its published value or change meets the threshold.
                            </p>
                            <p>
                                <strong>Without a threshold</strong>
                                , every matching publication can fire.
                            </p>
                        </AlertFieldHelp>
                    </span>
                </legend>
                <div className="grid gap-1">
                    <span>Threshold series</span>
                    <DropdownSelect
                        aria-label="Threshold series"
                        className={controlClass}
                        disabled={!candidates.length}
                        onValueChange={(value) => {
                            if (value === "__none") setThreshold(null);
                            else if (isMacroSeries(value) && value !== threshold?.series_id) setThreshold({ field: "", operator: threshold?.operator ?? "gt", series_id: value, value: "" });
                        }}
                        options={[{ label: "No threshold", value: "__none" }, ...candidates.map(id => ({ label: seriesLabel(id), value: id }))]}
                        placeholder={threshold ? seriesLabel(threshold.series_id) : "No threshold"}
                        searchable
                        value={threshold?.series_id ?? "__none"}
                    />
                </div>
                {threshold
                    ? (
                            <>
                                <div className="grid gap-1">
                                    <span>Threshold field</span>
                                    <DropdownSelect
                                        aria-label="Threshold field"
                                        className={controlClass}
                                        onValueChange={value => value !== threshold.field && setThreshold({ ...threshold, field: value, value: "" })}
                                        options={Object.entries(fields).map(([field, unit]) => ({ label: `${MACRO_METRIC_LABELS[field] ?? field} (${unit})`, value: field }))}
                                        placeholder={threshold.field || "Choose a field"}
                                        value={threshold.field || undefined}
                                    />
                                </div>
                                <div className="grid gap-1">
                                    <span>Comparison</span>
                                    <DropdownSelect
                                        aria-label="Comparison"
                                        className={controlClass}
                                        onValueChange={value => setThreshold({ ...threshold, operator: value })}
                                        options={Object.entries(MACRO_OPERATOR_LABELS).map(([operator, label]) => ({ label, value: operator }))}
                                        value={threshold.operator}
                                    />
                                </div>
                                {(thresholdFieldSelected || threshold.field !== "") && (
                                    <label className="grid gap-1">
                                        Threshold value
                                        {fields[threshold.field] ? ` (${fields[threshold.field]})` : ""}
                                        <Input
                                            inputMode="decimal"
                                            onChange={event => setThreshold({ ...threshold, value: event.currentTarget.value })}
                                            step="any"
                                            type="number"
                                            value={threshold.value}
                                        />
                                    </label>
                                )}
                                <Button onClick={() => setThreshold(null)} size="sm" type="button" variant="outline">Remove threshold</Button>
                            </>
                        )
                    : condition.macro_threshold
                        ? (
                                <Button onClick={() => setThreshold(null)} size="sm" type="button" variant="outline">Remove unavailable threshold</Button>
                            )
                        : null}
                {(thresholdError || thresholdUnavailable) && (
                    <p className="col-span-full text-destructive" role={thresholdError ? "alert" : "status"}>
                        {thresholdError ?? "The saved threshold series or field is unavailable in this scope. Choose a compatible rule or remove the threshold."}
                    </p>
                )}
            </fieldset>
        </div>
    );
}
