import { afterEach, describe, expect, it, vi } from "vitest";

import type { RequestMeta } from "./request-meta";

import { bulkDownload } from "../sec/bulk-fixtures";

vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => new Request("https://dashboard.test/rpc") }));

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

const { createBulkExport, getBulkExportDownload } = await import("./server-functions-bulk");

const exportId = "bx_01JDXR2A4B6C8D0E2F4G6H8J0K";

afterEach(() => vi.unstubAllGlobals());

describe("bulk export download server transport", () => {
    it.each([
        { company: ["AAPL"], dataset: "f13", from: "2026-01-01", to: "2026-06-30" },
        { columns: ["is_total_revenue"], dataset: "metrics" },
        { dataset: "metrics", update_of: exportId },
    ])("rejects a create or update without an approved ceiling: %j", async (body) => {
        const fetchMock = vi.fn();

        vi.stubGlobal("fetch", fetchMock);

        const call = createBulkExport as (options: { data: unknown }) => Promise<unknown>;

        await expect(call({ data: { apiKey: "test-bulk-key", body } })).rejects.toThrow();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("carries the approved ceiling through the RPC and into the API request and copied request metadata", async () => {
        const sent: Array<Request> = [];

        vi.stubGlobal("fetch", (request: Request) => {
            sent.push(request.clone());

            return Promise.resolve(Response.json(bulkDownload()));
        });

        const recorded: Array<RequestMeta> = [];

        await recordApiRequests(recorded, () => getBulkExportDownload({ data: { apiKey: "test-bulk-key", exportId, maxCredits: 250 } }));

        expect(sent).toHaveLength(1);

        expect(sent[0].url).toBe(`https://api.example.test/v1/bulk/exports/${exportId}/download?max_credits=250`);

        expect(recorded[0].query).toEqual({ max_credits: "250" });

        expect(JSON.stringify(recorded)).not.toContain("test-bulk-key");
    });

    it.each([undefined, 0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("rejects a missing or invalid approval ceiling before any API request: %s", async (maxCredits) => {
        const fetchMock = vi.fn();

        vi.stubGlobal("fetch", fetchMock);

        const call = getBulkExportDownload as (options: { data: unknown }) => Promise<unknown>;

        await expect(call({ data: { apiKey: "test-bulk-key", exportId, maxCredits } })).rejects.toThrow();

        expect(fetchMock).not.toHaveBeenCalled();
    });
});
