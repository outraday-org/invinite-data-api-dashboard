// @vitest-environment jsdom
import type * as React from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    FINANCIAL_FILINGS,
    V2_AS_REPORTED_DETAILED,
    V2_CAGR,
    V2_FACT,
    V2_FACT_PLACES,
    V2_FINANCIAL_VINTAGES,
    V2_GROWTH,
    V2_RATIOS,
    V2_SEGMENTS,
    V2_SEGMENTS_DETAILED,
    V2_STANDARDIZED,
    V2_STANDARDIZED_AS_OF,
    V2_STANDARDIZED_PENDING,
} from "@/lib/financials/v2-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

import type { AsReportedDetailedPeriodTarget } from "./queries";

import { ApiRequestError } from "./errors";
import {
    financialInventoryProgress,
    refetchWhileCoveragePending,
    useAsReportedDetailedPeriod,
    useFinancialStatementFilings,
    useFinancialVintages,
    useReportedValueLookup,
    useV2CagrInfinite,
    useV2Fact,
    useV2FactPlaces,
    useV2FinancialsInfinite,
    useV2GrowthInfinite,
    useV2RatiosInfinite,
    useV2SegmentsDetailedInfinite,
    useV2SegmentsInfinite,
} from "./queries";
import { fileRequests, requestsOf } from "./request-meta";
import { FINANCIAL_CONTRACT_PIN } from "./request-middleware";
import {
    getFinancialFilings,
    getFinancialVintages,
    getV2AsReported,
    getV2AsReportedDetailed,
    getV2AsReportedPresentation,
    getV2Cagr,
    getV2Fact,
    getV2FactPlaces,
    getV2Growth,
    getV2Ratios,
    getV2Segments,
    getV2SegmentsDetailed,
    getV2Standardized,
    getV2StandardizedDetailed,
    getV2StandardizedPresentation,
} from "./server-functions";

vi.mock("./server-functions", () => ({
    getFinancialFilings: vi.fn(),
    getFinancialVintages: vi.fn(),
    getV2AsReported: vi.fn(),
    getV2AsReportedDetailed: vi.fn(),
    getV2AsReportedPresentation: vi.fn(),
    getV2Cagr: vi.fn(),
    getV2Fact: vi.fn(),
    getV2FactPlaces: vi.fn(),
    getV2Growth: vi.fn(),
    getV2Ratios: vi.fn(),
    getV2Segments: vi.fn(),
    getV2SegmentsDetailed: vi.fn(),
    getV2Standardized: vi.fn(),
    getV2StandardizedDetailed: vi.fn(),
    getV2StandardizedPresentation: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

function wrapper({ children }: { children: React.ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const revivedProblem = (status: number, code: string, detail: string) =>
    Object.assign(new Error(detail), { body: { error: code, message: detail, requestId: "req_9" }, code, status });

afterEach(cleanup);

beforeEach(() => {
    vi.clearAllMocks();

    useApiKeyStore.setState({ apiKey: "test-key", apiKeyUpdatedAt: 0, hasHydrated: true });
});

describe("useV2FinancialsInfinite", () => {
    it("standardized summary: forwards reportedOnly without leaking displaySign; pages by next_cursor", async () => {
        vi.mocked(getV2Standardized)
            .mockResolvedValueOnce(V2_STANDARDIZED)
            .mockResolvedValueOnce({ ...V2_STANDARDIZED, has_more: false, next_cursor: null });

        const { result } = renderHook(() => useV2FinancialsInfinite({
            basis: "standardized",
            company: "AAPL",
            displaySign: "cash_flow_direction",
            limit: 8,
            period: "quarterly",
            reportedOnly: true,
            statement: ["income-statement"],
            view: "summary",
        }), { wrapper });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getV2Standardized).toHaveBeenLastCalledWith({
            data: {
                apiKey: "test-key",
                asOf: undefined,
                company: "AAPL",
                cursor: undefined,
                filing: undefined,
                fiscalYearGte: undefined,
                fiscalYearLte: undefined,
                limit: 8,
                period: "quarterly",
                reportedOnly: true,
                statement: ["income-statement"],
            },
        });

        expect(vi.mocked(getV2Standardized).mock.lastCall?.[0]?.data).not.toHaveProperty("displaySign");

        await act(() => result.current.fetchNextPage());

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));

        expect(vi.mocked(getV2Standardized).mock.lastCall?.[0]?.data).toMatchObject({ cursor: "eyJ2IjoyfQ", reportedOnly: true });

        expect(result.current.hasNextPage).toBe(false);
    });

    it("basis × view picks the operation; as-reported sends reported_only / display_sign", async () => {
        vi.mocked(getV2AsReportedDetailed).mockResolvedValue(V2_AS_REPORTED_DETAILED);

        const { result } = renderHook(() => useV2FinancialsInfinite({
            basis: "as-reported",
            company: "AAPL",
            displaySign: "cash_flow_direction",
            period: "annual",
            reportedOnly: true,
            statement: ["cash-flow"],
            view: "detailed",
        }), { wrapper });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(vi.mocked(getV2AsReportedDetailed).mock.lastCall?.[0]?.data).toMatchObject({
            displaySign: "cash_flow_direction",
            period: "annual",
            reportedOnly: true,
            statement: ["cash-flow"],
        });

        for (const other of [getV2AsReported, getV2AsReportedPresentation, getV2Standardized, getV2StandardizedDetailed, getV2StandardizedPresentation]) {
            expect(other).not.toHaveBeenCalled();
        }
    });

    it("a 403 plan_required problem is a page state: revived, never retried, no toast", async () => {
        vi.mocked(getV2StandardizedPresentation).mockRejectedValue(revivedProblem(403, "plan_required", "PRO"));

        const { result } = renderHook(() => useV2FinancialsInfinite({ basis: "standardized", company: "AAPL", period: "quarterly", view: "presentation" }), { wrapper });

        await waitFor(() => expect(result.current.error).not.toBeNull());

        expect(result.current.error).toBeInstanceOf(ApiRequestError);

        expect((result.current.error as ApiRequestError).code).toBe("plan_required");

        expect(getV2StandardizedPresentation).toHaveBeenCalledTimes(1);

        expect(toast.error).not.toHaveBeenCalled();
    });

    it("a pending first page is asked again every 30 s", () => {
        expect(refetchWhileCoveragePending({ state: { data: { pageParams: [null], pages: [V2_STANDARDIZED_PENDING] } } })).toBe(30_000);

        expect(refetchWhileCoveragePending({ state: { data: { pageParams: [null], pages: [V2_STANDARDIZED] } } })).toBe(false);
    });
});

describe("metrics hooks", () => {
    it.each(["standard", "detailed"])("%s segments include server selection and following in their cache identity", async (view) => {
        vi.mocked(getV2Segments).mockResolvedValue(V2_SEGMENTS);

        vi.mocked(getV2SegmentsDetailed).mockResolvedValue(V2_SEGMENTS_DETAILED);

        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const stableWrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        const useRead = view === "standard" ? useV2SegmentsInfinite : useV2SegmentsDetailedInfinite;

        const server = view === "standard" ? getV2Segments : getV2SegmentsDetailed;

        const { rerender, result } = renderHook(({ followLinks, segmentIds }) => useRead({
            company: "AAPL", followLinks, period: "annual", segmentIds,
        }), { initialProps: { followLinks: false, segmentIds: ["seg_operating_income_business_segment"] }, wrapper: stableWrapper });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(server).toHaveBeenCalledTimes(1);

        rerender({ followLinks: false, segmentIds: ["seg_total_assets_business_segment"] });

        await waitFor(() => expect(server).toHaveBeenCalledTimes(2));

        rerender({ followLinks: true, segmentIds: ["seg_total_assets_business_segment"] });

        await waitFor(() => expect(server).toHaveBeenCalledTimes(3));

        expect(vi.mocked(server).mock.lastCall?.[0]?.data).toMatchObject({
            followLinks: true, segmentIds: ["seg_total_assets_business_segment"],
        });

        client.clear();
    });

    it.each(["standard", "detailed"] as const)("%s segments: each fiscal quarter is its own cache entry and request", async (view) => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const stableWrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        const useRead = view === "standard" ? useV2SegmentsInfinite : useV2SegmentsDetailedInfinite;

        const server = view === "standard" ? getV2Segments : getV2SegmentsDetailed;

        vi.mocked(getV2Segments).mockResolvedValue(V2_SEGMENTS);

        vi.mocked(getV2SegmentsDetailed).mockResolvedValue(V2_SEGMENTS_DETAILED);

        vi.mocked(server).mockClear();

        const { rerender, result } = renderHook(({ fiscalQuarter }) => useRead({
            company: "AAPL", fiscalQuarter, fiscalYearGte: 2026, fiscalYearLte: 2026, period: "quarterly", segmentIds: ["seg_revenue_product"],
        }), { initialProps: { fiscalQuarter: 4 }, wrapper: stableWrapper });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        rerender({ fiscalQuarter: 3 });

        await waitFor(() => expect(server).toHaveBeenCalledTimes(2));

        expect(vi.mocked(server).mock.calls.map(([request]) => request.data.fiscalQuarter)).toEqual([4, 3]);

        client.clear();
    });

    it("ratios `category`, growth `basis`, CAGR `horizon`, segments: the renamed v2 filters reach the server functions", async () => {
        vi.mocked(getV2Ratios).mockResolvedValue(V2_RATIOS);

        vi.mocked(getV2Growth).mockResolvedValue({ ...V2_GROWTH, has_more: false, next_cursor: null });

        vi.mocked(getV2Cagr).mockResolvedValue(V2_CAGR);

        vi.mocked(getV2Segments).mockResolvedValue(V2_SEGMENTS);

        const ratios = renderHook(() => useV2RatiosInfinite({ category: ["leverage"], company: "AAPL", limit: 8, period: "quarterly" }), { wrapper });

        const growth = renderHook(() => useV2GrowthInfinite({ basis: "yoy", company: "AAPL", period: "quarterly" }), { wrapper });

        const cagr = renderHook(() => useV2CagrInfinite({ company: "AAPL", horizon: 5, period: "annual" }), { wrapper });

        const segments = renderHook(() => useV2SegmentsInfinite({ company: "AAPL", limit: 200, period: "quarterly" }), { wrapper });

        await waitFor(() => expect(segments.result.current.data?.pages).toHaveLength(1));

        await waitFor(() => expect(ratios.result.current.data?.pages).toHaveLength(1));

        await waitFor(() => expect(growth.result.current.data?.pages).toHaveLength(1));

        await waitFor(() => expect(cagr.result.current.data?.pages).toHaveLength(1));

        expect(getV2Ratios).toHaveBeenCalledWith({ data: { apiKey: "test-key", category: ["leverage"], company: "AAPL", cursor: undefined, limit: 8, period: "quarterly" } });

        expect(vi.mocked(getV2Growth).mock.lastCall?.[0]?.data).toMatchObject({ basis: "yoy", period: "quarterly" });

        expect(vi.mocked(getV2Cagr).mock.lastCall?.[0]?.data).toMatchObject({ horizon: 5, period: "annual" });

        expect(vi.mocked(getV2Segments).mock.lastCall?.[0]?.data).toMatchObject({ company: "AAPL", limit: 200, period: "quarterly" });
    });
});

describe("O7 group 4: point in time, fiscal years, detailed segments, fact places", () => {
    it("CAGR expansion separates cache entries and survives cursor requests", async () => {
        vi.mocked(getV2Cagr).mockResolvedValue({ ...V2_CAGR, has_more: true, next_cursor: "expanded-cursor" });

        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const stableWrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        const { rerender, result } = renderHook(({ expanded }: { expanded: boolean }) => useV2CagrInfinite({
            company: "AAPL", expand: expanded ? "calculations" : undefined, period: "annual",
        }), { initialProps: { expanded: false }, wrapper: stableWrapper });

        await waitFor(() => expect(getV2Cagr).toHaveBeenCalledTimes(1));

        rerender({ expanded: true });

        await waitFor(() => expect(getV2Cagr).toHaveBeenCalledTimes(2));

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        await act(async () => {
            await result.current.fetchNextPage();
        });

        expect(vi.mocked(getV2Cagr).mock.lastCall?.[0]?.data).toMatchObject({ cursor: "expanded-cursor", expand: "calculations" });

        expect(client.getQueryCache().findAll({ queryKey: ["v2", "metrics", "cagr"] })).toHaveLength(2);

        client.clear();
    });

    it("as_of / filing and the fiscal-year window reach the statement operation; each selector is its own cache entry", async () => {
        vi.mocked(getV2Standardized).mockResolvedValue({
            ...V2_STANDARDIZED_AS_OF,
            meta: { ...V2_STANDARDIZED_AS_OF.meta, point_in_time: { as_of: "2026-09-01", filing: null } },
        });

        const input = { basis: "standardized", company: "AAPL", fiscalYearGte: 2020, fiscalYearLte: 2024, period: "annual", view: "summary" } as const;

        const first = renderHook(() => useV2FinancialsInfinite({ ...input, asOf: "2026-09-01" }), { wrapper });

        await waitFor(() => expect(first.result.current.data?.pages).toHaveLength(1));

        expect(vi.mocked(getV2Standardized).mock.lastCall?.[0]?.data).toMatchObject({ asOf: "2026-09-01", fiscalYearGte: 2020, fiscalYearLte: 2024 });

        vi.mocked(getV2Standardized).mockResolvedValue({
            ...V2_STANDARDIZED_AS_OF,
            meta: { ...V2_STANDARDIZED_AS_OF.meta, point_in_time: { as_of: null, filing: "0000320193-26-000052" } },
        });

        const pinned = renderHook(() => useV2FinancialsInfinite({ ...input, filing: "0000320193-26-000052" }), { wrapper });

        await waitFor(() => expect(pinned.result.current.data?.pages).toHaveLength(1));

        expect(vi.mocked(getV2Standardized).mock.lastCall?.[0]?.data).toMatchObject({ asOf: undefined, filing: "0000320193-26-000052" });
    });

    it("ratios / growth / CAGR / segments send the fiscal-year window; CAGR any period", async () => {
        vi.mocked(getV2Ratios).mockResolvedValue(V2_RATIOS);

        vi.mocked(getV2Cagr).mockResolvedValue(V2_CAGR);

        vi.mocked(getV2Segments).mockResolvedValue(V2_SEGMENTS);

        const ratios = renderHook(() => useV2RatiosInfinite({ company: "AAPL", fiscalYearGte: 2021, period: "annual" }), { wrapper });

        const cagr = renderHook(() => useV2CagrInfinite({ company: "AAPL", fiscalYearLte: 2025, period: "ttm" }), { wrapper });

        const segments = renderHook(() => useV2SegmentsInfinite({ axis: ["srt:ProductOrServiceAxis"], company: "AAPL", fiscalYearGte: 2022, metric: ["is_total_revenue"], period: "annual" }), { wrapper });

        await waitFor(() => expect(ratios.result.current.data?.pages).toHaveLength(1));

        await waitFor(() => expect(cagr.result.current.data?.pages).toHaveLength(1));

        await waitFor(() => expect(segments.result.current.data?.pages).toHaveLength(1));

        expect(vi.mocked(getV2Ratios).mock.lastCall?.[0]?.data).toMatchObject({ fiscalYearGte: 2021 });

        expect(vi.mocked(getV2Cagr).mock.lastCall?.[0]?.data).toMatchObject({ fiscalYearLte: 2025, period: "ttm" });

        expect(vi.mocked(getV2Segments).mock.lastCall?.[0]?.data).toMatchObject({ axis: ["srt:ProductOrServiceAxis"], fiscalYearGte: 2022, metric: ["is_total_revenue"] });
    });

    it("detailed segments: metric / axis sent; idle without a company", async () => {
        vi.mocked(getV2SegmentsDetailed).mockResolvedValue(V2_SEGMENTS_DETAILED);

        renderHook(() => useV2SegmentsDetailedInfinite({ company: "", period: "quarterly" }), { wrapper });

        const detailed = renderHook(() => useV2SegmentsDetailedInfinite({ axis: ["srt:ProductOrServiceAxis"], company: "AAPL", limit: 100, period: "quarterly" }), { wrapper });

        await waitFor(() => expect(detailed.result.current.data?.pages).toHaveLength(1));

        expect(getV2SegmentsDetailed).toHaveBeenCalledTimes(1);

        expect(vi.mocked(getV2SegmentsDetailed).mock.lastCall?.[0]?.data).toMatchObject({ axis: ["srt:ProductOrServiceAxis"], company: "AAPL", limit: 100 });
    });

    it("fact places: `fact=` while a fact is open, nothing for a null id", async () => {
        vi.mocked(getV2FactPlaces).mockResolvedValue(V2_FACT_PLACES);

        renderHook(() => useV2FactPlaces(null), { wrapper });

        const places = renderHook(() => useV2FactPlaces("320193|is_total_revenue|quarterly|2026|3"), { wrapper });

        await waitFor(() => expect(places.result.current.data?.data).toHaveLength(4));

        expect(getV2FactPlaces).toHaveBeenCalledTimes(1);

        expect(vi.mocked(getV2FactPlaces).mock.lastCall?.[0]?.data).toMatchObject({ apiKey: "test-key", fact: "320193|is_total_revenue|quarterly|2026|3" });
    });
});

describe("as-reported cell queries", () => {
    const row = V2_AS_REPORTED_DETAILED.data[0];

    // A comparative statement can be carried by an earlier filing than the pin used to select its rendering.
    const renderingAccession = "0000320193-27-000017";

    const pinnedResponse = { ...V2_AS_REPORTED_DETAILED, meta: { ...V2_AS_REPORTED_DETAILED.meta, point_in_time: { as_of: null, filing: renderingAccession } } };

    const period: AsReportedDetailedPeriodTarget = {
        accession: row.source.accession,
        cik: row.company.cik,
        company: "AAPL",
        filedAt: row.source.filed_at,
        fiscalQuarter: row.fiscal_quarter,
        fiscalYear: row.fiscal_year,
        period: row.period,
        periodEnd: row.period_end,
        periodStart: row.period_start,
        statement: "income-statement",
    };

    it("waits for a computed cell, then caches the exact selected period and rendition across member explanations", async () => {
        const asOf = { ...period, asOf: "2026-09-01", displaySign: "cash_flow_direction", reportedOnly: false } satisfies AsReportedDetailedPeriodTarget;

        const response = { ...V2_AS_REPORTED_DETAILED, meta: { ...V2_AS_REPORTED_DETAILED.meta, point_in_time: { as_of: asOf.asOf, filing: null } } };

        fileRequests(response, [{
            credits: 1,
            method: "GET",
            operationId: "getAsReportedFinancialsDetailed",
            path: "/v1/financials/as-reported/detailed",
            query: { company: "AAPL", limit: "1" },
            requestId: "test-detail",
            status: 200,
        }]);

        vi.mocked(getV2AsReportedDetailed)
            .mockResolvedValueOnce(response)
            .mockResolvedValueOnce(pinnedResponse)
            .mockResolvedValueOnce(V2_AS_REPORTED_DETAILED);

        const initialProps: { target: AsReportedDetailedPeriodTarget | null } = { target: null };

        const { rerender, result } = renderHook(({ target }) => useAsReportedDetailedPeriod(target), { initialProps, wrapper });

        expect(getV2AsReportedDetailed).not.toHaveBeenCalled();

        rerender({ target: asOf });

        await waitFor(() => expect(result.current.data?.data[0]).toEqual(row));

        expect(requestsOf(result.current.data).map(request => request.requestId)).toEqual(["test-detail"]);

        expect(getV2AsReportedDetailed).toHaveBeenLastCalledWith({
            data: {
                apiKey: "test-key",
                asOf: asOf.asOf,
                company: "AAPL",
                displaySign: "cash_flow_direction",
                filing: undefined,
                fiscalQuarter: 3,
                fiscalYear: 2026,
                limit: 1,
                period: "quarterly",
                reportedOnly: false,
                statement: ["income-statement"],
            },
        });

        rerender({ target: null });

        rerender({ target: { ...asOf } });

        expect(getV2AsReportedDetailed).toHaveBeenCalledTimes(1);

        rerender({ target: { ...period, filing: renderingAccession } });

        await waitFor(() => expect(result.current.data?.data[0]).toEqual(row));

        expect(getV2AsReportedDetailed).toHaveBeenCalledTimes(2);

        rerender({ target: { ...period, reportedOnly: true } });

        await waitFor(() => expect(result.current.data?.data[0]).toEqual(row));

        expect(getV2AsReportedDetailed).toHaveBeenCalledTimes(3);
    });

    it.each([
        { ...row, period_end: "2026-03-28" },
        { ...row, source: { ...row.source, accession: "0000320193-26-000010" } },
        { ...row, source: { ...row.source, filed_at: "2026-08-02T20:30:00Z" } },
    ])("rejects the wrong period or rendition", async (received) => {
        vi.mocked(getV2AsReportedDetailed).mockResolvedValue({ ...V2_AS_REPORTED_DETAILED, data: [received] });

        const { result } = renderHook(() => useAsReportedDetailedPeriod(period), { wrapper });

        await waitFor(() => expect(result.current.error?.message).toMatch(/selected period and filing/));

        expect(result.current.data).toBeNull();

        expect(getV2AsReportedDetailed).toHaveBeenCalledTimes(1);
    });

    it("accepts an older statement source under the pinned rendering on both page and operand reads", async () => {
        vi.mocked(getV2AsReportedDetailed).mockResolvedValue(pinnedResponse);

        const page = renderHook(() => useV2FinancialsInfinite({
            basis: "as-reported", company: "AAPL", filing: renderingAccession, period: "quarterly", view: "detailed",
        }), { wrapper });

        const fallback = renderHook(() => useReportedValueLookup("AAPL", { fiscalYearGte: 2025, fiscalYearLte: 2027, period: "quarterly" }, {
            filing: renderingAccession,
        }), { wrapper });

        await waitFor(() => expect(page.result.current.data?.pages[0].data[0].source.accession).toBe(row.source.accession));

        await waitFor(() => expect(fallback.result.current.data?.data[0].source.accession).toBe(row.source.accession));

        expect(row.source.accession).not.toBe(renderingAccession);
    });

    it("rejects a current response on the pinned page and exact-period read, even with matching row identity", async () => {
        vi.mocked(getV2AsReportedDetailed).mockResolvedValue(V2_AS_REPORTED_DETAILED);

        const page = renderHook(() => useV2FinancialsInfinite({
            basis: "as-reported", company: "AAPL", filing: renderingAccession, period: "quarterly", view: "detailed",
        }), { wrapper });

        const details = renderHook(() => useAsReportedDetailedPeriod({ ...period, filing: renderingAccession }), { wrapper });

        await waitFor(() => expect(page.result.current.error?.message).toMatch(/selected filing or date/));

        await waitFor(() => expect(details.result.current.error?.message).toMatch(/selected period and filing/));

        expect(page.result.current.data).toBeNull();

        expect(details.result.current.data).toBeNull();
    });

    it("rejects source filings after the as-of New York date, even with matching metadata", async () => {
        const asOf = "2026-07-31";

        vi.mocked(getV2AsReportedDetailed).mockResolvedValue({
            ...V2_AS_REPORTED_DETAILED,
            meta: { ...V2_AS_REPORTED_DETAILED.meta, point_in_time: { as_of: asOf, filing: null } },
        });

        const { result } = renderHook(() => useAsReportedDetailedPeriod({ ...period, asOf }), { wrapper });

        await waitFor(() => expect(result.current.error?.message).toMatch(/selected period and filing/));

        expect(result.current.data).toBeNull();
    });

    it("never accepts a current fallback operand page for a historical request", async () => {
        vi.mocked(getV2AsReportedDetailed).mockResolvedValue(V2_AS_REPORTED_DETAILED);

        const { result } = renderHook(() => useReportedValueLookup("AAPL", { fiscalYearGte: 2025, fiscalYearLte: 2027, period: "quarterly" }, {
            asOf: "2026-08-15", displaySign: "cash_flow_direction", reportedOnly: true,
        }), { wrapper });

        await waitFor(() => expect(result.current.error?.message).toMatch(/selected filing or date/));

        expect(result.current.data).toBeNull();

        expect(getV2AsReportedDetailed).toHaveBeenCalledWith({
            data: {
                apiKey: "test-key",
                asOf: "2026-08-15",
                company: "AAPL",
                displaySign: "cash_flow_direction",
                filing: undefined,
                fiscalYearGte: 2025,
                fiscalYearLte: 2027,
                limit: 20,
                period: "quarterly",
                reportedOnly: true,
            },
        });
    });

    it("isolates consolidated, Products and Services vintage caches for the same period", async () => {
        vi.mocked(getFinancialVintages).mockResolvedValue(V2_FINANCIAL_VINTAGES);

        const target = { company: "AAPL", concept: "Revenue", periodEnd: "2026-06-27", periodStart: "2026-03-29" };

        const { rerender, result } = renderHook(({ member }: { member?: string }) => useFinancialVintages({ ...target, member }), { initialProps: {}, wrapper });

        await waitFor(() => expect(result.current.data).toBeTruthy());

        rerender({ member: "us-gaap:ProductMember" });

        await waitFor(() => expect(result.current.data).toBeTruthy());

        rerender({ member: "us-gaap:ServiceMember" });

        await waitFor(() => expect(result.current.data).toBeTruthy());

        rerender({ member: "us-gaap:ProductMember" });

        expect(vi.mocked(getFinancialVintages).mock.calls.map(([input]) => input.data.member)).toEqual([
            undefined, "us-gaap:ProductMember", "us-gaap:ServiceMember",
        ]);
    });
});

describe("useFinancialStatementFilings", () => {
    const scope = { basis: "as_reported" as const, company: "AAPL", period: "quarterly" as const, statement: ["income-statement" as const] };

    it("loads all pages with exact inventory scope and retains no value/table filters", async () => {
        vi.mocked(getFinancialFilings).mockResolvedValueOnce({ ...FINANCIAL_FILINGS, has_more: true, next_cursor: "next" }).mockResolvedValueOnce(FINANCIAL_FILINGS);

        const { rerender, result } = renderHook(({ company }) => useFinancialStatementFilings({ ...scope, company }), { initialProps: { company: "AAPL" }, wrapper });

        await waitFor(() => expect(result.current.complete).toBe(true));

        expect(result.current.data?.pages).toHaveLength(2);

        expect(getFinancialFilings).toHaveBeenNthCalledWith(2, { data: { ...scope, apiKey: "test-key", cursor: "next", limit: 200 }, signal: expect.any(AbortSignal) });

        rerender({ company: "AAPL" });

        expect(getFinancialFilings).toHaveBeenCalledTimes(2);

        vi.mocked(getFinancialFilings).mockResolvedValueOnce(FINANCIAL_FILINGS);

        rerender({ company: "MSFT" });

        await waitFor(() => expect(getFinancialFilings).toHaveBeenCalledTimes(3));

        expect(getFinancialFilings).toHaveBeenLastCalledWith({ data: { ...scope, apiKey: "test-key", company: "MSFT", cursor: undefined, limit: 200 }, signal: expect.any(AbortSignal) });
    });

    it("stops cursor cycles before another billed call while preserving loaded pages", async () => {
        vi.mocked(getFinancialFilings).mockResolvedValue({ ...FINANCIAL_FILINGS, has_more: true, next_cursor: "cycle" });

        const { result } = renderHook(() => useFinancialStatementFilings(scope), { wrapper });

        await waitFor(() => expect(result.current.protocolError).toContain("incomplete"));

        expect(result.current.data?.pages).toHaveLength(2);

        expect(result.current.complete).toBe(false);

        expect(getFinancialFilings).toHaveBeenCalledTimes(2);
    });

    it("retries only a failed later cursor and never silently completes after a refusal", async () => {
        vi.mocked(getFinancialFilings).mockResolvedValueOnce({ ...FINANCIAL_FILINGS, has_more: true, next_cursor: "retry" }).mockRejectedValueOnce(revivedProblem(503, "unavailable", "Try later"));

        const { result } = renderHook(() => useFinancialStatementFilings(scope), { wrapper });

        await waitFor(() => expect(result.current.isFetchNextPageError).toBe(true));

        expect(result.current.data?.pages).toHaveLength(1);

        expect(result.current.complete).toBe(false);

        vi.mocked(getFinancialFilings).mockResolvedValueOnce(FINANCIAL_FILINGS);

        await act(async () => {
            await result.current.fetchNextPage();
        });

        await waitFor(() => expect(result.current.complete).toBe(true));

        expect(getFinancialFilings).toHaveBeenCalledTimes(3);

        expect(vi.mocked(getFinancialFilings).mock.calls[2]?.[0].data.cursor).toBe("retry");
    });

    it("restarts a refused cursor from page one rather than replaying the old chain", async () => {
        vi.mocked(getFinancialFilings).mockResolvedValueOnce({ ...FINANCIAL_FILINGS, has_more: true, next_cursor: "old" }).mockRejectedValueOnce(revivedProblem(400, "cursor_mismatch", "Restart"));

        const { result } = renderHook(() => useFinancialStatementFilings(scope), { wrapper });

        await waitFor(() => expect(result.current.isFetchNextPageError).toBe(true));

        vi.mocked(getFinancialFilings).mockResolvedValueOnce(FINANCIAL_FILINGS);

        await act(async () => {
            await result.current.restart();
        });

        await waitFor(() => expect(result.current.complete).toBe(true));

        expect(result.current.data?.pages).toHaveLength(1);

        expect(vi.mocked(getFinancialFilings).mock.calls[2]?.[0].data.cursor).toBeUndefined();
    });

    it("loads more than200 rows across pages and preserves pending coverage", async () => {
        const row = FINANCIAL_FILINGS.data[0];

        const rows = Array.from({ length: 220 }, (_, index) => ({ ...row, accession: `rendering-${index}` }));

        vi.mocked(getFinancialFilings)
            .mockResolvedValueOnce({ ...FINANCIAL_FILINGS, data: rows.slice(0, 200), has_more: true, next_cursor: "last" })
            .mockResolvedValueOnce({ ...FINANCIAL_FILINGS, data: rows.slice(200), meta: { coverage: { state: "partial" } } });

        const { result } = renderHook(() => useFinancialStatementFilings(scope), { wrapper });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));

        expect(result.current.data?.pages.flatMap(page => page.data)).toHaveLength(220);

        expect(result.current.complete).toBe(false);

        expect(result.current.hasNextPage).toBe(false);
    });

    it("isolates wire basis/period scope and waits for hydration or explicit plan availability", async () => {
        useApiKeyStore.setState({ hasHydrated: false });

        vi.mocked(getFinancialFilings).mockResolvedValue(FINANCIAL_FILINGS);

        const { rerender, result } = renderHook(({ basis, enabled, period }) => useFinancialStatementFilings({ ...scope, basis, enabled, period }), { initialProps: { basis: "as_reported" as "as_reported" | "standardized", enabled: false, period: "quarterly" as "annual" | "quarterly" }, wrapper });

        expect(getFinancialFilings).not.toHaveBeenCalled();

        act(() => useApiKeyStore.setState({ hasHydrated: true }));

        expect(getFinancialFilings).not.toHaveBeenCalled();

        rerender({ basis: "as_reported", enabled: true, period: "quarterly" });

        await waitFor(() => expect(result.current.complete).toBe(true));

        rerender({ basis: "standardized", enabled: true, period: "annual" });

        await waitFor(() => expect(getFinancialFilings).toHaveBeenCalledTimes(2));

        expect(vi.mocked(getFinancialFilings).mock.calls[1]?.[0].data).toMatchObject({ basis: "standardized", period: "annual" });
    });

    it("does not automatically page cached unfinished inventory while disabled", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const stamp = String(useApiKeyStore.getState().apiKeyUpdatedAt);

        client.setQueryData(["v2", "financial-filings", "AAPL", "as_reported", "income-statement", "quarterly", stamp], {
            pageParams: [null], pages: [{ ...FINANCIAL_FILINGS, has_more: true, next_cursor: "cached-next" }],
        });

        function cachedWrapper({ children }: { children: React.ReactNode }) {
            return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
        }

        const { result } = renderHook(() => useFinancialStatementFilings({ ...scope, enabled: false }), { wrapper: cachedWrapper });

        await act(async () => {
            await Promise.resolve();
        });

        expect(result.current.data?.pages).toHaveLength(1);

        expect(getFinancialFilings).not.toHaveBeenCalled();
    });

    it("isolates explicit key contexts without flashing prior choices", async () => {
        vi.mocked(getFinancialFilings).mockResolvedValueOnce(FINANCIAL_FILINGS);

        const { result } = renderHook(() => useFinancialStatementFilings(scope), { wrapper });

        await waitFor(() => expect(result.current.complete).toBe(true));

        let signal: AbortSignal | undefined;

        vi.mocked(getFinancialFilings).mockImplementation((options) => {
            signal = options.signal;

            return new Promise(() => {});
        });

        act(() => useApiKeyStore.setState({ apiKey: "new-key", apiKeyUpdatedAt: 555 }));

        await waitFor(() => expect(getFinancialFilings).toHaveBeenCalledTimes(2));

        expect(result.current.data).toBeNull();

        expect(vi.mocked(getFinancialFilings).mock.calls[1]?.[0].data.apiKey).toBe("new-key");

        act(() => useApiKeyStore.setState({ apiKey: "third-key", apiKeyUpdatedAt: 556 }));

        await waitFor(() => expect(getFinancialFilings).toHaveBeenCalledTimes(3));

        expect(signal).toBeDefined();

        expect(vi.mocked(getFinancialFilings).mock.calls[1]?.[0].signal?.aborted).toBe(true);
    });

    it("cancels obsolete scope and unmount requests", async () => {
        const signals: Array<AbortSignal | undefined> = [];

        vi.mocked(getFinancialFilings).mockImplementation((options) => {
            signals.push(options.signal);

            return new Promise(() => {});
        });

        const { rerender, unmount } = renderHook(({ company }) => useFinancialStatementFilings({ ...scope, company }), { initialProps: { company: "AAPL" }, wrapper });

        await waitFor(() => expect(signals).toHaveLength(1));

        rerender({ company: "MSFT" });

        await waitFor(() => expect(signals).toHaveLength(2));

        expect(signals[0]?.aborted).toBe(true);

        unmount();

        expect(signals[1]?.aborted).toBe(true);
    });

    it("rejects inconsistent terminal flags and multi-page cycles", () => {
        expect(financialInventoryProgress([{ ...FINANCIAL_FILINGS, has_more: true }]).error).toBeTruthy();

        expect(financialInventoryProgress([{ ...FINANCIAL_FILINGS, next_cursor: "bad" }]).error).toBeTruthy();

        expect(financialInventoryProgress(["a", "b", "a"].map(next_cursor => ({ ...FINANCIAL_FILINGS, has_more: true, next_cursor }))).error).toBeTruthy();
    });
});

describe("Task 43 scoped fact proof, cache isolation, and stale response protection", () => {
    const factId = V2_FACT.fact_id;

    it("reused fact ID at two cutoffs yields independent requests, keys, and values, and never reuses pre-cutover caches", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        // Pre-cutover cache entry (no FINANCIAL_CONTRACT_PIN) must never be reused.
        client.setQueryData(["v2", "fact", factId, "0"], { ...V2_FACT, value: 999 });

        const stableWrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        vi.mocked(getV2Fact)
            .mockResolvedValueOnce({ ...V2_FACT, selector: { as_of: "2026-08-01", filing: null, mode: "as_of" }, value: 100 })
            .mockResolvedValueOnce({ ...V2_FACT, selector: { as_of: "2026-11-01", filing: null, mode: "as_of" }, value: 200 });

        const { rerender, result } = renderHook(
            ({ asOf }: { asOf: string }) => useV2Fact(factId, { asOf, basis: "standardized", company: "AAPL", period: "quarterly", statement: "income-statement" }),
            { initialProps: { asOf: "2026-08-01" }, wrapper: stableWrapper },
        );

        await waitFor(() => expect(result.current.data?.value).toBe(100));

        rerender({ asOf: "2026-11-01" });

        await waitFor(() => expect(result.current.data?.value).toBe(200));

        expect(getV2Fact).toHaveBeenCalledTimes(2);

        expect(vi.mocked(getV2Fact).mock.calls[0]?.[0].data).toMatchObject({ asOf: "2026-08-01", factId, filing: undefined });

        expect(vi.mocked(getV2Fact).mock.calls[1]?.[0].data).toMatchObject({ asOf: "2026-11-01", factId, filing: undefined });

        client.clear();
    });

    it("isolates cache keys by basis, displaySign, reportedOnly, and member, and stays idle on conflicting selectors", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const stableWrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        vi.mocked(getV2Fact).mockResolvedValue(V2_FACT);

        const conflict = renderHook(() => useV2Fact(factId, { asOf: "2026-08-01", filing: "0000320193-26-000073" }), { wrapper: stableWrapper });

        expect(getV2Fact).not.toHaveBeenCalled();

        expect(conflict.result.current.data).toBeNull();

        const initialScope: { basis: "as-reported" | "standardized"; displaySign?: "as_filed" | "cash_flow_direction"; member?: string; reportedOnly?: boolean } = {
            basis: "standardized",
            displaySign: "as_filed",
            reportedOnly: false,
        };

        const { rerender } = renderHook(
            (scope: typeof initialScope) =>
                useV2Fact(factId, { company: "AAPL", period: "quarterly", statement: "income-statement", ...scope }),
            { initialProps: initialScope, wrapper: stableWrapper },
        );

        await waitFor(() => expect(getV2Fact).toHaveBeenCalledTimes(1));

        rerender({ basis: "standardized", displaySign: "cash_flow_direction", reportedOnly: false });

        await waitFor(() => expect(getV2Fact).toHaveBeenCalledTimes(2));

        rerender({ basis: "as-reported", displaySign: "cash_flow_direction", member: "us-gaap:ProductMember", reportedOnly: true });

        await waitFor(() => expect(getV2Fact).toHaveBeenCalledTimes(3));

        client.clear();
    });

    it("fails closed when the server returns a current selector for a historical request or revoked access (403)", async () => {
        vi.mocked(getV2Fact).mockResolvedValueOnce(V2_FACT);

        const historical = renderHook(() => useV2Fact(factId, { asOf: "2026-08-01" }), { wrapper });

        await waitFor(() => expect(historical.result.current.error).toBeInstanceOf(ApiRequestError));

        expect((historical.result.current.error as ApiRequestError).code).toBe("historical_scope_mismatch");

        expect(historical.result.current.data).toBeNull();

        vi.mocked(getV2Fact).mockRejectedValueOnce(revivedProblem(403, "plan_required", "PRO required"));

        const revoked = renderHook(() => useV2Fact(factId, { filing: "0000320193-26-000073" }), { wrapper });

        await waitFor(() => expect(revoked.result.current.error).toBeInstanceOf(ApiRequestError));

        expect((revoked.result.current.error as ApiRequestError).code).toBe("plan_required");

        expect(toast.error).not.toHaveBeenCalled();
    });

    it("ignores delayed out-of-order responses from a prior cutoff and never falls back to current places on historical miss", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const stableWrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        let resolveFirst!: (value: typeof V2_FACT) => void;

        const firstPromise = new Promise<typeof V2_FACT>((resolve) => {
            resolveFirst = resolve;
        });

        vi.mocked(getV2Fact)
            .mockReturnValueOnce(firstPromise)
            .mockResolvedValueOnce({ ...V2_FACT, selector: { as_of: "2026-11-01", filing: null, mode: "as_of" }, value: 222 });

        const { rerender, result } = renderHook(
            ({ asOf }: { asOf: string }) => useV2Fact(factId, { asOf }),
            { initialProps: { asOf: "2026-08-01" }, wrapper: stableWrapper },
        );

        rerender({ asOf: "2026-11-01" });

        await waitFor(() => expect(result.current.data?.value).toBe(222));

        // Now resolve the earlier request late — active cutoff 2 must stay 222.
        await act(async () => {
            resolveFirst({ ...V2_FACT, selector: { as_of: "2026-08-01", filing: null, mode: "as_of" }, value: 111 });

            await Promise.resolve();
        });

        expect(result.current.data?.value).toBe(222);

        vi.mocked(getV2FactPlaces).mockRejectedValueOnce(revivedProblem(404, "not_found", "Missing historical place"));

        const places = renderHook(() => useV2FactPlaces(factId, { asOf: "2026-08-01" }), { wrapper: stableWrapper });

        await waitFor(() => expect(places.result.current.error).toBeInstanceOf(ApiRequestError));

        expect(getV2FactPlaces).toHaveBeenCalledTimes(1);

        expect(vi.mocked(getV2FactPlaces).mock.calls[0]?.[0].data).toMatchObject({ asOf: "2026-08-01", fact: factId });

        client.clear();
    });
});

describe("useV2FinancialsInfinite enabled gate and probeOnly mode", () => {
    it("respects enabled=false and composes with hydration and point-in-time exclusivity", async () => {
        vi.mocked(getV2Standardized).mockResolvedValue(V2_STANDARDIZED);

        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const stableWrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        const { rerender, result } = renderHook(
            ({ enabled }: { enabled: boolean }) => useV2FinancialsInfinite({
                basis: "standardized",
                company: "ASML",
                enabled,
                limit: 8,
                period: "annual",
                probeOnly: true,
                statement: ["income-statement"],
                view: "summary",
            }),
            { initialProps: { enabled: false }, wrapper: stableWrapper },
        );

        await act(async () => {
            await Promise.resolve();
        });

        expect(getV2Standardized).not.toHaveBeenCalled();

        rerender({ enabled: true });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getV2Standardized).toHaveBeenCalledTimes(1);

        expect(vi.mocked(getV2Standardized).mock.calls[0]?.[0]?.data).toMatchObject({
            company: "ASML",
            limit: 8,
            period: "annual",
            statement: ["income-statement"],
        });

        // Selected normal query reuses the exact same cached first page with 0 duplicate requests.
        const selected = renderHook(() => useV2FinancialsInfinite({
            basis: "standardized",
            company: "ASML",
            limit: 8,
            period: "annual",
            statement: ["income-statement"],
            view: "summary",
        }), { wrapper: stableWrapper });

        await waitFor(() => expect(selected.result.current.data?.pages).toHaveLength(1));

        expect(getV2Standardized).toHaveBeenCalledTimes(1);

        client.clear();
    });

    it("probeOnly disables retry, retryOnMount, pending polling, and automatic refetch on remount/focus/reconnect", async () => {
        vi.mocked(getV2Standardized).mockRejectedValueOnce(new Error("transient network error"));

        const client = new QueryClient({
            defaultOptions: {
                queries: {
                    refetchOnMount: true,
                    refetchOnReconnect: true,
                    refetchOnWindowFocus: true,
                    retry: 2,
                    retryDelay: 1,
                },
            },
        });

        const stableWrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        const probeInput = {
            basis: "standardized" as const,
            company: "ASML",
            limit: 8,
            period: "annual" as const,
            probeOnly: true,
            statement: ["income-statement" as const],
            view: "summary" as const,
        };

        const first = renderHook(() => useV2FinancialsInfinite(probeInput), { wrapper: stableWrapper });

        await waitFor(() => expect(first.result.current.error).not.toBeNull());

        expect(getV2Standardized).toHaveBeenCalledTimes(1);

        first.unmount();

        // Remounting a failed probe must not retryOnMount.
        const remounted = renderHook(() => useV2FinancialsInfinite(probeInput), { wrapper: stableWrapper });

        await act(async () => {
            await Promise.resolve();
        });

        expect(getV2Standardized).toHaveBeenCalledTimes(1);

        remounted.unmount();

        // Pending probe must not schedule refetchWhileCoveragePending polling or refetch on remount/focus/reconnect.
        vi.mocked(getV2Standardized).mockResolvedValueOnce(V2_STANDARDIZED_PENDING);

        const pendingInput = { ...probeInput, period: "ytd" as const };

        const pending = renderHook(() => useV2FinancialsInfinite(pendingInput), { wrapper: stableWrapper });

        await waitFor(() => expect(pending.result.current.data?.pages).toHaveLength(1));

        expect(getV2Standardized).toHaveBeenCalledTimes(2);

        const query = client.getQueryCache().find({
            queryKey: [
                "v2", "financials", FINANCIAL_CONTRACT_PIN, "standardized", "summary", "ASML",
                "income-statement", "ytd", "", "", "", "", 8, "", "", "0",
            ],
        });

        expect(query?.options).toMatchObject({
            refetchOnMount: false,
            refetchOnReconnect: false,
            refetchOnWindowFocus: false,
            retry: false,
            retryOnMount: false,
        });

        expect((query?.options as undefined | { refetchInterval?: unknown })?.refetchInterval).toBeUndefined();

        pending.unmount();

        const pendingRemount = renderHook(() => useV2FinancialsInfinite(pendingInput), { wrapper: stableWrapper });

        await act(async () => {
            window.dispatchEvent(new Event("focus"));

            window.dispatchEvent(new Event("online"));

            await Promise.resolve();
        });

        expect(getV2Standardized).toHaveBeenCalledTimes(2);

        pendingRemount.unmount();

        client.clear();
    });

    it("probeOnly never refreshes a stale multipage cache and seeds stale single-page cache only when safe", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const stableWrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

        const page1 = { ...V2_STANDARDIZED, has_more: true, next_cursor: "cursor-2" };

        const page2 = { ...V2_STANDARDIZED, has_more: false, next_cursor: null };

        const multiKey = [
            "v2", "financials", FINANCIAL_CONTRACT_PIN, "standardized", "summary", "ASML",
            "income-statement", "annual", "", "", "", "", 8, "", "", "0",
        ];

        // Seed a stale 2-page cache (> 10 min old).
        client.setQueryData(multiKey, { pageParams: [null, "cursor-2"], pages: [page1, page2] }, {
            updatedAt: Date.now() - 20 * 60 * 1000,
        });

        const freshFirstPage = { ...V2_STANDARDIZED, has_more: false, next_cursor: null };

        vi.mocked(getV2Standardized).mockResolvedValueOnce(freshFirstPage);

        const { result } = renderHook(() => useV2FinancialsInfinite({
            basis: "standardized",
            company: "ASML",
            limit: 8,
            period: "annual",
            probeOnly: true,
            statement: ["income-statement"],
            view: "summary",
        }), { wrapper: stableWrapper });

        await waitFor(() => expect(result.current.data?.pages).toEqual([freshFirstPage]));

        // Exactly one bounded first-page request (cursor: undefined); never refreshed page 2.
        expect(getV2Standardized).toHaveBeenCalledTimes(1);

        expect(vi.mocked(getV2Standardized).mock.calls[0]?.[0]?.data.cursor).toBeUndefined();

        // The stale multipage cache was neither refreshed nor truncated.
        expect(client.getQueryData<{ pages: Array<unknown> }>(multiKey)?.pages).toHaveLength(2);

        // Now test a stale 1-page cache: isolated first-page probe safely seeds the normal cache.
        const singleKey = [
            "v2", "financials", FINANCIAL_CONTRACT_PIN, "standardized", "summary", "ASML",
            "income-statement", "ytd", "", "", "", "", 8, "", "", "0",
        ];

        client.setQueryData(singleKey, { pageParams: [null], pages: [page1] }, {
            updatedAt: Date.now() - 20 * 60 * 1000,
        });

        vi.mocked(getV2Standardized).mockResolvedValueOnce(freshFirstPage);

        const ytd = renderHook(() => useV2FinancialsInfinite({
            basis: "standardized",
            company: "ASML",
            limit: 8,
            period: "ytd",
            probeOnly: true,
            statement: ["income-statement"],
            view: "summary",
        }), { wrapper: stableWrapper });

        await waitFor(() => expect(ytd.result.current.data?.pages).toEqual([freshFirstPage]));

        expect(getV2Standardized).toHaveBeenCalledTimes(2);

        expect(client.getQueryData<{ pages: Array<unknown> }>(singleKey)?.pages).toEqual([freshFirstPage]);

        client.clear();
    });
});
