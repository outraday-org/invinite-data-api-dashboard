import type { createApiClient } from "./client.server";
import type { ChangeApproval } from "./types";

import { throwApiError } from "./errors";

/**
 * The three requests of the approval page, each on a given typed client (`server-functions-approvals.ts` passes
 * `createApiClient(apiKey)`, the tests a client over a mocked `fetch`). The one-time code of the link travels in the
 * POST body only: the read neither needs nor sends it.
 *
 * An answer without a body is a failure here, whatever its status: a decision is never reported as made on a guess.
 */

type ApiClient = ReturnType<typeof createApiClient>;

/** `GET /v1/me/change-approvals/{preview_id}`: 404 for an unknown, an expired and another account's change alike. */
export async function getChangeApprovalRequest(client: ApiClient, previewId: string): Promise<ChangeApproval> {
    const { data, error, response } = await client.GET("/v1/me/change-approvals/{preview_id}", { params: { path: { preview_id: previewId } } });

    if (!data) throwApiError(error, response);

    return data as ChangeApproval;
}

/** `POST …:approve`: the assistant may now apply the change once; nothing runs here. */
export async function approveChangeRequest(client: ApiClient, previewId: string, challenge: string): Promise<ChangeApproval> {
    const { data, error, response } = await client.POST("/v1/me/change-approvals/{preview_id}:approve", { body: { challenge }, params: { path: { preview_id: previewId } } });

    if (!data) throwApiError(error, response);

    return data as ChangeApproval;
}

/** `POST …:decline`: final; also withdraws an approval that was not applied yet. */
export async function declineChangeRequest(client: ApiClient, previewId: string, challenge: string): Promise<ChangeApproval> {
    const { data, error, response } = await client.POST("/v1/me/change-approvals/{preview_id}:decline", { body: { challenge }, params: { path: { preview_id: previewId } } });

    if (!data) throwApiError(error, response);

    return data as ChangeApproval;
}
