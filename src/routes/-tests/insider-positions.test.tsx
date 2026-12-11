// @vitest-environment jsdom
import type * as React from "react";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { InsiderPositionsResponse, V2Instrument } from "@/lib/api/types";

import { ApiRequestError } from "@/lib/api/errors";
import { formatDay } from "@/lib/format";
import { AAPL_INSTRUMENT } from "@/lib/instruments-fixtures";
import { V2_INSIDER_HOLDINGS, V2_INSIDER_TRADES } from "@/lib/sec/v2-fixtures";
import { insiderPositionsRequest, Route } from "@/routes/$ticker/insider-trades/index";

import { detail, first, issue, meta, observationPage, second, summary, targetGrant } from "./insider-positions.fixture";

const mocks = vi.hoisted(() => ({
    holdings: vi.fn(),
    instrument: vi.fn(),
    navigate: vi.fn(),
    next: vi.fn(),
    positions: vi.fn(),
    restart: vi.fn(),
    search: {} as Record<string, unknown>,
    trade: vi.fn(),
    trades: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: Record<string, unknown>) => ({
        options,
        useNavigate: () => mocks.navigate,
        useParams: () => ({ ticker: "AAPL" }),
        useSearch: () => mocks.search,
    }),
    Link: ({ children, params = {}, to }: { children: React.ReactNode; params?: Record<string, string>; to: string }) => (
        <a href={Object.entries(params).reduce((path, [key, value]) => path.replace(`$${key}`, value), to)}>{children}</a>
    ),
}));

vi.mock("@/lib/api/queries", () => ({
    useInsiderPositions: mocks.positions,
    useInsiderTrade: mocks.trade,
    useInstrument: mocks.instrument,
    useV2InsiderHoldingsInfinite: mocks.holdings,
    useV2InsiderTradesInfinite: mocks.trades,
}));

vi.mock("@/components/alerts/create-alert-button", () => ({ AlertEntryPoints: () => null, ENTRY_TYPES: { insiders: [] } }));

const Page = Route.options.component as React.ComponentType;

const validate = Route.options.validateSearch as { parse: (search: unknown) => Parameters<typeof insiderPositionsRequest>[1] };

const chart = () => screen.getByRole("figure", { name: /reported share distribution/i });

const positionMeta = (pages: Array<InsiderPositionsResponse>) => pages.at(0)?.meta ?? null;

const queryState = { error: null, hasNextPage: false, isFetchingNextPage: false, isLoading: false };

function positionsAnswer(pages: Array<InsiderPositionsResponse> = [first], patch = {}) {
    return {
        ...queryState,
        coverage: null,
        data: pages.length > 0 ? { pages } : null,
        detail: { ...queryState, data: null, errorState: null },
        errorState: null,
        fetchNextPage: mocks.next,
        hasNextPage: pages.at(-1)?.has_more ?? false,
        isGenuineEmpty: false,
        meta: positionMeta(pages),
        observations: { ...queryState, data: null, errorState: null },
        restart: mocks.restart,
        walkKey: pages.length > 0 ? "fixture-walk" : null,
        ...patch,
    };
}

beforeEach(() => {
    vi.clearAllMocks();

    mocks.search = {};

    mocks.instrument.mockReturnValue({ data: { ...AAPL_INSTRUMENT, datasets: [...AAPL_INSTRUMENT.datasets, "insider_holdings"] }, error: null });

    mocks.trades.mockReturnValue({ ...queryState, data: { pages: [V2_INSIDER_TRADES] } });

    mocks.holdings.mockReturnValue({ ...queryState, data: { pages: [V2_INSIDER_HOLDINGS] }, hasNextPage: true });

    mocks.trade.mockReturnValue({ data: null, error: null, isLoading: false });

    mocks.positions.mockReturnValue(positionsAnswer());

    mocks.navigate.mockImplementation(({ search }) => {
        mocks.search = search(mocks.search);
    });
});

afterEach(cleanup);

it("defaults to Trades, visits Positions and Holdings lazily and keeps unrelated search state on tab navigation", () => {
    mocks.search = { from: "2026-01-01", kind: "derivative", owner: "0000123456", side: "buy", sort: "oldest", unrelated: "preserved" };

    const { rerender } = render(<Page />);

    expect(screen.getAllByRole("tab").map(tab => tab.textContent)).toEqual(["Trades", "Positions", "Holdings"]);

    expect(screen.getByRole("tab", { name: "Trades" })).toHaveAttribute("aria-selected", "true");

    expect(mocks.positions).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }), null);

    expect(mocks.trades).toHaveBeenLastCalledWith(expect.objectContaining({ company: "AAPL", side: "buy", sort: "filed_at" }));

    expect(mocks.holdings).toHaveBeenLastCalledWith(expect.objectContaining({ company: "", owner: undefined }));

    fireEvent.click(screen.getByRole("tab", { name: "Positions" }));

    expect(mocks.navigate).toHaveBeenCalledWith(expect.objectContaining({ replace: false }));

    expect(mocks.search).toMatchObject({ side: "buy", sort: "oldest", tab: "positions", unrelated: "preserved" });

    rerender(<Page />);

    expect(mocks.positions).toHaveBeenLastCalledWith({
        company: "AAPL", enabled: true, includeUnresolved: false, isDerivative: true, limit: 50, owner: "123456",
        securityClass: undefined, state: undefined,
    }, null);

    expect(screen.queryByRole("button", { name: "Order" })).toBeNull();

    expect(screen.queryByRole("button", { name: "Side" })).toBeNull();

    expect(mocks.trades).toHaveBeenLastCalledWith(expect.objectContaining({ company: "", owner: undefined }));

    fireEvent.click(screen.getByRole("tab", { name: "Holdings" }));

    rerender(<Page />);

    expect(mocks.positions).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }), null);

    expect(mocks.holdings).toHaveBeenLastCalledWith(expect.objectContaining({ company: "AAPL", sort: "as_of" }));

    expect(screen.getByText(/historical reported holding lines/i)).toBeInTheDocument();

    expect(screen.getByRole("button", { name: /export/i })).toBeInTheDocument();

    expect(screen.queryByTestId("ownership-pie")).toBeNull();
});

it("accepts independent Positions deep links, validates class/state, and shows definitive per-tab unavailability", () => {
    const search = validate.parse({ positionClass: "class:a", positionState: "closed", sort: "oldest", tab: "positions", trade: "not-an-open-trade" });

    expect(insiderPositionsRequest("AAPL", search, true)).toMatchObject({ securityClass: "class:a", state: "closed" });

    expect(validate.parse({ positionClass: "invalid class", positionState: "future", tab: "ignored" })).toEqual({
        positionClass: undefined, positionState: undefined, tab: undefined,
    });

    mocks.search = search;

    const historyOnly: V2Instrument = { ...AAPL_INSTRUMENT, datasets: ["insider_trades"], is_active: false };

    mocks.instrument.mockReturnValue({ data: historyOnly, error: null });

    render(<Page />);

    expect(screen.getByRole("tab", { name: "Positions" })).toHaveAttribute("aria-selected", "true");

    expect(screen.getByText("Insider positions are not served for AAPL")).toBeInTheDocument();

    expect(mocks.positions).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }), null);

    expect(mocks.trade).toHaveBeenLastCalledWith("");
});

it("charts the loaded positions and updates the exact share breakdown as rows load", () => {
    mocks.search = { tab: "positions" };

    const { rerender } = render(<Page />);

    const distribution = within(chart()).getByRole("list", { name: /loaded positions/i });

    expect(chart().compareDocumentPosition(screen.getByRole("table")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(screen.queryByRole("button", { name: "Chart share class" })).not.toBeInTheDocument();

    expect(screen.queryByRole("button", { name: /(?:show|hide) ownership chart/i })).not.toBeInTheDocument();

    expect(within(distribution).getAllByText("Example Insider")).toHaveLength(1);

    expect(within(distribution).queryByText("Full-filter owner 6")).not.toBeInTheDocument();

    expect(within(distribution).getByText("43,901.000 chartable shares across the loaded positions")).toBeInTheDocument();

    expect(within(distribution).queryByText("Unresolved Insider")).not.toBeInTheDocument();

    expect(screen.getByRole("button", { name: /review .* unresolved matches/i })).toBeInTheDocument();

    expect(mocks.positions).toHaveBeenLastCalledWith(expect.anything(), null);

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(mocks.next).toHaveBeenCalledOnce();

    mocks.positions.mockReturnValue(positionsAnswer([first, second]));

    rerender(<Page />);

    expect(within(distribution).getByText("87,802.000 chartable shares across the loaded positions")).toBeInTheDocument();

    const breakdown = within(distribution).getByLabelText("Share breakdown for Example Insider").closest("details")!;

    expect(breakdown).toHaveTextContent("Other potential shares43,901.000");

    expect(breakdown).toHaveTextContent("Performance target shares43,901.000");

    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);

    expect(rows).toHaveLength(2);

    expect(rows[0]).toHaveTextContent(`Vests ${formatDay("2027-11-10")}`);

    expect(rows[1]).toHaveTextContent(`Vests ${formatDay("2028-11-10")}`);

    expect(rows[1]).toHaveTextContent("Target · Performance-based");

    expect(rows[1]).toHaveTextContent("Maximum 2× target");

    expect(rows[1]).not.toHaveTextContent("Minimum");

    expect(rows.map(row => row.textContent.includes("43,901.000 units"))).toEqual([true, true]);
});

it("picks a loaded share class for the chart independently of the API filter", async () => {
    mocks.search = { tab: "positions" };

    const classB = { ...summary, security_class: { ...summary.security_class, id: "class-b", title: "Class B shares" } };

    const classBPosition = {
        ...targetGrant,
        id: "class-b-position",
        owner: { ...targetGrant.owner, cik: "200", name: "Class B Insider" },
        position_id: "class-b-position",
        stock_equivalent: { ...targetGrant.stock_equivalent, security_class: classB.security_class },
    };

    mocks.positions.mockReturnValue(positionsAnswer([{ ...first, data: [...first.data, targetGrant, classBPosition], meta: { ...meta, summaries: [summary, classB] } }]));

    const { rerender } = render(<Page />);

    expect(screen.getAllByRole("figure")).toHaveLength(1);

    const basis = screen.getByRole("button", { name: "Chart share class" });

    expect(basis).toHaveAccessibleDescription(summary.security_class.title);

    fireEvent.click(basis);

    expect(await screen.findByRole("menuitemradio", { name: summary.security_class.title })).toHaveAttribute("aria-checked", "true");

    expect(within(screen.getByRole("menu")).getAllByRole("menuitemradio")).toHaveLength(2);

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Class B shares" }));

    expect(basis).toHaveAccessibleDescription("Class B shares");

    expect(mocks.navigate).not.toHaveBeenCalled();

    expect(screen.getAllByRole("figure")).toHaveLength(1);

    expect(within(chart()).getByText("Class B Insider")).toBeInTheDocument();

    expect(within(chart()).queryByText("Example Insider")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Share class" }));

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Class B shares" }));

    expect(mocks.search.positionClass).toBe("class-b");

    mocks.positions.mockReturnValue(positionsAnswer([{ ...first, meta: { ...meta, summaries: [classB] } }]));

    rerender(<Page />);

    expect(mocks.positions).toHaveBeenLastCalledWith(expect.objectContaining({ securityClass: "class-b" }), null);

    expect(chart()).toBeInTheDocument();
});

it("loads pinned evidence on demand and closes it on scope change or restart", () => {
    mocks.search = { tab: "positions" };

    mocks.positions.mockImplementation((_input, selection) => positionsAnswer([second], selection
        ? {
                detail: { ...queryState, data: detail, errorState: null },
                observations: { ...queryState, data: selection.observationsEnabled ? { pages: [observationPage] } : null, errorState: null },
            }
        : {}));

    const { rerender } = render(<Page />);

    expect(mocks.positions).toHaveBeenLastCalledWith(expect.anything(), null);

    fireEvent.click(screen.getByRole("button", { name: "Sources for position-target" }));

    expect(mocks.positions).toHaveBeenLastCalledWith(expect.anything(), { id: targetGrant.id, walkKey: "fixture-walk" });

    const dialog = screen.getByRole("dialog", { name: "Position sources" });

    expect(within(dialog).getByText("The units vest on the stated anniversary.")).toBeInTheDocument();

    expect(within(dialog).getByRole("link", { name: "EDGAR" })).toHaveAttribute("href", targetGrant.sources[0].document_url);

    expect(within(dialog).getByText(/position-prior.*corrected to position-target/i)).toBeInTheDocument();

    expect(within(dialog).queryByText(/supersedes/i)).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Load observations" }));

    expect(mocks.positions).toHaveBeenLastCalledWith(expect.anything(), { id: targetGrant.id, observationsEnabled: true, walkKey: "fixture-walk" });

    expect(within(dialog).getByText("9,007,199,254,740,993.125 units")).toBeInTheDocument();

    expect(within(dialog).getByText("obs-before-correction")).toBeInTheDocument();

    mocks.positions.mockReturnValue(positionsAnswer([second], { walkKey: "another-walk" }));

    rerender(<Page />);

    expect(screen.queryByRole("dialog")).toBeNull();

    expect(mocks.positions).toHaveBeenLastCalledWith(expect.anything(), null);

    fireEvent.click(screen.getByRole("button", { name: "Refresh positions" }));

    expect(mocks.restart).toHaveBeenCalledOnce();
});

it("distinguishes partial all-unresolved, pending, genuine empty, auth, plan, outage and restart", () => {
    mocks.search = { owner: "0000123456", tab: "positions" };

    const unresolved = { ...second, data: [issue], meta: { ...meta, resolved_count: 0, summaries: [] } };

    mocks.positions.mockReturnValue(positionsAnswer([unresolved], {
        coverage: { kind: "readiness", message: null, reason: null, status: "partial" },
    }));

    const { rerender } = render(<Page />);

    expect(screen.getByText("Filing history is incomplete")).toBeInTheDocument();

    expect(screen.getByText("No positions match these filters.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /review .* unresolved matches/i }));

    expect(mocks.positions).toHaveBeenLastCalledWith(expect.objectContaining({ includeUnresolved: true }), null);

    expect(screen.getByText("Unresolved Insider")).toBeInTheDocument();

    mocks.positions.mockReturnValue(positionsAnswer([{
        ...unresolved,
        meta: {
            ...unresolved.meta,
            readiness: { ...meta.readiness, missing_history: false, status: "partial" },
        },
    }]));

    rerender(<Page />);

    expect(screen.queryByText("Filing history is incomplete")).not.toBeInTheDocument();

    expect(screen.getByText("Unresolved Insider")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to positions" }));

    const empty = { ...unresolved, data: [], meta: { ...unresolved.meta, unresolved_count: 0 } };

    mocks.positions.mockReturnValue(positionsAnswer([{ ...empty, meta: { ...empty.meta, readiness: { ...meta.readiness, pending_rebuild: true, status: "pending" } } }]));

    rerender(<Page />);

    expect(screen.getByText("Position records are being rebuilt")).toBeInTheDocument();

    expect(screen.queryByText("No positions match these filters.")).toBeNull();

    mocks.positions.mockReturnValue(positionsAnswer([{ ...empty, meta: { ...empty.meta, readiness: { ...meta.readiness, missing_history: false, status: "ready" } } }], { isGenuineEmpty: true }));

    rerender(<Page />);

    expect(screen.getByText("No positions match these filters.")).toBeInTheDocument();

    for (const [status, code, message] of [
        [401, "unauthorized", "An active API key is required"],
        [403, "plan_required", "Your plan does not include insider positions"],
        [503, "unavailable", "Fixture upstream outage"],
    ] as const) {
        const error = new ApiRequestError(status, { error: code, message: "Fixture upstream outage" });

        mocks.positions.mockReturnValue(positionsAnswer([], { error, errorState: { error, kind: "error" } }));

        rerender(<Page />);

        expect(screen.getByText(message, { exact: false })).toBeInTheDocument();

        expect(screen.queryByText("No positions match these filters.")).toBeNull();
    }

    mocks.positions.mockReturnValue(positionsAnswer([], { errorState: { kind: "restart_required", message: "Pin expired" } }));

    rerender(<Page />);

    fireEvent.click(screen.getByRole("button", { name: "Restart positions" }));

    expect(mocks.restart).toHaveBeenCalledOnce();
});

it.each([
    ["unsafe magnitude", "9007199254740993.125"],
    ["nonfinite magnitude", "9".repeat(310)],
    ["positive underflow", `0.${"0".repeat(330)}1`],
])("stays exact and hides all chart geometry for %s", (_case, quantity) => {
    mocks.search = { tab: "positions" };

    const unsafe = { ...targetGrant, stock_equivalent: { ...targetGrant.stock_equivalent, quantity } };

    mocks.positions.mockReturnValue(positionsAnswer([{ ...first, data: [unsafe] }]));

    render(<Page />);

    const distribution = within(chart()).getByRole("list", { name: /loaded positions/i });

    expect(chart().querySelector(".recharts-wrapper")).toBeNull();

    expect(within(chart()).getByText(/cannot represent these amounts at a safe precision/i)).toBeInTheDocument();

    expect(within(distribution).queryByText("100%")).toBeNull();

    expect(within(distribution).getByText(/chartable shares across the loaded positions/i).textContent.replaceAll(",", "")).toContain(quantity);

    const breakdown = within(distribution).getByLabelText("Share breakdown for Example Insider").closest("details")!;

    expect(breakdown.textContent.replaceAll(",", "")).toContain(quantity);
});

it("charts loaded amounts when summaries are omitted and groups smaller contributions", () => {
    mocks.search = { tab: "positions" };

    const data = Array.from({ length: 7 }, (_, index) => {
        const id = `loaded-${index}`;

        return {
            ...targetGrant,
            id,
            owner: { ...targetGrant.owner, cik: String(100 + index), name: `Loaded insider ${index}` },
            position_id: id,
            stock_equivalent: { ...targetGrant.stock_equivalent, quantity: String(7 - index) },
        };
    });

    const unknown = {
        ...targetGrant,
        id: "unknown-position",
        owner: { ...targetGrant.owner, cik: "888", name: "Insider without a comparable amount" },
        position_id: "unknown-position",
        stock_equivalent: { ...targetGrant.stock_equivalent, status: "unknown" as const },
    };

    mocks.positions.mockReturnValue(positionsAnswer([{ ...first, data: [...data, unknown], meta: { ...meta, summaries: [] } }]));

    render(<Page />);

    expect(chart().compareDocumentPosition(screen.getByRole("table")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(within(chart()).getByText("Loaded insider 0")).toBeInTheDocument();

    expect(within(chart()).queryByText("Loaded insider 6")).not.toBeInTheDocument();

    expect(within(chart()).queryByText(unknown.owner.name)).not.toBeInTheDocument();

    expect(within(screen.getByRole("table")).getByText(unknown.owner.name)).toBeInTheDocument();

    expect(within(chart()).getByText("Other loaded positions")).toBeInTheDocument();

    // An insider's name opens their filer page; the combined remainder is no single filer.
    expect(within(chart()).getByRole("link", { name: "Loaded insider 0" })).toHaveAttribute("href", expect.stringMatching(/^\/sec\/\d+$/));

    expect(within(chart()).queryByRole("link", { name: "Other loaded positions" })).not.toBeInTheDocument();

    expect(within(chart()).getByText("28 chartable shares across the loaded positions")).toBeInTheDocument();
});

it("uses the name directly from the position row", () => {
    mocks.search = { tab: "positions" };

    const unnamed = { ...summary, owners: [{ ...summary.owners[0], owner: { ...summary.owners[0].owner, cik: "123456", name: null } }] };

    mocks.positions.mockReturnValue(positionsAnswer([{ ...first, meta: { ...meta, summaries: [unnamed] } }]));

    render(<Page />);

    expect(screen.getByText("Filing coverage varies by insider.")).toBeInTheDocument();

    expect(within(chart()).getByText("Example Insider")).toBeInTheDocument();
});
