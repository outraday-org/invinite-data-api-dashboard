import { afterEach, describe, expect, it, vi } from "vitest";

import type { paths } from "./alert-subjects-schema";
import type { RequestMeta } from "./request-meta";

import { ALERT_SUBJECT_RESOLVER } from "./alert-subjects-metadata.gen";
import { resolveAlertSubjectsRequest } from "./alert-subjects-requests";
import { operationOf } from "./request-meta";

vi.mock("../env", () => ({ env: { INVINITE_DATA_API_KEY: undefined, INVINITE_DATA_API_URL: "https://api.test" } }));

const { createTypedApiClient, recordApiRequests } = await import("./client.server");

afterEach(() => vi.unstubAllGlobals());

describe("authoritative alert subject API transport", () => {
    it("sends the user key only in authorization, preserves CIKs, adapts snake_case and records real credits", async () => {
        const sent: Array<Request> = [];

        vi.stubGlobal("fetch", vi.fn((request: Request) => {
            sent.push(request.clone());

            return Promise.resolve(Response.json({ data: [{ input: { kind: "cik", value: "0000320193" }, status: "found", subjects: [{
                cik: "0000320193", coverage: "covered", exchange: "XNAS", is_active: true, key: "stock:AAPL:320193", kind: "stock",
                logo_url: null, name: "Apple", own_registrant: true, symbol: "AAPL",
            }] }], has_more: false, meta: {}, next_cursor: null }, { headers: { "X-Credits-Charged": "1", "X-Request-Id": "req_lookup" } }));
        }));

        const recorded: Array<RequestMeta> = [];

        const answer = await recordApiRequests(recorded, () => resolveAlertSubjectsRequest(createTypedApiClient<paths>("fixture-key"), {
            context: { assetClass: "stock", type: "volume_spike", volumeMode: "session" }, inputs: [{ kind: "cik", value: "0000320193" }],
        }));

        expect(sent[0].url).toBe("https://api.test/v1/alert-subjects:resolve");

        expect(sent[0].headers.get("Authorization")).toBe("Bearer fixture-key");

        expect(await sent[0].json()).toEqual({ context: { asset_class: "stock", type: "volume_spike", volume_mode: "session" }, inputs: [{ kind: "cik", value: "0000320193" }] });

        expect(answer.data[0]).toMatchObject({ input: { kind: "cik", value: "0000320193" }, subjects: [{ isActive: true, logoUrl: null, ownRegistrant: true }] });

        expect(recorded[0]).toMatchObject({ credits: 1, method: "POST", operationId: "resolveAlertSubjects", requestId: "req_lookup", status: 200 });

        expect(JSON.stringify(recorded)).not.toContain("fixture-key");

        expect(operationOf("resolveAlertSubjects")?.credits).toBe(ALERT_SUBJECT_RESOLVER.credits);

        expect(operationOf("resolveAlertSubjects")).toMatchObject({
            cli: { action: "resolve-subjects", group: "alerts" },
            sdk: { className: "AlertsApi", ts: "resolveAlertSubjects" },
        });
    });

    it("preserves authoritative 503 problems with every indexed identity issue", async () => {
        vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(Response.json({ code: "unavailable", detail: "Verification unavailable", errors: [{ code: "unavailable", detail: "AAPL: cannot verify", param: "inputs[0]" }], remedy: "Retry later",
            request_id: "req_failed", status: 503, title: "Unavailable" }, { status: 503 }))));

        await expect(resolveAlertSubjectsRequest(createTypedApiClient<paths>("fixture-key"), { context: { type: "filing" }, inputs: [{ kind: "symbol", value: "AAPL" }] }))
            .rejects.toMatchObject({ body: { errors: [{ param: "inputs[0]" }], requestId: "req_failed" }, code: "unavailable", status: 503 });
    });
});
