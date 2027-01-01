import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { OPERATION_IDS_BY_ROUTE, OPERATIONS, PLAN_ORDER } from "./operations.gen";

type SpecOperation = { "operationId": string; "x-credits"?: number; "x-free-trial"?: boolean; "x-tier"?: string };

const spec = JSON.parse(readFileSync(resolve(__dirname, "../../../openapi.json"), "utf8")) as {
    paths: Record<string, Record<string, SpecOperation>>;
};

const specOperations = Object.entries(spec.paths).flatMap(([path, item]) =>
    Object.entries(item)
        .filter(([method]) => ["delete", "get", "patch", "post", "put"].includes(method))
        .map(([method, operation]) => ({ method: method.toUpperCase(), operation, path })));

describe("operations.gen.ts (pnpm generate:api)", () => {
    it("has one entry per operation of openapi.json (196)", () => {
        expect(specOperations).toHaveLength(196);

        expect(Object.keys(OPERATIONS)).toHaveLength(specOperations.length);
    });

    it("carries each operation's method, path, credits and tier as the spec states them", () => {
        for (const { method, operation, path } of specOperations) {
            const entry = OPERATIONS[operation.operationId as keyof typeof OPERATIONS];

            expect(entry.method).toBe(method);

            expect(entry.path).toBe(path);

            expect(entry.credits).toBe(operation["x-credits"] ?? null);

            expect(entry.freeTrial).toBe(operation["x-free-trial"] === true);

            expect(entry.tier).toBe(operation["x-tier"] ?? null);

            expect(OPERATION_IDS_BY_ROUTE[`${method} ${path}`]).toBe(operation.operationId);
        }
    });

    it.each(["searchFilings", "searchFilingGroups", "searchInvestorDocuments", "searchNews", "searchTranscripts", "searchTranscriptGroups"] as const)(
        "projects the contract search base price for %s",
        operationId => expect(OPERATIONS[operationId].credits).toBe(2),
    );

    it("projects Discovery operations, SDK parameter names, CLI actions and pricing from the matched bundle", () => {
        expect(OPERATIONS.searchTranscriptGroups).toMatchObject({
            cli: { action: "transcripts", group: "discovery", positional: "q" },
            credits: 2,
            freeTrial: true,
            method: "GET",
            path: "/v1/search/transcripts/grouped",
            tier: "lite",
        });

        expect(OPERATIONS.searchTranscriptGroups.sdk).toMatchObject({
            className: "DiscoveryApi",
            py: "search_transcript_groups",
            ts: "searchTranscriptGroups",
        });

        expect(OPERATIONS.searchTranscriptGroups.sdk.params).toHaveProperty("hits_per_group");

        expect(OPERATIONS.searchFilingGroups).toMatchObject({
            cli: { action: "filings", group: "discovery", positional: "q" },
            credits: 2,
            freeTrial: true,
            method: "GET",
            path: "/v1/search/filings/grouped",
            tier: "lite",
        });

        expect(OPERATIONS.searchFilingGroups.sdk).toMatchObject({
            className: "DiscoveryApi",
            py: "search_filing_groups",
            ts: "searchFilingGroups",
        });

        expect(OPERATIONS.searchFilingGroups.sdk.params).toHaveProperty("exhibit_type");

        expect(OPERATIONS.getDiscoveryEvidence).toMatchObject({
            cli: { action: "evidence", group: "discovery", positional: null },
            credits: 1,
            freeTrial: true,
            method: "GET",
            path: "/v1/discovery/evidence",
            tier: "lite",
        });

        expect(OPERATIONS.getDiscoveryEvidence.sdk).toMatchObject({
            className: "DiscoveryApi",
            py: "get_discovery_evidence",
            ts: "getDiscoveryEvidence",
        });

        expect(OPERATIONS.getDiscoveryEvidence.sdk.params).toHaveProperty("max_credits");

        expect(OPERATIONS.listEvents.sdk.params).toHaveProperty("call_at.gte");

        expect(OPERATIONS.listEvents.sdk.params).toHaveProperty("transcript_published_at.gte");

        expect(OPERATIONS.listFilings.sdk.params).toHaveProperty("merge");
    });

    it("derives inventory inspector, cost and SDK metadata from the adopted operation", () => {
        expect(OPERATIONS.listFinancialFilings).toMatchObject({
            credits: 1, method: "GET", path: "/v1/financials/filings", tier: "lite",
        });

        expect(OPERATION_IDS_BY_ROUTE["GET /v1/financials/filings"]).toBe("listFinancialFilings");

        expect(OPERATIONS.listFinancialFilings.sdk).toMatchObject({ className: "FinancialsApi" });
    });

    it("links each operation's docs page and orders the route tiers as /v1/me orders its plans", () => {
        expect(OPERATIONS.getFund.docsUrl).toBe("https://data.invinite.com/docs/get--_v1_funds_{fund}");

        expect(PLAN_ORDER).toEqual(["free", "lite", "standard", "pro", "enterprise"]);
    });

    it("PLAN_ORDER is /v1/me's plan enum excluding PAYG, which is an account plan and not a rung", () => {
        const contract = JSON.parse(readFileSync(resolve(__dirname, "../../../openapi.json"), "utf8")) as {
            components: { schemas: { Me: { properties: { plan: { enum: Array<string> } } } } };
        };

        const plans = contract.components.schemas.Me.properties.plan.enum;

        expect(plans).toContain("payg");

        expect(PLAN_ORDER).toEqual(plans.filter(plan => plan !== "payg"));
    });
});
