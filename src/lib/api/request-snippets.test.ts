import { afterEach, describe, expect, it, vi } from "vitest";

import type { RequestMeta } from "./request-meta";

import { hasSnippet, pythonLiteral, pythonOf, snippetOf, typescriptOf } from "./request-snippets";

const BASE = "https://api.test";

const meta = (patch: Partial<RequestMeta> = {}): RequestMeta => ({
    credits: 1,
    method: "GET",
    operationId: "listDividends",
    path: "/v1/dividends",
    query: { "ex_date.gte": "2026-01-01", "limit": "50", "symbol": "AAPL" },
    requestId: "req_1",
    status: 200,
    ...patch,
});

const fund = meta({ operationId: "getFund", path: "/v1/funds/SPY", query: {} });

const createAlert = meta({
    body: { condition: { symbols: ["AAPL"] }, enabled: true, note: null, type: "price" },
    method: "POST",
    operationId: "createAlert",
    path: "/v1/alerts",
    query: { validate_only: "true" },
});

describe("pythonOf", () => {
    it("one call: the SDK class and snake_case method, typed values, the key from the environment", () => {
        expect(pythonOf(BASE, [meta()])).toBe([
            "import os",
            "from datetime import date",
            "",
            "from invinite_data_api import ApiClient, Configuration, CorporateActionsApi",
            "",
            "configuration = Configuration(",
            "    host=\"https://api.test\",",
            "    access_token=os.environ[\"INVINITE_API_KEY\"],",
            ")",
            "",
            "with ApiClient(configuration) as client:",
            "    response = CorporateActionsApi(client).list_dividends(",
            "        ex_date_gte=date.fromisoformat(\"2026-01-01\"),",
            "        limit=50,",
            "        symbol=\"AAPL\",",
            "    )",
            "    print(response)",
        ].join("\n"));
    });

    it("a path parameter and a body (the model's from_dict, Python literals)", () => {
        const code = pythonOf(BASE, [fund, createAlert]);

        expect(code).toContain("from invinite_data_api import AlertsApi, ApiClient, Configuration, CreateAlertRequest, FundsApi");

        expect(code).toContain("FundsApi(client).get_fund(\n        fund=\"SPY\",\n    )");

        expect(code).toContain("validate_only=True,");

        expect(code).toContain("create_alert_request=CreateAlertRequest.from_dict({");

        expect(code).toContain("\"enabled\": True,");

        expect(code).toContain("\"note\": None,");
    });

    it("writes JSON as Python literals", () => {
        expect(pythonLiteral({ a: [1, false], b: null })).toBe("{\n    \"a\": [\n        1,\n        False,\n    ],\n    \"b\": None,\n}");
    });
});

describe("typescriptOf", () => {
    it("one call: camelCase request fields, dates as Date, numbers as numbers", () => {
        expect(typescriptOf(BASE, [meta()])).toBe([
            "import { Configuration, CorporateActionsApi } from \"@invinite-org/data-api-client\";",
            "",
            "const configuration = new Configuration({",
            "    accessToken: process.env.INVINITE_API_KEY,",
            "    basePath: \"https://api.test\",",
            "});",
            "",
            "const response = await new CorporateActionsApi(configuration).listDividends({",
            "    exDateGte: new Date(\"2026-01-01\"),",
            "    limit: 50,",
            "    symbol: \"AAPL\",",
            "});",
            "",
            "console.log(response);",
        ].join("\n"));
    });

    it("several calls number their answers; a body goes through the model's FromJSON", () => {
        const code = typescriptOf(BASE, [fund, createAlert]);

        expect(code).toContain("import { AlertsApi, Configuration, CreateAlertRequestFromJSON, FundsApi }");

        expect(code).toContain("const response1 = await new FundsApi(configuration).getFund({\n    fund: \"SPY\",\n});");

        expect(code).toContain("createAlertRequest: CreateAlertRequestFromJSON({");

        expect(code).toContain("validateOnly: true,");
    });
});

describe("snippetOf", () => {
    it("reads the key from the environment, never a value (the CLI reads it itself)", () => {
        for (const format of ["curl", "python", "typescript"] as const) {
            expect(snippetOf(format, BASE, [meta()])).toMatch(/INVINITE_API_KEY/);
        }
    });

    it("names the published SDK operations for an exact as-reported period", () => {
        const request = meta({
            operationId: "getAsReportedFinancialsDetailed",
            path: "/v1/financials/as-reported/detailed",
            query: { company: "AAPL", fiscal_quarter: "3", fiscal_year: "2026", limit: "1", period: "quarterly" },
        });

        expect(pythonOf(BASE, [request])).toContain("FinancialsApi(client).get_as_reported_financials_detailed(");

        expect(typescriptOf(BASE, [request])).toContain("new FinancialsApi(configuration).getAsReportedFinancialsDetailed({");

        expect(pythonOf(BASE, [request])).toContain("fiscal_quarter=3");

        expect(typescriptOf(BASE, [request])).toContain("fiscalQuarter: 3");
    });

    it("uses the current SDK parameters for CAGR calculations and Guidance", () => {
        const cagr = meta({
            operationId: "listCagr",
            path: "/v1/metrics/cagr",
            query: { company: "AAPL", expand: "calculations", horizon: "3", period: "annual" },
        });

        const guidance = meta({
            operationId: "listGuidance",
            path: "/v1/guidance",
            query: { company: "AAPL", period_kind: "fiscal_year", qualitative: "true" },
        });

        const python = pythonOf(BASE, [cagr, guidance]);

        const typescript = typescriptOf(BASE, [cagr, guidance]);

        expect(python).toContain("MetricsApi(client).list_cagr(");

        expect(python).toContain("expand=\"calculations\"");

        expect(python).toContain("horizon=3");

        expect(python).toContain("GuidanceApi(client).list_guidance(");

        expect(python).toContain("period_kind=\"fiscal_year\"");

        expect(python).toContain("qualitative=True");

        expect(typescript).toContain("new MetricsApi(configuration).listCagr({");

        expect(typescript).toContain("expand: \"calculations\"");

        expect(typescript).toContain("horizon: 3");

        expect(typescript).toContain("new GuidanceApi(configuration).listGuidance({");

        expect(typescript).toContain("periodKind: \"fiscal_year\"");

        expect(typescript).toContain("qualitative: true");
    });

    it("an operation outside the SDK / CLI is a comment", () => {
        const status = meta({ operationId: "statusGet", path: "/status", query: {} });

        expect(hasSnippet(status, "python")).toBe(false);

        expect(pythonOf(BASE, [status])).toContain("# GET /status: not in the SDK");

        expect(typescriptOf(BASE, [status])).toContain("// GET /status: not in the SDK");
    });
});

describe("permanent instrument_id server functions and captured-traffic snippets", () => {
    const LEADING_ZERO_ID = "01900000000070008000000000000001";

    const SECOND_ID = "019a1234567870008000123456789abc";

    afterEach(() => {
        vi.unstubAllGlobals();

        vi.restoreAllMocks();
    });

    it("captures real server-function traffic for old symbol vs new instrument_id and renders snippets without dummy symbols", async () => {
        vi.resetModules();

        vi.doMock("@tanstack/react-start/server", () => ({ getRequest: () => new Request("https://dashboard.test/rpc") }));

        vi.doMock("../env", () => ({ env: { INVINITE_DATA_API_URL: BASE } }));

        vi.doMock("@tanstack/react-start", () => {
            const builder = (validator?: { parse: (data: unknown) => unknown }) => ({
                handler: (handler: (request: { data: unknown }) => unknown) => (request: { data: unknown }) => handler({ data: validator ? validator.parse(request.data) : request.data }),
                inputValidator: (next: { parse: (data: unknown) => unknown }) => builder(next),
            });

            /** `request-middleware.ts` builds its middleware at import: the chain only has to accept the calls. */
            const middleware = { client: () => middleware, inputValidator: () => middleware, middleware: () => middleware, server: () => middleware };

            return { createMiddleware: () => middleware, createServerFn: () => builder() };
        });

        const { recordApiRequests } = await import("./client.server");

        const serverFns = await import("./server-functions");

        const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({
            currency: null,
            data: [{ instrument_id: LEADING_ZERO_ID, symbol: null }],
            has_more: false,
            instrument_id: LEADING_ZERO_ID,
            meta: {},
            next_cursor: null,
            symbol: null,
        }), {
            headers: { "Content-Type": "application/json", "X-Credits-Charged": "1", "X-Request-Id": "req_cap" },
            status: 200,
        })));

        vi.stubGlobal("fetch", fetchMock);

        const captured: Array<RequestMeta> = [];

        await recordApiRequests(captured, async () => {
            await serverFns.getInstruments({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID, limit: 10 } });

            await serverFns.getInstrument({ data: { apiKey: "k", symbol: "AAPL" } });

            await serverFns.getInstrument({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID } });

            await serverFns.getFund({ data: { apiKey: "k", expand: ["coverage"], instrumentId: LEADING_ZERO_ID } });

            await serverFns.getFundPositions({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID, limit: 25 } });

            await serverFns.getFundWeights({ data: { apiKey: "k", dimension: "sector", instrumentId: LEADING_ZERO_ID } });

            await serverFns.getV2Dividends({ data: { apiKey: "k", instrumentId: [LEADING_ZERO_ID, SECOND_ID], limit: 20 } });

            await serverFns.getV2DividendSummary({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID } });

            await serverFns.getV2Splits({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID } });

            await serverFns.getHolders({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID, source: "13f" } });

            await serverFns.getHolderChanges({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID } });
        });

        expect(captured.map(item => `${item.operationId}:${item.path}`)).toEqual([
            "listInstruments:/v1/instruments",
            "getInstrument:/v1/instruments/AAPL",
            `getInstrument:/v1/instruments/${LEADING_ZERO_ID}`,
            `getFund:/v1/funds/${LEADING_ZERO_ID}`,
            `listFundPositions:/v1/funds/${LEADING_ZERO_ID}/holdings`,
            `listFundWeights:/v1/funds/${LEADING_ZERO_ID}/weights`,
            "listDividends:/v1/dividends",
            "getDividendSummary:/v1/dividends/summary",
            "listSplits:/v1/splits",
            "listHolders:/v1/holders",
            "listHolderChanges:/v1/holder-changes",
        ]);

        // Every query-based ID request omits `symbol` (no dummy symbol) and preserves the exact leading-zero string.
        for (const item of captured.slice(6)) {
            expect(item.query).not.toHaveProperty("symbol");

            expect(item.query.instrument_id).toContain(LEADING_ZERO_ID);
        }

        // Captured dividends request carries one CSV `instrument_id` value.
        expect(captured[6].query.instrument_id).toBe(`${LEADING_ZERO_ID},${SECOND_ID}`);

        // Verify curl, CLI, Python, and TypeScript snippets preserve leading-zero strings and omit dummy symbols.
        const dividendsMeta = captured[6];

        const summaryMeta = captured[7];

        const holdersMeta = captured[9];

        expect(snippetOf("curl", BASE, [dividendsMeta])).toContain(`instrument_id=${encodeURIComponent(`${LEADING_ZERO_ID},${SECOND_ID}`)}`);

        expect(snippetOf("curl", BASE, [dividendsMeta])).not.toContain("symbol=");

        expect(snippetOf("cli", BASE, [summaryMeta])).toBe(`invd dividends summary --instrument-id ${LEADING_ZERO_ID}`);

        expect(snippetOf("cli", BASE, [holdersMeta])).toBe(`invd holders list --instrument-id ${LEADING_ZERO_ID} --source 13f`);

        expect(pythonOf(BASE, [summaryMeta])).toContain(`instrument_id="${LEADING_ZERO_ID}"`);

        expect(pythonOf(BASE, [summaryMeta])).not.toContain("symbol=");

        expect(typescriptOf(BASE, [summaryMeta])).toContain(`instrumentId: "${LEADING_ZERO_ID}"`);

        expect(typescriptOf(BASE, [summaryMeta])).not.toContain("symbol:");

        // Reject mixed selectors, malformed IDs, >50 IDs, 13dg + ID, and unwidened symbolSchema / fundSchema.
        const fiftyOne = Array.from({ length: 51 }, (_, index) => `0190000000007000800000000000${String(index).padStart(4, "0")}`);

        await expect(async () => serverFns.getInstruments({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID, query: "AAPL" } })).rejects.toThrow();

        await expect(async () => serverFns.getInstrument({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID, symbol: "AAPL" } as never })).rejects.toThrow();

        await expect(async () => serverFns.getInstrument({ data: { apiKey: "k", symbol: LEADING_ZERO_ID } })).rejects.toThrow();

        await expect(async () => serverFns.getFund({ data: { apiKey: "k", fund: LEADING_ZERO_ID } })).rejects.toThrow();

        await expect(async () => serverFns.getFund({ data: { apiKey: "k", fund: "SPY", instrumentId: LEADING_ZERO_ID } as never })).rejects.toThrow();

        await expect(async () => serverFns.getV2Dividends({ data: { apiKey: "k", instrumentId: SECOND_ID.toUpperCase() } })).rejects.toThrow();

        await expect(async () => serverFns.getV2Dividends({ data: { apiKey: "k", instrumentId: `${LEADING_ZERO_ID}\n` } })).rejects.toThrow();

        await expect(async () => serverFns.getV2Dividends({ data: { apiKey: "k", instrumentId: fiftyOne } })).rejects.toThrow();

        await expect(async () => serverFns.getV2DividendSummary({ data: { apiKey: "k", instrumentId: `${LEADING_ZERO_ID},${SECOND_ID}` } })).rejects.toThrow();

        await expect(async () => serverFns.getHolders({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID, source: "13dg" } })).rejects.toThrow(/13dg/);

        await expect(async () => serverFns.getHolderChanges({ data: { apiKey: "k", instrumentId: LEADING_ZERO_ID, symbol: "AAPL" } as never })).rejects.toThrow();
    });
});
