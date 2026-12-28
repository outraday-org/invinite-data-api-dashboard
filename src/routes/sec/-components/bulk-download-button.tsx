import { useQueryClient } from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import type { BulkDownload } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { ApiRequestError } from "@/lib/api/errors";
import { consumeSignedDownloadUrl, useApiMutation } from "@/lib/api/mutations";
import { BULK_QUERY_KEYS } from "@/lib/api/queries";
import { saveSignedUrl } from "@/lib/download";
import { bulkRefusalText, DEFAULT_MAX_CREDITS, formatCredits, takeDownloadUrl } from "@/lib/sec/bulk";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

/** What a Download button fetches: a bulk file or an export, by id. */
export type BulkDownloadTarget = { credits: number; fileId: string; kind: "file" } | { credits?: null | number; exportId: string; kind: "export" };

/** Starts the file of a download answer: consumes the detached URL (never cached), then triggers the anchor click. */
function saveAnswer(answer: BulkDownload) {
    const url = consumeSignedDownloadUrl(answer) ?? takeDownloadUrl(answer);

    if (url) saveSignedUrl(url, answer.filename);
    else toast.error("Download refused", { description: "The answer named no download link; try again." });
}

function downloadButtonLabel(credits: null | number | undefined, isPending: boolean): string {
    if (isPending) return "Preparing…";

    if (credits === null || credits === undefined) return "Download";

    return `Download · ${formatCredits(credits)}`;
}

function DownloadButtonView({ credits, filename, isPending, onClick }: { credits?: null | number; filename: null | string; isPending: boolean; onClick: () => void }) {
    const priceSuffix = credits === null || credits === undefined ? "" : ` (${formatCredits(credits)})`;

    return (
        <Button
            aria-label={filename ? `Download ${filename}${priceSuffix}` : `Download${priceSuffix}`}
            disabled={isPending}
            onClick={onClick}
            size="sm"
            type="button"
            variant="outline"
        >
            <DownloadIcon />
            {downloadButtonLabel(credits, isPending)}
        </Button>
    );
}

/**
 * The Download button of a bulk file. Sets up only `getBulkFileDownload` (`gcTime: 0`):
 * its signed URL is stripped before caching, handed to one hidden anchor click and reset at once,
 * so it is kept in no cache, URL, toast or request panel.
 */
export function BulkFileDownloadButton({ credits, fileId, filename }: { credits: number; fileId: string; filename: null | string }) {
    const fileDownload = useApiMutation("getBulkFileDownload", { gcTime: 0, invalidates: [] });

    const onClick = async () => {
        try {
            saveAnswer(await fileDownload.mutateAsync({ fileId }));
        }
        catch (error) {
            toast.error("Download refused", { description: bulkRefusalText(error) });
        }
        finally {
            fileDownload.reset();
        }
    };

    return <DownloadButtonView credits={credits} filename={filename} isPending={fileDownload.isPending} onClick={() => void onClick()} />;
}

/**
 * The Download button of a ready export. Sets up only `getBulkExportDownload` (`gcTime: 0`);
 * when the actual price exceeds the previously approved `max_credits` ceiling, requires fresh
 * explicit approval before calling download (cancel sends no request).
 * A refused export download (409 not ready, 404 expired) refreshes the exports list and open detail.
 */
export function BulkExportDownloadButton({
    approvedMaxCredits,
    credits,
    exportId,
    filename,
    onApprovedDownload,
}: {
    approvedMaxCredits?: number;
    credits?: null | number;
    exportId: string;
    filename: null | string;
    onApprovedDownload?: (exportId: string) => void;
}) {
    const queryClient = useQueryClient();

    const exportDownload = useApiMutation("getBulkExportDownload", { gcTime: 0, invalidates: [] });

    const keyVersion = useApiKeyStore(state => state.apiKeyUpdatedAt);

    // Capture the approved quote rather than reading a price that polling can change beneath the dialog.
    const [approval, setApproval] = React.useState<null | { credits: null | number; exportId: string; keyVersion: number; maxCredits: number }>(null);

    const knownLimit = typeof approvedMaxCredits === "number" && Number.isSafeInteger(approvedMaxCredits) && approvedMaxCredits > 0 ? approvedMaxCredits : undefined;

    const needsApproval = knownLimit === undefined || (credits != null && credits > knownLimit);

    const runDownload = async (maxCredits: number, approvedKeyVersion: number) => {
        if (useApiKeyStore.getState().apiKeyUpdatedAt !== approvedKeyVersion) return;

        try {
            const answer = await exportDownload.mutateAsync({ exportId, maxCredits });

            if (useApiKeyStore.getState().apiKeyUpdatedAt !== approvedKeyVersion) {
                consumeSignedDownloadUrl(answer);

                return;
            }

            saveAnswer(answer);

            onApprovedDownload?.(exportId);
        }
        catch (error) {
            if (useApiKeyStore.getState().apiKeyUpdatedAt !== approvedKeyVersion) return;

            toast.error("Download refused", { description: bulkRefusalText(error) });

            if (error instanceof ApiRequestError && (error.status === 404 || error.status === 409)) {
                void queryClient.invalidateQueries({ queryKey: BULK_QUERY_KEYS.exports });

                void queryClient.invalidateQueries({ queryKey: BULK_QUERY_KEYS.export });
            }
        }
        finally {
            exportDownload.reset();
        }
    };

    const onClick = () => {
        if (needsApproval) {
            const quote = credits != null && Number.isSafeInteger(credits) && credits >= 0 ? credits : null;

            setApproval({ credits: quote, exportId, keyVersion, maxCredits: Math.max(1, quote ?? Number(DEFAULT_MAX_CREDITS)) });

            return;
        }

        void runDownload(knownLimit, keyVersion);
    };

    const currentApproval = approval?.keyVersion === keyVersion && approval.exportId === exportId ? approval : null;

    return (
        <>
            <DownloadButtonView credits={credits} filename={filename} isPending={exportDownload.isPending} onClick={onClick} />
            <ConfirmAction
                confirmLabel={currentApproval?.credits != null ? `Approve and download (${formatCredits(currentApproval.credits)})` : `Approve up to ${formatCredits(currentApproval?.maxCredits ?? 0)} and download`}
                effect={currentApproval
                    ? `This export ${currentApproval.credits === null ? "has no current quote" : `costs ${formatCredits(currentApproval.credits)}`}. Approve a ceiling of ${formatCredits(currentApproval.maxCredits)} before downloading. The API refuses a higher new debit without charging or signing; cancel sends no download request.`
                    : ""}
                onConfirm={() => {
                    if (!currentApproval) return;

                    setApproval(null);

                    void runDownload(currentApproval.maxCredits, currentApproval.keyVersion);
                }}
                onOpenChange={(open) => {
                    if (!open) setApproval(null);
                }}
                open={currentApproval !== null}
                pending={exportDownload.isPending}
                title="Approve export download"
            />
        </>
    );
}

/** Dispatcher that mounts only the matching file or export download button. */
export function BulkDownloadButton({ filename, target }: { filename: null | string; target: BulkDownloadTarget }) {
    return target.kind === "file"
        ? <BulkFileDownloadButton credits={target.credits} fileId={target.fileId} filename={filename} />
        : <BulkExportDownloadButton credits={target.credits} exportId={target.exportId} filename={filename} />;
}
