// @vitest-environment jsdom
import type * as React from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiKeyDialogButton } from "@/components/api-key/api-key-dialog";
import { ApiKeyInlineField } from "@/components/api-key/api-key-inline";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { useRequestPanelStore } from "@/lib/stores/request-panel-store";
import { useSidebarGroupsStore } from "@/lib/stores/sidebar-groups-store";
import { useTickerStore } from "@/lib/stores/ticker-store";
import { Route } from "@/routes/__root";

vi.mock("@tanstack/react-router", () => ({
    createRootRoute: (options: unknown) => ({ options }),
    HeadContent: () => null,
    Link: ({ activeOptions: _activeOptions, children, to, ...props }: { activeOptions?: unknown; children: React.ReactNode; to: string }) => <a href={to} {...props}>{children}</a>,
    Outlet: () => <h1>Page</h1>,
    Scripts: () => null,
    useNavigate: () => vi.fn(),
    useParams: () => ({ eventId: "7f0c1c1e-8a7b-4c39-9a5e-0b7e3c1d2a10", ticker: "AAPL" }),
    useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) =>
        select({ location: { pathname: "/AAPL/earnings-calls/7f0c1c1e-8a7b-4c39-9a5e-0b7e3c1d2a10" } }),
}));

vi.mock("@tanstack/react-devtools", () => ({ TanStackDevtools: () => null }));

vi.mock("@tanstack/react-router-devtools", () => ({ TanStackRouterDevtoolsPanel: () => null }));

const RootLayout = (Route as unknown as { options: { component: () => React.ReactNode } }).options.component;

function makeRootTree() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return (
        <QueryClientProvider client={client}>
            <SidebarProvider>
                <RootLayout />
                <Toaster />
            </SidebarProvider>
        </QueryClientProvider>
    );
}

beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
        addEventListener: vi.fn(),
        matches: false,
        media: query,
        removeEventListener: vi.fn(),
    }));

    window.localStorage.clear();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("FU3478: shared layout SSR -> client hydration", () => {
    it("hydrates RootLayout and Toaster without an API key with zero hydration errors", () => {
        useApiKeyStore.setState({ apiKey: null, apiKeyUpdatedAt: 0, hasHydrated: false });

        useRequestPanelStore.setState({ hasHydrated: false, open: false });

        useSidebarGroupsStore.setState({ hasHydrated: false, open: {} });

        useTickerStore.setState({ hasHydrated: false, recents: [] });

        const ssrHtml = renderToString(makeRootTree());

        const container = document.createElement("div");

        container.innerHTML = ssrHtml;

        document.body.append(container);

        const errors: Array<string> = [];

        const consoleError = vi.spyOn(console, "error").mockImplementation((...args) => {
            errors.push(args.map(String).join(" "));
        });

        let root: ReturnType<typeof hydrateRoot> | undefined;

        try {
            act(() => {
                root = hydrateRoot(container, makeRootTree(), {
                    onRecoverableError: (error) => {
                        errors.push(error instanceof Error ? error.message : String(error));
                    },
                });
            });

            expect(errors).toEqual([]);
        }
        finally {
            act(() => {
                root?.unmount();
            });

            container.remove();

            consoleError.mockRestore();
        }
    });

    it("hydrates ApiKeyInlineField and ApiKeyDialogButton without an API key with zero hydration errors", () => {
        useApiKeyStore.setState({ apiKey: null, apiKeyUpdatedAt: 0, hasHydrated: false });

        const renderTree = () => (
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <ApiKeyInlineField />
                <ApiKeyDialogButton />
            </QueryClientProvider>
        );

        const ssrHtml = renderToString(renderTree());

        const container = document.createElement("div");

        container.innerHTML = ssrHtml;

        document.body.append(container);

        const errors: Array<string> = [];

        const consoleError = vi.spyOn(console, "error").mockImplementation((...args) => {
            errors.push(args.map(String).join(" "));
        });

        let root: ReturnType<typeof hydrateRoot> | undefined;

        try {
            act(() => {
                root = hydrateRoot(container, renderTree(), {
                    onRecoverableError: (error) => {
                        errors.push(error instanceof Error ? error.message : String(error));
                    },
                });
            });

            expect(errors).toEqual([]);
        }
        finally {
            act(() => {
                root?.unmount();
            });

            container.remove();

            consoleError.mockRestore();
        }
    });
});
