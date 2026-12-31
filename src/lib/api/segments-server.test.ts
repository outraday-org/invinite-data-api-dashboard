import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), request: new Request("https://dashboard.test/rpc") }));

vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => mocks.request }));

vi.mock("../env", () => ({ env: { INVINITE_DATA_API_URL: "https://api.example.test" } }));

vi.mock("./client.server", () => ({ createApiClient: () => ({ GET: mocks.get }) }));

vi.mock("@tanstack/react-start", () => {
    const builder = (validator?: { parse: (data: unknown) => unknown }) => ({
        handler: (handler: (request: { data: unknown }) => unknown) => (request: { data: unknown }) => handler({ data: validator ? validator.parse(request.data) : request.data }),
        inputValidator: (next: { parse: (data: unknown) => unknown }) => builder(next),
    });

    /** `request-middleware.ts` builds its middleware at import: the chain only has to accept the calls. */
    const middleware = { client: () => middleware, inputValidator: () => middleware, middleware: () => middleware, server: () => middleware };

    return { createMiddleware: () => middleware, createServerFn: () => builder() };
});

const { financialFilingsInputSchema, getFinancialFilings, getV2Cagr, getV2Growth, getV2Ratios, getV2Segments, getV2SegmentsDetailed, segmentsQuarterRule } = await import("./server-functions");

describe("segment server query forwarding", () => {
    it.each(["standard", "detailed"])("%s sends the exact wire parameters without losing them at validation", async (view) => {
        mocks.get.mockClear();

        mocks.get.mockResolvedValue({ data: { data: [], has_more: false, meta: {}, next_cursor: null }, error: undefined, response: new Response() });

        const call = view === "standard" ? getV2Segments : getV2SegmentsDetailed;

        await call({ data: {
            apiKey: "test-key", company: "AAPL", followLinks: true, period: "annual",
            segmentIds: ["seg_operating_income_business_segment", "seg_total_assets_business_segment"],
        } });

        expect(mocks.get).toHaveBeenCalledWith(view === "standard" ? "/v1/segments" : "/v1/segments/detailed", {
            params: { query: expect.objectContaining({
                company: "AAPL", follow_links: true, period: "annual",
                segment_id: "seg_operating_income_business_segment,seg_total_assets_business_segment",
            }) },
        });
    });
});

describe("segment fiscal quarter (Data API 19.1.0)", () => {
    it.each([
        { call: getV2Segments, path: "/v1/segments" },
        { call: getV2SegmentsDetailed, path: "/v1/segments/detailed" },
    ])("$path forwards fiscal_quarter with one fiscal year", async ({ call, path }) => {
        mocks.get.mockClear();

        mocks.get.mockResolvedValue({ data: { data: [], has_more: false, meta: {}, next_cursor: null }, error: undefined, response: new Response() });

        await call({ data: { apiKey: "test-key", company: "AAPL", fiscalQuarter: 4, fiscalYearGte: 2026, fiscalYearLte: 2026, period: "quarterly", segmentIds: ["seg_revenue_product"] } });

        expect(mocks.get).toHaveBeenCalledWith(path, {
            params: { query: expect.objectContaining({ "fiscal_quarter": 4, "fiscal_year.gte": 2026, "fiscal_year.lte": 2026, "period": "quarterly" }) },
        });
    });

    it.each([
        { fiscalYearGte: 2025, fiscalYearLte: 2026, period: "quarterly" as const },
        { fiscalYearGte: 2026, period: "quarterly" as const },
        { fiscalYearGte: 2026, fiscalYearLte: 2026, period: "annual" as const },
    ].flatMap(window => [getV2Segments, getV2SegmentsDetailed].map(call => ({ call, window }))))("refuses a quarter the API would refuse before any request (%#)", async ({ call, window }) => {
        mocks.get.mockClear();

        await expect(async () => call({ data: { apiKey: "test-key", company: "AAPL", fiscalQuarter: 2, ...window } })).rejects.toThrow("A fiscal quarter needs one fiscal year");

        expect(mocks.get).not.toHaveBeenCalled();
    });

    it("reads the window's tightest bounds as the API does (gt + 1 = lt - 1 is one year)", () => {
        expect(segmentsQuarterRule({ fiscalQuarter: 1, fiscalYearGt: 2025, fiscalYearLt: 2027, period: "ttm" })).toBe(true);

        expect(segmentsQuarterRule({ fiscalQuarter: 1, fiscalYearGte: 2026, fiscalYearLt: 2027, period: "ytd" })).toBe(true);

        expect(segmentsQuarterRule({ fiscalQuarter: 1, fiscalYearGt: 2025, fiscalYearLte: 2027, period: "quarterly" })).toBe(false);

        // Both bounds of one side: the tighter one counts (max of the lower, min of the upper bounds).
        expect(segmentsQuarterRule({ fiscalQuarter: 1, fiscalYearGt: 2025, fiscalYearGte: 2025, fiscalYearLte: 2026, period: "quarterly" })).toBe(true);

        expect(segmentsQuarterRule({ fiscalQuarter: 1, fiscalYearGt: 2026, fiscalYearGte: 2026, fiscalYearLte: 2026, period: "quarterly" })).toBe(false);

        expect(segmentsQuarterRule({ period: "annual" })).toBe(true);
    });
});

describe("Historical period validation", () => {
    it.each([
        { call: getV2Ratios, path: "/v1/metrics/ratios" },
        { call: getV2Growth, path: "/v1/metrics/growth" },
        { call: getV2Cagr, path: "/v1/metrics/cagr" },
        { call: getV2Segments, path: "/v1/segments" },
        { call: getV2SegmentsDetailed, path: "/v1/segments/detailed" },
    ])("$path rejects mutually exclusive selectors and invalid calendar days", async ({ call }) => {
        mocks.get.mockClear();

        const input = { apiKey: "test-key", company: "AAPL", period: "annual" as const };

        await expect(async () => call({ data: { ...input, asOf: "2026-04-02", filing: "0000320193-26-000052" } })).rejects.toThrow("Choose an as-of date or a filing accession.");

        await expect(async () => call({ data: { ...input, asOf: "2026-02-29" } })).rejects.toThrow();

        expect(mocks.get).not.toHaveBeenCalled();
    });
});

describe("Financials inventory server reader", () => {
    const input = { apiKey: "test-key", basis: "as_reported" as const, company: "AAPL", period: "quarterly" as const, statement: ["income-statement" as const] };

    it("preserves the original page and coverage, keeps the key in POST data and forwards the incoming signal", async () => {
        mocks.get.mockClear();

        const page = { data: [], has_more: false, meta: { coverage: { state: "partial" } }, next_cursor: null };

        mocks.get.mockResolvedValue({ data: page, response: new Response() });

        expect(await getFinancialFilings({ data: { ...input, cursor: "next", limit: 200 } })).toBe(page);

        expect(mocks.get).toHaveBeenCalledExactlyOnceWith("/v1/financials/filings", {
            params: { query: { basis: "as_reported", company: "AAPL", cursor: "next", limit: 200, period: "quarterly", statement: "income-statement" } },
            signal: mocks.request.signal,
        });
    });

    it.each(["asOf", "filing", "fiscalYearGte", "displaySign"])("rejects non-inventory parameter %s before upstream work", async (field) => {
        mocks.get.mockClear();

        await expect(async () => getFinancialFilings({ data: { ...input, [field]: "bad" } })).rejects.toThrow();

        expect(mocks.get).not.toHaveBeenCalled();
    });

    it("requires company, basis and period and validates limit/enums", () => {
        expect(financialFilingsInputSchema.safeParse({ company: "AAPL" }).success).toBe(false);

        expect(financialFilingsInputSchema.safeParse({ ...input, basis: "as-reported" }).success).toBe(false);

        expect(financialFilingsInputSchema.safeParse({ ...input, limit: 201 }).success).toBe(false);

        expect(financialFilingsInputSchema.safeParse({ ...input, period: "weekly" }).success).toBe(false);
    });

    it("preserves API refusals instead of returning empty data", async () => {
        mocks.get.mockResolvedValue({ error: { code: "unavailable", detail: "Renderings pending", title: "Pending", type: "about:blank" }, response: new Response(null, { status: 503 }) });

        await expect(getFinancialFilings({ data: input })).rejects.toMatchObject({ code: "unavailable", status: 503 });
    });
});
