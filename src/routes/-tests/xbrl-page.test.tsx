// @vitest-environment jsdom
import type * as React from "react";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ListState } from "@/lib/api/list-state";
import type {
    V2NoteDetailResponse,
    V2NoteDiffResponse,
    V2NotesResponse,
    V2XbrlConceptsResponse,
    V2XbrlFactsResponse,
} from "@/lib/api/types";

import {
    XbrlConceptsView,
    XbrlFactsView,
    xbrlFactValueText,
    XbrlNoteDetailView,
    XbrlNoteDiffView,
    XbrlNotesView,
} from "@/routes/$ticker/xbrl/-components/xbrl-views";

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => () => ({}),
    Link: ({ children, params = {}, to }: { children: React.ReactNode; params?: Record<string, string>; to: string }) => (
        <a href={Object.entries(params).reduce((path, [key, value]) => path.replace(`$${key}`, value), to)}>{children}</a>
    ),
}));

vi.mock("@/lib/api/queries", () => ({}));

afterEach(cleanup);

function list<TPage>(pages: Array<TPage>, extra: Partial<ListState<TPage>> = {}): ListState<TPage> {
    return {
        error: null,
        hasNextPage: false,
        isFetchingNextPage: false,
        isLoading: false,
        onLoadMore: () => undefined,
        pages,
        ...extra,
    };
}

describe("Company XBRL views", () => {
    it("Concepts: shows custom badge, label, axes and partial pack warning; clicking selects concept", () => {
        const onSelectConcept = vi.fn();

        const page: V2XbrlConceptsResponse = {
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
            has_more: false,
            meta: {
                coverage: { state: "partial", through: "2026-09-30" },
                missing_accessions: ["0001050446-26-000099"],
            },
            next_cursor: null,
        };

        render(<XbrlConceptsView company="MSTR" onSelectConcept={onSelectConcept} state={list([page])} />);

        expect(screen.getByText("Custom")).toBeInTheDocument();

        expect(screen.getByText("Bitcoin holdings carrying value")).toBeInTheDocument();

        expect(screen.getByText(/0001050446-26-000099/)).toBeInTheDocument();

        expect(screen.getByText(/Partly available/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "mstr:BitcoinHoldingsCarryingValue" }));

        expect(onSelectConcept).toHaveBeenCalledWith(page.data[0]);
    });

    it("Fact history: preserves exact value_text verbatim, shows unknown_concepts and pending state", () => {
        const exactValue = "12345678901234567890.12345600";

        expect(xbrlFactValueText({ text: null, value: 12345678901234567000, value_text: exactValue })).toBe(exactValue);

        expect(xbrlFactValueText({ text: null, value: null, value_text: null })).toBe("nil");

        const page: V2XbrlFactsResponse = {
            data: [{
                accession: "0001050446-26-000010",
                concept: "mstr:BitcoinHoldingsUnits",
                decimals: 8,
                dimensions: [{ axis: "mstr:WalletAxis", member: "mstr:ColdStorageMember" }],
                duration: "instant",
                filing_date: "2026-11-01",
                form: "10-Q",
                instant: "2026-09-30",
                is_custom: true,
                is_exact: true,
                label: "Bitcoin units held",
                language: null,
                period_end: "2026-09-30",
                period_start: null,
                text: null,
                unit: "BTC",
                value: 12345678901234567000,
                value_text: exactValue,
            }],
            has_more: false,
            meta: {
                basis: "as_filed",
                coverage: { state: "complete" },
                select: "latest",
                unknown_concepts: ["us-gaap:DoesNotExist"],
            },
            next_cursor: null,
        };

        const { rerender } = render(<XbrlFactsView company="MSTR" state={list([page])} />);

        expect(screen.getByText(exactValue)).toBeInTheDocument();

        expect(screen.getByText("Exact")).toBeInTheDocument();

        expect(screen.getByText("us-gaap:DoesNotExist")).toBeInTheDocument();

        expect(screen.getByText(/Basis: as filed/)).toBeInTheDocument();

        // Pending state is never rendered as "No raw XBRL facts match these filters."
        const pendingPage: V2XbrlFactsResponse = {
            data: [],
            has_more: false,
            meta: { coverage: { state: "pending" } },
            next_cursor: null,
        };

        rerender(<XbrlFactsView company="JPM" state={list([pendingPage])} />);

        expect(screen.queryByText("No raw XBRL facts match these filters.")).toBeNull();

        expect(screen.getByText(/Being prepared/)).toBeInTheDocument();
    });

    it("Notes: renders topic caveats distinctly and invokes open/compare callbacks", () => {
        const onOpenNote = vi.fn();

        const onCompareNote = vi.fn();

        const page: V2NotesResponse = {
            data: [{
                accession: "0000019617-26-000010",
                characters: 15000,
                concept: "us-gaap:DebtDisclosureTextBlock",
                filing_date: "2026-11-02",
                form: "10-Q",
                is_custom: false,
                language: "en-US",
                level: "note",
                note_id: "jpm-debt-2026q3",
                period_end: "2026-09-30",
                title: "Long-term debt",
                topics: ["debt"],
            }],
            has_more: false,
            meta: { coverage: { state: "complete" } },
            next_cursor: null,
        };

        render(
            <XbrlNotesView
                company="JPM"
                onCompareNote={onCompareNote}
                onOpenNote={onOpenNote}
                selectedNoteId={null}
                selectedTopic={{ caveat: "Banks may split deposits and long-term borrowings across separate notes.", label: "Debt", topic: "debt" }}
                state={list([page])}
            />,
        );

        expect(screen.getByText("Topic caveat")).toBeInTheDocument();

        expect(screen.getByText(/Banks may split deposits/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Read" }));

        expect(onOpenNote).toHaveBeenCalledWith(page.data[0]);

        fireEvent.click(screen.getByRole("button", { name: "Compare" }));

        expect(onCompareNote).toHaveBeenCalledWith(page.data[0]);
    });

    it("Note detail: renders Markdown tables safely, strips unsafe HTML/images/links, and collapses very long notes", () => {
        const detail: V2NoteDetailResponse = {
            accession: "0000019617-26-000010",
            characters: 15000,
            concept: "us-gaap:DebtDisclosureTextBlock",
            filing_date: "2026-11-02",
            form: "10-Q",
            is_custom: false,
            language: "en-US",
            level: "note",
            note_id: "jpm-debt-2026q3",
            period_end: "2026-09-30",
            source_url: "https://www.sec.gov/Archives/edgar/data/19617/debt.htm",
            text: [
                "<script>alert(1)</script>![Tracker](https://evil.example/t.gif)[Evil](javascript:alert(1))",
                "",
                "| Tranche | Carrying Value |",
                "| --- | ---: |",
                "| Senior Notes | $42,100 |",
                "",
                "A".repeat(12500),
            ].join("\n"),
            title: "Long-term debt",
            topics: ["debt"],
        };

        const { container } = render(
            <XbrlNoteDetailView data={detail} error={null} isLoading={false} onClose={() => undefined} onCompare={() => undefined} />,
        );

        expect(container.querySelector("script")).toBeNull();

        expect(container.querySelector("img")).toBeNull();

        expect(screen.queryByRole("link", { name: "Evil" })).toBeNull();

        expect(screen.getByRole("table")).toBeInTheDocument();

        expect(screen.getByRole("cell", { name: "$42,100" })).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "Show all" })).toBeInTheDocument();
    });

    it("Note diff: distinguishes missing counterpart (against: null) and renders changes with safe Markdown", () => {
        const note = {
            accession: "0001050446-26-000010",
            characters: 5000,
            concept: "mstr:DigitalAssetsNoteTextBlock",
            filing_date: "2026-11-01",
            form: "10-Q",
            is_custom: true,
            language: "en-US",
            level: "note" as const,
            note_id: "mstr-btc-2026q3",
            period_end: "2026-09-30",
            title: "Digital Assets",
            topics: ["other"],
        };

        const missingCounterpart: V2NoteDiffResponse = {
            against: null,
            changes: [],
            note,
            summary: { added: 0, changed: 0, removed: 0, unchanged: 0 },
        };

        const { container, rerender } = render(
            <XbrlNoteDiffView
                against={undefined}
                counterpartOptions={[]}
                data={missingCounterpart}
                error={null}
                isLoading={false}
                onAgainstChange={() => undefined}
                onClose={() => undefined}
            />,
        );

        expect(screen.getByText("No prior-period counterpart found")).toBeInTheDocument();

        const withChanges: V2NoteDiffResponse = {
            against: { ...note, filing_date: "2025-11-01", note_id: "mstr-btc-2025q3", period_end: "2025-09-30" },
            changes: [{
                after: "| Asset | BTC |\n| --- | ---: |\n| Total | 450,000 |\n\n<script>bad()</script>",
                before: "| Asset | BTC |\n| --- | ---: |\n| Total | 252,220 |",
                numbers_only: true,
                op: "changed",
            }],
            note,
            summary: { added: 1, changed: 2, removed: 0, unchanged: 10 },
        };

        rerender(
            <XbrlNoteDiffView
                against={undefined}
                counterpartOptions={[]}
                data={withChanges}
                error={null}
                isLoading={false}
                onAgainstChange={() => undefined}
                onClose={() => undefined}
            />,
        );

        expect(screen.getByText("Numbers only")).toBeInTheDocument();

        expect(screen.getByRole("cell", { name: "450,000" })).toBeInTheDocument();

        expect(screen.getByRole("cell", { name: "252,220" })).toBeInTheDocument();

        expect(container.querySelector("script")).toBeNull();
    });
});
