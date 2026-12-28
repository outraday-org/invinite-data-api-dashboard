import { afterEach, describe, expect, it, vi } from "vitest";

import type { RequestMeta } from "./request-meta";

const mocks = vi.hoisted(() => ({ request: new Request("https://dashboard.test/rpc") }));

vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => mocks.request }));

vi.mock("../env", () => ({ env: { INVINITE_DATA_API_URL: "https://api.example.test" } }));

vi.mock("@tanstack/react-start", () => {
    const builder = (validator?: { parse: (data: unknown) => unknown }) => ({
        handler: (handler: (request: { data: unknown }) => unknown) =>
            (request: { data: unknown }) => Promise.resolve().then(() => handler({ data: validator ? validator.parse(request.data) : request.data })),
        inputValidator: (next: { parse: (data: unknown) => unknown }) => builder(next),
    });

    return { createServerFn: () => builder() };
});

const { recordApiRequests } = await import("./client.server");

const { getScreenFieldPage, getScreenMatrixPage, getScreenPage } = await import("./server-functions-screen");

const body = {
    basis: "ttm" as const,
    columns: ["is_total_revenue"],
    filters: [
        { field: "sector", op: "eq" as const, value: "Investor's example" },
        { field: "sic", op: "eq" as const, value: "0010" },
        { field: "is_total_revenue", op: "is_null" as const },
    ],
};

const page = { data: [], has_more: false, meta: {}, next_cursor: null };

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("Screen server transport", () => {
    it("keeps both page bodies identical and records a second-page cursor separately", async () => {
        const requests: Array<Request> = [];

        vi.stubGlobal("fetch", (request: Request) => {
            requests.push(request.clone());

            return Promise.resolve(Response.json(page, { headers: { "X-Credits-Charged": "5" } }));
        });

        const recorded: Array<RequestMeta> = [];

        await recordApiRequests(recorded, async () => {
            await getScreenPage({ data: { apiKey: "test-screen-key", body, query: { limit: 2 } } });

            await getScreenPage({ data: { apiKey: "test-screen-key", body, query: { cursor: "next", limit: 2 } } });
        });

        expect(requests.map(request => request.method)).toEqual(["POST", "POST"]);

        expect(requests.map(request => new URL(request.url).pathname)).toEqual(["/v1/screen", "/v1/screen"]);

        expect(requests.map(request => new URL(request.url).searchParams.get("cursor"))).toEqual([null, "next"]);

        expect(await Promise.all(requests.map(request => request.json()))).toEqual([body, body]);

        expect(requests[0]?.headers.get("Authorization")).toBe("Bearer test-screen-key");

        expect(recorded).toHaveLength(2);

        expect(recorded.map(request => request.body)).toEqual([body, body]);

        expect(JSON.stringify(recorded)).not.toContain("test-screen-key");
    });

    it("forwards typed identity operands: a boolean, a day, a SIC range and a text list with a comma", async () => {
        const typed = {
            columns: ["country_code", "is_spac", "list_date"],
            filters: [
                { field: "is_spac", op: "eq" as const, value: false },
                { field: "list_date", op: "between" as const, value: ["2020-01-01", "2021-12-31"] },
                { field: "sic", op: "between" as const, value: [3570, 3579] },
                { field: "industry", op: "in" as const, value: ["Oil, Gas", "Banks"] },
            ],
        };

        const requests: Array<Request> = [];

        vi.stubGlobal("fetch", (request: Request) => {
            requests.push(request.clone());

            return Promise.resolve(Response.json(page));
        });

        await getScreenPage({ data: { apiKey: "test-key", body: typed, query: { limit: 2 } } });

        expect(await requests[0]?.json()).toEqual(typed);
    });

    it("forwards the Matrix and catalog queries through the server client", async () => {
        const actual: Array<string> = [];

        vi.stubGlobal("fetch", (request: Request) => {
            const url = new URL(request.url);

            actual.push(request.method + " " + url.pathname + "?" + url.searchParams.toString());

            return Promise.resolve(Response.json(page));
        });

        await getScreenMatrixPage({ data: { apiKey: "test-key", query: { basis: "annual", company: "AAPL,AMD", limit: 2, metrics: "is_total_revenue" } } });

        await getScreenFieldPage({ data: { apiKey: "test-key", query: { cursor: "catalog-page-2", limit: 200 } } });

        expect(actual).toEqual([
            "GET /v1/metrics/matrix?basis=annual&company=AAPL%2CAMD&metrics=is_total_revenue&limit=2",
            "GET /v1/catalog/screen-fields?cursor=catalog-page-2&limit=200",
        ]);
    });

    it.each([[403, "plan_required"], [503, "unavailable"]] as const)("preserves API problem %s", async (status, code) => {
        vi.stubGlobal("fetch", () => Promise.resolve(Response.json({
            code, detail: "Fixture problem", title: "Screen problem", type: "about:blank",
        }, { status })));

        await expect(getScreenPage({ data: { apiKey: "test-key", body, query: {} } })).rejects.toMatchObject({ code, status });
    });

    it("rejects a query date on Screen and invalid calendar dates in either request", async () => {
        const fetch = vi.fn();

        vi.stubGlobal("fetch", fetch);

        const query = { as_of: "2026-04-02", limit: 2 };

        await expect(getScreenPage({ data: { apiKey: "test-key", body, query } })).rejects.toThrow();

        await expect(getScreenPage({ data: { apiKey: "test-key", body: { ...body, as_of: "2026-02-29" }, query: {} } })).rejects.toThrow();

        await expect(getScreenMatrixPage({ data: {
            apiKey: "test-key", query: { as_of: "2026-02-29", basis: "annual", company: "AAPL", metrics: "is_total_revenue" },
        } })).rejects.toThrow();

        expect(fetch).not.toHaveBeenCalled();
    });

    it("rejects a cursor put in the POST body without fetching", async () => {
        const fetch = vi.fn();

        vi.stubGlobal("fetch", fetch);

        const invalid = { ...body, cursor: "wrong-location" };

        await expect(getScreenPage({ data: { apiKey: "test-key", body: invalid, query: {} } })).rejects.toThrow();

        expect(fetch).not.toHaveBeenCalled();
    });

    it("rejects pre-IPO and offering selectors on Screen and Matrix without fetching (Task 30 isolation)", async () => {
        const fetch = vi.fn();

        vi.stubGlobal("fetch", fetch);

        for (const extra of [
            { include_pre_ipo: true },
            { include_registrations: true },
            { offering_id: "r-0002012345" },
            { ipo_id: "r-0002012345" },
        ]) {
            await expect(getScreenPage({ data: { apiKey: "test-key", body: { ...body, ...extra }, query: {} } })).rejects.toThrow();

            await expect(getScreenMatrixPage({
                data: {
                    apiKey: "test-key",
                    query: { basis: "annual", company: "AAPL", metrics: "is_total_revenue", ...extra },
                },
            })).rejects.toThrow();
        }

        expect(fetch).not.toHaveBeenCalled();
    });

    it("forwards grouped where bodies unchanged across pages with cursor in query only", async () => {
        const grouped = {
            basis: "ttm" as const,
            columns: ["is_total_revenue"],
            where: {
                or: [
                    { field: "sector", op: "eq" as const, value: "Technology" },
                    {
                        and: [
                            { field: "is_spac", op: "eq" as const, value: false },
                            {
                                or: [
                                    { field: "is_total_revenue", op: "gt" as const, value: 100 },
                                    { field: "sic", op: "between" as const, value: [3570, 3579] },
                                ],
                            },
                        ],
                    },
                ],
            },
        };

        const requests: Array<Request> = [];

        vi.stubGlobal("fetch", (request: Request) => {
            requests.push(request.clone());

            return Promise.resolve(Response.json(page));
        });

        await getScreenPage({ data: { apiKey: "test-key", body: grouped, query: { limit: 5 } } });

        await getScreenPage({ data: { apiKey: "test-key", body: grouped, query: { cursor: "page-2", limit: 5 } } });

        expect(requests).toHaveLength(2);

        expect(requests.map(request => new URL(request.url).searchParams.get("cursor"))).toEqual([null, "page-2"]);

        expect(await Promise.all(requests.map(request => request.json()))).toEqual([grouped, grouped]);
    });

    it("rejects invalid exclusive/bounded Screen bodies without fetching", async () => {
        const fetch = vi.fn();

        vi.stubGlobal("fetch", fetch);

        const leaf = { field: "is_total_revenue", op: "gt" as const, value: 0 };

        const invalids: ReadonlyArray<unknown> = [
            // Both filters and where
            { ...body, where: { and: [leaf] } },
            // Empty filters array (absent predicates must be omitted, never sent as [])
            { basis: "ttm", columns: ["is_total_revenue"], filters: [] },
            // Neither predicates nor columns
            { basis: "ttm", columns: [] },
            // Empty group
            { basis: "ttm", where: { and: [] } },
            // Nested empty group
            { basis: "ttm", where: { and: [leaf, { or: [] }] } },
            // Both and + or on one group
            { basis: "ttm", where: { and: [leaf], or: [leaf] } },
            // Extra property on group
            { basis: "ttm", where: { and: [leaf], id: "group-1" } },
            // Extra property on leaf
            { basis: "ttm", where: { and: [{ ...leaf, id: "filter-1" }] } },
            // Depth 4 (exceeds 3 group levels including root)
            { basis: "ttm", where: { and: [{ or: [{ and: [{ or: [leaf] }] }] }] } },
            // 21 total leaves across groups
            {
                basis: "ttm",
                where: {
                    and: [
                        { or: Array.from({ length: 11 }, () => leaf) },
                        { or: Array.from({ length: 10 }, () => leaf) },
                    ],
                },
            },
            // 21 children in one group
            { basis: "ttm", where: { and: Array.from({ length: 21 }, () => leaf) } },
        ];

        for (const invalid of invalids) {
            await expect(getScreenPage({ data: { apiKey: "test-key", body: invalid, query: {} } })).rejects.toThrow();
        }

        expect(fetch).not.toHaveBeenCalled();
    });
});

describe("Mixed-period Screen and Matrix server boundary", () => {
    it("forwards the README mixed-period POST body including repeated fields and same-as-default pin", async () => {
        const readmeBody = {
            basis: "ttm" as const,
            columns: [
                { basis: "annual" as const, field: "is_total_revenue" },
                { basis: "quarterly" as const, field: "is_total_revenue" },
                "is_total_revenue",
                { basis: "ttm" as const, field: "ratio_net_margin_pct" },
            ],
            sort: { basis: "annual" as const, direction: "desc" as const, field: "is_total_revenue" },
            where: {
                and: [
                    { basis: "annual" as const, field: "is_total_revenue", op: "gt" as const, value: 10000000000 },
                    { basis: "quarterly" as const, field: "growth_total_revenue:yoy", op: "gt" as const, value: 20 },
                    { field: "ratio_net_margin_pct", op: "gt" as const, value: 15 },
                ],
            },
        };

        const requests: Array<Request> = [];

        vi.stubGlobal("fetch", (request: Request) => {
            requests.push(request.clone());

            return Promise.resolve(Response.json(page));
        });

        const recorded: Array<RequestMeta> = [];

        await recordApiRequests(recorded, async () => {
            await getScreenPage({ data: { apiKey: "secret-mixed-key", body: readmeBody, query: { limit: 20 } } });
        });

        expect(requests).toHaveLength(1);

        expect(await requests[0]?.json()).toEqual(readmeBody);

        expect(requests[0]?.headers.get("Authorization")).toBe("Bearer secret-mixed-key");

        expect(JSON.stringify(recorded)).not.toContain("secret-mixed-key");
    });

    it("forwards mixed-period Matrix GET query strings with encoded @basis tokens", async () => {
        const urls: Array<URL> = [];

        vi.stubGlobal("fetch", (request: Request) => {
            urls.push(new URL(request.url));

            return Promise.resolve(Response.json(page));
        });

        await getScreenMatrixPage({
            data: {
                apiKey: "secret-matrix-key",
                query: {
                    as_of: "2026-12-01",
                    basis: "ttm",
                    company: "AAPL,MSFT",
                    limit: 20,
                    metrics: "is_total_revenue@annual,is_total_revenue@quarterly,is_total_revenue",
                },
            },
        });

        expect(urls).toHaveLength(1);

        expect(urls[0]?.pathname).toBe("/v1/metrics/matrix");

        expect(urls[0]?.searchParams.get("basis")).toBe("ttm");

        expect(urls[0]?.searchParams.get("as_of")).toBe("2026-12-01");

        expect(urls[0]?.searchParams.get("metrics")).toBe("is_total_revenue@annual,is_total_revenue@quarterly,is_total_revenue");

        expect(urls[0]?.toString()).not.toContain("secret-matrix-key");
    });

    it("rejects unknown properties, illegal cik pins, invalid basis values, and mixed effective collisions without fetching", async () => {
        const fetch = vi.fn();

        vi.stubGlobal("fetch", fetch);

        const invalidBodies: ReadonlyArray<unknown> = [
            { ...body, columns: ["is_total_revenue@annual"] },
            { ...body, sort: "-is_total_revenue@annual" },
            { ...body, filters: [{ field: "is_total_revenue@annual", op: "is_null" }] },
            { ...body, columns: [{ basis: "annual", field: "is_total_revenue@ttm" }] },
            { ...body, sort: { basis: "annual", direction: "asc", field: "cik@annual" } },
            // Invalid "default" basis on filter
            { basis: "ttm", filters: [{ basis: "default", field: "is_total_revenue", op: "gt", value: 0 }] },
            // Unknown property on column pin (UI id must never cross HTTP)
            { basis: "ttm", columns: [{ basis: "annual", field: "is_total_revenue", id: "col-1" }], filters: [{ field: "is_total_revenue", op: "gt", value: 0 }] },
            // Unknown property on sort object
            { basis: "ttm", filters: [{ field: "is_total_revenue", op: "gt", value: 0 }], sort: { basis: "annual", direction: "desc", extra: true, field: "is_total_revenue" } },
            // Illegal cik pin on filter, column, or sort
            { basis: "ttm", filters: [{ basis: "annual", field: "cik", op: "eq", value: "0000320193" }] },
            { basis: "ttm", columns: [{ basis: "annual", field: "cik" }], filters: [{ field: "is_total_revenue", op: "gt", value: 0 }] },
            { basis: "ttm", filters: [{ field: "is_total_revenue", op: "gt", value: 0 }], sort: { basis: "annual", direction: "asc", field: "cik" } },
            // Duplicate effective (field, basis) in mixed-period columns (inherited ttm + pinned ttm)
            {
                basis: "ttm",
                columns: ["is_total_revenue", { basis: "ttm", field: "is_total_revenue" }],
                filters: [{ field: "is_total_revenue", op: "gt", value: 0 }],
            },
            // >30 column occurrences
            {
                basis: "ttm",
                columns: Array.from({ length: 31 }, (_, i) => ({ basis: "annual", field: `m_${i}` })),
                filters: [{ field: "is_total_revenue", op: "gt", value: 0 }],
            },
        ];

        for (const invalidBody of invalidBodies) {
            await expect(getScreenPage({ data: { apiKey: "test-key", body: invalidBody, query: {} } })).rejects.toThrow();
        }

        const invalidMatrixMetrics = [
            "cik",
            "cik@annual",
            "is_total_revenue @ttm",
            "is_total revenue",
            "is_total_revenue@ quarterly",
            "is_total_revenue,,ratio_net_margin_pct",
            "is_total_revenue,",
            "is_total_revenue@default",
            "is_total_revenue@annual@ttm",
            "is_total_revenue@ttm,is_total_revenue",
            Array.from({ length: 31 }, (_, i) => `m_${i}`).join(","),
        ];

        for (const metrics of invalidMatrixMetrics) {
            await expect(getScreenMatrixPage({
                data: {
                    apiKey: "test-key",
                    query: { basis: "ttm", company: "AAPL", metrics },
                },
            })).rejects.toThrow();
        }

        expect(fetch).not.toHaveBeenCalled();
    });
});
