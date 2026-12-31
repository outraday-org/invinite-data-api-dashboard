import type { AsyncLocalStorage } from "node:async_hooks";

import { createClientRpc } from "@tanstack/react-start/client-rpc";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RequestMeta } from "./request-meta";

import { APPROVAL_UPDATE } from "../approvals/approval-fixtures";
import { approvalPollDelay } from "./approvals-queries";
import { ApiRequestError } from "./errors";

vi.mock("../env", () => ({ env: { INVINITE_DATA_API_KEY: undefined, INVINITE_DATA_API_URL: "https://api.test" } }));

const { createApiClient, recordApiRequests } = await import("./client.server");

const { approveChangeRequest, declineChangeRequest, getChangeApprovalRequest } = await import("./approvals-requests");

const CODE = "one-time-code-1";

const source = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

function mockFetch(answer: () => Promise<Response> | Response) {
    const sent: Array<{ body: string; method: string; url: string }> = [];

    vi.stubGlobal("fetch", vi.fn(async (request: Request) => {
        sent.push({ body: await request.clone().text(), method: request.method, url: request.url });

        return answer();
    }));

    return sent;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

/** The client transport reads the Start context, which only a request of the server has: an empty one for the test. */
function inStartContext<T>(call: () => T): T {
    const storage = (globalThis as typeof globalThis & { [key: symbol]: AsyncLocalStorage<{ startOptions: undefined }> })[Symbol.for("tanstack-start:start-storage-context")];

    return storage.run({ startOptions: undefined }, call);
}

describe("the approval requests", () => {
    it("read without the code, decide with it in the body only, and record it redacted", async () => {
        const sent = mockFetch(() => Response.json(APPROVAL_UPDATE));

        const recorded: Array<RequestMeta> = [];

        await recordApiRequests(recorded, async () => {
            await getChangeApprovalRequest(createApiClient("k"), "chg_1");

            await approveChangeRequest(createApiClient("k"), "chg_1", CODE);

            await declineChangeRequest(createApiClient("k"), "chg_1", CODE);
        });

        expect(sent).toEqual([
            { body: "", method: "GET", url: "https://api.test/v1/me/change-approvals/chg_1" },
            { body: JSON.stringify({ challenge: CODE }), method: "POST", url: "https://api.test/v1/me/change-approvals/chg_1:approve" },
            { body: JSON.stringify({ challenge: CODE }), method: "POST", url: "https://api.test/v1/me/change-approvals/chg_1:decline" },
        ]);

        expect(recorded.map(request => request.operationId)).toEqual(["getChangeApproval", "approveChange", "declineChange"]);

        expect(JSON.stringify(recorded)).not.toContain(CODE);
    });

    it("an answer without a body is no success", async () => {
        for (const status of [200, 502]) {
            mockFetch(() => new Response(null, { headers: { "Content-Length": "0" }, status }));

            await expect(approveChangeRequest(createApiClient("k"), "chg_1", CODE)).rejects.toMatchObject({ status });
        }
    });

    it("the code never reaches an address of a server function, a log or a store of the browser", async () => {
        const functions = source("lib/api/server-functions-approvals.ts");

        expect(functions.match(/createServerFn\(/g)).toHaveLength(3);

        expect(functions.match(/createServerFn\(\{ method: "POST" \}\)/g)).toHaveLength(3);

        const capture = vi.fn((_url: string, _options: RequestInit) => Promise.resolve(Response.json({})));

        vi.stubGlobal("fetch", capture);

        await inStartContext(() => createClientRpc("approveChange")({ data: { challenge: CODE }, method: "POST" }));

        expect(capture.mock.calls[0][0]).not.toContain(CODE);

        expect(capture.mock.calls[0][0]).not.toContain("?");

        for (const path of ["lib/api/server-functions-approvals.ts", "lib/api/approvals-requests.ts", "lib/api/approvals-queries.ts", "lib/approvals/challenge-store.ts", "components/approvals/approval-page.tsx", "components/approvals/approval-view.tsx"]) {
            expect(source(path), path).not.toMatch(/console\.|localStorage|sessionStorage|persist\(|toast/);
        }
    });
});

describe("approvalPollDelay", () => {
    const now = Date.parse(APPROVAL_UPDATE.expires_at) - 60_000;

    it("asks again right after an open change ends, by the API's word and not this clock's", () => {
        expect(approvalPollDelay(APPROVAL_UPDATE, null, now)).toBe(61_000);

        expect(approvalPollDelay(APPROVAL_UPDATE, null, now + 120_000)).toBe(15_000);
    });

    it("watches an approved change until a final state or a 404", () => {
        expect(approvalPollDelay({ ...APPROVAL_UPDATE, state: "approved" }, null, now)).toBe(5000);

        expect(approvalPollDelay({ ...APPROVAL_UPDATE, state: "approved" }, new ApiRequestError(404, { error: "not_found", message: "x" }), now)).toBe(false);

        for (const state of ["applied", "declined", "failed", "outcome_unknown"] as const) expect(approvalPollDelay({ ...APPROVAL_UPDATE, state }, null, now)).toBe(false);

        expect(approvalPollDelay(undefined, null, now)).toBe(false);
    });
});
