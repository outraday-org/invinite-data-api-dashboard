import { useQueryClient } from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";
import { toast } from "sonner";

import type { BulkDownload } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import { ApiRequestError } from "@/lib/api/errors";
import { useApiMutation } from "@/lib/api/mutations";
import { BULK_QUERY_KEYS } from "@/lib/api/queries";
import { saveSignedUrl } from "@/lib/download";
import { bulkRefusalText, takeDownloadUrl } from "@/lib/sec/bulk";

/** What a Download button fetches: a bulk file or a company export, by id. */
export type BulkDownloadTarget = { exportId: string; kind: "export" } | { fileId: string; kind: "file" };

/** Starts the file of a download answer: the URL leaves the answer first (`takeDownloadUrl`), then the anchor click. */
function saveAnswer(answer: BulkDownload) {
    const url = takeDownloadUrl(answer);

    if (url) saveSignedUrl(url, answer.filename);
    else toast.error("Download refused", { description: "The answer named no download link; try again." });
}

function DownloadButtonView({ filename, isPending, onClick }: { filename: null | string; isPending: boolean; onClick: () => void }) {
    return (
        <Button
            aria-label={filename ? `Download ${filename}` : "Download"}
            disabled={isPending}
            onClick={onClick}
            size="sm"
            type="button"
            variant="outline"
        >
            <DownloadIcon />
            {isPending ? "Preparing…" : "Download"}
        </Button>
    );
}

/**
 * The Download button of a bulk file (sec-bulk-downloads task 8). Sets up only `getBulkFileDownload` (`gcTime: 0`):
 * its signed URL is taken out of the answer, handed to one hidden anchor click and reset at once, so it is kept in no
 * cache, URL, toast or request panel.
 */
export function BulkFileDownloadButton({ fileId, filename }: { fileId: string; filename: null | string }) {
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

    return <DownloadButtonView filename={filename} isPending={fileDownload.isPending} onClick={() => void onClick()} />;
}

/**
 * The Download button of a ready company export (sec-bulk-downloads task 8). Sets up only `getBulkExportDownload`
 * (`gcTime: 0`); a refused export download (409 not ready, 404 expired) refreshes the exports list and the open
 * export's detail.
 */
export function BulkExportDownloadButton({ exportId, filename }: { exportId: string; filename: null | string }) {
    const queryClient = useQueryClient();

    const exportDownload = useApiMutation("getBulkExportDownload", { gcTime: 0, invalidates: [] });

    const onClick = async () => {
        try {
            saveAnswer(await exportDownload.mutateAsync({ exportId }));
        }
        catch (error) {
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

    return <DownloadButtonView filename={filename} isPending={exportDownload.isPending} onClick={() => void onClick()} />;
}

/** Dispatcher that mounts only the matching file or export download button. */
export function BulkDownloadButton({ filename, target }: { filename: null | string; target: BulkDownloadTarget }) {
    return target.kind === "file"
        ? <BulkFileDownloadButton fileId={target.fileId} filename={filename} />
        : <BulkExportDownloadButton exportId={target.exportId} filename={filename} />;
}
