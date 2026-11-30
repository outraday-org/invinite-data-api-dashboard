import type { createApiClient } from "./client.server";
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

import { throwApiError } from "./errors";
import { v2Query } from "./v2";

/**
 * The 8 webhook requests of the dashboard (backend tasks/data-api-dashboard 2-alerts task 3), one function per
 * operation on a given typed client (`server-functions-webhooks.ts` passes `createApiClient(apiKey)`, the tests a
 * client over a mocked `fetch`: `/v1/webhooks/{id}:rotate-secret` and `:test` are sent as written).
 *
 * Secrets: the signing secret travels in exactly two answers, `createWebhookRequest` (`WebhookCreated.secret`)
 * and `rotateWebhookSecretRequest` (`WebhookSecret.secret`) — the show-once dialog takes it out of the answer
 * (`takeSecret`). A READ answer is shown unredacted by the API inspector, so every webhook a read returns passes
 * `withoutSecrets` here, on the server: the contract returns neither a secret nor a header value, and should it ever,
 * neither reaches the browser.
 */

type ApiClient = ReturnType<typeof createApiClient>;

/** Fields that would carry a secret or a header value; a `Webhook` has none (`secret_hint` = the last 4 characters). */
const SECRET_FIELDS = ["secret", "headers"] as const;

/** A read's webhook without any secret-bearing field (pure; the same object, changed in place, so its requests stay filed). */
export function withoutSecrets<T extends object>(webhook: T): T {
    for (const field of SECRET_FIELDS) {
        if (Object.hasOwn(webhook, field)) delete (webhook as Record<string, unknown>)[field];
    }

    return webhook;
}

/** `GET /v1/webhooks` (oldest first; secrets are never returned). */
export async function listWebhooksRequest(client: ApiClient, query: { cursor?: string; limit?: number }): Promise<WebhooksListResponse> {
    const { data, error, response } = await client.GET("/v1/webhooks", { params: { query: v2Query(query) } });

    if (error) throwApiError(error, response);

    data.data.forEach(withoutSecrets);

    return data;
}

export async function getWebhookRequest(client: ApiClient, id: string): Promise<Webhook> {
    const { data, error, response } = await client.GET("/v1/webhooks/{id}", { params: { path: { id } } });

    if (error) throwApiError(error, response);

    return withoutSecrets(data);
}

/**
 * `POST /v1/webhooks` (https, port 443, public addresses only). `idempotencyKey` = one key per form submission (the
 * API replays the first answer for 24 h; 409 `idempotency_in_flight` while the first runs). The answer carries the
 * signing secret, once.
 */
export async function createWebhookRequest(
    client: ApiClient,
    input: { body: CreateWebhookRequest; idempotencyKey?: string },
): Promise<WebhookCreated> {
    const { body, idempotencyKey } = input;

    const { data, error, response } = await client.POST("/v1/webhooks", {
        body,
        params: { header: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined },
    });

    if (error) throwApiError(error, response);

    return data;
}

/** `PATCH /v1/webhooks/{id}` (any field, at least one; an omitted `headers` keeps the stored ones, null removes them). */
export async function updateWebhookRequest(client: ApiClient, id: string, body: UpdateWebhookRequest): Promise<Webhook> {
    const { data, error, response } = await client.PATCH("/v1/webhooks/{id}", { body, params: { path: { id } } });

    if (error) throwApiError(error, response);

    return withoutSecrets(data);
}

/** `DELETE /v1/webhooks/{id}` (204; alerts that named it stop sending to it). */
export async function deleteWebhookRequest(client: ApiClient, id: string): Promise<AlertWriteDone> {
    const { error, response } = await client.DELETE("/v1/webhooks/{id}", { params: { path: { id } } });

    if (error) throwApiError(error, response);

    return { done: "deleted", id };
}

/** `POST /v1/webhooks/{id}:rotate-secret`: a new secret, in this answer only; the old one signs too until `previous_secret_expires_at`. */
export async function rotateWebhookSecretRequest(client: ApiClient, id: string): Promise<WebhookSecret> {
    const { data, error, response } = await client.POST("/v1/webhooks/{id}:rotate-secret", { params: { path: { id } } });

    if (error) throwApiError(error, response);

    return data;
}

/** `POST /v1/webhooks/{id}:test`: queues one signed `webhook.test` event (202: its event and delivery ids). */
export async function testWebhookRequest(client: ApiClient, id: string): Promise<WebhookTestAccepted> {
    const { data, error, response } = await client.POST("/v1/webhooks/{id}:test", { params: { path: { id } } });

    if (error) throwApiError(error, response);

    return data;
}

/** `GET /v1/webhooks/{id}/deliveries` (the delivery log, newest first; `limit` / `cursor` only). */
export async function listWebhookDeliveriesRequest(
    client: ApiClient,
    id: string,
    query: { cursor?: string; limit?: number },
): Promise<WebhookDeliveriesResponse> {
    const { data, error, response } = await client.GET("/v1/webhooks/{id}/deliveries", { params: { path: { id }, query: v2Query(query) } });

    if (error) throwApiError(error, response);

    return data;
}
