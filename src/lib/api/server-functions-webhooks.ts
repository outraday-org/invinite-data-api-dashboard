import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type {
    AlertWriteDone,
    CreateWebhookRequest,
    UpdateWebhookRequest,
    Webhook,
    WebhookCreated,
    WebhookDeliveriesResponse,
    WebhookSecret,
    WebhooksListResponse,
    WebhookTestAccepted,
} from "./types";

import { BODY_TEMPLATE_MAX_BYTES, HEADER_VALUE_MAX, HEADERS_MAX } from "../alerts/webhooks";
import { createApiClient } from "./client.server";
import { apiKeySchema, pageInput, resourceIdSchema } from "./server-schemas";
import {
    createWebhookRequest,
    deleteWebhookRequest,
    getWebhookRequest,
    listWebhookDeliveriesRequest,
    listWebhooksRequest,
    rotateWebhookSecretRequest,
    testWebhookRequest,
    updateWebhookRequest,
} from "./webhooks-requests";

/**
 * The webhook server functions (backend tasks/data-api-dashboard 2-alerts task 3), beside the alert ones
 * (`server-functions-alerts.ts`): reads `GET`, writes `POST`, the key from the same store as every read. Each validates
 * its input with zod and sends the request through `webhooks-requests.ts`. A body is checked field by field here
 * (the contract's bounds); its header values are never logged, and the inspector records them redacted.
 */

const kindSchema = z.enum(["webhook", "batch_webhook"]);

const presetSchema = z.enum(["standard", "claude_routine"]);

/** Custom headers: at most 20, each value ≤ 1 024 characters (stored encrypted, never returned). */
const headersSchema = z.record(z.string().min(1), z.string().max(HEADER_VALUE_MAX)).refine(headers => Object.keys(headers).length <= HEADERS_MAX, `At most ${HEADERS_MAX} headers`);

/** `body_template` ≤ 16 KB (UTF-8 bytes). */
const templateSchema = z.string().refine(text => new TextEncoder().encode(text).length <= BODY_TEMPLATE_MAX_BYTES, "At most 16 KB");

const createBodySchema = z.object({
    body_template: templateSchema.optional(),
    description: z.string().max(500).optional(),
    digest_seconds: z.number().int().min(1).max(3600).nullable().optional(),
    headers: headersSchema.optional(),
    kind: kindSchema.optional(),
    max_events_per_minute: z.number().int().min(1).max(100_000).optional(),
    preset: presetSchema.optional(),
    url: z.string().min(1).max(2048),
});

const updateBodySchema = z.object({
    body_template: templateSchema.nullable().optional(),
    description: z.string().max(500).nullable().optional(),
    digest_seconds: z.number().int().min(1).max(3600).nullable().optional(),
    headers: headersSchema.nullable().optional(),
    kind: kindSchema.optional(),
    max_events_per_minute: z.number().int().min(1).max(100_000).optional(),
    preset: presetSchema.optional(),
    status: z.enum(["active", "disabled"]).optional(),
    url: z.string().min(1).max(2048).optional(),
}).refine(body => Object.keys(body).length > 0, "At least one field");

export const listWebhooks = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, ...pageInput }))
    .handler(({ data }): Promise<WebhooksListResponse> => listWebhooksRequest(createApiClient(data.apiKey), { cursor: data.cursor, limit: data.limit }));

export const getWebhook = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, id: resourceIdSchema }))
    .handler(({ data }): Promise<Webhook> => getWebhookRequest(createApiClient(data.apiKey), data.id));

export const createWebhook = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, body: createBodySchema, idempotencyKey: z.string().min(1).max(255).optional() }))
    .handler(({ data }): Promise<WebhookCreated> => createWebhookRequest(createApiClient(data.apiKey), {
        body: data.body as CreateWebhookRequest,
        idempotencyKey: data.idempotencyKey,
    }));

export const updateWebhook = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, body: updateBodySchema, id: resourceIdSchema }))
    .handler(({ data }): Promise<Webhook> => updateWebhookRequest(createApiClient(data.apiKey), data.id, data.body as UpdateWebhookRequest));

export const deleteWebhook = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, id: resourceIdSchema }))
    .handler(({ data }): Promise<AlertWriteDone> => deleteWebhookRequest(createApiClient(data.apiKey), data.id));

export const rotateWebhookSecret = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, id: resourceIdSchema }))
    .handler(({ data }): Promise<WebhookSecret> => rotateWebhookSecretRequest(createApiClient(data.apiKey), data.id));

export const testWebhook = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, id: resourceIdSchema }))
    .handler(({ data }): Promise<WebhookTestAccepted> => testWebhookRequest(createApiClient(data.apiKey), data.id));

export const listWebhookDeliveries = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, id: resourceIdSchema, ...pageInput }))
    .handler(({ data }): Promise<WebhookDeliveriesResponse> => listWebhookDeliveriesRequest(createApiClient(data.apiKey), data.id, {
        cursor: data.cursor,
        limit: data.limit,
    }));
