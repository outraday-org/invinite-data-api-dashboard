import * as React from "react";
import { toast } from "sonner";

import type { WebhookErrors, WebhookFormState } from "@/lib/alerts/webhooks";
import type { Webhook } from "@/lib/api/types";

import { SecretOnceDialog } from "@/components/alerts/secret-once-dialog";
import { WebhookFormView } from "@/components/alerts/webhook-form-view";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { emptyWebhookForm, forgetHeaderValues, takeSecret, toCreateWebhookBody, toUpdateWebhookBody, webhookErrorsOf, webhookFormOf } from "@/lib/alerts/webhooks";
import { ApiRequestError, errorDescription } from "@/lib/api/errors";
import { useApiMutation, useIdempotencyKey } from "@/lib/api/mutations";
import { WEBHOOK_QUERY_KEYS } from "@/lib/api/queries";

/** A refused create / edit: a 400's problems under their fields, anything else as one error above the buttons. */
function refusal(error: unknown): { errors: WebhookErrors; other: unknown } {
    if (error instanceof ApiRequestError && error.status === 400) return { errors: webhookErrorsOf(error), other: null };

    return { errors: {}, other: error };
}

type Created = { webhook: Webhook; secret: string };

/**
 * Create (`webhook` null) or edit a webhook in a dialog. A create sends ONE `Idempotency-Key` per submission
 * (a double click or a retry after a lost answer makes one webhook), then shows the signing secret ONCE
 * (`SecretOnceDialog`): `takeSecret` moved it out of the answer, the mutation is reset on close, and `onCreated` gets
 * the webhook without it. An edit sends only what changed (`toUpdateWebhookBody`). Header values are write-only:
 * once a write settled, its input forgets them (`forgetHeaderValues`), so the mutation cache keeps names only.
 */
export function WebhookEditorDialog({ onClose, onCreated, webhook }: { webhook: null | Webhook; onClose: () => void; onCreated?: (webhook: Webhook) => void }) {
    const mode = webhook ? "edit" : "create";

    const [state, setState] = React.useState<WebhookFormState>(() => (webhook ? webhookFormOf(webhook) : emptyWebhookForm()));

    const [errors, setErrors] = React.useState<WebhookErrors>({});

    const [other, setOther] = React.useState<unknown>(null);

    const [created, setCreated] = React.useState<Created | null>(null);

    const create = useApiMutation("createWebhook", { invalidates: [WEBHOOK_QUERY_KEYS.list] });

    const update = useApiMutation("updateWebhook", { invalidates: [WEBHOOK_QUERY_KEYS.list, WEBHOOK_QUERY_KEYS.webhook] });

    const idempotency = useIdempotencyKey();

    const fail = (error: unknown) => {
        const next = refusal(error);

        setErrors(next.errors);

        setOther(next.other);
    };

    const onSubmit = async () => {
        setOther(null);

        if (!webhook) {
            const { body, errors: local } = toCreateWebhookBody(state);

            setErrors(local);

            if (Object.keys(local).length > 0) return;

            const input = { body, idempotencyKey: idempotency.keyFor(body) };

            try {
                const answer = await create.mutateAsync(input);

                idempotency.settle(null);

                // The secret leaves the answer object here: the mutation's state keeps the webhook only.
                const secret = takeSecret(answer);

                if (secret) setCreated({ secret, webhook: answer });
                else {
                    toast.success(`Webhook ${answer.id} created`);

                    onClose();

                    onCreated?.(answer);
                }
            }
            catch (error) {
                idempotency.settle(error);

                fail(error);
            }
            finally {
                forgetHeaderValues(input);
            }

            return;
        }

        const { body, errors: local } = toUpdateWebhookBody(state, webhook);

        setErrors(local);

        if (Object.keys(local).length > 0) return;

        const input = { body, id: webhook.id };

        try {
            await update.mutateAsync(input);

            toast.success(`Webhook ${webhook.id} saved`);

            onClose();
        }
        catch (error) {
            fail(error);
        }
        finally {
            forgetHeaderValues(input);
        }
    };

    if (created) {
        return (
            <SecretOnceDialog
                onClose={() => {
                    const done = created.webhook;

                    create.reset();

                    setCreated(null);

                    // Closed first: a caller that navigates on `onCreated` gets the last word.
                    onClose();

                    onCreated?.(done);
                }}
                secret={created.secret}
                title="Signing secret for the new webhook"
                webhookId={created.webhook.id}
            />
        );
    }

    const pending = create.isPending || update.isPending;

    return (
        <Dialog onOpenChange={open => !open && !pending && onClose()} open>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{webhook ? `Edit ${webhook.id}` : "New webhook"}</DialogTitle>
                    <DialogDescription>
                        {webhook
                            ? "Only what you change is sent. Header values are write-only: keep the stored headers, replace them all, or remove them."
                            : "A webhook endpoint for your alerts. Its signing secret is shown once, right after it is created."}
                    </DialogDescription>
                </DialogHeader>
                <WebhookFormView
                    errors={errors}
                    mode={mode}
                    notice={other ? <ErrorState message={errorDescription(other as Error)} title={webhook ? "The API refused the change" : "The API refused the webhook"} /> : null}
                    onCancel={onClose}
                    onChange={(next) => {
                        setState(next);

                        setOther(null);
                    }}
                    onSubmit={() => void onSubmit()}
                    pending={pending}
                    state={state}
                    storedHeaderNames={webhook?.header_names ?? []}
                />
            </DialogContent>
        </Dialog>
    );
}
