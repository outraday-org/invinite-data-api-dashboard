import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";

import type { AlertType } from "@/lib/api/types";

import { CreateAlertForm } from "@/components/alerts/alert-editor";
import { AlertsState } from "@/components/alerts/alert-parts";
import { MacroAvailability } from "@/components/macro/macro-availability";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { fromAlert, prefilledDiscoveryAlertForm, prefilledForm } from "@/lib/alerts/alert-form";
import { ALERT_TYPES } from "@/lib/alerts/labels";
import { useAlert, useKeyState } from "@/lib/api/queries";
import { titleHead } from "@/lib/layout";
import { readDiscoveryAlertPrefill } from "@/lib/search/discovery-presets";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { optionalEnum, optionalText } from "@/lib/url-state";

/**
 * `?type=&symbol=` pre-fill the form (the "Create alert" entry points of ticker pages, task A4); `?from=<alert id>` =
 * "Duplicate" (the stored alert without its client reference id, which is unique per account); `?script=<scr id>
 * &version=<scv id>` = "Create alert from this version" (a `script` alert of that version), `?template=<key>` = "Use
 * template" (an `indicator` alert of that built-in template), `?prefill=<token>` = validated in-memory discovery
 * filter handoff (keeps sensitive saved state out of URLs).
 */
const newAlertSearchSchema = z.object({
    from: optionalText(64),
    prefill: optionalText(64),
    script: optionalText(64),
    series: optionalText(100),
    symbol: optionalText(64),
    template: optionalText(100),
    type: optionalEnum(ALERT_TYPES as [AlertType, ...Array<AlertType>]),
    version: optionalText(64),
});

export type NewAlertSearch = z.infer<typeof newAlertSearchSchema>;

export const Route = createFileRoute("/alerts/new")({
    component: NewAlertPage,
    head: () => titleHead("New alert"),
    validateSearch: newAlertSearchSchema,
});

/** The header's description of a pre-filled form (pure). */
export function newAlertDescription(search: NewAlertSearch) {
    if (search.from) return `A copy of ${search.from}; nothing is saved until you create it.`;

    if (search.prefill) return "Pre-filled from your discovery filter; review the scope and delivery, then confirm to create the alert.";

    if (search.version) return `A script alert of version ${search.version}${search.script ? ` (script ${search.script})` : ""}: add the symbol and interval, then create it.`;

    if (search.template) return `An indicator alert of the built-in template ${search.template}: add the symbol and interval, then create it.`;

    return "Pick a type, then what it watches, when it fires and where it is delivered. Check asks the API without creating anything.";
}

function NewAlertPage() {
    const scope = useApiKeyStore(store => store.apiKeyUpdatedAt);

    return <NewAlertContent key={scope} />;
}

export function NewAlertContent({ search: overrideSearch }: { search?: NewAlertSearch } = {}) {
    const routeSearch = Route.useSearch();

    const search = overrideSearch ?? routeSearch;

    const { me } = useKeyState();

    const source = useAlert(search.from ?? "");

    const header = (
        <PageHeader
            actions={
                search.script
                    ? (
                            <Link className="text-primary underline-offset-4 hover:underline" params={{ id: search.script }} to="/alerts/scripts/$id">
                                Back to the script
                            </Link>
                        )
                    : undefined
            }
            description={newAlertDescription(search)}
            title={search.from ? "Duplicate alert" : "New alert"}
        />
    );

    if (search.from && (source.error || !source.data)) {
        return (
            <div className="flex flex-col gap-4">
                {header}
                {source.error ? <AlertsState error={source.error} notFound={`No alert ${search.from} on this account.`} title="Failed to load the alert to copy" /> : <Skeleton className="h-64 w-full" />}
            </div>
        );
    }

    if (search.prefill) {
        const lookup = readDiscoveryAlertPrefill(search.prefill, me?.account.id);

        if (!lookup.ok) {
            return (
                <div className="flex flex-col gap-4">
                    {header}
                    <Notice badge="Prefill unavailable" title="Could not load discovery alert prefill">
                        {lookup.reason}
                    </Notice>
                </div>
            );
        }

        const hydrated = prefilledDiscoveryAlertForm(lookup.prefill);

        if (!hydrated.ok) {
            return (
                <div className="flex flex-col gap-4">
                    {header}
                    <Notice badge="Invalid prefill" title="Discovery alert prefill was rejected">
                        {hydrated.reason}
                    </Notice>
                </div>
            );
        }

        const remountKey = `prefill:${search.prefill}:${lookup.prefill.type}:${JSON.stringify(lookup.prefill.condition)}`;

        return (
            <div className="flex flex-col gap-4">
                {header}
                <CreateAlertForm duplicate={false} initial={hydrated.state} key={remountKey} />
            </div>
        );
    }

    const initial = source.data
        ? fromAlert(source.data, { duplicate: true })
        : prefilledForm(search.type, search.symbol, {
                series: search.series,
                template: search.template,
                version: search.version,
            });

    const form = <CreateAlertForm duplicate={Boolean(search.from)} initial={initial} initialScriptId={search.script} key={search.from ?? [search.type, search.symbol, search.series, search.version, search.template].map(part => part ?? "").join(":")} />;

    return (
        <div className="flex flex-col gap-4">
            {header}
            {initial.type === "macro" ? <MacroAvailability>{form}</MacroAvailability> : form}
        </div>
    );
}
