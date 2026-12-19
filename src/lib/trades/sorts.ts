import type { V2InsidersSort, V2PoliticiansSort } from "@/lib/api/types";

/** Ranking sorts of the two directories: `excess_<horizon>_<basis>` / `hit_rate_<…>` (mean SPY excess, share of good outcomes). */
export const RANKING_HORIZONS = ["m1", "m3", "m6", "y1"] as const;

export const RANKING_BASES = ["filed", "trade"] as const;

type RankingMetric = "excess" | "hit_rate";

type RankingField = `${RankingMetric}_${(typeof RANKING_HORIZONS)[number]}_${(typeof RANKING_BASES)[number]}`;

const rankingFields: ReadonlyArray<RankingField> = (["excess", "hit_rate"] as const).flatMap(metric =>
    RANKING_HORIZONS.flatMap(horizon => RANKING_BASES.map((basis): RankingField => `${metric}_${horizon}_${basis}`)));

const withDescending = <TField extends string>(fields: ReadonlyArray<TField>) => fields.flatMap(field => [field, `-${field}` as const]);

export const POLITICIANS_SORTS: ReadonlyArray<V2PoliticiansSort> = [...withDescending(["name"]), ...withDescending(rankingFields)];

export const INSIDERS_SORTS: ReadonlyArray<V2InsidersSort> = [...withDescending(["name", "last_filed_at"]), ...withDescending(rankingFields)];

/** The directories' "Best timing" ranking (owner 2026-12-11): mean SPY excess 3 months after the filing date, at least 5 trades. */
export const BEST_TIMING_SORT = "-excess_m3_filed" as const satisfies V2InsidersSort & V2PoliticiansSort;

export const BEST_TIMING_MIN_TRADES = 5;

export const isRankingSort = (sort: string | undefined) => Boolean(sort && /^-?(?:excess|hit_rate)_/u.test(sort));

const HORIZON_LABELS: Record<(typeof RANKING_HORIZONS)[number], string> = { m1: "1M", m3: "3M", m6: "6M", y1: "1Y" };

/** "Avg excess vs SPY · 3M from filing" for a ranking sort (`-excess_m3_filed`), else null. */
export function rankingColumnLabel(sort: string | undefined): null | string {
    const match = sort ? /^-?(excess|hit_rate)_(m1|m3|m6|y1)_(filed|trade)$/u.exec(sort) : null;

    if (!match) return null;

    const [, metric, horizon, basis] = match as unknown as [string, "excess" | "hit_rate", (typeof RANKING_HORIZONS)[number], (typeof RANKING_BASES)[number]];

    return `${metric === "excess" ? "Avg excess vs SPY" : "Hit rate"} · ${HORIZON_LABELS[horizon]} from ${basis === "filed" ? "filing" : "trade"}`;
}
