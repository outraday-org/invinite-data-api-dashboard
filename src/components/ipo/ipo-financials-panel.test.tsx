// @vitest-environment jsdom
import type { ReactNode } from "react";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
    V2Ipo,
    V2IpoFinancialFact,
    V2IpoFinancialPeriod,
    V2IpoFinancials,
    V2IpoFinancialSelector,
} from "@/lib/api/types";

import { ApiRequestError } from "@/lib/api/errors";
import { matchesIpoSelector } from "@/lib/api/financial-history";
import { ipoFinancialsQueryKey } from "@/lib/api/queries";
import { V2_IPO_F1_FINANCIALS } from "@/lib/financials/v2-fixtures";
import { V2_IPOS } from "@/lib/sec/v2-fixtures";

import { IpoFinancialsPanel, IpoFinancialsResult } from "./ipo-financials-panel";

/** Pick an option of one of the panel's `DropdownSelect` pickers (button → menuitemradio). */
async function choose(picker: string, option: string) {
    fireEvent.click(screen.getByRole("button", { name: picker }));

    fireEvent.click(await screen.findByRole("menuitemradio", { name: option }));
}

const mocks = vi.hoisted(() => ({
    useIpoFinancials: vi.fn(),
    useV2Filing: vi.fn(),
}));

vi.mock("@/lib/api/queries", async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();

    return {
        ...actual,
        useIpoFinancials: mocks.useIpoFinancials,
        useV2Filing: mocks.useV2Filing,
    };
});

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, params }: { children: ReactNode; params: { accession: string } }) => (
        <a href={`/filings/${params.accession}`}>{children}</a>
    ),
}));

vi.mock("@/components/html/html-viewer", () => ({
    HtmlViewer: ({ title, url }: { title: string; url: string }) => <div data-testid="html-viewer" data-url={url}>{title}</div>,
}));

const defaultSelector = (overrides: Partial<V2IpoFinancialSelector> = {}): V2IpoFinancialSelector => ({
    as_of: null,
    basis: "as_reported",
    filing: null,
    mode: "current",
    reported_only: false,
    with_formula: true,
    ...overrides,
});

const makeFact = (overrides: Partial<V2IpoFinancialFact> = {}): V2IpoFinancialFact => ({
    concept: "us-gaap:NetIncomeLoss",
    currency: "USD",
    formula: null,
    label: "Net loss",
    metric_id: null,
    native_end: "2025-11-30",
    native_start: null,
    proof_status: "complete",
    quality: "reported",
    reason_codes: [],
    scale: 0,
    source_cell: null,
    source_kind: "xbrl",
    unit: "USD",
    unit_kind: "money",
    value: "-1234567890123456789.1200",
    ...overrides,
});

const thisYear: V2IpoFinancialPeriod = {
    basis: "as_reported",
    currency: "USD",
    duration_months: 12,
    facts: [makeFact()],
    period_end: "2025-12-31",
    period_kind: "duration",
    period_start: "2025-01-01",
    source: { accession: "0002156369-26-000023", filed_at: "2026-03-04T22:00:00Z", form: "S-1/A", kind: "inline_xbrl" },
    statement: "income",
};

const current = (
    periods: V2IpoFinancials["periods"],
    selector: Partial<V2IpoFinancialSelector> = {},
): V2IpoFinancials => ({
    meta: { coverage: { state: "complete" }, selector: defaultSelector(selector) },
    periods,
});

afterEach(() => {
    cleanup();

    vi.clearAllMocks();
});

describe("IPO Financials", () => {
    it("shows source columns, exact signed decimals without lossy Number conversion, and instant native date override", () => {
        const lastYear: V2IpoFinancialPeriod = {
            ...thisYear,
            facts: [makeFact({ native_end: null, value: "-7.00" })],
            period_end: "2024-12-31",
            period_start: "2024-01-01",
            source: { ...thisYear.source, accession: "0002156369-26-000016", form: "S-1" },
        };

        render(<IpoFinancialsResult data={current([thisYear, lastYear])} />);

        const table = within(screen.getByRole("table", { name: "Income statement" }));

        const columns = table.getAllByRole("columnheader");

        expect(columns).toHaveLength(3);

        expect(columns[1]).toHaveTextContent("Dec 31, 2025");

        expect(columns[1]).toHaveTextContent("from Jan 1, 2025");

        expect(columns[2]).toHaveTextContent("Dec 31, 2024");

        expect(table.getByRole("rowheader", { name: /Net loss/ })).toBeInTheDocument();

        // Scaled display preserves exact BigInt digits; small -7.00 stays unscaled as a scale exception.
        expect(table.getByText("-1,234,567,890,123.46")).toBeInTheDocument();

        expect(table.getByText("-7.00 (unscaled)")).toBeInTheDocument();

        expect(table.getByText("As of Nov 30, 2025")).toBeInTheDocument();

        expect(table.queryByText("As of Dec 31, 2025")).toBeNull();

        expect(table.getByRole("link", { name: thisYear.source.accession })).toHaveAttribute("href", `/filings/${thisYear.source.accession}`);

        expect(table.getAllByText(/Inline XBRL/)).toHaveLength(2);

        // Clicking the cell drills down in place and shows the exact unrounded decimal string.
        const cellButton = table.getByRole("button", { name: /Net loss, Dec 31, 2025/ });

        fireEvent.click(cellButton);

        const proof = screen.getByTestId("ipo-cell-proof");

        expect(within(proof).getByTestId("ipo-proof-exact-value")).toHaveTextContent("-1,234,567,890,123,456,789.1200 USD");

        // Closing returns keyboard focus to the trigger cell button.
        fireEvent.click(within(proof).getByRole("button", { name: "Close proof" }));

        expect(screen.queryByTestId("ipo-cell-proof")).toBeNull();

        expect(cellButton).toHaveFocus();
    });

    it("shows a foreign issuer's F-1 period in its stated ISO currency, never as dollars", () => {
        const foreign: V2IpoFinancialPeriod = {
            ...thisYear,
            currency: "CNY",
            facts: [makeFact({
                accounting_standard: "ifrs",
                concept: "ifrs-full:ProfitLoss",
                currency: "CNY",
                label: "Loss for the year",
                native_end: null,
                unit: "CNY",
                value: "-4567.80",
            })],
            source: { ...thisYear.source, form: "F-1" },
        };

        render(<IpoFinancialsResult data={current([foreign])} />);

        const table = within(screen.getByRole("table", { name: "Income statement" }));

        expect(table.getAllByRole("columnheader")[1]).toHaveTextContent("CNY");

        expect(table.getByRole("rowheader", { name: /Loss for the year/ })).toHaveTextContent("(CNY)");

        expect(table.getByText("-4,567.80")).toBeInTheDocument();

        expect(table.getByText(/F-1/)).toBeInTheDocument();

        expect(table.queryByText(/\$|USD/)).toBeNull();
    });

    it("labels prospectus HTML beside its accession without inferring a reporting currency", () => {
        const prospectus: V2IpoFinancialPeriod = {
            ...thisYear,
            currency: null,
            facts: [makeFact({ currency: null, source_kind: "html", unit: "$" })],
            source: { ...thisYear.source, kind: "html" },
        };

        render(<IpoFinancialsResult data={current([prospectus])} />);

        const table = within(screen.getByRole("table", { name: "Income statement" }));

        expect(table.getByText("Prospectus HTML")).toHaveAttribute("data-slot", "badge");

        expect(table.getByRole("link", { name: prospectus.source.accession })).toBeInTheDocument();

        expect(table.getByText("As of Nov 30, 2025")).toBeInTheDocument();

        expect(table.getByRole("columnheader", { name: /Dec 31, 2025/ })).not.toHaveTextContent("USD");
    });

    it("renders separate same-end unknown-start durations and labels a genuine instant independently", () => {
        const prospectus: V2IpoFinancialPeriod = {
            ...thisYear,
            currency: null,
            duration_months: 3,
            facts: [makeFact({ currency: null, native_end: null, source_kind: "html", unit: "$", value: "-3" })],
            period_start: null,
            source: { ...thisYear.source, kind: "html" },
        };

        const sixMonths: V2IpoFinancialPeriod = { ...prospectus, duration_months: 6, facts: [makeFact({ currency: null, native_end: null, source_kind: "html", unit: "$", value: "-6" })] };

        const instant: V2IpoFinancialPeriod = { ...prospectus, duration_months: null, period_kind: "instant", statement: "balance" };

        render(<IpoFinancialsResult data={current([prospectus, sixMonths, instant])} />);

        const durations = within(screen.getByRole("table", { name: "Income statement" }));

        expect(durations.getByRole("columnheader", { name: /3 months · Start not stated/ })).toHaveTextContent("Dec 31, 2025");

        expect(durations.getByRole("columnheader", { name: /6 months · Start not stated/ })).toHaveTextContent("Dec 31, 2025");

        expect(durations.getAllByText("Currency not stated")).toHaveLength(2);

        expect(durations.getByRole("rowheader", { name: /Net loss.*\$/ })).toBeInTheDocument();

        expect(durations.getByText("-3")).toBeInTheDocument();

        expect(durations.getByText("-6")).toBeInTheDocument();

        const balance = within(screen.getByRole("table", { name: "Balance sheet" }));

        expect(balance.getByRole("columnheader", { name: /As of Dec 31, 2025/ })).toBeInTheDocument();

        expect(balance.queryByText("Start not stated")).toBeNull();
    });

    it("labels same-date annual and interim balances as separate witnessed columns", () => {
        const balance: V2IpoFinancialPeriod = { ...thisYear, duration_months: null, period_kind: "instant", period_start: null, statement: "balance" };

        const html: V2IpoFinancialPeriod = { ...balance, source: { ...balance.source, kind: "html" } };

        render(<IpoFinancialsResult data={current([{ ...html, balance_basis: "annual" }, { ...html, balance_basis: "interim" }])} />);

        const table = within(screen.getByRole("table", { name: "Balance sheet" }));

        expect(table.getByRole("columnheader", { name: /As of Dec 31, 2025 Annual balance/ })).toBeInTheDocument();

        expect(table.getByRole("columnheader", { name: /As of Dec 31, 2025 Interim balance/ })).toBeInTheDocument();
    });

    it.each(["pending", "partial"] as const)("shows %s gaps and an exact undated amount without a dated entry", (state) => {
        const cash: V2IpoFinancialPeriod = {
            ...thisYear,
            currency: null,
            facts: [],
            source: { ...thisYear.source, kind: "html" },
            statement: "cash_flow",
            undated_positions: [{
                citation: { accession: thisYear.source.accession, order: 31 },
                concept: "CashOpening",
                currency: null,
                label: "Opening cash",
                metric_id: null,
                native_context: "opening_cash_unknown_date",
                order: 31,
                proof_status: "partial",
                quality: "reported",
                reason_codes: ["unknown_opening_cash_date"],
                scale: null,
                source_cell: null,
                source_kind: "html",
                unit: "$",
                unit_kind: "money",
                value: "190.02500",
            }],
        };

        const gap = {
            accession: cash.source.accession,
            code: "unknown_opening_cash_date",
            fact_order: 31,
            statement: "cash_flow",
            window: { period_end: cash.period_end, period_kind: "duration", period_start: cash.period_start, statement: "cash_flow" },
        } satisfies NonNullable<V2IpoFinancials["coverage_gaps"]>[number];

        render(<IpoFinancialsResult data={{ coverage_gaps: [gap], meta: { coverage: { state }, selector: defaultSelector() }, periods: [cash] }} />);

        expect(screen.getByText(/Opening cash date not stated/)).toBeInTheDocument();

        expect(screen.getByText("Opening cash: 190.02500 $")).toBeInTheDocument();

        expect(screen.getByText(/Opening date not stated/)).toBeInTheDocument();

        expect(screen.getAllByRole("link", { name: cash.source.accession })).toHaveLength(2);

        expect(screen.queryByRole("table", { name: "Cash flow statement" })).toBeNull();

        expect(screen.queryByText("No periods were reported for this statement.")).toBeNull();
    });

    it("keeps ambiguous printed duplicate rows separate without summing", () => {
        render(<IpoFinancialsResult data={current([{ ...thisYear, facts: [makeFact({ value: "-10.00" }), makeFact({ value: "-4.00" })] }])} />);

        const table = within(screen.getByRole("table", { name: "Income statement" }));

        expect(table.getAllByRole("rowheader", { name: /Net loss/ })).toHaveLength(2);

        expect(table.getByText("-4.00")).toBeInTheDocument();
    });

    it.each([
        ["awaiting_source", /still waiting to be processed/],
        ["statements_not_verified", /could not be verified/],
        [undefined, /not ready yet/],
    ] as const)("says why statements are pending (%s)", (reason, text) => {
        const data: V2IpoFinancials = { meta: { coverage: { ...(reason && { reason }), state: "pending" }, selector: defaultSelector() }, periods: [] };

        render(<IpoFinancialsResult data={data} />);

        expect(screen.getByText(text)).toBeTruthy();

        expect(screen.queryByText("Balance sheet")).toBeNull();
    });

    it("shows pending and failed publication as non-empty states", () => {
        const pending: V2IpoFinancials = { meta: { coverage: { state: "pending" }, selector: defaultSelector() }, periods: [] };

        const { rerender } = render(<IpoFinancialsResult data={pending} />);

        expect(screen.getByText("Registration statements are not ready yet.")).toBeInTheDocument();

        expect(screen.queryByText("No periods were reported for this statement.")).toBeNull();

        rerender(<IpoFinancialsResult data={{ meta: { coverage: { reason: "registration_publication_failed", state: "partial" }, selector: defaultSelector() }, periods: [] }} />);

        expect(screen.getByText("The SEC store could not process the registration statements.")).toBeInTheDocument();

        expect(screen.queryByText("No periods were reported for this statement.")).toBeNull();
    });

    it("renders F-1/A nested registration proof, original vs normalized values, unknown quality, and exhibit links with zero company queries", () => {
        mocks.useV2Filing.mockReturnValue({
            data: {
                documents: [{
                    current_version_id: "0001999001-26-000002:primary_html",
                    filename: "f1a.htm",
                    source_url: "https://cdn.example.com/sec/0001999001-26-000002/f1a.htm",
                    type: "F-1/A",
                }],
                form: "F-1/A",
            },
            error: null,
            isLoading: false,
        });

        render(<IpoFinancialsResult cik="0001999001" data={V2_IPO_F1_FINANCIALS} />);

        expect(screen.getByTestId("estimated-legend")).toBeInTheDocument();

        expect(screen.getByTestId("unknown-legend")).toBeInTheDocument();

        expect(screen.getByText("Derived quarter")).toBeInTheDocument();

        // Inspect reported HTML cell: shows original printed text vs normalized value + opens exact exhibit.
        fireEvent.click(screen.getByRole("button", { name: /Revenue, Dec 31, 2025/ }));

        const revProof = screen.getByTestId("ipo-cell-proof");

        expect(within(revProof).getByTestId("ipo-proof-exact-value")).toHaveTextContent("125,400,000 EUR");

        expect(within(revProof).getByTestId("ipo-proof-original-value")).toHaveTextContent("\"€125.4\"");

        expect(within(revProof).getByTestId("source-cell-details")).toHaveTextContent("Table: f1_income_statement_0");

        fireEvent.click(within(revProof).getByRole("button", { name: "Open source exhibit" }));

        expect(screen.getByTestId("html-viewer")).toHaveAttribute("data-url", "https://cdn.example.com/sec/0001999001-26-000002/f1a.htm");

        // Close the filing dialog before inspecting the next cell.
        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        // Inspect derived Q4 basic EPS: expands nested weighted-average shares proof in place with no company lookup button.
        fireEvent.click(screen.getByRole("button", { name: /Basic earnings per share, Dec 31, 2025/ }));

        const epsProof = screen.getByTestId("ipo-cell-proof");

        expect(within(epsProof).getByTestId("formula-breakdown")).toBeInTheDocument();

        expect(within(epsProof).queryByRole("button", { name: /Open source value/ })).toBeNull();

        fireEvent.click(within(epsProof).getByRole("button", { name: /Expand nested proof/ }));

        expect(within(epsProof).getByTestId("nested-proof-q4_weighted_shares")).toHaveTextContent("365");

        expect(within(epsProof).getByTestId("nested-proof-q4_weighted_shares")).toHaveTextContent("273");

        expect(within(epsProof).getByTestId("nested-proof-q4_weighted_shares")).toHaveTextContent("92");

        // Inspect unknown-source cell: shows unknown quality and explicit reason codes.
        fireEvent.click(screen.getByRole("button", { name: /Other supplemental measure, Dec 31, 2025/ }));

        const unknownProof = screen.getByTestId("ipo-cell-proof");

        expect(within(unknownProof).getByTestId("reason-codes")).toBeInTheDocument();

        expect(within(unknownProof).getByTestId("ipo-no-formula-note")).toHaveTextContent("Quality is unknown");
    });

    it("supports switching basis, statement, original vs amendment filing, filters, and isolates two tracks without prior-track cache reuse", async () => {
        const reg = V2_IPOS.data[0].sources.registration!;

        const trackOne: V2Ipo = {
            ...V2_IPOS.data[0],
            has_financials: true,
            ipo_id: "r-0002156369-333-299903",
            sources: { ...V2_IPOS.data[0].sources, registration: { ...reg, form_family: "S-1", track_key: "333-299903" } },
        };

        const trackTwo: V2Ipo = {
            ...trackOne,
            ipo_id: "r-0002156369-333-320002",
            sources: { ...trackOne.sources, registration: { ...reg, form_family: "F-1", track_key: "333-320002" } },
        };

        const amendmentPeriod: V2IpoFinancialPeriod = {
            ...thisYear,
            facts: [makeFact({ value: "-500.00" })],
            source: { accession: "0002156369-26-000023", filed_at: "2026-03-04T22:00:00Z", form: "S-1/A", kind: "inline_xbrl" },
        };

        const originalPeriod: V2IpoFinancialPeriod = {
            ...thisYear,
            facts: [makeFact({ value: "-480.00" })],
            period_end: "2024-12-31",
            period_start: "2024-01-01",
            source: { accession: "0002156369-26-000016", filed_at: "2026-01-15T18:00:00Z", form: "S-1", kind: "inline_xbrl" },
        };

        mocks.useIpoFinancials.mockReturnValue({
            data: current([amendmentPeriod, originalPeriod]),
            error: null,
            isPending: false,
        });

        const { rerender } = render(<IpoFinancialsPanel ipo={trackOne} />);

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith(trackOne.ipo_id, expect.objectContaining({
            basis: "as_reported",
            reportedOnly: false,
            trackKey: "333-299903",
            withFormula: true,
        }));

        // Switch basis to Standardized, statement to income, and compare original S-1 accession.
        fireEvent.click(screen.getByRole("button", { name: "Standardized" }));

        await choose("Statement", "Income statement");

        await choose("Filing scope", "S-1 · 0002156369-26-000016");

        fireEvent.click(screen.getByRole("switch", { name: "Reported only" }));

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith(trackOne.ipo_id, {
            asOf: undefined,
            basis: "standardized",
            filing: "0002156369-26-000016",
            reportedOnly: true,
            statement: "income",
            trackKey: "333-299903",
            withFormula: true,
        });

        // Distinct query keys prevent prior-track cache reuse.
        expect(ipoFinancialsQueryKey(trackOne.ipo_id, { basis: "standardized", trackKey: "333-299903" }))
            .not.toEqual(ipoFinancialsQueryKey(trackTwo.ipo_id, { basis: "standardized", trackKey: "333-320002" }));

        // Switching to track two resets controls cleanly to defaults without carrying track one's filing/filters.
        rerender(<IpoFinancialsPanel ipo={trackTwo} />);

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith(trackTwo.ipo_id, {
            asOf: undefined,
            basis: "as_reported",
            filing: undefined,
            reportedOnly: false,
            statement: undefined,
            trackKey: "333-320002",
            withFormula: true,
        });
    });

    it("asks nothing and shows no current rows while an as-of selection is unfinished (FU3914)", async () => {
        const offering: V2Ipo = { ...V2_IPOS.data[0], has_financials: true, ipo_id: "r-0002156369-333-299903" };

        mocks.useIpoFinancials.mockReturnValue({
            data: current([{ ...thisYear, facts: [makeFact({ value: "-500.00" })] }]),
            error: null,
            isPending: false,
        });

        render(<IpoFinancialsPanel ipo={offering} />);

        expect(screen.getAllByText(/500/u).length).toBeGreaterThan(0);

        await choose("Filing scope", "As of a date…");

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith("", expect.objectContaining({ asOf: undefined }));

        expect(screen.queryAllByText(/500/u)).toHaveLength(0);

        expect(screen.getByText(/Select a valid as-of date/u)).toBeTruthy();

        const asOfInput = screen.getByLabelText("As-of date");

        fireEvent.change(asOfInput, { target: { value: "2026-02-01" } });

        fireEvent.blur(asOfInput);

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith(offering.ipo_id, expect.objectContaining({ asOf: "2026-02-01" }));
    });

    it("surfaces denied detail (403 plan_required) and skips listing-only requests", () => {
        const offering = { ...V2_IPOS.data[0], has_financials: null };

        mocks.useIpoFinancials.mockReturnValue({
            data: null,
            error: new ApiRequestError(403, { error: "plan_required", message: "Upgrade to Lite to inspect registration statements." }),
            isPending: false,
        });

        const { rerender } = render(<IpoFinancialsPanel ipo={offering} />);

        expect(screen.getByText(/Your plan does not include/)).toBeInTheDocument();

        expect(screen.getByText("LITE")).toBeInTheDocument();

        rerender(<IpoFinancialsPanel ipo={{ ...offering, has_financials: false, ipo_id: "l-EXAMPLE" }} />);

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith("", expect.objectContaining({ basis: "as_reported" }));

        expect(screen.getByText("No structured registration statements for this offering.")).toBeInTheDocument();
    });

    it("validates offering selector echoes fail-closed", () => {
        expect(matchesIpoSelector(defaultSelector({ basis: "standardized", filing: "0001999001-26-000002", mode: "filing" }), {
            basis: "standardized",
            filing: "0001999001-26-000002",
            withFormula: true,
        })).toBe(true);

        // Mismatched basis or mode fails closed.
        expect(matchesIpoSelector(defaultSelector({ basis: "as_reported", mode: "current" }), {
            basis: "standardized",
            filing: "0001999001-26-000002",
            withFormula: true,
        })).toBe(false);

        // Conflicting asOf + filing fails closed.
        expect(matchesIpoSelector(defaultSelector(), { asOf: "2026-03-01", filing: "0001999001-26-000002" })).toBe(false);
    });
});
