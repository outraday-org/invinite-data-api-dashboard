import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import type { ScreenFilter, ScreenOperationBody, ScreenWhere, ScreenWhereGroup, ScreenWhereLeafGroup } from "../screen/screen-state";
import type { ScreenCompaniesResponse, ScreenFieldCatalogResponse, ScreenMatrixResponse } from "./types";

import { SCREEN_BASES, SCREEN_LIMITS, SCREEN_OPERATORS, validateMatrixMetricsCsv } from "../screen/screen-state";
import { createApiClient } from "./client.server";
import { throwApiError } from "./errors";
import { asOfDay } from "./financial-history";
import { apiKeySchema, pageInput } from "./server-schemas";

const basis = z.enum(SCREEN_BASES);

const operand = z.union([z.boolean(), z.number(), z.string(), z.array(z.number()).min(1), z.array(z.string()).min(1)]);

// POST selectors are bare keys. Only Matrix accepts the @basis shorthand.
const fieldKey = z.string().regex(/^[^@\s,]+$/);

const screenFilter = z.strictObject({
    basis: basis.optional(),
    field: fieldKey,
    op: z.enum(SCREEN_OPERATORS),
    value: operand.optional(),
}).refine(
    filter => !(filter.field === "cik" && filter.basis !== undefined),
    { message: "Field cik does not accept a basis override." },
);

const screenColumnPin = z.strictObject({
    basis,
    field: fieldKey,
}).refine(
    column => column.field !== "cik",
    { message: "Field cik does not accept a basis override." },
);

const screenColumn = z.union([fieldKey, screenColumnPin]);

const screenSortSpec = z.strictObject({
    basis,
    direction: z.enum(["asc", "desc"]),
    field: fieldKey,
}).refine(
    sort => sort.field !== "cik",
    { message: "Field cik does not accept a basis override." },
);

const screenSort = z.union([fieldKey, screenSortSpec]);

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

function whereHasPin(node: ScreenFilter | ScreenWhere | ScreenWhereGroup | ScreenWhereLeafGroup): boolean {
    if ("field" in node) return node.basis !== undefined;

    const children = "and" in node ? node.and : node.or;

    if (!children) return false;

    return children.some(whereHasPin);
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
    columns: z.array(screenColumn).max(SCREEN_LIMITS.maxColumns).optional(),
    consistency: z.enum(["strict", "relaxed"]).optional(),
    include_delisted: z.boolean().optional(),
    max_period_age_months: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
    sort: screenSort.optional(),
};

function hasMixedEffectiveColumnCollision(body: ScreenOperationBody): boolean {
    const columns = body.columns ?? [];

    const hasColumnPin = columns.some(column => typeof column !== "string");

    const hasSortPin = typeof body.sort === "object";

    const hasFilterPin = body.where
        ? whereHasPin(body.where)
        : (body.filters ?? []).some(filter => filter.basis !== undefined);

    if (!hasColumnPin && !hasSortPin && !hasFilterPin) return false;

    const defaultBasis = body.basis ?? "ttm";

    const seen = new Set<string>();

    for (const column of columns) {
        const key = typeof column === "string"
            ? `${column}::${defaultBasis}`
            : `${column.field}::${column.basis}`;

        if (seen.has(key)) return true;

        seen.add(key);
    }

    return false;
}

const screenBody: z.ZodType<ScreenOperationBody> = z.union([
    z.strictObject({
        ...screenBodyBase,
        filters: z.array(screenFilter).min(1).max(SCREEN_LIMITS.maxLeaves),
    }),
    z.strictObject({
        ...screenBodyBase,
        where: screenWhere,
    }),
    z.strictObject({
        ...screenBodyBase,
        columns: z.array(screenColumn).min(1).max(SCREEN_LIMITS.maxColumns),
    }),
]).refine(
    body => !hasMixedEffectiveColumnCollision(body),
    { message: "Mixed-period screen columns cannot repeat the same field and effective basis." },
);

const matrixQuery = z.strictObject({
    as_of: asOfDay.optional(),
    basis,
    company: z.string().trim().min(1),
    metrics: z.string().min(1),
    ...pageInput,
}).superRefine((value, ctx) => {
    const companies = value.company.split(",");

    if (companies.length < 1 || companies.length > SCREEN_LIMITS.maxCompanies || companies.some(item => !item.trim())) {
        ctx.addIssue({
            code: "custom",
            message: `company must contain 1 to ${SCREEN_LIMITS.maxCompanies} non-empty symbols or CIKs.`,
            path: ["company"],
        });
    }

    const validatedMetrics = validateMatrixMetricsCsv(value.metrics, value.basis);

    if (!validatedMetrics.ok) {
        ctx.addIssue({
            code: "custom",
            message: validatedMetrics.message,
            path: ["metrics"],
        });
    }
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
    .handler(async ({ data }): Promise<ScreenFieldCatalogResponse> => {
        const { data: result, error, response } = await createApiClient(data.apiKey).GET("/v1/catalog/screen-fields", {
            params: { query: data.query },
            signal: getRequest().signal,
        });

        if (error) throwApiError(error, response);

        return result;
    });
