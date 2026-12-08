import type { MacroFamily } from "@/lib/api/macro";

import { MACRO_ALERT_SERIES } from "@/lib/api/operations.gen";
import { isRecord } from "@/lib/guards";

import type { AlertFormState } from "./alert-form";

export type MacroSeriesId = keyof typeof MACRO_ALERT_SERIES;
export { MACRO_FAMILIES, type MacroFamily } from "@/lib/api/macro";
export const MACRO_EVENTS = ["macro.released", "macro.revised"] as const;
export const MACRO_OPERATOR_LABELS = { gt: "Above", gte: "At least", lt: "Below", lte: "At most" } as const;
export const MACRO_METRIC_LABELS: Record<string, string> = { change_1m_pct: "Monthly change", change_12m_pct: "Yearly change", change_prior: "Change from prior period",
    change_year: "Change from prior year", change_year_pct: "Yearly percentage change", value: "Value" };
export const familyLabels: Record<MacroFamily, string> = { gdp: "GDP and income", inflation: "Inflation", labor: "Labor market", yield_curve: "Treasury yields" };
export const isMacroSeries = (id: unknown): id is MacroSeriesId => typeof id === "string" && Object.hasOwn(MACRO_ALERT_SERIES, id);
export const thresholdFields = (id: MacroSeriesId): Record<string, string> => MACRO_ALERT_SERIES[id].threshold_fields;

export function readMacroThreshold(raw: unknown) {
    if (typeof raw !== "string" || !raw) return null;

    try {
        const value: unknown = JSON.parse(raw);

        if (isRecord(value) && isMacroSeries(value.series_id) && typeof value.field === "string" && typeof value.operator === "string") {
            return { field: value.field, operator: value.operator, series_id: value.series_id, value: String(value.value ?? "") };
        }
    }
    catch { /* The field validator reports malformed input on submit. */ }

    return null;
}

const seriesIds = Object.keys(MACRO_ALERT_SERIES).filter(isMacroSeries);

export const macroChoices = (value: unknown): Array<string> => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

export function macroScopeOf({ condition, macroSeriesConflict }: Pick<AlertFormState, "condition" | "macroSeriesConflict">) {
    const families = macroChoices(condition.macro_families);

    const selected = macroChoices(condition.macro_series_ids);

    const admitted = seriesIds.filter(id => !families.length || families.includes(MACRO_ALERT_SERIES[id].family));

    const scoped = admitted.filter(id => selected.includes(id));

    const incompatible = selected.filter(id => !scoped.some(candidate => candidate === id));

    const candidates = selected.length || macroSeriesConflict ? scoped : admitted;

    return { admitted, candidates, conflict: Boolean(macroSeriesConflict || incompatible.length), families, incompatible, selected };
}

export function proposeMacroScope(
    condition: AlertFormState["condition"],
    families: Array<string>,
    selected: Array<string>,
    intent: "any" | "filtered",
) {
    const next = { ...condition, macro_families: families };

    const { admitted } = macroScopeOf({ condition: next });

    const compatible = selected.filter(isMacroSeries).filter(id => admitted.includes(id));

    const macroSeriesConflict = intent === "filtered" && compatible.length === 0;

    const nextCondition = {
        ...next,
        // Retain unusable choices in the conflict until the user can repair them.
        macro_series_ids: intent === "any" ? undefined : macroSeriesConflict ? selected : compatible,
    };

    const { candidates } = macroScopeOf({ condition: nextCondition, macroSeriesConflict });

    const threshold = readMacroThreshold(nextCondition.macro_threshold);

    const thresholdCleared = Boolean(nextCondition.macro_threshold && (!threshold || !candidates.includes(threshold.series_id) || (threshold.field !== "" && !Object.hasOwn(thresholdFields(threshold.series_id), threshold.field))));

    const removed = intent === "filtered" && !macroSeriesConflict
        ? selected.filter(id => !compatible.some(candidate => candidate === id))
        : [];

    return {
        condition: { ...nextCondition, ...(thresholdCleared ? { macro_threshold: undefined } : {}) },
        conditionNotice: [
            ...(removed.length ? [`Removed series outside the new scope: ${removed.join(", ")}.`] : []),
            ...(thresholdCleared ? ["Cleared the numeric threshold because its series or field is outside the new scope."] : []),
        ],
        macroSeriesConflict,
    };
}

export function describeMacroThreshold(raw: unknown): null | string {
    const threshold = readMacroThreshold(typeof raw === "string" ? raw : JSON.stringify(raw));

    if (!threshold) return null;

    const op = Object.hasOwn(MACRO_OPERATOR_LABELS, threshold.operator) ? MACRO_OPERATOR_LABELS[threshold.operator as keyof typeof MACRO_OPERATOR_LABELS].toLowerCase() : threshold.operator;

    return `${MACRO_ALERT_SERIES[threshold.series_id].label} · ${MACRO_METRIC_LABELS[threshold.field]} ${op} ${threshold.value} ${thresholdFields(threshold.series_id)[threshold.field]}`;
}
