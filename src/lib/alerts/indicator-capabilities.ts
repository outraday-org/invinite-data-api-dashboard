import type { JsonValue, V2IndicatorCatalogEntry } from "@/lib/api/types";

import { isRecord } from "@/lib/guards";
import type { useIndicatorCatalogInfinite } from "@/lib/api/queries";

export type IndicatorCatalogQuery = ReturnType<typeof useIndicatorCatalogInfinite>;

export function indicatorCatalogState(query: IndicatorCatalogQuery): IndicatorCatalogState {
    return {
        entries: [...new Map(query.data?.pages.flatMap(page => page.data).map(entry => [entry.id, entry])).values()],
        complete: query.complete,
        fresh: Boolean(query.data && !query.isStale && !query.error && !query.protocolError),
    };
}

export type IndicatorCatalogState = {
    entries: ReadonlyArray<V2IndicatorCatalogEntry>;
    complete: boolean;
    fresh: boolean;
};

export type IndicatorOutput = NonNullable<V2IndicatorCatalogEntry["outputs"]>[number];
export type IndicatorParameter = V2IndicatorCatalogEntry["params"][number];
export type IndicatorPosition = "lhs" | "rhs" | "filter" | "feed";

export function indicatorOutput(operand: unknown, catalog?: IndicatorCatalogState): IndicatorOutput | undefined {
    if (!isRecord(operand) || operand.kind !== "indicator") return undefined;

    return catalog?.entries.find(entry => entry.id === operand.indicator_id && entry.eligible)?.outputs?.find(output => output.series_key === operand.series_key);
}

export function parameterApplies(parameter: IndicatorParameter, params: Readonly<Record<string, JsonValue>>, entry: V2IndicatorCatalogEntry): boolean {
    const rule = parameter.applies_when;

    if (!rule) return true;

    const controller = params[rule.parameter] ?? entry.params.find(candidate => candidate.name === rule.parameter)?.default;

    return rule.values.includes(String(controller));
}

export function outputAllowed(output: IndicatorOutput, position: IndicatorPosition): boolean {
    return position === "filter" ? output.filter_eligible
        : position === "feed" ? output.scalar_feed_eligible
            : output.positions.includes(position);
}

export function lifecycleOutput(output: IndicatorOutput | undefined): boolean {
    return output?.capability === "dynamicBand" || output?.capability === "guardedEdge";
}

export function indicatorComparators(rhs: unknown, catalog?: IndicatorCatalogState): ReadonlyArray<string> {
    const output = indicatorOutput(rhs, catalog);

    if (output) return output.comparators;

    // Existing static rectangle semantics remain usable against older catalog contracts.
    return isRecord(rhs) && rhs.kind === "indicator" && rhs.indicator_id === "rectangle" && rhs.series_key === "band"
        ? ["entering", "exiting"]
        : ["crossing", "crossing_up", "crossing_down"];
}

export function containsAutomaticOperand(value: unknown): boolean {
    if (isRecord(value) && (value.kind === "indicator" || value.kind === "builtin_indicator") && value.indicator_id === "autoSr") return true;

    return Array.isArray(value) ? value.some(containsAutomaticOperand)
        : isRecord(value) && Object.values(value).some(containsAutomaticOperand);
}

export function conditionHasLifecycle(value: unknown, catalog?: IndicatorCatalogState): boolean {
    if (lifecycleOutput(indicatorOutput(value, catalog))) return true;

    return Array.isArray(value) ? value.some(child => conditionHasLifecycle(child, catalog))
        : isRecord(value) && Object.values(value).some(child => conditionHasLifecycle(child, catalog));
}

function parameterError(parameter: IndicatorParameter, value: JsonValue): string | undefined {
    const numeric = parameter.type === "integer" || parameter.type === "number";

    if (numeric && (typeof value !== "number" || !Number.isFinite(value) || (parameter.type === "integer" && !Number.isInteger(value)))) return "Enter a finite number of the required type.";

    if (typeof value === "number" && ((parameter.minimum !== undefined && value < parameter.minimum) || (parameter.maximum !== undefined && value > parameter.maximum))) return "The parameter is outside its catalog limits.";

    if (parameter.type === "boolean" && typeof value !== "boolean") return "Choose Yes or No.";

    if ((parameter.type === "string" || parameter.type === "source") && (typeof value !== "string" || (parameter.options && !parameter.options.includes(value)))) return "Choose a catalogued parameter value.";

    if (parameter.type === "number[]" && (!Array.isArray(value) || value.some(item => typeof item !== "number" || !Number.isFinite(item) || (parameter.minimum !== undefined && item < parameter.minimum) || (parameter.maximum !== undefined && item > parameter.maximum)))) return "Enter numbers within the catalog limits.";

    if (parameter.type === "source[]" && (!Array.isArray(value) || value.some(item => typeof item !== "string" || (parameter.options && !parameter.options.includes(item))))) return "Choose catalogued sources.";

    return undefined;
}

/** Validate and project a copy: inactive mode values remain in the UI draft, never on the wire. */
export function prepareIndicatorCondition(value: JsonValue, catalog: IndicatorCatalogState | undefined, evaluation: unknown, position: IndicatorPosition = "rhs", path = "condition"): { value: JsonValue; errors: Array<string> } {
    const errors: Array<string> = [];

    const visit = (node: JsonValue, venue: IndicatorPosition, location: string): JsonValue => {
        if (Array.isArray(node)) return node.map((child, index) => visit(child, venue, `${location}.${index}`));

        if (!isRecord<JsonValue>(node)) return node;

        if (node.kind === "indicator" || node.kind === "builtin_indicator") {
            const entry = catalog?.entries.find(candidate => candidate.id === node.indicator_id);

            if (!catalog?.fresh || !entry) {
                errors.push(`${location}: ${catalog?.complete && catalog.fresh ? "Indicator is not in the catalog." : "Indicator capabilities are not verified; load or retry the catalog."}`);

                return node;
            }

            if (!entry.eligible) errors.push(`${location}: ${entry.reason ?? "Indicator is unsupported."}`);

            if (!entry.series_keys.includes(String(node.series_key))) errors.push(`${location}: Choose a catalogued output.`);

            const output = entry.outputs?.find(candidate => candidate.series_key === node.series_key);

            if (entry.id === "autoSr" && !entry.outputs?.length) errors.push(`${location}: Automatic zone capabilities are unavailable on this API version.`);

            if (entry.outputs?.length && !output) errors.push(`${location}: Output capabilities are not available for this series.`);

            if (output && !outputAllowed(output, venue)) errors.push(`${location}: This output cannot be used as ${venue}.`);

            if (output && !output.evaluation_policies.includes(isRecord(evaluation) && typeof evaluation.kind === "string" ? evaluation.kind : "bar_close")) errors.push(`${location}: This output requires bar-close evaluation.`);

            if (node.params !== undefined && !isRecord<JsonValue>(node.params)) {
                errors.push(`${location}: Parameters must be an object.`);

                return node;
            }

            const params = isRecord<JsonValue>(node.params) ? node.params : {};
            const active: Record<string, JsonValue> = {};

            for (const [name, stored] of Object.entries(params)) {
                const definition = entry.params.find(candidate => candidate.name === name);

                if (!definition) {
                    errors.push(`${location}.params.${name}: Parameter is not verified.`);

                    continue;
                }

                if (!parameterApplies(definition, params, entry)) continue;

                const problem = parameterError(definition, stored);

                if (problem) errors.push(`${location}.params.${name}: ${problem}`);

                active[name] = stored;
            }

            const { params: _draftParams, ...operand } = node;

            return { ...operand, ...(Object.keys(active).length ? { params: active } : {}) };
        }

        if (isRecord(node.rhs) && lifecycleOutput(indicatorOutput(node.rhs, catalog))) {
            if (!isRecord(node.lhs) || node.lhs.kind !== "price" || !["close", "last"].includes(String(node.lhs.source))) errors.push(`${location}: Automatic zones compare against Close or final-bar Last only.`);
        }

        if (typeof node.comparator === "string" && node.rhs && venue !== "filter" && !indicatorComparators(node.rhs, catalog).includes(node.comparator)) errors.push(`${location}: Choose a comparator supported by the output.`);

        return Object.fromEntries(Object.entries(node).map(([key, child]) => [key, visit(child, key === "filters" ? "filter" : venue === "filter" ? "filter" : key === "lhs" ? "lhs" : key === "series_inputs" ? "feed" : venue, `${location}.${key}`)]));
    };

    return { value: visit(value, position, path), errors };
}
