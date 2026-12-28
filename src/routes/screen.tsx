import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";

import type { ScreenDraft } from "@/lib/screen/screen-state";

import { DEFAULT_API_BASE_URL } from "@/components/api/request-panel";
import { ScreenView } from "@/components/screen/screen-view";
import { PageContainer } from "@/components/ui/page-container";
import { useApiBaseUrl } from "@/lib/api/queries";
import { getScreenFieldPage, getScreenMatrixPage, getScreenPage } from "@/lib/api/server-functions-screen";
import { titleHead } from "@/lib/layout";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { IN_PLACE, optionalDay } from "@/lib/url-state";

const initialDraft: ScreenDraft = {
    basis: "ttm",
    columns: [{ field: "is_total_revenue", id: "col-initial-revenue" }],
    filters: [{ field: "is_total_revenue", operator: "gt", values: ["0"] }],
    includeDelisted: false,
    maxPeriodAgeMonths: 18,
    sort: { direction: "desc", field: "is_total_revenue" },
};

// Keep a valid query on redirect so Netlify cannot restore the invalid tab.
export const screenSearchSchema = z.object({
    asOf: optionalDay(),
    tab: z.enum(["catalog", "matrix", "screen"]).optional().catch("screen"),
});

export const Route = createFileRoute("/screen")({
    component: ScreenPage,
    head: () => titleHead("Company screen"),
    validateSearch: screenSearchSchema,
});

function ScreenPage() {
    const { asOf, tab } = Route.useSearch();

    const navigate = Route.useNavigate();

    const apiKey = useApiKeyStore(state => state.apiKey) ?? undefined;

    const apiBaseUrl = useApiBaseUrl() ?? DEFAULT_API_BASE_URL;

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
                            apiBaseUrl={apiBaseUrl}
                            asOf={asOf}
                            companyLink={company => company.ticker
                                ? <Link params={{ ticker: company.ticker }} to="/$ticker">{company.ticker}</Link>
                                : company.cik}
                            initialCompanies="AAPL,AMD"
                            initialDraft={initialDraft}
                            key={accountRevision}
                            onAsOfChange={day => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, asOf: day }) })}
                            onOpenExports={search => void navigate({ search, to: "/sec/datasets" })}
                            onTabChange={value => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, tab: value === "screen" ? undefined : value }) })}
                            tab={tab ?? "screen"}
                        />
                    )
                : <p role="status">Loading account…</p>}
        </PageContainer>
    );
}
