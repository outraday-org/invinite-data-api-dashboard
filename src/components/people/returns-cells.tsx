import type { ColumnDef } from "@tanstack/react-table";

import type { V2ReturnHorizon, V2ReturnsAfter } from "@/lib/api/types";
import type { ReturnTone, TradeStance } from "@/lib/trades/returns";

import { DASH } from "@/lib/format";
import { formatReturn, returnsAt, returnTone, SALE_READING_TEXT } from "@/lib/trades/returns";
import { cn } from "@/lib/utils";

const TONE_CLASS: Record<ReturnTone, string> = {
    bad: "text-red-600 dark:text-red-400",
    flat: "text-muted-foreground",
    good: "text-emerald-600 dark:text-emerald-400",
};

/**
 * One return of a trade row (`returns_after`): "+4.2%" green for a good outcome, red for a bad one, "—" when there is
 * none yet (the horizon has not passed, a close is missing) or the row has no reading (an insider code other than P / S).
 * The tooltip says what the number is, and for a sale that a falling price is the green one.
 */
export function ReturnCell({ stance, title, value }: { stance: null | TradeStance; title: string; value: null | number | undefined }) {
    const tone = returnTone(value, stance);

    if (tone === null) return <span className="text-muted-foreground" title={stance === null ? "Returns are shown for purchases and sales only" : title}>{DASH}</span>;

    return (
        <span className={cn("tabular-nums", TONE_CLASS[tone])} title={`${title}${stance === "sale" ? ` ${SALE_READING_TEXT}` : ""}`}>
            {formatReturn(value)}
        </span>
    );
}

/** The three return columns of a trade table at one horizon: from the trade date, from the filing date, and vs SPY from the filing date. */
export function returnsAfterColumns<TRow>({ horizon, horizonWords, returnsOf, stanceOf }: {
    horizon: V2ReturnHorizon;
    horizonWords: string;
    returnsOf: (row: TRow) => null | undefined | V2ReturnsAfter;
    stanceOf: (row: TRow) => null | TradeStance;
}): Array<ColumnDef<TRow>> {
    const right = (text: string) => <div className="text-right">{text}</div>;

    return [
        {
            cell: ({ row }) => <div className="text-right"><ReturnCell stance={stanceOf(row.original)} title={`Price return ${horizonWords} after the trade date.`} value={returnsAt(returnsOf(row.original), horizon).fromTrade} /></div>,
            header: () => right("From trade date"),
            id: "return_from_trade",
        },
        {
            cell: ({ row }) => <div className="text-right"><ReturnCell stance={stanceOf(row.original)} title={`Price return ${horizonWords} after the filing date, the day the trade became public.`} value={returnsAt(returnsOf(row.original), horizon).fromFiled} /></div>,
            header: () => right("From filing date"),
            id: "return_from_filed",
        },
        {
            cell: ({ row }) => {
                const at = returnsAt(returnsOf(row.original), horizon);

                return (
                    <div className="text-right">
                        <ReturnCell
                            stance={stanceOf(row.original)}
                            title={`Return minus SPY's ${horizonWords} after the filing date${at.excessTrade === null ? "" : ` (from the trade date: ${formatReturn(at.excessTrade)})`}.`}
                            value={at.excessFiled}
                        />
                    </div>
                );
            },
            header: () => <div className="text-right" title={SALE_READING_TEXT}>vs SPY</div>,
            id: "return_vs_spy",
        },
    ];
}
