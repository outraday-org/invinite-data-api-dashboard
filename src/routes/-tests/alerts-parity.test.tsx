// @vitest-environment jsdom
import type * as React from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Alert } from "@/lib/api/types";

import { useAlertActions } from "@/components/alerts/use-alert-actions";
import { ALERT_DIVIDEND, ALERT_PRICE, fixtureAlert, SCRIPT_FIXTURE, SCRIPT_V2_OK } from "@/lib/alerts/alerts-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { Route } from "@/routes/alerts/$id";

const controls = vi.hoisted(() => ({
    alert: null as Alert | null,
    dividends: vi.fn(),
    error: null as Error | null,
    events: vi.fn(),
    indicators: vi.fn(),
    navigate: vi.fn(),
    read: vi.fn(),
    run: vi.fn(),
    scripts: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: Record<string, unknown>) => ({ options, useNavigate: () => controls.navigate, useParams: () => ({ id: "alt_fixture" }), useSearch: () => ({}) }),
    Link: ({ children, params, search, to }: { children: React.ReactNode; params?: Record<string, string>; search?: Record<string, string>; to: string }) => <a href={`${Object.entries(params ?? {}).reduce((path, [key, value]) => path.replace(`$${key}`, value), to)}${search ? `?${new URLSearchParams(search)}` : ""}`}>{children}</a>,
    useNavigate: () => controls.navigate,
}));

vi.mock("@/components/alerts/alert-editor", () => ({ EditAlertForm: () => null }));

const idleCatalog = vi.hoisted(() => () => ({ data: undefined, error: null, fetchNextPage: vi.fn(), hasNextPage: false }));

vi.mock("@/lib/api/queries", () => ({
    ALERT_QUERY_KEYS: { alert: [], events: [], list: [] },
    ALERT_USER_QUERY_KEYS: { users: [] },
    SCRIPT_QUERY_KEYS: { scripts: ["v2", "scripts"] },
    useAlert: () => {
        controls.read();

        return { data: controls.alert ?? ALERT_PRICE, error: controls.error };
    },
    useAlertEventsForAlertInfinite: () => {
        controls.events();

        return {};
    },
    useDividendTypeCatalogInfinite: controls.dividends,
    useFilingItemCatalogInfinite: idleCatalog,
    useHaltReasonCatalogInfinite: idleCatalog,
    useIndicatorCatalogInfinite: controls.indicators,
    useInsiderTransactionCodeCatalogInfinite: idleCatalog,
    useMetricCatalogInfinite: idleCatalog,
    useNewsKindCatalogInfinite: idleCatalog,
    useScriptsInfinite: controls.scripts,
}));

vi.mock("@/lib/api/mutations", () => ({ useApiMutation: () => ({ mutateAsync: controls.run }) }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

beforeEach(() => {
    useApiKeyStore.setState({ apiKeyUpdatedAt: 0 });

    controls.error = null;

    controls.alert = null;

    controls.dividends.mockImplementation(idleCatalog);

    controls.indicators.mockImplementation(idleCatalog);

    controls.scripts.mockImplementation(idleCatalog);

    vi.clearAllMocks();
});

afterEach(cleanup);

const Page = Route.options.component!;

function renderDetail(client = new QueryClient()) {
    return render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
}

describe("standalone alert parity", () => {
    it("detail reads the alert only and links to its filtered dedicated log", () => {
        const { container } = renderDetail();

        expect(controls.read).toHaveBeenCalled();

        expect(controls.events).not.toHaveBeenCalled();

        expect(controls.dividends).toHaveBeenCalledWith({ enabled: false });

        expect(controls.indicators).toHaveBeenCalledWith({ enabled: false, passive: true });

        expect(controls.scripts).toHaveBeenCalledWith(false);

        expect(screen.getByRole("link", { name: "View event log" })).toHaveAttribute("href", `/alerts/events?alert_id=${ALERT_PRICE.id}`);

        expect(container.querySelector("pre, code, .font-mono")).toBeNull();
    });

    it("names stored catalog codes, preserving an unknown or failed lookup and describing nested rule codes", () => {
        controls.alert = { ...ALERT_DIVIDEND, condition: { ...ALERT_DIVIDEND.condition, dividend_types: ["cs"] } };

        controls.dividends.mockReturnValue({ ...idleCatalog(), data: { pages: [{ data: [{ code: "cs", name: "Cash dividend" }] }] } });

        const first = renderDetail();

        expect(screen.getByText("Cash dividend")).toBeInTheDocument();

        expect(screen.getByText("is raised by")).toBeInTheDocument();

        expect(controls.dividends).toHaveBeenCalledWith({ enabled: true });

        expect(controls.events).not.toHaveBeenCalled();

        first.unmount();

        controls.dividends.mockReturnValue({ ...idleCatalog(), error: new Error("Unavailable") });

        renderDetail();

        expect(screen.getByText("cs")).toBeInTheDocument();
    });

    it("reads one catalog page for a stored indicator operand, keeping series and unavailable names raw", () => {
        controls.alert = fixtureAlert("indicator", { condition: {
            condition: {
                comparator: "crossing_up",
                lhs: { indicator_id: "rsi", kind: "indicator", series_key: "rsi" },
                rhs: { kind: "value", value: 30 },
            },
            interval: "1h",
            symbol: "AAPL",
        } });

        const nextPage = vi.fn();

        controls.indicators.mockReturnValue({ ...idleCatalog(), data: { pages: [{ data: [{ id: "rsi", name: "Relative Strength Index" }] }] }, fetchNextPage: nextPage, hasNextPage: true });

        const first = renderDetail();

        expect(screen.getByText("Relative Strength Index")).toBeInTheDocument();

        expect(screen.getByText("rsi")).toBeInTheDocument();

        expect(screen.getByText("crossing up")).toBeInTheDocument();

        expect(controls.indicators).toHaveBeenCalledWith({ enabled: true, passive: true });

        expect(nextPage).not.toHaveBeenCalled();

        expect(controls.events).not.toHaveBeenCalled();

        first.unmount();

        controls.indicators.mockReturnValue({ ...idleCatalog(), error: new Error("Unavailable") });

        renderDetail();

        expect(screen.getAllByText("rsi")).toHaveLength(2);
    });

    it("names only IDs from the exact saved script version and keeps the event-log link", () => {
        const [id] = SCRIPT_V2_OK.alert_ids;

        const older = { ...SCRIPT_V2_OK, id: "scv_older", manifest: { alertConditions: [{ id, title: "Older crossing" }] } };

        const latest = { ...SCRIPT_V2_OK, manifest: { alertConditions: { [id]: { title: "Newer crossing" } } } };

        const client = new QueryClient();

        controls.alert = fixtureAlert("script", { condition: { alert_ids: [id, "orphan"], interval: "1h", script_version_id: older.id, symbol: "AAPL" } });

        controls.scripts.mockReturnValue({ ...idleCatalog(), data: { pages: [{ data: [{ ...SCRIPT_FIXTURE, latest_version: latest }] }] } });

        client.setQueryData(["v2", "scripts", "versions", older.script_id, "0"], { data: [older] });

        renderDetail(client);

        expect(screen.getByText("Older crossing, orphan")).toBeInTheDocument();

        expect(screen.queryByText(/Newer crossing/u)).not.toBeInTheDocument();

        expect(controls.scripts).toHaveBeenCalledWith(false);

        expect(controls.events).not.toHaveBeenCalled();

        expect(screen.getByRole("link", { name: "View event log" })).toBeInTheDocument();

        act(() => useApiKeyStore.setState({ apiKeyUpdatedAt: 1 }));

        expect(screen.getByText(`${id}, orphan`)).toBeInTheDocument();

        expect(screen.queryByText(/crossing/u)).not.toBeInTheDocument();
    });

    it("a refused refetch removes cached detail and its management controls", () => {
        controls.error = new Error("Refused");

        renderDetail();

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
