import type { ColumnDef } from "@tanstack/react-table";

import { createFileRoute, Link } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";

import type { BulkExportDataset, BulkMetricsBasis, V2DatasetsResponse, V2SecDataset } from "@/lib/api/types";
import type { BulkFilesSearch, BulkTab } from "@/lib/sec/bulk";

import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { DataTable } from "@/components/ui/data-table";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBulkFilesInfinite, useV2DatasetsInfinite } from "@/lib/api/queries";
import { DASH, formatDay } from "@/lib/format";
import { titleHead, WRAPPING_TABS_LIST_CLASS } from "@/lib/layout";
import {
    BULK_EXPORT_DATASETS,
    BULK_EXPORT_ID_PATTERN,
    BULK_FILE_DATASETS,
    BULK_FILE_FORMATS,
    BULK_KINDS,
    BULK_METRICS_BASES,
    BULK_TAB_LABELS,
    BULK_TABS,
    bulkFilesQuery,
} from "@/lib/sec/bulk";
import { DATASET_LABELS } from "@/lib/sec/datasets";
import { isV2GenuineEmpty } from "@/lib/sec/readiness";
import { IN_PLACE, optionalDay, optionalEnum, optionalFlag } from "@/lib/url-state";

import { BulkExportsTab } from "./-components/bulk-exports-tab";
import { BulkFilesView } from "./-components/bulk-files-view";

/**
 * `?tab=exports|releases` (absent = Files); the Files filters `?dataset=&kind=&format=&from=&to=&superseded=true`
 * (`from` / `to` = the SEC release day); `?export=<export id>` = the open export's detail (Exports tab);
 * optional prefill params (`exportDataset`, `basis`, `columns`, `asOf`, `includeDelisted`) for Screen -> Exports handoff.
 */
export const secBulkSearchSchema = z.object({
    asOf: optionalDay(),
    basis: optionalEnum(BULK_METRICS_BASES),
    columns: z.string().max(4000).optional().catch(undefined),
    dataset: optionalEnum(BULK_FILE_DATASETS),
    export: z.string().regex(BULK_EXPORT_ID_PATTERN).optional().catch(undefined),
    exportDataset: optionalEnum(BULK_EXPORT_DATASETS),
    format: optionalEnum(BULK_FILE_FORMATS),
    from: optionalDay(),
    includeDelisted: optionalFlag(),
    kind: optionalEnum(BULK_KINDS),
    superseded: optionalFlag(),
    tab: optionalEnum(BULK_TABS),
    to: optionalDay(),
});

export type SecBulkSearch = z.infer<typeof secBulkSearchSchema>;

export type BulkExportPrefill = {
    asOf?: string;
    basis?: BulkMetricsBasis;
    columns?: string;
    dataset?: BulkExportDataset;
    includeDelisted?: boolean;
};

export const Route = createFileRoute("/sec/datasets")({
    component: SecBulkDataPage,
    head: () => titleHead("Bulk data & exports"),
    validateSearch: secBulkSearchSchema,
});

/** A ticker for the per-company pages: the insider data has no market-wide list. */
const EXAMPLE_TICKER = "AAPL";

const LINK_CLASS = "text-primary hover:underline";

/** The page that shows a data set's rows (with its own filters); an unknown code has none. */
function DatasetPageLink({ dataset }: { dataset: string }) {
    switch (dataset) {
        case "f13":
            return <Link className={LINK_CLASS} to="/institutions">Institutions</Link>;
        case "f345":
            return (
                <Link className={LINK_CLASS} params={{ ticker: EXAMPLE_TICKER }} to="/$ticker/insider-trades">
                    Insider trades (per company, e.g.
                    {EXAMPLE_TICKER}
                    )
                </Link>
            );
        case "formd":
            return <Link className={LINK_CLASS} to="/offerings">Private offerings</Link>;
        case "fsn":
            return <Link className={LINK_CLASS} to="/filings">Filings (a filing&apos;s Facts and Notes tabs)</Link>;
        case "icsc":
        case "ncen":
        case "nport":
        case "rr":
            return <Link className={LINK_CLASS} to="/funds">Funds</Link>;
        default:
            return <span className="text-muted-foreground">{DASH}</span>;
    }
}

const COLUMNS: Array<ColumnDef<V2SecDataset>> = [
    {
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span className="font-medium">{DATASET_LABELS[row.original.dataset] ?? row.original.dataset}</span>
                <span className="text-muted-foreground text-xs">{row.original.dataset}</span>
            </div>
        ),
        header: "Data set",
        id: "dataset",
    },
    { cell: ({ row }) => <span className="tabular-nums">{row.original.release}</span>, header: "Newest release", id: "release" },
    { cell: ({ row }) => <span className="tabular-nums">{row.original.released_at ? formatDay(row.original.released_at) : DASH}</span>, header: "Released", id: "released_at" },
    {
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.forms.join(", ") || "—"}</span>,
        header: "Forms it covers",
        id: "forms",
    },
    { cell: ({ row }) => <DatasetPageLink dataset={row.original.dataset} />, header: "Where to see it", id: "page" },
];

/** The Releases tab (pure): the SEC data sets the filings routes serve, newest release each, its date and forms. */
export function SecDatasetsView({ error, isLoading, pages }: { error: unknown; isLoading: boolean; pages: ReadonlyArray<V2DatasetsResponse> }) {
    if (error && pages.length === 0) return <SecReadinessNotice error={error} title="Failed to load the SEC data sets" />;

    const meta = pages.at(0)?.meta;

    return (
        <div className="flex flex-col gap-2">
            <SecReadinessNotice coverage={meta?.coverage} />
            <DataTable
                columns={COLUMNS}
                emptyIsGenuine={isV2GenuineEmpty(meta?.coverage)}
                emptyText="No SEC data set is served."
                isLoading={isLoading}
                operationId="listDatasets"
                rows={pages.flatMap(page => page.data)}
            />
        </div>
    );
}

const PAGE_DESCRIPTION = (
    <>
        Download all company metrics as one file, SEC bulk release and parsed period files, or custom SEC company
        exports. Signed download links are valid for 1 hour and exported files are kept for 24 hours; bulk downloads
        are available on every plan and billed in credits (exports: 1 credit per 1,000 values, minimum 5, 0 for empty
        updates; SEC files: 1 credit per started MB). Re-downloading a file you already paid for is free while it
        remains available. Bulk exports and downloads have no daily count or volume quota.
    </>
);

/**
 * `/sec/datasets` "Bulk data & exports": Files (`GET /v1/bulk/files` + downloads), Exports (Metrics + SEC company
 * exports, create, list, detail, incremental updates, downloads) and Releases (`GET /v1/datasets`).
 * Available to every plan (no client-side plan gate; a 403 renders as the API's own answer); only the open tab asks.
 */
function SecBulkDataPage() {
    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = React.useCallback((patch: Partial<SecBulkSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) }), [navigate]);

    const tab: BulkTab = search.tab ?? (search.export || search.exportDataset || search.columns ? "exports" : "files");

    const filesSearch: BulkFilesSearch = search;

    const files = useBulkFilesInfinite(bulkFilesQuery(filesSearch), tab === "files");

    const datasets = useV2DatasetsInfinite(tab === "releases");

    const onOpenExport = React.useCallback((exportId: string) => onChange({ export: exportId }), [onChange]);

    const prefill: BulkExportPrefill | undefined = search.exportDataset || search.columns || search.basis || search.asOf || search.includeDelisted
        ? {
                asOf: search.asOf,
                basis: search.basis,
                columns: search.columns,
                dataset: search.exportDataset ?? "metrics",
                includeDelisted: search.includeDelisted,
            }
        : undefined;

    return (
        <PageContainer>
            <PageHeader description={PAGE_DESCRIPTION} title="Bulk data & exports" />

            <Tabs
                className="gap-4"
                onValueChange={(value) => {
                    const nextTab = BULK_TABS.find(candidate => candidate === value);

                    if (!nextTab) return;

                    // Keep an explicit Files selection ahead of the retained export prefill's default tab.
                    onChange(nextTab === "files" ? { export: undefined, tab: nextTab } : { tab: nextTab });
                }}
                value={tab}
            >
                <TabsList aria-label="Bulk data" className={WRAPPING_TABS_LIST_CLASS} variant="line">
                    {BULK_TABS.map(value => <TabsTrigger key={value} value={value}>{BULK_TAB_LABELS[value]}</TabsTrigger>)}
                </TabsList>

                <TabsContent value="files">
                    <BulkFilesView
                        error={files.error}
                        hasNextPage={files.hasNextPage}
                        isFetchingNextPage={files.isFetchingNextPage}
                        isLoading={files.isLoading}
                        onChange={onChange}
                        onLoadMore={() => void files.fetchNextPage()}
                        pages={files.data?.pages ?? []}
                        search={filesSearch}
                    />
                </TabsContent>

                <TabsContent value="exports">
                    {tab === "exports" && (
                        <BulkExportsTab
                            enabled
                            onClose={() => onChange({ export: undefined })}
                            onOpen={onOpenExport}
                            openExportId={search.export}
                            prefill={prefill}
                        />
                    )}
                </TabsContent>

                <TabsContent value="releases">
                    <SecDatasetsView error={datasets.error} isLoading={datasets.isLoading} pages={datasets.data?.pages ?? []} />
                </TabsContent>
            </Tabs>
        </PageContainer>
    );
}
