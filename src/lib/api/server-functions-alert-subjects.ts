import { createServerFn } from "@tanstack/react-start";
import * as z from "zod";

import type { paths } from "./alert-subjects-schema";

import { ALERT_TYPES } from "../alerts/labels";
import { resolveAlertSubjectsRequest } from "./alert-subjects-requests";
import { createTypedApiClient } from "./client.server";
import { apiKeySchema } from "./server-schemas";

/** POST RPC keeps the user key out of URLs; upstream is a bounded, credit-bearing metadata read. */
export const resolveAlertSubjects = createServerFn({ method: "POST" })
    .inputValidator(z.object({
        apiKey: apiKeySchema,
        context: z.object({
            assetClass: z.enum(["stock", "us_stock", "crypto", "commodity"]).optional(),
            event: z.string().optional(),
            // The resolver's context has no `politician_trade`: that type resolves its companies as `insider_trade` (same policy).
            type: z.enum(ALERT_TYPES).exclude(["politician_trade"]),
            volumeMode: z.string().optional(),
        }),
        inputs: z.array(z.object({ kind: z.enum(["symbol", "cik"]), value: z.string().trim().min(1).max(64) })).min(1).max(100),
    }))
    .handler(({ data }) => resolveAlertSubjectsRequest(createTypedApiClient<paths>(data.apiKey), {
        context: data.context,
        inputs: data.inputs,
    }));
