import { createServerFn } from "@tanstack/react-start";
import * as z from "zod";
import { ALERT_TYPES } from "../alerts/labels";
import type { paths } from "./alert-subjects-schema";
import { resolveAlertSubjectsRequest } from "./alert-subjects-requests";
import { createTypedApiClient } from "./client.server";
import { apiKeySchema } from "./server-schemas";

/** POST RPC keeps the user key out of URLs; upstream is a bounded, credit-bearing metadata read. */
export const resolveAlertSubjects = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        inputs: z.array(z.object({ kind: z.enum(["symbol", "cik"]), value: z.string().trim().min(1).max(64) })).min(1).max(100),
        context: z.object({
            type: z.enum(ALERT_TYPES),
            event: z.string().optional(),
            volumeMode: z.string().optional(),
            assetClass: z.enum(["stock", "crypto", "commodity"]).optional(),
        }),
    }))
    .handler(({ data }) => resolveAlertSubjectsRequest(createTypedApiClient<paths>(data.apiKey), {
        inputs: data.inputs,
        context: data.context,
    }));
