// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { V2AsReportedDetailedResponse } from "@/lib/api/types";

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
import { highlightStyle } from "@/hooks/use-html-document-processing";
import { ApiRequestError } from "@/lib/api/errors";
import { useAsReportedDetailedPeriod, useFinancialStatementFilings, useFinancialVintages, useReportedValueLookup } from "@/lib/api/queries";
import { factExplanationModel, factIdText, factPlaceTargets, readableFormula } from "@/lib/financials/fact-explanation";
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
    V2_GROWTH,
    V2_RATIOS,
    V2_SEGMENTS,
    V2_SEGMENTS_DETAILED,
    V2_STANDARDIZED,
    V2_STANDARDIZED_AS_OF,
    V2_STANDARDIZED_DETAILED,
    V2_STANDARDIZED_PENDING,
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

describe("Canonical metric captions", () => {
    it("uses producer labels in the standardized tree without changing metric identities", () => {
        const rows: Parameters<typeof buildTreeRows>[3] = [];

        buildTreeRows(addFactTypes([
            { metric_id: "is_operating_income", value: 42 },
            { metric_id: "is_future_metric", value: 7 },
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
        const fact: typeof V2_FACT = { ...V2_FACT, metric_id: "is_net_income", operands: [{ metric_id: "is_operating_income" }, { concept: "us-gaap:IncomeTaxExpenseBenefit" }] };

        expect(factExplanationModel({ ...fact, rule: { metric_name: "Issuer's title" } }).metricName).toBe("Issuer's title");

        expect(factExplanationModel({ ...fact, rule: {} })).toMatchObject({
            metricName: "Net Income (Loss)",
            operands: [{ label: "Operating Income (Loss)" }, { concept: "us-gaap:IncomeTaxExpenseBenefit", label: "us-gaap:IncomeTaxExpenseBenefit" }],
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

        expect(screen.getByText("Q3 2026").closest("th")).toHaveAttribute("title", "10-Q filed Aug 1, 2026 · 0000320193-26-000073");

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

    it("detailed (as reported): the company's caption, a derived value with its formula in the tooltip, never italic", () => {
        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_DETAILED]} statement="income-statement" view="detailed" />);

        expect(screen.getByText("Net income")).toHaveAttribute("title", "us-gaap:NetIncomeLoss");

        // No company caption: the taxonomy label.
        expect(screen.getByText("Revenues")).toBeInTheDocument();

        const derived = within(screen.getByText("Net income").closest("tr")!).getByTitle(/Formula: FY - Q1 - Q2 - Q3/);

        expect(derived).not.toHaveClass("italic");

        expect(derived.getAttribute("title")).toContain("Computed by Invinite");
    });

    it("detailed (as reported): a value explains itself — a derived one by formula, a filed one by its filing and element", () => {
        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_DETAILED]} statement="income-statement" view="detailed" />);

        expect(screen.getByTestId("explain-hint")).toHaveTextContent("Click a value to explain it");

        fireEvent.click(screen.getByRole("button", { name: "Explain Net income, Q3 2026" }));

        const derived = screen.getByTestId("as-reported-explanation");

        expect(within(derived).getByText("Computed by Invinite")).toBeInTheDocument();

        // The formula as chips: no member describes "FY" / "Q1" …, so each is its text between the operators.
        expect(within(within(derived).getByTestId("formula-expression")).getAllByText(/^(?:FY|Q[123]|−)$/u).map(node => node.textContent)).toEqual(["FY", "−", "Q1", "−", "Q2", "−", "Q3"]);

        expect(within(derived).getByText("us-gaap:NetIncomeLoss")).toBeInTheDocument();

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

    it("detailed (as reported): a computed Q4's members are chips, each opening its own filing at the value", () => {
        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_Q4]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Total net sales, Q4 2026" }));

        const view = screen.getByTestId("as-reported-explanation");

        // A computed value is in no filing: no "Show the value in the filing".
        expect(within(view).queryByRole("button", { name: "Show the value in the filing" })).toBeNull();

        const formula = within(view).getByTestId("formula-expression");

        expect(formula).not.toHaveTextContent("RevenueFromContractWithCustomerExcludingAssessedTax");

        expect(formula).toHaveTextContent("Sep 28, 2025 – Sep 26, 2026 · 12 mo478,834,000,000−");

        expect(formula).toHaveTextContent("=114,477,000,000");

        const chips = within(formula).getAllByRole("button", { name: /^Sep|^Dec|^Mar/u });

        expect(chips).toHaveLength(4);

        // Q3 is a loaded column: its filing and element, no request.
        fireEvent.click(chips[3]);

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-highlight", "f-56");

        // No request: every caller of the lookup (the member's and the period filing's dialog) idles.
        expect(vi.mocked(useReportedValueLookup).mock.calls.every(([company]) => company === null)).toBe(true);

        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

        cleanup();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_Q4]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Total net sales, Q4 2026" }));

        // The fiscal year is no loaded column: one annual request around its end, then the 10-K at its element.
        fireEvent.click(within(screen.getByTestId("formula-expression")).getAllByRole("button")[0]);

        expect(vi.mocked(useReportedValueLookup)).toHaveBeenCalledWith("0000320193", { fiscalYearGte: 2025, fiscalYearLte: 2027, period: "annual" }, undefined);

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-highlight", "f-210");
    });

    it("detailed (as reported): a computed Q4 opens its period's filing at the table of its fiscal year, no cell marked", () => {
        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_Q4]} statement="income-statement" view="detailed" />);

        fireEvent.click(screen.getByRole("button", { name: "Explain Total net sales, Q4 2026" }));

        // The Source accession: the 10-K, at the table of the fiscal year it states (an annual lookup of the longest operand).
        fireEvent.click(within(screen.getByTestId("as-reported-explanation")).getByRole("button", { name: "0000320193-26-000026" }));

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

        expect(screen.getByText("Something broke (internal_error, request req_123)")).toBeInTheDocument();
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

    it("as-reported summary: a filed value opens its filed values for the column's period; a computed one does not", () => {
        vi.mocked(useFinancialVintages).mockClear();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[V2_AS_REPORTED_SUMMARY]} statement="income-statement" view="summary" />);

        expect(screen.getByTestId("explain-hint")).toHaveTextContent("Click a filed value");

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
    it("period labels: annual rows (fiscal_quarter 4) read as the year, the rest as Qn", () => {
        expect(periodLabel({ fiscal_quarter: 4, fiscal_year: 2025, period: "annual" })).toBe("2025");

        expect(periodLabel({ fiscal_quarter: 4, fiscal_year: 2025, period: "ttm" })).toBe("Q4 2025");
    });

    it("statement lines keep the newest period's order and leave missing cells undefined", () => {
        const lines = statementLines(V2_STANDARDIZED.data, "income-statement", true);

        expect(lines.map(line => line.id)).toEqual(["is_net_income", "is_total_revenue"]);

        expect(lines[0].values[1]).toBeUndefined();

        expect(lines[1].values.map(cell => cell?.value)).toEqual([94_036_000_000, 95_359_000_000]);
    });

    it("statement lines skip a fact of an unexpected shape instead of crashing", () => {
        const row = { ...V2_STANDARDIZED.data[0], statements: { income_statement: { facts: { is_bad: null, is_ok: 5 } } } };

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

        buildTreeRows(addFactTypes([{ children: [{ metric_id: "is_cost_of_revenue", value: 2 }], metric_id: "is_gross_profit", value: 5 }]), 0, null, standardized);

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

        fireEvent.click(screen.getByRole("button", { name: "Chart Missing (5Y CAGR)" }));

        expect(await screen.findByRole("dialog", { name: "Missing (5Y CAGR)" })).toBeInTheDocument();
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

        expect(screen.getByTestId("explain-hint")).toHaveTextContent("Click a value to explain it");

        fireEvent.click(screen.getByRole("button", { name: "Explain Total Revenue, Q3 2026" }));

        expect(screen.getByRole("dialog", { name: "Explain this number" })).toBeInTheDocument();

        expect(screen.queryByRole("dialog", { name: /Total Revenue$/ })).toBeNull();
    });

    it("a summary value has no fact id: no button, the hint names the Detailed view", () => {
        render(<FinancialsStatementsView {...list} basis="standardized" pages={[V2_STANDARDIZED]} statement="income-statement" view="summary" />);

        expect(screen.queryByRole("button", { name: /^Explain / })).toBeNull();

        expect(screen.getByTestId("explain-hint")).toHaveTextContent("The Detailed view explains each value.");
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

    it("a derived fact (F036, live shape 2026-11-22): operands by raw fact id with their weighted values, the source value under `derived`, the formula in words", () => {
        const fy = "320193|RevenueFromContractWithCustomerExcludingAssessedTax|2025-09-28T00:00:00|2026-09-26T00:00:00|-|-";

        const q1 = "320193|RevenueFromContractWithCustomerExcludingAssessedTax|2025-09-28T00:00:00|2025-12-27T00:00:00|-|-";

        const derived = {
            ...V2_FACT,
            operands: [
                { depth: 1, id: fy, status: "resolved", stored_value: "478834000000", tier: "raw", type: "reported", weighted_value: "478834000000" },
                { depth: 1, id: q1, status: "resolved", stored_value: "143756000000", tier: "raw", type: "reported", weighted_value: "-143756000000" },
            ],
            source_facts: [{
                accession: "0000320193-26-000026",
                annotated_anchor: null,
                basis: "receipt",
                concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                derived: { accession: "0000320193-26-000026", formula_str: `${fy} - ${q1}`, tier: "enriched", value: "114477000000" },
                segment: null,
            }],
        } as never;

        const model = factExplanationModel(derived);

        expect(model.operands).toMatchObject([
            { label: "RevenueFromContractWithCustomerExcludingAssessedTax · Sep 28, 2025 – Sep 26, 2026", months: 12, nested: 0, period: "Sep 28, 2025 – Sep 26, 2026", stored: 478_834_000_000, value: 478_834_000_000 },
            { label: "RevenueFromContractWithCustomerExcludingAssessedTax · Sep 28, 2025 – Dec 27, 2025", months: 3, nested: 0, stored: 143_756_000_000, value: -143_756_000_000 },
        ]);

        expect(model.operands[0]?.ref).toMatchObject({ concept: "RevenueFromContractWithCustomerExcludingAssessedTax", end: "2026-09-26", instant: null, start: "2025-09-28" });

        expect(model.sources[0]?.value).toBe(114_477_000_000);

        expect(readableFormula(`${fy} - ${q1}`)).toBe("RevenueFromContractWithCustomerExcludingAssessedTax · Sep 28, 2025 – Sep 26, 2026 - RevenueFromContractWithCustomerExcludingAssessedTax · Sep 28, 2025 – Dec 27, 2025");

        expect(factIdText("not|a fact id")).toBeNull();

        render(<FactExplanationView fact={loaded(derived)} formula={`${fy} - ${q1}`} onOpenFiling={() => undefined} onOpenPlace={() => undefined} places={loaded(V2_FACT_PLACES)} />);

        const view = screen.getByTestId("fact-explanation");

        expect(view).not.toHaveTextContent("2025-09-28T00:00:00");

        expect(view).toHaveTextContent("478,834,000,000");

        expect(view).toHaveTextContent("114,477,000,000");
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

    it("a derived value shows its formula; the places' plan gate is a notice beside the explanation", () => {
        render(
            <FactExplanationView
                fact={loaded(V2_FACT)}
                formula="is_revenue_fy - is_revenue_q1 - is_revenue_q2 - is_revenue_q3"
                onOpenFiling={() => undefined}
                onOpenPlace={() => undefined}
                places={{ data: undefined, error: problem(403, "plan_required", "Fact places need the PRO plan."), isLoading: false }}
            />,
        );

        expect(screen.getByTestId("formula-expression")).toHaveTextContent("is_revenue_fy−is_revenue_q1−is_revenue_q2−is_revenue_q3=94,036,000,000");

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

            expect(within(rows[1]).getByRole("button", { name: "Explain Products, Q3 2026" })).toHaveTextContent("78.68 B");

            expect(within(rows[2]).getAllByRole("cell")[2]).toHaveTextContent("—");

            expect(within(rows[3]).getByRole("button", { name: "Explain Total net sales, Q3 2026" })).toHaveTextContent("109.42 B");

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
        ["presentation", "Products", AAPL_MEMBER_PRESENTATION, "f-48", "78.68"],
        ["presentation", "Total net sales", AAPL_MEMBER_PRESENTATION, "f-56", "109.42"],
        ["detailed", "Products", AAPL_MEMBER_DETAILED, "f-48", "78.68"],
    ] as const)("opens the %s %s cell's own filing from both actions without a detailed-period query", (view, caption, page, id, value) => {
        vi.mocked(useAsReportedDetailedPeriod).mockClear();

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[page]} statement="income-statement" view={view} />);

        const matches = screen.getAllByRole("button", { name: `Explain ${caption}, Q3 2026` });

        fireEvent.click(matches.find(button => button.textContent.includes(value)) ?? matches[0]);

        const explanation = screen.getByTestId("as-reported-explanation");

        if (caption === "Products") expect(within(explanation).getByText("Product")).toBeInTheDocument();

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

        const formula = screen.getByTestId("formula-expression");

        const buttons = within(formula).getAllByRole("button");

        expect(buttons).toHaveLength(2);

        expect(buttons[0]).toHaveAttribute("title", "Open the filing");

        expect(formula).toHaveTextContent("10");

        fireEvent.click(buttons[1]);

        expect(screen.getByText(/10-Q · 0000000001-26-000001/)).toBeInTheDocument();

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-highlight", "quarter-cell");

        expect(vi.mocked(useReportedValueLookup).mock.calls.every(([company]) => company === null)).toBe(true);

        closeDialog();

        click("0000000001-26-000002");

        expect(screen.getByTestId("html-viewer")).not.toHaveAttribute("data-highlight");

        expect(screen.getByTestId("html-viewer")).not.toHaveAttribute("data-anchor");
    });

    it("opens the exact computed member table from its longest proved operand and shows split metadata without a filing link", () => {
        const row = structuredClone(SYNTHETIC_Q4_MEMBER_DETAILED.data[0]);

        const fact = row.statements.income_statement?.member_facts[0];

        if (!fact?.formula) throw new Error("Missing computed member fixture");

        fact.formula.members[0].html_tag_id = "fiscal-year-native-cell";

        fact.formula.members.splice(1, 0, { split_execution_dates: ["2020-08-31"], type: "split_factor", value: 4 });

        requestStates.detailRow = row;

        render(<FinancialsStatementsView {...list} basis="as-reported" pages={[SYNTHETIC_Q4_MEMBER_PRESENTATION]} statement="income-statement" view="presentation" />);

        click("Explain Products, Q4 2026");

        expect(screen.getByText(/Split factor · Aug 31, 2020/)).toBeInTheDocument();

        expect(screen.queryByRole("button", { name: /Split factor/ })).toBeNull();

        expect(screen.getByTitle("Filing source unavailable")).toHaveTextContent("10");

        click("Show the table in the filing");

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-anchor", "fiscal-year-native-cell");

        expect(screen.getByTestId("html-viewer")).not.toHaveAttribute("data-highlight");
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
