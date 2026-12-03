import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { useWebhookActions } from "@/components/alerts/use-webhook-actions";
import { WebhookEditorDialog } from "@/components/alerts/webhook-editor";
import { WebhooksListView } from "@/components/alerts/webhooks-list-view";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { listState } from "@/lib/api/list-state";
import { useWebhooksInfinite } from "@/lib/api/queries";
import { titleHead } from "@/lib/layout";
import { IN_PLACE, optionalFlag } from "@/lib/url-state";

const webhooksSearchSchema = z.object({ new: optionalFlag() });

export const Route = createFileRoute("/alerts/webhooks/")({
    component: WebhooksPage,
    head: () => titleHead("Webhooks"),
    validateSearch: webhooksSearchSchema,
});

/**
 * The account's webhooks (`GET /v1/webhooks`): where alerts are delivered. "New webhook" (`?new=true`)
 * opens the create dialog (the secret is shown once after it); row actions test / rotate / disable / re-enable /
 * delete (confirmed). A created webhook opens its page; a test opens it with the delivery watched (`?test=`).
 */
function WebhooksPage() {
    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const webhooks = useWebhooksInfinite();

    const actions = useWebhookActions({
        onTested: (id, deliveryId) => void navigate({ params: { id }, search: { test: deliveryId }, to: "/alerts/webhooks/$id" }),
    });

    const setNew = (on: boolean) => void navigate({ ...IN_PLACE, search: { new: on || undefined } });

    return (
        <div className="flex flex-col gap-4">
            <PageHeader
                actions={<Button onClick={() => setNew(true)} type="button">New webhook</Button>}
                description="Alerts are delivered to these webhooks, listed oldest first. Each delivery is signed with the webhook’s secret. Listing them costs no credits."
                title="Webhooks"
            />
            <WebhooksListView
                actions={{ busy: actions.busy, onAction: (action, webhook) => actions.request(action, webhook) }}
                state={listState(webhooks)}
            />
            {search.new && (
                <WebhookEditorDialog
                    onClose={() => setNew(false)}
                    onCreated={webhook => void navigate({ params: { id: webhook.id }, to: "/alerts/webhooks/$id" })}
                    webhook={null}
                />
            )}
            {actions.dialog}
        </div>
    );
}
