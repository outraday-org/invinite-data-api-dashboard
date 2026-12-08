import type { ComponentProps } from "react";

import { createFileRoute, notFound } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";

import { AlertDetailView } from "@/components/alerts/alert-detail-view";
import { EditAlertForm } from "@/components/alerts/alert-editor";
import { AlertsState } from "@/components/alerts/alert-parts";
import { useAlertActions } from "@/components/alerts/use-alert-actions";
import { useAlertDetailLabels } from "@/components/alerts/use-alert-detail-labels";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { fromAlert } from "@/lib/alerts/alert-form";
import { alertTypeLabel } from "@/lib/alerts/labels";
import { useAlert } from "@/lib/api/queries";
import { titleHead } from "@/lib/layout";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { IN_PLACE, optionalFlag } from "@/lib/url-state";

const alertSearchSchema = z.object({ edit: optionalFlag() });

export const Route = createFileRoute("/alerts/$id")({
    beforeLoad: ({ params }) => {
        if (!params.id.startsWith("alt_")) throw notFound();
    },
    component: AlertPage,
    head: () => titleHead("Alert"),
    validateSearch: alertSearchSchema,
});

/**
 * One alert (`GET /v1/alerts/{id}`): summary, status/actions, labelled configuration and a filtered event-log link;
 * "Duplicate"; `?edit=true` = the form in place (`updateAlert` with `version`).
 */
function AlertPage() {
    const scope = useApiKeyStore(store => store.apiKeyUpdatedAt);

    return <AlertPageContent key={scope} scope={scope} />;
}

function AlertPageContent({ scope }: { scope: number }) {
    const { id } = Route.useParams();

    const { edit } = Route.useSearch();

    const navigate = Route.useNavigate();

    const alert = useAlert(id);

    const actions = useAlertActions({
        onDeleted: () => void navigate({ to: "/alerts" }),
    });

    // The form starts from the alert as loaded when Edit opened; Reload (after a conflict) starts it again.
    const [formGeneration, setFormGeneration] = React.useState(0);

    const setEdit = (on: boolean) => void navigate({ ...IN_PLACE, search: { edit: on || undefined } });

    const title = alert.data ? `${alertTypeLabel(alert.data.type)} alert` : "Alert";

    if (alert.error || !alert.data) {
        return (
            <div className="flex flex-col gap-4">
                <PageHeader title={title} />
                {alert.error ? <AlertsState error={alert.error} notFound={`No alert ${id} on this account.`} title="Failed to load the alert" /> : <Skeleton className="h-64 w-full" />}
            </div>
        );
    }

    const loaded = alert.data;

    return (
        <div className="flex flex-col gap-4">
            {edit && <PageHeader description={`Editing version ${loaded.version}. The type never changes.`} title={`Edit ${title.toLowerCase()}`} />}
            {edit
                ? (
                        <EditAlertForm
                            alert={loaded}
                            initial={fromAlert(loaded)}
                            key={`${loaded.id}:${formGeneration}`}
                            onDone={() => setEdit(false)}
                            onReload={() =>
                                void alert.refetch().then(() => {
                                    if (useApiKeyStore.getState().apiKeyUpdatedAt === scope) setFormGeneration(current => current + 1);
                                })}
                        />
                    )
                : (
                        <ConnectedAlertDetail alert={loaded} busy={actions.busy.has(loaded.id)} onAction={action => actions.request(action, [loaded])} onEdit={() => setEdit(true)} />
                    )}
            {actions.dialog}
        </div>
    );
}

function ConnectedAlertDetail(props: Omit<ComponentProps<typeof AlertDetailView>, "labelCode">) {
    const labelCode = useAlertDetailLabels(props.alert);

    return <AlertDetailView {...props} labelCode={labelCode} />;
}
