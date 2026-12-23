// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiRequestError } from "@/lib/api/errors";
import {
    AAPL_DEBT_SCHEDULE_10K,
    AAPL_DEBT_SCHEDULE_10K_2026,
    AAPL_DEBT_SCHEDULE_NO_DISCLOSURE_10Q,
    AAPL_DEBT_SCHEDULE_PARTIAL_10Q,
    AAPL_DEBT_SCHEDULES,
    DEBT_SCHEDULE_UNSUPPORTED_READ,
    DEBT_SCHEDULES_PENDING,
    KO_DEBT_SCHEDULE_10K_2025,
    UNSUPPORTED_ACCESSION,
} from "@/lib/financials/debt-schedule-fixtures";
import {
    DEBT_SCHEDULE_NOT_COVERED_TEXT,
    DEBT_SCHEDULE_PENDING_MAX_READS,
    DEBT_SCHEDULE_PENDING_REFETCH_MS,
    debtScheduleAccessionOutcome,
    debtScheduleAmountCell,
    debtScheduleColumns,
    debtSchedulePendingRefetch,
    debtScheduleRowDepth,
    debtScheduleSourceUrl,
    debtScheduleUnitText,
    debtScheduleUnlistedAccession,
    isDebtScheduleNotCovered,
    shiftDecimal,
} from "@/lib/financials/debt-schedules";

import { debtScheduleSelection, DebtSchedulesView } from "./debt-schedules";
import { financialsSearchSchema, tabSearch } from "./financials-search";
import { FINANCIAL_VIEWS, financialViewsFor } from "./views";

// The tab's route hooks need a router; the pure view does not.
vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
    Link: ({ children, to, ...props }: React.ComponentPropsWithoutRef<"a"> & { to: string }) => <a {...props} href={to}>{children}</a>,
    useNavigate: () => vi.fn(),
    useSearch: () => ({}),
}));

// Keep the server functions (TanStack Start) unloaded: the view is pure.
vi.mock("@/lib/api/queries", () => ({
    useV2DebtScheduleFiling: vi.fn(),
    useV2DebtSchedulesInfinite: vi.fn(),
}));

// The plan badges read `/v1/me` (outside this pure view): none.
vi.mock("@/components/ui/credit-hint", async importOriginal => ({
    ...await importOriginal<object>(),
    PlanBadge: () => null,
    usePlanAllows: () => null,
}));

afterEach(cleanup);

const idle = { error: null, hasNextPage: false, isFetchingNextPage: false, isLoading: false, onLoadMore: () => undefined };

const noRead = { data: null, error: null, isLoading: false };

const problem = (status: number, code: string, detail: string) => new ApiRequestError(status, { error: code, message: detail });

const tableNamed = (name: RegExp) => screen.getByRole("table", { name });

/** A company outside the coverage: the API's empty pending page with the not-covered reason. */
const NOT_COVERED_PAGE = {
    data: [],
    has_more: false,
    meta: { coverage: { reason: "debt_schedule_publication_missing", state: "pending" as const } },
    next_cursor: null,
};

describe("debt schedule model", () => {
    it("shifts exact decimal strings by the printed scale without a float", () => {
        expect(shiftDecimal("8784000000", 6)).toBe("8,784");

        expect(shiftDecimal("1250000", 6)).toBe("1.25");

        expect(shiftDecimal("0", 6)).toBe("0");

        expect(shiftDecimal("-2500", 3)).toBe("-2.5");

        // Beyond 2^53: every digit survives.
        expect(shiftDecimal("123456789012345678901", 0)).toBe("123,456,789,012,345,678,901");
    });

    it("names the unit and keeps a dash apart from a zero", () => {
        const table = { currency: "USD", printed_scale: "1000000" };

        expect(debtScheduleUnitText(table)).toBe("USD millions");

        expect(debtScheduleUnitText({ currency: "EUR", printed_scale: "1" })).toBe("EUR");

        // A scale that is no power of ten: the amounts stay unscaled in the currency.
        expect(debtScheduleUnitText({ currency: "USD", printed_scale: "2.5" })).toBe("USD");

        // A power of ten without a name: unscaled, so the unit and the cells agree.
        expect(debtScheduleUnitText({ currency: "USD", printed_scale: "100" })).toBe("USD");

        expect(debtScheduleAmountCell({ amount: "123400", amount_status: "reported" }, { currency: "USD", printed_scale: "100" }).text).toBe("123,400");

        expect(debtScheduleAmountCell({ amount: null, amount_status: "dash" }, table)).toEqual({ text: "—", title: "Printed as a dash: no amount" });

        expect(debtScheduleAmountCell({ amount: "0", amount_status: "reported" }, table)).toEqual({ text: "0", title: "0 USD (exact)" });

        expect(debtScheduleAmountCell({ amount: "8784000000", amount_status: "reported" }, table)).toEqual({ text: "8,784", title: "8,784,000,000 USD (exact)" });
    });

    it("takes the columns in printed order and the row depth from parent labels", () => {
        const [table] = AAPL_DEBT_SCHEDULE_PARTIAL_10Q.schedules;

        expect(debtScheduleColumns(table)).toEqual(["Within one year", "2020 - 2021", "Thereafter"]);

        expect(table.rows.map(row => debtScheduleRowDepth(row, table.rows))).toEqual([1, 0]);
    });

    it("links only a filing on SEC EDGAR", () => {
        expect(debtScheduleSourceUrl(AAPL_DEBT_SCHEDULE_10K.source_url)).toBe(AAPL_DEBT_SCHEDULE_10K.source_url);

        expect(debtScheduleSourceUrl("javascript:alert(1)")).toBeNull();

        expect(debtScheduleSourceUrl("https://example.com/a.htm")).toBeNull();
    });

    it("reads an accession answer: its row, pending, else unsupported with the API's reason", () => {
        expect(debtScheduleAccessionOutcome({ data: [AAPL_DEBT_SCHEDULE_10K], meta: { coverage: { state: "complete" } } })).toEqual({ filing: AAPL_DEBT_SCHEDULE_10K, kind: "filing" });

        expect(debtScheduleAccessionOutcome(DEBT_SCHEDULES_PENDING)).toEqual({ kind: "pending" });

        expect(debtScheduleAccessionOutcome(DEBT_SCHEDULE_UNSUPPORTED_READ)).toEqual({ kind: "unsupported", reason: "unproved_schedule" });

        // An empty page without a reason is no claim about the table: not found.
        expect(debtScheduleAccessionOutcome({ data: [], meta: { coverage: { state: "complete" } } })).toEqual({ kind: "not_found" });

        expect(debtScheduleAccessionOutcome({ data: [], meta: {} })).toEqual({ kind: "not_found" });
    });

    it("selects the newest filing by default, a listed report by accession, else the accession read", () => {
        const filings = AAPL_DEBT_SCHEDULES.data;

        expect(debtScheduleSelection(filings, undefined, noRead)).toEqual({ filing: AAPL_DEBT_SCHEDULE_PARTIAL_10Q, kind: "listed" });

        expect(debtScheduleSelection(filings, AAPL_DEBT_SCHEDULE_10K.accession, noRead)).toEqual({ filing: AAPL_DEBT_SCHEDULE_10K, kind: "listed" });

        expect(debtScheduleSelection([], undefined, noRead)).toEqual({ kind: "none" });

        expect(debtScheduleSelection(filings, UNSUPPORTED_ACCESSION, { data: DEBT_SCHEDULE_UNSUPPORTED_READ, error: null, isLoading: false })).toEqual({
            accession: UNSUPPORTED_ACCESSION,
            error: null,
            isLoading: false,
            kind: "accession",
            outcome: { kind: "unsupported", reason: "unproved_schedule" },
        });
    });
});

describe("debt schedule polling and deep links", () => {
    it("polls a pending answer a few times, never for a company outside coverage", () => {
        expect(isDebtScheduleNotCovered(NOT_COVERED_PAGE)).toBe(true);

        expect(isDebtScheduleNotCovered(DEBT_SCHEDULES_PENDING)).toBe(false);

        expect(debtSchedulePendingRefetch(NOT_COVERED_PAGE, 1)).toBe(false);

        expect(debtSchedulePendingRefetch(DEBT_SCHEDULES_PENDING, 1)).toBe(DEBT_SCHEDULE_PENDING_REFETCH_MS);

        expect(debtSchedulePendingRefetch(DEBT_SCHEDULES_PENDING, DEBT_SCHEDULE_PENDING_MAX_READS - 1)).toBe(DEBT_SCHEDULE_PENDING_REFETCH_MS);

        expect(debtSchedulePendingRefetch(DEBT_SCHEDULES_PENDING, DEBT_SCHEDULE_PENDING_MAX_READS)).toBe(false);

        expect(debtSchedulePendingRefetch(AAPL_DEBT_SCHEDULES, 1)).toBe(false);

        expect(debtSchedulePendingRefetch(null, 0)).toBe(false);

        // The same reason beside rows is no "not covered": the rows show, and a pending page is still asked again.
        expect(isDebtScheduleNotCovered({ ...NOT_COVERED_PAGE, data: AAPL_DEBT_SCHEDULES.data })).toBe(false);
    });

    it("reads a deep-linked accession only once the list answered without an error", () => {
        const filings = AAPL_DEBT_SCHEDULES.data;

        const settled = { error: null, firstPage: AAPL_DEBT_SCHEDULES, isLoading: false };

        expect(debtScheduleUnlistedAccession(filings, UNSUPPORTED_ACCESSION, settled)).toBe(UNSUPPORTED_ACCESSION);

        expect(debtScheduleUnlistedAccession(filings, AAPL_DEBT_SCHEDULE_10K.accession, settled)).toBe("");

        expect(debtScheduleUnlistedAccession(filings, undefined, settled)).toBe("");

        expect(debtScheduleUnlistedAccession([], UNSUPPORTED_ACCESSION, { error: null, firstPage: undefined, isLoading: true })).toBe("");

        // A 403 on the list is said once: no second read by accession that fails the same way.
        expect(debtScheduleUnlistedAccession([], UNSUPPORTED_ACCESSION, { error: problem(403, "plan_required", "This read needs the LITE plan"), firstPage: undefined, isLoading: false })).toBe("");

        expect(debtScheduleUnlistedAccession([], UNSUPPORTED_ACCESSION, { error: null, firstPage: NOT_COVERED_PAGE, isLoading: false })).toBe("");
    });
});

describe("Financials · Debt schedules tab", () => {
    it("is a tab of the financials dataset with its own URL state", () => {
        expect(FINANCIAL_VIEWS.map(view => view.value)).toContain("debt-schedules");

        expect(financialViewsFor(["financials"]).map(view => view.label)).toContain("Debt schedules");

        expect(financialViewsFor(["metrics"]).map(view => view.label)).not.toContain("Debt schedules");

        expect(financialsSearchSchema.parse({ report: "000032019318000145", reportPeriod: "annual", view: "debt-schedules" })).toMatchObject({
            report: "0000320193-18-000145",
            reportPeriod: "annual",
            view: "debt-schedules",
        });

        // An invalid accession or period is dropped, never sent.
        expect(financialsSearchSchema.parse({ report: "nope", reportPeriod: "ttm" })).toMatchObject({ report: undefined, reportPeriod: undefined });

        // Its filing never becomes another tab's point in time.
        const next = tabSearch({ report: AAPL_DEBT_SCHEDULE_10K.accession, view: "debt-schedules" }, "standardized");

        expect(next.filing).toBeUndefined();

        expect(next.view).toBeUndefined();
    });

    it("AAPL 10-K: the printed buckets in their unit, the status and the original filing", () => {
        render(<DebtSchedulesView onSelect={vi.fn()} pages={[AAPL_DEBT_SCHEDULES]} selection={{ filing: AAPL_DEBT_SCHEDULE_10K, kind: "listed" }} state={idle} ticker="AAPL" />);

        const filing = screen.getByTestId("debt-schedule-filing");

        expect(within(filing).getByRole("heading", { name: "10-K · period ended Sep 29, 2018" })).toBeInTheDocument();

        expect(within(filing).getByText("Ready")).toBeInTheDocument();

        expect(within(filing).getByRole("link", { name: /Original filing/ })).toHaveAttribute("href", AAPL_DEBT_SCHEDULE_10K.source_url);

        expect(within(filing).getByText("Principal · USD millions · as of Sep 29, 2018")).toBeInTheDocument();

        const table = tableNamed(/Term notes maturities \(USD millions\)/);

        expect(within(table).getAllByRole("columnheader").map(cell => cell.textContent)).toEqual(["USD millions", "2019", "2020", "2021", "2022", "2023", "Thereafter"]);

        const [row] = within(table).getAllByRole("row").slice(1);

        expect(within(row).getAllByRole("cell").map(cell => cell.textContent)).toEqual(["Term debt", "8,784", "10,500", "11,250", "9,250", "8,750", "54,331"]);

        expect(within(row).getByText("8,784")).toHaveAttribute("title", "8,784,000,000 USD (exact)");
    });

    it("each printed table has its own total and chart; a table without a remainder says why it has no total", () => {
        const { unmount } = render(<DebtSchedulesView onSelect={vi.fn()} pages={[AAPL_DEBT_SCHEDULES]} selection={{ filing: AAPL_DEBT_SCHEDULE_10K_2026, kind: "listed" }} state={idle} ticker="AAPL" />);

        expect(screen.getByTestId("debt-schedule-total")).toHaveTextContent("Total 78,678USD millions");

        expect(screen.getByRole("group", { name: "Term notes maturities chart (USD millions)" })).toBeInTheDocument();

        unmount();

        render(<DebtSchedulesView onSelect={vi.fn()} pages={[AAPL_DEBT_SCHEDULES]} selection={{ filing: KO_DEBT_SCHEDULE_10K_2025, kind: "listed" }} state={idle} ticker="KO" />);

        const totals = screen.getAllByTestId("debt-schedule-total").map(line => line.textContent);

        expect(totals).toEqual(["Total 44,386USD millions· printed dashes (—) add no amount", "No total: the table prints no remainder bucket (Thereafter), so later maturities are not in it."]);

        expect(screen.getAllByRole("group", { name: /maturities chart/ })).toHaveLength(2);
    });

    it("partial: says so with the reason; a dash is a dash, a reported zero is 0, an unprinted bucket is blank", () => {
        render(<DebtSchedulesView onSelect={vi.fn()} pages={[AAPL_DEBT_SCHEDULES]} selection={{ filing: AAPL_DEBT_SCHEDULE_PARTIAL_10Q, kind: "listed" }} state={idle} ticker="AAPL" />);

        const filing = screen.getByTestId("debt-schedule-filing");

        expect(within(filing).getByText("Read only in part")).toBeInTheDocument();

        expect(within(filing).getByText(/could not be proved against the filing/)).toBeInTheDocument();

        const table = tableNamed(/Total debt maturities/);

        const [notes, total] = within(table).getAllByRole("row").slice(1);

        expect(within(notes).getAllByRole("cell").map(cell => cell.textContent)).toEqual(["Fixed-rate notes", "0", "—", "1.25"]);

        expect(within(notes).getByText("—")).toHaveAttribute("title", "Printed as a dash: no amount");

        // The subtotal prints no "Thereafter": blank, never 0.
        // Visibly blank; screen readers hear "Not printed".
        expect(within(total).getAllByRole("cell").map(cell => cell.textContent)).toEqual(["Term debt", "21,750", "40,000", "Not printed"]);

        expect(within(total).getAllByRole("cell").at(-1)).toHaveAttribute("title", "Not printed in this row");

        expect(within(total).getByText("Not printed")).toHaveClass("sr-only");
    });

    it("no_disclosure: a notice and no table, never zeros", () => {
        render(<DebtSchedulesView onSelect={vi.fn()} pages={[AAPL_DEBT_SCHEDULES]} selection={{ filing: AAPL_DEBT_SCHEDULE_NO_DISCLOSURE_10Q, kind: "listed" }} state={idle} ticker="AAPL" />);

        const filing = screen.getByTestId("debt-schedule-filing");

        expect(within(filing).getByText("No maturity table in this filing")).toBeInTheDocument();

        expect(within(filing).getAllByText("No disclosure").length).toBeGreaterThan(0);

        expect(within(filing).queryByRole("table")).toBeNull();

        expect(within(filing).queryByText("0")).toBeNull();
    });

    it("unsupported (a filing read by accession): the reason, no table", () => {
        render(
            <DebtSchedulesView
                onSelect={vi.fn()}
                pages={[AAPL_DEBT_SCHEDULES]}
                selection={{ accession: UNSUPPORTED_ACCESSION, error: null, isLoading: false, kind: "accession", outcome: debtScheduleAccessionOutcome(DEBT_SCHEDULE_UNSUPPORTED_READ) }}
                state={idle}
                ticker="AAPL"
            />,
        );

        const filing = screen.getByTestId("debt-schedule-filing");

        expect(within(filing).getByText(UNSUPPORTED_ACCESSION)).toBeInTheDocument();

        expect(within(filing).getAllByText("Unsupported").length).toBeGreaterThan(0);

        expect(within(filing).getByText("The maturity table of this filing could not be read")).toBeInTheDocument();

        expect(within(filing).getByText(/could not be proved against the filing/)).toBeInTheDocument();

        expect(within(filing).queryByRole("table")).toBeNull();
    });

    it("an accession without a published outcome is not found, never unsupported", () => {
        render(
            <DebtSchedulesView
                onSelect={vi.fn()}
                pages={[AAPL_DEBT_SCHEDULES]}
                selection={{ accession: UNSUPPORTED_ACCESSION, error: null, isLoading: false, kind: "accession", outcome: { kind: "not_found" } }}
                state={idle}
                ticker="AAPL"
            />,
        );

        expect(screen.getByText("No published debt maturity outcome for this filing")).toBeInTheDocument();

        expect(screen.queryByText("Unsupported")).toBeNull();
    });

    it("a failed list beside a deep-linked filing still says it failed", () => {
        render(
            <DebtSchedulesView
                onSelect={vi.fn()}
                pages={[]}
                selection={{ accession: UNSUPPORTED_ACCESSION, error: null, isLoading: false, kind: "accession", outcome: debtScheduleAccessionOutcome(DEBT_SCHEDULE_UNSUPPORTED_READ) }}
                state={{ ...idle, error: new ApiRequestError(500, { error: "internal_error", message: "Something broke", requestId: "req_1" }) }}
                ticker="AAPL"
            />,
        );

        expect(screen.getByText("The maturity table of this filing could not be read")).toBeInTheDocument();

        expect(screen.getByText("Something broke")).toBeInTheDocument();

        expect(screen.getByTestId("problem-details")).toHaveTextContent("internal_errorRequest idreq_1");
    });

    it("lists every loaded report with its status; a click selects it", () => {
        const onSelect = vi.fn();

        render(<DebtSchedulesView onSelect={onSelect} pages={[AAPL_DEBT_SCHEDULES]} selection={{ filing: AAPL_DEBT_SCHEDULE_PARTIAL_10Q, kind: "listed" }} state={idle} ticker="AAPL" />);

        const reports = within(screen.getByRole("region", { name: "Reports" })).getByRole("table");

        const rows = within(reports).getAllByRole("row").slice(1);

        expect(rows.map(row => within(row).getAllByRole("cell").slice(0, 4).map(cell => cell.textContent))).toEqual([
            ["Mar 30, 2019", "10-Q", "Partial", "1"],
            ["Dec 29, 2018", "10-Q", "No disclosure", "—"],
            ["Sep 29, 2018", "10-K", "Ready", "1"],
        ]);

        expect(rows.map(row => row.getAttribute("aria-selected"))).toEqual(["true", null, null]);

        fireEvent.click(rows[2]);

        expect(onSelect).toHaveBeenCalledWith(AAPL_DEBT_SCHEDULE_10K.accession);
    });

    it("states: the plan gate, reads switched off, not covered and pending are notices, never an empty table", () => {
        const view = (props: Partial<React.ComponentProps<typeof DebtSchedulesView>>) => render(
            <DebtSchedulesView onSelect={vi.fn()} pages={[]} selection={{ kind: "none" }} state={idle} ticker="AAPL" {...props} />,
        );

        const gate = view({ state: { ...idle, error: problem(403, "plan_required", "This read needs the LITE plan") } });

        expect(screen.getByText("Your plan does not include this view")).toBeInTheDocument();

        gate.unmount();

        const off = view({ state: { ...idle, error: problem(503, "unavailable", "Debt schedules are not available yet") } });

        expect(screen.getByText("Not switched on yet")).toBeInTheDocument();

        expect(screen.queryByRole("table")).toBeNull();

        off.unmount();

        const unknown = view({ state: { ...idle, error: problem(404, "not_covered", "No financials for this company") } });

        expect(screen.getByText("No data for this company")).toBeInTheDocument();

        unknown.unmount();

        view({ pages: [DEBT_SCHEDULES_PENDING] });

        expect(screen.getByText(/Debt schedules are being prepared/)).toBeInTheDocument();

        expect(screen.queryByText(/No 10-K or 10-Q filing/)).toBeNull();
    });

    it("a company outside coverage: a plain not-covered notice, no pending title, no report table", () => {
        render(<DebtSchedulesView onSelect={vi.fn()} pages={[NOT_COVERED_PAGE]} selection={{ kind: "none" }} state={idle} ticker="ZZZ" />);

        expect(screen.getByText(DEBT_SCHEDULE_NOT_COVERED_TEXT)).toBeInTheDocument();

        expect(screen.getByText("Not covered")).toBeInTheDocument();

        expect(screen.queryByText(/being prepared/)).toBeNull();

        expect(screen.queryByRole("table")).toBeNull();
    });
});
