import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { ChangeApproval } from "./types";

import { approveChangeRequest, declineChangeRequest, getChangeApprovalRequest } from "./approvals-requests";
import { createApiClient } from "./client.server";
import { apiKeySchema, resourceIdSchema } from "./server-schemas";

/**
 * The server functions of the approval page (`/approve/$previewId`). All `POST`: the key and the one-time code are in
 * the body, never in an address. The request panel records the body with the code redacted (`redactSecrets`).
 */

const decisionSchema = z.object({ apiKey: apiKeySchema, challenge: z.string().min(1).max(128), previewId: resourceIdSchema });

export const getChangeApproval = createServerFn({ method: "POST" })
    .inputValidator(z.object({ apiKey: apiKeySchema, previewId: resourceIdSchema }))
    .handler(({ data }): Promise<ChangeApproval> => getChangeApprovalRequest(createApiClient(data.apiKey), data.previewId));

export const approveChange = createServerFn({ method: "POST" })
    .inputValidator(decisionSchema)
    .handler(({ data }): Promise<ChangeApproval> => approveChangeRequest(createApiClient(data.apiKey), data.previewId, data.challenge));

export const declineChange = createServerFn({ method: "POST" })
    .inputValidator(decisionSchema)
    .handler(({ data }): Promise<ChangeApproval> => declineChangeRequest(createApiClient(data.apiKey), data.previewId, data.challenge));
