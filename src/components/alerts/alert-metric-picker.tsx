import * as React from "react";

import type { V2MetricCatalogEntry } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { OPERATIONS } from "@/lib/api/operations.gen";
import { useMetricCatalogInfinite } from "@/lib/api/queries";
import { statementLabel } from "@/lib/reference/catalog";
import { knownMetricName } from "@/lib/screen/screen-field-names";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

function metricCategory(metric: V2MetricCatalogEntry): string {
    if (metric.metric_id.startsWith("growth_")) return "Growth";

    if (metric.metric_id.startsWith("ratio_")) return "Ratio";

    return metric.statement ? statementLabel(metric.statement) : "Metric";
}

/** Same addressability rule as the API alert metric catalog: CAGR windows and segment facts are not rule inputs. */
export const isAlertMetricChoice = (
    metric: Pick<V2MetricCatalogEntry, "metric_id">,
): boolean =>
    !metric.metric_id.startsWith("cagr_")
    && !metric.metric_id.startsWith("seg_");

function MetricCatalogPages({
    onLoaded,
}: {
    onLoaded: (metrics: ReadonlyArray<V2MetricCatalogEntry>) => void;
}) {
    const query = useMetricCatalogInfinite({ enabled: true });

    React.useEffect(() => {
        if (query.data)
            onLoaded(
                query.data.pages
                    .flatMap(page => page.data)
                    .filter(isAlertMetricChoice),
            );
    }, [query.data, onLoaded]);

    return (
        <div className="border-t mt-1 flex flex-col items-start gap-2 px-2 pt-2 pb-1 text-xs">
            {query.isLoading
                ? (
                        <p className="text-muted-foreground" role="status">
                            Loading metric catalog…
                        </p>
                    )
                : query.error
                    ? (
                            <>
                                <p className="text-destructive" role="alert">
                                    Could not load the metric catalog. Your selection is
                                    kept.
                                </p>
                                <Button
                                    onClick={() => {
                                        void (query.isFetchNextPageError
                                            ? query.fetchNextPage()
                                            : query.refetch());
                                    }}
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                >
                                    Retry catalog
                                </Button>
                            </>
                        )
                    : query.hasNextPage
                        ? (
                                <>
                                    <p className="text-muted-foreground">
                                        Search covers only loaded metrics. Load more catalog
                                        entries to search additional metrics.
                                    </p>
                                    <Button
                                        disabled={query.isFetchingNextPage}
                                        onClick={() => {
                                            void query.fetchNextPage();
                                        }}
                                        size="sm"
                                        type="button"
                                        variant="outline"
                                    >
                                        {query.isFetchingNextPage
                                            ? "Loading more…"
                                            : "Load more metrics"}
                                    </Button>
                                </>
                            )
                        : (
                                <p className="text-muted-foreground">
                                    Loaded metric catalog complete.
                                </p>
                            )}
        </div>
    );
}

export function AlertMetricPicker(props: {
    id: string;
    label: string;
    value: string;
    unavailableChoices?: ReadonlySet<unknown>;
    onChange: (value: string) => void;
}) {
    const scope = useApiKeyStore(store => store.apiKeyUpdatedAt);

    return <AlertMetricPickerBody {...props} key={scope} />;
}

function AlertMetricPickerBody({
    id,
    label,
    onChange,
    unavailableChoices,
    value,
}: {
    id: string;
    label: string;
    value: string;
    unavailableChoices?: ReadonlySet<unknown>;
    onChange: (value: string) => void;
}) {
    const [open, setOpen] = React.useState(false);

    const [metrics, setMetrics] = React.useState<
        ReadonlyArray<V2MetricCatalogEntry>
    >([]);

    const availableMetrics = metrics.filter(metric => !unavailableChoices?.has(metric.metric_id));

    const selected = metrics.find(metric => metric.metric_id === value);

    const selectedName = value ? knownMetricName(value) ?? selected?.name ?? value : undefined;

    const options = [
        { label: "Not set", value: "__unset" },
        ...availableMetrics.map(metric => ({
            label: `${knownMetricName(metric.metric_id) ?? metric.name} · ${metricCategory(metric)}`,
            value: metric.metric_id,
        })),
        ...(selectedName && !unavailableChoices?.has(value) && !selected
            ? [{ label: selectedName, value }]
            : []),
    ];

    return (
        <div className="flex flex-col gap-1">
            <DropdownSelect
                aria-label={label}
                className="w-fit max-w-full self-start"
                id={id}
                label={selectedName}
                onOpenChange={setOpen}
                onValueChange={next =>
                    onChange(next === "__unset" ? "" : next)}
                options={options}
                placeholder="Choose a metric"
                searchable
                value={value || "__unset"}
            >
                {open ? <MetricCatalogPages onLoaded={setMetrics} /> : null}
            </DropdownSelect>
            <p className="text-muted-foreground text-xs">
                Credits per catalog page:
                {" "}
                {OPERATIONS.listMetricCatalog.credits}
                .
            </p>
        </div>
    );
}
