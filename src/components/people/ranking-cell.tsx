import type { V2Insider } from "@/lib/api/types";

import { percent } from "@/lib/earnings/labels";
import { DASH, formatNumber } from "@/lib/format";
import { formatReturn } from "@/lib/trades/returns";

/** The value a ranked directory was sorted by (`ranking`: the sort, the value, the trades behind it), right-aligned. */
export function RankingCell({ ranking }: { ranking: null | undefined | V2Insider["ranking"] }) {
    if (!ranking || ranking.value === null) return <div className="text-muted-foreground text-right">{DASH}</div>;

    const text = ranking.sort.includes("hit_rate") ? percent(ranking.value, 0) : formatReturn(ranking.value);

    return (
        <div className="text-right tabular-nums">
            <span className="font-medium">{text}</span>
            <span className="text-muted-foreground ml-2 text-xs">{`${formatNumber(ranking.trades)} trades`}</span>
        </div>
    );
}
