import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";

import type { ScreenDraft } from "@/lib/screen/screen-state";

import { ScreenView } from "@/components/screen/screen-view";
import { PageContainer } from "@/components/ui/page-container";
import { getScreenFieldPage, getScreenMatrixPage, getScreenPage } from "@/lib/api/server-functions-screen";
import { titleHead } from "@/lib/layout";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

const initialDraft: ScreenDraft = {
    basis: "ttm",
    columns: ["is_total_revenue"],
    filters: [{ field: "is_total_revenue", operator: "gt", values: ["0"] }],
    includeDelisted: false,
    maxPeriodAgeMonths: 18,
    sort: "-is_total_revenue",
};

// Keep a valid query on redirect so Netlify cannot restore the invalid tab.
export const screenSearchSchema = z.object({ tab: z.enum(["catalog", "matrix", "screen"]).optional().catch("screen") });

export const Route = createFileRoute("/screen")({
    component: ScreenPage,
    head: () => titleHead("Company screen"),
    validateSearch: screenSearchSchema,
});

function ScreenPage() {
    const { tab } = Route.useSearch();

    const apiKey = useApiKeyStore(state => state.apiKey) ?? undefined;

    const accountRevision = useApiKeyStore(state => state.apiKeyUpdatedAt);

    const hydrated = useApiKeyStore(state => state.hasHydrated);

    return (
        <PageContainer>
            {hydrated
                ? (
                        <ScreenView
                            accountRevision={accountRevision}
                            adapter={{
                                catalog: query => getScreenFieldPage({ data: { apiKey, query } }),
                                request: input => input.operation === "screenCompanies"
                                    ? getScreenPage({ data: { apiKey, body: input.body, query: input.query } })
                                    : getScreenMatrixPage({ data: { apiKey, query: input.query } }),
                            }}
                            companyLink={company => company.ticker
                                ? <Link params={{ ticker: company.ticker }} to="/$ticker">{company.ticker}</Link>
                                : company.cik}
                            initialCompanies="AAPL,AMD"
                            initialDraft={initialDraft}
                            initialTab={tab}
                            key={String(accountRevision) + "/" + (tab ?? "screen")}
                        />
                    )
                : <p role="status">Loading account…</p>}
        </PageContainer>
    );
}
