import { afterEach, describe, expect, it, vi } from "vitest";

import type { RequestMeta } from "./request-meta";

import { DELIVERIES_PAGE_FIXTURE, FIXTURE_SECRET, WEBHOOK_ACTIVE, WEBHOOK_CREATED, WEBHOOK_SECRET, WEBHOOK_TEST_ACCEPTED, WEBHOOKS_PAGE_FIXTURE } from "../alerts/webhooks-fixtures";
import { ApiRequestError } from "./errors";
import { idempotencyKeyFor } from "./mutations";
import { REDACTED } from "./request-meta";

const env = vi.hoisted(() => ({ INVINITE_DATA_API_KEY: undefined as string | undefined, INVINITE_DATA_API_URL: "https://api.test" }));

vi.mock("../env", () => ({ env }));

const { createApiClient, recordApiRequests } = await import("./client.server");

const requests = await import("./webhooks-requests");

type Sent = { body: string; headers: Headers; method: string; url: string };

/** A mocked `fetch` answering `answer` and keeping what was sent (URL as encoded, method, headers, body). */
function mockFetch(answer: () => Response) {
    const sent: Array<Sent> = [];

    vi.stubGlobal("fetch", vi.fn(async (request: Request) => {
        sent.push({ body: await request.clone().text(), headers: request.headers, method: request.method, url: request.url });

        return answer();
    }));

    return sent;
}

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "X-Request-Id": "req_1" }, status });

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("the colon verbs reach the API as written (openapi-fetch path encoding)", () => {
    it("rotateWebhookSecret → POST /v1/webhooks/{id}:rotate-secret", async () => {
        const sent = mockFetch(json(WEBHOOK_SECRET));

        const answer = await requests.rotateWebhookSecretRequest(createApiClient("k"), "whk_1");

        expect(sent).toHaveLength(1);

        expect(sent[0]).toMatchObject({ method: "POST", url: "https://api.test/v1/webhooks/whk_1:rotate-secret" });

        expect(answer.previous_secret_expires_at).toBe(WEBHOOK_SECRET.previous_secret_expires_at);
    });

    it("testWebhook → POST /v1/webhooks/{id}:test, answering the event and delivery ids (202)", async () => {
        const sent = mockFetch(json(WEBHOOK_TEST_ACCEPTED, 202));

        expect(await requests.testWebhookRequest(createApiClient("k"), "whk_1")).toEqual(WEBHOOK_TEST_ACCEPTED);

        expect(sent[0]).toMatchObject({ method: "POST", url: "https://api.test/v1/webhooks/whk_1:test" });
    });

    it("an id with reserved characters is encoded inside the path, the verb stays", async () => {
        const sent = mockFetch(json(WEBHOOK_SECRET));

        await requests.rotateWebhookSecretRequest(createApiClient("k"), "dst/x y");

        expect(sent[0].url).toBe("https://api.test/v1/webhooks/dst%2Fx%20y:rotate-secret");
    });
});

describe("the other webhook operations", () => {
    it("list, get and the delivery log send their paging; delete answers an object for its 204; update is a PATCH", async () => {
        const sent = mockFetch(json(WEBHOOKS_PAGE_FIXTURE));

        await requests.listWebhooksRequest(createApiClient("k"), { cursor: "c1", limit: 200 });

        mockFetch(json(WEBHOOK_ACTIVE));

        await requests.getWebhookRequest(createApiClient("k"), "whk_1");

        const later = mockFetch(json(DELIVERIES_PAGE_FIXTURE));

        await requests.listWebhookDeliveriesRequest(createApiClient("k"), "whk_1", { cursor: "c2", limit: 100 });

        expect(sent[0].url).toBe("https://api.test/v1/webhooks?cursor=c1&limit=200");

        expect(later[0].url).toBe("https://api.test/v1/webhooks/whk_1/deliveries?cursor=c2&limit=100");

        const patch = mockFetch(json({ ...WEBHOOK_ACTIVE, status: "active" }));

        await requests.updateWebhookRequest(createApiClient("k"), "whk_1", { status: "active" });

        expect(patch[0]).toMatchObject({ method: "PATCH", url: "https://api.test/v1/webhooks/whk_1" });

        expect(JSON.parse(patch[0].body)).toEqual({ status: "active" });

        const removed = mockFetch(() => new Response(null, { status: 204 }));

        expect(await requests.deleteWebhookRequest(createApiClient("k"), "whk_1")).toEqual({ done: "deleted", id: "whk_1" });

        expect(removed[0]).toMatchObject({ method: "DELETE", url: "https://api.test/v1/webhooks/whk_1" });
    });

    it("createWebhook sends the submission's Idempotency-Key; a double submit of the same body sends the same key", async () => {
        const sent = mockFetch(json(WEBHOOK_CREATED, 201));

        const body = { url: "https://hooks.example.com/invinite-alerts" };

        let held = idempotencyKeyFor(null, body, () => "key-1");

        await requests.createWebhookRequest(createApiClient("k"), { body, idempotencyKey: held.key });

        held = idempotencyKeyFor(held, body, () => "key-2");

        await requests.createWebhookRequest(createApiClient("k"), { body, idempotencyKey: held.key });

        expect(sent.map(request => request.headers.get("Idempotency-Key"))).toEqual(["key-1", "key-1"]);

        expect(sent[0]).toMatchObject({ method: "POST", url: "https://api.test/v1/webhooks" });
    });

    it("a refused URL (private address) arrives as ApiRequestError with its param", async () => {
        mockFetch(() => new Response(
            JSON.stringify({ code: "invalid_parameter", detail: "url: private addresses are not allowed", docs_url: "https://x", param: "url", remedy: "r", request_id: "req_2", status: 400, title: "Invalid", type: "https://x" }),
            { headers: { "Content-Type": "application/problem+json" }, status: 400 },
        ));

        const error = await requests.createWebhookRequest(createApiClient("k"), { body: { url: "https://10.0.0.1/hook" } }).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(ApiRequestError);

        expect((error as ApiRequestError).body.param).toBe("url");
    });
});

describe("secrets never reach the browser through a read or the recorder", () => {
    it("a read answer is scrubbed of any secret / header value on the server (the contract has none; should it ever)", async () => {
        const leaking = { ...WEBHOOK_ACTIVE, headers: { "X-Receiver-Token": "tok_live_1" }, secret: "whsec_leak" };

        mockFetch(json({ ...WEBHOOKS_PAGE_FIXTURE, data: [leaking] }));

        const page = await requests.listWebhooksRequest(createApiClient("k"), {});

        mockFetch(json(leaking));

        const one = await requests.getWebhookRequest(createApiClient("k"), "whk_1");

        mockFetch(json(leaking));

        const updated = await requests.updateWebhookRequest(createApiClient("k"), "whk_1", { description: "x" });

        const text = JSON.stringify([page, one, updated]);

        expect(text).not.toContain("whsec_leak");

        expect(text).not.toContain("tok_live_1");

        expect(one.secret_hint).toBe("abcd");

        expect(one.header_names).toEqual(["X-Receiver-Token"]);
    });

    it("records a create's body with every header value redacted, never the key, never the answer's secret", async () => {
        mockFetch(json(WEBHOOK_CREATED, 201));

        const recorded: Array<RequestMeta> = [];

        await recordApiRequests(recorded, () => requests.createWebhookRequest(createApiClient("the-key"), {
            body: { description: "Prod", headers: { "Authorization": "Bearer tok_live_2", "X-Receiver-Token": "tok_live_3" }, url: "https://hooks.example.com/a" },
            idempotencyKey: "idem-1",
        }));

        expect(recorded).toHaveLength(1);

        expect(recorded[0]).toMatchObject({ method: "POST", operationId: "createWebhook", path: "/v1/webhooks", status: 201 });

        expect(recorded[0].body).toEqual({ description: "Prod", headers: { "Authorization": REDACTED, "X-Receiver-Token": REDACTED }, url: "https://hooks.example.com/a" });

        const text = JSON.stringify(recorded);

        for (const secret of ["the-key", "idem-1", "tok_live_2", "tok_live_3", FIXTURE_SECRET]) expect(text).not.toContain(secret);
    });

    it("records an update's replaced headers redacted, and the rotate / test writes by their colon-verb operation ids", async () => {
        mockFetch(json(WEBHOOK_ACTIVE));

        const recorded: Array<RequestMeta> = [];

        await recordApiRequests(recorded, () => requests.updateWebhookRequest(createApiClient("k"), "whk_1", { headers: { "X-Auth": "tok_live_4" } }));

        mockFetch(json(WEBHOOK_SECRET));

        await recordApiRequests(recorded, () => requests.rotateWebhookSecretRequest(createApiClient("k"), "whk_1"));

        mockFetch(json(WEBHOOK_TEST_ACCEPTED, 202));

        await recordApiRequests(recorded, () => requests.testWebhookRequest(createApiClient("k"), "whk_1"));

        expect(recorded.map(meta => meta.operationId)).toEqual(["updateWebhook", "rotateWebhookSecret", "testWebhook"]);

        expect(recorded[0].body).toEqual({ headers: { "X-Auth": REDACTED } });

        expect(JSON.stringify(recorded)).not.toContain("tok_live_4");

        expect(JSON.stringify(recorded)).not.toContain(WEBHOOK_SECRET.secret);
    });
});
