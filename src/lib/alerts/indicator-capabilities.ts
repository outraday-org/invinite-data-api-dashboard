import type { useIndicatorCatalogInfinite } from "@/lib/api/queries";
import type { JsonValue, V2IndicatorCatalogEntry } from "@/lib/api/types";

import { isRecord } from "@/lib/guards";

export type IndicatorCatalogQuery = ReturnType<typeof useIndicatorCatalogInfinite>;

export function indicatorCatalogState(query: IndicatorCatalogQuery): IndicatorCatalogState {
    return {
        complete: query.complete,
        entries: [...new Map(query.data?.pages.flatMap(page => page.data).map(entry => [entry.id, entry])).values()],
        fresh: Boolean(query.data && !query.isStale && !query.error && !query.protocolError),
    };
}

export type IndicatorCatalogState = {
    entries: ReadonlyArray<V2IndicatorCatalogEntry>;
    complete: boolean;
    fresh: boolean;
};

export type IndicatorOutput = NonNullable<V2IndicatorCatalogEntry["outputs"]>[number];
export type IndicatorOutputBounds = NonNullable<IndicatorOutput["bounds"]>;
export type IndicatorParameter = V2IndicatorCatalogEntry["params"][number];
export type IndicatorPosition = "feed" | "filter" | "lhs" | "rhs";
export type IndicatorScaleFamily = NonNullable<IndicatorOutput["scale_family"]>;

/**
 * English labels for each indicator scale family.
 * Mirrors `INV/convex/chartConditionAlerts/conditionModel.lib.ts::SCALE_FAMILY_LABELS`.
 */
export const SCALE_FAMILY_LABELS: Readonly<Record<IndicatorScaleFamily, string>> = {
    bounded_0_100: "0–100 oscillator",
    bounded_neg1_1: "−1–1 oscillator",
    bounded_neg100_0: "−100–0 oscillator",
    bounded_neg100_100: "−100–100 oscillator",
    dimensionless: "ratio / dimensionless",
    percent: "percent",
    price: "price",
    price_delta: "price delta",
    volume: "volume",
};

/** The generic rolling-extreme wrapper's parameters; an output with `allow_rolling_extreme: false` takes none of them. */
export const ROLLING_EXTREME_PARAMS: ReadonlyArray<string> = ["rollingLowest", "rollingHighest", "rollingOffset"];

/** Whether a parameter definition belongs to the rolling-extreme wrapper. */
export const isRollingExtremeParameter = (name: string): boolean => ROLLING_EXTREME_PARAMS.includes(name);

const NON_NEGATIVE_BOUNDS: IndicatorOutputBounds = { inclusive_min: true, min: 0 };

export function indicatorOutput(operand: unknown, catalog?: IndicatorCatalogState): IndicatorOutput | undefined {
    if (!isRecord(operand) || (operand.kind !== "indicator" && operand.kind !== "builtin_indicator")) return undefined;

    return catalog?.entries.find(entry => entry.id === operand.indicator_id && entry.eligible)?.outputs?.find(output => output.series_key === operand.series_key);
}

export function parameterApplies(parameter: IndicatorParameter, params: Readonly<Record<string, JsonValue>>, entry: V2IndicatorCatalogEntry): boolean {
    const rule = parameter.applies_when;

    if (!rule) return true;

    if (rule.any_present) return rule.any_present.some(name => Object.hasOwn(params, name) && params[name] !== null);

    if (!rule.parameter || !rule.values) return true;

    const controller = params[rule.parameter] ?? entry.params.find(candidate => candidate.name === rule.parameter)?.default;

    return rule.values.includes(String(controller));
}

export function outputAllowed(output: IndicatorOutput, position: IndicatorPosition): boolean {
    switch (position) {
        case "feed":
            return output.scalar_feed_eligible;
        case "filter":
            return output.filter_eligible;
        default:
            return output.positions.includes(position);
    }
}

export function lifecycleOutput(output: IndicatorOutput | undefined): boolean {
    return output?.capability === "dynamicBand" || output?.capability === "guardedEdge" || output?.series_kind === "event";
}

/**
 * Resolve the scale family for an operand, or `undefined` for constants (`value`) or unverified indicators.
 * Mirrors `INV/convex/chartConditionAlerts/conditionModel.lib.ts::operandSemantics`.
 */
export function operandScaleFamily(operand: unknown, catalog?: IndicatorCatalogState): IndicatorScaleFamily | undefined {
    if (!isRecord(operand)) return undefined;

    if (operand.kind === "price") return "price";

    if (operand.kind === "volume") return "volume";

    if (operand.kind === "value") return undefined;

    return indicatorOutput(operand, catalog)?.scale_family;
}

/**
 * Resolve the value bounds for an operand, or `undefined` when unbounded or unverified.
 * Mirrors `INV/convex/chartConditionAlerts/conditionModel.lib.ts::operandSemantics`.
 */
export function operandBounds(operand: unknown, catalog?: IndicatorCatalogState): IndicatorOutputBounds | undefined {
    if (!isRecord(operand)) return undefined;

    if (operand.kind === "price" || operand.kind === "volume") return NON_NEGATIVE_BOUNDS;

    if (operand.kind === "value") return undefined;

    return indicatorOutput(operand, catalog)?.bounds;
}

/**
 * Whether two operands share a compatible scale family (constants always adopt the other side's scale).
 * Mirrors `INV/convex/chartConditionAlerts/indicatorChartlangLibrary.lib.ts::areScaleFamiliesCompatible`.
 */
export function areScalesCompatible(lhs: unknown, rhs: unknown, catalog?: IndicatorCatalogState): boolean {
    if ((isRecord(lhs) && lhs.kind === "value") || (isRecord(rhs) && rhs.kind === "value")) return true;

    const lhsFamily = operandScaleFamily(lhs, catalog);

    const rhsFamily = operandScaleFamily(rhs, catalog);

    if (!lhsFamily || !rhsFamily) return true;

    return lhsFamily === rhsFamily;
}

/**
 * The operand's name in a refusal sentence.
 * Mirrors `INV/convex/chartConditionAlerts/conditionModel.lib.ts::operandLabel`: an indicator's stored `label`, bare
 * `Price` for the live `last` source and `Price (<source>)` for a bar field, `Volume`.
 */
function operandLabel(operand: unknown, catalog?: IndicatorCatalogState): string {
    if (!isRecord(operand)) return "operand";

    if (operand.kind === "price") return typeof operand.source !== "string" || operand.source === "last" ? "Price" : `Price (${operand.source})`;

    if (operand.kind === "volume") return "Volume";

    if (operand.kind === "value") return String(operand.value ?? "value");

    if (operand.kind === "indicator" || operand.kind === "builtin_indicator") {
        if (typeof operand.label === "string" && operand.label) return operand.label;

        const entry = catalog?.entries.find(candidate => candidate.id === operand.indicator_id);

        const output = entry?.outputs?.find(candidate => candidate.series_key === operand.series_key);

        if (entry && output) return `${entry.name} (${output.label})`;

        return typeof operand.indicator_id === "string" ? operand.indicator_id : "indicator";
    }

    return "operand";
}

/**
 * Refusal sentence when two non-constant operands have incompatible scale families, or `null` when compatible.
 * Mirrors `INV/convex/chartConditionAlerts/conditionModel.lib.ts::describeScaleAndBoundsProblem`.
 */
export function scaleCompatibilityError(lhs: unknown, rhs: unknown, catalog?: IndicatorCatalogState): null | string {
    if (areScalesCompatible(lhs, rhs, catalog)) return null;

    const lhsFamily = operandScaleFamily(lhs, catalog);

    const rhsFamily = operandScaleFamily(rhs, catalog);

    if (!lhsFamily || !rhsFamily) return null;

    return `Cannot compare ${operandLabel(lhs, catalog)} (${SCALE_FAMILY_LABELS[lhsFamily]}) with ${operandLabel(rhs, catalog)} (${SCALE_FAMILY_LABELS[rhsFamily]}).`;
}

/**
 * Pure constant-threshold bounds check against an operand's declared bounds.
 * Mirrors `INV/convex/chartConditionAlerts/indicatorChartlangLibrary.lib.ts::describeConstantBoundsProblem`.
 */
export function valueBoundsError(lhs: unknown, comparator: string, value: number, catalog?: IndicatorCatalogState): null | string {
    const bounds = operandBounds(lhs, catalog);

    if (!bounds || !Number.isFinite(value)) return null;

    const { inclusive_max: inclusiveMax, inclusive_min: inclusiveMin, max, min } = bounds;

    switch (comparator) {
        case "crossing":
            if (min !== undefined && (inclusiveMin === true ? value <= min : value < min))
                return `Threshold ${value} cannot be crossed because this series has a minimum of ${min}.`;

            if (max !== undefined && (inclusiveMax === true ? value >= max : value > max))
                return `Threshold ${value} cannot be crossed because this series has a maximum of ${max}.`;

            return null;
        case "crossing_down":
        case "less_than":
            if (min !== undefined && (inclusiveMin === true ? value <= min : value < min))
                return comparator === "crossing_down"
                    ? `Threshold ${value} cannot be crossed below because this series has a minimum of ${min}.`
                    : `Threshold ${value} cannot be undercut because this series has a minimum of ${min}.`;

            if (max !== undefined && value > max)
                return `Threshold ${value} is above this series's maximum of ${max}.`;

            return null;
        case "crossing_up":
        case "greater_than":
            if (max !== undefined && (inclusiveMax === true ? value >= max : value > max))
                return comparator === "crossing_up"
                    ? `Threshold ${value} cannot be crossed above because this series has a maximum of ${max}.`
                    : `Threshold ${value} cannot be exceeded because this series has a maximum of ${max}.`;

            if (min !== undefined && value < min)
                return `Threshold ${value} is below this series's minimum of ${min}.`;

            return null;
        case "entering":
        case "exiting":
            return null;
        case "greater_than_or_equal":
            if (min !== undefined && value < min)
                return `Threshold ${value} is below this series's minimum of ${min}.`;

            if (max !== undefined && value > max)
                return `Threshold ${value} is above this series's maximum of ${max}.`;

            if (min !== undefined && inclusiveMin === true && value === min)
                return `Threshold >= ${value} is always true because this series has a minimum of ${min}.`;

            return null;
        case "less_than_or_equal":
            if (min !== undefined && value < min)
                return `Threshold ${value} is below this series's minimum of ${min}.`;

            if (max !== undefined && value > max)
                return `Threshold ${value} is above this series's maximum of ${max}.`;

            if (max !== undefined && inclusiveMax === true && value === max)
                return `Threshold <= ${value} is always true because this series has a maximum of ${max}.`;

            return null;
        default:
            return null;
    }
}

function canonicalizeValue(value: unknown): unknown {
    if (typeof value === "number") {
        if (!Number.isFinite(value)) return null;

        return Object.is(value, -0) ? 0 : value;
    }

    if (Array.isArray(value)) return value.map(canonicalizeValue);

    if (isRecord(value)) {
        const sorted: Record<string, unknown> = {};

        for (const key of Object.keys(value).sort()) {
            const entry = value[key];

            if (entry !== undefined) sorted[key] = canonicalizeValue(entry);
        }

        return sorted;
    }

    return value;
}

function operandIdentity(operand: unknown, catalog?: IndicatorCatalogState): null | string {
    if (!isRecord(operand) || typeof operand.kind !== "string") return null;

    switch (operand.kind) {
        case "builtin_indicator":
        case "indicator": {
            if (typeof operand.indicator_id !== "string" || !operand.indicator_id || typeof operand.series_key !== "string" || !operand.series_key) return null;

            if ("params" in operand && operand.params !== undefined && !isRecord(operand.params)) return null;

            const raw = isRecord<JsonValue>(operand.params) ? operand.params : {};

            const entry = catalog?.entries.find(candidate => candidate.id === operand.indicator_id);

            const normalized: Record<string, unknown> = {};

            if (entry) {
                for (const spec of entry.params) {
                    if (!parameterApplies(spec, raw, entry)) continue;

                    if (Object.hasOwn(raw, spec.name)) {
                        const provided = raw[spec.name];

                        if ((spec.name === "offset" || spec.name === "rollingOffset") && provided === 0) continue;

                        normalized[spec.name] = provided;
                    }
                    else if (spec.default !== null) {
                        if ((spec.name === "offset" || spec.name === "rollingOffset") && spec.default === 0) continue;

                        normalized[spec.name] = spec.default;
                    }
                }
            }

            for (const [key, value] of Object.entries(raw)) {
                if (Object.hasOwn(normalized, key)) continue;

                if ((key === "offset" || key === "rollingOffset") && value === 0) continue;

                normalized[key] = value;
            }

            return `indicator:${operand.indicator_id}:${operand.series_key}:${JSON.stringify(canonicalizeValue(normalized))}`;
        }
        case "price":
            if (typeof operand.source !== "string" || !operand.source) return null;

            return `price:${operand.source === "last" ? "close" : operand.source}`;
        case "value": {
            if (typeof operand.value !== "number" || !Number.isFinite(operand.value)) return null;

            return `value:${Object.is(operand.value, -0) ? 0 : operand.value}`;
        }
        case "volume":
            return "volume";
        default:
            return null;
    }
}

/**
 * Whether two operands resolve to the same evaluated series (canonical sorted params, `price.last` === `price.close`).
 * Mirrors `INV/convex/chartConditionAlerts/conditionModel.lib.ts::operandIdentity`.
 */
export function areOperandsIdentical(lhs: unknown, rhs: unknown, catalog?: IndicatorCatalogState): boolean {
    const lhsId = operandIdentity(lhs, catalog);

    const rhsId = operandIdentity(rhs, catalog);

    return lhsId !== null && lhsId === rhsId;
}

/** Inline and pre-submit pairing errors for a comparison object (`{ lhs, comparator, rhs }`). */
export function comparisonPairingErrors(comparison: unknown, catalog?: IndicatorCatalogState): Array<string> {
    if (!isRecord(comparison) || !comparison.lhs || !comparison.rhs) return [];

    const problems: Array<string> = [];

    if (areOperandsIdentical(comparison.lhs, comparison.rhs, catalog))
        problems.push("The left and right sides of the condition are identical, so it can never fire.");

    if (isRecord(comparison.rhs) && comparison.rhs.kind === "value") {
        if (typeof comparison.rhs.value === "number" && typeof comparison.comparator === "string") {
            const boundsProblem = valueBoundsError(comparison.lhs, comparison.comparator, comparison.rhs.value, catalog);

            if (boundsProblem) problems.push(boundsProblem);
        }
    }
    else {
        const scaleProblem = scaleCompatibilityError(comparison.lhs, comparison.rhs, catalog);

        if (scaleProblem) problems.push(scaleProblem);
    }

    return problems;
}

/**
 * The one id check: an API older than output capabilities lists `autoSr` without `outputs`, and only that mismatch is
 * named; every capability decision reads `outputs`.
 */
export function capabilitiesNeedNewerApi(entry: undefined | V2IndicatorCatalogEntry): boolean {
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

    if (outputs.length === 0) return undefined;

    const [first, ...rest] = outputs;

    return rest.reduce<ReadonlyArray<string>>((policies, output) => policies.filter(policy => output.evaluation_policies.includes(policy)), first.evaluation_policies);
}

export type IndicatorProblem = { path: string; message: string };

function boundsText(parameter: IndicatorParameter): string {
    const { maximum, minimum } = parameter;

    if (minimum !== undefined && maximum !== undefined) return `between ${minimum} and ${maximum}`;

    if (minimum !== undefined) return `at least ${minimum}`;

    return maximum !== undefined ? `at most ${maximum}` : "within its catalog limits";
}

const outsideBounds = (parameter: IndicatorParameter, value: number) =>
    (parameter.minimum !== undefined && value < parameter.minimum) || (parameter.maximum !== undefined && value > parameter.maximum);

function parameterError(parameter: IndicatorParameter, value: JsonValue): string | undefined {
    const { name, options, type } = parameter;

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
    const report = (message: string, at = path) => problems.push({ message, path: at });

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

    if ("params" in node && !isRecord<JsonValue>(node.params)) {
        report("Parameters must be an object.");

        return node;
    }

    const params = isRecord<JsonValue>(node.params) ? node.params : {};

    if (Object.hasOwn(params, "rollingLowest") && params.rollingLowest !== null && Object.hasOwn(params, "rollingHighest") && params.rollingHighest !== null)
        report("An operand cannot set both rollingLowest and rollingHighest.", `${path}.params`);

    // Mirrors INV `describeIndicatorParamsProblem`: the refusal keys on the two extremes; a bare rollingOffset is its own error.
    if (output && !output.allow_rolling_extreme && ["rollingLowest", "rollingHighest"].some(name => Object.hasOwn(params, name) && params[name] !== null))
        report(`Indicator "${entry.id}" (${output.series_key}) does not support rolling extremes.`, `${path}.params`);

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

        if (node.kind === "indicator" || node.kind === "builtin_indicator") return checkIndicatorNode(node, catalog, evaluation, venue, location, errors);

        const rhsOutput = indicatorOutput(node.rhs, catalog);

        if (lifecycleOutput(rhsOutput) && !(isRecord(node.lhs) && node.lhs.kind === "price" && ["close", "last"].includes(String(node.lhs.source))))
            errors.push({
                message: rhsOutput?.series_kind === "event"
                    ? "Event outputs compare against Close or final-bar Last only."
                    : "Automatic zones compare against Close or final-bar Last only.",
                path: location,
            });

        if (typeof node.comparator === "string" && node.rhs && venue !== "filter" && !indicatorComparators(node.rhs, catalog).includes(node.comparator))
            errors.push({ message: "Choose a comparator supported by the output.", path: location });

        if (node.lhs && node.rhs) {
            for (const message of comparisonPairingErrors(node, catalog)) errors.push({ message, path: location });
        }

        return Object.fromEntries(Object.entries(node).map(([key, child]) => [key, visit(child, childVenue(key, venue), `${location}.${key}`)]));
    };

    return { errors, value: visit(value, position, path) };
}
