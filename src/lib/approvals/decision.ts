import { ApiRequestError } from "@/lib/api/errors";
import { isContractPinMismatch } from "@/lib/api/request-middleware";

export type Decision = "approve" | "decline";

/** What the last click led to when it was no success; `at` orders it against the reads of the change. */
export type DecisionOutcome
    = | { at: number; decision: Decision; error: ApiRequestError; kind: "refused" }
        | { at: number; decision: Decision; kind: "unknown" };

/**
 * Whether a failed decision may still have been recorded (pure). Only a 4xx the API itself wrote proves that it was not
 * (a body without a problem reads as `http_<status>`; a 408 can come from a gateway). A lost connection, any 5xx — also
 * the API's own 503, whose store may have answered too late —, an answer without a body and a server of another
 * dashboard version (it is noticed after the request ran) prove nothing.
 */
export function isUnknownOutcome(error: unknown): boolean {
    if (!(error instanceof ApiRequestError)) return true;

    if (isContractPinMismatch(error)) return error.extensions.origin !== "client";

    return error.status < 400 || error.status >= 500 || error.status === 408 || error.code.startsWith("http_");
}

/** The outcome of a decision that threw (pure). */
export function failedDecision(decision: Decision, error: unknown, at: number): DecisionOutcome {
    return error instanceof ApiRequestError && !isUnknownOutcome(error) ? { at, decision, error, kind: "refused" } : { at, decision, kind: "unknown" };
}
