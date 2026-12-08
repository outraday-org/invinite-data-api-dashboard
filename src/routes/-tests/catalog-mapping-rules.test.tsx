// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { CatalogSearch } from "@/routes/catalog";

import { Route } from "@/routes/catalog";

const route = vi.hoisted(() => ({
    navigate: vi.fn(),
    search: vi.fn<() => CatalogSearch>(),
}));

const catalogs = vi.hoisted(() => {
    const idle = () => ({ data: null, error: null, fetchNextPage: vi.fn(), hasNextPage: false, isFetching: false, isFetchingNextPage: false, isFetchNextPageError: false, isLoading: false });

    return { idle, mappingRules: vi.fn(idle), metrics: vi.fn(idle) };
});

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: unknown) => ({ options, useNavigate: () => route.navigate, useSearch: route.search }),
    Link: () => null,
}));

vi.mock("@/lib/api/queries", () => ({
    useAlertTypeCatalogInfinite: catalogs.idle,
    useDividendTypeCatalogInfinite: catalogs.idle,
    useDocumentKindCatalogInfinite: catalogs.idle,
    useEventTypeCatalogInfinite: catalogs.idle,
    useExchangeCatalogInfinite: catalogs.idle,
    useFilingItemCatalogInfinite: catalogs.idle,
    useFormCatalogInfinite: catalogs.idle,
    useHaltReasonCatalogInfinite: catalogs.idle,
    useInsiderTransactionCodeCatalogInfinite: catalogs.idle,
    useKpiCatalogInfinite: catalogs.idle,
    useMappingRulesInfinite: catalogs.mappingRules,
    useMetricCatalogInfinite: catalogs.metrics,
    useNewsKindCatalogInfinite: catalogs.idle,
    useSectionCatalogInfinite: catalogs.idle,
    useSectorCatalogInfinite: catalogs.idle,
}));

afterEach(() => {
    cleanup();

    vi.clearAllMocks();
});

it.each([
    ["is_total_revenue", "Total Revenue"],
    ["is_unknown_metric", "is_unknown_metric"],
])("labels the %s chip without changing the mapping query", (metric, label) => {
    const search = { metric, statement: "income-statement", tab: "mapping-rules" } satisfies CatalogSearch;

    route.search.mockReturnValue(search);

    const CatalogPage = Route.options.component;

    if (!CatalogPage) throw new Error("Catalog page component is missing");

    render(<CatalogPage />);

    expect(screen.getByText(`Metric: ${label}`)).toHaveAttribute("title", metric);

    expect(catalogs.mappingRules).toHaveBeenLastCalledWith({ enabled: true, metricId: [metric], statement: ["income-statement"] });

    expect(catalogs.metrics).toHaveBeenLastCalledWith({ enabled: false, statement: ["income-statement"] });

    fireEvent.click(screen.getByRole("button", { name: `Clear Metric: ${label}` }));

    expect(route.navigate).toHaveBeenCalledWith({ replace: true, resetScroll: false, search: expect.any(Function) });

    expect(route.navigate.mock.lastCall?.[0].search(search)).toEqual({ ...search, metric: undefined });
});
