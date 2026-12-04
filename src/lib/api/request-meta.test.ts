import { describe, expect, it } from "vitest";

import { TIER_BADGE_LABELS } from "@/components/ui/credit-hint";

import type { RequestMeta } from "./request-meta";

import { OPERATIONS, PLAN_ORDER, STREAM_TIER } from "./operations.gen";
import { cliOf, curlOf, fileRequests, FREE_EXCLUDED_PATHS, freeExcluded, planReaches, REDACTED, redactSecrets, requestMetaOf, requestsOf, shareWithRequests } from "./request-meta";

const meta = (patch: Partial<RequestMeta> = {}): RequestMeta => ({
    credits: 1,
    method: "GET",
    operationId: "listInsiderTrades",
    path: "/v1/insider-trades",
    query: { "company": "AAPL", "filed_at.gte": "2026-01-01", "limit": "50" },
    requestId: "req_1",
    status: 200,
    ...patch,
});

describe("requestMetaOf (server recorder)", () => {
    it("reads the operation, the concrete path, the query as sent and the answer's headers — never a request header", () => {
        const recorded = requestMetaOf({
            headers: new Headers({ "X-Credits-Charged": "2", "X-Request-Id": "req_9" }),
            method: "get",
            schemaPath: "/v1/funds/{fund}",
            status: 200,
            url: "https://api.test/v1/funds/SPY?expand=a&tag=x&tag=y",
        });

        expect(recorded).toEqual({
            credits: 2,
            method: "GET",
            operationId: "getFund",
            path: "/v1/funds/SPY",
            query: { expand: "a", tag: ["x", "y"] },
            requestId: "req_9",
            status: 200,
        });

        expect(JSON.stringify(recorded)).not.toMatch(/Bearer|Authorization/i);
    });

    it("an unknown route is `unknown`, a missing header null", () => {
        expect(requestMetaOf({ method: "GET", schemaPath: "/v9/x", url: "https://api.test/v9/x" })).toMatchObject({ credits: null, operationId: "unknown", requestId: null });
    });
});

describe("curlOf / cliOf", () => {
    it("the curl uses $INVINITE_API_KEY and the exact URL", () => {
        expect(curlOf("https://api.data.invinite.com/", meta())).toBe(
            "curl -sS -H \"Authorization: Bearer $INVINITE_API_KEY\" 'https://api.data.invinite.com/v1/insider-trades?company=AAPL&filed_at.gte=2026-01-01&limit=50'",
        );
    });

    it("the CLI line puts the positional parameter first and every other one as its long flag", () => {
        expect(cliOf(meta())).toBe("invd insider-trades list AAPL --filed-at-gte 2026-01-01 --limit 50");

        expect(cliOf(meta({ operationId: "getInstrument", path: "/v1/instruments/BRK.B", query: {} }))).toBe("invd instruments get BRK.B");

        expect(cliOf(meta({ operationId: "unknown" }))).toBeNull();
    });

    it("keeps query flags and shell-quotes the recorded redacted JSON body", () => {
        const recorded = requestMetaOf({
            body: { headers: { "X-Api-Key": "test-secret-value" }, label: "O'Reilly" },
            method: "POST",
            schemaPath: "/v1/alerts",
            url: "https://api.test/v1/alerts?validate_only=true",
        });

        expect(cliOf(recorded)).toBe(
            String.raw`invd alerts create --validate-only --body '{"headers":{"X-Api-Key":"[redacted]"},"label":"O'\''Reilly"}'`,
        );

        expect(cliOf(recorded)).not.toContain("test-secret-value");

        expect(cliOf({ ...recorded, query: { validate_only: "false" } })).toContain(" --no-validate-only --body ");
    });

    it("copies the registered Screen POST with its cursor, limit, and quoted body", () => {
        const recorded = requestMetaOf({
            body: { filters: [{ field: "sector", op: "eq", value: "Investor's example" }] },
            method: "POST",
            schemaPath: "/v1/screen",
            url: "https://api.test/v1/screen?limit=2&cursor=next",
        });

        const cli = cliOf(recorded);

        expect(cli).toMatch(/^invd screen /);

        expect(cli).toContain("--cursor next");

        expect(cli).toContain("--limit 2");

        expect(cli).toContain(String.raw`--body '{"filters":[{"field":"sector","op":"eq","value":"Investor'\''s example"}]}'`);
    });

    it("a colon-verb operation keeps its positional id (`/v1/webhooks/{id}:rotate-secret`)", () => {
        expect(cliOf(meta({ method: "POST", operationId: "rotateWebhookSecret", path: "/v1/webhooks/whk_1:rotate-secret", query: {} }))).toBe("invd webhooks rotate-secret whk_1");

        expect(cliOf(meta({ method: "POST", operationId: "pauseAlertUser", path: "/v1/alert-users/team%2Fa%3Ab%20c:pause", query: {} }))).toBe("invd alert-users pause 'team/a:b c'");
    });
});

describe("the browser registry", () => {
    it("files requests under an answer and carries them through structural sharing (pages one by one)", () => {
        const page1 = { data: [1], next_cursor: "c" };

        const page2 = { data: [2], next_cursor: null };

        fileRequests(page1, [meta({ requestId: "p1" })]);

        fileRequests(page2, [meta({ requestId: "p2" }), { not: "a meta" }]);

        const previous = { pageParams: [null], pages: [{ data: [1], next_cursor: "c" }] };

        const shared = shareWithRequests(previous, { pageParams: [null, "c"], pages: [page1, page2] }) as { pages: Array<unknown> };

        expect(requestsOf(shared.pages[0]).map(entry => entry.requestId)).toEqual(["p1"]);

        expect(requestsOf(shared.pages[1]).map(entry => entry.requestId)).toEqual(["p2"]);

        expect(requestsOf("text")).toEqual([]);
    });
});

describe("planReaches", () => {
    /** Whether `plan` reaches the pinned spec's operation (its `x-tier` and path). */
    const reaches = (plan: Parameters<typeof planReaches>[0], operation: keyof typeof OPERATIONS) =>
        planReaches(plan, OPERATIONS[operation].tier, OPERATIONS[operation].path);

    it("follows the spec's plan order", () => {
        expect(planReaches("free", "enterprise", "/v1/datasets")).toBe(false);

        expect(planReaches("lite", "standard", "/v1/segments")).toBe(false);

        expect(planReaches("standard", "standard", "/v1/segments")).toBe(true);

        expect(planReaches("enterprise", "pro", "/v1/kpis")).toBe(true);

        expect(planReaches("free", null, "/v1/me")).toBe(true);
    });

    it("Data API 9.0: a PRO plan is refused an ENTERPRISE operation, LITE reaches a LITE one", () => {
        expect(reaches("pro", "listDatasets")).toBe(false);

        expect(reaches("enterprise", "listDatasets")).toBe(true);

        expect(reaches("lite", "getStandardizedFinancials")).toBe(true);

        expect(reaches("standard", "listKpis")).toBe(false);
    });

    it("Data API 17.0: filings are LITE, the transcript is PRO; pay as you go ranks as LITE", () => {
        expect(OPERATIONS.listFilings.tier).toBe("lite");

        expect(OPERATIONS.getTranscript.tier).toBe("pro");

        expect(reaches("lite", "listFilings")).toBe(true);

        expect(reaches("standard", "getTranscript")).toBe(false);

        expect(reaches("payg", "listFilings")).toBe(true);

        expect(reaches("payg", "getStandardizedFinancials")).toBe(true);

        expect(reaches("payg", "listSegments")).toBe(false);

        expect(reaches("payg", "getTranscript")).toBe(false);

        expect(reaches("payg", "listKpis")).toBe(false);

        expect(reaches("payg", "listDatasets")).toBe(false);

        // Pay as you go is never refused by path: what LITE reaches, it reaches (webhooks included).
        expect(reaches("payg", "listWebhooks")).toBe(true);
    });

    it("Data API 17.0: the Free trial reaches what PRO reaches except live audio, webhooks, the stream and ENTERPRISE", () => {
        expect(reaches("free", "getTranscript")).toBe(true);

        expect(reaches("free", "getAudio")).toBe(true);

        expect(reaches("free", "listKpis")).toBe(true);

        expect(reaches("free", "listSegments")).toBe(true);

        expect(reaches("free", "getLiveAudio")).toBe(false);

        expect(reaches("free", "listWebhooks")).toBe(false);

        expect(reaches("free", "rotateWebhookSecret")).toBe(false);

        expect(reaches("free", "listDatasets")).toBe(false);

        expect(planReaches("free", STREAM_TIER, "/v1/stream")).toBe(false);

        // The licensing routes' Fastify form names the same routes.
        expect(freeExcluded("/v1/events/:event_id/live-audio")).toBe(true);

        expect(freeExcluded("/v1/webhooks/:id(^[A-Za-z0-9_-]+)::test")).toBe(true);

        expect(freeExcluded("/v1/webhooks/:id(^[A-Za-z0-9_-]+)::rotate-secret")).toBe(true);

        expect(freeExcluded("/v1/webhooks/:id/deliveries")).toBe(true);

        expect(freeExcluded("/v1/stream#news")).toBe(true);

        expect(freeExcluded("/v1/events/:event_id/transcript")).toBe(false);

        expect(freeExcluded("/v1/events/:event_id/audio")).toBe(false);

        expect(freeExcluded("/v1/alerts::batch")).toBe(false);

        // A paid plan is never refused by path: PRO reaches live audio.
        expect(reaches("pro", "getLiveAudio")).toBe(true);
    });

    it("the excluded set is derived from the spec: live audio and the five webhook paths, as the API's FREE_EXCLUDED_ROUTES", () => {
        expect([...FREE_EXCLUDED_PATHS].sort()).toEqual([
            "/v1/events/{event_id}/live-audio",
            "/v1/webhooks",
            "/v1/webhooks/{id}",
            "/v1/webhooks/{id}/deliveries",
            "/v1/webhooks/{id}:rotate-secret",
            "/v1/webhooks/{id}:test",
        ]);
    });

    it("every x-tier of the pinned spec is a plan with a badge label; the stream is PRO", () => {
        const tiers = new Set(Object.values(OPERATIONS).map(operation => operation.tier).filter(tier => tier !== null));

        expect([...tiers].sort()).toEqual(["enterprise", "free", "lite", "pro", "standard"]);

        expect(PLAN_ORDER.map(tier => TIER_BADGE_LABELS[tier])).toEqual(["FREE", "LITE", "STANDARD", "PRO", "ENTERPRISE"]);

        expect(STREAM_TIER).toBe("pro");
    });
});

describe("redactSecrets (alerts task 2: write bodies and answers in the inspector)", () => {
    it("replaces a secret by key name at any depth and every header value; nothing else changes", () => {
        const body = {
            authorization: "Bearer x",
            condition: { keywords: ["token economy"], symbols: ["AAPL"] },
            metadata: { password: "p", plan: "gold" },
            secret: "whsec_1",
            webhooks: [{ headers: { "X-Api-Key": "abc", "X-Trace": "1" }, signing_key: "sk", url: "https://hook.example" }],
        };

        expect(redactSecrets(body)).toEqual({
            authorization: REDACTED,
            condition: { keywords: ["token economy"], symbols: ["AAPL"] },
            metadata: { password: REDACTED, plan: "gold" },
            secret: REDACTED,
            webhooks: [{ headers: { "X-Api-Key": REDACTED, "X-Trace": REDACTED }, signing_key: REDACTED, url: "https://hook.example" }],
        });
    });

    it("a null secret stays null and a timestamp about a secret is shown (`previous_secret_expires_at`)", () => {
        expect(redactSecrets({ previous_secret_expires_at: "2026-11-23T15:52:00Z", secret: "whsec_1", secret_hint: null })).toEqual({
            previous_secret_expires_at: "2026-11-23T15:52:00Z",
            secret: REDACTED,
            secret_hint: null,
        });

        expect(redactSecrets({ previous_secret_expires_at: null })).toEqual({ previous_secret_expires_at: null });
    });

    it("requestMetaOf records a write's body redacted, a read without one", () => {
        const write = requestMetaOf({ body: { secret: "s", type: "filing" }, method: "POST", schemaPath: "/v1/alerts", url: "https://api.test/v1/alerts" });

        expect(write).toMatchObject({ body: { secret: REDACTED, type: "filing" }, method: "POST", operationId: "createAlert" });

        expect("body" in requestMetaOf({ method: "GET", schemaPath: "/v1/alerts", url: "https://api.test/v1/alerts" })).toBe(false);
    });

    it("the colon-verb routes resolve to their operations", () => {
        expect(requestMetaOf({ method: "POST", schemaPath: "/v1/alerts/{id}:pause", url: "https://api.test/v1/alerts/alt_1:pause" }).operationId).toBe("pauseAlert");

        expect(requestMetaOf({ method: "POST", schemaPath: "/v1/alerts:batch", url: "https://api.test/v1/alerts:batch" }).operationId).toBe("batchAlerts");
    });
});
