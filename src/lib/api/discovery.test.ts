import { QueryClient } from "@tanstack/react-query";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RequestMeta } from "./request-meta";

import {
    assertDiscoveryOperationAvailable,
    browseExtensionsAvailable,
    classifyDiscoveryError,
    DISCOVERY_EVIDENCE_PART_PRICE_OPS,
    discoveryEvidenceCostPreview,
    discoveryEvidenceQueryKey,
    discoveryFilingGroupsQueryKey,
    discoverySearchMaxCredits,
    discoveryTranscriptGroupsQueryKey,
    invalidateDiscoveryQueries,
    isDiscoveryOperationAvailable,
} from "./discovery";
import { ApiRequestError } from "./errors";
import { OPERATIONS } from "./operations.gen";

let activeSignal: AbortSignal | undefined;

vi.mock("@tanstack/react-start/server", () => ({
    getRequest: () => ({ signal: activeSignal ?? new AbortController().signal }),
}));

vi.mock("../env", () => ({ env: { INVINITE_DATA_API_URL: "https://api.example.test" } }));

vi.mock("@tanstack/react-start", () => {
    const builder = (validator?: { parse: (data: unknown) => unknown }) => ({
        handler: (handler: (request: { data: unknown }) => unknown) =>
            (request: { data: unknown; signal?: AbortSignal }) => {
                activeSignal = request.signal;

                return Promise.resolve()
                    .then(() => handler({ data: validator ? validator.parse(request.data) : request.data }))
                    .finally(() => {
                        activeSignal = undefined;
                    });
            },
        inputValidator: (next: { parse: (data: unknown) => unknown }) => builder(next),
    });

    return {
        createMiddleware: () => ({
            client: () => ({ server: () => ({}) }),
        }),
        createServerFn: () => builder(),
    };
});

const { recordApiRequests } = await import("./client.server");

const {
    getV2DiscoveryEvidence,
    getV2Events,
    getV2FilingGroups,
    getV2Filings,
    getV2TranscriptGroups,
} = await import("./server-functions");

const ROOT = resolve(__dirname, "../../..");

const SAMPLE_EVENT_ID = "11111111-2222-4333-8444-555555555555";

const SAMPLE_VERSION_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

const SAMPLE_ACCESSION = "0001045810-26-000123";

const SECRET_KEY = "inv_live_super_secret_key_do_not_leak";

afterEach(() => {
    activeSignal = undefined;

    vi.unstubAllGlobals();
});

describe("matched and mixed API reference bundles", () => {
    it("aligns openapi.json, sdk-contract.json, alert-field-manifest.json and filing-form-selection.json on one spec SHA-256", () => {
        const specSha256 = createHash("sha256").update(readFileSync(resolve(ROOT, "openapi.json"))).digest("hex");

        for (const name of ["sdk-contract.json", "alert-field-manifest.json", "filing-form-selection.json"]) {
            const parsed = JSON.parse(readFileSync(resolve(ROOT, name), "utf8")) as { provenance: { specSha256: string } };

            expect(parsed.provenance.specSha256, name).toBe(specSha256);
        }

        expect(browseExtensionsAvailable()).toEqual({
            eventsCallAt: true,
            eventsTranscriptPublishedAt: true,
            filingsMerge: true,
        });
    });

    it("refuses a mixed bundle when sdk-contract.json or alert-field-manifest.json does not match openapi.json", () => {
        const sandbox = mkdtempSync(join(tmpdir(), "dash-bundle-check-"));

        try {
            cpSync(resolve(ROOT, "scripts"), join(sandbox, "scripts"), { recursive: true });

            for (const file of ["openapi.json", "sdk-contract.json", "alert-field-manifest.json"]) {
                cpSync(resolve(ROOT, file), join(sandbox, file));
            }

            // Corrupt sdk-contract.json specSha256
            const sdkPath = join(sandbox, "sdk-contract.json");

            const sdk = JSON.parse(readFileSync(sdkPath, "utf8")) as { provenance: { specSha256: string } };

            sdk.provenance.specSha256 = "0".repeat(64);

            writeFileSync(sdkPath, JSON.stringify(sdk));

            expect(() => execFileSync("node", [join(sandbox, "scripts/generate-operations.mjs")], { stdio: "pipe" })).toThrow();

            // Restore sdk-contract.json and corrupt alert-field-manifest.json
            cpSync(resolve(ROOT, "sdk-contract.json"), sdkPath);

            const manifestPath = join(sandbox, "alert-field-manifest.json");

            const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { provenance: { specSha256: string } };

            manifest.provenance.specSha256 = "f".repeat(64);

            writeFileSync(manifestPath, JSON.stringify(manifest));

            expect(() => execFileSync("node", [join(sandbox, "scripts/generate-operations.mjs")], { stdio: "pipe" })).toThrow();
        }
        finally {
            rmSync(sandbox, { force: true, recursive: true });
        }
    });
});

describe("disabled candidate and cost preview bounds", () => {
    it("fails closed when a candidate discovery operation is unavailable", () => {
        const disabledOps = {};

        expect(isDiscoveryOperationAvailable("searchTranscriptGroups", disabledOps)).toBe(false);

        expect(isDiscoveryOperationAvailable("searchFilingGroups", disabledOps)).toBe(false);

        expect(isDiscoveryOperationAvailable("getDiscoveryEvidence", disabledOps)).toBe(false);

        expect(() => assertDiscoveryOperationAvailable("getDiscoveryEvidence", disabledOps)).toThrow(ApiRequestError);

        try {
            assertDiscoveryOperationAvailable("searchTranscriptGroups", disabledOps);
        }
        catch (error) {
            expect(error).toBeInstanceOf(ApiRequestError);

            expect((error as ApiRequestError).status).toBe(503);

            expect(classifyDiscoveryError(error)).toBe("unavailable");
        }
    });

    it("derives grouped search and evidence maximum credits strictly from matched OPERATIONS metadata", () => {
        expect(discoverySearchMaxCredits("searchTranscriptGroups")).toBe(OPERATIONS.searchTranscriptGroups.credits);

        expect(discoverySearchMaxCredits("searchFilingGroups")).toBe(OPERATIONS.searchFilingGroups.credits);

        // Pin open without search or include parts = base getEvent / getFiling cost (1)
        const baseEvent = discoveryEvidenceCostPreview({ eventId: SAMPLE_EVENT_ID });

        expect(baseEvent).toEqual({
            baseCredits: OPERATIONS.getEvent.credits,
            baseOperationId: "getEvent",
            maxCredits: OPERATIONS.getEvent.credits,
            parts: [],
        });

        const baseFiling = discoveryEvidenceCostPreview({ accession: SAMPLE_ACCESSION });

        expect(baseFiling).toEqual({
            baseCredits: OPERATIONS.getFiling.credits,
            baseOperationId: "getFiling",
            maxCredits: OPERATIONS.getFiling.credits,
            parts: [],
        });

        // With search query + deduplicated include parts
        const withParts = discoveryEvidenceCostPreview({
            eventId: SAMPLE_EVENT_ID,
            include: ["related_filing", "qa", "guidance", "qa", "audio"],
            q: "gross margin",
        });

        const expectedPartsCredits
            = OPERATIONS[DISCOVERY_EVIDENCE_PART_PRICE_OPS.related_filing].credits
                + OPERATIONS[DISCOVERY_EVIDENCE_PART_PRICE_OPS.qa].credits
                + OPERATIONS[DISCOVERY_EVIDENCE_PART_PRICE_OPS.guidance].credits
                + OPERATIONS[DISCOVERY_EVIDENCE_PART_PRICE_OPS.audio].credits;

        expect(withParts.baseOperationId).toBe("searchTranscriptGroups");

        expect(withParts.baseCredits).toBe(OPERATIONS.searchTranscriptGroups.credits);

        expect(withParts.parts).toHaveLength(4);

        expect(withParts.maxCredits).toBe(OPERATIONS.searchTranscriptGroups.credits + expectedPartsCredits);

        // Fails closed when both or neither owner is supplied
        expect(() => discoveryEvidenceCostPreview({})).toThrow(ApiRequestError);

        expect(() => discoveryEvidenceCostPreview({ accession: SAMPLE_ACCESSION, eventId: SAMPLE_EVENT_ID })).toThrow(ApiRequestError);
    });
});

describe("strict pre-dispatch validation (empty lists, owner mismatches, missing key)", () => {
    it.each([
        ["empty company array", { company: [], q: "margin" }],
        ["comma-only company string", { company: " , , ", q: "margin" }],
        ["empty source array", { q: "margin", source: [] }],
        ["empty section array", { q: "margin", section: [] }],
        ["inverted conference dates", { conferenceDateGte: "2026-06-01", conferenceDateLte: "2026-01-01", q: "margin" }],
        ["invalid event UUID", { event: "not-a-uuid", q: "margin" }],
    ])("refuses invalid transcript-group input (%s) with zero HTTP calls", async (_label, payload) => {
        const fetchMock = vi.fn();

        vi.stubGlobal("fetch", fetchMock);

        const call = getV2TranscriptGroups as (options: { data: unknown }) => Promise<unknown>;

        await expect(call({ data: { apiKey: SECRET_KEY, ...payload } })).rejects.toThrow();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
        ["empty symbol array", { q: "goodwill", symbol: [] }],
        ["empty form array", { form: [], q: "goodwill" }],
        ["empty item array", { item: [], q: "goodwill" }],
        ["empty exhibitType array", { exhibitType: [], q: "goodwill" }],
        ["invalid accession format", { accession: "bad-accession", q: "goodwill" }],
        ["inverted filed dates", { filedFrom: "2026-08-01", filedTo: "2026-02-01", q: "goodwill" }],
    ])("refuses invalid filing-group input (%s) with zero HTTP calls", async (_label, payload) => {
        const fetchMock = vi.fn();

        vi.stubGlobal("fetch", fetchMock);

        const call = getV2FilingGroups as (options: { data: unknown }) => Promise<unknown>;

        await expect(call({ data: { apiKey: SECRET_KEY, ...payload } })).rejects.toThrow();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
        ["neither eventId nor accession", {}],
        ["both eventId and accession", { accession: SAMPLE_ACCESSION, eventId: SAMPLE_EVENT_ID }],
        ["empty include array", { eventId: SAMPLE_EVENT_ID, include: [] }],
        ["call chunkIndex with accession owner", { accession: SAMPLE_ACCESSION, chunkIndex: 2 }],
        ["call sourceType with accession owner", { accession: SAMPLE_ACCESSION, sourceType: "spoken" }],
        ["call transcriptVersion with accession owner", { accession: SAMPLE_ACCESSION, transcriptVersion: 1 }],
        ["filing blockId with eventId without related_filing", { blockId: "b00012", eventId: SAMPLE_EVENT_ID }],
        ["filing filename with eventId without related_filing", { eventId: SAMPLE_EVENT_ID, filename: "nvda-2026.htm" }],
        ["filing versionId with eventId without related_filing", { eventId: SAMPLE_EVENT_ID, versionId: SAMPLE_VERSION_ID }],
        ["half-open span missing end", { eventId: SAMPLE_EVENT_ID, spanStart: 5 }],
        ["inverted half-open span", { eventId: SAMPLE_EVENT_ID, spanEnd: 5, spanStart: 5 }],
    ])("refuses mismatched or invalid evidence input (%s) with zero HTTP calls", async (_label, payload) => {
        const fetchMock = vi.fn();

        vi.stubGlobal("fetch", fetchMock);

        const call = getV2DiscoveryEvidence as (options: { data: unknown }) => Promise<unknown>;

        await expect(call({ data: { apiKey: SECRET_KEY, ...payload } })).rejects.toThrow();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("refuses listFilings merge=true combined with sort=filed_at before dispatch", async () => {
        const fetchMock = vi.fn();

        vi.stubGlobal("fetch", fetchMock);

        const call = getV2Filings as (options: { data: unknown }) => Promise<unknown>;

        await expect(call({ data: { apiKey: SECRET_KEY, merge: true, sort: "filed_at", symbol: "NVDA" } })).rejects.toThrow();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("fails closed with typed 401 missing_api_key without touching the network when no key is set", async () => {
        const fetchMock = vi.fn();

        vi.stubGlobal("fetch", fetchMock);

        try {
            await getV2TranscriptGroups({ data: { q: "data center" } });

            expect.unreachable("expected missing_api_key error");
        }
        catch (error) {
            expect(error).toBeInstanceOf(ApiRequestError);

            expect((error as ApiRequestError).status).toBe(401);

            expect(classifyDiscoveryError(error)).toBe("missing_api_key");
        }

        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe("mocked HTTP transport, typed errors without retries, and opt-in browse parameters", () => {
    it("dispatches grouped transcript search, grouped filing search, and evidence with exact params and redacts API key", async () => {
        const sent: Array<Request> = [];

        vi.stubGlobal("fetch", (request: Request) => {
            sent.push(request.clone());

            return Promise.resolve(Response.json({ data: [], has_more: false, meta: {}, next_cursor: null }));
        });

        const recorded: Array<RequestMeta> = [];

        await recordApiRequests(recorded, async () => {
            await getV2TranscriptGroups({
                data: {
                    apiKey: SECRET_KEY,
                    company: ["NVDA", "AMD"],
                    conferenceDateGte: "2026-01-01",
                    hitsPerGroup: 3,
                    limit: 10,
                    mode: "lexical",
                    q: "blackwell",
                    section: ["prepared", "qa"],
                    source: ["spoken", "slides"],
                },
            });

            await getV2FilingGroups({
                data: {
                    apiKey: SECRET_KEY,
                    caseSensitive: true,
                    exhibitType: ["EX-99.1"],
                    filedFrom: "2026-01-01",
                    form: ["8-K", "10-Q"],
                    limit: 15,
                    mode: "literal",
                    q: "guidance",
                    symbol: ["NVDA"],
                },
            });

            await getV2DiscoveryEvidence({
                data: {
                    apiKey: SECRET_KEY,
                    blockId: "b00042",
                    eventId: SAMPLE_EVENT_ID,
                    include: ["related_filing", "qa", "guidance"],
                    maxCredits: 10,
                    q: "gross margin",
                },
            });
        });

        expect(sent).toHaveLength(3);

        expect(sent[0].headers.get("Authorization")).toBe(`Bearer ${SECRET_KEY}`);

        expect(sent[0].url).toContain("/v1/search/transcripts/grouped?");

        expect(sent[0].url).toContain("company=NVDA%2CAMD");

        expect(sent[0].url).toContain("hits_per_group=3");

        expect(sent[0].url).toContain("source=slides%2Cspoken");

        expect(sent[1].url).toContain("/v1/search/filings/grouped?");

        expect(sent[1].url).toContain("case_sensitive=true");

        expect(sent[1].url).toContain("exhibit_type=EX-99.1");

        expect(sent[2].url).toContain("/v1/discovery/evidence?");

        expect(sent[2].url).toContain(`event_id=${SAMPLE_EVENT_ID}`);

        expect(sent[2].url).toContain("include=guidance%2Cqa%2Crelated_filing");

        expect(sent[2].url).toContain("block_id=b00042");

        expect(sent[2].url).toContain("max_credits=10");

        expect(recorded).toHaveLength(3);

        expect(JSON.stringify(recorded)).not.toContain(SECRET_KEY);
    });

    it("forwards opt-in Task 4 browse options on getV2Events and getV2Filings", async () => {
        const sent: Array<Request> = [];

        vi.stubGlobal("fetch", (request: Request) => {
            sent.push(request.clone());

            return Promise.resolve(Response.json({ data: [], has_more: false, meta: {}, next_cursor: null }));
        });

        await getV2Events({
            data: {
                apiKey: SECRET_KEY,
                callAtGte: "2026-12-01T00:00:00Z",
                limit: 20,
                sort: "call_at",
                transcriptPublishedAtLte: "2026-12-28T00:00:00Z",
            },
        });

        await getV2Filings({
            data: {
                apiKey: SECRET_KEY,
                limit: 20,
                merge: true,
                symbol: "NVDA",
            },
        });

        expect(sent).toHaveLength(2);

        expect(sent[0].url).toContain("sort=call_at");

        expect(sent[0].url).toContain("call_at.gte=2026-12-01T00%3A00%3A00Z");

        expect(sent[0].url).toContain("transcript_published_at.lte=2026-12-28T00%3A00%3A00Z");

        expect(sent[1].url).toContain("/v1/filings?");

        expect(sent[1].url).toContain("merge=true");
    });

    it.each([
        [403, "plan_required", "plan_required"],
        [403, "forbidden", "forbidden"],
        [402, "insufficient_credits", "insufficient_credits"],
        [429, "rate_limited", "rate_limited"],
        [429, "free_ip_rate_limited", "rate_limited"],
        [400, "cursor_mismatch", "cursor_mismatch"],
        [503, "coverage_unavailable", "coverage_unavailable"],
        [503, "unavailable", "unavailable"],
    ] as const)("surfaces typed error %i %s without issuing retries", async (status, code, expectedKind) => {
        const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify({
            code,
            detail: `Simulated ${code}`,
            request_id: "req_test_123",
            status,
            title: code,
            type: "about:blank",
        }), {
            headers: { "Content-Type": "application/problem+json" },
            status,
        })));

        vi.stubGlobal("fetch", fetchMock);

        try {
            await getV2FilingGroups({ data: { apiKey: SECRET_KEY, q: "tariffs" } });

            expect.unreachable("expected typed ApiRequestError");
        }
        catch (error) {
            expect(error).toBeInstanceOf(ApiRequestError);

            expect((error as ApiRequestError).status).toBe(status);

            expect((error as ApiRequestError).code).toBe(code);

            expect(classifyDiscoveryError(error)).toBe(expectedKind);
        }

        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

describe("query key isolation, cancellation, and zero-refetch invalidation", () => {
    it("isolates query keys by accountRevision and never includes raw API keys", () => {
        const keyA = discoveryTranscriptGroupsQueryKey({ company: ["MSFT", "AAPL"], q: "cloud" }, 1001);

        const keyB = discoveryTranscriptGroupsQueryKey({ company: "AAPL, MSFT", q: "cloud" }, 1001);

        const keyOtherAccount = discoveryTranscriptGroupsQueryKey({ company: ["AAPL", "MSFT"], q: "cloud" }, 2002);

        expect(keyA).toEqual(keyB);

        expect(keyA).not.toEqual(keyOtherAccount);

        const filingKeyA = discoveryFilingGroupsQueryKey({ form: ["10-K"], q: "capex" }, 1001);

        const filingKeyB = discoveryFilingGroupsQueryKey({ form: ["10-K"], q: "capex" }, 2002);

        expect(filingKeyA).not.toEqual(filingKeyB);

        const evidenceKeyA = discoveryEvidenceQueryKey({ eventId: SAMPLE_EVENT_ID, include: ["qa", "guidance"] }, 1001);

        const evidenceKeyB = discoveryEvidenceQueryKey({ eventId: SAMPLE_EVENT_ID, include: ["guidance", "qa"] }, 1001);

        const evidenceKeyOther = discoveryEvidenceQueryKey({ eventId: SAMPLE_EVENT_ID, include: ["guidance", "qa"] }, 2002);

        expect(evidenceKeyA).toEqual(evidenceKeyB);

        expect(evidenceKeyA).not.toEqual(evidenceKeyOther);

        for (const serialized of [JSON.stringify(keyA), JSON.stringify(filingKeyA), JSON.stringify(evidenceKeyA)]) {
            expect(serialized).not.toContain(SECRET_KEY);
        }
    });

    it("issues exactly 1 RPC per explicit action and 0 RPCs on cancellation or cache invalidation alone", async () => {
        let fetchCount = 0;

        vi.stubGlobal("fetch", (_request: Request) => {
            fetchCount += 1;

            return Promise.resolve(Response.json({
                data: { direction: "event_to_filing", links: { relation: "none" }, primary: { id: SAMPLE_EVENT_ID, kind: "event" } },
                meta: { as_of: "2026-12-29T00:00:00Z", coverage: { state: "complete" } },
            }));
        });

        const queryClient = new QueryClient({
            defaultOptions: {
                queries: {
                    refetchOnMount: false,
                    refetchOnReconnect: false,
                    refetchOnWindowFocus: false,
                    retry: false,
                    staleTime: Number.POSITIVE_INFINITY,
                },
            },
        });

        const queryKey = discoveryEvidenceQueryKey({ eventId: SAMPLE_EVENT_ID }, 1001);

        // 1. Explicit action -> 1 RPC
        await queryClient.fetchQuery({
            queryFn: ({ signal }) => getV2DiscoveryEvidence({ data: { apiKey: SECRET_KEY, eventId: SAMPLE_EVENT_ID }, signal }),
            queryKey,
        });

        expect(fetchCount).toBe(1);

        // 2. Cache invalidation alone -> 0 additional RPCs
        await invalidateDiscoveryQueries(queryClient);

        expect(fetchCount).toBe(1);

        // 3. Cancellation alone -> 0 additional RPCs
        await queryClient.cancelQueries({ queryKey });

        expect(fetchCount).toBe(1);

        // 4. Cross-account isolation: different accountRevision has no cached data from account 1001
        const otherAccountKey = discoveryEvidenceQueryKey({ eventId: SAMPLE_EVENT_ID }, 2002);

        expect(queryClient.getQueryData(otherAccountKey)).toBeUndefined();

        queryClient.clear();
    });
});
