// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FinancialsSearch } from "@/components/financials-pages/financials-search";
import type { V2StatementPeriod } from "@/lib/api/types";

import { financialsSearchSchema } from "@/components/financials-pages/financials-search";
import { FLOW_SEGMENTS_PAGE, FlowFinancials } from "@/components/financials-pages/flow";
import { financialViewsFor } from "@/components/financials-pages/views";
import { ApiRequestError } from "@/lib/api/errors";
import { useV2FinancialsInfinite, useV2SegmentsInfinite } from "@/lib/api/queries";
import { NO_CALCULATION_TEXT } from "@/lib/financials/flow/build-flow-graph";
import { exportFlowPng } from "@/lib/financials/flow/export-png";
import { AAPL_FY2026_Q4_MEMBERS, AAPL_FY2026_Q4_SEGMENTS, fixtureFacts, fixtureRow, syntheticReportedRow } from "@/lib/financials/flow/flow-fixtures";
import * as memberComposition from "@/lib/financials/flow/members";
import * as segmentComposition from "@/lib/financials/flow/segments";
import { CALCULATED_FLOW_NOTE, ESTIMATED_FLOW_NOTE, FLOW_TOTALS_ONLY_NOTES } from "@/lib/financials/flow/statement-view";

const route = vi.hoisted(() => ({ search: {} as Record<string, unknown> }));

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
    Link: ({ children, to, ...props }: React.ComponentPropsWithoutRef<"a"> & { to: string }) => <a {...props} href={to}>{children}</a>,
    // The in-place updater: applies the patch to the mocked URL state (the test re-renders).
    useNavigate: () => (options: { search: (prev: Record<string, unknown>) => Record<string, unknown> }) => {
        route.search = options.search(route.search);
    },
    useSearch: () => route.search,
}));

// Keep the server functions (TanStack Start) unloaded.
vi.mock("@/lib/api/queries", () => ({
    useFinancialStatementFilings: vi.fn(() => ({ complete: true, data: { pages: [] }, error: null, isFetching: false, isLoading: false, protocolError: null })),
    useV2FinancialsInfinite: vi.fn(),
    useV2SegmentsInfinite: vi.fn(),
}));

vi.mock("@/lib/financials/flow/export-png", async importOriginal => ({
    ...await importOriginal<object>(),
    exportFlowPng: vi.fn(() => Promise.resolve()),
}));

// The plan badges read `/v1/me`: none.
vi.mock("@/components/ui/credit-hint", async importOriginal => ({
    ...await importOriginal<object>(),
    PlanBadge: () => null,
    usePlanAllows: () => null,
}));

const financials = vi.mocked(useV2FinancialsInfinite);

const segments = vi.mocked(useV2SegmentsInfinite);

const SYNTHETIC_Q4 = syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "income-statement");

const SYNTHETIC_Q3 = { ...SYNTHETIC_Q4, fiscal_quarter: 3, source: { ...SYNTHETIC_Q4.source, accession: "0000320193-26-000013", form: "10-Q" } } as V2StatementPeriod;

const page = (rows: Array<V2StatementPeriod>, more = false) => ({ data: rows, has_more: more, meta: {}, next_cursor: more ? "c2" : null });

function answer(rows: Array<V2StatementPeriod> | null, { error = null, fetchNextPage = vi.fn(), more = false }: { error?: unknown; fetchNextPage?: () => void; more?: boolean } = {}) {
    financials.mockReturnValue({
        data: rows ? { pageParams: [null], pages: [page(rows, more)] } : undefined,
        error,
        fetchNextPage,
        hasNextPage: more,
        isFetchingNextPage: false,
        isLoading: false,
        isSuccess: !error && rows !== null,
    } as unknown as ReturnType<typeof useV2FinancialsInfinite>);
}

const tabs = <div>tabs</div>;

const view = (basis: "as-reported" | "standardized" = "as-reported") => render(<FlowFinancials basis={basis} tabs={tabs} ticker="AAPL" />);

const lastInput = () => financials.mock.calls.at(-1)![0];

beforeEach(() => {
    route.search = { layout: "flow" } satisfies FinancialsSearch;

    segments.mockReturnValue({ data: { pageParams: [null], pages: [{ data: AAPL_FY2026_Q4_SEGMENTS, has_more: false, meta: {}, next_cursor: null }] }, error: null, isLoading: false, isSuccess: true } as unknown as ReturnType<typeof useV2SegmentsInfinite>);

    // jsdom has no layout: a 1000 px wide frame.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 600, width: 1000 } as DOMRect);
});

afterEach(() => {
    cleanup();

    vi.clearAllMocks();

    vi.restoreAllMocks();
});

describe("Financials Flow tab", () => {
    it("is a view of the Standardized and As reported tabs, not a tab of its own", () => {
        expect(financialViewsFor(["financials"]).map(tab => tab.label)).not.toContain("Flow");

        answer([SYNTHETIC_Q4]);

        view();

        expect(screen.getByRole("button", { name: "Flow" })).toHaveAttribute("aria-pressed", "true");

        fireEvent.click(screen.getByRole("button", { name: "Detailed" }));

        expect(route.search.layout).toBe("detailed");
    });

    it("asks the detailed statement (as reported, as filed, 8 a page) and draws the Sankey", () => {
        answer([SYNTHETIC_Q4]);

        view();

        expect(lastInput()).toMatchObject({ basis: "as-reported", company: "AAPL", displaySign: undefined, limit: 8, period: "quarterly", statement: ["income-statement"], view: "detailed" });

        expect(screen.getByRole("group", { name: /AAPL income statement as reported, FY2026 Q4/u })).toBeInTheDocument();

        expect(screen.getByText(/^FY2026 Q4 · 10-K · filed /u)).toBeInTheDocument();

        expect(screen.getByText(/^Source: 10-K filed/u)).toBeInTheDocument();

        // No segment input chosen: the segments hook stays idle (no request, no credit).
        expect(segments.mock.calls.at(-1)![0].company).toBe("");
    });

    it("the tab sets the basis; the statement and period switches change the request", () => {
        answer([SYNTHETIC_Q4]);

        const { rerender } = view("standardized");

        fireEvent.click(screen.getByRole("button", { name: "Annual" }));

        route.search = { ...route.search, statement: "balance-sheet" };

        rerender(<FlowFinancials basis="standardized" tabs={tabs} ticker="AAPL" />);

        expect(lastInput()).toMatchObject({ basis: "standardized", period: "annual", statement: ["balance-sheet"], view: "detailed" });
    });

    it("older / newer walk the loaded periods and fetch the next page at the end", () => {
        const fetchNextPage = vi.fn();

        answer([SYNTHETIC_Q4], { fetchNextPage, more: true });

        const { rerender } = view();

        expect(screen.getByRole("button", { name: "Newer period" })).toBeDisabled();

        fireEvent.click(screen.getByRole("button", { name: "Older period" }));

        expect(fetchNextPage).toHaveBeenCalledTimes(1);

        answer([SYNTHETIC_Q4, SYNTHETIC_Q3]);

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.getByText(/^FY2026 Q3 · 10-Q · filed /u)).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "Older period" })).toBeDisabled();

        fireEvent.click(screen.getByRole("button", { name: "Newer period" }));

        expect(screen.getByText(/^FY2026 Q4 · 10-K · filed /u)).toBeInTheDocument();
    });

    it("retries the same older period after a failed page without skipping its first row", () => {
        const fetchNextPage = vi.fn();

        answer([SYNTHETIC_Q4], { fetchNextPage, more: true });

        const { rerender } = view();

        fireEvent.click(screen.getByRole("button", { name: "Older period" }));

        answer([SYNTHETIC_Q4], { error: new Error("Unavailable"), fetchNextPage, more: true });

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.getByText(/^FY2026 Q4 · 10-K · filed /u)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Older period" }));

        expect(fetchNextPage).toHaveBeenCalledTimes(2);

        answer([SYNTHETIC_Q4, SYNTHETIC_Q3, { ...SYNTHETIC_Q3, fiscal_quarter: 2 }]);

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.getByText(/^FY2026 Q3 · 10-Q · filed /u)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Newer period" }));

        expect(screen.getByText(/^FY2026 Q4 · 10-K · filed /u)).toBeInTheDocument();
    });

    it("keeps the last period when an exhausted next page adds no rows", () => {
        answer([SYNTHETIC_Q4], { more: true });

        const { rerender } = view();

        fireEvent.click(screen.getByRole("button", { name: "Older period" }));

        answer([SYNTHETIC_Q4]);

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.getByText(/^FY2026 Q4 · 10-K · filed /u)).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "Older period" })).toBeDisabled();
    });

    it("Save as PNG draws the shown SVG under the period's file name", async () => {
        answer([SYNTHETIC_Q4]);

        view();

        await act(() => {
            fireEvent.click(screen.getByRole("button", { name: "Save as PNG" }));

            return Promise.resolve();
        });

        expect(exportFlowPng).toHaveBeenCalledWith(expect.any(SVGSVGElement), "AAPL-income-statement-as-reported-FY2026Q4.png", {
            source: expect.stringMatching(/^Source: 10-K filed /u) as string,
            title: "AAPL · Income statement (as reported) · FY2026 Q4",
        });
    });

    it("segment inputs: asks `/v1/segments` for the period's family and draws the members", () => {
        route.search = { flowSegments: "product", layout: "flow" };

        answer([SYNTHETIC_Q4]);

        view();

        // Exactly the drawn quarter (Data API 19.1.0 `fiscal_quarter`), one page of the family's members.
        expect(segments.mock.calls.at(-1)![0]).toMatchObject({ company: "AAPL", fiscalQuarter: 4, fiscalYearGte: 2026, fiscalYearLte: 2026, limit: FLOW_SEGMENTS_PAGE, period: "quarterly", segmentIds: ["seg_revenue_product"] });

        expect(screen.getByText(/^Revenue by product \(Product Or Service\) flows into Net sales/u)).toBeInTheDocument();

        expect(screen.queryByText(/segment values for this period: the segment inputs may be incomplete/u)).not.toBeInTheDocument();
    });

    it("segment inputs of an annual row ask the fiscal year without a quarter (the API refuses one with `period=annual`)", () => {
        route.search = { flowSegments: "product", layout: "flow", period: "annual" };

        // An annual row carries fiscal_quarter 4 (the spec): it must not become a quarter filter.
        answer([{ ...SYNTHETIC_Q4, fiscal_quarter: 4, period: "annual" } as V2StatementPeriod]);

        view();

        const input = segments.mock.calls.at(-1)![0];

        expect(input).toMatchObject({ company: "AAPL", fiscalYearGte: 2026, fiscalYearLte: 2026, period: "annual" });

        expect(input.fiscalQuarter).toBeUndefined();
    });

    it("the Balance Sheet offers only Off and goodwill, without changing the saved business wire value", async () => {
        route.search = { layout: "flow", statement: "balance-sheet" };

        answer([syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "balance-sheet")]);

        const { rerender } = view();

        const picker = screen.getByRole("button", { name: "Segment inputs" });

        expect(picker).toHaveAccessibleDescription("Off");

        fireEvent.click(picker);

        const goodwill = await screen.findByRole("menuitemradio", { name: "Goodwill by business segment" });

        expect(screen.getAllByRole("menuitemradio")).toHaveLength(2);

        expect(screen.getByRole("menuitemradio", { name: "Off" })).toHaveAttribute("aria-checked", "true");

        fireEvent.click(goodwill);

        expect(route.search.flowSegments).toBe("business");

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(picker).toHaveTextContent("Goodwill by business segment");

        expect(picker).toHaveAccessibleDescription(/No segment values are available for the selected/u);

        expect(segments).toHaveBeenLastCalledWith(expect.objectContaining({ company: "AAPL", fiscalQuarter: 4, period: "quarterly", segmentIds: ["seg_goodwill_business_segment"] }));

        fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));

        expect(route.search.flowSegments).toBeUndefined();
    });

    it.each(["annual", "ytd", "ttm"] as const)("keeps Balance Sheet goodwill period rules for %s", (period) => {
        route.search = { flowSegments: "business", layout: "flow", period, statement: "balance-sheet" };

        answer([{ ...syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "balance-sheet"), period }]);

        view();

        if (period === "annual") {
            expect(segments).toHaveBeenLastCalledWith(expect.objectContaining({ company: "AAPL", fiscalQuarter: undefined, fiscalYearGte: 2026, fiscalYearLte: 2026, period, segmentIds: ["seg_goodwill_business_segment"] }));
        }
        else {
            expect(segments.mock.calls.every(([input]) => input.company === "")).toBe(true);

            expect(screen.getByText(/Goodwill by segment is a period-end value/u)).toBeVisible();

            expect(screen.queryByText(/No segment values are available for the selected/u)).not.toBeInTheDocument();
        }
    });

    it("Cash Flow keeps a stale choice hidden and idle through Reset, then Balance Sheet restores it", async () => {
        route.search = { flowColors: "node", flowSegments: "business", layout: "flow", statement: "cash-flow" };

        answer([syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "cash-flow")]);

        const { rerender } = view();

        expect(screen.queryByRole("button", { name: "Segment inputs" })).not.toBeInTheDocument();

        expect(screen.queryByText(/Reported operating segments|No segment values are available|Goodwill by segment is a period-end value|Loading segment inputs|Segment inputs could not be loaded/u)).not.toBeInTheDocument();

        expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();

        expect(screen.getByLabelText("As of")).toBeVisible();

        expect(screen.getByRole("button", { name: "From filing" })).toBeVisible();

        route.search = { ...route.search, asOf: "2026-10-31" };

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));

        expect(route.search).toMatchObject({ asOf: undefined, flowColors: "node", flowSegments: "business", layout: "flow", statement: "cash-flow" });

        expect(segments.mock.calls.every(([input]) => input.company === "" && input.segmentIds === undefined)).toBe(true);

        fireEvent.click(screen.getByRole("button", { name: "Statement" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Balance Sheet" }));

        expect(route.search).toMatchObject({ flowColors: "node", flowSegments: "business", statement: "balance-sheet" });

        answer([syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "balance-sheet")]);

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.getByRole("button", { name: "Segment inputs" })).toHaveTextContent("Goodwill by business segment");

        expect(segments).toHaveBeenLastCalledWith(expect.objectContaining({ company: "AAPL", segmentIds: ["seg_goodwill_business_segment"] }));
    });

    it.each(["off", "geographic"] as const)("Balance Sheet displays %s as Off without counting or erasing it", (flowSegments) => {
        route.search = { flowSegments, layout: "flow", statement: "balance-sheet" };

        answer([syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "balance-sheet")]);

        const { rerender } = view();

        expect(screen.getByRole("button", { name: "Segment inputs" })).toHaveAccessibleDescription("Off");

        expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();

        route.search = { ...route.search, asOf: "2026-10-31" };

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));

        expect(route.search).toMatchObject({ asOf: undefined, flowSegments });

        expect(segments.mock.calls.every(([input]) => input.company === "")).toBe(true);
    });

    it("waits for a drawn period before requesting goodwill", () => {
        route.search = { flowSegments: "business", layout: "flow", statement: "balance-sheet" };

        answer([]);

        view();

        expect(segments.mock.calls.every(([input]) => input.company === "")).toBe(true);

        expect(screen.queryByText(/No segment values are available for the selected/u)).not.toBeInTheDocument();
    });

    it("a segment answer with a further page says the inputs may be incomplete, and adds no contradictory mismatch note", () => {
        route.search = { flowSegments: "product", layout: "flow" };

        // A partial page whose members sum to no drawn line.
        const partial = AAPL_FY2026_Q4_SEGMENTS.map(row => ({ ...row, value: row.value / 3 }));

        segments.mockReturnValue({ data: { pageParams: [null], pages: [{ data: partial, has_more: true, meta: {}, next_cursor: "s2" }] }, error: null, hasNextPage: true, isLoading: false, isSuccess: true } as unknown as ReturnType<typeof useV2SegmentsInfinite>);

        answer([SYNTHETIC_Q4]);

        view();

        expect(screen.getByText(`More than ${FLOW_SEGMENTS_PAGE} segment values for this period: the segment inputs may be incomplete.`)).toBeInTheDocument();

        expect(screen.queryByText(/add up to no drawn line/u)).not.toBeInTheDocument();
    });

    it("values are formatted in the period's own currency (a foreign filer as reported), never as USD", () => {
        answer([{ ...syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "income-statement", undefined, AAPL_FY2026_Q4_MEMBERS), currency: "EUR" } as V2StatementPeriod]);

        view();

        expect(screen.getByRole("img", { name: /^Products: €82,904,000,000, Segment input/u })).toBeInTheDocument();
    });

    it("a period without one currency (`currency: null`) shows plain numbers, no currency symbol", () => {
        answer([{ ...syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "income-statement", undefined, AAPL_FY2026_Q4_MEMBERS), currency: null } as unknown as V2StatementPeriod]);

        view();

        expect(screen.getByRole("img", { name: /^Products: 82,904,000,000, Segment input/u })).toBeInTheDocument();
    });

    it("the statement's own rows (Products / Services) flow into net sales without any further request", () => {
        answer([syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "income-statement", undefined, AAPL_FY2026_Q4_MEMBERS)]);

        view();

        expect(screen.getByRole("img", { name: /^Products: \$82,904,000,000, Segment input/u })).toBeInTheDocument();

        expect(screen.getByRole("img", { name: /^Services: \$31,573,000,000, Segment input/u })).toBeInTheDocument();

        // Segments Off: the segments hook stays idle (no `/v1/segments` request).
        expect(segments.mock.calls.every(call => call[0].company === "")).toBe(true);
    });

    it("Segments = Products nests iPhone / Mac / iPad / Wearables under the printed Products row", () => {
        route.search = { flowSegments: "product", layout: "flow" };

        answer([syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "income-statement", undefined, AAPL_FY2026_Q4_MEMBERS)]);

        view();

        expect(screen.getByText("Revenue by product (Product Or Service) breaks down Products.")).toBeInTheDocument();

        expect(screen.getAllByRole("img", { name: /^Products:/u })).toHaveLength(1);

        expect(screen.queryByRole("img", { name: /^Product:/u })).not.toBeInTheDocument();
    });

    it("the colour switch writes `flowColors` (by role = absent); it is no filter and Reset keeps it", () => {
        answer([SYNTHETIC_Q4]);

        const { rerender } = view();

        expect(screen.getByRole("button", { name: "By role" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByRole("list", { name: "Legend" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Per line" }));

        expect(route.search.flowColors).toBe("node");

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.queryByRole("list", { name: "Legend" })).not.toBeInTheDocument();

        expect(document.querySelectorAll("linearGradient").length).toBeGreaterThan(0);

        // A colour mode is no filter: no "Reset filters" while only it is set.
        expect(screen.queryByRole("button", { name: /Reset filters/u })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "By role" }));

        expect(route.search.flowColors).toBeUndefined();

        expect(financialsSearchSchema.parse({ flowColors: "rainbow" }).flowColors).toBeUndefined();

        expect(financialsSearchSchema.parse({ flowColors: "node" }).flowColors).toBe("node");
    });

    it("explains operating segments and separate geography next to the picker without changing its query id", () => {
        route.search = { flowSegments: "business", layout: "flow" };

        answer([SYNTHETIC_Q4]);

        view();

        const picker = screen.getByRole("button", { name: "Segment inputs" });

        expect(picker).toHaveTextContent("Reported operating segments");

        expect(picker).toHaveAccessibleDescription(/Reported operating segments.*may themselves be geographic.*separate filed geographic\/country disclosure/u);

        expect(screen.getByText(/Reported operating segments may themselves be geographic/u)).toBeVisible();

        expect(segments.mock.calls.at(-1)![0].segmentIds).toEqual(["seg_revenue_business_segment"]);

        expect(screen.queryByText("Business segments")).not.toBeInTheDocument();
    });

    it("shows a missing-period hint beside the filter and updates it when walking periods", () => {
        route.search = { flowSegments: "business", layout: "flow" };

        answer([SYNTHETIC_Q4, SYNTHETIC_Q3]);

        view();

        expect(screen.queryByText(/No segment values are available for the selected/u)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Older period" }));

        const hint = screen.getByText(/No segment values are available for the selected/u);

        expect(hint).toBeVisible();

        expect(hint).toHaveAttribute("role", "status");

        expect(screen.getByRole("button", { name: "Segment inputs" }).closest("[data-slot='filter-field']")).toContainElement(hint);

        expect(screen.getByRole("button", { name: "Segment inputs" })).toHaveAccessibleDescription(/No segment values are available/u);

        fireEvent.click(screen.getByRole("button", { name: "Newer period" }));

        expect(screen.queryByText(/No segment values are available for the selected/u)).not.toBeInTheDocument();
    });

    it.each(["loading", "error", "denied", "pending"] as const)("hides the missing-period hint while segments are %s", (state) => {
        route.search = { flowSegments: "geographic", layout: "flow" };

        answer([SYNTHETIC_Q4]);

        const { rerender } = view();

        expect(screen.getByText(/No segment values are available for the selected/u)).toBeVisible();

        const result = segments.mock.results.at(-1)!.value;

        segments.mockReturnValueOnce({
            ...result,
            ...(state === "loading" ? { isLoading: true, isSuccess: false } : {}),
            ...(state === "error" ? { error: new Error("Network request failed"), isSuccess: false } : {}),
            ...(state === "denied" ? { error: new ApiRequestError(403, { error: "plan_required", message: "Lite is required" }), isSuccess: false } : {}),
            ...(state === "pending" ? { data: { pageParams: [null], pages: [{ data: [], has_more: false, meta: { coverage: { state: "pending" } }, next_cursor: null }] } } : {}),
        });

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.queryByText(/No segment values are available for the selected/u)).not.toBeInTheDocument();

        if (state === "loading") expect(screen.getByText("Loading segment inputs…")).toBeVisible();

        if (state === "error") expect(screen.getByText(/Segment inputs could not be loaded: Network request failed/u)).toBeVisible();

        if (state === "denied") expect(screen.getByText(/Segment inputs could not be loaded: Lite is required/u)).toBeVisible();

        expect(segments.mock.calls.at(-1)![0].segmentIds).toEqual(["seg_revenue_geographic"]);
    });

    it.each(["loading", "error", "pending"] as const)("hides the missing-period hint while the statement is %s", (state) => {
        route.search = { flowSegments: "geographic", layout: "flow" };

        answer([SYNTHETIC_Q4]);

        const { rerender } = view();

        expect(screen.getByText(/No segment values are available for the selected/u)).toBeVisible();

        const result = financials.mock.results.at(-1)!.value;

        financials.mockReturnValueOnce({
            ...result,
            ...(state === "loading" ? { isLoading: true, isSuccess: false } : {}),
            ...(state === "error" ? { error: new Error("Unavailable"), isSuccess: false } : {}),
            ...(state === "pending" ? { data: { pageParams: [null], pages: [{ ...page([SYNTHETIC_Q4]), meta: { coverage: { state: "pending" } } }] } } : {}),
        });

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.queryByText(/No segment values are available for the selected/u)).not.toBeInTheDocument();
    });

    it("does not label a reconciliation mismatch as missing-period data", () => {
        route.search = { flowSegments: "business", layout: "flow" };

        answer([SYNTHETIC_Q4]);

        const { rerender } = view();

        const result = segments.mock.results.at(-1)!.value;

        segments.mockReturnValueOnce({
            ...result,
            data: { pageParams: [null], pages: [{ data: AAPL_FY2026_Q4_SEGMENTS.map(row => ({ ...row, value: row.value / 2 })), has_more: false, meta: {}, next_cursor: null }] },
        });

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.getByText(/add up to no drawn line/u)).toBeInTheDocument();

        expect(screen.queryByText(/No segment values are available for the selected/u)).not.toBeInTheDocument();
    });

    it.each([0, -1])("does not claim present values of %s are missing", (value) => {
        route.search = { flowSegments: "business", layout: "flow" };

        answer([SYNTHETIC_Q4]);

        const { rerender } = view();

        const result = segments.mock.results.at(-1)!.value;

        segments.mockReturnValueOnce({
            ...result,
            data: { pageParams: [null], pages: [{ data: AAPL_FY2026_Q4_SEGMENTS.map(row => ({ ...row, value })), has_more: false, meta: {}, next_cursor: null }] },
        });

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.queryByText(/No segment values are available for the selected/u)).not.toBeInTheDocument();
    });

    it("a 403 shows the plan notice", () => {
        answer(null, { error: new ApiRequestError(403, { error: "plan_required", message: "Lite is required" }) });

        view();

        expect(screen.getByText("Your plan does not include this view")).toBeInTheDocument();

        expect(document.querySelector("svg[aria-labelledby]")).toBeNull();
    });

    it("a rendering without `calculation` (an older point-in-time version) says so and draws nothing", () => {
        const facts = Object.fromEntries(Object.entries(fixtureFacts("AAPL FY2026 Q4", "as-reported", "income-statement")!).map(([key, { calculation: _calculation, ...rest }]) => [key, rest]));

        answer([syntheticReportedRow("AAPL FY2026 Q4", "as-reported", "income-statement", facts)]);

        route.search = { asOf: "2025-01-15", layout: "flow" };

        view();

        expect(screen.getByText(NO_CALCULATION_TEXT)).toBeInTheDocument();

        expect(document.querySelector("svg[aria-labelledby]")).toBeNull();

        expect(screen.getByRole("button", { name: "Save as PNG" })).toBeDisabled();
    });

    it.each((["reported", "calculated", "estimated", "null", "unknown", "per-share", "no-calculation"] as const).flatMap(mode =>
        (["off", "product"] as const).flatMap(choice =>
            (["success", "loading", "error", "pending"] as const).map(status => ({ choice, mode, status })),
        ),
    ))("composition guard truth table: $mode / $choice / $status", ({ choice, mode, status }) => {
        route.search = { flowSegments: choice, layout: "flow" };

        const qualityFor = mode === "unknown" ? undefined : mode === "null" ? null : mode === "calculated" || mode === "estimated" ? mode : "reported";

        const facts: Record<string, Record<string, unknown>> = mode === "per-share"
            ? { CustomPerShare: { quality: "reported", value: 2 }, EarningsPerShareBasic: { calculation: [{ concept: "CustomPerShare", weight: 1 }], quality: "reported", value: 2 } }
            : { Revenue: { quality: "reported", value: 100 }, Total: { calculation: mode === "no-calculation" ? undefined : [{ concept: "Revenue", weight: 1 }], ...(qualityFor !== undefined ? { quality: qualityFor } : {}), value: 100 } };

        const row = fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", facts);

        const memberSpy = vi.spyOn(memberComposition, "withStatementMembers");

        const segmentSpy = vi.spyOn(segmentComposition, "attachSegmentInputs");

        answer([row]);

        const { rerender } = view();

        const result = segments.mock.results.at(-1)!.value;

        segmentSpy.mockClear();

        answer([{ ...row }]);

        segments.mockReturnValueOnce({
            ...result,
            error: status === "error" ? new Error("Unavailable") : null,
            isLoading: status === "loading",
            isSuccess: status === "success" || status === "pending",
            ...(status === "pending" ? { data: { pageParams: [null], pages: [{ data: [], has_more: false, meta: { coverage: { state: "pending" } }, next_cursor: null }] } } : {}),
        });

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        const active = mode === "reported" && choice === "product";

        expect(segments.mock.calls.at(-1)![0]).toMatchObject({
            company: active ? "AAPL" : "",
            fiscalQuarter: 4,
            fiscalYearGte: 2026,
            fiscalYearLte: 2026,
            limit: FLOW_SEGMENTS_PAGE,
            period: "quarterly",
            segmentIds: choice === "product" ? ["seg_revenue_product"] : undefined,
        });

        expect(segmentSpy).toHaveBeenCalledTimes(active && status === "success" ? 1 : 0);

        if (mode === "reported") expect(memberSpy).toHaveBeenCalled();
        else expect(memberSpy).not.toHaveBeenCalled();
    });

    it.each([
        { colors: "role", mode: "light", period: "ttm", quality: "calculated", quarter: 3, reason: "calculated" },
        { colors: "node", mode: "dark", period: "quarterly", quality: "estimated", quarter: 4, reason: "estimated" },
        { colors: "node", mode: "light", period: "annual", quality: null, quarter: 4, reason: "unknown" },
        { colors: "role", mode: "dark", period: "ytd", quality: undefined, quarter: 1, reason: "unknown" },
    ] as const)("$period Q$quarter $colors/$mode ($quality): truthful totals, no part table or segment request, PNG disabled", ({ colors, mode, period, quality, quarter, reason }) => {
        document.documentElement.classList.toggle("dark", mode === "dark");

        route.search = { flowColors: colors, flowSegments: "product", layout: "flow", period };

        const row = fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", {
            NetIncomeLoss: { calculation: [{ concept: "Revenue", weight: 1 }], company_label: "Real signed total", ...(quality !== undefined ? { quality } : {}), value: -100 },
            Revenue: { quality: "reported", value: -100 },
        }, [
            { concept: "Revenue", dimensions: [{ axis: "ProductAxis", member: "Product" }], key: "Revenue|Product", quality: "reported", value: -60 },
            { concept: "Revenue", dimensions: [{ axis: "ProductAxis", member: "Service" }], key: "Revenue|Service", quality: "reported", value: -40 },
        ]);

        answer([{ ...row, fiscal_quarter: quarter, period }]);

        view();

        expect(screen.getByRole("region", { name: "Statement totals only" })).toBeInTheDocument();

        expect(screen.getByText(FLOW_TOTALS_ONLY_NOTES[reason])).toBeInTheDocument();

        expect(screen.getByText("Real signed total")).toBeInTheDocument();

        expect(screen.getByText("-$100.00")).toBeInTheDocument();

        expect(screen.getByText(/^Source: 10-K filed/u)).toBeInTheDocument();

        expect(document.querySelector("svg[aria-labelledby]")).toBeNull();

        expect(screen.queryByText("Flows as a table")).not.toBeInTheDocument();

        expect(screen.queryByText("Product")).not.toBeInTheDocument();

        expect(segments.mock.calls.every(call => call[0].company === "")).toBe(true);

        expect(screen.getByRole("button", { name: "Save as PNG" })).toBeDisabled();

        fireEvent.click(screen.getByRole("button", { name: "Save as PNG" }));

        expect(exportFlowPng).not.toHaveBeenCalled();

        document.documentElement.classList.remove("dark");
    });

    it("reported YTD/Q1 draws; annual with calculated subtotal suppresses; navigation recovers and idles cached segments", () => {
        route.search = { flowSegments: "product", layout: "flow", period: "ytd" };

        const reported = fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", {
            Revenue: { quality: "reported", value: 100 },
            Subtotal: { calculation: [{ concept: "Revenue", weight: 1 }], quality: "reported", value: 100 },
            Total: { calculation: [{ concept: "Subtotal", weight: 1 }], quality: "reported", value: 100 },
        });

        const suppressed = fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", {
            Revenue: { quality: "reported", value: 100 },
            Subtotal: { calculation: [{ concept: "Revenue", weight: 1 }], quality: "calculated", value: 100 },
            Total: { calculation: [{ concept: "Subtotal", weight: 1 }], quality: "reported", value: 100 },
        });

        answer([{ ...reported, fiscal_quarter: 1, period: "ytd" }, { ...suppressed, period: "annual" }]);

        const { rerender } = view();

        expect(document.querySelector("svg[aria-labelledby]")).not.toBeNull();

        expect(segments.mock.calls.at(-1)![0].company).toBe("AAPL");

        fireEvent.click(screen.getByRole("button", { name: "Older period" }));

        expect(screen.getByText(CALCULATED_FLOW_NOTE)).toBeInTheDocument();

        expect(segments.mock.calls.at(-1)![0].company).toBe("");

        expect(screen.getByRole("button", { name: "Save as PNG" })).toBeDisabled();

        // Colour and segment URL changes cannot restore a suppressed graph.
        route.search = { ...route.search, flowColors: "node", flowSegments: "business" };

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.getByText(CALCULATED_FLOW_NOTE)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Newer period" }));

        expect(screen.queryByText(CALCULATED_FLOW_NOTE)).not.toBeInTheDocument();

        expect(document.querySelector("svg[aria-labelledby]")).not.toBeNull();

        expect(screen.getByRole("button", { name: "Save as PNG" })).toBeEnabled();

        expect(segments.mock.calls.at(-1)![0].company).toBe("AAPL");
    });

    it("a calculated TTM cash flow has real totals, not monetary bands or synthetic residuals", () => {
        route.search = { flowSegments: "product", layout: "flow", period: "ttm", statement: "cash-flow" };

        const row = fixtureRow("AAPL FY2026 Q4", "as-reported", "cash-flow", {
            CashChange: { calculation: [{ concept: "CFO", weight: 1 }, { concept: "CFI", weight: 1 }], quality: "calculated", value: -50 },
            CFI: { quality: "calculated", value: -150 },
            CFO: { quality: "calculated", value: 100 },
        });

        answer([{ ...row, period: "ttm" }]);

        view();

        expect(screen.getByText(CALCULATED_FLOW_NOTE)).toBeInTheDocument();

        expect(screen.getByText("CashChange")).toBeInTheDocument();

        expect(screen.getByText("-$50.00")).toBeInTheDocument();

        expect(document.querySelector("svg[aria-labelledby]")).toBeNull();

        expect(screen.queryByText("Other (not itemized)")).not.toBeInTheDocument();

        expect(segments.mock.calls.every(call => call[0].company === "")).toBe(true);
    });

    it("an estimated printed row suppresses the entire otherwise reported tree", () => {
        route.search = { flowSegments: "product", layout: "flow" };

        answer([fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", {
            Revenue: { quality: "reported", value: 100 },
            Total: { calculation: [{ concept: "Revenue", weight: 1 }], quality: "reported", value: 100 },
        }, [
            { concept: "Revenue", dimensions: [{ axis: "ProductAxis", member: "Product" }], key: "Revenue|Product", quality: "estimated", value: 60 },
            { concept: "Revenue", dimensions: [{ axis: "ProductAxis", member: "Service" }], key: "Revenue|Service", quality: "reported", value: 40 },
        ])]);

        view();

        expect(screen.getByText(ESTIMATED_FLOW_NOTE)).toBeInTheDocument();

        expect(screen.queryByText("Product")).not.toBeInTheDocument();

        expect(document.querySelector("svg[aria-labelledby]")).toBeNull();

        expect(segments.mock.calls.every(call => call[0].company === "")).toBe(true);
    });

    it("EPS-only is an honest empty state, never a monetary total", () => {
        answer([fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", { CustomPerShare: { quality: "reported", value: 3 }, EarningsPerShareBasic: { calculation: [{ concept: "CustomPerShare", weight: 1 }], quality: "reported", value: 3 } })]);

        view();

        expect(screen.getByText("No monetary flow")).toBeInTheDocument();

        expect(screen.queryByText("No calculation relationships")).not.toBeInTheDocument();

        expect(screen.getByRole("button", { name: "Save as PNG" })).toBeDisabled();
    });

    it("no period answered: the empty state", () => {
        answer([]);

        view();

        expect(screen.getByText("No statement for this period")).toBeInTheDocument();

        // One sentence, its words spaced (JSX line breaks once glued "noincome").
        expect(screen.getByText("There is no income statement for this company and period type.")).toBeInTheDocument();
    });
});
