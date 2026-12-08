// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { Alert } from "@/lib/api/types";
import type * as CatalogLabels from "@/lib/reference/catalog-labels";

import { AlertDetailView } from "@/components/alerts/alert-detail-view";
import { useAlertDetailLabels } from "@/components/alerts/use-alert-detail-labels";
import { fixtureAlert } from "@/lib/alerts/alerts-fixtures";

const metricNames = vi.hoisted(() => vi.fn((_enabled: boolean) => (id: string) => id));

vi.mock("@/lib/reference/catalog-labels", async importOriginal => ({
    ...await importOriginal<typeof CatalogLabels>(),
    useMetricNames: metricNames,
}));

vi.mock("@tanstack/react-router", () => ({ Link: () => null }));

function SavedAlert({ alert }: { alert: Alert }) {
    const labelCode = useAlertDetailLabels(alert);

    return <AlertDetailView alert={alert} busy={false} labelCode={labelCode} onAction={vi.fn()} onEdit={vi.fn()} />;
}

afterEach(() => {
    cleanup();

    vi.clearAllMocks();
});

it.each([
    ["is_total_revenue", "Total Revenue", false],
    ["legacy_metric", "legacy_metric", true],
])("shows the saved rule for %s without rewriting it", (metricId, label, catalogEnabled) => {
    const alert = fixtureAlert("fundamental_metric", {
        condition: { rules: [{ metric_id: metricId, operator: "gt", period_type: "quarterly", value: "1000" }], symbol: "AAPL" },
    });

    render(<QueryClientProvider client={new QueryClient()}><SavedAlert alert={alert} /></QueryClientProvider>);

    expect(screen.getByText(label)).toBeVisible();

    expect(metricNames).toHaveBeenLastCalledWith(catalogEnabled);

    expect(alert.condition.rules[0]?.metric_id).toBe(metricId);
});
