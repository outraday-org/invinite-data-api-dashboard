import { describe, expect, it } from "vitest";

import type { JsonValue, V2IndicatorCatalogEntry } from "@/lib/api/types";

import { isRecord } from "@/lib/guards";

import { fromAlert, prefilledForm, toCreateBody, toUpdateBody } from "./alert-form";
import { fixtureAlert } from "./alerts-fixtures";
import {
    areOperandsIdentical,
    areScalesCompatible,
    conditionEvaluationPolicies,
    conditionHasLifecycle,
    indicatorComparators,
    indicatorOutput,
    lifecycleOutput,
    operandBounds,
    operandScaleFamily,
    outputAllowed,
    parameterApplies,
    prepareIndicatorCondition,
    scaleCompatibilityError,
    valueBoundsError,
} from "./indicator-capabilities";
import fixture from "./indicator-catalog.fixtures.json";

const sourceRows: ReadonlyArray<unknown> = fixture.indicators;

const isCatalogRow = (value: unknown): value is V2IndicatorCatalogEntry => isRecord(value) && typeof value.id === "string" && Array.isArray(value.params) && Array.isArray(value.series_keys) && Array.isArray(value.outputs);

const entries = sourceRows.filter(isCatalogRow);

const catalog = { complete: true, entries, fresh: true };

const auto = entries.find(entry => entry.id === "autoSr");

if (!auto) throw new Error("Producer fixture is missing automatic zones");

const zone = (key = "support-1-band", params?: Record<string, JsonValue>): JsonValue => ({ indicator_id: "autoSr", kind: "indicator", series_key: key, ...(params ? { params } : {}) });

const comparison = (rhs = zone()): JsonValue => ({ comparator: "entering", lhs: { kind: "price", source: "close" }, rhs });

const prepare = (value: JsonValue, evaluation: JsonValue = { kind: "bar_close" }) => prepareIndicatorCondition(value, catalog, evaluation);

const messages = (result: ReturnType<typeof prepareIndicatorCondition>) => result.errors.map(problem => problem.message).join(" ");

function stateFor(rhs = zone()) {
    const state = prefilledForm("indicator", "AAPL");

    state.indicatorMode = "structured";

    state.condition.interval = "1d";

    state.condition.condition = JSON.stringify(comparison(rhs));

    return state;
}

describe("producer-derived automatic zone authoring", () => {
    it("adopts every side/rank/part as output-specific metadata", () => {
        expect(auto.outputs).toHaveLength(48);

        for (const output of auto.outputs ?? []) {
            const operand = zone(output.series_key);

            expect(indicatorOutput(operand, catalog)).toEqual(output);

            expect(indicatorComparators(operand, catalog)).toEqual(output.comparators);

            expect(outputAllowed(output, "rhs")).toBe(true);

            expect(outputAllowed(output, "lhs")).toBe(false);

            expect(outputAllowed(output, "filter")).toBe(false);

            expect(outputAllowed(output, "feed")).toBe(false);

            expect(output.evaluation_policies).toEqual(["bar_close"]);

            expect(output.label).toMatch(/(?:support|resistance) [1-8] (?:band|upper|lower)/u);
        }
    });

    it("takes capabilities from metadata, not an id or series suffix", () => {
        const renamed = { ...auto, id: "future", outputs: auto.outputs?.slice(0, 1).map(output => ({ ...output, series_key: "opaque" })), series_keys: ["opaque"] };

        const operand = { indicator_id: "future", kind: "indicator", series_key: "opaque" };

        expect(indicatorComparators(operand, { ...catalog, entries: [renamed] })).toEqual(["entering", "exiting"]);

        expect(indicatorComparators(zone("support-1-upper"), catalog)).toEqual(["crossing", "crossing_up", "crossing_down"]);
    });

    it("keeps inactive mode drafts but serializes active producer options only", () => {
        const params = Object.fromEntries(auto.params.map(param => [param.name, param.default]));

        const atr = auto.params.find(param => param.name === "toleranceAtr");

        const percent = auto.params.find(param => param.name === "tolerancePercent");

        if (!atr || !percent) throw new Error("Missing mode-specific metadata");

        params.mode = "atr";

        params.tolerancePercent = 1.25;

        expect(parameterApplies(atr, params, auto)).toBe(true);

        expect(parameterApplies(percent, params, auto)).toBe(false);

        const first = prepare(comparison(zone("support-1-band", params)));

        expect(first.errors).toEqual([]);

        expect(first.value).not.toHaveProperty("rhs.params.tolerancePercent");

        expect(params.tolerancePercent).toBe(1.25);

        params.mode = "percent";

        const next = prepare(comparison(zone("support-1-band", params)));

        expect(next.value).toHaveProperty("rhs.params.tolerancePercent", 1.25);

        expect(next.value).not.toHaveProperty("rhs.params.toleranceAtr");
    });

    it.each(["open", "high", "low"])("refuses %s against a live selector", (source) => {
        const result = prepare({ comparator: "entering", lhs: { kind: "price", source }, rhs: zone() });

        expect(messages(result)).toContain("Close or final-bar Last");
    });

    it.each(["close", "last"])("allows %s against a live selector", (source) => {
        expect(prepare({ comparator: "entering", lhs: { kind: "price", source }, rhs: zone() }).errors).toEqual([]);
    });

    it.each(["pre_close", "market_close"])("refuses %s and crossing against a band", (kind) => {
        expect(messages(prepare(comparison(), { kind }))).toContain("bar-close");

        expect(messages(prepare({ comparator: "crossing", lhs: { kind: "price", source: "close" }, rhs: zone() }))).toContain("comparator");
    });

    it("refuses lifecycle outputs in nested filter, LHS and scalar-feed venues", () => {
        expect(messages(prepare({ filters: { children: [{ condition: { comparator: "greater_than", lhs: zone(), rhs: { kind: "value", value: 1 } }, kind: "condition" }], op: "and" } }))).toContain("filter");

        expect(messages(prepare({ comparator: "crossing", lhs: zone(), rhs: { kind: "value", value: 1 } }))).toContain("lhs");

        expect(messages(prepare({ nodes: [{ series_inputs: { signal: { indicator_id: "autoSr", kind: "builtin_indicator", series_key: "support-1-upper" } } }] }))).toContain("feed");
    });

    it("validates every active parameter against its producer bounds", () => {
        for (const parameter of auto.params) {
            if (parameter.type !== "integer" && parameter.type !== "number") continue;

            const params: Record<string, JsonValue> = { [parameter.name]: (parameter.maximum ?? 10000) + 1 };

            if (parameter.applies_when?.parameter && parameter.applies_when.values) params[parameter.applies_when.parameter] = parameter.applies_when.values[0] ?? "";

            expect(messages(prepare(comparison(zone("support-1-band", params))))).toContain(parameter.name);
        }
    });

    it("distinguishes unknown/partial/stale catalog and old producer metadata without changing saved values", () => {
        const draft = comparison();

        for (const incomplete of [{ complete: false, entries: [], fresh: true }, { complete: true, entries: [], fresh: false }]) {
            expect(messages(prepareIndicatorCondition(draft, incomplete, undefined))).toContain("not verified");
        }

        expect(messages(prepareIndicatorCondition(draft, { complete: true, entries: [], fresh: true }, undefined))).toContain("not in the catalog");

        const { outputs: _outputs, ...older } = auto;

        expect(messages(prepareIndicatorCondition(draft, { ...catalog, entries: [older] }, undefined))).toContain("API version");

        expect(draft).toEqual(comparison());
    });

    it("does not accept a guarded edge without account-scoped capabilities", () => {
        const initial = stateFor(zone("support-1-upper"));

        initial.condition.condition = JSON.stringify({ comparator: "crossing_up", lhs: { kind: "price", source: "close" }, rhs: zone("support-1-upper") });

        const stale = { ...catalog, fresh: false };

        expect(toCreateBody(initial, [], 0, new Map(), stale).body).toBeNull();

        expect(toCreateBody(initial, [], 0, new Map(), stale).errors["condition.condition"]).toContain("not verified");

        expect(prepareIndicatorCondition(comparison(), { ...catalog, complete: false }, undefined).errors).toEqual([]);
    });

    it("preserves rectangle band and scalar crossings", () => {
        const rectangle = { indicator_id: "rectangle", kind: "indicator", series_key: "band" };

        expect(indicatorComparators(rectangle, catalog)).toEqual(["entering", "exiting"]);

        expect(indicatorComparators({ ...rectangle, series_key: "upper" }, catalog)).toEqual(["crossing", "crossing_up", "crossing_down"]);

        expect(indicatorComparators({ kind: "value", value: 12 }, catalog)).toEqual(["crossing", "crossing_up", "crossing_down"]);
    });

    it("Check/Create, versioned edit, readback and duplicate agree without revalidating a label-only PATCH", () => {
        const initial = stateFor();

        const created = toCreateBody(initial, [], 0, new Map(), catalog);

        expect(created.errors).toEqual({});

        expect(created.body).toHaveProperty("condition.condition", comparison());

        const savedAlert = fixtureAlert("indicator", { condition: { condition: { comparator: "entering", lhs: { kind: "price", source: "close" }, rhs: { indicator_id: "autoSr", kind: "indicator", series_key: "support-1-band" } }, interval: "1d", symbol: "AAPL" }, version: 7 });

        const saved = fromAlert(savedAlert);

        const duplicate = fromAlert(savedAlert, { duplicate: true });

        expect(toCreateBody(duplicate, [], 0, new Map(), catalog).body?.condition).toEqual(created.body?.condition);

        expect(toUpdateBody({ ...saved, clientReferenceId: "my-label" }, { state: saved, version: 7 }, [], 0, new Map(), { complete: false, entries: [], fresh: false })).toEqual({ body: { client_reference_id: "my-label", version: 7 }, errors: {} });

        const edited = { ...saved, condition: { ...saved.condition, condition: JSON.stringify(comparison(zone("resistance-8-band"))) } };

        expect(toUpdateBody(edited, { state: saved, version: 7 }, [], 0, new Map(), catalog).body).toHaveProperty("condition.condition.rhs.series_key", "resistance-8-band");

        expect(toCreateBody(stateFor(zone("unknown")), [], 0, new Map(), catalog).body).toBeNull();
    });

    it("reports each problem by path and shows the bounds, never the path, in the message", () => {
        const result = prepare(comparison(zone("support-1-band", { lookback: 5000 })));

        expect(result.errors).toEqual([{ message: "lookback must be between 16 and 4096.", path: "condition.rhs.params.lookback" }]);

        const created = toCreateBody(stateFor(zone("support-1-band", { lookback: 5000 })), [], 0, new Map(), catalog);

        expect(created.body).toBeNull();

        expect(created.errors["condition.condition"]).toBe("lookback must be between 16 and 4096.");
    });

    it("lets an ordinary indicator alert through when the catalog failed to load", () => {
        const sma = { indicator_id: "sma", kind: "indicator", params: { length: 20 }, series_key: "sma" };

        const failed = { complete: false, entries: [], fresh: false };

        const state = stateFor();

        state.condition.condition = JSON.stringify({ comparator: "crossing_up", lhs: { kind: "price", source: "close" }, rhs: sma });

        expect(toCreateBody(state, [], 0, new Map(), failed).errors).toEqual({});

        expect(toCreateBody(state, [], 0, new Map(), failed).body).toHaveProperty("condition.condition.rhs", sma);

        expect(toCreateBody(stateFor(), [], 0, new Map(), { ...catalog, fresh: false }).body).toBeNull();
    });

    it("derives the accepted evaluation policies from the selected outputs", () => {
        const sma = { indicator_id: "sma", kind: "indicator", series_key: "sma" };

        expect(conditionEvaluationPolicies({ lhs: { kind: "price", source: "close" }, rhs: sma }, catalog)).toEqual(["bar_close", "pre_close"]);

        expect(conditionEvaluationPolicies(comparison(), catalog)).toEqual(["bar_close"]);

        expect(conditionEvaluationPolicies({ lhs: sma, rhs: zone() }, catalog)).toEqual(["bar_close"]);

        expect(conditionEvaluationPolicies({ lhs: { kind: "price", source: "close" }, rhs: { kind: "value", value: 1 } }, catalog)).toBeUndefined();
    });
});

describe("enriched indicator catalog semantics and parity rules", () => {
    const sma = (params?: Record<string, JsonValue>): JsonValue => ({ indicator_id: "sma", kind: "indicator", series_key: "sma", ...(params ? { params } : {}) });

    const rsi = (params?: Record<string, JsonValue>): JsonValue => ({ indicator_id: "rsi", kind: "indicator", series_key: "rsi", ...(params ? { params } : {}) });

    const williamsR = (): JsonValue => ({ indicator_id: "williamsR", kind: "indicator", series_key: "williamsR" });

    const pivotBreak = (seriesKey: "unbrokenHighBreak" | "unbrokenLowBreak" = "unbrokenHighBreak"): JsonValue => ({
        indicator_id: "pivotsHighLow",
        kind: "indicator",
        series_key: seriesKey,
    });

    it("resolves scale families and enforces scale compatibility", () => {
        expect(operandScaleFamily({ kind: "price", source: "close" }, catalog)).toBe("price");

        expect(operandScaleFamily({ kind: "volume" }, catalog)).toBe("volume");

        expect(operandScaleFamily({ kind: "value", value: 50 }, catalog)).toBeUndefined();

        expect(operandScaleFamily(sma(), catalog)).toBe("price");

        expect(operandScaleFamily(rsi(), catalog)).toBe("bounded_0_100");

        expect(operandScaleFamily(williamsR(), catalog)).toBe("bounded_neg100_0");

        expect(areScalesCompatible({ kind: "price", source: "close" }, sma(), catalog)).toBe(true);

        expect(areScalesCompatible(rsi(), { kind: "value", value: 70 }, catalog)).toBe(true);

        expect(areScalesCompatible(rsi(), { kind: "price", source: "close" }, catalog)).toBe(false);

        expect(areScalesCompatible(rsi(), williamsR(), catalog)).toBe(false);

        expect(areScalesCompatible({ kind: "volume" }, { kind: "price", source: "close" }, catalog)).toBe(false);

        // INV `operandLabel`: the indicator's stored label, `Price (<source>)`, bare `Price` for `last`, `Volume`.
        expect(scaleCompatibilityError({ indicator_id: "rsi", kind: "indicator", label: "RSI (14)", series_key: "rsi" }, { kind: "price", source: "close" }, catalog))
            .toBe("Cannot compare RSI (14) (0–100 oscillator) with Price (close) (price).");

        expect(scaleCompatibilityError({ kind: "volume" }, { kind: "price", source: "last" }, catalog))
            .toBe("Cannot compare Volume (volume) with Price (price).");

        const result = prepare({ comparator: "crossing_up", lhs: rsi(), rhs: { kind: "price", source: "close" } });

        expect(messages(result)).toContain("Cannot compare");
    });

    const inclusive = (value: number, rule: string) => `Threshold ${value} ${rule}`;

    const exclusiveCatalog = {
        ...catalog,
        entries: entries.map(entry => entry.id !== "rsi"
            ? entry
            : { ...entry, outputs: entry.outputs?.map(output => ({ ...output, bounds: { inclusive_max: false, inclusive_min: false, max: 100, min: 0 } })) }),
    };

    // One cell per branch of INV `indicatorChartlangLibrary.lib.ts::describeConstantBoundsProblem`, exact sentence.
    it.each([
        ["crossing_up at the inclusive max", rsi(), "crossing_up", 100, inclusive(100, "cannot be crossed above because this series has a maximum of 100.")],
        ["crossing_up above the max", rsi(), "crossing_up", 120, inclusive(120, "cannot be crossed above because this series has a maximum of 100.")],
        ["crossing_up below the min", rsi(), "crossing_up", -5, inclusive(-5, "is below this series's minimum of 0.")],
        ["greater_than at the inclusive max", rsi(), "greater_than", 100, inclusive(100, "cannot be exceeded because this series has a maximum of 100.")],
        ["greater_than above the max", rsi(), "greater_than", 120, inclusive(120, "cannot be exceeded because this series has a maximum of 100.")],
        ["greater_than below the min", rsi(), "greater_than", -5, inclusive(-5, "is below this series's minimum of 0.")],
        ["crossing_down at the inclusive min", rsi(), "crossing_down", 0, inclusive(0, "cannot be crossed below because this series has a minimum of 0.")],
        ["crossing_down below the min", rsi(), "crossing_down", -5, inclusive(-5, "cannot be crossed below because this series has a minimum of 0.")],
        ["crossing_down above the max", rsi(), "crossing_down", 105, inclusive(105, "is above this series's maximum of 100.")],
        ["less_than at the inclusive min", rsi(), "less_than", 0, inclusive(0, "cannot be undercut because this series has a minimum of 0.")],
        ["less_than below the min", rsi(), "less_than", -5, inclusive(-5, "cannot be undercut because this series has a minimum of 0.")],
        ["less_than above the max", rsi(), "less_than", 105, inclusive(105, "is above this series's maximum of 100.")],
        ["crossing at the inclusive min", rsi(), "crossing", 0, inclusive(0, "cannot be crossed because this series has a minimum of 0.")],
        ["crossing below the min", rsi(), "crossing", -5, inclusive(-5, "cannot be crossed because this series has a minimum of 0.")],
        ["crossing at the inclusive max", rsi(), "crossing", 100, inclusive(100, "cannot be crossed because this series has a maximum of 100.")],
        ["crossing above the max", rsi(), "crossing", 105, inclusive(105, "cannot be crossed because this series has a maximum of 100.")],
        [">= below the min", rsi(), "greater_than_or_equal", -5, inclusive(-5, "is below this series's minimum of 0.")],
        [">= above the max", rsi(), "greater_than_or_equal", 105, inclusive(105, "is above this series's maximum of 100.")],
        [">= at the inclusive min is trivially true", rsi(), "greater_than_or_equal", 0, "Threshold >= 0 is always true because this series has a minimum of 0."],
        ["<= below the min", rsi(), "less_than_or_equal", -5, inclusive(-5, "is below this series's minimum of 0.")],
        ["<= above the max", rsi(), "less_than_or_equal", 105, inclusive(105, "is above this series's maximum of 100.")],
        ["<= at the inclusive max is trivially true", rsi(), "less_than_or_equal", 100, "Threshold <= 100 is always true because this series has a maximum of 100."],
        ["Williams %R crossing_up its max", williamsR(), "crossing_up", 0, inclusive(0, "cannot be crossed above because this series has a maximum of 0.")],
        ["Williams %R less_than its min", williamsR(), "less_than", -100, inclusive(-100, "cannot be undercut because this series has a minimum of -100.")],
        ["Volume crossing_down 0", { kind: "volume" } as JsonValue, "crossing_down", 0, inclusive(0, "cannot be crossed below because this series has a minimum of 0.")],
        ["Price less_than 0", { kind: "price", source: "close" } as JsonValue, "less_than", 0, inclusive(0, "cannot be undercut because this series has a minimum of 0.")],
    ])("refuses a constant: %s", (_label, lhs, comparator, value, expected) => {
        expect(valueBoundsError(lhs, comparator, value, catalog)).toBe(expected);
    });

    it.each([
        ["entering ignores bounds", "entering", 100],
        ["exiting ignores bounds", "exiting", -5],
    ])("returns null: %s", (_label, comparator, value) => {
        expect(valueBoundsError(rsi(), comparator, value, catalog)).toBeNull();
    });

    // A non-inclusive bound: the bound itself is unreachable but not refused, one past it is.
    it.each([
        ["crossing_up at the exclusive max", "crossing_up", 100, null],
        ["crossing_up past the exclusive max", "crossing_up", 101, inclusive(101, "cannot be crossed above because this series has a maximum of 100.")],
        ["greater_than at the exclusive max", "greater_than", 100, null],
        ["greater_than past the exclusive max", "greater_than", 101, inclusive(101, "cannot be exceeded because this series has a maximum of 100.")],
        ["crossing_down at the exclusive min", "crossing_down", 0, null],
        ["crossing_down past the exclusive min", "crossing_down", -1, inclusive(-1, "cannot be crossed below because this series has a minimum of 0.")],
        ["less_than at the exclusive min", "less_than", 0, null],
        ["less_than past the exclusive min", "less_than", -1, inclusive(-1, "cannot be undercut because this series has a minimum of 0.")],
        ["crossing at the exclusive min", "crossing", 0, null],
        ["crossing at the exclusive max", "crossing", 100, null],
        ["crossing past the exclusive min", "crossing", -1, inclusive(-1, "cannot be crossed because this series has a minimum of 0.")],
        ["crossing past the exclusive max", "crossing", 101, inclusive(101, "cannot be crossed because this series has a maximum of 100.")],
        [">= at the exclusive min is not trivially true", "greater_than_or_equal", 0, null],
        ["<= at the exclusive max is not trivially true", "less_than_or_equal", 100, null],
    ])("non-inclusive bounds: %s", (_label, comparator, value, expected) => {
        expect(valueBoundsError(rsi(), comparator, value, exclusiveCatalog)).toBe(expected);
    });

    it.each([
        ["RSI crossing_up 70", rsi(), "crossing_up", 70],
        ["Williams %R crossing_down -80", williamsR(), "crossing_down", -80],
        ["Price crossing_up 150", { kind: "price", source: "close" } as JsonValue, "crossing_up", 150],
        ["RSI entering 100 ignored", rsi(), "entering", 100],
    ])("allows in-bounds constant: %s", (_label, lhs, comparator, value) => {
        expect(valueBoundsError(lhs, comparator, value, catalog)).toBeNull();
    });

    it("exposes non-negative bounds for price and volume and declared bounds for oscillators", () => {
        expect(operandBounds({ kind: "price", source: "close" }, catalog)).toEqual({ inclusive_min: true, min: 0 });

        expect(operandBounds({ kind: "volume" }, catalog)).toEqual({ inclusive_min: true, min: 0 });

        expect(operandBounds(rsi(), catalog)).toEqual({ inclusive_max: true, inclusive_min: true, max: 100, min: 0 });

        expect(operandBounds(williamsR(), catalog)).toEqual({ inclusive_max: true, inclusive_min: true, max: 0, min: -100 });
    });

    it("detects identical operands with canonicalized params and price.last equivalence", () => {
        expect(areOperandsIdentical({ kind: "price", source: "close" }, { kind: "price", source: "last" }, catalog)).toBe(true);

        expect(areOperandsIdentical({ kind: "volume" }, { kind: "volume" }, catalog)).toBe(true);

        expect(areOperandsIdentical(sma({ length: 20, source: "close" }), sma(), catalog)).toBe(true);

        expect(areOperandsIdentical(sma({ length: 50, source: "close" }), sma({ length: 50, source: "close" }), catalog)).toBe(true);

        expect(areOperandsIdentical(sma({ length: 20, rollingOffset: 0 }), sma({ length: 20 }), catalog)).toBe(true);

        expect(areOperandsIdentical(sma({ length: 20 }), sma({ length: 50 }), catalog)).toBe(false);

        const result = prepare({ comparator: "crossing_up", lhs: sma({ length: 20 }), rhs: sma() });

        expect(messages(result)).toContain("identical");
    });

    it("gates rollingOffset on applies_when any_present and rejects simultaneous rollingLowest + rollingHighest", () => {
        const smaEntry = entries.find(entry => entry.id === "sma");

        if (!smaEntry) throw new Error("Producer fixture is missing sma");

        const rollingOffset = smaEntry.params.find(param => param.name === "rollingOffset");

        if (!rollingOffset) throw new Error("Producer fixture is missing rollingOffset");

        expect(parameterApplies(rollingOffset, {}, smaEntry)).toBe(false);

        expect(parameterApplies(rollingOffset, { rollingLowest: 10 }, smaEntry)).toBe(true);

        expect(parameterApplies(rollingOffset, { rollingHighest: 20 }, smaEntry)).toBe(true);

        const stripped = prepare({ comparator: "crossing_up", lhs: { kind: "price", source: "close" }, rhs: sma({ rollingOffset: 1 }) });

        expect(stripped.errors).toEqual([]);

        expect(stripped.value).not.toHaveProperty("rhs.params.rollingOffset");

        const both = prepare({ comparator: "crossing_up", lhs: { kind: "price", source: "close" }, rhs: sma({ rollingHighest: 20, rollingLowest: 10 }) });

        expect(messages(both)).toContain("An operand cannot set both rollingLowest and rollingHighest.");
    });

    it("refuses rolling extremes on an output whose allow_rolling_extreme is false, by name", () => {
        const noRolling = {
            ...catalog,
            entries: entries.map(entry => entry.id !== "rsi"
                ? entry
                : { ...entry, outputs: entry.outputs?.map(output => ({ ...output, allow_rolling_extreme: false })) }),
        };

        const result = prepareIndicatorCondition({ comparator: "crossing_up", lhs: rsi(), rhs: rsi({ rollingLowest: 20, rollingOffset: 1 }) }, noRolling, { kind: "bar_close" });

        expect(result.errors.map(problem => problem.message)).toContain("Indicator \"rsi\" (rsi) does not support rolling extremes.");

        expect(prepare({ comparator: "crossing_up", lhs: rsi(), rhs: rsi({ rollingLowest: 20, rollingOffset: 1 }) }).errors).toEqual([]);
    });

    it("treats event outputs as bar-close Close/Last-only through the extended lifecycle predicate", () => {
        const output = indicatorOutput(pivotBreak("unbrokenHighBreak"), catalog);

        expect(output?.series_kind).toBe("event");

        expect(lifecycleOutput(output)).toBe(true);

        expect(conditionHasLifecycle({ comparator: "crossing_up", lhs: { kind: "price", source: "close" }, rhs: pivotBreak() }, catalog)).toBe(true);

        expect(conditionEvaluationPolicies({ comparator: "crossing_up", lhs: { kind: "price", source: "close" }, rhs: pivotBreak() }, catalog)).toEqual(["bar_close"]);

        expect(indicatorComparators(pivotBreak("unbrokenHighBreak"), catalog)).toEqual(["crossing_up"]);

        expect(indicatorComparators(pivotBreak("unbrokenLowBreak"), catalog)).toEqual(["crossing_down"]);

        const badLhs = prepare({ comparator: "crossing_up", lhs: { kind: "price", source: "high" }, rhs: pivotBreak() });

        expect(messages(badLhs)).toContain("Close or final-bar Last");

        const ok = prepare({ comparator: "crossing_up", lhs: { kind: "price", source: "close" }, rhs: pivotBreak() });

        expect(ok.errors).toEqual([]);
    });
});
