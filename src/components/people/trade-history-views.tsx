import type { ColumnDef } from "@tanstack/react-table";

import * as React from "react";

import type { ListState } from "@/lib/api/list-state";
import type { V2InsiderTrade, V2InsiderTradesResponse, V2PoliticianTrade, V2PoliticianTradesResponse, V2ReturnHorizon } from "@/lib/api/types";

import { returnsAfterColumns } from "@/components/people/returns-cells";
import { TraderLink } from "@/components/people/trader-link";
import { SecurityLink } from "@/components/sec/security-link";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Notice } from "@/components/ui/notice";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { DASH, formatDay, formatMoney, formatShares } from "@/lib/format";
import { INSIDER_KIND_LABELS, insiderCodeText } from "@/lib/sec/ownership";
import { DEFAULT_RETURN_HORIZON, HORIZON_WORDS, insiderStance, politicianStance, RETURN_HORIZONS, SALE_READING_TEXT } from "@/lib/trades/returns";

export const POLITICIAN_SIDE_LABELS: Record<V2PoliticianTrade["side"], string> = { exchange: "Exchange", purchase: "Purchase", sale: "Sale", sale_partial: "Partial sale" };

export const OWNER_LABELS: Record<V2PoliticianTrade["owner"], string> = { dependent: "Dependent", joint: "Joint", self: "Self", spouse: "Spouse", unknown: "Unknown" };

/** The groups' heading: trades are listed by the day they were filed (the order the API sorts by). */
const filedHeading = (day: string) => <span className="text-muted-foreground text-xs font-medium">{`Filed ${formatDay(day)}`}</span>;

/** The horizon selector of a returns table and the note on how a sale reads. */
function HorizonBar({ horizon, onChange }: { horizon: V2ReturnHorizon; onChange: (horizon: V2ReturnHorizon) => void }) {
    return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <SegmentedButtons aria-label="Returns after" onChange={onChange} options={RETURN_HORIZONS} value={horizon} />
            <span className="text-muted-foreground max-w-[80ch] text-xs">{`Returns ${HORIZON_WORDS[horizon]} after the trade. ${SALE_READING_TEXT}`}</span>
        </div>
    );
}

/** Which subject the table leaves to the page around it: a member's page lists assets, a company's page lists members. */
export type PoliticianTradesSubject = "asset" | "politician";

const politicianColumn: ColumnDef<V2PoliticianTrade> = {
    cell: ({ row }) => {
        const { politician } = row.original;

        if (!politician) return DASH;

        return (
            <div className="min-w-0">
                <TraderLink className="font-medium" id={politician.id} kind="politician">{politician.name}</TraderLink>
                <div className="text-muted-foreground truncate text-xs">{[politician.party, politician.chamber === "house" ? "House" : "Senate", politician.state].filter(Boolean).join(" · ")}</div>
            </div>
        );
    },
    header: "Politician",
    id: "politician",
};

function politicianColumns(horizon: V2ReturnHorizon, subject: PoliticianTradesSubject): Array<ColumnDef<V2PoliticianTrade>> {
    return [
        { cell: ({ row }) => formatDay(row.original.transaction_date), header: "Traded", id: "transaction_date" },
        ...(subject === "politician" ? [politicianColumn] : []),
        ...(subject === "politician"
            ? []
            : [{
                cell: ({ row }) => {
                    const { asset } = row.original;

                    return (
                        <div className="min-w-0">
                            <SecurityLink className="font-medium" security={{ cik: asset.company?.cik, symbol: asset.ticker ?? asset.company?.ticker }}>{asset.company?.name ?? asset.name}</SecurityLink>
                            <div className="text-muted-foreground text-xs">{[asset.ticker ?? asset.company?.ticker, asset.type !== "stock" ? asset.type.replaceAll("_", " ") : null].filter(Boolean).join(" · ")}</div>
                        </div>
                    );
                },
                header: "Asset",
                id: "asset",
            } satisfies ColumnDef<V2PoliticianTrade>]),
        { cell: ({ row }) => <Badge variant={row.original.side === "purchase" ? "secondary" : "outline"}>{POLITICIAN_SIDE_LABELS[row.original.side]}</Badge>, header: "Side", id: "side" },
        { cell: ({ row }) => OWNER_LABELS[row.original.owner], header: "Owner", id: "owner" },
        { cell: ({ row }) => <span className="tabular-nums" title="The value range the filing states">{row.original.amount.label}</span>, header: "Amount", id: "amount" },
        { cell: ({ row }) => <span className="tabular-nums" title="Days from the trade to the filing">{`${row.original.filing_lag_days} d`}</span>, header: "Lag", id: "lag" },
        ...returnsAfterColumns<V2PoliticianTrade>({ horizon, horizonWords: HORIZON_WORDS[horizon], returnsOf: row => row.returns_after, stanceOf: row => politicianStance(row.side) }),
        {
            cell: ({ row }) => <a className="underline-offset-4 hover:underline" href={row.original.filing.report_url} rel="noreferrer" target="_blank" title="The disclosure as filed (Periodic Transaction Report)">{row.original.filing.type === "ptr_amendment" ? "PTR/A" : "PTR"}</a>,
            header: "Filing",
            id: "filing",
        },
    ];
}

/** A member's trades, grouped by filing day, with the three return columns at a chosen horizon (pure). */
export function PoliticianTradeHistory({ scope, state, subject = "asset" }: { scope: string; state: ListState<V2PoliticianTradesResponse>; subject?: PoliticianTradesSubject }) {
    const [horizon, setHorizon] = React.useState<V2ReturnHorizon>(DEFAULT_RETURN_HORIZON);

    return (
        <div className="flex flex-col gap-3">
            <p className="text-muted-foreground max-w-[80ch] text-xs">Based on public financial disclosures: each trade links the report the member filed. Amounts are the ranges the filing states.</p>
            <HorizonBar horizon={horizon} onChange={setHorizon} />
            <DataTable
                columns={politicianColumns(horizon, subject)}
                emptyText={subject === "politician" ? "No politician trade of this company is stored." : "No trade of this member is stored."}
                exportConfig={{ dataset: "politician-trades", scope }}
                getRowId={row => row.id}
                groupHeading={filedHeading}
                groupOf={row => row.filed_at}
                hasNextPage={state.hasNextPage}
                isFetchingNextPage={state.isFetchingNextPage}
                isLoading={state.isLoading}
                onLoadMore={state.onLoadMore}
                operationId="listPoliticianTrades"
                rows={state.pages.flatMap(page => page.data)}
            />
            {state.error ? <Notice title="Failed to load the trades">{state.error instanceof Error ? state.error.message : undefined}</Notice> : null}
        </div>
    );
}

function insiderColumns(horizon: V2ReturnHorizon): Array<ColumnDef<V2InsiderTrade>> {
    return [
        { cell: ({ row }) => formatDay(row.original.transaction_date), header: "Traded", id: "transaction_date" },
        {
            cell: ({ row }) => (
                <div className="min-w-0">
                    <SecurityLink className="font-medium" security={{ cik: row.original.cik }}>{`CIK ${Number(row.original.cik)}`}</SecurityLink>
                    <div className="text-muted-foreground truncate text-xs">{row.original.security_title}</div>
                </div>
            ),
            header: "Issuer",
            id: "issuer",
        },
        {
            cell: ({ row }) => (
                <div className="flex items-center gap-1.5">
                    <Badge variant={row.original.kind === "purchase" ? "secondary" : "outline"}>{INSIDER_KIND_LABELS[row.original.kind]}</Badge>
                    <span className="text-muted-foreground text-xs" title={insiderCodeText(row.original.coding_code) ?? undefined}>{row.original.coding_code}</span>
                    {row.original.is_derivative && (row.original.share_class
                        ? <Badge title="A share class filed with the derivative securities" variant="outline">{row.original.share_class}</Badge>
                        : <Badge title="A derivative security (option, RSU, warrant)" variant="outline">Deriv.</Badge>)}
                </div>
            ),
            header: "Transaction",
            id: "kind",
        },
        { cell: ({ row }) => <div className="text-right tabular-nums">{formatShares(row.original.shares)}</div>, header: () => <div className="text-right">Shares</div>, id: "shares" },
        { cell: ({ row }) => <div className="text-right tabular-nums">{row.original.share_price === null ? DASH : formatMoney(row.original.share_price)}</div>, header: () => <div className="text-right">Price</div>, id: "price" },
        { cell: ({ row }) => <div className="text-right tabular-nums">{row.original.total === null ? DASH : formatMoney(row.original.total, { maximumFractionDigits: 0 })}</div>, header: () => <div className="text-right">Value</div>, id: "total" },
        ...returnsAfterColumns<V2InsiderTrade>({ horizon, horizonWords: HORIZON_WORDS[horizon], returnsOf: row => row.returns_after, stanceOf: insiderStance }),
    ];
}

/** An insider's trades (`listInsiderTrades?owner=`), grouped by filing day; returns only for open-market purchases (P) and sales (S), other codes show "—" (pure). */
export function InsiderTradeHistory({ scope, state }: { scope: string; state: ListState<V2InsiderTradesResponse> }) {
    const [horizon, setHorizon] = React.useState<V2ReturnHorizon>(DEFAULT_RETURN_HORIZON);

    return (
        <div className="flex flex-col gap-3">
            <HorizonBar horizon={horizon} onChange={setHorizon} />
            <DataTable
                columns={insiderColumns(horizon)}
                emptyText="No trade of this insider is stored."
                exportConfig={{ dataset: "insider-trades", scope }}
                getRowId={row => row.id}
                groupHeading={filedHeading}
                groupOf={row => row.filed_at.slice(0, 10)}
                hasNextPage={state.hasNextPage}
                isFetchingNextPage={state.isFetchingNextPage}
                isLoading={state.isLoading}
                onLoadMore={state.onLoadMore}
                operationId="listInsiderTrades"
                rows={state.pages.flatMap(page => page.data)}
            />
            {state.error ? <Notice title="Failed to load the trades">{state.error instanceof Error ? state.error.message : undefined}</Notice> : null}
        </div>
    );
}
