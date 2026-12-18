import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";

import type { V2PoliticianDetail } from "@/lib/api/types";

import { ENTRY_TYPES, MarketAlertEntryPoints } from "@/components/alerts/create-alert-button";
import { PersonResolutionState, ReturnStatsView } from "@/components/people/person-views";
import { PoliticianTradeHistory } from "@/components/people/trade-history-views";
import { PerformanceChart } from "@/components/portfolio/performance-chart";
import { PortfolioPanel } from "@/components/portfolio/portfolio-panel";
import { Badge } from "@/components/ui/badge";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat, StatGrid } from "@/components/ui/stat";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listState } from "@/lib/api/list-state";
import { usePolitician, usePoliticianPerformance, usePoliticianPortfolio, usePoliticianTradesInfinite } from "@/lib/api/people-trades-queries";
import { formatDay, formatMoneyCompact, formatNumber } from "@/lib/format";
import { titleHead, WRAPPING_TABS_LIST_CLASS } from "@/lib/layout";
import { IN_PLACE, optionalDay, optionalEnum } from "@/lib/url-state";

const TABS = ["performance", "allocation", "trades"] as const;

/** `?tab=` (default Performance), `?asof=` (the Allocation tab's date). No Changes tab for members (owner 2026-12-11). */
const politicianSearchSchema = z.object({ asof: optionalDay(), tab: optionalEnum(TABS) });

type PoliticianSearch = z.infer<typeof politicianSearchSchema>;

export const Route = createFileRoute("/politicians/$politician")({
    component: PoliticianPage,
    head: () => titleHead("Politician"),
    validateSearch: politicianSearchSchema,
});

export const POLITICIAN_TRADES_PAGE = 50;

/** The header: party, chamber, state / district, in-office state, the return statistics and the portfolio at a glance (pure). */
export function PoliticianProfileView({ detail }: { detail: V2PoliticianDetail }) {
    const term = detail.terms.at(-1);

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
                {detail.party && <Badge variant="secondary">{detail.party}</Badge>}
                <Badge variant="outline"><span className="capitalize">{detail.chamber}</span></Badge>
                <Badge variant="outline">{`${detail.state}${detail.district === null ? "" : `-${detail.district}`}`}</Badge>
                <Badge variant={detail.in_office ? "secondary" : "outline"}>{detail.in_office ? "In office" : "Former member"}</Badge>
                {term && <span className="text-muted-foreground text-xs">{`Latest term ${formatDay(term.start_date)} – ${formatDay(term.end_date)}`}</span>}
            </div>
            <StatGrid>
                <Stat label="Trades, last 12 months" value={formatNumber(detail.stats.trades_12m)} />
                <Stat label="Last filed" value={formatDay(detail.stats.last_filed_at)} />
                <Stat
                    label="Estimated portfolio"
                    sub={detail.portfolio ? `${formatNumber(detail.portfolio.positions)} positions · estimated from disclosed ranges` : undefined}
                    value={detail.portfolio
                        ? `${formatMoneyCompact(detail.portfolio.est_value_min ?? 0)} – ${detail.portfolio.est_value_max === null ? "open-ended" : formatMoneyCompact(detail.portfolio.est_value_max)}`
                        : "—"}
                />
            </StatGrid>
            <ReturnStatsView stats={detail.return_stats} />
            <p className="text-muted-foreground text-xs">Based on public financial disclosures: every trade in Trade history links the report the member filed.</p>
        </div>
    );
}

function PoliticianPage() {
    const { politician: requested } = Route.useParams();

    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = (patch: Partial<PoliticianSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const profile = usePolitician(requested);

    const detail = profile.data;

    // A name in the URL becomes the member's id once the API named the match (`meta.resolved`).
    const resolvedId = detail?.meta.resolved?.id;

    React.useEffect(() => {
        if (resolvedId && resolvedId !== requested) void navigate({ ...IN_PLACE, params: { politician: resolvedId }, search: prev => prev });
    }, [navigate, requested, resolvedId]);

    const id = detail?.id ?? "";

    const tab = search.tab ?? "performance";

    const performance = usePoliticianPerformance(id, tab === "performance");

    const portfolio = usePoliticianPortfolio(id, search.asof, tab === "allocation");

    const trades = usePoliticianTradesInfinite({ enabled: tab === "trades" && id !== "", limit: POLITICIAN_TRADES_PAGE, politician: id });

    if (profile.error) {
        return (
            <PageContainer>
                <PageHeader title="Politician" />
                <PersonResolutionState error={profile.error} kind="politician" />
            </PageContainer>
        );
    }

    return (
        <PageContainer>
            <PageHeader actions={<MarketAlertEntryPoints types={ENTRY_TYPES.politicians} />} title={detail?.name ?? "Politician"} />
            {detail ? <PoliticianProfileView detail={detail} /> : <Skeleton className="h-32 w-full" />}
            {detail && (
                <Tabs className="gap-4" onValueChange={value => onChange({ tab: value === "performance" ? undefined : (value as (typeof TABS)[number]) })} value={tab}>
                    <TabsList aria-label="Politician data" className={WRAPPING_TABS_LIST_CLASS} variant="line">
                        <TabsTrigger value="performance">Performance</TabsTrigger>
                        <TabsTrigger value="allocation">Allocation</TabsTrigger>
                        <TabsTrigger value="trades">Trade history</TabsTrigger>
                    </TabsList>
                    <TabsContent value="performance">
                        {performance.error
                            ? <PersonResolutionState error={performance.error} kind="politician" />
                            : performance.data
                                ? <PerformanceChart estimated={performance.data.estimated} method={performance.data.method} performance={performance.data} />
                                : <Skeleton className="h-64 w-full" />}
                    </TabsContent>
                    <TabsContent value="allocation">
                        <PortfolioPanel asOf={search.asof} error={portfolio.error} isLoading={portfolio.isLoading} kind="politician" onAsOf={asof => onChange({ asof })} portfolio={portfolio.data} />
                    </TabsContent>
                    <TabsContent value="trades">
                        <PoliticianTradeHistory scope={detail.id} state={listState(trades)} />
                    </TabsContent>
                </Tabs>
            )}
        </PageContainer>
    );
}
