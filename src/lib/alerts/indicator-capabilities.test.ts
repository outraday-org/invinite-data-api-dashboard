import { describe, expect, it } from "vitest";

import type { JsonValue, V2IndicatorCatalogEntry } from "@/lib/api/types";

import { isRecord } from "@/lib/guards";

import { fromAlert, prefilledForm, toCreateBody, toUpdateBody } from "./alert-form";
import { fixtureAlert } from "./alerts-fixtures";
import fixture from "./indicator-catalog.fixtures.json";
import { conditionEvaluationPolicies, indicatorComparators, indicatorOutput, outputAllowed, parameterApplies, prepareIndicatorCondition } from "./indicator-capabilities";

const sourceRows: ReadonlyArray<unknown> = fixture.indicators;
const isCatalogRow = (value: unknown): value is V2IndicatorCatalogEntry => isRecord(value) && typeof value.id === "string" && Array.isArray(value.params) && Array.isArray(value.series_keys) && Array.isArray(value.outputs);
const entries = sourceRows.filter(isCatalogRow);
const catalog = { entries, complete: true, fresh: true };
const auto = entries.find(entry => entry.id === "autoSr");

if (!auto) throw new Error("Producer fixture is missing automatic zones");

const zone = (key = "support-1-band", params?: Record<string, JsonValue>): JsonValue => ({ kind: "indicator", indicator_id: "autoSr", series_key: key, ...(params ? { params } : {}) });
const comparison = (rhs = zone()): JsonValue => ({ lhs: { kind: "price", source: "close" }, comparator: "entering", rhs });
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
        const renamed = { ...auto, id: "future", series_keys: ["opaque"], outputs: auto.outputs?.slice(0, 1).map(output => ({ ...output, series_key: "opaque" })) };
        const operand = { kind: "indicator", indicator_id: "future", series_key: "opaque" };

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

    it.each(["open", "high", "low"])("refuses %s against a live selector", source => {
        const result = prepare({ lhs: { kind: "price", source }, comparator: "entering", rhs: zone() });

        expect(messages(result)).toContain("Close or final-bar Last");
    });

    it.each(["close", "last"])("allows %s against a live selector", source => {
        expect(prepare({ lhs: { kind: "price", source }, comparator: "entering", rhs: zone() }).errors).toEqual([]);
    });

    it.each(["pre_close", "market_close"])("refuses %s and crossing against a band", kind => {
        expect(messages(prepare(comparison(), { kind }))).toContain("bar-close");
        expect(messages(prepare({ lhs: { kind: "price", source: "close" }, comparator: "crossing", rhs: zone() }))).toContain("comparator");
    });

    it("refuses lifecycle outputs in nested filter, LHS and scalar-feed venues", () => {
        expect(messages(prepare({ filters: { op: "and", children: [{ kind: "condition", condition: { lhs: zone(), comparator: "greater_than", rhs: { kind: "value", value: 1 } } }] } }))).toContain("filter");
        expect(messages(prepare({ lhs: zone(), comparator: "crossing", rhs: { kind: "value", value: 1 } }))).toContain("lhs");
        expect(messages(prepare({ nodes: [{ series_inputs: { signal: { kind: "builtin_indicator", indicator_id: "autoSr", series_key: "support-1-upper" } } }] }))).toContain("feed");
    });

    it("validates every active parameter against its producer bounds", () => {
        for (const parameter of auto.params) {
            if (parameter.type !== "integer" && parameter.type !== "number") continue;

            const params: Record<string, JsonValue> = { [parameter.name]: (parameter.maximum ?? 10000) + 1 };

            if (parameter.applies_when) params[parameter.applies_when.parameter] = parameter.applies_when.values[0] ?? "";

            expect(messages(prepare(comparison(zone("support-1-band", params))))).toContain(parameter.name);
        }
    });

    it("distinguishes unknown/partial/stale catalog and old producer metadata without changing saved values", () => {
        const draft = comparison();

        for (const incomplete of [{ entries: [], complete: false, fresh: true }, { entries: [], complete: true, fresh: false }]) {
            expect(messages(prepareIndicatorCondition(draft, incomplete, undefined))).toContain("not verified");
        }

        expect(messages(prepareIndicatorCondition(draft, { entries: [], complete: true, fresh: true }, undefined))).toContain("not in the catalog");
        const { outputs: _outputs, ...older } = auto;

        expect(messages(prepareIndicatorCondition(draft, { ...catalog, entries: [older] }, undefined))).toContain("API version");
        expect(draft).toEqual(comparison());
    });

    it("does not accept a guarded edge without account-scoped capabilities", () => {
        const initial = stateFor(zone("support-1-upper"));

        initial.condition.condition = JSON.stringify({ lhs: { kind: "price", source: "close" }, comparator: "crossing_up", rhs: zone("support-1-upper") });

        const stale = { ...catalog, fresh: false };

        expect(toCreateBody(initial, [], 0, new Map(), stale).body).toBeNull();
        expect(toCreateBody(initial, [], 0, new Map(), stale).errors["condition.condition"]).toContain("not verified");
        expect(prepareIndicatorCondition(comparison(), { ...catalog, complete: false }, undefined).errors).toEqual([]);
    });

    it("preserves rectangle band and scalar crossings", () => {
        const rectangle = { kind: "indicator", indicator_id: "rectangle", series_key: "band" };

        expect(indicatorComparators(rectangle, catalog)).toEqual(["entering", "exiting"]);
        expect(indicatorComparators({ ...rectangle, series_key: "upper" }, catalog)).toEqual(["crossing", "crossing_up", "crossing_down"]);
        expect(indicatorComparators({ kind: "value", value: 12 }, catalog)).toEqual(["crossing", "crossing_up", "crossing_down"]);
    });

    it("Check/Create, versioned edit, readback and duplicate agree without revalidating a label-only PATCH", () => {
        const initial = stateFor();
        const created = toCreateBody(initial, [], 0, new Map(), catalog);

        expect(created.errors).toEqual({});
        expect(created.body).toHaveProperty("condition.condition", comparison());

        const savedAlert = fixtureAlert("indicator", { condition: { symbol: "AAPL", interval: "1d", condition: { lhs: { kind: "price", source: "close" }, comparator: "entering", rhs: { kind: "indicator", indicator_id: "autoSr", series_key: "support-1-band" } } }, version: 7 });
        const saved = fromAlert(savedAlert);
        const duplicate = fromAlert(savedAlert, { duplicate: true });

        expect(toCreateBody(duplicate, [], 0, new Map(), catalog).body?.condition).toEqual(created.body?.condition);
        expect(toUpdateBody({ ...saved, clientReferenceId: "my-label" }, { state: saved, version: 7 }, [], 0, new Map(), { entries: [], complete: false, fresh: false })).toEqual({ body: { client_reference_id: "my-label", version: 7 }, errors: {} });

        const edited = { ...saved, condition: { ...saved.condition, condition: JSON.stringify(comparison(zone("resistance-8-band"))) } };

        expect(toUpdateBody(edited, { state: saved, version: 7 }, [], 0, new Map(), catalog).body).toHaveProperty("condition.condition.rhs.series_key", "resistance-8-band");
        expect(toCreateBody(stateFor(zone("unknown")), [], 0, new Map(), catalog).body).toBeNull();
    });

    it("reports each problem by path and shows the bounds, never the path, in the message", () => {
        const result = prepare(comparison(zone("support-1-band", { lookback: 5000 })));

        expect(result.errors).toEqual([{ path: "condition.rhs.params.lookback", message: "lookback must be between 16 and 4096." }]);

        const created = toCreateBody(stateFor(zone("support-1-band", { lookback: 5000 })), [], 0, new Map(), catalog);

        expect(created.body).toBeNull();
        expect(created.errors["condition.condition"]).toBe("lookback must be between 16 and 4096.");
    });

    it("lets an ordinary indicator alert through when the catalog failed to load", () => {
        const sma = { kind: "indicator", indicator_id: "sma", series_key: "sma", params: { length: 20 } };
        const failed = { entries: [], complete: false, fresh: false };
        const state = stateFor();

        state.condition.condition = JSON.stringify({ lhs: { kind: "price", source: "close" }, comparator: "crossing_up", rhs: sma });

        expect(toCreateBody(state, [], 0, new Map(), failed).errors).toEqual({});
        expect(toCreateBody(state, [], 0, new Map(), failed).body).toHaveProperty("condition.condition.rhs", sma);
        expect(toCreateBody(stateFor(), [], 0, new Map(), { ...catalog, fresh: false }).body).toBeNull();
    });

    it("derives the accepted evaluation policies from the selected outputs", () => {
        const sma = { kind: "indicator", indicator_id: "sma", series_key: "sma" };

        expect(conditionEvaluationPolicies({ lhs: { kind: "price", source: "close" }, rhs: sma }, catalog)).toEqual(["bar_close", "pre_close"]);
        expect(conditionEvaluationPolicies(comparison(), catalog)).toEqual(["bar_close"]);
        expect(conditionEvaluationPolicies({ lhs: sma, rhs: zone() }, catalog)).toEqual(["bar_close"]);
        expect(conditionEvaluationPolicies({ lhs: { kind: "price", source: "close" }, rhs: { kind: "value", value: 1 } }, catalog)).toBeUndefined();
    });
});
