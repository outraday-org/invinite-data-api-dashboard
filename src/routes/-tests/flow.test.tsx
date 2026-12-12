// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FinancialsSearch } from "@/components/financials-pages/financials-search";
import type { V2StatementPeriod } from "@/lib/api/types";

import { FlowFinancials } from "@/components/financials-pages/flow";
import { financialViewsFor } from "@/components/financials-pages/views";
import { ApiRequestError } from "@/lib/api/errors";
import { useV2FinancialsInfinite, useV2SegmentsInfinite } from "@/lib/api/queries";
import { NO_CALCULATION_TEXT } from "@/lib/financials/flow/build-flow-graph";
import { exportFlowPng } from "@/lib/financials/flow/export-png";
import { AAPL_FY2026_Q4_SEGMENTS, fixtureFacts, fixtureRow } from "@/lib/financials/flow/flow-fixtures";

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

const AAPL_Q4 = fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement");

const AAPL_Q3 = { ...AAPL_Q4, fiscal_quarter: 3, source: { ...AAPL_Q4.source, accession: "0000320193-26-000013", form: "10-Q" } } as V2StatementPeriod;

const page = (rows: Array<V2StatementPeriod>, more = false) => ({ data: rows, has_more: more, meta: {}, next_cursor: more ? "c2" : null });

function answer(rows: Array<V2StatementPeriod> | null, { error = null, fetchNextPage = vi.fn(), more = false }: { error?: unknown; fetchNextPage?: () => void; more?: boolean } = {}) {
    financials.mockReturnValue({
        data: rows ? { pageParams: [null], pages: [page(rows, more)] } : undefined,
        error,
        fetchNextPage,
        hasNextPage: more,
        isFetchingNextPage: false,
        isLoading: false,
    } as unknown as ReturnType<typeof useV2FinancialsInfinite>);
}

const tabs = <div>tabs</div>;

const view = (basis: "as-reported" | "standardized" = "as-reported") => render(<FlowFinancials basis={basis} tabs={tabs} ticker="AAPL" />);

const lastInput = () => financials.mock.calls.at(-1)![0];

beforeEach(() => {
    route.search = { layout: "flow" } satisfies FinancialsSearch;

    segments.mockReturnValue({ data: { pageParams: [null], pages: [{ data: AAPL_FY2026_Q4_SEGMENTS, has_more: false, meta: {}, next_cursor: null }] }, error: null, isLoading: false } as unknown as ReturnType<typeof useV2SegmentsInfinite>);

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

        answer([AAPL_Q4]);

        view();

        expect(screen.getByRole("button", { name: "Flow" })).toHaveAttribute("aria-pressed", "true");

        fireEvent.click(screen.getByRole("button", { name: "Detailed" }));

        expect(route.search.layout).toBe("detailed");
    });

    it("asks the detailed statement (as reported, as filed, 8 a page) and draws the Sankey", () => {
        answer([AAPL_Q4]);

        view();

        expect(lastInput()).toMatchObject({ basis: "as-reported", company: "AAPL", displaySign: undefined, limit: 8, period: "quarterly", statement: ["income-statement"], view: "detailed" });

        expect(screen.getByRole("img", { name: /AAPL income statement as reported, FY2026 Q4/u })).toBeInTheDocument();

        expect(screen.getByText(/^FY2026 Q4 · 10-K · filed /u)).toBeInTheDocument();

        expect(screen.getByText(/^Source: 10-K filed/u)).toBeInTheDocument();

        // No segment input chosen: the segments hook stays idle (no request, no credit).
        expect(segments.mock.calls.at(-1)![0].company).toBe("");
    });

    it("the tab sets the basis; the statement and period switches change the request", () => {
        answer([AAPL_Q4]);

        const { rerender } = view("standardized");

        fireEvent.click(screen.getByRole("button", { name: "Annual" }));

        route.search = { ...route.search, statement: "balance-sheet" };

        rerender(<FlowFinancials basis="standardized" tabs={tabs} ticker="AAPL" />);

        expect(lastInput()).toMatchObject({ basis: "standardized", period: "annual", statement: ["balance-sheet"], view: "detailed" });
    });

    it("older / newer walk the loaded periods and fetch the next page at the end", () => {
        const fetchNextPage = vi.fn();

        answer([AAPL_Q4], { fetchNextPage, more: true });

        const { rerender } = view();

        expect(screen.getByRole("button", { name: "Newer period" })).toBeDisabled();

        fireEvent.click(screen.getByRole("button", { name: "Older period" }));

        expect(fetchNextPage).toHaveBeenCalledTimes(1);

        answer([AAPL_Q4, AAPL_Q3]);

        rerender(<FlowFinancials basis="as-reported" tabs={tabs} ticker="AAPL" />);

        expect(screen.getByText(/^FY2026 Q3 · 10-Q · filed /u)).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "Older period" })).toBeDisabled();

        fireEvent.click(screen.getByRole("button", { name: "Newer period" }));

        expect(screen.getByText(/^FY2026 Q4 · 10-K · filed /u)).toBeInTheDocument();
    });

    it("Save as PNG draws the shown SVG under the period's file name", async () => {
        answer([AAPL_Q4]);

        view();

        await act(() => {
            fireEvent.click(screen.getByRole("button", { name: "Save as PNG" }));

            return Promise.resolve();
        });

        expect(exportFlowPng).toHaveBeenCalledWith(expect.any(SVGSVGElement), "AAPL-income-statement-as-reported-FY2026Q4.png");
    });

    it("segment inputs: asks `/v1/segments` for the period's family and draws the members", () => {
        route.search = { flowSegments: "product", layout: "flow" };

        answer([AAPL_Q4]);

        view();

        expect(segments.mock.calls.at(-1)![0]).toMatchObject({ company: "AAPL", fiscalYearGte: 2026, fiscalYearLte: 2026, period: "quarterly", segmentIds: ["seg_revenue_product"] });

        expect(screen.getByText(/^Revenue by product \(Product Or Service\) flows into Net sales/u)).toBeInTheDocument();
    });

    it("a 403 shows the plan notice", () => {
        answer(null, { error: new ApiRequestError(403, { error: "plan_required", message: "Lite is required" }) });

        view();

        expect(screen.getByText("Your plan does not include this view")).toBeInTheDocument();

        expect(screen.queryByRole("img")).not.toBeInTheDocument();
    });

    it("a rendering without `calculation` (an older point-in-time version) says so and draws nothing", () => {
        const facts = Object.fromEntries(Object.entries(fixtureFacts("AAPL FY2026 Q4", "as-reported", "income-statement")!).map(([key, { calculation: _calculation, ...rest }]) => [key, rest]));

        answer([fixtureRow("AAPL FY2026 Q4", "as-reported", "income-statement", facts)]);

        route.search = { asOf: "2025-01-15", layout: "flow" };

        view();

        expect(screen.getByText(NO_CALCULATION_TEXT)).toBeInTheDocument();

        expect(screen.queryByRole("img")).not.toBeInTheDocument();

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
