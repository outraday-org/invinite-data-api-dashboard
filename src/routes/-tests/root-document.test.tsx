// @vitest-environment jsdom
import type * as React from "react";

import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { THEME_SCRIPT } from "@/lib/theme";

import { Route } from "../__root";

vi.mock("@tanstack/react-router", async importOriginal => ({
    ...(await importOriginal<Record<string, unknown>>()),
    createRootRoute: (options: Record<string, unknown>) => ({ options }),
    HeadContent: () => (
        <>
            <meta charSet="utf-8" />
            <title>Invinite Data</title>
        </>
    ),
    Scripts: () => null,
}));

vi.mock("@tanstack/react-devtools", () => ({ TanStackDevtools: () => null }));

it("hydrates although Netlify writes a line break and a comment into <head>; the theme is set before the page's content", async () => {
    vi.stubGlobal("matchMedia", () => ({ addEventListener: vi.fn(), matches: false, removeEventListener: vi.fn() }));

    const { shellComponent: Document } = Route.options as unknown as { shellComponent: React.ComponentType<{ children: React.ReactNode }> };

    const page = <Document><main>Page</main></Document>;

    const served = renderToString(page).replace("<meta charSet=\"utf-8\"/>", tag => `${tag}\n<!-- This site is hosted on Netlify. -->`);

    expect(served).toContain("hosted on Netlify");

    expect(served.indexOf(THEME_SCRIPT)).toBeGreaterThan(-1);

    expect(served.indexOf(THEME_SCRIPT)).toBeLessThan(served.indexOf("<main>"));

    document.open();

    document.write(`<!DOCTYPE html>${served}`);

    document.close();

    const onRecoverableError = vi.fn();

    const root = await act(() => hydrateRoot(document, page, { onRecoverableError }));

    expect(onRecoverableError).not.toHaveBeenCalled();

    act(() => root.unmount());
});
