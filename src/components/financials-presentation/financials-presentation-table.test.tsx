// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { V2AsReportedPresentationNode, V2StatementPeriod } from "@/lib/api/types";

import type { PresentationPeriod, StandardizedPresentationFactRaw } from "./types";

import { FinancialsPresentationTable } from "./financials-presentation-table";
import { addFactTypes, mergedTreeRows } from "./utils";

const chartDialogSpy = vi.fn();

vi.mock("@/components/metric-chart/metric-chart-dialog", async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();

    return {
        ...actual,
        ChartRowButton: ({ label, onOpen }: { label: string; onOpen: () => void }) => (
            <button aria-label={`Chart ${label}`} onClick={onOpen} type="button">
                Chart
            </button>
        ),
        MetricChartDialog: (props: Record<string, unknown>) => {
            chartDialogSpy(props);

            return null;
        },
    };
});

const setSelectedRowSpy = vi.fn();

vi.mock("@/components/metric-chart/use-chart-selection", () => ({
    useChartSelection: (rows: Array<unknown>) => [rows[0] ?? null, setSelectedRowSpy],
}));

const explainDialogSpy = vi.fn();

vi.mock("./as-reported-explain-dialog", () => ({
    AsReportedExplainDialog: (props: Record<string, unknown>) => {
        explainDialogSpy(props);

        return null;
    },
}));

vi.mock("@/components/reference/metric-catalog-link", () => ({ MetricCatalogLink: () => null }));

afterEach(() => {
    cleanup();

    chartDialogSpy.mockClear();

    explainDialogSpy.mockClear();

    setSelectedRowSpy.mockClear();
});

const fact = (
    id: string,
    value: null | number,
    children?: Array<StandardizedPresentationFactRaw>,
    overrides: Partial<StandardizedPresentationFactRaw> = {},
): StandardizedPresentationFactRaw => ({
    children,
    currency: "USD",
    metric_id: id,
    proof_status: "complete",
    quality: "reported",
    reason_codes: [],
    scale: 6,
    source_kind: "xbrl",
    unit: "usd",
    unit_kind: "money",
    value,
    ...overrides,
});

const periods: Array<PresentationPeriod> = [
    {
        facts: [
            fact("bs_cash_and_cash_equivalents", 53, undefined, {
                proof_status: "complete",
                quality: "estimated",
                reason_codes: ["estimated_residual_average_shares"],
                source_kind: "calculation",
            }),
        ],
        label: "Q3 2027",
        preliminary: true,
    },
    {
        facts: [
            fact("bs_total_assets", 200, [
                fact("bs_cash_and_cash_equivalents", 99),
                fact("bs_inventory_current", 31, undefined, {
                    proof_status: "complete",
                    quality: "calculated",
                    source_kind: "calculation",
                }),
            ]),
        ],
        label: "Q2 2027",
    },
    {
        facts: [
            fact("bs_total_assets", 180, [
                fact("bs_inventory_current", 25, undefined, {
                    proof_status: "unavailable",
                    quality: null,
                    reason_codes: ["insufficient_evidence"],
                    source_kind: null,
                }),
                fact("bs_goodwill", 8),
            ]),
        ],
        label: "Q1 2027",
    },
];

describe("Presentation across statement periods", () => {
    it("shows older-only metrics, retains per-column Standardized quality markers, and leaves empty cells unmarked", () => {
        render(<FinancialsPresentationTable periods={periods} statement="balance-sheet" />);

        const inventoryLabel = "Inventory, Current";

        const inventory = screen.getByText(inventoryLabel).closest("tr")!;

        const cells = within(inventory).getAllByRole("cell");

        // Column 0 (Q3 2027): empty cell has no marker; Col 1 (Q2 2027): Calculated (◇); Col 2 (Q1 2027): Unknown (?)
        expect(cells[1]).toHaveTextContent("—");

        expect(cells[1].querySelector("[data-quality-marker]")).toBeNull();

        expect(cells[2].querySelector("[data-quality-marker='calculated']")).not.toBeNull();

        expect(cells[2].querySelector("span[aria-describedby]")).toHaveAccessibleDescription("31.00 Calculated");

        expect(cells[3].querySelector("[data-quality-marker='unknown']")).not.toBeNull();

        expect(cells[3].querySelector("span[aria-describedby]")).toHaveAccessibleDescription("25.00 Unknown quality");

        // Cash in Q3 2027 (preliminary column 0) is Estimated (≈), while Q2 2027 (column 1) is Reported (no marker).
        const cashRow = screen.getByText("Cash and Cash Equivalents").closest("tr")!;

        const cashCells = within(cashRow).getAllByRole("cell");

        expect(cashCells[1].querySelector("[data-quality-marker='estimated']")).not.toBeNull();

        expect(cashCells[1].querySelector("span[aria-describedby]")).toHaveAccessibleDescription("53.00 Estimated");

        expect(cashCells[2].querySelector("[data-quality-marker]")).toBeNull();

        // Toolbar legend shows Calculated, Estimated, and Unknown quality.
        expect(screen.getByTestId("computed-legend")).toHaveTextContent("Calculated");

        expect(screen.getByTestId("estimated-legend")).toHaveTextContent("Estimated");

        expect(screen.getByTestId("unknown-legend")).toHaveTextContent("Unknown quality");

        expect(screen.getByText("Goodwill")).toBeInTheDocument();

        expect(within(screen.getByText("Q3 2027").closest("th")!).getByText("Preliminary")).toBeInTheDocument();

        expect(within(screen.getByText("Q2 2027").closest("th")!).queryByText("Preliminary")).toBeNull();

        // Collapse all hides child rows (Calculated, Estimated, Unknown) and removes the legend.
        fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));

        expect(screen.queryByText(inventoryLabel)).toBeNull();

        expect(screen.queryByTestId("quality-legend")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Expand all" }));

        expect(screen.getByText(inventoryLabel)).toBeInTheDocument();

        expect(screen.getByTestId("quality-legend")).toBeInTheDocument();
    });

    it("deduplicates moved metrics, retains per-column Standardized nodes in mergedTreeRows, and handles empty periods", () => {
        const typed = (facts: Array<StandardizedPresentationFactRaw>, preliminary = true) => ({ facts: addFactTypes(facts), preliminary });

        const newest = typed([fact("a", 1, [fact("b", 2, undefined, { quality: "estimated" })])]);

        const older = typed([fact("b", 2, [fact("a", 1), fact("c", 3, undefined, { quality: null })])], false);

        const rows = mergedTreeRows([typed([]), newest, older]);

        // Baseline is `older` (non-preliminary), so hierarchy follows `older`, while column indices stay 1 (newest) and 2 (older).
        expect(rows.map(row => [row.metricId, row.parentId, row.depth, row.hasChildren])).toEqual([
            ["b", null, 0, true],
            ["a", "b", 1, false],
            ["c", "b", 1, false],
        ]);

        const rowB = rows.find(row => row.metricId === "b")!;

        expect(rowB.standardizedNodes?.get(1)?.quality).toBe("estimated");

        expect(rowB.standardizedNodes?.get(2)?.quality).toBe("reported");

        expect(rows.find(row => row.metricId === "c")?.standardizedNodes?.get(2)?.quality).toBeNull();

        expect(newest.facts[0].children).toHaveLength(1);

        expect(mergedTreeRows([])).toEqual([]);
    });

    it("marks Calculated (◇), Estimated (≈), and Unknown (?) As-Reported cells in button and span branches while keeping chart data unscaled", () => {
        const reportedPeriod: V2StatementPeriod = {
            calendar_quarter: 4,
            calendar_year: 2026,
            company: { cik: "0000320193", ticker: "AAPL" },
            currency: "USD",
            fiscal_quarter: 4,
            fiscal_year: 2026,
            period: "quarterly",
            period_end: "2026-09-26",
            period_start: "2026-06-28",
            source: {
                accession: "0000320193-26-000026",
                filed_at: "2026-11-01T20:00:00Z",
                form: "10-K",
                is_preliminary: false,
                restated: false,
            },
            statements: {},
        };

        const groupNode: V2AsReportedPresentationNode = {
            children: [
                {
                    company_label: "Products",
                    concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                    depth: 1,
                    dimensions: [{ axis: "srt:ProductOrServiceAxis", member: "us-gaap:ProductMember" }],
                    key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ProductMember",
                    label: "Net sales",
                    proof_status: "complete",
                    quality: "calculated",
                    source_kind: "calculation",
                    value: 82_904_000_000,
                },
                {
                    company_label: "Services",
                    concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                    depth: 1,
                    dimensions: [{ axis: "srt:ProductOrServiceAxis", member: "us-gaap:ServiceMember" }],
                    key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ServiceMember",
                    label: "Net sales",
                    proof_status: "complete",
                    quality: "reported",
                    source_kind: "xbrl",
                    value: 31_573_000_000,
                },
                {
                    company_label: "Total net sales",
                    concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                    depth: 2,
                    is_total: true,
                    key: "RevenueFromContractWithCustomerExcludingAssessedTax",
                    label: "Net sales",
                    proof_status: "complete",
                    quality: "reported",
                    source_kind: "xbrl",
                    value: 114_477_000_000,
                },
            ],
            concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
            depth: 0,
            key: "RevenueFromContractWithCustomerExcludingAssessedTax#group",
            label: "Net sales",
        };

        const spanOnlyCalculated: V2AsReportedPresentationNode = {
            company_label: "Selling, general and administrative",
            concept: "SellingGeneralAndAdministrativeExpense",
            depth: 0,
            key: "SellingGeneralAndAdministrativeExpense",
            label: "Selling, General and Administrative Expense",
            proof_status: "complete",
            quality: "calculated",
            source_kind: "calculation",
            value: 0,
        };

        const estimatedShares: V2AsReportedPresentationNode = {
            company_label: "Basic shares",
            concept: "WeightedAverageNumberOfSharesOutstandingBasic",
            depth: 0,
            key: "WeightedAverageNumberOfSharesOutstandingBasic",
            label: "Weighted Average Number of Shares Outstanding, Basic",
            proof_status: "complete",
            quality: "estimated",
            source_kind: "calculation",
            value: 1_771_358_696,
        };

        const unknownQualityNode: V2AsReportedPresentationNode = {
            company_label: "Other unverified line",
            concept: "OtherOperatingIncomeExpenseNet",
            depth: 0,
            key: "OtherOperatingIncomeExpenseNet",
            label: "Other Operating Income (Expense), Net",
            proof_status: "unavailable",
            quality: null,
            reason_codes: ["insufficient_evidence"],
            source_kind: null,
            value: 500_000_000,
        };

        const tinyEps: V2AsReportedPresentationNode = {
            company_label: "Tiny EPS",
            concept: "EarningsPerShareBasic",
            depth: 0,
            key: "EarningsPerShareBasic",
            label: "Earnings Per Share, Basic",
            proof_status: "complete",
            quality: "reported",
            source_kind: "xbrl",
            value: -0.001,
        };

        const customCollision: V2AsReportedPresentationNode = {
            company_label: "Custom EPS",
            concept: "acme:EarningsPerShareBasic",
            depth: 0,
            key: "acme:EarningsPerShareBasic",
            label: "Custom EPS",
            proof_status: "complete",
            quality: "reported",
            source_kind: "xbrl",
            value: 12_345,
        };

        const reportedPeriods: Array<PresentationPeriod> = [
            {
                facts: [groupNode, estimatedShares, unknownQualityNode, tinyEps, customCollision],
                label: "Q4 2026",
                reportedPeriod,
            },
            {
                // No reportedPeriod exercises the non-button span branch.
                facts: [spanOnlyCalculated, { ...tinyEps, value: 0.001 }],
                label: "Q3 2026",
            },
        ];

        render(
            <FinancialsPresentationTable
                asReported
                periods={reportedPeriods}
                reportedCurrency="USD"
                statement="income-statement"
            />,
        );

        // Toolbar shows unified scale note and conditional quality legend.
        expect(screen.getByTestId("financials-meta")).toHaveTextContent(
            "USD in millions · shares in millions · per-share in USD · unscaled rows as reported",
        );

        expect(screen.getByTestId("computed-legend")).toHaveTextContent("Calculated");

        expect(screen.getByTestId("estimated-legend")).toHaveTextContent("Estimated");

        expect(screen.getByTestId("unknown-legend")).toHaveTextContent("Unknown quality");

        // Button branch: Calculated (◇) announces formatted amount + Calculated.
        const calcButton = screen.getByRole("button", { name: "Explain Products, Q4 2026" });

        expect(calcButton).toHaveAccessibleName("Explain Products, Q4 2026");

        expect(calcButton).toHaveAccessibleDescription("82,904 Calculated");

        expect(calcButton.querySelector("[data-quality-marker='calculated']")).not.toBeNull();

        // Clicking a calculated cell opens AsReportedExplainDialog without triggering a chart row click.
        fireEvent.click(calcButton);

        expect(setSelectedRowSpy).not.toHaveBeenCalled();

        expect(explainDialogSpy.mock.calls.at(-1)?.[0]).toMatchObject({
            target: {
                concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                displayedText: "82,904",
                fact: { quality: "calculated", value: 82_904_000_000 },
                period: "Products · Q4 2026",
            },
        });

        // Estimated button (≈) announces formatted amount + Estimated.
        const estButton = screen.getByRole("button", { name: "Explain Basic shares, Q4 2026" });

        expect(estButton).toHaveAccessibleDescription("1,771.36 Estimated");

        expect(estButton.querySelector("[data-quality-marker='estimated']")).not.toBeNull();

        // Unknown quality button (?) announces Unknown quality and does NOT trigger detailedPeriod fetch when unavailable.
        const unknownButton = screen.getByRole("button", { name: "Explain Other unverified line, Q4 2026" });

        expect(unknownButton).toHaveAccessibleDescription("500 Unknown quality");

        expect(unknownButton.querySelector("[data-quality-marker='unknown']")).not.toBeNull();

        fireEvent.click(unknownButton);

        expect(explainDialogSpy.mock.calls.at(-1)?.[0]).toMatchObject({
            target: {
                detailedPeriod: undefined,
                fact: { proof_status: "unavailable", quality: null, value: 500_000_000 },
            },
        });

        // Reported button has formatted amount description without marker.
        const reportedButton = screen.getByRole("button", { name: "Explain Services, Q4 2026" });

        expect(reportedButton).toHaveAccessibleName("Explain Services, Q4 2026");

        expect(reportedButton).toHaveAccessibleDescription("31,573");

        expect(reportedButton.querySelector("[data-quality-marker]")).toBeNull();

        // Span branch (calculated zero): announces formatted amount + Calculated description with marker.
        const sgaRow = screen.getByText("Selling, general and administrative").closest("tr")!;

        const sgaSpanCell = within(sgaRow).getAllByRole("cell")[2];

        const sgaSpan = sgaSpanCell.querySelector("span[aria-describedby]")!;

        expect(sgaSpan).toHaveAccessibleDescription("0 Calculated");

        expect(sgaSpan.querySelector("[data-quality-marker='calculated']")).not.toBeNull();

        // ±0.001 EPS extends precision without K/M/B; custom namespace stays unscaled and distinguished.
        const epsRow = screen.getByText("Tiny EPS").closest("tr")!;

        expect(within(epsRow).getAllByRole("cell")[1]).toHaveTextContent("-0.001");

        expect(within(epsRow).getAllByRole("cell")[2]).toHaveTextContent("0.001");

        const customRow = screen.getByText("Custom EPS").closest("tr")!;

        expect(within(customRow).getAllByRole("cell")[0]).toHaveTextContent("Unscaled");

        expect(within(customRow).getAllByRole("cell")[1]).toHaveTextContent("12,345");

        // As-Reported label wraps instead of truncating.
        const sgaLabel = screen.getByText("Selling, general and administrative");

        expect(sgaLabel).toHaveClass("whitespace-normal");

        expect(sgaLabel).not.toHaveClass("truncate");

        // Chart dialog keeps raw unscaled values and compact formatter across collapse/expand.
        const chartPropsBefore = chartDialogSpy.mock.calls.at(-1)?.[0] as {
            data: Array<{ period: string; value: null | number | undefined }>;
            formatValue?: (value: number) => string;
        };

        expect(chartPropsBefore.data[0]?.value).toBe(82_904_000_000);

        expect(chartPropsBefore.formatValue?.(82_904_000_000)).toBe("82.90 B");

        // Collapsing Net sales hides Products (calculated), keeping scale stable and legend visible due to SG&A.
        fireEvent.click(screen.getByRole("button", { name: "Collapse Net sales" }));

        expect(screen.queryByRole("button", { name: "Explain Products, Q4 2026" })).toBeNull();

        expect(screen.getByTestId("financials-meta")).toHaveTextContent("USD in millions");

        expect(screen.getByTestId("computed-legend")).toBeInTheDocument();

        const chartPropsAfter = chartDialogSpy.mock.calls.at(-1)?.[0] as {
            formatValue?: (value: number) => string;
        };

        expect(chartPropsAfter.formatValue?.(82_904_000_000)).toBe("82.90 B");
    });

    it("hides the calculated legend when the only calculated cells are collapsed and restores it on expand", () => {
        const groupOnlyCalculated: Array<PresentationPeriod> = [
            {
                facts: [
                    {
                        children: [
                            {
                                company_label: "Products",
                                concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                                depth: 1,
                                dimensions: [{ axis: "srt:ProductOrServiceAxis", member: "us-gaap:ProductMember" }],
                                key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ProductMember",
                                label: "Net sales",
                                proof_status: "complete",
                                quality: "calculated",
                                source_kind: "calculation",
                                value: 500_000_000,
                            },
                        ],
                        concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
                        depth: 0,
                        key: "RevenueFromContractWithCustomerExcludingAssessedTax#group",
                        label: "Net sales",
                    },
                ],
                label: "Q4 2026",
            },
        ];

        render(<FinancialsPresentationTable asReported periods={groupOnlyCalculated} statement="income-statement" />);

        expect(screen.getByTestId("computed-legend")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Collapse Net sales" }));

        expect(screen.queryByTestId("computed-legend")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Expand Net sales" }));

        expect(screen.getByTestId("computed-legend")).toBeInTheDocument();
    });

    it("renders SPOT-shaped facts[].children with two depth-0 headers, separate depth-1 Basic/Diluted children, independent collapse/expand, and aligned multi-period values", () => {
        const makeSpotFacts = (values: { epsBasic: number; epsDiluted: number; sharesBasic: number; sharesDiluted: number }): Array<V2AsReportedPresentationNode> => [
            {
                children: [
                    {
                        company_label: "Basic",
                        concept: "html:earnings_per_share_basic",
                        currency: "EUR",
                        depth: 1,
                        key: "html:earnings_per_share_basic",
                        label: "Basic",
                        proof_status: "complete",
                        quality: "reported",
                        source_kind: "html",
                        unit: "eur/shares",
                        unit_kind: "per_share",
                        value: values.epsBasic,
                    },
                    {
                        company_label: "Diluted",
                        concept: "html:earnings_per_share_diluted",
                        currency: "EUR",
                        depth: 1,
                        key: "html:earnings_per_share_diluted",
                        label: "Diluted",
                        proof_status: "complete",
                        quality: "reported",
                        source_kind: "html",
                        unit: "eur/shares",
                        unit_kind: "per_share",
                        value: values.epsDiluted,
                    },
                ],
                company_label: "Earnings per share",
                concept: "html:earnings_per_share",
                depth: 0,
                key: "html:earnings_per_share",
                label: "Earnings per share",
                value: null,
            },
            {
                children: [
                    {
                        company_label: "Basic",
                        concept: "html:weighted_average_ordinary_shares_basic",
                        depth: 1,
                        key: "html:weighted_average_ordinary_shares_basic",
                        label: "Basic",
                        proof_status: "complete",
                        quality: "reported",
                        source_kind: "html",
                        unit: "shares",
                        unit_kind: "shares",
                        value: values.sharesBasic,
                    },
                    {
                        company_label: "Diluted",
                        concept: "html:weighted_average_ordinary_shares_diluted",
                        depth: 1,
                        key: "html:weighted_average_ordinary_shares_diluted",
                        label: "Diluted",
                        proof_status: "complete",
                        quality: "reported",
                        source_kind: "html",
                        unit: "shares",
                        unit_kind: "shares",
                        value: values.sharesDiluted,
                    },
                ],
                company_label: "Weighted-average ordinary shares",
                concept: "html:weighted_average_ordinary_shares",
                depth: 0,
                key: "html:weighted_average_ordinary_shares",
                label: "Weighted-average ordinary shares",
                value: null,
            },
        ];

        const spotPeriods: Array<PresentationPeriod> = [
            { facts: makeSpotFacts({ epsBasic: 3.28, epsDiluted: 3.19, sharesBasic: 205_100_000, sharesDiluted: 210_900_000 }), label: "Q3 2025" },
            { facts: makeSpotFacts({ epsBasic: 1.48, epsDiluted: 1.44, sharesBasic: 204_200_000, sharesDiluted: 209_800_000 }), label: "Q2 2025" },
        ];

        render(<FinancialsPresentationTable asReported periods={spotPeriods} reportedCurrency="EUR" statement="income-statement" />);

        // Two depth-0 headers, no statement root, four depth-1 children (two Basic, two Diluted).
        expect(screen.queryByText("Income Statement")).toBeNull();

        expect(screen.getByText("Earnings per share")).toBeInTheDocument();

        expect(screen.getByText("Weighted-average ordinary shares")).toBeInTheDocument();

        expect(screen.getAllByText("Basic")).toHaveLength(2);

        expect(screen.getAllByText("Diluted")).toHaveLength(2);

        // Depth-0 header rows with null values are not clickable and have no chart button, while data rows remain chartable.
        const epsHeaderRow = screen.getByText("Earnings per share").closest("tr")!;

        expect(epsHeaderRow).not.toHaveClass("clickable-financial-row");

        expect(within(epsHeaderRow).queryByRole("button", { name: /^Chart / })).toBeNull();

        setSelectedRowSpy.mockClear();

        fireEvent.click(epsHeaderRow);

        expect(setSelectedRowSpy).not.toHaveBeenCalled();

        const sharesHeaderRow = screen.getByText("Weighted-average ordinary shares").closest("tr")!;

        expect(sharesHeaderRow).not.toHaveClass("clickable-financial-row");

        expect(within(sharesHeaderRow).queryByRole("button", { name: /^Chart / })).toBeNull();

        // Multi-period alignment: EPS Basic row has 3.28 (Q3 2025) and 1.48 (Q2 2025); Shares Basic (scaled in millions) has 205.1 and 204.2.
        const basicRows = screen.getAllByText("Basic").map(node => node.closest("tr")!);

        expect(basicRows[0]).toHaveClass("clickable-financial-row");

        expect(within(basicRows[0]).getByRole("button", { name: /^Chart / })).toBeInTheDocument();

        fireEvent.click(basicRows[0]);

        expect(setSelectedRowSpy).toHaveBeenCalledTimes(1);

        expect(within(basicRows[0]).getAllByRole("cell")[1]).toHaveTextContent("3.28");

        expect(within(basicRows[0]).getAllByRole("cell")[2]).toHaveTextContent("1.48");

        expect(within(basicRows[1]).getAllByRole("cell")[1]).toHaveTextContent("205.1");

        expect(within(basicRows[1]).getAllByRole("cell")[2]).toHaveTextContent("204.2");

        // Collapse Earnings per share only: hides EPS Basic/Diluted while Shares Basic/Diluted remain visible.
        fireEvent.click(screen.getByRole("button", { name: "Collapse Earnings per share" }));

        expect(screen.getAllByText("Basic")).toHaveLength(1);

        expect(screen.getAllByText("Diluted")).toHaveLength(1);

        expect(screen.getByText("205.1")).toBeInTheDocument();

        expect(screen.queryByText("3.28")).toBeNull();

        // Re-expand Earnings per share and collapse Weighted-average ordinary shares independently.
        fireEvent.click(screen.getByRole("button", { name: "Expand Earnings per share" }));

        fireEvent.click(screen.getByRole("button", { name: "Collapse Weighted-average ordinary shares" }));

        expect(screen.getAllByText("Basic")).toHaveLength(1);

        expect(screen.getAllByText("Diluted")).toHaveLength(1);

        expect(screen.getByText("3.28")).toBeInTheDocument();

        expect(screen.queryByText("205.1")).toBeNull();
    });

    it("leaves Standardized rows with no numeric values unclickable while keeping rows with zero chartable", () => {
        const standardizedPeriods: Array<PresentationPeriod> = [
            {
                facts: [
                    fact("is_section_header", null, [
                        fact("is_other_income", 0),
                    ]),
                ],
                label: "Q4 2026",
            },
            {
                facts: [
                    fact("is_section_header", null, [
                        fact("is_other_income", null),
                    ]),
                ],
                label: "Q3 2026",
            },
        ];

        render(<FinancialsPresentationTable periods={standardizedPeriods} statement="income-statement" />);

        const headerRow = screen.getByText("Section Header").closest("tr")!;

        expect(headerRow).not.toHaveClass("clickable-financial-row");

        expect(headerRow).toHaveClass("hover:bg-transparent");

        expect(within(headerRow).queryByRole("button", { name: /^Chart / })).toBeNull();

        setSelectedRowSpy.mockClear();

        fireEvent.click(headerRow);

        expect(setSelectedRowSpy).not.toHaveBeenCalled();

        const zeroRow = screen.getByText("Other Income").closest("tr")!;

        expect(zeroRow).toHaveClass("clickable-financial-row");

        expect(within(zeroRow).getByRole("button", { name: /^Chart / })).toBeInTheDocument();

        fireEvent.click(zeroRow);

        expect(setSelectedRowSpy).toHaveBeenCalledTimes(1);
    });
});
