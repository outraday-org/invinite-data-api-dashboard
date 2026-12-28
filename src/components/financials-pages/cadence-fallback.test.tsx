// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FiscalPeriodType, V2FinancialsBasis, V2FinancialsView } from "@/lib/api/types";

import { FINANCIAL_CONTRACT_PIN } from "@/lib/api/request-middleware";
import {
    getFinancialFilings,
    getV2AsReported,
    getV2AsReportedDetailed,
    getV2AsReportedPresentation,
    getV2Standardized,
    getV2StandardizedDetailed,
    getV2StandardizedPresentation,
} from "@/lib/api/server-functions";
import { FVAV_MEMBER_ONLY_SUMMARY } from "@/lib/financials/member-fixtures";
import {
    FINANCIAL_FILINGS,
    V2_AS_REPORTED_DETAILED,
    V2_AS_REPORTED_PRESENTATION,
    V2_AS_REPORTED_SUMMARY,
    V2_STANDARDIZED,
    V2_STANDARDIZED_DETAILED,
    V2_STANDARDIZED_PENDING,
} from "@/lib/financials/v2-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

import type { FinancialsSearch } from "./financials-search";

import { AsReportedFinancials } from "./as-reported";
import { tabSearch } from "./financials-search";
import { StandardizedFinancials } from "./standardized";

// Stateful router harness: tracks current search, history stack length, and IN_PLACE replace calls.
const routerState = vi.hoisted(() => ({
    current(): FinancialsSearch {
        return this.history[this.history.length - 1] ?? {};
    },
    emit() {
        for (const listener of this.listeners) listener();
    },
    history: [{} as FinancialsSearch],
    listeners: new Set<() => void>(),
    navigate(options: { replace?: boolean; search?: ((prev: FinancialsSearch) => FinancialsSearch) | FinancialsSearch }) {
        const prev = this.current();

        const next = typeof options.search === "function" ? options.search(prev) : (options.search ?? prev);

        this.navigateCalls.push({ replace: options.replace, search: next });

        if (options.replace) {
            this.history = [...this.history.slice(0, -1), next];
        }
        else {
            this.history = [...this.history, next];
        }

        this.emit();
    },
    navigateCalls: [] as Array<{ replace?: boolean; search: FinancialsSearch }>,
    planAllows: null as boolean | null,
    reset(initial: FinancialsSearch = {}) {
        this.history = [initial];

        this.navigateCalls = [];

        this.planAllows = null;

        this.emit();
    },
}));

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, ...props }: React.ComponentPropsWithoutRef<"a"> & { to: string }) => <a {...props} href={to}>{children}</a>,
    useNavigate: () => (options: { replace?: boolean; search?: ((prev: FinancialsSearch) => FinancialsSearch) | FinancialsSearch }) => {
        routerState.navigate(options);
    },
    useSearch: () => React.useSyncExternalStore(
        (listener) => {
            routerState.listeners.add(listener);

            return () => routerState.listeners.delete(listener);
        },
        () => routerState.current(),
    ),
}));

vi.mock("@/lib/api/server-functions", () => ({
    getFinancialFilings: vi.fn(),
    getV2AsReported: vi.fn(),
    getV2AsReportedDetailed: vi.fn(),
    getV2AsReportedPresentation: vi.fn(),
    getV2Standardized: vi.fn(),
    getV2StandardizedDetailed: vi.fn(),
    getV2StandardizedPresentation: vi.fn(),
}));

vi.mock("@/components/ui/credit-hint", async importOriginal => ({
    ...await importOriginal<object>(),
    PlanBadge: () => null,
    usePlanAllows: () => routerState.planAllows,
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

function deferred<T>() {
    let resolve!: (value: T) => void;

    let reject!: (reason?: unknown) => void;

    const promise = new Promise<T>((res, rej) => {
        resolve = res;

        reject = rej;
    });

    return { promise, reject, resolve };
}

const emptyPage = (overrides: Partial<typeof V2_STANDARDIZED> = {}): typeof V2_STANDARDIZED => ({
    ...V2_STANDARDIZED,
    data: [],
    has_more: false,
    meta: { coverage: { state: "complete" } },
    next_cursor: null,
    ...overrides,
});

const annualPage = (basis: V2FinancialsBasis, view: V2FinancialsView): typeof V2_STANDARDIZED => {
    const base = basis === "standardized"
        ? (view === "detailed" ? V2_STANDARDIZED_DETAILED : V2_STANDARDIZED)
        : (view === "presentation" ? V2_AS_REPORTED_PRESENTATION : view === "detailed" ? V2_AS_REPORTED_DETAILED : V2_AS_REPORTED_SUMMARY);

    return {
        ...base,
        data: base.data.map((row, index) => ({ ...row, fiscal_quarter: 0, fiscal_year: 2025 - index, period: "annual" as const })),
        has_more: false,
        meta: { coverage: { state: "complete" } },
        next_cursor: null,
    } as unknown as typeof V2_STANDARDIZED;
};

const ytdPage = (basis: V2FinancialsBasis, view: V2FinancialsView): typeof V2_STANDARDIZED => {
    const base = basis === "standardized"
        ? (view === "detailed" ? V2_STANDARDIZED_DETAILED : V2_STANDARDIZED)
        : (view === "presentation" ? V2_AS_REPORTED_PRESENTATION : view === "detailed" ? V2_AS_REPORTED_DETAILED : V2_AS_REPORTED_SUMMARY);

    return {
        ...base,
        data: base.data.map((row, index) => ({ ...row, fiscal_quarter: 2, fiscal_year: 2025 - index, period: "ytd" as const })),
        has_more: false,
        meta: { coverage: { state: "complete" } },
        next_cursor: null,
    } as unknown as typeof V2_STANDARDIZED;
};

const serverFnFor = (basis: V2FinancialsBasis, view: V2FinancialsView): typeof getV2Standardized => {
    if (basis === "standardized") {
        if (view === "detailed") return getV2StandardizedDetailed as unknown as typeof getV2Standardized;

        if (view === "presentation") return getV2StandardizedPresentation as unknown as typeof getV2Standardized;

        return getV2Standardized;
    }

    if (view === "detailed") return getV2AsReportedDetailed as unknown as typeof getV2Standardized;

    if (view === "presentation") return getV2AsReportedPresentation as unknown as typeof getV2Standardized;

    return getV2AsReported as unknown as typeof getV2Standardized;
};

const revivedProblem = (status: number, code: string, detail: string) =>
    Object.assign(new Error(detail), { body: { error: code, message: detail, requestId: "req_1" }, code, status });

function createClient() {
    return new QueryClient({
        defaultOptions: {
            queries: {
                retry: false,
            },
        },
    });
}

function renderPage(basis: V2FinancialsBasis, ticker: string, client: QueryClient) {
    const Component = basis === "standardized" ? StandardizedFinancials : AsReportedFinancials;

    return render(
        <QueryClientProvider client={client}>
            <Component tabs={null} ticker={ticker} />
        </QueryClientProvider>,
    );
}

beforeEach(() => {
    vi.clearAllMocks();

    routerState.reset();

    useApiKeyStore.setState({ apiKey: "test-key", apiKeyUpdatedAt: 0, hasHydrated: true });

    vi.mocked(getFinancialFilings).mockResolvedValue(FINANCIAL_FILINGS);
});

afterEach(cleanup);

describe("Cadence fallback with stateful router and real query-layer request counts", () => {
    it.each([
        ["standardized", "summary"],
        ["standardized", "detailed"],
        ["standardized", "presentation"],
        ["as-reported", "summary"],
        ["as-reported", "detailed"],
        ["as-reported", "presentation"],
    ] as const)("auto-switches implicit empty Quarterly to Annual (%s / %s), shows dismissible banner, updates inventory scope, and never pushes history or duplicates fetches", async (basis, view) => {
        routerState.reset({ layout: view });

        const client = createClient();

        const fn = serverFnFor(basis, view);

        const periodsRequested: Array<FiscalPeriodType> = [];

        vi.mocked(fn).mockImplementation(({ data }) => {
            periodsRequested.push(data.period);

            if (data.period === "annual") return Promise.resolve(annualPage(basis, view));

            if (data.period === "ytd") return Promise.resolve(ytdPage(basis, view));

            return Promise.resolve(emptyPage());
        });

        renderPage(basis, "ASML", client);

        await waitFor(() => expect(screen.getByTestId("cadence-fallback-banner")).toBeInTheDocument());

        expect(screen.getByTestId("cadence-fallback-banner")).toHaveTextContent("No quarterly data available for this statement. Showing Annual.");

        expect(screen.getByRole("button", { name: "View YTD" })).toBeInTheDocument();

        // Exactly 1 quarterly + 1 annual probe + 1 ytd probe = 3 requests; 0 duplicate annual first-page fetch.
        expect(periodsRequested.filter(p => p === "quarterly")).toHaveLength(1);

        expect(periodsRequested.filter(p => p === "annual")).toHaveLength(1);

        expect(periodsRequested.filter(p => p === "ytd")).toHaveLength(1);

        // Automatic fallback stays local: zero router history pushes.
        expect(routerState.navigateCalls).toHaveLength(0);

        expect(routerState.history).toHaveLength(1);

        // Effective period propagates to PeriodTypeButtons (Annual pressed) and filing inventory.
        expect(screen.getByRole("button", { name: "Annual" })).toHaveAttribute("aria-pressed", "true");

        await waitFor(() => expect(vi.mocked(getFinancialFilings).mock.calls.some(([arg]) => arg.data.period === "annual")).toBe(true));

        // Dismissible banner hides on click.
        fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

        expect(screen.queryByTestId("cadence-fallback-banner")).toBeNull();

        // Explicit click on Quarterly persists period="quarterly" in URL via IN_PLACE and switches to explicit-empty notice.
        fireEvent.click(screen.getByRole("button", { name: "Quarterly" }));

        expect(routerState.current().period).toBe("quarterly");

        expect(routerState.navigateCalls.at(-1)?.replace).toBe(true);

        await waitFor(() => expect(screen.getByTestId("cadence-fallback-empty")).toBeInTheDocument());

        expect(screen.getByRole("button", { name: "View Annual" })).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "View YTD" })).toBeInTheDocument();

        // Switching to Annual explicitly clears fallback notice and reuses cached Annual without extra requests.
        fireEvent.click(screen.getByRole("button", { name: "View Annual" }));

        expect(routerState.current().period).toBe("annual");

        await waitFor(() => expect(screen.queryByTestId("cadence-fallback-empty")).toBeNull());

        expect(periodsRequested.filter(p => p === "annual")).toHaveLength(1);

        client.clear();
    });

    it.each(["annual", "ytd"] as const)("keeps %s selected during pagination and resets dismissal after explicit navigation", async (period) => {
        routerState.reset({ layout: "summary" });

        const client = createClient();

        const next = deferred<typeof V2_STANDARDIZED>();

        const label = period === "annual" ? "Annual" : "YTD";

        const first = period === "annual" ? annualPage("standardized", "summary") : ytdPage("standardized", "summary");

        vi.mocked(getV2Standardized).mockImplementation(({ data }) => {
            if (data.period !== period) return Promise.resolve(emptyPage());

            if (data.cursor) return next.promise;

            return Promise.resolve({ ...first, has_more: true, next_cursor: "older" });
        });

        renderPage("standardized", "ASML", client);

        fireEvent.click(await screen.findByRole("button", { name: "Load older periods" }));

        await waitFor(() => expect(getV2Standardized).toHaveBeenCalledTimes(4));

        expect(await screen.findByRole("button", { name: "Loading..." })).toBeInTheDocument();

        expect(screen.getByRole("button", { name: label })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByTestId("cadence-fallback-banner")).toHaveTextContent(`Showing ${label}.`);

        act(() => next.resolve(emptyPage()));

        fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

        fireEvent.click(screen.getByRole("button", { name: "Quarterly" }));

        expect(await screen.findByTestId("cadence-fallback-empty")).toBeInTheDocument();

        act(() => routerState.reset({ layout: "summary" }));

        expect(await screen.findByTestId("cadence-fallback-banner")).toHaveTextContent(`Showing ${label}.`);

        expect(getV2Standardized).toHaveBeenCalledTimes(4);

        client.clear();
    });

    it("clears a refreshed empty fallback without starting new probes when Quarterly has gone stale", async () => {
        routerState.reset({ layout: "summary" });

        const client = createClient();

        vi.mocked(getV2Standardized).mockImplementation(({ data }) => Promise.resolve(
            data.period === "annual" ? annualPage("standardized", "summary") : emptyPage(),
        ));

        renderPage("standardized", "ASML", client);

        expect(await screen.findByTestId("cadence-fallback-banner")).toHaveTextContent("Showing Annual.");

        await act(async () => {
            await client.invalidateQueries({ predicate: query => query.queryKey[7] === "quarterly", refetchType: "none" });
        });

        act(() => {
            client.setQueriesData({ predicate: query => query.queryKey[7] === "annual" }, {
                pageParams: [null],
                pages: [emptyPage()],
            });
        });

        await waitFor(() => expect(screen.queryByTestId("cadence-fallback-banner")).toBeNull());

        expect(getV2Standardized).toHaveBeenCalledTimes(3);

        client.clear();
    });

    it("reconsiders a selected period after a successful empty refresh", async () => {
        routerState.reset({ layout: "summary" });

        const client = createClient();

        vi.mocked(getV2Standardized).mockImplementation(({ data }) => {
            if (data.period === "annual") return Promise.resolve(annualPage("standardized", "summary"));

            if (data.period === "ytd") return Promise.resolve(ytdPage("standardized", "summary"));

            return Promise.resolve(emptyPage());
        });

        renderPage("standardized", "ASML", client);

        expect(await screen.findByTestId("cadence-fallback-banner")).toHaveTextContent("Showing Annual.");

        act(() => {
            client.setQueriesData({ predicate: query => query.queryKey[1] === "financials" && query.queryKey[7] === "annual" }, {
                pageParams: [null],
                pages: [emptyPage()],
            });
        });

        await waitFor(() => expect(screen.getByTestId("cadence-fallback-banner")).toHaveTextContent("Showing YTD."));

        expect(getV2Standardized).toHaveBeenCalledTimes(3);

        client.clear();
    });

    it("prefers Annual regardless of response order (YTD resolves first, Annual resolves second)", async () => {
        routerState.reset({ layout: "summary" });

        const client = createClient();

        const annualDeferred = deferred<typeof V2_STANDARDIZED>();

        const ytdDeferred = deferred<typeof V2_STANDARDIZED>();

        vi.mocked(getV2Standardized).mockImplementation(({ data }) => {
            if (data.period === "annual") return annualDeferred.promise;

            if (data.period === "ytd") return ytdDeferred.promise;

            return Promise.resolve(emptyPage());
        });

        renderPage("standardized", "ASML", client);

        // Wait for both probes to fire.
        await waitFor(() => expect(getV2Standardized).toHaveBeenCalledTimes(3));

        // Resolve YTD first: must NOT select YTD while Annual is still pending!
        await act(async () => {
            ytdDeferred.resolve(ytdPage("standardized", "summary"));

            await Promise.resolve();
        });

        expect(screen.queryByTestId("cadence-fallback-banner")).toBeNull();

        // Now resolve Annual: Annual must win.
        await act(async () => {
            annualDeferred.resolve(annualPage("standardized", "summary"));

            await Promise.resolve();
        });

        await waitFor(() => expect(screen.getByTestId("cadence-fallback-banner")).toHaveTextContent("Showing Annual."));

        expect(screen.getByRole("button", { name: "View YTD" })).toBeInTheDocument();

        client.clear();
    });

    it("selects YTD only when Annual is conclusively empty; keeps ordinary empty state when neither is available", async () => {
        routerState.reset({ layout: "summary" });

        const client = createClient();

        vi.mocked(getV2Standardized).mockImplementation(({ data }) => {
            if (data.period === "ytd") return Promise.resolve(ytdPage("standardized", "summary"));

            return Promise.resolve(emptyPage());
        });

        renderPage("standardized", "ASML", client);

        await waitFor(() => expect(screen.getByTestId("cadence-fallback-banner")).toHaveTextContent("Showing YTD."));

        expect(screen.queryByRole("button", { name: "View Annual" })).toBeNull();

        cleanup();

        // Neither available -> ordinary empty state, no fallback notice.
        const client2 = createClient();

        vi.mocked(getV2Standardized).mockResolvedValue(emptyPage());

        renderPage("standardized", "NONE", client2);

        await waitFor(() => expect(screen.getByText("No financial data available.")).toBeInTheDocument());

        expect(screen.queryByTestId("cadence-fallback-banner")).toBeNull();

        expect(screen.queryByTestId("cadence-fallback-empty")).toBeNull();

        client.clear();

        client2.clear();
    });

    it("makes zero probes for populated quarterly reporters and member-only quarterly statements", async () => {
        routerState.reset({ layout: "summary" });

        const client = createClient();

        vi.mocked(getV2Standardized).mockResolvedValue({ ...V2_STANDARDIZED, has_more: false, next_cursor: null });

        renderPage("standardized", "AAPL", client);

        await waitFor(() => expect(screen.getByText("Total Revenue")).toBeInTheDocument());

        expect(getV2Standardized).toHaveBeenCalledTimes(1);

        cleanup();

        // Member-only As-Reported quarterly statement is populated -> 0 probes.
        const client2 = createClient();

        vi.mocked(getV2AsReported).mockResolvedValue({ ...FVAV_MEMBER_ONLY_SUMMARY, has_more: false, next_cursor: null });

        renderPage("as-reported", "FVAV", client2);

        await waitFor(() => expect(getV2AsReported).toHaveBeenCalledTimes(1));

        await act(async () => {
            await Promise.resolve();
        });

        expect(getV2AsReported).toHaveBeenCalledTimes(1);

        expect(screen.queryByTestId("cadence-fallback-banner")).toBeNull();

        client.clear();

        client2.clear();
    });

    it.each([
        ["fyFrom", { fyFrom: 2024 }],
        ["fyTo", { fyTo: 2025 }],
        ["asOf", { asOf: "2026-08-01" }],
        ["filing", { filing: "0000320193-26-000073" }],
        ["reportedOnly", { reportedOnly: true }],
    ] as const)("never probes when filter %s is active", async (_label, filter) => {
        routerState.reset({ layout: "summary", ...filter });

        const client = createClient();

        vi.mocked(getV2Standardized).mockResolvedValue(emptyPage({
            meta: {
                coverage: { state: "complete" },
                point_in_time: "asOf" in filter
                    ? { as_of: filter.asOf, filing: null }
                    : "filing" in filter
                        ? { as_of: null, filing: filter.filing }
                        : undefined,
            },
        }));

        renderPage("standardized", "ASML", client);

        await waitFor(() => expect(screen.getByText("No financial data available.")).toBeInTheDocument());

        expect(getV2Standardized).toHaveBeenCalledTimes(1);

        client.clear();
    });

    it("never probes on pending, partial, paginated, errored, disabled, or plan-limited quarterly states; never treats failed/pending/paginated probes as empty", async () => {
        const client = createClient();

        // 1. Pending quarterly -> 0 probes.
        routerState.reset({ layout: "summary" });

        vi.mocked(getV2Standardized).mockResolvedValueOnce(V2_STANDARDIZED_PENDING);

        renderPage("standardized", "PEND", client);

        await waitFor(() => expect(screen.getByText(/Statements are being prepared/i)).toBeInTheDocument());

        expect(getV2Standardized).toHaveBeenCalledTimes(1);

        cleanup();

        // 2. Partial quarterly -> 0 probes.
        vi.mocked(getV2Standardized).mockResolvedValueOnce(emptyPage({ meta: { coverage: { state: "partial" } } }));

        renderPage("standardized", "PART", client);

        await waitFor(() => expect(getV2Standardized).toHaveBeenCalledTimes(2));

        await act(async () => {
            await Promise.resolve();
        });

        expect(getV2Standardized).toHaveBeenCalledTimes(2);

        cleanup();

        // 3. Paginated empty quarterly -> 0 probes.
        vi.mocked(getV2Standardized).mockResolvedValueOnce(emptyPage({ has_more: true, next_cursor: "next-q" }));

        renderPage("standardized", "PAGE", client);

        await waitFor(() => expect(getV2Standardized).toHaveBeenCalledTimes(3));

        await act(async () => {
            await Promise.resolve();
        });

        expect(getV2Standardized).toHaveBeenCalledTimes(3);

        cleanup();

        // 4. Errored (404) quarterly -> 0 probes.
        vi.mocked(getV2Standardized).mockRejectedValueOnce(revivedProblem(404, "not_covered", "Unknown company"));

        renderPage("standardized", "MISS", client);

        await waitFor(() => expect(screen.getByText("No data for this company")).toBeInTheDocument());

        expect(getV2Standardized).toHaveBeenCalledTimes(4);

        cleanup();

        // 5. Disabled (empty ticker) -> 0 requests.
        renderPage("standardized", "", client);

        await act(async () => {
            await Promise.resolve();
        });

        expect(getV2Standardized).toHaveBeenCalledTimes(4);

        cleanup();

        // 6. Plan-limited probe (Annual returns 403, YTD has rows): Annual is inconclusive, NOT empty -> must NOT select YTD!
        vi.mocked(getV2Standardized).mockImplementation(({ data }) => {
            if (data.period === "annual") return Promise.reject(revivedProblem(403, "plan_required", "PRO"));

            if (data.period === "ytd") return Promise.resolve(ytdPage("standardized", "summary"));

            return Promise.resolve(emptyPage());
        });

        renderPage("standardized", "PLAN", client);

        await waitFor(() => expect(getV2Standardized).toHaveBeenCalledTimes(7));

        await act(async () => {
            await Promise.resolve();
        });

        expect(screen.queryByTestId("cadence-fallback-banner")).toBeNull();

        cleanup();

        // 7. Pending Annual probe + available YTD: Annual is pending (inconclusive) -> must NOT select YTD!
        vi.mocked(getV2Standardized).mockImplementation(({ data }) => {
            if (data.period === "annual") return Promise.resolve(V2_STANDARDIZED_PENDING);

            if (data.period === "ytd") return Promise.resolve(ytdPage("standardized", "summary"));

            return Promise.resolve(emptyPage());
        });

        renderPage("standardized", "PENDALT", client);

        await waitFor(() => expect(getV2Standardized).toHaveBeenCalledTimes(10));

        await act(async () => {
            await Promise.resolve();
        });

        expect(screen.queryByTestId("cadence-fallback-banner")).toBeNull();

        client.clear();
    });

    it("ignores delayed previous-ticker responses and resets fallback state cleanly on ticker and tab changes", async () => {
        routerState.reset({ layout: "summary" });

        const client = createClient();

        const delayedAsml = deferred<typeof V2_STANDARDIZED>();

        vi.mocked(getV2Standardized).mockImplementation(({ data }) => {
            if (data.company === "ASML") return delayedAsml.promise;

            return Promise.resolve({ ...V2_STANDARDIZED, has_more: false, next_cursor: null });
        });

        const view = renderPage("standardized", "ASML", client);

        await waitFor(() => expect(getV2Standardized).toHaveBeenCalledTimes(1));

        // Switch to AAPL before ASML resolves.
        view.rerender(
            <QueryClientProvider client={client}>
                <StandardizedFinancials tabs={null} ticker="AAPL" />
            </QueryClientProvider>,
        );

        await waitFor(() => expect(screen.getByText("Total Revenue")).toBeInTheDocument());

        // Now resolve the delayed ASML empty quarterly response: AAPL must show no stale notice and fire no probes.
        await act(async () => {
            delayedAsml.resolve(emptyPage());

            await Promise.resolve();
        });

        expect(screen.queryByTestId("cadence-fallback-banner")).toBeNull();

        expect(getV2Standardized).toHaveBeenCalledTimes(2);

        // Verify explicit quarterly survives tabSearch between statement bases.
        const nextSearch = tabSearch({ layout: "summary", period: "quarterly" }, "as-reported");

        expect(nextSearch).toEqual({ chart: undefined, layout: "summary", period: "quarterly", view: "as-reported" });

        client.clear();
    });

    it("handles stale multipage cache without refreshing older pages and does not refetch probes on remount, focus, or reconnect", async () => {
        routerState.reset({ layout: "summary", period: "quarterly" });

        const client = createClient();

        const multiAnnualKey = [
            "v2", "financials", FINANCIAL_CONTRACT_PIN, "standardized", "summary", "ASML",
            "income-statement", "annual", "", "", "", "", 8, "", "", "0",
        ];

        client.setQueryData(multiAnnualKey, {
            pageParams: [null, "p2"],
            pages: [annualPage("standardized", "summary"), annualPage("standardized", "summary")],
        }, { updatedAt: Date.now() - 20 * 60 * 1000 });

        vi.mocked(getV2Standardized).mockImplementation(({ data }) => {
            if (data.period === "annual") return Promise.resolve(annualPage("standardized", "summary"));

            return Promise.resolve(emptyPage());
        });

        const rendered = renderPage("standardized", "ASML", client);

        await waitFor(() => expect(screen.getByRole("button", { name: "View Annual" })).toBeInTheDocument());

        // 1 quarterly + 1 isolated annual first-page probe + 1 ytd probe = 3 calls; stale multipage cache untouched (still 2 pages).
        expect(getV2Standardized).toHaveBeenCalledTimes(3);

        expect(client.getQueryData<{ pages: Array<unknown> }>(multiAnnualKey)?.pages).toHaveLength(2);

        // Remount + focus + reconnect must not re-fire probes.
        rendered.unmount();

        renderPage("standardized", "ASML", client);

        await act(async () => {
            window.dispatchEvent(new Event("focus"));

            window.dispatchEvent(new Event("online"));

            await Promise.resolve();
        });

        expect(getV2Standardized).toHaveBeenCalledTimes(3);

        client.clear();
    });
});
