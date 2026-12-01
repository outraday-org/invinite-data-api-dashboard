import * as React from "react";
import { toast } from "sonner";

import type { WebhookAlertsState } from "@/components/alerts/webhook-parts";
import type { WebhookAction } from "@/components/alerts/webhooks-list-view";
import type { Webhook } from "@/lib/api/types";

import { SecretOnceDialog } from "@/components/alerts/secret-once-dialog";
import { WebhookAlertsView } from "@/components/alerts/webhook-parts";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { takeSecret } from "@/lib/alerts/webhooks";
import { errorDescription } from "@/lib/api/errors";
import { useApiMutation } from "@/lib/api/mutations";
import { ALERT_QUERY_KEYS, useAlertsInfinite, WEBHOOK_QUERY_KEYS } from "@/lib/api/queries";
import { formatInstant } from "@/lib/format";

type Target = Pick<Webhook, "id" | "url">;

/** The confirm dialog's words for an action on a webhook (pure, tested). Every webhook action asks first. */
export function webhookConfirmWords(action: WebhookAction, target: Target): { confirmLabel: string; destructive: boolean; effect: string; title: string } {
    switch (action) {
        case "delete": return {
            confirmLabel: "Delete webhook",
            destructive: true,
            effect: "Deleting this webhook stops alerts from delivering to it. This cannot be undone.",
            title: "Delete this webhook?",
        };

        case "disable": return {
            confirmLabel: "Disable",
            destructive: false,
            effect: `Deliveries to ${target.url} pause until you re-enable the webhook.`,
            title: "Disable this webhook?",
        };

        case "enable": return {
            confirmLabel: "Re-enable",
            destructive: false,
            effect: `Deliveries to ${target.url} start again, and its failure counter resets to 0.`,
            title: "Re-enable this webhook?",
        };

        case "rotate": return {
            confirmLabel: "Rotate secret",
            destructive: false,
            effect: "A new signing secret is created and shown once. For 24 hours every delivery carries a signature with the current secret AND the new one (until the time the answer names), so your endpoint can switch over; after that only the new secret signs.",
            title: "Rotate the signing secret?",
        };

        case "test": return {
            confirmLabel: "Send test delivery",
            destructive: false,
            effect: `Sends one signed webhook.test event to ${target.url} — a real request to your endpoint. Its delivery shows in the webhook’s delivery log.`,
            title: "Send a test delivery?",
        };
    }
}

/** The alerts that deliver to a webhook: the first page of `GET /v1/alerts?webhook_id=` (task 1's filter). */
export function useWebhookAlerts(id: string): WebhookAlertsState {
    const alerts = useAlertsInfinite({ webhookId: id });

    const first = alerts.data?.pages.at(0);

    return { alerts: first?.data ?? [], error: alerts.error, hasMore: first?.has_more ?? false, isLoading: alerts.isLoading };
}

/** The delete dialog's list of the alerts using the webhook (mounted only while the dialog is open). */
function WebhookAlertsInDialog({ id }: { id: string }) {
    return <WebhookAlertsView state={useWebhookAlerts(id)} />;
}

type Pending = { action: WebhookAction; target: Target };

type Shown = { webhookId: string; expiresAt: string; secret: string };

/**
 * The actions of a webhook (list rows and the detail page): send a test delivery, rotate the secret, disable /
 * re-enable, delete — each only after `ConfirmAction` stated the effect (the delete dialog also lists the alerts that
 * deliver there). A rotation shows the new secret ONCE (`SecretOnceDialog`, the mutation reset on close). One toast per
 * outcome (a test's is the watched delivery's notice); `onTested` gets the accepted test (its delivery id is then
 * watched), `onDeleted` the deleted id.
 */
export function useWebhookActions({ onDeleted, onTested }: { onDeleted?: (id: string) => void; onTested?: (id: string, deliveryId: string) => void } = {}) {
    const [pending, setPending] = React.useState<null | Pending>(null);

    const [busy, setBusy] = React.useState<ReadonlySet<string>>(new Set());

    const [shown, setShown] = React.useState<null | Shown>(null);

    const one = [WEBHOOK_QUERY_KEYS.list, WEBHOOK_QUERY_KEYS.webhook];

    const test = useApiMutation("testWebhook", { invalidates: [WEBHOOK_QUERY_KEYS.deliveries] });

    const rotate = useApiMutation("rotateWebhookSecret", { invalidates: one });

    const update = useApiMutation("updateWebhook", { invalidates: one });

    // The alerts that named it stop sending to it: their lists show the change.
    const remove = useApiMutation("deleteWebhook", { invalidates: [WEBHOOK_QUERY_KEYS.list, ALERT_QUERY_KEYS.list, ALERT_QUERY_KEYS.alert] });

    const mark = (id: string, on: boolean) => setBusy((current) => {
        const next = new Set(current);

        if (on) next.add(id);
        else next.delete(id);

        return next;
    });

    const run = async ({ action, target }: Pending) => {
        mark(target.id, true);

        try {
            switch (action) {
                case "delete": {
                    await remove.mutateAsync({ id: target.id });

                    toast.success(`Deleted ${target.id}`);

                    onDeleted?.(target.id);

                    break;
                }

                case "disable":
                case "enable": {
                    await update.mutateAsync({ body: { status: action === "enable" ? "active" : "disabled" }, id: target.id });

                    toast.success(action === "enable" ? `Re-enabled ${target.id}` : `Disabled ${target.id}`);

                    break;
                }

                case "rotate": {
                    const answer = await rotate.mutateAsync({ id: target.id });

                    // The secret leaves the answer object here: the mutation's state keeps only the expiry.
                    const secret = takeSecret(answer);

                    if (secret) setShown({ expiresAt: answer.previous_secret_expires_at, secret, webhookId: target.id });

                    break;
                }

                case "test": {
                    const accepted = await test.mutateAsync({ id: target.id });

                    // No toast: the watched delivery's notice on the webhook page is the one message.
                    onTested?.(target.id, accepted.delivery_id);

                    break;
                }
            }
        }
        catch (error) {
            toast.error(`Could not ${action === "rotate" ? "rotate the secret of" : action} ${target.id}`, { description: errorDescription(error as Error) });
        }
        finally {
            mark(target.id, false);
        }
    };

    const request = (action: WebhookAction, target: Target) => setPending({ action, target });

    const confirm = async () => {
        if (!pending) return;

        await run(pending);

        setPending(null);
    };

    const words = pending ? webhookConfirmWords(pending.action, pending.target) : null;

    const dialog = (
        <>
            {words && pending && (
                <ConfirmAction
                    confirmLabel={words.confirmLabel}
                    destructive={words.destructive}
                    details={pending.action === "delete" ? <WebhookAlertsInDialog id={pending.target.id} /> : null}
                    effect={words.effect}
                    ids={[pending.target.id]}
                    noun="webhook"
                    onConfirm={() => void confirm()}
                    onOpenChange={open => !open && setPending(null)}
                    open
                    pending={busy.has(pending.target.id)}
                    title={words.title}
                />
            )}
            {shown && (
                <SecretOnceDialog
                    note={`The previous secret keeps signing deliveries (beside the new one) until ${formatInstant(shown.expiresAt)}.`}
                    onClose={() => {
                        rotate.reset();

                        setShown(null);
                    }}
                    secret={shown.secret}
                    title="New signing secret"
                    webhookId={shown.webhookId}
                />
            )}
        </>
    );

    return { busy, dialog, request };
}
