import { createFileRoute, notFound } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";

import { AlertsState } from "@/components/alerts/alert-parts";
import { DeliveriesView, TestDeliveryNotice } from "@/components/alerts/deliveries-view";
import { useWebhookActions, useWebhookAlerts } from "@/components/alerts/use-webhook-actions";
import { WebhookDetailView } from "@/components/alerts/webhook-detail-view";
import { WebhookEditorDialog } from "@/components/alerts/webhook-editor";
import { WebhookAlertsView } from "@/components/alerts/webhook-parts";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { Skeleton } from "@/components/ui/skeleton";
import { DELIVERY_STATUSES, TEST_POLL_MS, TEST_WATCH_MS, testTracking } from "@/lib/alerts/webhooks";
import { useWebhook, useWebhookDeliveriesInfinite } from "@/lib/api/queries";
import { titleHead } from "@/lib/layout";
import { IN_PLACE, optionalEnum, optionalFlag, optionalText } from "@/lib/url-state";

const webhookSearchSchema = z.object({
    edit: optionalFlag(),
    /** The delivery status filter over the loaded rows. */
    status: optionalEnum(DELIVERY_STATUSES),
    /** A test delivery to watch (`dlv_…`, from "Send test delivery"). */
    test: optionalText(64),
});

type WebhookSearch = z.infer<typeof webhookSearchSchema>;

export const Route = createFileRoute("/alerts/webhooks/$id")({
    beforeLoad: ({ params }) => {
        if (!params.id.startsWith("whk_")) throw notFound();
    },
    component: WebhookPage,
    head: () => titleHead("Webhook"),
    validateSearch: webhookSearchSchema,
});

/**
 * The delivery log with the watched test delivery: while it is pending / in flight (or not listed yet) the log is asked
 * again every `TEST_POLL_MS` for up to `TEST_WATCH_MS`, then polling stops and the notice says so. Keyed by the
 * delivery id, so each test starts its own 30 seconds.
 */
function Deliveries({ id, onChange, search }: { id: string; onChange: (patch: Partial<WebhookSearch>) => void; search: WebhookSearch }) {
    const testId = search.test ?? null;

    const [timedOut, setTimedOut] = React.useState(false);

    React.useEffect(() => {
        if (!testId) return;

        const timer = setTimeout(() => setTimedOut(true), TEST_WATCH_MS);

        return () => clearTimeout(timer);
    }, [testId]);

    const elapsed = timedOut ? TEST_WATCH_MS : 0;

    const deliveries = useWebhookDeliveriesInfinite(id, testId
        ? (pages) => {
                const tracking = testTracking(testId, pages.flatMap(page => page.data), elapsed);

                return tracking.state === "waiting" ? TEST_POLL_MS : false;
            }
        : undefined);

    const pages = deliveries.data?.pages ?? [];

    const tracking = testId ? testTracking(testId, pages.flatMap(page => page.data), elapsed) : null;

    return (
        <Section title="Deliveries">
            {testId && tracking && (
                <TestDeliveryNotice deliveryId={testId} onDismiss={() => onChange({ test: undefined })} onRefresh={() => void deliveries.refetch()} tracking={tracking} />
            )}
            <DeliveriesView
                highlight={testId}
                onStatusChange={status => onChange({ status: status ?? undefined })}
                state={{
                    error: deliveries.error,
                    hasNextPage: deliveries.hasNextPage,
                    isFetchingNextPage: deliveries.isFetchingNextPage,
                    isLoading: deliveries.isLoading,
                    onLoadMore: () => void deliveries.fetchNextPage(),
                    pages,
                }}
                status={search.status ?? null}
            />
        </Section>
    );
}

function WebhookAlerts({ id }: { id: string }) {
    return (
        <Section title="Alerts delivering here">
            <WebhookAlertsView state={useWebhookAlerts(id)} />
        </Section>
    );
}

/**
 * One webhook (`GET /v1/webhooks/{id}`): settings, status (a disabled one with its reason and "Re-enable"),
 * actions (test, rotate secret, edit — `?edit=true` —, disable, delete), the alerts delivering here
 * (`listAlerts?webhook_id=`), and its delivery log (`listWebhookDeliveries`, `?status=` over the loaded rows,
 * `?test=<delivery id>` watched after "Send test delivery").
 */
function WebhookPage() {
    const { id } = Route.useParams();

    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = (patch: Partial<WebhookSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const webhook = useWebhook(id);

    const actions = useWebhookActions({
        onDeleted: () => void navigate({ to: "/alerts/webhooks" }),
        onTested: (_, deliveryId) => onChange({ test: deliveryId }),
    });

    if (!webhook.data) {
        return (
            <div className="flex flex-col gap-4">
                <PageHeader title="Webhook" />
                {webhook.error ? <AlertsState error={webhook.error} notFound={`No webhook ${id} on this account.`} title="Failed to load the webhook" /> : <Skeleton className="h-64 w-full" />}
            </div>
        );
    }

    const loaded = webhook.data;

    return (
        <div className="flex flex-col gap-4">
            <WebhookDetailView busy={actions.busy.has(loaded.id)} onAction={action => actions.request(action, loaded)} onEdit={() => onChange({ edit: true })} webhook={loaded}>
                <WebhookAlerts id={loaded.id} />
                <Deliveries id={loaded.id} key={search.test ?? ""} onChange={onChange} search={search} />
            </WebhookDetailView>
            {search.edit && <WebhookEditorDialog onClose={() => onChange({ edit: undefined })} webhook={loaded} />}
            {actions.dialog}
        </div>
    );
}
