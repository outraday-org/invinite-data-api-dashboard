import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import type { ScreenCompaniesResponse, ScreenMatrixResponse } from "./types";

import { createApiClient } from "./client.server";
import { throwApiError } from "./errors";
import { asOfDay } from "./financial-history";
import { apiKeySchema, pageInput } from "./server-schemas";

const basis = z.enum(["annual", "quarterly", "ttm"]);

const operand = z.union([z.boolean(), z.number(), z.string(), z.array(z.number()), z.array(z.string())]);

const screenBody = z.strictObject({
    as_of: asOfDay.optional(),
    basis: basis.optional(),
    columns: z.array(z.string().min(1)).max(30).optional(),
    filters: z.array(z.strictObject({
        field: z.string().min(1),
        op: z.enum(["between", "eq", "gt", "gte", "in", "is_null", "lt", "lte", "ne", "not_in", "not_null"]),
        value: operand.optional(),
    })).min(1).max(20),
    include_delisted: z.boolean().optional(),
    max_period_age_months: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
    sort: z.string().optional(),
});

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
