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
    columns: [gross.key, growth.key],
    filters: [{ field: gross.key, operator: "gte", values: ["0"] }],
    includeDelisted: false,
    maxPeriodAgeMonths: 18,
    sort: "cik",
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
    initial: Partial<Pick<Props, "accountRevision" | "initialCompanies" | "initialDraft" | "initialTab" | "pageSize">> & {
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

        await choose("Basis", "Annual");

        // Draft edit keeps last applied results & Page 2, marks unapplied changes, sends zero extra requests.
        expect(screen.getByText("Page 2")).toBeInTheDocument();

        expect(screen.getByText("Unapplied changes")).toBeInTheDocument();

        expect(request).toHaveBeenCalledTimes(2);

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
            "Field", "Name", "Kind", "Value type", "Unit", "Bases", "Operators", "Time basis", "Coverage",
        ]);

        const row = within(screen.getByRole("row", { name: /^ratio_gross_margin_pct / }));

        expect(row.getByRole("cell", { name: "Gross Margin %" })).toBeInTheDocument();

        expect(row.getByRole("cell", { name: gross.key })).toBeInTheDocument();

        expect(catalog).toHaveBeenCalledTimes(2);

        expect(request).not.toHaveBeenCalled();
    });

    it("shows selected field names in each picker and still searches by exact metric ID", async () => {
        const { catalog, request } = setup({ initialDraft: { ...draft, columns: [gross.key] } });

        const columns = await screen.findByRole("button", { name: "Columns" });

        expect(columns).toHaveAccessibleDescription("Gross Margin %");

        expect(screen.getByRole("button", { name: "Filter 1 field" })).toHaveAccessibleDescription("Gross Margin %");

        fireEvent.click(columns);

        fireEvent.change(await screen.findByRole("textbox", { name: "Search Columns" }), { target: { value: growth.key } });

        fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Total Revenue Growth % (QoQ)" }));

        expect(columns).toHaveAccessibleDescription("2 selected");

        fireEvent.click(columns);

        fireEvent.click(screen.getByRole("tab", { name: "Matrix" }));

        const metrics = screen.getByRole("button", { name: "Metrics" });

        expect(metrics).toHaveAccessibleDescription("Gross Margin %");

        fireEvent.click(metrics);

        expect(await screen.findByRole("menuitemcheckbox", { name: "Gross Margin %" })).toBeInTheDocument();

        expect(catalog).toHaveBeenCalledTimes(2);

        expect(request).not.toHaveBeenCalled();
    });

    it.each([
        ["screen", "Columns", "Choose columns"],
        ["matrix", "Metrics", "Choose metrics"],
    ] as const)("keeps an unavailable %s metric named and removable", async (initialTab, picker, placeholder) => {
        const { request } = setup({ initialDraft: { ...draft, basis: "annual", columns: [growth.key] }, initialTab });

        const button = await screen.findByRole("button", { name: picker });

        const unavailable = "Total Revenue Growth % (QoQ) (unavailable for this basis)";

        expect(button).toHaveAccessibleDescription(unavailable);

        fireEvent.click(button);

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: unavailable }));

        expect(button).toHaveAccessibleDescription(placeholder);

        expect(screen.queryByRole("menuitemcheckbox", { name: unavailable })).not.toBeInTheDocument();

        expect(request).not.toHaveBeenCalled();
    });

    it("keeps a named filter visible but invalid until an incompatible basis selection is repaired", async () => {
        const { request } = setup({
            initialDraft: { ...draft, filters: [{ field: growth.key, operator: "gte", values: ["0"] }] },
        });

        await screen.findByRole("button", { name: "Run screen" });

        await choose("Basis", "Annual");

        expect(screen.getByRole("button", { name: "Filter 1 field" })).toHaveAccessibleDescription("Total Revenue Growth % (QoQ) (unavailable for this basis)");

        await runScreen();

        expect(screen.getByRole("alert")).toHaveTextContent("Filter 1 is unavailable for this basis.");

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
        const { request } = setup();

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

        await choose("Basis", "Annual");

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

        expect(await screen.findByText("Screen and Matrix require PRO")).toBeInTheDocument();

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

        const date = screen.getByLabelText("As of");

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

        const fields = [eps, country, spac, listed, sic, pe, pb];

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
                initialDraft: { ...draft, columns: [eps.key, pe.key, country.key, spac.key, listed.key], filters: [{ field: eps.key, operator: "gte", values: ["1"] }] },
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

        it("renders current and historical Screen and Matrix quality markers, combined flags, unknown values, keyboard labels, numeric export, unentitled 403 and post-listing links", async () => {
            const { request } = setup({
                fields,
                initialCompanies: "VISA,NEWCO",
                initialDraft: { ...draft, asOf: "2026-06-30", columns: [eps.key, pe.key], filters: [{ field: eps.key, operator: "gte", values: ["1"] }] },
            });

            const rows = [
                {
                    ...company("VISA", "1"),
                    identity_as_of: "filing" as const,
                    value_flags: {
                        [eps.key]: ["class_a", "quality_estimated"],
                        [pe.key]: ["provisional_close", "quality_calculated"],
                    },
                    values: { [eps.key]: 8.2, [pe.key]: 28.4 },
                },
                {
                    ...company("NEWCO", "2"),
                    identity_as_of: "current" as const,
                    value_flags: {
                        [eps.key]: ["quality_unknown", "future_marker"],
                    },
                    values: { [eps.key]: 1.5, [pe.key]: 14.0 },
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

            expect(await screen.findByText("Screen and Matrix require PRO")).toBeInTheDocument();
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
                initialDraft: { ...draft, filters: [{ field: growth.key, operator: "gte", values: ["10"] }] },
            });

            request.mockResolvedValueOnce({ data: [company("FIXA", "1", 10)], next_cursor: "next-a" })
                .mockResolvedValueOnce({ data: [company("FIXA2", "2", 20)], next_cursor: null });

            await screen.findByRole("button", { name: "Run screen" });

            fireEvent.click(screen.getByRole("button", { name: "Advanced" }));

            await runScreen();

            expect(await screen.findByRole("link", { name: "FIXA" })).toBeInTheDocument();

            expect(request).toHaveBeenCalledTimes(1);

            // Switch basis to Annual: growth is unavailable in Group 1 -> Filter 1
            await choose("Basis", "Annual");

            expect(screen.getByRole("note")).toHaveTextContent("Group 1 → Filter 1");

            expect(screen.getByText("Unapplied changes")).toBeInTheDocument();

            // Locally invalid Run keeps FIXA visible and sends zero extra requests
            await runScreen();

            expect(screen.getByRole("alert")).toHaveTextContent("Group 1 → Filter 1 is unavailable for this basis.");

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

            expect(await screen.findByText("Screen request failed")).toBeInTheDocument();
        });
    });
});
