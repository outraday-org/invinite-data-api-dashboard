// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RequestMeta } from "@/lib/api/request-meta";

import { cliOf, curlOf } from "@/lib/api/request-meta";
import {
    FINANCIAL_FILINGS,
    V2_AS_REPORTED_PRESENTATION,
    V2_AS_REPORTED_SUMMARY,
    V2_CAGR_CALCULATIONS,
    V2_GROWTH,
    V2_RATIOS,
    V2_SEGMENTS,
    V2_SEGMENTS_DETAILED,
    V2_STANDARDIZED,
} from "@/lib/financials/v2-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { Route as FinancialsRoute } from "@/routes/$ticker/financials/index";
import { Route as ScreenRoute } from "@/routes/screen";

const { downloadJson, recorded } = vi.hoisted(() => ({ downloadJson: vi.fn(), recorded: [] as Array<RequestMeta> }));

vi.mock("@/lib/export", async importOriginal => ({ ...await importOriginal<object>(), downloadJson }));

vi.mock("@/lib/env", () => ({ env: { INVINITE_DATA_API_URL: "https://history.mock" } }));

vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => new Request("https://dashboard.test/rpc") }));

vi.mock("@tanstack/react-start", async () => {
    const { recordApiRequests } = await import("@/lib/api/client.server");

    const builder = (validator?: { parse: (data: unknown) => unknown }) => ({
        handler: (handler: (request: { data: unknown }) => unknown) =>
            (request: { data: unknown }) => Promise.resolve().then(() => recordApiRequests(recorded, () =>
                handler({ data: validator ? validator.parse(request.data) : request.data }))),
        inputValidator: (next: { parse: (data: unknown) => unknown }) => builder(next),
    });

    return { createServerFn: () => builder() };
});

const day = "2026-09-01";

const accession = "0000320193-26-000052";

const historicalSource = { accession, filed_at: "2026-08-03T02:00:00Z", form: "10-Q", is_preliminary: false };

const company = { cik: "0000320193", ticker: "AAPL" };

const statementsAndMetrics = {
    "/v1/financials/as-reported": V2_AS_REPORTED_SUMMARY,
    "/v1/financials/standardized": V2_STANDARDIZED,
    "/v1/metrics/cagr": V2_CAGR_CALCULATIONS,
    "/v1/metrics/growth": V2_GROWTH,
    "/v1/metrics/ratios": V2_RATIOS,
    "/v1/segments": V2_SEGMENTS,
    "/v1/segments/detailed": V2_SEGMENTS_DETAILED,
};

const catalog = {
    data: [{
        key: "is_total_revenue", kind: "flow", operators: ["gt"], projectable: true, sortable: true, supported_bases: ["ttm"], unit: "USD",
    }],
    has_more: false,
    next_cursor: null,
};

const cases = [
    { label: "Standardized", path: "/v1/financials/standardized", search: "layout=summary" },
    { label: "As reported", path: "/v1/financials/as-reported", search: "view=as-reported&layout=summary" },
    { label: "Ratios", path: "/v1/metrics/ratios", search: "view=ratios" },
    { label: "Growth", path: "/v1/metrics/growth", search: "view=growth" },
    { label: "CAGR", path: "/v1/metrics/cagr", search: "view=cagr" },
    { label: "Segments", path: "/v1/segments", search: "view=segments" },
    { label: "Segments Detailed", path: "/v1/segments/detailed", search: "view=segments&layout=detailed" },
] as const;

const root = createRootRoute();

const tickerRoute = createRoute({ getParentRoute: () => root, path: "$ticker" });

const financials = FinancialsRoute.update({ getParentRoute: () => tickerRoute, id: "/financials/", path: "/financials/" } as never);

const screening = ScreenRoute.update({ getParentRoute: () => root, id: "/screen", path: "/screen" } as never);

const tree = root.addChildren([tickerRoute.addChildren([financials]), screening]);

type SentRequest = { body: unknown; method: string; url: URL };

let requests: Array<SentRequest>;

let override: ((request: SentRequest) => Response | undefined) | undefined;

let queryClient: QueryClient;

function mount(...entries: Array<string>) {
    const history = createMemoryHistory({ initialEntries: entries });

    const router = createRouter({ history, routeTree: tree });

    queryClient = new QueryClient();

    render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>);

    return history;
}

function financeRequests() {
    return requests.filter(({ url }) => url.pathname in statementsAndMetrics);
}

function screenRequests() {
    return requests.filter(({ url }) => ["/v1/metrics/matrix", "/v1/screen"].includes(url.pathname));
}

function describedHistory() {
    return screen.findByTestId("point-in-time-banner");
}

function apiFixture({ body, url }: SentRequest) {
    const asOf = url.searchParams.get("as_of");

    const filing = url.searchParams.get("filing");

    const cursor = url.searchParams.get("cursor");

    switch (url.pathname) {
        case "/v1/catalog/screen-fields": return Response.json(catalog);
        case "/v1/financials/filings": return Response.json({ ...FINANCIAL_FILINGS, has_more: false, next_cursor: null });
        case "/v1/instruments/AAPL": return Response.json({ datasets: ["financials", "metrics", "segments"], ticker: "AAPL" });
        case "/v1/me": return Response.json({ plan: "pro" });
        case "/v1/metrics/matrix":
        case "/v1/screen": {
            const screenDay = body && typeof body === "object" && "as_of" in body ? body.as_of : asOf;

            return Response.json({
                data: [{
                    basis: "ttm", company: cursor ? { cik: "0000320194", ticker: "SYNTH2" } : company, currency: "USD",
                    ...(screenDay ? { identity_as_of: cursor ? "current" : "filing" } : {}),
                    period_end: "2026-06-27", values: { is_total_revenue: screenDay ? 12 : 44 },
                }],
                has_more: cursor === null,
                meta: {
                    coverage: { state: screenDay ? "partial" : "complete" },
                    ...(url.pathname === "/v1/screen"
                        ? { universe: { as_of: screenDay ?? "2026-09-02", rows: 2 } }
                        : screenDay ? { point_in_time: { as_of: screenDay, filing: null } } : {}),
                },
                next_cursor: cursor === null ? "screen-next" : null,
            });
        }
        default: {
            const fixture = Object.entries(statementsAndMetrics).find(([path]) => path === url.pathname)?.[1];

            if (!fixture) throw new Error(`Unexpected offline request: ${url.pathname}`);

            const historical = Boolean(asOf || filing);

            const source = { ...historicalSource, accession: filing ?? accession };

            const sourcePage = fixture.data.map(row => ({ ...row, ...(historical ? { source: { ...("source" in row ? row.source : {}), ...source } } : {}) }));

            const more = url.pathname === "/v1/metrics/ratios" && cursor === null;

            return Response.json({
                ...fixture,
                data: sourcePage,
                has_more: more,
                meta: { ...fixture.meta, point_in_time: historical ? { as_of: asOf, filing } : null },
                next_cursor: more ? "ratio-next" : null,
            }, { headers: { "X-Credits-Charged": "1" } });
        }
    }
}

beforeEach(() => {
    requests = [];

    override = undefined;

    downloadJson.mockClear();

    recorded.length = 0;

    useApiKeyStore.setState({ apiKey: "fixture-token", apiKeyUpdatedAt: 1, hasHydrated: true });

    vi.stubGlobal("fetch", async (input: Request) => {
        const url = new URL(input.url);

        if (url.hostname !== "history.mock") throw new Error(`Offline test blocked ${url.origin}`);

        const request: SentRequest = { body: input.method === "POST" ? await input.json() : undefined, method: input.method, url };

        requests.push(request);

        return override?.(request) ?? apiFixture(request);
    });
});

afterEach(() => {
    cleanup();

    queryClient.clear();

    vi.unstubAllGlobals();
});

describe("Financials historical route", () => {
    it.each(cases)("$label sends date and filing on separate cache keys via the mounted route", async ({ path, search }) => {
        const prefix = `/AAPL/financials?${search}`;

        const history = mount(`${prefix}&asOf=${day}`, `${prefix}&filing=${accession}`);

        expect(await describedHistory()).toHaveTextContent(accession);

        await screen.findByRole("table");

        const [pinned] = financeRequests();

        expect(pinned.url.pathname).toBe(path);

        expect(pinned.url.searchParams.get("filing")).toBe(accession);

        expect(pinned.url.searchParams.get("as_of")).toBeNull();

        await act(() => {
            history.back();

            return Promise.resolve();
        });

        await waitFor(() => expect(screen.getByTestId("point-in-time-banner")).toHaveTextContent("Sep 1, 2026"));

        await screen.findByRole("table");

        const dated = financeRequests().at(-1)!;

        expect(dated.url.pathname).toBe(path);

        expect(dated.url.searchParams.get("as_of")).toBe(day);

        expect(dated.url.searchParams.get("filing")).toBeNull();

        expect(queryClient.getQueryCache().getAll().some(query => query.queryKey.includes(day))).toBe(true);

        expect(queryClient.getQueryCache().getAll().some(query => query.queryKey.includes(accession))).toBe(true);

        if (path === "/v1/metrics/cagr") {
            expect(dated.url.searchParams.get("period")).toBe("annual");

            expect(dated.url.searchParams.get("expand")).toBe("calculations");

            expect(screen.getByText("Missing (5Y CAGR)")).toBeInTheDocument();
        }

        await act(() => {
            history.forward();

            return Promise.resolve();
        });

        await waitFor(() => expect(screen.getByTestId("point-in-time-banner")).toHaveTextContent(accession));
    });

    it("keeps the cutoff in charts, JSON downloads, the request inspector and subsequent pages", async () => {
        const history = mount(`/AAPL/financials?view=ratios&asOf=${day}`);

        await screen.findByRole("table");

        expect(screen.getAllByTitle(/10-Q · Aug 2, 2026/).length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole("button", { name: "Chart To Equity · Leverage" }));

        const chart = await screen.findByRole("dialog");

        expect(chart).toHaveTextContent("As filed on or before Sep 1, 2026 (New York)");

        fireEvent.click(within(chart).getByRole("button", { name: "Close" }));

        fireEvent.click(await screen.findByRole("button", { name: "Export" }));

        fireEvent.click(await screen.findByRole("menuitem", { name: "JSON (.json)" }));

        expect(downloadJson.mock.calls[0]?.[0]).toEqual(expect.arrayContaining([
            expect.objectContaining({ selection: { as_of: day }, source: expect.objectContaining({ accession }) }),
        ]));

        fireEvent.click(screen.getByRole("button", { name: /Load older periods/ }));

        await waitFor(() => expect(financeRequests().at(-1)?.url.searchParams.get("cursor")).toBe("ratio-next"));

        expect(financeRequests().at(-1)?.url.searchParams.get("as_of")).toBe(day);

        const descriptor = recorded.find(request => request.path === "/v1/metrics/ratios");

        expect(descriptor?.query).toMatchObject({ as_of: day });

        expect(curlOf("https://history.mock", descriptor!)).toContain(`as_of=${day}`);

        expect(cliOf(descriptor!)).toContain(`--as-of ${day}`);

        fireEvent.change(screen.getByLabelText("From filing"), { target: { value: accession.replaceAll("-", "") } });

        fireEvent.click(screen.getByRole("button", { name: "Apply filing" }));

        await waitFor(() => expect(financeRequests().at(-1)?.url.searchParams.get("filing")).toBe(accession));

        expect(history.location.search).not.toContain("asOf");

        expect(financeRequests().at(-1)?.url.searchParams.get("cursor")).toBeNull();

        fireEvent.click(screen.getByRole("tab", { name: "Segments" }));

        await waitFor(() => expect(financeRequests().at(-1)?.url.pathname).toBe("/v1/segments"));

        fireEvent.click(screen.getByRole("button", { name: /Detailed/ }));

        await waitFor(() => expect(financeRequests().at(-1)?.url.pathname).toBe("/v1/segments/detailed"));

        expect(financeRequests().at(-1)?.url.searchParams.get("filing")).toBe(accession);

        fireEvent.click(screen.getByRole("button", { name: "Annual" }));

        await waitFor(() => expect(financeRequests().at(-1)?.url.searchParams.get("period")).toBe("annual"));

        expect(financeRequests().at(-1)?.url.searchParams.get("filing")).toBe(accession);

        fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));

        await waitFor(() => expect(financeRequests().at(-1)?.url.searchParams.has("filing")).toBe(false));

        expect(history.location.search).not.toContain("filing");

        expect(screen.queryByTestId("point-in-time-banner")).not.toBeInTheDocument();
    });

    it("rejects a response with the right date but a source first filed after the cutoff", async () => {
        override = ({ url }) => url.pathname === "/v1/metrics/ratios"
            ? Response.json({
                    ...V2_RATIOS, data: V2_RATIOS.data.map(row => ({ ...row, source: { ...historicalSource, filed_at: "2026-09-02T04:00:00Z" } })),
                    meta: { point_in_time: { as_of: day, filing: null } },
                })
            : undefined;

        mount(`/AAPL/financials?view=ratios&asOf=${day}`);

        expect(await screen.findByText(/did not confirm the requested historical selection/)).toBeInTheDocument();

        expect(screen.queryByRole("table")).not.toBeInTheDocument();

        expect(await describedHistory()).toHaveTextContent("Sep 1, 2026");
    });

    it("renders the three AAPL FY2024 sales values without HTML anchors at the reported cutoff", async () => {
        const testDay = "2024-10-23";

        const quarters = [
            { accession: "0000320193-24-000081", end: "2024-06-29", filed: "2024-08-02", quarter: 3, value: 85_777_000_000 },
            { accession: "0000320193-24-000069", end: "2024-03-30", filed: "2024-05-03", quarter: 2, value: 90_753_000_000 },
            { accession: "0000320193-24-000006", end: "2023-12-30", filed: "2024-02-02", quarter: 1, value: 119_575_000_000 },
        ];

        override = ({ url }) => url.pathname === "/v1/financials/as-reported/presentation"
            ? Response.json({
                    ...V2_AS_REPORTED_PRESENTATION,
                    data: quarters.map(({ accession: sourceAccession, end, filed, quarter, value }) => ({
                        ...V2_AS_REPORTED_PRESENTATION.data[0],
                        fiscal_quarter: quarter,
                        fiscal_year: 2024,
                        period_end: end,
                        source: { ...historicalSource, accession: sourceAccession, filed_at: filed },
                        statements: {
                            income_statement: { facts: [{
                                concept: "us-gaap:Revenues", depth: 0, derived: false, html_tag_id: null,
                                is_total: true, key: "us-gaap:Revenues", label: "Total net sales", value,
                            }] },
                        },
                    })),
                    meta: { ...V2_AS_REPORTED_PRESENTATION.meta, point_in_time: { as_of: testDay, filing: null } },
                })
            : undefined;

        mount(`/AAPL/financials?view=as-reported&layout=presentation&fyFrom=2024&fyTo=2024&asOf=${testDay}`);

        const table = await screen.findByRole("table");

        const sales = within(table).getByRole("row", { name: /Total net sales/ });

        expect(within(sales).getAllByRole("cell").map(cell => cell.textContent)).toEqual([
            "Total net sales", "85.78 B", "90.75 B", "119.58 B",
        ]);

        expect(within(sales).queryByRole("link")).not.toBeInTheDocument();

        expect(recorded.find(({ path }) => path === "/v1/financials/as-reported/presentation")?.query).toMatchObject({
            "as_of": testDay, "fiscal_year.gte": "2024", "fiscal_year.lte": "2024",
        });
    });
});

describe("Screen and Matrix historical route", () => {
    it("keeps date in Screen POST bodies and Matrix GET queries, resets the cursor and prevents current fallback", async () => {
        const history = mount("/screen?tab=matrix", `/screen?asOf=${day}`);

        fireEvent.click(await screen.findByRole("button", { name: "Run screen" }));

        expect(await screen.findByText("At filing")).toBeInTheDocument();

        expect(screen.getByText("Historical coverage is incomplete")).toBeInTheDocument();

        const [screenPost] = screenRequests();

        expect(screenPost.method).toBe("POST");

        expect(screenPost.body).toMatchObject({ as_of: day });

        expect(screenPost.url.searchParams.has("as_of")).toBe(false);

        fireEvent.click(screen.getByRole("button", { name: "Next" }));

        expect(await screen.findByText("SYNTH2")).toBeInTheDocument();

        const screenPage = screenRequests().at(-1)!;

        expect(screenPage.body).toEqual(screenPost.body);

        expect(screenPage.url.searchParams.get("cursor")).toBe("screen-next");

        const request = recorded.find(entry => entry.path === "/v1/screen");

        expect(request?.body).toMatchObject({ as_of: day });

        expect(curlOf("https://history.mock", request!)).toContain(`"as_of":"${day}"`);

        fireEvent.click(screen.getByRole("tab", { name: "Matrix" }));

        await waitFor(() => expect(history.location.search).toContain("tab=matrix"));

        expect(history.location.search).toContain(`asOf=${day}`);

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        expect(await screen.findByText("At filing")).toBeInTheDocument();

        const matrixPage = screenRequests().at(-1)!;

        expect(matrixPage.body).toBeUndefined();

        expect(matrixPage.method).toBe("GET");

        expect(matrixPage.url.searchParams.get("as_of")).toBe(day);

        expect(matrixPage.url.searchParams.get("cursor")).toBeNull();

        fireEvent.click(await screen.findByRole("button", { name: "Export" }));

        fireEvent.click(await screen.findByRole("menuitem", { name: "JSON (.json)" }));

        expect(downloadJson.mock.calls[0]?.[0]).toEqual([
            expect.objectContaining({ identity_as_of: "filing", selection: { as_of: day }, values: { is_total_revenue: 12 } }),
        ]);

        override = ({ url }) => url.pathname === "/v1/metrics/matrix" ? Response.json({ data: [{ company }], meta: {}, next_cursor: null }) : undefined;

        fireEvent.click(screen.getByRole("button", { name: "Next" }));

        expect(await screen.findByText(/did not confirm the requested historical selection/)).toBeInTheDocument();

        expect(screen.queryByRole("link", { name: "AAPL" })).not.toBeInTheDocument();

        await act(() => {
            history.back();

            return Promise.resolve();
        });

        await waitFor(() => expect(screen.getByLabelText("As of")).toHaveValue(""));

        expect(screen.queryByText("Back to current")).not.toBeInTheDocument();

        await act(() => {
            history.forward();

            return Promise.resolve();
        });

        await waitFor(() => expect(screen.getByLabelText("As of")).toHaveValue(day));

        override = undefined;

        fireEvent.click(screen.getByRole("button", { name: "Back to current" }));

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        await waitFor(() => expect(screenRequests().at(-1)?.url.searchParams.has("as_of")).toBe(false));

        const asOf = screen.getByLabelText("As of");

        const newDay = "2026-09-10";

        fireEvent.change(asOf, { target: { value: newDay } });

        fireEvent.blur(asOf);

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        await waitFor(() => expect(screenRequests().at(-1)?.url.searchParams.get("as_of")).toBe(newDay));

        expect(history.location.search).toContain(`asOf=${newDay}`);

        expect(screenRequests().at(-1)?.url.searchParams.get("cursor")).toBeNull();
    });
});
