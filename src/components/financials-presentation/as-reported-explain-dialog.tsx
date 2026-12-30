import * as React from "react";

import type { FilingDocumentTarget } from "@/components/sec/filing-document-dialog";
import type { AsReportedDetailedPeriodTarget, FinancialVintagesTarget, ReportedLookupScope } from "@/lib/api/queries";
import type { V2AsReportedMemberFact, V2FormulaSourceCell, V2StatementPeriod } from "@/lib/api/types";
import type { AsReportedExplanationFact, AsReportedExplanationModel } from "@/lib/financials/as-reported-explanation";
import type { ValueRef } from "@/lib/financials/value-ref";

import { FilingDocumentDialog } from "@/components/sec/filing-document-dialog";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { useAsReportedDetailedPeriod, useFinancialVintages } from "@/lib/api/queries";
import { V2_STATEMENT_KEYS } from "@/lib/api/v2";
import { asReportedExplanation } from "@/lib/financials/as-reported-explanation";
import { dimensionsText } from "@/lib/financials/statements";
import { sameDimensions } from "@/lib/financials/value-ref";

import type { PeriodFilingTarget, ValueFilingTarget } from "./explain-parts";
import type { FiledValuesRequest } from "./filed-values";

import {
    ExplainField,
    ExplainFields,
    ExplainSection,
    FilingRef,
    fullNumber,
    Mono,
    PeriodFilingDialog,
    ShowInFilingButton,
    ValueFilingDialog,
    ValueHero,
} from "./explain-parts";
import { FiledValuesPanel, filedValuesTitle } from "./filed-values";
import {
    FormulaBreakdown,
    proofStatusLabel,
    QualityBadge,
    ReasonCodesNotice,
    SourceCellDetails,
    sourceKindLabel,
} from "./formula-breakdown";

/**
 * The as-reported value a reader clicked: its concept (the line id), the fact as answered, its cell's name, the
 * loaded statement rows (a formula operand's filing is looked up there first) and its "Filed values" request (company,
 * concept, the period's end and start; null = not known).
 */
export type AsReportedExplainTarget = {
    cik: null | string;
    concept: string;
    detailedPeriod?: AsReportedDetailedPeriodTarget;
    dimensions?: V2AsReportedMemberFact["dimensions"];
    displayedText?: null | string;
    fact: AsReportedExplanationFact;
    memberKey?: string;
    period: string;
    rows?: ReadonlyArray<V2StatementPeriod>;
    /** The page's cutoff, and its ticker (the company the value lookups ask with). */
    scope?: ReportedLookupScope & { company?: string };
    vintages?: FinancialVintagesTarget | null;
};

/**
 * "Explain this number" for an as-reported value (pure): the value up front with canonical quality (`Reported`,
 * `◇ Calculated`, `≈ Estimated`, or `? Unknown`), evidenced source kind, shared accessible `FormulaBreakdown` when
 * derived, restatement / split adjustments, and filing links. A reported value with a known period offers its
 * "Filed values" (`vintages`: every filing that stated it, on a click).
 */
export function AsReportedExplanationView({ cik, displayedText = null, formulaState, model, onOpenDocument, onOpenFiling, onOpenPeriodFiling, onOpenValue, onShowVintages, vintageRequest, vintages = null }: {
    cik: null | string;
    displayedText?: null | string;
    formulaState?: { error: unknown; isLoading: boolean };
    model: AsReportedExplanationModel;
    onOpenDocument: (accession: string, elementId: null | string) => void;
    onOpenFiling: (accession: string, sourceCell?: V2FormulaSourceCell) => void;
    /** A derived value's period filing, opened at its table (`PeriodFilingDialog`); absent = the filing's top. */
    onOpenPeriodFiling?: (accession: string, refs: ReadonlyArray<ValueRef>) => void;
    onOpenValue?: (ref: ValueRef, title: string) => void;
    onShowVintages: () => void;
    vintageRequest: FiledValuesRequest | null;
    vintages?: FinancialVintagesTarget | null;
}) {
    const isDerived = model.quality === "calculated" || model.quality === "estimated";

    const isReported = model.quality === "reported";

    const refs = model.operands.flatMap(operand => (operand.valueRef ? [operand.valueRef] : []));

    const hasTableSource = isDerived && refs.some(ref => ref.source === undefined
        || Boolean(ref.source?.elementId && ref.source.accession === model.accession));

    // A reported value opens at its place, marked; an HTML value with source_cell opens its exhibit; a derived one opens the table.
    const openSource = (accession: string) => {
        if (isReported && model.htmlTagId) onOpenDocument(accession, model.htmlTagId);
        else if (isReported && model.sourceCell) onOpenFiling(accession, model.sourceCell);
        else if (hasTableSource && onOpenPeriodFiling) onOpenPeriodFiling(accession, refs);
        else onOpenFiling(accession);
    };

    const allReasonCodes = [...new Set([...(model.proof?.reasonCodes ?? []), ...model.reasonCodes])];

    return (
        <div className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]" data-testid="as-reported-explanation">
            <ValueHero
                action={model.accession && isReported && model.htmlTagId
                    ? <ShowInFilingButton elementId={model.htmlTagId} onOpen={() => onOpenDocument(model.accession!, model.htmlTagId)} />
                    : model.accession && isReported && model.sourceCell?.version_ref
                        ? <ShowInFilingButton elementId={null} label="Open source exhibit" onOpen={() => onOpenFiling(model.accession!, model.sourceCell)} />
                        : model.accession && hasTableSource && onOpenPeriodFiling
                            ? <ShowInFilingButton elementId={null} label="Show the table in the filing" onOpen={() => openSource(model.accession!)} />
                            : model.accession
                                ? <ShowInFilingButton elementId={null} onOpen={() => openSource(model.accession!)} />
                                : null}
                badge={<QualityBadge quality={model.quality} />}
                caption={model.caption}
                sub={(
                    <>
                        <Mono>{model.concept}</Mono>
                        {model.dimensions?.length ? <div>{dimensionsText(model.dimensions)}</div> : null}
                        <div>{`${sourceKindLabel(model.sourceKind)} · ${proofStatusLabel(model.proofStatus)}`}</div>
                    </>
                )}
                unit={model.currency ?? model.unit}
                value={model.value}
            />

            {model.label && (
                <ExplainSection title="Line item">
                    <ExplainFields>
                        <ExplainField label="Caption">{model.caption}</ExplainField>
                        <ExplainField label="Standard label">{model.label}</ExplainField>
                    </ExplainFields>
                </ExplainSection>
            )}

            {isDerived
                ? (
                        <ExplainSection title={model.quality === "estimated" ? "Estimated calculation" : "Calculation & proof"}>
                            {formulaState?.isLoading
                                ? <Skeleton aria-label="Loading formula" className="h-12 w-full" role="status" />
                                : formulaState?.error
                                    ? <SecReadinessNotice error={formulaState.error} operationId="getAsReportedFinancialsDetailed" tierTitle="Your plan does not include formula details" title="Failed to load the formula" />
                                    : model.proof
                                        ? (
                                                <FormulaBreakdown
                                                    cik={cik}
                                                    displayedText={displayedText}
                                                    onOpenFiling={onOpenFiling}
                                                    onOpenValue={onOpenValue}
                                                    proof={model.proof}
                                                />
                                            )
                                        : (
                                                <div className="flex flex-col gap-2">
                                                    <p className="text-muted-foreground text-xs">
                                                        {model.proofStatus === "unavailable"
                                                            ? "Calculation proof is unavailable for this value."
                                                            : "Formula breakdown was not returned for this value."}
                                                    </p>
                                                    <ReasonCodesNotice reasonCodes={allReasonCodes} />
                                                </div>
                                            )}
                        </ExplainSection>
                    )
                : isReported
                    ? (
                            <ExplainSection title="Reported by the company">
                                <p className="text-muted-foreground text-xs">
                                    {`Directly observed from ${sourceKindLabel(model.sourceKind).toLowerCase()}.`}
                                </p>
                                <SourceCellDetails sourceCell={model.sourceCell} />
                                <ReasonCodesNotice reasonCodes={allReasonCodes} />
                            </ExplainSection>
                        )
                    : (
                            <ExplainSection title="Unknown quality">
                                <p className="text-muted-foreground text-xs">
                                    Insufficient verified evidence to classify this value as reported or calculated.
                                </p>
                                <ReasonCodesNotice reasonCodes={allReasonCodes} />
                            </ExplainSection>
                        )}

            {model.split && (
                <ExplainSection title="Split adjusted">
                    <ExplainFields>
                        <ExplainField label="As filed"><span className="tabular-nums">{fullNumber(model.split.filed)}</span></ExplainField>
                        <ExplainField label="Factor"><span className="tabular-nums">{fullNumber(model.split.factor)}</span></ExplainField>
                    </ExplainFields>
                </ExplainSection>
            )}

            {model.original && (
                <ExplainSection title="Restated">
                    <ExplainFields>
                        {model.original.value !== null && <ExplainField label="First filed"><span className="tabular-nums">{fullNumber(model.original.value)}</span></ExplainField>}
                        {model.original.label && <ExplainField label="First caption">{model.original.label}</ExplainField>}
                        {model.original.filedOn && <ExplainField label="Filed on">{model.original.filedOn}</ExplainField>}
                        {model.original.accession && (
                            <ExplainField label="First filing">
                                <FilingRef accession={model.original.accession} cik={cik} onOpen={() => onOpenFiling(model.original!.accession!)} />
                            </ExplainField>
                        )}
                    </ExplainFields>
                </ExplainSection>
            )}

            <ExplainSection title="Source">
                {model.accession
                    ? (
                            <ExplainFields>
                                <ExplainField label={isDerived ? "Period's filing" : "Filing"}>
                                    <FilingRef
                                        accession={model.accession}
                                        cik={cik}
                                        onOpen={() => openSource(model.accession!)}
                                    />
                                </ExplainField>
                                <ExplainField label="Source kind">{sourceKindLabel(model.sourceKind)}</ExplainField>
                                {model.scale != null && (
                                    <ExplainField label="Printed scale">{`10^${model.scale}`}</ExplainField>
                                )}
                            </ExplainFields>
                        )
                    : <span className="text-muted-foreground">No filing stated.</span>}
            </ExplainSection>

            {/* Only a directly reported value has a filing vintage list; calculated, estimated, and unknown do not. */}
            {isReported && vintages && (
                <ExplainSection title={filedValuesTitle(vintages.member)}>
                    <FiledValuesPanel onShow={onShowVintages} request={vintageRequest} target={vintages} />
                </ExplainSection>
            )}
        </div>
    );
}

/**
 * The dialog around `AsReportedExplanationView`: a filing opens framed (`FilingDocumentDialog`), a formula operand's
 * own filing at its value (`ValueFilingDialog`: the loaded rows in scope, else one scoped as-reported detailed request).
 */
export function AsReportedExplainDialog({ onClose, retainedPeriod = null, target }: { onClose: () => void; retainedPeriod?: AsReportedDetailedPeriodTarget | null; target: AsReportedExplainTarget | null }) {
    // Keep the latest on-demand reads visible in the inspector after their dialog closes.
    const details = useAsReportedDetailedPeriod(retainedPeriod);

    const [vintageTarget, setVintageTarget] = React.useState<FinancialVintagesTarget | null>(null);

    const vintageRequest = useFinancialVintages(vintageTarget);

    const detailRow = target?.detailedPeriod ? details.data?.data[0] : undefined;

    const detail = detailRow && target?.detailedPeriod ? detailRow.statements[V2_STATEMENT_KEYS[target.detailedPeriod.statement]] : undefined;

    const exact = !detail || !target
        ? undefined
        : target.memberKey
            ? detail.member_facts.find(member => member.key === target.memberKey)
            : detail.facts[target.concept];

    const matching = exact && "formula" in exact && target && typeof exact.value === "number"
        && Object.is(exact.value, target.fact.value) && (exact.quality ?? null) === (target.fact.quality ?? null)
        && sameDimensions("dimensions" in exact ? exact.dimensions : null, target.dimensions ?? null)
        && (target.fact.accession ?? null) === exact.accession
        ? { ...exact, value: exact.value }
        : undefined;

    const error = target?.detailedPeriod ? details.error ?? (detailRow && !matching ? new Error("No formula was found for the selected value.") : null) : null;

    const model = target ? asReportedExplanation(target.concept, matching ?? target.fact) : null;

    const scope = target?.scope;

    const rows = detailRow && matching ? [detailRow, ...(target?.rows ?? [])] : target?.rows;

    const [document, setDocument] = React.useState<FilingDocumentTarget | null>(null);

    const [value, setValue] = React.useState<null | ValueFilingTarget>(null);

    const [period, setPeriod] = React.useState<null | PeriodFilingTarget>(null);

    return (
        <>
            <Dialog onOpenChange={open => !open && onClose()} open={target !== null}>
                <DialogContent className="sm:max-w-2xl h-[min(44rem,calc(100vh-2rem))] p-0">
                    <div className="flex h-full min-h-0 min-w-0 flex-col">
                        <DialogHeader className="p-4 pb-2">
                            <DialogTitle>Explain this number</DialogTitle>
                            <DialogDescription className="[overflow-wrap:anywhere]">{target ? `${target.period} · how the value came about and where it was filed` : null}</DialogDescription>
                        </DialogHeader>
                        <ScrollArea className="h-0 min-w-0 grow px-4 pb-4">
                            {model && target && (
                                <AsReportedExplanationView
                                    cik={target.cik}
                                    displayedText={target.displayedText ?? null}
                                    formulaState={{ error, isLoading: Boolean(target.detailedPeriod) && details.isLoading }}
                                    model={model}
                                    onOpenDocument={(accession, elementId) => setDocument({ accession, elementId, title: target.period })}
                                    onOpenFiling={(accession, sourceCell) => setDocument({ accession, elementId: null, sourceCell, title: target.period })}
                                    onOpenPeriodFiling={(accession, refs) => setPeriod({ accession, refs, title: target.period })}
                                    onOpenValue={(ref, title) => setValue({ ref, title: `${model.caption} · ${title}` })}
                                    onShowVintages={() => setVintageTarget(target.vintages ?? null)}
                                    vintageRequest={JSON.stringify(vintageTarget) === JSON.stringify(target.vintages) ? vintageRequest : null}
                                    vintages={target.vintages}
                                />
                            )}
                        </ScrollArea>
                    </div>
                </DialogContent>
            </Dialog>
            <FilingDocumentDialog onClose={() => setDocument(null)} target={document} />
            <ValueFilingDialog cik={scope?.company ?? target?.cik ?? null} onClose={() => setValue(null)} rows={rows} scope={scope} target={value} />
            <PeriodFilingDialog cik={scope?.company ?? target?.cik ?? null} onClose={() => setPeriod(null)} rows={rows} scope={scope} target={period} />
        </>
    );
}
