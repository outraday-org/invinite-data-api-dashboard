import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// @vitest-environment jsdom
import type { AlertFormState } from "@/lib/alerts/alert-form";

import { AlertFormView } from "@/components/alerts/alert-form-view";
import { emptyAlertForm, fromAlert, prefilledForm, toCreateBody } from "@/lib/alerts/alert-form";
import { fixtureAlert, TEMPLATES_FIXTURE } from "@/lib/alerts/alerts-fixtures";

// invinite alert-surface-parity Task 11: the indicator's structured condition (G22 — its `allOf` wrappers once drew one
// text box that wrote a string where an object belongs), the operand pickers over the indicator catalog (G8), and the
// open+known lists (G10). The stored conditions equal the main app's replay fixtures for the same inputs.

const INDICATORS = vi.hoisted(() => ({
    data: [
        { eligible: true, group: "momentum", id: "rsi", name: "Relative Strength Index", params: [{ default: 14, description: "Bars in the average", maximum: 500, minimum: 2, name: "length", type: "integer" }, { default: "close", description: "The price field", name: "source", options: ["open", "high", "low", "close"], type: "source" }], reason: null, series_keys: ["rsi"] },
        { eligible: true, group: "trend", id: "macd", name: "MACD", params: [], reason: null, series_keys: ["macd", "signal", "histogram"] },
        { eligible: false, group: "not_supported", id: "zigzag", name: "Zig Zag", params: [], reason: "repaints", series_keys: ["zigzag"] },
    ],
    next_cursor: null,
}));

// The script fixture's shape (alerts-fixtures' EMA cross, v2 compiled), with titled alert conditions in its manifest.
const SCRIPTS = vi.hoisted(() => {
    const version = {
        alert_ids: ["main.ts:11:57#0", "cross-down"],
        compiler_version: "1.14.0",
        created_at: "2026-11-20T11:00:00Z",
        diagnostics: [],
        id: "scv_01JD2Q6B0000000000000000V2",
        manifest: { alertConditions: [{ id: "cross-down", title: "Fast crosses below" }], inputs: { src: { kind: "externalSeries" } }, kind: "indicator", name: "EMA cross" },
        script_id: "scr_01JD2Q4X7Y8Z9A0B1C2D3E4F5G",
        source: "",
        source_sha256: "",
        status: "ok" as const,
        version: 2,
    };

    return {
        script: { created_at: "2026-11-20T10:00:00Z", description: null, id: version.script_id, latest_version: version, name: "EMA cross", updated_at: "2026-11-20T11:00:00Z", version_count: 2 },
        version,
        versions: [version],
    };
});

const catalogQuery = (pages: null | ReadonlyArray<unknown>) => ({
    data: pages ? { pages } : null,
    error: null,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetching: false,
    isFetchNextPageError: false,
    isLoading: false,
});

vi.mock("@/lib/api/queries", () => ({
    ALERT_QUERY_KEYS: { alert: ["a"], event: ["e"], events: ["es"], list: ["l"], templates: ["t"] },
    ALERT_USER_QUERY_KEYS: { defaults: ["d"], users: ["u"] },
    useAlertPersonOptions: () => ({ data: null, error: null, isLoading: false }),
    useFormCatalogInfinite: () => catalogQuery(null),
    useIndicatorCatalogInfinite: () => catalogQuery([INDICATORS]),
    useScriptsInfinite: () => ({ data: { pages: [{ data: [SCRIPTS.script] }] }, error: null, isLoading: false }),
    useScriptVersions: (scriptId: string) => ({ data: scriptId ? { data: SCRIPTS.versions } : null, error: null, isLoading: false }),
}));

vi.mock("@/lib/alerts/subject-lookup", () => ({
    createAlertSubjectLookup: () => ({ resolve: vi.fn(() => new Promise(() => undefined)), search: vi.fn(() => Promise.resolve([])) }),
}));

afterEach(cleanup);

function Harness({ initial, scripts = false }: { initial: AlertFormState; scripts?: boolean }) {
    const [state, setState] = React.useState(initial);

    return (
        <>
            <AlertFormView
                errors={{}}
                mode="create"
                onChange={setState}
                onSubmit={vi.fn()}
                pending={{ check: false, submit: false }}
                scriptOptions={scripts
                    ? { error: null, isLoading: false, onScript: vi.fn(), scriptId: SCRIPTS.script.id, scripts: [SCRIPTS.script], versions: SCRIPTS.versions }
                    : undefined}
                state={state}
                templates={{ data: TEMPLATES_FIXTURE.data, error: null, isLoading: false }}
            />
            <output aria-label="Wire condition">{JSON.stringify(toCreateBody(state, TEMPLATES_FIXTURE.data).body?.condition ?? null)}</output>
            <output aria-label="Form condition">{JSON.stringify(state.condition)}</output>
        </>
    );
}

const wire = () => JSON.parse(screen.getByRole("status", { name: "Wire condition" }).textContent) as null | Record<string, unknown>;

const formCondition = () => JSON.parse(screen.getByRole("status", { name: "Form condition" }).textContent) as Record<string, unknown>;

/** Picks `option` of the dropdown named `trigger` inside `scope`. */
async function pick(scope: HTMLElement, trigger: string, option: string) {
    fireEvent.click(within(scope).getByRole("button", { name: trigger }));

    fireEvent.click(await screen.findByRole("menuitemradio", { name: option }));
}

/** Opens the "More conditions" disclosure, when the type has one. */
const openMore = () => {
    const more = screen.queryByRole("button", { name: /More conditions/u });

    if (more) fireEvent.click(more);
};

/** The innermost group of that name (the field's wrapper and its fieldset share it). */
const group = (name: string): HTMLElement => {
    const found = screen.getAllByRole("group", { name }).at(-1);

    if (!found) throw new Error(`no group ${name}`);

    return found;
};

describe("indicator structured condition (G22 / G8)", () => {
    it("stores lhs / rhs as objects: an RSI operand picked by name crosses up a constant", async () => {
        const initial = prefilledForm("indicator", "AAPL");

        render(<Harness initial={{ ...initial, condition: { ...initial.condition, interval: "1d" }, indicatorMode: "structured" }} />);

        const condition = group("Structured condition");

        // No text box writes the whole condition (the G22 defect): it is configured member by member.
        fireEvent.click(within(condition).getByRole("button", { name: "Configure" }));

        fireEvent.click(within(group("Lhs")).getByRole("button", { name: "Configure" }));

        // A left operand is never a constant ("right operand only").
        fireEvent.click(within(group("Lhs")).getByRole("button", { name: "Kind" }));

        expect(screen.queryByRole("menuitemradio", { name: "value" })).toBeNull();

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "indicator" }));

        // An ineligible indicator is not offered; the only series key is picked with the indicator.
        fireEvent.click(within(group("Lhs")).getByRole("button", { name: "Indicator id" }));

        expect(screen.queryByRole("menuitemradio", { name: /Zig Zag/u })).toBeNull();

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Relative Strength Index (rsi)" }));

        // The parameters are typed from the catalog (a bounded number, a source menu).
        const length = within(group("Lhs")).getByRole("spinbutton", { name: "length" });

        expect(length).toHaveAttribute("min", "2");

        expect(length).toHaveAttribute("max", "500");

        fireEvent.change(length, { target: { value: "21" } });

        await pick(condition, "Comparator", "crossing up");

        fireEvent.click(within(group("Rhs")).getByRole("button", { name: "Configure" }));

        await pick(group("Rhs"), "Kind", "value");

        fireEvent.change(within(group("Rhs")).getByRole("spinbutton", { name: "Value" }), { target: { value: "30" } });

        const stored = JSON.parse(String(formCondition().condition)) as Record<string, unknown>;

        expect(stored).toEqual({
            comparator: "crossing_up",
            lhs: { indicator_id: "rsi", kind: "indicator", params: { length: 21 }, series_key: "rsi" },
            rhs: { kind: "value", value: 30 },
        });

        expect(typeof stored.lhs).toBe("object");

        // The body the form submits carries the same objects (never a string where an object belongs).
        expect(wire()?.condition).toEqual(stored);
    });

    it("replay vector: the rsi-cross template's equivalent condition round-trips through the structured editor unchanged", () => {
        const equivalent = TEMPLATES_FIXTURE.data[0].equivalent_condition;

        const saved = fixtureAlert("indicator", { condition: { condition: equivalent.condition, interval: equivalent.interval, symbol: "AAPL" } });

        const state = fromAlert(saved);

        expect(state.indicatorMode).toBe("structured");

        render(<Harness initial={state} />);

        expect(within(group("Lhs")).getByRole("button", { name: "Indicator id" })).toHaveTextContent("Relative Strength Index (rsi)");

        expect(wire()?.condition).toEqual(equivalent.condition);
    });

    it("an operand's kind change drops the members of the old kind, and a picked indicator resets series and params", async () => {
        const state = {
            ...prefilledForm("indicator", "AAPL"),
            condition: {
                condition: JSON.stringify({ comparator: "crossing", lhs: { indicator_id: "macd", kind: "indicator", series_key: "signal" }, rhs: { kind: "price", source: "close" } }),
                symbol: "AAPL",
            },
            indicatorMode: "structured" as const,
        };

        render(<Harness initial={state} />);

        expect(within(group("Rhs")).queryByRole("button", { name: "Indicator id" })).toBeNull();

        await pick(group("Rhs"), "Kind", "volume");

        expect(JSON.parse(String(formCondition().condition)).rhs).toEqual({ kind: "volume" });

        await pick(group("Lhs"), "Indicator id", "Relative Strength Index (rsi)");

        expect(JSON.parse(String(formCondition().condition)).lhs).toEqual({ indicator_id: "rsi", kind: "indicator", series_key: "rsi" });
    });

    it("the evaluation is a structured member set, never a text box (G45 / G22)", async () => {
        render(<Harness initial={{ ...prefilledForm("indicator", "AAPL"), indicatorMode: "structured" }} />);

        openMore();

        const evaluation = group("Evaluation");

        fireEvent.click(within(evaluation).getByRole("button", { name: "Configure" }));

        await pick(evaluation, "Kind", "pre close");

        fireEvent.change(within(evaluation).getByRole("spinbutton", { name: "Offset minutes" }), { target: { value: "15" } });

        expect(JSON.parse(String(formCondition().evaluation))).toEqual({ kind: "pre_close", offset_minutes: 15 });
    });
});

describe("open+known lists (G10)", () => {
    it("a news alert picks a known source by name and round-trips it", async () => {
        render(<Harness initial={prefilledForm("news", "AAPL")} />);

        openMore();

        fireEvent.click(screen.getByRole("button", { name: "Sources" }));

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Business Wire" }));

        expect(formCondition().sources).toBe("businesswire");

        expect(wire()?.sources).toEqual(["businesswire"]);
    });

    it("a Form 144 relationship with spaces stays one value; a value no list names is added as typed", async () => {
        render(<Harness initial={emptyAlertForm("insider_sale_notice")} />);

        fireEvent.click(screen.getByRole("button", { name: "Seller relationships" }));

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Former Officer" }));

        fireEvent.change(screen.getByRole("textbox", { name: "Search Seller relationships" }), { target: { value: "Trustee of a trust" } });

        fireEvent.click(screen.getByRole("menuitem", { name: /Add “Trustee of a trust”/u }));

        expect(String(formCondition().relationships).split("\n").sort()).toEqual(["Former Officer", "Trustee of a trust"]);

        expect(wire()?.relationships).toEqual(["Trustee of a trust", "Former Officer"]);
    });

    it("replay vector: the main app's Form 144 row (relationships Officer, at least 1,000 USD) is stored the same way", async () => {
        render(<Harness initial={emptyAlertForm("insider_sale_notice")} />);

        fireEvent.click(screen.getByRole("button", { name: "Seller relationships" }));

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Officer" }));

        openMore();

        fireEvent.change(screen.getByLabelText(/Minimum proposed value/u), { target: { value: "1000" } });

        expect(wire()).toMatchObject({ min_market_value_usd: 1000, relationships: ["Officer"] });
    });
});

describe("script structures by name (G9)", () => {
    const scriptState = (): AlertFormState => {
        const state = prefilledForm("script", "AAPL", { version: SCRIPTS.version.id });

        return { ...state, condition: { ...state.condition, interval: "1d" } };
    };

    it("the alert ids are a checklist of the version's ids, titled from its manifest", async () => {
        render(<Harness initial={scriptState()} scripts />);

        openMore();

        fireEvent.click(screen.getByRole("button", { name: "Script alert ids" }));

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Fast crosses below (cross-down)" }));

        expect(wire()?.alert_ids).toEqual(["cross-down"]);

        // An externalSeries input is bound through series_inputs, never typed as a script input.
        expect(screen.queryByLabelText("src")).toBeNull();
    });

    it("a chain node picks its script version by name; a series input is drawn from its schema", async () => {
        render(<Harness initial={scriptState()} scripts />);

        openMore();

        fireEvent.click(screen.getByRole("button", { name: "Add script nodes" }));

        const node = group("Script nodes 1");

        fireEvent.change(within(node).getByRole("textbox", { name: "Node key" }), { target: { value: "producer" } });

        await pick(node, "Script", "EMA cross");

        await pick(group("Script nodes 1"), "Script version", `Version 2 · ${SCRIPTS.version.id}`);

        // The alert's own series inputs (the first group of that name; the node above has its own).
        const series = screen.getAllByRole("group", { name: "Series inputs" })[0];

        fireEvent.click(within(series).getAllByRole("button", { name: "Configure" })[0]);

        // No value-type menu: the entry's schema (ScriptSeriesInputInput) says what it is.
        expect(within(series).queryByRole("button", { name: "Series inputs value type" })).toBeNull();

        fireEvent.change(within(series).getByRole("textbox", { name: "Series inputs field name" }), { target: { value: "src" } });

        fireEvent.click(within(series).getByRole("button", { name: "Add field" }));

        await pick(group("Src"), "Kind", "script output");

        fireEvent.change(within(group("Src")).getByRole("textbox", { name: "Node key" }), { target: { value: "producer" } });

        expect(wire()).toMatchObject({
            nodes: [{ node_key: "producer", script_version_id: SCRIPTS.version.id }],
            script_version_id: SCRIPTS.version.id,
            series_inputs: { src: { kind: "script_output", node_key: "producer" } },
        });
    });
});
