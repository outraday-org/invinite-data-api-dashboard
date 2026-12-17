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
    switch (position) {
        case "filter":
            return output.filter_eligible;
        case "feed":
            return output.scalar_feed_eligible;
        default:
            return output.positions.includes(position);
    }
}

export function lifecycleOutput(output: IndicatorOutput | undefined): boolean {
    return output?.capability === "dynamicBand" || output?.capability === "guardedEdge";
}

/**
 * The one id check: an API older than output capabilities lists `autoSr` without `outputs`, and only that mismatch is
 * named; every capability decision reads `outputs`.
 */
export function capabilitiesNeedNewerApi(entry: V2IndicatorCatalogEntry | undefined): boolean {
    return entry?.id === "autoSr" && !entry.outputs?.length;
}

export function indicatorComparators(rhs: unknown, catalog?: IndicatorCatalogState): ReadonlyArray<string> {
    const output = indicatorOutput(rhs, catalog);

    if (output) return output.comparators;

    // Existing static rectangle semantics remain usable against older catalog contracts.
    return isRecord(rhs) && rhs.kind === "indicator" && rhs.indicator_id === "rectangle" && rhs.series_key === "band"
        ? ["entering", "exiting"]
        : ["crossing", "crossing_up", "crossing_down"];
}

function isIndicatorOperand(value: unknown): value is Readonly<Record<string, unknown>> {
    return isRecord(value) && (value.kind === "indicator" || value.kind === "builtin_indicator");
}

/** The catalog's capability for an operand, whatever the catalog's freshness or the entry's eligibility. */
function listedOutput(operand: unknown, catalog?: IndicatorCatalogState): IndicatorOutput | undefined {
    if (!isIndicatorOperand(operand)) return undefined;

    return catalog?.entries.find(entry => entry.id === operand.indicator_id)?.outputs?.find(output => output.series_key === operand.series_key);
}

/** Whether any operand's listed output is a live-selector capability (a dynamic band or a guarded edge). */
export function conditionHasLifecycle(value: unknown, catalog?: IndicatorCatalogState): boolean {
    if (lifecycleOutput(listedOutput(value, catalog))) return true;

    if (Array.isArray(value)) return value.some(child => conditionHasLifecycle(child, catalog));

    return isRecord(value) && Object.values(value).some(child => conditionHasLifecycle(child, catalog));
}

function collectOutputs(value: unknown, catalog: IndicatorCatalogState | undefined, into: Array<IndicatorOutput>): Array<IndicatorOutput> {
    const output = indicatorOutput(value, catalog);

    if (output) into.push(output);
    else if (Array.isArray(value)) value.forEach(child => collectOutputs(child, catalog, into));
    else if (isRecord(value)) Object.values(value).forEach(child => collectOutputs(child, catalog, into));

    return into;
}

/** The evaluation policies every catalogued output of a condition accepts; undefined when no output is resolved. */
export function conditionEvaluationPolicies(value: unknown, catalog?: IndicatorCatalogState): ReadonlyArray<string> | undefined {
    const outputs = collectOutputs(value, catalog, []);

    const [first, ...rest] = outputs;

    if (!first) return undefined;

    return rest.reduce<ReadonlyArray<string>>((policies, output) => policies.filter(policy => output.evaluation_policies.includes(policy)), first.evaluation_policies);
}

export type IndicatorProblem = { path: string; message: string };

function boundsText(parameter: IndicatorParameter): string {
    const { minimum, maximum } = parameter;

    if (minimum !== undefined && maximum !== undefined) return `between ${minimum} and ${maximum}`;

    if (minimum !== undefined) return `at least ${minimum}`;

    return maximum !== undefined ? `at most ${maximum}` : "within its catalog limits";
}

const outsideBounds = (parameter: IndicatorParameter, value: number) =>
    (parameter.minimum !== undefined && value < parameter.minimum) || (parameter.maximum !== undefined && value > parameter.maximum);

function parameterError(parameter: IndicatorParameter, value: JsonValue): string | undefined {
    const { name, type, options } = parameter;
    const numeric = type === "integer" || type === "number";

    if (numeric && (typeof value !== "number" || !Number.isFinite(value) || (type === "integer" && !Number.isInteger(value)))) return `Enter ${type === "integer" ? "a whole number" : "a finite number"} for ${name}.`;

    if (typeof value === "number" && outsideBounds(parameter, value)) return `${name} must be ${boundsText(parameter)}.`;

    if (type === "boolean" && typeof value !== "boolean") return `Choose Yes or No for ${name}.`;

    if ((type === "string" || type === "source") && (typeof value !== "string" || (options && !options.includes(value)))) return `Choose a catalogued value for ${name}.`;

    if (type === "number[]" && (!Array.isArray(value) || value.some(item => typeof item !== "number" || !Number.isFinite(item) || outsideBounds(parameter, item)))) return `Every ${name} value must be a number ${boundsText(parameter)}.`;

    if (type === "source[]" && (!Array.isArray(value) || value.some(item => typeof item !== "string" || (options && !options.includes(item))))) return `Choose catalogued sources for ${name}.`;

    return undefined;
}

function childVenue(key: string, venue: IndicatorPosition): IndicatorPosition {
    if (venue === "filter") return "filter";

    switch (key) {
        case "filters":
            return "filter";
        case "lhs":
            return "lhs";
        case "series_inputs":
            return "feed";
        default:
            return venue;
    }
}

const evaluationKindOf = (evaluation: unknown) => isRecord(evaluation) && typeof evaluation.kind === "string" ? evaluation.kind : "bar_close";

/** One indicator operand against its catalog entry: problems are pushed, the active-parameter projection is returned. */
function checkIndicatorNode(node: Readonly<Record<string, JsonValue>>, catalog: IndicatorCatalogState | undefined, evaluation: unknown, venue: IndicatorPosition, path: string, problems: Array<IndicatorProblem>): JsonValue {
    const report = (message: string, at = path) => problems.push({ path: at, message });
    const entry = catalog?.entries.find(candidate => candidate.id === node.indicator_id);

    if (!catalog?.fresh || !entry) {
        report(catalog?.complete && catalog.fresh ? "Indicator is not in the catalog." : "Indicator capabilities are not verified; load or retry the catalog.");

        return node;
    }

    if (!entry.eligible) report(entry.reason ?? "Indicator is unsupported.");

    if (!entry.series_keys.includes(String(node.series_key))) report("Choose a catalogued output.");

    const output = entry.outputs?.find(candidate => candidate.series_key === node.series_key);

    if (capabilitiesNeedNewerApi(entry)) report("Automatic zone capabilities are unavailable on this API version.");

    if (entry.outputs?.length && !output) report("Output capabilities are not available for this series.");

    if (output && !outputAllowed(output, venue)) report(`This output cannot be used as ${venue}.`);

    if (output && !output.evaluation_policies.includes(evaluationKindOf(evaluation))) report(`This output supports ${output.evaluation_policies.map(policy => policy.replaceAll("_", "-")).join(" or ")} evaluation only.`);

    if (node.params !== undefined && !isRecord<JsonValue>(node.params)) {
        report("Parameters must be an object.");

        return node;
    }

    const params = isRecord<JsonValue>(node.params) ? node.params : {};
    const active: Record<string, JsonValue> = {};

    for (const [name, stored] of Object.entries(params)) {
        const definition = entry.params.find(candidate => candidate.name === name);

        if (!definition) {
            report(`Parameter ${name} is not verified.`, `${path}.params.${name}`);

            continue;
        }

        if (!parameterApplies(definition, params, entry)) continue;

        const problem = parameterError(definition, stored);

        if (problem) report(problem, `${path}.params.${name}`);

        active[name] = stored;
    }

    const { params: _draftParams, ...operand } = node;

    return { ...operand, ...(Object.keys(active).length ? { params: active } : {}) };
}

/** Validate and project a copy: inactive mode values remain in the UI draft, never on the wire. */
export function prepareIndicatorCondition(value: JsonValue, catalog: IndicatorCatalogState | undefined, evaluation: unknown, position: IndicatorPosition = "rhs", path = "condition"): { value: JsonValue; errors: Array<IndicatorProblem> } {
    const errors: Array<IndicatorProblem> = [];

    const visit = (node: JsonValue, venue: IndicatorPosition, location: string): JsonValue => {
        if (Array.isArray(node)) return node.map((child, index) => visit(child, venue, `${location}.${index}`));

        if (!isRecord<JsonValue>(node)) return node;

        if (isIndicatorOperand(node)) return checkIndicatorNode(node, catalog, evaluation, venue, location, errors);

        if (lifecycleOutput(indicatorOutput(node.rhs, catalog)) && !(isRecord(node.lhs) && node.lhs.kind === "price" && ["close", "last"].includes(String(node.lhs.source))))
            errors.push({ path: location, message: "Automatic zones compare against Close or final-bar Last only." });

        if (typeof node.comparator === "string" && node.rhs && venue !== "filter" && !indicatorComparators(node.rhs, catalog).includes(node.comparator))
            errors.push({ path: location, message: "Choose a comparator supported by the output." });

        return Object.fromEntries(Object.entries(node).map(([key, child]) => [key, visit(child, childVenue(key, venue), `${location}.${key}`)]));
    };

    return { value: visit(value, position, path), errors };
}
