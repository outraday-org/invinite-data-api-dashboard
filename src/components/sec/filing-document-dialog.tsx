import { ExternalLink } from "lucide-react";

import type { V2FilingDetailResponse, V2FormulaSourceCell } from "@/lib/api/types";
import type { V2FilingDocumentView } from "@/lib/sec/source";

import { HtmlViewer } from "@/components/html/html-viewer";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useV2Filing } from "@/lib/api/queries";
import { primaryDocumentOf } from "@/lib/sec/parity";
import { toV2FilingDocuments } from "@/lib/sec/source";

/**
 * A filing to show: its accession (null = not known: still being looked up, or not found), the value's inline-XBRL
 * element (null = open at the top), `anchorId` = for a value the filing does not state (a computed Q4), the element of
 * one it does in the same table (the table is shown, no cell marked), optional `sourceCell` for a checked HTML exhibit
 * operand, and what the reader clicked.
 */
export type FilingDocumentTarget = {
    accession: null | string;
    anchorId?: null | string;
    elementId: null | string;
    sourceCell?: V2FormulaSourceCell;
    title: string;
};

const normalizeToken = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/gu, "");

/**
 * Resolves a verified HTML `source_cell.version_ref` (e.g. `0001639920-24-000033:ex99_1` or a document version ID)
 * to its specific exhibit/document in `/v1/filings/{accession}?expand=documents`. Never falls back to a different
 * document (such as a 6-K cover page) when the referenced exhibit is absent.
 */
export function exhibitDocumentOf(
    documents: ReadonlyArray<V2FilingDocumentView>,
    versionRef: null | string | undefined,
): null | V2FilingDocumentView {
    const trimmed = versionRef?.trim();

    if (!trimmed) return null;

    const byVersionId = documents.find(doc => doc.currentVersionId === trimmed);

    if (byVersionId) return byVersionId;

    const colonIndex = trimmed.lastIndexOf(":");

    const token = colonIndex >= 0 ? trimmed.slice(colonIndex + 1).trim() : trimmed;

    if (!token) return null;

    const normalized = normalizeToken(token);

    if (!normalized) return null;

    const byExactFilename = documents.find(doc => doc.filename.toLowerCase() === token.toLowerCase());

    if (byExactFilename) return byExactFilename;

    const byNormalizedType = documents.find(doc => doc.type && normalizeToken(doc.type) === normalized);

    if (byNormalizedType) return byNormalizedType;

    const byFilenameStem = documents.find((doc) => {
        if (!doc.filename) return false;

        const stem = doc.filename.replace(/\.[^.]+$/u, "");

        return normalizeToken(stem) === normalized;
    });

    return byFilenameStem ?? null;
}

/**
 * The filing's target document: when `versionRef` names a verified exhibit/version, selects that exact document;
 * otherwise selects the primary document whose type is the form (the 10-Q / 10-K / 20-F / 40-F itself), at its
 * permanent public URL; null = no public HTML copy yet.
 */
export function filingDocumentUrl(
    data: null | undefined | V2FilingDetailResponse,
    versionRef?: null | string,
) {
    if (!data) return null;

    const documents = toV2FilingDocuments(data.documents);

    const doc = versionRef?.trim()
        ? exhibitDocumentOf(documents, versionRef)
        : primaryDocumentOf(documents, null, data.form);

    const url = doc?.publicUrl ?? null;

    return url && /\.html?$/iu.test(new URL(url).pathname) ? url : null;
}

/** The value's place as a link (`#<element>` scrolls there outside this app too). Never fabricates an anchor. */
export const elementUrl = (url: string, elementId: null | string) => (elementId ? `${url}#${encodeURIComponent(elementId)}` : url);

function sourceCellSummary(sourceCell: undefined | V2FormulaSourceCell): null | string {
    if (!sourceCell) return null;

    const parts = [
        sourceCell.table ? `Table: ${sourceCell.table}` : null,
        sourceCell.row ? `Row: ${sourceCell.row}` : null,
        sourceCell.column ? `Column: ${sourceCell.column}` : null,
        sourceCell.printed_text ? `Printed: "${sourceCell.printed_text}"` : null,
        sourceCell.scale != null ? `Table scale: 10^${sourceCell.scale}` : null,
    ].filter(Boolean);

    return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * "Open the filing" of an explained value: the filing's document framed in a dialog — at the value, marked green, when
 * its element is known; at the referenced exhibit (with verified cell coordinates, never a fabricated anchor) when
 * `sourceCell.version_ref` is provided; at the top otherwise. Asks `/v1/filings/{accession}?expand=documents` (the cache
 * the filings page shares) while open.
 */
export function FilingDocumentDialog({ onClose, resolving, target }: {
    onClose: () => void;
    /** The lookup of the value's filing (a formula member names none): its state while `target.accession` is null. */
    resolving?: { error: unknown; isLoading: boolean };
    target: FilingDocumentTarget | null;
}) {
    const filing = useV2Filing(target?.accession ?? null, ["documents"]);

    const versionRef = target?.sourceCell?.version_ref ?? null;

    const url = filingDocumentUrl(filing.data, versionRef);

    const unresolved = target !== null && target.accession === null;

    const cellText = sourceCellSummary(target?.sourceCell);

    return (
        <Dialog onOpenChange={open => !open && onClose()} open={target !== null}>
            <DialogContent className="sm:max-w-6xl h-[calc(100vh-2rem)] max-h-[calc(100vh-2rem)] p-0">
                <div className="flex h-full min-h-0 flex-col">
                    <DialogHeader className="p-4 pb-2">
                        <DialogTitle className="flex items-start justify-between gap-3">
                            <span className="min-w-0 truncate">{filing.data ? `${filing.data.form} · ${target?.accession ?? ""}` : (target?.accession ?? (unresolved && resolving?.isLoading ? "Finding the filing…" : "Filing"))}</span>
                            {url && (
                                <a className="text-primary flex shrink-0 items-center gap-1 text-xs font-normal hover:underline" href={elementUrl(url, target?.elementId ?? target?.anchorId ?? null)} rel="noopener noreferrer" target="_blank">
                                    Open in new tab
                                    <ExternalLink className="size-3" />
                                </a>
                            )}
                        </DialogTitle>
                        <DialogDescription className="[overflow-wrap:anywhere]">
                            {target
                                ? (target.elementId
                                        ? `${target.title} · the value is marked in the document`
                                        : target.anchorId
                                            ? `${target.title} · computed by Invinite, not in the filing: its table is marked`
                                            : cellText
                                                ? `${target.title} · ${cellText}`
                                                : target.title)
                                : null}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="min-h-0 grow px-4 pb-4">
                        {unresolved
                            ? (resolving?.error
                                    ? <SecReadinessNotice error={resolving.error} title="Failed to find the value's filing" />
                                    : resolving?.isLoading
                                        ? <Skeleton className="h-full w-full" />
                                        : <div className="text-muted-foreground text-sm">The filing of this value was not found.</div>)
                            : filing.error
                                ? <SecReadinessNotice error={filing.error} title="Failed to load the filing" />
                                : filing.isLoading
                                    ? <Skeleton className="h-full w-full" />
                                    : url
                                        ? <HtmlViewer anchorId={target?.elementId ? null : (target?.anchorId ?? null)} className="h-full" highlightId={target?.elementId ?? null} title={target?.title ?? "Filing"} url={url} />
                                        : (
                                                <div className="text-muted-foreground flex flex-col gap-1 text-sm">
                                                    <span>
                                                        {versionRef
                                                            ? `The referenced exhibit (${versionRef}) has no public HTML copy yet.`
                                                            : "The filing has no public HTML copy yet."}
                                                    </span>
                                                    {cellText && <span className="text-xs">{cellText}</span>}
                                                </div>
                                            )}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
