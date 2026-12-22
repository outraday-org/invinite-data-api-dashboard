/**
 * "Explain this number" for an as-reported value on the canonical `20.0.0` proof contract.
 *
 * Reads `quality`, `source_kind`, `proof_status`, `reason_codes`, `source_cell`, and `formula` (`FormulaProof`) directly
 * without legacy `derived` booleans or string formula parsing, sharing `ProofModel` / `ProofOperandModel` with
 * Standardized fact explanations.
 */
import type {
    V2AsReportedDetailedFact,
    V2AsReportedDetailedMemberFact,
    V2AsReportedPresentationNode,
    V2FactQuality,
    V2FactSourceKind,
    V2FormulaSourceCell,
    V2ProofStatus,
    V2UnitKind,
} from "@/lib/api/types";

import { formatDay } from "@/lib/format";

import type { FormulaTerm, ProofModel, ProofOperandModel } from "./formula-terms";
import type { ValueRef } from "./value-ref";

import { buildProofModel } from "./formula-terms";
import { localConcept } from "./value-ref";

export type AsReportedExplanationFact = (V2AsReportedDetailedFact | V2AsReportedDetailedMemberFact | V2AsReportedPresentationNode) & { value: number };

export type AsReportedExplanationModel = {
    /** The filing the value comes from (for a calculated/estimated value: the filing of the period it completes). */
    accession: null | string;
    /** The company's caption ("Total net sales"). */
    caption: string;
    /** The XBRL concept (the line's id). */
    concept: string;
    currency: null | string;
    dimensions: ValueRef["dimensions"];
    /** Validated AST terms over `operands` (empty when direct or unavailable). */
    formulaTerms: Array<FormulaTerm>;
    /** The inline-XBRL element id of the value in the filed HTML; null = none stated. */
    htmlTagId: null | string;
    /** The taxonomy's standard label, when it differs from the caption. */
    label: null | string;
    /** The operands name more than one concept: each chip names its own. */
    mixedConcepts: boolean;
    operands: Array<ProofOperandModel>;
    /** A restated value: the figure / caption / filing that first reported it. */
    original: null | { accession: null | string; filedOn: null | string; label: null | string; value: null | number };
    /** Canonical v1 proof model; null for direct observations or unavailable proof. */
    proof: null | ProofModel;
    proofStatus: V2ProofStatus;
    quality: V2FactQuality;
    reasonCodes: Array<string>;
    scale: null | number;
    sourceCell: V2FormulaSourceCell;
    sourceKind: V2FactSourceKind;
    /** A per-share or share-count value on today's split basis: the filed figure and the factor applied. */
    split: null | { factor: number; filed: null | number };
    unit: null | string;
    unitKind: V2UnitKind;
    value: number;
};

const day = (value: null | string | undefined) => (value && /^\d{4}-\d{2}-\d{2}/u.test(value) ? formatDay(value.slice(0, 10)) : null);

export function asReportedExplanation(concept: string, fact: AsReportedExplanationFact): AsReportedExplanationModel {
    const caption = fact.company_label ?? fact.label ?? concept;

    const restated = "original_value" in fact && (fact.original_value !== null || fact.original_label !== null || fact.original_accession !== null);

    const formula = "formula" in fact ? fact.formula ?? null : null;

    const isMember = "dimensions" in fact && Boolean(fact.dimensions?.length);

    const proof = buildProofModel(formula, { requireProof: isMember });

    const operands = proof?.operands ?? [];

    const quality: V2FactQuality = fact.quality ?? null;

    const sourceKind: V2FactSourceKind = fact.source_kind ?? null;

    const proofStatus: V2ProofStatus = fact.proof_status ?? "unavailable";

    const reasonCodes = fact.reason_codes ? [...fact.reason_codes] : [];

    const unitKind: V2UnitKind = fact.unit_kind ?? "unknown";

    const sourceCell: V2FormulaSourceCell = "source_cell" in fact ? fact.source_cell ?? null : null;

    return {
        accession: fact.accession ?? null,
        caption,
        concept,
        currency: fact.currency ?? null,
        dimensions: "dimensions" in fact ? fact.dimensions ?? null : null,
        formulaTerms: proof?.terms ?? [],
        htmlTagId: fact.html_tag_id ?? null,
        label: fact.label && fact.label !== caption ? fact.label : null,
        mixedConcepts: new Set(operands.map(operand => (operand.valueRef ? localConcept(operand.valueRef.concept) : operand.label))).size > 1,
        operands,
        original: restated
            ? { accession: fact.original_accession, filedOn: day(fact.original_filing_date), label: fact.original_label, value: fact.original_value }
            : null,
        proof,
        proofStatus,
        quality,
        reasonCodes,
        scale: fact.scale ?? null,
        sourceCell,
        sourceKind,
        split: "split_factor" in fact && fact.split_factor != null ? { factor: fact.split_factor, filed: fact.value_as_reported ?? null } : null,
        unit: fact.unit ?? null,
        unitKind,
        value: fact.value,
    };
}
