import type {
    V2InsiderChangeKind,
    V2InsiderDetail,
    V2InsiderPerformance,
    V2InsiderPortfolio,
    V2InsiderPortfolioChangesResponse,
    V2InsiderRoleFilter,
    V2InsidersResponse,
    V2InsidersSort,
    V2PoliticianChamber,
    V2PoliticianDetail,
    V2PoliticianPerformance,
    V2PoliticianPortfolio,
    V2PoliticianSide,
    V2PoliticiansResponse,
    V2PoliticiansSort,
    V2PoliticianTradesResponse,
    V2PoliticianTradesSort,
} from "./types";

import { useEarningsInfinite, useEarningsQuery } from "./queries";
import {
    getInsider,
    getInsiderPerformance,
    getInsiderPortfolio,
    getInsiderPortfolioChanges,
    getInsiders,
    getPolitician,
    getPoliticianPerformance,
    getPoliticianPortfolio,
    getPoliticians,
    getPoliticianTrades,
} from "./server-functions-people-trades";

/** Disclosures arrive daily and the person pages are read, not watched. */
const PEOPLE_TRADES_STALE_MS = 60_000;

const common = { errorMessage: null, staleTime: PEOPLE_TRADES_STALE_MS } as const;

export type PoliticiansInput = {
    chamber?: V2PoliticianChamber;
    inOffice?: boolean;
    limit?: number;
    minTrades?: number;
    party?: string;
    q?: string;
    side?: "purchase" | "sale";
    sort?: V2PoliticiansSort;
    state?: string;
};

/** The member directory by cursor. */
export function usePoliticiansInfinite(input: PoliticiansInput) {
    return useEarningsInfinite<V2PoliticiansResponse>({
        ...common,
        enabled: true,
        fetchPage: (cursor, apiKey) => getPoliticians({ data: { ...input, apiKey, cursor: cursor ?? undefined } }),
        queryKey: ["v2", "politicians", input],
    });
}

export type PoliticianTradesInput = {
    chamber?: V2PoliticianChamber;
    company?: string;
    /** Off = idle (a feed tab that is not open). */
    enabled?: boolean;
    limit?: number;
    /** Bioguide ids or names, comma-joined. */
    politician?: string;
    side?: V2PoliticianSide;
    sort?: V2PoliticianTradesSort;
};

/** Politician trades by cursor; without `company` / `politician` every member's, newest filed first. */
export function usePoliticianTradesInfinite({ enabled = true, ...input }: PoliticianTradesInput) {
    return useEarningsInfinite<V2PoliticianTradesResponse>({
        ...common,
        enabled,
        fetchPage: (cursor, apiKey) => getPoliticianTrades({ data: { ...input, apiKey, cursor: cursor ?? undefined } }),
        queryKey: ["v2", "politician-trades", input],
    });
}

/** One member by id or name: `meta.resolved` says a name matched; a 409 lists candidates (`ApiRequestError.candidates`). */
export function usePolitician(politician: string) {
    return useEarningsQuery<V2PoliticianDetail>({
        ...common,
        enabled: politician.trim() !== "",
        load: apiKey => getPolitician({ data: { apiKey: apiKey ?? undefined, politician } }),
        queryKey: ["v2", "politician", politician],
    });
}

export function usePoliticianPortfolio(politician: string, asOf: string | undefined, enabled: boolean) {
    return useEarningsQuery<V2PoliticianPortfolio>({
        ...common,
        enabled: enabled && politician !== "",
        load: apiKey => getPoliticianPortfolio({ data: { apiKey: apiKey ?? undefined, asOf, politician } }),
        queryKey: ["v2", "politician", politician, "portfolio", asOf ?? ""],
    });
}

export function usePoliticianPerformance(politician: string, enabled: boolean) {
    return useEarningsQuery<V2PoliticianPerformance>({
        ...common,
        enabled: enabled && politician !== "",
        load: apiKey => getPoliticianPerformance({ data: { apiKey: apiKey ?? undefined, politician } }),
        queryKey: ["v2", "politician", politician, "performance"],
    });
}

export type InsidersInput = {
    active?: boolean;
    company?: string;
    entityKind?: "entity" | "person";
    limit?: number;
    minTrades?: number;
    q?: string;
    role?: V2InsiderRoleFilter;
    side?: "purchase" | "sale";
    sort?: V2InsidersSort;
};

/** The insider directory by cursor. */
export function useInsidersInfinite(input: InsidersInput) {
    return useEarningsInfinite<V2InsidersResponse>({
        ...common,
        enabled: true,
        fetchPage: (cursor, apiKey) => getInsiders({ data: { ...input, apiKey, cursor: cursor ?? undefined } }),
        queryKey: ["v2", "insiders", input],
    });
}

/** One insider by reporting-owner CIK or name (`enabled: false` = idle, e.g. the filer page of a 13F manager). */
export function useInsider(owner: string, enabled = true) {
    return useEarningsQuery<V2InsiderDetail>({
        ...common,
        enabled: enabled && owner.trim() !== "",
        load: apiKey => getInsider({ data: { apiKey: apiKey ?? undefined, owner } }),
        queryKey: ["v2", "insider", owner],
    });
}

export function useInsiderPortfolio(owner: string, asOf: string | undefined, enabled: boolean) {
    return useEarningsQuery<V2InsiderPortfolio>({
        ...common,
        enabled: enabled && owner !== "",
        load: apiKey => getInsiderPortfolio({ data: { apiKey: apiKey ?? undefined, asOf, owner } }),
        queryKey: ["v2", "insider", owner, "portfolio", asOf ?? ""],
    });
}

export function useInsiderPortfolioChangesInfinite(owner: string, change: undefined | V2InsiderChangeKind, enabled: boolean) {
    return useEarningsInfinite<V2InsiderPortfolioChangesResponse>({
        ...common,
        enabled: enabled && owner !== "",
        fetchPage: (cursor, apiKey) => getInsiderPortfolioChanges({ data: { apiKey, change, cursor: cursor ?? undefined, limit: 50, owner } }),
        queryKey: ["v2", "insider", owner, "portfolio-changes", change ?? ""],
    });
}

export function useInsiderPerformance(owner: string, enabled: boolean) {
    return useEarningsQuery<V2InsiderPerformance>({
        ...common,
        enabled: enabled && owner !== "",
        load: apiKey => getInsiderPerformance({ data: { apiKey: apiKey ?? undefined, owner } }),
        queryKey: ["v2", "insider", owner, "performance"],
    });
}
