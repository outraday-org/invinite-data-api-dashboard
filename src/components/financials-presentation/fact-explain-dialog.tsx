import * as React from "react";

import type { FilingDocumentTarget } from "@/components/sec/filing-document-dialog";
import type { SecPanelTarget } from "@/components/sec/sec-source-panel";
import type { AsReportedPageScope, ReportedLookupScope, V2FactScope } from "@/lib/api/queries";
import type {
    V2FactPlacesResponse,
    V2FactQuality,
    V2FactResponse,
    V2FormulaProof,
    V2FormulaSourceCell,
    V2StatementPeriod,
} from "@/lib/api/types";
import type { FactPlaceTarget } from "@/lib/financials/fact-explanation";
import type { ValueRef } from "@/lib/financials/value-ref";

import { FinancialsStateNotice } from "@/components/financial-metrics/metrics-list-body";
import { FilingDocumentDialog } from "@/components/sec/filing-document-dialog";
import { SecSourceDialog } from "@/components/sec/sec-source-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PlanBadge, usePlanAllows } from "@/components/ui/credit-hint";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { useV2Fact, useV2FactPlaces } from "@/lib/api/queries";
import { factExplanationModel, factPlaceTargets } from "@/lib/financials/fact-explanation";
import { buildProofModel } from "@/lib/financials/formula-terms";

import type { ValueFilingTarget } from "./explain-parts";

import {
    ExplainField,
    ExplainFields,
    ExplainSection,
    FilingRef,
    fullNumber,
    Mono,
    ShowInFilingButton,
    ValueFilingDialog,
    ValueHero,
} from "./explain-parts";
import {
    FormulaBreakdown,
    proofStatusLabel,
    QualityBadge,
    ReasonCodesNotice,
    sourceKindLabel,
} from "./formula-breakdown";

/**
 * The standardized value cell a reader clicked: its fact id, optional canonical formula proof already on the detailed
 * cell, the filing with its inline-XBRL element, and the active column/cutoff scope so requests stay isolated.
 */
export type ExplainTarget = {
    accession?: null | string;
    displayedText?: null | string;
    factId: string;
    formula?: null | V2FormulaProof;
    htmlTagId?: null | string;
    period: string;
    quality?: V2FactQuality;
    scope?: AsReportedPageScope;
};

type Loadable<T> = { data: null | T | undefined; error: unknown; isLoading: boolean };

/**
 * "Show in filing": the placed spots of the fact's source facts, each opening the document at its block. `places` null =
 * the plan lacks `listFactPlaces` (known from `/v1/me` before any request: nothing is asked).
 */
function PlacesBlock({ onOpenPlace, places }: { onOpenPlace: (target: FactPlaceTarget) => void; places: Loadable<V2FactPlacesResponse> | null }) {
    const targets = React.useMemo(() => factPlaceTargets(places?.data?.data ?? []), [places?.data]);

    if (places === null) return <Notice badge="Plan" title="Your plan does not include the places in the filing" />;

    if (places.error) return <FinancialsStateNotice error={places.error} pendingTitle="The places are being resolved" title="Failed to load the places" />;

    if (places.isLoading) return <Skeleton className="h-6 w-48" />;

    if (targets.length === 0) {
        return (
            <div className="flex flex-col gap-1">
                <FinancialsStateNotice coverage={places.data?.meta.coverage} pendingTitle="The places are being resolved" title="Places" />
                <span className="text-muted-foreground">No place of this value in a stored document.</span>
            </div>
        );
    }

    return (
        <div className="flex flex-wrap gap-2">
            {targets.map(target => (
                <Button key={`${target.accession}:${target.filename}:${target.blockId}`} onClick={() => onOpenPlace(target)} size="sm" variant="outline">
                    {target.label}
                </Button>
            ))}
        </div>
    );
}

/**
 * "Explain this number" (pure): the standardized fact's value up front with canonical quality (`Reported`,
 * `◇ Calculated`, `≈ Estimated`, or `? Unknown`), the mapping rule, the shared accessible `FormulaBreakdown`
 * (including recursive nested proof expansion for EPS denominators/numerators), the reported source facts,
 * and the places in the filed document.
 */
export function FactExplanationView({ displayedText = null, fact, filing = null, formula = null, onOpenFiling, onOpenPlace, onOpenSource, onOpenValue, places }: {
    displayedText?: null | string;
    fact: Loadable<V2FactResponse>;
    /** The clicked value's own filing: "Open the filing" (at the value when `elementId` is set). */
    filing?: null | { elementId: null | string; onOpen: () => void };
    /** Optional canonical `FormulaProof` already on the detailed row when the fact endpoint omits it. */
    formula?: null | V2FormulaProof;
    onOpenFiling: (accession: string, sourceCell?: V2FormulaSourceCell) => void;
    onOpenPlace: (target: FactPlaceTarget) => void;
    /** A source fact's filing at its element (default: `onOpenFiling`, at the top). */
    onOpenSource?: (accession: string, elementId: null | string) => void;
    /** An operand's own filing, looked up by concept and period within the active cutoff scope. */
    onOpenValue?: (ref: ValueRef, title: string) => void;
    /** null = the plan lacks the places operation (no request was sent). */
    places: Loadable<V2FactPlacesResponse> | null;
}) {
    const model = React.useMemo(() => (fact.data ? factExplanationModel(fact.data) : null), [fact.data]);

    const fallbackProof = React.useMemo(() => (model?.proof ? null : buildProofModel(formula)), [formula, model?.proof]);

    if (fact.error) return <FinancialsStateNotice error={fact.error} pendingTitle="Explanation is being prepared" title="Failed to explain this value" />;

    if (fact.isLoading || !model || !fact.data) return <Skeleton className="h-48 w-full" />;

    const cik = fact.data.company.cik;

    const proof = model.proof ?? fallbackProof;

    const openSource = (accession: string, anchor: null | string) => (onOpenSource ? onOpenSource(accession, anchor) : onOpenFiling(accession));

    const selectorText = model.selector.mode === "as_of" && model.selector.as_of
        ? `As of ${model.selector.as_of}`
        : model.selector.mode === "filing" && model.selector.filing
            ? `Filing ${model.selector.filing}`
            : null;

    return (
        <div className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]" data-testid="fact-explanation">
            <ValueHero
                action={filing ? <ShowInFilingButton elementId={filing.elementId} onOpen={filing.onOpen} /> : null}
                badge={<QualityBadge quality={model.quality} />}
                caption={model.metricName}
                sub={(
                    <>
                        <Mono>{model.factId}</Mono>
                        <div>
                            {[
                                sourceKindLabel(model.sourceKind),
                                proofStatusLabel(model.proofStatus),
                                selectorText,
                            ].filter(Boolean).join(" · ")}
                        </div>
                    </>
                )}
                unit={model.currency ?? model.unit}
                value={model.value}
            />

            <ExplainSection title="Rule">
                <ExplainFields>
                    {model.rule.kind && <ExplainField label="Kind"><Badge variant="outline">{model.rule.kind}</Badge></ExplainField>}
                    {model.rule.alias && <ExplainField label="Takes"><Mono>{model.rule.alias}</Mono></ExplainField>}
                    {!proof && model.quality === "reported" && (
                        <ExplainField label="Formula">None: the value is reported as filed</ExplainField>
                    )}
                    {model.rule.notes && <ExplainField label="Notes"><span className="text-muted-foreground text-xs leading-relaxed">{model.rule.notes}</span></ExplainField>}
                </ExplainFields>
            </ExplainSection>

            {proof
                ? (
                        <ExplainSection title={model.quality === "estimated" ? "Estimated calculation" : "Calculation & proof"}>
                            <FormulaBreakdown
                                cik={cik}
                                displayedText={displayedText}
                                gaps={model.gaps}
                                onOpenFiling={onOpenFiling}
                                onOpenValue={onOpenValue}
                                proof={proof}
                            />
                        </ExplainSection>
                    )
                : model.quality === null
                    ? (
                            <ExplainSection title="Unknown quality">
                                <p className="text-muted-foreground text-xs">
                                    Insufficient verified evidence to classify or prove this value.
                                </p>
                                <ReasonCodesNotice gaps={model.gaps} reasonCodes={model.reasonCodes} />
                            </ExplainSection>
                        )
                    : (model.quality !== "reported" || model.reasonCodes.length > 0 || model.gaps.length > 0)
                            ? (
                                    <ExplainSection title="Proof status">
                                        <p className="text-muted-foreground text-xs">
                                            {model.proofStatus === "unavailable"
                                                ? "Calculation proof is unavailable for this value."
                                                : proofStatusLabel(model.proofStatus)}
                                        </p>
                                        <ReasonCodesNotice gaps={model.gaps} reasonCodes={model.reasonCodes} />
                                    </ExplainSection>
                                )
                            : null}

            <ExplainSection title="Source facts">
                {model.sources.length === 0
                    ? <span className="text-muted-foreground">None stated.</span>
                    : (
                            <ul className="flex flex-col gap-2">
                                {model.sources.map((source, index) => (
                                    // The source facts have no id: their position is their identity.
                                    <li className="bg-background flex flex-col gap-1.5 rounded-md border p-2.5" key={index}>
                                        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                                            <Mono className="font-medium">{source.concept}</Mono>
                                            <span className="font-medium tabular-nums">{fullNumber(source.value)}</span>
                                        </div>
                                        {(source.period || source.segment) && (
                                            <span className="text-muted-foreground text-xs">{[source.period, source.segment].filter(Boolean).join(" · ")}</span>
                                        )}
                                        {source.accession && (
                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                                <FilingRef accession={source.accession} cik={cik} onOpen={() => (source.anchor ? openSource(source.accession!, source.anchor) : onOpenFiling(source.accession!))} />
                                                {source.anchor && (
                                                    <ShowInFilingButton elementId={source.anchor} label="Open at the value" onOpen={() => openSource(source.accession!, source.anchor)} />
                                                )}
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
            </ExplainSection>

            <ExplainSection aside={<PlanBadge operationId="listFactPlaces" />} title="Show in filing">
                <span className="text-muted-foreground">Where the value sits in the filed document</span>
                <PlacesBlock onOpenPlace={onOpenPlace} places={places} />
            </ExplainSection>
        </div>
    );
}

/**
 * The dialog around `FactExplanationView`: asks `/v1/facts/{id}` and `/v1/fact-places?fact=` bound to the active
 * column/cutoff `scope` while open, and passes the same cutoff `scope` through `ValueFilingDialog` so historical
 * nested operand links never resolve current-only values.
 */
export function FactExplainDialog({ onClose, rows = [], scope, target }: {
    onClose: () => void;
    rows?: ReadonlyArray<V2StatementPeriod>;
    scope?: AsReportedPageScope;
    target: ExplainTarget | null;
}) {
    const factId = target?.factId ?? null;

    const effectiveScope = target?.scope ?? scope;

    const factScope: V2FactScope = React.useMemo(() => ({
        asOf: effectiveScope?.asOf,
        basis: "standardized",
        company: effectiveScope?.company,
        filing: effectiveScope?.filing,
        period: effectiveScope?.period,
        reportedOnly: effectiveScope?.reportedOnly,
        statement: effectiveScope?.statement,
    }), [effectiveScope]);

    const lookupScope: ReportedLookupScope | undefined = React.useMemo(() => (
        effectiveScope
            ? {
                    asOf: effectiveScope.asOf,
                    displaySign: effectiveScope.displaySign,
                    filing: effectiveScope.filing,
                    reportedOnly: effectiveScope.reportedOnly,
                }
            : undefined
    ), [effectiveScope]);

    const fact = useV2Fact(factId, factScope);

    // A plan known to lack the places operation sends no request (`null` = unknown plan: asked, a 403 is its notice).
    const placesAllowed = usePlanAllows("listFactPlaces");

    const places = useV2FactPlaces(placesAllowed === false ? null : factId, factScope);

    const [source, setSource] = React.useState<null | SecPanelTarget>(null);

    const [document, setDocument] = React.useState<FilingDocumentTarget | null>(null);

    const [value, setValue] = React.useState<null | ValueFilingTarget>(null);

    const valueFiling = target?.accession ?? null;

    return (
        <>
            <Dialog onOpenChange={open => !open && onClose()} open={target !== null}>
                <DialogContent className="sm:max-w-2xl h-[min(48rem,calc(100vh-2rem))] p-0">
                    <div className="flex h-full min-h-0 min-w-0 flex-col">
                        <DialogHeader className="p-4 pb-2">
                            <DialogTitle>Explain this number</DialogTitle>
                            <DialogDescription className="[overflow-wrap:anywhere]">{target ? `${target.period} · how the value was standardized and where it was filed` : null}</DialogDescription>
                        </DialogHeader>
                        <ScrollArea className="h-0 min-w-0 grow px-4 pb-4">
                            {target && (
                                <FactExplanationView
                                    displayedText={target.displayedText ?? null}
                                    fact={{ data: fact.data, error: fact.error, isLoading: fact.isLoading }}
                                    filing={valueFiling
                                        ? { elementId: target.htmlTagId ?? null, onOpen: () => setDocument({ accession: valueFiling, elementId: target.htmlTagId ?? null, title: target.period }) }
                                        : null}
                                    formula={target.formula ?? null}
                                    onOpenFiling={(accession, sourceCell) => setDocument({ accession, elementId: null, sourceCell, title: target.period })}
                                    onOpenPlace={place => setSource({ accession: place.accession, blockId: place.blockId, filename: place.filename, kind: "citation", title: `${target.period} in the filing · ${place.label.toLowerCase()}` })}
                                    onOpenSource={(accession, elementId) => setDocument({ accession, elementId, title: target.period })}
                                    onOpenValue={(ref, title) => setValue({ ref, title })}
                                    places={placesAllowed === false ? null : { data: places.data, error: places.error, isLoading: places.isLoading }}
                                />
                            )}
                        </ScrollArea>
                    </div>
                </DialogContent>
            </Dialog>
            <SecSourceDialog onClose={() => setSource(null)} target={source} />
            <FilingDocumentDialog onClose={() => setDocument(null)} target={document} />
            <ValueFilingDialog cik={effectiveScope?.company ?? fact.data?.company.cik ?? null} onClose={() => setValue(null)} rows={rows} scope={lookupScope} target={value} />
        </>
    );
}
