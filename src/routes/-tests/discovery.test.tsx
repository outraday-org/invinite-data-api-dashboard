// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as AlertFormPickersModule from "@/components/alerts/alert-form-pickers";
import type * as AlertUserPickerModule from "@/components/alerts/alert-user-picker";
import type { SecFilingSearchController, SecSearchSubmittedState } from "@/components/sec/sec-filing-search";
import type * as MutationsModule from "@/lib/api/mutations";
import type { V2Event, V2GuidanceItem } from "@/lib/api/types";
import type { LiveFilingsSignal } from "@/lib/live/live-filings";
import type { DiscoveryAlertPrefill } from "@/lib/search/discovery-presets";
import type { TranscriptDiscoveryController, TranscriptDiscoverySubmittedState } from "@/routes/transcript-search";

import { CreateAlertForm } from "@/components/alerts/alert-editor";
import { DiscoveryEvidencePreview } from "@/components/search/discovery-preview";
import { SecFilingSearch } from "@/components/sec/sec-filing-search";
import { prefilledDiscoveryAlertForm } from "@/lib/alerts/alert-form";
import * as discoveryModule from "@/lib/api/discovery";
import {
    FILING_GROUPS_FIXTURE,
    H20_EVIDENCE_FIXTURE,
    NVDA_EVENT_ID,
    NVDA_EVIDENCE_FIXTURE,
    NVDA_H20_10Q_ACCESSION,
    NVDA_H20_10Q_VERSION_ID,
    NVDA_RESULTS_ACCESSION,
    NVDA_RESULTS_VERSION_ID,
    NVDA_TRANSCRIPT_GROUPS_FIXTURE,
    SUPERSEDED_FILING_ACCESSION,
    SUPERSEDED_VERSION_ID,
    TEXT_ONLY_EVENT_ID,
    TIMESTAMP_ZERO_VS_MISSING_GROUPS_FIXTURE,
    ZERO_TIMESTAMP_EVENT_ID,
} from "@/lib/api/discovery-fixtures";
import { ApiRequestError } from "@/lib/api/errors";
import {
    useKeyState,
    useV2DiscoveryEvidence,
    useV2EventComparison,
    useV2EventsInfinite,
    useV2EventStats,
    useV2FilingGroupsInfinite,
    useV2FilingSearchInfinite,
    useV2GuidanceInfinite,
    useV2TranscriptGroupsInfinite,
    useV2TranscriptSearch,
} from "@/lib/api/queries";
import {
    clearDiscoveryAlertPrefills,
    mapDiscoveryFilterToAlert,
    registerDiscoveryAlertPrefill,
} from "@/lib/search/discovery-presets";
import { LIVE_FILING, LIVE_FILING_S1 } from "@/lib/sec/filing-detail-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { CalendarFilters } from "@/routes/$ticker/earnings-calls/-components/calendar-filters";
import { GuidanceTable } from "@/routes/$ticker/earnings-calls/-components/tabs/guidance-table";
import { MetricsDiffTab } from "@/routes/$ticker/earnings-calls/-components/tabs/metrics-diff-tab";
import { NewAlertContent } from "@/routes/alerts/new";
import { TranscriptSearchWorkspace } from "@/routes/transcript-search";

const routerNavigate = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => () => ({ useSearch: () => ({}) }),
    Link: ({ children, params = {}, search, to }: { children: React.ReactNode; params?: Record<string, string>; search?: Record<string, unknown>; to: string }) => {
        const href = Object.entries(params).reduce((path, [key, value]) => path.replace(`$${key}`, value), to);

        return <a data-search={JSON.stringify(search ?? {})} href={href}>{children}</a>;
    },
    useNavigate: () => routerNavigate,
}));

const alertMutations = vi.hoisted(() => ({
    calls: [] as Array<{ input: Record<string, unknown>; operation: string }>,
    next: [] as Array<() => Promise<unknown>>,
}));

vi.mock("@/lib/api/mutations", async importOriginal => ({
    ...(await importOriginal<typeof MutationsModule>()),
    useApiMutation: (operation: string) => ({
        isPending: false,
        mutateAsync: (input: Record<string, unknown>) => {
            alertMutations.calls.push({ input, operation });

            return (
                alertMutations.next.shift()
                ?? (() => Promise.resolve({ id: "alt_saved_1", type: "filing_keyword" }))
            )();
        },
    }),
}));

vi.mock("@/lib/alerts/subject-lookup", () => ({
    createAlertSubjectLookup: () => ({
        resolve: (input: { kind: "cik" | "symbol"; value: string }) => Promise.resolve({
            input,
            status: "found",
            subjects: [{
                cik: input.value === "NVDA" ? "0001045810" : "0000320193",
                coverage: "covered",
                exchange: "XNAS",
                isActive: true,
                key: `instrument:${input.value}`,
                kind: "stock",
                logoUrl: null,
                name: input.value === "NVDA" ? "NVIDIA" : "Apple",
                ownRegistrant: true,
                symbol: input.value,
            }],
        }),
        search: vi.fn(() => Promise.resolve([])),
    }),
}));

vi.mock("@/components/alerts/alert-form-pickers", async (importOriginal) => {
    const actual = await importOriginal<typeof AlertFormPickersModule>();

    return {
        ...actual,
        useAlertFormPickers: () => ({
            dialog: null,
            scriptOptions: undefined,
            webhookOptions: { data: [], error: null, isLoading: false, onCreate: vi.fn() },
        }),
    };
});

vi.mock("@/components/alerts/alert-user-picker", async (importOriginal) => {
    const actual = await importOriginal<typeof AlertUserPickerModule>();

    return {
        ...actual,
        useAlertUserOptions: () => [],
    };
});

vi.mock("@/components/macro/macro-availability", () => ({
    MacroAvailability: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useMacroAccess: () => ({ allowed: true, ready: true }),
}));

vi.mock("@/lib/api/queries", () => ({
    ALERT_QUERY_KEYS: { alert: ["alert"], list: ["alerts"] },
    ALERT_USER_QUERY_KEYS: { users: ["alert-users"] },
    useAlert: () => ({ data: null, error: null, isLoading: false }),
    useAlertsQuota: () => ({ data: null, error: null, isLoading: false }),
    useAlertTemplates: () => ({ data: null, error: null, isLoading: false }),
    useIndicatorCatalogInfinite: () => ({ data: null, error: null, fetchNextPage: vi.fn(), hasNextPage: false, isFetching: false, isFetchingNextPage: false }),
    useKeyState: vi.fn(),
    useV2DiscoveryEvidence: vi.fn(),
    useV2EventComparison: vi.fn(),
    useV2EventsInfinite: vi.fn(),
    useV2EventStats: vi.fn(),
    useV2FilingGroupsInfinite: vi.fn(),
    useV2FilingSearchInfinite: vi.fn(),
    useV2GuidanceInfinite: vi.fn(),
    useV2Participants: () => ({ data: null }),
    useV2TranscriptGroupsInfinite: vi.fn(),
    useV2TranscriptSearch: vi.fn(),
}));

vi.mock("@/components/sec/sec-source-panel", () => ({
    SecSourceDialog: ({ target }: { target: null | { blockId?: string; versionId?: string } }) =>
        target ? <div data-testid="sec-source-dialog">{`${target.versionId}:${target.blockId}`}</div> : null,
}));

vi.mock("@/components/api/export-menu", () => ({ ExportMenu: () => null }));

const idleInfinite = {
    data: null,
    error: null,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetching: false,
    isFetchingNextPage: false,
    refetch: vi.fn(),
};

const idleQuery = { data: null, error: null, isFetching: false, isLoading: false, refetch: vi.fn() };

function wrapWithQueryClient(ui: React.ReactElement, client = new QueryClient()) {
    return {
        client,
        ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>),
    };
}

beforeEach(() => {
    vi.clearAllMocks();

    vi.restoreAllMocks();

    window.localStorage.clear();

    clearDiscoveryAlertPrefills();

    alertMutations.calls.length = 0;

    alertMutations.next.length = 0;

    routerNavigate.mockReset();

    vi.mocked(useKeyState).mockReturnValue({
        me: {
            account: { id: "acct_a", name: "Account A" },
            allowed_families: ["Alerts", "Filings", "Earnings"],
            plan: "pro",
        },
        state: "ready",
    } as unknown as ReturnType<typeof useKeyState>);

    vi.mocked(useV2TranscriptGroupsInfinite).mockReturnValue(idleInfinite as unknown as ReturnType<typeof useV2TranscriptGroupsInfinite>);

    vi.mocked(useV2TranscriptSearch).mockReturnValue(idleQuery as unknown as ReturnType<typeof useV2TranscriptSearch>);

    vi.mocked(useV2FilingGroupsInfinite).mockReturnValue(idleInfinite as unknown as ReturnType<typeof useV2FilingGroupsInfinite>);

    vi.mocked(useV2FilingSearchInfinite).mockReturnValue(idleInfinite as unknown as ReturnType<typeof useV2FilingSearchInfinite>);

    vi.mocked(useV2DiscoveryEvidence).mockReturnValue(idleQuery as unknown as ReturnType<typeof useV2DiscoveryEvidence>);

    vi.mocked(useV2GuidanceInfinite).mockReturnValue({
        ...idleInfinite,
        invalidCursor: false,
        isLoading: false,
    } as unknown as ReturnType<typeof useV2GuidanceInfinite>);

    vi.mocked(useV2EventStats).mockReturnValue(idleQuery as unknown as ReturnType<typeof useV2EventStats>);

    vi.mocked(useV2EventComparison).mockReturnValue(idleQuery as unknown as ReturnType<typeof useV2EventComparison>);

    vi.mocked(useV2EventsInfinite).mockReturnValue({ ...idleInfinite, isLoading: false } as unknown as ReturnType<typeof useV2EventsInfinite>);

    useApiKeyStore.setState({ apiKey: "inv_test_key_a", apiKeyUpdatedAt: 1000, hasHydrated: true });
});

afterEach(() => {
    cleanup();
});

describe("TranscriptSearchWorkspace (grouped transcript discovery)", () => {
    it("dispatches 0 paid reads on mount, URL query, draft edits, restoreFilters, and markStale; grouped submit never also calls legacy search", () => {
        const onNavigateSearch = vi.fn();

        const submittedUpdates: Array<null | TranscriptDiscoverySubmittedState> = [];

        const controllerRef = React.createRef<null | TranscriptDiscoveryController>();

        vi.mocked(useV2TranscriptGroupsInfinite).mockImplementation(input => ({
            ...idleInfinite,
            data: input.enabled ? { pageParams: [null], pages: [NVDA_TRANSCRIPT_GROUPS_FIXTURE] } : null,
        }) as unknown as ReturnType<typeof useV2TranscriptGroupsInfinite>);

        wrapWithQueryClient(
            <TranscriptSearchWorkspace
                controllerRef={controllerRef}
                onNavigateSearch={onNavigateSearch}
                onSubmittedChange={state => submittedUpdates.push(state)}
                search={{ q: "Blackwell Ultra" }}
            />,
        );

        // Mounted with URL `?q=` and cold cache: 0 enabled paid searches, offers explicit Run search button.
        expect(vi.mocked(useV2TranscriptGroupsInfinite).mock.calls.every(([arg]) => !arg.enabled)).toBe(true);

        expect(vi.mocked(useV2TranscriptSearch).mock.calls.every(([arg]) => arg.q === "")).toBe(true);

        expect(screen.getByRole("button", { name: "Run search" })).toBeInTheDocument();

        // Draft toggles & Task 13-14 restoreFilters / markStale NEVER dispatch a paid search.
        fireEvent.click(screen.getByRole("button", { name: "Exact" }));

        fireEvent.click(screen.getByRole("button", { name: "Slides" }));

        act(() => {
            controllerRef.current?.restoreFilters({ company: "NVDA", mode: "lexical", q: "Blackwell Ultra", source: "spoken" });

            controllerRef.current?.markStale("New transcript published");
        });

        expect(vi.mocked(useV2TranscriptGroupsInfinite).mock.calls.every(([arg]) => !arg.enabled)).toBe(true);

        expect(screen.getByText("New transcript published")).toBeInTheDocument();

        // Explicit submit dispatches grouped search ONLY (legacy flat search stays disabled).
        fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));

        expect(vi.mocked(useV2TranscriptGroupsInfinite)).toHaveBeenLastCalledWith(expect.objectContaining({
            company: "NVDA",
            enabled: true,
            mode: "lexical",
            q: "Blackwell Ultra",
            source: ["spoken"],
        }));

        expect(vi.mocked(useV2TranscriptSearch).mock.calls.every(([arg]) => arg.q === "")).toBe(true);

        // NVDA exact landing target: 15:05 (t=905), Unicode emoji highlight, distinct results & periodic filings.
        expect(screen.getByText("Blackwell Ultra", { selector: "mark" })).toBeInTheDocument();

        const playLink = screen.getByRole("link", { name: /Play from 15:05/ });

        expect(playLink).toHaveAttribute("href", `/NVDA/earnings-calls/${NVDA_EVENT_ID}`);

        expect(JSON.parse(playLink.getAttribute("data-search") ?? "{}")).toMatchObject({ play: true, t: 905, tab: "transcript" });

        expect(screen.getByRole("link", { name: /Results 8-K/ })).toHaveAttribute("href", `/filings/${NVDA_RESULTS_ACCESSION}`);

        expect(screen.getByRole("link", { name: /Report 10-Q/ })).toHaveAttribute("href", "/filings/0001045810-25-000230");

        expect(submittedUpdates.at(-1)).toMatchObject({ company: "NVDA", q: "Blackwell Ultra", view: "grouped" });

        fireEvent.click(screen.getByRole("button", { name: "Slides" }));

        fireEvent.click(screen.getByRole("button", { name: /Load 2 more passages/ }));

        expect(submittedUpdates.at(-1)).toMatchObject({ event: NVDA_EVENT_ID, source: "spoken", view: "grouped" });
    });

    it("distinguishes timestamp 0 (t=0, 0:00) from missing timestamp (text-only Open transcript, no fabricated t=)", () => {
        vi.mocked(useV2TranscriptGroupsInfinite).mockImplementation(input => ({
            ...idleInfinite,
            data: input.enabled ? { pageParams: [null], pages: [TIMESTAMP_ZERO_VS_MISSING_GROUPS_FIXTURE] } : null,
        }) as unknown as ReturnType<typeof useV2TranscriptGroupsInfinite>);

        wrapWithQueryClient(<TranscriptSearchWorkspace onNavigateSearch={vi.fn()} search={{}} />);

        fireEvent.change(screen.getByLabelText("Search every call"), { target: { value: "remarks" } });

        fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));

        const zeroLink = screen.getByRole("link", { name: /Open transcript at 0:00/ });

        expect(zeroLink).toHaveAttribute("href", `/AAPL/earnings-calls/${ZERO_TIMESTAMP_EVENT_ID}`);

        expect(JSON.parse(zeroLink.getAttribute("data-search") ?? "{}")).toEqual({ t: 0, tab: "transcript" });

        const textOnlyLink = screen.getByRole("link", { name: /^Open transcript$/ });

        expect(textOnlyLink).toHaveAttribute("href", `/MSFT/earnings-calls/${TEXT_ONLY_EVENT_ID}`);

        expect(JSON.parse(textOnlyLink.getAttribute("data-search") ?? "{}")).toEqual({ tab: "transcript" });
    });

    it("resets submitted state on account/key change and validates invalid direct event IDs before submit", () => {
        const client = new QueryClient();

        const invalidateSpy = vi.spyOn(discoveryModule, "invalidateDiscoveryQueries");

        vi.mocked(useV2TranscriptGroupsInfinite).mockImplementation(input => ({
            ...idleInfinite,
            data: input.enabled ? { pageParams: [null], pages: [NVDA_TRANSCRIPT_GROUPS_FIXTURE] } : null,
        }) as unknown as ReturnType<typeof useV2TranscriptGroupsInfinite>);

        wrapWithQueryClient(<TranscriptSearchWorkspace onNavigateSearch={vi.fn()} search={{}} />, client);

        // Invalid direct event ID blocks submit.
        fireEvent.change(screen.getByLabelText("Search every call"), { target: { value: "Blackwell" } });

        fireEvent.change(screen.getByLabelText("Direct event ID"), { target: { value: "not-a-uuid" } });

        expect(screen.getByText("Event ID must be a valid UUID")).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "Save filter" })).toBeDisabled();

        expect(screen.getByRole("button", { name: /^Search$/ })).toBeDisabled();

        // Clear invalid ID and submit.
        fireEvent.change(screen.getByLabelText("Direct event ID"), { target: { value: "" } });

        fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));

        expect(screen.getByText("Blackwell Ultra", { selector: "mark" })).toBeInTheDocument();

        // Switching account/key clears submitted results & invalidates discovery queries without auto-refetching.
        act(() => {
            useApiKeyStore.setState({ apiKey: "inv_test_key_b", apiKeyUpdatedAt: 2000 });
        });

        expect(invalidateSpy).toHaveBeenCalledWith(client);

        expect(screen.queryByText("Blackwell Ultra", { selector: "mark" })).toBeNull();
    });

    it("hides grouped and evidence controls when discovery operations are unavailable in the server contract", () => {
        vi.spyOn(discoveryModule, "isDiscoveryOperationAvailable").mockReturnValue(false);

        wrapWithQueryClient(<TranscriptSearchWorkspace onNavigateSearch={vi.fn()} search={{}} />);

        expect(screen.queryByRole("button", { name: "Grouped by call" })).toBeNull();

        expect(screen.queryByLabelText("Direct event ID")).toBeNull();
    });
});

describe("SecFilingSearch (grouped accession discovery)", () => {
    it("submits grouped filing search without calling legacy flat search, preserves EX-99.2 and superseded historical version/block deep links, and supports Task 13-14 callbacks", () => {
        const onOpen = vi.fn();

        const controllerRef = React.createRef<null | SecFilingSearchController>();

        const submittedStates: Array<null | SecSearchSubmittedState> = [];

        vi.mocked(useV2FilingGroupsInfinite).mockImplementation(input => ({
            ...idleInfinite,
            data: input.enabled ? { pageParams: [null], pages: [FILING_GROUPS_FIXTURE] } : null,
        }) as unknown as ReturnType<typeof useV2FilingGroupsInfinite>);

        wrapWithQueryClient(
            <SecFilingSearch
                controllerRef={controllerRef}
                marketWide
                onOpen={onOpen}
                onSubmittedChange={state => submittedStates.push(state)}
                symbol=""
            />,
        );

        // Restore & markStale never dispatch a paid request.
        act(() => {
            controllerRef.current?.restoreFilters({ filters: { form: "8-K" }, query: "Blackwell Ultra", view: "grouped" });

            controllerRef.current?.markStale("New 8-K arrived");
        });

        expect(vi.mocked(useV2FilingGroupsInfinite).mock.calls.every(([arg]) => !arg.enabled)).toBe(true);

        expect(screen.getByText("New 8-K arrived")).toBeInTheDocument();

        // Explicit submit runs grouped search ONLY.
        fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));

        expect(vi.mocked(useV2FilingGroupsInfinite)).toHaveBeenLastCalledWith(expect.objectContaining({
            enabled: true,
            form: "8-K",
            q: "Blackwell Ultra",
        }));

        expect(vi.mocked(useV2FilingSearchInfinite).mock.calls.every(([arg]) => arg.q === "")).toBe(true);

        // NVDA EX-99.2 exhibit pin & deep link.
        const exhibitLink = screen.getByRole("link", { name: /Open ex99-2\.htm \(b00012\)/ });

        expect(exhibitLink).toHaveAttribute("href", `/filings/${NVDA_RESULTS_ACCESSION}`);

        expect(JSON.parse(exhibitLink.getAttribute("data-search") ?? "{}")).toEqual({
            block: "b00012",
            version: NVDA_RESULTS_VERSION_ID,
        });

        // Superseded historical version pin preserves historical version + block deep link.
        expect(screen.getByText("Historical version (superseded)")).toBeInTheDocument();

        const historicalLink = screen.getByRole("link", { name: /Open aapl-20250927\.htm \(b00136\)/ });

        expect(historicalLink).toHaveAttribute("href", `/filings/${SUPERSEDED_FILING_ACCESSION}`);

        expect(JSON.parse(historicalLink.getAttribute("data-search") ?? "{}")).toEqual({
            block: "b00136",
            version: SUPERSEDED_VERSION_ID,
        });

        // Clicking "Open cited passage" opens SecSourceDialog citation target.
        fireEvent.click(screen.getAllByRole("button", { name: /Open cited passage/ })[0]);

        expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({
            blockId: "b00012",
            kind: "citation",
            versionId: NVDA_RESULTS_VERSION_ID,
        }));

        expect(submittedStates.at(-1)).toMatchObject({ query: "Blackwell Ultra", view: "grouped" });

        fireEvent.click(screen.getByRole("button", { name: "Flat passages" }));

        fireEvent.click(screen.getByRole("button", { name: /Load 2.* more passages/ }));

        expect(submittedStates.at(-1)).toMatchObject({ filters: { accession: NVDA_RESULTS_ACCESSION, form: "8-K" }, view: "grouped" });
    });
});

describe("DiscoveryEvidencePreview (NVDA, H20, cost preview, zero auto-dispatch, error handling)", () => {
    it("renders nested comparison sides with exact decimals and prior-specific pins", () => {
        const data = structuredClone(NVDA_EVIDENCE_FIXTURE.data);

        const current = { accession: NVDA_RESULTS_ACCESSION, filename: "now.htm", version_id: NVDA_RESULTS_VERSION_ID };

        const prior = { accession: NVDA_H20_10Q_ACCESSION, filename: "then.htm", version_id: NVDA_H20_10Q_VERSION_ID };

        const changes = [{ current_block: null, kind: "removed", prior_block: { block_id: "b00444", text: "Old disclosure" }, prior_spans: [] }];

        data.filing_diff = { comparison: { changes, current, prior }, reason: null, status: "complete" };

        const side = { currency: "USD", metric_normalized: "revenue", period_label: "FY2026", values: { midpoint: "9007199254740993.01" } };

        data.guidance = { comparisons: [{ current: side, prior: { ...side, values: { midpoint: "0" } }, status: "comparable" }], reason: null, status: "available" };

        vi.mocked(useV2DiscoveryEvidence).mockReturnValue({ ...idleQuery, data: { ...NVDA_EVIDENCE_FIXTURE, data } } as unknown as ReturnType<typeof useV2DiscoveryEvidence>);

        wrapWithQueryClient(<DiscoveryEvidencePreview onClose={vi.fn()} selection={{ eventId: NVDA_EVENT_ID, title: "Comparison" }} />);

        expect(screen.getByText("Old disclosure")).toBeInTheDocument();

        const link = screen.getByRole("link", { name: "Open in filing" });

        expect(link).toHaveAttribute("href", `/filings/${prior.accession}`);

        expect(JSON.parse(link.getAttribute("data-search") ?? "{}")).toEqual({ block: "b00444", version: prior.version_id });

        expect(screen.getByText(/0 USD → 9007199254740993.01 USD/)).toBeInTheDocument();
    });

    it("shows pre-dispatch credit preview and loads NVDA evidence only on explicit click (15:05, EX-99.2 b00012, question_only Q&A, guidance, filing diff)", () => {
        const onOpenCitation = vi.fn();

        vi.mocked(useV2DiscoveryEvidence).mockImplementation(input => ({
            ...idleQuery,
            data: input.enabled ? NVDA_EVIDENCE_FIXTURE : null,
        }) as unknown as ReturnType<typeof useV2DiscoveryEvidence>);

        wrapWithQueryClient(
            <DiscoveryEvidencePreview
                onClose={vi.fn()}
                onOpenCitation={onOpenCitation}
                selection={{
                    chunkIndex: 27,
                    eventId: NVDA_EVENT_ID,
                    q: "Blackwell Ultra",
                    relatedLinkKind: "results_filing",
                    symbol: "NVDA",
                    title: "NVDA · Nov 19, 2025 · Q3 FY2026",
                    transcriptVersion: 2,
                }}
            />,
        );

        // Zero paid reads on mount; cost preview shown first.
        expect(vi.mocked(useV2DiscoveryEvidence).mock.calls.every(([arg]) => !arg.enabled)).toBe(true);

        expect(screen.getByTestId("evidence-cost-preview")).toHaveTextContent(/Up to \d+ credits/);

        // Explicit click loads evidence.
        fireEvent.click(screen.getByRole("button", { name: "Load evidence" }));

        expect(vi.mocked(useV2DiscoveryEvidence)).toHaveBeenLastCalledWith(expect.objectContaining({
            enabled: true,
            eventId: NVDA_EVENT_ID,
            include: ["related_filing"],
            maxCredits: discoveryModule.discoveryEvidenceCostPreview({ eventId: NVDA_EVENT_ID, include: ["related_filing"], q: "Blackwell Ultra" }).maxCredits,
            q: "Blackwell Ultra",
            relatedLinkKind: "results_filing",
        }));

        expect(screen.getByText(/neither proves confirmation or contradiction/)).toBeInTheDocument();

        expect(screen.getByText("Same topic (not proof of agreement)")).toBeInTheDocument();

        expect(screen.getAllByText("Matched in analyst question only").length).toBeGreaterThan(0);

        expect(screen.getByText("$32.5B ± 2% → $37.5B ± 2%")).toBeInTheDocument();

        const exhibitLink = screen.getByRole("link", { name: /Open ex99-2\.htm \(b00012\)/ });

        expect(exhibitLink).toHaveAttribute("href", `/filings/${NVDA_RESULTS_ACCESSION}`);

        expect(JSON.parse(exhibitLink.getAttribute("data-search") ?? "{}")).toEqual({
            block: "b00012",
            version: NVDA_RESULTS_VERSION_ID,
        });
    });

    it("renders H20 10-Q 0001045810-25-000116 block b00301 cleanly even when the call index is empty/unavailable", () => {
        vi.mocked(useV2DiscoveryEvidence).mockImplementation(input => ({
            ...idleQuery,
            data: input.enabled ? H20_EVIDENCE_FIXTURE : null,
        }) as unknown as ReturnType<typeof useV2DiscoveryEvidence>);

        wrapWithQueryClient(
            <DiscoveryEvidencePreview
                onClose={vi.fn()}
                selection={{
                    accession: NVDA_H20_10Q_ACCESSION,
                    blockId: "b00301",
                    filename: "nvda-20250427.htm",
                    q: "H20",
                    title: `10-Q · ${NVDA_H20_10Q_ACCESSION}`,
                    versionId: NVDA_H20_10Q_VERSION_ID,
                }}
            />,
        );

        fireEvent.click(screen.getByRole("button", { name: "Load evidence" }));

        const filingLink = screen.getByRole("link", { name: /Open nvda-20250427\.htm \(b00301\)/ });

        expect(filingLink).toHaveAttribute("href", `/filings/${NVDA_H20_10Q_ACCESSION}`);

        expect(JSON.parse(filingLink.getAttribute("data-search") ?? "{}")).toEqual({
            block: "b00301",
            version: NVDA_H20_10Q_VERSION_ID,
        });

        expect(screen.getByText("H20", { selector: "mark" })).toBeInTheDocument();

        expect(screen.getAllByText(/no indexed call/i).length).toBeGreaterThan(0);
    });

    it("invalidates cached discovery evidence on 403 access loss and renders 429 rate-limit cleanly", () => {
        const client = new QueryClient();

        const invalidateSpy = vi.spyOn(discoveryModule, "invalidateDiscoveryQueries");

        vi.mocked(useV2DiscoveryEvidence).mockReturnValue({
            ...idleQuery,
            error: new ApiRequestError(403, { error: "forbidden", message: "Access revoked" }),
        } as unknown as ReturnType<typeof useV2DiscoveryEvidence>);

        const { rerender } = wrapWithQueryClient(
            <DiscoveryEvidencePreview
                onClose={vi.fn()}
                selection={{ eventId: NVDA_EVENT_ID, title: "NVDA" }}
            />,
            client,
        );

        expect(invalidateSpy).toHaveBeenCalledWith(client);

        expect(screen.getByText("Access to this evidence is no longer available")).toBeInTheDocument();

        vi.mocked(useV2DiscoveryEvidence).mockReturnValue({
            ...idleQuery,
            error: new ApiRequestError(429, { error: "rate_limited", message: "Slow down" }),
        } as unknown as ReturnType<typeof useV2DiscoveryEvidence>);

        rerender(
            <QueryClientProvider client={client}>
                <DiscoveryEvidencePreview
                    onClose={vi.fn()}
                    selection={{ eventId: NVDA_EVENT_ID, title: "NVDA" }}
                />
            </QueryClientProvider>,
        );

        expect(screen.getByText("Too many discovery requests — try again shortly")).toBeInTheDocument();
    });
});

describe("GuidanceTable, MetricsDiffTab, and CalendarFilters extensions (zero extra queries)", () => {
    it("GuidanceTable cites transcript/release origin and links source_accession without extra queries", () => {
        const item = {
            basis: "non_gaap",
            change_vs_prior: null,
            company: { cik: "0001045810", ticker: "NVDA" },
            conference_date: "2025-11-19T22:00:00.000Z",
            confidence: 0.95,
            cross_validated: true,
            currency: "USD",
            direction: "raised",
            event_id: NVDA_EVENT_ID,
            fiscal_quarter: 3,
            fiscal_year: 2026,
            high: 38_250_000_000,
            id: "g-1",
            low: 36_750_000_000,
            metric: "Revenue",
            metric_normalized: "revenue",
            midpoint: 37_500_000_000,
            period_kind: "quarter",
            period_label: "Q4 FY2026",
            prior_item_id: "g-0",
            source_accession: NVDA_RESULTS_ACCESSION,
            sources: [{ origin: "transcript", sentence: "Revenue is expected to be $37.5B.", speaker: { label: "S1", name: "Colette Kress", title: "CFO" }, start_ms: 905_000 }],
            statement_kind: "outlook",
            unit: "usd",
        } as V2GuidanceItem;

        vi.mocked(useV2GuidanceInfinite).mockReturnValue({
            ...idleInfinite,
            data: { pageParams: [null], pages: [{ data: [item], has_more: false, meta: {}, next_cursor: null }] },
            invalidCursor: false,
            isLoading: false,
        } as unknown as ReturnType<typeof useV2GuidanceInfinite>);

        render(<GuidanceTable eventId={NVDA_EVENT_ID} onMetricClick={vi.fn()} />);

        expect(screen.getByText("Transcript")).toBeInTheDocument();

        expect(screen.getByRole("link", { name: /Filing/ })).toHaveAttribute("href", `/filings/${NVDA_RESULTS_ACCESSION}`);
    });

    it("MetricsDiffTab links results_filing and periodic_report from event with zero extra queries", () => {
        const event = {
            cik: "0001045810",
            company_name: "NVIDIA CORP",
            event_id: NVDA_EVENT_ID,
            periodic_report: {
                accepted_at: "2025-11-19T21:40:00.000Z",
                accession: "0001045810-25-000230",
                edgar_index_url: null,
                filing_date: "2025-11-19",
                form: "10-Q",
                period_end: "2025-10-26",
            },
            results_filing: {
                accepted_at: "2025-11-19T21:20:00.000Z",
                accession: NVDA_RESULTS_ACCESSION,
                edgar_index_url: null,
                form: "8-K",
            },
            scheduled_at: "2025-11-19T22:00:00.000Z",
            symbol: "NVDA",
        } as unknown as V2Event;

        render(
            <MetricsDiffTab
                event={event}
                eventId={NVDA_EVENT_ID}
                onSearchChange={vi.fn()}
                onTabChange={vi.fn()}
                onTranscriptJumpHandled={vi.fn()}
                search={{}}
                transcriptJump={null}
            />,
        );

        expect(screen.getByRole("link", { name: new RegExp(NVDA_RESULTS_ACCESSION) })).toHaveAttribute("href", `/filings/${NVDA_RESULTS_ACCESSION}`);

        expect(screen.getByRole("link", { name: /0001045810-25-000230/ })).toHaveAttribute("href", "/filings/0001045810-25-000230");
    });

    it("CalendarFilters exposes Task 4 optional sort control under More filters without changing default scheduled_at", () => {
        const onChange = vi.fn();

        render(<CalendarFilters onChange={onChange} search={{}} />);

        fireEvent.click(screen.getByRole("button", { name: /More filters/ }));

        expect(screen.getByLabelText("Order")).toBeInTheDocument();
    });
});

describe("Task 13: Saved discovery filters & explicit alert opt-in", () => {
    it("refuses to restore a ticker preset in market-wide filing search", () => {
        const { unmount } = wrapWithQueryClient(<SecFilingSearch onOpen={vi.fn()} symbol="NVDA" />);

        fireEvent.click(screen.getByRole("button", { name: "Save filter" }));

        fireEvent.change(screen.getByLabelText("Filter name"), { target: { value: "Only NVDA" } });

        fireEvent.click(screen.getByRole("button", { name: "Save on this device" }));

        fireEvent.click(screen.getByRole("button", { name: "Reopen Only NVDA" }));

        expect(screen.getByText(/Restored “Only NVDA”/)).toBeInTheDocument();

        unmount();

        wrapWithQueryClient(<SecFilingSearch marketWide onOpen={vi.fn()} symbol="" />);

        fireEvent.click(screen.getByRole("button", { name: "Reopen Only NVDA" }));

        expect(screen.getByText(/different filing scope/)).toBeInTheDocument();

        expect(vi.mocked(useV2FilingGroupsInfinite).mock.calls.every(([arg]) => !arg.enabled)).toBe(true);
    });

    it("saves, renames, reopens (0 paid reads, 0 alert writes), and deletes device-local presets isolated by me.account.id", () => {
        wrapWithQueryClient(
            <TranscriptSearchWorkspace
                onNavigateSearch={vi.fn()}
                search={{ company: "NVDA", q: "Blackwell Ultra" }}
            />,
        );

        expect(screen.getByText("This device only")).toBeInTheDocument();

        expect(screen.getByText("Account acct_a")).toBeInTheDocument();

        // Save current filter locally — zero paid reads and zero alert writes.
        fireEvent.click(screen.getByRole("button", { name: "Save filter" }));

        fireEvent.change(screen.getByLabelText("Filter name"), { target: { value: "NVDA Blackwell" } });

        fireEvent.click(screen.getByRole("button", { name: "Save on this device" }));

        expect(screen.getByText("NVDA Blackwell")).toBeInTheDocument();

        expect(alertMutations.calls).toHaveLength(0);

        // Mutate draft query, then Reopen saved filter: restores draft with ZERO paid searches.
        fireEvent.change(screen.getByLabelText("Search every call"), { target: { value: "something else" } });

        fireEvent.click(screen.getByRole("button", { name: "Reopen NVDA Blackwell" }));

        expect(screen.getByLabelText<HTMLInputElement>("Search every call").value).toBe("Blackwell Ultra");

        expect(vi.mocked(useV2TranscriptGroupsInfinite).mock.calls.every(([arg]) => !arg.enabled)).toBe(true);

        // Rename preset.
        fireEvent.click(screen.getByRole("button", { name: "Rename NVDA Blackwell" }));

        fireEvent.change(screen.getByLabelText("Rename NVDA Blackwell"), { target: { value: "NVDA Blackwell v2" } });

        fireEvent.click(screen.getByRole("button", { name: "Save name" }));

        expect(screen.getByText("NVDA Blackwell v2")).toBeInTheDocument();

        // Delete preset.
        fireEvent.click(screen.getByRole("button", { name: "Delete NVDA Blackwell v2" }));

        expect(screen.queryByText("NVDA Blackwell v2")).toBeNull();
    });

    it("shows exact pre-confirmation disclosure for supported filters and degrades honestly to save-only for slides, unscoped filing keywords, case-sensitive literal, and disabled alerts", () => {
        const opened: Array<{ prefill: DiscoveryAlertPrefill; token: string }> = [];

        const { unmount } = wrapWithQueryClient(
            <TranscriptSearchWorkspace
                onNavigateSearch={vi.fn()}
                onOpenAlertEditor={(token, prefill) => opened.push({ prefill, token })}
                search={{ company: "NVDA", q: "Blackwell Ultra", section: "qa" }}
            />,
        );

        // Spoken Q&A keyword filter is supported -> opens pre-confirmation disclosure.
        fireEvent.click(screen.getByRole("button", { name: "Create alert from filter" }));

        const disclosure = screen.getByTestId("alert-opt-in-disclosure");

        expect(disclosure).toHaveTextContent("NVDA");

        expect(disclosure).toHaveTextContent("Q&A");

        expect(disclosure).toHaveTextContent("UTC");

        // Still zero writes before confirmation.
        expect(alertMutations.calls).toHaveLength(0);

        fireEvent.click(screen.getByRole("button", { name: "Open in alert editor" }));

        expect(opened).toHaveLength(1);

        expect(opened[0].token).toMatch(/^dp_/);

        expect(opened[0].token).not.toContain("NVDA");

        expect(opened[0].token).not.toContain("Blackwell");

        fireEvent.change(screen.getByLabelText("Direct event ID"), { target: { value: "bad-id" } });

        expect(screen.queryByTestId("alert-opt-in-disclosure")).toBeNull();

        fireEvent.change(screen.getByLabelText("Direct event ID"), { target: { value: "" } });

        expect(screen.queryByTestId("alert-opt-in-disclosure")).toBeNull();

        // Switching to Slides degrades to save-only with clear reason.
        fireEvent.click(screen.getByRole("button", { name: "Slides" }));

        expect(screen.getByTestId("alert-save-only-reason")).toHaveTextContent(/slides/i);

        unmount();

        // Alerts disabled (ALERTS_API_ENABLED off / plan without Alerts) degrades to save-only.
        wrapWithQueryClient(
            <TranscriptSearchWorkspace
                alertsEnabled={false}
                onNavigateSearch={vi.fn()}
                search={{ company: "NVDA", q: "Blackwell Ultra" }}
            />,
        );

        expect(screen.getByTestId("alert-save-only-reason")).toHaveTextContent(/unavailable|disabled/i);

        cleanup();

        // Market-wide filing keyword degrades to save-only (never expands to all filers).
        wrapWithQueryClient(
            <SecFilingSearch
                marketWide
                onOpen={vi.fn()}
                symbol=""
            />,
        );

        fireEvent.change(screen.getByLabelText("Search every filer's SEC filings"), { target: { value: "export controls" } });

        expect(screen.getByTestId("alert-save-only-reason")).toHaveTextContent(/pinned company/i);
    });

    it("round-trips two presets of the same type with different subjects in NewAlertContent with zero stale fields and no all-market fallback", async () => {
        const presetNvda = mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: {
                caseSensitive: false,
                companyScope: { companies: ["NVDA"], mode: "explicit" },
                dateRange: { kind: "none" },
                form: "10-Q",
                mode: "lexical",
                q: "export controls",
                view: "grouped",
            },
            surface: "filings",
        });

        const presetAapl = mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: {
                caseSensitive: false,
                companyScope: { companies: ["AAPL"], mode: "explicit" },
                dateRange: { kind: "none" },
                form: "10-K",
                mode: "lexical",
                q: "supply chain",
                view: "grouped",
            },
            surface: "filings",
        });

        expect(presetNvda.supported && presetAapl.supported).toBe(true);

        if (!presetNvda.supported || !presetAapl.supported) return;

        const tokenNvda = registerDiscoveryAlertPrefill("acct_a", presetNvda.prefill);

        const tokenAapl = registerDiscoveryAlertPrefill("acct_a", presetAapl.prefill);

        const { rerender } = wrapWithQueryClient(<NewAlertContent search={{ prefill: tokenNvda }} />);

        await waitFor(() => expect(screen.getAllByText("NVDA").length).toBeGreaterThan(0));

        expect(screen.getAllByText("export controls").length).toBeGreaterThan(0);

        // Round-trip second preset of the SAME type (`filing_keyword`) with different subject & keyword.
        rerender(
            <QueryClientProvider client={new QueryClient()}>
                <NewAlertContent search={{ prefill: tokenAapl }} />
            </QueryClientProvider>,
        );

        await waitFor(() => expect(screen.getAllByText("AAPL").length).toBeGreaterThan(0));

        expect(screen.getAllByText("supply chain").length).toBeGreaterThan(0);

        expect(screen.queryByText("NVDA")).toBeNull();

        expect(screen.queryByText("export controls")).toBeNull();

        // Confirming creates ONE alert with AAPL (not NVDA, never all companies).
        await waitFor(() => expect(screen.getByRole("button", { name: "Create alert" })).not.toBeDisabled());

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await waitFor(() => expect(alertMutations.calls).toHaveLength(1));

        expect(alertMutations.calls[0].input.body).toEqual({
            condition: {
                form_types: ["10-K"],
                keywords: ["supply chain"],
                match: "any",
                scope: "full",
                symbols: ["AAPL"],
            },
            type: "filing_keyword",
        });
    });

    it("handles uncertain outcome without automatic retry (reusing Idempotency-Key on manual retry), 409 conflict, 403 lost rights, and 503 disabled alerts", async () => {
        const mapped = mapDiscoveryFilterToAlert({
            alertsAvailable: true,
            filter: {
                caseSensitive: false,
                companyScope: { companies: ["NVDA"], mode: "explicit" },
                dateRange: { kind: "none" },
                form: "10-Q",
                mode: "lexical",
                q: "export controls",
                view: "grouped",
            },
            surface: "filings",
        });

        expect(mapped.supported).toBe(true);

        if (!mapped.supported) return;

        const hydrated = prefilledDiscoveryAlertForm(mapped.prefill);

        expect(hydrated.ok).toBe(true);

        if (!hydrated.ok) return;

        // 1. Uncertain transport failure -> reconciliation notice, 0 automatic retries, manual retry reuses Idempotency-Key.
        alertMutations.next.push(
            () => Promise.reject(new TypeError("Failed to fetch")),
            () => Promise.resolve({ id: "alt_replayed", type: "filing_keyword" }),
        );

        const { unmount } = wrapWithQueryClient(<CreateAlertForm initial={hydrated.state} />);

        await waitFor(() => expect(screen.getByRole("button", { name: "Create alert" })).not.toBeDisabled());

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await screen.findByText("Outcome uncertain — reconcile before retrying");

        // No automatic retry occurred.
        expect(alertMutations.calls).toHaveLength(1);

        // Manual retry reuses the exact same Idempotency-Key.
        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await waitFor(() => expect(alertMutations.calls).toHaveLength(2));

        expect(alertMutations.calls[0].input.idempotencyKey).toBe(alertMutations.calls[1].input.idempotencyKey);

        unmount();

        // 2. 409 conflict, 403 lost rights, and 503 disabled alerts.
        alertMutations.calls.length = 0;

        alertMutations.next.push(
            () => Promise.reject(new ApiRequestError(409, { error: "conflict", message: "Alert changed elsewhere" })),
            () => Promise.reject(new ApiRequestError(403, { error: "Forbidden", message: "Plan does not allow alerts" })),
            () => Promise.reject(new ApiRequestError(503, { error: "unavailable", message: "Alerts API disabled" })),
        );

        wrapWithQueryClient(<CreateAlertForm initial={hydrated.state} />);

        await waitFor(() => expect(screen.getByRole("button", { name: "Create alert" })).not.toBeDisabled());

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await screen.findByText("This alert changed elsewhere since you opened it");

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await screen.findByText("The plan's alert quota or access refused this alert");

        fireEvent.click(screen.getByRole("button", { name: "Create alert" }));

        await screen.findByText("Alerts are currently disabled on the API");
    });
});

describe("Task 14: Live signals for stale results and manual refresh", () => {
    it("marks SecFilingSearch stale on burst during load, late matching arrival, 201 overflow, and reconnect with zero automatic refetches and zero payload merge", () => {
        const groupedRefetch = vi.fn();

        let isFetching = true;

        vi.mocked(useV2FilingGroupsInfinite).mockImplementation(input => ({
            ...idleInfinite,
            data: input.enabled ? { pageParams: [null], pages: [FILING_GROUPS_FIXTURE] } : null,
            isFetching: input.enabled ? isFetching : false,
            refetch: groupedRefetch,
        }) as unknown as ReturnType<typeof useV2FilingGroupsInfinite>);

        const initialSignal: LiveFilingsSignal = {
            enabled: true,
            filings: [{ filing: LIVE_FILING, receivedAt: "2026-11-27T10:00:00Z" }],
            mode: "live",
            overflowCount: 0,
            reconnectCount: 0,
            stop: null,
        };

        const { rerender } = wrapWithQueryClient(
            <SecFilingSearch liveSignal={initialSignal} marketWide onOpen={vi.fn()} symbol="" />,
        );

        // Submit while initialSignal already holds LIVE_FILING (and while search is loading).
        fireEvent.change(screen.getByLabelText("Search every filer's SEC filings"), { target: { value: "H20" } });

        fireEvent.click(screen.getByRole("button", { name: "Search" }));

        // Pre-existing arrival and duplicate array reference never mark stale.
        rerender(
            <QueryClientProvider client={new QueryClient()}>
                <SecFilingSearch
                    liveSignal={{ ...initialSignal, filings: [...initialSignal.filings] }}
                    marketWide
                    onOpen={vi.fn()}
                    symbol=""
                />
            </QueryClientProvider>,
        );

        expect(screen.queryByText("Results may be outdated")).toBeNull();

        expect(groupedRefetch).not.toHaveBeenCalled();

        // Burst of matching filings arrives while the search is still loading -> marks stale with 0 auto-refetch.
        const burstFiling = { ...LIVE_FILING, accession_number: "0001045810-26-000777", form_type: "8-K", ticker: "NVDA" };

        const burstSignal: LiveFilingsSignal = {
            ...initialSignal,
            filings: [{ filing: burstFiling, receivedAt: "2026-11-27T10:01:00Z" }, ...initialSignal.filings],
        };

        isFetching = false;

        rerender(
            <QueryClientProvider client={new QueryClient()}>
                <SecFilingSearch liveSignal={burstSignal} marketWide onOpen={vi.fn()} symbol="" />
            </QueryClientProvider>,
        );

        expect(screen.getByText("Results may be outdated")).toBeInTheDocument();

        expect(screen.getByText(/1 new matching SEC filing arrived \(8-K\)/)).toBeInTheDocument();

        // Live filing accession is NEVER merged into the paid search result list.
        expect(screen.queryByText("0001045810-26-000777")).toBeNull();

        expect(groupedRefetch).not.toHaveBeenCalled();

        // Explicit Refresh clears stale banner, invokes refetch once, and advances baseline.
        fireEvent.click(screen.getByRole("button", { name: "Refresh results" }));

        expect(groupedRefetch).toHaveBeenCalledTimes(1);

        expect(screen.queryByText("Results may be outdated")).toBeNull();

        // Replaying the same burst array does not re-mark stale.
        rerender(
            <QueryClientProvider client={new QueryClient()}>
                <SecFilingSearch
                    liveSignal={{ ...burstSignal, filings: [...burstSignal.filings] }}
                    marketWide
                    onOpen={vi.fn()}
                    symbol=""
                />
            </QueryClientProvider>,
        );

        expect(screen.queryByText("Results may be outdated")).toBeNull();

        // 201 arrivals (buffer saturation) conservatively marks stale with 0 auto-refetches.
        const overflowSignal: LiveFilingsSignal = { ...burstSignal, overflowCount: 1 };

        rerender(
            <QueryClientProvider client={new QueryClient()}>
                <SecFilingSearch liveSignal={overflowSignal} marketWide onOpen={vi.fn()} symbol="" />
            </QueryClientProvider>,
        );

        expect(screen.getByText(/Live filing buffer reached capacity \(200 filings\)/)).toBeInTheDocument();

        expect(groupedRefetch).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole("button", { name: "Refresh results" }));

        expect(groupedRefetch).toHaveBeenCalledTimes(2);

        expect(screen.queryByText("Results may be outdated")).toBeNull();

        // Disconnect / reconnect without replay marks stale with 0 auto-refetches.
        rerender(
            <QueryClientProvider client={new QueryClient()}>
                <SecFilingSearch liveSignal={{ ...overflowSignal, reconnectCount: 1 }} marketWide onOpen={vi.fn()} symbol="" />
            </QueryClientProvider>,
        );

        expect(screen.getByText(/Live feed reconnected without replay/)).toBeInTheDocument();

        expect(groupedRefetch).toHaveBeenCalledTimes(2);
    });

    it("live disabled / paused never marks stale or opens a socket, and account switch clears stale state", () => {
        const wsSpy = vi.fn();

        vi.stubGlobal("WebSocket", wsSpy);

        const groupedRefetch = vi.fn();

        vi.mocked(useV2FilingGroupsInfinite).mockImplementation(input => ({
            ...idleInfinite,
            data: input.enabled ? { pageParams: [null], pages: [FILING_GROUPS_FIXTURE] } : null,
            refetch: groupedRefetch,
        }) as unknown as ReturnType<typeof useV2FilingGroupsInfinite>);

        const client = new QueryClient();

        const { rerender } = wrapWithQueryClient(
            <SecFilingSearch
                liveSignal={{ enabled: false, filings: [{ filing: LIVE_FILING_S1, receivedAt: "2026-11-27T10:00:00Z" }], overflowCount: 2, reconnectCount: 3 }}
                marketWide
                onOpen={vi.fn()}
                symbol=""
            />,
            client,
        );

        fireEvent.change(screen.getByLabelText("Search every filer's SEC filings"), { target: { value: "H20" } });

        fireEvent.click(screen.getByRole("button", { name: "Search" }));

        expect(screen.queryByText("Results may be outdated")).toBeNull();

        expect(wsSpy).not.toHaveBeenCalled();

        // Manual Refresh button works even when live is disabled.
        fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

        expect(groupedRefetch).toHaveBeenCalledTimes(1);

        // Switching account clears submitted state and stale banner with 0 extra refetches.
        rerender(
            <QueryClientProvider client={client}>
                <SecFilingSearch
                    liveSignal={{ enabled: true, filings: [{ filing: LIVE_FILING_S1, receivedAt: "2026-11-27T10:01:00Z" }], reconnectCount: 4 }}
                    marketWide
                    onOpen={vi.fn()}
                    symbol=""
                />
            </QueryClientProvider>,
        );

        expect(screen.getByText("Results may be outdated")).toBeInTheDocument();

        act(() => {
            useApiKeyStore.setState({ apiKey: "inv_test_key_b", apiKeyUpdatedAt: 2000, hasHydrated: true });
        });

        expect(screen.queryByText("Results may be outdated")).toBeNull();

        expect(groupedRefetch).toHaveBeenCalledTimes(1);

        vi.unstubAllGlobals();
    });

    it("TranscriptSearchWorkspace opens zero WebSockets and supports explicit manual Refresh only", () => {
        const wsSpy = vi.fn();

        vi.stubGlobal("WebSocket", wsSpy);

        const groupedRefetch = vi.fn();

        vi.mocked(useV2TranscriptGroupsInfinite).mockImplementation(input => ({
            ...idleInfinite,
            data: input.enabled ? { pageParams: [null], pages: [NVDA_TRANSCRIPT_GROUPS_FIXTURE] } : null,
            refetch: groupedRefetch,
        }) as unknown as ReturnType<typeof useV2TranscriptGroupsInfinite>);

        wrapWithQueryClient(
            <TranscriptSearchWorkspace onNavigateSearch={vi.fn()} search={{}} />,
        );

        fireEvent.change(screen.getByLabelText("Search every call"), { target: { value: "Blackwell Ultra" } });

        fireEvent.click(screen.getByRole("button", { name: "Search" }));

        expect(screen.getByText("Manual refresh only (no live transcript feed)")).toBeInTheDocument();

        expect(wsSpy).not.toHaveBeenCalled();

        expect(groupedRefetch).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

        expect(groupedRefetch).toHaveBeenCalledTimes(1);

        expect(wsSpy).not.toHaveBeenCalled();

        vi.unstubAllGlobals();
    });
});
