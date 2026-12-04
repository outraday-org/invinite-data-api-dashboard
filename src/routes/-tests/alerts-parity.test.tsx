// @vitest-environment jsdom
import type * as React from "react";

import { act, cleanup, render, renderHook, screen, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAlertActions } from "@/components/alerts/use-alert-actions";
import { ALERT_PRICE, EVENT_TEST, fixtureAlert } from "@/lib/alerts/alerts-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { Route } from "@/routes/alerts/$id";

const controls = vi.hoisted(() => ({
    alert: null as unknown,
    error: null as Error | null,
    eventPages: [] as Array<unknown>,
    events: vi.fn(),
    eventsError: null as Error | null,
    eventsLoading: false,
    navigate: vi.fn(),
    read: vi.fn(),
    run: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: Record<string, unknown>) => ({ options, useNavigate: () => controls.navigate, useParams: () => ({ id: "alt_fixture" }), useSearch: () => ({}) }),
    Link: ({ children, params, search, to }: { children: React.ReactNode; params?: Record<string, string>; search?: Record<string, string>; to: string }) => <a href={`${Object.entries(params ?? {}).reduce((path, [key, value]) => path.replace(`$${key}`, value), to)}${search ? `?${new URLSearchParams(search)}` : ""}`}>{children}</a>,
    useNavigate: () => controls.navigate,
}));

vi.mock("@/components/alerts/alert-editor", () => ({ EditAlertForm: () => null }));

const catalog = (pages: Array<unknown> | null) => ({ data: pages ? { pages } : null, error: null, fetchNextPage: vi.fn(), hasNextPage: false, isFetching: false, isFetchNextPageError: false, isLoading: false });

vi.mock("@/lib/api/queries", async () => {
    const { FILING_ITEM_CATALOG_FIXTURE } = await import("@/lib/reference/reference-fixtures");

    return {
        ALERT_QUERY_KEYS: { alert: [], events: [], list: [] },
        ALERT_USER_QUERY_KEYS: { users: [] },
        useAlert: () => {
            controls.read();

            return { data: controls.alert, error: controls.error };
        },
        useAlertEventsForAlertInfinite: (id: string) => {
            controls.events(id);

            return { data: controls.eventsLoading || controls.eventsError ? null : { pageParams: [null], pages: controls.eventPages }, error: controls.eventsError, fetchNextPage: vi.fn(), hasNextPage: false, isFetching: controls.eventsLoading, isFetchingNextPage: false, isFetchNextPageError: false, isLoading: controls.eventsLoading };
        },
        useAlertPersonOptions: () => ({ data: null, error: null, isLoading: false }),
        useDividendTypeCatalogInfinite: () => catalog(null),
        useFilingItemCatalogInfinite: () => catalog([FILING_ITEM_CATALOG_FIXTURE]),
        useHaltReasonCatalogInfinite: () => catalog(null),
        useIndicatorCatalogInfinite: () => catalog([{ data: [{ eligible: true, group: "momentum", id: "rsi", name: "Relative Strength Index", params: [], reason: null, series_keys: ["rsi"] }], next_cursor: null }]),
        useInsiderTransactionCodeCatalogInfinite: () => catalog(null),
        useScriptsInfinite: () => ({ data: null, error: null, isLoading: false }),
        useScriptVersions: () => ({ data: null, error: null, isLoading: false }),
    };
});

vi.mock("@/lib/api/mutations", () => ({ useApiMutation: () => ({ mutateAsync: controls.run }) }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

beforeEach(() => {
    useApiKeyStore.setState({ apiKeyUpdatedAt: 0 });

    controls.error = null;

    controls.eventsError = null;

    controls.eventsLoading = false;

    controls.alert = ALERT_PRICE;

    controls.eventPages = [{ data: [], has_more: false, next_cursor: null }];

    vi.clearAllMocks();
});

afterEach(cleanup);

const Page = Route.options.component!;

describe("standalone alert parity", () => {
    it("detail lists this alert's own events (X14) and keeps the link to its filtered dedicated log", () => {
        const { container } = render(<Page />);

        expect(controls.read).toHaveBeenCalled();

        expect(controls.events).toHaveBeenCalledWith(ALERT_PRICE.id);

        expect(screen.getByText("No events yet.")).toBeInTheDocument();

        expect(screen.getByRole("link", { name: "View event log" })).toHaveAttribute("href", `/alerts/events?alert_id=${ALERT_PRICE.id}`);

        expect(container.querySelector("pre, code, .font-mono")).toBeNull();

        cleanup();

        controls.eventPages = [{ data: [EVENT_TEST], has_more: false, next_cursor: null }];

        render(<Page />);

        expect(within(screen.getByTestId("alert-events")).getAllByRole("listitem")).toHaveLength(1);
    });

    it("detail's event list draws a list-shaped skeleton while loading and an error line on failure, keeping the log link", () => {
        controls.eventsLoading = true;

        render(<Page />);

        expect(screen.getByTestId("events-loading")).toBeInTheDocument();

        cleanup();

        controls.eventsLoading = false;

        controls.eventsError = new Error("events down");

        render(<Page />);

        expect(screen.getByText("Failed to load the events")).toBeInTheDocument();

        expect(screen.queryByText("No events yet.")).toBeNull();

        expect(screen.getByRole("link", { name: "View event log" })).toBeInTheDocument();
    });

    it("detail names the stored codes the form names (X29): catalog titles, known values, indicator and enum leaves", () => {
        controls.alert = fixtureAlert("filing", { condition: { form_types: ["8-K"], items: ["1.01"], stage: "detected", symbols: ["AAPL"] } });

        render(<Page />);

        expect(screen.getByText("8-K items").nextSibling).toHaveTextContent(/^Entry into a Material Definitive Agreement$/u);

        cleanup();

        controls.alert = fixtureAlert("news", { condition: { sources: ["businesswire", "ir", "own-wire"], symbols: ["AAPL"] } });

        render(<Page />);

        expect(screen.getByText("Sources").nextSibling).toHaveTextContent(/^Business Wire, Company newsroom, own-wire$/u);

        cleanup();

        controls.alert = fixtureAlert("indicator", {
            condition: {
                condition: { comparator: "crossing_up", lhs: { indicator_id: "rsi", kind: "indicator", series_key: "rsi" }, rhs: { kind: "value", value: 30 } },
                interval: "1d",
                symbol: "AAPL",
            },
        });

        render(<Page />);

        const condition = screen.getByText("Structured condition").nextSibling as HTMLElement;

        expect(within(condition).getByText("Relative Strength Index")).toBeInTheDocument();

        expect(within(condition).getByText("crossing up")).toBeInTheDocument();

        expect(within(condition).queryByText("crossing_up")).toBeNull();
    });

    it("a refused refetch removes cached detail and its management controls", () => {
        controls.error = new Error("Refused");

        render(<Page />);

        expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();

        expect(screen.getByText("Failed to load the alert")).toBeInTheDocument();
    });

    it("a key switch cancels old confirmations and ignores a pending action's completion", async () => {
        let finish: (value: unknown) => void = () => undefined;

        controls.run.mockImplementation(() => new Promise((resolve) => {
            finish = resolve;
        }));

        const deleted = vi.fn();

        const { result } = renderHook(() => useAlertActions({ onDeleted: deleted }));

        act(() => result.current.request("pause", [ALERT_PRICE]));

        expect(controls.run).toHaveBeenCalledTimes(1);

        act(() => useApiKeyStore.setState({ apiKeyUpdatedAt: 1 }));

        expect(result.current.busy.size).toBe(0);

        expect(result.current.dialog).toBeNull();

        await act(() => Promise.resolve(finish({})));

        expect(toast.success).not.toHaveBeenCalled();

        expect(deleted).not.toHaveBeenCalled();

        expect(controls.navigate).not.toHaveBeenCalled();
    });
});
