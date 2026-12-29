import { z } from "zod";

import type { AlertType, SearchMode, SecSearchMode, V2TranscriptGroupSection, V2TranscriptSearchType } from "@/lib/api/types";

import { FORM_8K_ITEM_CODES } from "@/lib/alerts/condition-fields";
import { filingCompatibilityOf } from "@/lib/alerts/filing-condition";
import { isCompanyToken } from "@/lib/company-list";

/**
 * Versioned, opt-in, device-local saved discovery filters isolated by `me.account.id`, plus exact mapping to the 5
 * server-supported discovery alert conditions (`filing`, `filing_keyword`, `earnings_call`, `earnings_call_keyword`,
 * `event_countdown`).
 *
 * Binding invariants:
 * - Never persists API keys, transcripts, cursors, or paid responses (`.strict()` schemas reject unknown keys).
 * - Empty explicit symbol lists are rejected and NEVER silently expand to all companies.
 * - Reopening a preset only restores draft filter state and NEVER dispatches a paid request.
 * - Saving a preset NEVER creates or registers an alert.
 * - Differences in tokenization, case sensitivity, date bounds, or source (e.g. slides, exhibits) degrade honestly to
 *   save-only with an explicit reason.
 */

export const DISCOVERY_PRESET_SCHEMA_VERSION = 1 as const;

export const DISCOVERY_PRESET_STORAGE_PREFIX = "invinite.discovery-presets.v1.";

export const MAX_ALERT_SUBJECTS = 100;

export const MAX_ALERT_KEYWORDS = 20;

export const MIN_ALERT_KEYWORD_LENGTH = 2;

export const MAX_ALERT_KEYWORD_LENGTH = 50;

export const MAX_ALERT_FORM_TYPES = 50;

export const MAX_ROLLING_DAYS = 3650;

export const SUPPORTED_DISCOVERY_ALERT_TYPES = [
    "filing",
    "filing_keyword",
    "earnings_call",
    "earnings_call_keyword",
    "event_countdown",
] as const satisfies ReadonlyArray<AlertType>;

export type DiscoveryAlertType = (typeof SUPPORTED_DISCOVERY_ALERT_TYPES)[number];

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/u;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const ACCESSION_RE = /^\d{10}-\d{2}-\d{6}$/u;

const CIK_RE = /^\d{1,10}$/u;

function isValidCalendarDay(day: string): boolean {
    if (!DAY_RE.test(day)) return false;

    const [year, month, date] = day.split("-").map(Number);

    const parsed = new Date(Date.UTC(year, month - 1, date));

    return (
        parsed.getUTCFullYear() === year
        && parsed.getUTCMonth() === month - 1
        && parsed.getUTCDate() === date
    );
}

const daySchema = z.string().refine(isValidCalendarDay, "Must be a valid YYYY-MM-DD calendar date");

export const presetDateRangeSchema = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("none") }).strict(),
    z
        .object({
            from: daySchema.optional(),
            kind: z.literal("absolute"),
            to: daySchema.optional(),
        })
        .strict()
        .superRefine((value, ctx) => {
            if (!value.from && !value.to) {
                ctx.addIssue({ code: "custom", message: "Absolute date range requires at least one bound.", path: ["from"] });
            }

            if (value.from && value.to && value.from > value.to) {
                ctx.addIssue({ code: "custom", message: "Start date must be on or before end date.", path: ["from"] });
            }
        }),
    z
        .object({
            days: z.number().int().min(1).max(MAX_ROLLING_DAYS),
            kind: z.literal("rolling"),
        })
        .strict(),
]);

export type PresetDateRange = z.infer<typeof presetDateRangeSchema>;

export const companyScopeSchema = z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("all") }).strict(),
    z
        .object({
            companies: z
                .array(z.string().trim().refine(isCompanyToken, "Must be a valid ticker or CIK"))
                .min(1, "Explicit company list cannot be empty.")
                .max(MAX_ALERT_SUBJECTS),
            mode: z.literal("explicit"),
        })
        .strict(),
]);

export type CompanyScope = z.infer<typeof companyScopeSchema>;

export const transcriptPresetFilterSchema = z
    .object({
        companyScope: companyScopeSchema,
        dateRange: presetDateRangeSchema,
        event: z.string().regex(UUID_RE, "Event ID must be a valid UUID").optional(),
        mode: z.enum(["lexical", "literal"]),
        q: z.string().max(500),
        section: z.enum(["prepared", "qa"]).optional(),
        source: z.enum(["spoken", "slides", "both"]),
        type: z.enum(["transcript", "qa", "prepared", "presentation"]).optional(),
        view: z.enum(["grouped", "flat"]),
    })
    .strict();

export type TranscriptPresetFilter = z.infer<typeof transcriptPresetFilterSchema>;

export const filingPresetFilterSchema = z
    .object({
        accession: z.string().regex(ACCESSION_RE, "Accession must match 0000000000-00-000000").optional(),
        caseSensitive: z.boolean(),
        companyScope: companyScopeSchema,
        dateRange: presetDateRangeSchema,
        exhibitType: z.string().trim().min(1).max(200).optional(),
        form: z.string().trim().min(1).max(60).optional(),
        item: z.string().trim().min(1).max(200).optional(),
        mode: z.enum(["lexical", "literal"]),
        q: z.string().max(500),
        view: z.enum(["grouped", "flat"]),
    })
    .strict();

export type FilingPresetFilter = z.infer<typeof filingPresetFilterSchema>;

const basePresetFields = {
    id: z.string().min(1).max(64),
    name: z.string().trim().min(1, "Preset name is required.").max(80),
    updatedAt: z.string().min(1).max(64),
    version: z.literal(DISCOVERY_PRESET_SCHEMA_VERSION),
};

export const discoveryPresetSchema = z.discriminatedUnion("surface", [
    z
        .object({
            ...basePresetFields,
            filter: transcriptPresetFilterSchema,
            surface: z.literal("transcripts"),
        })
        .strict(),
    z
        .object({
            ...basePresetFields,
            filter: filingPresetFilterSchema,
            surface: z.literal("filings"),
        })
        .strict(),
]);

export type DiscoveryPreset = z.infer<typeof discoveryPresetSchema>;

const storedEnvelopeSchema = z
    .object({
        presets: z.array(discoveryPresetSchema).max(100),
        version: z.literal(DISCOVERY_PRESET_SCHEMA_VERSION),
    })
    .strict();

export type StorageLike = Pick<Storage, "getItem" | "removeItem" | "setItem">;

export type PresetLoadResult
    = | { presets: []; reason: string; status: "corrupt" | "no_account" | "ssr" | "storage_unavailable" }
        | { presets: Array<DiscoveryPreset>; reason?: undefined; status: "ok" };

export type PresetMutationResult
    = | { code: "corrupt" | "invalid" | "no_account" | "not_found" | "ssr" | "storage_unavailable"; ok: false; reason: string }
        | { ok: true; presets: Array<DiscoveryPreset> };

/** Account-isolated localStorage key. Never uses the raw API key. */
export function discoveryPresetStorageKey(accountId: string): string {
    return `${DISCOVERY_PRESET_STORAGE_PREFIX}${encodeURIComponent(accountId.trim())}`;
}

function resolveBrowserStorage(storage?: null | StorageLike): { ok: false; reason: string; status: "ssr" | "storage_unavailable" } | { ok: true; storage: StorageLike } {
    if (storage !== undefined) {
        if (storage === null) return { ok: false, reason: "Browser storage is unavailable on this device.", status: "storage_unavailable" };

        return { ok: true, storage };
    }

    if (typeof window === "undefined") {
        return { ok: false, reason: "Device-local storage is not available during server rendering.", status: "ssr" };
    }

    try {
        const candidate = Reflect.get(window, "localStorage") as null | StorageLike | undefined;

        if (!candidate) return { ok: false, reason: "Browser storage is unavailable on this device.", status: "storage_unavailable" };

        return { ok: true, storage: candidate };
    }
    catch {
        return { ok: false, reason: "Browser storage is blocked or disabled on this device.", status: "storage_unavailable" };
    }
}

/** Load and validate device-local presets for one `me.account.id`. Corrupt or wrong-version payloads fail explicitly. */
export function loadDiscoveryPresets(accountId: null | string | undefined, storage?: null | StorageLike): PresetLoadResult {
    const trimmedAccount = accountId?.trim();

    if (!trimmedAccount) {
        return { presets: [], reason: "Sign in with an API key to view device-local saved filters for your account.", status: "no_account" };
    }

    const resolved = resolveBrowserStorage(storage);

    if (!resolved.ok) return { presets: [], reason: resolved.reason, status: resolved.status };

    let raw: null | string;

    try {
        raw = resolved.storage.getItem(discoveryPresetStorageKey(trimmedAccount));
    }
    catch {
        return { presets: [], reason: "Could not read device-local storage (storage blocked or disabled).", status: "storage_unavailable" };
    }

    if (raw === null) return { presets: [], status: "ok" };

    let parsed: unknown;

    try {
        parsed = JSON.parse(raw);
    }
    catch {
        return { presets: [], reason: "Saved filters on this device are corrupt JSON and were not loaded.", status: "corrupt" };
    }

    const validated = storedEnvelopeSchema.safeParse(parsed);

    if (!validated.success) {
        return {
            presets: [],
            reason: `Saved filters on this device failed validation (${validated.error.issues[0]?.message ?? "invalid format or version"}) and were not defaulted.`,
            status: "corrupt",
        };
    }

    return { presets: validated.data.presets, status: "ok" };
}

function writeDiscoveryPresets(
    accountId: string,
    presets: ReadonlyArray<DiscoveryPreset>,
    storage: StorageLike,
): PresetMutationResult {
    const envelope = { presets: [...presets], version: DISCOVERY_PRESET_SCHEMA_VERSION };

    const validated = storedEnvelopeSchema.safeParse(envelope);

    if (!validated.success) {
        return {
            code: "invalid",
            ok: false,
            reason: validated.error.issues[0]?.message ?? "Preset failed validation.",
        };
    }

    try {
        storage.setItem(discoveryPresetStorageKey(accountId), JSON.stringify(validated.data));
    }
    catch {
        return {
            code: "storage_unavailable",
            ok: false,
            reason: "Could not save to device-local storage (storage disabled or quota exceeded).",
        };
    }

    return { ok: true, presets: validated.data.presets };
}

/** Save a new (or updated by id) preset for `accountId`. Opt-in only; never writes anything else. */
export function saveDiscoveryPreset(
    accountId: null | string | undefined,
    preset: DiscoveryPreset,
    storage?: null | StorageLike,
): PresetMutationResult {
    const trimmedAccount = accountId?.trim();

    if (!trimmedAccount) return { code: "no_account", ok: false, reason: "Account identity is required to save presets." };

    const parsedPreset = discoveryPresetSchema.safeParse(preset);

    if (!parsedPreset.success) {
        return { code: "invalid", ok: false, reason: parsedPreset.error.issues[0]?.message ?? "Invalid preset definition." };
    }

    const resolved = resolveBrowserStorage(storage);

    if (!resolved.ok) return { code: resolved.status, ok: false, reason: resolved.reason };

    const loaded = loadDiscoveryPresets(trimmedAccount, resolved.storage);

    if (loaded.status === "corrupt") {
        return { code: "corrupt", ok: false, reason: loaded.reason };
    }

    if (loaded.status !== "ok") {
        return { code: loaded.status, ok: false, reason: loaded.reason };
    }

    const next = [parsedPreset.data, ...loaded.presets.filter(item => item.id !== parsedPreset.data.id)];

    return writeDiscoveryPresets(trimmedAccount, next, resolved.storage);
}

/** Rename an existing saved preset for `accountId`. */
export function renameDiscoveryPreset(
    accountId: null | string | undefined,
    presetId: string,
    nextName: string,
    storage?: null | StorageLike,
): PresetMutationResult {
    const trimmedAccount = accountId?.trim();

    if (!trimmedAccount) return { code: "no_account", ok: false, reason: "Account identity is required." };

    const trimmedName = nextName.trim();

    if (!trimmedName || trimmedName.length > 80) {
        return { code: "invalid", ok: false, reason: "Preset name must be 1–80 characters." };
    }

    const resolved = resolveBrowserStorage(storage);

    if (!resolved.ok) return { code: resolved.status, ok: false, reason: resolved.reason };

    const loaded = loadDiscoveryPresets(trimmedAccount, resolved.storage);

    if (loaded.status !== "ok") return { code: loaded.status, ok: false, reason: loaded.reason };

    if (!loaded.presets.some(item => item.id === presetId)) {
        return { code: "not_found", ok: false, reason: "Saved filter not found." };
    }

    const updatedAt = new Date().toISOString();

    const next = loaded.presets.map(item => (item.id === presetId ? { ...item, name: trimmedName, updatedAt } : item));

    return writeDiscoveryPresets(trimmedAccount, next, resolved.storage);
}

/** Delete a saved preset for `accountId`. */
export function deleteDiscoveryPreset(
    accountId: null | string | undefined,
    presetId: string,
    storage?: null | StorageLike,
): PresetMutationResult {
    const trimmedAccount = accountId?.trim();

    if (!trimmedAccount) return { code: "no_account", ok: false, reason: "Account identity is required." };

    const resolved = resolveBrowserStorage(storage);

    if (!resolved.ok) return { code: resolved.status, ok: false, reason: resolved.reason };

    const loaded = loadDiscoveryPresets(trimmedAccount, resolved.storage);

    if (loaded.status !== "ok") return { code: loaded.status, ok: false, reason: loaded.reason };

    if (!loaded.presets.some(item => item.id === presetId)) {
        return { code: "not_found", ok: false, reason: "Saved filter not found." };
    }

    const next = loaded.presets.filter(item => item.id !== presetId);

    return writeDiscoveryPresets(trimmedAccount, next, resolved.storage);
}

/** Clear corrupt storage explicitly on user request (never silently). */
export function clearCorruptDiscoveryPresets(accountId: null | string | undefined, storage?: null | StorageLike): boolean {
    const trimmedAccount = accountId?.trim();

    if (!trimmedAccount) return false;

    const resolved = resolveBrowserStorage(storage);

    if (!resolved.ok) return false;

    try {
        resolved.storage.removeItem(discoveryPresetStorageKey(trimmedAccount));

        return true;
    }
    catch {
        return false;
    }
}

// ── Date resolution & restore revalidation ───────────────────────────────────────────────────────────────────────

function formatUtcDay(date: Date): string {
    const year = date.getUTCFullYear();

    const month = String(date.getUTCMonth() + 1).padStart(2, "0");

    const day = String(date.getUTCDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

/** Resolve a saved absolute or rolling date range into concrete `YYYY-MM-DD` bounds at restore time. */
export function resolvePresetDateRange(dateRange: PresetDateRange, now: Date = new Date()): { from?: string; to?: string } {
    if (dateRange.kind === "none") return {};

    if (dateRange.kind === "absolute") {
        return {
            ...(dateRange.from ? { from: dateRange.from } : {}),
            ...(dateRange.to ? { to: dateRange.to } : {}),
        };
    }

    const endUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    const startUtc = new Date(endUtc.getTime() - dateRange.days * 86_400_000);

    return {
        from: formatUtcDay(startUtc),
        to: formatUtcDay(endUtc),
    };
}

export type RestoredTranscriptDraft = {
    company?: string;
    event?: string;
    from?: string;
    mode: SearchMode;
    q: string;
    section?: V2TranscriptGroupSection;
    source: "both" | "slides" | "spoken";
    to?: string;
    type?: V2TranscriptSearchType;
    view: "flat" | "grouped";
};

export type RestoredFilingDraft = {
    caseSensitive: boolean;
    companies: Array<string>;
    companyScope: "all" | "explicit";
    filters: {
        accession?: string;
        exhibitType?: string;
        form?: string;
        from?: string;
        item?: string;
        to?: string;
    };
    mode: SecSearchMode;
    query: string;
    view: "flat" | "grouped";
};

/** Revalidate a saved preset before restoring it to draft controls. Never silently defaults invalid data. */
export function revalidatePresetForRestore(
    preset: unknown,
    now: Date = new Date(),
):
    | { ok: false; reason: string }
    | { ok: true; restored: RestoredFilingDraft; surface: "filings" }
    | { ok: true; restored: RestoredTranscriptDraft; surface: "transcripts" } {
    const parsed = discoveryPresetSchema.safeParse(preset);

    if (!parsed.success) {
        return { ok: false, reason: parsed.error.issues[0]?.message ?? "Saved filter is invalid." };
    }

    const value = parsed.data;

    const dates = resolvePresetDateRange(value.filter.dateRange, now);

    if (value.surface === "transcripts") {
        const company = value.filter.companyScope.mode === "explicit"
            ? value.filter.companyScope.companies.join(",")
            : undefined;

        return {
            ok: true,
            restored: {
                company,
                event: value.filter.event,
                from: dates.from,
                mode: value.filter.mode,
                q: value.filter.q,
                section: value.filter.section,
                source: value.filter.source,
                to: dates.to,
                type: value.filter.type,
                view: value.filter.view,
            },
            surface: "transcripts",
        };
    }

    return {
        ok: true,
        restored: {
            caseSensitive: value.filter.caseSensitive,
            companies: value.filter.companyScope.mode === "explicit" ? value.filter.companyScope.companies : [],
            companyScope: value.filter.companyScope.mode,
            filters: {
                accession: value.filter.accession,
                exhibitType: value.filter.exhibitType,
                form: value.filter.form,
                from: dates.from,
                item: value.filter.item,
                to: dates.to,
            },
            mode: value.filter.mode,
            query: value.filter.q,
            view: value.filter.view,
        },
        surface: "filings",
    };
}

// ── Exact alert mapping (5 server-supported conditions only) ─────────────────────────────────────────────────────

export type DiscoveryAlertCondition
    = | {
        cik?: string;
        days_before: number;
        event: "earnings_call";
        notify_on_date_change: boolean;
        symbol?: string;
        time_of_day_minutes: number;
        timezone: string;
    }
    | {
        ciks?: Array<string>;
        events: Array<"transcript_ready">;
        symbols?: Array<string>;
    }
    | {
        ciks?: Array<string>;
        form_types?: Array<string>;
        items?: Array<string>;
        stage: "processed";
        symbols?: Array<string>;
    }
    | {
        ciks?: Array<string>;
        form_types?: Array<string>;
        keywords: Array<string>;
        match: "all" | "any";
        scope: "full" | "legal_proceedings" | "mdna" | "risk_factors";
        symbols?: Array<string>;
    }
    | {
        ciks?: Array<string>;
        keywords: Array<string>;
        match: "all" | "any";
        scope: "full" | "prepared" | "qna";
        symbols?: Array<string>;
    };

export type DiscoveryAlertDisclosure = {
    destination: string;
    explicitSubjects: boolean;
    limits: Array<string>;
    pinnedCompanies: Array<string>;
    scopeLabel: string;
    timeZone: string;
    type: DiscoveryAlertType;
};

export type DiscoveryAlertPrefill = {
    condition: DiscoveryAlertCondition;
    disclosure: DiscoveryAlertDisclosure;
    explicitSubjects: boolean;
    presetName?: string;
    type: DiscoveryAlertType;
};

export type AlertMappingResult
    = | { prefill: DiscoveryAlertPrefill; supported: true }
        | { reason: string; supported: false };

const UNSUPPORTED_QUERY_SYNTAX_RE = /["*()?]|(?:^|\s)-(?=\S)|\b(?:AND|OR|NOT)\b/u;

function parseExactWholeWordKeywords(raw: string): { keywords: Array<string>; ok: true } | { ok: false; reason: string } {
    const trimmed = raw.trim();

    if (!trimmed) return { ok: false, reason: "Enter at least one keyword." };

    if (UNSUPPORTED_QUERY_SYNTAX_RE.test(trimmed)) {
        return {
            ok: false,
            reason: "Keyword alerts use whole-word, case-insensitive matching and cannot represent quotes, boolean operators, wildcards, or negation (save-only).",
        };
    }

    const parts = /[,\n]/u.test(trimmed)
        ? trimmed.split(/[,\n]/u).map(part => part.trim()).filter(Boolean)
        : [trimmed];

    const unique = [...new Set(parts)];

    if (unique.length === 0) return { ok: false, reason: "Enter at least one keyword." };

    if (unique.length > MAX_ALERT_KEYWORDS) {
        return { ok: false, reason: `Keyword alerts support at most ${MAX_ALERT_KEYWORDS} keywords (save-only).` };
    }

    for (const kw of unique) {
        if (kw.length < MIN_ALERT_KEYWORD_LENGTH || kw.length > MAX_ALERT_KEYWORD_LENGTH) {
            return {
                ok: false,
                reason: `Each alert keyword must be ${MIN_ALERT_KEYWORD_LENGTH}–${MAX_ALERT_KEYWORD_LENGTH} characters ("${kw}" is ${kw.length}; save-only).`,
            };
        }
    }

    return { keywords: unique, ok: true };
}

function splitSubjects(companies: ReadonlyArray<string>): { ciks: Array<string>; symbols: Array<string> } {
    const ciks: Array<string> = [];

    const symbols: Array<string> = [];

    for (const token of companies) {
        const clean = token.trim();

        if (!clean) continue;

        if (CIK_RE.test(clean)) ciks.push(clean);
        else symbols.push(clean.toUpperCase());
    }

    return { ciks, symbols };
}

function parseCommaValues(raw: string | undefined): Array<string> {
    if (!raw?.trim()) return [];

    return [...new Set(raw.split(/[,\n]/u).map(item => item.trim()).filter(Boolean))];
}

const ALERT_DESTINATION_TEXT = "Opens the existing alert editor (/alerts/new). Nothing is created until you confirm and submit there; delivery webhooks or feed are chosen in the editor.";

/**
 * Map a discovery filter to one of the 5 exact server-supported alert conditions, or return an explicit save-only
 * refusal reason. Never widens an empty explicit company list to all companies.
 */
export function mapDiscoveryFilterToAlert(input: {
    alertsAvailable: boolean;
    filter: FilingPresetFilter | TranscriptPresetFilter;
    intent?: "auto" | "earnings_call" | "event_countdown";
    presetName?: string;
    surface: "filings" | "transcripts";
}): AlertMappingResult {
    if (!input.alertsAvailable) {
        return {
            reason: "Alerts are unavailable or disabled for this account (save-only).",
            supported: false,
        };
    }

    const { filter } = input;

    if (filter.companyScope.mode === "explicit") {
        if (filter.companyScope.companies.length === 0) {
            return {
                reason: "An explicit company list cannot be empty; add at least one company before creating an alert (never expands to all).",
                supported: false,
            };
        }

        if (filter.companyScope.companies.length > MAX_ALERT_SUBJECTS) {
            return {
                reason: `Alerts support at most ${MAX_ALERT_SUBJECTS} pinned companies (save-only).`,
                supported: false,
            };
        }
    }

    if (filter.dateRange.kind !== "none") {
        return {
            reason: "Alerts monitor future events continuously and cannot enforce an absolute or rolling date range (save-only).",
            supported: false,
        };
    }

    const explicitSubjects = filter.companyScope.mode === "explicit";

    const pinnedCompanies = filter.companyScope.mode === "explicit" ? [...filter.companyScope.companies] : [];

    const { ciks, symbols } = splitSubjects(pinnedCompanies);

    const subjectPatch = {
        ...(symbols.length > 0 ? { symbols } : {}),
        ...(ciks.length > 0 ? { ciks } : {}),
    };

    if (input.surface === "filings") {
        const filingFilter = filter as FilingPresetFilter;

        if (filingFilter.accession) {
            return {
                reason: "A single historical accession filter cannot be converted into an ongoing filing alert (save-only).",
                supported: false,
            };
        }

        if (filingFilter.exhibitType) {
            return {
                reason: "SEC filing alerts cannot filter by exhibit type (save-only).",
                supported: false,
            };
        }

        const formTypes = parseCommaValues(filingFilter.form);

        if (formTypes.length > MAX_ALERT_FORM_TYPES) {
            return {
                reason: `Filing alerts support at most ${MAX_ALERT_FORM_TYPES} form types (save-only).`,
                supported: false,
            };
        }

        const items = parseCommaValues(filingFilter.item);

        const trimmedQ = filingFilter.q.trim();

        if (trimmedQ.length > 0) {
            if (!explicitSubjects || pinnedCompanies.length === 0) {
                return {
                    reason: "Filing keyword alerts require at least one pinned company and never expand to all filers (save-only).",
                    supported: false,
                };
            }

            if (filingFilter.mode === "literal") {
                return {
                    reason: filingFilter.caseSensitive
                        ? "Filing keyword alerts use whole-word, case-insensitive matching and cannot represent case-sensitive literal search (save-only)."
                        : "Filing keyword alerts use whole-word, case-insensitive matching rather than exact literal substring search (save-only).",
                    supported: false,
                };
            }

            if (items.length > 0) {
                return {
                    reason: "Filing keyword alerts use fixed section scopes (full, risk factors, MD&A, legal proceedings) rather than arbitrary SEC item filters (save-only).",
                    supported: false,
                };
            }

            const parsedKeywords = parseExactWholeWordKeywords(trimmedQ);

            if (!parsedKeywords.ok) return { reason: parsedKeywords.reason, supported: false };

            const condition: DiscoveryAlertCondition = {
                ...subjectPatch,
                ...(formTypes.length > 0 ? { form_types: formTypes } : {}),
                keywords: parsedKeywords.keywords,
                match: "any",
                scope: "full",
            };

            return {
                prefill: {
                    condition,
                    disclosure: {
                        destination: ALERT_DESTINATION_TEXT,
                        explicitSubjects: true,
                        limits: [
                            `Max ${MAX_ALERT_SUBJECTS} pinned companies (required)`,
                            `Whole-word, case-insensitive keywords (${MIN_ALERT_KEYWORD_LENGTH}–${MAX_ALERT_KEYWORD_LENGTH} chars, max ${MAX_ALERT_KEYWORDS})`,
                            "Subject to account alert quota",
                        ],
                        pinnedCompanies,
                        scopeLabel: formTypes.length > 0
                            ? `Full processed filing text (${formTypes.join(", ")}) — whole-word, case-insensitive`
                            : "Full processed filing text — whole-word, case-insensitive",
                        timeZone: "UTC",
                        type: "filing_keyword",
                    },
                    explicitSubjects: true,
                    presetName: input.presetName,
                    type: "filing_keyword",
                },
                supported: true,
            };
        }

        // No keyword query -> `filing` alert (form / item / company).
        const invalidItems = items.filter(item => !FORM_8K_ITEM_CODES.includes(item));

        if (invalidItems.length > 0) {
            return {
                reason: `Filing alerts only accept Form 8-K item codes (unsupported: ${invalidItems.join(", ")}; save-only).`,
                supported: false,
            };
        }

        if (formTypes.length === 0 && items.length === 0 && pinnedCompanies.length === 0) {
            return {
                reason: "SEC filing alerts require at least one pinned company, form type, or 8-K item (save-only).",
                supported: false,
            };
        }

        const compat = filingCompatibilityOf({
            form_types: formTypes.join(", "),
            items,
        });

        if (compat.conflict) {
            return {
                reason: "Selected form types conflict with 8-K item filters (items require an 8-K family form; save-only).",
                supported: false,
            };
        }

        const condition: DiscoveryAlertCondition = {
            ...subjectPatch,
            ...(formTypes.length > 0 ? { form_types: formTypes } : {}),
            ...(items.length > 0 ? { items } : {}),
            stage: "processed",
        };

        return {
            prefill: {
                condition,
                disclosure: {
                    destination: ALERT_DESTINATION_TEXT,
                    explicitSubjects,
                    limits: [
                        `Max ${MAX_ALERT_SUBJECTS} companies`,
                        `Max ${MAX_ALERT_FORM_TYPES} form types`,
                        "Subject to account alert quota",
                    ],
                    pinnedCompanies,
                    scopeLabel: [
                        "Processed SEC filings",
                        formTypes.length > 0 ? `forms: ${formTypes.join(", ")}` : null,
                        items.length > 0 ? `8-K items: ${items.join(", ")}` : null,
                    ].filter(Boolean).join(" · "),
                    timeZone: "UTC",
                    type: "filing",
                },
                explicitSubjects,
                presetName: input.presetName,
                type: "filing",
            },
            supported: true,
        };
    }

    // Transcripts surface
    const transcriptFilter = filter as TranscriptPresetFilter;

    if (transcriptFilter.event) {
        return {
            reason: "A single historical call event ID cannot be converted into an ongoing alert (save-only).",
            supported: false,
        };
    }

    if (
        transcriptFilter.source === "slides"
        || transcriptFilter.source === "both"
        || transcriptFilter.type === "presentation"
    ) {
        return {
            reason: "Earnings call alerts only scan spoken final transcripts, not presentation slides (save-only).",
            supported: false,
        };
    }

    const trimmedQ = transcriptFilter.q.trim();

    if (trimmedQ.length > 0) {
        if (transcriptFilter.mode === "literal") {
            return {
                reason: "Earnings call keyword alerts use whole-word, case-insensitive matching rather than exact literal substring search (save-only).",
                supported: false,
            };
        }

        const parsedKeywords = parseExactWholeWordKeywords(trimmedQ);

        if (!parsedKeywords.ok) return { reason: parsedKeywords.reason, supported: false };

        const scope: "full" | "prepared" | "qna" = transcriptFilter.section === "prepared" || transcriptFilter.type === "prepared"
            ? "prepared"
            : transcriptFilter.section === "qa" || transcriptFilter.type === "qa"
                ? "qna"
                : "full";

        const condition: DiscoveryAlertCondition = {
            ...subjectPatch,
            keywords: parsedKeywords.keywords,
            match: "any",
            scope,
        };

        return {
            prefill: {
                condition,
                disclosure: {
                    destination: ALERT_DESTINATION_TEXT,
                    explicitSubjects,
                    limits: [
                        `Max ${MAX_ALERT_SUBJECTS} companies`,
                        `Whole-word, case-insensitive keywords (${MIN_ALERT_KEYWORD_LENGTH}–${MAX_ALERT_KEYWORD_LENGTH} chars, max ${MAX_ALERT_KEYWORDS})`,
                        "Subject to account alert quota",
                    ],
                    pinnedCompanies,
                    scopeLabel: scope === "full"
                        ? "Final spoken transcript (all sections) — whole-word, case-insensitive"
                        : scope === "prepared"
                            ? "Final spoken transcript (prepared remarks) — whole-word, case-insensitive"
                            : "Final spoken transcript (Q&A) — whole-word, case-insensitive",
                    timeZone: "UTC",
                    type: "earnings_call_keyword",
                },
                explicitSubjects,
                presetName: input.presetName,
                type: "earnings_call_keyword",
            },
            supported: true,
        };
    }

    // No keyword query on transcript surface -> `event_countdown` (single pinned company) or `earnings_call` lifecycle.
    if (input.intent === "event_countdown") {
        if (!explicitSubjects || pinnedCompanies.length !== 1) {
            return {
                reason: "Event countdown alerts require exactly one pinned company (save-only).",
                supported: false,
            };
        }

        const single = pinnedCompanies[0];

        const condition: DiscoveryAlertCondition = {
            ...(CIK_RE.test(single) ? { cik: single } : { symbol: single.toUpperCase() }),
            days_before: 1,
            event: "earnings_call",
            notify_on_date_change: true,
            time_of_day_minutes: 540,
            timezone: "America/New_York",
        };

        return {
            prefill: {
                condition,
                disclosure: {
                    destination: ALERT_DESTINATION_TEXT,
                    explicitSubjects: true,
                    limits: [
                        "Exactly 1 pinned company",
                        "Days before: 0–90 (default 1 day before at 09:00)",
                        "Subject to account alert quota",
                    ],
                    pinnedCompanies,
                    scopeLabel: "Earnings call countdown (1 day before at 09:00, notify on date change)",
                    timeZone: "America/New_York",
                    type: "event_countdown",
                },
                explicitSubjects: true,
                presetName: input.presetName,
                type: "event_countdown",
            },
            supported: true,
        };
    }

    const condition: DiscoveryAlertCondition = {
        ...subjectPatch,
        events: ["transcript_ready"],
    };

    return {
        prefill: {
            condition,
            disclosure: {
                destination: ALERT_DESTINATION_TEXT,
                explicitSubjects,
                limits: [
                    `Max ${MAX_ALERT_SUBJECTS} companies`,
                    "Lifecycle event: transcript_ready (editable in alert editor)",
                    "Subject to account alert quota",
                ],
                pinnedCompanies,
                scopeLabel: "Earnings call lifecycle (transcript ready)",
                timeZone: "UTC",
                type: "earnings_call",
            },
            explicitSubjects,
            presetName: input.presetName,
            type: "earnings_call",
        },
        supported: true,
    };
}

// ── Ephemeral account-scoped prefill handoff (keeps sensitive saved state out of URLs) ───────────────────────────

type StoredPrefillEntry = {
    accountId: string;
    prefill: DiscoveryAlertPrefill;
};

const prefillStore = new Map<string, StoredPrefillEntry>();

const MAX_PREFILL_ENTRIES = 25;

/**
 * Register a validated alert prefill in memory and return an opaque token (`dp_<id>`) for `/alerts/new?prefill=`.
 * Keeps keywords, company lists, and preset names out of browser URLs and history.
 */
export function registerDiscoveryAlertPrefill(accountId: string, prefill: DiscoveryAlertPrefill): string {
    const trimmedAccount = accountId.trim();

    const token = `dp_${typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`}`;

    if (prefillStore.size >= MAX_PREFILL_ENTRIES) {
        const oldestKey = prefillStore.keys().next().value;

        if (oldestKey) prefillStore.delete(oldestKey);
    }

    prefillStore.set(token, { accountId: trimmedAccount, prefill });

    return token;
}

/** Read a registered prefill token, enforcing that it belongs to the active `me.account.id`. */
export function readDiscoveryAlertPrefill(
    token: string,
    accountId: null | string | undefined,
): { ok: false; reason: string } | { ok: true; prefill: DiscoveryAlertPrefill } {
    const entry = prefillStore.get(token);

    if (!entry) {
        return {
            ok: false,
            reason: "This alert prefill link expired or is no longer in memory. Reopen your saved filter and click Create alert again.",
        };
    }

    const trimmedAccount = accountId?.trim();

    if (!trimmedAccount || entry.accountId !== trimmedAccount) {
        return {
            ok: false,
            reason: "This alert prefill belongs to a different account and was not loaded.",
        };
    }

    return { ok: true, prefill: entry.prefill };
}

/** Clear all in-memory discovery alert prefills (account switch / tests). */
export function clearDiscoveryAlertPrefills(): void {
    prefillStore.clear();
}
