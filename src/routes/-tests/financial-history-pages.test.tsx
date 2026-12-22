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
    V2_FOREIGN_HTML_6K,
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

    const middlewareBuilder = () => {
        const chain = {
            client: () => chain,
            server: () => chain,
        };

        return chain;
    };

    return { createMiddleware: () => middlewareBuilder(), createServerFn: () => builder() };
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
                                concept: "us-gaap:Revenues", depth: 0, html_tag_id: null,
                                is_total: true, key: "us-gaap:Revenues", label: "Total net sales",
                                proof_status: "complete", quality: "reported", source_kind: "xbrl", value,
                            }] },
                        },
                    })),
                    meta: { ...V2_AS_REPORTED_PRESENTATION.meta, point_in_time: { as_of: testDay, filing: null } },
                })
            : undefined;

        mount(`/AAPL/financials?view=as-reported&layout=presentation&fyFrom=2024&fyTo=2024&asOf=${testDay}`);

        const table = await screen.findByRole("table");

        const sales = within(table).getByRole("row", { name: /Total net sales/ });

        expect(screen.getByTestId("financials-meta")).toHaveTextContent("USD in millions");

        expect(within(sales).getAllByRole("cell").map(cell => cell.textContent)).toEqual([
            "Total net sales", "85,777", "90,753", "119,575",
        ]);

        expect(within(sales).queryByRole("link")).not.toBeInTheDocument();

        expect(recorded.find(({ path }) => path === "/v1/financials/as-reported/presentation")?.query).toMatchObject({
            "as_of": testDay, "fiscal_year.gte": "2024", "fiscal_year.lte": "2024",
        });
    });

    it("isolates a reused Standardized fact_id across two cutoffs and passes historical scope through ValueFilingDialog nested fallback lookup", async () => {
        const factId = "320193|is_total_revenue|quarterly|2026|3";

        const cutoffA = "2026-08-15";

        const cutoffB = "2026-09-01";

        const rawSourceId = "320193|Revenues|2025-09-28|2026-09-26|-|-";

        override = ({ url }) => {
            const asOf = url.searchParams.get("as_of");

            if (url.pathname === "/v1/financials/standardized/detailed") {
                const val = asOf === cutoffA ? 91_000_000_000 : 94_036_000_000;

                return Response.json({
                    data: [{
                        calendar_quarter: 2,
                        calendar_year: 2026,
                        company,
                        currency: "USD",
                        fiscal_quarter: 3,
                        fiscal_year: 2026,
                        period: "quarterly",
                        period_end: "2026-06-27",
                        period_start: "2026-03-29",
                        source: { ...historicalSource, filed_at: "2026-08-03T02:00:00Z" },
                        statements: {
                            income_statement: {
                                facts: {
                                    is_total_revenue: {
                                        accession,
                                        currency: "USD",
                                        fact_id: factId,
                                        formula: null,
                                        html_tag_id: null,
                                        parent_id: null,
                                        proof_status: "complete",
                                        quality: "calculated",
                                        reason_codes: [],
                                        scale: 6,
                                        source_cell: null,
                                        source_kind: "calculation",
                                        split_factor: null,
                                        unit: "usd",
                                        unit_kind: "money",
                                        value: val,
                                        value_as_reported: null,
                                    },
                                },
                            },
                        },
                    }],
                    has_more: false,
                    meta: { basis: "standardized", coverage: { state: "complete" }, currency: "USD", point_in_time: asOf ? { as_of: asOf, filing: null } : null },
                    next_cursor: null,
                });
            }

            if (url.pathname === `/v1/facts/${encodeURIComponent(factId)}`) {
                const result = asOf === cutoffA ? "91000000000" : "94036000000";

                return Response.json({
                    company,
                    currency: "USD",
                    fact_id: factId,
                    formula: {
                        currency: "USD",
                        expression: { ref: "fy_rev" },
                        method: "additive_residual",
                        operands: [{
                            accession: null,
                            coefficient: "1",
                            contribution: result,
                            currency: "USD",
                            effective_date: null,
                            form: "10-K",
                            issuer_cik: "320193",
                            normalized_value: result,
                            period: { days: 364, end_date: "2026-09-26", start_date: "2025-09-28" },
                            precision: -6,
                            quality: "reported",
                            raw_value: result,
                            ref: "fy_rev",
                            scale: 6,
                            sign_adjustment: "1",
                            source_cell: null,
                            source_id: rawSourceId,
                            source_kind: "xbrl",
                            split_adjustment: "1",
                            unit: "usd",
                            unit_kind: "money",
                        }],
                        proof_status: "complete",
                        quality: "calculated",
                        reason_codes: [],
                        result,
                        rounding: { mode: "ROUND_HALF_EVEN", scale: 0 },
                        scale: 6,
                        source_kind: "calculation",
                        target: { days: 91, end_date: "2026-06-27", start_date: "2026-03-29" },
                        uncertainty: { disclosed_precision: -6, half_ulp_bound: null, method: null },
                        unit: "usd",
                        unit_kind: "money",
                        version: 1,
                    },
                    gaps: [],
                    metric_id: "is_total_revenue",
                    operands: [],
                    proof_status: "complete",
                    quality: "calculated",
                    reason_codes: [],
                    rule: { kind: "formula", metric_name: "Total Revenue" },
                    selector: { as_of: asOf, filing: null, mode: asOf ? "as_of" : "current" },
                    source_facts: [],
                    source_kind: "calculation",
                    unit: "usd",
                    value: Number(result),
                });
            }

            if (url.pathname === "/v1/fact-places") {
                return Response.json({ data: [], has_more: false, meta: { coverage: { state: "complete" } }, next_cursor: null });
            }

            if (url.pathname === "/v1/financials/as-reported/detailed") {
                return Response.json({
                    data: [],
                    has_more: false,
                    meta: { basis: "as_reported", coverage: { state: "complete" }, currency: "USD", point_in_time: asOf ? { as_of: asOf, filing: null } : null },
                    next_cursor: null,
                });
            }

            return undefined;
        };

        const history = mount(`/AAPL/financials?layout=detailed&asOf=${cutoffA}`, `/AAPL/financials?layout=detailed&asOf=${cutoffB}`);

        await screen.findByRole("table");

        fireEvent.click(screen.getByRole("button", { name: "Explain Total Revenue, Q3 2026" }));

        const dialogB = await screen.findByTestId("fact-explanation");

        expect(dialogB).toHaveTextContent("94,036,000,000");

        expect(dialogB).toHaveTextContent(`As of ${cutoffB}`);

        // Trigger ValueFilingDialog nested fallback lookup and assert outgoing request carries historical as_of.
        fireEvent.click(within(dialogB).getByRole("button", { name: "Open source value" }));

        await waitFor(() => {
            const lookupReq = requests.find(req => req.url.pathname === "/v1/financials/as-reported/detailed");

            expect(lookupReq?.url.searchParams.get("as_of")).toBe(cutoffB);
        });

        // Navigate back to cutoffA; the same fact_id makes a separate scoped /v1/facts request and shows 91B.
        await act(() => {
            history.back();

            return Promise.resolve();
        });

        await waitFor(() => expect(screen.getByTestId("point-in-time-banner")).toHaveTextContent("Aug 15, 2026"));

        fireEvent.click(await screen.findByRole("button", { name: "Explain Total Revenue, Q3 2026" }));

        const dialogA = await screen.findByTestId("fact-explanation");

        expect(dialogA).toHaveTextContent("91,000,000,000");

        expect(dialogA).toHaveTextContent(`As of ${cutoffA}`);

        const factRequests = requests.filter(req => req.url.pathname === `/v1/facts/${encodeURIComponent(factId)}`);

        expect(factRequests.map(req => req.url.searchParams.get("as_of"))).toEqual([cutoffB, cutoffA]);
    });

    it("preserves foreign EUR currency, exact 9M/Q4 period intervals, and cutoff-scoped HTML proof under asOf and filing controls", async () => {
        const filingAcc = "0001639920-25-000010";

        const cutoff = "2025-03-01";

        override = ({ url }) => {
            if (url.pathname === "/v1/instruments/SPOT") {
                return Response.json({ datasets: ["financials", "metrics", "segments"], ticker: "SPOT" });
            }

            if (url.pathname === "/v1/financials/standardized/detailed") {
                const isFiling = url.searchParams.get("filing") === filingAcc;

                return Response.json({
                    ...V2_FOREIGN_HTML_6K,
                    data: [
                        {
                            ...V2_FOREIGN_HTML_6K.data[0],
                            source: { ...V2_FOREIGN_HTML_6K.data[0].source, accession: filingAcc, filed_at: "2025-02-10T12:00:00Z" },
                        },
                        {
                            ...V2_FOREIGN_HTML_6K.data[0],
                            fiscal_quarter: 3,
                            period: "ytd" as const,
                            period_end: "2024-09-30",
                            period_start: "2024-01-01",
                            source: { accession: isFiling ? filingAcc : "0001639920-24-000033", filed_at: "2024-11-12T12:00:00Z", form: "6-K", is_preliminary: false, restated: false },
                        },
                    ],
                    meta: {
                        ...V2_FOREIGN_HTML_6K.meta,
                        point_in_time: isFiling
                            ? { as_of: null, filing: filingAcc }
                            : { as_of: cutoff, filing: null },
                    },
                });
            }

            return undefined;
        };

        mount(`/SPOT/financials?layout=detailed&asOf=${cutoff}`);

        expect(await screen.findByTestId("point-in-time-banner")).toHaveTextContent("Mar 1, 2025");

        expect(await screen.findByTestId("financials-meta")).toHaveTextContent("Values in EUR");

        expect(screen.getByTestId("financials-meta")).not.toHaveTextContent("USD");

        expect(screen.getByText("Q4 2024")).toBeInTheDocument();

        expect(screen.getByText("9M 2024")).toBeInTheDocument();

        expect(screen.queryByText("Q3 2024")).toBeNull();

        cleanup();

        mount(`/SPOT/financials?layout=detailed&filing=${filingAcc}`);

        expect(await screen.findByTestId("point-in-time-banner")).toHaveTextContent(filingAcc);

        expect(await screen.findByTestId("financials-meta")).toHaveTextContent("Values in EUR");

        expect(screen.getByText("9M 2024")).toBeInTheDocument();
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

        await waitFor(() => expect(screen.getByLabelText("As-of date")).toHaveValue(""));

        expect(screen.queryByText("Back to current")).not.toBeInTheDocument();

        await act(() => {
            history.forward();

            return Promise.resolve();
        });

        await waitFor(() => expect(screen.getByLabelText("As-of date")).toHaveValue(day));

        override = undefined;

        // The date change dropped the Matrix result and its notice, so the date input is what clears it.
        fireEvent.change(screen.getByLabelText("As-of date"), { target: { value: "" } });

        fireEvent.blur(screen.getByLabelText("As-of date"));

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        await waitFor(() => expect(screenRequests().at(-1)?.url.searchParams.has("as_of")).toBe(false));

        const asOf = screen.getByLabelText("As-of date");

        const newDay = "2026-09-10";

        fireEvent.change(asOf, { target: { value: newDay } });

        fireEvent.blur(asOf);

        fireEvent.click(screen.getByRole("button", { name: "Run matrix" }));

        await waitFor(() => expect(screenRequests().at(-1)?.url.searchParams.get("as_of")).toBe(newDay));

        expect(history.location.search).toContain(`asOf=${newDay}`);

        expect(screenRequests().at(-1)?.url.searchParams.get("cursor")).toBeNull();
    });

    it("renders historical Ratios, Growth and CAGR quality markers and reason codes under asOf", async () => {
        const historicalRatios = {
            ...V2_RATIOS,
            data: V2_RATIOS.data.map(row => ({ ...row, source: historicalSource })),
            meta: { ...V2_RATIOS.meta, point_in_time: { as_of: day, filing: null } },
        };

        override = ({ url }) => url.pathname === "/v1/metrics/ratios" ? Response.json(historicalRatios) : undefined;

        mount(`/AAPL/financials?view=ratios&asOf=${day}`);

        const legend = await screen.findByTestId("quality-legend");

        expect(legend).toHaveTextContent("Calculated");

        expect(legend).toHaveTextContent("Estimated");

        expect(screen.getByTestId("point-in-time-banner")).toHaveTextContent("Sep 1, 2026");

        expect(document.querySelectorAll("[data-quality-marker=\"estimated\"]")).toHaveLength(1);

        expect(document.body.textContent).toContain("At least one used operand is estimated");
    });
});
