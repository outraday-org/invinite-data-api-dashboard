import { beforeEach, describe, expect, it, vi } from "vitest";

import type * as CagrCapabilityModule from "./cagr-capability";

import { V2_CAGR_CALCULATIONS } from "../financials/v2-fixtures";

const mocks = vi.hoisted(() => ({ get: vi.fn(), supported: false }));

vi.mock("../env", () => ({ env: { INVINITE_DATA_API_URL: "https://api.example.test" } }));

vi.mock("./client.server", () => ({ createApiClient: () => ({ GET: mocks.get }) }));

vi.mock("./cagr-capability", () => ({ cagrCalculationsSupported: () => mocks.supported }));

vi.mock("@tanstack/react-start", () => {
    const builder = (validator?: { parse: (data: unknown) => unknown }) => ({
        handler: (handler: (request: { data: unknown }) => unknown) => (request: { data: unknown }) => Promise.resolve().then(() => handler({ data: validator ? validator.parse(request.data) : request.data })),
        inputValidator: (next: { parse: (data: unknown) => unknown }) => builder(next),
    });

    /** `request-middleware.ts` builds its middleware at import: the chain only has to accept the calls. */
    const middleware = { client: () => middleware, inputValidator: () => middleware, middleware: () => middleware, server: () => middleware };

    return { createMiddleware: () => middleware, createServerFn: () => builder() };
});

const { getV2Cagr } = await import("./server-functions");

beforeEach(() => {
    mocks.supported = false;

    mocks.get.mockReset().mockResolvedValue({ data: { data: [], has_more: false, meta: {}, next_cursor: null }, response: new Response() });
});

describe("CAGR POST input and official-contract activation", () => {
    it("activates explanations from the actual published operation metadata", async () => {
        const { cagrCalculationsSupported } = await vi.importActual<typeof CagrCapabilityModule>("./cagr-capability");

        expect(cagrCalculationsSupported()).toBe(true);
    });

    it("keeps unexpanded reads and rejects an unsupported expansion before requesting", async () => {
        await getV2Cagr({ data: { apiKey: "fixture-key", company: "AAPL", period: "annual" } });

        expect(mocks.get.mock.lastCall?.[1].params.query.expand).toBeUndefined();

        await expect(getV2Cagr({ data: { company: "AAPL", expand: "calculations", period: "annual" } })).rejects.toThrow("not supported");

        expect(mocks.get).toHaveBeenCalledTimes(1);
    });

    it("forwards expansion, horizon and cursor exactly once after the official capability is present", async () => {
        mocks.supported = true;

        await getV2Cagr({ data: { apiKey: "fixture-key", company: "AAPL", cursor: "cursor_1", expand: "calculations", horizon: 5, period: "annual" } });

        expect(mocks.get).toHaveBeenCalledTimes(1);

        expect(mocks.get).toHaveBeenCalledWith("/v1/metrics/cagr", { params: { query: expect.objectContaining({ company: "AAPL", cursor: "cursor_1", expand: "calculations", horizon: 5, period: "annual" }) } });
    });

    it("preserves exact returned keys, statuses, missing/invalid side arrays and non-Q4 coordinates from durable fixtures ([FU3497])", async () => {
        mocks.supported = true;

        const base = V2_CAGR_CALCULATIONS.data[0];

        const fixtureResponse = {
            data: [
                base,
                {
                    ...base,
                    calculations: {
                        cagr_free_cash_flow: {
                            end: { fact_id: "f-end", fiscal_quarter: 1, fiscal_year: 2025, unit: "shares", value: 200 },
                            invalid: ["end"],
                            start: { fact_id: "f-start", fiscal_quarter: 1, fiscal_year: 2020, unit: "USD", value: 100 },
                            status: "invalid_input" as const,
                        },
                        cagr_net_income: {
                            end: { fact_id: null, fiscal_quarter: 1, fiscal_year: 2025, unit: null, value: null },
                            missing: ["start", "end"],
                            start: { fact_id: null, fiscal_quarter: 1, fiscal_year: 2020, unit: null, value: null },
                            status: "missing_input" as const,
                        },
                    },
                    calendar_quarter: 1,
                    calendar_year: 2025,
                    facts: {},
                    fiscal_quarter: 1,
                    fiscal_year: 2025,
                    horizon: 5,
                    period_end: "2025-03-31",
                },
            ],
            has_more: false,
            meta: { coverage: { state: "partial" as const } },
            next_cursor: null,
        };

        mocks.get.mockResolvedValue({ data: fixtureResponse, response: new Response() });

        const result = await getV2Cagr({ data: { apiKey: "fixture-key", company: "AAPL", expand: "calculations", period: "annual" } });

        expect(result.data).toHaveLength(2);

        const [first, second] = result.data;

        expect(Object.keys(first.calculations ?? {}).sort()).toEqual([
            "computed_negative",
            "computed_zero",
            "history",
            "invalid",
            "legacy",
            "missing",
            "negative",
            "numeric",
            "sign_down",
            "sign_up",
            "zero",
        ]);

        expect(first.calculations?.invalid).toMatchObject({ invalid: ["start", "end"], status: "invalid_input" });

        expect(first.calculations?.missing).toMatchObject({ missing: ["start"], status: "missing_input" });

        expect(first.calculations?.sign_down).toMatchObject({ direction: "positive_to_negative", status: "sign_change" });

        expect(first.calculations?.sign_up).toMatchObject({ direction: "negative_to_positive", status: "sign_change" });

        expect(first.calculations?.legacy).toEqual({ status: "not_evaluated" });

        expect(second.fiscal_quarter).toBe(1);

        expect(Object.keys(second.calculations ?? {}).sort()).toEqual(["cagr_free_cash_flow", "cagr_net_income"]);

        expect(second.calculations?.cagr_net_income).toMatchObject({ missing: ["start", "end"], status: "missing_input" });

        expect(second.calculations?.cagr_free_cash_flow).toMatchObject({ invalid: ["end"], status: "invalid_input" });

        expect(result.meta).toEqual({ coverage: { state: "partial" } });
    });
});
