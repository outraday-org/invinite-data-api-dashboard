import type { ColumnDef } from "@tanstack/react-table";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useId, useState } from "react";

import type { ListState } from "@/lib/api/list-state";
import type { V2FundAdviser, V2FundPosition, V2FundPositionsResponse, V2FundSource, V2FundWeightsResponse } from "@/lib/api/types";

import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { SecurityLink } from "@/components/sec/security-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Copyable } from "@/components/ui/copy-button";
import { DataTable, right } from "@/components/ui/data-table";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import {
    FUND_DIMENSION_LABELS,
    fundBasisNote,
    fundBasisText,
    fundReasonText,
    fundSourceText,
    fundWeightsByDimension,
    POSITION_BASIS_TAGS,
    weightSumText,
} from "@/lib/sec/fund";
import { isV2GenuineEmpty } from "@/lib/sec/readiness";
import { formatNumberEn } from "@/lib/utils";

/**
 * Views of a listed fund's composition (Data API 7.0): its positions (`/v1/funds/{fund}/holdings`) and the sector /
 * country / asset-class weights (`/v1/funds/{fund}/weights`). Every answer names its source and as-of date; pure (state
 * in, markup out). A position links its instrument or issuer (`SecurityLink`). Who holds a security is `holder-views.tsx`.
 */

export const currency = new Intl.NumberFormat("en", { currency: "USD", maximumFractionDigits: 0, style: "currency" });

export const money = (value: null | number | undefined) => (value == null || !Number.isFinite(value) ? "—" : currency.format(value));

export const count = (value: null | number | undefined) => (value == null || !Number.isFinite(value) ? "—" : formatNumberEn(value));

/** `weight_pct` is already percent (7.1 = 7.1 %). */
export const weightText = (value: null | number | undefined) =>
    value == null || !Number.isFinite(value) ? "—" : `${formatNumberEn(value, { maximumFractionDigits: 2 })}%`;

/** The "Issuer file · as of Nov 13, 2026" badge (nothing when the answer names no source). */
export function FundSourceBadge({ asOf, source }: { asOf: null | string | undefined; source: null | undefined | V2FundSource }) {
    const text = fundSourceText(source, asOf);

    if (!text) return null;

    return (
        <Badge data-testid="fund-source-badge" variant={source === "nport" ? "outline" : "secondary"}>
            {text}
        </Badge>
    );
}

/** A classified value with its basis as a short muted tag (the basis in words on hover): "Technology SIC". */
function BasisValue({ basis, value }: { basis: null | string | undefined; value: null | string | undefined }) {
    if (!value) return <span>—</span>;

    const tag = basis ? POSITION_BASIS_TAGS[basis] : undefined;

    return (
        <span className="whitespace-nowrap" title={basis ? fundBasisText(basis) : undefined}>
            {value}
            {tag && <span className="text-muted-foreground ml-1 text-[10px] uppercase">{tag}</span>}
        </span>
    );
}

const COMPOSITION_COLUMNS: Array<ColumnDef<V2FundPosition>> = [
    {
        cell: ({ row }) => (
            <div className="truncate">
                <SecurityLink security={row.original.security}>{row.original.security.name ?? row.original.security.symbol ?? "—"}</SecurityLink>
            </div>
        ),
        header: "Holding",
        id: "name",
    },
    { cell: ({ row }) => (row.original.security.symbol ? <SecurityLink security={row.original.security}>{row.original.security.symbol}</SecurityLink> : "—"), header: "Ticker", id: "symbol" },
    {
        cell: ({ row }) => (row.original.security.cusip
            ? <Copyable className="tabular-nums" label="Copy CUSIP" value={row.original.security.cusip} />
            : "—"),
        header: "CUSIP",
        id: "cusip",
    },
    {
        cell: ({ row }) => (row.original.security.isin
            ? <Copyable className="tabular-nums" label="Copy ISIN" value={row.original.security.isin} />
            : "—"),
        header: "ISIN",
        id: "isin",
    },
    { accessorKey: "asset_class", cell: ({ row }) => row.original.asset_class ?? "—", header: "Asset class" },
    { cell: ({ row }) => <BasisValue basis={row.original.sector_basis} value={row.original.sector} />, header: "Sector", id: "sector" },
    { cell: ({ row }) => <BasisValue basis={row.original.country_basis} value={row.original.country} />, header: "Country", id: "country" },
    {
        accessorKey: "weight_pct",
        cell: ({ row }) => right(weightText(row.original.weight_pct)),
        header: () => <div className="text-right">Weight</div>,
    },
    {
        accessorKey: "market_value_usd",
        cell: ({ row }) => right(money(row.original.market_value_usd)),
        header: () => <div className="text-right">Market value</div>,
    },
    {
        accessorKey: "shares",
        cell: ({ row }) => right(count(row.original.shares)),
        header: () => <div className="text-right">Shares</div>,
    },
];

/** A derivative line's notional exposure (swaps, futures of leveraged / inverse funds; issuer files only). */
const NOTIONAL_COLUMN: ColumnDef<V2FundPosition> = {
    accessorKey: "notional_value_usd",
    cell: ({ row }) => right(money(row.original.notional_value_usd)),
    header: () => <div className="text-right">Notional</div>,
};

/** Only derivative lines carry a notional: the column shows when one row of the answer has one (leveraged / inverse). */
const hasNotional = (rows: ReadonlyArray<V2FundPosition>) => rows.some(row => row.notional_value_usd != null);

/**
 * One fund's composition (`/v1/funds/{fund}/holdings`), largest weight first: the reason of a partial or deliberately
 * empty answer (a single-asset trust is a notice, never an empty table), the rows and "Load more". The source + as-of
 * badge (`FundSourceBadge`) is the page's: the Holdings page shows it in its filter bar beside the as-of picker.
 */
export function FundCompositionList({ exportScope, state }: { exportScope?: string; state: ListState<V2FundPositionsResponse> }) {
    const { error, hasNextPage, isFetchingNextPage, isLoading, onLoadMore, pages } = state;

    if (error && pages.length === 0) return <SecReadinessNotice error={error} title="Failed to load the fund holdings" />;

    const meta = pages.at(0)?.meta;

    const rows = pages.flatMap(page => page.data);

    const reason = fundReasonText(meta?.reason);

    const columns = hasNotional(rows) ? [...COMPOSITION_COLUMNS, NOTIONAL_COLUMN] : COMPOSITION_COLUMNS;

    return (
        <div className="flex flex-col gap-2">
            <SecReadinessNotice coverage={meta?.coverage} />
            {meta?.reason === "single_asset_trust"
                ? (
                        <Notice badge="Single asset" title={reason ?? ""} />
                    )
                : (
                        <>
                            {reason && <div className="text-muted-foreground text-xs">{reason}</div>}
                            <DataTable
                                columns={columns}
                                emptyIsGenuine={isV2GenuineEmpty(meta?.coverage)}
                                emptyText="No positions in this composition."
                                exportConfig={exportScope ? { dataset: "fund-holdings", scope: exportScope } : undefined}
                                hasNextPage={hasNextPage}
                                isFetchingNextPage={isFetchingNextPage}
                                isLoading={isLoading}
                                onLoadMore={onLoadMore}
                                operationId="listFundPositions"
                                rows={rows}
                            />
                        </>
                    )}
            {error ? <SecReadinessNotice error={error} title="Failed to load the fund holdings" /> : null}
        </div>
    );
}

const COLLAPSED_WEIGHT_ROWS = 10;

function FundWeightGroup({ dimension, weights }: ReturnType<typeof fundWeightsByDimension>[number]) {
    const [expanded, setExpanded] = useState(false);

    const rowsId = useId();

    const visibleWeights = expanded ? weights : weights.slice(0, COLLAPSED_WEIGHT_ROWS);

    return (
        <div className="flex flex-col gap-1.5">
            <div className="font-medium">{FUND_DIMENSION_LABELS[dimension]}</div>
            <div className="flex flex-col gap-1.5" id={rowsId}>
                {visibleWeights.map(weight => (
                    // The label and value sit outside (above) the bar: readable whatever the bar's length.
                    <div className="flex flex-col gap-1" key={weight.bucket}>
                        <div className="flex justify-between gap-2">
                            <span className="truncate">{weight.bucket}</span>
                            <span className="tabular-nums">{weightText(weight.weight_pct)}</span>
                        </div>
                        <div className="bg-muted h-1.5 rounded-full">
                            <div className="bg-brand/60 h-1.5 rounded-full" style={{ width: `${Math.max(0, Math.min(100, weight.weight_pct))}%` }} />
                        </div>
                    </div>
                ))}
            </div>
            {weights.length > COLLAPSED_WEIGHT_ROWS && (
                <Button
                    aria-controls={rowsId}
                    aria-expanded={expanded}
                    aria-label={`${expanded ? "Show less" : "Show more"} ${FUND_DIMENSION_LABELS[dimension].toLowerCase()} weights`}
                    className="text-muted-foreground self-start"
                    onClick={() => setExpanded(value => !value)}
                    size="sm"
                    type="button"
                    variant="ghost"
                >
                    {expanded ? "Show less" : "Show more"}
                    {expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
                </Button>
            )}
            <div className="text-muted-foreground text-xs">{`Basis: ${fundBasisNote(weights) ?? "—"}`}</div>
        </div>
    );
}

/**
 * The weights of the same composition (`/v1/funds/{fund}/weights`): one block per dimension, buckets as bars (largest first,
 * "Unclassified" / "Cash and other" shown as buckets), the basis in plain words under each block. Weights that do not
 * add up to 100 % (leveraged / inverse funds) are drawn as stated, never scaled.
 */
export function FundWeightsBlock({ state }: { state: ListState<V2FundWeightsResponse> }) {
    const { error, hasNextPage, isFetchingNextPage, isLoading, onLoadMore, pages } = state;

    if (error && pages.length === 0) return <SecReadinessNotice error={error} title="Failed to load the fund weights" />;

    // Shaped like the bars: three dimension columns.
    if (isLoading && pages.length === 0) {
        return (
            <div aria-busy className="grid gap-x-8 gap-y-6 md:grid-cols-3">
                {[0, 1, 2].map(column => (
                    <div className="flex flex-col gap-2" key={column}>
                        <Skeleton className="h-4 w-24" />
                        {[0, 1, 2, 3].map(row => <Skeleton className="h-6 w-full" key={row} />)}
                    </div>
                ))}
            </div>
        );
    }

    const meta = pages.at(0)?.meta;

    const groups = fundWeightsByDimension(pages.flatMap(page => page.data));

    if (groups.length === 0) {
        // `weights_unavailable` (no weight stated or derivable: TQQQ's issuer file) says why, whatever the coverage.
        const reason = fundReasonText(meta?.reason);

        return (
            <div className="flex flex-col gap-2">
                <SecReadinessNotice coverage={meta?.coverage} />
                {reason
                    ? <div className="text-muted-foreground" data-testid="fund-weights-reason">{reason}</div>
                    : isV2GenuineEmpty(meta?.coverage) && <div className="text-muted-foreground">No weights for this composition.</div>}
            </div>
        );
    }

    const sum = weightSumText(meta);

    return (
        <div className="flex flex-col gap-3" data-testid="fund-weights">
            <SecReadinessNotice coverage={meta?.coverage} />
            {sum && <div className="text-muted-foreground text-xs" data-testid="fund-weight-sum">{sum}</div>}
            {/* One column per dimension while every dimension is shown; a single one takes the width. */}
            <div className={groups.length > 1 ? "grid gap-x-8 gap-y-6 md:grid-cols-3" : "grid max-w-2xl gap-6"}>
                {groups.map((group) => {
                    const first = group.weights[0];

                    const key = [first.fund.fund_key ?? first.fund.symbol, first.as_of, first.source, group.dimension].join(":");

                    return <FundWeightGroup key={key} {...group} />;
                })}
            </div>
            {hasNextPage && (
                <Button className="self-start" disabled={isFetchingNextPage} onClick={onLoadMore} size="sm" type="button" variant="outline">
                    {isFetchingNextPage ? "Loading..." : "More buckets"}
                </Button>
            )}
            {error ? <SecReadinessNotice error={error} title="Failed to load the fund weights" /> : null}
        </div>
    );
}

const ADVISER_ROLE_ORDER = ["Advisor", "Subadvisor"];

/**
 * A fund's advisers and sub-advisers as reported on Form N-CEN (pure): name, role, CRD and LEI (copyable), and whether
 * the adviser is an affiliated person of the fund. Advisers first, then sub-advisers, then the others (terminated …).
 */
export function FundAdvisersView({ advisers }: { advisers: ReadonlyArray<V2FundAdviser> }) {
    const rank = (role: null | string) => {
        const index = ADVISER_ROLE_ORDER.indexOf(role ?? "");

        return index === -1 ? ADVISER_ROLE_ORDER.length : index;
    };

    const sorted = [...advisers].sort((a, b) => rank(a.role) - rank(b.role));

    return (
        <ul className="flex flex-col gap-3 text-sm" data-testid="fund-advisers">
            {sorted.map((adviser, index) => (
                // N-CEN can name an adviser twice (two roles): name + role + index keys the row.
                <li className="flex flex-col gap-1" key={`${adviser.name ?? ""}-${adviser.role ?? ""}-${index}`}>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{adviser.name ?? "—"}</span>
                        {adviser.role && <Badge variant="outline">{adviser.role}</Badge>}
                        {adviser.is_affiliated === true && <Badge title="An affiliated person of the fund" variant="secondary">Affiliated</Badge>}
                        {adviser.is_affiliated === false && <Badge title="Not an affiliated person of the fund" variant="outline">Unaffiliated</Badge>}
                    </div>
                    <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
                        <span className="flex items-center gap-1">
                            CRD
                            {adviser.crd ? <Copyable className="tabular-nums" label="Copy CRD number" value={adviser.crd} /> : " —"}
                        </span>
                        <span className="flex items-center gap-1">
                            LEI
                            {adviser.lei ? <Copyable className="tabular-nums" label="Copy LEI" value={adviser.lei} /> : " —"}
                        </span>
                    </div>
                </li>
            ))}
        </ul>
    );
}
