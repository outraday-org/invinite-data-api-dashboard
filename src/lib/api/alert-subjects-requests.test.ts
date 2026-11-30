import { afterEach, describe, expect, it, vi } from "vitest";
import type { paths } from "./alert-subjects-schema";
import type { RequestMeta } from "./request-meta";
import { resolveAlertSubjectsRequest } from "./alert-subjects-requests";
import { ALERT_SUBJECT_RESOLVER } from "./alert-subjects-metadata.gen";
import { operationOf } from "./request-meta";
vi.mock("../env", () => ({ env: { INVINITE_DATA_API_KEY: undefined, INVINITE_DATA_API_URL: "https://api.test" } }));
const { createTypedApiClient, recordApiRequests } = await import("./client.server");
afterEach(() => vi.unstubAllGlobals());
describe("authoritative alert subject API transport", () => {
    it("sends the user key only in authorization, preserves CIKs, adapts snake_case and records real credits", async () => {
        const sent: Array<Request> = [];
        vi.stubGlobal("fetch", vi.fn(async (request: Request) => {
            sent.push(request.clone());
            return Response.json({ data: [{ input: { kind: "cik", value: "0000320193" }, status: "found", subjects: [{
                key: "stock:AAPL:320193", kind: "stock", symbol: "AAPL", cik: "0000320193", name: "Apple", exchange: "XNAS",
                coverage: "covered", logo_url: null, is_active: true, own_registrant: true,
            }] }], has_more: false, next_cursor: null, meta: {} }, { headers: { "X-Credits-Charged": "1", "X-Request-Id": "req_lookup" } });
        }));
        const recorded: Array<RequestMeta> = [];
        const answer = await recordApiRequests(recorded, () => resolveAlertSubjectsRequest(createTypedApiClient<paths>("fixture-key"), {
            inputs: [{ kind: "cik", value: "0000320193" }], context: { type: "volume_spike", volumeMode: "session", assetClass: "stock" },
        }));
        expect(sent[0].url).toBe("https://api.test/v1/alert-subjects:resolve");
        expect(sent[0].headers.get("Authorization")).toBe("Bearer fixture-key");
        expect(await sent[0].json()).toEqual({ inputs: [{ kind: "cik", value: "0000320193" }], context: { type: "volume_spike", volume_mode: "session", asset_class: "stock" } });
        expect(answer.data[0]).toMatchObject({ input: { kind: "cik", value: "0000320193" }, subjects: [{ logoUrl: null, isActive: true, ownRegistrant: true }] });
        expect(recorded[0]).toMatchObject({ operationId: "resolveAlertSubjects", method: "POST", credits: 1, requestId: "req_lookup", status: 200 });
        expect(JSON.stringify(recorded)).not.toContain("fixture-key");
        expect(operationOf("resolveAlertSubjects")?.credits).toBe(ALERT_SUBJECT_RESOLVER.credits);
        expect(operationOf("resolveAlertSubjects")?.sdk).toBeNull();
    });
    it("preserves authoritative 503 problems with every indexed identity issue", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => Response.json({ title: "Unavailable", code: "unavailable", detail: "Verification unavailable", status: 503,
            errors: [{ param: "inputs[0]", code: "unavailable", detail: "AAPL: cannot verify" }], request_id: "req_failed", remedy: "Retry later" }, { status: 503 })));
        await expect(resolveAlertSubjectsRequest(createTypedApiClient<paths>("fixture-key"), { inputs: [{ kind: "symbol", value: "AAPL" }], context: { type: "filing" } }))
            .rejects.toMatchObject({ status: 503, code: "unavailable", body: { errors: [{ param: "inputs[0]" }], requestId: "req_failed" } });
    });
});
