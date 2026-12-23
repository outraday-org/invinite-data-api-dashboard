import type { QueryKey } from "@tanstack/react-query";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as React from "react";

import { useApiKeyStore } from "@/lib/stores/api-key-store";

import { ApiRequestError, rethrowApiError } from "./errors";
import { batchAlertUsers, deleteAlertUser, pauseAlertUser, resumeAlertUser, updateAlertUser, updateAlertUserDefaults } from "./server-functions-alert-users";
import { batchAlerts, createAlert, deleteAlert, pauseAlert, resumeAlert, testAlert, updateAlert } from "./server-functions-alerts";
import { approveChange, declineChange } from "./server-functions-approvals";
import { createBulkExport, getBulkExportDownload, getBulkFileDownload } from "./server-functions-bulk";
import { createScript, createScriptVersion, deleteScript } from "./server-functions-scripts";
import { createWebhook, deleteWebhook, rotateWebhookSecret, testWebhook, updateWebhook } from "./server-functions-webhooks";

/**
 * The write layer (backend tasks/data-api-dashboard 2-alerts task 2): one entry per write operation (A3 appends the
 * webhook writes, A4 the alert-user / script writes), each a `POST` server function. The two bulk downloads
 * (`getBulkFileDownload`, `getBulkExportDownload`, sec-bulk-downloads task 8) are reads in the API, but each one counts
 * against the account's daily download cap and answers a short-lived signed URL: they run like writes — only on a click,
 * never cached (`gcTime: 0`, reset once the click used the URL), their answer redacted in the request panel.
 */
const WRITES = {
    approveChange,
    batchAlerts,
    batchAlertUsers,
    createAlert,
    createBulkExport,
    createScript,
    createScriptVersion,
    createWebhook,
    declineChange,
    deleteAlert,
    deleteAlertUser,
    deleteScript,
    deleteWebhook,
    getBulkExportDownload,
    getBulkFileDownload,
    pauseAlert,
    pauseAlertUser,
    resumeAlert,
    resumeAlertUser,
    rotateWebhookSecret,
    testAlert,
    testWebhook,
    updateAlert,
    updateAlertUser,
    updateAlertUserDefaults,
    updateWebhook,
};

export type WriteOperationId = keyof typeof WRITES;

type WriteFunction<TOperation extends WriteOperationId> = (typeof WRITES)[TOperation];

/** A write's input without the key (the hook adds the stored one). */
export type WriteInput<TOperation extends WriteOperationId> = Omit<Parameters<WriteFunction<TOperation>>[0]["data"], "apiKey">;

export type WriteResult<TOperation extends WriteOperationId> = Awaited<ReturnType<WriteFunction<TOperation>>>;

/** What a successful write makes stale: query key prefixes (every query whose key starts with one is refetched). */
export type Invalidates<TOperation extends WriteOperationId> = ((result: WriteResult<TOperation>, input: WriteInput<TOperation>) => ReadonlyArray<QueryKey>) | ReadonlyArray<QueryKey>;

/** The mutation key of a write (the API inspector lists settled writes by it). */
export const writeMutationKey = (operationId: WriteOperationId) => ["write", operationId] as const;

/**
 * Runs one write through its server function. No optimistic update: on success the listed query keys are refetched
 * (the page shows the server's answer); on error the caller gets the revived `ApiRequestError` (status, code, `param`,
 * `errors[]`, request id) and decides — this hook never toasts, so nothing is said twice. Never retried. Buttons
 * disable themselves while `isPending` (only `createAlert` / A3's `createWebhook` / `createBulkExport` take an
 * `Idempotency-Key`). `gcTime` = how long a settled write stays in the cache once no component holds it (default 5
 * minutes, the request panel's "Writes"); `0` drops it at once (the bulk downloads' signed URL).
 */
export function useApiMutation<TOperation extends WriteOperationId>(operationId: TOperation, { gcTime, invalidates }: { gcTime?: number; invalidates: Invalidates<TOperation> }) {
    const queryClient = useQueryClient();

    const apiKey = useApiKeyStore(s => s.apiKey);

    return useMutation<WriteResult<TOperation>, Error, WriteInput<TOperation>>({
        ...(gcTime === undefined ? {} : { gcTime }),
        mutationFn: (input) => {
            // One table of server functions with different inputs: the entry of `operationId` takes `WriteInput<TOperation>`.
            const run = WRITES[operationId] as unknown as (options: { data: unknown }) => Promise<WriteResult<TOperation>>;

            return run({ data: { ...input, apiKey: apiKey ?? undefined } }).catch(rethrowApiError);
        },
        mutationKey: writeMutationKey(operationId),
        onSuccess: async (result, input) => {
            const keys = typeof invalidates === "function" ? invalidates(result, input) : invalidates;

            await Promise.all(keys.map(queryKey => queryClient.invalidateQueries({ queryKey })));
        },
        retry: false,
    });
}

type HeldKey = { body: string; key: string };

/**
 * The `Idempotency-Key` of a create (pure rule): the same body as the held submission keeps its key (a double click, a
 * retry after a lost answer — the API replays the first answer instead of creating twice); another body gets a new key.
 */
export function idempotencyKeyFor(held: HeldKey | null, body: unknown, newKey: () => string): HeldKey {
    const text = JSON.stringify(body);

    return held?.body === text ? held : { body: text, key: newKey() };
}

/** Answers after which the create may still have happened (or is happening): the retry must replay, not create again. */
const UNDECIDED = (error: ApiRequestError) => error.code === "idempotency_in_flight" || error.status === 502 || error.status === 504;

/**
 * Whether a finished submission ends its key: a success or an API answer that decided (a 4xx, a 500 / 503 from the API
 * itself; a corrected form is a new submission) ends it. It is kept for the retry after a transport failure, a 409
 * `idempotency_in_flight` and a gateway 502 / 504 — no answer of the API, so the create may have happened.
 */
export function endsSubmission(error: unknown) {
    if (error === null) return true;

    return error instanceof ApiRequestError && !UNDECIDED(error);
}

/** One key per form submission, held across retries of the same body (`idempotencyKeyFor`, `endsSubmission`). */
export function useIdempotencyKey() {
    const held = React.useRef<HeldKey | null>(null);

    return React.useMemo(() => ({
        /** The key to send with this body. */
        keyFor(body: unknown) {
            held.current = idempotencyKeyFor(held.current, body, () => crypto.randomUUID());

            return held.current.key;
        },
        /** Call when the submission finished: `null` = success, else the error. */
        settle(error: unknown) {
            if (endsSubmission(error)) held.current = null;
        },
    }), []);
}
