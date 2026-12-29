import type { QueryClient } from "@tanstack/react-query";

import { z } from "zod";

import type { Operation, OperationId } from "./operations.gen";
import type {
    SearchMode,
    V2DiscoveryEvidenceLinkKind,
    V2DiscoveryEvidencePart,
    V2DiscoveryEvidenceSourceType,
    V2TranscriptGroupSection,
    V2TranscriptGroupSource,
} from "./types";

import { ApiRequestError } from "./errors";
import { OPERATIONS } from "./operations.gen";
import { FINANCIAL_CONTRACT_PIN } from "./request-middleware";
import { apiKeySchema, cursorSchema, explicitNonEmptyListSchema } from "./server-schemas";

export type DiscoveryOperationId = "getDiscoveryEvidence" | "searchFilingGroups" | "searchTranscriptGroups";

export const DISCOVERY_EVIDENCE_PARTS = [
    "related_filing",
    "related_event",
    "qa",
    "guidance",
    "call_comparison",
    "filing_diff",
    "slides",
    "audio",
] as const satisfies ReadonlyArray<V2DiscoveryEvidencePart>;

export type DiscoveryEvidencePriceOperationId
    = | "getAudio"
        | "getDocumentVersion"
        | "getEvent"
        | "getEventComparison"
        | "getFiling"
        | "getSlides"
        | "listGuidance"
        | "listQa";

/**
 * Mirrors Data API `EVIDENCE_PART_POLICY`: each opt-in `include` part is priced by the matched contract operation's
 * `x-credits` metadata in `operations.gen.ts`.
 */
export const DISCOVERY_EVIDENCE_PART_PRICE_OPS = {
    audio: "getAudio",
    call_comparison: "getEventComparison",
    filing_diff: "getDocumentVersion",
    guidance: "listGuidance",
    qa: "listQa",
    related_event: "getEvent",
    related_filing: "getFiling",
    slides: "getSlides",
} as const satisfies Readonly<Record<V2DiscoveryEvidencePart, DiscoveryEvidencePriceOperationId>>;

type OperationsLookup = Readonly<Partial<Record<string, Pick<Operation, "credits" | "freeTrial" | "method" | "path" | "sdk" | "tier">>>>;

/** Whether a discovery operation is present in the matched contract operations map (injectable for disabled-candidate tests). */
export function isDiscoveryOperationAvailable(
    operationId: DiscoveryOperationId,
    operations: OperationsLookup = OPERATIONS,
): boolean {
    const entry = operations[operationId];

    return Boolean(entry && typeof entry.credits === "number" && Number.isSafeInteger(entry.credits) && entry.credits >= 0);
}

/** Fail closed before any network request when a candidate discovery operation is unavailable in the active contract. */
export function assertDiscoveryOperationAvailable(
    operationId: DiscoveryOperationId,
    operations: OperationsLookup = OPERATIONS,
): void {
    if (isDiscoveryOperationAvailable(operationId, operations)) return;

    throw new ApiRequestError(503, {
        action: "stop",
        error: "unavailable",
        message: `Discovery operation "${operationId}" is not available in this dashboard contract.`,
        retryable: false,
    });
}

/** Whether Task 4 opt-in browse parameters exist on `listEvents` / `listFilings` in the active contract. */
export function browseExtensionsAvailable(operations: OperationsLookup = OPERATIONS): {
    eventsCallAt: boolean;
    eventsTranscriptPublishedAt: boolean;
    filingsMerge: boolean;
} {
    const eventParams = operations.listEvents?.sdk?.params ?? {};

    const filingParams = operations.listFilings?.sdk?.params ?? {};

    return {
        eventsCallAt: Object.hasOwn(eventParams, "call_at.gte"),
        eventsTranscriptPublishedAt: Object.hasOwn(eventParams, "transcript_published_at.gte"),
        filingsMerge: Object.hasOwn(filingParams, "merge"),
    };
}

export type DiscoveryEvidenceCostPreview = {
    baseCredits: number;
    baseOperationId: OperationId;
    maxCredits: number;
    parts: ReadonlyArray<{ credits: number; operationId: OperationId; part: V2DiscoveryEvidencePart }>;
};

function requireOperationCredits(operationId: OperationId, operations: OperationsLookup): number {
    const entry = operations[operationId];

    if (!entry || typeof entry.credits !== "number" || !Number.isSafeInteger(entry.credits) || entry.credits < 0) {
        throw new ApiRequestError(503, {
            action: "stop",
            error: "unavailable",
            message: `Operation "${operationId}" has no valid credit metadata in the active contract.`,
            retryable: false,
        });
    }

    return entry.credits;
}

/** Maximum credits for a grouped search operation, derived strictly from matched contract metadata. */
export function discoverySearchMaxCredits(
    operationId: "searchFilingGroups" | "searchTranscriptGroups",
    operations: OperationsLookup = OPERATIONS,
): number {
    return requireOperationCredits(operationId, operations);
}

/**
 * Maximum credits for `GET /v1/discovery/evidence`, derived strictly from matched `OPERATIONS` metadata and
 * deduplicated `include` parts. Mirrors Data API `evaluateEvidencePolicy`.
 */
export function discoveryEvidenceCostPreview(
    input: {
        accession?: string;
        eventId?: string;
        include?: ReadonlyArray<V2DiscoveryEvidencePart>;
        q?: string;
    },
    operations: OperationsLookup = OPERATIONS,
): DiscoveryEvidenceCostPreview {
    const hasEvent = Boolean(input.eventId?.trim());

    const hasAccession = Boolean(input.accession?.trim());

    if (hasEvent === hasAccession) {
        throw new ApiRequestError(400, {
            action: "edit",
            error: "invalid_parameter",
            message: "Provide exactly one of eventId or accession to calculate evidence cost.",
            param: hasEvent ? "accession" : "eventId",
            retryable: false,
        });
    }

    const direction = hasEvent ? "event_to_filing" : "filing_to_event";

    const hasSearchWork = Boolean(input.q?.trim());

    const baseOperationId: OperationId = hasSearchWork
        ? (direction === "event_to_filing" ? "searchTranscriptGroups" : "searchFilingGroups")
        : (direction === "event_to_filing" ? "getEvent" : "getFiling");

    const baseCredits = requireOperationCredits(baseOperationId, operations);

    const uniqueParts = [...new Set(input.include ?? [])];

    const parts = uniqueParts.map((part) => {
        const operationId = DISCOVERY_EVIDENCE_PART_PRICE_OPS[part];

        const credits = requireOperationCredits(operationId, operations);

        return { credits, operationId, part };
    });

    const maxCredits = baseCredits + parts.reduce((sum, item) => sum + item.credits, 0);

    return { baseCredits, baseOperationId, maxCredits, parts };
}

// Strict server input validation schemas (fail closed before any API request).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const ACCESSION_RE = /^\d{10}-\d{2}-\d{6}$/u;

const BLOCK_ID_RE = /^[A-Za-z0-9_-]{1,64}$/u;

const EXHIBIT_TOKEN_RE = /^[A-Za-z0-9 ._-]{1,30}$/u;

const searchModeSchema = z.enum(["lexical", "literal"] as const satisfies ReadonlyArray<SearchMode>);

const transcriptGroupSourceSchema = z.enum(["spoken", "slides"] as const satisfies ReadonlyArray<V2TranscriptGroupSource>);

const transcriptGroupSectionSchema = z.enum(["prepared", "qa"] as const satisfies ReadonlyArray<V2TranscriptGroupSection>);

const evidencePartSchema = z.enum(DISCOVERY_EVIDENCE_PARTS);

const evidenceLinkKindSchema = z.enum(["results_filing", "periodic_report"] as const satisfies ReadonlyArray<V2DiscoveryEvidenceLinkKind>);

const evidenceSourceTypeSchema = z.enum(["spoken", "slides", "press_release"] as const satisfies ReadonlyArray<V2DiscoveryEvidenceSourceType>);

const dateRangeInverted = (from?: string, to?: string) => Boolean(from && to && from > to);

export const discoveryTranscriptGroupsSchema = z.object({
    apiKey: apiKeySchema,
    company: explicitNonEmptyListSchema({ itemMaxLength: 64, maxItems: 50 }).optional(),
    conferenceDateGt: z.iso.date().optional(),
    conferenceDateGte: z.iso.date().optional(),
    conferenceDateLt: z.iso.date().optional(),
    conferenceDateLte: z.iso.date().optional(),
    cursor: cursorSchema,
    event: z.string().trim().regex(UUID_RE, "event must be a valid UUID").optional(),
    fields: explicitNonEmptyListSchema({ itemMaxLength: 64, maxItems: 30 }).optional(),
    fiscalQuarter: z.number().int().min(1).max(4).optional(),
    fiscalYear: z.number().int().min(1990).max(2100).optional(),
    hitsPerGroup: z.number().int().min(1).max(20).optional(),
    limit: z.number().int().min(1).max(50).optional(),
    mode: searchModeSchema.optional(),
    q: z.string().trim().min(1).max(1000),
    section: z.array(transcriptGroupSectionSchema).min(1, "section list must not be empty").optional(),
    source: z.array(transcriptGroupSourceSchema).min(1, "source list must not be empty").optional(),
    speaker: z.string().trim().min(1).max(120).optional(),
}).strict().superRefine((data, ctx) => {
    if (dateRangeInverted(data.conferenceDateGte, data.conferenceDateLte)) {
        ctx.addIssue({ code: "custom", message: "conferenceDateGte must be on or before conferenceDateLte", path: ["conferenceDateGte"] });
    }

    if (dateRangeInverted(data.conferenceDateGt, data.conferenceDateLt)) {
        ctx.addIssue({ code: "custom", message: "conferenceDateGt must be before conferenceDateLt", path: ["conferenceDateGt"] });
    }
});

export const discoveryFilingGroupsSchema = z.object({
    accession: z.string().trim().regex(ACCESSION_RE, "accession must match 0000000000-00-000000").optional(),
    apiKey: apiKeySchema,
    caseSensitive: z.boolean().optional(),
    cursor: cursorSchema,
    exhibitType: explicitNonEmptyListSchema({ itemMaxLength: 30, itemPattern: EXHIBIT_TOKEN_RE, maxItems: 20 }).optional(),
    filedFrom: z.iso.date().optional(),
    filedGt: z.iso.date().optional(),
    filedLt: z.iso.date().optional(),
    filedTo: z.iso.date().optional(),
    filename: z.string().trim().min(1).max(255).optional(),
    form: explicitNonEmptyListSchema({ itemMaxLength: 40, maxItems: 50 }).optional(),
    item: explicitNonEmptyListSchema({ itemMaxLength: 20, maxItems: 50 }).optional(),
    limit: z.number().int().min(1).max(200).optional(),
    mode: searchModeSchema.optional(),
    q: z.string().trim().min(1).max(1000),
    symbol: explicitNonEmptyListSchema({ itemMaxLength: 64, maxItems: 50 }).optional(),
    versionId: z.string().trim().regex(UUID_RE, "versionId must be a valid UUID").optional(),
}).strict().superRefine((data, ctx) => {
    if (dateRangeInverted(data.filedFrom, data.filedTo)) {
        ctx.addIssue({ code: "custom", message: "filedFrom must be on or before filedTo", path: ["filedFrom"] });
    }

    if (dateRangeInverted(data.filedGt, data.filedLt)) {
        ctx.addIssue({ code: "custom", message: "filedGt must be before filedLt", path: ["filedGt"] });
    }
});

export const discoveryEvidenceSchema = z.object({
    accession: z.string().trim().regex(ACCESSION_RE, "accession must match 0000000000-00-000000").optional(),
    apiKey: apiKeySchema,
    blockId: z.string().trim().regex(BLOCK_ID_RE, "blockId must match ^[A-Za-z0-9_-]{1,64}$").optional(),
    chunkIndex: z.number().int().min(0).optional(),
    eventId: z.string().trim().regex(UUID_RE, "eventId must be a valid UUID").optional(),
    filename: z.string().trim().min(1).max(255).optional(),
    fingerprint: z.string().trim().min(8).max(128).optional(),
    include: z.array(evidencePartSchema).min(1, "include list must not be empty").optional(),
    maxCredits: z.number().int().min(1).max(25).optional(),
    q: z.string().trim().min(1).max(200).optional(),
    relatedLinkKind: evidenceLinkKindSchema.optional(),
    sectionKey: z.string().trim().min(1).max(128).optional(),
    sourceType: evidenceSourceTypeSchema.optional(),
    spanEnd: z.number().int().min(1).optional(),
    spanStart: z.number().int().min(0).optional(),
    transcriptVersion: z.number().int().min(1).optional(),
    versionId: z.string().trim().regex(UUID_RE, "versionId must be a valid UUID").optional(),
}).strict().superRefine((data, ctx) => {
    const hasEvent = data.eventId !== undefined;

    const hasAccession = data.accession !== undefined;

    if (hasEvent === hasAccession) {
        ctx.addIssue({
            code: "custom",
            message: "Provide exactly one of eventId or accession",
            path: [hasEvent ? "accession" : "eventId"],
        });

        return;
    }

    if ((data.spanStart !== undefined) !== (data.spanEnd !== undefined)) {
        ctx.addIssue({
            code: "custom",
            message: "spanStart and spanEnd must be supplied together as a half-open code-point range",
            path: [data.spanStart === undefined ? "spanStart" : "spanEnd"],
        });
    }
    else if (data.spanStart !== undefined && data.spanEnd !== undefined && data.spanEnd <= data.spanStart) {
        ctx.addIssue({
            code: "custom",
            message: "spanEnd must be strictly greater than spanStart",
            path: ["spanEnd"],
        });
    }

    // Refuse mismatched owner selectors before any upstream API request.
    if (hasAccession && (data.chunkIndex !== undefined || data.transcriptVersion !== undefined || data.sourceType !== undefined)) {
        const offending = data.chunkIndex !== undefined ? "chunkIndex" : data.transcriptVersion !== undefined ? "transcriptVersion" : "sourceType";

        ctx.addIssue({
            code: "custom",
            message: "Call passage selectors (chunkIndex, transcriptVersion, sourceType) require eventId",
            path: [offending],
        });
    }

    const includesRelatedFiling = data.include?.includes("related_filing") === true;

    if (hasEvent && !includesRelatedFiling && (data.filename !== undefined || data.versionId !== undefined || data.blockId !== undefined)) {
        const offending = data.blockId !== undefined ? "blockId" : data.versionId !== undefined ? "versionId" : "filename";

        ctx.addIssue({
            code: "custom",
            message: "Filing passage selectors (filename, versionId, blockId) require accession or include=related_filing",
            path: [offending],
        });
    }
});

export type DiscoveryTranscriptGroupsInput = Omit<z.input<typeof discoveryTranscriptGroupsSchema>, "apiKey" | "cursor"> & {
    /** Explicit opt-in submit gate: discovery paid reads never run automatically. */
    enabled: boolean;
};

export type DiscoveryFilingGroupsInput = Omit<z.input<typeof discoveryFilingGroupsSchema>, "apiKey" | "cursor"> & {
    /** Explicit opt-in submit gate: discovery paid reads never run automatically. */
    enabled: boolean;
};

export type DiscoveryEvidenceInput = Omit<z.input<typeof discoveryEvidenceSchema>, "apiKey"> & {
    /** Explicit opt-in submit gate: discovery paid reads never run automatically. */
    enabled: boolean;
};

function canonicalListKey(value: ReadonlyArray<string> | string | undefined): string {
    if (value === undefined) return "";

    const parts = (typeof value === "string" ? value.split(",") : value)
        .map(part => part.trim())
        .filter(part => part.length > 0);

    return [...new Set(parts)].sort().join(",");
}

export const DISCOVERY_QUERY_PREFIX = ["v2", "discovery"] as const;

/** Account-scoped query key for grouped transcript search (never contains a raw API key). */
export function discoveryTranscriptGroupsQueryKey(
    input: Omit<DiscoveryTranscriptGroupsInput, "enabled">,
    accountRevision: number,
): ReadonlyArray<unknown> {
    return [
        ...DISCOVERY_QUERY_PREFIX,
        "transcript-groups",
        FINANCIAL_CONTRACT_PIN,
        input.q.trim(),
        input.mode ?? "",
        canonicalListKey(input.company),
        input.event?.trim().toLowerCase() ?? "",
        canonicalListKey(input.source),
        canonicalListKey(input.section),
        input.speaker?.trim() ?? "",
        input.fiscalYear ?? "",
        input.fiscalQuarter ?? "",
        input.conferenceDateGte ?? "",
        input.conferenceDateGt ?? "",
        input.conferenceDateLte ?? "",
        input.conferenceDateLt ?? "",
        input.hitsPerGroup ?? "",
        canonicalListKey(input.fields),
        input.limit ?? "",
        String(accountRevision),
    ];
}

/** Account-scoped query key for grouped filing search (never contains a raw API key). */
export function discoveryFilingGroupsQueryKey(
    input: Omit<DiscoveryFilingGroupsInput, "enabled">,
    accountRevision: number,
): ReadonlyArray<unknown> {
    return [
        ...DISCOVERY_QUERY_PREFIX,
        "filing-groups",
        FINANCIAL_CONTRACT_PIN,
        input.q.trim(),
        input.mode ?? "",
        input.mode === "literal" ? String(input.caseSensitive ?? "") : "",
        canonicalListKey(input.symbol),
        input.accession?.trim() ?? "",
        input.filename?.trim() ?? "",
        input.versionId?.trim().toLowerCase() ?? "",
        canonicalListKey(input.form),
        canonicalListKey(input.item),
        canonicalListKey(input.exhibitType),
        input.filedFrom ?? "",
        input.filedGt ?? "",
        input.filedTo ?? "",
        input.filedLt ?? "",
        input.limit ?? "",
        String(accountRevision),
    ];
}

/** Account-scoped query key for cross-source evidence (never contains a raw API key). */
export function discoveryEvidenceQueryKey(
    input: Omit<DiscoveryEvidenceInput, "enabled">,
    accountRevision: number,
): ReadonlyArray<unknown> {
    return [
        ...DISCOVERY_QUERY_PREFIX,
        "evidence",
        FINANCIAL_CONTRACT_PIN,
        input.eventId?.trim().toLowerCase() ?? "",
        input.accession?.trim() ?? "",
        canonicalListKey(input.include),
        input.relatedLinkKind ?? "",
        input.q?.trim() ?? "",
        input.sourceType ?? "",
        input.chunkIndex ?? "",
        input.transcriptVersion ?? "",
        input.filename?.trim() ?? "",
        input.versionId?.trim().toLowerCase() ?? "",
        input.blockId?.trim() ?? "",
        input.sectionKey?.trim() ?? "",
        input.fingerprint?.trim() ?? "",
        input.spanStart ?? "",
        input.spanEnd ?? "",
        input.maxCredits ?? "",
        String(accountRevision),
    ];
}

/**
 * Marks discovery queries stale without triggering any automatic paid refetch (`refetchType: "none"`).
 * Callers must re-submit explicitly to spend credits again.
 */
export function invalidateDiscoveryQueries(queryClient: QueryClient): Promise<void> {
    return queryClient.invalidateQueries({
        queryKey: [...DISCOVERY_QUERY_PREFIX],
        refetchType: "none",
    });
}

/** Typed classification of discovery policy, rate-limit, cursor, and coverage errors. */
export type DiscoveryErrorKind
    = | "coverage_unavailable"
        | "cursor_mismatch"
        | "forbidden"
        | "insufficient_credits"
        | "invalid_parameter"
        | "missing_api_key"
        | "not_found"
        | "plan_required"
        | "rate_limited"
        | "unavailable"
        | "unknown";

export function classifyDiscoveryError(error: unknown): DiscoveryErrorKind {
    if (!(error instanceof ApiRequestError)) return "unknown";

    if (error.status === 401 && error.code === "missing_api_key") return "missing_api_key";

    if (error.status === 400 && error.code === "cursor_mismatch") return "cursor_mismatch";

    if (error.status === 400 && error.code === "invalid_parameter") return "invalid_parameter";

    if (error.status === 402 || error.code === "insufficient_credits") return "insufficient_credits";

    if (error.status === 403 && error.code === "plan_required") return "plan_required";

    if (error.status === 403) return "forbidden";

    if (error.status === 404) return "not_found";

    if (error.status === 429 || error.code === "rate_limited" || error.code === "free_ip_rate_limited" || error.code === "free_ip_credits_exhausted") {
        return "rate_limited";
    }

    if (error.status === 503 && error.code === "coverage_unavailable") return "coverage_unavailable";

    if (error.status === 503 || error.code === "unavailable") return "unavailable";

    return "unknown";
}
