// @vitest-environment jsdom
import type * as React from "react";

import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAlertActions } from "@/components/alerts/use-alert-actions";
import { ALERT_PRICE } from "@/lib/alerts/alerts-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { Route } from "@/routes/alerts/$id";

const controls = vi.hoisted(() => ({
    error: null as Error | null,
    events: vi.fn(),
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

vi.mock("@/lib/api/queries", () => ({
    ALERT_QUERY_KEYS: { alert: [], events: [], list: [] },
    ALERT_USER_QUERY_KEYS: { users: [] },
    useAlert: () => {
        controls.read();

        return { data: ALERT_PRICE, error: controls.error };
    },
    useAlertEventsForAlertInfinite: () => {
        controls.events();

        return {};
    },
}));

vi.mock("@/lib/api/mutations", () => ({ useApiMutation: () => ({ mutateAsync: controls.run }) }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

beforeEach(() => {
    useApiKeyStore.setState({ apiKeyUpdatedAt: 0 });

    controls.error = null;

    vi.clearAllMocks();
});

afterEach(cleanup);

const Page = Route.options.component!;

describe("standalone alert parity", () => {
    it("detail reads the alert only and links to its filtered dedicated log", () => {
        const { container } = render(<Page />);

        expect(controls.read).toHaveBeenCalled();

        expect(controls.events).not.toHaveBeenCalled();

        expect(screen.getByRole("link", { name: "View event log" })).toHaveAttribute("href", `/alerts/events?alert_id=${ALERT_PRICE.id}`);

        expect(container.querySelector("pre, code, .font-mono")).toBeNull();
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
