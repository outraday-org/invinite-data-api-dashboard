// @vitest-environment jsdom
import type * as React from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { useRequestPanelStore } from "@/lib/stores/request-panel-store";
import { useSidebarGroupsStore } from "@/lib/stores/sidebar-groups-store";
import { useTickerStore } from "@/lib/stores/ticker-store";
import { Route } from "@/routes/__root";

vi.mock("@tanstack/react-router", () => ({
    createRootRoute: (options: unknown) => ({ options }),
    HeadContent: () => null,
    Link: ({ children, to, ...props }: { children: React.ReactNode; to: string }) => <a href={to} {...props}>{children}</a>,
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

function makeTree() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return (
        <QueryClientProvider client={client}>
            <SidebarProvider>
                <RootLayout />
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

describe("FU3478: full shared RootLayout SSR -> client hydration", () => {
    it("hydrates full unmocked RootLayout without an API key with zero hydration errors", async () => {
        useApiKeyStore.setState({ apiKey: null, apiKeyUpdatedAt: 0, hasHydrated: false });
        useRequestPanelStore.setState({ hasHydrated: false, open: false });
        useSidebarGroupsStore.setState({ hasHydrated: false, open: {} });
        useTickerStore.setState({ hasHydrated: false, recents: [] });

        const ssrHtml = renderToString(makeTree());

        // Simulate browser module-load synchronous rehydration for stores without skipHydration.
        if (!useApiKeyStore.persist.getOptions().skipHydration) await useApiKeyStore.persist.rehydrate();
        if (!useTickerStore.persist.getOptions().skipHydration) await useTickerStore.persist.rehydrate();

        const container = document.createElement("div");
        container.innerHTML = ssrHtml;
        document.body.appendChild(container);

        const hydrationErrors: Array<unknown> = [];
        const consoleError = vi.spyOn(console, "error").mockImplementation((...args) => {
            hydrationErrors.push(args.map(String).join(" "));
        });

        let root: ReturnType<typeof hydrateRoot> | undefined;

        try {
            await act(async () => {
                root = hydrateRoot(container, makeTree(), {
                    onRecoverableError: (error) => {
                        hydrationErrors.push(error instanceof Error ? error.message : String(error));
                    },
                });
            });

            expect(hydrationErrors).toEqual([]);
        }
        finally {
            await act(async () => {
                root?.unmount();
            });
            container.remove();
            consoleError.mockRestore();
        }
    });

    it("hydrates full unmocked RootLayout WITH a stored API key and recents with zero hydration errors", async () => {
        window.localStorage.setItem(
            "invinite-data-api-key",
            JSON.stringify({ state: { apiKey: "invd_test_key", apiKeyUpdatedAt: 1234 }, version: 0 }),
        );
        window.localStorage.setItem(
            "invinite-recents",
            JSON.stringify({
                state: { recents: [{ badge: "Stock", kind: "instrument", label: "AAPL", name: "Apple Inc.", ref: "AAPL" }] },
                version: 0,
            }),
        );

        useApiKeyStore.setState({ apiKey: null, apiKeyUpdatedAt: 0, hasHydrated: false });
        useRequestPanelStore.setState({ hasHydrated: false, open: false });
        useSidebarGroupsStore.setState({ hasHydrated: false, open: {} });
        useTickerStore.setState({ hasHydrated: false, recents: [] });

        const ssrHtml = renderToString(makeTree());

        if (!useApiKeyStore.persist.getOptions().skipHydration) await useApiKeyStore.persist.rehydrate();
        if (!useTickerStore.persist.getOptions().skipHydration) await useTickerStore.persist.rehydrate();

        const container = document.createElement("div");
        container.innerHTML = ssrHtml;
        document.body.appendChild(container);

        const hydrationErrors: Array<unknown> = [];
        const consoleError = vi.spyOn(console, "error").mockImplementation((...args) => {
            hydrationErrors.push(args.map(String).join(" "));
        });

        let root: ReturnType<typeof hydrateRoot> | undefined;

        try {
            await act(async () => {
                root = hydrateRoot(container, makeTree(), {
                    onRecoverableError: (error) => {
                        hydrationErrors.push(error instanceof Error ? error.message : String(error));
                    },
                });
            });

            expect(hydrationErrors).toEqual([]);
        }
        finally {
            await act(async () => {
                root?.unmount();
            });
            container.remove();
            consoleError.mockRestore();
        }
    });
});
