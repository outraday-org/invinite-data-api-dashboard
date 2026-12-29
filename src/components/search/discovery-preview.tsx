import { QueryClientContext } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ExternalLink, FileText, ImageIcon, Play, X } from "lucide-react";
import * as React from "react";

import type { SecPanelTarget } from "@/components/sec/sec-source-panel";
import type {
    V2DiscoveryEvidenceLinkKind,
    V2DiscoveryEvidencePart,
    V2DiscoveryEvidenceResponse,
} from "@/lib/api/types";

import { SearchChip } from "@/components/search/search-box";
import { SpanHighlightedText } from "@/components/search/search-highlight";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import {
    classifyDiscoveryError,
    discoveryEvidenceCostPreview,
    invalidateDiscoveryQueries,
    isDiscoveryOperationAvailable,
} from "@/lib/api/discovery";
import { useV2DiscoveryEvidence } from "@/lib/api/queries";
import { formatFiscalPeriod, formatMs } from "@/lib/earnings/format";
import { formatDay } from "@/lib/format";

export type DiscoveryEvidenceSelection = {
    accession?: string;
    blockId?: string;
    chunkIndex?: number;
    eventId?: string;
    filename?: string;
    q?: string;
    relatedLinkKind?: V2DiscoveryEvidenceLinkKind;
    symbol?: string;
    title: string;
    transcriptVersion?: number;
    versionId?: string;
};

const EVENT_PARTS: ReadonlyArray<{ label: string; part: V2DiscoveryEvidencePart }> = [
    { label: "Related filing", part: "related_filing" },
    { label: "Q&A", part: "qa" },
    { label: "Guidance", part: "guidance" },
    { label: "Call diff", part: "call_comparison" },
    { label: "Filing diff", part: "filing_diff" },
];

const FILING_PARTS: ReadonlyArray<{ label: string; part: V2DiscoveryEvidencePart }> = [
    { label: "Related call", part: "related_event" },
    { label: "Q&A", part: "qa" },
    { label: "Guidance", part: "guidance" },
    { label: "Filing diff", part: "filing_diff" },
];

const QA_ROLE_LABELS: Record<string, string> = {
    answer_only: "Matched in management answer",
    both: "Matched in question & answer",
    question_only: "Matched in analyst question only",
    unpaired: "Q&A (unpaired)",
};

const RELATION_LABELS: Record<string, string> = {
    independent_hit: "Independent hit",
    primary: "Primary source",
    related_document: "Verified linked document",
    same_topic: "Same topic (not proof of agreement)",
};

const linkClass = "text-primary inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline";

function DiscoveryErrorNotice({ error, onRetry }: { error: unknown; onRetry: () => void }) {
    const kind = classifyDiscoveryError(error);

    const message = error instanceof Error ? error.message : "Failed to load evidence.";

    if (kind === "missing_api_key") {
        return <Notice badge="API key" title="Sign in with an API key to load cross-source evidence">{message}</Notice>;
    }

    if (kind === "plan_required") {
        return <Notice badge="Plan" title="Your plan does not include one or more selected evidence parts">{message}</Notice>;
    }

    if (kind === "insufficient_credits") {
        return <Notice badge="Credits" title="Not enough credits for this evidence request">{message}</Notice>;
    }

    if (kind === "rate_limited") {
        return <Notice badge="Rate limited" title="Too many discovery requests — try again shortly">{message}</Notice>;
    }

    if (kind === "forbidden") {
        return <Notice badge="Access denied" title="Access to this evidence is no longer available">{message}</Notice>;
    }

    if (kind === "coverage_unavailable" || kind === "unavailable") {
        return <Notice badge="Unavailable" title="Cross-source evidence is temporarily unavailable">{message}</Notice>;
    }

    return (
        <Notice
            action={<Button onClick={onRetry} size="xs" type="button" variant="outline">Try again</Button>}
            badge="Error"
            title="Failed to load evidence"
        >
            {message}
        </Notice>
    );
}

type SideData = V2DiscoveryEvidenceResponse["data"]["primary"];

function EvidenceSideCard({
    heading,
    onOpenCitation,
    side,
}: {
    heading: string;
    onOpenCitation?: (target: SecPanelTarget) => void;
    side: SideData;
}) {
    const ticker = side.company?.ticker ?? null;

    const target = side.target;

    const fallback = side.fallback;

    return (
        <div className="flex flex-col gap-2 rounded-md border p-3" data-testid={`evidence-side-${side.kind}`}>
            <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold uppercase tracking-wide">{heading}</span>
                {side.form && <Badge variant="outline">{side.form}</Badge>}
                {ticker && <Badge variant="secondary">{ticker}</Badge>}
                {side.relation && <Badge variant="outline">{RELATION_LABELS[side.relation] ?? side.relation}</Badge>}
                {side.occurred_at && <span className="text-muted-foreground text-xs">{formatDay(side.occurred_at)}</span>}
                {side.fiscal_year && (
                    <span className="text-muted-foreground text-xs">
                        {formatFiscalPeriod({ fiscal_quarter: side.fiscal_quarter ?? null, fiscal_year: side.fiscal_year })}
                    </span>
                )}
            </div>

            {side.availability !== "available" && (
                <Notice
                    badge={side.availability}
                    title={side.availability_reason ? `Unavailable: ${side.availability_reason.replaceAll("_", " ")}` : "Source evidence unavailable"}
                >
                    {fallback.label ?? "Open fallback source below if available."}
                </Notice>
            )}

            {side.selector_status === "unavailable" && (
                <div className="text-muted-foreground text-xs" role="status">
                    Requested passage locator is no longer pinned; showing fallback target.
                </div>
            )}

            {side.passages.length > 0 && (
                <ul className="flex flex-col gap-2">
                    {side.passages.map((passage, index) => {
                        const hasStartMs = passage.start_ms !== null && passage.start_ms !== undefined;

                        const timeSeconds = hasStartMs ? Math.floor((passage.start_ms ?? 0) / 1000) : undefined;

                        return (
                            <li className="flex flex-col gap-1 rounded border p-2 text-xs" key={`${passage.owner_id}:${passage.block_id ?? passage.chunk_index ?? index}`}>
                                <div className="text-muted-foreground flex flex-wrap items-center gap-1.5">
                                    {passage.speaker_name && (
                                        <span className="text-foreground font-medium">
                                            {passage.speaker_title ? `${passage.speaker_name} (${passage.speaker_title})` : passage.speaker_name}
                                        </span>
                                    )}
                                    {passage.filename && <span className="font-mono">{passage.filename}</span>}
                                    {passage.block_id && <span className="tabular-nums">{`block ${passage.block_id}`}</span>}
                                    {passage.section && <Badge variant="outline">{passage.section}</Badge>}
                                    {passage.qa_role && <Badge variant="secondary">{passage.qa_role === "question" ? "Analyst question" : "Management answer"}</Badge>}
                                    {hasStartMs && <span className="tabular-nums">{formatMs(passage.start_ms ?? 0)}</span>}
                                </div>

                                <SpanHighlightedText spans={passage.spans} text={passage.excerpt} />

                                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                                    {side.kind === "event" && ticker && (
                                        <Link
                                            className={linkClass}
                                            params={{ eventId: side.id, ticker }}
                                            search={hasStartMs
                                                ? { t: timeSeconds, tab: "transcript" }
                                                : passage.page
                                                    ? { slide: passage.page, tab: "slides" }
                                                    : { tab: "transcript" }}
                                            to="/$ticker/earnings-calls/$eventId"
                                        >
                                            {passage.page
                                                ? (
                                                        <>
                                                            <ImageIcon className="size-3" />
                                                            {`Open slide ${passage.page}`}
                                                        </>
                                                    )
                                                : hasStartMs
                                                    ? (
                                                            <>
                                                                <Play className="size-3" />
                                                                {`Jump to ${formatMs(passage.start_ms ?? 0)}`}
                                                            </>
                                                        )
                                                    : (
                                                            <>
                                                                <FileText className="size-3" />
                                                                Open transcript
                                                            </>
                                                        )}
                                        </Link>
                                    )}

                                    {side.kind === "filing" && passage.version && passage.block_id && onOpenCitation && (
                                        <Button
                                            onClick={() => onOpenCitation({
                                                blockId: passage.block_id ?? "",
                                                kind: "citation",
                                                title: [side.form, passage.filename].filter(Boolean).join(" · "),
                                                versionId: passage.version ?? "",
                                            })}
                                            size="xs"
                                            type="button"
                                            variant="outline"
                                        >
                                            <FileText />
                                            Open cited block
                                        </Button>
                                    )}

                                    {side.kind === "filing" && passage.version && passage.block_id && (
                                        <Link
                                            className={linkClass}
                                            params={{ accession: side.id }}
                                            search={{ block: passage.block_id, version: passage.version }}
                                            to="/filings/$accession"
                                        >
                                            <ExternalLink className="size-3" />
                                            {`Open ${passage.filename ?? side.id} (${passage.block_id})`}
                                        </Link>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
                {side.kind === "event" && side.id && ticker && (
                    <Link
                        className={linkClass}
                        params={{ eventId: side.id, ticker }}
                        search={target.start_ms !== null && target.start_ms !== undefined
                            ? { t: Math.floor(target.start_ms / 1000), tab: "transcript" }
                            : target.page
                                ? { slide: target.page, tab: "slides" }
                                : { tab: "transcript" }}
                        to="/$ticker/earnings-calls/$eventId"
                    >
                        <FileText className="size-3" />
                        {target.label ?? (target.start_ms !== null && target.start_ms !== undefined ? `Open call at ${formatMs(target.start_ms)}` : "Open call")}
                    </Link>
                )}

                {side.kind === "filing" && side.id && (
                    <Link
                        className={linkClass}
                        params={{ accession: side.id }}
                        search={target.version_id && target.block_id
                            ? { block: target.block_id, version: target.version_id }
                            : target.version_id
                                ? { version: target.version_id }
                                : {}}
                        to="/filings/$accession"
                    >
                        <ExternalLink className="size-3" />
                        {target.label ?? `Open filing ${side.id}`}
                    </Link>
                )}
            </div>
        </div>
    );
}

function asRecord(value: unknown): null | Record<string, unknown> {
    return typeof value === "object" && value !== null ? value as Record<string, unknown> : null;
}

function asString(value: unknown): null | string {
    return typeof value === "string" && value.trim().length > 0 ? value : null;
}

// The API supplies independent before/after pins. Never borrow the current accession for a removal.
function comparisonBlocks(comparison: null | Record<string, unknown>): Array<unknown> {
    if (!Array.isArray(comparison?.changes)) {
        return Array.isArray(comparison?.changed_blocks) ? comparison.changed_blocks : [];
    }

    return comparison.changes.flatMap((raw) => {
        const change = asRecord(raw);

        return (["prior", "current"] as const).flatMap((side) => {
            const pin = asRecord(comparison[side]);

            const block = asRecord(change?.[`${side}_block`]);

            if (!block) return [];

            return [{
                accession: pin?.accession,
                block_id: block.block_id,
                change_type: `${side} · ${asString(change?.kind) ?? "unknown"}`,
                excerpt: block.text,
                filename: pin?.filename,
                spans: change?.[`${side}_spans`],
                version_id: pin?.version_id,
            }];
        });
    });
}

function guidanceValue(side: null | Record<string, unknown>) {
    const values = asRecord(side?.values);

    const low = asString(values?.low);

    const high = asString(values?.high);

    const value = low && high ? `${low}–${high}` : low ? `Low: ${low}` : high ? `High: ${high}` : asString(values?.midpoint);

    return value ? [value, asString(side?.currency), asString(side?.unit)].filter(Boolean).join(" ") : null;
}

function FilingDiffSection({
    diff,
    filingAccession,
    onOpenCitation,
}: {
    diff: NonNullable<V2DiscoveryEvidenceResponse["data"]["filing_diff"]>;
    filingAccession: null | string;
    onOpenCitation?: (target: SecPanelTarget) => void;
}) {
    const comparison = asRecord(diff.comparison);

    const blocks = comparisonBlocks(comparison);

    const period = asString(comparison?.comparison_period);

    const currentVersion = asString(comparison?.current_version_id);

    const priorVersion = asString(comparison?.prior_version_id);

    return (
        <div className="flex flex-col gap-1.5 rounded-md border p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">Filing changes</span>
                <Badge variant="outline">{diff.status}</Badge>
                {period && <span className="text-muted-foreground">{period}</span>}
            </div>
            {(currentVersion || priorVersion) && (
                <div className="text-muted-foreground text-[0.6875rem]">
                    {`Current ${currentVersion ?? "—"} vs prior ${priorVersion ?? "—"}`}
                </div>
            )}
            {diff.status !== "complete" && diff.reason && (
                <div className="text-muted-foreground">{diff.reason.replaceAll("_", " ")}</div>
            )}
            {blocks.length > 0 && (
                <ul className="flex flex-col gap-1.5">
                    {blocks.map((raw, index) => {
                        const block = asRecord(raw);

                        if (!block) return null;

                        const blockId = asString(block.block_id);

                        const nested = Array.isArray(comparison?.changes);

                        const accession = nested ? asString(block.accession) : filingAccession;

                        const versionId = asString(block.version_id) ?? (nested ? null : currentVersion);

                        const filename = asString(block.filename);

                        const excerpt = typeof block.excerpt === "string" ? block.excerpt : "";

                        const changeType = asString(block.change_type);

                        const spans = Array.isArray(block.spans)
                            ? block.spans.filter((s): s is { end: number; start: number } => {
                                    const rec = asRecord(s);

                                    return rec !== null && typeof rec.start === "number" && typeof rec.end === "number";
                                })
                            : [];

                        return (
                            <li className="flex flex-col gap-1 rounded border p-2" key={`${versionId ?? ""}:${blockId ?? index}`}>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {changeType && <Badge variant="secondary">{changeType}</Badge>}
                                    {filename && <span className="font-mono">{filename}</span>}
                                    {blockId && <span className="text-muted-foreground tabular-nums">{blockId}</span>}
                                </div>
                                {excerpt && <SpanHighlightedText spans={spans} text={excerpt} />}
                                <div className="flex flex-wrap items-center gap-2">
                                    {versionId && blockId && onOpenCitation && (
                                        <Button
                                            onClick={() => onOpenCitation({ blockId, kind: "citation", title: filename ?? "Changed block", versionId })}
                                            size="xs"
                                            type="button"
                                            variant="outline"
                                        >
                                            Open block
                                        </Button>
                                    )}
                                    {accession && versionId && blockId && (
                                        <Link
                                            className={linkClass}
                                            params={{ accession }}
                                            search={{ block: blockId, version: versionId }}
                                            to="/filings/$accession"
                                        >
                                            Open in filing
                                        </Link>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

/**
 * Shared cross-source evidence drawer/panel inside existing search surfaces (no new route).
 * Never auto-dispatches on mount: shows contract-derived cost preview first and fetches only on explicit user click.
 * Clears cached discovery evidence on 401/403 loss of access.
 */
export function DiscoveryEvidencePreview({
    onClose,
    onOpenCitation,
    selection,
}: {
    onClose: () => void;
    onOpenCitation?: (target: SecPanelTarget) => void;
    selection: DiscoveryEvidenceSelection;
}) {
    const queryClient = React.useContext(QueryClientContext);

    const available = isDiscoveryOperationAvailable("getDiscoveryEvidence");

    const isEvent = Boolean(selection.eventId);

    const partOptions = isEvent ? EVENT_PARTS : FILING_PARTS;

    const [selectedParts, setSelectedParts] = React.useState<Array<V2DiscoveryEvidencePart>>(() => [
        isEvent ? "related_filing" : "related_event",
    ]);

    const [linkKind, setLinkKind] = React.useState<undefined | V2DiscoveryEvidenceLinkKind>(selection.relatedLinkKind);

    const [requested, setRequested] = React.useState<null | {
        include: Array<V2DiscoveryEvidencePart>;
        maxCredits: number;
        relatedLinkKind?: V2DiscoveryEvidenceLinkKind;
    }>(null);

    const costPreview = React.useMemo(() => {
        if (!available) return null;

        try {
            return discoveryEvidenceCostPreview({
                accession: selection.accession,
                eventId: selection.eventId,
                include: selectedParts,
                q: selection.q,
            });
        }
        catch {
            return null;
        }
    }, [available, selectedParts, selection.accession, selection.eventId, selection.q]);

    const evidence = useV2DiscoveryEvidence({
        accession: selection.accession,
        blockId: selection.blockId,
        chunkIndex: selection.chunkIndex,
        enabled: requested !== null,
        eventId: selection.eventId,
        filename: selection.filename,
        include: requested && requested.include.length > 0 ? requested.include : undefined,
        maxCredits: requested?.maxCredits,
        q: selection.q,
        relatedLinkKind: requested?.relatedLinkKind,
        transcriptVersion: selection.transcriptVersion,
        versionId: selection.versionId,
    });

    React.useEffect(() => {
        if (!evidence.error) return;

        const kind = classifyDiscoveryError(evidence.error);

        if (kind === "forbidden" || kind === "missing_api_key") {
            if (queryClient) void invalidateDiscoveryQueries(queryClient);
        }
    }, [evidence.error, queryClient]);

    if (!available) return null;

    const togglePart = (part: V2DiscoveryEvidencePart) => {
        setSelectedParts(prev => (prev.includes(part) ? prev.filter(item => item !== part) : [...prev, part]));
    };

    const loadEvidence = () => {
        if (!costPreview) return;

        const sameParts
            = requested !== null
                && requested.relatedLinkKind === linkKind
                && requested.include.length === selectedParts.length
                && requested.include.every((part, index) => part === selectedParts[index]);

        if (sameParts) {
            void evidence.refetch();

            return;
        }

        setRequested({ include: [...selectedParts], maxCredits: costPreview.maxCredits, relatedLinkKind: linkKind });
    };

    const data = evidence.data?.data ?? null;

    const filingAccession = data?.primary.kind === "filing"
        ? data.primary.id
        : data?.related?.kind === "filing"
            ? data.related.id
            : selection.accession ?? null;

    return (
        <aside aria-label="Cross-source evidence preview" className="bg-card flex flex-col gap-3 rounded-md border p-3" data-testid="discovery-evidence-preview">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold">{selection.title}</h3>
                    <p className="text-muted-foreground text-xs">
                        On-demand cross-source evidence. No model verdict; loads only when requested.
                    </p>
                </div>
                <Button aria-label="Close evidence preview" onClick={onClose} size="icon-xs" type="button" variant="ghost">
                    <X />
                </Button>
            </div>

            <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-1">
                    {partOptions.map(({ label, part }) => (
                        <SearchChip key={part} onClick={() => togglePart(part)} pressed={selectedParts.includes(part)}>
                            {label}
                        </SearchChip>
                    ))}
                </div>

                {isEvent && selectedParts.includes("related_filing") && (
                    <div className="flex flex-wrap items-center gap-1 text-xs">
                        <span className="text-muted-foreground">Linked filing:</span>
                        <SearchChip onClick={() => setLinkKind("results_filing")} pressed={linkKind === "results_filing"}>
                            Results filing (8-K / 6-K)
                        </SearchChip>
                        <SearchChip onClick={() => setLinkKind("periodic_report")} pressed={linkKind === "periodic_report"}>
                            Periodic report (10-Q / 10-K)
                        </SearchChip>
                    </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-muted-foreground text-xs" data-testid="evidence-cost-preview">
                        {costPreview
                            ? `Up to ${costPreview.maxCredits} ${costPreview.maxCredits === 1 ? "credit" : "credits"} (${costPreview.baseCredits} base${costPreview.parts.length > 0 ? ` + ${costPreview.parts.map(p => `${p.part} ${p.credits}`).join(", ")}` : ""})`
                            : "Credit preview unavailable"}
                    </span>
                    <Button disabled={!costPreview || evidence.isFetching} onClick={loadEvidence} size="xs" type="button">
                        {evidence.isFetching ? "Loading evidence…" : requested ? "Refresh evidence" : "Load evidence"}
                    </Button>
                </div>
            </div>

            {evidence.error && <DiscoveryErrorNotice error={evidence.error} onRetry={loadEvidence} />}

            {evidence.isFetching && !data && <Skeleton className="h-32 w-full" />}

            {data && (
                <div className="flex flex-col gap-3">
                    <div className="bg-muted/40 text-muted-foreground rounded border px-2.5 py-1.5 text-xs" role="note">
                        {data.epistemic_notice}
                    </div>

                    {data.budget.truncated && (
                        <div className="text-muted-foreground text-xs" role="status">
                            {`Response truncated at byte budget (${data.budget.omitted_excerpts} omitted excerpts); pinned passage preserved.`}
                        </div>
                    )}

                    <div className="grid gap-3 md:grid-cols-2">
                        <EvidenceSideCard heading="Primary" onOpenCitation={onOpenCitation} side={data.primary} />
                        {data.related
                            ? <EvidenceSideCard heading="Related" onOpenCitation={onOpenCitation} side={data.related} />
                            : (
                                    <div className="text-muted-foreground rounded-md border p-3 text-xs">
                                        No linked opposite-side source selected or available.
                                    </div>
                                )}
                    </div>

                    {data.links.ambiguous && (
                        <Notice badge="Ambiguous" title="Multiple calls link to this filing">
                            <div className="flex flex-col gap-1.5">
                                <span>Select a specific linked call below rather than assuming one match.</span>
                                {data.links.reverse_events.length > 0 && (
                                    <ul className="flex flex-wrap gap-2">
                                        {data.links.reverse_events.map(ev => (
                                            <li key={`${ev.event_id}:${ev.link_kind}`}>
                                                <Link
                                                    className={linkClass}
                                                    params={{ eventId: ev.event_id, ticker: ev.symbol }}
                                                    to="/$ticker/earnings-calls/$eventId"
                                                >
                                                    {`${ev.symbol} · ${ev.conference_date.slice(0, 10)} (${ev.link_kind.replaceAll("_", " ")})`}
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </Notice>
                    )}

                    {data.qa && (
                        <div className="flex flex-col gap-2 rounded-md border p-3 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold">Q&amp;A</span>
                                {data.qa.matched_role && <Badge variant="secondary">{QA_ROLE_LABELS[data.qa.matched_role] ?? data.qa.matched_role}</Badge>}
                                {data.qa.status !== "available" && data.qa.reason && (
                                    <span className="text-muted-foreground">{data.qa.reason.replaceAll("_", " ")}</span>
                                )}
                            </div>
                            {data.qa.pairs.map(pair => (
                                <div className="flex flex-col gap-1 rounded border p-2" key={pair.seq}>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <Badge variant="outline">{QA_ROLE_LABELS[pair.matched_role] ?? pair.matched_role}</Badge>
                                        {pair.analyst_name && <span className="font-medium">{pair.analyst_name}</span>}
                                        {pair.firm && <span className="text-muted-foreground">{pair.firm}</span>}
                                    </div>
                                    {pair.question_text && (
                                        <div>
                                            <span className="text-muted-foreground font-medium">Question: </span>
                                            <SpanHighlightedText spans={pair.question_spans} text={pair.question_text} />
                                        </div>
                                    )}
                                    {pair.answer_text && (
                                        <div>
                                            <span className="text-muted-foreground font-medium">Answer: </span>
                                            <SpanHighlightedText spans={pair.answer_spans} text={pair.answer_text} />
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    {data.guidance && (
                        <div className="flex flex-col gap-1.5 rounded-md border p-3 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold">Comparable guidance</span>
                                <Badge variant="outline">{data.guidance.status}</Badge>
                                {data.guidance.reason && <span className="text-muted-foreground">{data.guidance.reason.replaceAll("_", " ")}</span>}
                            </div>
                            {data.guidance.comparisons.length > 0 && (
                                <ul className="flex flex-col gap-1">
                                    {data.guidance.comparisons.map((raw, index) => {
                                        const item = asRecord(raw);

                                        if (!item) return null;

                                        const current = asRecord(item.current);

                                        const prior = asRecord(item.prior);

                                        const metric = asString(current?.metric_normalized) ?? asString(item.metric) ?? asString(item.metric_normalized) ?? "Guidance";

                                        const periodLabel = asString(current?.period_label) ?? asString(item.period_label);

                                        const priorRange = guidanceValue(prior) ?? asString(item.prior_range);

                                        const currentRange = guidanceValue(current) ?? asString(item.current_range);

                                        const sourceAcc = asString(current?.source_accession) ?? asString(item.source_accession);

                                        const priorAcc = asString(prior?.source_accession);

                                        return (
                                            <li className="flex flex-wrap items-center gap-2 rounded border p-2" key={`${metric}:${periodLabel ?? index}`}>
                                                <span className="font-medium">{metric}</span>
                                                {periodLabel && <span className="text-muted-foreground">{periodLabel}</span>}
                                                {item.status === "not_comparable" && <span>{asString(item.reason)?.replaceAll("_", " ") ?? "Not comparable"}</span>}
                                                {item.status !== "not_comparable" && (priorRange || currentRange) && (
                                                    <span className="tabular-nums">{`${priorRange ?? "—"} → ${currentRange ?? "—"}`}</span>
                                                )}
                                                {priorAcc && <Link className={linkClass} params={{ accession: priorAcc }} to="/filings/$accession">{`Prior filing ${priorAcc}`}</Link>}
                                                {sourceAcc && (
                                                    <Link className={linkClass} params={{ accession: sourceAcc }} to="/filings/$accession">
                                                        {`Filing ${sourceAcc}`}
                                                    </Link>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    )}

                    {data.call_comparison && (
                        <div className="flex flex-col gap-1.5 rounded-md border p-3 text-xs" data-testid="evidence-call-comparison">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold">Call diff</span>
                                <Badge variant="outline">{data.call_comparison.status}</Badge>
                                {data.call_comparison.reason && (
                                    <span className="text-muted-foreground">
                                        {data.call_comparison.reason.replaceAll("_", " ")}
                                    </span>
                                )}
                            </div>
                            {(() => {
                                const summary = asRecord(data.call_comparison.summary);

                                if (!summary) return null;

                                const toneShift = asString(summary.tone_shift);

                                const summaryText = asString(summary.summary);

                                const similarity = typeof summary.similarity === "number" ? summary.similarity : null;

                                return (
                                    <div className="flex flex-col gap-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            {toneShift && <Badge variant="secondary">{`Tone: ${toneShift}`}</Badge>}
                                            {similarity !== null && (
                                                <span className="text-muted-foreground tabular-nums">
                                                    {`Similarity ${(similarity * 100).toFixed(0)}%`}
                                                </span>
                                            )}
                                        </div>
                                        {summaryText && <p className="text-muted-foreground">{summaryText}</p>}
                                    </div>
                                );
                            })()}
                        </div>
                    )}

                    {data.filing_diff && (
                        <FilingDiffSection diff={data.filing_diff} filingAccession={filingAccession} onOpenCitation={onOpenCitation} />
                    )}
                </div>
            )}
        </aside>
    );
}
