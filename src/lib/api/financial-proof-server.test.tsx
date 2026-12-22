// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as QueriesModule from "@/lib/api/queries";

import { ApiRequestError } from "./errors";
import {
    apiRequestsMiddleware,
    CONTRACT_PIN_MISMATCH_CODE,
    FINANCIAL_CONTRACT_PIN,
    isContractPinMismatch,
    RELOAD_REQUIRED_MESSAGE,
} from "./request-middleware";

const fetchMock = vi.hoisted(() => vi.fn());

const searchState = vi.hoisted(() => ({
    current: {} as Record<string, unknown>,
    update: vi.fn(),
}));

const financialsQueryMock = vi.hoisted(() => vi.fn());

vi.mock("../env", () => ({ env: { INVINITE_DATA_API_URL: "https://api.example.test" } }));

vi.mock("@tanstack/react-start", () => {
    const builder = (validator?: { parse: (data: unknown) => unknown }) => ({
        handler: (handler: (request: { data: unknown }) => unknown) => (request: { data: unknown }) =>
            Promise.resolve().then(() => handler({ data: validator ? validator.parse(request.data) : request.data })),
        inputValidator: (next: { parse: (data: unknown) => unknown }) => builder(next),
    });

    const middlewareBuilder = (handlers: { client?: unknown; server?: unknown } = {}) => ({
        client: (fn: unknown) => middlewareBuilder({ ...handlers, client: fn }),
        options: handlers,
        server: (fn: unknown) => middlewareBuilder({ ...handlers, server: fn }),
    });

    return {
        createMiddleware: () => middlewareBuilder(),
        createServerFn: () => builder(),
    };
});

vi.mock("@/components/financials-pages/financials-search", () => ({
    useFinancialsSearch: () => [searchState.current, searchState.update],
}));

vi.mock("@/lib/api/queries", async (importOriginal) => {
    const actual = await importOriginal<typeof QueriesModule>();

    return {
        ...actual,
        useV2FinancialsInfinite: (input: unknown) => {
            financialsQueryMock(input);

            return { data: undefined, error: null, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false, isLoading: false };
        },
    };
});

vi.mock("@/components/ui/credit-hint", () => ({
    tierLabel: () => "PRO",
    usePlanAllows: () => false,
}));

vi.mock("@/components/financials-pages/point-in-time", () => ({
    CompanyPointInTimeControls: () => null,
    PointInTimeBanner: () => null,
}));

vi.mock("@/components/financials-pages/fiscal-year-range", () => ({
    FiscalYearRange: () => null,
}));

vi.mock("@/components/financials-presentation/financials-statements-view", () => ({
    FinancialsStatementsView: () => <div data-testid="statements-view" />,
    ViewButtons: () => null,
}));

vi.mock("@/components/financials-presentation/period-type-buttons", () => ({
    PeriodTypeButtons: () => null,
}));

vi.mock("@/components/financials-presentation/statement-select", () => ({
    StatementSelect: () => null,
}));

const {
    getV2AsReported,
    getV2Fact,
    getV2FactPlaces,
    getV2Standardized,
    getV2StandardizedDetailed,
    getV2StandardizedPresentation,
} = await import("./server-functions");

const { AsReportedFinancials } = await import("@/components/financials-pages/as-reported");

const { StandardizedFinancials } = await import("@/components/financials-pages/standardized");

const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        headers: { "Content-Type": "application/json" },
        status,
    });
}

function calledUrl(callIndex = 0): URL {
    const arg = fetchMock.mock.calls[callIndex]?.[0] as Request | string | undefined;

    if (!arg) throw new Error(`Missing fetch call at index ${callIndex}`);

    return new URL(typeof arg === "string" ? arg : arg.url);
}

beforeEach(() => {
    fetchMock.mockReset().mockImplementation(() => Promise.resolve(jsonResponse({ data: [], has_more: false, meta: {}, next_cursor: null })));

    globalThis.fetch = fetchMock as typeof fetch;

    searchState.current = {};

    searchState.update.mockReset();

    financialsQueryMock.mockReset();
});

afterEach(() => {
    globalThis.fetch = originalFetch;

    cleanup();
});

describe("outgoing URLs and query parameters after server validation", () => {
    it("forwards reported_only on all Standardized endpoints without leaking display_sign", async () => {
        await getV2Standardized({
            data: {
                apiKey: "fixture-key",
                asOf: "2026-09-01",
                company: "AAPL",
                period: "quarterly",
                reportedOnly: true,
                statement: ["income-statement"],
            },
        });

        await getV2StandardizedDetailed({
            data: {
                apiKey: "fixture-key",
                company: "AAPL",
                filing: "000032019326000026",
                period: "quarterly",
                reportedOnly: false,
                statement: ["income-statement"],
            },
        });

        await getV2StandardizedPresentation({
            data: {
                apiKey: "fixture-key",
                company: "AAPL",
                period: "annual",
                reportedOnly: true,
            },
        });

        const summaryUrl = calledUrl(0);

        expect(summaryUrl.pathname).toBe("/v1/financials/standardized");

        expect(summaryUrl.searchParams.get("as_of")).toBe("2026-09-01");

        expect(summaryUrl.searchParams.get("reported_only")).toBe("true");

        expect(summaryUrl.searchParams.has("display_sign")).toBe(false);

        const detailedUrl = calledUrl(1);

        expect(detailedUrl.pathname).toBe("/v1/financials/standardized/detailed");

        expect(detailedUrl.searchParams.get("filing")).toBe("0000320193-26-000026");

        expect(detailedUrl.searchParams.get("reported_only")).toBe("false");

        const presentationUrl = calledUrl(2);

        expect(presentationUrl.pathname).toBe("/v1/financials/standardized/presentation");

        expect(presentationUrl.searchParams.get("reported_only")).toBe("true");
    });

    it("forwards as_of / filing / max_depth / max_members on getV2Fact and getV2FactPlaces and rejects conflicting selectors", async () => {
        await getV2Fact({
            data: {
                apiKey: "fixture-key",
                asOf: "2026-08-01",
                factId: "0000320193|is_diluted_eps|quarterly|2025|4",
                maxDepth: 4,
                maxMembers: 50,
            },
        });

        const factUrl = calledUrl(0);

        expect(factUrl.pathname).toBe("/v1/facts/0000320193%7Cis_diluted_eps%7Cquarterly%7C2025%7C4");

        expect(factUrl.searchParams.get("as_of")).toBe("2026-08-01");

        expect(factUrl.searchParams.get("filing")).toBeNull();

        expect(factUrl.searchParams.get("max_depth")).toBe("4");

        expect(factUrl.searchParams.get("max_members")).toBe("50");

        await getV2FactPlaces({
            data: {
                apiKey: "fixture-key",
                fact: "0000320193|is_diluted_eps|quarterly|2025|4",
                filing: "000032019326000026",
                limit: 20,
                maxDepth: 3,
                maxMembers: 25,
                status: ["placed"],
            },
        });

        const placesUrl = calledUrl(1);

        expect(placesUrl.pathname).toBe("/v1/fact-places");

        expect(placesUrl.searchParams.get("fact")).toBe("0000320193|is_diluted_eps|quarterly|2025|4");

        expect(placesUrl.searchParams.get("filing")).toBe("0000320193-26-000026");

        expect(placesUrl.searchParams.get("max_depth")).toBe("3");

        expect(placesUrl.searchParams.get("max_members")).toBe("25");

        expect(placesUrl.searchParams.get("status")).toBe("placed");

        // Conflicting selectors fail Zod validation before any fetch.
        await expect(getV2Fact({
            data: {
                apiKey: "fixture-key",
                asOf: "2026-08-01",
                factId: "0000320193|is_diluted_eps|quarterly|2025|4",
                filing: "0000320193-26-000026",
            },
        })).rejects.toThrow(/as-of date or a filing accession/);

        await expect(getV2FactPlaces({
            data: {
                apiKey: "fixture-key",
                asOf: "2026-08-01",
                fact: "0000320193|is_diluted_eps|quarterly|2025|4",
                filing: "0000320193-26-000026",
            },
        })).rejects.toThrow(/as-of date or a filing accession/);

        // Fact selectors must never leak onto a documentVersion place lookup.
        await expect(getV2FactPlaces({
            data: {
                apiKey: "fixture-key",
                asOf: "2026-08-01",
                documentVersion: "dv_1",
            },
        })).rejects.toThrow(/Fact selectors apply only/);

        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("never issues a current locator fetch when a historical getV2FactPlaces request returns 404", async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse({ code: "not_found", detail: "No places at cutoff", status: 404, title: "Not found", type: "about:blank" }, 404));

        await expect(getV2FactPlaces({
            data: {
                apiKey: "fixture-key",
                asOf: "2025-01-31",
                fact: "0000320193|is_total_revenue|annual|2024|4",
            },
        })).rejects.toBeInstanceOf(ApiRequestError);

        expect(fetchMock).toHaveBeenCalledTimes(1);

        expect(calledUrl(0).searchParams.get("as_of")).toBe("2025-01-31");
    });

    it("preserves both display_sign and reported_only on As-Reported endpoints", async () => {
        await getV2AsReported({
            data: {
                apiKey: "fixture-key",
                company: "AAPL",
                displaySign: "cash_flow_direction",
                period: "quarterly",
                reportedOnly: true,
            },
        });

        const url = calledUrl(0);

        expect(url.pathname).toBe("/v1/financials/as-reported");

        expect(url.searchParams.get("display_sign")).toBe("cash_flow_direction");

        expect(url.searchParams.get("reported_only")).toBe("true");
    });
});

describe("client/server contract pin enforcement (open pre-cutover tab rejection)", () => {
    const middleware = apiRequestsMiddleware as unknown as {
        options: {
            client: (args: { next: (opts?: { sendContext?: unknown }) => Promise<unknown> }) => Promise<unknown>;
            server: (args: { context?: unknown; next: (opts?: { sendContext?: unknown }) => Promise<unknown> }) => Promise<unknown>;
        };
    };

    it("rejects an open pre-cutover tab (missing or stale client pin) BEFORE forwarding to the handler", async () => {
        const next = vi.fn();

        await expect(middleware.options.server({ context: undefined, next })).rejects.toMatchObject({
            code: CONTRACT_PIN_MISMATCH_CODE,
            extensions: { expected_pin: FINANCIAL_CONTRACT_PIN, origin: "client", received_pin: null, reload_required: true },
            message: RELOAD_REQUIRED_MESSAGE,
            status: 409,
        });

        await expect(middleware.options.server({ context: { contractPin: "19.7.0:stale" }, next })).rejects.toSatisfy(isContractPinMismatch);

        expect(next).not.toHaveBeenCalled();
    });

    it("accepts a matching client pin and echoes contractPin back; client fails closed if server pin is missing or stale", async () => {
        const serverNext = vi.fn().mockResolvedValue({ result: "ok" });

        await middleware.options.server({ context: { contractPin: FINANCIAL_CONTRACT_PIN }, next: serverNext });

        expect(serverNext).toHaveBeenCalledWith({
            sendContext: expect.objectContaining({ contractPin: FINANCIAL_CONTRACT_PIN }),
        });

        const clientNextOk = vi.fn().mockResolvedValue({
            context: { apiRequests: [], contractPin: FINANCIAL_CONTRACT_PIN },
            result: { ok: true },
        });

        await expect(middleware.options.client({ next: clientNextOk })).resolves.toMatchObject({ result: { ok: true } });

        expect(clientNextOk).toHaveBeenCalledWith({ sendContext: { contractPin: FINANCIAL_CONTRACT_PIN } });

        const clientNextStaleServer = vi.fn().mockResolvedValue({
            context: { apiRequests: [], contractPin: "19.7.0:old" },
            result: { stale: true },
        });

        await expect(middleware.options.client({ next: clientNextStaleServer })).rejects.toMatchObject({
            code: CONTRACT_PIN_MISMATCH_CODE,
            extensions: { origin: "server", reload_required: true },
            status: 409,
        });
    });
});

describe("Standardized and As-Reported filter controls, tooltips, and summary copy", () => {
    it("wires Reported only control, tooltip, active count, and reset on Standardized in both filter states", () => {
        const { rerender } = render(<StandardizedFinancials tabs={null} ticker="AAPL" />);

        const buttonOff = screen.getByRole("button", { name: "Reported only" });

        expect(buttonOff.getAttribute("aria-pressed")).toBe("false");

        expect(buttonOff.getAttribute("title")).toContain("excludes calculated, estimated and unknown values");

        expect(financialsQueryMock).toHaveBeenLastCalledWith(expect.objectContaining({ basis: "standardized", reportedOnly: undefined }));

        fireEvent.click(buttonOff);

        expect(searchState.update).toHaveBeenLastCalledWith({ reportedOnly: true });

        searchState.current = { reportedOnly: true };

        rerender(<StandardizedFinancials tabs={null} ticker="AAPL" />);

        const buttonOn = screen.getByRole("button", { name: "Reported only" });

        expect(buttonOn.getAttribute("aria-pressed")).toBe("true");

        expect(financialsQueryMock).toHaveBeenLastCalledWith(expect.objectContaining({ basis: "standardized", reportedOnly: true }));

        fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));

        expect(searchState.update).toHaveBeenLastCalledWith({
            asOf: undefined,
            filing: undefined,
            fyFrom: undefined,
            fyTo: undefined,
            reportedOnly: undefined,
        });
    });

    it("aligns As-Reported summary subtitle and Reported only tooltip with eligible XBRL and HTML sources", () => {
        render(<AsReportedFinancials tabs={null} ticker="AAPL" />);

        expect(screen.getByText(/eligible XBRL and HTML filing sources/i)).toBeTruthy();

        const button = screen.getByRole("button", { name: "Reported only" });

        expect(button.getAttribute("title")).toContain("eligible XBRL and HTML filings");

        expect(button.getAttribute("title")).toContain("excludes calculated, estimated and unknown values");
    });
});
