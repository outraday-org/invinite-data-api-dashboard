import { describe, expect, it } from "vitest";

import { activeAlertSubjects, prefilledDiscoveryAlertForm, toCreateBody } from "@/lib/alerts/alert-form";

import type { DiscoveryPreset, StorageLike } from "./discovery-presets";

import {
    clearCorruptDiscoveryPresets,
    clearDiscoveryAlertPrefills,
    deleteDiscoveryPreset,
    DISCOVERY_PRESET_SCHEMA_VERSION,
    discoveryPresetStorageKey,
    loadDiscoveryPresets,
    mapDiscoveryFilterToAlert,
    readDiscoveryAlertPrefill,
    registerDiscoveryAlertPrefill,
    renameDiscoveryPreset,
    resolvePresetDateRange,
    revalidatePresetForRestore,
    saveDiscoveryPreset,
} from "./discovery-presets";

function createMemoryStorage(): StorageLike & { dump: () => Record<string, string> } {
    const map = new Map<string, string>();

    return {
        dump: () => Object.fromEntries(map.entries()),
        getItem: key => map.get(key) ?? null,
        removeItem: (key) => {
            map.delete(key);
        },
        setItem: (key, value) => {
            map.set(key, value);
        },
    };
}

function makeTranscriptPreset(overrides: Partial<Extract<DiscoveryPreset, { surface: "transcripts" }>> = {}): Extract<DiscoveryPreset, { surface: "transcripts" }> {
    return {
        filter: {
            companyScope: { companies: ["NVDA"], mode: "explicit" },
            dateRange: { kind: "none" },
            mode: "lexical",
            q: "Blackwell Ultra",
            section: "qa",
            source: "spoken",
            view: "grouped",
        },
        id: "dp_1",
        name: "NVDA Q&A Blackwell",
        surface: "transcripts",
        updatedAt: "2026-12-29T00:00:00.000Z",
        version: DISCOVERY_PRESET_SCHEMA_VERSION,
        ...overrides,
    };
}

function makeFilingPreset(overrides: Partial<Extract<DiscoveryPreset, { surface: "filings" }>> = {}): Extract<DiscoveryPreset, { surface: "filings" }> {
    return {
        filter: {
            caseSensitive: true,
            companyScope: { companies: ["NVDA"], mode: "explicit" },
            dateRange: { kind: "none" },
            form: "10-Q",
            mode: "lexical",
            q: "export controls",
            view: "grouped",
        },
        id: "dp_f1",
        name: "NVDA 10-Q export controls",
        surface: "filings",
        updatedAt: "2026-12-29T00:00:00.000Z",
        version: DISCOVERY_PRESET_SCHEMA_VERSION,
        ...overrides,
    };
}

describe("discovery-presets storage, SSR, corruption, and account isolation", () => {
    it("guards SSR when window is undefined without throwing", () => {
        // Node vitest environment has no window object.
        expect(typeof window).toBe("undefined");

        const loaded = loadDiscoveryPresets("acct_ssr");

        expect(loaded).toMatchObject({ presets: [], status: "ssr" });

        const saved = saveDiscoveryPreset("acct_ssr", makeTranscriptPreset());

        expect(saved).toMatchObject({ code: "ssr", ok: false });
    });

    it("supports save, rename, delete, and strict account isolation by me.account.id", () => {
        const storage = createMemoryStorage();

        const savedA = saveDiscoveryPreset("acct_a", makeTranscriptPreset(), storage);

        expect(savedA.ok).toBe(true);

        // Storage key is keyed by account id, never an API key.
        expect(Object.keys(storage.dump())).toEqual([discoveryPresetStorageKey("acct_a")]);

        // Account B sees zero presets from Account A.
        expect(loadDiscoveryPresets("acct_b", storage)).toEqual({ presets: [], status: "ok" });

        // Rename on Account A.
        const renamed = renameDiscoveryPreset("acct_a", "dp_1", "NVDA Blackwell Q&A (renamed)", storage);

        expect(renamed.ok).toBe(true);

        if (renamed.ok) expect(renamed.presets[0].name).toBe("NVDA Blackwell Q&A (renamed)");

        // Delete on Account A.
        const deleted = deleteDiscoveryPreset("acct_a", "dp_1", storage);

        expect(deleted).toEqual({ ok: true, presets: [] });

        expect(loadDiscoveryPresets("acct_a", storage)).toEqual({ presets: [], status: "ok" });
    });

    it("handles corrupt JSON, wrong schema version, and forbidden persisted keys without silently defaulting", () => {
        const storage = createMemoryStorage();

        const key = discoveryPresetStorageKey("acct_corrupt");

        // 1. Malformed JSON.
        storage.setItem(key, "{not valid json");

        expect(loadDiscoveryPresets("acct_corrupt", storage)).toMatchObject({ presets: [], status: "corrupt" });

        // 2. Wrong schema version.
        storage.setItem(key, JSON.stringify({ presets: [], version: 99 }));

        expect(loadDiscoveryPresets("acct_corrupt", storage)).toMatchObject({ presets: [], status: "corrupt" });

        // 3. Forbidden persisted data (e.g. apiKey / cursor / paid response).
        storage.setItem(key, JSON.stringify({
            presets: [{ ...makeTranscriptPreset(), apiKey: "inv_secret", cursor: "opaque" }],
            version: 1,
        }));

        expect(loadDiscoveryPresets("acct_corrupt", storage)).toMatchObject({ presets: [], status: "corrupt" });

        // Saving while corrupt refuses overwrite until explicitly cleared.
        expect(saveDiscoveryPreset("acct_corrupt", makeTranscriptPreset(), storage)).toMatchObject({ code: "corrupt", ok: false });

        expect(clearCorruptDiscoveryPresets("acct_corrupt", storage)).toBe(true);

        expect(loadDiscoveryPresets("acct_corrupt", storage)).toEqual({ presets: [], status: "ok" });
    });

    it("handles storage refusal (disabled/quota exceeded) cleanly", () => {
        const blockedStorage: StorageLike = {
            getItem: () => {
                throw new Error("SecurityError: storage disabled");
            },
            removeItem: () => {
                throw new Error("SecurityError: storage disabled");
            },
            setItem: () => {
                throw new Error("QuotaExceededError");
            },
        };

        expect(loadDiscoveryPresets("acct_a", blockedStorage)).toMatchObject({ presets: [], status: "storage_unavailable" });

        expect(saveDiscoveryPreset("acct_a", makeTranscriptPreset(), blockedStorage)).toMatchObject({ code: "storage_unavailable", ok: false });
    });

    it("rejects empty explicit company lists (never means all) and validates rolling vs fixed date bounds", () => {
        const storage = createMemoryStorage();

        // Empty explicit list is rejected on save and on restore.
        const emptyExplicit = makeTranscriptPreset({
            filter: {
                companyScope: { companies: [], mode: "explicit" },
                dateRange: { kind: "none" },
                mode: "lexical",
                q: "margin",
                source: "spoken",
                view: "grouped",
            },
        });

        expect(saveDiscoveryPreset("acct_a", emptyExplicit, storage)).toMatchObject({ code: "invalid", ok: false });

        expect(revalidatePresetForRestore(emptyExplicit)).toMatchObject({ ok: false });

        // Invalid calendar date (Feb 30) and inverted bounds (from > to) rejected.
        const badDate = makeTranscriptPreset({
            filter: {
                companyScope: { mode: "all" },
                dateRange: { from: "2026-02-30", kind: "absolute" },
                mode: "lexical",
                q: "margin",
                source: "spoken",
                view: "grouped",
            },
        });

        expect(revalidatePresetForRestore(badDate)).toMatchObject({ ok: false });

        const invertedRange = makeTranscriptPreset({
            filter: {
                companyScope: { mode: "all" },
                dateRange: { from: "2026-12-31", kind: "absolute", to: "2026-01-01" },
                mode: "lexical",
                q: "margin",
                source: "spoken",
                view: "grouped",
            },
        });

        expect(revalidatePresetForRestore(invertedRange)).toMatchObject({ ok: false });

        // Rolling date resolves deterministically against `now`.
        const now = new Date("2026-12-29T12:00:00Z");

        expect(resolvePresetDateRange({ days: 30, kind: "rolling" }, now)).toEqual({
            from: "2026-11-29",
            to: "2026-12-29",
        });

        const rollingPreset = makeTranscriptPreset({
            filter: {
                companyScope: { companies: ["NVDA", "0000320193"], mode: "explicit" },
                dateRange: { days: 14, kind: "rolling" },
                mode: "lexical",
                q: "gross margin",
                source: "spoken",
                view: "grouped",
            },
        });

        const restored = revalidatePresetForRestore(rollingPreset, now);

        expect(restored).toEqual({
            ok: true,
            restored: {
                company: "NVDA,0000320193",
                event: undefined,
                from: "2026-12-15",
                mode: "lexical",
                q: "gross margin",
                section: undefined,
                source: "spoken",
                to: "2026-12-29",
                type: undefined,
                view: "grouped",
            },
            surface: "transcripts",
        });
    });
});

describe("mapDiscoveryFilterToAlert (exact 5-condition mapping and save-only refusals)", () => {
    it("maps supported filing, filing_keyword, earnings_call, earnings_call_keyword, and event_countdown conditions exactly", () => {
        // 1. filing_keyword (requires pinned companies)
        const filingKw = mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: makeFilingPreset().filter,
            surface: "filings",
        });

        expect(filingKw.supported).toBe(true);

        if (filingKw.supported) {
            expect(filingKw.prefill.type).toBe("filing_keyword");

            expect(filingKw.prefill.condition).toEqual({
                form_types: ["10-Q"],
                keywords: ["export controls"],
                match: "any",
                scope: "full",
                symbols: ["NVDA"],
            });

            expect(filingKw.prefill.disclosure.pinnedCompanies).toEqual(["NVDA"]);
        }

        // 2. filing (form + 8-K item, no keywords)
        const filingMeta = mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: {
                caseSensitive: false,
                companyScope: { companies: ["NVDA", "0000320193"], mode: "explicit" },
                dateRange: { kind: "none" },
                form: "8-K",
                item: "2.02",
                mode: "lexical",
                q: "",
                view: "grouped",
            },
            surface: "filings",
        });

        expect(filingMeta.supported).toBe(true);

        if (filingMeta.supported) {
            expect(filingMeta.prefill.type).toBe("filing");

            expect(filingMeta.prefill.condition).toEqual({
                ciks: ["0000320193"],
                form_types: ["8-K"],
                items: ["2.02"],
                stage: "processed",
                symbols: ["NVDA"],
            });
        }

        // 3. earnings_call_keyword (spoken Q&A)
        const callKw = mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: makeTranscriptPreset().filter,
            surface: "transcripts",
        });

        expect(callKw.supported).toBe(true);

        if (callKw.supported) {
            expect(callKw.prefill.type).toBe("earnings_call_keyword");

            expect(callKw.prefill.condition).toEqual({
                keywords: ["Blackwell Ultra"],
                match: "any",
                scope: "qna",
                symbols: ["NVDA"],
            });
        }

        // 4. earnings_call lifecycle (no keywords)
        const callLifecycle = mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: {
                companyScope: { companies: ["NVDA"], mode: "explicit" },
                dateRange: { kind: "none" },
                mode: "lexical",
                q: "",
                source: "spoken",
                view: "grouped",
            },
            intent: "earnings_call",
            surface: "transcripts",
        });

        expect(callLifecycle.supported).toBe(true);

        if (callLifecycle.supported) {
            expect(callLifecycle.prefill.type).toBe("earnings_call");

            expect(callLifecycle.prefill.condition).toEqual({
                events: ["transcript_ready"],
                symbols: ["NVDA"],
            });
        }

        // 5. event_countdown (single pinned company)
        const countdown = mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: {
                companyScope: { companies: ["NVDA"], mode: "explicit" },
                dateRange: { kind: "none" },
                mode: "lexical",
                q: "",
                source: "spoken",
                view: "grouped",
            },
            intent: "event_countdown",
            surface: "transcripts",
        });

        expect(countdown.supported).toBe(true);

        if (countdown.supported) {
            expect(countdown.prefill.type).toBe("event_countdown");

            expect(countdown.prefill.condition).toEqual({
                days_before: 1,
                event: "earnings_call",
                notify_on_date_change: true,
                symbol: "NVDA",
                time_of_day_minutes: 540,
                timezone: "America/New_York",
            });

            expect(countdown.prefill.disclosure.timeZone).toBe("America/New_York");
        }
    });

    it("refuses unsupported filters honestly as save-only (slides, case-sensitive/literal, dates, exhibits, unscoped filing keywords, disabled alerts)", () => {
        // Alerts disabled / unavailable
        expect(mapDiscoveryFilterToAlert({
            alertsAvailable: false,
            filter: makeTranscriptPreset().filter,
            surface: "transcripts",
        })).toMatchObject({ reason: expect.stringMatching(/unavailable|disabled/i), supported: false });

        // Slides filter
        expect(mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: { ...makeTranscriptPreset().filter, source: "slides" },
            surface: "transcripts",
        })).toMatchObject({ reason: expect.stringMatching(/slides/i), supported: false });

        // Unscoped filing keyword (never expands to all filers!)
        expect(mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: { ...makeFilingPreset().filter, companyScope: { mode: "all" } },
            surface: "filings",
        })).toMatchObject({ reason: expect.stringMatching(/pinned company/i), supported: false });

        // Case-sensitive literal filing keyword (differing keyword semantics)
        expect(mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: { ...makeFilingPreset().filter, caseSensitive: true, mode: "literal" },
            surface: "filings",
        })).toMatchObject({ reason: expect.stringMatching(/case-insensitive/i), supported: false });

        // Quoted / boolean query syntax
        expect(mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: { ...makeFilingPreset().filter, q: "\"export controls\" AND China" },
            surface: "filings",
        })).toMatchObject({ reason: expect.stringMatching(/quotes|boolean/i), supported: false });

        // Date range present
        expect(mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: { ...makeFilingPreset().filter, dateRange: { days: 30, kind: "rolling" } },
            surface: "filings",
        })).toMatchObject({ reason: expect.stringMatching(/date range/i), supported: false });

        // Exhibit type filter
        expect(mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: { ...makeFilingPreset().filter, exhibitType: "EX-99.2" },
            surface: "filings",
        })).toMatchObject({ reason: expect.stringMatching(/exhibit/i), supported: false });

        // Form / 8-K item conflict (10-K + 2.02)
        expect(mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: {
                caseSensitive: false,
                companyScope: { companies: ["NVDA"], mode: "explicit" },
                dateRange: { kind: "none" },
                form: "10-K",
                item: "2.02",
                mode: "lexical",
                q: "",
                view: "grouped",
            },
            surface: "filings",
        })).toMatchObject({ reason: expect.stringMatching(/conflict/i), supported: false });
    });

    it("rejects empty explicit subjects in prefilledDiscoveryAlertForm before alert-form.ts can default to all, and round-trips valid prefills into server bodies", () => {
        const rejected = prefilledDiscoveryAlertForm({
            condition: { form_types: ["8-K"], stage: "processed" },
            explicitSubjects: true,
            type: "filing",
        });

        expect(rejected.ok).toBe(false);

        const mapped = mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: makeFilingPreset().filter,
            surface: "filings",
        });

        expect(mapped.supported).toBe(true);

        if (!mapped.supported) return;

        const hydrated = prefilledDiscoveryAlertForm(mapped.prefill);

        expect(hydrated.ok).toBe(true);

        if (!hydrated.ok) return;

        expect(activeAlertSubjects(hydrated.state).entries.map(entry => entry.input)).toEqual([
            { kind: "symbol", value: "NVDA" },
        ]);

        // Mark subject resolved and verify toCreateBody produces the exact server payload.
        const resolvedState = {
            ...hydrated.state,
            subjects: hydrated.state.subjects?.map(entry => ({
                ...entry,
                status: "found" as const,
                subject: {
                    cik: "0001045810",
                    coverage: "covered" as const,
                    exchange: "XNAS",
                    isActive: true,
                    key: "instrument:NVDA",
                    kind: "stock" as const,
                    logoUrl: null,
                    name: "NVIDIA",
                    ownRegistrant: true,
                    symbol: "NVDA",
                },
            })),
        };

        const built = toCreateBody(resolvedState);

        expect(built.errors).toEqual({});

        expect(built.body).toEqual({
            condition: {
                form_types: ["10-Q"],
                keywords: ["export controls"],
                match: "any",
                scope: "full",
                symbols: ["NVDA"],
            },
            type: "filing_keyword",
        });
    });

    it("keeps sensitive saved state out of URLs via opaque account-scoped prefill tokens", () => {
        clearDiscoveryAlertPrefills();

        const mapped = mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: makeTranscriptPreset().filter,
            surface: "transcripts",
        });

        expect(mapped.supported).toBe(true);

        if (!mapped.supported) return;

        const token = registerDiscoveryAlertPrefill("acct_a", mapped.prefill);

        expect(token).toMatch(/^dp_/);

        expect(token).not.toContain("NVDA");

        expect(token).not.toContain("Blackwell");

        // Same account succeeds.
        expect(readDiscoveryAlertPrefill(token, "acct_a")).toEqual({ ok: true, prefill: mapped.prefill });

        // Different account is refused.
        expect(readDiscoveryAlertPrefill(token, "acct_b")).toMatchObject({ ok: false });

        clearDiscoveryAlertPrefills();

        expect(readDiscoveryAlertPrefill(token, "acct_a")).toMatchObject({ ok: false });
    });
});
