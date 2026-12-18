import type { ColumnDef } from "@tanstack/react-table";

import type { V2PortfolioPosition } from "@/lib/api/types";

import { SecurityLink } from "@/components/sec/security-link";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { percent } from "@/lib/earnings/labels";
import { DASH, formatMoney, formatMoneyCompact, formatShares } from "@/lib/format";

/** The wording of an estimated view (politicians): the filed ranges are all the disclosure states. */
export const ESTIMATED_TEXT = "Estimated from disclosed ranges";

/** A position's value: the priced value, else (a politician's disclosed bracket) "$1,001 – $15,000", else "—". */
export function positionValueText(position: Pick<V2PortfolioPosition, "priced" | "value" | "value_high" | "value_low">): string {
    if (position.value !== null && position.priced) return formatMoneyCompact(position.value);

    if (position.value_low !== null) {
        return position.value_high === null ? `${formatMoneyCompact(position.value_low)}+` : `${formatMoneyCompact(position.value_low)} – ${formatMoneyCompact(position.value_high)}`;
    }

    return position.value === null ? DASH : `≈ ${formatMoneyCompact(position.value)}`;
}

const columns = (estimated: boolean): Array<ColumnDef<V2PortfolioPosition>> => [
    {
        cell: ({ row }) => (
            <div className="min-w-0">
                <SecurityLink className="font-medium" security={{ cik: row.original.company?.cik, symbol: row.original.ticker }}>{row.original.name}</SecurityLink>
                {row.original.ticker && <span className="text-muted-foreground ml-2 text-xs">{row.original.ticker}</span>}
            </div>
        ),
        header: "Position",
        id: "name",
    },
    { cell: ({ row }) => <Badge variant="outline">{row.original.sector}</Badge>, header: "Sector", id: "sector" },
    {
        cell: ({ row }) => <div className="text-right tabular-nums" title={estimated ? "Estimated units" : undefined}>{row.original.shares === null ? DASH : formatShares(row.original.shares)}</div>,
        header: () => <div className="text-right">{estimated ? "Est. shares" : "Shares"}</div>,
        id: "shares",
    },
    {
        cell: ({ row }) => (
            <div className="text-right tabular-nums" title={row.original.priced ? formatMoney(row.original.value, { maximumFractionDigits: 0 }) : estimated ? ESTIMATED_TEXT : "No close to value it"}>
                {positionValueText(row.original)}
            </div>
        ),
        header: () => <div className="text-right">{estimated ? "Est. value" : "Value"}</div>,
        id: "value",
    },
    {
        cell: ({ row }) => {
            const weight = row.original.weight;

            return (
                <div className="flex min-w-24 items-center justify-end gap-2">
                    {weight !== null && <div aria-hidden className="bg-muted h-1.5 w-16 overflow-hidden rounded-full"><div className="h-full rounded-full" style={{ background: "var(--series-1)", width: `${Math.min(100, weight * 100)}%` }} /></div>}
                    <span className="w-12 text-right tabular-nums">{percent(weight)}</span>
                </div>
            );
        },
        header: () => <div className="text-right">Weight</div>,
        id: "weight",
    },
];

/** The portfolio's positions with weights and a bar; `estimated` says the values are ranges, not balances. */
export function PositionsList({ estimated, isLoading, positions }: { estimated: boolean; isLoading: boolean; positions: ReadonlyArray<V2PortfolioPosition> }) {
    return (
        <DataTable
            columns={columns(estimated)}
            emptyText="No positions at this date."
            isLoading={isLoading}
            rows={[...positions]}
        />
    );
}
