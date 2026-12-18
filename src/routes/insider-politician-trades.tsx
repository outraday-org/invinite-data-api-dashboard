import type { ColumnDef } from "@tanstack/react-table";

import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";

import type { V2InsiderTrade, V2PoliticianTrade } from "@/lib/api/types";
import type { LiveTradesStop } from "@/lib/live/use-live-trades";
import type { FeedTrade } from "@/lib/trades/feed";
import type { FeedSide, TradesFeedSearch } from "@/lib/trades/feed-search";

import { ENTRY_TYPES, MarketAlertEntryPoints } from "@/components/alerts/create-alert-button";
import { LiveStopNotice, LiveToggle } from "@/components/live/live-toggle";
import { POLITICIAN_SIDE_LABELS } from "@/components/people/trade-history-views";
import { TraderLink } from "@/components/people/trader-link";
import { CompanyFilter } from "@/components/search/company-filter";
import { SecurityLink } from "@/components/sec/security-link";
import { Badge } from "@/components/ui/badge";
import { TIER_BADGE_LABELS } from "@/components/ui/credit-hint";
import { DataTable } from "@/components/ui/data-table";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { Notice } from "@/components/ui/notice";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { STREAM_TIER } from "@/lib/api/operations.gen";
import { joinCompanyList, parseCompanyList } from "@/lib/company-list";
import { DASH, formatDay, formatMoney, formatShares } from "@/lib/format";
import { titleHead, WRAPPING_TABS_LIST_CLASS } from "@/lib/layout";
import { liveOn, liveParam, useLiveDefault } from "@/lib/live/live-default";
import { insiderCodeText } from "@/lib/sec/ownership";
import { feedKey } from "@/lib/trades/feed";
import { feedTabOf, sideOptionsFor, tradesFeedSearchSchema } from "@/lib/trades/feed-search";
import { useTradesFeed } from "@/lib/trades/use-trades-feed";
import { IN_PLACE } from "@/lib/url-state";

export const Route = createFileRoute("/insider-politician-trades")({
    component: TradesFeedPage,
    head: () => titleHead("Insider & politician trades"),
    validateSearch: tradesFeedSearchSchema,
});

const LIVE_TRADES_PLAN_NOTE = `The live trades feed needs the ${TIER_BADGE_LABELS[STREAM_TIER]} plan; the list below still works.`;

const CHAMBER_OPTIONS = [{ label: "Both chambers", value: "all" }, { label: "House", value: "house" }, { label: "Senate", value: "senate" }] as const;

const INSIDER_SIDE_LABELS: Record<V2InsiderTrade["side"], string> = { buy: "Buy", sell: "Sell" };

function insiderRole(trade: V2InsiderTrade) {
    return [
        trade.reporting_person_is_officer ? (trade.reporting_person_officer_title?.trim() || "Officer") : null,
        trade.reporting_person_is_director ? "Director" : null,
        trade.reporting_person_is_ten_percent_owner ? "10% owner" : null,
    ].filter(Boolean).join(" · ") || "Insider";
}

function politicianPlace(politician: NonNullable<V2PoliticianTrade["politician"]>) {
    return [politician.party, politician.chamber === "house" ? "House" : "Senate", `${politician.state}${politician.district === null ? "" : `-${politician.district}`}`].filter(Boolean).join(" · ");
}

/** The feed's columns: who, the issuer or asset, the side and the size; the row's kind is a badge (pure). */
export const FEED_COLUMNS: Array<ColumnDef<FeedTrade>> = [
    {
        cell: ({ row }) => <span title={row.original.row.filed_at}>{formatDay(row.original.row.filed_at)}</span>,
        header: "Filed",
        id: "filed_at",
    },
    {
        cell: ({ row }) => {
            const trade = row.original;

            if (trade.kind === "insider") {
                return (
                    <div className="min-w-0">
                        <TraderLink className="font-medium" id={trade.row.owner_cik} kind="insider">{trade.row.reporting_person_name}</TraderLink>
                        <div className="text-muted-foreground truncate text-xs">{insiderRole(trade.row)}</div>
                    </div>
                );
            }

            const politician = trade.row.politician;

            return (
                <div className="min-w-0">
                    {politician ? <TraderLink className="font-medium" id={politician.id} kind="politician">{politician.name}</TraderLink> : <span>—</span>}
                    {politician && <div className="text-muted-foreground truncate text-xs">{politicianPlace(politician)}</div>}
                </div>
            );
        },
        header: "Person",
        id: "person",
    },
    {
        cell: ({ row }) => <Badge variant={row.original.kind === "insider" ? "outline" : "secondary"}>{row.original.kind === "insider" ? "Insider" : "Politician"}</Badge>,
        header: "Type",
        id: "kind",
    },
    {
        cell: ({ row }) => {
            const trade = row.original;

            if (trade.kind === "insider") {
                return (
                    <div className="min-w-0">
                        <SecurityLink className="font-medium" security={{ cik: trade.row.cik }}>{`CIK ${Number(trade.row.cik)}`}</SecurityLink>
                        <div className="text-muted-foreground truncate text-xs">{trade.row.security_title}</div>
                    </div>
                );
            }

            const { asset } = trade.row;

            return (
                <div className="min-w-0">
                    <SecurityLink className="font-medium" security={{ cik: asset.company?.cik, symbol: asset.ticker ?? asset.company?.ticker }}>{asset.company?.name ?? asset.name}</SecurityLink>
                    <div className="text-muted-foreground truncate text-xs">{asset.ticker ?? asset.company?.ticker ?? asset.type.replaceAll("_", " ")}</div>
                </div>
            );
        },
        header: "Company / asset",
        id: "subject",
    },
    {
        cell: ({ row }) => {
            const trade = row.original;

            return trade.kind === "insider"
                ? (
                        <div className="flex items-center gap-1.5">
                            <Badge variant={trade.row.side === "buy" ? "secondary" : "outline"}>{INSIDER_SIDE_LABELS[trade.row.side]}</Badge>
                            <span className="text-muted-foreground text-xs" title={insiderCodeText(trade.row.coding_code) ?? undefined}>{trade.row.coding_code}</span>
                        </div>
                    )
                : <Badge variant={trade.row.side === "purchase" ? "secondary" : "outline"}>{POLITICIAN_SIDE_LABELS[trade.row.side]}</Badge>;
        },
        header: "Side",
        id: "side",
    },
    {
        cell: ({ row }) => {
            const trade = row.original;

            if (trade.kind === "politician") return <span className="tabular-nums" title="The value range the filing states">{trade.row.amount.label}</span>;

            return (
                <div className="text-right tabular-nums">
                    <div>{trade.row.total === null ? DASH : formatMoney(trade.row.total, { maximumFractionDigits: 0 })}</div>
                    <div className="text-muted-foreground text-xs">{`${formatShares(trade.row.shares)} sh`}</div>
                </div>
            );
        },
        header: "Size",
        id: "size",
    },
];

/** The feed table (pure): merged rows newest first, live rows marked, "Load more", export. */
export function TradesFeedTable({ hasNextPage, hiddenCount, isFetchingNextPage, isLoading, liveIds, onLoadMore, rows }: {
    hasNextPage: boolean;
    hiddenCount: number;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    liveIds: ReadonlySet<string>;
    onLoadMore: () => void;
    rows: ReadonlyArray<FeedTrade>;
}) {
    return (
        <DataTable
            columns={FEED_COLUMNS}
            emptyText="No trade matches these filters."
            exportConfig={{ dataset: "trades-feed", scope: "feed" }}
            getRowId={feedKey}
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            isLoading={isLoading}
            onLoadMore={onLoadMore}
            rowClassName={row => (liveIds.has(feedKey(row)) ? "row-arrive" : undefined)}
            rows={[...rows]}
            toolbarMeta={hiddenCount > 0 ? <span title="Rows older than the page both sources have read stay hidden until the next page loads">{`${hiddenCount} older rows load with the next page`}</span> : undefined}
        />
    );
}

function TradesFeedPage() {
    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = (patch: Partial<TradesFeedSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const tab = feedTabOf(search);

    const [stop, setStop] = React.useState<LiveTradesStop | null>(null);

    // Live is on by default when the key's plan reaches the stream (`useLiveDefault`); below it the page is the REST feed.
    const liveByDefault = useLiveDefault();

    const live = liveByDefault && liveOn(search.live, liveByDefault);

    const onLiveStop = (reason: LiveTradesStop) => {
        setStop(reason);

        void navigate({ replace: true, resetScroll: false, search: prev => ({ ...prev, live: liveParam(false, liveByDefault) }) });
    };

    const feed = useTradesFeed({ live, onLiveStop, search });

    const sideOptions = [...sideOptionsFor(tab)];

    const activeCount = [search.company, search.side, tab === "insiders" ? undefined : search.chamber].filter(Boolean).length;

    return (
        <PageContainer>
            <PageHeader
                actions={(
                    <div className="flex flex-wrap items-center gap-2">
                        <MarketAlertEntryPoints types={[...ENTRY_TYPES.insiders, ...ENTRY_TYPES.politicians]} />
                        {liveByDefault && (
                            <LiveToggle
                                listening="Listening for new trades"
                                live={live}
                                mode={feed.liveMode}
                                onChange={(on) => {
                                    setStop(null);

                                    onChange({ live: liveParam(on, liveByDefault) });
                                }}
                            />
                        )}
                    </div>
                )}
                description="The newest trades of company insiders (Forms 3, 4 and 5) and of members of Congress (STOCK Act reports), by the day they were filed."
                title="Insider & politician trades"
            />
            <Tabs className="gap-4" onValueChange={value => onChange({ side: undefined, tab: value === "all" ? undefined : (value as "insiders" | "politicians") })} value={tab}>
                <TabsList aria-label="Trades" className={WRAPPING_TABS_LIST_CLASS} variant="line">
                    <TabsTrigger value="all">All</TabsTrigger>
                    <TabsTrigger value="insiders">Insiders</TabsTrigger>
                    <TabsTrigger value="politicians">Politicians</TabsTrigger>
                </TabsList>
            </Tabs>
            <FilterBar activeCount={activeCount} onReset={() => onChange({ chamber: undefined, company: undefined, side: undefined })}>
                <FilterField label="Companies" span={2}>
                    {id => <CompanyFilter id={id} onChange={companies => onChange({ company: joinCompanyList(companies) })} placeholder="Every company" value={parseCompanyList(search.company)} />}
                </FilterField>
                <FilterField label="Side">
                    {id => <FilterSelect aria-label="Side" className="w-full" id={id} onValueChange={(value: "all" | FeedSide) => onChange({ side: value === "all" ? undefined : value })} options={sideOptions} value={search.side ?? "all"} />}
                </FilterField>
                {tab !== "insiders" && (
                    <FilterField label="Chamber">
                        {id => <FilterSelect aria-label="Chamber" className="w-full" id={id} onValueChange={value => onChange({ chamber: value === "all" ? undefined : value })} options={[...CHAMBER_OPTIONS]} value={search.chamber ?? "all"} />}
                    </FilterField>
                )}
            </FilterBar>
            {stop && <LiveStopNotice planNote={LIVE_TRADES_PLAN_NOTE} stop={stop} />}
            {tab === "all" && search.chamber && <Notice title="The chamber filter narrows the politician trades only" />}
            <TradesFeedTable
                hasNextPage={feed.hasNextPage}
                hiddenCount={feed.hiddenCount}
                isFetchingNextPage={feed.isFetchingNextPage}
                isLoading={feed.isLoading}
                liveIds={feed.liveIds}
                onLoadMore={feed.onLoadMore}
                rows={feed.rows}
            />
        </PageContainer>
    );
}
