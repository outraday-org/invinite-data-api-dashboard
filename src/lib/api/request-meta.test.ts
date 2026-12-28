import { describe, expect, it } from "vitest";

import { TIER_BADGE_LABELS } from "@/components/ui/credit-hint";

import type { RequestMeta } from "./request-meta";

import { OPERATIONS, PLAN_ORDER, STREAM_TIER } from "./operations.gen";
import { cliNoteOf, cliOf, curlOf, fileRequests, operationPlanReaches, planReaches, redactAnswerFor, REDACTED, redactSecrets, requestMetaOf, requestsOf, shareWithRequests } from "./request-meta";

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

        expect(cliOf(meta({ method: "POST", operationId: "resolveAlertSubjects", path: "/v1/alert-subjects:resolve", query: {} }))).toBe("invd alerts resolve-subjects");

        expect(cliOf(meta({ method: "POST", operationId: "pauseAlertUser", path: "/v1/alert-users/team%2Fa%3Ab%20c:pause", query: {} }))).toBe("invd alert-users pause 'team/a:b c'");
    });
});

describe("the invd 21 command of an operation", () => {
    it("one command over several operations names this one with its selector flags", () => {
        const financials = (operationId: string, view: string) => cliOf(meta({ operationId, path: `/v1/financials/${view}`, query: { company: "AAPL", period: "annual" } }));

        expect(financials("getStandardizedFinancials", "standardized")).toBe("invd financials AAPL --basis standardized --view summary --period annual");

        expect(financials("getAsReportedFinancialsDetailed", "as-reported/detailed")).toBe("invd financials AAPL --basis as-reported --view detailed --period annual");
    });

    it("has none for the approval routes and the routes outside /v1", () => {
        for (const operationId of ["approveChange", "declineChange", "getChangeApproval", "healthGet", "statusGet", "statusLicensing"]) expect(cliOf(meta({ operationId }))).toBeNull();

        for (const { cli } of Object.values(OPERATIONS)) expect(cli === null || Boolean(cli.group)).toBe(true);
    });

    it("says which commands ask a person at a terminal, and never adds --yes", () => {
        const write = (operationId: string, patch: Partial<RequestMeta> = {}) => meta({ method: "POST", operationId, path: "/v1/webhooks/whk_1", query: {}, ...patch });

        const asks = [
            write("deleteWebhook", { method: "DELETE" }),
            write("deleteAlertUser", { method: "DELETE" }),
            write("rotateWebhookSecret"),
            write("testWebhook"),
            write("testAlert"),
            write("batchAlerts", { body: { items: [{ id: "alt_1", op: "delete" }] } }),
        ];

        for (const request of asks) {
            expect(cliNoteOf(request), request.operationId).toMatch(/confirm at a terminal/);

            expect(cliOf(request)).not.toMatch(/--yes|--no-input/);
        }

        for (const request of [meta(), write("createWebhook"), write("pauseAlert"), write("batchAlerts", { body: { items: [{ id: "alt_1", op: "pause" }] } }), write("approveChange")]) {
            expect(cliNoteOf(request), request.operationId).toBeNull();
        }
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
    it.each([...PLAN_ORDER, "payg"] as const)("%s reaches every ordinary operation, including all searches", (plan) => {
        for (const id of Object.keys(OPERATIONS) as Array<keyof typeof OPERATIONS>) {
            if (OPERATIONS[id].freeTrial) expect(operationPlanReaches(plan, id), id).toBe(true);
        }

        expect(planReaches(plan, "pro", "/v1/events/:event_id/transcript")).toBe(true);
    });

    it("keeps special products separate", () => {
        expect(operationPlanReaches("payg", "createAlert")).toBeNull();

        expect(planReaches("payg", STREAM_TIER, "/v1/stream#news")).toBe(false);

        expect(operationPlanReaches("pro", "listDatasets")).toBe(true);

        expect(operationPlanReaches("enterprise", "listDatasets")).toBe(true);

        expect(operationPlanReaches("free", "listDatasets")).toBe(true);

        expect(operationPlanReaches("lite", "listBulkFiles")).toBe(true);

        expect(operationPlanReaches("free", "createBulkExport")).toBe(true);

        expect(operationPlanReaches("payg", "listFilings")).toBe(true);

        expect(operationPlanReaches("payg", "getTranscript")).toBe(true);

        expect(operationPlanReaches("free", "getTranscript")).toBe(true);

        expect(operationPlanReaches("free", "listWebhooks")).toBe(false);

        expect(operationPlanReaches("free", "createAlert")).toBe(false);

        expect(operationPlanReaches("free", "getLiveAudio")).toBe(true); // nominal, not availability
    });

    it("keeps path-only coverage separate from method-aware decisions", () => {
        expect(planReaches("free", STREAM_TIER, "/v1/stream#news")).toBe(false);

        expect(planReaches("free", "lite", "/v1/webhooks/:id(^[A-Za-z0-9_-]+)::test")).toBe(false);

        expect(planReaches("free", "lite", "/v1/alerts::batch")).toBe(false);

        expect(planReaches("free", "lite", "/v1/unmatched-test-route")).toBe(false);
    });

    it("every account tier has a badge label; PRO remains the stream's tier floor", () => {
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

    it("the one-time code of an approval never reaches the panel or a copied command", () => {
        const recorded = requestMetaOf({
            body: { challenge: "one-time-code" },
            method: "POST",
            schemaPath: "/v1/me/change-approvals/{preview_id}:approve",
            url: "https://api.test/v1/me/change-approvals/chg_1:approve",
        });

        expect(recorded).toMatchObject({ body: { challenge: REDACTED }, operationId: "approveChange" });

        expect(JSON.stringify(recorded) + curlOf("https://api.test", recorded)).not.toContain("one-time-code");
    });

    it("redactAnswerFor redacts top-level bulk download url and nested createBulkExport download.url", () => {
        expect(redactAnswerFor("getBulkFileDownload", { filename: "a.csv.gz", url: "https://signed.example/?X-Amz-Signature=abc" })).toEqual({
            filename: "a.csv.gz",
            url: REDACTED,
        });

        expect(redactAnswerFor("createBulkExport", {
            download: { filename: "metrics.csv", url: "https://signed.example/?X-Amz-Signature=nested" },
            export_id: "bx_1",
            status: "ready",
        })).toEqual({
            download: { filename: "metrics.csv", url: REDACTED },
            export_id: "bx_1",
            status: "ready",
        });

        expect(redactAnswerFor("createBulkExport", {
            download: null,
            export_id: "bx_2",
            status: "queued",
        })).toEqual({
            download: null,
            export_id: "bx_2",
            status: "queued",
        });
    });

    it("the colon-verb routes resolve to their operations", () => {
        expect(requestMetaOf({ method: "POST", schemaPath: "/v1/alerts/{id}:pause", url: "https://api.test/v1/alerts/alt_1:pause" }).operationId).toBe("pauseAlert");

        expect(requestMetaOf({ method: "POST", schemaPath: "/v1/alerts:batch", url: "https://api.test/v1/alerts:batch" }).operationId).toBe("batchAlerts");
    });
});
