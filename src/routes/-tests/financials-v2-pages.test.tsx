// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
    V2AsReportedDetailedResponse,
    V2FinancialsBasis,
    V2FinancialsView,
    V2StandardizedPresentationNode,
    V2StatementsResponse,
} from "@/lib/api/types";

import { cagrRows, CagrView, completeCagrPeriods } from "@/components/financials-pages/cagr";
import { financialsSearchSchema, tabSearch } from "@/components/financials-pages/financials-search";
import { FiscalYearRange, parseFiscalYear } from "@/components/financials-pages/fiscal-year-range";
import { GrowthView } from "@/components/financials-pages/growth";
import { CompanyPointInTimeControls, filingChoices, PointInTimeBanner, PointInTimeControls } from "@/components/financials-pages/point-in-time";
import { ratioRows, RatiosView } from "@/components/financials-pages/ratios";
import { SegmentsView } from "@/components/financials-pages/segments";
import { segmentFilterOptions, SegmentsDetailedView } from "@/components/financials-pages/segments-detailed";
import { FactExplanationView } from "@/components/financials-presentation/fact-explain-dialog";
import { FinancialsStatementsView } from "@/components/financials-presentation/financials-statements-view";
import { addFactTypes, buildTreeRows } from "@/components/financials-presentation/utils";
import { elementUrl, exhibitDocumentOf, filingDocumentUrl } from "@/components/sec/filing-document-dialog";
import { highlightStyle } from "@/hooks/use-html-document-processing";
import { ApiRequestError } from "@/lib/api/errors";
import { useAsReportedDetailedPeriod, useFinancialStatementFilings, useFinancialVintages, useReportedValueLookup } from "@/lib/api/queries";
import { toCsv } from "@/lib/export";
import { factExplanationModel, factIdText, factPlaceTargets } from "@/lib/financials/fact-explanation";
import {
    AAPL_MEMBER_DETAILED,
    AAPL_MEMBER_PRESENTATION,
    AAPL_MEMBER_SUMMARY,
    FVAV_MEMBER_ONLY_DETAILED,
    FVAV_MEMBER_ONLY_PRESENTATION,
    FVAV_MEMBER_ONLY_SUMMARY,
    SYNTHETIC_Q4_MEMBER_DETAILED,
    SYNTHETIC_Q4_MEMBER_PRESENTATION,
    SYNTHETIC_TWO_AXIS_MEMBER_DETAILED,
} from "@/lib/financials/member-fixtures";
import { completePeriodsOnly, periodLabel, segmentLines, statementLines } from "@/lib/financials/statements";
import {
    FINANCIAL_FILINGS,
    V2_AS_REPORTED_BALANCE_SHEET,
    V2_AS_REPORTED_DETAILED,
    V2_AS_REPORTED_PRESENTATION,
    V2_AS_REPORTED_Q4,
    V2_AS_REPORTED_SUMMARY,
    V2_CAGR,
    V2_CAGR_CALCULATIONS,
    V2_FACT,
    V2_FACT_PLACES,
    V2_FOREIGN_HTML_6K,
    V2_GROWTH,
    V2_RATIOS,
    V2_SEGMENTS,
    V2_SEGMENTS_DETAILED,
    V2_STANDARDIZED,
    V2_STANDARDIZED_AS_OF,
    V2_STANDARDIZED_DETAILED,
    V2_STANDARDIZED_PENDING,
    V2_STANDARDIZED_QUALITY_CASES,
} from "@/lib/financials/v2-fixtures";

// The page modules' routes need a router; the pure views do not.
vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
    // The metric labels' catalog links (O7 group 7).
    Link: ({ children, search, to, ...props }: React.ComponentPropsWithoutRef<"a"> & { search?: Record<string, string>; to: string }) => <a {...props} href={`${to}?${new URLSearchParams(search).toString()}`}>{children}</a>,
}));

// Keep the server functions (TanStack Start) unloaded.
vi.mock("@/lib/api/queries", async () => {
    const { SYNTHETIC_Q4_MEMBER_DETAILED: detailedQuarter } = await import("@/lib/financials/member-fixtures");

    const { V2_AS_REPORTED_ANNUAL_LOOKUP, V2_FINANCIAL_VINTAGES } = await import("@/lib/financials/v2-fixtures");

    return {
        // "Filed values" (`/v1/financials/vintages`): idle until asked, then answered at once.
        useAsReportedDetailedPeriod: vi.fn((target: unknown) => ({
            data: target && !requestStates.detailError && !requestStates.detailLoading ? { ...detailedQuarter, data: [requestStates.detailRow ?? detailedQuarter.data[0]] } : null,
            error: target ? requestStates.detailError : null,
            isLoading: Boolean(target && requestStates.detailLoading),
        })),
        useFinancialStatementFilings: vi.fn(),
        useFinancialVintages: vi.fn((target: unknown) => ({ data: target && !requestStates.vintagesError ? V2_FINANCIAL_VINTAGES : null, error: target ? requestStates.vintagesError : null, isLoading: false })),
        // A formula member's filing outside the loaded rows: one as-reported detailed request (answered at once here).
        useReportedValueLookup: vi.fn((company: null | string, lookup: unknown) => ({
            data: company && lookup ? V2_AS_REPORTED_ANNUAL_LOOKUP : null,
            error: null,
            isLoading: false,
        })),
        useV2CagrInfinite: vi.fn(),
        // The explain dialog's two requests: idle until a value is clicked (then loading in these tests).
        useV2Fact: vi.fn((factId: null | string) => ({ data: undefined, error: null, isLoading: Boolean(factId) })),
        useV2FactPlaces: vi.fn((factId: null | string) => ({ data: undefined, error: null, isLoading: Boolean(factId) })),
        // The as-reported explanation's one request: the filing's documents, for a filed value's element link.
        useV2Filing: vi.fn((accession: null | string) => ({
            data: accession
                ? { accession, documents: [{ current_version_id: null, description: null, filename: "aapl-20260627.htm", source_url: "https://storage.example/aapl-20260627.htm", type: "10-Q" }], form: "10-Q" }
                : undefined,
            error: null,
            isLoading: false,
        })),
        useV2FinancialsInfinite: vi.fn(),
        useV2GrowthInfinite: vi.fn(),
        useV2RatiosInfinite: vi.fn(),
        useV2SegmentsDetailedInfinite: vi.fn(),
        useV2SegmentsInfinite: vi.fn(),
    };
});

// The framed document fetches its HTML through React Query: its props are what these views decide.
vi.mock("@/components/html/html-viewer", () => ({
    HtmlViewer: ({ anchorId, highlightId, url }: { anchorId?: null | string; highlightId?: null | string; url: string }) => (
        <div data-anchor={anchorId ?? undefined} data-highlight={highlightId ?? undefined} data-testid="html-viewer" data-url={url} />
    ),
}));

// The plan badges read `/v1/me` (outside these pure views): no badge.
vi.mock("@/components/ui/credit-hint", async importOriginal => ({
    ...await importOriginal<object>(),
    PlanBadge: () => null,
    usePlanAllows: () => null,
}));

const requestStates = vi.hoisted((): { detailError: Error | null; detailLoading: boolean; detailRow: null | V2AsReportedDetailedResponse["data"][number]; vintagesError: Error | null } => ({
    detailError: null,
    detailLoading: false,
    detailRow: null,
    vintagesError: null,
}));

afterEach(() => {
    cleanup();

    requestStates.detailError = null;

    requestStates.detailLoading = false;

    requestStates.vintagesError = null;
});

const list = { error: null, hasNextPage: false, isFetchingNextPage: false, isLoading: false, onLoadMore: () => undefined };

const problem = (status: number, code: string, detail: string) => new ApiRequestError(status, { error: code, message: detail });

const stdNode = (metric_id: string, value: null | number, children?: Array<V2StandardizedPresentationNode>): V2StandardizedPresentationNode => ({
    ...(children ? { children } : {}),
    currency: "USD",
    metric_id,
    proof_status: "complete",
    quality: "reported",
    reason_codes: [],
    scale: 6,
    source_kind: "xbrl",
    unit: "usd",
    unit_kind: "money",
    value,
});

describe("Canonical metric captions", () => {
    it("uses producer labels in the standardized tree without changing metric identities", () => {
        const rows: Parameters<typeof buildTreeRows>[3] = [];

        buildTreeRows(addFactTypes([
            stdNode("is_operating_income", 42),
            stdNode("is_future_metric", 7),
        ]), 0, null, rows);

        expect(rows).toMatchObject([
            { label: "Operating Income (Loss)", metricId: "is_operating_income" },
            { label: "Future Metric", metricId: "is_future_metric" },
        ]);
    });

    it("keeps ratio, growth, and CAGR identities separate from their display labels", () => {
        const ratio = V2_RATIOS.data[0];

        const growth = V2_GROWTH.data[0];

        const cagr = V2_CAGR.data[0];

        expect(ratioRows([{ ...ratio, ratios: { profitability: { ratio_gross_margin_pct: 46.9 } } }])).toMatchObject([
            { group: "Gross Margin %", key: "ratio_gross_margin_pct:profitability", label: "Profitability" },
        ]);

        render(<GrowthView {...list} pages={[{ ...V2_GROWTH, data: [{ ...growth, facts: { is_net_income: 0.1 } }], has_more: false, next_cursor: null }]} />);

        expect(screen.getByRole("button", { name: "Chart Net Income (Loss) (YoY)" })).toBeInTheDocument();

        expect(cagrRows([{ ...cagr, facts: { is_net_income: 0.1 } }])).toMatchObject([
            { key: "is_net_income:3", label: "Net Income (Loss) (3Y CAGR)" },
        ]);
    });

    it("uses one segment metric caption for the picker, tables and chart without changing the catalog link", () => {
        const row = { ...V2_SEGMENTS_DETAILED.data[0], metric_id: "is_operating_income" };

        expect(segmentFilterOptions([row], {}).metrics).toEqual([{ label: "Operating Income (Loss)", value: "is_operating_income" }]);

        const view = render(<SegmentsView {...list} pages={[{ ...V2_SEGMENTS, data: [row] }]} segmentId="all" />);

        expect(screen.getByRole("button", { name: /Chart Operating Income \(Loss\) · Revenue Product/ })).toBeInTheDocument();

        view.rerender(<SegmentsDetailedView {...list} onOpenFiling={vi.fn()} pages={[{ ...V2_SEGMENTS_DETAILED, data: [row] }]} segmentId="all" ticker="AAPL" />);

        expect(screen.getByRole("link", { name: "Operating Income (Loss) in the metric catalog" })).toHaveAttribute("href", "/catalog?q=is_operating_income");

        expect(screen.getByText(row.metric ?? "")).toBeInTheDocument();
    });

    it("retains supplied rule titles and uses canonical names only for derived explanation labels", () => {
        const fact: typeof V2_FACT = { ...V2_FACT, metric_id: "is_net_income" };

        expect(factExplanationModel({ ...fact, rule: { metric_name: "Issuer's title" } }).metricName).toBe("Issuer's title");

        expect(factExplanationModel({ ...fact, rule: {} })).toMatchObject({
            metricName: "Net Income (Loss)",
        });
    });
});

describe("Statements (`/v1/financials/*`)", () => {
    it("summary (standardized): one line per metric, one column per period, the filing in the header tooltip, Load older periods by cursor", () => {
        const onLoadMore = vi.fn();

        render(
            <FinancialsStatementsView
                {...list}
                basis="standardized"
                hasNextPage
                onLoadMore={onLoadMore}
                pages={[V2_STANDARDIZED]}
                statement="income-statement"
                view="summary"
            />,
        );

        expect(screen.getByText("Q3 2026").closest("th")?.getAttribute("title")).toContain("10-Q filed Aug 1, 2026 · 0000320193-26-000073");

        expect(screen.getByText("Q2 2026").closest("th")?.getAttribute("title")).toContain("restated by a later filing");

        const revenue = screen.getByText("Total Revenue").closest("tr")!;

        expect(within(revenue).getAllByRole("cell")).toHaveLength(3);

        // Net income is stated for the newest period only: the older cell is a dash.
        const netIncome = screen.getByText("Net Income (Loss)").closest("tr")!;

        expect(within(netIncome).getByRole("button", { name: "Chart Net Income (Loss)" })).toBeInTheDocument();

        expect(within(netIncome).getByRole("link", { name: "Net Income (Loss) in the metric catalog" })).toHaveAttribute("href", "/catalog?q=is_net_income");

        expect(within(netIncome).getByText("—")).toBeInTheDocument();

        expect(screen.getByTestId("financials-meta")).toHaveTextContent("Values in USD");

        fireEvent.click(screen.getByRole("button", { name: /Load older periods/ }));

        expect(onLoadMore).toHaveBeenCalledTimes(1);
    });

    it("detailed (as reported): the company's caption, a calculated value with canonical quality in the tooltip, never italic", () => {
        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_DETAILED]} statement="income-statement" view="detailed" />);

        expect(screen.getByText("Net income")).toHaveAttribute("title", "us-gaap:NetIncomeLoss");

        // No company caption: the taxonomy label.
        expect(screen.getByText("Revenues")).toBeInTheDocument();

        const derived = within(screen.getByText("Net income").closest("tr")!).getByRole("button", { name: "Explain Net income, Q3 2026" });

        expect(derived).not.toHaveClass("italic");

        expect(derived.getAttribute("title")).toContain("Calculated");

        expect(derived.querySelector("[data-quality-marker='calculated']")).not.toBeNull();
    });

    it("detailed (as reported): a value explains itself — a calculated one by FormulaBreakdown, a reported one by its filing and element", () => {
        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_DETAILED]} statement="income-statement" view="detailed" />);

        expect(screen.getByTestId("explain-hint")).toHaveTextContent("Click a value to inspect its quality");

        fireEvent.click(screen.getByRole("button", { name: "Explain Net income, Q3 2026" }));

        const derived = screen.getByTestId("as-reported-explanation");

        expect(within(derived).getByText("Calculation & proof")).toBeInTheDocument();

        expect(within(derived).getByTestId("formula-substitution")).toHaveTextContent("23,434,000,000");

        expect(within(within(derived).getByTestId("explain-hero")).getByText("us-gaap:NetIncomeLoss")).toBeInTheDocument();

        cleanup();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_DETAILED]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Revenues, Q3 2026" }));

        const filed = screen.getByTestId("as-reported-explanation");

        expect(within(filed).getByText("Reported by the company")).toBeInTheDocument();

        // The explanation, not the row chart.
        expect(screen.queryByRole("dialog", { name: /Revenues$/ })).toBeNull();

        // The filing's 10-Q opens framed at the value's element, which the viewer marks.
        fireEvent.click(within(filed).getByRole("button", { name: "Show the value in the filing" }));

        const viewer = screen.getByTestId("html-viewer");

        expect(viewer).toHaveAttribute("data-url", "https://storage.example/aapl-20260627.htm");

        expect(viewer).toHaveAttribute("data-highlight", "f-12");

        expect(screen.getByRole("link", { name: /Open in new tab/ })).toHaveAttribute("href", "https://storage.example/aapl-20260627.htm#f-12");
    });

    it("detailed (as reported): a calculated Q4's operands open their own filings at the value", () => {
        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_Q4]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Total net sales, Q4 2026" }));

        const view = screen.getByTestId("as-reported-explanation");

        // A calculated value is in no filing: no "Show the value in the filing".
        expect(within(view).queryByRole("button", { name: "Show the value in the filing" })).toBeNull();

        const substitution = within(view).getByTestId("formula-substitution");

        expect(substitution).toHaveTextContent("478,834,000,000");

        expect(substitution).toHaveTextContent("= 114,477,000,000");

        const openBtns = within(view).getAllByRole("button", { name: "Open source value" });

        expect(openBtns).toHaveLength(4);

        // Q3 is a loaded column: its filing and element, no request.
        fireEvent.click(openBtns[3]);

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-highlight", "f-56");

        // No request: every caller of the lookup (the operand's and the period filing's dialog) idles.
        expect(vi.mocked(useReportedValueLookup).mock.calls.every(([company]) => company === null)).toBe(true);

        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

        cleanup();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_Q4]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Total net sales, Q4 2026" }));

        // The fiscal year is no loaded column: one annual request around its end, then the 10-K at its element.
        fireEvent.click(within(screen.getByTestId("as-reported-explanation")).getAllByRole("button", { name: "Open source value" })[0]);

        expect(vi.mocked(useReportedValueLookup)).toHaveBeenCalledWith("0000320193", { fiscalYearGte: 2025, fiscalYearLte: 2027, period: "annual" }, undefined);

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-highlight", "f-210");
    });

    it("detailed (as reported): a computed Q4 opens its period's filing at the table of its fiscal year, no cell marked", () => {
        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_Q4]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Total net sales, Q4 2026" }));

        // The Source section accession: the 10-K, at the table of the fiscal year it states.
        const sourceButtons = within(screen.getByTestId("as-reported-explanation")).getAllByRole("button", { name: "0000320193-26-000026" });

        fireEvent.click(sourceButtons.at(-1)!);

        const viewer = screen.getByTestId("html-viewer");

        expect(viewer).toHaveAttribute("data-anchor", "f-210");

        expect(viewer).not.toHaveAttribute("data-highlight");

        expect(screen.getByText(/computed by Invinite, not in the filing: its table is marked/u)).toBeInTheDocument();

        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

        cleanup();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_Q4]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Total net sales, Q4 2026" }));

        // The hero's action does the same.
        fireEvent.click(screen.getByRole("button", { name: "Show the table in the filing" }));

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-anchor", "f-210");
    });

    it("detailed (as reported): a computed value with a filing opens it at the top (no element stated)", () => {
        const page = structuredClone(V2_AS_REPORTED_DETAILED);

        page.data[0].statements.income_statement!.facts["us-gaap:NetIncomeLoss"].accession = "0000320193-26-000073";

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[page]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Net income, Q3 2026" }));

        expect(screen.queryByText("In the filing")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "0000320193-26-000073" }));

        expect(screen.getByTestId("html-viewer")).not.toHaveAttribute("data-highlight");

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-url", "https://storage.example/aapl-20260627.htm");
    });

    it("detailed (standardized): the cell hands its filing + element to the explanation, which opens it", () => {
        const onOpen = vi.fn();

        render(<FactExplanationView fact={{ data: V2_FACT, error: null, isLoading: false }} filing={{ elementId: "f-76", onOpen }} formula={null} onOpenFiling={() => undefined} onOpenPlace={() => undefined} places={null} />);

        fireEvent.click(screen.getByRole("button", { name: "Show the value in the filing" }));

        expect(onOpen).toHaveBeenCalledTimes(1);

        cleanup();

        render(<FactExplanationView fact={{ data: V2_FACT, error: null, isLoading: false }} filing={{ elementId: null, onOpen }} formula={null} onOpenFiling={() => undefined} onOpenPlace={() => undefined} places={null} />);

        expect(screen.getByRole("button", { name: "Open the filing" })).toBeInTheDocument();
    });

    it("the highlight is a box-shadow ring in the brand green on the element id (quoted: any id is safe)", () => {
        const style = highlightStyle("f-12\"]x");

        expect(style.startsWith("[id=\"f-12\\\"]x\"]{box-shadow:0 0 0 2px oklch(0.545 0.149 146.3)")).toBe(true);

        expect(style).not.toContain("border:");
    });

    it("a tab change keeps the statement, layout, window and the period as shown; the chart closes", () => {
        const kept = { fyFrom: 2020, layout: "detailed", statement: "balance-sheet" } as const;

        expect(tabSearch({ ...kept, chart: "is_total_revenue" }, "as-reported")).toEqual({ ...kept, chart: undefined, period: undefined, view: "as-reported" });

        // Quarterly (the default) stays quarterly on CAGR, whose default is annual; CAGR's annual stays annual elsewhere.
        expect(tabSearch({ view: "ratios" }, "cagr").period).toBe("quarterly");

        expect(tabSearch({ view: "cagr" }, "standardized")).toEqual({ chart: undefined, period: "annual", view: undefined });

        expect(tabSearch({ period: "ttm", view: "as-reported" }, "standardized").period).toBe("ttm");

        // Explicit period=quarterly persists between statement bases while omitted defaults remain undefined.
        expect(tabSearch({ period: "quarterly" }, "as-reported")).toEqual({ chart: undefined, period: "quarterly", view: "as-reported" });

        expect(tabSearch({ period: "quarterly", view: "as-reported" }, "standardized")).toEqual({ chart: undefined, period: "quarterly", view: undefined });

        expect(tabSearch({ view: "as-reported" }, "standardized")).toEqual({ chart: undefined, period: undefined, view: undefined });
    });

    it("FinancialsStatementsView renders optional emptyContent only on genuine non-paginated empty responses and preserves error/readiness priority", () => {
        const emptyPage: V2StatementsResponse = {
            ...V2_STANDARDIZED,
            data: [],
            has_more: false,
            meta: { coverage: { state: "complete" } },
            next_cursor: null,
        };

        const customEmpty = <div data-testid="custom-empty">Custom empty notice</div>;

        const { rerender } = render(
            <FinancialsStatementsView
                {...list}
                basis="standardized"
                emptyContent={customEmpty}
                pages={[emptyPage]}
                statement="income-statement"
                view="summary"
            />,
        );

        expect(screen.getByTestId("custom-empty")).toBeInTheDocument();

        // Default text preserved when emptyContent is omitted.
        rerender(
            <FinancialsStatementsView
                {...list}
                basis="standardized"
                pages={[emptyPage]}
                statement="income-statement"
                view="summary"
            />,
        );

        expect(screen.getByText("No financial data available.")).toBeInTheDocument();

        // Pending coverage takes priority over emptyContent.
        rerender(
            <FinancialsStatementsView
                {...list}
                basis="standardized"
                emptyContent={customEmpty}
                pages={[V2_STANDARDIZED_PENDING]}
                statement="income-statement"
                view="summary"
            />,
        );

        expect(screen.queryByTestId("custom-empty")).toBeNull();

        expect(screen.getByText(/Statements are being prepared/i)).toBeInTheDocument();

        // Error takes priority over emptyContent.
        rerender(
            <FinancialsStatementsView
                {...list}
                basis="standardized"
                emptyContent={customEmpty}
                error={problem(403, "plan_required", "PRO")}
                pages={[]}
                statement="income-statement"
                view="summary"
            />,
        );

        expect(screen.queryByTestId("custom-empty")).toBeNull();

        expect(screen.getByText("Your plan does not include this view")).toBeInTheDocument();
    });

    it("presentation (as reported): the filer's tree with its total (`is_total`)", () => {
        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_PRESENTATION]} statement="income-statement" view="presentation" />);

        expect(screen.getByText("Total net sales")).toHaveClass("font-semibold");

        expect(screen.getByText("Products")).toBeInTheDocument();

        expect(screen.getByText("Services")).toBeInTheDocument();
    });

    it("presentation (standardized, collapsible): the tree toggle is named after its row and states its state (F102)", () => {
        render(<FinancialsStatementsView {...list} basis="standardized" pages={[V2_AS_REPORTED_PRESENTATION as never]} statement="income-statement" view="presentation" />);

        const toggle = screen.getByRole("button", { name: /^(Expand|Collapse) Total net sales$/ });

        const expanded = toggle.getAttribute("aria-expanded");

        expect(expanded === "true" || expanded === "false").toBe(true);

        fireEvent.click(toggle);

        expect(toggle).toHaveAttribute("aria-expanded", expanded === "true" ? "false" : "true");
    });

    it("presentation: a newest period without a filed tree (an as-reported Q4) still shows the older periods' tree (F037)", () => {
        const filed = V2_AS_REPORTED_PRESENTATION.data[0];

        const q4 = { ...filed, fiscal_quarter: 4, statements: { income_statement: { facts: [] } } };

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[{ ...V2_AS_REPORTED_PRESENTATION, data: [q4, filed] }]} statement="income-statement" view="presentation" />);

        expect(screen.getByText("Total net sales")).toBeInTheDocument();

        expect(screen.getByText("Products")).toBeInTheDocument();
    });

    it("pending coverage: the statements-are-being-prepared notice, never 'No financial data'", () => {
        render(<FinancialsStatementsView {...list} basis="standardized" pages={[V2_STANDARDIZED_PENDING]} statement="income-statement" view="summary" />);

        expect(screen.getByText("Statements are being prepared — asked again in 30 s")).toBeInTheDocument();

        expect(screen.queryByText("No financial data available.")).toBeNull();
    });

    it("a statement the loaded periods do not state is a genuine empty for a complete answer", () => {
        render(<FinancialsStatementsView {...list} basis="standardized" pages={[V2_STANDARDIZED]} statement="balance-sheet" view="summary" />);

        expect(screen.getByText("No financial data available.")).toBeInTheDocument();
    });

    it("the plan gate of a PRO view (403 plan_required) and 404 not_covered are states, no table", () => {
        const { unmount } = render(
            <FinancialsStatementsView
                {...list}
                basis="standardized"
                error={problem(403, "plan_required", "This view needs the PRO plan")}
                pages={[]}
                statement="income-statement"
                view="presentation"
            />,
        );

        expect(screen.getByText("Your plan does not include this view")).toBeInTheDocument();

        expect(screen.getByText("This view needs the PRO plan")).toBeInTheDocument();

        unmount();

        render(
            <FinancialsStatementsView
                {...list}
                basis="standardized"
                error={problem(404, "not_covered", "No statements are stored for this company")}
                pages={[]}
                statement="income-statement"
                view="summary"
            />,
        );

        expect(screen.getByText("No data for this company")).toBeInTheDocument();

        expect(screen.queryByRole("table")).toBeNull();
    });

    it("any other problem shows its detail, code and request id", () => {
        const error = new ApiRequestError(500, { error: "internal_error", message: "Something broke", requestId: "req_123" });

        render(<FinancialsStatementsView {...list} basis="standardized" error={error} pages={[]} statement="income-statement" view="summary" />);

        expect(screen.getByText("Something broke")).toBeInTheDocument();

        expect(screen.getByTestId("problem-details")).toHaveTextContent("internal_errorRequest idreq_123");
    });

    it("a complete page with more pages after it is no genuine empty yet", () => {
        render(<FinancialsStatementsView {...list} basis="standardized" hasNextPage pages={[V2_STANDARDIZED]} statement="balance-sheet" view="summary" />);

        expect(screen.queryByText("No financial data available.")).toBeNull();

        expect(screen.getByRole("button", { name: /Load older periods/ })).toBeInTheDocument();
    });
});

describe("Preliminary periods and filed values (Data API 11.2)", () => {
    it("a preliminary period carries its badge in the header; its tooltip says so", () => {
        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_SUMMARY]} statement="income-statement" view="summary" />);

        const q4 = screen.getByText("Q4 2026").closest("th")!;

        expect(within(q4).getByTestId("preliminary-badge")).toHaveTextContent("Preliminary");

        expect(q4.getAttribute("title")).toContain("preliminary: earnings release figures");

        expect(within(screen.getByText("Q3 2026").closest("th")!).queryByTestId("preliminary-badge")).toBeNull();
    });

    it("a new 10-Q before its full calculation is preliminary too, but never an earnings release", () => {
        const page = structuredClone(V2_AS_REPORTED_SUMMARY);

        const [newest] = page.data;

        newest.source = { ...newest.source, form: "10-Q", is_preliminary: true };

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[page]} statement="income-statement" view="summary" />);

        const q4 = screen.getByText("Q4 2026").closest("th")!;

        const badge = within(q4).getByTestId("preliminary-badge");

        for (const text of [badge.getAttribute("title"), q4.getAttribute("title")]) {
            expect(text).toMatch(/figures from the filed 10-Q \/ 10-K/u);

            expect(text).not.toContain("earnings release");
        }
    });

    it("as-reported summary: a filed value opens its filed values for the column's period; a computed one does not", () => {
        vi.mocked(useFinancialVintages).mockClear();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_SUMMARY]} statement="income-statement" view="summary" />);

        expect(screen.getByTestId("explain-hint")).toHaveTextContent("Click a reported value");

        // The derived net income is no button.
        expect(screen.queryByRole("button", { name: /Filed values of us-gaap:NetIncomeLoss/ })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Filed values of us-gaap:Revenues, Q3 2026" }));

        expect(useFinancialVintages).toHaveBeenLastCalledWith(expect.objectContaining({ company: "0000320193", concept: "us-gaap:Revenues", periodEnd: "2026-06-27", periodStart: "2026-03-29" }));

        const table = screen.getByTestId("filed-values");

        const rows = within(table).getAllByRole("row").slice(1);

        expect(rows).toHaveLength(3);

        // The original, a repeat, then the restatement the statements serve today.
        expect(within(rows[0]).queryByText("Restated")).toBeNull();

        expect(within(rows[1]).queryByText("Restated")).toBeNull();

        expect(within(rows[2]).getByText("Restated")).toBeInTheDocument();

        expect(within(rows[2]).getByText("Served")).toBeInTheDocument();

        expect(within(rows[0]).getByRole("link", { name: "0000320193-26-000073" })).toHaveAttribute("href", expect.stringContaining("/filings/$accession"));
    });

    it("balance sheet: an instant's filed values are asked by the period's end alone (no period_start)", () => {
        vi.mocked(useFinancialVintages).mockClear();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_BALANCE_SHEET]} statement="balance-sheet" view="summary" />);

        fireEvent.click(screen.getByRole("button", { name: "Filed values of us-gaap:Assets, Q3 2026" }));

        expect(useFinancialVintages).toHaveBeenLastCalledWith(expect.objectContaining({ concept: "us-gaap:Assets", periodEnd: "2026-06-27", periodStart: null }));
    });

    it("standardized summary values (no concept) offer no filed values", () => {
        render(<FinancialsStatementsView {...list} basis="standardized" pages={[V2_STANDARDIZED]} statement="income-statement" view="summary" />);

        expect(screen.queryByRole("button", { name: /^Filed values of / })).toBeNull();
    });

    it("as-reported detailed: a filed value's explanation asks its filed values on a click; a computed one has none", () => {
        vi.mocked(useFinancialVintages).mockClear();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_DETAILED]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Revenues, Q3 2026" }));

        const filed = screen.getByTestId("as-reported-explanation");

        expect(within(filed).queryByTestId("filed-values")).toBeNull();

        expect(useFinancialVintages).not.toHaveBeenCalledWith(expect.objectContaining({ concept: "us-gaap:Revenues" }));

        fireEvent.click(within(filed).getByRole("button", { name: "Show filed values" }));

        expect(useFinancialVintages).toHaveBeenLastCalledWith(expect.objectContaining({ concept: "us-gaap:Revenues", periodEnd: "2026-06-27" }));

        expect(within(filed).getByTestId("filed-values")).toBeInTheDocument();

        cleanup();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_DETAILED]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Net income, Q3 2026" }));

        expect(within(screen.getByTestId("as-reported-explanation")).queryByRole("button", { name: "Show filed values" })).toBeNull();
    });
});

describe("Statement adapters", () => {
    it("period labels: distinguish annual, quarterly, YTD H1, 9M, TTM, and short periods", () => {
        expect(periodLabel({ fiscal_quarter: 4, fiscal_year: 2025, period: "annual" })).toBe("2025");

        expect(periodLabel({ fiscal_quarter: 4, fiscal_year: 2025, period: "ttm" })).toBe("TTM Q4 2025");

        expect(periodLabel({ fiscal_quarter: 2, fiscal_year: 2025, period: "ytd" })).toBe("YTD H1 2025");

        expect(periodLabel({ fiscal_quarter: 3, fiscal_year: 2025, period: "ytd" })).toBe("9M 2025");
    });

    it("statement lines keep the newest period's order and leave missing cells undefined", () => {
        const lines = statementLines(V2_STANDARDIZED.data, "income-statement", true);

        expect(lines.map(line => line.id)).toEqual(["is_net_income", "is_total_revenue"]);

        expect(lines[0].values[1]).toBeUndefined();

        expect(lines[1].values.map(cell => cell?.value)).toEqual([94_036_000_000, 95_359_000_000]);
    });

    it("statement lines skip a fact of an unexpected shape instead of crashing", () => {
        const okFact = { currency: "USD", proof_status: "complete", quality: "reported", reason_codes: [], scale: 0, source_kind: "xbrl", unit: "usd", unit_kind: "money", value: 5 };

        const row = { ...V2_STANDARDIZED.data[0], statements: { income_statement: { facts: { is_bad: null, is_ok: okFact } } } };

        const lines = statementLines([row] as unknown as typeof V2_STANDARDIZED.data, "income-statement", true);

        expect(lines.map(line => line.id)).toEqual(["is_ok"]);
    });

    it("presentation tree rows read `is_total` (v1 `isTotal`) and a standardized node by `metric_id`", () => {
        const out: Parameters<typeof buildTreeRows>[3] = [];

        buildTreeRows(addFactTypes(V2_AS_REPORTED_PRESENTATION.data[0].statements.income_statement!.facts), 0, null, out);

        expect(out.map(row => [row.metricId, row.isTotal, row.depth])).toEqual([
            ["us-gaap:Revenues", true, 0],
            ["us-gaap:ProductRevenue", false, 1],
            ["us-gaap:ServiceRevenue", false, 1],
        ]);

        const standardized: typeof out = [];

        buildTreeRows(addFactTypes([stdNode("is_gross_profit", 5, [stdNode("is_cost_of_revenue", 2)])]), 0, null, standardized);

        expect(standardized.map(row => [row.metricId, row.label, row.parentId])).toEqual([
            ["is_gross_profit", "Gross Profit", null],
            ["is_cost_of_revenue", "Cost of Revenue", "is_gross_profit"],
        ]);
    });

    it("completePeriodsOnly drops the last (maybe partial) period while more pages exist", () => {
        expect(completePeriodsOnly(V2_GROWTH.data, true).map(periodLabel)).toEqual(["Q3 2026", "Q3 2026"]);

        expect(completePeriodsOnly(V2_GROWTH.data, false)).toHaveLength(3);

        expect(completePeriodsOnly(V2_GROWTH.data.slice(0, 2), true)).toHaveLength(2);
    });
});

describe("Metrics (`/v1/metrics/*`, `/v1/segments`)", () => {
    it("ratios: one line per metric × category (leverage = v1 solvency), `_pct` as a percent", () => {
        expect(ratioRows(V2_RATIOS.data).map(row => [row.group, row.label])).toEqual([
            // `formatMetricId` drops the first word (the statement prefix of a standardized id), as on v1.
            ["Margin Pct", "Profitability"],
            ["To Equity", "Leverage"],
        ]);

        render(<RatiosView {...list} pages={[V2_RATIOS]} />);

        expect(screen.getByText("Leverage")).toBeInTheDocument();

        expect(screen.getByText("46.90%")).toBeInTheDocument();

        // The chart button names the metric with its category, never the category alone ("Chart Leverage", F099).
        expect(screen.getByRole("button", { name: "Chart To Equity · Leverage" })).toBeInTheDocument();

        expect(screen.queryByRole("button", { name: "Chart Leverage" })).toBeNull();
    });

    it("ratios: pending coverage is the metrics-being-prepared notice", () => {
        render(<RatiosView {...list} pages={[{ ...V2_RATIOS, data: [], meta: { coverage: { state: "pending" } } }]} />);

        expect(screen.getByText("Metrics are being prepared — asked again in 30 s")).toBeInTheDocument();

        expect(screen.queryByText("No financial data available.")).toBeNull();
    });

    it("growth: one line per basis × metric; the half-loaded last period waits for the next page", () => {
        render(<GrowthView {...list} hasNextPage pages={[V2_GROWTH]} />);

        expect(screen.getByText("Total Revenue (YoY)")).toBeInTheDocument();

        expect(screen.getByText("Total Revenue (QoQ)")).toBeInTheDocument();

        // v2 serves growth as a fraction (0.096 = 9.6 %)
        expect(screen.getByText("9.60%")).toBeInTheDocument();

        expect(screen.getByText("-1.40%")).toBeInTheDocument();

        expect(screen.getByText("Q3 2026")).toBeInTheDocument();

        expect(screen.queryByText("Q2 2026")).toBeNull();

        expect(screen.getByRole("button", { name: /Load older periods/ })).toBeInTheDocument();
    });

    it("CAGR: one line per metric × horizon, the longest horizon first", () => {
        expect(cagrRows(V2_CAGR.data).map(row => row.label)).toEqual(["Total Revenue (10Y CAGR)", "Total Revenue (3Y CAGR)"]);

        render(<CagrView {...list} pages={[V2_CAGR]} />);

        expect(screen.getByText("2025")).toBeInTheDocument();
    });

    it("CAGR: outcomes keep unavailable metrics and legacy numbers on separate rails", () => {
        const rows = cagrRows(V2_CAGR_CALCULATIONS.data);

        expect(rows).toHaveLength(12);

        expect(rows.find(row => row.metricId === "computed_negative")?.values["2025"]).toBe(-0.1);

        expect(rows.find(row => row.metricId === "computed_zero")?.values["2025"]).toBe(0);

        expect(rows.find(row => row.metricId === "legacy")?.values["2025"]).toBe(-0.05);

        expect(rows.find(row => row.metricId === "zero")?.values["2025"]).toBeUndefined();

        render(<CagrView {...list} pages={[V2_CAGR_CALCULATIONS]} />);

        expect(screen.getByText("Data missing")).toBeInTheDocument();

        expect(screen.getByText("− → +")).toBeInTheDocument();

        expect(screen.getByText("+ → −")).toBeInTheDocument();

        expect(screen.queryByText("No financial data available.")).toBeNull();
    });

    it("CAGR: status-only years and distinct fiscal anchors survive complete-period paging", () => {
        const period = V2_CAGR_CALCULATIONS.data[0];

        const rows = [
            { ...period, calculations: { zero: period.calculations!.zero }, facts: {}, fiscal_quarter: 4, fiscal_year: 2025 },
            { ...period, calculations: { zero: period.calculations!.zero }, facts: {}, fiscal_quarter: 3, fiscal_year: 2025 },
            { ...period, facts: {}, fiscal_year: 2024 },
        ];

        const zeroRow = cagrRows(rows).find(row => row.metricId === "zero");

        expect(Object.keys(zeroRow?.values ?? {}).sort()).toEqual(["2024", "FY2025 Q3", "FY2025 Q4"]);

        expect(completeCagrPeriods(rows, true).map(row => [row.fiscal_year, row.fiscal_quarter])).toEqual([[2025, 4], [2025, 3]]);

        render(<CagrView {...list} pages={[{ ...V2_CAGR_CALCULATIONS, data: rows.slice(0, 2) }]} />);

        expect(screen.getByText("FY2025 Q3")).toBeInTheDocument();

        expect(screen.getAllByRole("columnheader").map(header => header.textContent)).toEqual(["Metric", "FY2025 Q4", "FY2025 Q3"]);

        expect(screen.queryByText("No financial data available.")).toBeNull();
    });

    it("CAGR: explanation activation leaves the row chart closed and the chart button still works", async () => {
        render(<CagrView {...list} pages={[V2_CAGR_CALCULATIONS]} />);

        const explain = screen.getByRole("button", { name: /Missing.*Show calculation explanation/ });

        fireEvent.pointerDown(explain, { pointerType: "touch" });

        fireEvent.click(explain);

        expect(await screen.findByText(/endpoint data is missing/)).toBeInTheDocument();

        expect(screen.queryByRole("dialog", { name: "Missing (5Y CAGR)" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        // A row without a single value has nothing to plot, so it has no chart button; a row with values keeps it.
        expect(screen.queryByRole("button", { name: "Chart Missing (5Y CAGR)" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Chart Zero (5Y CAGR)" }));

        expect(await screen.findByRole("dialog", { name: "Zero (5Y CAGR)" })).toBeInTheDocument();
    });

    it("carries per-key quality, reasons, keyboard labels, numeric export and unentitled 403 through Ratios, Growth and CAGR", async () => {
        // Ratios: calculated (◇) and estimated (≈ with inherited_estimate) + missing quality defaults to null (?)
        const ratioWithMissingKey = {
            ...V2_RATIOS.data[0],
            quality: { gross_margin_pct: "calculated" as const },
            ratios: { leverage: { debt_to_equity: 1.87 }, profitability: { gross_margin_pct: 46.9 } },
        };

        const { container: ratiosContainer, unmount: unmountRatios } = render(
            <RatiosView {...list} pages={[{ ...V2_RATIOS, data: [ratioWithMissingKey, V2_RATIOS.data[1]] }]} />,
        );

        const ratiosLegend = screen.getByTestId("quality-legend");

        expect(ratiosLegend).toHaveTextContent("Calculated");

        expect(ratiosLegend).toHaveTextContent("Estimated");

        expect(ratiosLegend).toHaveTextContent("Unknown quality");

        expect(ratiosContainer.querySelectorAll("[data-quality-marker=\"estimated\"]")).toHaveLength(1);

        expect(ratiosContainer.querySelectorAll("[data-quality-marker=\"unknown\"]")).toHaveLength(1);

        expect(ratiosContainer.textContent).toContain("At least one used operand is estimated");

        // Numeric export preserves raw numbers without marker glyphs.
        const ratiosCsv = toCsv(V2_RATIOS.data);

        expect(ratiosCsv).toContain("47.1");

        expect(ratiosCsv).not.toContain("≈47.1");

        unmountRatios();

        // Growth: calculated (◇) and unknown quality (?) with incomplete_proof reason.
        const { container: growthContainer, unmount: unmountGrowth } = render(
            <GrowthView {...list} hasNextPage={false} pages={[V2_GROWTH]} />,
        );

        expect(screen.getByTestId("quality-legend")).toHaveTextContent("Unknown quality");

        expect(growthContainer.querySelectorAll("[data-quality-marker=\"unknown\"]")).toHaveLength(1);

        expect(growthContainer.textContent).toContain("Evidence for one or more underlying inputs is incomplete");

        const growthCsv = toCsv(V2_GROWTH.data);

        expect(growthCsv).toContain("0.081");

        expect(growthCsv).not.toContain("?0.081");

        unmountGrowth();

        // CAGR: estimated (≈) on 10Y and calculated (◇) on 3Y, plus expanded popover badge & reason codes.
        const { container: cagrContainer, unmount: unmountCagr } = render(
            <CagrView {...list} pages={[V2_CAGR]} />,
        );

        expect(screen.getByTestId("quality-legend")).toHaveTextContent("Estimated");

        expect(cagrContainer.querySelectorAll("[data-quality-marker=\"estimated\"]")).toHaveLength(1);

        expect(cagrContainer.querySelectorAll("[data-quality-marker=\"calculated\"]")).toHaveLength(1);

        unmountCagr();

        const estimatedCagrCalc = {
            ...V2_CAGR_CALCULATIONS,
            data: [{
                ...V2_CAGR_CALCULATIONS.data[0],
                quality: { ...V2_CAGR_CALCULATIONS.data[0].quality, computed_negative: "estimated" as const },
                reason_codes: { ...V2_CAGR_CALCULATIONS.data[0].reason_codes, computed_negative: ["inherited_estimate"] },
            }],
        };

        const { unmount: unmountExpanded } = render(<CagrView {...list} pages={[estimatedCagrCalc]} />);

        const trigger = screen.getByRole("button", { name: /Negative \(5Y CAGR\), 2025, 5-year CAGR: -10\.00% \(Estimated/ });

        fireEvent.click(trigger);

        expect(await screen.findByTestId("cagr-quality-reasons")).toHaveTextContent("inherited_estimate");

        unmountExpanded();

        // Unentitled 403 plan_required renders plan notice without leaking values.
        const forbidden = new ApiRequestError(403, { error: "plan_required", message: "Upgrade plan for ratios" });

        render(<RatiosView {...list} error={forbidden} pages={[]} />);

        expect(screen.getByText("Your plan does not include this view")).toBeInTheDocument();
    });

    it("segments: dimensions in words, the segment picker filters the loaded rows", () => {
        expect(segmentLines(V2_SEGMENTS.data).map(line => [line.segmentId, line.details, Object.keys(line.values)])).toEqual([
            ["seg_revenue_business_segment", "Americas", ["Q3 2026"]],
            ["seg_revenue_product", "IPhone", ["Q3 2026", "Q2 2026"]],
        ]);

        const { unmount } = render(<SegmentsView {...list} pages={[V2_SEGMENTS]} segmentId="seg_revenue_product" />);

        expect(screen.getByText("Revenue Product · IPhone")).toBeInTheDocument();

        expect(screen.queryByText(/Americas/)).toBeNull();

        unmount();

        render(<SegmentsView {...list} hasNextPage pages={[V2_SEGMENTS]} segmentId="seg_revenue_geographic" />);

        expect(screen.getByText(/None of the loaded segment rows match this segment/)).toBeInTheDocument();
    });
});

describe("Point in time (`as_of`, `filing`, `meta.point_in_time`)", () => {
    it("the banner names the selector and goes back to the current renderings; a current answer shows none", () => {
        const onClear = vi.fn();

        const { rerender } = render(<PointInTimeBanner onClear={onClear} pointInTime={V2_STANDARDIZED_AS_OF.meta.point_in_time} />);

        expect(screen.getByTestId("point-in-time-banner")).toHaveTextContent("Point in time: as filed on or before May 1, 2026");

        fireEvent.click(screen.getByRole("button", { name: "Back to current" }));

        expect(onClear).toHaveBeenCalledTimes(1);

        rerender(<PointInTimeBanner onClear={onClear} pointInTime={{ as_of: null, filing: "0000320193-26-000052" }} />);

        expect(screen.getByTestId("point-in-time-banner")).toHaveTextContent("as rendered by filing 0000320193-26-000052");

        rerender(<PointInTimeBanner onClear={onClear} pointInTime={{ as_of: null, filing: null }} />);

        expect(screen.queryByTestId("point-in-time-banner")).toBeNull();

        rerender(<PointInTimeBanner onClear={onClear} pointInTime={null} />);

        expect(screen.queryByTestId("point-in-time-banner")).toBeNull();
    });

    it("uses only verified rendering identity, preserves order and never synthesizes missing selections", () => {
        const duplicatePage = { ...FINANCIAL_FILINGS, data: [FINANCIAL_FILINGS.data[0]] };

        const choices = filingChoices([FINANCIAL_FILINGS, duplicatePage]);

        expect(choices.map(choice => choice.accession)).toEqual(["rendering-B", "rendering-A"]);

        expect(choices[0]?.label).toContain("10-K/A");

        expect(choices[1]?.label).not.toContain("null");

        expect(filingChoices([])).toEqual([]);
    });

    it("loads scoped inventory independently on a direct entry or date/selection change", () => {
        vi.mocked(useFinancialStatementFilings).mockReturnValue({ complete: true, data: { pageParams: [null], pages: [FINANCIAL_FILINGS] }, error: null, isLoading: false, refetch: vi.fn() } as unknown as ReturnType<typeof useFinancialStatementFilings>);

        const scope = { basis: "as_reported" as const, company: "AAPL", period: "quarterly" as const, statement: "income-statement" as const };

        const { rerender } = render(<CompanyPointInTimeControls {...scope} asOf={undefined} filing="rendering-A" onChange={vi.fn()} />);

        expect(useFinancialStatementFilings).toHaveBeenLastCalledWith({ ...scope, enabled: true, statement: [scope.statement] });

        expect(screen.getByRole("button", { name: "From filing" })).toHaveTextContent("rendering-A");

        rerender(<CompanyPointInTimeControls {...scope} asOf="2020-01-01" filing={undefined} onChange={vi.fn()} />);

        expect(useFinancialStatementFilings).toHaveBeenLastCalledWith({ ...scope, enabled: true, statement: [scope.statement] });
    });

    it("keeps over200 choices reachable with bounded searchable picker pages and selects accession unchanged", async () => {
        const onChange = vi.fn();

        const choices = Array.from({ length: 220 }, (_, i) => ({ accession: `rendering-${i}`, label: `10-K · rendering-${i}` }));

        render(<PointInTimeControls asOf={undefined} choices={choices} filing={undefined} onChange={onChange} />);

        fireEvent.click(screen.getByRole("button", { name: "From filing" }));

        await waitFor(() => expect(screen.getByLabelText("Search rendering choices")).toBeInTheDocument());

        expect(screen.getAllByRole("button").length).toBeLessThan(50);

        fireEvent.click(screen.getByRole("button", { name: "Next choices" }));

        expect(screen.getByRole("button", { name: "10-K · rendering-40" })).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText("Search rendering choices"), { target: { value: "rendering-219" } });

        const finalChoice = screen.getByRole("button", { name: "10-K · rendering-219" });

        const latest = screen.getByRole("button", { name: "Latest filings" });

        latest.focus();

        fireEvent.keyDown(latest, { key: "End" });

        expect(finalChoice).toHaveFocus();

        fireEvent.click(finalChoice);

        expect(onChange).toHaveBeenCalledExactlyOnceWith({ asOf: undefined, filing: "rendering-219" });
    });

    it("shows unverified selection separately and leaves reset explicit", async () => {
        const onChange = vi.fn();

        render(<PointInTimeControls asOf={undefined} choices={[]} filing="removed-A" onChange={onChange} />);

        expect(screen.getByRole("button", { name: "From filing" })).toHaveTextContent("unverified");

        fireEvent.click(screen.getByRole("button", { name: "From filing" }));

        await waitFor(() => expect(screen.getByRole("button", { name: "Latest filings" })).toBeInTheDocument());

        expect(screen.queryByRole("button", { name: "removed-A" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Latest filings" }));

        expect(onChange).toHaveBeenCalledWith({ asOf: undefined, filing: undefined });
    });

    it.each([
        ["pending", "first page"],
        ["partial", "first page"],
        ["pending", "later page"],
        ["partial", "later page"],
    ] as const)("shows %s coverage on the %s honestly and offers explicit refresh", (state, position) => {
        const refetch = vi.fn();

        const page = { ...FINANCIAL_FILINGS, data: [], meta: { coverage: { state } } };

        const pages = position === "later page"
            ? [{ ...FINANCIAL_FILINGS, data: [], has_more: true, meta: {}, next_cursor: "coverage" }, page]
            : [page];

        vi.mocked(useFinancialStatementFilings).mockReturnValue({ complete: false, data: { pageParams: pages.map((_, index) => index === 0 ? null : "coverage"), pages }, error: null, isFetching: false, isLoading: false, refetch } as unknown as ReturnType<typeof useFinancialStatementFilings>);

        render(<CompanyPointInTimeControls asOf={undefined} basis="standardized" company="AAPL" filing={undefined} onChange={vi.fn()} period="quarterly" statement="income-statement" />);

        expect(screen.getByText(`Rendering coverage is ${state}; choices may be incomplete`)).toBeInTheDocument();

        expect(screen.queryByText("No stored renderings for this Financials scope.")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Refresh rendering list" }));

        expect(refetch).toHaveBeenCalledOnce();
    });

    it("distinguishes complete empty inventory from errors and exposes protocol restart", () => {
        const restart = vi.fn();

        const scope = { asOf: undefined, basis: "standardized" as const, company: "AAPL", filing: undefined, onChange: vi.fn(), period: "quarterly" as const, statement: "income-statement" as const };

        vi.mocked(useFinancialStatementFilings).mockReturnValue({ complete: true, data: { pageParams: [null], pages: [{ ...FINANCIAL_FILINGS, data: [] }] }, error: null, isLoading: false } as unknown as ReturnType<typeof useFinancialStatementFilings>);

        const { rerender } = render(<CompanyPointInTimeControls {...scope} />);

        expect(screen.getByText("No stored renderings for this Financials scope.")).toBeInTheDocument();

        vi.mocked(useFinancialStatementFilings).mockReturnValue({ complete: false, data: { pageParams: [null], pages: [FINANCIAL_FILINGS] }, error: null, isLoading: false, protocolError: "Broken chain", restart } as unknown as ReturnType<typeof useFinancialStatementFilings>);

        rerender(<CompanyPointInTimeControls {...scope} />);

        expect(screen.queryByText("No stored renderings for this Financials scope.")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Restart rendering list" }));

        expect(restart).toHaveBeenCalledOnce();
    });

    it("an as-of day clears a pinned filing (the two exclude each other)", () => {
        const onChange = vi.fn();

        render(<PointInTimeControls asOf={undefined} choices={[]} filing="0000320193-26-000052" onChange={onChange} />);

        fireEvent.change(screen.getByLabelText("As of"), { target: { value: "2026-05-01" } });

        expect(onChange).not.toHaveBeenCalled();

        fireEvent.blur(screen.getByLabelText("As of"));

        expect(onChange).toHaveBeenCalledWith({ asOf: "2026-05-01", filing: undefined });
    });

    it("the URL state: a typed `?horizon=5` (a number) and the select's \"5\" both read; bad values drop", () => {
        expect(financialsSearchSchema.parse({ fyFrom: "2021", horizon: 5 })).toMatchObject({ fyFrom: 2021, horizon: "5" });

        expect(financialsSearchSchema.parse({ asOf: "2026-13", filing: "nope", horizon: "7" })).toMatchObject({ asOf: undefined, filing: undefined, horizon: undefined });
    });

    it("fiscal years stay local until blur and reject incomplete years", () => {
        const onChange = vi.fn();

        render(<FiscalYearRange from={undefined} onChange={onChange} to={2026} />);

        const input = screen.getByLabelText("Fiscal year from");

        fireEvent.change(input, { target: { value: "20" } });

        fireEvent.blur(input);

        expect(onChange).not.toHaveBeenCalled();

        fireEvent.change(input, { target: { value: "2024" } });

        expect(onChange).not.toHaveBeenCalled();

        fireEvent.blur(input);

        expect(onChange).toHaveBeenCalledExactlyOnceWith({ fyFrom: 2024, fyTo: 2026 });
    });

    it("fiscal years: only a four-digit year in the API's window", () => {
        expect(parseFiscalYear("2024")).toBe(2024);

        expect(parseFiscalYear(" 2024 ")).toBe(2024);

        expect(parseFiscalYear("20")).toBeNull();

        expect(parseFiscalYear("1800")).toBeNull();
    });
});

describe("Explain this number (`/v1/facts/{fact_id}`, `/v1/fact-places`)", () => {
    function loaded<T>(data: T) {
        return { data, error: null, isLoading: false };
    }

    it("a standardized detailed value is a button: it opens the explanation, not the chart", () => {
        render(
            <FinancialsStatementsView
                {...list}
                basis="standardized"
                pages={[V2_STANDARDIZED_DETAILED]}
                statement="income-statement"
                view="detailed"
            />,
        );

        expect(screen.getByTestId("explain-hint")).toHaveTextContent("Click a value to inspect its quality");

        fireEvent.click(screen.getByRole("button", { name: "Explain Total Revenue, Q3 2026" }));

        expect(screen.getByRole("dialog", { name: "Explain this number" })).toBeInTheDocument();

        expect(screen.queryByRole("dialog", { name: /Total Revenue$/ })).toBeNull();
    });

    it("a summary value has no fact id: no button, the hint names the Detailed view", () => {
        render(<FinancialsStatementsView {...list} basis="standardized" pages={[V2_STANDARDIZED]} statement="income-statement" view="summary" />);

        expect(screen.queryByRole("button", { name: /^Explain / })).toBeNull();

        expect(screen.getByTestId("explain-hint")).toHaveTextContent("switch to Detailed for full formula breakdowns");
    });

    it("the model reads the free-JSON rule and source facts (raw value as a string, the period from its dates)", () => {
        const model = factExplanationModel(V2_FACT);

        expect(model.metricName).toBe("Total Revenue");

        expect(model.rule).toMatchObject({ alias: "us_gaap:RevenueFromContractWithCustomerExcludingAssessedTax", formula: null, kind: "alias" });

        expect(model.sources).toEqual([{
            accession: "0000320193-26-000073",
            anchor: "f-76",
            basis: "receipt",
            concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
            period: "Mar 29, 2026 – Jun 27, 2026",
            segment: null,
            value: 94_036_000_000,
        }]);

        expect(factExplanationModel({ ...V2_FACT, rule: "unexpected", source_facts: [42] } as never).sources[0]).toMatchObject({ concept: "—", value: null });
    });

    it("a canonical calculated fact: renders FormulaBreakdown with exact numeric substitution, day counts, and source filings", () => {
        const fy = "320193|RevenueFromContractWithCustomerExcludingAssessedTax|2025-09-28T00:00:00|2026-09-26T00:00:00|-|-";

        const q1 = "320193|RevenueFromContractWithCustomerExcludingAssessedTax|2025-09-28T00:00:00|2025-12-27T00:00:00|-|-";

        const calculated = {
            ...V2_FACT,
            formula: {
                currency: "USD",
                expression: { args: [{ ref: "fy" }, { ref: "q1" }], op: "subtract" as const },
                method: "additive_residual",
                operands: [
                    {
                        accession: "0000320193-26-000026",
                        coefficient: "1",
                        contribution: "478834000000",
                        currency: "USD",
                        effective_date: null,
                        form: "10-K",
                        issuer_cik: "320193",
                        normalized_value: "478834000000",
                        period: { days: 364, end_date: "2026-09-26", start_date: "2025-09-28" },
                        precision: -6,
                        quality: "reported" as const,
                        raw_value: "478834000000",
                        ref: "fy",
                        scale: 6,
                        sign_adjustment: "1",
                        source_cell: null,
                        source_id: fy,
                        source_kind: "xbrl" as const,
                        split_adjustment: "1",
                        unit: "usd",
                        unit_kind: "money" as const,
                    },
                    {
                        accession: "0000320193-26-000006",
                        coefficient: "-1",
                        contribution: "-143756000000",
                        currency: "USD",
                        effective_date: null,
                        form: "10-Q",
                        issuer_cik: "320193",
                        normalized_value: "143756000000",
                        period: { days: 91, end_date: "2025-12-27", start_date: "2025-09-28" },
                        precision: -6,
                        quality: "reported" as const,
                        raw_value: "143756000000",
                        ref: "q1",
                        scale: 6,
                        sign_adjustment: "1",
                        source_cell: null,
                        source_id: q1,
                        source_kind: "xbrl" as const,
                        split_adjustment: "1",
                        unit: "usd",
                        unit_kind: "money" as const,
                    },
                ],
                proof_status: "complete" as const,
                quality: "calculated" as const,
                reason_codes: [],
                result: "335078000000",
                rounding: { mode: "ROUND_HALF_EVEN" as const, scale: 0 },
                scale: 6,
                source_kind: "calculation" as const,
                target: { days: 273, end_date: "2026-09-26", start_date: "2025-12-28" },
                uncertainty: { disclosed_precision: -6, half_ulp_bound: null, method: null },
                unit: "usd",
                unit_kind: "money" as const,
                version: 1 as const,
            },
            proof_status: "complete" as const,
            quality: "calculated" as const,
            source_kind: "calculation" as const,
            value: 335_078_000_000,
        };

        const model = factExplanationModel(calculated);

        expect(model.operands).toHaveLength(2);

        expect(model.operands[0]?.days).toBe(364);

        expect(model.operands[0]?.valueRef).toMatchObject({ concept: "RevenueFromContractWithCustomerExcludingAssessedTax", end: "2026-09-26", instant: null, start: "2025-09-28" });

        expect(factIdText("not|a fact id")).toBeNull();

        render(<FactExplanationView fact={loaded(calculated)} onOpenFiling={() => undefined} onOpenPlace={() => undefined} places={loaded(V2_FACT_PLACES)} />);

        const view = screen.getByTestId("fact-explanation");

        expect(view).not.toHaveTextContent("2025-09-28T00:00:00");

        expect(view).toHaveTextContent("478,834,000,000");

        expect(view).toHaveTextContent("143,756,000,000");

        expect(view).toHaveTextContent("335,078,000,000");

        expect(view).toHaveTextContent("364 days");

        expect(view).toHaveTextContent("91 days");
    });

    it("places: placed spots only, one per version × block, the table cell 1-based", () => {
        expect(factPlaceTargets(V2_FACT_PLACES.data)).toEqual([
            { blockId: "b00407", label: "Table row 7, column 4", versionId: "8be0b759-1a9d-5f89-8308-bd86185f5e1f" },
            { blockId: "b00475", label: "Table row 8, column 4", versionId: "8be0b759-1a9d-5f89-8308-bd86185f5e1f" },
        ]);
    });

    it("the view: rule, the reported formula text, the source filing (documents + EDGAR) and Show in filing", () => {
        const onOpenFiling = vi.fn();

        const onOpenPlace = vi.fn();

        render(<FactExplanationView fact={loaded(V2_FACT)} formula={null} onOpenFiling={onOpenFiling} onOpenPlace={onOpenPlace} places={loaded(V2_FACT_PLACES)} />);

        const view = screen.getByTestId("fact-explanation");

        expect(view).toHaveTextContent("Total Revenue");

        expect(view).toHaveTextContent("94,036,000,000 USD");

        expect(view).toHaveTextContent("None: the value is reported as filed");

        fireEvent.click(screen.getByRole("button", { name: "0000320193-26-000073" }));

        expect(onOpenFiling).toHaveBeenCalledWith("0000320193-26-000073");

        expect(screen.getByRole("link", { name: "EDGAR" })).toHaveAttribute("href", "https://www.sec.gov/Archives/edgar/data/320193/000032019326000073/");

        fireEvent.click(screen.getByRole("button", { name: "Table row 7, column 4" }));

        expect(onOpenPlace).toHaveBeenCalledWith({ blockId: "b00407", label: "Table row 7, column 4", versionId: "8be0b759-1a9d-5f89-8308-bd86185f5e1f" });
    });

    it("a derived value shows its canonical formula proof; the places' plan gate is a notice beside the explanation", () => {
        const proof = {
            currency: "USD",
            expression: { args: [{ ref: "is_revenue_fy" }, { ref: "is_revenue_9m" }], op: "subtract" as const },
            method: "additive_residual",
            operands: [
                {
                    accession: "0000320193-26-000026",
                    coefficient: "1",
                    contribution: "400000000000",
                    currency: "USD",
                    effective_date: null,
                    form: "10-K",
                    issuer_cik: "320193",
                    normalized_value: "400000000000",
                    period: { days: 364, end_date: "2026-09-26", start_date: "2025-09-28" },
                    precision: -6,
                    quality: "reported" as const,
                    raw_value: "400000000000",
                    ref: "is_revenue_fy",
                    scale: 6,
                    sign_adjustment: "1",
                    source_cell: null,
                    source_id: "320193|is_total_revenue|annual|2026|4",
                    source_kind: "xbrl" as const,
                    split_adjustment: "1",
                    unit: "usd",
                    unit_kind: "money" as const,
                },
                {
                    accession: "0000320193-26-000018",
                    coefficient: "-1",
                    contribution: "-305964000000",
                    currency: "USD",
                    effective_date: null,
                    form: "10-Q",
                    issuer_cik: "320193",
                    normalized_value: "305964000000",
                    period: { days: 273, end_date: "2026-06-27", start_date: "2025-09-28" },
                    precision: -6,
                    quality: "reported" as const,
                    raw_value: "305964000000",
                    ref: "is_revenue_9m",
                    scale: 6,
                    sign_adjustment: "1",
                    source_cell: null,
                    source_id: "320193|is_total_revenue|ytd|2026|3",
                    source_kind: "xbrl" as const,
                    split_adjustment: "1",
                    unit: "usd",
                    unit_kind: "money" as const,
                },
            ],
            proof_status: "complete" as const,
            quality: "calculated" as const,
            reason_codes: [],
            result: "94036000000",
            rounding: { mode: "ROUND_HALF_EVEN" as const, scale: 0 },
            scale: 6,
            source_kind: "calculation" as const,
            target: { days: 91, end_date: "2026-09-26", start_date: "2026-06-28" },
            uncertainty: { disclosed_precision: -6, half_ulp_bound: null, method: null },
            unit: "usd",
            unit_kind: "money" as const,
            version: 1 as const,
        };

        render(
            <FactExplanationView
                fact={loaded({ ...V2_FACT, formula: proof, quality: "calculated", source_kind: "calculation" })}
                onOpenFiling={() => undefined}
                onOpenPlace={() => undefined}
                places={{ data: undefined, error: problem(403, "plan_required", "Fact places need the PRO plan."), isLoading: false }}
            />,
        );

        expect(screen.getByTestId("formula-substitution")).toHaveTextContent("400,000,000,000 USD − 305,964,000,000 USD = 94,036,000,000 USD");

        expect(screen.getByText("Your plan does not include this view")).toBeInTheDocument();

        expect(screen.getByTestId("fact-explanation")).toHaveTextContent("Total Revenue");
    });

    it("a plan without fact places: the PRO notice, the explanation still shown", () => {
        render(<FactExplanationView fact={loaded(V2_FACT)} formula={null} onOpenFiling={() => undefined} onOpenPlace={() => undefined} places={null} />);

        expect(screen.getByText("Your plan does not include the places in the filing")).toBeInTheDocument();

        expect(screen.queryByText("No place of this value in a stored document.")).toBeNull();
    });

    it("a failed explanation is its notice", () => {
        render(<FactExplanationView fact={{ data: undefined, error: problem(404, "not_found", "No such fact."), isLoading: false }} formula={null} onOpenFiling={() => undefined} onOpenPlace={() => undefined} places={loaded(V2_FACT_PLACES)} />);

        expect(screen.queryByTestId("fact-explanation")).toBeNull();
    });
});

describe("Detailed segments (`/v1/segments/detailed`) and the metric / axis filters", () => {
    it("one row per segment fact with its concept, caption and filing; the picker filters; export above the table", () => {
        const onOpenFiling = vi.fn();

        const { rerender } = render(<SegmentsDetailedView {...list} hasNextPage onOpenFiling={onOpenFiling} pages={[V2_SEGMENTS_DETAILED]} segmentId="all" ticker="AAPL" />);

        const view = screen.getByTestId("segments-detailed");

        expect(view).toHaveTextContent("iPhone");

        expect(view).toHaveTextContent("us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax");

        expect(within(view).getAllByRole("row")).toHaveLength(1 + 2);

        expect(screen.getByRole("button", { name: /Export/ })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "0000320193-26-000073" }));

        expect(onOpenFiling).toHaveBeenCalledWith("0000320193-26-000073");

        rerender(<SegmentsDetailedView {...list} onOpenFiling={onOpenFiling} pages={[V2_SEGMENTS_DETAILED]} segmentId="seg_revenue_business_segment" ticker="AAPL" />);

        expect(screen.queryByText("iPhone")).toBeNull();
    });

    it("the plan gate of the PRO list is its notice, no table", () => {
        render(<SegmentsDetailedView {...list} error={problem(403, "plan_required", "PRO")} onOpenFiling={() => undefined} pages={[]} segmentId="all" ticker="AAPL" />);

        expect(screen.getByText("Your plan does not include this view")).toBeInTheDocument();

        expect(screen.queryByTestId("segments-detailed")).toBeNull();
    });

    it("metric / axis choices come from the loaded rows, in words; a chosen value the rows lack is kept", () => {
        const options = segmentFilterOptions(V2_SEGMENTS.data, { axis: "us-gaap:SubsegmentsAxis" });

        expect(options.metrics).toEqual([{ label: "Total Revenue", value: "is_total_revenue" }]);

        expect(options.axes.map(axis => axis.value)).toEqual(["srt:ProductOrServiceAxis", "us-gaap:StatementBusinessSegmentsAxis", "us-gaap:SubsegmentsAxis"]);

        expect(options.axes[0].label).toBe("Product Or Service");
    });

    it("two taxonomies' axes of the same name keep their prefix (GOOGL: srt: / us-gaap:StatementGeographicalAxis)", () => {
        const row = (axis: string) => ({ dimensions: [{ axis, member: "x:UsMember" }], metric_id: "is_total_revenue" });

        expect(segmentFilterOptions([row("srt:StatementGeographicalAxis"), row("us-gaap:StatementGeographicalAxis")], {}).axes.map(axis => axis.label))
            .toEqual(["Statement Geographical (srt)", "Statement Geographical (us-gaap)"]);
    });
});

describe("printed statement members", () => {
    const accession = "0000320193-26-000020";

    function click(label: string) {
        fireEvent.click(screen.getByRole("button", { name: label }));
    }

    function closeDialog() {
        fireEvent.click(screen.getByRole("button", { name: "Close" }));
    }

    it("renders AAPL group, member and total rows once, with separate values and collapse controls", () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

        try {
            const page = structuredClone(AAPL_MEMBER_PRESENTATION);

            const older = structuredClone(page.data[0]);

            older.fiscal_quarter = 2;

            older.statements.income_statement?.facts.forEach((group) => {
                group.children = group.children?.filter(child => child.company_label !== "Services");
            });

            page.data.push(older);

            render(<FinancialsStatementsView {...list} basis="as-reported" pages={[page]} statement="income-statement" view="presentation" />);

            const table = screen.getByRole("table");

            const rows = within(table).getAllByRole("row").slice(1);

            expect(rows.map(row => within(row).getAllByRole("cell")[0].textContent.trim())).toEqual([
                "Net sales", "Products", "Services", "Total net sales", "Cost of sales", "Products", "Services", "Total cost of sales",
            ]);

            expect(within(rows[0]).queryByRole("button", { name: /^Explain/ })).toBeNull();

            expect(within(rows[1]).getByRole("button", { name: "Explain Net sales · Products, Q3 2026" })).toHaveTextContent("78,678");

            expect(within(rows[5]).getByRole("button", { name: "Explain Cost of sales · Products, Q3 2026" })).toHaveTextContent("47,153");

            expect(screen.getByRole("button", { name: "Chart Net sales · Products" })).toBeInTheDocument();

            expect(screen.getByRole("button", { name: "Chart Cost of sales · Products" })).toBeInTheDocument();

            click("Chart Net sales · Products");

            expect(screen.getByRole("dialog", { name: "Net sales · Products" })).toBeInTheDocument();

            closeDialog();

            click("Chart Cost of sales · Products");

            expect(screen.getByRole("dialog", { name: "Cost of sales · Products" })).toBeInTheDocument();

            closeDialog();

            expect(within(rows[2]).getAllByRole("cell")[2]).toHaveTextContent("—");

            expect(within(rows[3]).getByRole("button", { name: "Explain Total net sales, Q3 2026" })).toHaveTextContent("109,417");

            click("Collapse Net sales");

            expect(screen.queryByRole("button", { name: "Explain Total net sales, Q3 2026" })).toBeNull();

            click("Expand Net sales");

            expect(screen.getByRole("button", { name: "Explain Total net sales, Q3 2026" })).toBeInTheDocument();

            expect(consoleError.mock.calls.flat().join(" ")).not.toMatch(/same key|unique "key"/i);
        }
        finally {
            consoleError.mockRestore();
        }
    });

    it.each([
        ["presentation", "Net sales · Products", AAPL_MEMBER_PRESENTATION, "f-48", "78,678"],
        ["presentation", "Total net sales", AAPL_MEMBER_PRESENTATION, "f-56", "109,417"],
        ["detailed", "Products", AAPL_MEMBER_DETAILED, "f-48", "78.68"],
    ] as const)("opens the %s %s cell's own filing from both actions without a detailed-period query", (view, caption, page, id, value) => {
        vi.mocked(useAsReportedDetailedPeriod).mockClear();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[page]} statement="income-statement" view={view} />);

        const matches = screen.getAllByRole("button", { name: `Explain ${caption}, Q3 2026` });

        fireEvent.click(matches.find(button => button.textContent.includes(value)) ?? matches[0]);

        const explanation = screen.getByTestId("as-reported-explanation");

        if (caption.endsWith("Products")) expect(within(explanation).getByText("Product")).toBeInTheDocument();

        click("Show the value in the filing");

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-highlight", id);

        closeDialog();

        click(accession);

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-highlight", id);

        expect(vi.mocked(useAsReportedDetailedPeriod).mock.calls.every(([target]) => target === null)).toBe(true);
    });

    it("opens one exact computed period and links its older operand to its own producer-proved filing", () => {
        vi.mocked(useReportedValueLookup).mockClear();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[SYNTHETIC_Q4_MEMBER_PRESENTATION]} reportedScope={{ company: "SYN", filing: "0000000001-26-000002", period: "quarterly", statement: "income-statement" }} statement="income-statement" view="presentation" />);

        click("Explain Products, Q4 2026");

        expect(useAsReportedDetailedPeriod).toHaveBeenCalledWith(expect.objectContaining({
            accession: "0000000001-26-000002",
            company: "SYN",
            filing: "0000000001-26-000002",
            fiscalQuarter: 4,
            fiscalYear: 2026,
        }));

        const breakdown = screen.getByTestId("formula-breakdown");

        expect(screen.getByTestId("formula-substitution")).toHaveTextContent("100 USD − 20 USD − 10 USD = 70 USD");

        expect(breakdown).toHaveTextContent("365 days");

        expect(breakdown).toHaveTextContent("92 days");

        expect(breakdown).toHaveTextContent("90 days");

        const q1Card = screen.getByTestId("operand-card-q1_products");

        expect(q1Card).toHaveTextContent("Table: income_statement_0");

        expect(q1Card).toHaveTextContent("Printed: \"20\"");

        fireEvent.click(within(q1Card).getByRole("button", { name: "Open source value" }));

        expect(screen.getByText(/10-Q · 0000000001-26-000001/)).toBeInTheDocument();

        expect(vi.mocked(useReportedValueLookup).mock.calls.every(([company]) => company === null)).toBe(true);

        closeDialog();

        const periodFilingButtons = screen.getAllByRole("button", { name: "0000000001-26-000002" });

        fireEvent.click(periodFilingButtons.at(-1)!);

        expect(screen.getByTestId("html-viewer")).not.toHaveAttribute("data-highlight");

        expect(screen.getByTestId("html-viewer")).not.toHaveAttribute("data-anchor");
    });

    it("shows operand split adjustments and unavailable filing sources in the canonical breakdown", () => {
        const row = structuredClone(SYNTHETIC_Q4_MEMBER_DETAILED.data[0]);

        const fact = row.statements.income_statement?.member_facts[0];

        if (!fact?.formula) throw new Error("Missing computed member fixture");

        fact.formula.operands[0].split_adjustment = "4";

        fact.formula.operands[0].normalized_value = "400";

        requestStates.detailRow = row;

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[SYNTHETIC_Q4_MEMBER_PRESENTATION]} statement="income-statement" view="presentation" />);

        click("Explain Products, Q4 2026");

        expect(screen.getByTestId("operand-card-fy_products")).toHaveTextContent("Split × 4");

        expect(screen.getByTestId("operand-card-q2_products")).toHaveTextContent("Filing source unavailable");
    });

    it("keeps the hero and period filing available if the formula is loading or refused", () => {
        requestStates.detailLoading = true;

        const content = <FinancialsStatementsView {...list} basis="as-reported" pages={[SYNTHETIC_Q4_MEMBER_PRESENTATION]} statement="income-statement" view="presentation" />;

        const { rerender } = render(content);

        click("Explain Products, Q4 2026");

        expect(screen.getByRole("status", { name: "Loading formula" })).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "Open the filing" })).toBeInTheDocument();

        requestStates.detailLoading = false;

        requestStates.detailError = problem(403, "plan_required", "This request requires PRO");

        rerender(<FinancialsStatementsView {...list} basis="as-reported" pages={[SYNTHETIC_Q4_MEMBER_PRESENTATION]} statement="income-statement" view="presentation" />);

        expect(screen.getByTestId("as-reported-explanation")).toHaveTextContent("Products");

        expect(screen.getByTestId("as-reported-explanation")).toHaveTextContent("Your plan does not include formula details");

        click("Open the filing");

        expect(screen.getByTestId("html-viewer")).not.toHaveAttribute("data-highlight");
    });

    it("renders an honest top-of-filing action for a filed member with no element and omits multi-axis vintages", () => {
        const page = structuredClone(SYNTHETIC_TWO_AXIS_MEMBER_DETAILED);

        const member = page.data[0].statements.income_statement?.member_facts[0];

        if (!member) throw new Error("Missing synthetic two-axis member");

        member.html_tag_id = null;

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[page]} statement="income-statement" view="detailed" />);

        click("Explain Products, Q3 2026");

        expect(screen.queryByRole("button", { name: "Show filed values" })).toBeNull();

        click("Open the filing");

        expect(screen.getByTestId("html-viewer")).not.toHaveAttribute("data-highlight");

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-url");
    });

    it("opens member vintages across axes, suppresses restatement claims and retains the PRO refusal", () => {
        const page = structuredClone(AAPL_MEMBER_SUMMARY);

        const block = page.data[0].statements.income_statement;

        if (!block) throw new Error("Missing real fixture statement");

        const product = block.member_facts[0];

        block.member_facts.push({
            ...product,
            company_label: "Products (another axis)",
            dimensions: [{ axis: "ext:AlternateAxis", member: "us-gaap:ProductMember" }],
            key: `${product.concept}|ext:AlternateAxis=us-gaap:ProductMember`,
        });

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[page]} statement="income-statement" view="summary" />);

        expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();

        click("Filed values of Products (another axis), Q3 2026");

        expect(screen.getByRole("heading", { name: "Filed values for us-gaap:ProductMember (all axes)" })).toBeInTheDocument();

        expect(useFinancialVintages).toHaveBeenLastCalledWith(expect.objectContaining({ member: "us-gaap:ProductMember" }));

        expect(screen.queryByText("Restated")).toBeNull();

        closeDialog();

        requestStates.vintagesError = problem(403, "plan_required", "This request requires PRO");

        click("Filed values of RevenueFromContractWithCustomerExcludingAssessedTax, Q3 2026");

        expect(screen.getByRole("dialog")).toHaveTextContent("Your plan does not include filed values");
    });

    it.each([
        ["presentation", FVAV_MEMBER_ONLY_PRESENTATION],
        ["detailed", FVAV_MEMBER_ONLY_DETAILED],
        ["summary", FVAV_MEMBER_ONLY_SUMMARY],
    ] as const)("renders FVAV's member-only EPS group in %s: members, no made-up total", (view, page) => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

        try {
            render(<FinancialsStatementsView {...list} basis="as-reported" pages={[page]} statement="income-statement" view={view} />);

            const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);

            const captions = rows.map(row => within(row).getAllByRole("cell")[0].textContent.trim());

            const redeemable = "Basic net income (loss) per share, Class A ordinary shares subject to possible redemption";

            const notRedeemable = "Basic net income (loss) per share, Class A and B ordinary shares not subject to redemption";

            const header = "Basic net income (loss) per share (in Dollars per share)";

            expect(captions.filter(caption => caption.startsWith(redeemable))).toHaveLength(1);

            expect(captions.filter(caption => caption.startsWith(notRedeemable))).toHaveLength(1);

            const memberRows = rows.filter(row => within(row).getAllByRole("cell")[0].textContent.trim().startsWith("Basic net income (loss) per share,"));

            memberRows.forEach(row => expect(within(row).getAllByRole("cell")[1]).toHaveTextContent("-0.01"));

            if (view === "presentation") {
                expect(captions).toHaveLength(4);

                expect(captions[1]).toBe(header);

                const headerCells = within(rows[1]).getAllByRole("cell").slice(1);

                expect(headerCells.every(cell => cell.textContent.trim() === "" || cell.textContent.trim() === "—")).toBe(true);

                expect(within(rows[1]).queryByRole("button", { name: /^Explain/ })).toBeNull();

                expect(screen.getByRole("button", { name: `Collapse ${header}` })).toBeInTheDocument();

                expect(captions.slice(2).every(caption => caption.startsWith("Basic net income (loss) per share,"))).toBe(true);
            }
            else {
                expect(captions).toHaveLength(3);

                expect(captions.some(caption => caption === header || caption === "EarningsPerShareBasic")).toBe(false);
            }

            expect(consoleError.mock.calls.flat().join(" ")).not.toMatch(/same key|unique "key"/i);
        }
        finally {
            consoleError.mockRestore();
        }
    });

    it("round-trips legacy chart keys and opaque member keys longer than 2000 characters", () => {
        const dimensions = Array.from({ length: 16 }, (_, index) => `ext:${"ReportingDimension".repeat(5)}${index}Axis=ext:${"FinancialStatement".repeat(5)}${index}Member`);

        const memberKey = `Revenue#group|${dimensions.join(";")}`;

        expect(memberKey.length).toBeGreaterThan(2000);

        for (const key of ["us-gaap:Revenues", memberKey]) {
            const encoded = new URLSearchParams({ chart: key }).toString();

            const parsed = Object.fromEntries(new URLSearchParams(encoded));

            expect(financialsSearchSchema.parse(parsed).chart).toBe(key);
        }
    });
});

describe("as-reported presentation alignment, printed captions, and zero preservation", () => {
    const [salesGroup, costGroup] = AAPL_MEMBER_PRESENTATION.data[0].statements.income_statement?.facts ?? [];

    function quarterRow(
        year: number,
        quarter: number,
        options: { eps?: { basic: number; diluted: number }; zeroRow?: boolean } = {},
    ) {
        const accession = `0000320193-${String(year).slice(-2)}-00000${quarter}`;

        const epsNode = options.eps
            ? [
                    {
                        children: [
                            {
                                accession,
                                company_label: "Basic",
                                concept: "EarningsPerShareBasic",
                                depth: 1,
                                html_tag_id: `eps-basic-${year}-q${quarter}`,
                                key: "EarningsPerShareBasic",
                                label: "Earnings Per Share, Basic",
                                proof_status: "complete" as const,
                                quality: "reported" as const,
                                source_kind: "xbrl" as const,
                                value: options.eps.basic,
                            },
                            {
                                accession,
                                company_label: "Diluted",
                                concept: "EarningsPerShareDiluted",
                                depth: 1,
                                html_tag_id: `eps-diluted-${year}-q${quarter}`,
                                key: "EarningsPerShareDiluted",
                                label: "Earnings Per Share, Diluted",
                                proof_status: "complete" as const,
                                quality: "reported" as const,
                                source_kind: "xbrl" as const,
                                value: options.eps.diluted,
                            },
                        ],
                        company_label: "Earnings per share:",
                        concept: "EarningsPerShareAbstract",
                        depth: 0,
                        key: "EarningsPerShareAbstract",
                        label: "Earnings per share (Abstract)",
                        value: null,
                    },
                ]
            : [];

        const zeroNodes = options.zeroRow
            ? [
                    {
                        accession,
                        company_label: "Restructuring",
                        concept: "RestructuringCharges",
                        depth: 0,
                        html_tag_id: `zero-${year}-q${quarter}`,
                        key: "RestructuringCharges",
                        label: "Restructuring Charges",
                        proof_status: "complete" as const,
                        quality: "reported" as const,
                        source_kind: "xbrl" as const,
                        value: 0,
                    },
                ]
            : [];

        return {
            calendar_quarter: quarter === 1 ? 4 : quarter - 1,
            calendar_year: quarter === 1 ? year - 1 : year,
            company: { cik: "0000320193", ticker: "AAPL" },
            currency: "USD",
            fiscal_quarter: quarter,
            fiscal_year: year,
            period: "quarterly" as const,
            period_end: `${year}-${String(quarter * 3).padStart(2, "0")}-28`,
            period_start: `${year}-${String(quarter * 3 - 2).padStart(2, "0")}-01`,
            source: {
                accession,
                filed_at: `${year}-08-01T20:00:00Z`,
                form: quarter === 4 ? "10-K" : "10-Q",
                is_preliminary: false,
                restated: false,
            },
            statements: {
                income_statement: {
                    facts: [
                        salesGroup,
                        costGroup,
                        {
                            accession,
                            company_label: "Operating income",
                            concept: "OperatingIncomeLoss",
                            depth: 0,
                            html_tag_id: quarter === 4 ? null : `opinc-${year}-q${quarter}`,
                            is_total: true,
                            key: "OperatingIncomeLoss",
                            label: "Operating Income (Loss)",
                            proof_status: "complete" as const,
                            quality: quarter === 4 ? "calculated" as const : "reported" as const,
                            source_kind: quarter === 4 ? "calculation" as const : "xbrl" as const,
                            value: 40_270_000_000,
                        },
                        ...zeroNodes,
                        {
                            accession,
                            company_label: "Income before provision for income taxes",
                            concept: "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
                            depth: 0,
                            html_tag_id: quarter === 4 ? null : `pretax-${year}-q${quarter}`,
                            is_total: true,
                            key: "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
                            label: "Income (Loss) before Income Taxes",
                            proof_status: "complete" as const,
                            quality: quarter === 4 ? "calculated" as const : "reported" as const,
                            source_kind: quarter === 4 ? "calculation" as const : "xbrl" as const,
                            value: 40_520_000_000,
                        },
                        {
                            accession,
                            company_label: "Net income",
                            concept: "NetIncomeLoss",
                            depth: 0,
                            html_tag_id: quarter === 4 ? null : `ni-${year}-q${quarter}`,
                            is_total: true,
                            key: "NetIncomeLoss",
                            label: "Net Income (Loss)",
                            proof_status: "complete" as const,
                            quality: quarter === 4 ? "calculated" as const : "reported" as const,
                            source_kind: quarter === 4 ? "calculation" as const : "xbrl" as const,
                            value: 34_320_000_000,
                        },
                        ...epsNode,
                        {
                            children: [
                                {
                                    accession,
                                    company_label: "Basic",
                                    concept: "WeightedAverageNumberOfSharesOutstandingBasic",
                                    depth: 1,
                                    html_tag_id: quarter === 4 ? null : `shares-basic-${year}-q${quarter}`,
                                    key: "WeightedAverageNumberOfSharesOutstandingBasic",
                                    label: "Weighted Average Number of Shares Outstanding, Basic",
                                    proof_status: "complete" as const,
                                    quality: quarter === 4 ? "calculated" as const : "reported" as const,
                                    source_kind: quarter === 4 ? "calculation" as const : "xbrl" as const,
                                    value: 15_100_000_000,
                                },
                                {
                                    accession,
                                    company_label: "Diluted",
                                    concept: "WeightedAverageNumberOfSharesOutstandingDiluted",
                                    depth: 1,
                                    html_tag_id: quarter === 4 ? null : `shares-diluted-${year}-q${quarter}`,
                                    key: "WeightedAverageNumberOfSharesOutstandingDiluted",
                                    label: "Weighted Average Number of Shares Outstanding, Diluted",
                                    proof_status: "complete" as const,
                                    quality: quarter === 4 ? "calculated" as const : "reported" as const,
                                    source_kind: quarter === 4 ? "calculation" as const : "xbrl" as const,
                                    value: 15_200_000_000,
                                },
                            ],
                            company_label: "Shares used in computing earnings per share:",
                            concept: "WeightedAverageNumberOfSharesOutstandingAbstract",
                            depth: 0,
                            key: "WeightedAverageNumberOfSharesOutstandingAbstract",
                            label: "Weighted Average Shares [Abstract]",
                            value: null,
                        },
                    ],
                },
            },
        };
    }

    const makePage = (
        rows: Array<ReturnType<typeof quarterRow>>,
        pointInTime: null | { as_of: null | string; filing: null | string } = null,
    ) => ({
        data: rows,
        has_more: false,
        meta: { basis: "as_reported" as const, currency: "USD", point_in_time: pointInTime },
        next_cursor: null,
    });

    it("renders Q1–Q3 EPS after Net income, semibold subtotals, printed captions, all-zero rows, and parent-qualified Explain/Chart targets across pagination", () => {
        const page1 = makePage([
            quarterRow(2026, 4, { zeroRow: true }),
            quarterRow(2026, 3, { eps: { basic: 1.85, diluted: 1.84 }, zeroRow: true }),
            quarterRow(2026, 2, { eps: { basic: 1.65, diluted: 1.64 }, zeroRow: true }),
            quarterRow(2026, 1, { eps: { basic: 2.41, diluted: 2.4 }, zeroRow: true }),
        ]);

        const page2 = makePage([
            quarterRow(2025, 4, { zeroRow: true }),
            quarterRow(2025, 3, { eps: { basic: 1.57, diluted: 1.56 }, zeroRow: true }),
            quarterRow(2025, 2, { eps: { basic: 1.53, diluted: 1.52 }, zeroRow: true }),
            quarterRow(2025, 1, { eps: { basic: 2.19, diluted: 2.18 }, zeroRow: true }),
        ]);

        const { rerender } = render(
            <FinancialsStatementsView {...list} basis="as-reported" pages={[page1]} statement="income-statement" view="presentation" />,
        );

        const bodyRows = within(screen.getByRole("table")).getAllByRole("row").slice(1);

        const labels = bodyRows.map(row => within(row).getAllByRole("cell")[0].textContent.trim());

        expect(labels.filter(label => label === "Earnings per share:")).toHaveLength(1);

        const niIndex = labels.indexOf("Net income");

        const epsIndex = labels.indexOf("Earnings per share:");

        const sharesIndex = labels.indexOf("Shares used in computing earnings per share:");

        expect(epsIndex).toBe(niIndex + 1);

        expect(sharesIndex).toBe(epsIndex + 3);

        // Task 2 subtotals are semibold and show printed captions with alternate taxonomy label in title.
        for (const [caption, taxonomy] of [
            ["Operating income", "Operating Income (Loss)"],
            ["Income before provision for income taxes", "Income (Loss) before Income Taxes"],
            ["Net income", "Net Income (Loss)"],
        ] as const) {
            const labelNode = screen.getByText(caption);

            expect(labelNode).toHaveClass("font-semibold");

            expect(labelNode).toHaveAttribute("title", `${caption} · ${taxonomy}`);
        }

        // All-zero reported row remains visible across all loaded columns.
        const zeroRow = screen.getByText("Restructuring").closest("tr")!;

        expect(within(zeroRow).getByRole("button", { name: "Explain Restructuring, Q4 2026" })).toHaveTextContent("0");

        // Missing Q4 EPS shows "—" without an Explain button; Q3 EPS has parent-qualified Explain & Chart buttons.
        const epsBasicRow = bodyRows[epsIndex + 1];

        expect(within(epsBasicRow).getAllByRole("cell")[1]).toHaveTextContent("—");

        expect(within(epsBasicRow).queryByRole("button", { name: /Q4 2026/ })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Explain Earnings per share: · Basic, Q3 2026" }));

        expect(within(screen.getByTestId("as-reported-explanation")).getByText("EarningsPerShareBasic")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        fireEvent.click(screen.getByRole("button", { name: "Explain Shares used in computing earnings per share: · Basic, Q3 2026" }));

        expect(within(screen.getByTestId("as-reported-explanation")).getByText("WeightedAverageNumberOfSharesOutstandingBasic")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        // Distinct parent-qualified Chart buttons and chart dialog titles for both Basic rows.
        fireEvent.click(screen.getByRole("button", { name: "Chart Earnings per share: · Basic" }));

        expect(screen.getByRole("dialog", { name: "Earnings per share: · Basic" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        fireEvent.click(screen.getByRole("button", { name: "Chart Shares used in computing earnings per share: · Basic" }));

        expect(screen.getByRole("dialog", { name: "Shares used in computing earnings per share: · Basic" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        // Pagination to 8 columns preserves EPS placement and leaves Q4 2025 absent.
        rerender(
            <FinancialsStatementsView {...list} basis="as-reported" pages={[page1, page2]} statement="income-statement" view="presentation" />,
        );

        const eightColRows = within(screen.getByRole("table")).getAllByRole("row").slice(1);

        const eightColEpsBasic = eightColRows[epsIndex + 1];

        expect(within(eightColEpsBasic).getAllByRole("cell")[5]).toHaveTextContent("—");

        expect(within(eightColEpsBasic).getByRole("button", { name: "Explain Earnings per share: · Basic, Q1 2025" })).toHaveTextContent("2.19");
    });

    it("renders supplied Q4 EPS and mocked server-filtered reported_only, as_of, and filing responses without client filtering", () => {
        const suppliedQ4 = makePage([
            quarterRow(2026, 4, { eps: { basic: 1.92, diluted: 1.91 } }),
            quarterRow(2026, 3, { eps: { basic: 1.85, diluted: 1.84 } }),
        ]);

        const { rerender } = render(
            <FinancialsStatementsView
                {...list}
                basis="as-reported"
                pages={[suppliedQ4]}
                reportedScope={{ company: "AAPL", period: "quarterly", reportedOnly: true, statement: "income-statement" }}
                statement="income-statement"
                view="presentation"
            />,
        );

        expect(screen.getByRole("button", { name: "Explain Earnings per share: · Basic, Q4 2026" })).toHaveTextContent("1.92");

        // Mocked as_of and filing server responses render intact with point-in-time export support.
        const asOfPage = makePage([quarterRow(2026, 3, { eps: { basic: 1.85, diluted: 1.84 } })], { as_of: "2026-08-15", filing: null });

        rerender(
            <FinancialsStatementsView
                {...list}
                basis="as-reported"
                pages={[asOfPage]}
                reportedScope={{ asOf: "2026-08-15", company: "AAPL", period: "quarterly", statement: "income-statement" }}
                statement="income-statement"
                view="presentation"
            />,
        );

        expect(screen.getByRole("button", { name: "Explain Earnings per share: · Basic, Q3 2026" })).toHaveTextContent("1.85");

        const filingPage = makePage([quarterRow(2026, 3, { eps: { basic: 1.85, diluted: 1.84 } })], { as_of: null, filing: "0000320193-26-000003" });

        rerender(
            <FinancialsStatementsView
                {...list}
                basis="as-reported"
                pages={[filingPage]}
                reportedScope={{ company: "AAPL", filing: "0000320193-26-000003", period: "quarterly", statement: "income-statement" }}
                statement="income-statement"
                view="presentation"
            />,
        );

        expect(screen.getByRole("button", { name: "Explain Earnings per share: · Basic, Q3 2026" })).toHaveTextContent("1.85");
    });

    it("formats USD millions additivity, accounting negatives, EPS, shares, ratios, quality markers, and multi-page currency consistency", () => {
        const makeCurrencyPage = (currency: null | string, quarter: number, calculated: boolean) => ({
            data: [
                {
                    calendar_quarter: quarter,
                    calendar_year: 2026,
                    company: { cik: "0000320193", ticker: "AAPL" },
                    currency: currency ?? "USD",
                    fiscal_quarter: quarter,
                    fiscal_year: 2026,
                    period: "quarterly" as const,
                    period_end: `2026-${String(quarter * 3).padStart(2, "0")}-28`,
                    period_start: `2026-${String(quarter * 3 - 2).padStart(2, "0")}-01`,
                    source: {
                        accession: `0000320193-26-00001${quarter}`,
                        filed_at: "2026-11-01T20:00:00Z",
                        form: quarter === 4 ? "10-K" : "10-Q",
                        is_preliminary: false,
                        restated: false,
                    },
                    statements: {
                        income_statement: {
                            facts: [
                                {
                                    company_label: "Products",
                                    concept: "us-gaap:ProductRevenue",
                                    depth: 0,
                                    html_tag_id: calculated ? null : "f-prod",
                                    key: "us-gaap:ProductRevenue",
                                    label: "Product Revenue",
                                    proof_status: "complete" as const,
                                    quality: calculated ? "calculated" as const : "reported" as const,
                                    source_kind: calculated ? "calculation" as const : "xbrl" as const,
                                    value: 82_904_000_000,
                                },
                                {
                                    company_label: "Services",
                                    concept: "us-gaap:ServiceRevenue",
                                    depth: 0,
                                    html_tag_id: "f-serv",
                                    key: "us-gaap:ServiceRevenue",
                                    label: "Service Revenue",
                                    proof_status: "complete" as const,
                                    quality: "reported" as const,
                                    source_kind: "xbrl" as const,
                                    value: 31_573_000_000,
                                },
                                {
                                    company_label: "Total net sales",
                                    concept: "us-gaap:Revenues",
                                    depth: 0,
                                    html_tag_id: calculated ? null : "f-tot",
                                    is_total: true,
                                    key: "us-gaap:Revenues",
                                    label: "Revenues",
                                    proof_status: "complete" as const,
                                    quality: calculated ? "calculated" as const : "reported" as const,
                                    source_kind: calculated ? "calculation" as const : "xbrl" as const,
                                    value: 114_477_000_000,
                                },
                                {
                                    company_label: "Other income/(expense), net",
                                    concept: "OtherNonoperatingIncomeExpense",
                                    depth: 0,
                                    html_tag_id: calculated ? null : "f-oth",
                                    key: "OtherNonoperatingIncomeExpense",
                                    label: "Other Nonoperating Income (Expense)",
                                    proof_status: "complete" as const,
                                    quality: calculated ? "calculated" as const : "reported" as const,
                                    source_kind: calculated ? "calculation" as const : "xbrl" as const,
                                    value: -321_000_000,
                                },
                                {
                                    company_label: "Selling, general and administrative",
                                    concept: "SellingGeneralAndAdministrativeExpense",
                                    depth: 0,
                                    html_tag_id: "f-sga",
                                    key: "SellingGeneralAndAdministrativeExpense",
                                    label: "Selling, General and Administrative Expense",
                                    proof_status: "complete" as const,
                                    quality: "reported" as const,
                                    source_kind: "xbrl" as const,
                                    value: 6_500_000_000,
                                },
                                {
                                    company_label: "Basic EPS",
                                    concept: "EarningsPerShareBasic",
                                    depth: 0,
                                    html_tag_id: "f-eps",
                                    key: "EarningsPerShareBasic",
                                    label: "Earnings Per Share, Basic",
                                    proof_status: "complete" as const,
                                    quality: "reported" as const,
                                    source_kind: "xbrl" as const,
                                    value: 9.01,
                                },
                                {
                                    company_label: "Shares used in computing earnings per share",
                                    concept: "WeightedAverageNumberOfSharesOutstandingBasic",
                                    depth: 0,
                                    html_tag_id: calculated ? null : "f-sh",
                                    key: "WeightedAverageNumberOfSharesOutstandingBasic",
                                    label: "Weighted Average Number of Shares Outstanding, Basic",
                                    proof_status: "complete" as const,
                                    quality: calculated ? "calculated" as const : "reported" as const,
                                    source_kind: calculated ? "calculation" as const : "xbrl" as const,
                                    value: 15_100_000_000,
                                },
                                {
                                    company_label: "Effective tax rate",
                                    concept: "EffectiveIncomeTaxRateContinuingOperations",
                                    depth: 0,
                                    html_tag_id: "f-etr",
                                    key: "EffectiveIncomeTaxRateContinuingOperations",
                                    label: "Effective Income Tax Rate",
                                    proof_status: "complete" as const,
                                    quality: "reported" as const,
                                    source_kind: "xbrl" as const,
                                    value: 0.153,
                                },
                            ],
                        },
                    },
                },
            ],
            has_more: false,
            meta: { basis: "as_reported" as const, currency, point_in_time: null },
            next_cursor: null,
        });

        const usdQ4 = makeCurrencyPage("USD", 4, true);

        const { rerender } = render(
            <FinancialsStatementsView {...list} basis="as-reported" pages={[usdQ4]} statement="income-statement" view="presentation" />,
        );

        // Single, non-duplicated scale/currency note.
        expect(screen.getAllByTestId("financials-meta")).toHaveLength(1);

        expect(screen.getByTestId("financials-meta")).toHaveTextContent(
            "USD in millions · shares in millions · per-share in USD · unscaled rows as reported",
        );

        expect(screen.getByTestId("computed-legend")).toHaveTextContent("Calculated");

        // USD millions additivity and accounting parentheses for negatives.
        const productsBtn = screen.getByRole("button", { name: "Explain Products, Q4 2026" });

        expect(productsBtn).toHaveTextContent("82,904");

        expect(productsBtn).toHaveAccessibleDescription("82,904 Calculated");

        expect(screen.getByRole("button", { name: "Explain Services, Q4 2026" })).toHaveTextContent("31,573");

        expect(screen.getByRole("button", { name: "Explain Services, Q4 2026" })).toHaveAccessibleDescription("31,573");

        expect(screen.getByRole("button", { name: "Explain Total net sales, Q4 2026" })).toHaveTextContent("114,477");

        const negBtn = screen.getByRole("button", { name: "Explain Other income/(expense), net, Q4 2026" });

        expect(negBtn).toHaveTextContent("(321)");

        expect(negBtn).toHaveAccessibleDescription("(321) Calculated");

        expect(screen.getByRole("button", { name: "Explain Basic EPS, Q4 2026" })).toHaveTextContent("9.01");

        const sharesBtn = screen.getByRole("button", { name: "Explain Shares used in computing earnings per share, Q4 2026" });

        expect(sharesBtn).toHaveTextContent("15,100");

        expect(sharesBtn).toHaveAccessibleDescription("15,100 Calculated");

        // Ratio stays unscaled and clearly distinguished.
        const etrRow = screen.getByText("Effective tax rate").closest("tr")!;

        expect(within(etrRow).getAllByRole("cell")[0]).toHaveTextContent("Unscaled");

        expect(screen.getByRole("button", { name: "Explain Effective tax rate, Q4 2026" })).toHaveTextContent("0.153");

        // Long captions wrap without truncation.
        expect(screen.getByText("Selling, general and administrative")).toHaveClass("whitespace-normal");

        expect(screen.getByText("Selling, general and administrative")).not.toHaveClass("truncate");

        expect(screen.getByText("Shares used in computing earnings per share")).toHaveClass("whitespace-normal");

        // Non-USD consistent currency across pages.
        rerender(
            <FinancialsStatementsView
                {...list}
                basis="as-reported"
                pages={[makeCurrencyPage("EUR", 4, false), makeCurrencyPage("EUR", 3, false)]}
                statement="income-statement"
                view="presentation"
            />,
        );

        expect(screen.getByTestId("financials-meta")).toHaveTextContent("EUR in millions · shares in millions · per-share in EUR");

        // Filed-only / reported_only has no computed legend or markers.
        expect(screen.queryByTestId("computed-legend")).toBeNull();

        // Later page with missing currency switches to neutral labels.
        rerender(
            <FinancialsStatementsView
                {...list}
                basis="as-reported"
                pages={[makeCurrencyPage("USD", 4, false), makeCurrencyPage(null, 3, false)]}
                statement="income-statement"
                view="presentation"
            />,
        );

        expect(screen.getByTestId("financials-meta")).toHaveTextContent("Monetary amounts in millions · shares in millions · per-share unscaled");

        expect(screen.getByTestId("financials-meta")).not.toHaveTextContent("USD");

        // Later page with conflicting currency switches to neutral labels.
        rerender(
            <FinancialsStatementsView
                {...list}
                basis="as-reported"
                pages={[makeCurrencyPage("USD", 4, false), makeCurrencyPage("EUR", 3, false)]}
                statement="income-statement"
                view="presentation"
            />,
        );

        expect(screen.getByTestId("financials-meta")).toHaveTextContent("Monetary amounts in millions · shares in millions · per-share unscaled");

        expect(screen.getByTestId("financials-meta")).not.toHaveTextContent("USD");

        expect(screen.getByTestId("financials-meta")).not.toHaveTextContent("EUR");
    });
});

describe("Task 44 canonical FormulaBreakdown and quality indicators across both bases and layouts", () => {
    function loaded<T>(data: T) {
        return { data, error: null, isLoading: false };
    }

    it("reproduces the README worked example (365/273/92 days) and a Standardized diluted EPS with a nested estimated denominator", () => {
        const readmeSharesProof = V2_STANDARDIZED_QUALITY_CASES.data[0].statements.income_statement!.facts.is_basic_weighted_average_shares_outstanding.formula!;

        const dilutedEpsFact = {
            ...V2_FACT,
            currency: "USD",
            fact_id: "1004|is_diluted_eps|quarterly|2025|4",
            formula: {
                currency: "USD",
                expression: { args: [{ ref: "net_income" }, { ref: "diluted_shares" }], op: "divide" as const },
                method: "eps_diluted",
                operands: [
                    {
                        accession: "0001004-26-000001",
                        coefficient: null,
                        contribution: null,
                        currency: "USD",
                        effective_date: null,
                        form: "10-K",
                        issuer_cik: "1004",
                        normalized_value: "3542717392",
                        period: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                        precision: -6,
                        quality: "reported" as const,
                        raw_value: "3542717392",
                        ref: "net_income",
                        scale: 6,
                        sign_adjustment: "1",
                        source_cell: null,
                        source_id: "1004|is_net_income|quarterly|2025|4",
                        source_kind: "xbrl" as const,
                        split_adjustment: "1",
                        unit: "usd",
                        unit_kind: "money" as const,
                    },
                    {
                        accession: null,
                        coefficient: null,
                        contribution: null,
                        currency: null,
                        effective_date: null,
                        form: null,
                        issuer_cik: "1004",
                        nested_proof: readmeSharesProof,
                        normalized_value: "1771358696",
                        period: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                        precision: -6,
                        quality: "estimated" as const,
                        raw_value: "1771358696",
                        ref: "diluted_shares",
                        scale: 6,
                        sign_adjustment: "1",
                        source_cell: null,
                        source_id: "1004|is_diluted_weighted_average_shares_outstanding|quarterly|2025|4",
                        source_kind: "calculation" as const,
                        split_adjustment: "1",
                        unit: "shares",
                        unit_kind: "shares" as const,
                    },
                ],
                proof_status: "complete" as const,
                quality: "estimated" as const,
                reason_codes: ["inherited_estimate", "estimated_denominator"],
                result: "2.00",
                rounding: { mode: "ROUND_HALF_EVEN" as const, scale: 2 },
                scale: 0,
                source_kind: "calculation" as const,
                target: { days: 92, end_date: "2025-12-31", start_date: "2025-10-01" },
                uncertainty: { disclosed_precision: -6, half_ulp_bound: "0.004", method: "eps_diluted" },
                unit: "usd/shares",
                unit_kind: "per_share" as const,
                version: 1 as const,
            },
            metric_id: "is_diluted_eps",
            proof_status: "complete" as const,
            quality: "estimated" as const,
            reason_codes: ["inherited_estimate", "estimated_denominator"],
            rule: { kind: "formula", metric_name: "Diluted EPS", notes: null },
            source_kind: "calculation" as const,
            unit: "usd/shares",
            value: 2,
        };

        render(
            <FactExplanationView
                displayedText="2.00"
                fact={loaded(dilutedEpsFact)}
                onOpenFiling={() => undefined}
                onOpenPlace={() => undefined}
                places={null}
            />,
        );

        const view = screen.getByTestId("fact-explanation");

        // Top-level diluted EPS is Estimated (≈), never hidden behind generic Calculated.
        expect(view).toHaveTextContent("≈Estimated");

        expect(screen.getByTestId("estimated-operand-notice")).toHaveTextContent("One operand is estimated (≈)");

        expect(screen.getByTestId("formula-substitution")).toHaveTextContent("3,542,717,392 USD ÷ 1,771,358,696 shares = 2.00 USD");

        // Expand nested proof for the estimated denominator and verify README 365 / 273 / 92 day counts and rational weights.
        const expandBtn = screen.getByRole("button", { name: /Expand nested proof/ });

        expect(expandBtn).toHaveAttribute("aria-expanded", "false");

        fireEvent.click(expandBtn);

        expect(expandBtn).toHaveAttribute("aria-expanded", "true");

        const nested = screen.getByTestId("nested-proof-diluted_shares");

        expect(nested).toHaveTextContent("365 days");

        expect(nested).toHaveTextContent("273 days");

        expect(nested).toHaveTextContent("92 days");

        expect(nested).toHaveTextContent("365 / 92");

        expect(nested).toHaveTextContent("1,804,000,000 shares × 365 days − 1,815,000,000 shares × 273 days");

        expect(nested).toHaveTextContent("1,771,358,696 shares");

        expect(nested).toHaveTextContent("even when four quarters have equal lengths");

        expect(nested).toHaveTextContent("Round half to even");
    });

    it("renders EUR HTML 6-K loss with source_cell, direct 8-K press release, incomplete lineage, and unknown quality", () => {
        const eurLossFact = V2_FOREIGN_HTML_6K.data[0].statements.income_statement!.facts.is_net_income;

        render(
            <FactExplanationView
                fact={loaded({
                    ...V2_FACT,
                    currency: "EUR",
                    fact_id: eurLossFact.fact_id,
                    formula: eurLossFact.formula,
                    metric_id: "is_net_income",
                    proof_status: "complete",
                    quality: "calculated",
                    reason_codes: [],
                    source_kind: "calculation",
                    unit: "eur",
                    value: eurLossFact.value,
                })}
                onOpenFiling={() => undefined}
                onOpenPlace={() => undefined}
                places={null}
            />,
        );

        const eurView = screen.getByTestId("fact-explanation");

        expect(eurView).toHaveTextContent("−60,000,000 EUR");

        expect(eurView).toHaveTextContent("Table: income_statement_0");

        expect(eurView).toHaveTextContent("Printed: \"(90)\"");

        expect(eurView).toHaveTextContent("HTML filing");

        expect(eurView).toHaveTextContent("XBRL filing");

        cleanup();

        // Unknown quality + incomplete lineage + alternative source refusal
        render(
            <FactExplanationView
                fact={loaded({
                    ...V2_FACT,
                    formula: null,
                    gaps: [{ code: "missing_operand", detail: "9M 2025 filing not available at cutoff", ref: "ytd_9m_2025" }],
                    proof_status: "unavailable",
                    quality: null,
                    reason_codes: ["insufficient_evidence", "alternative_source_refused"],
                    source_kind: null,
                    value: 4_200_000,
                })}
                onOpenFiling={() => undefined}
                onOpenPlace={() => undefined}
                places={null}
            />,
        );

        const unknownView = screen.getByTestId("fact-explanation");

        expect(unknownView).toHaveTextContent("?Unknown");

        expect(unknownView).toHaveTextContent("Insufficient verified evidence to classify or prove this value.");

        expect(unknownView).toHaveTextContent("alternative_source_refused");

        expect(unknownView).toHaveTextContent("9M 2025 filing not available at cutoff");

        cleanup();

        // Direct press_release (8-K) shows Press release source kind
        render(
            <FactExplanationView
                fact={loaded({
                    ...V2_FACT,
                    formula: null,
                    proof_status: "complete",
                    quality: "reported",
                    reason_codes: [],
                    source_kind: "press_release",
                })}
                onOpenFiling={() => undefined}
                onOpenPlace={() => undefined}
                places={null}
            />,
        );

        expect(screen.getByTestId("fact-explanation")).toHaveTextContent("Press release (8-K / EX-99)");
    });

    it("renders quality markers and legend in flat Summary and Detailed views (including unknown quality and absent IDs) while keeping Detailed-only hints accurate", () => {
        render(
            <FinancialsStatementsView
                {...list}
                basis="standardized"
                pages={[V2_STANDARDIZED_QUALITY_CASES]}
                statement="income-statement"
                view="detailed"
            />,
        );

        expect(screen.getByTestId("estimated-legend")).toHaveTextContent("Estimated");

        expect(screen.getByTestId("unknown-legend")).toHaveTextContent("Unknown quality");

        const sharesBtn = screen.getByRole("button", { name: /Explain Basic Weighted Average Shares Outstanding, Q4 2025/ });

        expect(sharesBtn.querySelector("[data-quality-marker='estimated']")).not.toBeNull();

        expect(sharesBtn).toHaveAccessibleDescription(/Estimated/);

        const unknownBtn = screen.getByRole("button", { name: /Explain Other Operating Income, Q4 2025/ });

        expect(unknownBtn.querySelector("[data-quality-marker='unknown']")).not.toBeNull();

        expect(unknownBtn).toHaveAccessibleDescription(/Unknown quality/);

        cleanup();

        // Standardized Summary (absent fact IDs): renders non-button spans with quality markers + Detailed-only hint.
        const summaryWithUnknown = structuredClone(V2_STANDARDIZED);

        summaryWithUnknown.data[0].statements.income_statement!.facts.is_total_revenue = {
            ...summaryWithUnknown.data[0].statements.income_statement!.facts.is_total_revenue,
            proof_status: "unavailable",
            quality: null,
            reason_codes: ["insufficient_evidence"],
            source_kind: null,
        };

        render(
            <FinancialsStatementsView
                {...list}
                basis="standardized"
                pages={[summaryWithUnknown]}
                statement="income-statement"
                view="summary"
            />,
        );

        expect(screen.getByTestId("explain-hint")).toHaveTextContent("switch to Detailed for full formula breakdowns");

        expect(screen.getByTestId("unknown-legend")).toHaveTextContent("Unknown quality");

        expect(screen.queryByRole("button", { name: /Explain Total Revenue/ })).toBeNull();
    });
});

describe("Task 46: Foreign statement display (ASML US GAAP EUR, SPOT IFRS EUR, 40-F/6-K HTML)", () => {
    it("renders ASML (US GAAP EUR) across all six views with EUR labels, independent share scaling, preserved zeros, accounting negatives, members, and unscaled unknowns", () => {
        const asmlCompany = { cik: "0000937966", ticker: "ASML" };

        const asmlSource = {
            accession: "0000937966-25-000012",
            filed_at: "2025-02-12T16:00:00Z",
            form: "20-F",
            is_preliminary: false,
            restated: false,
        };

        const stdSummaryPage = {
            data: [
                {
                    calendar_quarter: 4,
                    calendar_year: 2024,
                    company: asmlCompany,
                    currency: "EUR",
                    fiscal_quarter: 4,
                    fiscal_year: 2024,
                    period: "annual" as const,
                    period_end: "2024-12-31",
                    period_start: "2024-01-01",
                    source: asmlSource,
                    statements: {
                        income_statement: {
                            facts: {
                                is_basic_eps: { currency: "EUR", proof_status: "complete" as const, quality: "reported" as const, reason_codes: [], scale: 0, source_kind: "xbrl" as const, unit: "EUR/shares", unit_kind: "per_share" as const, value: 19.25 },
                                is_basic_weighted_average_shares_outstanding: { currency: null, proof_status: "complete" as const, quality: "reported" as const, reason_codes: [], scale: 6, source_kind: "xbrl" as const, unit: "shares", unit_kind: "shares" as const, value: 393_200_000 },
                                is_other_operating_income: { currency: "EUR", proof_status: "complete" as const, quality: "reported" as const, reason_codes: [], scale: 6, source_kind: "xbrl" as const, unit: "eur", unit_kind: "money" as const, value: 0 },
                                is_total_revenue: { currency: "EUR", proof_status: "complete" as const, quality: "reported" as const, reason_codes: [], scale: 6, source_kind: "xbrl" as const, unit: "eur", unit_kind: "money" as const, value: 28_263_000_000 },
                            },
                        },
                    },
                },
            ],
            has_more: false,
            meta: { basis: "standardized" as const, coverage: { state: "complete" as const, through: "2024-12-31" }, currency: "EUR", point_in_time: null },
            next_cursor: null,
        };

        const stdDetailedPage = {
            ...stdSummaryPage,
            data: [
                {
                    ...stdSummaryPage.data[0],
                    statements: {
                        income_statement: {
                            facts: {
                                is_basic_eps: { ...stdSummaryPage.data[0].statements.income_statement.facts.is_basic_eps, accession: asmlSource.accession, fact_id: "937966|is_basic_eps|annual|2024|4", formula: null, html_tag_id: "ix-eps", parent_id: null, source_cell: null, split_factor: null, value_as_reported: 19.25 },
                                is_basic_weighted_average_shares_outstanding: { ...stdSummaryPage.data[0].statements.income_statement.facts.is_basic_weighted_average_shares_outstanding, accession: asmlSource.accession, fact_id: "937966|is_shares|annual|2024|4", formula: null, html_tag_id: "ix-sh", parent_id: null, source_cell: null, split_factor: null, value_as_reported: 393_200_000 },
                                is_other_operating_income: { ...stdSummaryPage.data[0].statements.income_statement.facts.is_other_operating_income, accession: asmlSource.accession, fact_id: "937966|is_other|annual|2024|4", formula: null, html_tag_id: "ix-zero", parent_id: null, source_cell: null, split_factor: null, value_as_reported: 0 },
                                is_total_revenue: { ...stdSummaryPage.data[0].statements.income_statement.facts.is_total_revenue, accession: asmlSource.accession, fact_id: "937966|is_rev|annual|2024|4", formula: null, html_tag_id: "ix-rev", parent_id: null, source_cell: null, split_factor: null, value_as_reported: 28_263_000_000 },
                            },
                        },
                    },
                },
            ],
        };

        const stdPresPage = {
            ...stdSummaryPage,
            data: [
                {
                    ...stdSummaryPage.data[0],
                    statements: {
                        income_statement: {
                            facts: [
                                {
                                    ...stdNode("is_total_revenue", 28_263_000_000, [
                                        { ...stdNode("is_other_operating_income", 0), currency: "EUR", unit: "eur", unit_kind: "money" as const },
                                    ]),
                                    currency: "EUR",
                                },
                                { ...stdNode("is_basic_eps", 19.25), currency: "EUR", unit: "EUR/shares", unit_kind: "per_share" as const },
                            ],
                        },
                    },
                },
            ],
        };

        const asRepPresPage = {
            data: [
                {
                    calendar_quarter: 4,
                    calendar_year: 2024,
                    company: asmlCompany,
                    currency: "EUR",
                    fiscal_quarter: 4,
                    fiscal_year: 2024,
                    period: "annual" as const,
                    period_end: "2024-12-31",
                    period_start: "2024-01-01",
                    source: asmlSource,
                    statements: {
                        income_statement: {
                            facts: [
                                {
                                    accession: asmlSource.accession,
                                    children: [
                                        {
                                            accession: asmlSource.accession,
                                            company_label: "Net system sales",
                                            concept: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
                                            currency: "EUR",
                                            depth: 1,
                                            dimensions: [{ axis: "srt:ProductOrServiceAxis", member: "asml:NetSystemSalesMember" }],
                                            html_tag_id: "ix-sys",
                                            key: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=asml:NetSystemSalesMember",
                                            label: "Net system sales",
                                            proof_status: "complete" as const,
                                            quality: "reported" as const,
                                            source_kind: "xbrl" as const,
                                            unit: "eur",
                                            unit_kind: "money" as const,
                                            value: 21_769_000_000,
                                        },
                                        {
                                            accession: asmlSource.accession,
                                            company_label: "Total net sales",
                                            concept: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
                                            currency: "EUR",
                                            depth: 1,
                                            html_tag_id: "ix-rev",
                                            is_total: true,
                                            key: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
                                            label: "Total net sales",
                                            proof_status: "complete" as const,
                                            quality: "reported" as const,
                                            source_kind: "xbrl" as const,
                                            unit: "eur",
                                            unit_kind: "money" as const,
                                            value: 28_263_000_000,
                                        },
                                    ],
                                    company_label: "Net sales",
                                    concept: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
                                    depth: 0,
                                    key: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax#group",
                                    label: "Net sales",
                                    value: null,
                                },
                                {
                                    accession: asmlSource.accession,
                                    company_label: "Other income (expense)",
                                    concept: "us-gaap:OtherNonoperatingIncomeExpense",
                                    currency: "EUR",
                                    depth: 0,
                                    html_tag_id: "ix-neg",
                                    key: "us-gaap:OtherNonoperatingIncomeExpense",
                                    label: "Other income (expense)",
                                    proof_status: "complete" as const,
                                    quality: "reported" as const,
                                    source_kind: "xbrl" as const,
                                    unit: "eur",
                                    unit_kind: "money" as const,
                                    value: -120_000_000,
                                },
                                {
                                    accession: asmlSource.accession,
                                    company_label: "Restructuring",
                                    concept: "us-gaap:RestructuringCharges",
                                    currency: "EUR",
                                    depth: 0,
                                    html_tag_id: "ix-zero",
                                    key: "us-gaap:RestructuringCharges",
                                    label: "Restructuring",
                                    proof_status: "complete" as const,
                                    quality: "reported" as const,
                                    source_kind: "xbrl" as const,
                                    unit: "eur",
                                    unit_kind: "money" as const,
                                    value: 0,
                                },
                                {
                                    accession: asmlSource.accession,
                                    company_label: "Basic",
                                    concept: "us-gaap:EarningsPerShareBasic",
                                    currency: "EUR",
                                    depth: 0,
                                    html_tag_id: "ix-eps",
                                    key: "us-gaap:EarningsPerShareBasic",
                                    label: "Basic EPS",
                                    proof_status: "complete" as const,
                                    quality: "reported" as const,
                                    source_kind: "xbrl" as const,
                                    unit: "EUR/shares",
                                    unit_kind: "per_share" as const,
                                    value: 19.25,
                                },
                                {
                                    accession: asmlSource.accession,
                                    company_label: "Weighted average shares",
                                    concept: "us-gaap:WeightedAverageNumberOfSharesOutstandingBasic",
                                    currency: null,
                                    depth: 0,
                                    html_tag_id: "ix-sh",
                                    key: "us-gaap:WeightedAverageNumberOfSharesOutstandingBasic",
                                    label: "Weighted average shares",
                                    proof_status: "complete" as const,
                                    quality: "reported" as const,
                                    source_kind: "xbrl" as const,
                                    unit: "shares",
                                    unit_kind: "shares" as const,
                                    value: 393_200_000,
                                },
                                {
                                    accession: asmlSource.accession,
                                    company_label: "Lithography systems sold",
                                    concept: "asml:LithographySystemsSold",
                                    currency: null,
                                    depth: 0,
                                    html_tag_id: "ix-unk",
                                    key: "asml:LithographySystemsSold",
                                    label: "Lithography systems sold",
                                    proof_status: "complete" as const,
                                    quality: "reported" as const,
                                    source_kind: "xbrl" as const,
                                    unit: "units",
                                    unit_kind: "unknown" as const,
                                    value: 418,
                                },
                            ],
                        },
                    },
                },
            ],
            has_more: false,
            meta: { basis: "as_reported" as const, coverage: { state: "complete" as const, through: "2024-12-31" }, currency: "EUR", point_in_time: null },
            next_cursor: null,
        };

        const asRepSummaryPage = {
            ...asRepPresPage,
            data: [
                {
                    ...asRepPresPage.data[0],
                    statements: {
                        income_statement: {
                            facts: {
                                "asml:LithographySystemsSold": { currency: null, proof_status: "complete" as const, quality: "reported" as const, reason_codes: [], scale: 0, source_kind: "xbrl" as const, unit: "units", unit_kind: "unknown" as const, value: 418 },
                                "us-gaap:EarningsPerShareBasic": { currency: "EUR", proof_status: "complete" as const, quality: "reported" as const, reason_codes: [], scale: 0, source_kind: "xbrl" as const, unit: "EUR/shares", unit_kind: "per_share" as const, value: 19.25 },
                                "us-gaap:RestructuringCharges": { currency: "EUR", proof_status: "complete" as const, quality: "reported" as const, reason_codes: [], scale: 6, source_kind: "xbrl" as const, unit: "eur", unit_kind: "money" as const, value: 0 },
                                "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax": { currency: "EUR", proof_status: "complete" as const, quality: "reported" as const, reason_codes: [], scale: 6, source_kind: "xbrl" as const, unit: "eur", unit_kind: "money" as const, value: 28_263_000_000 },
                            },
                            member_facts: [],
                        },
                    },
                },
            ],
        };

        const asRepDetailedPage = {
            ...asRepSummaryPage,
            data: [
                {
                    ...asRepSummaryPage.data[0],
                    statements: {
                        income_statement: {
                            facts: {
                                "asml:LithographySystemsSold": { ...asRepSummaryPage.data[0].statements.income_statement.facts["asml:LithographySystemsSold"], accession: asmlSource.accession, company_label: "Lithography systems sold", formula: null, html_tag_id: "ix-unk", label: "Lithography systems sold", original_accession: null, original_filing_date: null, original_label: null, original_value: null, source_cell: null, split_factor: null, value_as_reported: 418 },
                                "us-gaap:EarningsPerShareBasic": { ...asRepSummaryPage.data[0].statements.income_statement.facts["us-gaap:EarningsPerShareBasic"], accession: asmlSource.accession, company_label: "Basic", formula: null, html_tag_id: "ix-eps", label: "Basic EPS", original_accession: null, original_filing_date: null, original_label: null, original_value: null, source_cell: null, split_factor: null, value_as_reported: 19.25 },
                                "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax": { ...asRepSummaryPage.data[0].statements.income_statement.facts["us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax"], accession: asmlSource.accession, company_label: "Total net sales", formula: null, html_tag_id: "ix-rev", label: "Total net sales", original_accession: null, original_filing_date: null, original_label: null, original_value: null, source_cell: null, split_factor: null, value_as_reported: 28_263_000_000 },
                            },
                            member_facts: [],
                        },
                    },
                },
            ],
        };

        // Exercise all 6 views for ASML EUR — never show a USD label.
        const sixViews: ReadonlyArray<readonly [V2FinancialsBasis, V2FinancialsView, V2StatementsResponse]> = [
            ["standardized", "summary", stdSummaryPage],
            ["standardized", "detailed", stdDetailedPage],
            ["standardized", "presentation", stdPresPage],
            ["as-reported", "summary", asRepSummaryPage],
            ["as-reported", "detailed", asRepDetailedPage],
            ["as-reported", "presentation", asRepPresPage],
        ];

        for (const [basis, view, page] of sixViews) {
            render(<FinancialsStatementsView {...list} basis={basis} pages={[page]} statement="income-statement" view={view} />);

            const meta = screen.getByTestId("financials-meta");

            expect(meta).toHaveTextContent("EUR");

            expect(meta).not.toHaveTextContent("USD");

            if (basis === "as-reported" && view === "presentation") {
                expect(meta).toHaveTextContent("EUR in millions · shares in millions · per-share in EUR · unscaled rows as reported");

                expect(screen.getByRole("button", { name: "Explain Net system sales, 2024" })).toHaveTextContent("21,769");

                expect(screen.getByRole("button", { name: "Explain Other income (expense), 2024" })).toHaveTextContent("(120)");

                expect(screen.getByRole("button", { name: "Explain Restructuring, 2024" })).toHaveTextContent("0");

                expect(screen.getByRole("button", { name: "Explain Basic, 2024" })).toHaveTextContent("19.25");

                expect(screen.getByRole("button", { name: "Explain Weighted average shares, 2024" })).toHaveTextContent("393.2");

                expect(screen.getByRole("button", { name: "Explain Lithography systems sold, 2024" })).toHaveTextContent("418");
            }
            else if (basis === "as-reported" && view === "detailed") {
                expect(screen.getByRole("button", { name: "Explain Lithography systems sold, 2024" })).toHaveTextContent("418");

                expect(screen.getByRole("button", { name: "Explain Basic, 2024" })).toHaveTextContent("19.25");
            }

            cleanup();
        }
    });

    it("guards against misleading page-level currency hints and mixed-currency chart plotting/summing", () => {
        const eurPage = structuredClone(V2_FOREIGN_HTML_6K);

        const usdPeriod = {
            ...V2_STANDARDIZED_DETAILED.data[0],
            company: { cik: "0001639920", ticker: "SPOT" },
            currency: "USD",
            fiscal_quarter: 4,
            fiscal_year: 2023,
            period: "quarterly" as const,
            period_end: "2023-12-31",
            period_start: "2023-10-01",
            statements: {
                income_statement: {
                    facts: {
                        is_net_income: {
                            ...V2_FOREIGN_HTML_6K.data[0].statements.income_statement!.facts.is_net_income,
                            currency: "USD",
                            formula: null,
                            quality: "reported" as const,
                            source_kind: "xbrl" as const,
                            unit: "usd",
                            value: 50_000_000,
                        },
                    },
                },
            },
        };

        const mixedPage = {
            ...eurPage,
            data: [eurPage.data[0], usdPeriod],
        };

        render(<FinancialsStatementsView {...list} basis="standardized" pages={[mixedPage]} statement="income-statement" view="detailed" />);

        const meta = screen.getByTestId("financials-meta");

        expect(meta).toHaveTextContent("Mixed currencies (EUR, USD)");

        expect(meta).not.toHaveTextContent("Values in EUR");

        expect(meta).not.toHaveTextContent("Values in USD");

        // Opening the chart on a mixed-currency row blocks mixed-currency plotting/summing.
        fireEvent.click(screen.getByRole("button", { name: "Chart Net Income (Loss)" }));

        expect(screen.getByTestId("mixed-currency-chart-notice")).toHaveTextContent("Mixed currencies (EUR, USD) cannot be plotted or summed on one axis.");
    });

    it("renders SPOT 40-F/6-K half-year intervals without inventing Q2/Q4, unentitled detail, HTML exhibit linking without fabricated anchors, and missing precision", () => {
        // 1. Half-year 40-F / 6-K fixture: YTD H1 and 6M never become Q2 or Q4.
        const halfYearPage = {
            ...V2_FOREIGN_HTML_6K,
            data: [
                {
                    ...V2_FOREIGN_HTML_6K.data[0],
                    company: { cik: "0001639920", ticker: "SPOT" },
                    currency: "EUR",
                    fiscal_quarter: 2,
                    fiscal_year: 2024,
                    period: "ytd" as const,
                    period_end: "2024-06-30",
                    period_start: "2024-01-01",
                    source: { accession: "0001639920-24-000022", filed_at: "2024-07-23T12:00:00Z", form: "6-K", is_preliminary: false, restated: false },
                },
                {
                    ...V2_FOREIGN_HTML_6K.data[0],
                    company: { cik: "0001639920", ticker: "SPOT" },
                    currency: "EUR",
                    fiscal_quarter: 4,
                    fiscal_year: 2024,
                    period: "annual" as const,
                    period_end: "2024-12-31",
                    period_start: "2024-07-01",
                    source: { accession: "0001639920-25-000010", filed_at: "2025-02-10T12:00:00Z", form: "40-F", is_preliminary: false, restated: false },
                },
            ],
        };

        render(<FinancialsStatementsView {...list} basis="standardized" pages={[halfYearPage]} statement="income-statement" view="detailed" />);

        expect(screen.getByText("YTD H1 2024")).toBeInTheDocument();

        expect(screen.getByText("Short 2024 (184d)")).toBeInTheDocument();

        expect(screen.queryByText("Q2 2024")).toBeNull();

        expect(screen.queryByText("Q4 2024")).toBeNull();

        cleanup();

        // 2. Unentitled detail (403 plan_required) shows readiness notice instead of crashing or empty data.
        render(
            <FinancialsStatementsView
                {...list}
                basis="as-reported"
                error={problem(403, "plan_required", "Detailed foreign statements require PRO")}
                pages={[]}
                statement="income-statement"
                view="detailed"
            />,
        );

        expect(screen.getByText(/Your plan does not include|Failed to load financials/i)).toBeInTheDocument();

        cleanup();

        // 3. Checked HTML operand links to its own exhibit (EX-99.1, NOT 6-K cover page) without fabricating an anchor.
        const filingDetail = {
            accession: "0001639920-24-000033",
            company: { cik: "0001639920", name: "Spotify Technology S.A.", ticker: "SPOT" },
            documents: [
                { current_version_id: "ver-cover", filename: "spot-6k.htm", source_url: "https://cdn.invinite.com/sec/spot-6k.htm", type: "6-K" },
                { current_version_id: "ver-ex99-1", filename: "ex99-1.htm", source_url: "https://cdn.invinite.com/sec/ex99-1.htm", type: "EX-99.1" },
            ],
            edgar_index_url: "https://www.sec.gov/Archives/edgar/data/1639920/000163992024000033/0001639920-24-000033-index.htm",
            filing_date: "2024-11-12",
            form: "6-K",
            items: [],
            report_date: "2024-09-30",
        };

        const docs = [
            { currentVersionId: "ver-cover", description: null, filename: "spot-6k.htm", publicUrl: "https://cdn.invinite.com/sec/spot-6k.htm", sequence: 1, type: "6-K" },
            { currentVersionId: "ver-ex99-1", description: null, filename: "ex99-1.htm", publicUrl: "https://cdn.invinite.com/sec/ex99-1.htm", sequence: 2, type: "EX-99.1" },
        ];

        expect(exhibitDocumentOf(docs, "0001639920-24-000033:ex99_1")?.filename).toBe("ex99-1.htm");

        expect(filingDocumentUrl(filingDetail as never, "0001639920-24-000033:ex99_1")).toBe("https://cdn.invinite.com/sec/ex99-1.htm");

        // Missing exhibit ref never silently falls back to 6-K cover page.
        expect(filingDocumentUrl(filingDetail as never, "0001639920-24-000033:ex99_9")).toBeNull();

        // No fabricated anchor when elementId is null.
        expect(elementUrl("https://cdn.invinite.com/sec/ex99-1.htm", null)).toBe("https://cdn.invinite.com/sec/ex99-1.htm");

        // 4. FactExplanationView with HTML operand exhibit button, missing precision, split, rounding, and nested IFRS proof.
        const onOpenFiling = vi.fn();

        const eurLossFact = structuredClone(V2_FOREIGN_HTML_6K.data[0].statements.income_statement!.facts.is_net_income);

        // Simulate missing precision and an HTML operand without source_cell on a second test, plus split + rounding + nested proof.
        eurLossFact.formula!.operands[1].precision = null;

        eurLossFact.formula!.operands[0].split_adjustment = { denominator: "3", numerator: "1" };

        render(
            <FactExplanationView
                fact={{
                    data: {
                        ...V2_FACT,
                        currency: "EUR",
                        fact_id: eurLossFact.fact_id,
                        formula: eurLossFact.formula,
                        metric_id: "is_net_income",
                        proof_status: "complete",
                        quality: "calculated",
                        reason_codes: [],
                        source_kind: "calculation",
                        unit: "eur",
                        value: eurLossFact.value,
                    },
                    error: null,
                    isLoading: false,
                }}
                onOpenFiling={onOpenFiling}
                onOpenPlace={() => undefined}
                places={null}
            />,
        );

        const view = screen.getByTestId("fact-explanation");

        expect(view).toHaveTextContent("(precision not disclosed)");

        expect(view).toHaveTextContent("Split × 1 / 3");

        expect(view).toHaveTextContent("Round half to even");

        fireEvent.click(within(view).getByRole("button", { name: "Open source exhibit" }));

        expect(onOpenFiling).toHaveBeenCalledWith(
            "0001639920-24-000033",
            expect.objectContaining({
                printed_text: "(90)",
                table: "income_statement_0",
                version_ref: "0001639920-24-000033:ex99_1",
            }),
        );

        cleanup();

        // HTML operand without source_cell explains missing cell coordinates instead of fabricating an anchor.
        const missingCellFact = structuredClone(eurLossFact);

        missingCellFact.formula!.operands[1].source_cell = null;

        render(
            <FactExplanationView
                fact={{
                    data: {
                        ...V2_FACT,
                        currency: "EUR",
                        fact_id: missingCellFact.fact_id,
                        formula: missingCellFact.formula,
                        metric_id: "is_net_income",
                        proof_status: "complete",
                        quality: "calculated",
                        reason_codes: [],
                        source_kind: "calculation",
                        unit: "eur",
                        value: missingCellFact.value,
                    },
                    error: null,
                    isLoading: false,
                }}
                onOpenFiling={() => undefined}
                onOpenPlace={() => undefined}
                places={null}
            />,
        );

        expect(screen.getByTestId("missing-source-cell-note")).toHaveTextContent("Exact HTML cell coordinates unavailable; no cell anchor fabricated.");
    });
});
