import { createFileRoute, Link } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";

import type { V2InsiderChangeKind, V2InsiderDetail, V2InsiderRelationship } from "@/lib/api/types";

import { ENTRY_TYPES, MarketAlertEntryPoints } from "@/components/alerts/create-alert-button";
import { InsiderPositionsPanel } from "@/components/people/insider-positions-panel";
import { PersonResolutionState, ReturnStatsView } from "@/components/people/person-views";
import { InsiderTradeHistory } from "@/components/people/trade-history-views";
import { ChangesList } from "@/components/portfolio/changes-list";
import { PerformanceChart } from "@/components/portfolio/performance-chart";
import { PortfolioPanel } from "@/components/portfolio/portfolio-panel";
import { InsiderSaleNoticesList } from "@/components/sec/ownership-forms-views";
import { SecurityLink } from "@/components/sec/security-link";
import { Badge } from "@/components/ui/badge";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat, StatGrid } from "@/components/ui/stat";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listState } from "@/lib/api/list-state";
import { useInsider, useInsiderPerformance, useInsiderPortfolio, useInsiderPortfolioChangesInfinite } from "@/lib/api/people-trades-queries";
import { useV2InsiderSaleNoticesInfinite, useV2InsiderTradesInfinite } from "@/lib/api/queries";
import { formatDay, formatMoneyCompact, formatNumber, formatShares } from "@/lib/format";
import { titleHead, WRAPPING_TABS_LIST_CLASS } from "@/lib/layout";
import { IN_PLACE, optionalDay, optionalEnum } from "@/lib/url-state";

const TABS = ["allocation", "trades", "changes", "performance", "positions", "sale-notices"] as const;

const CHANGE_KINDS = ["new", "closed", "increased", "decreased", "unchanged"] as const satisfies ReadonlyArray<V2InsiderChangeKind>;

/** `?tab=` (default Allocation), `?asof=` (Allocation's date), `?change=` (Changes' filter). */
const insiderSearchSchema = z.object({ asof: optionalDay(), change: optionalEnum(CHANGE_KINDS), tab: optionalEnum(TABS) });

type InsiderSearch = z.infer<typeof insiderSearchSchema>;

export const Route = createFileRoute("/insiders/$owner")({
    component: InsiderPage,
    head: () => titleHead("Insider"),
    validateSearch: insiderSearchSchema,
});

export const INSIDER_TRADES_PAGE = 50;

/** "Director · CEO (since earlier titles…)": what the insider is to one issuer. */
export function relationshipText(relationship: V2InsiderRelationship): string {
    return [
        relationship.is_officer ? (relationship.officer_title?.trim() || "Officer") : null,
        relationship.is_director ? "Director" : null,
        relationship.is_ten_percent_owner ? "10% owner" : null,
        relationship.other_text?.trim() || null,
    ].filter(Boolean).join(" · ") || "Reporting owner";
}

/** The header: kind, name variants, relationships per issuer, the portfolio at a glance and the return statistics (pure). */
export function InsiderProfileView({ detail }: { detail: V2InsiderDetail }) {
    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{detail.entity_kind === "person" ? "Person" : "Entity"}</Badge>
                {detail.name_variants.length > 1 && <span className="text-muted-foreground text-xs">{`Also filed as ${detail.name_variants.filter(name => name !== detail.name).join(" · ")}`}</span>}
                <Link className="text-muted-foreground ml-auto text-xs underline-offset-4 hover:underline" params={{ cik: String(Number(detail.owner_cik)) }} to="/sec/$cik">SEC filer page</Link>
            </div>
            <StatGrid>
                <Stat label="Issuers" sub={`${formatNumber(detail.active_issuer_count)} current`} value={formatNumber(detail.issuer_count)} />
                <Stat label="First filed" value={formatDay(detail.first_filed_at)} />
                <Stat label="Last filed" value={formatDay(detail.last_filed_at)} />
                <Stat
                    label="Portfolio"
                    sub={detail.portfolio ? `${formatNumber(detail.portfolio.positions)} positions${detail.portfolio.as_of ? ` · ${formatDay(detail.portfolio.as_of)}` : ""}` : undefined}
                    value={detail.portfolio?.value == null ? "—" : formatMoneyCompact(detail.portfolio.value)}
                />
            </StatGrid>
            <section aria-label="Relationships" className="flex flex-col gap-1.5">
                <h3 className="text-muted-foreground text-xs font-medium">Relationship to each issuer</h3>
                <ul className="flex flex-col divide-y rounded-md border">
                    {detail.relationships.map(relationship => (
                        <li className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2" key={relationship.company.cik}>
                            <SecurityLink className="font-medium" security={{ cik: relationship.company.cik, symbol: relationship.company.ticker }}>{relationship.company.name}</SecurityLink>
                            {relationship.company.ticker && <span className="text-muted-foreground text-xs">{relationship.company.ticker}</span>}
                            <span className="text-sm">{relationshipText(relationship)}</span>
                            <Badge variant={relationship.is_active ? "secondary" : "outline"}>{relationship.is_active ? "Current" : "Past"}</Badge>
                            {relationship.latest_shares !== null && <span className="text-muted-foreground text-xs tabular-nums">{`${formatShares(relationship.latest_shares)} shares after the latest report`}</span>}
                        </li>
                    ))}
                </ul>
            </section>
            <ReturnStatsView stats={detail.return_stats} />
        </div>
    );
}

function InsiderPage() {
    const { owner: requested } = Route.useParams();

    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = (patch: Partial<InsiderSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const profile = useInsider(requested);

    const detail = profile.data;

    // A name in the URL becomes the reporting-owner CIK once the API named the match (`meta.resolved`).
    const resolvedId = detail?.meta.resolved?.id;

    React.useEffect(() => {
        if (resolvedId && resolvedId !== requested) void navigate({ ...IN_PLACE, params: { owner: resolvedId }, search: prev => prev });
    }, [navigate, requested, resolvedId]);

    const id = detail?.owner_cik ?? "";

    const tab = search.tab ?? "allocation";

    const portfolio = useInsiderPortfolio(id, search.asof, tab === "allocation");

    const trades = useV2InsiderTradesInfinite({ company: "", limit: INSIDER_TRADES_PAGE, owner: tab === "trades" && id ? id : undefined });

    const changes = useInsiderPortfolioChangesInfinite(id, search.change, tab === "changes");

    const performance = useInsiderPerformance(id, tab === "performance");

    // An insider with one position follows that company: name it ("follows AAPL") from the portfolio's one position.
    const followed = useInsiderPortfolio(id, undefined, tab === "performance" && performance.data?.positions_count === 1);

    const saleNotices = useV2InsiderSaleNoticesInfinite({ limit: 50, owner: tab === "sale-notices" && id ? id : undefined });

    if (profile.error) {
        return (
            <PageContainer>
                <PageHeader title="Insider" />
                <PersonResolutionState error={profile.error} kind="insider" />
            </PageContainer>
        );
    }

    const followedPosition = followed.data?.positions[0];

    return (
        <PageContainer>
            <PageHeader actions={<MarketAlertEntryPoints types={ENTRY_TYPES.insiders} />} title={detail?.name ?? "Insider"} />
            {detail ? <InsiderProfileView detail={detail} /> : <Skeleton className="h-32 w-full" />}
            {detail && (
                <Tabs className="gap-4" onValueChange={value => onChange({ tab: value === "allocation" ? undefined : (value as (typeof TABS)[number]) })} value={tab}>
                    <TabsList aria-label="Insider data" className={WRAPPING_TABS_LIST_CLASS} variant="line">
                        <TabsTrigger value="allocation">Allocation</TabsTrigger>
                        <TabsTrigger value="trades">Trade history</TabsTrigger>
                        <TabsTrigger value="changes">Changes</TabsTrigger>
                        <TabsTrigger value="performance">Performance</TabsTrigger>
                        <TabsTrigger value="positions">Positions</TabsTrigger>
                        <TabsTrigger value="sale-notices">Sale notices</TabsTrigger>
                    </TabsList>
                    <TabsContent value="allocation">
                        <PortfolioPanel asOf={search.asof} error={portfolio.error} isLoading={portfolio.isLoading} kind="insider" onAsOf={asof => onChange({ asof })} portfolio={portfolio.data} />
                    </TabsContent>
                    <TabsContent value="trades">
                        <InsiderTradeHistory scope={detail.owner_cik} state={listState(trades)} />
                    </TabsContent>
                    <TabsContent value="changes">
                        {changes.error && (changes.data?.pages.length ?? 0) === 0
                            ? <PersonResolutionState error={changes.error} kind="insider" />
                            : (
                                    <ChangesList
                                        changes={changes.data?.pages.flatMap(page => page.data) ?? []}
                                        filter={search.change ?? "all"}
                                        hasNextPage={changes.hasNextPage}
                                        isFetchingNextPage={changes.isFetchingNextPage}
                                        isLoading={changes.isLoading}
                                        onFilter={filter => onChange({ change: filter === "all" ? undefined : filter })}
                                        onLoadMore={() => void changes.fetchNextPage()}
                                    />
                                )}
                    </TabsContent>
                    <TabsContent value="performance">
                        {performance.error
                            ? <PersonResolutionState error={performance.error} kind="insider" />
                            : performance.data
                                ? (
                                        <PerformanceChart
                                            estimated={performance.data.estimated}
                                            method={performance.data.method}
                                            note={performance.data.positions_count === 1 && followedPosition ? `Follows ${followedPosition.ticker ?? followedPosition.name}` : undefined}
                                            performance={performance.data}
                                        />
                                    )
                                : <Skeleton className="h-64 w-full" />}
                    </TabsContent>
                    <TabsContent value="positions">
                        <InsiderPositionsPanel enabled={tab === "positions"} owner={id} />
                    </TabsContent>
                    <TabsContent value="sale-notices">
                        <InsiderSaleNoticesList
                            error={saleNotices.error}
                            exportScope={detail.owner_cik}
                            hasNextPage={saleNotices.hasNextPage}
                            isFetchingNextPage={saleNotices.isFetchingNextPage}
                            isLoading={saleNotices.isLoading}
                            onLoadMore={() => void saleNotices.fetchNextPage()}
                            pages={saleNotices.data?.pages ?? []}
                        />
                    </TabsContent>
                </Tabs>
            )}
        </PageContainer>
    );
}
