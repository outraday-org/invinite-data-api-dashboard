import { Link } from "@tanstack/react-router";

import type { Alert, WebhookDeliveryStatus, WebhookStatus } from "@/lib/api/types";

import { AlertsState } from "@/components/alerts/alert-parts";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { alertTypeLabel } from "@/lib/alerts/labels";
import { alertsUsingText, DELIVERY_STATUS_INFO, webhookDisabledText } from "@/lib/alerts/webhooks";

/** A webhook's status; the tooltip says why it is disabled (`disabled_reason`). */
export function WebhookStatusBadge({ disabledReason, status }: { disabledReason: null | string; status: WebhookStatus }) {
    const reason = webhookDisabledText(disabledReason);

    const active = status === "active";

    return (
        <StatusBadge
            label={active ? "Active" : "Disabled"}
            reason={reason}
            tone={active ? "default" : "destructive"}
            tooltip={reason ?? (active ? "Deliveries go out." : "No deliveries go out.")}
        />
    );
}

/** A delivery's status with its meaning in the tooltip. */
export function DeliveryStatusBadge({ status }: { status: WebhookDeliveryStatus }) {
    const info = DELIVERY_STATUS_INFO[status];

    return <StatusBadge label={info.label} prefix="Delivery" tone={info.tone} tooltip={info.meaning} />;
}

export type WebhookAlertsState = { alerts: ReadonlyArray<Alert>; error: unknown; hasMore: boolean; isLoading: boolean };

/**
 * The alerts that deliver to a webhook (pure; the first page of `GET /v1/alerts?webhook_id=`): a count — "N"
 * when it is the only page, "N+" when more exist — and the page's alerts as links.
 */
export function WebhookAlertsView({ state }: { state: WebhookAlertsState }) {
    const { alerts, error, hasMore, isLoading } = state;

    if (isLoading) return <Skeleton className="h-10 w-full" />;

    if (error) return <AlertsState error={error} title="Failed to load the alerts using this webhook" />;

    if (alerts.length === 0) return <p className="text-muted-foreground" data-testid="webhook-alerts">No alert delivers here.</p>;

    const one = alerts.length === 1 && !hasMore;

    return (
        <div className="flex flex-col gap-1" data-testid="webhook-alerts">
            <p className="font-medium">{`${alertsUsingText(alerts.length, hasMore)} ${one ? "alert delivers" : "alerts deliver"} here`}</p>
            <ul className="flex flex-wrap gap-x-3 gap-y-1">
                {alerts.map(alert => (
                    <li key={alert.id}>
                        <Link className="underline-offset-4 hover:underline" params={{ id: alert.id }} to="/alerts/$id">
                            {`${alertTypeLabel(alert.type)} · ${alert.client_reference_id ?? alert.id}`}
                        </Link>
                    </li>
                ))}
            </ul>
            {hasMore && <p className="text-muted-foreground">More alerts use it: the first page is listed.</p>}
        </div>
    );
}
