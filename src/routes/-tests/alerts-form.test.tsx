import {
    act,
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// @vitest-environment jsdom
import type * as MutationsModule from "@/lib/api/mutations";

import {
    CreateAlertForm,
    EditAlertForm,
} from "@/components/alerts/alert-editor";
import { AlertFormView, rangeText } from "@/components/alerts/alert-form-view";
import {
    emptyAlertForm,
    fromAlert,
    prefilledForm,
    toUpdateBody,
} from "@/lib/alerts/alert-form";
import {
    ALERT_FILING,
    ALERT_PRICE,
    fixtureAlert,
    TEMPLATES_FIXTURE,
} from "@/lib/alerts/alerts-fixtures";
import { CONDITION_FIELDS } from "@/lib/alerts/condition-fields";
import { ApiRequestError } from "@/lib/api/errors";
import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";
import { FILING_ITEM_CATALOG_FIXTURE, INSIDER_TRANSACTION_CODE_CATALOG_FIXTURE } from "@/lib/reference/reference-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

vi.mock("@/lib/alerts/subject-lookup", () => ({
    createAlertSubjectLookup: () => ({
        resolve: (input: { kind: "cik" | "symbol"; value: string }) => Promise.resolve({
            input,
            status: "found",
            subjects: [
                {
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
                },
            ],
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

vi.mock("@/lib/api/queries", () => ({
    ALERT_QUERY_KEYS: {
        alert: ["a"],
        event: ["e"],
        events: ["es"],
        list: ["l"],
        templates: ["t"],
    },
    ALERT_USER_QUERY_KEYS: { defaults: ["d"], users: ["u"] }, // A4's pickers: no webhook / script on the mocked account.
    useAlertsQuota: () => ({ data: null }),
    useAlertTemplates: () => ({
        data: TEMPLATES_FIXTURE,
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
    useHaltReasonCatalogInfinite: () => ({
        data: null,
        error: null,
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetching: false,
        isFetchNextPageError: false,
    }),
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
    useScriptsInfinite: () => ({ data: null, error: null, isLoading: false }),
    useScriptVersions: () => ({ data: null, error: null, isLoading: false }),
    useWebhooksInfinite: () => ({ data: null, error: null, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false, isLoading: false }),
    WEBHOOK_QUERY_KEYS: { deliveries: ["dd"], list: ["dl"], webhook: ["d1"] },
}));

const navigate = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

beforeEach(() => {
    useApiKeyStore.setState({ apiKeyUpdatedAt: 0 });

    vi.mocked(toast.success).mockClear();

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

describe("AlertFormView (one form from the field map)", () => {
    it.each(
        Object.keys(ALERT_TYPE_FIELDS) as Array<keyof typeof ALERT_TYPE_FIELDS>,
    )("%s marks required schema fields and their actual controls", (type) => {
        const { container } = render(view({ state: emptyAlertForm(type) }));

        const required = CONDITION_FIELDS[type].filter(
            field => field.required,
        );

        expect(
            container.querySelectorAll("[aria-label=\"Required\"]"),
        ).toHaveLength(required.length);

        const structuredFields = required.filter(field => field.kind === "json");

        expect(container.querySelectorAll("[aria-required=\"true\"]").length).toBeGreaterThanOrEqual(required.length - structuredFields.length);

        for (const field of structuredFields) expect(screen.getByRole("group", { description: "Required", name: field.label })).toBeInTheDocument();
    });

    it.each([
        { field: "items", label: "8-K items", option: "2.02 · Results of Operations and Financial Condition", type: "filing", value: "2.02" },
        { field: "codes", label: "Form 4 transaction codes", option: "P · Open market or private purchase", type: "insider_trade", value: "P" },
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
                name: "Filing keyword",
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
            "Operator",
            "Level",
            "Mode",
            "Cooldown (seconds)",
            "Re-arm",
            "Re-arm distance (%)",
            "Max fires",
            "Webhooks",
            "End user id",
            "Client reference id",
        ]) {
            expect(screen.getAllByText(label).length, label).toBeGreaterThan(0);
        }

        expect(screen.queryByText("Form types")).toBeNull();

        expect(screen.queryByText("Cooldown (bars)")).toBeNull();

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

        fireEvent.click(
            screen.getByRole("radio", { name: "Structured condition" }),
        );

        expect(onChange).toHaveBeenCalledWith(
            expect.objectContaining({ indicatorMode: "structured" }),
        );
    });

    it("offers macro as a new rule type only after the API advertises it", async () => {
        const screenView = render(view({ macroAccess: "not-advertised" }));

        fireEvent.click(screen.getByRole("button", { name: "Alert type" }));

        await screen.findByRole("menuitemradio", { name: "SEC filing" });

        expect(
            screen.queryByRole("menuitemradio", { name: "US macro" }),
        ).toBeNull();

        screenView.unmount();

        render(view({ macroAccess: "available" }));

        fireEvent.click(screen.getByRole("button", { name: "Alert type" }));

        expect(
            await screen.findByRole("menuitemradio", { name: "US macro" }),
        ).toBeInTheDocument();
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

    it("rarely used fields wait in \"More conditions\"; an error there opens it", () => {
        const { rerender } = render(view({ state: emptyAlertForm("filing") }));

        const more = screen.getByRole("button", { name: /^More conditions/ });

        expect(more).toHaveAttribute("aria-expanded", "false");

        // Mounted while closed: the label, the error and the 400 mapping keep working.
        expect(screen.getByText("Include amendments")).toBeInTheDocument();

        rerender(
            view({
                errors: {
                    "condition.stage": "stage: one of detected, processed",
                },
                state: emptyAlertForm("filing"),
            }),
        );

        expect(
            screen.getByRole("button", { name: /^More conditions/ }),
        ).toHaveAttribute("aria-expanded", "true");

        expect(
            screen
                .getByText("stage: one of detected, processed")
                .closest("[data-field]"),
        ).toHaveAttribute("data-field", "alert-field-condition-stage");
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

        const about = screen.getByRole("button", { name: "About Operator" });

        expect(about).toHaveAttribute("aria-expanded", "false");

        fireEvent.click(about);

        expect(about).toHaveAttribute("aria-expanded", "true");

        const explanation = await screen.findByRole("dialog", { name: "About Operator" });
        expect(explanation).toBeVisible();
        expect(screen.getByRole("button", { name: "About Level" })).toBeVisible();
        const levelHelpId = screen.getByLabelText("Level").getAttribute("aria-describedby");
        const levelHelp = levelHelpId && document.getElementById(levelHelpId);
        expect(levelHelp).toBeVisible();
        expect(levelHelp).toHaveTextContent(/price|level/i);
        expect(levelHelp).not.toHaveTextContent("**");
    });

    it("renders longer field help as separate paragraphs", async () => {
        render(view({ state: emptyAlertForm("filing") }));

        fireEvent.click(screen.getByRole("button", { name: "About Form types" }));

        const explanation = await screen.findByRole("dialog", { name: "About Form types" });
        expect(within(explanation).getAllByRole("paragraph")).toHaveLength(2);
        expect(Array.from(explanation.querySelectorAll("strong"), term => term.textContent)).toEqual([
            "SEC form types",
            "Spaces within a form name",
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
    it("hides rejected Filing subjects while wide and restores their retry state", async () => {
        mutations.next.push(() => Promise.reject(new ApiRequestError(400, {
            error: "invalid_parameter",
            errors: [{ code: "invalid_parameter", detail: "No longer eligible", param: "condition.symbols[0]" }],
            message: "Subject refused",
        })));

        render(<CreateAlertForm initial={fromAlert(fixtureAlert("filing", {
            condition: { form_types: ["8-K"], symbols: ["AAPL"] },
        }), { duplicate: true })} />);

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
        fireEvent.click(await screen.findByRole("menuitemradio", { name: "SEC filing" }));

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
        render(<CreateAlertForm initial={fromAlert(fixtureAlert("filing", {
            condition: { form_types: ["8-K"], symbols: ["AAPL"] },
        }), { duplicate: true })} />);

        fireEvent.click(screen.getByRole("radio", { name: scope }));

        const check = screen.getByRole("button", { name: "Check", exact: true });

        await waitFor(() => expect(check).toBeEnabled());
        fireEvent.click(check);
        await screen.findByText("The API accepted this alert");
        fireEvent.click(screen.getByRole("button", { name: "Create alert", exact: true }));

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

        fireEvent.click(
            screen.getByRole("button", { name: "Add numeric threshold" }),
        );

        expect(
            screen.getByRole("button", { name: "Threshold series" }),
        ).toHaveTextContent("(treasury_par_y10)");

        fireEvent.change(screen.getByLabelText("Threshold value (percent)"), {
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

        expect(toUpdateBody(fromAlert(saved), saved.version)).toMatchObject({
            body: {
                condition: expected,
                trigger: { cooldown_seconds: 120 },
                version: 3,
                webhook_ids: ["whk_saved"],
            },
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
                name: "Filing keyword",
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

        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        await waitFor(() => expect(mutations.calls).toHaveLength(1));

        expect(mutations.calls[0]).toMatchObject({
            input: {
                body: {
                    condition: ALERT_PRICE.condition,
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

        fireEvent.click(screen.getByRole("button", { name: "Metric id" }));

        fireEvent.click(
            await screen.findByRole("menuitemradio", {
                name: "Income statement · Net income · is_net_income",
            }),
        );

        expect(changed).toHaveBeenLastCalledWith(
            expect.objectContaining({
                condition: expect.objectContaining({
                    rules: expect.stringContaining("is_net_income"),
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
