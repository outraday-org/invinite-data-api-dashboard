import * as React from "react";

import type { Decision, DecisionOutcome } from "@/lib/approvals/decision";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useChangeApproval } from "@/lib/api/approvals-queries";
import { isNotFound } from "@/lib/api/errors";
import { useApiMutation } from "@/lib/api/mutations";
import { useKeyState } from "@/lib/api/queries";
import { forgetApprovalChallenge, useApprovalChallengeStore } from "@/lib/approvals/challenge-store";
import { failedDecision } from "@/lib/approvals/decision";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

import { ApprovalGone, ApprovalView } from "./approval-view";

/**
 * The approval page of one change an AI assistant prepared: reads it with the key of this browser and records a
 * person's yes or no with the link's one-time code. Approving runs nothing (the assistant applies it). Nothing is ever
 * decided without a click.
 */
export function ApprovalPage({ previewId }: { previewId: string }) {
    const scope = useApiKeyStore(store => store.apiKeyUpdatedAt);

    return (
        <PageContainer data-testid="approval-page" width="narrow">
            <PageHeader description="An AI assistant prepared this change in your Invinite Data account. It runs only if you approve it." title="Approve a change" />
            <Approval key={`${scope}:${previewId}`} previewId={previewId} />
        </PageContainer>
    );
}

function Approval({ previewId }: { previewId: string }) {
    const { me } = useKeyState();

    const challenge = useApprovalChallengeStore(store => store.byPreview[previewId]) as string | undefined;

    const { data: approval, dataUpdatedAt, error, isFetching, record, refetch, stopReading } = useChangeApproval(previewId);

    const [outcome, setOutcome] = React.useState<DecisionOutcome | null>(null);

    const [busy, setBusy] = React.useState<Decision | null>(null);

    // The state above disables the buttons one render later: a second click in between must find this.
    const deciding = React.useRef(false);

    // Nothing to invalidate: the answer is the new state (`record`).
    const approve = useApiMutation("approveChange", { invalidates: [] });

    const decline = useApiMutation("declineChange", { invalidates: [] });

    const reload = () => void refetch();

    const decide = async (decision: Decision) => {
        if (deciding.current || !challenge) return;

        deciding.current = true;

        setBusy(decision);

        setOutcome(null);

        try {
            const answer = await (decision === "approve" ? approve : decline).mutateAsync({ challenge, previewId });

            await record(answer);

            reload();

            // A decline is final: its code decides nothing any more.
            if (decision === "decline") forgetApprovalChallenge(previewId);
        }
        catch (failure) {
            // A read that began before the click says nothing about it.
            await stopReading();

            const failed = failedDecision(decision, failure, Date.now());

            setOutcome(failed);

            // Refused: somebody may have decided elsewhere. Unknown: the person asks for the state.
            if (failed.kind === "refused") reload();
        }
        finally {
            deciding.current = false;

            setBusy(null);
        }
    };

    if (isNotFound(error)) return <ApprovalGone lastState={approval?.state ?? null} me={me} />;

    if (!approval) {
        if (!error) return <Skeleton className="h-96 w-full" />;

        return <ErrorState action={<Button disabled={isFetching} onClick={reload} type="button" variant="outline">Try again</Button>} error={error} title="The change could not be loaded" />;
    }

    // A later read settles an unknown click, and a "decided already": the state it shows says it better.
    const settled = outcome !== null && dataUpdatedAt >= outcome.at && (outcome.kind === "unknown" || outcome.error.code === "conflict");

    return (
        <ApprovalView
            approval={approval}
            busy={busy}
            canDecide={challenge !== undefined}
            me={me}
            onDecide={decision => void decide(decision)}
            onReload={reload}
            outcome={settled ? null : outcome}
            reloading={isFetching}
            stale={error !== null}
        />
    );
}
