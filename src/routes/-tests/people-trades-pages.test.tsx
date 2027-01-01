// @vitest-environment jsdom
import type * as React from "react";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InsiderProfileLink } from "@/components/people/insider-profile-banner";
import { PersonResolutionState } from "@/components/people/person-views";
import { InsiderTradeHistory, PoliticianTradeHistory } from "@/components/people/trade-history-views";
import { TraderLink } from "@/components/people/trader-link";
import { ChangesList } from "@/components/portfolio/changes-list";
import { PerformanceChart } from "@/components/portfolio/performance-chart";
import { PortfolioPanel } from "@/components/portfolio/portfolio-panel";
import { InsiderSaleNoticesList } from "@/components/sec/ownership-forms-views";
import { ApiRequestError } from "@/lib/api/errors";
import { V2_INSIDER_SALE_NOTICES, V2_INSIDER_TRADES } from "@/lib/sec/v2-fixtures";
import {
    INSIDER_CHANGES,
    INSIDER_DETAIL,
    INSIDER_DETAIL_BY_NAME,
    INSIDER_PERFORMANCE,
    INSIDER_PORTFOLIO,
    INSIDER_TRADE,
    INSIDER_TRADES,
    POLITICIAN_DETAIL,
    POLITICIAN_DETAIL_BY_NAME,
    POLITICIAN_PERFORMANCE,
    POLITICIAN_PORTFOLIO,
    POLITICIAN_SALE,
    POLITICIAN_TRADE,
    POLITICIAN_TRADES,
} from "@/lib/trades/trades-fixtures";
import { Route as TradesFeedRoute, TradesFeedTable } from "@/routes/insider-politician-trades";
import { Route as InsiderRoute } from "@/routes/insiders/$owner";
import { InsidersList, insidersRequest } from "@/routes/insiders/index";
import { Route as PoliticianRoute } from "@/routes/politicians/$politician";
import { PoliticiansList, politiciansRequest } from "@/routes/politicians/index";

const h = vi.hoisted(() => ({
    feed: vi.fn(),
    insider: vi.fn(),
    liveDefault: { value: true },
    navigate: vi.fn(),
    params: {} as Record<string, string>,
    politician: vi.fn(),
    search: {} as Record<string, unknown>,
}));

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: Record<string, unknown>) => ({ options, useNavigate: () => h.navigate, useParams: () => h.params, useSearch: () => h.search }),
    Link: ({ children, params = {}, search = {}, to }: { children: React.ReactNode; params?: Record<string, string>; search?: Record<string, string | undefined>; to: string }) => {
        const query = new URLSearchParams(Object.entries(search).filter((entry): entry is [string, string] => entry[1] !== undefined)).toString();

        return <a href={`${Object.entries(params).reduce((path, [key, value]) => path.replace(`$${key}`, value), to)}${query ? `?${query}` : ""}`}>{children}</a>;
    },
}));

vi.mock("@/lib/trades/use-trades-feed", () => ({ useTradesFeed: h.feed }));

vi.mock("@/lib/live/live-default", () => ({
    liveOn: (live: boolean | undefined, byDefault: boolean) => live ?? byDefault,
    liveParam: (on: boolean, byDefault: boolean) => (on === byDefault ? undefined : on),
    useLiveDefault: () => h.liveDefault.value,
}));

// Keep the server functions (TanStack Start) unloaded: the pages read these hooks only.
vi.mock("@/lib/api/queries", () => ({
    useInsiderPositions: () => ({ data: null, detail: null, errorState: null, isLoading: false, meta: null, observations: { data: null }, restart: vi.fn(), walkKey: null }),
    useInstrumentSearch: () => ({ data: undefined, isFetching: false }),
    useKeyState: () => ({ me: null }),
    useV2InsiderSaleNoticesInfinite: () => ({ data: null, error: null, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false, isLoading: false }),
    useV2InsiderTradesInfinite: () => ({ data: null, error: null, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false, isLoading: false }),
}));

vi.mock("@/lib/api/people-trades-queries", () => {
    const idle = { data: null, error: null, isLoading: false };

    return {
        useInsider: h.insider,
        useInsiderPerformance: () => idle,
        useInsiderPortfolio: () => idle,
        useInsiderPortfolioChangesInfinite: () => ({ ...idle, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false }),
        usePolitician: h.politician,
        usePoliticianPerformance: () => idle,
        usePoliticianPortfolio: () => idle,
        usePoliticianTradesInfinite: () => ({ ...idle, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false }),
    };
});

beforeEach(() => {
    h.navigate.mockReset();

    h.liveDefault.value = true;

    h.params = {};

    h.search = {};

    h.feed.mockReset().mockReturnValue({
        error: null,
        hasNextPage: true,
        hiddenCount: 0,
        isFetchingNextPage: false,
        isLoading: false,
        liveIds: new Set<string>(),
        liveMode: "live",
        onLoadMore: vi.fn(),
        rows: [
            { kind: "politician", row: POLITICIAN_TRADE },
            { kind: "insider", row: INSIDER_TRADE },
            { kind: "politician", row: POLITICIAN_SALE },
        ],
    });
});

afterEach(cleanup);

const idleQuery = { data: null, error: null, isLoading: false };

describe("Trades feed (`/insider-politician-trades`)", () => {
    it("shows the merged rows in the order the feed gives, each person linking their own page, never /sec/$cik", () => {
        const Feed = TradesFeedRoute.options.component!;

        render(<Feed />);

        const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);

        expect(rows.map(row => within(row).getByText(/Insider|Politician/).textContent)).toEqual(["Politician", "Insider", "Politician"]);

        expect(within(rows[0]).getByRole("link", { name: "Nancy Pelosi" })).toHaveAttribute("href", "/politicians/P000197");

        expect(within(rows[1]).getByRole("link", { name: "Cook Timothy D" })).toHaveAttribute("href", "/insiders/1214156");

        expect(screen.queryAllByRole("link").filter(link => link.getAttribute("href")?.startsWith("/sec/") && link.textContent === "Cook Timothy D")).toEqual([]);

        expect(within(rows[2]).getByRole("link", { name: "Apple Inc." })).toHaveAttribute("href", "/AAPL");
    });

    it("on the PRO plan (stream reachable) the Live switch is on by default and the feed read the live channels", () => {
        const Feed = TradesFeedRoute.options.component!;

        render(<Feed />);

        expect(screen.getByRole("button", { name: "Live" })).toHaveAttribute("aria-pressed", "true");

        expect(h.feed).toHaveBeenLastCalledWith(expect.objectContaining({ live: true }));

        fireEvent.click(screen.getByRole("button", { name: "Live" }));

        expect(h.navigate).toHaveBeenCalled();
    });

    it("below PRO the page is the REST feed: no Live switch, no socket (live false), Load more stays", () => {
        h.liveDefault.value = false;

        const Feed = TradesFeedRoute.options.component!;

        render(<Feed />);

        expect(screen.queryByRole("button", { name: "Live" })).toBeNull();

        expect(h.feed).toHaveBeenLastCalledWith(expect.objectContaining({ live: false }));

        expect(screen.getByRole("button", { name: /load more/i })).toBeInTheDocument();

        // `?live=true` does not open a socket a plan cannot use.
        h.search = { live: true };

        render(<Feed />);

        expect(h.feed).toHaveBeenLastCalledWith(expect.objectContaining({ live: false }));
    });

    it("a live row is marked and the older rows' note says how many load with the next page", () => {
        render(<TradesFeedTable hasNextPage hiddenCount={4} isFetchingNextPage={false} isLoading={false} liveIds={new Set(["politician:pt-1"])} onLoadMore={vi.fn()} rows={[{ kind: "politician", row: POLITICIAN_TRADE }, { kind: "insider", row: INSIDER_TRADE }]} />);

        const live = screen.getByRole("link", { name: "Nancy Pelosi" }).closest("tr")!;

        expect(live).toHaveClass("row-arrive");

        expect(screen.getByRole("link", { name: "Cook Timothy D" }).closest("tr")).not.toHaveClass("row-arrive");

        expect(screen.getByText("4 older rows load with the next page")).toBeInTheDocument();
    });
});

describe("/politicians/$politician", () => {
    it("a name in the URL is replaced by the member's id once the API names the match (meta.resolved)", () => {
        h.params = { politician: "nancy-pelosi" };

        h.politician.mockReturnValue({ ...idleQuery, data: POLITICIAN_DETAIL_BY_NAME });

        const Page = PoliticianRoute.options.component!;

        render(<Page />);

        expect(h.navigate).toHaveBeenCalledWith(expect.objectContaining({ params: { politician: "P000197" }, replace: true }));

        expect(screen.getByRole("heading", { name: "Nancy Pelosi" })).toBeInTheDocument();
    });

    it("an id in the URL stays: no navigation; the header states party, chamber, state, the return stats and the estimate", () => {
        h.params = { politician: "P000197" };

        h.politician.mockReturnValue({ ...idleQuery, data: POLITICIAN_DETAIL });

        const Page = PoliticianRoute.options.component!;

        render(<Page />);

        expect(h.navigate).not.toHaveBeenCalled();

        expect(screen.getByText("Democrat")).toBeInTheDocument();

        expect(screen.getByText("CA-11")).toBeInTheDocument();

        expect(screen.getByText("65% hit rate · +4.1% vs SPY")).toBeInTheDocument();

        expect(screen.getByText(/estimated from disclosed ranges/)).toBeInTheDocument();

        expect(screen.getByText(/Based on public financial disclosures/)).toBeInTheDocument();

        // Performance, Allocation and Trade history; no Changes tab for members (owner 2026-12-11).
        expect(screen.getAllByRole("tab").map(tab => tab.textContent)).toEqual(["Performance", "Allocation", "Trade history"]);
    });

    it("an ambiguous name (409) shows the candidates, each linking its page, and never navigates", () => {
        h.params = { politician: "pelosi" };

        const error = new ApiRequestError(409, { candidates: [{ detail: "House · CA", id: "P000197", name: "Nancy Pelosi" }, { detail: "House · CA", id: "P000999", name: "Paul Pelosi" }], error: "ambiguous_name", message: "\"pelosi\" matches 2 politicians" });

        h.politician.mockReturnValue({ ...idleQuery, error });

        const Page = PoliticianRoute.options.component!;

        render(<Page />);

        const picker = screen.getByTestId("person-candidates");

        expect(within(picker).getByRole("link", { name: /Nancy Pelosi/ })).toHaveAttribute("href", "/politicians/P000197");

        expect(within(picker).getByRole("link", { name: /Paul Pelosi/ })).toHaveAttribute("href", "/politicians/P000999");

        expect(h.navigate).not.toHaveBeenCalled();
    });
});

describe("/insiders/$owner", () => {
    it("a name in the URL is replaced by the reporting-owner CIK once resolved", () => {
        h.params = { owner: "steven-jobs" };

        h.insider.mockReturnValue({ ...idleQuery, data: INSIDER_DETAIL_BY_NAME });

        const Page = InsiderRoute.options.component!;

        render(<Page />);

        expect(h.navigate).toHaveBeenCalledWith(expect.objectContaining({ params: { owner: "1007844" }, replace: true }));
    });

    it("six tabs (Allocation first), relationships per company, the return stats and a small SEC filer page link", () => {
        h.params = { owner: "1007844" };

        h.insider.mockReturnValue({ ...idleQuery, data: INSIDER_DETAIL });

        const Page = InsiderRoute.options.component!;

        render(<Page />);

        expect(screen.getAllByRole("tab").map(tab => tab.textContent)).toEqual(["Allocation", "Trade history", "Changes", "Performance", "Positions", "Sale notices"]);

        expect(screen.getByRole("link", { name: "Apple Inc." })).toHaveAttribute("href", "/AAPL");

        expect(screen.getByText("Chief Executive Officer · Director")).toBeInTheDocument();

        expect(screen.getByRole("link", { name: "SEC filer page" })).toHaveAttribute("href", "/sec/1007844");

        expect(screen.getByText("60% hit rate · +3.0% vs SPY")).toBeInTheDocument();
    });

    it("an ambiguous name (409) lists the candidates with links to /insiders/<cik>", () => {
        render(<PersonResolutionState error={new ApiRequestError(409, { candidates: [{ detail: "Apple Inc.", id: "1007844", name: "Jobs Steven P" }, { detail: "Pixar", id: "1007845", name: "Jobs Steven" }], error: "ambiguous_name", message: "ambiguous" })} kind="insider" />);

        expect(screen.getAllByRole("link").map(link => link.getAttribute("href"))).toEqual(["/insiders/1007844", "/insiders/1007845"]);
    });
});

describe("person link targets", () => {
    it("TraderLink: an insider by CIK (unpadded) and a politician by id; no id = plain text", () => {
        render(
            <>
                <TraderLink id="0001214156" kind="insider">Cook</TraderLink>
                <TraderLink id="P000197" kind="politician">Pelosi</TraderLink>
                <TraderLink id={null} kind="insider">Nobody</TraderLink>
            </>,
        );

        expect(screen.getByRole("link", { name: "Cook" })).toHaveAttribute("href", "/insiders/1214156");

        expect(screen.getByRole("link", { name: "Pelosi" })).toHaveAttribute("href", "/politicians/P000197");

        expect(screen.queryByRole("link", { name: "Nobody" })).toBeNull();
    });

    it("the ticker's Insider trades tab opens the insider page, the Form 144 seller too; the 13D / 13G holder keeps the filer page", async () => {
        const { InsiderTradesView } = await import("@/routes/$ticker/insider-trades/index");

        const withOwner = { ...V2_INSIDER_TRADES, data: V2_INSIDER_TRADES.data.map(row => ({ ...row, owner_cik: "0001214156" })) };

        render(<InsiderTradesView error={null} hasNextPage={false} isFetchingNextPage={false} isLoading={false} onLoadMore={() => undefined} pages={[withOwner]} symbol="AAPL" />);

        expect(screen.getAllByRole("link", { name: "Cook Timothy D" })[0]).toHaveAttribute("href", "/insiders/1214156");

        cleanup();

        render(<InsiderSaleNoticesList error={null} exportScope="AAPL" hasNextPage={false} isFetchingNextPage={false} isLoading={false} onLoadMore={() => undefined} pages={[V2_INSIDER_SALE_NOTICES]} />);

        expect(screen.getAllByRole("link", { name: "COOK TIMOTHY D" })[0]).toHaveAttribute("href", "/insiders/1214156");
    });

    it("the filer page's banner links the insider profile", () => {
        render(<InsiderProfileLink insider={INSIDER_DETAIL} />);

        expect(screen.getByRole("link", { name: /Insider profile/ })).toHaveAttribute("href", "/insiders/1007844");

        expect(screen.getByText("Insider profile")).toBeInTheDocument();
    });
});

describe("trade history", () => {
    const state = { error: null, hasNextPage: false, isFetchingNextPage: false, isLoading: false, onLoadMore: () => undefined };

    it("a member's trades are grouped by filing day with the three return columns; a sale's falling price is the good (green) outcome", () => {
        render(<PoliticianTradeHistory scope="P000197" state={{ ...state, pages: [POLITICIAN_TRADES] }} />);

        expect(screen.getByText("Filed Dec 3, 2026")).toBeInTheDocument();

        expect(screen.getByText("Filed Nov 18, 2026")).toBeInTheDocument();

        const purchase = screen.getByText("Purchase").closest("tr")!;

        // 3 months (the default): +9% from the trade date, +6% from the filing date, +1% over SPY.
        expect(within(purchase).getByText("+9.0%")).toHaveClass("text-emerald-600");

        expect(within(purchase).getByText("+6.0%")).toBeInTheDocument();

        expect(within(purchase).getByText("+1.0%")).toBeInTheDocument();

        const sale = screen.getByText("Sale").closest("tr")!;

        expect(within(sale).getByText("−6.0%")).toHaveClass("text-emerald-600");

        expect(within(sale).getByText("−6.0%").getAttribute("title")).toMatch(/falling price is the good outcome/);

        expect(within(purchase).getByRole("link", { name: "PTR" })).toHaveAttribute("href", POLITICIAN_TRADE.filing.report_url);

        expect(screen.getByRole("columnheader", { name: "From trade date" })).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "vs SPY" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "1M" }));

        expect(within(purchase).getByText("+2.0%")).toBeInTheDocument();
    });

    it("an insider's trades show returns for P / S only; other codes show — and a company is named by its CIK", () => {
        render(<InsiderTradeHistory scope="1007844" state={{ ...state, pages: [INSIDER_TRADES] }} />);

        const sale = screen.getByText("Sale").closest("tr")!;

        expect(within(sale).getByText("−5.0%")).toHaveClass("text-emerald-600");

        const grant = screen.getByText("Grant").closest("tr")!;

        expect(within(grant).getAllByText("—").length).toBeGreaterThanOrEqual(3);

        expect(within(sale).getByRole("link", { name: "CIK 320193" })).toHaveAttribute("href", "/sec/320193");
    });
});

describe("portfolio views", () => {
    it("Allocation: the date picker sends as_of, an estimated portfolio says 'Estimated from disclosed ranges' and shows ranges", () => {
        const onAsOf = vi.fn();

        render(<PortfolioPanel asOf={undefined} error={null} isLoading={false} kind="politician" onAsOf={onAsOf} portfolio={POLITICIAN_PORTFOLIO} />);

        expect(screen.getByTestId("estimated-note")).toHaveTextContent("Estimated from disclosed ranges.");

        expect(screen.getByText(/^\$25(?:\.\d+)?M – \$50(?:\.\d+)?M$/)).toBeInTheDocument();

        expect(screen.getByTestId("allocation-donut")).toBeInTheDocument();

        const picker = screen.getByLabelText("Valued at");

        fireEvent.change(picker, { target: { value: "2026-01-02" } });

        fireEvent.blur(picker);

        expect(onAsOf).toHaveBeenCalledWith("2026-01-02");
    });

    it("an insider's portfolio is exact: no estimate note", () => {
        render(<PortfolioPanel asOf="2026-06-01" error={null} isLoading={false} kind="insider" onAsOf={vi.fn()} portfolio={INSIDER_PORTFOLIO} />);

        expect(screen.queryByTestId("estimated-note")).toBeNull();

        expect(screen.getByRole("link", { name: "Apple Inc." })).toHaveAttribute("href", "/AAPL");
    });

    it("Changes: grouped by date with before / after shares and weights, the filter and Load more", () => {
        const onFilter = vi.fn();

        render(<ChangesList changes={INSIDER_CHANGES.data} filter="all" hasNextPage isFetchingNextPage={false} isLoading={false} onFilter={onFilter} onLoadMore={vi.fn()} />);

        expect(screen.getByRole("region", { name: "Changes on Dec 1, 2026" })).toBeInTheDocument();

        const row = screen.getByTestId("portfolio-change");

        expect(within(row).getByText("Decreased")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Increased" }));

        expect(onFilter).toHaveBeenCalledWith("increased");

        expect(screen.getByRole("button", { name: /load more/i })).toBeInTheDocument();
    });

    it("Performance: period returns, the estimate note for a member and 'follows <ticker>' for an insider with one position", () => {
        render(<PerformanceChart estimated method={POLITICIAN_PERFORMANCE.method} performance={POLITICIAN_PERFORMANCE} />);

        expect(screen.getByText(/Estimated from disclosed ranges/)).toBeInTheDocument();

        expect(screen.getAllByText("+31.2%", { selector: "dd" })).toHaveLength(2);

        cleanup();

        render(<PerformanceChart estimated={false} method={INSIDER_PERFORMANCE.method} note="Follows AAPL" performance={INSIDER_PERFORMANCE} />);

        expect(screen.getByText("Follows AAPL")).toBeInTheDocument();
    });
});

describe("directories (`/politicians`, `/insiders`)", () => {
    const list = { error: null, hasNextPage: true, isFetchingNextPage: false, isLoading: false, onLoadMore: () => undefined };

    it("\"Best timing\" asks sort=-excess_m3_filed with min_trades=5; the default order sends none", () => {
        expect(politiciansRequest({ ranking: "best" })).toMatchObject({ minTrades: 5, sort: "-excess_m3_filed" });

        expect(insidersRequest({ ranking: "best", role: "officer" })).toMatchObject({ minTrades: 5, role: "officer", sort: "-excess_m3_filed" });

        expect(politiciansRequest({ q: "pelosi", state: "ca" })).toMatchObject({ minTrades: undefined, q: "pelosi", sort: undefined, state: "CA" });
    });

    it("members link their page; the ranking column appears with a ranking sort", () => {
        const page = {
            data: [{ chamber: "house" as const, district: 11, first_name: "Nancy", id: "P000197", in_office: true, last_name: "Pelosi", name: "Nancy Pelosi", party: "Democrat", ranking: { sort: "-excess_m3_filed", trades: 23, value: 0.041 }, state: "CA", terms: [] }],
            has_more: true,
            meta: {},
            next_cursor: "c",
        };

        render(<PoliticiansList {...list} pages={[page]} sort="-excess_m3_filed" />);

        const row = screen.getByRole("link", { name: "Nancy Pelosi" }).closest("tr")!;

        expect(screen.getByRole("link", { name: "Nancy Pelosi" })).toHaveAttribute("href", "/politicians/P000197");

        expect(within(row).getByText("+4.1%")).toBeInTheDocument();

        expect(within(row).getByText("23 trades")).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "Avg excess vs SPY · 3M from filing" })).toBeInTheDocument();

        expect(screen.getByRole("button", { name: /load more/i })).toBeInTheDocument();
    });

    it("insiders link their page by CIK and show the issuers (current / all)", () => {
        const page = {
            data: [{ active_issuer_count: 1, entity_kind: "person" as const, first_filed_at: "2003-02-01T00:00:00Z", issuer_count: 2, last_filed_at: "2026-12-03T22:01:05Z", name: "Jobs Steven P", name_variants: ["Jobs Steven P", "JOBS STEVEN P"], owner_cik: "0001007844", ranking: null }],
            has_more: false,
            meta: {},
            next_cursor: null,
        };

        render(<InsidersList {...list} hasNextPage={false} pages={[page]} />);

        expect(screen.getByRole("link", { name: "Jobs Steven P" })).toHaveAttribute("href", "/insiders/1007844");

        expect(screen.getByText("1 / 2")).toBeInTheDocument();

        expect(screen.queryByRole("columnheader", { name: /vs SPY/ })).toBeNull();
    });
});
