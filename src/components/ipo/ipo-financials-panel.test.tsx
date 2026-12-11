// @vitest-environment jsdom
import type { ReactNode } from "react";

import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { V2IpoFinancialPeriod, V2IpoFinancials } from "@/lib/api/types";

import { V2_IPOS } from "@/lib/sec/v2-fixtures";

import { IpoFinancialsPanel, IpoFinancialsResult } from "./ipo-financials-panel";

const mocks = vi.hoisted(() => ({ useIpoFinancials: vi.fn() }));

vi.mock("@/lib/api/queries", () => mocks);

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, params }: { children: ReactNode; params: { accession: string } }) => (
        <a href={`/filings/${params.accession}`}>{children}</a>
    ),
}));

const thisYear = {
    currency: "USD",
    duration_months: 12,
    facts: [{
        concept: "us-gaap:NetIncomeLoss",
        label: "Net loss",
        metric_id: null,
        native_end: "2025-11-30",
        native_start: null,
        unit: "USD",
        value: "-1234567890123456789.1200",
    }],
    period_end: "2025-12-31",
    period_kind: "duration",
    period_start: "2025-01-01",
    source: { accession: "0002156369-26-000023", filed_at: "2026-03-04T22:00:00Z", form: "S-1/A", kind: "inline_xbrl" },
    statement: "income",
} satisfies V2IpoFinancialPeriod;

const current = (periods: V2IpoFinancials["periods"]): V2IpoFinancials => ({ meta: { coverage: { state: "complete" } }, periods });

afterEach(() => {
    cleanup();

    vi.clearAllMocks();
});

describe("IPO Financials", () => {
    it("shows source columns, exact signed decimals, and an instant native date override", () => {
        const lastYear: V2IpoFinancialPeriod = {
            ...thisYear,
            facts: [{ ...thisYear.facts[0], native_end: null, value: "-7.00" }],
            period_end: "2024-12-31",
            period_start: "2024-01-01",
            source: { ...thisYear.source, accession: "0002156369-26-000016", form: "S-1" },
        };

        render(<IpoFinancialsResult data={current([thisYear, lastYear])} />);

        const table = within(screen.getByRole("table", { name: "Income statement" }));

        const columns = table.getAllByRole("columnheader");

        expect(columns).toHaveLength(3);

        expect(columns[1]).toHaveTextContent("2025-12-31");

        expect(columns[1]).toHaveTextContent("From 2025-01-01");

        expect(columns[2]).toHaveTextContent("2024-12-31");

        expect(table.getByRole("rowheader", { name: /Net loss/ })).toBeInTheDocument();

        expect(table.getByText("-1234567890123456789.1200")).toBeInTheDocument();

        expect(table.getByText("As of 2025-11-30")).toBeInTheDocument();

        expect(table.queryByText("As of 2025-12-31")).toBeNull();

        expect(table.getByRole("link", { name: thisYear.source.accession })).toHaveAttribute("href", `/filings/${thisYear.source.accession}`);

        expect(table.getAllByText(/Inline XBRL/)).toHaveLength(2);
    });

    it("shows a foreign issuer's F-1 period in its stated ISO currency, never as dollars", () => {
        const foreign = {
            ...thisYear,
            currency: "CNY",
            facts: [{ ...thisYear.facts[0], concept: "ifrs-full:ProfitLoss", label: "Loss for the year", native_end: null, unit: "CNY", value: "-4567.80" }],
            source: { ...thisYear.source, form: "F-1" },
        } satisfies V2IpoFinancialPeriod;

        render(<IpoFinancialsResult data={current([foreign])} />);

        const table = within(screen.getByRole("table", { name: "Income statement" }));

        expect(table.getAllByRole("columnheader")[1]).toHaveTextContent("CNY");

        expect(table.getByRole("rowheader", { name: /Loss for the year/ })).toHaveTextContent("(CNY)");

        expect(table.getByText("-4567.80")).toBeInTheDocument();

        expect(table.getByText(/F-1/)).toBeInTheDocument();

        expect(table.queryByText(/\$|USD/)).toBeNull();
    });

    it("labels prospectus HTML beside its accession without inferring a reporting currency", () => {
        const prospectus = { ...thisYear, currency: null, source: { ...thisYear.source, kind: "html" } } satisfies V2IpoFinancialPeriod;

        render(<IpoFinancialsResult data={current([prospectus])} />);

        const table = within(screen.getByRole("table", { name: "Income statement" }));

        expect(table.getByText("Prospectus HTML")).toHaveAttribute("data-slot", "badge");

        expect(table.getByRole("link", { name: prospectus.source.accession })).toBeInTheDocument();

        expect(table.getByText("As of 2025-11-30")).toBeInTheDocument();

        expect(table.getByText("-1234567890123456789.1200")).toBeInTheDocument();

        expect(table.getByRole("columnheader", { name: /2025-12-31/ })).not.toHaveTextContent("USD");
    });

    it("renders separate same-end unknown-start durations and labels a genuine instant independently", () => {
        const prospectus = {
            ...thisYear,
            currency: null,
            duration_months: 3,
            facts: [{ ...thisYear.facts[0], native_end: null, unit: "$", value: "-3" }],
            period_start: null,
            source: { ...thisYear.source, kind: "html" },
        } satisfies V2IpoFinancialPeriod;

        const sixMonths = { ...prospectus, duration_months: 6, facts: [{ ...prospectus.facts[0], value: "-6" }] };

        const instant = { ...prospectus, duration_months: null, period_kind: "instant", statement: "balance" } satisfies V2IpoFinancialPeriod;

        render(<IpoFinancialsResult data={current([prospectus, sixMonths, instant])} />);

        const durations = within(screen.getByRole("table", { name: "Income statement" }));

        expect(durations.getByRole("columnheader", { name: /Start not stated 3 months/ })).toHaveTextContent("2025-12-31");

        expect(durations.getByRole("columnheader", { name: /Start not stated 6 months/ })).toHaveTextContent("2025-12-31");

        expect(durations.getAllByText("Reporting currency not stated")).toHaveLength(2);

        expect(durations.getByRole("rowheader", { name: /Net loss.*\$/ })).toBeInTheDocument();

        expect(durations.getByText("-3")).toBeInTheDocument();

        expect(durations.getByText("-6")).toBeInTheDocument();

        const balance = within(screen.getByRole("table", { name: "Balance sheet" }));

        expect(balance.getByRole("columnheader", { name: /As of 2025-12-31/ })).toBeInTheDocument();

        expect(balance.queryByText("Start not stated")).toBeNull();
    });

    it("labels same-date annual and interim balances as separate witnessed columns", () => {
        const balance = { ...thisYear, duration_months: null, period_kind: "instant", period_start: null, statement: "balance" } satisfies V2IpoFinancialPeriod;

        const html = { ...balance, source: { ...balance.source, kind: "html" } } satisfies V2IpoFinancialPeriod;

        render(<IpoFinancialsResult data={current([{ ...html, balance_basis: "annual" }, { ...html, balance_basis: "interim" }])} />);

        const table = within(screen.getByRole("table", { name: "Balance sheet" }));

        expect(table.getByRole("columnheader", { name: /As of 2025-12-31 Annual balance/ })).toBeInTheDocument();

        expect(table.getByRole("columnheader", { name: /As of 2025-12-31 Interim balance/ })).toBeInTheDocument();
    });

    it.each(["pending", "partial"] as const)("shows %s gaps and an exact undated amount without a dated entry", (state) => {
        const cash = {
            ...thisYear, currency: null, facts: [], source: { ...thisYear.source, kind: "html" }, statement: "cash_flow",
            undated_positions: [{ citation: { accession: thisYear.source.accession, order: 31 }, concept: "CashOpening",
                label: "Opening cash", metric_id: null, native_context: "opening_cash_unknown_date", order: 31, unit: "$", value: "190.02500" }],
        } satisfies V2IpoFinancialPeriod;

        const gap = { accession: cash.source.accession, code: "unknown_opening_cash_date", fact_order: 31, statement: "cash_flow",
            window: { period_end: cash.period_end, period_kind: "duration", period_start: cash.period_start, statement: "cash_flow" } } satisfies NonNullable<V2IpoFinancials["coverage_gaps"]>[number];

        render(<IpoFinancialsResult data={{ coverage_gaps: [gap], meta: { coverage: { state } }, periods: [cash] }} />);

        expect(screen.getByText(/Opening cash date not stated/)).toBeInTheDocument();

        expect(screen.getByText("Opening cash: 190.02500 $")).toBeInTheDocument();

        expect(screen.getByText(/Opening date not stated/)).toBeInTheDocument();

        expect(screen.getAllByRole("link", { name: cash.source.accession })).toHaveLength(2);

        expect(screen.queryByRole("table", { name: "Cash flow statement" })).toBeNull();

        expect(screen.queryByText("No periods were reported for this statement.")).toBeNull();
    });

    it("keeps ambiguous printed duplicate rows separate without summing", () => {
        render(<IpoFinancialsResult data={current([{ ...thisYear, facts: [thisYear.facts[0], { ...thisYear.facts[0], value: "-4.00" }] }])} />);

        const table = within(screen.getByRole("table", { name: "Income statement" }));

        expect(table.getAllByRole("rowheader", { name: /Net loss/ })).toHaveLength(2);

        expect(table.getByText("-4.00")).toBeInTheDocument();
    });

    it("shows pending and failed publication as non-empty states", () => {
        const pending = { meta: { coverage: { state: "pending" } }, periods: [] } satisfies V2IpoFinancials;

        const { rerender } = render(<IpoFinancialsResult data={pending} />);

        expect(screen.getByText("Registration statements are not ready yet.")).toBeInTheDocument();

        expect(screen.queryByText("No periods were reported for this statement.")).toBeNull();

        rerender(<IpoFinancialsResult data={{ meta: { coverage: { reason: "registration_publication_failed", state: "partial" } }, periods: [] }} />);

        expect(screen.getByText("The SEC store could not process the registration statements.")).toBeInTheDocument();

        expect(screen.queryByText("No periods were reported for this statement.")).toBeNull();
    });

    it("uses the offering ID for unresolved availability but skips a listing-only request", () => {
        mocks.useIpoFinancials.mockReturnValue({ data: null, error: null, isPending: true });

        const offering = { ...V2_IPOS.data[0], has_financials: null };

        const { rerender } = render(<IpoFinancialsPanel ipo={offering} />);

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith(offering.ipo_id);

        expect(screen.getByRole("status")).toHaveTextContent("Loading registration statements");

        rerender(<IpoFinancialsPanel ipo={{ ...offering, has_financials: false, ipo_id: "l-EXAMPLE" }} />);

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith("");

        expect(screen.getByText("No structured registration statements for this offering.")).toBeInTheDocument();
    });
});
