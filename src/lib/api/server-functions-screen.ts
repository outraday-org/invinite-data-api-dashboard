import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import type { ScreenFilter, ScreenWhere, ScreenWhereGroup, ScreenWhereLeafGroup } from "../screen/screen-state";
import type { operations } from "./schema";
import type { ScreenCompaniesResponse, ScreenMatrixResponse } from "./types";

import { SCREEN_LIMITS, SCREEN_OPERATORS } from "../screen/screen-state";
import { createApiClient } from "./client.server";
import { throwApiError } from "./errors";
import { asOfDay } from "./financial-history";
import { apiKeySchema, pageInput } from "./server-schemas";

type ScreenOperationBody = operations["screenCompanies"]["requestBody"]["content"]["application/json"];

const basis = z.enum(["annual", "quarterly", "ttm"]);

const operand = z.union([z.boolean(), z.number(), z.string(), z.array(z.number()).min(1), z.array(z.string()).min(1)]);

const screenFilter = z.strictObject({
    field: z.string().min(1),
    op: z.enum(SCREEN_OPERATORS),
    value: operand.optional(),
});

function whereGroup<T extends z.ZodTypeAny>(child: T) {
    const list = z.array(child).min(1).max(SCREEN_LIMITS.maxChildren);

    return z.union([
        z.strictObject({ and: list }),
        z.strictObject({ or: list }),
    ]);
}

function countWireLeaves(node: ScreenFilter | ScreenWhere | ScreenWhereGroup | ScreenWhereLeafGroup): number {
    if ("field" in node) return 1;

    const children = "and" in node ? node.and : node.or;

    if (!children) return 0;

    let total = 0;

    for (const child of children) total += countWireLeaves(child);

    return total;
}

const screenWhereLeafGroup = whereGroup(screenFilter);

const screenWhereGroup = whereGroup(z.union([screenFilter, screenWhereLeafGroup]));

const screenWhere = whereGroup(z.union([screenFilter, screenWhereGroup])).refine(
    (tree) => {
        const leaves = countWireLeaves(tree);

        return leaves >= 1 && leaves <= SCREEN_LIMITS.maxLeaves;
    },
    { message: `Screen where expression must contain 1 to ${SCREEN_LIMITS.maxLeaves} filters.` },
);

const screenBodyBase = {
    as_of: asOfDay.optional(),
    basis: basis.optional(),
    columns: z.array(z.string().min(1)).max(30).optional(),
    include_delisted: z.boolean().optional(),
    max_period_age_months: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
    sort: z.string().optional(),
};

const screenBody: z.ZodType<ScreenOperationBody> = z.union([
    z.strictObject({
        ...screenBodyBase,
        filters: z.array(screenFilter).min(1).max(SCREEN_LIMITS.maxLeaves),
    }),
    z.strictObject({
        ...screenBodyBase,
        where: screenWhere,
    }),
]);

const matrixQuery = z.strictObject({
    as_of: asOfDay.optional(),
    basis,
    company: z.string().trim().min(1),
    metrics: z.string().trim().min(1),
    ...pageInput,
});

export const getScreenPage = createServerFn({ method: "POST" })
    .inputValidator(z.strictObject({ apiKey: apiKeySchema, body: screenBody, query: z.strictObject(pageInput) }))
    .handler(async ({ data }): Promise<ScreenCompaniesResponse> => {
        const { data: result, error, response } = await createApiClient(data.apiKey).POST("/v1/screen", {
            body: data.body,
            params: { query: data.query },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return result;
    });

export const getScreenMatrixPage = createServerFn({ method: "POST" })
    .inputValidator(z.strictObject({ apiKey: apiKeySchema, query: matrixQuery }))
    .handler(async ({ data }): Promise<ScreenMatrixResponse> => {
        const { data: result, error, response } = await createApiClient(data.apiKey).GET("/v1/metrics/matrix", {
            params: { query: data.query },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return result;
    });

export const getScreenFieldPage = createServerFn({ method: "POST" })
    .inputValidator(z.strictObject({ apiKey: apiKeySchema, query: z.strictObject(pageInput) }))
    .handler(async ({ data }) => {
        const { data: result, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/screen-fields", {
            params: { query: data.query },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return result;
    });
