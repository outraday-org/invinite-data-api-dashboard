import * as React from "react";

import type { ChangeApproval, ChangeApprovalState, JsonValue, V2Me } from "@/lib/api/types";
import type { Decision, DecisionOutcome } from "@/lib/approvals/decision";

import { DetailRow } from "@/components/alerts/alert-parts";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Notice } from "@/components/ui/notice";
import { Section } from "@/components/ui/section";
import { PLAN_LABELS } from "@/lib/account";
import { operationOf } from "@/lib/api/request-meta";
import { hasHiddenText, visibleText } from "@/lib/approvals/visible-text";
import { formatInstant, formatNumber } from "@/lib/format";

import { ExactValue } from "./exact-value";

const clockTime = (instant: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" }).format(new Date(instant));

/** "4 min 5 s" until an instant (pure); null once this device's clock is past it. */
export function timeLeft(instant: string, now: number): null | string {
    const seconds = Math.ceil((Date.parse(instant) - now) / 1000);

    if (!(seconds > 0)) return null;

    const minutes = Math.floor(seconds / 60);

    return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}

function TimeLeft({ until }: { until: string }) {
    const [now, setNow] = React.useState(() => Date.now());

    React.useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);

        return () => clearInterval(timer);
    }, []);

    const left = timeLeft(until, now);

    return <span className="text-muted-foreground tabular-nums">{left ? `${left} left` : "should be over by now"}</span>;
}

/** Whose account decides: the key of this browser. */
export function accountText(me: null | V2Me): string {
    return me ? `${[me.account.name && visibleText(me.account.name), me.account.id && `(${me.account.id})`].filter(Boolean).join(" ")}, ${PLAN_LABELS[me.plan]} plan` : "The account of the API key in this browser. Its name could not be read.";
}

/** Where the change stands once nobody has to decide any more. */
const STATE_TEXT: Record<Exclude<ChangeApprovalState, "approved" | "pending">, { text: string; title: string; tone: "neutral" | "warn" }> = {
    applied: { text: "The assistant applied it once. This link cannot apply it again.", title: "This change was applied", tone: "neutral" },
    declined: { text: "It can never be applied. Nothing was changed.", title: "This change was declined", tone: "neutral" },
    executing: { text: "The assistant has sent it. The result is not recorded yet.", title: "This change is being applied", tone: "neutral" },
    failed: { text: "Nothing was changed. The assistant can correct the change and prepare it again.", title: "The API refused this change when it was applied", tone: "warn" },
    outcome_unknown: { text: "It was sent once and will not be sent again. Check the object itself before you ask for the same change.", title: "It is not known whether this change took effect", tone: "warn" },
};

/** The state in words, above the change. */
function StateNotice({ approval, busy, canDecide, onDecide }: { approval: ChangeApproval; busy: boolean; canDecide: boolean; onDecide: (decision: Decision) => void }) {
    if (approval.state === "pending") return null;

    if (approval.state === "approved") {
        return (
            <Notice
                action={canDecide ? <Button disabled={busy} onClick={() => onDecide("decline")} type="button" variant="outline">{busy ? "Working…" : "Withdraw the approval"}</Button> : undefined}
                badge="Approved"
                title="Nothing has run yet"
            >
                <p>{`Go back to the assistant and tell it that you approved. It then applies this change once. If it does not by ${clockTime(approval.expires_at)}, the approval ends and nothing runs.`}</p>
                {!canDecide && <p className="mt-1">To withdraw the approval, open the approval link again.</p>}
            </Notice>
        );
    }

    const { text, title, tone } = STATE_TEXT[approval.state];

    return <Notice title={title} tone={tone}>{text}</Notice>;
}

/**
 * The buttons are at the end of the page, the state at its top: once the change is no longer waiting, the state gets the
 * focus and comes into view, or a person who just clicked would only see the buttons go.
 */
function useShownDecision(state: ChangeApprovalState) {
    const ref = React.useRef<HTMLDivElement>(null);

    const wasPending = React.useRef(false);

    React.useEffect(() => {
        if (state === "pending") wasPending.current = true;
        else if (wasPending.current && ref.current) {
            wasPending.current = false;

            ref.current.focus();
        }
    });

    return ref;
}

/** One changed field: what it is now and what it becomes. */
function FieldChange({ after, before, name }: { after: JsonValue; before: JsonValue | undefined; name: string }) {
    return (
        <li className="flex flex-col gap-1.5 border-b py-3 last:border-b-0">
            <code className="font-mono text-xs font-medium break-all" dir="ltr">{visibleText(name)}</code>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-muted-foreground text-xs">Now</span>
                    {before === undefined ? <span className="text-muted-foreground px-2 py-1.5 text-xs">Not set</span> : <ExactValue value={before} />}
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-muted-foreground text-xs">After</span>
                    <ExactValue value={after} />
                </div>
            </div>
        </li>
    );
}

/** The exact values: new ones alone, changed ones beside what they replace, or the whole object a change without values hits. */
function ExactChange({ approval: { body, current, version_check: check } }: { approval: ChangeApproval }) {
    if (body && !current) {
        return <Section description="Nothing is stored under this yet." title="What is created"><ExactValue value={body} /></Section>;
    }

    return (
        <>
            {body && (
                <Section title="What changes">
                    <ul className="flex flex-col">
                        {/* The version a change is bound to is no change: "Edited meanwhile" says it. */}
                        {Object.entries(body).filter(([name, after]) => name !== "version" || after !== check.expected_version).map(([name, after]) => (
                            <FieldChange after={after} before={current && Object.hasOwn(current, name) ? current[name] : undefined} key={name} name={name} />
                        ))}
                    </ul>
                </Section>
            )}
            {current && (
                <Section description="As it was when the assistant prepared this change. Webhook addresses and secrets are left out." title="The object now">
                    <ExactValue value={current} />
                </Section>
            )}
        </>
    );
}

function Facts({ approval, me }: { approval: ChangeApproval; me: null | V2Me }) {
    const operation = operationOf(approval.operation_id);

    const target = Object.entries(approval.path_params);

    return (
        <dl className="flex flex-col">
            <DetailRow label="Account">{accountText(me)}</DetailRow>
            <DetailRow label="Operation">
                <code className="font-mono text-xs break-all">{visibleText(approval.operation_id)}</code>
                {operation && <span className="text-muted-foreground">{` ${operation.summary}`}</span>}
            </DetailRow>
            {target.length > 0 && (
                <DetailRow label="Target">
                    <div className="flex flex-col gap-1">
                        {target.map(([name, value]) => (
                            <div className="flex flex-wrap items-center gap-x-2" key={name}>
                                <span className="text-muted-foreground">{visibleText(name)}</span>
                                <ExactValue value={value} />
                            </div>
                        ))}
                    </div>
                </DetailRow>
            )}
            <DetailRow label="Edited meanwhile">
                {approval.version_check.mode === "version"
                    ? `Runs only if the object is still at version ${approval.version_check.expected_version ?? "?"}. If somebody edited it, nothing changes.`
                    : "Not checked: it also runs if the object was edited after this preview."}
            </DetailRow>
            <DetailRow label="Checked so far">
                {approval.checked === "validate_only" ? "The API ran every check of this change without saving it." : "The format only. The API can still refuse the change when it is applied."}
            </DetailRow>
            <DetailRow label="Cost">{approval.credits === 0 ? "No credits" : `${formatNumber(approval.credits)} ${approval.credits === 1 ? "credit" : "credits"}`}</DetailRow>
            <DetailRow label="Open until">
                <span className="mr-2">{formatInstant(approval.expires_at)}</span>
                {(approval.state === "pending" || approval.state === "approved") && <TimeLeft until={approval.expires_at} />}
            </DetailRow>
        </dl>
    );
}

/** The two buttons, last on the page: whoever reaches them has passed the whole change. Neither ever takes the focus. */
function DecisionBar({ approval, busy, canDecide, onDecide }: { approval: ChangeApproval; busy: Decision | null; canDecide: boolean; onDecide: (decision: Decision) => void }) {
    if (!canDecide) {
        return (
            <Notice title="Open the approval link again to decide" tone="warn">
                This page has no approval code. The code is the part of the link after #; it is kept only until the page is reloaded. Open the link exactly as the assistant gave it.
            </Notice>
        );
    }

    return (
        <div className="flex flex-col gap-3 border-t pt-5" data-testid="approval-decision">
            <p className="max-w-[68ch]">
                {`Approving runs nothing by itself. The assistant can then apply exactly this change, once, until ${clockTime(approval.expires_at)}. Declining is final.`}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
                <Button disabled={busy !== null} onClick={() => onDecide("decline")} size="lg" type="button" variant="outline">
                    {busy === "decline" ? "Declining…" : "Decline"}
                </Button>
                <Button disabled={busy !== null} onClick={() => onDecide("approve")} size="lg" type="button" variant={approval.irreversible ? "destructive" : "default"}>
                    {busy === "approve" ? "Approving…" : approval.irreversible ? "Approve (cannot be undone)" : "Approve"}
                </Button>
            </div>
        </div>
    );
}

const DECISION_WORDS: Record<Decision, string> = { approve: "approval", decline: "decline" };

/** What the last click led to, when it was no success. */
function OutcomeNotice({ onReload, outcome, reloading }: { onReload: () => void; outcome: DecisionOutcome | null; reloading: boolean }) {
    if (outcome?.kind === "unknown") {
        return (
            <Notice
                action={<Button disabled={reloading} onClick={onReload} type="button" variant="outline">{reloading ? "Loading…" : "Reload the state"}</Button>}
                badge="Unknown"
                title={`It is not known whether your ${DECISION_WORDS[outcome.decision]} arrived`}
                tone="warn"
            >
                No clear answer came back. Reload the state to see where the change stands; if it is still open, you can decide again.
            </Notice>
        );
    }

    if (outcome?.kind === "refused") return <ErrorState error={outcome.error} title={`Your ${DECISION_WORDS[outcome.decision]} was not recorded`} />;

    return null;
}

/** No such open change for this key: never existed, over, or another account's. The API does not say which. */
export function ApprovalGone({ lastState, me }: { lastState: ChangeApprovalState | null; me: null | V2Me }) {
    if (lastState === "pending") {
        return (
            <Notice title="This change has expired">
                It can no longer be approved or applied, and nothing was changed. Ask the assistant to prepare it again.
            </Notice>
        );
    }

    // Approved when last seen: normally it ran out unused, but a tab that slept for a day missed what came after.
    if (lastState !== null) {
        return (
            <Notice title="This approval is over">
                The change can no longer be applied. If the assistant did not say that it applied it, nothing was changed; check the object itself if you are not sure.
            </Notice>
        );
    }

    return (
        <Notice title="No open change behind this link">
            <p>A prepared change is open for five minutes. This one is over, the link is incomplete, or it was prepared in another account.</p>
            <p className="mt-1">{`This page reads with the key of: ${accountText(me)}. To use another account, change the API key at the top right. Otherwise ask the assistant to prepare the change again.`}</p>
        </Notice>
    );
}

/**
 * One prepared change (pure): where it stands, what it does, the exact values, then the decision. A person decides from
 * this page alone, so every value is whole and every hidden character is written out.
 */
export function ApprovalView({ approval, busy, canDecide, me, onDecide, onReload, outcome, reloading, stale }: {
    approval: ChangeApproval;
    busy: Decision | null;
    /** The page holds the link's one-time code. */
    canDecide: boolean;
    me: null | V2Me;
    onDecide: (decision: Decision) => void;
    onReload: () => void;
    outcome: DecisionOutcome | null;
    reloading: boolean;
    /** The last read of the state failed: what is shown may be old. */
    stale: boolean;
}) {
    const unknown = outcome?.kind === "unknown";

    const hidden = hasHiddenText([approval.path_params, approval.body, approval.current]);

    const stateRef = useShownDecision(approval.state);

    return (
        <div className="flex flex-col gap-6">
            {approval.state !== "pending" && !unknown && (
                <div className="scroll-mt-20 outline-none" ref={stateRef} tabIndex={-1}>
                    <StateNotice approval={approval} busy={busy !== null} canDecide={canDecide} onDecide={onDecide} />
                </div>
            )}
            <Section title="The change">
                <p className="text-base font-medium wrap-break-word" data-testid="approval-summary">{visibleText(approval.summary)}</p>
                <ul className="flex max-w-[68ch] list-disc flex-col gap-1 pl-4 wrap-break-word">
                    {approval.effects.map((effect, index) => <li key={index}>{visibleText(effect)}</li>)}
                </ul>
                {approval.irreversible && <Notice badge="Permanent" title="This cannot be undone" tone="warn" />}
                {hidden && (
                    <Notice badge="Hidden characters" title="Some values contain characters you cannot see" tone="warn">
                        Each is written out below as a code such as \u200b. Decline if you did not expect them.
                    </Notice>
                )}
                <Facts approval={approval} me={me} />
            </Section>
            <ExactChange approval={approval} />
            {stale && !unknown && (
                <Notice action={<Button disabled={reloading} onClick={onReload} type="button" variant="outline">Reload the state</Button>} title="The current state could not be read" tone="warn">
                    What you see may be out of date.
                </Notice>
            )}
            <OutcomeNotice onReload={onReload} outcome={outcome} reloading={reloading} />
            {approval.state === "pending" && !unknown && <DecisionBar approval={approval} busy={busy} canDecide={canDecide} onDecide={onDecide} />}
        </div>
    );
}
