// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { V2DividendSummary } from "@/lib/api/types";

import { ApiRequestError } from "@/lib/api/errors";

import { DividendSummaryView } from "./dividend-summary";

const summary: V2DividendSummary = {
    all_cash_dividend_per_share: null,
    all_cash_dividend_yield: null,
    as_of: "2026-12-08",
    company: null,
    coverage: {
        all_cash: { gaps: ["history"], status: "unavailable" },
        dividend_growth_years_confirmed: { boundary: "history_gap", status: "unavailable" },
        dividend_no_cut_years_confirmed: { boundary: "history_gap", status: "lower_bound" },
        dividend_paid_years_confirmed: { boundary: "verified_stop", status: "exact" },
        price: {} as V2DividendSummary["coverage"]["price"],
        regular: { gaps: [], status: "verified_zero" },
        window: {} as V2DividendSummary["coverage"]["window"],
    },
    currency: "USD",
    dividend_growth_years_confirmed: null,
    dividend_no_cut_years_confirmed: 5,
    dividend_paid_years_confirmed: 0,
    fund: null,
    last_ex_date: null,
    next_ex_date: "2027-02-09",
    price_date: "2026-12-08",
    price_provisional: true,
    regular_dividend_per_share: 0,
    regular_dividend_yield: 0,
    symbol: "FIX",
};

const cell = (label: string) => screen.getByText(label).closest("[data-slot=stat]")!.textContent;

afterEach(cleanup);

describe("DividendSummaryView", () => {
    it("keeps a verified zero apart from a missing value and marks a lower bound", () => {
        render(<DividendSummaryView error={null} isLoading={false} summary={summary} />);

        expect(cell("Regular dividend per share")).toBe("Regular dividend per share$0.00Verified: none paid");

        expect(cell("Regular yield")).toBe("Regular yield0%");

        expect(cell("All-cash dividend per share")).toBe("All-cash dividend per share—Not proven");

        expect(cell("All-cash yield")).toBe("All-cash yield—");

        expect(cell("Years with dividends")).toBe("Years with dividends0Exact");

        expect(cell("Years without a cut")).toBe("Years without a cutAt least 5Older history is incomplete");

        expect(cell("Years of growth")).toBe("Years of growth—Not proven");

        expect(screen.getByText(/close \(provisional\)/)).toBeInTheDocument();
    });

    it("states a listing without a summary as not covered", () => {
        render(<DividendSummaryView error={new ApiRequestError(404, { error: "not_covered", message: "none" })} isLoading={false} summary={null} />);

        expect(screen.getByText("No dividend summary for this ticker")).toBeInTheDocument();
    });
});
