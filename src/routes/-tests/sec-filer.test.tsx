// @vitest-environment jsdom
import type * as React from "react";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { V2FilerHoldingChangesResponse, V2FilerHoldingsResponse, V2FilerResponse } from "@/lib/api/types";

import { tierLabel } from "@/components/ui/credit-hint";
import { HolderChangesList } from "@/components/sec/holder-views";
import { cikOf, SecFilerMatches } from "@/components/sec/sec-filer-lookup";
import {
    exemptionLabel,
    filingRoleLabel,
    offeringAmountText,
    SecFilerHeader,
    SecFilingsView,
    SecFundView,
    SecLifecycleView,
    SecPortfolioView,
    SecPrivateOfferingsView,
} from "@/components/sec/sec-filer-views";
import { ApiRequestError, fromSerialized, throwApiError } from "@/lib/api/errors";
import http from "@/lib/sec/fixtures/manager-availability-http.json";
import { V2_FILER_HOLDINGS, V2_FILER_HOLDINGS_RANGE, V2_FILERS, V2_FILING_PRE_IPO, V2_FILINGS, V2_OFFERINGS } from "@/lib/sec/v2-fixtures";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, params, to }: { children: React.ReactNode; params: Record<string, string>; to: string }) => (
        <a href={Object.entries(params).reduce((path, [key, value]) => path.replace(`$${key}`, value), to)}>{children}</a>
    ),
    useNavigate: () => vi.fn(),
}));

vi.mock("@/lib/api/queries", () => ({ useV2Filers: vi.fn() }));

afterEach(cleanup);

describe("tickerless filer selection", () => {
    it("a typed CIK goes to its page (leading zeros dropped); a name is a search", () => {
        expect(cikOf("0000320193")).toBe("320193");

        expect(cikOf("Berkshire")).toBeNull();

        expect(cikOf("0")).toBeNull();
    });

    it("name matches link to /sec/$cik (zeros dropped) — a filer without a ticker included, labelled 'No ticker'", () => {
        render(<SecFilerMatches data={V2_FILERS} error={null} isLoading={false} />);

        expect(screen.getByRole("link", { name: "ADAMS STREET TRUEST - BERKSHIRE FUND V LP Zinc Series" })).toHaveAttribute("href", "/sec/1453746");

        expect(screen.getAllByText("No ticker")).toHaveLength(1);

        // A listed filer shows its verified listing, not every stated ticker.
        expect(screen.getByText("BRK-B")).toBeInTheDocument();

        expect(screen.queryByText("BRK-A")).toBeNull();

        expect(screen.getByText("Public")).toBeInTheDocument();
    });

    it("no match on a complete page is a genuine no-match", () => {
        render(<SecFilerMatches data={{ ...V2_FILERS, data: [] }} error={null} isLoading={false} />);

        expect(screen.getByText("No SEC filer matches this name.")).toBeInTheDocument();
    });

    it("the header of a tickerless filer says so and invents no ticker", () => {
        render(<SecFilerHeader cik="2063464" data={TICKERLESS_FILER} error={null} isLoading={false} />);

        expect(screen.getByText("Acme SPAC Corp")).toBeInTheDocument();

        expect(screen.getByText("No ticker")).toBeInTheDocument();

        expect(screen.getByText("Pre-IPO")).toBeInTheDocument();

        // The fiscal year end in words, never the raw `MM-DD` (UI walk F084).
        expect(screen.getByText("Dec 31")).toBeInTheDocument();

        expect(screen.queryByText("12-31")).toBeNull();
    });

    it("a listed filer shows its verified listing", () => {
        render(<SecFilerHeader cik="320193" data={{ ...TICKERLESS_FILER, listing: { exchange: "XNAS", ticker: "AAPL" }, phase: "public" }} error={null} isLoading={false} />);

        expect(screen.getByText("AAPL · XNAS")).toBeInTheDocument();

        expect(screen.queryByText("No ticker")).toBeNull();
    });

    it("a 404 not_covered problem is its state, with the API's detail", () => {
        const error = new ApiRequestError(404, { error: "not_covered", message: "CIK 0000000001 is not covered", requestId: "req_1" });

        render(<SecFilerHeader cik="1" data={null} error={error} isLoading={false} />);

        expect(screen.getByText("Not covered by the Invinite API")).toBeInTheDocument();

        expect(screen.getByText("CIK 0000000001 is not covered")).toBeInTheDocument();
    });

    it("a 403 excluded problem reads as outside the coverage", () => {
        const error = new ApiRequestError(403, { error: "excluded", message: "x" });

        render(<SecFilerHeader cik="1" data={null} error={error} isLoading={false} />);

        expect(screen.getByText("Outside the SEC store's coverage")).toBeInTheDocument();
    });
});

const TICKERLESS_FILER: V2FilerResponse = {
    cik: "0002063464",
    entity_type: "operating",
    fiscal_year_end: "12-31",
    listing: null,
    name: "Acme SPAC Corp",
    phase: "pre_ipo",
    sic: "6770",
    state_of_incorporation: "DE",
};

describe("SecLifecycleView", () => {
    it("a filer without lifecycle evidence says so; 503 unavailable is its state", () => {
        const { rerender } = render(<SecLifecycleView data={{ ...TICKERLESS_FILER, lifecycle: null, successors: [] }} error={null} isLoading={false} />);

        expect(screen.getByText("No lifecycle evidence for this filer.")).toBeInTheDocument();

        expect(screen.queryByText("Registration tracks")).toBeNull();

        rerender(<SecLifecycleView data={null} error={new ApiRequestError(503, { error: "unavailable", message: "The SEC store is unavailable" })} isLoading={false} />);

        expect(screen.getByText("Temporarily unavailable — try again later")).toBeInTheDocument();
    });

    it("phase, tracks with their review status, pending actions, proposed symbols, successors, former names and tickers", () => {
        const data: V2FilerResponse = {
            ...TICKERLESS_FILER,
            former_names: [{ name: "Acme Holdings Inc", until: "2024-05-01" }],
            former_tickers: [{ exchange: "XNYS", first_seen_on: "2021-01-04", last_seen_on: "2023-02-01", source: "registry", ticker: "ACMQ" }],
            lifecycle: {
                first_public_seen_at: null,
                ipo_pending: [],
                kind: "spac",
                last_observed_at: "2026-11-08T10:00:00Z",
                pending_actions: [{ action: "await_effectiveness", track_id: "t1" }],
                phase: "registration_filed",
                registration_tracks: [{ form: "S-1", review_status: "verified", stage: "registered", track_key: "333-123456" }, { track_key: "333-999" }],
                warnings: ["listing_unconfirmed"],
            },
            proposed_symbols: [{ exchange: "NASDAQ", ipo_calendar_match: true, security_class: "units", source: "regex", symbol: "ACMEU" }],
            successors: [{ cik: "0000000099", kind: "legal_successor", name: "Acme Inc" }],
        };

        render(<SecLifecycleView data={data} error={null} isLoading={false} />);

        expect(screen.getByText("registration_filed")).toBeInTheDocument();

        expect(screen.getByText("333-123456")).toBeInTheDocument();

        expect(screen.getByText("Review status: verified")).toBeInTheDocument();

        expect(screen.getAllByText("Review status: not stated")).toHaveLength(1);

        expect(screen.getByText("await_effectiveness")).toBeInTheDocument();

        expect(screen.getByText("ACMEU · NASDAQ · units · on the IPO calendar")).toBeInTheDocument();

        expect(screen.getByText("Acme Inc · CIK 0000000099 · legal successor")).toBeInTheDocument();

        expect(screen.getByText("Acme Holdings Inc (until 2024-05-01)")).toBeInTheDocument();

        expect(screen.getByText("ACMQ · XNYS · Jan 4, 2021 – Feb 1, 2023 · SEC company ticker file")).toBeInTheDocument();

        expect(screen.getByText("listing unconfirmed")).toBeInTheDocument();
    });
});

const FUND_SERIES = {
    advisers: [],
    authorized_participant_count: 0,
    creation_cash_pct_avg: null,
    creation_unit_shares: null,
    exchange: null,
    expense_ratio_as_of: null,
    expense_ratio_class_id: null,
    expense_ratio_gross: null,
    expense_ratio_net: null,
    fund_key: "S000000000",
    is_etf: null,
    is_fund_of_funds: null,
    is_index: null,
    is_money_market: null,
    is_target_date: null,
    latest_report_date: null,
    ncen_accession_number: null,
    ncen_report_period: null,
    net_assets_as_of: null,
    net_assets_scope: null,
    net_assets_usd: null,
    nport_accession_number: null,
    redeemed_creation_unit_shares: null,
    registrant_cik: "0000036405",
    returns: [],
    rr_accession_number: null,
    rr_report_period: null,
    series_id: null,
    series_name: null,
    share_classes: [],
} satisfies NonNullable<V2FilerResponse["fund"]>["series"][number];

describe("SecFundView (`expand=fund`)", () => {
    it("one row per series: name + ETF flag, exchange, class tickers, expense ratio, net assets with scope and date, returns", () => {
        const data: V2FilerResponse = {
            ...TICKERLESS_FILER,
            fund: {
                investment_company_type: "N-1A",
                series: [
                    {
                        ...FUND_SERIES,
                        exchange: "XNAS",
                        expense_ratio_class_id: "C000092055",
                        expense_ratio_net: 0.0003,
                        fund_key: "S000002277",
                        is_etf: true,
                        net_assets_as_of: "2026-09-30",
                        net_assets_scope: "series",
                        net_assets_usd: 1_543_210_987_654.32,
                        returns: [
                            { as_of: "2025-12-31", class_id: "C000007773", five_year: 0.1, one_year: 0.2, since_inception: null, ten_year: 0.12 },
                            { as_of: "2025-12-31", class_id: "C000092055", five_year: 0.1452, one_year: 0.2499, since_inception: null, ten_year: 0.1308 },
                        ],
                        series_id: "S000002277",
                        series_name: "Vanguard 500 Index Fund",
                        share_classes: [
                            { class_id: "C000007773", class_name: "Admiral Shares", expense_ratio_as_of: null, expense_ratio_gross: null, expense_ratio_net: null, ticker: "VFIAX" },
                            { class_id: "C000092055", class_name: "ETF Shares", expense_ratio_as_of: null, expense_ratio_gross: null, expense_ratio_net: null, ticker: "VOO" },
                            { class_id: "C000007774", class_name: "Institutional", expense_ratio_as_of: null, expense_ratio_gross: null, expense_ratio_net: null, ticker: null },
                        ],
                    },
                    { ...FUND_SERIES, fund_key: "cik:884394", net_assets_scope: "fund", net_assets_usd: 712_345_678_901.23, series_name: null },
                ],
                series_count: 2,
            },
        };

        render(<SecFundView data={data} />);

        expect(screen.getByText("Vanguard 500 Index Fund")).toHaveAttribute("title", "S000002277");

        expect(screen.getByText("ETF")).toBeInTheDocument();

        expect(screen.getByText("XNAS")).toBeInTheDocument();

        expect(screen.getByText("VFIAX")).toBeInTheDocument();

        expect(screen.getByText(/VOO/)).toBeInTheDocument();

        expect(screen.queryByRole("link", { name: "VFIAX" })).toBeNull();

        expect(screen.getByText("0.03%")).toBeInTheDocument();

        expect(screen.getByText("$1.54T · series total, all share classes · as of Sep 30, 2026")).toBeInTheDocument();

        // The expense ratio's class (VOO) supplies the returns, not the first class listed.
        expect(screen.getByText("24.99%")).toBeInTheDocument();

        expect(screen.getByText("13.08%")).toBeInTheDocument();

        // A unit trust without a series name (fund key `cik:…`) reads as the filer, never as the raw key; its scope in
        // words as on the fund overview (UI walk F086); no fees = a dash.
        expect(screen.getByText("Acme SPAC Corp")).toHaveAttribute("title", "cik:884394");

        expect(screen.queryByText("cik:884394")).toBeNull();

        expect(screen.getByText("$712.35B · this fund")).toBeInTheDocument();

        expect(screen.getByText("N-1A")).toBeInTheDocument();
    });

    it("opens a unit trust's verified listing even without share classes, and never borrows it for another series", () => {
        const data: V2FilerResponse = {
            ...TICKERLESS_FILER,
            cik: "0000884394",
            fund: {
                investment_company_type: "S-6",
                series: [
                    { ...FUND_SERIES, fund_key: "cik:884394" },
                    { ...FUND_SERIES, fund_key: "S000002277", series_name: "Unlisted series" },
                ],
                series_count: 2,
            },
            listing: { exchange: "ARCX", ticker: "SPY" },
            name: "SPDR S&P 500 ETF TRUST",
        };

        render(<SecFundView data={data} />);

        expect(screen.getByRole("link", { name: "SPDR S&P 500 ETF TRUST" })).toHaveAttribute("href", "/SPY");

        expect(screen.queryByRole("link", { name: "Unlisted series" })).toBeNull();
    });

    it("links only the verified class ticker within a series that also names mutual fund classes", () => {
        const data: V2FilerResponse = {
            ...TICKERLESS_FILER,
            fund: {
                investment_company_type: "N-1A",
                series: [{
                    ...FUND_SERIES,
                    series_name: "Vanguard 500 Index Fund",
                    share_classes: [
                        { class_id: "C1", class_name: "Admiral", expense_ratio_as_of: null, expense_ratio_gross: null, expense_ratio_net: null, ticker: "VFIAX" },
                        { class_id: "C2", class_name: "ETF", expense_ratio_as_of: null, expense_ratio_gross: null, expense_ratio_net: null, ticker: "VOO" },
                    ],
                }],
                series_count: 1,
            },
            listing: { exchange: "ARCX", ticker: "VOO" },
        };

        render(<SecFundView data={data} />);

        expect(screen.getByRole("link", { name: "Vanguard 500 Index Fund" })).toHaveAttribute("href", "/VOO");

        expect(screen.getByRole("link", { name: "VOO" })).toHaveAttribute("href", "/VOO");

        expect(screen.queryByRole("link", { name: "VFIAX" })).toBeNull();
    });

    it("renders nothing for a filer without fund series (fund: null) or without the expansion", () => {
        const { container, rerender } = render(<SecFundView data={{ ...TICKERLESS_FILER, fund: null }} />);

        expect(container).toBeEmptyDOMElement();

        rerender(<SecFundView data={TICKERLESS_FILER} />);

        expect(container).toBeEmptyDOMElement();
    });
});

describe("SecFilingsView", () => {
    it("a pre-IPO filer's filings (Data API 12.3: 200 with symbol null) render like any other", () => {
        render(
            <SecFilingsView
                error={null}
                form={null}
                hasNextPage={false}
                isFetchingNextPage={false}
                isLoading={false}
                onFormChange={() => undefined}
                onMore={() => undefined}
                onOpen={() => undefined}
                pages={[{ data: [V2_FILING_PRE_IPO, { ...V2_FILING_PRE_IPO, accession: "0002166611-26-000004", form: "S-1/A" }], has_more: false, meta: { coverage: { state: "complete" }, form_facet: [{ count: 2, form: "S-1", newest_filing_date: "2026-11-26" }] }, next_cursor: null }]}
            />,
        );

        expect(screen.getAllByRole("row")).toHaveLength(3);

        expect(screen.getByText("S-1/A")).toBeInTheDocument();

        expect(screen.queryByText("null")).toBeNull();
    });

    it("lists the cursor page, filters by the form facet and opens a filing's documents", () => {
        const onOpen = vi.fn();

        render(
            <SecFilingsView
                error={null}
                form={null}
                hasNextPage
                isFetchingNextPage={false}
                isLoading={false}
                onFormChange={() => undefined}
                onMore={() => undefined}
                onOpen={onOpen}
                pages={[V2_FILINGS]}
            />,
        );

        expect(screen.getByText("0000320193-26-000026")).toBeInTheDocument();

        // Filed / period as days, never the raw ISO string (UI walk F004).
        expect(screen.getByText("Nov 3, 2026")).toBeInTheDocument();

        expect(screen.getByText("Sep 26, 2026")).toBeInTheDocument();

        expect(screen.queryByText("2026-11-03")).toBeNull();

        expect(screen.getByRole("button", { name: "More filings" })).toBeInTheDocument();

        // Roles in words, never snake_case codes (UI walk F080).
        expect(filingRoleLabel("subject_company")).toBe("subject company");

        expect(filingRoleLabel("filed_by")).toBe("filed by");

        expect(filingRoleLabel("new_role")).toBe("new role");

        fireEvent.click(screen.getAllByRole("button", { name: /Documents/ })[1]);

        expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ accession: "0000320193-26-000026", kind: "filing" }));
    });

    it("an excluded filer (403) is its state, not 'No filings'", () => {
        const error = new ApiRequestError(403, { error: "excluded", message: "x", requestId: "req_1" });

        render(
            <SecFilingsView
                error={error}
                form={null}
                hasNextPage={false}
                isFetchingNextPage={false}
                isLoading={false}
                onFormChange={() => undefined}
                onMore={() => undefined}
                onOpen={() => undefined}
                pages={[]}
            />,
        );

        expect(screen.getByText("Outside the SEC store's coverage")).toBeInTheDocument();

        expect(screen.queryByText("No filings.")).toBeNull();
    });
});

describe("SecPortfolioView (`/v1/filers/{cik}/holdings`)", () => {
    const view = (props: Partial<Parameters<typeof SecPortfolioView>[0]>) => (
        <SecPortfolioView error={null} hasNextPage={false} isFetchingNextPage={false} isLoading={false} onMore={() => undefined} pages={[]} {...props} />
    );

    it("a quarter range: each row's quarter end and its own filing, a notice per quarter that is not complete, no single-filing line", () => {
        render(view({ pages: [V2_FILER_HOLDINGS_RANGE], range: true }));

        expect(screen.getByRole("columnheader", { name: "Quarter end" })).toBeInTheDocument();

        expect(screen.getByText("Sep 30, 2026")).toBeInTheDocument();

        expect(screen.getByText("Jun 30, 2026")).toBeInTheDocument();

        expect(screen.getAllByRole("link", { name: "EDGAR" })).toHaveLength(2);

        expect(screen.queryByTestId("portfolio-filing")).toBeNull();

        const notices = screen.getByTestId("quarter-range-notices");

        // A complete-empty quarter is complete: the manager reported no position. Only the unavailable one is named.
        expect(within(notices).queryByText(/Mar 31, 2026/)).toBeNull();

        expect(within(notices).getByText("Quarter ending Dec 31, 2025: unavailable")).toBeInTheDocument();
    });

    it("lists the positions with the page's provenance, the quarter's 13F filing once, discretion and voting; 'Load more' while a cursor remains", () => {
        const onMore = vi.fn();

        render(view({ exportScope: "cik-102909", hasNextPage: true, onMore, pages: [V2_FILER_HOLDINGS] }));

        // The held security opens its instrument page.
        expect(screen.getByRole("link", { name: "AAPL" })).toHaveAttribute("href", "/AAPL");

        expect(screen.getByText("037833100")).toBeInTheDocument();

        expect(screen.getByText("$412,000,000,000")).toBeInTheDocument();

        expect(screen.getByTestId("v2-meta-line")).not.toHaveTextContent("through Sep 30, 2026");

        expect(screen.getByTestId("portfolio-filing")).toHaveTextContent("13F filed Nov 13, 2026");

        expect(screen.getByRole("link", { name: "EDGAR" })).toHaveAttribute("href", V2_FILER_HOLDINGS.data[0].filing_url);

        expect(screen.getByText("Sole 1,390,000,000 · Shared 0 · None 0")).toBeInTheDocument();

        expect(screen.getByRole("button", { name: /export/i })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: /load more/i }));

        expect(onMore).toHaveBeenCalledOnce();
    });

    it.each([
        [http.nullPeriodWait.portfolioPending, "The portfolio is not yet available for this quarter."],
        [http.holdings.quarterUnavailable, "13F coverage is incomplete for this quarter. Some reported positions may be missing."],
        [http.holdings.failed, "13F coverage is incomplete for this quarter. Some reported positions may be missing."],
    ])("an incomplete quarter remains distinguishable from a complete empty portfolio", (capture, notice) => {
        render(view({ pages: [capture.body as V2FilerHoldingsResponse] }));

        expect(screen.getAllByText(notice)).toHaveLength(1);

        expect(screen.queryByText(/reported no positions|awaiting.bulk|30 s/i)).toBeNull();
    });

    it("reports a genuine empty portfolio from a complete response", () => {
        render(view({ pages: [http.holdings.completeEmpty.body as V2FilerHoldingsResponse] }));

        expect(screen.getByText("The manager reported no positions for this quarter.")).toBeInTheDocument();

        expect(screen.queryByText(/not yet available|incomplete/)).toBeNull();
    });

    it("retains cached positions, export and the filing date after a next-page API error", () => {
        render(view({ exportScope: "cik-102909", hasNextPage: true, isFetchingNextPage: true, pages: [V2_FILER_HOLDINGS] }));

        expect(screen.getByRole("link", { name: "AAPL" })).toBeVisible();

        expect(screen.getByRole("button", { name: /loading/i })).toBeDisabled();

        cleanup();

        render(view({
            error: reviveHttpProblem(http.holdings.upstreamOutage),
            exportScope: "cik-102909",
            hasNextPage: true,
            pages: [V2_FILER_HOLDINGS],
        }));

        expect(screen.getByText("Not available right now")).toBeVisible();

        expect(screen.getByRole("link", { name: "AAPL" })).toBeVisible();

        expect(screen.getByRole("button", { name: /export/i })).toBeEnabled();

        expect(screen.getByRole("button", { name: /load more/i })).toBeEnabled();

        expect(screen.getByTestId("portfolio-filing")).toHaveTextContent("13F filed Nov 13, 2026");
    });
});

function reviveHttpProblem({ body, status }: { body: unknown; status: number }) {
    try {
        throwApiError(body, new Response(null, { status }));
    }
    catch (error) {
        if (!(error instanceof ApiRequestError)) throw error;

        // TanStack Start returns a plain Error carrying the server error's own fields.
        return fromSerialized(Object.assign(new Error(error.message), JSON.parse(JSON.stringify(error))));
    }
}

describe("manager quarter responses", () => {
    const state = { error: null, hasNextPage: false, isFetchingNextPage: false, isLoading: false, onLoadMore: () => undefined, pages: [] };

    const portfolio = { error: null, hasNextPage: false, isFetchingNextPage: false, isLoading: false, onMore: () => undefined, pages: [] };

    it.each([
        http.nullPeriodWait.changesCurrentPending,
        http.nullPeriodWait.changesPriorPending,
        http.holdingChanges.quarterUnavailable,
        http.holdingChanges.failed,
    ])("describes empty partial manager comparisons without claiming which input is missing", (capture) => {
        render(<HolderChangesList state={{ ...state, pages: [capture.body as V2FilerHoldingChangesResponse] }} subject="security" />);

        expect(screen.getAllByText("13F comparisons may be incomplete.")).toHaveLength(1);

        expect(screen.queryByText(/No position changes|awaiting.bulk|30 s/i)).toBeNull();
    });

    it("renders a genuine empty manager comparison only for a complete response", () => {
        render(<HolderChangesList state={{ ...state, pages: [http.holdingChanges.completeEmpty.body as V2FilerHoldingChangesResponse] }} subject="security" />);

        expect(screen.getByText("No position changes for these filters.")).toBeVisible();

        expect(screen.queryByText("13F comparisons may be incomplete.")).toBeNull();
    });

    it.each([
        ["portfolio", http.holdings, (error: unknown) => <SecPortfolioView {...portfolio} error={error} />],
        ["changes", http.holdingChanges, (error: unknown) => <HolderChangesList state={{ ...state, error }} subject="security" />],
    ] as const)("replays %s refusals across the API error round trip", (_surface, captures, view) => {
        const cases = [
            [captures.legacyUnknown, "13F data unavailable"],
            [captures.legacyUnspecified, "13F data unavailable"],
            [captures.unknownIdentity, "13F data unavailable"],
            [captures.upstreamOutage, "Not available right now"],
            [captures.excluded, "Outside the SEC store's coverage"],
        ] as const;

        for (const [capture, title] of cases) {
            const error = reviveHttpProblem(capture);

            expect(error).toMatchObject({ body: { message: capture.body.detail, requestId: capture.body.request_id }, code: capture.body.code, status: capture.status });

            const { unmount } = render(view(error));

            expect(screen.getByText(title)).toBeVisible();

            expect(screen.getByText(capture.body.detail)).toBeVisible();

            expect(screen.queryByText("Not known to the SEC store")).toBeNull();

            unmount();
        }
    });

    it("preserves the Changes tier and keeps security-scoped 404s on their own rendering path", () => {
        const error = new ApiRequestError(403, { error: "plan_required", message: "Upgrade required" });

        const { unmount } = render(<HolderChangesList state={{ ...state, error }} subject="security" />);

        expect(screen.getByText(tierLabel("listFilerHoldingChanges") ?? "Plan")).toBeVisible();

        expect(screen.getByText("Your plan does not include the SEC document store")).toBeVisible();

        unmount();

        render(<HolderChangesList state={{ ...state, error: reviveHttpProblem(http.holdingChanges.unknownIdentity) }} />);

        expect(screen.getByText("Not known to the SEC store")).toBeVisible();

        expect(screen.queryByText("13F data unavailable")).toBeNull();
    });
});

describe("Private offerings (`/v1/filers/{cik}?expand=private_offerings` + `/v1/offerings?company=`)", () => {
    const summary = {
        count: 2,
        first_filed: "2024-06-03",
        latest_exemptions: ["06c", "3C.7"],
        latest_filed: "2026-03-12",
        latest_offering_id: "021-528681",
        total_sold: 87_500_000,
    };

    const state = { error: null, hasNextPage: true, isFetchingNextPage: false, isLoading: false, onMore: () => undefined };

    it("the summary facts, one row per offering (file number or accession, amendments, labelled exemptions, USD) and More", () => {
        render(<SecPrivateOfferingsView {...state} pages={[V2_OFFERINGS]} summary={summary} />);

        expect(screen.getByText("latest exemptions:").nextSibling).toHaveTextContent("Rule 506(c), ICA 3(c)(7)");

        expect(screen.getByText("total sold:").nextSibling).toHaveTextContent("$87.5M");

        // Days formatted, never the raw ISO string (UI walk F085).
        expect(screen.getByText("first filed:").nextSibling).toHaveTextContent("Jun 3, 2024");

        expect(screen.getByText("latest filed:").nextSibling).toHaveTextContent("Mar 12, 2026");

        // The offering opens its detail page.
        expect(screen.getByRole("link", { name: "021-528681" })).toHaveAttribute("href", "/offerings/021-528681");

        const amended = screen.getByText("021-528681").closest("tr")!;

        expect(amended).toHaveTextContent("1 amendment");

        expect(amended).toHaveTextContent("$150M");

        expect(amended).toHaveTextContent("42");

        const indefinite = screen.getByText("0001991882-24-000002").closest("tr")!;

        expect(indefinite).toHaveTextContent("Indefinite");

        expect(indefinite).toHaveTextContent("Rule 506(b)");

        expect(screen.getByRole("button", { name: /load more/i })).toBeInTheDocument();
    });

    it("null summary (no Form D, or Form D not served) renders nothing; a zero count shows the summary only", () => {
        const { container } = render(<SecPrivateOfferingsView {...state} pages={[]} summary={null} />);

        expect(container).toBeEmptyDOMElement();

        render(<SecPrivateOfferingsView {...state} hasNextPage={false} pages={[]} summary={{ ...summary, count: 0, total_sold: null }} />);

        expect(screen.getByText("offerings:").nextSibling).toHaveTextContent("0");

        expect(screen.queryByRole("table")).toBeNull();
    });

    it("labels: known codes, ICA 3(c)(n), unknown codes as filed; offering size", () => {
        expect(exemptionLabel("04")).toBe("Rule 504");

        expect(exemptionLabel("3C.1")).toBe("ICA 3(c)(1)");

        expect(exemptionLabel("06")).toBe("06");

        expect(offeringAmountText({ indefinite_amount: false, total_offering_amount: null })).toBe("—");
    });
});
