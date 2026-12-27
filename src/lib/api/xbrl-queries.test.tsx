// @vitest-environment jsdom
import type * as React from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
    V2FilingFactsResponse,
    V2FilingNotesResponse,
    V2NoteDetailResponse,
    V2NoteDiffResponse,
    V2NotesResponse,
    V2NoteTopicCatalogResponse,
    V2XbrlConceptsResponse,
    V2XbrlFactsResponse,
} from "./types";

import {
    useV2FilingFactsInfinite,
    useV2FilingNotesInfinite,
    useV2Note,
    useV2NoteDiff,
    useV2NotesInfinite,
    useV2NoteTopicCatalogInfinite,
    useV2XbrlConceptsInfinite,
    useV2XbrlFactsInfinite,
} from "./queries";
import {
    getV2FilingFacts,
    getV2FilingNotes,
    getV2Note,
    getV2NoteDiff,
    getV2Notes,
    getV2NoteTopicCatalog,
    getV2XbrlConcepts,
    getV2XbrlFacts,
} from "./server-functions";

vi.mock("./server-functions", () => ({
    getV2FilingFacts: vi.fn(),
    getV2FilingNotes: vi.fn(),
    getV2Note: vi.fn(),
    getV2NoteDiff: vi.fn(),
    getV2Notes: vi.fn(),
    getV2NoteTopicCatalog: vi.fn(),
    getV2XbrlConcepts: vi.fn(),
    getV2XbrlFacts: vi.fn(),
}));

vi.mock("../stores/api-key-store", () => ({
    useApiKeyStore: (selector: (state: { apiKey: string; apiKeyUpdatedAt: number; hasHydrated: boolean }) => unknown) =>
        selector({ apiKey: "test-key", apiKeyUpdatedAt: 1, hasHydrated: true }),
}));

function makeWrapper() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return function Wrapper({ children }: { children: React.ReactNode }) {
        return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    };
}

const CONCEPTS_MSTR: V2XbrlConceptsResponse = {
    data: [{
        axes: ["mstr:DigitalAssetAxis"],
        concept: "mstr:BitcoinHoldingsCarryingValue",
        fact_count: 14,
        filing_count: 6,
        first_period_end: "2024-03-31",
        is_custom: true,
        kind: "numeric",
        label: "Bitcoin holdings carrying value",
        last_filed: "2026-11-01",
        last_period_end: "2026-09-30",
        units: ["USD"],
    }],
    has_more: true,
    meta: { coverage: { state: "complete" } },
    next_cursor: "cur-mstr-2",
};

const CONCEPTS_JPM: V2XbrlConceptsResponse = {
    data: [{
        axes: [],
        concept: "us-gaap:InterestIncomeOperating",
        fact_count: 40,
        filing_count: 12,
        first_period_end: "2020-12-31",
        is_custom: false,
        kind: "numeric",
        label: "Interest income",
        last_filed: "2026-11-02",
        last_period_end: "2026-09-30",
        units: ["USD"],
    }],
    has_more: false,
    meta: { coverage: { state: "complete" } },
    next_cursor: null,
};

const FACTS_PAGE_1: V2XbrlFactsResponse = {
    data: [{
        accession: "0001050446-26-000010",
        concept: "mstr:BitcoinHoldingsCarryingValue",
        decimals: -3,
        dimensions: [],
        duration: "instant",
        filing_date: "2026-11-01",
        form: "10-Q",
        instant: "2026-09-30",
        is_custom: true,
        is_exact: true,
        label: "Bitcoin holdings carrying value",
        language: null,
        period_end: "2026-09-30",
        period_start: null,
        text: null,
        unit: "USD",
        value: 25000000000,
        value_text: "25000000000.00",
    }],
    has_more: true,
    meta: { basis: "as_filed", coverage: { state: "complete" }, select: "latest" },
    next_cursor: "cur-facts-2",
};

const FILING_FACTS_PAGE: V2FilingFactsResponse = {
    data: [],
    has_more: true,
    meta: { coverage: { state: "complete" } },
    next_cursor: "cur-ff-2",
};

const FILING_NOTES_PAGE: V2FilingNotesResponse = {
    data: [],
    has_more: true,
    meta: { coverage: { state: "complete" } },
    next_cursor: "cur-fn-2",
};

const NOTES_PAGE: V2NotesResponse = {
    data: [{
        accession: "0001050446-26-000010",
        characters: 4200,
        concept: "us-gaap:DebtDisclosureTextBlock",
        filing_date: "2026-11-01",
        form: "10-Q",
        is_custom: false,
        language: "en-US",
        level: "note",
        note_id: "note-1",
        period_end: "2026-09-30",
        title: "Debt",
        topics: ["debt"],
    }],
    has_more: false,
    meta: { coverage: { state: "complete" } },
    next_cursor: null,
};

const NOTE_DETAIL: V2NoteDetailResponse = {
    ...NOTES_PAGE.data[0],
    source_url: "https://www.sec.gov/Archives/edgar/data/1050446/note.htm",
    text: "Convertible senior notes.",
};

const NOTE_DIFF: V2NoteDiffResponse = {
    against: null,
    changes: [],
    note: NOTES_PAGE.data[0],
    summary: { added: 0, changed: 0, removed: 0, unchanged: 0 },
};

const TOPICS_CATALOG: V2NoteTopicCatalogResponse = {
    data: [{ caveat: "Some banks report debt under borrowings.", label: "Debt", topic: "debt" }],
    has_more: false,
    meta: { coverage: { state: "complete" } },
    next_cursor: null,
};

beforeEach(() => {
    vi.clearAllMocks();
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("XBRL and filing infinite query cache isolation", () => {
    it("resets paging and isolates cache when filing facts filters (axis, member, isCustom) change", async () => {
        vi.mocked(getV2FilingFacts).mockResolvedValue(FILING_FACTS_PAGE);

        const wrapper = makeWrapper();

        const { rerender, result } = renderHook(
            ({ axis, isCustom, member }: { axis?: string; isCustom?: boolean; member?: string }) =>
                useV2FilingFactsInfinite("0001050446-26-000010", { axis, isCustom, member, tag: "Revenues" }),
            { initialProps: { axis: undefined as string | undefined, isCustom: undefined as boolean | undefined, member: undefined as string | undefined }, wrapper },
        );

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        await act(async () => {
            await result.current.fetchNextPage();
        });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));

        expect(getV2FilingFacts).toHaveBeenLastCalledWith({
            data: expect.objectContaining({ cursor: "cur-ff-2", tag: "Revenues" }),
        });

        // Changing axis/member/isCustom starts a fresh query at page 1 (cursor: undefined).
        rerender({ axis: "srt:ProductOrServiceAxis", isCustom: true, member: "us-gaap:ProductMember" });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getV2FilingFacts).toHaveBeenLastCalledWith({
            data: {
                accession: "0001050446-26-000010",
                apiKey: "test-key",
                axis: "srt:ProductOrServiceAxis",
                cursor: undefined,
                isCustom: true,
                limit: 50,
                member: "us-gaap:ProductMember",
                tag: "Revenues",
            },
        });
    });

    it("forwards axis, member and isCustom for filing notes and isolates by accession", async () => {
        vi.mocked(getV2FilingNotes).mockResolvedValue(FILING_NOTES_PAGE);

        const wrapper = makeWrapper();

        const { rerender, result } = renderHook(
            ({ accession }) => useV2FilingNotesInfinite(accession, { axis: "a1", isCustom: false, member: "m1" }),
            { initialProps: { accession: "0001050446-26-000010" }, wrapper },
        );

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getV2FilingNotes).toHaveBeenLastCalledWith({
            data: expect.objectContaining({ accession: "0001050446-26-000010", axis: "a1", isCustom: false, member: "m1" }),
        });

        rerender({ accession: "0000019617-26-000010" });

        await waitFor(() => expect(getV2FilingNotes).toHaveBeenCalledTimes(2));

        expect(getV2FilingNotes).toHaveBeenLastCalledWith({
            data: expect.objectContaining({ accession: "0000019617-26-000010", cursor: undefined }),
        });
    });

    it("isolates company XBRL concepts between MSTR and JPM and resets paging", async () => {
        vi.mocked(getV2XbrlConcepts).mockImplementation(({ data }) =>
            Promise.resolve(data.company === "JPM" ? CONCEPTS_JPM : CONCEPTS_MSTR));

        const wrapper = makeWrapper();

        const { rerender, result } = renderHook(
            ({ company }) => useV2XbrlConceptsInfinite(company, { q: "bitcoin" }),
            { initialProps: { company: "MSTR" }, wrapper },
        );

        await waitFor(() => expect(result.current.data?.pages[0].data[0].concept).toBe("mstr:BitcoinHoldingsCarryingValue"));

        await act(async () => {
            await result.current.fetchNextPage();
        });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));

        // Switch company MSTR -> JPM: cache is isolated and cursor resets to undefined.
        rerender({ company: "JPM" });

        await waitFor(() => expect(result.current.data?.pages[0].data[0].concept).toBe("us-gaap:InterestIncomeOperating"));

        expect(result.current.data?.pages).toHaveLength(1);

        expect(getV2XbrlConcepts).toHaveBeenLastCalledWith({
            data: expect.objectContaining({ company: "JPM", cursor: undefined, q: "bitcoin" }),
        });
    });

    it("isolates company XBRL facts by asOf/select/concept and respects tier enabled=false", async () => {
        vi.mocked(getV2XbrlFacts).mockResolvedValue(FACTS_PAGE_1);

        const wrapper = makeWrapper();

        const { rerender, result } = renderHook(
            ({ asOf, enabled }: { asOf?: string; enabled: boolean }) =>
                useV2XbrlFactsInfinite("MSTR", { asOf, concept: "mstr:BitcoinHoldingsCarryingValue", select: "all" }, { enabled }),
            { initialProps: { asOf: undefined as string | undefined, enabled: false }, wrapper },
        );

        expect(getV2XbrlFacts).not.toHaveBeenCalled();

        rerender({ asOf: "2026-06-30", enabled: true });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        expect(getV2XbrlFacts).toHaveBeenLastCalledWith({
            data: expect.objectContaining({
                asOf: "2026-06-30",
                company: "MSTR",
                concept: "mstr:BitcoinHoldingsCarryingValue",
                select: "all",
            }),
        });
    });

    it("loads notes, note detail, note diff (with against), and note topic catalog", async () => {
        vi.mocked(getV2Notes).mockResolvedValue(NOTES_PAGE);

        vi.mocked(getV2Note).mockResolvedValue(NOTE_DETAIL);

        vi.mocked(getV2NoteDiff).mockResolvedValue(NOTE_DIFF);

        vi.mocked(getV2NoteTopicCatalog).mockResolvedValue(TOPICS_CATALOG);

        const wrapper = makeWrapper();

        const notesHook = renderHook(() => useV2NotesInfinite("MSTR", { level: "note", topic: "debt" }), { wrapper });

        const detailHook = renderHook(() => useV2Note("note-1"), { wrapper });

        const diffHook = renderHook(() => useV2NoteDiff("note-1", "note-0"), { wrapper });

        const catalogHook = renderHook(() => useV2NoteTopicCatalogInfinite(), { wrapper });

        await waitFor(() => expect(notesHook.result.current.data?.pages[0].data).toHaveLength(1));

        await waitFor(() => expect(detailHook.result.current.data?.note_id).toBe("note-1"));

        await waitFor(() => expect(diffHook.result.current.data?.against).toBeNull());

        await waitFor(() => expect(catalogHook.result.current.data?.pages[0].data[0].topic).toBe("debt"));

        expect(getV2NoteDiff).toHaveBeenCalledWith({
            data: { against: "note-0", apiKey: "test-key", noteId: "note-1" },
        });
    });
});
