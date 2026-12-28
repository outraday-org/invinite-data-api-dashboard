import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { BulkDownload, BulkExport, BulkExportCreated, BulkExportsResponse, BulkFilesResponse, CreateBulkExportRequest } from "./types";

import {
    BULK_EXPORT_DATE_FIELDS,
    BULK_EXPORT_FORMATS,
    BULK_EXPORT_ID_PATTERN,
    BULK_FILE_DATASETS,
    BULK_FILE_FORMATS,
    BULK_FILE_ID_PATTERN,
    BULK_KINDS,
    BULK_METRICS_BASES,
    BULK_SEC_EXPORT_DATASETS,
    BULK_SEC_EXPORT_FORMATS,
    MAX_METRICS_EXPORT_COLUMNS,
} from "../sec/bulk";
import {
    createBulkExportRequest,
    getBulkExportDownloadRequest,
    getBulkExportRequest,
    getBulkFileDownloadRequest,
    listBulkExportsRequest,
    listBulkFilesRequest,
} from "./bulk-requests";
import { createApiClient } from "./client.server";
import { apiKeySchema, pageInput } from "./server-schemas";

/**
 * The bulk data server functions, beside the alert ones: every one is `POST` (the key travels in the RPC body,
 * never a URL: `no-direct-api-calls.test.ts`), only the API request inside is a GET or a POST (`bulk-requests.ts`).
 * Inputs are checked with zod against the contract's bounds.
 */

/** A bulk file's id (`bf_` + ULID). */
const fileIdSchema = z.string().regex(BULK_FILE_ID_PATTERN);

/** An export's id (`bx_` + ULID). */
const exportIdSchema = z.string().regex(BULK_EXPORT_ID_PATTERN);

const positiveMaxCredits = z.number().int().min(1);

const secExportBodySchema = z.strictObject({
    company: z.array(z.string().trim().min(1).max(20)).max(50).optional(),
    dataset: z.enum(BULK_SEC_EXPORT_DATASETS),
    date_field: z.enum(BULK_EXPORT_DATE_FIELDS).optional(),
    filer: z.array(z.string().regex(/^\d{1,10}$/)).max(50).optional(),
    format: z.enum(BULK_SEC_EXPORT_FORMATS).optional(),
    from: z.iso.date(),
    max_credits: positiveMaxCredits,
    to: z.iso.date(),
});

const metricsFullExportBodySchema = z.strictObject({
    as_of: z.iso.date().optional(),
    basis: z.enum(BULK_METRICS_BASES).optional(),
    columns: z.array(z.string().trim().min(1).max(120)).min(1).max(MAX_METRICS_EXPORT_COLUMNS),
    company: z.array(z.string().trim().min(1).max(20)).max(50).optional(),
    dataset: z.literal("metrics"),
    format: z.enum(BULK_EXPORT_FORMATS).optional(),
    from: z.iso.date().optional(),
    include_delisted: z.boolean().optional(),
    max_credits: positiveMaxCredits,
    to: z.iso.date().optional(),
}).refine(
    body => !(body.as_of && (body.from || body.to)),
    { message: "as_of cannot be combined with from/to." },
).refine(
    body => Boolean(body.from) === Boolean(body.to),
    { message: "from and to must be provided together." },
);

const metricsUpdateExportBodySchema = z.strictObject({
    dataset: z.literal("metrics"),
    format: z.enum(BULK_EXPORT_FORMATS).optional(),
    max_credits: positiveMaxCredits,
    update_of: exportIdSchema,
});

const createBodySchema: z.ZodType<CreateBulkExportRequest> = z.union([
    secExportBodySchema,
    metricsFullExportBodySchema,
    metricsUpdateExportBodySchema,
]);

export const getBulkFiles = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        dataset: z.enum(BULK_FILE_DATASETS).optional(),
        format: z.enum(BULK_FILE_FORMATS).optional(),
        includeSuperseded: z.boolean().optional(),
        kind: z.enum(BULK_KINDS).optional(),
        releasedFrom: z.iso.date().optional(),
        releasedTo: z.iso.date().optional(),
        ...pageInput,
    }))
    .handler(({ data }): Promise<BulkFilesResponse> => {
        const { apiKey, ...query } = data;

        return listBulkFilesRequest(createApiClient(apiKey), query);
    });

export const getBulkFileDownload = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, fileId: fileIdSchema }))
    .handler(({ data }): Promise<BulkDownload> => getBulkFileDownloadRequest(createApiClient(data.apiKey), data.fileId));

export const getBulkExports = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, ...pageInput }))
    .handler(({ data }): Promise<BulkExportsResponse> => listBulkExportsRequest(createApiClient(data.apiKey), { cursor: data.cursor, limit: data.limit }));

export const getBulkExport = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, exportId: exportIdSchema }))
    .handler(({ data }): Promise<BulkExport> => getBulkExportRequest(createApiClient(data.apiKey), data.exportId));

export const createBulkExport = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, body: createBodySchema, idempotencyKey: z.string().min(1).max(255).optional() }))
    .handler(({ data }): Promise<BulkExportCreated> => createBulkExportRequest(createApiClient(data.apiKey), {
        body: data.body,
        idempotencyKey: data.idempotencyKey,
    }));

export const getBulkExportDownload = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, exportId: exportIdSchema, maxCredits: positiveMaxCredits }))
    .handler(({ data }): Promise<BulkDownload> => getBulkExportDownloadRequest(createApiClient(data.apiKey), data.exportId, data.maxCredits));
