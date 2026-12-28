import { useQuery } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";

import type { FieldErrors } from "@/lib/alerts/alert-form";
import type { BulkExport, BulkExportCreated, BulkExportFormat, CreateBulkExportRequest } from "@/lib/api/types";
import type { BulkExportFormState } from "@/lib/sec/bulk";
import type { BulkExportPrefill } from "@/routes/sec/datasets";

import { FieldShell } from "@/components/alerts/alert-form-view";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/ui/section";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { ApiRequestError } from "@/lib/api/errors";
import { consumeSignedDownloadUrl, useApiMutation, useIdempotencyKey } from "@/lib/api/mutations";
import { BULK_QUERY_KEYS, useBulkExport, useBulkExportsInfinite } from "@/lib/api/queries";
import { getScreenFieldPage } from "@/lib/api/server-functions-screen";
import { saveSignedUrl } from "@/lib/download";
import { BULK_DOWNLOADS_GUIDE_URL } from "@/lib/public-hosts";
import { loadScreenFields } from "@/lib/screen/screen-state";
import {
    buildMetricsUpdateBody,
    BULK_EXPORT_FORMATS,
    bulkExportFieldErrorsOf,
    bulkRefusalText,
    DEFAULT_MAX_CREDITS,
    emptyBulkExportForm,
    FORMAT_LABELS,
    formatCredits,
    parsePrefillColumns,
    toCreateBulkExportBody,
    updateOutcomeText,
} from "@/lib/sec/bulk";
import { DATASET_LABELS } from "@/lib/sec/datasets";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

import { BulkExportDetail, BulkExportForm, BulkExportsView } from "./bulk-exports-view";

const UPDATE_FORMAT_OPTIONS: Array<{ label: string; value: BulkExportFormat }> = BULK_EXPORT_FORMATS.map(format => ({
    label: FORMAT_LABELS[format],
    value: format,
}));

function initialFormState(prefill: BulkExportPrefill | undefined): BulkExportFormState {
    if (!prefill) return emptyBulkExportForm("metrics");

    const base = emptyBulkExportForm(prefill.dataset ?? "metrics");

    const columns = parsePrefillColumns(prefill.columns);

    return {
        ...base,
        allFields: columns.length === 0 && prefill.columns === "*",
        asOf: prefill.asOf ?? "",
        basis: prefill.basis ?? base.basis,
        columns,
        includeDelisted: prefill.includeDelisted ?? false,
        metricsMode: prefill.asOf ? "as_of" : "today",
    };
}

/**
 * The Exports tab: Metrics (all companies) + SEC company exports, incremental updates (`update_of`),
 * explicit positive `max_credits` ceiling approval before any create or update, immediate-ready & over-ceiling
 * handling, and 5-second polling for queued/running exports.
 */
export function BulkExportsTab({ enabled, onClose, onOpen, openExportId, prefill }: {
    enabled: boolean;
    onClose: () => void;
    onOpen: (exportId: string) => void;
    openExportId: string | undefined;
    prefill?: BulkExportPrefill;
}) {
    const apiKey = useApiKeyStore(s => s.apiKey) ?? undefined;

    const keyVersion = useApiKeyStore(s => s.apiKeyUpdatedAt);

    const [contextVersion, setContextVersion] = React.useState(keyVersion);

    const mounted = React.useRef(true);

    React.useEffect(() => {
        mounted.current = true;

        return () => {
            mounted.current = false;
        };
    }, []);

    const [state, setState] = React.useState<BulkExportFormState>(() => initialFormState(prefill));

    const [errors, setErrors] = React.useState<FieldErrors>({});

    // Pending create approval (never sends a request until the user explicitly confirms).
    const [pendingCreate, setPendingCreate] = React.useState<null | { body: CreateBulkExportRequest; maxCredits: number }>(null);

    const [createApprovalCopy, setCreateApprovalCopy] = React.useState<{ dataset: string; maxCredits: number }>({ dataset: "metrics", maxCredits: 1 });

    // Track approved max_credits per export_id so delayed polling respects the ceiling.
    const [approvedMaxCreditsById, setApprovedMaxCreditsById] = React.useState<Record<string, number>>({});

    // Over-ceiling ready export awaiting fresh explicit approval before calling download.
    const [overCeiling, setOverCeiling] = React.useState<null | { approvedLimit: number; exportRow: BulkExportCreated }>(null);

    // "Get changes since this export" dialog state.
    const [updateTarget, setUpdateTarget] = React.useState<BulkExport | null>(null);

    const [updateFormat, setUpdateFormat] = React.useState<BulkExportFormat>("csv");

    const [updateMaxCredits, setUpdateMaxCredits] = React.useState(DEFAULT_MAX_CREDITS);

    const [updateError, setUpdateError] = React.useState<string | undefined>(undefined);

    const create = useApiMutation("createBulkExport", { invalidates: [BULK_QUERY_KEYS.exports, BULK_QUERY_KEYS.export] });

    const exportDownload = useApiMutation("getBulkExportDownload", { gcTime: 0, invalidates: [] });

    React.useEffect(() => {
        setContextVersion(keyVersion);

        setApprovedMaxCreditsById({});

        setPendingCreate(null);

        setOverCeiling(null);

        setUpdateTarget(null);

        setErrors({});
    }, [keyVersion]);

    const idempotency = useIdempotencyKey();

    const exportList = useBulkExportsInfinite(enabled);

    const detail = useBulkExport(openExportId ?? "", enabled);

    const catalogQuery = useQuery({
        enabled: enabled && state.dataset === "metrics",
        queryFn: () => loadScreenFields(query => getScreenFieldPage({ data: { apiKey, query } })),
        queryKey: ["bulk-metrics-screen-fields", apiKey ?? ""],
        staleTime: 10 * 60 * 1000,
    });

    const clearApprovedLimit = React.useCallback((exportId: string) => {
        setApprovedMaxCreditsById((prev) => {
            if (!(exportId in prev)) return prev;

            const next = { ...prev };

            delete next[exportId];

            return next;
        });
    }, []);

    const handleCreatedExport = (created: BulkExportCreated, approvedLimit: number) => {
        if (!mounted.current || useApiKeyStore.getState().apiKeyUpdatedAt !== keyVersion) {
            consumeSignedDownloadUrl(created);

            return;
        }

        const immediateUrl = consumeSignedDownloadUrl(created);

        setApprovedMaxCreditsById(prev => ({ ...prev, [created.export_id]: approvedLimit }));

        if (created.status === "ready" && created.download && created.credits !== null && created.credits <= approvedLimit) {
            if (immediateUrl) saveSignedUrl(immediateUrl, created.download.filename);

            clearApprovedLimit(created.export_id);

            const summary = created.kind === "update"
                ? updateOutcomeText(created)
                : `Charged ${formatCredits(created.credits)}. Download started.`;

            toast.success(`Export ${created.export_id} is ready`, { description: summary });

            return;
        }

        if (created.status === "ready" && created.credits !== null && created.credits > approvedLimit) {
            setOverCeiling({ approvedLimit, exportRow: created });

            return;
        }

        if (created.status === "ready" && created.kind === "update") {
            toast.success(`Update ${created.export_id} is ready`, { description: updateOutcomeText(created) });

            return;
        }

        toast.success(`Export ${created.export_id} is ${created.status}`, {
            description: "It appears in the list below; download it once it is ready.",
        });
    };

    const onRequestCreate = () => {
        const { body, errors: local } = toCreateBulkExportBody(state);

        setErrors(local);

        if (Object.keys(local).length > 0) return;

        setCreateApprovalCopy({ dataset: body.dataset, maxCredits: body.max_credits ?? 1 });

        setPendingCreate({ body, maxCredits: body.max_credits ?? 1 });
    };

    const onConfirmCreate = async () => {
        if (!pendingCreate || contextVersion !== keyVersion || useApiKeyStore.getState().apiKeyUpdatedAt !== keyVersion) return;

        const { body, maxCredits } = pendingCreate;

        setPendingCreate(null);

        try {
            const created = await create.mutateAsync({ body, idempotencyKey: idempotency.keyFor(body) });

            idempotency.settle(null);

            handleCreatedExport(created, maxCredits);
        }
        catch (error) {
            idempotency.settle(error);

            if (error instanceof ApiRequestError && error.status === 400) setErrors(bulkExportFieldErrorsOf(error));
            else toast.error("Export refused", { description: bulkRefusalText(error) });
        }
    };

    const onOpenUpdateDialog = (row: BulkExport) => {
        setUpdateTarget(row);

        setUpdateFormat(row.format);

        setUpdateMaxCredits(DEFAULT_MAX_CREDITS);

        setUpdateError(undefined);
    };

    const onConfirmUpdate = async () => {
        if (!updateTarget || contextVersion !== keyVersion || useApiKeyStore.getState().apiKeyUpdatedAt !== keyVersion) return;

        const { body, errors: local } = buildMetricsUpdateBody({
            format: updateFormat,
            maxCredits: updateMaxCredits,
            updateOf: updateTarget.export_id,
        });

        if (Object.keys(local).length > 0) {
            setUpdateError(local.max_credits ?? local.update_of ?? "Check the update fields.");

            return;
        }

        const approvedLimit = body.max_credits ?? 1;

        setUpdateTarget(null);

        setUpdateError(undefined);

        try {
            const created = await create.mutateAsync({ body, idempotencyKey: idempotency.keyFor(body) });

            idempotency.settle(null);

            handleCreatedExport(created, approvedLimit);
        }
        catch (error) {
            idempotency.settle(error);

            toast.error("Update refused", { description: bulkRefusalText(error) });
        }
    };

    const onApproveOverCeilingDownload = async () => {
        if (!overCeiling || contextVersion !== keyVersion || useApiKeyStore.getState().apiKeyUpdatedAt !== keyVersion) return;

        const { exportRow } = overCeiling;

        setOverCeiling(null);

        try {
            const maxCredits = exportRow.credits;

            if (maxCredits === null || !Number.isSafeInteger(maxCredits) || maxCredits < 1) return;

            const download = await exportDownload.mutateAsync({ exportId: exportRow.export_id, maxCredits });

            if (!mounted.current || useApiKeyStore.getState().apiKeyUpdatedAt !== keyVersion) {
                consumeSignedDownloadUrl(download);

                return;
            }

            const url = consumeSignedDownloadUrl(download);

            if (url) saveSignedUrl(url, download.filename);

            clearApprovedLimit(exportRow.export_id);
        }
        catch (error) {
            toast.error("Download refused", { description: bulkRefusalText(error) });
        }
        finally {
            exportDownload.reset();
        }
    };

    const pendingDatasetLabel = DATASET_LABELS[createApprovalCopy.dataset] ?? createApprovalCopy.dataset;

    return (
        <div className="flex flex-col gap-6">
            <Section description="All company metrics as one file, or an SEC company export over a date range. Files are kept for 24 hours; signed links last 1 hour." title="New export">
                <BulkExportForm
                    catalog={catalogQuery.data ?? []}
                    catalogLoading={catalogQuery.isLoading}
                    errors={errors}
                    isPending={create.isPending}
                    onChange={setState}
                    onSubmit={onRequestCreate}
                    state={state}
                />
            </Section>

            {openExportId && (
                <BulkExportDetail
                    approvedMaxCredits={contextVersion === keyVersion ? approvedMaxCreditsById[openExportId] : undefined}
                    error={detail.error}
                    onApprovedDownload={clearApprovedLimit}
                    onClose={onClose}
                    onRequestUpdate={onOpenUpdateDialog}
                    row={detail.data}
                />
            )}

            <Section title="Your exports">
                <BulkExportsView
                    approvedMaxCreditsById={contextVersion === keyVersion ? approvedMaxCreditsById : {}}
                    error={exportList.error}
                    hasNextPage={exportList.hasNextPage}
                    isFetchingNextPage={exportList.isFetchingNextPage}
                    isLoading={exportList.isLoading}
                    onApprovedDownload={clearApprovedLimit}
                    onLoadMore={() => void exportList.fetchNextPage()}
                    onOpen={onOpen}
                    onRequestUpdate={onOpenUpdateDialog}
                    pages={exportList.data?.pages ?? []}
                />
            </Section>

            <ConfirmAction
                confirmLabel={`Approve up to ${formatCredits(createApprovalCopy.maxCredits)}`}
                effect={`Create a ${pendingDatasetLabel} export with a credit limit of ${formatCredits(createApprovalCopy.maxCredits)}. If the file finishes immediately within this limit, it will bill and start downloading right away; if it costs more, nothing is charged and you will be asked to approve the actual quote.`}
                onConfirm={() => void onConfirmCreate()}
                onOpenChange={(open) => {
                    if (!open) setPendingCreate(null);
                }}
                open={contextVersion === keyVersion && pendingCreate !== null}
                pending={create.isPending}
                title="Approve credit limit before creating export"
            />

            <ConfirmAction
                confirmLabel={overCeiling?.exportRow.credits != null ? `Approve and download (${formatCredits(overCeiling.exportRow.credits)})` : "Approve and download"}
                effect={overCeiling
                    ? `This export is ready and costs ${formatCredits(overCeiling.exportRow.credits ?? 0)}, which exceeds your earlier limit of ${formatCredits(overCeiling.approvedLimit)}. Nothing has been charged yet. Approve this quote to download, or cancel to make no download request.`
                    : ""}
                onConfirm={() => void onApproveOverCeilingDownload()}
                onOpenChange={(open) => {
                    if (!open) setOverCeiling(null);
                }}
                open={contextVersion === keyVersion && overCeiling !== null}
                pending={exportDownload.isPending}
                title="Export exceeds your credit limit"
            />

            <ConfirmAction
                confirmLabel={`Approve update (up to ${formatCredits(Number(updateMaxCredits) || 0)})`}
                details={updateTarget
                    ? (
                            <div className="mt-3 flex flex-col gap-3">
                                <p className="text-muted-foreground text-xs">
                                    {"Pricing: 1 credit per 1,000 values of changed rows (minimum 5); 0 credits when no rows changed; removal rows are free. "}
                                    <a className="text-primary underline-offset-4 hover:underline" href={BULK_DOWNLOADS_GUIDE_URL} rel="noreferrer" target="_blank">
                                        Keep your file current guide
                                    </a>
                                </p>
                                <FieldShell label="Format">
                                    <SegmentedButtons aria-label="Update format" onChange={setUpdateFormat} options={UPDATE_FORMAT_OPTIONS} value={updateFormat} />
                                </FieldShell>
                                <FieldShell error={updateError} htmlFor="bulk-update-max-credits" label="Credit limit (max credits)">
                                    <Input
                                        aria-invalid={Boolean(updateError)}
                                        id="bulk-update-max-credits"
                                        inputMode="numeric"
                                        min={1}
                                        onChange={(event) => {
                                            setUpdateMaxCredits(event.target.value);

                                            setUpdateError(undefined);
                                        }}
                                        type="number"
                                        value={updateMaxCredits}
                                    />
                                </FieldShell>
                            </div>
                        )
                    : undefined}
                effect="Returns only the rows that changed since this export (with a leading change column: upsert or remove), to replace or delete by CIK in your file."
                onConfirm={() => void onConfirmUpdate()}
                onOpenChange={(open) => {
                    if (!open) {
                        setUpdateTarget(null);

                        setUpdateError(undefined);
                    }
                }}
                open={contextVersion === keyVersion && updateTarget !== null}
                pending={create.isPending}
                title={updateTarget ? `Get changes since ${updateTarget.export_id}` : "Get changes since this export"}
            />
        </div>
    );
}
