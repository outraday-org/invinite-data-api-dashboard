import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type {
    V2InsiderChangeKind,
    V2InsiderDetail,
    V2InsiderPerformance,
    V2InsiderPortfolio,
    V2InsiderPortfolioChangesResponse,
    V2InsiderRoleFilter,
    V2InsidersResponse,
    V2PoliticianChamber,
    V2PoliticianDetail,
    V2PoliticianPerformance,
    V2PoliticianPortfolio,
    V2PoliticianSide,
    V2PoliticiansResponse,
    V2PoliticianTradesResponse,
    V2PoliticianTradesSort,
} from "./types";

import { INSIDERS_SORTS, POLITICIANS_SORTS } from "../trades/sorts";
import { createApiClient } from "./client.server";
import { throwApiError } from "./errors";
import { apiKeySchema, cursorSchema, pageLimitSchema } from "./server-schemas";
import { v2Query } from "./v2";

/** An id or a name of a person (Data API 19.7.0): case, spaces, `-` and `_` do not matter; a comma list of several for the trades. */
const personSchema = z.string().trim().min(1).max(200);

const personListSchema = z.string().trim().min(1).max(800).optional();

const companyListSchema = z.string().trim().min(1).max(800).optional();

const SIDES = ["purchase", "sale", "sale_partial", "exchange"] as const satisfies ReadonlyArray<V2PoliticianSide>;

const CHAMBERS = ["house", "senate"] as const satisfies ReadonlyArray<V2PoliticianChamber>;

const ROLES = ["director", "officer", "ten_percent_owner", "other"] as const satisfies ReadonlyArray<V2InsiderRoleFilter>;

const CHANGES = ["new", "closed", "increased", "decreased", "unchanged"] as const satisfies ReadonlyArray<V2InsiderChangeKind>;

const TRADE_SORTS = ["filed_at", "-filed_at"] as const satisfies ReadonlyArray<V2PoliticianTradesSort>;

/** A directory sort of the contract's list (`z.custom` keeps the enum's type without a 70-member literal). */
const directorySort = <TSort extends string>(sorts: ReadonlyArray<TSort>) =>
    z.custom<TSort>(value => typeof value === "string" && sorts.some(sort => sort === value));

const rankingFilters = {
    minTrades: z.number().int().min(1).max(1000).optional(),
    side: z.enum(["purchase", "sale"]).optional(),
};

/** The member directory (`GET /v1/politicians`): search by name, chamber / party / state, ranking sorts. */
export const getPoliticians = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        chamber: z.enum(CHAMBERS).optional(),
        cursor: cursorSchema,
        inOffice: z.boolean().optional(),
        limit: pageLimitSchema,
        party: z.string().trim().min(1).max(60).optional(),
        q: z.string().trim().min(2).max(100).optional(),
        sort: directorySort(POLITICIANS_SORTS).optional(),
        state: z.string().trim().length(2).optional(),
        ...rankingFilters,
    }))
    .handler(async ({ data }): Promise<V2PoliticiansResponse> => {
        const { apiKey, chamber, cursor, inOffice, limit, minTrades, party, q, side, sort, state } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/politicians", {
            params: { query: v2Query({ chamber, cursor, in_office: inOffice, limit, min_trades: minTrades, party, q, side, sort, state }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** One member by id or name (`meta.resolved` names a name's match; 409 `ambiguous_name` lists candidates). */
export const getPolitician = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, politician: personSchema }))
    .handler(async ({ data }): Promise<V2PoliticianDetail> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/politicians/{politician}", {
            params: { path: { politician: data.politician } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The STOCK Act trades, newest filed first; without a filter every member's. */
export const getPoliticianTrades = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        chamber: z.enum(CHAMBERS).optional(),
        company: companyListSchema,
        cursor: cursorSchema,
        limit: pageLimitSchema,
        politician: personListSchema,
        side: z.enum(SIDES).optional(),
        sort: z.enum(TRADE_SORTS).optional(),
    }))
    .handler(async ({ data }): Promise<V2PoliticianTradesResponse> => {
        const { apiKey, chamber, company, cursor, limit, politician, side, sort } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/politician-trades", {
            params: { query: v2Query({ chamber, company, cursor, limit, politician, side, sort }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** A member's estimated portfolio, valued at `as_of` (default the latest). */
export const getPoliticianPortfolio = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, asOf: z.iso.date().optional(), politician: personSchema }))
    .handler(async ({ data }): Promise<V2PoliticianPortfolio> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/politicians/{politician}/portfolio", {
            params: { path: { politician: data.politician }, query: v2Query({ as_of: data.asOf }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getPoliticianPerformance = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, from: z.iso.date().optional(), politician: personSchema, to: z.iso.date().optional() }))
    .handler(async ({ data }): Promise<V2PoliticianPerformance> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/politicians/{politician}/performance", {
            params: { path: { politician: data.politician }, query: v2Query({ "date.gte": data.from, "date.lte": data.to }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** The insider directory (`GET /v1/insiders`): reporting owners with their relationships, ranking sorts. */
export const getInsiders = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        active: z.boolean().optional(),
        apiKey: apiKeySchema,
        company: companyListSchema,
        cursor: cursorSchema,
        entityKind: z.enum(["person", "entity"]).optional(),
        limit: pageLimitSchema,
        q: z.string().trim().min(2).max(100).optional(),
        role: z.enum(ROLES).optional(),
        sort: directorySort(INSIDERS_SORTS).optional(),
        ...rankingFilters,
    }))
    .handler(async ({ data }): Promise<V2InsidersResponse> => {
        const { active, apiKey, company, cursor, entityKind, limit, minTrades, q, role, side, sort } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/insiders", {
            params: { query: v2Query({ active, company, cursor, entity_kind: entityKind, limit, min_trades: minTrades, q, role, side, sort }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** One insider by reporting-owner CIK or name (`meta.resolved`; 409 `ambiguous_name`). */
export const getInsider = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, owner: personSchema }))
    .handler(async ({ data }): Promise<V2InsiderDetail> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/insiders/{owner}", {
            params: { path: { owner: data.owner } },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getInsiderPortfolio = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, asOf: z.iso.date().optional(), owner: personSchema }))
    .handler(async ({ data }): Promise<V2InsiderPortfolio> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/insiders/{owner}/portfolio", {
            params: { path: { owner: data.owner }, query: v2Query({ as_of: data.asOf }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

/** An insider's position changes grouped by date (exact shares and weights before / after). */
export const getInsiderPortfolioChanges = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        change: z.enum(CHANGES).optional(),
        company: companyListSchema,
        cursor: cursorSchema,
        limit: pageLimitSchema,
        owner: personSchema,
    }))
    .handler(async ({ data }): Promise<V2InsiderPortfolioChangesResponse> => {
        const { apiKey, change, company, cursor, limit, owner } = data;

        const { data: res, error, response } = await createApiClient(apiKey).GET("/v1/insiders/{owner}/portfolio-changes", {
            params: { path: { owner }, query: v2Query({ change, company, cursor, limit }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });

export const getInsiderPerformance = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, from: z.iso.date().optional(), owner: personSchema, to: z.iso.date().optional() }))
    .handler(async ({ data }): Promise<V2InsiderPerformance> => {
        const { data: res, error, response } = await createApiClient(data.apiKey).GET("/v1/insiders/{owner}/performance", {
            params: { path: { owner: data.owner }, query: v2Query({ "date.gte": data.from, "date.lte": data.to }) },
        });

        if (error) throwApiError(error, response);

        return res;
    });
