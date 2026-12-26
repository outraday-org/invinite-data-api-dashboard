/**
 * Shared accessible formula breakdown and quality indicator primitives for both As-Reported and Standardized views
 * (presentation and flat, summary and detailed).
 *
 * Consumes validated `ProofModel` / `ProofOperandModel` from `formula-terms.ts` without inventing operands or formulas
 * client-side. Preserves exact decimal/rational strings, rounding, uncertainty, inclusive day counts, source cells,
 * and recursive nested proof expansion.
 */
import { ChevronDown, ChevronRight } from "lucide-react";
import * as React from "react";

import type {
    V2FactQuality,
    V2FactSourceKind,
    V2FormulaRounding,
    V2FormulaSourceCell,
    V2ProofStatus,
} from "@/lib/api/types";
import type { FactGapModel } from "@/lib/financials/fact-explanation";
import type { ExactScalar, ProofModel, ProofOperandModel } from "@/lib/financials/formula-terms";
import type { ValueRef } from "@/lib/financials/value-ref";

import { Badge } from "@/components/ui/badge";
import { exactScalarText } from "@/lib/financials/formula-terms";
import { formatDay } from "@/lib/format";

import { ExplainField, ExplainFields, FilingRef, Mono, ShowInFilingButton } from "./explain-parts";

export type VisibleQualityFlags = {
    calculated: boolean;
    estimated: boolean;
    unknown: boolean;
};

/** Human-readable quality label (`null` = "Unknown", never "Reported" or "Computed"). */
export function qualityLabel(quality: undefined | V2FactQuality): string {
    switch (quality) {
        case "calculated": return "Calculated";
        case "estimated": return "Estimated";
        case "reported": return "Reported";
        default: return "Unknown";
    }
}

/** Accessible screen-reader description for a non-reported cell quality. */
export function qualityDescription(quality: undefined | V2FactQuality): null | string {
    switch (quality) {
        case "calculated": return "Calculated";
        case "estimated": return "Estimated";
        case "reported": return null;
        default: return "Unknown quality";
    }
}

/** Human-readable label for evidenced `source_kind`. */
export function sourceKindLabel(sourceKind: undefined | V2FactSourceKind): string {
    switch (sourceKind) {
        case "calculation": return "Calculation";
        case "html": return "HTML filing";
        case "press_release": return "Press release (8-K / EX-99)";
        case "xbrl": return "XBRL filing";
        default: return "Unresolved source";
    }
}

/** Human-readable label for `proof_status`. */
export function proofStatusLabel(status: undefined | V2ProofStatus): string {
    switch (status) {
        case "complete": return "Complete proof";
        case "partial": return "Partial proof";
        default: return "Proof unavailable";
    }
}

const ROUNDING_MODE_LABELS: Record<V2FormulaRounding["mode"], string> = {
    ROUND_CEILING: "Round toward +∞ (ceiling)",
    ROUND_DOWN: "Round toward zero (down)",
    ROUND_FLOOR: "Round toward −∞ (floor)",
    ROUND_HALF_DOWN: "Round half down",
    ROUND_HALF_EVEN: "Round half to even (banker's)",
    ROUND_HALF_UP: "Round half up",
    ROUND_UP: "Round away from zero (up)",
};

/** Disclosed precision as XBRL decimals: 2 is 10^-2 (cents), -6 is 10^6 (millions). */
export function precisionPowerText(decimals: number): string {
    return decimals === 0 ? "10^0" : decimals > 0 ? `10^-${decimals}` : `10^${Math.abs(decimals)}`;
}

/** Human-readable rounding disclosure at the declared scale. */
export function roundingText(rounding: V2FormulaRounding): string {
    const mode = ROUNDING_MODE_LABELS[rounding.mode];

    const scaleText = rounding.scale === 0
        ? "whole units (scale 0)"
        : rounding.scale > 0
            ? `${rounding.scale} decimal ${rounding.scale === 1 ? "place" : "places"} (10^-${rounding.scale})`
            : `10^${Math.abs(rounding.scale)} (scale ${rounding.scale})`;

    return `${mode}, ${scaleText}`;
}

const METHOD_EXPLANATIONS: Partial<Record<string, { detail: string; title: string }>> = {
    additive_assembled: {
        detail: "Additive flow metrics sum across contiguous, non-overlapping subperiods to form the target period.",
        title: "Additive sum of subperiods",
    },
    additive_residual: {
        detail: "Additive flow metrics subtract known contiguous subperiods from the whole covering period.",
        title: "Additive residual (whole period minus subperiods)",
    },
    division: {
        detail: "Ratio computed as numerator divided by denominator on compatible period and unit scopes.",
        title: "Ratio division",
    },
    eps_basic: {
        detail: "Basic EPS divides income available to common shareholders by basic weighted-average shares for the same period.",
        title: "Basic earnings per share",
    },
    eps_diluted: {
        detail: "Diluted EPS divides diluted earnings numerator (including any dilutive adjustments) by diluted weighted-average shares. Any estimated input makes the resulting EPS estimated.",
        title: "Diluted earnings per share",
    },
    period_average_assembled: {
        detail: "Period averages are weighted by each subperiod's exact inclusive calendar day count (average × days = share-days), then divided by total target days — even when four quarters have equal day counts.",
        title: "Day-weighted period average (assembled)",
    },
    period_average_residual: {
        detail: "Period averages are weighted by exact inclusive calendar day counts (average × days = share-days): subtract the subperiod share-days from the covering period's share-days, then divide by the remaining target days — even when four quarters have equal lengths (e.g. 364 / 273 / 91 days simplifies to 4× and 3× only because each quarter is 91 days).",
        title: "Day-weighted period average (residual)",
    },
    residual_additive: {
        detail: "Additive flow metrics subtract known contiguous subperiods from the whole covering period.",
        title: "Additive residual (whole period minus subperiods)",
    },
    ttm_sum: {
        detail: "Trailing twelve months combines contiguous quarterly or cumulative flow observations covering the trailing period.",
        title: "Trailing twelve months (TTM)",
    },
};

function methodExplanation(method: string): { detail: string; title: string } {
    const known = METHOD_EXPLANATIONS[method];

    if (known) return known;

    const title = method.replaceAll("_", " ").replace(/^\w/u, ch => ch.toUpperCase());

    return { detail: `Computed using method "${method}" from verified period operands.`, title };
}

const REASON_CODE_TEXT: Record<string, string> = {
    alternative_source_refused: "An alternative source was refused because it did not satisfy entity, period, basis, or cutoff compatibility rules.",
    conflicting_evidence: "Conflicting source evidence was detected across eligible filings.",
    coverage_gap: "A calendar gap between subperiods prevented exact reconstruction.",
    coverage_overlap: "Overlapping subperiod dates prevented exact reconstruction.",
    estimated_denominator: "The denominator relies on an estimated share count rather than a directly filed figure.",
    estimated_diluted_shares: "Diluted weighted-average shares were estimated from available filing evidence.",
    estimated_residual_average_shares: "Residual period-average shares require day-weighted reconstruction from covering and subperiod filings; source rounding limits precision.",
    incomplete_lineage: "One or more upstream operands could not be fully expanded to a direct filing source.",
    incomplete_proof: "Evidence for one or more underlying inputs is incomplete; quality cannot be verified as reported or calculated.",
    inherited_estimate: "At least one used operand is estimated, so this downstream result is classified as estimated.",
    insufficient_evidence: "Insufficient verified filing evidence to classify or prove this value.",
    missing_operand: "A required operand was missing at the selected cutoff.",
    non_gaap_refused: "A non-GAAP or unverified release figure was refused in favor of GAAP/IFRS rules.",
    not_evaluated: "This value has no current evaluated quality proof yet.",
    preliminary_calculation_pending: "The filed 10-Q / 10-K states this value or it follows from it; the report's full calculation is still running and confirms it.",
    preliminary_superseded: "Preliminary release evidence was superseded or ineligible at this cutoff.",
    preliminary_unverified_release: "The value comes from the earnings release (8-K); the 10-Q / 10-K replaces it.",
    proof_truncated: "Nested proof expansion reached the depth or operand limit; proof is partial.",
    unverified_press_release: "An unverified press release figure was refused because independent verification failed.",
};

/** Human-readable explanation for a machine reason code, retaining the raw code for auditability. */
export function reasonCodeText(code: string): string {
    return REASON_CODE_TEXT[code] ?? code.replaceAll("_", " ");
}

/** Format a decimal string with grouping commas without altering its exact decimal digits. */
export function formatExactDecimal(raw: string): string {
    const trimmed = raw.trim();

    const match = /^([+-]?)(\d+)(?:\.(\d+))?$/u.exec(trimmed);

    if (!match) return trimmed;

    const [, sign, intPart, fracPart] = match;

    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/gu, ",");

    const prefix = sign === "-" ? "−" : "";

    return fracPart ? `${prefix}${grouped}.${fracPart}` : `${prefix}${grouped}`;
}

function formatExactScalarDisplay(scalar: ExactScalar | null): null | string {
    if (scalar === null) return null;

    if (typeof scalar === "string") return formatExactDecimal(scalar);

    return `${formatExactDecimal(scalar.numerator)} / ${formatExactDecimal(scalar.denominator)}`;
}

function isTrivialAdjustment(scalar: ExactScalar | null): boolean {
    if (scalar === null) return true;

    if (typeof scalar === "string") return /^[+]?1(?:\.0+)?$/u.test(scalar.trim());

    return scalar.numerator === scalar.denominator;
}

function formatPeriodWithDays(start: string, end: string, days: number): string {
    const startText = /^\d{4}-\d{2}-\d{2}/u.test(start) ? formatDay(start.slice(0, 10)) : start;

    const endText = /^\d{4}-\d{2}-\d{2}/u.test(end) ? formatDay(end.slice(0, 10)) : end;

    const range = startText === endText && days === 1 ? endText : `${startText} – ${endText}`;

    return `${range} (${days} ${days === 1 ? "day" : "days"})`;
}

/**
 * Upgraded non-color cell indicator replacing Task 4's single `◇` marker:
 * - `reported`: no marker
 * - `calculated`: `◇`
 * - `estimated`: `≈`
 * - `null` / `undefined`: `?` (Unknown quality — never reported or calculated)
 */
export function QualityCellMarker({ quality }: { quality: undefined | V2FactQuality }) {
    if (quality === "reported") return null;

    if (quality === "calculated") {
        return (
            <sup
                aria-hidden="true"
                className="text-muted-foreground ml-0.5 text-[10px] font-normal select-none"
                data-computed-marker=""
                data-quality-marker="calculated"
            >
                ◇
            </sup>
        );
    }

    if (quality === "estimated") {
        return (
            <sup
                aria-hidden="true"
                className="text-amber-700 dark:text-amber-400 ml-0.5 text-[11px] font-semibold select-none"
                data-quality-marker="estimated"
            >
                ≈
            </sup>
        );
    }

    return (
        <sup
            aria-hidden="true"
            className="text-muted-foreground ml-0.5 text-[10px] font-medium select-none"
            data-quality-marker="unknown"
        >
            ?
        </sup>
    );
}

/** Conditional toolbar legend showing only the non-reported quality markers present in currently visible cells. */
export function QualityLegend({ flags }: { flags: VisibleQualityFlags }) {
    if (!flags.calculated && !flags.estimated && !flags.unknown) return null;

    return (
        <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5" data-testid="quality-legend">
            {flags.calculated && (
                <span className="inline-flex items-center gap-1" data-testid="computed-legend">
                    <span aria-hidden="true">◇</span>
                    <span>Calculated</span>
                </span>
            )}
            {flags.estimated && (
                <span className="inline-flex items-center gap-1" data-testid="estimated-legend">
                    <span aria-hidden="true" className="text-amber-700 dark:text-amber-400 font-semibold">≈</span>
                    <span>Estimated</span>
                </span>
            )}
            {flags.unknown && (
                <span className="inline-flex items-center gap-1" data-testid="unknown-legend">
                    <span aria-hidden="true">?</span>
                    <span>Unknown quality</span>
                </span>
            )}
        </span>
    );
}

/** Quality badge for dialogs and operand rows (never color-only: symbol + text). */
export function QualityBadge({ quality }: { quality: undefined | V2FactQuality }) {
    if (quality === "reported") return <Badge variant="outline">Reported</Badge>;

    if (quality === "calculated") {
        return (
            <Badge variant="secondary">
                <span aria-hidden="true" className="mr-1">◇</span>
                Calculated
            </Badge>
        );
    }

    if (quality === "estimated") {
        return (
            <Badge className="border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200" variant="outline">
                <span aria-hidden="true" className="mr-1">≈</span>
                Estimated
            </Badge>
        );
    }

    return (
        <Badge variant="outline">
            <span aria-hidden="true" className="mr-1">?</span>
            Unknown
        </Badge>
    );
}

/** Permitted `source_cell` coordinates from an HTML/XBRL filing table. */
export function SourceCellDetails({ sourceCell }: { sourceCell: V2FormulaSourceCell }) {
    if (!sourceCell) return null;

    const parts = [
        sourceCell.table ? `Table: ${sourceCell.table}` : null,
        sourceCell.row ? `Row: ${sourceCell.row}` : null,
        sourceCell.column ? `Column: ${sourceCell.column}` : null,
        sourceCell.printed_text ? `Printed: "${sourceCell.printed_text}"` : null,
        sourceCell.scale != null ? `Table scale: 10^${sourceCell.scale}` : null,
        sourceCell.version_ref ? `Ref: ${sourceCell.version_ref}` : null,
    ].filter(Boolean);

    if (parts.length === 0) return null;

    return <div className="text-muted-foreground text-xs" data-testid="source-cell-details">{parts.join(" · ")}</div>;
}

/** Human-readable list of reason codes and any fact gaps (uncertainty, missing/conflicting evidence, source refusals). */
export function ReasonCodesNotice({ gaps = [], reasonCodes }: { gaps?: ReadonlyArray<FactGapModel>; reasonCodes: ReadonlyArray<string> }) {
    if (reasonCodes.length === 0 && gaps.length === 0) return null;

    return (
        <ul className="flex flex-col gap-1 text-xs" data-testid="reason-codes">
            {reasonCodes.map(code => (
                <li className="text-muted-foreground" key={code}>
                    <span className="text-foreground">{reasonCodeText(code)}</span>
                    {" "}
                    <Mono className="text-muted-foreground">
                        (
                        {code}
                        )
                    </Mono>
                </li>
            ))}
            {gaps.map((gap, index) => (
                <li className="text-muted-foreground" key={`${gap.code ?? "gap"}-${index}`}>
                    <span className="text-foreground">{gap.detail ?? (gap.code ? reasonCodeText(gap.code) : "Missing lineage evidence")}</span>
                    {gap.ref && (
                        <>
                            {" · "}
                            <Mono>{gap.ref}</Mono>
                        </>
                    )}
                    {gap.code && (
                        <>
                            {" "}
                            <Mono className="text-muted-foreground">
                                (
                                {gap.code}
                                )
                            </Mono>
                        </>
                    )}
                </li>
            ))}
        </ul>
    );
}

function unitSuffix(unit: null | string, currency: null | string): string {
    if (currency) return ` ${currency.toUpperCase()}`;

    if (unit) return ` ${unit}`;

    return "";
}

function renderNumericSubstitution(proof: ProofModel): string {
    const unit = unitSuffix(proof.unit, proof.currency);

    const parts = proof.terms.map((term) => {
        if (term.kind === "operator" || term.kind === "paren") return term.text;

        if (term.kind === "constant") {
            return term.unit ? `${formatExactDecimal(term.text)} ${term.unit}` : formatExactDecimal(term.text);
        }

        const operand = term.member !== null ? proof.operands[term.member] : undefined;

        if (!operand) return term.refId;

        const val = formatExactScalarDisplay(operand.normalizedValue) ?? formatExactDecimal(operand.rawValue);

        const opUnit = unitSuffix(operand.unit, operand.currency);

        return `${val}${opUnit}`;
    });

    return `${parts.join(" ")} = ${formatExactDecimal(proof.result)}${unit}`;
}

function renderSymbolicExpression(proof: ProofModel): string {
    const parts = proof.terms.map((term) => {
        if (term.kind === "operator" || term.kind === "paren") return term.text;

        if (term.kind === "constant") {
            return term.unit ? `${term.text} ${term.unit}` : term.text;
        }

        const operand = term.member !== null ? proof.operands[term.member] : undefined;

        return operand ? `${operand.ref} (${operand.days}d)` : term.refId;
    });

    return parts.join(" ");
}

function OperandCard({
    cik,
    depth,
    onOpenFiling,
    onOpenValue,
    operand,
}: {
    cik: null | string;
    depth: number;
    onOpenFiling?: (accession: string, sourceCell?: V2FormulaSourceCell) => void;
    onOpenValue?: (ref: ValueRef, title: string) => void;
    operand: ProofOperandModel;
}) {
    const [expanded, setExpanded] = React.useState(false);

    const hasNested = operand.nestedProof !== null;

    const unit = unitSuffix(operand.unit, operand.currency);

    const rawText = `${formatExactDecimal(operand.rawValue)}${unit}`;

    const normText = operand.normalizedValue !== null ? `${formatExactScalarDisplay(operand.normalizedValue)}${unit}` : null;

    const splitText = !isTrivialAdjustment(operand.splitAdjustment) ? exactScalarText(operand.splitAdjustment) : null;

    const signText = !isTrivialAdjustment(operand.signAdjustment) ? exactScalarText(operand.signAdjustment) : null;

    const coeffText = formatExactScalarDisplay(operand.coefficient);

    const contribText = operand.contribution !== null ? `${formatExactScalarDisplay(operand.contribution)}${unit}` : null;

    const hasHtmlExhibitCell = Boolean(operand.accession && operand.sourceCell && onOpenFiling);

    const isHtmlWithoutElement = operand.sourceKind === "html" && !operand.valueRef?.source?.elementId;

    const canOpenValue = Boolean(!isHtmlWithoutElement && operand.valueRef && operand.valueRef.source !== null && onOpenValue);

    const effectiveCik = cik ?? (operand.issuerCik || null);

    return (
        <li className="bg-background flex flex-col gap-2 rounded-md border p-3" data-testid={`operand-card-${operand.ref}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-medium">{operand.label}</span>
                        <Mono className="text-muted-foreground">{operand.ref}</Mono>
                        <QualityBadge quality={operand.quality} />
                    </div>
                    <span className="text-muted-foreground text-xs">
                        {formatPeriodWithDays(operand.periodStart, operand.periodEnd, operand.days)}
                        {operand.form ? ` · ${operand.form}` : ""}
                        {` · ${sourceKindLabel(operand.sourceKind)}`}
                    </span>
                </div>
                <div className="text-right tabular-nums">
                    <div className="text-sm font-semibold">{normText ?? rawText}</div>
                    {normText && normText !== rawText && (
                        <div className="text-muted-foreground text-xs">
                            As filed:
                            {rawText}
                        </div>
                    )}
                </div>
            </div>

            <ExplainFields>
                <ExplainField label="As filed">
                    <span className="tabular-nums">{rawText}</span>
                    {operand.scale != null && <span className="text-muted-foreground ml-1.5 text-xs">{`(scale 10^${operand.scale})`}</span>}
                    {operand.precision != null
                        ? <span className="text-muted-foreground ml-1.5 text-xs">{`(precision ${precisionPowerText(operand.precision)})`}</span>
                        : <span className="text-muted-foreground ml-1.5 text-xs">(precision not disclosed)</span>}
                </ExplainField>
                {(splitText || signText) && (
                    <ExplainField label="Adjustments">
                        <span className="tabular-nums">
                            {[splitText ? `Split × ${splitText}` : null, signText ? `Sign × ${signText}` : null].filter(Boolean).join(" · ")}
                        </span>
                    </ExplainField>
                )}
                {coeffText && (
                    <ExplainField label="Weight / coeff.">
                        <span className="tabular-nums">{coeffText}</span>
                    </ExplainField>
                )}
                {contribText && (
                    <ExplainField label="Contribution">
                        <span className="tabular-nums">{contribText}</span>
                    </ExplainField>
                )}
                {operand.accession && (
                    <ExplainField label="Source filing">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            {onOpenFiling
                                ? <FilingRef accession={operand.accession} cik={effectiveCik} onOpen={() => onOpenFiling(operand.accession!, operand.sourceCell)} />
                                : <Mono>{operand.accession}</Mono>}
                            {hasHtmlExhibitCell && (
                                <ShowInFilingButton
                                    elementId={null}
                                    label={operand.sourceCell?.version_ref ? "Open source exhibit" : "Open source filing"}
                                    onOpen={() => onOpenFiling!(operand.accession!, operand.sourceCell)}
                                />
                            )}
                            {canOpenValue && (
                                <ShowInFilingButton
                                    elementId={operand.valueRef?.source?.elementId ?? null}
                                    label="Open source value"
                                    onOpen={() => onOpenValue!(operand.valueRef!, [operand.label, operand.periodText].filter(Boolean).join(" · "))}
                                />
                            )}
                        </div>
                    </ExplainField>
                )}
                {!operand.accession && canOpenValue && (
                    <ExplainField label="Source">
                        <ShowInFilingButton
                            elementId={operand.valueRef?.source?.elementId ?? null}
                            label="Open source value"
                            onOpen={() => onOpenValue!(operand.valueRef!, [operand.label, operand.periodText].filter(Boolean).join(" · "))}
                        />
                    </ExplainField>
                )}
                {!operand.accession && !canOpenValue && (
                    <ExplainField label="Source">
                        <span className="text-muted-foreground">Filing source unavailable</span>
                    </ExplainField>
                )}
            </ExplainFields>

            {operand.sourceCell
                ? <SourceCellDetails sourceCell={operand.sourceCell} />
                : operand.sourceKind === "html"
                    ? <div className="text-muted-foreground text-xs" data-testid="missing-source-cell-note">Exact HTML cell coordinates unavailable; no cell anchor fabricated.</div>
                    : null}

            {hasNested && (
                <div className="border-t pt-2">
                    <button
                        aria-expanded={expanded}
                        className="text-primary hover:bg-primary/5 focus-visible:outline-ring inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2"
                        onClick={() => setExpanded(prev => !prev)}
                        type="button"
                    >
                        {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                        {expanded ? `Hide nested proof for ${operand.label}` : `Expand nested proof for ${operand.label}`}
                    </button>
                    {expanded && operand.nestedProof && (
                        <div className="border-primary/30 mt-2 border-l-2 pl-3" data-testid={`nested-proof-${operand.ref}`}>
                            <FormulaBreakdown
                                cik={effectiveCik}
                                depth={depth + 1}
                                onOpenFiling={onOpenFiling}
                                onOpenValue={onOpenValue}
                                proof={operand.nestedProof}
                            />
                        </div>
                    )}
                </div>
            )}
        </li>
    );
}

/**
 * Shared accessible formula breakdown for both As-Reported and Standardized explanations.
 * Renders method definition & rationale, target period & inclusive day count, symbolic formula,
 * exact numeric substitution with units, declared rounding & uncertainty, reason codes,
 * responsive operand cards, and expandable nested proofs.
 */
export function FormulaBreakdown({
    cik = null,
    depth = 0,
    displayedText,
    gaps = [],
    onOpenFiling,
    onOpenValue,
    proof,
}: {
    cik?: null | string;
    depth?: number;
    displayedText?: null | string;
    gaps?: ReadonlyArray<FactGapModel>;
    onOpenFiling?: (accession: string, sourceCell?: V2FormulaSourceCell) => void;
    onOpenValue?: (ref: ValueRef, title: string) => void;
    proof: ProofModel;
}) {
    const method = methodExplanation(proof.method);

    const unit = unitSuffix(proof.unit, proof.currency);

    const hasUncertainty = proof.uncertainty.disclosed_precision !== null
        || proof.uncertainty.half_ulp_bound !== null
        || proof.uncertainty.method !== null;

    const estimatedOperandCount = proof.operands.filter(op => op.quality === "estimated").length;

    return (
        <div className="flex min-w-0 flex-col gap-3" data-depth={depth} data-testid={depth === 0 ? "formula-breakdown" : `formula-breakdown-depth-${depth}`}>
            <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{method.title}</span>
                    <QualityBadge quality={proof.quality} />
                    {proof.proofStatus !== "complete" && (
                        <Badge variant="outline">{proofStatusLabel(proof.proofStatus)}</Badge>
                    )}
                </div>
                <p className="text-muted-foreground text-xs leading-relaxed">{method.detail}</p>
            </div>

            <ExplainFields>
                <ExplainField label="Target period">
                    <span className="tabular-nums">{formatPeriodWithDays(proof.target.start_date, proof.target.end_date, proof.target.days)}</span>
                </ExplainField>
                <ExplainField label="Exact result">
                    <span className="font-semibold tabular-nums">{`${formatExactDecimal(proof.result)}${unit}`}</span>
                    {displayedText && displayedText !== formatExactDecimal(proof.result) && (
                        <span className="text-muted-foreground ml-1.5 text-xs">{`(table displays ${displayedText})`}</span>
                    )}
                </ExplainField>
                <ExplainField label="Rounding">
                    <span>{roundingText(proof.rounding)}</span>
                </ExplainField>
                {hasUncertainty && (
                    <ExplainField label="Uncertainty">
                        <span className="tabular-nums">
                            {[
                                proof.uncertainty.half_ulp_bound !== null ? `±${formatExactDecimal(proof.uncertainty.half_ulp_bound)}${unit} half-ULP bound` : null,
                                proof.uncertainty.disclosed_precision !== null ? `source precision ${precisionPowerText(proof.uncertainty.disclosed_precision)}` : null,
                                proof.uncertainty.method ? `method: ${proof.uncertainty.method}` : null,
                            ].filter(Boolean).join(" · ")}
                        </span>
                    </ExplainField>
                )}
            </ExplainFields>

            {estimatedOperandCount > 0 && (
                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-950 dark:text-amber-200" data-testid="estimated-operand-notice">
                    {`${estimatedOperandCount === 1 ? "One operand is" : `${estimatedOperandCount} operands are`} estimated (≈), so this result carries estimation uncertainty.`}
                </p>
            )}

            {proof.expressionValid && proof.terms.length > 0
                ? (
                        <div className="bg-muted/30 flex flex-col gap-2 rounded-md border p-3" data-testid="formula-expression">
                            <div className="flex flex-col gap-0.5">
                                <span className="text-muted-foreground text-[11px] font-medium">Symbolic formula</span>
                                <Mono className="text-xs leading-relaxed">{renderSymbolicExpression(proof)}</Mono>
                            </div>
                            <div className="flex flex-col gap-0.5 border-t pt-2" data-testid="formula-substitution">
                                <span className="text-muted-foreground text-[11px] font-medium">Numeric substitution</span>
                                <Mono className="text-xs font-medium leading-relaxed tabular-nums">
                                    {renderNumericSubstitution(proof)}
                                </Mono>
                            </div>
                        </div>
                    )
                : (
                        <p className="text-muted-foreground text-xs" data-testid="formula-expression-unavailable">
                            {proof.truncated
                                ? "Formula expression was truncated at the proof depth/operand limit; inspect the available operands below."
                                : "Exact expression could not be validated from the served proof."}
                        </p>
                    )}

            <ReasonCodesNotice gaps={gaps} reasonCodes={proof.reasonCodes} />

            {proof.operands.length > 0 && (
                <div className="flex flex-col gap-2">
                    <span className="text-muted-foreground text-xs font-medium">
                        {`Operands (${proof.operands.length})`}
                    </span>
                    <ul className="flex flex-col gap-2">
                        {proof.operands.map(operand => (
                            <OperandCard
                                cik={cik}
                                depth={depth}
                                key={operand.ref}
                                onOpenFiling={onOpenFiling}
                                onOpenValue={onOpenValue}
                                operand={operand}
                            />
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
