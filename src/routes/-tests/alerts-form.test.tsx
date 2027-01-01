import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
    act,
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/react";
import { BarChart3, Code2, icons, TrendingUp } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// @vitest-environment jsdom
import type * as MutationsModule from "@/lib/api/mutations";
import type { Alert, Script, ScriptVersion, V2IndicatorCatalogEntry } from "@/lib/api/types";

import {
    CreateAlertForm,
    EditAlertForm,
} from "@/components/alerts/alert-editor";
import { AlertFormView, rangeText } from "@/components/alerts/alert-form-view";
import { isCreateAlertRequest } from "@/lib/alerts/alert-contract";
import fieldControlFixtures from "@/lib/alerts/alert-editor-field-controls.fixtures.json";
import indicatorFixtures from "@/lib/alerts/alert-editor-indicator-presets.fixtures.json";
import expectedPickerRows from "@/lib/alerts/alert-editor-menu.fixtures.json";
import {
    emptyAlertForm,
    fromAlert,
    prefilledForm,
    toCreateBody,
    toUpdateBody,
} from "@/lib/alerts/alert-form";
import {
    ALERT_FILING,
    ALERT_HELD_ZONE,
    ALERT_PRICE,
    fixtureAlert,
    SCRIPT_FIXTURE,
    SCRIPT_V2_OK,
    TEMPLATES_FIXTURE,
} from "@/lib/alerts/alerts-fixtures";
import { CONDITION_FIELDS } from "@/lib/alerts/condition-fields";
import zoneCatalogFixture from "@/lib/alerts/indicator-catalog.fixtures.json";
import { ALERT_TYPE_PICKER_INFO, ALERT_TYPES } from "@/lib/alerts/labels";
import { ApiRequestError } from "@/lib/api/errors";
import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";
import { isRecord } from "@/lib/guards";
import { FILING_ITEM_CATALOG_FIXTURE, INSIDER_TRANSACTION_CODE_CATALOG_FIXTURE } from "@/lib/reference/reference-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

vi.mock("@/lib/alerts/subject-lookup", () => ({
    createAlertSubjectLookup: () => ({
        resolve: (input: { kind: "cik" | "symbol"; value: string }, _context: unknown, _known: unknown, market: unknown) => Promise.resolve({
            input,
            status: "found",
            subjects: [input.value.toUpperCase() === "BITCOIN" && market === "crypto"
                ? {
                        cik: null,
                        coverage: "unknown",
                        exchange: null,
                        isActive: true,
                        key: "crypto:bitcoin",
                        kind: "crypto",
                        logoUrl: null,
                        name: "Bitcoin",
                        ownRegistrant: false,
                        symbol: "bitcoin",
                    }
                : {
                        cik: "0000320193",
                        coverage: "covered",
                        exchange: "XNAS",
                        isActive: true,
                        key: `instrument:${input.value}`,
                        kind: "stock",
                        logoUrl: null,
                        name: "Apple",
                        ownRegistrant: true,
                        symbol: input.value,
                    }],
        }),
        search: vi.fn(() => Promise.resolve([])),
    }),
}));

const mutations = vi.hoisted(() => ({
    calls: [] as Array<{ input: Record<string, unknown>; operation: string }>,
    next: [] as Array<() => Promise<unknown>>,
}));

vi.mock("@/lib/api/mutations", async importOriginal => ({
    ...(await importOriginal<typeof MutationsModule>()),
    useApiMutation: (operation: string) => ({
        isPending: false,
        mutateAsync: (input: Record<string, unknown>) => {
            mutations.calls.push({ input, operation });

            return (
                mutations.next.shift()
                ?? (() => Promise.resolve({ id: "alt_new", type: "filing" }))
            )();
        },
    }),
}));

const formCatalog = vi.hoisted(() => ({
    data: { pages: [{ data: [{ description: "Current report", form: "8-K" }, { description: "Securities registration", form: "8-K12B" }, { description: "Annual report", form: "10-K" }] }] },
    error: null as Error | null,
    isLoading: false,
}));

const metricCatalog = vi.hoisted(() => ({
    pages: [
        {
            data: [
                {
                    description: "Net income",
                    metric_id: "is_net_income",
                    name: "Net income",
                    statement: "income-statement",
                    unit: "currency",
                },
            ],
        },
    ],
}));

const indicatorCatalog = vi.hoisted((): {
    complete: boolean;
    data: null | { pages: Array<{ data: Array<V2IndicatorCatalogEntry> }> };
    enable: ReturnType<typeof vi.fn<(enabled: boolean) => void>>;
    error: Error | null;
    fetchNextPage: ReturnType<typeof vi.fn>;
    hasNextPage: boolean;
    isFetchNextPageError: boolean;
    refetch: ReturnType<typeof vi.fn>;
} => ({
    complete: false,
    data: null,
    enable: vi.fn<(enabled: boolean) => void>(),
    error: null,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchNextPageError: false,
    refetch: vi.fn(),
}));

const scriptCatalog = vi.hoisted(() => ({
    dependencyParents: [] as Array<Array<string>>,
    error: null as Error | null,
    scripts: [] as Array<Script>,
    versions: new Map<string, Array<ScriptVersion>>(),
}));

const alertTemplates = vi.hoisted(() => ({ data: null as null | typeof TEMPLATES_FIXTURE }));

vi.mock("@/lib/api/queries", () => ({
    ALERT_QUERY_KEYS: {
        alert: ["a"],
        event: ["e"],
        events: ["es"],
        list: ["l"],
        templates: ["t"],
    },
    ALERT_USER_QUERY_KEYS: { defaults: ["d"], users: ["u"] }, // A4's pickers: no webhook / script on the mocked account.
    useAlertPersonOptions: () => ({ data: null, error: null, isPending: false }),
    useAlertsQuota: () => ({ data: null }),
    useAlertTemplates: () => ({
        data: alertTemplates.data ?? TEMPLATES_FIXTURE,
        error: null,
        isLoading: false,
    }),
    useAlertUserSuggestions: () => ({ data: null }),
    useDividendTypeCatalogInfinite: () => ({
        data: null,
        error: null,
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetching: false,
        isFetchNextPageError: false,
    }),
    useFilingItemCatalogInfinite: () => ({
        data: { pages: [FILING_ITEM_CATALOG_FIXTURE] },
        error: null,
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetching: false,
        isFetchNextPageError: false,
    }),
    useFormCatalogInfinite: () => formCatalog,
    useHaltReasonCatalogInfinite: () => ({
        data: null,
        error: null,
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetching: false,
        isFetchNextPageError: false,
    }),
    useIndicatorCatalogInfinite: (options: { enabled: boolean }) => {
        indicatorCatalog.enable(options.enabled);

        return indicatorCatalog;
    },
    useInsiderTransactionCodeCatalogInfinite: () => ({
        data: { pages: [INSIDER_TRANSACTION_CODE_CATALOG_FIXTURE] },
        error: null,
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetching: false,
        isFetchNextPageError: false,
    }),
    useKeyState: () => ({
        me: { allowed_families: ["Macro", "Alerts"] },
        state: "ready",
    }),
    useMetricCatalogInfinite: () => ({
        data: metricCatalog,
        error: null,
        hasNextPage: false,
        isFetchingNextPage: false,
        isFetchNextPageError: false,
        isLoading: false,
    }),
    useScriptsInfinite: () => ({ data: { pages: [{ data: scriptCatalog.scripts }] }, error: null, isLoading: false }),
    useScriptVersions: (id: string) => {
        const versions = scriptCatalog.versions.get(id);

        return { data: versions ? { data: versions } : null, error: scriptCatalog.error, isLoading: false };
    },
    useScriptVersionsByParent: (parents: Array<string>) => {
        if (parents.length) scriptCatalog.dependencyParents.push(parents);

        return parents.map(parent => ({ data: { data: scriptCatalog.versions.get(parent) ?? [] }, error: scriptCatalog.error }));
    },
    useWebhooksInfinite: () => ({ data: null, error: null, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false, isLoading: false }),
    WEBHOOK_QUERY_KEYS: { deliveries: ["dd"], list: ["dl"], webhook: ["d1"] },
}));

const navigate = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));

beforeEach(() => {
    useApiKeyStore.setState({ apiKeyUpdatedAt: 0 });

    alertTemplates.data = null;

    formCatalog.error = null;

    formCatalog.isLoading = false;

    indicatorCatalog.complete = false;

    indicatorCatalog.data = null;

    indicatorCatalog.enable.mockClear();

    indicatorCatalog.error = null;

    indicatorCatalog.fetchNextPage.mockClear();

    indicatorCatalog.hasNextPage = false;

    indicatorCatalog.isFetchNextPageError = false;

    indicatorCatalog.refetch.mockClear();

    scriptCatalog.scripts = [];

    scriptCatalog.versions.clear();

    scriptCatalog.dependencyParents = [];

    scriptCatalog.error = null;

    vi.mocked(toast.success).mockClear();

    vi.mocked(toast.warning).mockClear();

    mutations.calls = [];

    mutations.next = [];

    navigate.mockReset();
});

afterEach(cleanup);

const view = (patch: Partial<Parameters<typeof AlertFormView>[0]> = {}) => (
    <AlertFormView
        errors={{}}
        mode="create"
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        pending={{ check: false, submit: false }}
        state={emptyAlertForm("price")}
        templates={{
            data: TEMPLATES_FIXTURE.data,
            error: null,
            isLoading: false,
        }}
        {...patch}
    />
);

const filteredFiling = () => ({
    ...emptyAlertForm("filing"),
    condition: { form_types: ["8-K"] },
});

const fixtureField = (kind: string, field: string) => {
    const row = fieldControlFixtures.rows.find(entry => entry.kind === kind);

    const descriptor = row?.fields.find(([id]) => id === field);

    if (!descriptor) throw new Error(`Missing Task 17 expectation for ${kind}.${field}`);

    return descriptor;
};

function expectControlOrder(controls: ReadonlyArray<HTMLElement>) {
    for (const [index, control] of controls.entries()) {
        expect(control).toBeVisible();

        const next = controls.at(index + 1);

        if (next) expect(control.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
}

describe("AlertFormView (one form from the field map)", () => {
    it.each(
        Object.keys(ALERT_TYPE_FIELDS) as Array<keyof typeof ALERT_TYPE_FIELDS>,
    )("%s marks required schema fields and their actual controls", (type) => {
        const { container } = render(view({ state: emptyAlertForm(type) }));

        const required = CONDITION_FIELDS[type].filter(
            field => field.required || (type === "news_keyword" && field.name === "keywords"),
        );

        expect(
            container.querySelectorAll("[aria-label=\"Required\"]"),
        ).toHaveLength(required.length);

        const structuredFields = required.filter(field => field.kind === "json");

        expect(container.querySelectorAll("[aria-required=\"true\"]").length).toBeGreaterThanOrEqual(required.length - structuredFields.length - ["dividend", "earnings_call", "earnings_results"].filter(kind => kind === type).length);

        for (const field of structuredFields) expect(screen.getByRole("group", { description: "Required", name: field.label })).toBeInTheDocument();
    });

    it("matches the independent keyword sequences with the actual switch, token editor, matching buttons and menus", () => {
        const news = render(view({ state: { ...emptyAlertForm("news_keyword"), condition: { keywords: "cash flow" } } }));

        const newsLabel = (key: string) => fixtureField("news_keyword", key)[1];

        const match = screen.getByRole("group", { name: newsLabel("match") });

        expectControlOrder([
            screen.getByRole("switch", { name: newsLabel("earnings_only") }),
            screen.getByRole("textbox", { name: newsLabel("keywords") }),
            match,
            screen.getByRole("button", { name: newsLabel("scope") }),
            screen.getByRole("group", { name: newsLabel("sources") }),
        ]);

        expect(within(match).getByRole("button", { name: "Any" })).toHaveAttribute("aria-pressed", "true");

        news.unmount();

        render(view({ state: { ...emptyAlertForm("filing_keyword"), condition: { keywords: "each filing" } } }));

        const filingLabel = (key: string) => fixtureField("filing_keyword", key)[1];

        expectControlOrder([
            screen.getByRole("textbox", { name: filingLabel("keywords") }),
            screen.getByRole("group", { name: filingLabel("match") }),
            screen.getByRole("button", { name: filingLabel("scope") }),
            screen.getByRole("button", { name: filingLabel("form_types") }),
        ]);

        expect(screen.queryByRole("button", { name: "Stage" })).toBeNull();
    });

    it("renders the politician_trade fields in editor order: Politicians, Trade side, Whose trade and the minimum amount", () => {
        render(view({ state: prefilledForm("politician_trade", undefined) }));

        const condition = within(screen.getByRole("region", { name: "Condition" }));

        const labels = ["Politicians", "Trade side", "Whose trade", "Minimum amount (USD)"].map(label => condition.getByText(label));

        expectControlOrder(labels);

        expect(screen.getAllByText("Politician trade (STOCK Act)").length).toBeGreaterThan(0);
    });

    it.each(["news", "halt", "insider_trade", "holder_change", "ipo_stage", "beneficial_ownership", "insider_sale_notice"] as const)(
        "renders the %s Market event fields in fixture order with the expected controls",
        (type) => {
            const initial = prefilledForm(type, "AAPL");

            const state = {
                ...initial,
                condition: { ...initial.condition, ...(type === "beneficial_ownership" ? { min_percent_of_class: "5" } : {}) },
                subjects: [{
                    input: { kind: "symbol", value: "AAPL" },
                    status: "found",
                    subject: { cik: "0000320193", coverage: "covered", exchange: "XNAS", isActive: true, key: "instrument:AAPL", kind: "stock", logoUrl: null, name: "Apple", ownRegistrant: true, symbol: "AAPL" },
                }],
            } satisfies Parameters<typeof AlertFormView>[0]["state"];

            render(view({ state }));

            const row = fieldControlFixtures.rows.find(entry => entry.kind === type);

            if (!row) throw new Error(`Missing Task 17 expectation for ${type}`);

            const condition = within(screen.getByRole("region", { name: "Condition" }));

            const controls = row.fields.map(([, label, control]) => {
                if (control === "number") return condition.getByRole("spinbutton", { name: `${label} (${label === "Minimum change" ? "%" : label === "Minimum stake" ? "% of class" : "USD"})` });

                if (control === "multi-toggle-chips") return condition.getByRole("group", { name: label });

                if (control === "checkbox" || control === "switch") return condition.getByRole(control, { name: label });

                return condition.getByRole("button", { name: label });
            });

            expectControlOrder(controls);
        },
    );

    it("explains the News results-date intersection without rewriting either filter", () => {
        const initial = emptyAlertForm("news");

        const onChange = vi.fn();

        const onlyDates = { ...initial, condition: { earnings_only: "true", kinds: ["results_date"] } };

        const { rerender } = render(view({ onChange, state: onlyDates }));

        const toggle = screen.getByRole("switch", { name: "Earnings news only" });

        expect(toggle.tagName).toBe("BUTTON");

        expect(toggle).toBeChecked();

        expect(screen.getByText(/A results-date notice must also be classified/u)).toBeVisible();

        expect(onChange).not.toHaveBeenCalled();

        rerender(view({ onChange, state: { ...onlyDates, condition: { ...onlyDates.condition, kinds: ["results_date", "earnings_results"] } } }));

        expect(screen.queryByText(/A results-date notice must also be classified/u)).toBeNull();
    });

    it("keeps optional Dividend rules inline without creating them on mount", async () => {
        const onChange = vi.fn();

        render(view({ onChange, state: emptyAlertForm("dividend") }));

        const label = (field: string) => fixtureField("dividend", field)[1];

        expect(screen.queryByRole("button", { name: label("amount_change.direction") })).toBeNull();

        expect(screen.queryByRole("button", { name: label("dividend_types") })).toBeNull();

        expect(screen.queryByRole("button", { name: label("yield_rule.comparator") })).toBeNull();

        for (const rule of ["change rule", "type filter", "yield rule"]) {
            fireEvent.click(screen.getByRole("button", { name: `Add ${rule}` }));
        }

        expectControlOrder([
            screen.getByRole("group", { name: label("kinds") }),
            screen.getByRole("button", { name: label("amount_change.direction") }),
            screen.getByRole("spinbutton", { name: label("amount_change.min_pct") }),
            screen.getByRole("button", { name: label("dividend_types") }),
            screen.getByRole("button", { name: label("yield_rule.comparator") }),
            screen.getByRole("spinbutton", { name: /^Yield/u }),
        ]);

        expect(onChange).not.toHaveBeenCalled();

        expect(screen.getByRole("button", { name: label("yield_rule.comparator") })).toHaveFocus();

        fireEvent.click(screen.getByRole("button", { name: "Remove type filter" }));

        expect(screen.getByRole("button", { name: "Add type filter" })).toHaveFocus();

        expect(screen.queryByRole("button", { name: label("dividend_types") })).toBeNull();

        expect(onChange).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: label("amount_change.direction") }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "is cut by" }));

        expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ condition: expect.objectContaining({ amount_change: "{\"direction\":\"cut\"}" }) }));
    });

    it("hides blank holding-change percent only in the new-position arm and retains invalid saved values for repair", () => {
        const initial = emptyAlertForm("holder_change");

        const { rerender } = render(view({ state: { ...initial, condition: { kinds: ["new"] } } }));

        const thresholdName = "Minimum change (%)";

        expect(screen.queryByRole("spinbutton", { name: thresholdName })).toBeNull();

        rerender(view({ state: { ...initial, condition: { kinds: ["new"], min_change_pct: "0" } }, validateSubjects: true }));

        expect(screen.getByRole("spinbutton", { name: thresholdName })).toHaveValue(0);

        expect(screen.getByText(/select a change with a prior holding/u)).toBeVisible();

        rerender(view({ state: { ...initial, condition: { kinds: ["new"], min_change_pct: "legacy" } }, validateSubjects: true }));

        expect(screen.getByRole("textbox", { name: thresholdName })).toHaveValue("legacy");

        expect(screen.getByText(/select a change with a prior holding/u)).toBeVisible();

        rerender(view({ state: { ...initial, condition: { kinds: ["new", "increased"] } } }));

        expect(screen.getByRole("spinbutton", { name: thresholdName })).toBeVisible();
    });

    it("puts the actual fundamental inputs in fixture order rather than schema key order", () => {
        const source = fixtureAlert("fundamental_metric", { condition: { rules: [{ metric_id: "is_total_revenue", operator: "gt", period_type: "quarterly", value: "1000" }], symbol: "AAPL" } });

        render(view({ state: fromAlert(source) }));

        const label = (field: string) => fixtureField("fundamental_metric", `rules[].${field}`)[1];

        expectControlOrder([
            screen.getByRole("button", { name: label("metric_id") }),
            screen.getByRole("button", { name: label("period_type") }),
            screen.getByRole("button", { name: label("operator") }),
            screen.getByRole("textbox", { name: label("value") }),
        ]);
    });

    it.each([
        { field: "items", label: "8-K items", option: "2.02 · Results of Operations and Financial Condition", type: "filing", value: "2.02" },
        { field: "codes", label: "Transaction codes", option: "P · Open market or private purchase", type: "insider_trade", value: "P" },
    ] as const)("$type $field is a named multi-select over the catalog, the code on the wire", async ({ field, label, option, type, value }) => {
        const onChange = vi.fn();

        const state = emptyAlertForm(type);

        render(view({ onChange, state }));

        fireEvent.click(screen.getByRole("button", { name: label }));

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: option }));

        expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ condition: expect.objectContaining({ [field]: [value] }) }));

        expect(screen.queryByRole("textbox", { name: label })).toBeNull();
    });

    it("a type switch drops an incompatible scope and clears stale template inputs", async () => {
        const onChange = vi.fn();

        const state = {
            ...emptyAlertForm("news_keyword"),
            condition: {
                keywords: "supply chain",
                scope: "headline",
                symbols: "AAPL",
            },
            template: { inputs: { length: "14" }, key: "stale" },
        };

        render(view({ onChange, state }));

        fireEvent.click(screen.getByRole("button", { name: "Alert type" }));

        fireEvent.click(
            await screen.findByRole("menuitemradio", {
                name: "Filing keywords",
            }),
        );

        expect(onChange).toHaveBeenLastCalledWith(
            expect.objectContaining({
                condition: { keywords: "supply chain", symbols: "AAPL" },
                template: { inputs: {}, key: "" },
                type: "filing_keyword",
            }),
        );
    });

    it("a price alert shows the price fields and the price trigger fields, nothing of other types", () => {
        render(view());

        for (const label of [
            "Companies and instruments",
            "Asset class",
            "Direction",
            "Price",
            "Mode",
            "Cooldown (seconds)",
            "Re-arm",
            "Max fires",
            "Webhooks",
            "End user id",
            "Client reference id",
        ]) {
            expect(screen.getAllByText(label).length, label).toBeGreaterThan(0);
        }

        expect(screen.queryByText("Form types")).toBeNull();

        expect(screen.queryByText("Cooldown (bars)")).toBeNull();

        expect(screen.queryByText("Re-arm distance (%)")).toBeNull();

        expect(
            screen.getByText(
                "The price crosses, or is above / below, a level.",
            ),
        ).toBeInTheDocument();
    });

    it("field errors sit under their field; the form's own under the form", () => {
        render(
            view({
                errors: {
                    "condition.level": "level: must be > 0",
                    "form": "Something else.",
                },
            }),
        );

        expect(
            screen.getByText("level: must be > 0").closest("[data-field]"),
        ).toHaveAttribute("data-field", "alert-field-condition-level");

        expect(screen.getByText("Something else.")).toBeInTheDocument();
    });

    it("the indicator switches between its template (inputs from the template, fidelity shown) and a structured condition", () => {
        const onChange = vi.fn();

        const state = {
            ...emptyAlertForm("indicator"),
            template: { inputs: {}, key: "rsi-cross" },
        };

        render(view({ onChange, state }));

        expect(screen.getByText("Fidelity: lossy")).toBeInTheDocument();

        expect(screen.getByText("Length")).toBeInTheDocument();

        expect(
            screen.queryByText("Structured condition", { selector: "label" }),
        ).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Start from a signal" }));

        fireEvent.click(screen.getByRole("menuitemradio", { name: "Structured condition" }));

        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ indicatorMode: "structured" }),
        );
    });

    it("renders the fixture's section and row order with accessible labels and glyphs", async () => {
        render(view({ macroAccess: "available" }));

        const trigger = screen.getByRole("button", { name: "Alert type" });

        const glyphSlot = "[data-slot=\"dropdown-select-option-icon\"]";

        const expectedGlyph = document.createElement("div");

        expectedGlyph.innerHTML = renderToStaticMarkup(<TrendingUp />);

        expect(trigger).toHaveAccessibleDescription("Price level");

        expect(trigger.querySelector(glyphSlot)).toHaveAttribute("aria-hidden", "true");

        expect(trigger.querySelector(glyphSlot)?.innerHTML).toBe(expectedGlyph.firstElementChild?.innerHTML);

        fireEvent.click(trigger);

        const menu = await screen.findByRole("menu");

        const groups = Array.from(menu.querySelectorAll<HTMLElement>("[data-slot=\"dropdown-menu-group\"]"));

        const rows = groups.flatMap((group) => {
            const section = group.querySelector("[data-slot=\"dropdown-menu-label\"]")?.textContent;

            return within(group).getAllByRole("menuitemradio").map(item => ({ label: item.textContent, section }));
        });

        expect(groups.map(group => group.querySelector("[data-slot=\"dropdown-menu-label\"]")?.textContent))
            .toEqual([...new Set(expectedPickerRows.map(row => row.section))]);

        expect(rows).toEqual(expectedPickerRows.map(({ label, section }) => ({ label, section })));

        expect(within(menu).getByRole("menuitemradio", { name: "Price level" })).toHaveAttribute("aria-checked", "true");

        // The icon table in the form isn't the oracle: resolve the fixture IDs directly from Lucide.
        const glyphs = new Map(Object.entries(icons));

        glyphs.set("BarChart3", BarChart3);

        glyphs.set("Code2", Code2); // Alias of CodeXml, not a key in Lucide's canonical icon table.

        for (const { glyph, label } of expectedPickerRows) {
            const Icon = glyphs.get(glyph);

            if (!Icon) throw new Error(`Unknown fixture glyph: ${glyph}`);

            const actual = within(menu).getByRole("menuitemradio", { name: label }).querySelector(glyphSlot);

            expectedGlyph.innerHTML = renderToStaticMarkup(<Icon />);

            expect(actual, label).toHaveAttribute("aria-hidden", "true");

            expect(actual?.innerHTML, label).toBe(expectedGlyph.firstElementChild?.innerHTML);
        }
    });

    it.each(["not-advertised", "unavailable"] as const)("hides the Macro heading and choice when access is %s", async (macroAccess) => {
        render(view({ macroAccess }));

        fireEvent.click(screen.getByRole("button", { name: "Alert type" }));

        const menu = await screen.findByRole("menu");

        expect(within(menu).queryByText("Macro", { exact: true })).not.toBeInTheDocument();

        expect(within(menu).queryByRole("menuitemradio", { name: "Macro release" })).not.toBeInTheDocument();
    });

    it("keeps the existing availability notice when reopening an unavailable Macro alert", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                {view({ macroAccess: "unavailable", mode: "edit", state: emptyAlertForm("macro") })}
            </QueryClientProvider>,
        );

        expect(screen.getByText("Unable to check US macro availability")).toBeInTheDocument();

        expect(screen.queryByRole("button", { name: "Alert type" })).not.toBeInTheDocument();
    });

    it("shows the editor label and icon without opening a locked existing type", () => {
        render(view({ mode: "edit", state: emptyAlertForm("price_move") }));

        const trigger = screen.getByRole("button", { name: "Alert type" });

        expect(trigger).toBeDisabled();

        expect(trigger).toHaveAccessibleDescription("Price moves by %");

        expect(trigger.querySelector(".lucide-move-vertical")).toBeInTheDocument();

        fireEvent.click(trigger);

        expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("numeric bounds as a hint", () => {
        expect(rangeText({ max: 90, min: 0 })).toBe(" (0–90)");

        expect(rangeText({ min: 0 })).toBe(" (at least 0)");

        expect(rangeText({ max: 6 })).toBe(" (at most 6)");

        expect(rangeText({})).toBe("");
    });

    it("list fields are chip inputs over the same text: symbols in, the model's text out", () => {
        const onChange = vi.fn();

        render(
            view({
                onChange,
                state: {
                    ...emptyAlertForm("filing"),
                    condition: { symbols: "AAPL" },
                },
            }),
        );

        expect(
            screen.getByRole("button", { name: "Remove AAPL" }),
        ).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("Companies and instruments"), {
            target: { value: "MSFT" },
        });

        fireEvent.keyDown(screen.getByLabelText("Companies and instruments"), {
            key: "Enter",
        });

        expect(onChange).toHaveBeenLastCalledWith(
            expect.objectContaining({
                subjects: [
                    expect.objectContaining({
                        input: { kind: "symbol", value: "AAPL" },
                    }),
                    expect.objectContaining({
                        input: { kind: "symbol", value: "MSFT" },
                    }),
                ],
            }),
        );
    });

    it("renders the Filing amendments default inline and associates a refusal with its checkbox", () => {
        const { rerender } = render(view({ state: emptyAlertForm("filing") }));

        const amendments = screen.getByRole("checkbox", { name: "Include amendments" });

        expect(amendments).toBeVisible();

        expect(amendments).toBeChecked();

        expect(screen.queryByRole("button", { name: /^More conditions/ })).toBeNull();

        rerender(view({ errors: { "condition.include_amendments": "Choose Yes or No." }, state: emptyAlertForm("filing") }));

        expect(amendments).toHaveAccessibleDescription("Choose Yes or No.");
    });

    it("a saved CIK is shown in the main selection rather than a separate disclosure", () => {
        render(
            view({
                state: {
                    ...emptyAlertForm("filing"),
                    condition: { ciks: "320193" },
                },
            }),
        );

        expect(
            screen.getByRole("button", { name: "Remove 320193" }),
        ).toBeInTheDocument();

        expect(screen.queryByLabelText("CIKs")).toBeNull();
    });

    it("the summary uses plain words in both responsive layouts without a request preview", () => {
        const state = {
            ...emptyAlertForm("filing"),
            condition: { form_types: "8-K", symbols: "AAPL" },
        };

        render(view({ state }));

        const summary = screen.getByTestId("alert-form-summary");

        expect(
            within(summary).getByTestId("alert-form-sentence"),
        ).toHaveTextContent("AAPL");

        expect(summary).toHaveTextContent("form types 8-K");

        expect(summary).not.toHaveTextContent("POST /v1/alerts");

        expect(within(summary).getByText("Frequency")).toBeInTheDocument();

        expect(
            within(summary).getByText("Every matching event"),
        ).toBeInTheDocument();

        expect(within(summary).getByText("Delivery")).toBeInTheDocument();

        expect(screen.queryByRole("button", { name: "Summary" })).toBeNull();

        expect(screen.getAllByTestId("alert-form-summary")).toHaveLength(1);

        expect(screen.queryByText(/Request body/)).toBeNull();
    });

    it("opens field help in a popup and keeps important bounds visible", async () => {
        render(view());

        const about = screen.getByRole("button", { name: "About Direction" });

        expect(about).toHaveAttribute("aria-expanded", "false");

        fireEvent.click(about);

        expect(about).toHaveAttribute("aria-expanded", "true");

        const explanation = await screen.findByRole("dialog", { name: "About Direction" });

        expect(explanation).toBeVisible();

        expect(explanation).toHaveTextContent("requires the price to move through the level");

        fireEvent.keyDown(explanation, { key: "Escape" });

        expect(screen.queryByRole("button", { name: "About Price" })).toBeNull();

        const levelHelpId = screen.getByLabelText("Price").getAttribute("aria-describedby");

        const levelHelp = levelHelpId && document.getElementById(levelHelpId);

        expect(levelHelp).toBeVisible();

        expect(levelHelp).toHaveTextContent("at least");

        expect(levelHelp).not.toHaveTextContent("**");
    });

    it.each(ALERT_TYPES)("renders the %s editor without a label-only info popover", (type) => {
        render(view({ state: emptyAlertForm(type) }));

        expect(screen.getByRole("button", { name: "Alert type" })).toHaveTextContent(ALERT_TYPE_PICKER_INFO[type].label);

        for (const trigger of screen.queryAllByRole("button", { name: /^About /u })) {
            const label = trigger.getAttribute("aria-label")?.slice("About ".length);

            fireEvent.click(trigger);

            const popup = screen.getByRole("dialog", { name: `About ${label}` });

            expect(popup.textContent.trim().replace(/[.。]$/u, "")).not.toBe(label);

            fireEvent.keyDown(popup, { key: "Escape" });
        }
    });

    it("explains the SEC categories and the effect of an empty selection", async () => {
        render(view({ state: emptyAlertForm("filing") }));

        fireEvent.click(screen.getByRole("button", { name: "About Filing categories" }));

        const help = await screen.findByRole("dialog", { name: "About Filing categories" });

        expect(help).toHaveTextContent("groups of SEC filing forms");

        expect(help).toHaveTextContent("Leave this empty to allow every category");
    });

    it("renders longer field help as separate paragraphs", async () => {
        render(view({ state: emptyAlertForm("filing") }));

        fireEvent.click(screen.getByRole("button", { name: "About Form types" }));

        const explanation = await screen.findByRole("dialog", { name: "About Form types" });

        expect(within(explanation).getAllByRole("paragraph")).toHaveLength(2);

        expect(Array.from(explanation.querySelectorAll("strong"), term => term.textContent)).toEqual([
            "SEC form codes",
            "both filters",
        ]);
    });

    it("editing keeps the type fixed and says so; Check only on create", () => {
        render(view({ mode: "edit", onCheck: undefined }));

        expect(
            screen.getByText(/The type of an alert never changes/),
        ).toBeInTheDocument();

        expect(screen.queryByRole("button", { name: "Check" })).toBeNull();

        expect(
            screen.getByRole("button", { name: "Save changes" }),
        ).toBeInTheDocument();
    });
});

describe("CreateAlertForm", () => {
    it("sends the switched wire type and keeps common fields on a duplicated draft", async () => {
        render(<CreateAlertForm initial={fromAlert(ALERT_PRICE, { duplicate: true })} />);

        const trigger = screen.getByRole("button", { name: "Alert type" });

        fireEvent.change(screen.getByLabelText("Client reference id"), { target: { value: "kept" } });

        fireEvent.click(trigger);

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Price moves by %" }));

        expect(trigger).toHaveAccessibleDescription("Price moves by %");

        expect(trigger.querySelector(".lucide-move-vertical")).toBeInTheDocument();

        expect(screen.queryByLabelText("Price")).not.toBeInTheDocument();

        await waitFor(() => expect(trigger).toHaveFocus());

        const direction = screen.getByRole("radio", { name: "Up" });

        fireEvent.click(direction);

        expect(direction).toBeChecked();

        fireEvent.change(screen.getByLabelText("Move (%)"), { target: { value: "5" } });

        fireEvent.click(screen.getByRole("button", { name: "From baseline" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: /^prior close$/iu }));

        const save = screen.getByRole("button", { name: "Create alert" });

        await waitFor(() => expect(save).toBeEnabled());

        fireEvent.click(save);

        await waitFor(() => expect(mutations.calls).toHaveLength(1));

        expect(mutations.calls[0]).toMatchObject({
            input: { body: { client_reference_id: "kept", condition: { baseline: "prior_close", direction: "up", pct: 5, symbol: "AAPL" }, type: "price_move" } },
            operation: "createAlert",
        });

        expect(mutations.calls[0].input.body).not.toHaveProperty("condition.level");
    });

    it("hides rejected Filing subjects while wide and restores their retry state", async () => {
        mutations.next.push(() => Promise.reject(new ApiRequestError(400, {
            error: "invalid_parameter",
            errors: [{ code: "invalid_parameter", detail: "No longer eligible", param: "condition.symbols[0]" }],
            message: "Subject refused",
        })));

        render(
            <CreateAlertForm initial={fromAlert(fixtureAlert("filing", {
                condition: { form_types: ["8-K"], symbols: ["AAPL"] },
            }), { duplicate: true })}
            />,
        );

        await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).toBeEnabled());

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByRole("button", { name: "Retry" });

        fireEvent.click(screen.getByRole("radio", { name: "All companies" }));

        expect(screen.queryByText(/No longer eligible/u)).toBeNull();

        expect(screen.getByRole("button", { name: "Check" })).toBeEnabled();

        fireEvent.click(screen.getByRole("radio", { name: "These companies" }));

        expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();

        expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();
    });

    it("opens the existing named picker from Macro and preserves the draft on close", async () => {
        render(<CreateAlertForm initial={prefilledForm("macro", undefined, { series: "cpi_all_nsa" })} />);

        expect(screen.queryByLabelText("Companies and instruments")).toBeNull();

        fireEvent.change(screen.getByLabelText("Client reference id"), { target: { value: "kept" } });

        fireEvent.click(screen.getByRole("button", { name: "Alert type" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Filing" }));

        expect(screen.getByRole("radio", { name: "All companies" })).toBeChecked();

        expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();

        expect(screen.getByRole("button", { name: "Create alert" })).toBeDisabled();

        await waitFor(() => expect(screen.getByRole("button", { name: "Alert type" })).toHaveFocus());

        fireEvent.click(screen.getByRole("radio", { name: "These companies" }));

        const search = await screen.findByRole("dialog", { name: "Search companies and instruments" });

        await waitFor(() => expect(within(search).getByRole("combobox")).toHaveFocus());

        fireEvent.keyDown(within(search).getByRole("combobox"), { key: "Escape" });

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

        expect(screen.getByRole("radio", { name: "These companies" })).toBeChecked();

        expect(screen.getByLabelText("Client reference id")).toHaveValue("kept");

        expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();

        const input = screen.getByLabelText("Companies and instruments");

        fireEvent.change(input, { target: { value: "aapl, 320193" } });

        fireEvent.keyDown(input, { key: "Enter" });

        await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).toBeEnabled());

        expect(screen.getByRole("button", { name: "Remove AAPL" })).toBeVisible();

        expect(screen.getByRole("button", { name: "Remove 0000320193" })).toBeVisible();

        fireEvent.click(screen.getByRole("radio", { name: "All companies" }));

        expect(screen.queryByRole("button", { name: "Remove AAPL" })).toBeNull();

        expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();

        fireEvent.click(screen.getByRole("radio", { name: "These companies" }));

        await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).toBeEnabled());

        expect(screen.getByRole("button", { name: "Remove AAPL" })).toBeVisible();

        expect(screen.getByRole("button", { name: "Remove 0000320193" })).toBeVisible();

        expect(mutations.calls).toEqual([]);
    });

    it.each([
        { condition: { form_types: ["8-K"], symbols: ["AAPL"] }, scope: "These companies" },
        { condition: { form_types: ["8-K"] }, scope: "All companies" },
    ])("Check and Create serialize the same $scope intent", async ({ condition, scope }) => {
        render(
            <CreateAlertForm initial={fromAlert(fixtureAlert("filing", {
                condition: { form_types: ["8-K"], symbols: ["AAPL"] },
            }), { duplicate: true })}
            />,
        );

        fireEvent.click(screen.getByRole("radio", { name: scope }));

        const check = screen.getByRole("button", { name: /^Check$/u });

        await waitFor(() => expect(check).toBeEnabled());

        fireEvent.click(check);

        await screen.findByText("The API accepted this alert");

        fireEvent.click(screen.getByRole("button", { name: /^Create alert$/u }));

        await waitFor(() => expect(mutations.calls).toHaveLength(2));

        expect(mutations.calls[0].input).toMatchObject({ body: { type: "filing" }, validateOnly: true });

        expect(mutations.calls[0].input.body).toHaveProperty("condition", condition);

        expect(mutations.calls[1].input.body).toEqual(mutations.calls[0].input.body);

        expect(mutations.calls[1].input.validateOnly).toBeUndefined();
    });

    it("Check and Create stop locally when required fields are missing", async () => {
        render(<CreateAlertForm initial={emptyAlertForm("price")} />);

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Check" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        expect(screen.getAllByText("Required for Price level.")).toHaveLength(
            3,
        );

        expect(
            screen.getByLabelText("Companies and instruments"),
        ).toHaveAttribute("aria-required", "true");

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Create alert" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        expect(mutations.calls).toHaveLength(0);
    });

    it("prefills a Treasury tenor, edits a unit-labelled threshold and round-trips delivery and cooldown", async () => {
        const state = prefilledForm("macro", undefined, {
            series: "treasury_par_y10",
        });

        state.trigger = { cooldown_seconds: "120", mode: "every_time" };

        state.webhookIds = "whk_saved";

        mutations.next.push(() =>
            Promise.resolve({ done: "validated", id: null }),
        );

        render(<CreateAlertForm initial={state} />);

        const macroControls = (sequence: ReadonlyArray<string>) => expectControlOrder(sequence.map((id) => {
            const [, label, kind] = fixtureField("macro", id);

            return kind === "number" ? screen.getByRole("spinbutton", { name: `${label} (percent)` }) : screen.getByRole("button", { name: label });
        }));

        const macroSequence = fieldControlFixtures.scenarioSequences.macro;

        macroControls(macroSequence.noThreshold);

        fireEvent.click(screen.getByRole("button", { name: "Threshold series" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: /treasury_par_y10/u }));

        expect(
            screen.getByRole("button", { name: "Threshold series" }),
        ).toHaveTextContent("(treasury_par_y10)");

        expect(screen.queryByRole("spinbutton", { name: /Threshold value/u })).toBeNull();

        macroControls(macroSequence.thresholdSeriesOnly);

        fireEvent.click(screen.getByRole("button", { name: "Threshold field" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Value (percent)" }));

        macroControls(macroSequence.thresholdFieldSelected);

        fireEvent.change(screen.getByRole("spinbutton", { name: "Threshold value (percent)" }), {
            target: { value: "4" },
        });

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Check" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByText("The API accepted this alert");

        const expected = {
            macro_events: ["macro.released", "macro.revised"],
            macro_families: ["yield_curve"],
            macro_series_ids: ["treasury_par_y10"],
            macro_threshold: {
                field: "value",
                operator: "gt",
                series_id: "treasury_par_y10",
                value: 4,
            },
        } as const;

        expect(mutations.calls[0].input).toMatchObject({
            body: {
                condition: expected,
                trigger: { cooldown_seconds: 120 },
                type: "macro",
                webhook_ids: ["whk_saved"],
            },
            validateOnly: true,
        });

        const saved = fixtureAlert("macro", {
            condition: JSON.parse(JSON.stringify(expected)),
            trigger: { cooldown_seconds: 120, mode: "every_time" },
            version: 3,
            webhook_ids: ["whk_saved"],
        });

        const baseline = fromAlert(saved);

        const revised = { ...baseline, condition: { ...baseline.condition, macro_events: ["macro.released"] } };

        expect(toUpdateBody(revised, { state: baseline, version: saved.version })).toEqual({
            body: { condition: { ...expected, macro_events: ["macro.released"] }, type: "macro", version: 3 },
            errors: {},
        });
    });

    it("Check sends validate_only and says nothing was created", async () => {
        mutations.next.push(() =>
            Promise.resolve({ done: "validated", id: null }),
        );

        render(
            <CreateAlertForm
                initial={fromAlert(ALERT_PRICE, { duplicate: true })}
            />,
        );

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Check" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByText("The API accepted this alert");

        expect(mutations.calls[0]).toMatchObject({
            input: { validateOnly: true },
            operation: "createAlert",
        });

        expect(mutations.calls[0].input.idempotencyKey).toBeUndefined();
    });

    it("a type switch clears field errors from the preceding type", async () => {
        mutations.next.push(() =>
            Promise.reject(
                new ApiRequestError(400, {
                    error: "invalid_parameter",
                    message: "Choose another scope.",
                    param: "condition.scope",
                }),
            ),
        );

        render(
            <CreateAlertForm
                initial={fromAlert(
                    fixtureAlert("news_keyword", {
                        condition: { keywords: ["recall"], scope: "headline" },
                    }),
                )}
            />,
        );

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Check" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByText("Choose another scope.");

        fireEvent.click(screen.getByRole("button", { name: "Alert type" }));

        fireEvent.click(
            await screen.findByRole("menuitemradio", {
                name: "Filing keywords",
            }),
        );

        expect(screen.queryByText("Choose another scope.")).toBeNull();
    });

    it("a retry after a lost answer sends the same Idempotency-Key; the created alert opens its page", async () => {
        mutations.next.push(() =>
            Promise.reject(new TypeError("Failed to fetch")),
        );

        render(
            <CreateAlertForm
                initial={fromAlert(ALERT_FILING, { duplicate: true })}
            />,
        );

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Create alert" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await screen.findByText("The API refused the alert");

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Create alert" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await waitFor(() =>
            expect(navigate).toHaveBeenCalledWith({
                params: { id: "alt_new" },
                to: "/alerts/$id",
            }),
        );

        const keys = mutations.calls.map(call => call.input.idempotencyKey);

        expect(keys).toHaveLength(2);

        expect(keys[0]).toBe(keys[1]);

        expect(mutations.calls[0].input.body).toMatchObject({
            condition: ALERT_FILING.condition,
            type: "filing",
        });
    });

    it.each([400, 404, 503])("a %s subject refusal marks the affected badge and blocks submission until reverified", async (status) => {
        mutations.next.push(() => Promise.reject(new ApiRequestError(status, {
            error: status === 503 ? "unavailable" : status === 404 ? "not_covered" : "invalid_parameter",
            errors: [{ code: status === 503 ? "unavailable" : "invalid_parameter", detail: "AAPL: this instrument is no longer eligible", param: "condition.symbol" }],
            message: "Subject refused",
        })));

        render(<CreateAlertForm initial={fromAlert(ALERT_PRICE, { duplicate: true })} />);

        await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).not.toBeDisabled());

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByRole("button", { name: "Retry" });

        expect(screen.getByRole("button", { name: "Create alert" })).toBeDisabled();

        const remove = screen.getByRole("button", { name: "Remove AAPL" });

        expect(remove.parentElement?.querySelector(".text-destructive")).not.toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Retry" }));

        await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).not.toBeDisabled());

        expect(screen.queryByText(/no longer eligible/u)).toBeNull();
    });

    it("a 400 puts the API's problems under their fields", async () => {
        mutations.next.push(() =>
            Promise.reject(
                new ApiRequestError(400, {
                    error: "invalid_parameter",
                    errors: [
                        {
                            code: "invalid_parameter",
                            detail: "level: must be greater than 0",
                            param: "condition.level",
                        },
                    ],
                    message: "1 problem",
                }),
            ),
        );

        render(
            <CreateAlertForm
                initial={fromAlert(ALERT_PRICE, { duplicate: true })}
            />,
        );

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Create alert" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        const message = await screen.findByText(
            "level: must be greater than 0",
        );

        expect(message.closest("[data-field]")).toHaveAttribute(
            "data-field",
            "alert-field-condition-level",
        );
    });

    it("a full quota (403 plan_required) is its own notice with a way to the numbers", async () => {
        mutations.next.push(() =>
            Promise.reject(
                new ApiRequestError(403, {
                    error: "plan_required",
                    message:
                        "The active-alert quota of your plan (100) is full.",
                }),
            ),
        );

        render(
            <CreateAlertForm
                initial={fromAlert(ALERT_PRICE, { duplicate: true })}
            />,
        );

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Create alert" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        expect(
            await screen.findByText(
                "The plan's alert quota or access refused this alert",
            ),
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", { name: "Show the quota" }),
        ).toBeInTheDocument();
    });
});

describe("EditAlertForm", () => {
    it("sends the version it was loaded at; a 409 conflict says changed elsewhere and offers a reload", async () => {
        mutations.next.push(() =>
            Promise.reject(
                new ApiRequestError(409, {
                    error: "conflict",
                    message: "The alert is at version 2",
                }),
            ),
        );

        const onReload = vi.fn();

        const { rerender } = render(
            <EditAlertForm
                alert={ALERT_PRICE}
                initial={fromAlert(ALERT_PRICE)}
                onDone={vi.fn()}
                onReload={onReload}
            />,
        );

        // A background refetch moves the alert's version: the form still sends the one it was loaded at.
        rerender(
            <EditAlertForm
                alert={{ ...ALERT_PRICE, version: 2 }}
                initial={fromAlert(ALERT_PRICE)}
                onDone={vi.fn()}
                onReload={onReload}
            />,
        );

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Save changes" }),
            ).not.toBeDisabled(),
        );

        fireEvent.change(screen.getByRole("spinbutton", { name: "Price" }), { target: { value: "201" } });

        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(1));

        expect(mutations.calls[0]).toMatchObject({
            input: {
                body: {
                    condition: { ...ALERT_PRICE.condition, level: 201 },
                    type: "price",
                    version: 1,
                },
                id: ALERT_PRICE.id,
            },
            operation: "updateAlert",
        });

        expect(
            await screen.findByText(
                "This alert changed elsewhere since you opened it",
            ),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole("button", { name: "Reload the alert" }),
        );

        expect(onReload).toHaveBeenCalledTimes(1);
    });
});

describe("alert draft generations", () => {
    it("a named-to-wide edit replaces the submitted condition and keeps the loaded source", async () => {
        const source = fixtureAlert("filing", { condition: { ciks: ["0000320193"], form_types: ["8-K"] } });

        render(<EditAlertForm alert={source} initial={fromAlert(source)} onDone={() => undefined} onReload={() => undefined} />);

        expect(screen.getByRole("radio", { name: "These companies" })).toBeChecked();

        expect(screen.getByRole("button", { name: "Remove 0000320193" })).toBeVisible();

        fireEvent.click(screen.getByRole("radio", { name: "All companies" }));

        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        expect(await screen.findByRole("alertdialog", { name: "Remove saved filters?" })).toHaveTextContent("These companies");

        fireEvent.click(screen.getByRole("button", { name: "Remove filters and continue" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(1));

        expect(mutations.calls[0]).toMatchObject({
            input: { body: { type: "filing", version: source.version }, id: source.id },
            operation: "updateAlert",
        });

        expect(mutations.calls[0].input.body).toHaveProperty("condition", { form_types: ["8-K"] });

        expect(source.condition).toEqual({ ciks: ["0000320193"], form_types: ["8-K"] });
    });

    it("does not apply a delayed create subject refusal to a revised draft", async () => {
        let fail: (error: unknown) => void = () => undefined;

        mutations.next.push(() => new Promise((_resolve, reject) => {
            fail = reject;
        }));

        render(<CreateAlertForm initial={fromAlert(ALERT_PRICE, { duplicate: true })} />);

        await waitFor(() => expect(screen.getByRole("button", { name: "Create alert" })).not.toBeDisabled());

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        fireEvent.change(screen.getByLabelText("Client reference id"), { target: { value: "revised-draft" } });

        await act(() => Promise.resolve(fail(new ApiRequestError(400, { error: "invalid_parameter", message: "AAPL: no longer eligible", param: "condition.symbol" }))));

        expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();

        expect(screen.queryByText(/no longer eligible/u)).toBeNull();
    });

    it("does not apply a delayed edit subject refusal to a revised draft", async () => {
        let fail: (error: unknown) => void = () => undefined;

        mutations.next.push(() => new Promise((_resolve, reject) => {
            fail = reject;
        }));

        render(<EditAlertForm alert={ALERT_PRICE} initial={fromAlert(ALERT_PRICE)} onDone={() => undefined} onReload={() => undefined} />);

        await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).not.toBeDisabled());

        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        fireEvent.change(screen.getByLabelText("Client reference id"), { target: { value: "revised-draft" } });

        await act(() => Promise.resolve(fail(new ApiRequestError(400, { error: "invalid_parameter", message: "AAPL: no longer eligible", param: "condition.symbol" }))));

        expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();

        expect(screen.queryByText(/no longer eligible/u)).toBeNull();
    });

    it("discards an old-key draft and ignores a create completing after the key changes", async () => {
        let finish: (value: unknown) => void = () => undefined;

        mutations.next.push(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );

        render(<CreateAlertForm initial={filteredFiling()} />);

        fireEvent.change(screen.getByLabelText("Client reference id"), {
            target: { value: "old-account-draft" },
        });

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Create alert" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        act(() => useApiKeyStore.setState({ apiKeyUpdatedAt: 2 }));

        expect(screen.getByLabelText("Client reference id")).toHaveValue("");

        await act(() => Promise.resolve(finish({ id: "alt_old_account", type: "filing" })));

        expect(navigate).not.toHaveBeenCalled();

        expect(toast.success).not.toHaveBeenCalled();
    });

    it("does not mark a revised draft valid after a delayed Check", async () => {
        let finish: (value: unknown) => void = () => undefined;

        mutations.next.push(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );

        render(<CreateAlertForm initial={filteredFiling()} />);

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Check" }),
            ).not.toBeDisabled(),
        );

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        fireEvent.change(screen.getByLabelText("Client reference id"), {
            target: { value: "revised" },
        });

        await act(() => Promise.resolve(finish({})));

        expect(screen.queryByText("The API accepted this alert")).toBeNull();
    });

    it("edits a nested fundamental rule through labelled controls", async () => {
        const state = fromAlert(
            fixtureAlert("fundamental_metric", {
                condition: {
                    rules: [
                        {
                            metric_id: "is_total_revenue",
                            operator: "gt",
                            period_type: "quarterly",
                            value: "1000",
                        },
                    ],
                    symbol: "AAPL",
                },
            }),
        );

        const changed = vi.fn();

        const { container } = render(view({ onChange: changed, state }));

        const picker = screen.getByRole("button", { name: "Metric" });

        expect(picker).toHaveTextContent("Total Revenue");

        fireEvent.click(picker);

        const search = screen.getByPlaceholderText("Search…");

        const option = { name: "Net Income (Loss) · Income statement" };

        await screen.findByRole("menuitemradio", option);

        fireEvent.change(search, { target: { value: "balance sheet" } });

        expect(screen.queryByRole("menuitemradio", option)).toBeNull();

        fireEvent.change(search, { target: { value: "income statement" } });

        expect(screen.getByRole("menuitemradio", option)).toBeVisible();

        fireEvent.change(search, { target: { value: "is_net_income" } });

        fireEvent.click(screen.getByRole("menuitemradio", option));

        expect(changed).toHaveBeenLastCalledWith(
            expect.objectContaining({
                condition: expect.objectContaining({
                    rules: JSON.stringify([{ metric_id: "is_net_income", operator: "gt", period_type: "quarterly", value: "1000" }]),
                }),
            }),
        );

        expect(
            container.querySelector(
                "[data-field=\"alert-field-condition-rules\"] textarea",
            ),
        ).toBeNull();

        expect(container.querySelector(".font-mono")).toBeNull();
    });
});

describe("coupled Filing and Macro edits", () => {
    function filingControls(container: HTMLElement, sequence: ReadonlyArray<string>) {
        const fields = sequence.map((id) => {
            const [, name, control] = fixtureField("filing", id);

            const actual = within(container).getByRole(control === "checkbox" ? "checkbox" : "button", { name });

            expect(actual.tabIndex).toBe(0);

            return actual;
        });

        expectControlOrder(fields);
    }

    it("matches the independent Filing sequence across create, edit and duplicate and drives the category menu by keyboard", async () => {
        const fixture = fieldControlFixtures.scenarioSequences.filing;

        const source = fixtureAlert("filing", { condition: { form_types: ["10-K"], include_amendments: false, items: ["2.02"] } });

        const create = render(<CreateAlertForm initial={emptyAlertForm("filing")} />);

        const group = screen.getByRole("group", { name: "Filing filters" });

        filingControls(group, fixture.compatible);

        expect(within(group).getByRole("checkbox", { name: "Include amendments" })).toBeChecked();

        const categories = within(group).getByRole("button", { name: "Filing categories" });

        categories.focus();

        fireEvent.keyDown(categories, { key: "ArrowDown" });

        const annual = await screen.findByRole("menuitemcheckbox", { name: "Annual reports (10-K)" });

        const quarterly = screen.getByRole("menuitemcheckbox", { name: "Quarterly reports (10-Q)" });

        const categoryOrder = fixtureField("filing", "form_categories")[3]?.split(";")[0]?.split(" → ");

        expect(screen.getAllByRole("menuitemcheckbox").map(item => item.textContent.trim())).toEqual(categoryOrder);

        await waitFor(() => expect(annual).toHaveFocus());

        fireEvent.keyDown(annual, { key: "Enter" });

        expect(annual).toHaveAttribute("aria-checked", "true");

        fireEvent.keyDown(annual, { key: "ArrowDown" });

        await waitFor(() => expect(quarterly).toHaveFocus());

        fireEvent.keyDown(quarterly, { key: "Enter" });

        expect(quarterly).toHaveAttribute("aria-checked", "true");

        fireEvent.keyDown(quarterly, { key: "Escape" });

        await waitFor(() => expect(categories).toHaveFocus());

        filingControls(group, fixture.incompatibleEmpty);

        expect(within(group).queryByRole("button", { name: "8-K items" })).toBeNull();

        create.unmount();

        const edit = render(<EditAlertForm alert={source} initial={fromAlert(source)} onDone={vi.fn()} onReload={vi.fn()} />);

        const editControls = screen.getByRole("group", { name: "Filing filters" });

        filingControls(editControls, fixture.incompatibleRetained);

        expect(within(editControls).getByRole("checkbox", { name: "Include amendments" })).not.toBeChecked();

        expect(within(editControls).getByRole("button", { name: "Stage" })).toHaveTextContent("Detected (as the SEC publishes it)");

        expect(within(editControls).getByText(/8-K items: 2.02 cannot match/u)).toBeVisible();

        edit.unmount();

        render(<CreateAlertForm duplicate initial={fromAlert(source, { duplicate: true })} />);

        filingControls(screen.getByRole("group", { name: "Filing filters" }), fixture.incompatibleRetained);
    });

    it("uses the same legal 8-K12B candidate for failed Check and Create", async () => {
        mutations.next.push(() => Promise.reject(new ApiRequestError(400, { error: "invalid_parameter", message: "Item lookup unavailable", param: "condition.items.0" })));

        render(<CreateAlertForm initial={emptyAlertForm("filing")} />);

        expect(screen.getByRole("button", { name: "Stage" })).toHaveTextContent("Processed");

        fireEvent.click(screen.getByRole("button", { name: "Filing categories" }));

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Other filings" }));

        fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

        fireEvent.click(screen.getByRole("button", { name: "8-K items" }));

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: /^2\.02 · Results of Operations/u }));

        fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

        fireEvent.click(screen.getByRole("button", { name: "Form types" }));

        expect(await screen.findByRole("menuitemcheckbox", { name: "8-K12B · Securities registration" })).toBeVisible();

        expect(screen.queryByRole("menuitemcheckbox", { name: "8-K · Current report" })).toBeNull();

        expect(screen.queryByRole("menuitemcheckbox", { name: "10-K · Annual report" })).toBeNull();

        const search = screen.getByRole("textbox", { name: "Search Form types" });

        fireEvent.change(search, { target: { value: "10-q" } });

        expect(screen.queryByText(/Add.*10-q/iu)).toBeNull();

        fireEvent.change(search, { target: { value: "registration" } });

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "8-K12B · Securities registration" }));

        fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        expect(await screen.findByText("Item lookup unavailable")).toBeVisible();

        expect(screen.getByRole("button", { name: "Form types" })).toHaveTextContent("8-K12B");

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        const body = { condition: { form_categories: ["other"], form_types: ["8-K12B"], items: ["2.02"], stage: "processed" }, type: "filing" };

        await waitFor(() => expect(mutations.calls).toHaveLength(2));

        expect(mutations.calls[0]).toEqual({ input: { body, validateOnly: true }, operation: "createAlert" });

        expect(mutations.calls[1]).toMatchObject({ input: { body }, operation: "createAlert" });

        expect(mutations.calls[1].input).not.toHaveProperty("validateOnly");
    });

    it("duplicates a stage-less Filing as Detected without materializing Stage in the request", async () => {
        const source = fixtureAlert("filing", { condition: { form_types: ["8-K"], items: ["2.02"] }, trigger: {}, webhook_ids: [] });

        render(<CreateAlertForm duplicate initial={fromAlert(source, { duplicate: true })} />);

        expect(screen.getByRole("button", { name: "Stage" })).toHaveTextContent("Detected");

        fireEvent.click(screen.getByRole("button", { name: "About Stage" }));

        expect(await screen.findByRole("dialog", { name: "About Stage" })).toHaveTextContent("selected item is already known");

        fireEvent.keyDown(screen.getByRole("dialog", { name: "About Stage" }), { key: "Escape" });

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(1));

        expect(mutations.calls[0].input.body).toEqual({ condition: { form_types: ["8-K"], items: ["2.02"] }, type: "filing" });
    });

    it("keeps a legacy Filing conflict and absent Stage visible; settings need no rule rewrite", async () => {
        const source = fixtureAlert("filing", { condition: { form_categories: ["annual_report"], form_types: ["8-K"] }, trigger: { cooldown_seconds: -1 }, version: 9 });

        render(<EditAlertForm alert={source} initial={fromAlert(source)} onDone={vi.fn()} onReload={vi.fn()} />);

        expect(screen.getByRole("button", { name: "Stage" })).toHaveTextContent("Detected");

        expect(screen.getByRole("button", { name: "Filing categories" })).toHaveTextContent("Annual reports (10-K)");

        expect(screen.getByText(/Form types: 8-K cannot match/u)).toBeVisible();

        expect(screen.queryByRole("button", { name: "Check" })).toBeNull();

        fireEvent.change(screen.getByLabelText("Client reference id"), { target: { value: "relabel" } });

        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        await waitFor(() => expect(mutations.calls).toEqual([{ input: { body: { client_reference_id: "relabel", version: 9 }, id: source.id }, operation: "updateAlert" }]));
    });

    it("does not dirty a saved condition when its named instrument resolves in the background", async () => {
        const source = fixtureAlert("price", { condition: { level: 200, operator: "crosses_above", symbol: "AAPL" } });

        render(<EditAlertForm alert={source} initial={fromAlert(source)} onDone={vi.fn()} onReload={vi.fn()} />);

        expect(screen.getByText("AAPL: checking…")).toBeInTheDocument();

        await waitFor(() => expect(screen.queryByText("AAPL: checking…")).toBeNull());

        fireEvent.change(screen.getByLabelText("Client reference id"), { target: { value: "metadata only" } });

        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        await waitFor(() => expect(mutations.calls).toEqual([{ input: { body: { client_reference_id: "metadata only", version: source.version }, id: source.id }, operation: "updateAlert" }]));
    });

    it("shows form catalog loading, failure and a settled empty intersection without clearing the draft", async () => {
        formCatalog.isLoading = true;

        const initial = { ...emptyAlertForm("filing"), condition: { form_categories: ["insider_trade"], form_types: ["4"], stage: "processed" } };

        const { rerender } = render(<CreateAlertForm initial={initial} />);

        fireEvent.click(screen.getByRole("button", { name: "Form types" }));

        expect(await screen.findByText("Loading SEC form catalog…")).toBeVisible();

        formCatalog.isLoading = false;

        scriptCatalog.scripts = [];

        scriptCatalog.versions.clear();

        scriptCatalog.dependencyParents = [];

        scriptCatalog.error = null;

        formCatalog.error = new Error("Unavailable");

        rerender(<CreateAlertForm initial={initial} />);

        expect(await screen.findByText(/Could not load the form catalog/u)).toBeVisible();

        expect(screen.getByRole("menuitemcheckbox", { name: "4" })).toHaveAttribute("aria-checked", "true");

        formCatalog.error = null;

        rerender(<CreateAlertForm initial={initial} />);

        expect(await screen.findByText(/No compatible forms in the catalog/u)).toBeVisible();

        expect(screen.getByRole("menuitemcheckbox", { name: "4" })).toHaveAttribute("aria-checked", "true");
    });

    it("requires fresh threshold input when replacing a series with the same unit", async () => {
        const source = fixtureAlert("macro", { condition: {
            macro_events: ["macro.released"], macro_families: ["yield_curve"], macro_series_ids: ["treasury_par_y10", "treasury_par_y2"],
            macro_threshold: { field: "value", operator: "gt", series_id: "treasury_par_y10", value: 4 },
        } });

        render(<CreateAlertForm duplicate initial={fromAlert(source, { duplicate: true })} />);

        const value = screen.getByLabelText("Threshold value (percent)");

        expect(value).toHaveValue(4);

        fireEvent.click(screen.getByRole("button", { name: "Threshold series" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "2-year Treasury par yield (treasury_par_y2)" }));

        expect(screen.queryByRole("spinbutton", { name: /Threshold value/u })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        expect(screen.getByText(/operator and a finite number/u)).toBeVisible();

        expect(mutations.calls).toHaveLength(0);

        fireEvent.click(screen.getByRole("button", { name: "Threshold field" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Value (percent)" }));

        const nextValue = screen.getByRole("spinbutton", { name: "Threshold value (percent)" });

        expect(nextValue).toHaveValue(null);

        fireEvent.change(nextValue, { target: { value: "5" } });

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(1));

        expect(mutations.calls[0].input).toMatchObject({ body: { condition: { ...source.condition, macro_threshold: { field: "value", operator: "gt", series_id: "treasury_par_y2", value: 5 } } }, validateOnly: true });
    });

    it("also clears the old threshold when moving between two percentage fields on one series", async () => {
        const source = fixtureAlert("macro", { condition: {
            macro_events: ["macro.released"], macro_families: ["inflation"], macro_series_ids: ["cpi_all_sa"],
            macro_threshold: { field: "change_1m_pct", operator: "gte", series_id: "cpi_all_sa", value: 2 },
        } });

        render(<CreateAlertForm duplicate initial={fromAlert(source, { duplicate: true })} />);

        const value = screen.getByLabelText("Threshold value (percent)");

        expect(value).toHaveValue(2);

        fireEvent.click(screen.getByRole("button", { name: "Threshold field" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Yearly change (percent)" }));

        expect(value).toHaveValue(null);

        fireEvent.change(value, { target: { value: "3" } });

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(1));

        expect(mutations.calls[0].input).toHaveProperty("body.condition.macro_threshold", { field: "change_12m_pct", operator: "gte", series_id: "cpi_all_sa", value: 3 });
    });

    it("confirms removal of a saved Dividend rule, replaces the condition at its version, and reopens it", async () => {
        const original = fixtureAlert("dividend", {
            condition: { amount_change: { direction: "raise", min_pct: 5 }, kinds: ["declared"], yield_rule: { comparator: "above", pct: 2 } },
            version: 4,
        });

        const condition = { kinds: ["declared"], yield_rule: { comparator: "above", pct: 2 } } satisfies typeof original.condition;

        const reopened = { ...original, condition, version: 5 };

        const onDone = vi.fn();

        const mounted = render(<EditAlertForm alert={original} initial={fromAlert(original)} onDone={onDone} onReload={vi.fn()} />);

        const save = screen.getByRole("button", { name: "Save changes" });

        fireEvent.click(screen.getByRole("button", { name: "Remove change rule" }));

        fireEvent.click(save);

        const prompt = await screen.findByRole("alertdialog", { name: "Remove saved filters?" });

        expect(prompt).toHaveTextContent("Change rule");

        fireEvent.click(within(prompt).getByRole("button", { name: "Cancel" }));

        expect(mutations.calls).toHaveLength(0);

        mutations.next.push(() => Promise.resolve(reopened));

        fireEvent.click(save);

        fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Remove saved filters?" })).getByRole("button", { name: "Remove filters and continue" }));

        await waitFor(() => expect(onDone).toHaveBeenCalledOnce());

        expect(mutations.calls).toEqual([{ input: { body: { condition, type: "dividend", version: 4 }, id: original.id }, operation: "updateAlert" }]);

        mounted.unmount();

        render(<CreateAlertForm duplicate initial={fromAlert(reopened, { duplicate: true })} />);

        expect(screen.getByRole("button", { name: "Add change rule" })).toBeVisible();

        expect(screen.getByRole("spinbutton", { name: "Yield (%)" })).toHaveValue(2);
    });

    it("blocks an empty Macro intersection, confirms exact removal, preserves conflicts and reopens the saved condition", async () => {
        const condition: Extract<Alert, { type: "macro" }>["condition"] = {
            macro_events: ["macro.released"], macro_series_ids: ["treasury_par_y10"],
            macro_threshold: { field: "value", operator: "gt", series_id: "treasury_par_y10", value: 4 },
        };

        const source = fixtureAlert("macro", { condition, version: 6 });

        const onDone = vi.fn();

        const { unmount } = render(<EditAlertForm alert={source} initial={fromAlert(source)} onDone={onDone} onReload={vi.fn()} />);

        const save = screen.getByRole("button", { name: "Save changes" });

        const reference = screen.getByLabelText("Client reference id");

        fireEvent.click(screen.getByRole("button", { name: "Families" }));

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Inflation" }));

        fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

        expect(screen.getByText(/Outside the selected families: treasury_par_y10/u)).toBeVisible();

        expect(screen.getByText(/Cleared the numeric threshold/u)).toBeVisible();

        fireEvent.click(save);

        expect(mutations.calls).toHaveLength(0);

        fireEvent.click(screen.getByRole("button", { name: "Allow any series in the selected families" }));

        fireEvent.click(save);

        const first = await screen.findByRole("alertdialog", { name: "Remove saved filters?" });

        expect(first).toHaveTextContent("Series and tenors, Numeric threshold");

        fireEvent.click(within(first).getByRole("button", { name: "Cancel" }));

        expect(mutations.calls).toHaveLength(0);

        fireEvent.click(save);

        const beforeChange = await screen.findByRole("alertdialog", { name: "Remove saved filters?" });

        const staleConfirm = within(beforeChange).getByRole("button", { name: "Remove filters and continue" });

        fireEvent.change(reference, { target: { value: "changed after confirmation opened" } });

        fireEvent.click(staleConfirm);

        expect(mutations.calls).toHaveLength(0);

        mutations.next.push(() => Promise.reject(new ApiRequestError(409, { error: "conflict", message: "The alert is at version 7" })));

        fireEvent.click(save);

        fireEvent.click(await screen.findByRole("button", { name: "Remove filters and continue" }));

        expect(await screen.findByText("This alert changed elsewhere since you opened it")).toBeVisible();

        expect(reference).toHaveValue("changed after confirmation opened");

        expect(onDone).not.toHaveBeenCalled();

        expect(source.condition).toEqual(condition);

        const revised: Extract<Alert, { type: "macro" }>["condition"] = { macro_events: ["macro.released"], macro_families: ["inflation"] };

        const body = { client_reference_id: "changed after confirmation opened", condition: revised, type: "macro", version: 6 };

        expect(mutations.calls).toEqual([{ input: { body, id: source.id }, operation: "updateAlert" }]);

        const reopened = fixtureAlert("macro", { condition: revised, version: 7 });

        unmount();

        render(<EditAlertForm alert={reopened} initial={fromAlert(reopened)} onDone={vi.fn()} onReload={vi.fn()} />);

        expect(screen.getByRole("button", { name: "Families" })).toHaveTextContent("Inflation");

        expect(screen.getByRole("button", { name: "Series" })).toHaveTextContent("All series in selected families");

        expect(screen.getByRole("button", { name: "Threshold series" })).toHaveTextContent("No threshold");
    });
});

describe("event condition editor round-trips", () => {
    it("repairs a wide earnings draft against every selected event and sends the same candidate to Check and Create", async () => {
        const initial = fromAlert(fixtureAlert("earnings_call", {
            condition: { events: ["started"], keywords: ["supply chain"], symbols: ["AAPL", "MSFT"] },
        }), { duplicate: true });

        render(<CreateAlertForm initial={initial} />);

        const check = screen.getByRole("button", { name: "Check" });

        await waitFor(() => expect(check).toBeEnabled());

        expect(screen.queryByLabelText("Keywords")).toBeNull();

        fireEvent.click(screen.getByRole("radio", { name: "All companies" }));

        fireEvent.click(screen.getByRole("button", { name: "Keyword hit" }));

        expect(screen.queryByRole("radio", { name: "All companies" })).toBeNull();

        expect(screen.getByRole("radio", { name: "These companies" })).toBeChecked();

        expect(screen.getByLabelText("Keywords")).toHaveAttribute("aria-required", "true");

        expect(screen.getByRole("button", { name: "Remove AAPL" })).toBeVisible();

        expect(screen.getByRole("button", { name: "Remove MSFT" })).toBeVisible();

        fireEvent.click(screen.getByRole("button", { name: "Keyword hit" }));

        expect(screen.queryByLabelText("Keywords")).toBeNull();

        await waitFor(() => expect(check).toBeEnabled());

        fireEvent.click(check);

        await screen.findByText("The API accepted this alert");

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(2));

        const body = { condition: { events: ["started"], symbols: ["AAPL", "MSFT"] }, trigger: { mode: "every_time" }, type: "earnings_call" };

        expect(mutations.calls[0].input).toEqual({ body, validateOnly: true });

        expect(mutations.calls[1].input.body).toEqual(body);

        expect(mutations.calls[1].input.validateOnly).toBeUndefined();
    });

    it("shows stale news sources, repairs the intersection, and removes stale keyword-only settings", async () => {
        render(
            <CreateAlertForm initial={{
                ...emptyAlertForm("news_keyword"),
                condition: { earnings_only: "true", keywords: "cash flow", match: "all", scope: "headline_and_description", sources: ["massive"] },
            }}
            />,
        );

        expect(screen.getByText(/None of these sources can match/u)).toBeVisible();

        fireEvent.click(screen.getByRole("button", { name: "Investor relations" }));

        fireEvent.click(screen.getByRole("button", { name: "massive (unavailable)" }));

        expect(screen.queryByText(/selected sources cannot match/u)).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Remove cash flow" }));

        expect(screen.queryByRole("group", { name: "Match" })).toBeNull();

        expect(screen.queryByRole("button", { name: "Scan" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByText("The API accepted this alert");

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(2));

        const body = { condition: { earnings_only: true, sources: ["ir"] }, type: "news_keyword" };

        expect(mutations.calls[0].input).toEqual({ body, validateOnly: true });

        expect(mutations.calls[1].input.body).toEqual(body);

        expect(mutations.calls[1].input.validateOnly).toBeUndefined();
    });

    it("writes explicit false from the news switch through Check/Create and keeps it off on reopen", async () => {
        const initial = { ...emptyAlertForm("news_keyword"), condition: { earnings_only: "true", keywords: "cash flow", sources: ["ir"] } };

        const form = render(<CreateAlertForm initial={initial} />);

        const earningsSwitch = screen.getByRole("switch", { name: "Earnings news only" });

        expect(earningsSwitch).toBeChecked();

        fireEvent.click(earningsSwitch);

        expect(earningsSwitch).not.toBeChecked();

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByText("The API accepted this alert");

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(2));

        const condition: Extract<Alert, { type: "news_keyword" }>["condition"] = { earnings_only: false, keywords: ["cash flow"], sources: ["ir"] };

        const body = { condition, type: "news_keyword" };

        expect(mutations.calls[0].input).toEqual({ body, validateOnly: true });

        expect(mutations.calls[1].input.body).toEqual(body);

        expect(mutations.calls[1].input.validateOnly).toBeUndefined();

        form.unmount();

        const source = fixtureAlert("news_keyword", { condition });

        render(<EditAlertForm alert={source} initial={fromAlert(source)} onDone={vi.fn()} onReload={vi.fn()} />);

        expect(screen.getByRole("switch", { name: "Earnings news only" })).not.toBeChecked();
    });

    it("preserves commas in saved phrases through Check, Create and versioned condition replacement", async () => {
        const original = fixtureAlert("news_keyword", {
            condition: { earnings_only: false, keywords: ["Costs, margins", "guidance"], sources: ["ir"] },
            version: 7,
        });

        const duplicate = render(<CreateAlertForm duplicate initial={fromAlert(original, { duplicate: true })} />);

        expect(screen.getByRole("button", { name: "Remove Costs, margins" })).toBeVisible();

        expect(screen.queryByRole("button", { name: "Remove Costs" })).toBeNull();

        const keywords = screen.getByRole("textbox", { name: "Keywords" });

        fireEvent.change(keywords, { target: { value: "Cash, debt" } });

        fireEvent.keyDown(keywords, { key: "Enter" });

        expect(screen.getByRole("button", { name: "Remove Cash, debt" })).toBeVisible();

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByText("The API accepted this alert");

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(2));

        const duplicateCondition = { ...original.condition, keywords: ["Costs, margins", "guidance", "Cash, debt"] };

        expect(mutations.calls[0].input).toHaveProperty("body.condition", duplicateCondition);

        expect(mutations.calls[1].input).toHaveProperty("body.condition", duplicateCondition);

        duplicate.unmount();

        const edited = { ...original, condition: { ...original.condition, earnings_only: true }, version: 8 };

        const onDone = vi.fn();

        const edit = render(<EditAlertForm alert={original} initial={fromAlert(original)} onDone={onDone} onReload={vi.fn()} />);

        fireEvent.click(screen.getByRole("switch", { name: "Earnings news only" }));

        mutations.next.push(() => Promise.resolve(edited));

        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        await waitFor(() => expect(onDone).toHaveBeenCalledOnce());

        expect(mutations.calls[2].input.body).toEqual({ condition: edited.condition, type: "news_keyword", version: 7 });

        edit.unmount();

        render(<EditAlertForm alert={edited} initial={fromAlert(edited)} onDone={vi.fn()} onReload={vi.fn()} />);

        expect(screen.getByRole("button", { name: "Remove Costs, margins" })).toBeVisible();

        expect(screen.getByRole("button", { name: "Remove guidance" })).toBeVisible();
    });

    it("retains saved Form 144 relationships and adds a comma-bearing custom choice as one value", async () => {
        const original = fixtureAlert("insider_sale_notice", {
            condition: { min_market_value_usd: 1000, relationships: ["Officer, interim"] },
        });

        render(<CreateAlertForm duplicate initial={fromAlert(original, { duplicate: true })} />);

        const trigger = screen.getByRole("button", { name: "Relationship to the issuer" });

        expect(trigger).toHaveTextContent("Officer, interim");

        fireEvent.click(trigger);

        const search = await screen.findByRole("textbox", { name: "Search Relationship to the issuer" });

        fireEvent.change(search, { target: { value: "x".repeat(201) } });

        expect(screen.queryByRole("menuitem", { name: /^Add/u })).toBeNull();

        fireEvent.change(search, { target: { value: "Director, emeritus" } });

        fireEvent.click(await screen.findByRole("menuitem", { name: "Add “Director, emeritus”" }));

        fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByText("The API accepted this alert");

        expect(mutations.calls).toEqual([{ input: { body: { condition: {
            ...original.condition,
            relationships: ["Officer, interim", "Director, emeritus"],
        }, trigger: original.trigger, type: "insider_sale_notice" }, validateOnly: true }, operation: "createAlert" }]);
    });

    it("leaves a valid singleton minutes ladder untouched on settings edits, then versions the replacement and reopens after a conflict", async () => {
        const original = fixtureAlert("event_countdown", {
            condition: { days_before: 0, event: "earnings_call", minutes_before: 30, offsets_days: [0], symbol: "AAPL", time_of_day_minutes: 540, timezone: "America/New_York" },
            version: 7,
        });

        let stored = structuredClone(original);

        const done = vi.fn();

        const open = () => render(<EditAlertForm alert={stored} initial={fromAlert(stored)} onDone={done} onReload={() => undefined} />);

        const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        const settings = open();

        expect(screen.getByLabelText("Minutes before")).toHaveValue(30);

        expect(screen.queryByRole("group", { name: "Also remind" })).toBeNull();

        expect(screen.queryByRole("button", { name: "Check" })).toBeNull();

        fireEvent.change(screen.getByLabelText("Client reference id"), { target: { value: "countdown" } });

        save();

        await waitFor(() => expect(done).toHaveBeenCalledTimes(1));

        expect(mutations.calls[0].input.body).toEqual({ client_reference_id: "countdown", version: 7 });

        stored = { ...stored, client_reference_id: "countdown", version: 8 };

        settings.unmount();

        mutations.next.push(() => Promise.reject(new ApiRequestError(409, { error: "conflict", message: "The alert is at version 9" })));

        const edit = open();

        fireEvent.click(screen.getByRole("button", { name: "Event" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Dividend payment" }));

        expect(screen.queryByLabelText("Minutes before")).toBeNull();

        await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());

        save();

        await screen.findByRole("button", { name: "Reload the alert" });

        const replacement = { days_before: 0, event: "dividend_payment", offsets_days: [0], symbol: "AAPL", time_of_day_minutes: 540, timezone: "America/New_York" } satisfies typeof original.condition;

        expect(mutations.calls[1].input.body).toEqual({ condition: replacement, type: "event_countdown", version: 8 });

        expect(screen.getByRole("button", { name: "Event" })).toHaveTextContent("Dividend payment");

        expect(stored.condition).toEqual(original.condition);

        expect(done).toHaveBeenCalledTimes(1);

        edit.unmount();

        const reopened = open();

        expect(screen.getByLabelText("Minutes before")).toHaveValue(30);

        fireEvent.click(screen.getByRole("button", { name: "Event" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Dividend payment" }));

        mutations.next.push(() => {
            stored = { ...stored, condition: replacement, version: 9 };

            return Promise.resolve(stored);
        });

        await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());

        save();

        await waitFor(() => expect(done).toHaveBeenCalledTimes(2));

        expect(mutations.calls[2].input.body).toEqual({ condition: replacement, type: "event_countdown", version: 8 });

        reopened.unmount();

        open();

        expect(screen.getByRole("button", { name: "Event" })).toHaveTextContent("Dividend payment");

        expect(screen.getByRole("group", { name: "Also remind" })).toBeVisible();

        expect(screen.queryByLabelText("Minutes before")).toBeNull();
    });

    it("keeps a partial YoY row, removes the used metric from its choices, and reports what is missing", async () => {
        const initial = fromAlert(fixtureAlert("earnings_results", {
            condition: { report_kinds: ["final"], symbol: "AAPL", yoy_rules: [{ comparator: "above", metric: "eps", pct: 10 }] },
        }), { duplicate: true });

        render(<CreateAlertForm initial={initial} />);

        fireEvent.click(screen.getByRole("button", { name: "Add growth rule" }));

        const metric = screen.getAllByRole("button", { name: "Only when" })[1];

        fireEvent.click(metric);

        expect(await screen.findByRole("menuitemradio", { name: "Revenue" })).toBeVisible();

        expect(screen.queryByRole("menuitemradio", { name: "EPS" })).toBeNull();

        fireEvent.click(screen.getByRole("menuitemradio", { name: "Revenue" }));

        expect(screen.getByText(/Rule 2: enter valid/u)).toBeInTheDocument();

        expect(screen.getAllByRole("button", { name: "Only when" })[1]).toHaveTextContent("Revenue");
    });
});

describe("the toast of a saved alert that waits for history", () => {
    const warning = { description: "Not evaluated yet: 20 of 96 bars of history. The alert starts by itself once the bars exist." };

    const notHeld = [
        ["`hold: null`", { hold: null }],
        ["a paused alert with an old hold", { status: "paused" }],
        ["an older API without the field", { hold: undefined }],
    ] as const;

    const save = async (mode: "create" | "edit", answer: unknown) => {
        mutations.next.push(() => Promise.resolve(answer));

        const onDone = vi.fn();

        render(mode === "create"
            ? <CreateAlertForm initial={fromAlert(ALERT_PRICE, { duplicate: true })} />
            : <EditAlertForm alert={ALERT_PRICE} initial={fromAlert(ALERT_PRICE)} onDone={onDone} onReload={vi.fn()} />);

        const name = mode === "create" ? "Create alert" : "Save changes";

        await waitFor(() => expect(screen.getByRole("button", { name })).not.toBeDisabled());

        fireEvent.change(screen.getByRole("spinbutton", { name: "Price" }), { target: { value: "201" } });

        fireEvent.click(screen.getByRole("button", { name }));

        await waitFor(() => (mode === "create" ? expect(navigate).toHaveBeenCalled() : expect(onDone).toHaveBeenCalled()));
    };

    it("create: a warning with the counts instead of the success, then the alert's page", async () => {
        await save("create", ALERT_HELD_ZONE);

        expect(toast.warning).toHaveBeenCalledExactlyOnceWith("Alert alt_held_zone saved", warning);

        expect(toast.success).not.toHaveBeenCalled();

        expect(navigate).toHaveBeenCalledWith({ params: { id: "alt_held_zone" }, to: "/alerts/$id" });
    });

    it("update: the same warning from the update's own answer", async () => {
        await save("edit", { ...ALERT_HELD_ZONE, id: ALERT_PRICE.id });

        expect(toast.warning).toHaveBeenCalledExactlyOnceWith(`Alert ${ALERT_PRICE.id} saved`, warning);

        expect(toast.success).not.toHaveBeenCalled();
    });

    it.each(notHeld.flatMap(([name, patch]) => (["create", "edit"] as const).map(mode => ({ mode, name, patch }))))("$mode: $name keeps the plain success", async ({ mode, patch }) => {
        await save(mode, { ...ALERT_HELD_ZONE, ...patch });

        expect(toast.success).toHaveBeenCalledOnce();

        expect(toast.warning).not.toHaveBeenCalled();
    });
});

describe("automatic zone editor integration", () => {
    const loadZones = () => {
        const raw: ReadonlyArray<unknown> = zoneCatalogFixture.indicators;

        indicatorCatalog.complete = true;

        indicatorCatalog.data = { pages: [{ data: raw.filter((entry): entry is V2IndicatorCatalogEntry => isRecord(entry) && typeof entry.id === "string" && Array.isArray(entry.params)) }] };
    };

    const initialZone = () => {
        const initial = prefilledForm("indicator", "AAPL");

        initial.indicatorMode = "structured";

        initial.condition.interval = "1d";

        initial.condition.condition = JSON.stringify({ comparator: "entering", lhs: { kind: "price", source: "close" }, rhs: { indicator_id: "autoSr", kind: "indicator", params: { toleranceAtr: 1.5, tolerancePercent: 0.75 }, series_key: "support-1-band" } });

        return initial;
    };

    it("selects built-in zones without a chart or script and offers all 48 RHS outputs", async () => {
        loadZones();

        const initial = initialZone();

        initial.condition.condition = JSON.stringify({ comparator: "crossing_up", lhs: { kind: "price", source: "close" }, rhs: { kind: "indicator" } });

        render(<CreateAlertForm initial={initial} />);

        fireEvent.click(screen.getByRole("button", { name: "Indicator" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Support & Resistance Zones (autoSr)" }));

        expect(screen.getByRole("button", { name: "Series" })).toHaveTextContent("Choose a series");

        fireEvent.click(screen.getByRole("button", { name: "Series" }));

        expect(screen.getAllByRole("menuitemradio")).toHaveLength(48);

        fireEvent.click(screen.getByRole("menuitemradio", { name: "support 1 band" }));

        expect(screen.getByRole("button", { name: "is" })).toHaveTextContent("entering");

        expect(screen.queryByLabelText(/Script version/u)).toBeNull();
    });

    it("keeps mode drafts, coerces comparator on output changes, and checks/creates the same canonical payload", async () => {
        loadZones();

        render(<CreateAlertForm initial={initialZone()} />);

        expect(screen.getByText(/Live selector: this alert follows/u)).toBeVisible();

        expect(screen.getByRole("spinbutton", { name: "toleranceAtr" })).toHaveValue(1.5);

        expect(screen.queryByRole("spinbutton", { name: "tolerancePercent" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "mode" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "percent" }));

        expect(screen.getByRole("spinbutton", { name: "tolerancePercent" })).toHaveValue(0.75);

        expect(screen.queryByRole("spinbutton", { name: "toleranceAtr" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "mode" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "atr" }));

        expect(screen.getByRole("spinbutton", { name: "toleranceAtr" })).toHaveValue(1.5);

        fireEvent.click(screen.getByRole("button", { name: "Series" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "resistance 8 upper" }));

        expect(screen.getByRole("button", { name: "is" })).toHaveTextContent("crossing");

        fireEvent.click(screen.getByRole("button", { name: "is" }));

        expect(screen.queryByRole("menuitemradio", { name: "entering" })).toBeNull();

        fireEvent.keyDown(screen.getByRole("menuitemradio", { name: "crossing" }), { key: "Escape" });

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByText("The API accepted this alert");

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(2));

        expect(mutations.calls[0].input.body).toEqual(mutations.calls[1].input.body);

        expect(mutations.calls[0].input.body).toHaveProperty("condition.condition.rhs", { indicator_id: "autoSr", kind: "indicator", params: { mode: "atr", toleranceAtr: 1.5 }, series_key: "resistance-8-upper" });
    });

    it("removes unsupported price sources and evaluation policies without rewriting a saved invalid policy", async () => {
        loadZones();

        const initial = initialZone();

        initial.condition.evaluation = JSON.stringify({ exchange: "NYSE", kind: "pre_close", offset_minutes: 15 });

        render(<CreateAlertForm initial={initial} />);

        fireEvent.click(screen.getByRole("button", { name: "Source" }));

        expect(screen.queryByRole("menuitemradio", { name: "high" })).toBeNull();

        expect(screen.getByRole("menuitemradio", { name: "close" })).toBeVisible();

        expect(screen.getByRole("menuitemradio", { name: "last" })).toBeVisible();

        fireEvent.keyDown(screen.getByRole("menuitemradio", { name: "close" }), { key: "Escape" });

        expect(screen.getByRole("button", { name: "Evaluate" })).toHaveTextContent("pre_close");

        fireEvent.click(screen.getByRole("button", { name: "Evaluate" }));

        expect(screen.queryByRole("menuitemradio", { name: "pre close" })).toBeNull();

        fireEvent.click(screen.getByRole("menuitemradio", { name: "bar close" }));

        expect(screen.queryByRole("spinbutton", { name: "Offset minutes" })).toBeNull();

        await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).toBeEnabled());

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByText("The API accepted this alert");

        expect(mutations.calls[0].input.body).toHaveProperty("condition.evaluation", { kind: "bar_close" });
    });

    const reshapeOutput = (seriesKey: string, patch: object) => {
        const pages = indicatorCatalog.data?.pages ?? [];

        indicatorCatalog.data = { pages: pages.map(page => ({ data: page.data.map(entry => entry.id === "autoSr"
            ? { ...entry, outputs: entry.outputs?.map(output => output.series_key === seriesKey ? { ...output, ...patch } : output) }
            : entry) })) };
    };

    it("offers exactly the evaluation policies the selected output accepts", async () => {
        loadZones();

        reshapeOutput("support-1-band", { evaluation_policies: ["bar_close", "pre_close"] });

        render(<CreateAlertForm initial={initialZone()} />);

        fireEvent.click(screen.getByRole("button", { name: "Evaluate" }));

        expect(await screen.findByRole("menuitemradio", { name: "pre close" })).toBeVisible();
    });

    it("keeps the comparator when the new output lists no comparator", async () => {
        loadZones();

        reshapeOutput("resistance-8-upper", { comparators: [] });

        render(<CreateAlertForm initial={initialZone()} />);

        fireEvent.click(screen.getByRole("button", { name: "Series" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "resistance 8 upper" }));

        expect(screen.getByRole("button", { name: "is" })).toHaveTextContent("entering");
    });

    it("keeps unknown saved output inspectable and blocks Check without a verified capability", async () => {
        loadZones();

        const initial = initialZone();

        initial.condition.condition = initial.condition.condition?.toString().replace("support-1-band", "future-output");

        render(<CreateAlertForm initial={initial} />);

        expect(screen.getByRole("button", { name: "Series" })).toHaveTextContent("future-output (not listed)");

        await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).toBeEnabled());

        fireEvent.click(screen.getByRole("button", { name: "Check" }));

        await screen.findByText(/Choose a catalogued output/u);

        expect(mutations.calls).toHaveLength(0);
    });
});

describe("native market form submissions", () => {
    const choose = async (label: string, option: string, section = "Condition") => {
        const region = screen.getByRole("region", { name: section });

        fireEvent.click(within(region).getByRole("button", { name: label }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: option }));
    };

    const setField = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

    const checkAndCreate = async (body: object) => {
        const check = screen.getByRole("button", { name: "Check" });

        await waitFor(() => expect(check).toBeEnabled());

        fireEvent.click(check);

        await screen.findByText("The API accepted this alert");

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(2));

        expect(mutations.calls[0]).toEqual({ input: { body, validateOnly: true }, operation: "createAlert" });

        expect(mutations.calls[1]).toEqual({ input: { body, idempotencyKey: expect.any(String) }, operation: "createAlert" });
    };

    it.each(indicatorFixtures.cases)("checks and creates $id through the Market preset, then reopens it", async ({ condition, evaluation, preset, settings }) => {
        const initial = prefilledForm("indicator", "AAPL");

        initial.condition.asset_class = "us_stock";

        const mounted = render(<CreateAlertForm initial={initial} />);

        const label = preset === "priceMovement" ? "Price movement" : preset === "volume" ? "Volume" : "New high/low";

        await choose("Alert type", label, "What to watch");

        if (settings.bars !== undefined) {
            fireEvent.click(screen.getByRole("button", { name: settings.direction === "fall" ? "Fall" : "Rise" }));

            setField("Lookback bars", String(settings.bars));

            setField("Magnitude (%)", String(settings.magnitudePct));
        }

        if (settings.value !== undefined) {
            const option = settings.comparator === "crossing" ? "Crosses" : settings.comparator === "crossing_down" ? "Crosses below" : "Crosses above";

            await choose("Volume", option);

            setField("Threshold", String(settings.value));
        }

        if (settings.lookbackWeeks !== undefined) {
            fireEvent.click(screen.getByRole("radio", { name: settings.direction === "low" ? "New low" : "New high" }));

            setField("Look-back", String(settings.lookbackWeeks));
        }
        else await choose("Interval", "1m");

        await checkAndCreate({ condition, type: "indicator" });

        mounted.unmount();

        const request = { condition, type: "indicator" };

        if (!isCreateAlertRequest(request) || request.type !== "indicator") throw new Error("Invalid producer vector");

        const resolved = { evaluation: evaluation === "shared" ? "shared" as const : "script" as const, inputs: {}, script_version_id: "system-version", summary: "Producer cache" };

        const saved = fixtureAlert("indicator", { condition: { ...request.condition, resolved } });

        render(<EditAlertForm alert={saved} initial={fromAlert(saved)} onDone={vi.fn()} onReload={vi.fn()} />);

        expect(screen.getByRole("button", { name: "Alert type" })).toHaveTextContent(label);

        expect(screen.queryByText("Built-in template")).not.toBeInTheDocument();
    });

    it("selects and checks an RSI crossing by keyboard, omitting defaults and validating edited bounds", async () => {
        indicatorCatalog.complete = true;

        indicatorCatalog.data = { pages: [{ data: [
            { eligible: true, group: "momentum", id: "rsi", name: "Relative strength index", params: [
                { default: 14, description: "Lookback bars", minimum: 2, name: "length", type: "integer" },
            ], reason: null, series_keys: ["value"] },
            { eligible: true, group: "momentum", id: "macd", name: "MACD", params: [], reason: null, series_keys: ["line", "signal"] },
        ] }] };

        const initial = prefilledForm("indicator", "AAPL");

        initial.indicatorMode = "structured";

        initial.condition.asset_class = "us_stock";

        initial.condition.interval = "1d";

        initial.condition.condition = JSON.stringify({ comparator: "crossing_up", lhs: { kind: "indicator" }, rhs: { kind: "value", value: 30 } });

        render(<CreateAlertForm initial={initial} />);

        expect(indicatorCatalog.enable).toHaveBeenCalledWith(true);

        fireEvent.click(screen.getByRole("button", { name: "Indicator" }));

        const search = await screen.findByRole("textbox", { name: "Search Indicator" });

        expect(indicatorCatalog.enable).toHaveBeenCalledWith(true);

        fireEvent.change(search, { target: { value: "rsi" } });

        fireEvent.keyDown(search, { key: "Enter" });

        const length = await screen.findByRole("spinbutton", { name: "length" });

        expect(length).toHaveAttribute("placeholder", "Default: 14");

        const check = () => fireEvent.click(screen.getByRole("button", { name: "Check" }));

        check();

        await screen.findByText("The API accepted this alert");

        expect(mutations.calls[0].input.body).toHaveProperty("condition.condition", {
            comparator: "crossing_up", lhs: { indicator_id: "rsi", kind: "indicator", series_key: "value" }, rhs: { kind: "value", value: 30 },
        });

        fireEvent.change(length, { target: { value: "1" } });

        check();

        expect(mutations.calls).toHaveLength(1);

        fireEvent.change(length, { target: { value: "7" } });

        check();

        await waitFor(() => expect(mutations.calls).toHaveLength(2));

        expect(mutations.calls[1].input.body).toHaveProperty("condition.condition.lhs.params", { length: 7 });

        await choose("Indicator", "MACD (macd)");

        expect(screen.queryByRole("spinbutton", { name: "length" })).toBeNull();

        await choose("Series", "signal");

        check();

        await waitFor(() => expect(mutations.calls).toHaveLength(3));

        expect(mutations.calls[2].input.body).toHaveProperty("condition.condition.lhs", { indicator_id: "macd", kind: "indicator", series_key: "signal" });
    });

    it.each([
        [false, "Catalog coverage is incomplete. Only loaded indicators are shown."],
        [true, "No eligible indicators are listed."],
    ])("distinguishes an empty catalog by completeness (%s)", async (complete, message) => {
        indicatorCatalog.complete = complete;

        indicatorCatalog.data = { pages: [{ data: [] }] };

        const initial = prefilledForm("indicator", "AAPL");

        initial.indicatorMode = "structured";

        initial.condition.condition = JSON.stringify({ comparator: "above", lhs: { kind: "indicator" }, rhs: { kind: "value", value: 30 } });

        render(view({ state: initial }));

        fireEvent.click(screen.getByRole("button", { name: "Indicator" }));

        expect(await screen.findByText(message)).toBeVisible();
    });

    it("keeps an unverified saved operand readable during failure and retries or clears it only on action", async () => {
        indicatorCatalog.error = new ApiRequestError(403, { error: "plan_required", message: "Catalog denied" });

        const initial = prefilledForm("indicator", "AAPL");

        initial.indicatorMode = "structured";

        initial.condition.interval = "1d";

        initial.condition.condition = JSON.stringify({ comparator: "above", lhs: { indicator_id: "legacy", kind: "indicator", params: { old: false }, series_key: "old-series" }, rhs: { kind: "value", value: 30 } });

        const onChange = vi.fn();

        render(view({ onChange, state: initial }));

        const trigger = screen.getByRole("button", { name: "Indicator" });

        expect(trigger).toHaveTextContent("legacy (not verified)");

        expect(screen.getByRole("button", { name: "Series" })).toHaveTextContent("old-series (not verified)");

        expect(screen.getByText("old: false (not verified)")).toBeVisible();

        expect(onChange).not.toHaveBeenCalled();

        fireEvent.click(trigger);

        expect(await screen.findByText("Your plan does not include this catalog.")).toBeVisible();

        fireEvent.click(screen.getByRole("menuitem", { name: "Retry catalog" }));

        expect(indicatorCatalog.refetch).toHaveBeenCalledOnce();

        expect(onChange).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("menuitemradio", { name: "Clear indicator" }));

        expect(onChange).toHaveBeenCalledOnce();

        const [updated] = onChange.mock.calls[0];

        expect(JSON.parse(updated.condition.condition).lhs).toEqual({ kind: "indicator" });
    });

    const switchScriptVersion = { ...SCRIPT_V2_OK, alert_ids: ["new-event"], id: "scv_01JD2Q6B0000000000000000V3",
        manifest: { inputs: { count: { kind: "int", min: 0 }, enabled: { kind: "bool" } } }, version: 3,
    };

    const oldScriptVersion = { ...SCRIPT_V2_OK, alert_ids: ["old-event"], manifest: { inputs: {
        count: { kind: "int", min: 0 }, enabled: { kind: "bool" }, legacy: { kind: "float" },
    } } };

    const useScriptFixtures = () => {
        scriptCatalog.scripts = [SCRIPT_FIXTURE];

        scriptCatalog.versions.set(SCRIPT_FIXTURE.id, [oldScriptVersion, switchScriptVersion]);

        scriptCatalog.error = null;
    };

    const scriptWire = {
        alert_ids: ["old-event"], asset_class: "crypto" as const, evaluation: { exchange: "NYSE" as const, kind: "pre_close" as const, offset_minutes: 15 },
        inputs: { count: 0, enabled: false, legacy: 5 }, interval: "1h" as const, script_version_id: oldScriptVersion.id,
        symbol: "bitcoin",
    };

    it("checks and creates the exact pre-close script, cooldown and falsy inputs", async () => {
        useScriptFixtures();

        const trigger = { cooldown_bars: 3, mode: "every_time" as const };

        const saved = fixtureAlert("script", { condition: scriptWire, trigger });

        render(<CreateAlertForm initial={fromAlert(saved, { duplicate: true })} />);

        await checkAndCreate({ condition: scriptWire, trigger, type: "script" });
    });

    it("requires a supported pre-close exchange and valid offset, then drops both when switched to bar close", async () => {
        useScriptFixtures();

        const source = fixtureAlert("script", { condition: scriptWire, trigger: { cooldown_bars: 3, mode: "every_time" } });

        render(<CreateAlertForm initial={fromAlert(source, { duplicate: true })} />);

        const check = screen.getByRole("button", { name: "Check" });

        await waitFor(() => expect(check).toBeEnabled());

        setField("Offset minutes", "721");

        fireEvent.click(check);

        expect(mutations.calls).toHaveLength(0);

        setField("Offset minutes", "720");

        await choose("Exchange", "Any");

        fireEvent.click(check);

        expect(await screen.findByText(/Choose the exchange that anchors/u)).toBeInTheDocument();

        expect(mutations.calls).toHaveLength(0);

        await choose("Exchange", "NYSE");

        await choose("Evaluate", "bar close");

        expect(screen.queryByLabelText("Offset minutes")).not.toBeInTheDocument();

        expect(screen.queryByRole("button", { name: "Exchange" })).not.toBeInTheDocument();

        await checkAndCreate({ condition: { ...scriptWire, evaluation: { kind: "bar_close" } }, trigger: { cooldown_bars: 3, mode: "every_time" }, type: "script" });
    });

    it("loads only the selected node parent and repairs a stale plot without switching the opaque version", async () => {
        const root = { ...oldScriptVersion, manifest: { inputs: { signal: { kind: "external-series" } } } };

        const producer = { ...SCRIPT_V2_OK, id: "scv_01JD2Q6B0000000000000000V4", manifest: { inputs: {}, plots: [{ slotId: "plot-a" }] }, script_id: "scr_producer" };

        scriptCatalog.scripts = [
            { ...SCRIPT_FIXTURE, latest_version: root },
            { ...SCRIPT_FIXTURE, id: producer.script_id, latest_version: null, name: "Producer" },
            { ...SCRIPT_FIXTURE, id: "scr_unrelated", latest_version: null, name: "Unrelated" },
        ];

        scriptCatalog.versions.set(SCRIPT_FIXTURE.id, [root]);

        scriptCatalog.versions.set(producer.script_id, [producer]);

        const condition = {
            asset_class: "us_stock" as const, interval: "1h" as const, nodes: [{ node_key: "source", script_version_id: producer.id }], script_version_id: root.id,
            series_inputs: { signal: { kind: "script_output" as const, node_key: "source", slot_id: "removed" } },
            symbol: "AAPL",
        };

        const source = fixtureAlert("script", { condition, trigger: {} });

        render(<CreateAlertForm initial={fromAlert(source, { duplicate: true })} />);

        expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();

        expect(scriptCatalog.dependencyParents).toEqual([]);

        await choose(`Script for node version ${producer.id}`, "Producer");

        expect(scriptCatalog.dependencyParents.every(parents => parents.length === 1 && parents[0] === producer.script_id)).toBe(true);

        expect(screen.getByRole("button", { name: "Slot id" })).toHaveTextContent("removed");

        expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();

        await choose("Slot id", "plot-a");

        await checkAndCreate({ condition: { ...condition, series_inputs: { signal: { ...condition.series_inputs.signal, slot_id: "plot-a" } } }, type: "script" });
    });

    it("keeps a built-in script series binding while paging and repairs it with an eligible indicator", async () => {
        const root = { ...oldScriptVersion, manifest: { inputs: { signal: { kind: "external-series" } } } };

        scriptCatalog.scripts = [{ ...SCRIPT_FIXTURE, latest_version: root }];

        scriptCatalog.versions.set(SCRIPT_FIXTURE.id, [root]);

        indicatorCatalog.data = { pages: [{ data: [
            { eligible: false, group: "not_supported", id: "legacy", name: "Legacy indicator", params: [], reason: "Requires a chart", series_keys: [] },
        ] }] };

        indicatorCatalog.hasNextPage = true;

        const condition = {
            asset_class: "us_stock" as const, interval: "1h" as const, script_version_id: root.id, series_inputs: { signal: { indicator_id: "legacy", kind: "builtin_indicator" as const, params: { count: 0 }, series_key: "old" } },
            symbol: "AAPL",
        };

        const source = fixtureAlert("script", { condition, trigger: {} });

        const initial = fromAlert(source, { duplicate: true });

        const mounted = render(<CreateAlertForm initial={initial} />);

        const picker = screen.getByRole("button", { name: "Indicator" });

        expect(picker).toHaveTextContent("Legacy indicator (legacy) (unsupported)");

        expect(screen.getByText("count: 0 (not verified)")).toBeVisible();

        fireEvent.click(picker);

        await waitFor(() => expect(indicatorCatalog.fetchNextPage).toHaveBeenCalledOnce());

        expect(screen.queryByText("Search covers loaded indicators only.")).toBeNull();

        expect(screen.queryByRole("menuitem", { name: "Load more indicators" })).toBeNull();

        expect(screen.queryByRole("menuitemradio", { name: /Legacy indicator/u })).toBeNull();

        indicatorCatalog.data.pages.push({ data: [
            { eligible: true, group: "trend", id: "ema", name: "Exponential moving average", params: [], reason: null, series_keys: ["value"] },
        ] });

        indicatorCatalog.hasNextPage = false;

        indicatorCatalog.complete = true;

        mounted.rerender(<CreateAlertForm initial={initial} />);

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Exponential moving average (ema)" }));

        await checkAndCreate({ condition: {
            ...condition, series_inputs: { signal: { indicator_id: "ema", kind: "builtin_indicator", series_key: "value" } },
        }, type: "script" });
    });

    it("keeps settings writable when the stored script version cannot be verified, but never sends a stale condition", async () => {
        useScriptFixtures();

        scriptCatalog.error = new Error("Version lookup unavailable");

        const source = fixtureAlert("script", { client_reference_id: "before", condition: scriptWire, version: 8 });

        render(<EditAlertForm alert={source} initial={fromAlert(source)} onDone={vi.fn()} onReload={vi.fn()} />);

        expect(screen.getByText(/The scripts could not be loaded/u)).toBeInTheDocument();

        setField("Client reference id", "after");

        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        await waitFor(() => expect(mutations.calls).toEqual([{ input: { body: { client_reference_id: "after", version: 8 }, id: source.id }, operation: "updateAlert" }]));

        await choose("Interval", "4h");

        expect(screen.getByText(/Its manifest is unavailable/u)).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();

        expect(mutations.calls).toHaveLength(1);

        scriptCatalog.error = null;
    });

    it("keeps compatible inputs and subjects on version switch and saves only the repaired condition", async () => {
        useScriptFixtures();

        const source = fixtureAlert("script", { condition: scriptWire, trigger: { cooldown_bars: 4, mode: "every_time" }, version: 8 });

        const mounted = render(<EditAlertForm alert={source} initial={fromAlert(source)} onDone={vi.fn()} onReload={vi.fn()} />);

        await choose("Script version", `Version 3 · ${switchScriptVersion.id}`);

        expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();

        expect(screen.getByText(/legacy: 5 is not a scalar input/u)).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "enabled" })).toHaveTextContent("No");

        expect(screen.getByLabelText("count")).toHaveValue(0);

        expect(mutations.calls).toHaveLength(0);

        fireEvent.click(screen.getByRole("button", { name: "Remove legacy" }));

        fireEvent.click(screen.getByRole("checkbox", { name: "old-event (not in this version)" }));

        expect(screen.queryByText(/Remove alert IDs not declared/u)).not.toBeInTheDocument();

        await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());

        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        const { alert_ids: _alertIds, ...settings } = scriptWire;

        const condition = { ...settings, inputs: { count: 0, enabled: false }, script_version_id: switchScriptVersion.id };

        await waitFor(() => expect(mutations.calls).toEqual([{ input: { body: { condition, type: "script", version: 8 }, id: source.id }, operation: "updateAlert" }]));

        mounted.unmount();

        const reopened = { ...source, condition, version: 9 };

        scriptCatalog.scripts = [{ ...SCRIPT_FIXTURE, latest_version: switchScriptVersion }];

        render(<EditAlertForm alert={reopened} initial={fromAlert(reopened)} onDone={vi.fn()} onReload={vi.fn()} />);

        expect(screen.getByRole("button", { name: "Script version" })).toHaveTextContent("Version 3");

        expect(screen.getByRole("button", { name: "enabled" })).toHaveTextContent("No");

        expect(screen.getByLabelText("count")).toHaveValue(0);
    });

    it("checks and creates a 1-minute rolling move and zeros without exposing its retained baseline", async () => {
        const initial = { ...emptyAlertForm("price_move"), condition: { asset_class: "us_stock", baseline: "session_low", direction: "up", pct: "5", symbol: "AAPL" } };

        render(<CreateAlertForm initial={initial} />);

        expect(screen.queryByLabelText("Rolling window in minutes")).toBeNull();

        expect(screen.getByRole("button", { name: "Re-arm" })).toHaveTextContent("Auto");

        fireEvent.click(screen.getByRole("radio", { name: "Custom window" }));

        expect(screen.queryByRole("button", { name: "From baseline" })).toBeNull();

        setField("Rolling window in minutes", "1");

        await choose("Re-arm", "Cross back", "When it fires");

        setField("Re-arm distance (%)", "0");

        setField("Cooldown (seconds)", "0");

        expect(screen.getByTestId("alert-form-summary")).toHaveTextContent("re-arms after crossing back by 0%");

        await checkAndCreate({ condition: { asset_class: "us_stock", baseline: "session_low", direction: "up", pct: 5, symbol: "AAPL", window_minutes: 1 }, trigger: { cooldown_seconds: 0, rearm: "cross_back", rearm_distance_pct: 0 }, type: "price_move" });
    });

    it("rejects a stale lookback when entering Same time of day, then checks and creates absolute bar volume", async () => {
        const initial = { ...emptyAlertForm("volume_spike"), condition: { asset_class: "us_stock", interval: "5m", lookback_bars: "12", mode: "relative", multiple: "2", symbol: "AAPL" } };

        render(<CreateAlertForm initial={initial} />);

        expect(screen.getByRole("radio", { name: "Recent bars" })).toBeChecked();

        expect(screen.queryByRole("button", { name: "Re-arm" })).toBeNull();

        fireEvent.click(screen.getByRole("radio", { name: "Same time of day" }));

        expect(screen.getByLabelText("Sessions compared")).toHaveValue(null);

        fireEvent.click(screen.getByRole("radio", { name: "Absolute volume" }));

        expect(screen.queryByLabelText("Multiple")).toBeNull();

        setField("Threshold", "500000");

        setField("Sessions compared", "21");

        const check = screen.getByRole("button", { name: "Check" });

        await waitFor(() => expect(check).toBeEnabled());

        fireEvent.click(check);

        expect(await screen.findByText("At most 20.")).toBeVisible();

        expect(mutations.calls).toHaveLength(0);

        setField("Sessions compared", "20");

        await checkAndCreate({ condition: { asset_class: "us_stock", baseline_mode: "rvol_slot", interval: "5m", lookback_bars: 20, mode: "absolute", symbol: "AAPL", threshold: 500000 }, type: "volume_spike" });
    });

    it("retargets a bar rule from a resolved stock to a crypto instrument without dropping its compatible interval", async () => {
        const initial = { ...emptyAlertForm("volume_spike"), condition: { asset_class: "us_stock", interval: "1mo", lookback_bars: "5", mode: "relative", multiple: "2", symbol: "AAPL" } };

        render(<CreateAlertForm initial={initial} />);

        await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).toBeEnabled());

        fireEvent.click(screen.getByRole("button", { name: "Remove AAPL" }));

        await choose("Asset class", "Crypto");

        const input = screen.getByLabelText("Companies and instruments");

        fireEvent.change(input, { target: { value: "bitcoin" } });

        fireEvent.keyDown(input, { key: "Enter" });

        expect(await screen.findByRole("button", { name: "Remove BITCOIN" })).toBeVisible();

        expect(screen.getByRole("button", { name: "Interval" })).toHaveTextContent("1mo");

        await checkAndCreate({ condition: { asset_class: "crypto", interval: "1mo", lookback_bars: 5, mode: "relative", multiple: 2, symbol: "bitcoin" }, type: "volume_spike" });
    });

    const publicSession = fieldControlFixtures.dataOnlyExceptions.publicSessionVolume;

    const publicSessionLabel = publicSession.modeOptions[2];

    const sessionControls = () => {
        const condition = within(screen.getByRole("region", { name: "Condition" }));

        const controls = publicSession.fields.map(([, label, kind]) => condition.getByRole(
            kind === "single-toggle-chips" ? "radiogroup" : "textbox", { name: label },
        ));

        expectControlOrder(controls);

        const mode = condition.getByRole("radiogroup", { name: "Spike measured as" });

        const radios = within(mode).getAllByRole("radio");

        expect(radios.map(radio => radio.textContent)).toEqual(publicSession.modeOptions);

        expect(radios.filter(radio => radio.tabIndex === 0)).toHaveLength(1);

        expect(within(mode).getByRole("radio", { name: publicSessionLabel })).toBeChecked();

        const multiplier = condition.getByRole("textbox", { name: "Multiple" });

        expect(multiplier).toHaveAttribute("inputmode", "decimal");

        expect(multiplier).toHaveAccessibleDescription(`× ${publicSession.multiplierHelp}`);

        expect(condition.queryByRole("group", { name: "Multiple presets" })).toBeNull();

        for (const field of ["Interval", "Look-back", "Sessions compared", "Threshold", "Compared against", "Price on that bar"])
            expect(condition.queryByLabelText(field, { exact: true })).toBeNull();

        return multiplier;
    };

    it("checks and creates public Session volume using only its multiplier", async () => {
        const initial = { ...emptyAlertForm("volume_spike"), condition: {
            asset_class: "us_stock", baseline_mode: "median", interval: "5m", lookback_bars: "12", mode: "relative",
            multiple: "2", price_direction: "up", symbol: "AAPL",
        } };

        render(<CreateAlertForm initial={initial} />);

        const barMode = screen.getByRole("radio", { name: "Multiple of average" });

        const sessionMode = screen.getByRole("radio", { name: publicSessionLabel });

        act(() => barMode.focus());

        fireEvent.keyDown(barMode, { key: "ArrowLeft" });

        await waitFor(() => expect(sessionMode).toHaveFocus());

        const multiplier = sessionControls();

        expect(multiplier).toHaveValue("2");

        fireEvent.change(multiplier, { target: { value: "2.5" } });

        await checkAndCreate({ condition: {
            asset_class: "us_stock", mode: "session", multiple: 2.5, symbol: "AAPL",
        }, type: "volume_spike" });
    });

    it("reopens and duplicates a stored public Session rule without changing its condition", async () => {
        const condition = { asset_class: "us_stock", mode: "session", multiple: 2.75, symbol: "AAPL" } as const;

        const saved = fixtureAlert("volume_spike", { condition, trigger: {}, version: 4 });

        const done = vi.fn();

        const mount = () => render(<EditAlertForm alert={saved} initial={fromAlert(saved)} onDone={done} onReload={vi.fn()} />);

        const initial = mount();

        const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        expect(sessionControls()).toHaveValue("2.75");

        save();

        expect(mutations.calls).toEqual([]);

        initial.unmount();

        const reopened = mount();

        expect(sessionControls()).toHaveValue("2.75");

        setField("Client reference id", "keep-session");

        save();

        await waitFor(() => expect(done).toHaveBeenCalledTimes(1));

        expect(mutations.calls).toEqual([{ input: {
            body: { client_reference_id: "keep-session", version: saved.version }, id: saved.id,
        }, operation: "updateAlert" }]);

        reopened.unmount();

        mutations.calls.length = 0;

        render(<CreateAlertForm initial={fromAlert(saved, { duplicate: true })} />);

        expect(sessionControls()).toHaveValue("2.75");

        await checkAndCreate({ condition, type: "volume_spike" });
    });

    it.each([
        { baseline_mode: "median", interval: "5m", lookback_bars: 20, mode: "relative", multiple: 2, price_direction: "up" },
        { baseline_mode: "median", interval: "5m", lookback_bars: 20, mode: "absolute", price_direction: "up", threshold: 1_000_000 },
    ] as const)("reopens the $mode bar controls and replaces the complete condition when switching to public Session", async (barCondition) => {
        const instrument = { asset_class: "us_stock", symbol: "AAPL" } as const;

        const saved = fixtureAlert("volume_spike", { condition: { ...instrument, ...barCondition }, trigger: {}, version: 4 });

        render(<EditAlertForm alert={saved} initial={fromAlert(saved)} onDone={vi.fn()} onReload={vi.fn()} />);

        const field = barCondition.mode === "relative" ? "Multiple" : "Threshold";

        expect(screen.getByRole("group", { name: `${field} presets` })).toBeVisible();

        expect(screen.getByRole("radio", { name: "Typical bar (median)" })).toBeChecked();

        expect(screen.getByRole("radio", { name: "Only up bars" })).toBeChecked();

        expect(screen.getByRole("button", { name: "Interval" })).toHaveTextContent("5m");

        fireEvent.click(screen.getByRole("radio", { name: publicSessionLabel }));

        fireEvent.change(sessionControls(), { target: { value: "3.25" } });

        const save = screen.getByRole("button", { name: "Save changes" });

        await waitFor(() => expect(save).toBeEnabled());

        fireEvent.click(save);

        await waitFor(() => expect(mutations.calls).toEqual([{ input: {
            body: { condition: { ...instrument, mode: "session", multiple: 3.25 }, type: "volume_spike", version: saved.version }, id: saved.id,
        }, operation: "updateAlert" }]));
    });

    it("keeps a stale public Session rule readable for sparse saves and offers only valid crypto repairs", async () => {
        const condition = { asset_class: "crypto", interval: "5m", mode: "session", multiple: 2.75, symbol: "bitcoin" } as const;

        const saved = fixtureAlert("volume_spike", { condition, trigger: {}, version: 4 });

        const done = vi.fn();

        const mount = () => render(<EditAlertForm alert={saved} initial={fromAlert(saved)} onDone={done} onReload={vi.fn()} />);

        const initial = mount();

        expect(screen.getByRole("button", { name: "Spike measured as" })).toHaveTextContent(publicSessionLabel);

        expect(screen.getByLabelText("Multiple")).toHaveValue("2.75");

        expect(screen.queryByRole("button", { name: "Interval" })).toBeNull();

        setField("Client reference id", "stale-session");

        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        await waitFor(() => expect(done).toHaveBeenCalledTimes(1));

        expect(mutations.calls[0]).toEqual({ input: {
            body: { client_reference_id: "stale-session", version: saved.version }, id: saved.id,
        }, operation: "updateAlert" });

        initial.unmount();

        mount();

        fireEvent.click(screen.getByRole("button", { name: "Spike measured as" }));

        const options = await screen.findAllByRole("menuitemradio");

        expect(options.map(option => option.textContent)).toEqual(publicSession.modeOptions.slice(0, 2));

        fireEvent.click(screen.getByRole("menuitemradio", { name: "Multiple of average" }));

        expect(screen.queryByText(publicSession.multiplierHelp)).toBeNull();

        await choose("Interval", "5m");

        setField("Look-back", "20");

        const save = screen.getByRole("button", { name: "Save changes" });

        await waitFor(() => expect(save).toBeEnabled());

        fireEvent.click(save);

        await waitFor(() => expect(mutations.calls[1]).toEqual({ input: {
            body: { condition: {
                asset_class: "crypto", interval: "5m", lookback_bars: 20, mode: "relative", multiple: 2.75, symbol: "bitcoin",
            }, type: "volume_spike", version: saved.version }, id: saved.id,
        }, operation: "updateAlert" }));
    });

    it("requires a public Session draft to be repaired after the instrument changes to crypto", async () => {
        const initial = { ...emptyAlertForm("volume_spike"), condition: {
            asset_class: "us_stock", mode: "session", multiple: "2", symbol: "AAPL",
        } };

        render(<CreateAlertForm initial={initial} />);

        expect(sessionControls()).toHaveValue("2");

        fireEvent.click(screen.getByRole("button", { name: "Remove AAPL" }));

        await choose("Asset class", "Crypto");

        const input = screen.getByLabelText("Companies and instruments");

        fireEvent.change(input, { target: { value: "bitcoin" } });

        fireEvent.keyDown(input, { key: "Enter" });

        expect(await screen.findByRole("button", { name: "Remove BITCOIN" })).toBeVisible();

        expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();

        expect(screen.getByRole("button", { name: "Spike measured as" })).toHaveTextContent(publicSessionLabel);

        await choose("Spike measured as", "Multiple of average");

        expect(screen.queryByRole("radio", { name: publicSessionLabel })).toBeNull();

        await choose("Interval", "5m");

        setField("Look-back", "20");

        await checkAndCreate({ condition: {
            asset_class: "crypto", interval: "5m", lookback_bars: 20, mode: "relative", multiple: 2, symbol: "bitcoin",
        }, type: "volume_spike" });
    });

    it("uses one weekday toggle group and checks and creates a local-midnight weekly reminder", async () => {
        const initial = { ...emptyAlertForm("price_reminder"), condition: { asset_class: "us_stock", frequency: "hourly", symbol: "AAPL" } };

        render(<CreateAlertForm initial={initial} />);

        expect(screen.getByText("Every hour, on the hour (UTC)")).toBeVisible();

        expect(screen.queryByRole("group", { name: "Days" })).toBeNull();

        expect(screen.queryByLabelText("Time of day")).toBeNull();

        fireEvent.click(screen.getByRole("radio", { name: "Weekly" }));

        await choose("Time zone", "UTC");

        await choose("Time zone", "Default (America/New_York)");

        setField("Time of day", "00:00");

        fireEvent.click(within(screen.getByRole("group", { name: "Days" })).getByRole("button", { name: "Sunday" }));

        expect(screen.queryByLabelText("Weekday", { exact: true })).toBeNull();

        expect(screen.getByText("Sunday at 00:00 (America/New_York, local time)")).toBeVisible();

        await checkAndCreate({ condition: { asset_class: "us_stock", days: [0], frequency: "weekly", symbol: "AAPL", time_of_day_minutes: 0 }, type: "price_reminder" });
    });

    it("checks and creates Once as the device-local instant, refusing a past time first", async () => {
        vi.stubEnv("TZ", "America/Los_Angeles");

        try {
            const initial = { ...emptyAlertForm("price_reminder"), condition: { asset_class: "us_stock", days: ["1"], frequency: "weekly", symbol: "AAPL", time_of_day_minutes: "09:30", timezone: "America/New_York" } };

            render(<CreateAlertForm initial={initial} />);

            fireEvent.click(screen.getByRole("radio", { name: "Once" }));

            expect(screen.queryByRole("group", { name: "Days" })).toBeNull();

            expect(screen.queryByRole("button", { name: "Time zone" })).toBeNull();

            setField("When", "2000-01-03T08:30");

            const check = screen.getByRole("button", { name: "Check" });

            await waitFor(() => expect(check).toBeEnabled());

            fireEvent.click(check);

            expect(await screen.findByText("Choose a date and time in the future.")).toBeVisible();

            expect(mutations.calls).toHaveLength(0);

            setField("When", "2037-01-03T08:30");

            await checkAndCreate({ condition: { asset_class: "us_stock", at: "2037-01-03T16:30:00.000Z", frequency: "once", symbol: "AAPL" }, type: "price_reminder" });
        }
        finally {
            vi.unstubAllEnvs();
        }
    });

    it("sends no no-op PATCH; replaces only dirty versioned sections, retains a refused draft and reopens from storage", async () => {
        const source = fixtureAlert("price_move", {
            condition: { asset_class: "us_stock", baseline: "session_low", direction: "up", pct: 5, symbol: "AAPL", window_minutes: 1440 },
            trigger: { cooldown_seconds: 0, delete_on_expiry: false, max_fires: 3, mode: "every_time", pause_until: "2027-01-03T20:00:00Z", rearm: "cross_back", rearm_distance_pct: 0 },
            version: 4,
        });

        const onDone = vi.fn();

        const onReload = vi.fn();

        const mount = (alert: typeof source) => render(<EditAlertForm alert={alert} initial={fromAlert(alert)} onDone={onDone} onReload={onReload} />);

        const initial = mount(source);

        const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        expect(screen.getByRole("radio", { name: "24h" })).toBeChecked();

        save();

        expect(mutations.calls).toHaveLength(0);

        expect(onDone).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("radio", { name: "Session baseline" }));

        await choose("From baseline", "Gap at the open");

        await choose("Mode", "Once", "When it fires");

        expect(screen.queryByLabelText("Rolling window in minutes")).toBeNull();

        expect(screen.queryByRole("button", { name: "Re-arm" })).toBeNull();

        expect(screen.queryByLabelText("Cooldown (seconds)")).toBeNull();

        expect(screen.queryByLabelText("Max fires")).toBeNull();

        const condition = { asset_class: "us_stock", baseline: "gap_open", direction: "up", pct: 5, symbol: "AAPL" } as const;

        const trigger = { delete_on_expiry: false, mode: "once", pause_until: "2027-01-03T20:00:00Z" } as const;

        const expected = { input: { body: { condition, trigger, type: "price_move", version: 4 }, id: source.id }, operation: "updateAlert" };

        mutations.next.push(() => Promise.reject(new ApiRequestError(409, { error: "conflict", message: "The alert is at version 5" })));

        await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());

        save();

        fireEvent.click(await screen.findByRole("button", { name: "Reload the alert" }));

        expect(onReload).toHaveBeenCalledTimes(1);

        expect(mutations.calls).toEqual([expected]);

        expect(screen.getByRole("button", { name: "From baseline" })).toHaveTextContent("Gap at the open");

        expect(onDone).not.toHaveBeenCalled();

        initial.unmount();

        mount({ ...source, condition, trigger, version: 5 });

        expect(screen.getByRole("button", { name: "From baseline" })).toHaveTextContent("Gap at the open");

        expect(screen.queryByRole("button", { name: "Re-arm" })).toBeNull();

        await choose("From baseline", "Prior close");

        fireEvent.click(screen.getByRole("radio", { name: "1h" }));

        await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());

        save();

        await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));

        expect(mutations.calls[1]).toEqual({ input: { body: { condition: { ...condition, baseline: "prior_close", window_minutes: 60 }, type: "price_move", version: 5 }, id: source.id }, operation: "updateAlert" });
    });
});

describe("standalone dashboard indicator alert parity", () => {
    const fixtureIndicators = () => zoneCatalogFixture.indicators as unknown as Array<V2IndicatorCatalogEntry>;

    const chooseOption = async (label: string, option: string, section = "Condition") => {
        const region = screen.getByRole("region", { name: section });

        fireEvent.click(within(region).getByRole("button", { name: label }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: option }));
    };

    it("excludes drawing indicators (rectangle, trendLine) from the generic indicator picker", async () => {
        indicatorCatalog.data = { pages: [{ data: fixtureIndicators() }] };

        indicatorCatalog.complete = true;

        indicatorCatalog.hasNextPage = false;

        const initial = prefilledForm("indicator", "AAPL");

        initial.indicatorMode = "structured";

        initial.condition.interval = "1d";

        initial.condition.condition = JSON.stringify({
            comparator: "crossing_up",
            lhs: { kind: "price", source: "close" },
            rhs: { indicator_id: "sma", kind: "indicator", series_key: "sma" },
        });

        render(<CreateAlertForm initial={initial} />);

        fireEvent.click(screen.getByRole("button", { name: "Indicator" }));

        expect(await screen.findByRole("menuitemradio", { name: /Simple moving average \(sma\)/u })).toBeVisible();

        expect(screen.queryByRole("menuitemradio", { name: /rectangle/iu })).toBeNull();

        expect(screen.queryByRole("menuitemradio", { name: /trendLine/iu })).toBeNull();
    });

    it("auto-loads remaining catalog pages on open so search finds indicators from page 2 without manual paging", async () => {
        const all = fixtureIndicators();

        const page1 = all.filter(entry => entry.id === "sma" || entry.id === "rsi");

        const page2 = all.filter(entry => entry.id === "vwap" || entry.id === "pivotsHighLow");

        indicatorCatalog.data = { pages: [{ data: page1 }] };

        indicatorCatalog.complete = false;

        indicatorCatalog.hasNextPage = true;

        const initial = prefilledForm("indicator", "AAPL");

        initial.indicatorMode = "structured";

        initial.condition.interval = "1h";

        initial.condition.condition = JSON.stringify({
            comparator: "crossing_up",
            lhs: { kind: "price", source: "close" },
            rhs: { indicator_id: "sma", kind: "indicator", series_key: "sma" },
        });

        const mounted = render(<CreateAlertForm initial={initial} />);

        fireEvent.click(screen.getByRole("button", { name: "Indicator" }));

        await waitFor(() => expect(indicatorCatalog.fetchNextPage).toHaveBeenCalledOnce());

        indicatorCatalog.data = { pages: [{ data: page1 }, { data: page2 }] };

        indicatorCatalog.hasNextPage = false;

        indicatorCatalog.complete = true;

        mounted.rerender(<CreateAlertForm initial={initial} />);

        const search = await screen.findByRole("textbox", { name: /Search/iu });

        fireEvent.change(search, { target: { value: "vwap" } });

        expect(await screen.findByRole("menuitemradio", { name: /vwap/iu })).toBeVisible();

        fireEvent.change(search, { target: { value: "pivotsHighLow" } });

        expect(await screen.findByRole("menuitemradio", { name: /pivotsHighLow/iu })).toBeVisible();
    });

    it("hides incompatible RHS kinds and shows inline errors for out-of-bounds constants, identical sides, and cross-scale alerts", async () => {
        indicatorCatalog.data = { pages: [{ data: fixtureIndicators() }] };

        indicatorCatalog.complete = true;

        indicatorCatalog.hasNextPage = false;

        const crossScale = prefilledForm("indicator", "AAPL");

        crossScale.indicatorMode = "structured";

        crossScale.condition.interval = "1d";

        crossScale.condition.condition = JSON.stringify({
            comparator: "crossing_up",
            lhs: { indicator_id: "rsi", kind: "indicator", series_key: "rsi" },
            rhs: { kind: "price", source: "close" },
        });

        const first = render(<CreateAlertForm initial={crossScale} />);

        expect(screen.getByRole("alert")).toHaveTextContent(/Cannot compare/u);

        const rhsFieldset = screen.getByRole("group", { name: "compared to" });

        fireEvent.click(within(rhsFieldset).getByRole("button", { name: "Kind" }));

        expect(await screen.findByRole("menuitemradio", { name: "value" })).toBeVisible();

        expect(screen.getByRole("menuitemradio", { name: "indicator" })).toBeVisible();

        expect(screen.queryByRole("menuitemradio", { name: "price" })).toBeNull();

        expect(screen.queryByRole("menuitemradio", { name: "volume" })).toBeNull();

        first.unmount();

        const outOfBounds = prefilledForm("indicator", "AAPL");

        outOfBounds.indicatorMode = "structured";

        outOfBounds.condition.interval = "1d";

        outOfBounds.condition.condition = JSON.stringify({
            comparator: "crossing_up",
            lhs: { indicator_id: "rsi", kind: "indicator", series_key: "rsi" },
            rhs: { kind: "value", value: 100 },
        });

        const second = render(<CreateAlertForm initial={outOfBounds} />);

        expect(screen.getByRole("alert")).toHaveTextContent(/cannot be crossed above/u);

        second.unmount();

        const identical = prefilledForm("indicator", "AAPL");

        identical.indicatorMode = "structured";

        identical.condition.interval = "1d";

        identical.condition.condition = JSON.stringify({
            comparator: "crossing_up",
            lhs: { kind: "price", source: "close" },
            rhs: { kind: "price", source: "last" },
        });

        render(<CreateAlertForm initial={identical} />);

        expect(screen.getByRole("alert")).toHaveTextContent(/identical/u);
    });

    it("gates rollingOffset on rollingLowest/rollingHighest and keeps the two rolling extremes mutually exclusive", () => {
        indicatorCatalog.data = { pages: [{ data: fixtureIndicators() }] };

        indicatorCatalog.complete = true;

        indicatorCatalog.hasNextPage = false;

        const initial = prefilledForm("indicator", "AAPL");

        initial.indicatorMode = "structured";

        initial.condition.interval = "1d";

        initial.condition.condition = JSON.stringify({
            comparator: "crossing_up",
            lhs: { kind: "price", source: "close" },
            rhs: { indicator_id: "sma", kind: "indicator", params: { length: 20 }, series_key: "sma" },
        });

        render(<CreateAlertForm initial={initial} />);

        expect(screen.queryByLabelText("rollingOffset")).toBeNull();

        fireEvent.change(screen.getByLabelText("rollingLowest"), { target: { value: "10" } });

        expect(screen.getByLabelText("rollingOffset")).toBeVisible();

        fireEvent.change(screen.getByLabelText("rollingHighest"), { target: { value: "20" } });

        expect(screen.getByLabelText("rollingLowest")).toHaveValue(null);

        expect(screen.getByLabelText("rollingHighest")).toHaveValue(20);
    });

    it("refuses fast >= slow on ema-cross / macd-signal-cross templates and locks range-high-low to 1d", async () => {
        const baseTemplate = TEMPLATES_FIXTURE.data[0];

        const templateList: typeof TEMPLATES_FIXTURE.data = [
            {
                ...baseTemplate,
                description: "Alert when a fast moving average crosses a slow one.",
                fidelity: "exact",
                inputs: [
                    { default: 50, kind: "int", max: 500, min: 2, name: "fast", title: "Fast" },
                    { default: 200, kind: "int", max: 500, min: 2, name: "slow", title: "Slow" },
                ],
                key: "ema-cross",
                title: "Moving Average Cross",
            },
            {
                ...baseTemplate,
                description: "Alert when MACD crosses its signal line.",
                fidelity: "exact",
                inputs: [
                    { default: 12, kind: "int", max: 200, min: 2, name: "fast", title: "Fast" },
                    { default: 26, kind: "int", max: 200, min: 2, name: "slow", title: "Slow" },
                    { default: 9, kind: "int", max: 200, min: 2, name: "signal", title: "Signal" },
                ],
                key: "macd-signal-cross",
                title: "MACD Signal Cross",
            },
            {
                ...baseTemplate,
                description: "Alert on a new multi-week high or low.",
                fidelity: "lossy",
                inputs: [
                    { default: 52, kind: "int", max: 260, min: 1, name: "lookback_weeks", title: "Lookback weeks" },
                ],
                key: "range-high-low",
                title: "New High / Low",
            },
        ];

        alertTemplates.data = { ...TEMPLATES_FIXTURE, data: templateList };

        const emaState = prefilledForm("indicator", "AAPL");

        emaState.indicatorMode = "template";

        emaState.condition.interval = "1d";

        emaState.template = { inputs: { fast: "200", slow: "50" }, key: "ema-cross" };

        const emaResult = toCreateBody(emaState, templateList);

        expect(emaResult.body).toBeNull();

        expect(emaResult.errors["condition.template.inputs.fast"]).toBe("The fast moving average must be shorter than the slow one.");

        const macdState = prefilledForm("indicator", "AAPL");

        macdState.indicatorMode = "template";

        macdState.condition.interval = "1d";

        macdState.template = { inputs: { fast: "26", slow: "12" }, key: "macd-signal-cross" };

        const macdResult = toCreateBody(macdState, templateList);

        expect(macdResult.body).toBeNull();

        expect(macdResult.errors["condition.template.inputs.fast"]).toBe("The MACD fast length must be shorter than the slow one.");

        const rangeBad = prefilledForm("indicator", "AAPL");

        rangeBad.indicatorMode = "template";

        rangeBad.condition.interval = "1h";

        rangeBad.template = { inputs: { lookback_weeks: "52" }, key: "range-high-low" };

        const rangeResult = toCreateBody(rangeBad, templateList);

        expect(rangeResult.body).toBeNull();

        expect(rangeResult.errors["condition.interval"]).toBe("range-high-low requires the 1d interval because lookback_weeks counts daily trading bars.");

        const initial = prefilledForm("indicator", "AAPL");

        initial.condition.interval = "1h";

        render(<CreateAlertForm initial={initial} />);

        await chooseOption("Template", "New High / Low (range-high-low)");

        expect(screen.getByRole("button", { name: "Interval" })).toHaveTextContent("1d");

        fireEvent.click(screen.getByRole("button", { name: "Interval" }));

        expect(screen.queryByRole("menuitemradio", { name: "1h" })).toBeNull();
    });

    it("seeds Price (close) crossing_up SMA(200) when switching to Structured condition from an empty state", async () => {
        indicatorCatalog.data = { pages: [{ data: fixtureIndicators() }] };

        indicatorCatalog.complete = true;

        indicatorCatalog.hasNextPage = false;

        const initial = prefilledForm("indicator", "AAPL");

        initial.condition.interval = "1d";

        render(<CreateAlertForm initial={initial} />);

        await chooseOption("Start from a signal", "Structured condition");

        expect(screen.getByRole("button", { name: "Indicator" })).toHaveTextContent("Simple moving average (sma)");

        expect(screen.getByLabelText("length")).toHaveValue(200);
    });
});
