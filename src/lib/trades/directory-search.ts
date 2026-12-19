import { z } from "zod";

import type { V2InsiderRoleFilter, V2PoliticianChamber } from "@/lib/api/types";

import { optionalEnum, optionalFlag, optionalText } from "@/lib/url-state";

import { BEST_TIMING_MIN_TRADES, BEST_TIMING_SORT } from "./sorts";

/** `?q=` (name, at least 2 characters), `?chamber=&party=&state=`, `?ranking=best` ("Best timing": excess vs SPY 3 months from filing, ≥ 5 trades). */
export const politiciansSearchSchema = z.object({
    chamber: optionalEnum(["house", "senate"] as const satisfies ReadonlyArray<V2PoliticianChamber>),
    inOffice: optionalFlag(),
    party: optionalText(60),
    q: optionalText(100, 2),
    ranking: optionalEnum(["best"]),
    state: optionalText(2, 2),
});

export type PoliticiansSearch = z.infer<typeof politiciansSearchSchema>;

/** `?q=` (name), `?role=&active=&kind=`, `?ranking=best`. */
export const insidersSearchSchema = z.object({
    active: optionalFlag(),
    kind: optionalEnum(["person", "entity"]),
    q: optionalText(100, 2),
    ranking: optionalEnum(["best"]),
    role: optionalEnum(["director", "officer", "ten_percent_owner", "other"] as const satisfies ReadonlyArray<V2InsiderRoleFilter>),
});

export type InsidersSearch = z.infer<typeof insidersSearchSchema>;

/** "Best timing" asks the ranking sort with the minimum trade count; the default order is the name. */
export const rankingRequest = (ranking: "best" | undefined) => ranking === "best"
    ? { minTrades: BEST_TIMING_MIN_TRADES, sort: BEST_TIMING_SORT }
    : { minTrades: undefined, sort: undefined };
