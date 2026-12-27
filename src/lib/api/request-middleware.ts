import { createMiddleware } from "@tanstack/react-start";

import type { RequestMeta } from "./request-meta";

import { ApiRequestError } from "./errors";
import { fileRequests } from "./request-meta";

/**
 * Contract pin shared by the browser bundle, query cache keys, and server functions (the Data SDK version + first 16 hex chars of
 * `openapi.json` SHA-256, verified by `statements.test.ts`). An already-running pre-cutover tab sends no pin or an
 * older pin and fails closed before any Data API request is forwarded.
 */
export const FINANCIAL_CONTRACT_PIN = "20.10.0:6f4c95d965af0b1b";

export const CONTRACT_PIN_MISMATCH_CODE = "contract_pin_mismatch";

export const RELOAD_REQUIRED_MESSAGE = "This tab is running an outdated dashboard contract. Reload the page to continue.";

export function isContractPinMismatch(error: unknown): boolean {
    return error instanceof ApiRequestError && error.code === CONTRACT_PIN_MISMATCH_CODE;
}

/** Fail closed when a client or server pin is missing or does not match the active contract pin. */
export function assertContractPin(received: unknown, origin: "client" | "server"): void {
    if (received === FINANCIAL_CONTRACT_PIN) return;

    throw new ApiRequestError(409, {
        error: CONTRACT_PIN_MISMATCH_CODE,
        extensions: {
            expected_pin: FINANCIAL_CONTRACT_PIN,
            origin,
            received_pin: typeof received === "string" ? received : null,
            reload_required: true,
        },
        message: RELOAD_REQUIRED_MESSAGE,
    });
}

/**
 * The global function middleware (`src/start.ts`) behind the API inspector and contract-pin cutover guard:
 * - Client → Server: sends `contractPin` in `sendContext` and verifies the server echoes the same pin.
 * - Server: verifies `context.contractPin` BEFORE calling `next()` (failing closed before any Data API request for an
 *   open pre-cutover tab), then runs inside `recordApiRequests` and sends back `{ apiRequests, contractPin }`.
 */
export const apiRequestsMiddleware = createMiddleware({ type: "function" })
    .client(async ({ next }) => {
        const outcome = await next({ sendContext: { contractPin: FINANCIAL_CONTRACT_PIN } });

        // The runtime result carries `result` / `error` beside the context; the server's send context arrives as `context`.
        const { context, error, result } = outcome as unknown as {
            context?: { apiRequests?: unknown; contractPin?: unknown };
            error?: unknown;
            result?: unknown;
        };

        fileRequests(result, context?.apiRequests);

        fileRequests(error, context?.apiRequests);

        if (!error) assertContractPin(context?.contractPin, "server");

        return outcome;
    })
    .server(async ({ context, next }) => {
        const receivedPin = (context as undefined | { contractPin?: unknown })?.contractPin;

        assertContractPin(receivedPin, "client");

        // Dynamic: `node:async_hooks` must never reach the browser bundle (the server body is stripped there).
        const { recordApiRequests } = await import("./client.server");

        const apiRequests: Array<RequestMeta> = [];

        // The list is filled while the handler runs and serialized after it returned (same array reference).
        return recordApiRequests(apiRequests, () => next({ sendContext: { apiRequests, contractPin: FINANCIAL_CONTRACT_PIN } }));
    });
