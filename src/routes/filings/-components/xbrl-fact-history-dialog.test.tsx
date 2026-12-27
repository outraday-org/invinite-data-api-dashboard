// @vitest-environment jsdom
import type * as React from "react";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ListState } from "@/lib/api/list-state";
import type { XbrlFactsFilter } from "@/lib/api/queries";
import type { V2FilingFact, V2FilingFactsResponse, V2XbrlFactsResponse } from "@/lib/api/types";

import { FILING_FACTS } from "@/lib/sec/filing-detail-fixtures";

import { FilingFactsView } from "./filing-detail-views";
import { factDurationBadge, inferXbrlDuration, XbrlFactHistoryDialog } from "./xbrl-fact-history-dialog";

type MockXbrlQueryResult = {
    data: null | { pageParams: Array<null | string>; pages: Array<V2XbrlFactsResponse> };
    error: Error | null;
    fetchNextPage: ReturnType<typeof vi.fn>;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
};

const useV2XbrlFactsInfiniteMock = vi.fn<
    (company: string, filter?: XbrlFactsFilter, options?: { enabled?: boolean }) => MockXbrlQueryResult
>();

const usePlanAllowsMock = vi.fn<(operationId: string) => boolean | null>();

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => () => ({}),
    Link: ({
        children,
        className,
        params = {},
        search,
        to,
    }: {
        children: React.ReactNode;
        className?: string;
        params?: Record<string, string>;
        search?: Record<string, unknown>;
        to: string;
    }) => {
        const path = Object.entries(params).reduce((acc, [key, value]) => acc.replace(`$${key}`, value), to);

        const qs = search
            ? new URLSearchParams(
                    Object.entries(search)
                        .filter(([, value]) => value !== undefined && value !== null && value !== "")
                        .map(([key, value]) => [key, String(value)]),
                ).toString()
            : "";

        return <a className={className} href={qs ? `${path}?${qs}` : path}>{children}</a>;
    },
}));

vi.mock("@/lib/api/queries", () => ({
    useV2XbrlFactsInfinite: (company: string, filter?: XbrlFactsFilter, options?: { enabled?: boolean }) =>
        useV2XbrlFactsInfiniteMock(company, filter, options),
}));

vi.mock("@/components/ui/credit-hint", async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();

    return {
        ...actual,
        usePlanAllows: (operationId: string) => usePlanAllowsMock(operationId),
    };
});

function makeListState(pages: Array<V2FilingFactsResponse>): ListState<V2FilingFactsResponse> {
    return {
        error: null,
        hasNextPage: false,
        isFetchingNextPage: false,
        isLoading: false,
        onLoadMore: () => undefined,
        pages,
    };
}

function makeQueryResult(pages: Array<V2XbrlFactsResponse>, extra: Partial<MockXbrlQueryResult> = {}): MockXbrlQueryResult {
    return {
        data: pages.length > 0 ? { pageParams: pages.map(() => null), pages } : null,
        error: null,
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetchingNextPage: false,
        isLoading: false,
        ...extra,
    };
}

const AAPL_FACT_HISTORY: V2XbrlFactsResponse = {
    data: [
        {
            accession: "0000320193-26-000020",
            concept: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
            decimals: -6,
            dimensions: [{ axis: "srt:ProductOrServiceAxis", member: "us-gaap:ProductMember" }],
            duration: "quarter",
            filing_date: "2026-07-31",
            form: "10-Q",
            instant: null,
            is_custom: false,
            is_exact: false,
            label: "Revenue from Contract with Customer",
            language: null,
            period_end: "2026-06-27",
            period_start: "2026-03-29",
            text: null,
            unit: "USD",
            value: 66613000000,
            value_text: "66613000000",
        },
        {
            accession: "0000320193-26-000010",
            concept: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
            decimals: -6,
            dimensions: [{ axis: "srt:ProductOrServiceAxis", member: "us-gaap:ProductMember" }],
            duration: "quarter",
            filing_date: "2026-05-01",
            form: "10-Q",
            instant: null,
            is_custom: false,
            is_exact: false,
            label: "Revenue from Contract with Customer",
            language: null,
            period_end: "2026-03-28",
            period_start: "2025-12-28",
            text: null,
            unit: "USD",
            value: 68120000000,
            value_text: "68120000000",
        },
    ],
    has_more: false,
    meta: {
        basis: "as_filed",
        coverage: { state: "complete" },
        select: "latest",
    },
    next_cursor: null,
};

const ASML_IFRS_HISTORY: V2XbrlFactsResponse = {
    data: [
        {
            accession: "0000937966-26-000010",
            concept: "ifrs-full:ProfitLoss",
            decimals: -6,
            dimensions: [],
            duration: "year",
            filing_date: "2026-02-14",
            form: "20-F",
            instant: null,
            is_custom: false,
            is_exact: true,
            label: "Profit (loss)",
            language: null,
            period_end: "2025-12-31",
            period_start: "2025-01-01",
            text: null,
            unit: "EUR",
            value: 7571600000,
            value_text: "7571600000.00",
        },
        {
            accession: "0000937966-25-000008",
            concept: "ifrs-full:ProfitLoss",
            decimals: -6,
            dimensions: [],
            duration: "year",
            filing_date: "2025-02-14",
            form: "20-F",
            instant: null,
            is_custom: false,
            is_exact: false,
            label: "Profit (loss)",
            language: null,
            period_end: "2024-12-31",
            period_start: "2024-01-01",
            text: null,
            unit: "EUR",
            value: -120000000,
            value_text: "-120000000",
        },
        {
            accession: "0000937966-25-000008",
            concept: "ifrs-full:ProfitLoss",
            decimals: -6,
            dimensions: [],
            duration: "year",
            filing_date: "2025-02-14",
            form: "20-F",
            instant: null,
            is_custom: false,
            is_exact: false,
            label: "Profit (loss)",
            language: null,
            period_end: "2024-12-31",
            period_start: "2024-01-01",
            text: null,
            unit: "USD",
            value: 8100000000,
            value_text: "8100000000",
        },
    ],
    has_more: false,
    meta: {
        basis: "as_filed",
        coverage: { state: "complete" },
        select: "latest",
    },
    next_cursor: null,
};

beforeEach(() => {
    usePlanAllowsMock.mockReturnValue(true);

    useV2XbrlFactsInfiniteMock.mockReturnValue(makeQueryResult([AAPL_FACT_HISTORY]));
});

afterEach(() => {
    cleanup();

    vi.clearAllMocks();
});

describe("factDurationBadge and inferXbrlDuration", () => {
    it("classifies instant and duration spans accurately", () => {
        expect(factDurationBadge({ instant: "2026-06-30", period_end: null, period_start: null })).toBeNull();

        expect(inferXbrlDuration({ instant: "2026-06-30", period_end: null, period_start: null })).toBe("instant");

        expect(factDurationBadge({ instant: null, period_end: "2026-06-27", period_start: "2026-03-29" })).toBe("Q");

        expect(inferXbrlDuration({ instant: null, period_end: "2026-06-27", period_start: "2026-03-29" })).toBe("quarter");

        expect(factDurationBadge({ instant: null, period_end: "2026-06-30", period_start: "2026-01-01" })).toBe("6M");

        expect(inferXbrlDuration({ instant: null, period_end: "2026-06-30", period_start: "2026-01-01" })).toBe("half_year");

        expect(factDurationBadge({ instant: null, period_end: "2026-09-30", period_start: "2026-01-01" })).toBe("9M");

        expect(inferXbrlDuration({ instant: null, period_end: "2026-09-30", period_start: "2026-01-01" })).toBe("nine_months");

        expect(factDurationBadge({ instant: null, period_end: "2025-12-31", period_start: "2025-01-01" })).toBe("1Y");

        expect(inferXbrlDuration({ instant: null, period_end: "2025-12-31", period_start: "2025-01-01" })).toBe("year");

        expect(factDurationBadge({ instant: null, period_end: "2026-12-31", period_start: "2024-01-01" })).toBe("Period");

        expect(inferXbrlDuration({ instant: null, period_end: "2026-12-31", period_start: "2024-01-01" })).toBe("all");
    });
});

describe("FilingFactsView clickable rows & XbrlFactHistoryDialog", () => {
    it("renders duration range + badge for duration facts and single date for instant facts, and opens history on row click", () => {
        render(
            <FilingFactsView
                accession="0000320193-26-000020"
                company="AAPL"
                state={makeListState([FILING_FACTS])}
                ticker="AAPL"
            />,
        );

        // Instant fact shows single date and no badge
        expect(screen.getByText("Jun 30, 2026")).toBeInTheDocument();

        // Duration fact shows range and Q badge
        expect(screen.getByText("Mar 29, 2026 – Jun 27, 2026")).toBeInTheDocument();

        expect(screen.getByText("Q")).toBeInTheDocument();

        // Click the dimensioned quarterly revenue row
        fireEvent.click(screen.getByRole("button", { name: "View history for RevenueFromContractWithCustomerExcludingAssessedTax" }));

        expect(useV2XbrlFactsInfiniteMock).toHaveBeenCalledWith(
            "AAPL",
            {
                axis: "srt:ProductOrServiceAxis",
                concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                dimensions: undefined,
                duration: "quarter",
                member: "us-gaap:ProductMember",
            },
            { enabled: true },
        );

        // Dialog renders chart, exact values, as_filed basis, filing links, and Open in XBRL link
        expect(screen.getByTestId("xbrl-fact-history-chart")).toBeInTheDocument();

        expect(screen.getByText("66613000000")).toBeInTheDocument();

        expect(screen.getByText("68120000000")).toBeInTheDocument();

        expect(screen.getByText(/Basis: as filed/)).toBeInTheDocument();

        const xbrlLink = screen.getByRole("link", { name: /Open in XBRL/i });

        expect(xbrlLink.getAttribute("href")).toContain("/AAPL/xbrl");

        expect(xbrlLink.getAttribute("href")).toContain("concept=RevenueFromContractWithCustomerExcludingAssessedTax");

        // Toggle dimension scope to Company total (dimensions=none)
        fireEvent.click(screen.getByRole("button", { name: "Company total" }));

        expect(useV2XbrlFactsInfiniteMock).toHaveBeenLastCalledWith(
            "AAPL",
            {
                axis: undefined,
                concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                dimensions: "none",
                duration: "quarter",
                member: undefined,
            },
            { enabled: true },
        );
    });

    it("switches durations (year / quarter / half_year) and renders international EUR/IFRS 20-F rows with unit pills", () => {
        useV2XbrlFactsInfiniteMock.mockReturnValue(makeQueryResult([ASML_IFRS_HISTORY]));

        const asmlFact: V2FilingFact = {
            concept: "ifrs-full:ProfitLoss",
            decimals: -6,
            dimensions: [],
            instant: null,
            is_custom: false,
            label: "Profit (loss)",
            period_end: "2025-12-31",
            period_start: "2025-01-01",
            tag: "ProfitLoss",
            unit: "EUR",
            value: 7571600000,
        };

        render(
            <XbrlFactHistoryDialog
                company="ASML"
                fact={asmlFact}
                onOpenChange={() => undefined}
                open={true}
                ticker="ASML"
            />,
        );

        // Initial query: year + dimensions=none for undimensioned annual 20-F fact
        expect(useV2XbrlFactsInfiniteMock).toHaveBeenCalledWith(
            "ASML",
            {
                axis: undefined,
                concept: "ifrs-full:ProfitLoss",
                dimensions: "none",
                duration: "year",
                member: undefined,
            },
            { enabled: true },
        );

        // Unit pills shown when both EUR and USD exist; defaults to EUR
        expect(screen.getByRole("group", { name: "Unit filter" })).toBeInTheDocument();

        expect(screen.getByText("7571600000.00")).toBeInTheDocument();

        expect(screen.getByText("-120000000")).toBeInTheDocument();

        expect(screen.queryByText("8100000000")).toBeNull();

        expect(screen.getByRole("link", { name: "0000937966-26-000010" })).toHaveAttribute("href", "/filings/0000937966-26-000010");

        // Switch unit pill to USD
        fireEvent.click(screen.getByRole("button", { name: "USD" }));

        expect(screen.getByText("8100000000")).toBeInTheDocument();

        expect(screen.queryByText("7571600000.00")).toBeNull();

        // Switch duration pills: Quarterly -> Half-Year -> Annual
        fireEvent.click(screen.getByRole("button", { name: "Quarterly" }));

        expect(useV2XbrlFactsInfiniteMock).toHaveBeenLastCalledWith(
            "ASML",
            {
                axis: undefined,
                concept: "ifrs-full:ProfitLoss",
                dimensions: "none",
                duration: "quarter",
                member: undefined,
            },
            { enabled: true },
        );

        fireEvent.click(screen.getByRole("button", { name: "Half-Year" }));

        expect(useV2XbrlFactsInfiniteMock).toHaveBeenLastCalledWith(
            "ASML",
            {
                axis: undefined,
                concept: "ifrs-full:ProfitLoss",
                dimensions: "none",
                duration: "half_year",
                member: undefined,
            },
            { enabled: true },
        );
    });

    it("renders pending, partial, and plan-gated states cleanly without crashing", () => {
        const fact = FILING_FACTS.data[0];

        // Pending coverage: shows preparation notice, never genuine empty text
        useV2XbrlFactsInfiniteMock.mockReturnValue(makeQueryResult([{
            data: [],
            has_more: false,
            meta: { coverage: { state: "pending" } },
            next_cursor: null,
        }]));

        const { rerender } = render(
            <XbrlFactHistoryDialog company="AAPL" fact={fact} onOpenChange={() => undefined} open={true} ticker="AAPL" />,
        );

        expect(screen.getByText(/Being prepared/)).toBeInTheDocument();

        expect(screen.queryByText("No historical XBRL facts match these filters.")).toBeNull();

        // Partial coverage + missing accessions
        useV2XbrlFactsInfiniteMock.mockReturnValue(makeQueryResult([{
            data: [],
            has_more: false,
            meta: {
                coverage: { state: "partial", through: "2026-06-30" },
                missing_accessions: ["0000320193-26-000099"],
            },
            next_cursor: null,
        }]));

        rerender(
            <XbrlFactHistoryDialog company="AAPL" fact={fact} onOpenChange={() => undefined} open={true} ticker="AAPL" />,
        );

        expect(screen.getByText(/Partly available/)).toBeInTheDocument();

        expect(screen.getByText(/0000320193-26-000099/)).toBeInTheDocument();

        // Plan gated
        usePlanAllowsMock.mockReturnValue(false);

        rerender(
            <XbrlFactHistoryDialog company="AAPL" fact={fact} onOpenChange={() => undefined} open={true} ticker="AAPL" />,
        );

        expect(screen.getByText(/Your plan does not include/i)).toBeInTheDocument();
    });
});
