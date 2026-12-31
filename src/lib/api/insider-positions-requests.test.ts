import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetch: vi.fn<typeof fetch>(), getRequest: vi.fn<() => Request>() }));

vi.mock("../env", () => ({ env: { INVINITE_DATA_API_URL: "https://api.example.test" } }));

vi.mock("@tanstack/react-start", () => {
    const builder = (method: string, validator?: { parse: (value: unknown) => unknown }) => ({
        handler: (handler: (ctx: { data: unknown; signal?: AbortSignal }) => unknown) =>
            Object.assign((request: { data: unknown; signal?: AbortSignal }) => Promise.resolve().then(() =>
                handler({ data: validator?.parse(request.data), signal: request.signal })), { rpcMethod: method }),
        inputValidator: (next: { parse: (value: unknown) => unknown }) => builder(method, next),
    });

    /** `request-middleware.ts` builds its middleware at import: the chain only has to accept the calls. */
    const middleware = { client: () => middleware, inputValidator: () => middleware, middleware: () => middleware, server: () => middleware };

    return { createMiddleware: () => middleware, createServerFn: ({ method }: { method: string }) => builder(method) };
});

vi.mock("@tanstack/react-start/server", () => ({ getRequest: mocks.getRequest }));

vi.stubGlobal("fetch", mocks.fetch);

const { getInsiderPosition, listInsiderPositionObservations, listInsiderPositions } = await import("./server-functions");

beforeEach(() => {
    mocks.getRequest.mockReset().mockReturnValue(new Request("https://dashboard.example.test/_serverFn"));

    mocks.fetch.mockReset().mockImplementation(() => Promise.resolve(Response.json({})));
});

function calledRequest() {
    const input = mocks.fetch.mock.lastCall?.[0];

    expect(input).toBeInstanceOf(Request);

    if (!(input instanceof Request)) throw new Error("Missing upstream request");

    return input;
}

describe("Insider Positions server functions", () => {
    it("declares POST for all key-bearing RPCs and keeps credentials out of upstream GET URLs", async () => {
        await listInsiderPositions({ data: { apiKey: " positions-example-key ", company: "CAT" } });

        const request = calledRequest();

        for (const read of [listInsiderPositions, getInsiderPosition, listInsiderPositionObservations]) {
            expect(read).toHaveProperty("rpcMethod", "POST");
        }

        expect(request.method).toBe("GET");

        expect(request.headers.get("Authorization")).toBe("Bearer positions-example-key");

        expect(request.url).toBe("https://api.example.test/v1/insider-positions?company=CAT");
    });

    it.each([undefined, false, true])("sends only the deliberate include_unresolved value (%s)", async (includeUnresolved) => {
        await listInsiderPositions({ data: {
            apiKey: "fixture-key", company: "CAT,123", cursor: "cursor.signature", includeUnresolved,
            isDerivative: false, limit: 200, owner: "0000123456,987", securityClass: "common:A", snapshot: "pin.signature", state: "all",
        } });

        const params = new URL(calledRequest().url).searchParams;

        expect(Object.fromEntries(params)).toEqual({
            company: "CAT,123", cursor: "cursor.signature", is_derivative: "false",
            limit: "200", owner: "0000123456,987", security_class: "common:A", snapshot: "pin.signature", state: "all",
            ...(includeUnresolved === undefined ? {} : { include_unresolved: String(includeUnresolved) }),
        });
    });

    it("accepts owner scope and keeps a pinned issue detail and its pages on their own GET routes", async () => {
        await listInsiderPositions({ data: { apiKey: "fixture-key", owner: "123" } });

        expect(calledRequest().url).toBe("https://api.example.test/v1/insider-positions?owner=123");

        await getInsiderPosition({ data: { apiKey: "fixture-key", id: "issue-1", snapshot: "pin.signature" } });

        expect(calledRequest().url).toBe("https://api.example.test/v1/insider-positions/issue-1?snapshot=pin.signature");

        await listInsiderPositionObservations({ data: {
            apiKey: "fixture-key", cursor: "observation.signature", id: "issue-1", limit: 5, snapshot: "pin.signature",
        } });

        expect(new URL(calledRequest().url)).toMatchObject({
            pathname: "/v1/insider-positions/issue-1/observations",
            search: "?cursor=observation.signature&limit=5&snapshot=pin.signature",
        });
    });

    it.each([
        {},
        { company: " " },
        { company: "CAT,,AAPL" },
        { company: Array.from({ length: 51 }, () => "CAT").join(",") },
        { owner: "0" },
        { owner: "CAT" },
        { company: "CAT", limit: 201 },
        { company: "CAT", limit: 0 },
        { company: "CAT", cursor: "invalid-token" },
        { company: "CAT", securityClass: "a".repeat(129) },
        { company: "CAT", snapshot: `${"a".repeat(4095)}.b` },
    ])("refuses an invalid list request before fetch: %j", async (params) => {
        await expect(listInsiderPositions({ data: { apiKey: "fixture-key", ...params } })).rejects.toThrow();

        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it.each(["bad/id", "..", "", "a".repeat(129)])("rejects malformed drilldown id %s before fetch", async (id) => {
        await expect(getInsiderPosition({ data: { apiKey: "fixture-key", id, snapshot: "pin.signature" } })).rejects.toThrow();

        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it("aborts the upstream request when the POST RPC request is cancelled", async () => {
        const controller = new AbortController();

        mocks.getRequest.mockReturnValue(new Request("https://dashboard.example.test/_serverFn", { signal: controller.signal }));

        await getInsiderPosition({ data: { apiKey: "fixture-key", id: "issue-1", snapshot: "pin.signature" } });

        const request = calledRequest();

        expect(request.signal.aborted).toBe(false);

        controller.abort();

        expect(request.signal.aborted).toBe(true);
    });

    it("retains the upstream typed restart problem", async () => {
        mocks.fetch.mockResolvedValueOnce(Response.json({
            code: "restart_required", detail: "Read a fresh snapshot.", request_id: "req_test", status: 409,
            title: "Snapshot expired", type: "about:blank",
        }, { status: 409 }));

        await expect(getInsiderPosition({ data: { apiKey: "fixture-key", id: "issue-1", snapshot: "pin.signature" } }))
            .rejects.toMatchObject({ code: "restart_required", requestId: "req_test", status: 409 });
    });
});
