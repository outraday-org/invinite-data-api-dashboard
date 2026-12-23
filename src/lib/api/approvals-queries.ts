import { useQueryClient } from "@tanstack/react-query";

import { useApiKeyStore } from "@/lib/stores/api-key-store";

import type { ChangeApproval } from "./types";

import { isNotFound } from "./errors";
import { useEarningsQuery } from "./queries";
import { getChangeApproval } from "./server-functions-approvals";

const approvalKey = (previewId: string) => ["v2", "change-approval", previewId];

/** While the assistant is expected to apply an approved change. */
const WATCH_MS = 5000;

/**
 * When to read the change again (pure). An open one right after it should have expired: the API says when that is, not
 * this device's clock, so a clock that runs ahead only asks again. An approved one until it was applied or has ended;
 * never after a final state or a 404.
 */
export function approvalPollDelay(approval: ChangeApproval | undefined, error: unknown, now: number): false | number {
    if (!approval || isNotFound(error)) return false;

    switch (approval.state) {
        case "approved":
        case "executing":
            return WATCH_MS;
        case "pending": {
            const left = Date.parse(approval.expires_at) - now;

            return left > 0 ? left + 1000 : 3 * WATCH_MS;
        }
        default:
            return false;
    }
}

/**
 * One change an assistant prepared (0 credits). Status-aware: the page renders every refusal. Never served from an
 * earlier read: a tab that comes back asks again before anybody decides. `record` puts the answer of a decision in
 * place of what was read (the watch of an approved change starts from it); `stopReading` drops a read under way, which
 * may have seen the change as it was before the click.
 */
export function useChangeApproval(previewId: string) {
    const queryClient = useQueryClient();

    const keyVersion = useApiKeyStore(store => store.apiKeyUpdatedAt);

    // As `useEarningsQuery` completes it.
    const fullKey = [...approvalKey(previewId), String(keyVersion)];

    const stopReading = () => queryClient.cancelQueries({ exact: true, queryKey: fullKey });

    const query = useEarningsQuery<ChangeApproval>({
        enabled: true,
        errorMessage: null,
        load: apiKey => getChangeApproval({ data: { apiKey, previewId } }),
        queryKey: approvalKey(previewId),
        refetchInterval: ({ state }) => approvalPollDelay(state.data, state.error, Date.now()),
        refetchOnWindowFocus: "always",
        staleTime: 0,
    });

    return {
        ...query,
        record: async (answer: ChangeApproval) => {
            await stopReading();

            // A copy: the panel lists the request of the original under "Writes", not as this page's read.
            queryClient.setQueryData(fullKey, { ...answer });
        },
        stopReading,
    };
}
