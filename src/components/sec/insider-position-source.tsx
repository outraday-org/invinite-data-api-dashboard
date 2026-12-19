import type { OperationId } from "@/lib/api/operations.gen";
import type { InsiderPositionDetailResponse, InsiderPositionObservation, InsiderPositionRecord } from "@/lib/api/types";
import type { SecState } from "@/lib/sec/readiness";

import { TraderLink } from "@/components/people/trader-link";
import { FilingLink } from "@/components/sec/holder-views";
import { exactQuantity, positionBasis, positionReason } from "@/components/sec/insider-position-views";
import { FactGrid } from "@/components/sec/ownership-views";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Button } from "@/components/ui/button";
import { CreditHint } from "@/components/ui/credit-hint";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LoadMoreButton } from "@/components/ui/load-more-button";
import { Notice } from "@/components/ui/notice";
import { Section } from "@/components/ui/section";
import { ApiRequestError } from "@/lib/api/errors";
import { formatDay, formatInstant } from "@/lib/format";

type PositionSource = InsiderPositionRecord["sources"][number];

const sourceKey = (source: PositionSource) => JSON.stringify([source.accession, source.locator, source.checksum, source.document_url]);

function Sources({ sources }: { sources: ReadonlyArray<PositionSource> }) {
    if (sources.length === 0) return <p className="text-muted-foreground text-xs">No filing references were supplied.</p>;

    return (
        <ul className="space-y-2">
            {sources.map(source => (
                <li className="space-y-2 rounded-md border p-3" key={sourceKey(source)}>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
                        <span className="break-all">{source.accession}</span>
                        <FilingLink url={source.document_url} />
                    </div>
                    <div className="text-xs">
                        <FactGrid facts={[
                            ["Report date", source.report_date && formatDay(source.report_date)],
                            ["Filed", source.filed_at && formatInstant(source.filed_at)],
                            ["Accepted", source.accepted_at && formatInstant(source.accepted_at)],
                            ["Source location", source.locator],
                        ]}
                        />
                    </div>
                    {source.evidence.length > 0 && (
                        <ul className="text-muted-foreground space-y-1 border-t pt-2 text-xs">
                            {source.evidence.map(evidence => (
                                <li className="wrap-break-word" key={JSON.stringify(evidence)}>
                                    <span className="text-foreground font-medium">
                                        {[evidence.field_path ?? "Filed row", evidence.footnote_id, evidence.document_ordinal !== null ? `Line ${evidence.document_ordinal}` : null].filter(Boolean).join(" · ")}
                                    </span>
                                    {evidence.text && <p>{evidence.text}</p>}
                                </li>
                            ))}
                        </ul>
                    )}
                </li>
            ))}
        </ul>
    );
}

export function PositionRequestProblem({ error, onRestart, operationId, state, title }: {
    error: unknown;
    onRestart: () => void;
    operationId: OperationId;
    state: null | SecState;
    title: string;
}) {
    if (state?.kind === "restart_required") {
        return (
            <Notice
                action={<Button onClick={onRestart} size="sm" type="button" variant="outline">Restart positions</Button>}
                badge="Snapshot expired"
                title="This position snapshot is no longer available"
                tone="warn"
            >
                Restart to refresh the list, chart and sources together.
            </Notice>
        );
    }

    if (error instanceof ApiRequestError && error.status === 401) {
        return <Notice badge="Authentication" title="An active API key is required to read positions">{error.message}</Notice>;
    }

    return <SecReadinessNotice error={error} operationId={operationId} tierTitle="Your plan does not include insider positions" title={title} />;
}

const OBSERVATION_KIND = {
    closing_balance: "Closing balance",
    holding_snapshot: "Holding snapshot",
    movement: "Transaction movement",
} satisfies Record<InsiderPositionObservation["kind"], string>;

const LINEAGE_RELATION = {
    corrected_to: "Corrected to",
    merged_into: "Merged into",
    resolved_into: "Resolved into",
    split_into: "Split into",
} satisfies Record<InsiderPositionDetailResponse["lineage"][number]["relationship"], string>;

function PinnedDetail({ detail }: { detail: InsiderPositionDetailResponse }) {
    const record = detail.data;

    return (
        <>
            <div className="text-xs">
                <FactGrid facts={[
                    ["Insider", <TraderLink id={record.owner.cik} key="insider" kind="insider">{record.owner.name ?? record.owner.cik}</TraderLink>],
                    ["Owner CIK", record.owner.cik],
                    ["Security", record.security_class?.title],
                    ["Position ID", record.position_id],
                    ["Match ID", record.resolution_status === "unresolved" ? record.id : null],
                    ["Matching issue", record.resolution_status === "unresolved" ? record.reason_codes.map(positionReason).join(", ") : null],
                    ["Reported", record.resolution_status === "resolved" && record.report_date ? formatDay(record.report_date) : null],
                    ["Effective date", record.resolution_status === "resolved" && record.effective_date ? formatDay(record.effective_date) : null],
                    ["Ownership account", record.resolution_status === "resolved" ? record.account.id : null],
                    ["Candidate positions", record.resolution_status === "unresolved" ? record.candidate_position_ids.join(", ") : null],
                ]}
                />
            </div>
            <Section title="Filing evidence"><Sources sources={record.sources} /></Section>
            {record.resolution_status === "resolved" && record.stock_equivalent.sources.length > 0 && (
                <Section title="Stock equivalent evidence"><Sources sources={record.stock_equivalent.sources} /></Section>
            )}
            {detail.lineage.length > 0 && (
                <Section title="Correction lineage">
                    <ul className="space-y-3">
                        {detail.lineage.map(link => (
                            <li className="space-y-1 text-xs" key={JSON.stringify([link.from_id, link.relationship, link.to_ids])}>
                                <p className="break-all">
                                    {link.from_id}
                                    {" "}
                                    ·
                                    {" "}
                                    {LINEAGE_RELATION[link.relationship]}
                                    {" "}
                                    {link.to_ids.join(", ")}
                                </p>
                                <Sources sources={link.sources} />
                            </li>
                        ))}
                    </ul>
                </Section>
            )}
        </>
    );
}

export function InsiderPositionSourceDialog({
    detail,
    observationRows,
    observationsEnabled,
    onClose,
    onEnableObservations,
    onRestart,
    open,
}: {
    detail: { data: InsiderPositionDetailResponse | null; error: unknown; errorState: null | SecState; isLoading: boolean };
    observationRows: {
        error: unknown;
        errorState: null | SecState;
        hasData: boolean;
        hasNextPage: boolean;
        isFetchingNextPage: boolean;
        isLoading: boolean;
        onLoadMore: () => void;
        rows: ReadonlyArray<InsiderPositionObservation>;
    };
    observationsEnabled: boolean;
    onClose: () => void;
    onEnableObservations: () => void;
    onRestart: () => void;
    open: boolean;
}) {
    return (
        <Dialog onOpenChange={next => !next && onClose()} open={open}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto motion-reduce:animate-none sm:max-w-2xl">
                <DialogHeader className="pr-10">
                    <DialogTitle>Position sources</DialogTitle>
                    <DialogDescription>Filing evidence from the selected position snapshot.</DialogDescription>
                </DialogHeader>
                {detail.isLoading && <p role="status">Loading filing evidence…</p>}
                {detail.errorState && <PositionRequestProblem error={detail.error} onRestart={onRestart} operationId="getInsiderPosition" state={detail.errorState} title="Could not load position sources" />}
                {detail.data && <PinnedDetail detail={detail.data} />}
                {detail.data && !observationsEnabled && (
                    <div>
                        <CreditHint operationId="listInsiderPositionObservations" render={<Button onClick={onEnableObservations} size="sm" type="button" variant="outline" />}>
                            Load observations
                        </CreditHint>
                    </div>
                )}
                {observationsEnabled && (
                    <Section title="Observations">
                        {observationRows.isLoading && <p role="status">Loading observations…</p>}
                        {observationRows.errorState && (
                            <PositionRequestProblem
                                error={observationRows.error}
                                onRestart={onRestart}
                                operationId="listInsiderPositionObservations"
                                state={observationRows.errorState}
                                title="Could not load observations"
                            />
                        )}
                        {observationRows.hasData && observationRows.rows.length === 0 && !observationRows.errorState && (
                            <p className="text-muted-foreground text-xs">This snapshot has no observations for the selected record.</p>
                        )}
                        <ol className="space-y-3">
                            {observationRows.rows.map(observation => (
                                <li className="space-y-2 text-xs" key={observation.id}>
                                    <div className="font-medium">
                                        {OBSERVATION_KIND[observation.kind]}
                                        {observation.report_date && ` · ${formatDay(observation.report_date)}`}
                                    </div>
                                    <FactGrid facts={[
                                        ["Observation ID", observation.id],
                                        ["Quantity", observation.quantity === null ? "Unknown" : [exactQuantity(observation.quantity), observation.unit].filter(Boolean).join(" ")],
                                        ["Basis", positionBasis(observation.quantity_basis)],
                                        ["Underlying quantity", observation.underlying_quantity === null ? null : exactQuantity(observation.underlying_quantity)],
                                        ["Supersedes", observation.supersedes_observation_ids.join(", ")],
                                    ]}
                                    />
                                    <Sources sources={[observation.source]} />
                                </li>
                            ))}
                        </ol>
                        <LoadMoreButton
                            hasNextPage={observationRows.hasNextPage && observationRows.errorState?.kind !== "restart_required"}
                            isFetchingNextPage={observationRows.isFetchingNextPage}
                            onLoadMore={observationRows.onLoadMore}
                            operationId="listInsiderPositionObservations"
                        />
                    </Section>
                )}
            </DialogContent>
        </Dialog>
    );
}
