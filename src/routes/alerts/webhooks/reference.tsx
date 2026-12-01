import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { WebhookReferenceView } from "@/components/alerts/webhook-reference-view";
import { PageHeader } from "@/components/ui/page-header";
import { WEBHOOK_ENVELOPE, WEBHOOKS } from "@/lib/api/operations.gen";
import { titleHead } from "@/lib/layout";
import { IN_PLACE } from "@/lib/url-state";

export const WEBHOOK_ALERT_TYPES = WEBHOOKS.find(entry => entry.type === "alert.fired")?.data.variants?.map(variant => variant.value) ?? [];

// Keep an explicit valid query on invalid input: Netlify can pass the old query through a queryless redirect.
export const DEFAULT_WEBHOOK_ALERT_TYPE = WEBHOOK_ALERT_TYPES[0];

export const webhookSearchSchema = z.object({ type: z.enum(WEBHOOK_ALERT_TYPES).optional().catch(DEFAULT_WEBHOOK_ALERT_TYPE) });

export const Route = createFileRoute("/alerts/webhooks/reference")({
    component: WebhooksPage,
    head: () => titleHead("Webhook reference"),
    validateSearch: webhookSearchSchema,
});

/** The webhook payloads a webhook receives, from the pinned spec's `x-webhooks` (no request: no credits). */
function WebhooksPage() {
    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    return (
        <div className="flex flex-col gap-4">
            <PageHeader
                description={`The ${WEBHOOKS.length} payloads your webhooks receive, as the pinned API spec defines them: when each is sent, its fields, the signature headers and how your answer is read.`}
                title="Webhook reference"
            />
            <WebhookReferenceView envelope={WEBHOOK_ENVELOPE} onTypeChange={type => void navigate({ ...IN_PLACE, hash: `webhook-alert.fired-${type}`, search: { type } })} selectedType={search.type} webhooks={WEBHOOKS} />
        </div>
    );
}
