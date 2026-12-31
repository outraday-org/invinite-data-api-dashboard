import { afterEach, describe, expect, it, vi } from "vitest";

import type { RequestMeta } from "./request-meta";
import type { V2IndicatorCatalogResponse } from "./types";

import { recordApiRequests } from "./client.server";
import { getIndicatorCatalog } from "./server-functions";

const mocks = vi.hoisted(() => ({ methods: new WeakMap<object, string>(), request: vi.fn<() => Request>() }));

vi.mock("../env", () => ({ env: { INVINITE_DATA_API_URL: "https://api.example.test" } }));

vi.mock("@tanstack/react-start/server", () => ({ getRequest: mocks.request }));

vi.mock("@tanstack/react-start", () => {
    const builder = (method: string, validator?: { parse: (data: unknown) => unknown }) => ({
        handler: (handler: (request: { data: unknown }) => unknown) => {
            const invoke = (request: { data: unknown }) => Promise.resolve().then(() => handler({ data: validator?.parse(request.data) }));

            mocks.methods.set(invoke, method);

            return invoke;
        },
        inputValidator: (next: { parse: (data: unknown) => unknown }) => builder(method, next),
    });

    /** `request-middleware.ts` builds its middleware at import: the chain only has to accept the calls. */
    const middleware = { client: () => middleware, inputValidator: () => middleware, middleware: () => middleware, server: () => middleware };

    return { createMiddleware: () => middleware, createServerFn: ({ method }: { method: string }) => builder(method) };
});

afterEach(() => vi.unstubAllGlobals());

const page: V2IndicatorCatalogResponse = {
    data: [{ eligible: true, group: "trend", id: "sma", name: "Simple moving average", params: [
        { default: 20, description: "Length in bars", minimum: 1, name: "length", type: "integer" },
    ], reason: null, series_keys: ["value"] }],
    has_more: false, meta: {}, next_cursor: null,
};

describe("indicator catalog request", () => {
    it("uses POST RPC and the recorded, authenticated upstream GET with only cursor and limit", async () => {
        mocks.request.mockReturnValue(new Request("https://dashboard.example.test/_serverFn"));

        const upstream = vi.fn<(request: Request) => Promise<Response>>().mockResolvedValue(Response.json(page, {
            headers: { "X-Credits-Charged": "1", "X-Request-Id": "req_1" },
        }));

        vi.stubGlobal("fetch", upstream);

        const recorded: Array<RequestMeta> = [];

        await expect(recordApiRequests(recorded, () => getIndicatorCatalog({ data: { apiKey: " test-key ", cursor: "opaque+cursor=", limit: 200 } }))).resolves.toEqual(page);

        const request = upstream.mock.lastCall?.[0];

        expect(mocks.methods.get(getIndicatorCatalog)).toBe("POST");

        expect(request?.method).toBe("GET");

        expect(request?.headers.get("authorization")).toBe("Bearer test-key");

        expect([...new URL(request?.url ?? "").searchParams.entries()]).toEqual([["cursor", "opaque+cursor="], ["limit", "200"]]);

        expect(recorded).toMatchObject([{ credits: 1, method: "GET", operationId: "listIndicatorCatalog", path: "/v1/catalog/indicators", requestId: "req_1", status: 200 }]);

        expect(JSON.stringify(recorded)).not.toContain("test-key");
    });

    it.each([{ limit: 0 }, { limit: 201 }, { limit: 1.5 }, { cursor: "" }, { cursor: " " }, { fields: "id" }])("rejects invalid input %j before fetching", async (invalid) => {
        const upstream = vi.fn();

        vi.stubGlobal("fetch", upstream);

        await expect(getIndicatorCatalog({ data: { apiKey: "test-key", ...invalid } })).rejects.toThrow();

        expect(upstream).not.toHaveBeenCalled();
    });

    it("preserves a plan denial as the API's status-aware problem", async () => {
        mocks.request.mockReturnValue(new Request("https://dashboard.example.test/_serverFn"));

        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ code: "plan_required", detail: "Upgrade required", status: 403, title: "Forbidden", type: "about:blank" }, { status: 403 })));

        await expect(getIndicatorCatalog({ data: { apiKey: "test-key" } })).rejects.toMatchObject({ code: "plan_required", message: "Upgrade required", status: 403 });
    });

    it("passes request cancellation to the upstream GET", async () => {
        const abort = new AbortController();

        mocks.request.mockReturnValue(new Request("https://dashboard.example.test/_serverFn", { signal: abort.signal }));

        vi.stubGlobal("fetch", vi.fn((request: Request) => {
            abort.abort();

            request.signal.throwIfAborted();
        }));

        await expect(getIndicatorCatalog({ data: { apiKey: "test-key" } })).rejects.toMatchObject({ name: "AbortError" });
    });
});
