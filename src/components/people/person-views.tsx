import { Link } from "@tanstack/react-router";

import type { V2ReturnStat, V2ReturnStats } from "@/lib/api/types";

import { PeopleState } from "@/components/people/people-state";
import { Notice } from "@/components/ui/notice";
import { Stat, StatGrid } from "@/components/ui/stat";
import { ApiRequestError } from "@/lib/api/errors";
import { percent } from "@/lib/earnings/labels";
import { DASH, formatNumber } from "@/lib/format";
import { formatReturn } from "@/lib/trades/returns";

import type { TraderKind } from "./trader-link";

/**
 * The state of a failed person read (`GET /v1/politicians/{politician}`, `GET /v1/insiders/{owner}`): a 409
 * `ambiguous_name` lists the people the name fits, each a link to their page (the id replaces the name in the URL); a 404
 * says no person matches; anything else is the plan gate / the API's own words.
 */
export function PersonResolutionState({ error, kind }: { error: unknown; kind: TraderKind }) {
    const noun = kind === "insider" ? "insider" : "politician";

    if (error instanceof ApiRequestError && error.status === 409 && error.code === "ambiguous_name") {
        return (
            <section aria-label={`Several ${noun}s match`} className="flex flex-col gap-3" data-testid="person-candidates">
                <Notice badge="Several matches" title={`This name fits more than one ${noun}: pick one`}>{error.message}</Notice>
                <ul className="flex max-w-xl flex-col divide-y rounded-md border">
                    {error.candidates.map(candidate => (
                        <li key={candidate.id}>
                            {kind === "insider"
                                ? (
                                        <Link className="hover:bg-muted/50 flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2" params={{ owner: candidate.id }} to="/insiders/$owner">
                                            <span className="font-medium">{candidate.name}</span>
                                            <span className="text-muted-foreground text-xs">{candidate.detail ?? candidate.id}</span>
                                        </Link>
                                    )
                                : (
                                        <Link className="hover:bg-muted/50 flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2" params={{ politician: candidate.id }} to="/politicians/$politician">
                                            <span className="font-medium">{candidate.name}</span>
                                            <span className="text-muted-foreground text-xs">{candidate.detail ?? candidate.id}</span>
                                        </Link>
                                    )}
                        </li>
                    ))}
                </ul>
            </section>
        );
    }

    return <PeopleState error={error} notFound={`No ${noun} matches this id or name`} title={`Failed to load the ${noun}`} />;
}

/** The estimated-view banner: politicians' values are ranges, not balances (owner 2026-12-11). */
export function EstimatedNote({ method }: { method: string }) {
    return (
        <p className="text-muted-foreground max-w-[80ch] text-xs" data-testid="estimated-note">
            <strong className="text-foreground font-medium">Estimated from disclosed ranges.</strong>
            {` ${method}`}
        </p>
    );
}

function statText(stat: null | undefined | V2ReturnStat) {
    if (!stat) return DASH;

    const excess = stat.avg_excess === null ? "" : ` · ${formatReturn(stat.avg_excess)} vs SPY`;

    return `${percent(stat.hit_rate, 0)} hit rate${excess}`;
}

/**
 * The return statistics of a person, per side: hit rate and average excess vs SPY from the FILING date, 3 months after
 * (the horizon the directories rank by). A purchase is a hit when it beat SPY, a sale when the stock lagged SPY.
 */
export function ReturnStatsView({ stats }: { stats: V2ReturnStats }) {
    const purchase = stats.purchase.from_filed_date.m3;

    const sale = stats.sale.from_filed_date.m3;

    return (
        <StatGrid>
            <Stat label="Purchases, 3 months from filing" sub={purchase ? `${formatNumber(purchase.trades)} trades` : "No trade with a 3-month value yet"} value={<span title="A purchase is a hit when it beat SPY over the 3 months after the filing date">{statText(purchase)}</span>} />
            <Stat label="Sales, 3 months from filing" sub={sale ? `${formatNumber(sale.trades)} trades` : "No trade with a 3-month value yet"} value={<span title="A sale is a hit when the stock lagged SPY over the 3 months after the filing date">{statText(sale)}</span>} />
        </StatGrid>
    );
}
