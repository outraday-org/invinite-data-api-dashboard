// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ScreenBasis, ScreenDraft, ScreenField } from "@/lib/screen/screen-state";

import { ScreenView } from "@/components/screen/screen-view";
import { ApiRequestError } from "@/lib/api/errors";

type Props = Parameters<typeof ScreenView>[0];
type Fixture = Awaited<ReturnType<Props["adapter"]["request"]>>;

const gross: ScreenField = {
    key: "ratio_gross_margin_pct",
    kind: "ratio",
    operators: ["gte", "is_null", "between"],
    projectable: true,
    sortable: true,
    supported_bases: ["ttm", "annual", "quarterly"],
    unit: "pct",
};

const growth: ScreenField = {
    ...gross,
    key: "growth_total_revenue:qoq",
    kind: "growth",
    supported_bases: ["ttm", "quarterly"],
};

const sector: ScreenField = {
    ...gross,
    key: "sector",
    kind: "identity",
    operators: ["eq", "in"],
    projectable: false,
    sortable: false,
    unit: null,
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

function setup() {
    const catalog = vi.fn<Props["adapter"]["catalog"]>().mockImplementation(({ cursor }) => Promise.resolve(
        cursor === undefined
            ? { data: [gross], has_more: true, next_cursor: "fixture-fields-next" }
            : { data: [growth, sector], has_more: false, next_cursor: null },
    ));

    const request = vi.fn<Props["adapter"]["request"]>();

    const client = new QueryClient();

    render(
        <QueryClientProvider client={client}>
            <ScreenView
                adapter={{ catalog, request }}
                companyLink={row => <a href={`/fixture-companies/${row.cik}`}>{row.ticker ?? row.cik}</a>}
                initialDraft={draft}
                pageSize={2}
            />
        </QueryClientProvider>,
    );

    return { catalog, request };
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

        expect(screen.getByRole("columnheader", { name: "ratio_gross_margin_pct (pct)" })).toBeInTheDocument();

        expect(screen.getByRole("link", { name: "FIXZERO" })).toHaveAttribute("href", "/fixture-companies/1");

        fireEvent.click(screen.getByRole("button", { name: "Next" }));

        expect(await screen.findByRole("link", { name: "FIXPAGE2" })).toBeInTheDocument();

        const [first, second] = request.mock.calls.map(([input]) => input);

        expect(first.operation).toBe("screenCompanies");

        expect(first.query).toEqual({ limit: 2 });

        expect(second).toEqual({ ...first, query: { cursor: "fixture-screen-next", limit: 2 } });

        expect(screen.getByText("Page 2")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("tab", { name: "Catalog" }));

        expect(screen.getByRole("columnheader", { name: "Operators" })).toBeInTheDocument();

        expect(screen.getByText(growth.key)).toBeInTheDocument();

        expect(request).toHaveBeenCalledTimes(2);
    });

    it("resets on basis, field and operator edits and renders the corresponding controls", async () => {
        const { request } = setup();

        request.mockResolvedValue({ data: [company("FIX1", "1", 0)], next_cursor: "fixture-next" });

        await runScreen();

        fireEvent.click(await screen.findByRole("button", { name: "Next" }));

        expect(screen.getByText("Page 2")).toBeInTheDocument();

        await choose("Basis", "Annual");

        expect(screen.queryByText("Page 2")).not.toBeInTheDocument();

        await runScreen();

        expect(await screen.findByText("Page 1")).toBeInTheDocument();

        expect(screen.queryByRole("columnheader", { name: "growth_total_revenue:qoq (pct)" })).not.toBeInTheDocument();

        expect(request.mock.calls.at(-1)?.[0]).toMatchObject({ body: { basis: "annual", columns: [gross.key] }, operation: "screenCompanies", query: { limit: 2 } });

        await choose("Filter 1 field", "sector");

        expect(screen.queryByText("Page 1")).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("Filter 1 value"), { target: { value: "Technology" } });

        await runScreen();

        expect(await screen.findByText("Page 1")).toBeInTheDocument();

        expect(request.mock.calls.at(-1)?.[0]).toMatchObject({ body: { filters: [{ field: "sector", op: "eq", value: "Technology" }] } });

        await choose("Filter 1 operator", "In list");

        expect(screen.queryByText("Page 1")).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("Filter 1 values (comma separated)"), { target: { value: "Technology,Communication" } });

        await runScreen();

        expect(await screen.findByText("Page 1")).toBeInTheDocument();

        expect(request.mock.calls.at(-1)?.[0]).toMatchObject({
            body: { filters: [{ field: "sector", op: "in", value: ["Technology", "Communication"] }] },
            query: { limit: 2 },
        });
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

        fireEvent.change(await screen.findByLabelText("Companies (comma separated)"), { target: { value: "FIXA,FIXB" } });

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        expect(await screen.findByRole("link", { name: "FIXA" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        expect(await screen.findByText("Screen and Matrix require PRO")).toBeInTheDocument();

        const expected = {
            operation: "listMetricsMatrix",
            query: { basis: "ttm", company: "FIXA,FIXB", limit: 2, metrics: `${gross.key},${growth.key}` },
        };

        expect(request.mock.calls).toEqual([[expected], [expected]]);
    });
});
