// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ScreenBasis, ScreenDraft, ScreenField } from "@/lib/screen/screen-state";

import { ScreenView } from "@/components/screen/screen-view";
import { ApiRequestError } from "@/lib/api/errors";
import { toCsv } from "@/lib/export";

type Props = Parameters<typeof ScreenView>[0];
type Fixture = Awaited<ReturnType<Props["adapter"]["request"]>>;

const gross: ScreenField = {
    default_basis: "ttm",
    key: "ratio_gross_margin_pct",
    kind: "ratio",
    label: "Gross Margin %",
    operators: ["gte", "is_null", "between"],
    projectable: true,
    sortable: true,
    supported_bases: ["ttm", "annual", "quarterly"],
    unit: "pct",
    value_type: "number",
};

const growth: ScreenField = {
    ...gross,
    key: "growth_total_revenue:qoq",
    kind: "growth",
    label: "Total Revenue Growth % (QoQ)",
    supported_bases: ["ttm", "quarterly"],
};

const sector: ScreenField = {
    ...gross,
    default_basis: null,
    key: "sector",
    kind: "identity",
    label: "Sector",
    operators: ["eq", "in"],
    projectable: false,
    sortable: false,
    unit: null,
    value_type: "text",
};

const draft: ScreenDraft = {
    basis: "ttm",
    columns: [
        { field: gross.key, id: "col-gross" },
        { field: growth.key, id: "col-growth" },
    ],
    filters: [{ field: gross.key, operator: "gte", values: ["0"] }],
    includeDelisted: false,
    maxPeriodAgeMonths: 18,
    sort: { direction: "asc", field: "cik" },
};

function company(ticker: string, cik: string, value?: number, basis: ScreenBasis = "ttm"): Fixture["data"][number] {
    return {
        basis,
        company: { cik, ticker },
        currency: "USD",
        period_end: "2026-09-30",
        values: value === undefined ? {} : { [gross.key]: value },
    };
}

function setup(
    initial: Partial<Pick<Props, "accountRevision" | "initialCompanies" | "initialDraft" | "initialTab" | "onOpenExports" | "pageSize">> & {
        fields?: Array<ScreenField>;
        staleTime?: number;
    } = {},
) {
    const { fields, staleTime, ...props } = initial;

    const catalog = vi.fn<Props["adapter"]["catalog"]>().mockImplementation(({ cursor }) => Promise.resolve(
        fields
            ? { data: fields, has_more: false, next_cursor: null }
            : cursor === undefined
                ? { data: [gross], has_more: true, next_cursor: "fixture-fields-next" }
                : { data: [growth, sector], has_more: false, next_cursor: null },
    ));

    const request = vi.fn<Props["adapter"]["request"]>();

    const client = new QueryClient(staleTime === undefined ? undefined : { defaultOptions: { queries: { staleTime } } });

    const rendered = render(
        <QueryClientProvider client={client}>
            <ScreenView
                adapter={{ catalog, request }}
                companyLink={row => <a href={`/fixture-companies/${row.cik}`}>{row.ticker ?? row.cik}</a>}
                initialDraft={draft}
                pageSize={2}
                {...props}
            />
        </QueryClientProvider>,
    );

    const rerenderView = (nextProps: Partial<Pick<Props, "accountRevision" | "pageSize">>) => rendered.rerender(
        <QueryClientProvider client={client}>
            <ScreenView
                adapter={{ catalog, request }}
                companyLink={row => <a href={`/fixture-companies/${row.cik}`}>{row.ticker ?? row.cik}</a>}
                initialDraft={draft}
                pageSize={2}
                {...props}
                {...nextProps}
            />
        </QueryClientProvider>,
    );

    return { catalog, client, request, rerenderView };
}

async function choose(name: string, option: string) {
    fireEvent.click(screen.getByRole("button", { name }));

    fireEvent.click(await screen.findByRole("menuitemradio", { name: option }));
}

async function runScreen() {
    fireEvent.click(await screen.findByRole("button", { name: "Run screen" }));
}

const noNetwork = vi.fn(() => {
    throw new Error("A fixture view may not use network transport");
});

beforeEach(() => {
    noNetwork.mockClear();

    vi.stubGlobal("fetch", noNetwork);
});

afterEach(() => {
    cleanup();

    expect(noNetwork).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
});

describe("Screen and Matrix synthetic fixture view", () => {
    it("loads all fixture catalog pages, preserves missing values and zero, and sends an exact second cursor", async () => {
        const { catalog, request } = setup();

        request.mockResolvedValueOnce({
            data: [company("FIXZERO", "1", 0), company("FIXMISSING", "2")],
            next_cursor: "fixture-screen-next",
        }).mockResolvedValueOnce({ data: [company("FIXPAGE2", "3", 11)], next_cursor: null });

        expect(screen.getByText("Filter prepared company metrics or compare named companies.")).toBeInTheDocument();

        await screen.findByRole("button", { name: "Run screen" });

        expect(catalog.mock.calls).toEqual([[{ limit: 200 }], [{ cursor: "fixture-fields-next", limit: 200 }]]);

        expect(request).not.toHaveBeenCalled();

        await runScreen();

        const zero = within((await screen.findByRole("link", { name: "FIXZERO" })).closest("tr")!);

        const absent = within(screen.getByRole("link", { name: "FIXMISSING" }).closest("tr")!);

        expect(zero.getByText("0")).toBeInTheDocument();

        expect(zero.getByText("USD")).toBeInTheDocument();

        expect(zero.getByText("Sep 30, 2026")).toBeInTheDocument();

        expect(absent.queryByText("0")).not.toBeInTheDocument();

        expect(absent.getAllByText("—")).toHaveLength(2);

        expect(screen.getByRole("columnheader", { name: "Gross Margin % (pct)" })).toBeInTheDocument();

        expect(screen.getByRole("link", { name: "FIXZERO" })).toHaveAttribute("href", "/fixture-companies/1");

        fireEvent.click(screen.getByRole("button", { name: "Next" }));

        expect(await screen.findByRole("link", { name: "FIXPAGE2" })).toBeInTheDocument();

        const [first, second] = request.mock.calls.map(([input]) => input);

        expect(first.operation).toBe("screenCompanies");

        expect(first).toMatchObject({
            body: { columns: [gross.key, growth.key], filters: [{ field: gross.key, op: "gte", value: 0 }] },
            query: { limit: 2 },
        });

        expect(second).toEqual({ ...first, query: { cursor: "fixture-screen-next", limit: 2 } });

        expect(screen.getByText("Page 2")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("tab", { name: "Catalog" }));

        expect(screen.getByRole("columnheader", { name: "Operators" })).toBeInTheDocument();

        expect(screen.getByText(growth.key)).toBeInTheDocument();

        expect(request).toHaveBeenCalledTimes(2);
    });

    it("keeps applied results on basis, field and operator edits until Run and renders the corresponding controls", async () => {
        const { request } = setup();

        request.mockResolvedValue({ data: [company("FIX1", "1", 0)], next_cursor: "fixture-next" });

        await runScreen();

        fireEvent.click(await screen.findByRole("button", { name: "Next" }));

        expect(screen.getByText("Page 2")).toBeInTheDocument();

        expect(request).toHaveBeenCalledTimes(2);

        await choose("Default financial period", "Annual");

        // Draft edit keeps last applied results & Page 2, retains incompatible columns instead of pruning, and sends zero extra requests.
        expect(screen.getByText("Page 2")).toBeInTheDocument();

        expect(screen.getByText("Unapplied changes")).toBeInTheDocument();

        expect(screen.getByText("Incompatible selection for this basis or date")).toBeInTheDocument();

        expect(request).toHaveBeenCalledTimes(2);

        // Running while the incompatible QoQ column is still kept blocks locally without sending a request.
        await runScreen();

        expect(screen.getByRole("alert")).toHaveTextContent(/unavailable for basis annual/i);

        expect(request).toHaveBeenCalledTimes(2);

        // Remove the incompatible column chip, then Run succeeds on Annual.
        fireEvent.click(screen.getByRole("button", { name: "Remove Total Revenue Growth % (QoQ) (Default · Annual)" }));

        await runScreen();

        expect(await screen.findByText("Page 1")).toBeInTheDocument();

        expect(screen.queryByText("Unapplied changes")).not.toBeInTheDocument();

        expect(screen.queryByRole("columnheader", { name: "Total Revenue Growth % (QoQ) (pct)" })).not.toBeInTheDocument();

        expect(request.mock.calls.at(-1)?.[0]).toMatchObject({ body: { basis: "annual", columns: [gross.key] }, operation: "screenCompanies", query: { limit: 2 } });

        await choose("Filter 1 field", "Sector");

        expect(screen.getByText("Page 1")).toBeInTheDocument();

        expect(screen.getByText("Unapplied changes")).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("Filter 1 value"), { target: { value: "Technology" } });

        await runScreen();

        expect(await screen.findByText("Page 1")).toBeInTheDocument();

        expect(request.mock.calls.at(-1)?.[0]).toMatchObject({ body: { filters: [{ field: "sector", op: "eq", value: "Technology" }] } });

        await choose("Filter 1 operator", "In list");

        expect(screen.getByText("Unapplied changes")).toBeInTheDocument();

        const values = screen.getByLabelText("Filter 1 values");

        fireEvent.change(values, { target: { value: "Technology" } });

        fireEvent.keyDown(values, { key: "Enter" });

        fireEvent.change(values, { target: { value: "Communication" } });

        await runScreen();

        expect(await screen.findByText("Page 1")).toBeInTheDocument();

        expect(request.mock.calls.at(-1)?.[0]).toMatchObject({
            body: { filters: [{ field: "sector", op: "in", value: ["Technology", "Communication"] }] },
            query: { limit: 2 },
        });
    });

    it("shows Name next to Field when the Catalog opens directly", async () => {
        const { catalog, request } = setup({ initialTab: "catalog" });

        await screen.findByRole("columnheader", { name: "Name" });

        expect(screen.getAllByRole("columnheader").map(column => column.textContent)).toEqual([
            "Field", "Name", "Kind", "Value type", "Unit", "Supported periods", "Operators", "Time measured", "Coverage",
        ]);

        const row = within(screen.getByRole("row", { name: /^ratio_gross_margin_pct / }));

        expect(row.getByRole("cell", { name: "Gross Margin %" })).toBeInTheDocument();

        expect(row.getByRole("cell", { name: gross.key })).toBeInTheDocument();

        expect(catalog).toHaveBeenCalledTimes(2);

        expect(request).not.toHaveBeenCalled();
    });

    it("shows selected field names in each picker and still searches by exact metric ID", async () => {
        const { catalog, request } = setup({ initialDraft: { ...draft, columns: [{ field: gross.key, id: "col-gross" }] } });

        const addColumn = await screen.findByRole("button", { name: "Add column" });

        expect(screen.getByRole("list", { name: "Selected columns" })).toHaveTextContent("Gross Margin %");

        expect(screen.getByRole("button", { name: "Filter 1 field" })).toHaveAccessibleDescription("Gross Margin %");

        fireEvent.click(addColumn);

        fireEvent.change(await screen.findByRole("textbox", { name: "Search Add column" }), { target: { value: growth.key } });

        fireEvent.click(screen.getByRole("menuitemradio", { name: "Total Revenue Growth % (QoQ)" }));

        expect(screen.getByRole("list", { name: "Selected columns" })).toHaveTextContent("Total Revenue Growth % (QoQ)");

        fireEvent.click(screen.getByRole("tab", { name: "Matrix" }));

        expect(screen.getByRole("list", { name: "Selected metrics" })).toHaveTextContent("Gross Margin %");

        const addMetric = screen.getByRole("button", { name: "Add metric" });

        fireEvent.click(addMetric);

        expect(await screen.findByRole("menuitemradio", { name: "Gross Margin %" })).toBeInTheDocument();

        expect(catalog).toHaveBeenCalledTimes(2);

        expect(request).not.toHaveBeenCalled();
    });

    it.each([
        ["screen", "Selected columns", "No metric columns selected. Only company details will be shown."],
        ["matrix", "Selected metrics", "Choose 1 to 30 metrics to compare."],
    ] as const)("keeps an unavailable %s metric named and removable", async (initialTab, listName, emptyMessage) => {
        const { request } = setup({ initialDraft: { ...draft, basis: "annual", columns: [{ field: growth.key, id: "col-growth" }] }, initialTab });

        const list = await screen.findByRole("list", { name: listName });

        expect(list).toHaveTextContent("Total Revenue Growth % (QoQ)");

        expect(list).toHaveTextContent("Unavailable");

        fireEvent.click(screen.getByRole("button", { name: "Remove Total Revenue Growth % (QoQ) (Default · Annual)" }));

        expect(screen.getByText(emptyMessage)).toBeInTheDocument();

        expect(request).not.toHaveBeenCalled();
    });

    it("keeps a named filter visible but invalid until an incompatible basis selection is repaired", async () => {
        const { request } = setup({
            initialDraft: { ...draft, columns: [{ field: gross.key, id: "col-gross" }], filters: [{ field: growth.key, operator: "gte", values: ["0"] }] },
        });

        await screen.findByRole("button", { name: "Run screen" });

        await choose("Default financial period", "Annual");

        expect(screen.getByRole("button", { name: "Filter 1 period" })).toHaveAccessibleDescription("Default · Annual (unavailable)");

        await runScreen();

        expect(screen.getByRole("alert")).toHaveTextContent("Filter 1 is unavailable for basis annual.");

        expect(request).not.toHaveBeenCalled();

        await choose("Filter 1 field", "Sector");

        expect(screen.getByRole("button", { name: "Filter 1 field" })).toHaveAccessibleDescription("Sector");

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("fills the editable minimum from a year shortcut and restarts at page one on an expired cursor", async () => {
        const years: ScreenField = { ...gross, key: "dividend_no_cut_years_confirmed", kind: "dividend", supported_bases: ["ttm"], unit: "years" };

        const { catalog, request } = setup({ initialDraft: { ...draft, columns: [], filters: [{ field: years.key, operator: "gte", values: [""] }] } });

        catalog.mockReset().mockResolvedValue({ data: [years], has_more: false, next_cursor: null });

        request.mockResolvedValueOnce({ data: [company("FIXOLD", "1")], next_cursor: "fixture-next" })
            .mockRejectedValueOnce(new ApiRequestError(400, { error: "cursor_mismatch", message: "Rows changed" }))
            .mockResolvedValueOnce({ data: [company("FIXFRESH", "2")], next_cursor: null });

        fireEvent.click(await screen.findByRole("button", { name: "At least 10 years" }));

        expect(screen.getByLabelText("Filter 1 value")).toHaveValue("10");

        fireEvent.change(screen.getByLabelText("Filter 1 value"), { target: { value: "7" } });

        fireEvent.click(screen.getByRole("button", { name: "At least 5 years" }));

        expect(screen.getByLabelText("Filter 1 value")).toHaveValue("5");

        await runScreen();

        fireEvent.click(await screen.findByRole("button", { name: "Next" }));

        expect(await screen.findByRole("link", { name: "FIXFRESH" })).toBeInTheDocument();

        expect(screen.queryByText("Page 2")).not.toBeInTheDocument();

        expect(screen.getByText(/restarted at page 1/)).toBeInTheDocument();

        expect(request.mock.calls.map(([input]) => input.query)).toEqual([{ limit: 2 }, { cursor: "fixture-next", limit: 2 }, { limit: 2 }]);

        expect(request.mock.calls[0]?.[0]).toMatchObject({ body: { filters: [{ field: years.key, op: "gte", value: 5 }] } });
    });

    it("keeps a late fixture response from advancing the current request", async () => {
        const { request } = setup({
            initialDraft: { ...draft, columns: [{ field: gross.key, id: "col-gross" }] },
        });

        let finishOld: (page: Fixture) => void = () => {
            throw new Error("Old fixture did not start");
        };

        const oldResponse = new Promise<Fixture>((resolve) => {
            finishOld = resolve;
        });

        request.mockReturnValueOnce(oldResponse)
            .mockResolvedValueOnce({ data: [company("FIXCURRENT", "2", 4, "annual")], next_cursor: "fixture-annual-next" })
            .mockResolvedValueOnce({ data: [company("FIXANNUAL2", "3", 5, "annual")], next_cursor: null });

        await runScreen();

        await waitFor(() => expect(request).toHaveBeenCalledOnce());

        await choose("Default financial period", "Annual");

        await runScreen();

        expect(await screen.findByRole("link", { name: "FIXCURRENT" })).toBeInTheDocument();

        await act(async () => {
            finishOld({ data: [company("FIXOLD", "1")], next_cursor: "fixture-old-next" });

            await oldResponse;
        });

        expect(screen.queryByRole("link", { name: "FIXOLD" })).not.toBeInTheDocument();

        expect(screen.getByText("Page 1")).toBeInTheDocument();

        expect(request).toHaveBeenCalledTimes(2);

        fireEvent.click(screen.getByRole("button", { name: "Next" }));

        expect(await screen.findByRole("link", { name: "FIXANNUAL2" })).toBeInTheDocument();

        expect(request.mock.calls.at(-1)?.[0]).toMatchObject({ body: { basis: "annual" }, query: { cursor: "fixture-annual-next", limit: 2 } });
    });

    it("uses the named-company Matrix query and renders the existing tier error", async () => {
        const { request } = setup();

        request.mockResolvedValueOnce({ data: [company("FIXA", "1", 8)], next_cursor: null })
            .mockRejectedValueOnce(new ApiRequestError(403, { error: "plan_required", message: "Synthetic tier refusal" }));

        fireEvent.click(screen.getByRole("tab", { name: "Matrix" }));

        const companies = await screen.findByLabelText("Companies");

        fireEvent.change(companies, { target: { value: "FIXA,FIXB" } });

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        expect(await screen.findByRole("link", { name: "FIXA" })).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "Gross Margin % (pct)" })).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "Total Revenue Growth % (QoQ) (pct)" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        expect(await screen.findByText("This account cannot access Screen and Matrix")).toBeInTheDocument();

        const expected = {
            operation: "listMetricsMatrix",
            query: { basis: "ttm", company: "FIXA,FIXB", limit: 2, metrics: `${gross.key},${growth.key}` },
        };

        expect(request.mock.calls).toEqual([[expected], [expected]]);
    });

    it("drops Matrix results on a date change, which has no unapplied state, without a request", async () => {
        const { request } = setup();

        request.mockResolvedValueOnce({ data: [company("FIXA", "1", 8)], next_cursor: null });

        fireEvent.click(screen.getByRole("tab", { name: "Matrix" }));

        fireEvent.change(await screen.findByLabelText("Companies"), { target: { value: "FIXA" } });

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        expect(await screen.findByRole("link", { name: "FIXA" })).toBeInTheDocument();

        const date = screen.getByLabelText("As-of date");

        fireEvent.change(date, { target: { value: "2026-06-30" } });

        fireEvent.blur(date);

        await waitFor(() => expect(screen.queryByRole("link", { name: "FIXA" })).not.toBeInTheDocument());

        expect(request).toHaveBeenCalledTimes(1);
    });

    describe("typed fields, groups, flags and presets", () => {
        const typed = (key: string, kind: ScreenField["kind"], value_type: ScreenField["value_type"], operators: ScreenField["operators"], extra: Partial<ScreenField> = {}): ScreenField => ({
            ...gross, default_basis: null, key, kind, label: key, operators, projectable: true, sortable: false, supported_bases: ["ttm", "annual", "quarterly"], unit: null, value_type, ...extra,
        });

        const country = typed("country_code", "identity", "text", ["eq", "ne", "in", "not_in", "is_null", "not_null"], { label: "Country" });

        const spac = typed("is_spac", "identity", "boolean", ["eq"], { label: "SPAC" });

        const listed = typed("list_date", "identity", "date", ["gte", "lte", "between", "is_null", "not_null"], { label: "List Date" });

        const sic = typed("sic", "identity", "text", ["eq", "in", "between"], { label: "Standard Industrial Classification (SIC) code" });

        const eps = typed("is_diluted_eps", "flow", "number", ["gte", "lte"], { default_basis: "ttm", label: "Diluted EPS", sortable: true, unit: "usdPerShare" });

        const pe = typed("closing_price_to_earnings_ratio", "valuation", "number", ["gte", "lte"], {
            default_basis: "ttm", label: "Price To Earnings (Latest Close)", sortable: true, supported_bases: ["ttm"], time_basis: "latest_close", unit: "multiple",
        });

        const pb = { ...pe, key: "closing_price_to_book_ratio", label: "Price To Book (Latest Close)" };

        const rev = typed("is_total_revenue", "flow", "number", ["gte", "lte"], {
            default_basis: "ttm", label: "Total Revenue", sortable: true, time_basis: "financial_period", unit: "usd",
        });

        const fields = [eps, rev, country, spac, listed, sic, pe, pb];

        it("groups the field picker by kind and shows the key beside the label", async () => {
            setup({ fields, initialDraft: { ...draft, columns: [], filters: [{ field: eps.key, operator: "gte", values: ["1"] }] } });

            fireEvent.click(await screen.findByRole("button", { name: "Filter 1 field" }));

            const menu = await screen.findByRole("menu");

            expect(within(menu).getAllByText(/^(Statement|Valuation|Identity)$/).map(node => node.textContent)).toEqual(["Statement", "Valuation", "Identity"]);

            const item = within(menu).getByRole("menuitemradio", { name: "Price To Earnings (Latest Close)" });

            expect(within(item).getByText("closing_price_to_earnings_ratio")).toBeInTheDocument();
        });

        it("sends boolean, date, SIC range and comma-bearing list values as typed JSON", async () => {
            const { request } = setup({ fields, initialDraft: { ...draft, columns: [], filters: [{ field: eps.key, operator: "gte", values: ["1"] }] } });

            request.mockResolvedValue({ data: [], next_cursor: null });

            await screen.findByRole("button", { name: "Run screen" });

            await choose("Filter 1 field", "SPAC");

            await choose("Filter 1 value", "No");

            await runScreen();

            await waitFor(() => expect(request).toHaveBeenCalledTimes(1));

            expect(request.mock.calls[0]?.[0]).toMatchObject({ body: { filters: [{ field: "is_spac", op: "eq", value: false }] } });

            await choose("Filter 1 field", "List Date");

            await choose("Filter 1 operator", "Between");

            const from = screen.getByLabelText("Filter 1 from");

            fireEvent.change(from, { target: { value: "2020-01-01" } });

            fireEvent.blur(from);

            const to = screen.getByLabelText("Filter 1 to");

            fireEvent.change(to, { target: { value: "2021-12-31" } });

            fireEvent.blur(to);

            await runScreen();

            await waitFor(() => expect(request).toHaveBeenCalledTimes(2));

            expect(request.mock.calls[1]?.[0]).toMatchObject({ body: { filters: [{ field: "list_date", op: "between", value: ["2020-01-01", "2021-12-31"] }] } });

            await choose("Filter 1 field", "Standard Industrial Classification (SIC) code");

            await choose("Filter 1 operator", "Between");

            fireEvent.change(screen.getByLabelText("Filter 1 minimum"), { target: { value: "3570" } });

            fireEvent.change(screen.getByLabelText("Filter 1 maximum"), { target: { value: "3579" } });

            await runScreen();

            await waitFor(() => expect(request).toHaveBeenCalledTimes(3));

            expect(request.mock.calls[2]?.[0]).toMatchObject({ body: { filters: [{ field: "sic", op: "between", value: [3570, 3579] }] } });

            await choose("Filter 1 operator", "In list");

            const values = screen.getByLabelText("Filter 1 values");

            fireEvent.change(values, { target: { value: "Oil, Gas" } });

            fireEvent.keyDown(values, { key: "Enter" });

            await runScreen();

            await waitFor(() => expect(request).toHaveBeenCalledTimes(4));

            expect(request.mock.calls[3]?.[0]).toMatchObject({ body: { filters: [{ field: "sic", op: "in", value: ["Oil, Gas"] }] } });
        });

        it("renders typed identity cells and the flag badges, in Screen and in Matrix", async () => {
            const { request } = setup({
                fields,
                initialCompanies: "VISA",
                initialDraft: {
                    ...draft,
                    columns: [
                        { field: eps.key, id: "col-eps" },
                        { field: pe.key, id: "col-pe" },
                        { field: country.key, id: "col-country" },
                        { field: spac.key, id: "col-spac" },
                        { field: listed.key, id: "col-listed" },
                    ],
                    filters: [{ field: eps.key, operator: "gte", values: ["1"] }],
                },
            });

            const row = {
                ...company("VISA", "1"),
                country_code: "US",
                is_spac: false,
                list_date: "2008-03-19",
                value_flags: { [eps.key]: ["class_a"], [pe.key]: ["provisional_close"] },
                values: { [eps.key]: 8.2, [pe.key]: 28.4 },
            };

            request.mockResolvedValue({ data: [row], next_cursor: null });

            await runScreen();

            const cells = within((await screen.findByRole("link", { name: "VISA" })).closest("tr")!);

            expect(cells.getByText("8.2")).toBeInTheDocument();

            expect(cells.getByText("US")).toBeInTheDocument();

            expect(cells.getByText("No")).toBeInTheDocument();

            expect(cells.getByText("Mar 19, 2008")).toBeInTheDocument();

            expect(cells.getByTitle("Class A as reported; this filer states EPS only per share class")).toHaveTextContent("Class A");

            expect(cells.getByTitle("latest close, final after 6 sessions")).toHaveTextContent("Provisional");

            expect(screen.getByRole("columnheader", { name: "Diluted EPS (usdPerShare)" })).toBeInTheDocument();

            fireEvent.click(screen.getByRole("tab", { name: "Matrix" }));

            fireEvent.click(await screen.findByRole("button", { name: "Run matrix" }));

            const matrixRow = within((await screen.findAllByRole("link", { name: "VISA" })).at(-1)!.closest("tr")!);

            expect(matrixRow.getByTitle("Class A as reported; this filer states EPS only per share class")).toBeInTheDocument();
        });

        it("shows a bare number (RSI, beta) with two decimals and no unit in the header", async () => {
            const rsi = { ...pe, key: "market_rsi_14d", kind: "market" as const, label: "RSI (14 Days)", unit: "number" };

            const { request } = setup({
                fields: [...fields, rsi],
                initialDraft: {
                    ...draft,
                    columns: [{ field: rsi.key, id: "col-rsi" }, { field: pe.key, id: "col-pe" }],
                    filters: [{ field: rsi.key, operator: "lte", values: ["30"] }],
                },
            });

            request.mockResolvedValue({
                data: [{ ...company("VISA", "1"), values: { [pe.key]: 28.4, [rsi.key]: 27.4567 } }],
                next_cursor: null,
            });

            await runScreen();

            const cells = within((await screen.findByRole("link", { name: "VISA" })).closest("tr")!);

            expect(cells.getByText("27.46")).toBeInTheDocument();

            expect(cells.getByText("28.4")).toBeInTheDocument();

            const headers = screen.getAllByRole("columnheader").map(node => node.textContent);

            expect(headers.some(text => text.startsWith("RSI (14 Days) ("))).toBe(true);

            expect(headers.join("|")).not.toMatch(/\(number|· number/);

            expect(headers.some(text => text.includes("(multiple · "))).toBe(true);
        });

        it("renders current and historical Screen and Matrix quality markers, combined flags, unknown values, keyboard labels, numeric export, unentitled 403 and post-listing links", async () => {
            const { request } = setup({
                fields,
                initialCompanies: "VISA,NEWCO",
                initialDraft: {
                    ...draft,
                    asOf: "2026-06-30",
                    columns: [
                        { field: eps.key, id: "col-eps" },
                        { field: rev.key, id: "col-rev" },
                    ],
                    filters: [{ field: eps.key, operator: "gte", values: ["1"] }],
                },
            });

            const rows = [
                {
                    ...company("VISA", "1"),
                    identity_as_of: "filing" as const,
                    value_flags: {
                        [eps.key]: ["class_a", "quality_estimated"],
                        [rev.key]: ["provisional_close", "quality_calculated"],
                    },
                    values: { [eps.key]: 8.2, [rev.key]: 28.4 },
                },
                {
                    ...company("NEWCO", "2"),
                    identity_as_of: "current" as const,
                    value_flags: {
                        [eps.key]: ["quality_unknown", "future_marker"],
                    },
                    values: { [eps.key]: 1.5, [rev.key]: 14.0 },
                },
            ];

            request.mockResolvedValue({
                data: rows,
                meta: {
                    coverage: { state: "complete" },
                    point_in_time: { as_of: "2026-06-30", filing: null },
                    universe: { as_of: "2026-06-30", rows: 2 },
                },
                next_cursor: null,
            });

            await runScreen();

            // Conditional QualityLegend shows Calculated, Estimated and Unknown quality markers.
            const legend = await screen.findByTestId("quality-legend");

            expect(legend).toHaveTextContent("Calculated");

            expect(legend).toHaveTextContent("Estimated");

            expect(legend).toHaveTextContent("Unknown quality");

            // Combined flags on VISA: Class A + Estimated on EPS, Provisional + Calculated on P/E.
            const visaRow = within(screen.getByRole("link", { name: "VISA" }).closest("tr")!);

            expect(visaRow.getByLabelText(/Estimated: Estimated or inherits an estimated input/)).toHaveTextContent("≈Estimated");

            expect(visaRow.getByLabelText(/Class A: Class A as reported/)).toHaveTextContent("Class A");

            expect(visaRow.getByLabelText(/Provisional: latest close/)).toHaveTextContent("Provisional");

            expect(visaRow.getByLabelText(/Calculated: Calculated from verified filing inputs/)).toHaveTextContent("◇Calculated");

            // Mobile wrapping container keeps badges from clipping on narrow screens.
            expect(visaRow.getByText("8.2").parentElement?.className).toContain("flex-wrap");

            // Legitimately listed NEWCO renders its listed ticker link, unknown quality + unknown future flag on EPS,
            // and NO quality badge (never inferred Reported) when value_flags is absent on P/E.
            const newcoRow = within(screen.getByRole("link", { name: "NEWCO" }).closest("tr")!);

            expect(newcoRow.getByLabelText(/Unknown quality: Provenance quality is unknown/)).toHaveTextContent("?Unknown quality");

            expect(newcoRow.getByLabelText("future_marker: future_marker")).toHaveTextContent("future_marker");

            expect(newcoRow.getByText("14").parentElement?.querySelectorAll("[data-flag]")).toHaveLength(0);

            expect(newcoRow.queryByText("Reported")).toBeNull();

            // Numeric CSV export keeps numeric values strictly numeric without marker glyphs.
            const csv = toCsv(rows);

            expect(csv).toContain("8.2");

            expect(csv).toContain("28.4");

            expect(csv).not.toContain("≈8.2");

            expect(csv).not.toContain("◇28.4");

            // Matrix tab renders the same combined quality flags under the historical selector.
            fireEvent.click(screen.getByRole("tab", { name: "Matrix" }));

            fireEvent.click(await screen.findByRole("button", { name: "Run matrix" }));

            const matrixVisaRow = within((await screen.findAllByRole("link", { name: "VISA" })).at(-1)!.closest("tr")!);

            expect(matrixVisaRow.getByLabelText(/Estimated: Estimated or inherits an estimated input/)).toBeInTheDocument();

            expect(matrixVisaRow.getByLabelText(/Class A: Class A as reported/)).toBeInTheDocument();

            // Unentitled 403 plan_required renders tier gate without leaking rows.
            request.mockRejectedValueOnce(new ApiRequestError(403, { error: "plan_required", message: "Upgrade to PRO" }));

            fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

            expect(await screen.findByText("This account cannot access Screen and Matrix")).toBeInTheDocument();
        });

        it("applies the value preset, and keeps the momentum preset off while the catalog lacks its fields", async () => {
            const { request } = setup({ fields });

            request.mockResolvedValue({ data: [], next_cursor: null });

            const momentum = await screen.findByRole("button", { name: /^Momentum:/ });

            expect(momentum).toBeDisabled();

            expect(momentum).toHaveAttribute("title", expect.stringContaining("market_return_1y_pct"));

            fireEvent.click(screen.getByRole("button", { name: "Value: P/E ≤ 15, P/B ≤ 2" }));

            await runScreen();

            await waitFor(() => expect(request).toHaveBeenCalledOnce());

            expect(request.mock.calls[0]?.[0]).toMatchObject({
                body: {
                    basis: "ttm",
                    columns: ["closing_price_to_earnings_ratio", "closing_price_to_book_ratio"],
                    filters: [
                        { field: "closing_price_to_earnings_ratio", op: "lte", value: 15 },
                        { field: "closing_price_to_book_ratio", op: "lte", value: 2 },
                    ],
                },
            });
        });

        it("names the time basis in customer words and shows the value type in the Catalog", async () => {
            setup({ fields, initialTab: "catalog" });

            const row = within(await screen.findByRole("row", { name: /^closing_price_to_earnings_ratio / }));

            expect(row.getByText("latest close")).toBeInTheDocument();

            expect(row.getByText("number")).toBeInTheDocument();

            expect(row.getByRole("cell", { name: "Price To Earnings (Latest Close)" })).toBeInTheDocument();
        });
    });

    describe("grouped boolean authoring, applied selection, caching and focus", () => {
        it("authors root OR and 3-level nested groups, enforces depth limit, and pages with the exact applied where body", async () => {
            const { request } = setup({ staleTime: 60_000 });

            request.mockResolvedValueOnce({ data: [company("FIXOR1", "1", 10)], next_cursor: "or-next" })
                .mockResolvedValueOnce({ data: [company("FIXOR2", "2", 20)], next_cursor: null });

            await screen.findByRole("button", { name: "Run screen" });

            // Enter Advanced: wraps existing leaf in root AND
            fireEvent.click(screen.getByRole("button", { name: "Advanced" }));

            // Switch root to Match any (OR)
            const rootMode = screen.getByRole("group", { name: "Group 1 match mode" });

            fireEvent.click(within(rootMode).getByRole("button", { name: "Match any" }));

            // Add nested level-2 group (Group 1.2)
            fireEvent.click(screen.getByRole("button", { name: "Add group to Group 1" }));

            // Switch Group 1.2 to Match all (AND) and set its filter value
            const g2Mode = screen.getByRole("group", { name: "Group 1.2 match mode" });

            fireEvent.click(within(g2Mode).getByRole("button", { name: "Match all" }));

            fireEvent.change(screen.getByLabelText("Group 1.2 filter 1 value"), { target: { value: "5" } });

            // Add level-3 group (Group 1.2.2)
            fireEvent.click(screen.getByRole("button", { name: "Add group to Group 1.2" }));

            fireEvent.change(screen.getByLabelText("Group 1.2.2 filter 1 value"), { target: { value: "2" } });

            // Level 3 must NOT offer Add group (max 3 group levels including root)
            expect(screen.queryByRole("button", { name: "Add group to Group 1.2.2" })).not.toBeInTheDocument();

            // Zero requests during authoring
            expect(request).not.toHaveBeenCalled();

            await runScreen();

            expect(await screen.findByRole("link", { name: "FIXOR1" })).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(1);

            const expectedBody = {
                basis: "ttm",
                columns: [gross.key, growth.key],
                include_delisted: false,
                max_period_age_months: 18,
                sort: "cik",
                where: {
                    or: [
                        { field: gross.key, op: "gte", value: 0 },
                        {
                            and: [
                                { field: gross.key, op: "gte", value: 5 },
                                {
                                    or: [
                                        { field: gross.key, op: "gte", value: 2 },
                                    ],
                                },
                            ],
                        },
                    ],
                },
            };

            expect(request.mock.calls[0]?.[0]).toEqual({
                body: expectedBody,
                operation: "screenCompanies",
                query: { limit: 2 },
            });

            // Page 2 reuses the exact same applied where body with cursor in query
            fireEvent.click(screen.getByRole("button", { name: "Next" }));

            expect(await screen.findByRole("link", { name: "FIXOR2" })).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(2);

            expect(request.mock.calls[1]?.[0]).toEqual({
                body: expectedBody,
                operation: "screenCompanies",
                query: { cursor: "or-next", limit: 2 },
            });

            // Previous reuses cached page 1 with zero additional network requests
            fireEvent.click(screen.getByRole("button", { name: "Previous" }));

            expect(await screen.findByRole("link", { name: "FIXOR1" })).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(2);
        });

        it("supports lossless all-AND return to Simple and requires confirmed reset for OR without flattening", async () => {
            const { request } = setup();

            await screen.findByRole("button", { name: "Run screen" });

            fireEvent.click(screen.getByRole("button", { name: "Add filter" }));

            fireEvent.change(screen.getByLabelText("Filter 2 value"), { target: { value: "15" } });

            // Simple -> Advanced -> Simple (all-AND) is lossless and preserves order
            fireEvent.click(screen.getByRole("button", { name: "Advanced" }));

            fireEvent.click(screen.getByRole("button", { name: "Simple" }));

            expect(screen.getByLabelText("Filter 1 value")).toHaveValue("0");

            expect(screen.getByLabelText("Filter 2 value")).toHaveValue("15");

            // Enter Advanced and switch to OR -> returning to Simple requires confirmation
            fireEvent.click(screen.getByRole("button", { name: "Advanced" }));

            fireEvent.click(within(screen.getByRole("group", { name: "Group 1 match mode" })).getByRole("button", { name: "Match any" }));

            fireEvent.click(screen.getByRole("button", { name: "Simple" }));

            expect(await screen.findByText("Reset grouped filters?")).toBeInTheDocument();

            // Cancel preserves the OR tree
            fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

            expect(screen.getByRole("group", { name: "Group 1 (Match any)" })).toBeInTheDocument();

            // Confirm resets cleanly without flattening the 2 OR leaves into 2 AND leaves
            fireEvent.click(screen.getByRole("button", { name: "Simple" }));

            fireEvent.click(await screen.findByRole("button", { name: "Reset to Simple" }));

            expect(screen.queryByLabelText("Filter 2 value")).not.toBeInTheDocument();

            expect(screen.getByLabelText("Filter 1 value")).toHaveValue("0");

            expect(request).not.toHaveBeenCalled();
        });

        it("keeps applied results and cursor stack on locally invalid Run and marks incompatible grouped leaves by path", async () => {
            const { request } = setup({
                initialDraft: { ...draft, columns: [{ field: gross.key, id: "col-gross" }], filters: [{ field: growth.key, operator: "gte", values: ["10"] }] },
            });

            request.mockResolvedValueOnce({ data: [company("FIXA", "1", 10)], next_cursor: "next-a" })
                .mockResolvedValueOnce({ data: [company("FIXA2", "2", 20)], next_cursor: null });

            await screen.findByRole("button", { name: "Run screen" });

            fireEvent.click(screen.getByRole("button", { name: "Advanced" }));

            await runScreen();

            expect(await screen.findByRole("link", { name: "FIXA" })).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(1);

            // Switch basis to Annual: growth is unavailable in Group 1 -> Filter 1
            await choose("Default financial period", "Annual");

            expect(screen.getByRole("note")).toHaveTextContent("Group 1 → Filter 1");

            expect(screen.getByText("Unapplied changes")).toBeInTheDocument();

            // Locally invalid Run keeps FIXA visible and sends zero extra requests
            await runScreen();

            expect(screen.getByRole("alert")).toHaveTextContent("Group 1 → Filter 1 is unavailable for basis annual.");

            expect(screen.getByRole("link", { name: "FIXA" })).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(1);

            // Paging while unapplied continues using the last applied body
            fireEvent.click(screen.getByRole("button", { name: "Next" }));

            expect(await screen.findByRole("link", { name: "FIXA2" })).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(2);

            expect(request.mock.calls[1]?.[0]).toMatchObject({
                body: { basis: "ttm", where: { and: [{ field: growth.key, op: "gte", value: 10 }] } },
                query: { cursor: "next-a", limit: 2 },
            });

            // Removing the last child creates an empty group; Run refuses it with zero extra requests
            fireEvent.click(screen.getByRole("button", { name: "Remove Group 1 filter 1" }));

            await runScreen();

            expect(screen.getByRole("alert")).toHaveTextContent("Group 1 cannot be empty.");

            expect(request).toHaveBeenCalledTimes(2);
        });

        it("reuses fresh cached page 1 on A->B->A without reusing A's old cursor stack, and preserves unchanged Run behavior", async () => {
            const { request } = setup({ staleTime: 60_000 });

            request
                .mockResolvedValueOnce({ data: [company("FIXA1", "1", 1)], next_cursor: "a-page-2" })
                .mockResolvedValueOnce({ data: [company("FIXA2", "2", 2)], next_cursor: null })
                .mockResolvedValueOnce({ data: [company("FIXB1", "3", 3)], next_cursor: null })
                .mockResolvedValueOnce({ data: [company("FIXA1_REFETCH", "4", 4)], next_cursor: null });

            await screen.findByRole("button", { name: "Run screen" });

            // Run A -> Page 1 -> Next -> Page 2
            await runScreen();

            expect(await screen.findByRole("link", { name: "FIXA1" })).toBeInTheDocument();

            fireEvent.click(screen.getByRole("button", { name: "Next" }));

            expect(await screen.findByRole("link", { name: "FIXA2" })).toBeInTheDocument();

            expect(screen.getByText("Page 2")).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(2);

            // Explicit unchanged Run from page 2 resets to page 1 (cached, 0 new network calls)
            await runScreen();

            expect(await screen.findByRole("link", { name: "FIXA1" })).toBeInTheDocument();

            expect(screen.getByText("Page 1")).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(2);

            // Advance A to page 2 again, then switch to B
            fireEvent.click(screen.getByRole("button", { name: "Next" }));

            expect(await screen.findByRole("link", { name: "FIXA2" })).toBeInTheDocument();

            fireEvent.change(screen.getByLabelText("Filter 1 value"), { target: { value: "50" } });

            await runScreen();

            expect(await screen.findByRole("link", { name: "FIXB1" })).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(3);

            // Switch back to A: reuses fresh cached page 1 (0 new network calls) and is at Page 1, NOT Page 2
            fireEvent.change(screen.getByLabelText("Filter 1 value"), { target: { value: "0" } });

            await runScreen();

            expect(await screen.findByRole("link", { name: "FIXA1" })).toBeInTheDocument();

            expect(screen.getByText("Page 1")).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(3);

            // Explicit unchanged Run on page 1 refetches
            await runScreen();

            expect(await screen.findByRole("link", { name: "FIXA1_REFETCH" })).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(4);
        });

        it("re-keys and resets to page 1 on page size and account revision changes, and never deduplicates raw rows", async () => {
            const { request, rerenderView } = setup();

            request
                .mockResolvedValueOnce({ data: [company("DUP", "1", 1), company("DUP", "1", 1)], next_cursor: "p2" })
                .mockResolvedValueOnce({ data: [company("FIXP2", "2", 2)], next_cursor: null })
                .mockResolvedValueOnce({ data: [company("FIXSIZE", "3", 3)], next_cursor: "size-next" })
                .mockResolvedValueOnce({ data: [company("FIXACC", "4", 4)], next_cursor: null });

            await runScreen();

            // Both duplicate upstream rows are rendered (no client deduplication)
            expect(await screen.findAllByRole("link", { name: "DUP" })).toHaveLength(2);

            fireEvent.click(screen.getByRole("button", { name: "Next" }));

            expect(await screen.findByRole("link", { name: "FIXP2" })).toBeInTheDocument();

            // Page size change resets to page 1 and sends limit=5 with no cursor
            rerenderView({ pageSize: 5 });

            expect(await screen.findByRole("link", { name: "FIXSIZE" })).toBeInTheDocument();

            expect(screen.getByText("Page 1")).toBeInTheDocument();

            expect(request.mock.calls.at(-1)?.[0]).toMatchObject({ query: { limit: 5 } });

            expect(request.mock.calls.at(-1)?.[0].query).not.toHaveProperty("cursor");

            // Account revision change re-keys and refetches page 1
            rerenderView({ accountRevision: 99, pageSize: 5 });

            expect(await screen.findByRole("link", { name: "FIXACC" })).toBeInTheDocument();
        });

        it("renders empty and remote rejection states and restores focus after add and remove", async () => {
            const { request } = setup();

            request
                .mockResolvedValueOnce({ data: [], next_cursor: null })
                .mockRejectedValueOnce(new ApiRequestError(503, { error: "unavailable", message: "Screen off" }));

            await screen.findByRole("button", { name: "Run screen" });

            // Focus moves to newly added filter control, then to surviving neighbor on remove
            fireEvent.click(screen.getByRole("button", { name: "Add filter" }));

            await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filter 2 field" })));

            fireEvent.click(screen.getByRole("button", { name: "Remove filter 2" }));

            await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filter 1 field" })));

            // Empty result state
            await runScreen();

            expect(await screen.findByText("No companies match this request.")).toBeInTheDocument();

            // Remote rejection state
            await runScreen();

            expect(await screen.findByText("Screening coverage or service is temporarily unavailable.")).toBeInTheDocument();

            expect(screen.getByText("Screen off")).toBeInTheDocument();

            expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
        });
    });
});

describe("mixed-period view retention, conflicts, empty catalog and stale response guards", () => {
    it("distinguishes an empty loaded catalog from catalog loading", async () => {
        setup({ fields: [] });

        expect(await screen.findByText("No Screen fields are available for this account.")).toBeInTheDocument();

        expect(screen.queryByText("Loading Screen fields…")).not.toBeInTheDocument();
    });

    it("surfaces inherited-vs-pinned column collisions on default basis change without dropping columns and blocks submission", async () => {
        const { request } = setup({
            initialDraft: {
                ...draft,
                basis: "ttm",
                columns: [
                    { field: gross.key, id: "col-inherited" },
                    { basis: "annual", field: gross.key, id: "col-pinned-annual" },
                ],
                filters: [{ field: gross.key, operator: "gte", values: ["0"] }],
            },
        });

        request.mockResolvedValueOnce({
            data: [{
                ...company("MIX1", "1"),
                default_basis: "ttm",
                period_ends: { annual: "2026-01-31", ttm: "2026-10-31" },
                values: { [`${gross.key}@annual`]: 42, [gross.key]: 45 },
            }],
            next_cursor: null,
        });

        await screen.findByRole("button", { name: "Run screen" });

        fireEvent.click(screen.getByRole("button", { name: "Run screen" }));

        expect(await screen.findByRole("link", { name: "MIX1" })).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "Gross Margin % · TTM (pct)" })).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "Gross Margin % · Annual (pct)" })).toBeInTheDocument();

        expect(screen.getByText("45")).toBeInTheDocument();

        expect(screen.getByText("42")).toBeInTheDocument();

        // Switching default to Annual causes col-inherited (now annual) to collide with col-pinned-annual.
        await choose("Default financial period", "Annual");

        expect(screen.getByText("Conflicting period columns")).toBeInTheDocument();

        expect(screen.getByText(/Columns 1 and 2 both request Gross Margin % \(Annual\)/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Run screen" }));

        expect(screen.getByRole("alert")).toHaveTextContent(/Columns 1 and 2 both request ratio_gross_margin_pct \(annual\)/);

        expect(request).toHaveBeenCalledTimes(1);
    });

    it("prevents a late completion or late cursor_mismatch from overwriting a newer selection", async () => {
        let rejectPage2!: (error: unknown) => void;

        const page2Promise = new Promise<Fixture>((_resolve, reject) => {
            rejectPage2 = reject;
        });

        const { request } = setup({
            initialDraft: {
                ...draft,
                columns: [{ field: gross.key, id: "col-1" }],
            },
        });

        // First selection page 1 -> resolves with cursor
        request.mockResolvedValueOnce({
            data: [company("OLD1", "1", 10)],
            next_cursor: "old-cursor",
        });

        // First selection page 2 -> pending, will reject late with cursor_mismatch
        request.mockReturnValueOnce(page2Promise);

        // Second selection (basis switched to annual) page 1 -> resolves cleanly
        request.mockResolvedValueOnce({
            data: [company("NEW1", "2", 99, "annual")],
            next_cursor: null,
        });

        await screen.findByRole("button", { name: "Run screen" });

        fireEvent.click(screen.getByRole("button", { name: "Run screen" }));

        expect(await screen.findByRole("link", { name: "OLD1" })).toBeInTheDocument();

        // Start page 2 request (stays in flight)
        fireEvent.click(screen.getByRole("button", { name: "Next" }));

        await waitFor(() => expect(request).toHaveBeenCalledTimes(2));

        // Change basis and run a new selection while old page 2 is still in flight
        await choose("Default financial period", "Annual");

        fireEvent.click(screen.getByRole("button", { name: "Run screen" }));

        expect(await screen.findByRole("link", { name: "NEW1" })).toBeInTheDocument();

        // Now reject the stale page 2 request with cursor_mismatch
        await act(async () => {
            rejectPage2(new ApiRequestError(409, { error: "cursor_mismatch", message: "Cursor expired" }));

            await Promise.resolve();
        });

        // Current results remain intact and no stale restart notice appears.
        expect(screen.getByRole("link", { name: "NEW1" })).toBeInTheDocument();

        expect(screen.queryByRole("link", { name: "OLD1" })).not.toBeInTheDocument();

        expect(screen.queryByText(/The data was refreshed while paging/)).not.toBeInTheDocument();
    });
});

describe("Task 8: per-use period controls, mixed-period fixture, applied date notices and ordered exports", () => {
    const revenue: ScreenField = {
        default_basis: "ttm",
        key: "is_total_revenue",
        kind: "flow",
        label: "Total Revenue",
        operators: ["gt", "gte", "lt", "lte", "is_null"],
        projectable: true,
        sortable: true,
        supported_bases: ["ttm", "annual", "quarterly"],
        time_basis: "financial_period",
        unit: "usd",
        value_type: "number",
    };

    const yoyGrowth: ScreenField = {
        default_basis: "ttm",
        key: "growth_total_revenue:yoy",
        kind: "growth",
        label: "Total Revenue Growth % (YoY)",
        operators: ["gt", "gte", "is_null"],
        projectable: true,
        sortable: true,
        supported_bases: ["ttm", "annual", "quarterly"],
        time_basis: "financial_period",
        unit: "pct",
        value_type: "number",
    };

    const netMargin: ScreenField = {
        default_basis: "ttm",
        key: "ratio_net_margin_pct",
        kind: "ratio",
        label: "Net Margin %",
        operators: ["gt", "gte", "is_null"],
        projectable: true,
        sortable: true,
        supported_bases: ["ttm", "annual", "quarterly"],
        time_basis: "financial_period",
        unit: "pct",
        value_type: "number",
    };

    const qoqOnly: ScreenField = {
        default_basis: "quarterly",
        key: "growth_total_revenue:qoq",
        kind: "growth",
        label: "Total Revenue Growth % (QoQ)",
        operators: ["gt", "gte"],
        projectable: true,
        sortable: true,
        supported_bases: ["ttm", "quarterly"],
        time_basis: "financial_period",
        unit: "pct",
        value_type: "number",
    };

    const latestPe: ScreenField = {
        default_basis: "ttm",
        key: "closing_price_to_earnings_ratio",
        kind: "valuation",
        label: "Price To Earnings (Latest Close)",
        operators: ["lte", "gte"],
        projectable: true,
        sortable: true,
        supported_bases: ["ttm"],
        time_basis: "latest_close",
        unit: "multiple",
        value_type: "number",
    };

    const projectableSector: ScreenField = { ...sector, projectable: true };

    const fixtureFields = [revenue, yoyGrowth, netMargin, qoqOnly, latestPe, projectableSector];

    it("keeps incompatible explicit pins when changing filter and sort fields", async () => {
        const { request } = setup({
            fields: fixtureFields,
            initialDraft: {
                ...draft,
                columns: [],
                filters: [{ basis: "annual", field: revenue.key, operator: "gt", values: ["1"] }],
                sort: { basis: "annual", direction: "desc", field: revenue.key },
            },
        });

        await screen.findByRole("button", { name: "Run screen" });

        await choose("Filter 1 field", qoqOnly.label);

        await choose("Sort by", qoqOnly.label);

        for (const name of ["Filter 1 period", "Sort period"]) {
            expect(screen.getByRole("button", { name })).toHaveAccessibleDescription("Annual (unavailable)");
        }

        await runScreen();

        expect(request).not.toHaveBeenCalled();
    });

    it("clears fixed-time pins without offering a period picker", async () => {
        const { request } = setup({
            fields: fixtureFields,
            initialDraft: {
                ...draft,
                columns: [{ basis: "ttm", field: latestPe.key, id: "pe" }],
                filters: [{ basis: "ttm", field: latestPe.key, operator: "lte", values: ["5"] }],
                sort: { basis: "ttm", direction: "desc", field: latestPe.key },
            },
        });

        request.mockResolvedValue({ data: [], next_cursor: null });

        const clear = await screen.findAllByRole("button", { name: `Use Default · TTM for ${latestPe.label}` });

        expect(clear).toHaveLength(3);

        for (const button of clear) fireEvent.click(button);

        await runScreen();

        await waitFor(() => expect(request).toHaveBeenCalledTimes(1));

        const applied = request.mock.calls[0][0];

        if (applied.operation !== "screenCompanies") throw new Error("Expected Screen request");

        expect(applied.body.columns).toEqual([latestPe.key]);

        expect(applied.body.filters).toEqual([{ field: latestPe.key, op: "lte", value: 5 }]);

        expect(applied.body.sort).toBe(`-${latestPe.key}`);
    });

    it.each(["filter", "sort"])("keeps submitted headings during paging with only a %s pin", async (source) => {
        const { request } = setup({
            fields: fixtureFields,
            initialDraft: {
                ...draft,
                columns: [{ field: revenue.key, id: "revenue" }],
                filters: [{ basis: source === "filter" ? "annual" : undefined, field: revenue.key, operator: "gt", values: ["1"] }],
                sort: { basis: source === "sort" ? "annual" : undefined, direction: "desc", field: revenue.key },
            },
        });

        let finish!: (page: Fixture) => void;

        const pending = new Promise<Fixture>((resolve) => {
            finish = resolve;
        });

        request.mockResolvedValueOnce({
            data: [{ ...company("FIRST", "1"), name: "First Inc", period_ends: { annual: null, ttm: "2026-09-30" } }],
            next_cursor: "next",
        }).mockReturnValueOnce(pending);

        await runScreen();

        await screen.findByRole("link", { name: "FIRST" });

        const headings = () => screen.getAllByRole("columnheader").map(header => header.textContent);

        const first = headings();

        expect(first).toEqual(expect.arrayContaining(["Name", "Period ends", "Total Revenue · TTM (usd)"]));

        fireEvent.click(screen.getByRole("button", { name: "Next" }));

        await waitFor(() => expect(request).toHaveBeenCalledTimes(2));

        expect(headings()).toEqual(first);

        await act(async () => {
            finish({ data: [], next_cursor: null });

            await pending;
        });

        await screen.findByText("No companies match this request.");

        expect(headings()).toContain("Total Revenue · TTM (usd)");
    });

    it("does not rejoin a superseded cursor request when paging the same submission again", async () => {
        const { request } = setup({ staleTime: Infinity });

        let fail!: (error: unknown) => void;

        const pending = new Promise<Fixture>((_resolve, reject) => {
            fail = reject;
        });

        request.mockResolvedValueOnce({ data: [company("FIRST", "1")], next_cursor: "same" })
            .mockReturnValueOnce(pending)
            .mockResolvedValueOnce({ data: [company("SECOND", "2")], next_cursor: null });

        await runScreen();

        fireEvent.click(await screen.findByRole("button", { name: "Next" }));

        await waitFor(() => expect(request).toHaveBeenCalledTimes(2));

        await runScreen();

        fireEvent.click(await screen.findByRole("button", { name: "Next" }));

        await screen.findByRole("link", { name: "SECOND" });

        await act(async () => {
            fail(new ApiRequestError(409, { error: "cursor_mismatch", message: "Cursor expired" }));

            await Promise.resolve();
        });

        expect(screen.getByRole("link", { name: "SECOND" })).toBeInTheDocument();

        expect(screen.queryByText(/The data was refreshed while paging/)).not.toBeInTheDocument();
    });

    it("supersedes a pending Run even with the identical selection and cursor", async () => {
        const { request } = setup();

        let finish!: (page: Fixture) => void;

        const pending = new Promise<Fixture>((resolve) => {
            finish = resolve;
        });

        request.mockReturnValueOnce(pending).mockResolvedValueOnce({ data: [company("NEW", "2")], next_cursor: null });

        await runScreen();

        await waitFor(() => expect(request).toHaveBeenCalledTimes(1));

        await runScreen();

        await screen.findByRole("link", { name: "NEW" });

        await act(async () => {
            finish({ data: [company("OLD", "1")], next_cursor: "stale" });

            await pending;
        });

        expect(screen.queryByRole("link", { name: "OLD" })).not.toBeInTheDocument();

        expect(screen.getByRole("link", { name: "NEW" })).toBeInTheDocument();
    });

    it("builds and runs the full README mixed-period fixture on Screen and compares all three series on Matrix", async () => {
        const { request } = setup({
            fields: fixtureFields,
            initialCompanies: "0000000001,0000000002,0000000003,0000000004",
            initialDraft: {
                basis: "ttm",
                columns: [{ basis: "annual", field: revenue.key, id: "col-rev-a" }],
                filters: [{ basis: "annual", field: revenue.key, operator: "gt", values: ["10000000000"] }],
                includeDelisted: false,
                maxPeriodAgeMonths: 18,
                sort: { basis: "annual", direction: "desc", field: revenue.key },
            },
        });

        request
            .mockResolvedValueOnce({
                data: [
                    {
                        basis: "ttm",
                        company: { cik: "0000000001", ticker: "SYN1" },
                        currency: "USD",
                        default_basis: "ttm",
                        name: "Synthetic Holdings One With A Very Long Legal Name Inc.",
                        period_end: "2026-10-31",
                        period_ends: { annual: "2026-01-31", quarterly: "2026-10-31", ttm: "2026-10-31" },
                        value_flags: { "is_total_revenue@annual": ["quality_calculated"] },
                        values: {
                            "is_total_revenue": 12500000000,
                            "is_total_revenue@annual": 12000000000,
                            "is_total_revenue@quarterly": 3100000000,
                        },
                    },
                    {
                        basis: "ttm",
                        company: { cik: "0000000002", ticker: null },
                        currency: "USD",
                        default_basis: "ttm",
                        name: "Synthetic Holdings Two",
                        period_end: "2026-10-31",
                        period_ends: { annual: "2026-01-31", quarterly: null, ttm: "2026-10-31" },
                        values: {
                            "is_total_revenue": 11600000000,
                            "is_total_revenue@annual": 11000000000,
                        },
                    },
                    {
                        basis: "ttm",
                        company: { cik: "0000000003", ticker: "SYN3" },
                        currency: "USD",
                        default_basis: "ttm",
                        name: "Synthetic Holdings Two",
                        period_end: "2026-10-31",
                        period_ends: { annual: "2026-01-31", quarterly: "2026-10-31", ttm: "2026-10-31" },
                        values: {
                            "is_total_revenue": 0,
                            "is_total_revenue@annual": 9000000000,
                            "is_total_revenue@quarterly": 4000000000,
                        },
                    },
                ],
                next_cursor: null,
            })
            .mockResolvedValueOnce({
                data: [
                    {
                        basis: "quarterly",
                        company: { cik: "0000000004", ticker: null },
                        currency: "USD",
                        default_basis: "ttm",
                        period_end: "2024-01-31",
                        period_ends: { annual: null, quarterly: "2024-01-31", ttm: null },
                        values: { "is_total_revenue@quarterly": 950000000 },
                    },
                ],
                next_cursor: null,
            });

        await screen.findByRole("button", { name: "Run screen" });

        // Add Filter 2: Quarterly YoY > 20
        fireEvent.click(screen.getByRole("button", { name: "Add filter" }));

        await choose("Filter 2 field", "Total Revenue Growth % (YoY)");

        await choose("Filter 2 period", "Quarterly");

        expect(screen.getByText("Latest quarter compared with the same quarter a year earlier.")).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("Filter 2 value"), { target: { value: "20" } });

        // Add Filter 3: TTM (Default) Net Margin % > 15
        fireEvent.click(screen.getByRole("button", { name: "Add filter" }));

        await choose("Filter 3 field", "Net Margin %");

        fireEvent.change(screen.getByLabelText("Filter 3 value"), { target: { value: "15" } });

        // Add two more Total Revenue columns: Default (TTM) and Quarterly, then reorder to Annual, Quarterly, TTM.
        await choose("Add column", "Total Revenue");

        await choose("Add column", "Total Revenue");

        fireEvent.click(screen.getByRole("button", { name: "Move Total Revenue (Quarterly) earlier" }));

        await runScreen();

        expect(await screen.findByRole("link", { name: "SYN1" })).toBeInTheDocument();

        // Exact README POST contract verified
        expect(request.mock.calls[0]?.[0]).toMatchObject({
            body: {
                basis: "ttm",
                columns: [
                    { basis: "annual", field: "is_total_revenue" },
                    { basis: "quarterly", field: "is_total_revenue" },
                    "is_total_revenue",
                ],
                filters: [
                    { basis: "annual", field: "is_total_revenue", op: "gt", value: 10000000000 },
                    { basis: "quarterly", field: "growth_total_revenue:yoy", op: "gt", value: 20 },
                    { field: "ratio_net_margin_pct", op: "gt", value: 15 },
                ],
                sort: { basis: "annual", direction: "desc", field: "is_total_revenue" },
            },
            operation: "screenCompanies",
        });

        // Period-aware headers and Name column present on Screen
        expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "Period ends" })).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "Total Revenue · Annual (usd)" })).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "Total Revenue · Quarterly (usd)" })).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "Total Revenue · TTM (usd)" })).toBeInTheDocument();

        // CIK fallback for null ticker, missing quarterly distinct from zero, flags scoped only to Annual cell
        const row1 = within(screen.getByRole("link", { name: "SYN1" }).closest("tr")!);

        expect(row1.getAllByText(/Calculated/)).toHaveLength(1);

        const row2 = within(screen.getByRole("link", { name: "0000000002" }).closest("tr")!);

        expect(row2.getByText("No eligible period")).toBeInTheDocument();

        // The cell's words are text for a screen reader; one visible line under the table explains the dash.
        expect(row2.getByText("No eligible value for this period")).toHaveClass("sr-only");

        expect(screen.getByText("— means: No eligible value for this period.")).toBeInTheDocument();

        const row3 = within(screen.getByRole("link", { name: "SYN3" }).closest("tr")!);

        expect(row3.getByText("0")).toBeInTheDocument();

        // Switch to Matrix: add Quarterly and TTM revenue independently and compare all three series
        fireEvent.click(screen.getByRole("tab", { name: "Matrix" }));

        expect(screen.getByText(/Matrix limits: 1–50 companies/)).toBeInTheDocument();

        await choose("Add metric", "Total Revenue");

        await choose("Add metric", "Total Revenue");

        fireEvent.click(screen.getByRole("button", { name: "Move Total Revenue (Quarterly) earlier" }));

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        expect(await screen.findByRole("link", { name: "0000000004" })).toBeInTheDocument();

        expect(request.mock.calls[1]?.[0]).toMatchObject({
            operation: "listMetricsMatrix",
            query: {
                basis: "ttm",
                metrics: "is_total_revenue@annual,is_total_revenue@quarterly,is_total_revenue",
            },
        });

        // Matrix omits Name column and notes stale period from date evidence
        expect(screen.queryByRole("columnheader", { name: "Name" })).not.toBeInTheDocument();

        expect(screen.getByText("Stale")).toBeInTheDocument();
    });

    it("supports repairing incompatible choices, clearing pins back to Default, discovering cross-default metrics, and omitting period controls on identity/fixed-time/CIK", async () => {
        const { request } = setup({
            fields: fixtureFields,
            initialDraft: {
                basis: "annual",
                columns: [
                    { field: qoqOnly.key, id: "col-qoq" },
                    { field: latestPe.key, id: "col-pe" },
                    { field: sector.key, id: "col-sector" },
                ],
                filters: [{ field: revenue.key, operator: "gt", values: ["1"] }],
                includeDelisted: false,
                maxPeriodAgeMonths: 18,
                sort: { direction: "desc", field: "cik" },
            },
        });

        request.mockResolvedValue({ data: [], next_cursor: null });

        await screen.findByRole("button", { name: "Run screen" });

        // CIK sort has no Sort period control; fixed-time PE shows "latest close" rather than a period picker; Sector has no period picker
        expect(screen.queryByRole("button", { name: "Sort period" })).not.toBeInTheDocument();

        expect(screen.getByRole("list", { name: "Selected columns" })).toHaveTextContent("latest close");

        expect(screen.queryByRole("button", { name: /^Sector period/ })).not.toBeInTheDocument();

        // Repair incompatible QoQ column by pinning to Quarterly, and repair fixed-time PE via Use TTM
        await choose("Total Revenue Growth % (QoQ) period (Default · Annual)", "Quarterly");

        fireEvent.click(screen.getByRole("button", { name: `Use TTM for ${latestPe.label}` }));

        // Discover cross-default metric (qoqOnly) in Filter 1 while default is Annual: auto-picks a compatible period
        await choose("Filter 1 field", "Total Revenue Growth % (QoQ)");

        expect(screen.getByRole("button", { name: "Filter 1 period" })).toHaveAccessibleDescription("Quarterly");

        fireEvent.change(screen.getByLabelText("Filter 1 value"), { target: { value: "5" } });

        // Switch default back to TTM and clear the explicit pin back to Default · TTM
        await choose("Default financial period", "TTM");

        await choose("Filter 1 period", "Default · TTM");

        expect(screen.getByRole("button", { name: "Filter 1 period" })).toHaveAccessibleDescription("Default · TTM");

        await runScreen();

        await waitFor(() => expect(request).toHaveBeenCalledTimes(1));

        // Clearing pin resumed inheritance (no basis on wire for filter 1)
        expect(request.mock.calls[0]?.[0]).toMatchObject({
            body: {
                basis: "ttm",
                filters: [{ field: qoqOnly.key, op: "gt", value: 5 }],
            },
        });

        expect((request.mock.calls[0]?.[0] as { body: { filters: Array<Record<string, unknown>> } }).body.filters[0]).not.toHaveProperty("basis");
    });

    it("binds historical notices to applied page.asOf while editing or clearing draft date, and exports ordered historical CSV and exact-key JSON", async () => {
        const savedBlobs: Array<{ blob: Blob; filename: string }> = [];

        const originalCreateObjectURL = URL.createObjectURL;

        const originalRevokeObjectURL = URL.revokeObjectURL;

        URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
            if (blob instanceof Blob) savedBlobs.push({ blob, filename: "" });

            return "blob:test-export";
        });

        URL.revokeObjectURL = vi.fn();

        const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

        try {
            const { request } = setup({
                fields: fixtureFields,
                initialDraft: {
                    asOf: "2026-12-01",
                    basis: "ttm",
                    columns: [
                        { basis: "annual", field: revenue.key, id: "col-a" },
                        { basis: "quarterly", field: revenue.key, id: "col-q" },
                        { field: revenue.key, id: "col-t" },
                    ],
                    filters: [{ basis: "annual", field: revenue.key, operator: "gt", values: ["1"] }],
                    includeDelisted: false,
                    maxPeriodAgeMonths: 18,
                    sort: { basis: "annual", direction: "desc", field: revenue.key },
                },
            });

            request.mockResolvedValueOnce({
                data: [
                    {
                        basis: "ttm",
                        company: { cik: "0000000001", ticker: "SYN1" },
                        currency: "USD",
                        default_basis: "ttm",
                        identity_as_of: "filing",
                        name: "Synthetic One",
                        period_end: "2026-10-31",
                        period_ends: { annual: "2026-01-31", quarterly: null, ttm: "2026-10-31" },
                        value_flags: { "is_total_revenue@annual": ["quality_calculated"] },
                        values: {
                            "is_total_revenue": 0,
                            "is_total_revenue@annual": 12000000000,
                        },
                    },
                ],
                meta: {
                    coverage: { state: "complete" },
                    universe: { as_of: "2026-12-01", rows: 1 },
                },
                next_cursor: null,
            });

            await runScreen();

            expect(await screen.findByText("As filed on or before Dec 1, 2026 (New York)")).toBeInTheDocument();

            // Edit draft date without running -> applied notice stays Dec 1, 2026
            const dateInput = screen.getByLabelText("As-of date");

            fireEvent.change(dateInput, { target: { value: "2026-06-30" } });

            fireEvent.blur(dateInput);

            expect(screen.getByText("As filed on or before Dec 1, 2026 (New York)")).toBeInTheDocument();

            expect(screen.getByText("Unapplied changes")).toBeInTheDocument();

            // Clear draft date without running -> applied notice STILL stays Dec 1, 2026
            fireEvent.change(dateInput, { target: { value: "" } });

            fireEvent.blur(dateInput);

            expect(screen.getByText("As filed on or before Dec 1, 2026 (New York)")).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(1);

            // Export CSV & JSON via existing ExportMenu while draft date is cleared
            fireEvent.click(screen.getByRole("button", { name: "Export" }));

            fireEvent.click(await screen.findByRole("menuitem", { name: "CSV (.csv)" }));

            fireEvent.click(screen.getByRole("button", { name: "Export" }));

            fireEvent.click(await screen.findByRole("menuitem", { name: "JSON (.json)" }));

            expect(savedBlobs).toHaveLength(2);

            const readBlob = (blob: Blob) => new Promise<string>((resolve, reject) => {
                const reader = new FileReader();

                reader.onload = () => resolve(String(reader.result ?? ""));

                reader.onerror = () => reject(reader.error ?? new Error("Failed to read blob"));

                reader.readAsText(blob);
            });

            const csvText = await readBlob(savedBlobs[0].blob);

            expect(csvText).toContain("as_of,ticker,cik,name,basis,period_end,period_end_annual,period_end_quarterly,period_end_ttm,identity_as_of,currency,is_total_revenue@annual,is_total_revenue@annual_flags,is_total_revenue@quarterly,is_total_revenue@quarterly_flags,is_total_revenue,is_total_revenue_flags");

            expect(csvText).toContain("2026-12-01,SYN1,0000000001,Synthetic One,ttm,2026-10-31,2026-01-31,,2026-10-31,filing,USD,12000000000,quality_calculated,,,0,");

            const jsonText = await readBlob(savedBlobs[1].blob);

            const parsed = JSON.parse(jsonText) as Array<Record<string, unknown>>;

            expect(parsed[0]).toMatchObject({
                period_ends: { annual: "2026-01-31", quarterly: null, ttm: "2026-10-31" },
                selection: { as_of: "2026-12-01" },
                value_flags: { "is_total_revenue@annual": ["quality_calculated"] },
                values: { "is_total_revenue": 0, "is_total_revenue@annual": 12000000000 },
            });
        }
        finally {
            URL.createObjectURL = originalCreateObjectURL;

            URL.revokeObjectURL = originalRevokeObjectURL;

            clickSpy.mockRestore();
        }
    });

    it("handles unauthorized, timeout and retry without losing draft edits", async () => {
        const { request } = setup({
            fields: fixtureFields,
            initialDraft: {
                basis: "ttm",
                columns: [{ field: revenue.key, id: "col-rev" }],
                filters: [{ field: revenue.key, operator: "gt", values: ["42"] }],
                includeDelisted: false,
                maxPeriodAgeMonths: 18,
                sort: { direction: "desc", field: revenue.key },
            },
        });

        request
            .mockRejectedValueOnce(new ApiRequestError(401, { error: "unauthorized", message: "Bad key" }))
            .mockRejectedValueOnce(new ApiRequestError(504, { error: "timeout", message: "Upstream timed out" }))
            .mockResolvedValueOnce({ data: [company("RETRYOK", "9", 100)], next_cursor: null });

        await screen.findByRole("button", { name: "Run screen" });

        fireEvent.change(screen.getByLabelText("Filter 1 value"), { target: { value: "999" } });

        await runScreen();

        expect(await screen.findByText(/API key is missing or unauthorized/)).toBeInTheDocument();

        expect(screen.getByText("Bad key")).toBeInTheDocument();

        expect(screen.getByLabelText("Filter 1 value")).toHaveValue("999");

        fireEvent.click(screen.getByRole("button", { name: "Retry" }));

        expect(await screen.findByText(/timed out before completing/)).toBeInTheDocument();

        expect(screen.getByText("Upstream timed out")).toBeInTheDocument();

        expect(screen.getByLabelText("Filter 1 value")).toHaveValue("999");

        fireEvent.click(screen.getByRole("button", { name: "Retry" }));

        expect(await screen.findByRole("link", { name: "RETRYOK" })).toBeInTheDocument();

        expect(screen.getByLabelText("Filter 1 value")).toHaveValue("999");
    });

    it("states a switched-off 503 in the API's words without a Retry", async () => {
        const { request } = setup({ fields: fixtureFields, initialDraft: { ...draft, columns: [], filters: [{ field: revenue.key, operator: "gt", values: ["1"] }] } });

        request.mockRejectedValueOnce(new ApiRequestError(503, { error: "unavailable", message: "Historical financial screen data is not enabled" }));

        await runScreen();

        expect(await screen.findByText("Historical financial screen data is not enabled")).toBeInTheDocument();

        expect(screen.queryByText(/temporarily/)).not.toBeInTheDocument();

        expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    });

    it("explains a missing company detail as not available, not as a missing period", async () => {
        const { request } = setup({
            fields: fixtureFields,
            initialDraft: { ...draft, columns: [{ field: sector.key, id: "sector" }], filters: [{ field: revenue.key, operator: "gt", values: ["1"] }] },
        });

        request.mockResolvedValueOnce({ data: [{ ...company("NOSECTOR", "1"), sector: null }], next_cursor: null })
            .mockResolvedValueOnce({ data: [{ ...company("HASSECTOR", "2"), sector: "Technology" }], next_cursor: null });

        await runScreen();

        const row = within((await screen.findByRole("link", { name: "NOSECTOR" })).closest("tr")!);

        expect(row.getByText("Not available")).toHaveClass("sr-only");

        expect(screen.queryByText(/No eligible value/)).not.toBeInTheDocument();

        expect(screen.getByText("— means: Not available (company details).")).toBeInTheDocument();

        await runScreen();

        await screen.findByRole("link", { name: "HASSECTOR" });

        expect(screen.queryByText(/— means:/)).not.toBeInTheDocument();
    });

    it("marks stale Matrix periods against 18 months while the period age draft is cleared", async () => {
        const { request } = setup({ fields: fixtureFields, initialCompanies: "FRESH,OLD", initialDraft: { ...draft, asOf: "2026-08-31", columns: [{ field: revenue.key, id: "rev" }] } });

        const meta = { point_in_time: { as_of: "2026-08-31", filing: null } } as Fixture["meta"];

        request.mockResolvedValueOnce({
            data: [{ ...company("FRESH", "1", 1), period_end: "2025-02-28" }, { ...company("OLD", "2", 1), period_end: "2025-01-31" }],
            meta,
            next_cursor: null,
        });

        fireEvent.change(await screen.findByLabelText("Max period age (months)"), { target: { value: "" } });

        fireEvent.click(screen.getByRole("tab", { name: "Matrix" }));

        fireEvent.click(await screen.findByRole("button", { name: "Run matrix" }));

        const fresh = within((await screen.findByRole("link", { name: "FRESH" })).closest("tr")!);

        expect(fresh.queryByText("Stale")).not.toBeInTheDocument();

        expect(within(screen.getByRole("link", { name: "OLD" }).closest("tr")!).getByTitle(/older than 18 months/)).toHaveTextContent("Stale");
    });

    it("keeps focus on the column controls after a move and a removal", async () => {
        setup({
            fields: fixtureFields,
            initialDraft: {
                ...draft,
                columns: [revenue, netMargin, yoyGrowth].map(field => ({ field: field.key, id: `col-${field.key}` })),
                filters: [{ field: revenue.key, operator: "gt", values: ["1"] }],
            },
        });

        await screen.findByRole("button", { name: "Run screen" });

        const press = (name: string) => {
            const button = screen.getByRole("button", { name });

            button.focus();

            fireEvent.click(button);
        };

        const margin = "Net Margin % (Default · TTM)";

        const growthChip = `${yoyGrowth.label} (Default · TTM)`;

        press(`Move ${margin} later`);

        expect(screen.getByRole("button", { name: `Move ${margin} later` })).toBeDisabled();

        expect(screen.getByRole("button", { name: `Move ${margin} earlier` })).toHaveFocus();

        press(`Move ${margin} earlier`);

        expect(screen.getByRole("button", { name: `Move ${margin} earlier` })).toHaveFocus();

        press(`Move ${margin} earlier`);

        expect(screen.getByRole("button", { name: `Move ${margin} later` })).toHaveFocus();

        // Now Net Margin, Total Revenue, YoY: the next chip takes the focus, the last one hands it back, then Add.
        press("Remove Total Revenue (Default · TTM)");

        expect(screen.getByRole("button", { name: `Remove ${growthChip}` })).toHaveFocus();

        press(`Remove ${growthChip}`);

        expect(screen.getByRole("button", { name: `Remove ${margin}` })).toHaveFocus();

        press(`Remove ${margin}`);

        expect(screen.getByRole("button", { name: "Add column" })).toHaveFocus();
    });

    it("disables a fixed-time repair that would duplicate another column", async () => {
        setup({
            fields: fixtureFields,
            initialDraft: {
                ...draft,
                basis: "annual",
                columns: [{ field: latestPe.key, id: "inherited" }, { basis: "ttm", field: latestPe.key, id: "pinned" }],
                filters: [{ field: revenue.key, operator: "gt", values: ["1"] }],
            },
        });

        expect(await screen.findByRole("button", { name: `Use TTM (duplicate) for ${latestPe.label}` })).toBeDisabled();

        fireEvent.click(screen.getAllByRole("button", { name: /^Remove Price To Earnings/ })[1]);

        expect(screen.getByRole("button", { name: `Use TTM for ${latestPe.label}` })).toBeEnabled();
    });

    it("drops a period the previous field needed on a field change, in a filter and in the sort", async () => {
        setup({
            fields: fixtureFields,
            initialDraft: { ...draft, basis: "annual", columns: [], filters: [{ field: revenue.key, operator: "gt", values: ["1"] }], sort: { direction: "desc", field: revenue.key } },
        });

        await screen.findByRole("button", { name: "Run screen" });

        for (const [picker, period] of [["Filter 1 field", "Filter 1 period"], ["Sort by", "Sort period"]]) {
            await choose(picker, qoqOnly.label);

            expect(screen.getByRole("button", { name: period })).toHaveAccessibleDescription("Quarterly");

            await choose(picker, revenue.label);

            expect(screen.getByRole("button", { name: period })).toHaveAccessibleDescription("Default · Annual");
        }
    });

    it("keeps a period the user pinned on a field change", async () => {
        setup({
            fields: fixtureFields,
            initialDraft: { ...draft, basis: "annual", columns: [], filters: [{ field: revenue.key, operator: "gt", values: ["1"] }], sort: { direction: "desc", field: qoqOnly.key } },
        });

        await screen.findByRole("button", { name: "Run screen" });

        // The previous field supports the default, so its Quarterly was a choice.
        await choose("Filter 1 period", "Quarterly");

        await choose("Filter 1 field", netMargin.label);

        expect(screen.getByRole("button", { name: "Filter 1 period" })).toHaveAccessibleDescription("Quarterly");

        // The previous field does not support the default, but TTM is not what it would have been given.
        await choose("Sort period", "TTM");

        await choose("Sort by", netMargin.label);

        expect(screen.getByRole("button", { name: "Sort period" })).toHaveAccessibleDescription("TTM");
    });

    it("allows running with empty conditions (omitting filters) and shows 'Use this in code' with Exports handoff", async () => {
        const onOpenExports = vi.fn();

        const { request } = setup({
            fields: fixtureFields,
            initialDraft: {
                ...draft,
                basis: "ttm",
                columns: [
                    { field: revenue.key, id: "col-rev" },
                    { basis: "annual", field: netMargin.key, id: "col-margin" },
                ],
                filters: [],
                sort: { direction: "asc", field: "cik" },
            },
            onOpenExports,
        });

        await screen.findByRole("button", { name: "Run screen" });

        fireEvent.click(screen.getByRole("button", { name: "Run screen" }));

        await waitFor(() => expect(request).toHaveBeenCalledTimes(1));

        const sent = request.mock.calls[0][0];

        expect(sent.operation).toBe("screenCompanies");

        if (sent.operation === "screenCompanies") {
            expect("filters" in sent.body).toBe(false);

            expect("where" in sent.body).toBe(false);
        }

        fireEvent.click(screen.getByRole("button", { name: "Use this in code" }));

        const panel = await screen.findByTestId("screen-code-panel");

        expect(within(panel).getByText(/POST \/v1\/screen \(curl\)/)).toBeInTheDocument();

        expect(within(panel).getByText(/POST \/v1\/screen \(Python SDK\)/)).toBeInTheDocument();

        expect(within(panel).getByText(/load_bulk\("metrics", path="metrics-latest.csv", format="csv", columns=\["is_total_revenue","ratio_net_margin_pct@annual"\]\)/)).toBeInTheDocument();

        expect(within(panel).getByText(/does not apply your screen filter conditions/i)).toBeInTheDocument();

        expect(within(panel).getByRole("link", { name: "Build your own screener" })).toHaveAttribute("href", "https://data.invinite.com/docs/own-screener");

        fireEvent.click(within(panel).getByRole("button", { name: "Open in Exports" }));

        expect(onOpenExports).toHaveBeenCalledWith({
            basis: "ttm",
            columns: "is_total_revenue,ratio_net_margin_pct@annual",
            exportDataset: "metrics",
            tab: "exports",
        });
    });
});
