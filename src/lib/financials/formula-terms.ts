/**
 * Shared canonical v1 proof model for both As-Reported and Standardized breakdowns.
 *
 * Consumes validated `FormulaProof` ASTs (`{ref}`, `{constant, unit}`, `{op, args: [left, right]}`) and verified
 * `FormulaOperand`s without string-parsing formulas or inferring arithmetic from UI labels. Preserves exact decimal
 * strings, `{numerator, denominator}` rationals, rounding, uncertainty, source cells, and nested proofs down to
 * filing inputs within the contract's depth and size bounds.
 */
import type {
    V2FactSourceKind,
    V2FormulaExpressionNode,
    V2FormulaOperand,
    V2FormulaPeriod,
    V2FormulaProof,
    V2FormulaRounding,
    V2FormulaSourceCell,
    V2FormulaUncertainty,
    V2ProofStatus,
    V2UnitKind,
} from "@/lib/api/types";

import { financialMetricLabel } from "@/lib/financials/metric-labels";
import { formatDay } from "@/lib/format";

import type { ValueRef } from "./value-ref";

import { dayOf, localConcept, refOfOperand, sameDimensions } from "./value-ref";

export const MAX_EXPRESSION_DEPTH = 32;
export const MAX_EXPRESSION_NODES = 1024;
export const MAX_NESTED_PROOF_DEPTH = 6;
export const MAX_NESTED_OPERANDS = 200;

export type ExactRational = { denominator: string; numerator: string };
export type ExactScalar = ExactRational | string;

export type FormulaTerm
    = | { kind: "constant"; text: string; unit: null | string }
        | { kind: "operand"; member: null | number; ref: null | ValueRef; refId: string; text: string }
        | { kind: "operator"; text: string }
        | { kind: "paren"; text: string };

export type ProofOperandModel = {
    accession: null | string;
    coefficient: ExactScalar | null;
    contribution: ExactScalar | null;
    currency: null | string;
    days: number;
    effectiveDate: null | string;
    form: null | string;
    issuerCik: string;
    label: string;
    nestedProof: null | ProofModel;
    normalizedValue: ExactScalar | null;
    periodEnd: string;
    periodStart: string;
    periodText: null | string;
    precision: null | number;
    quality: "calculated" | "estimated" | "reported";
    rawValue: string;
    ref: string;
    scale: null | number;
    signAdjustment: ExactScalar | null;
    sourceCell: V2FormulaSourceCell;
    sourceId: string;
    sourceKind: V2FactSourceKind;
    splitAdjustment: ExactScalar | null;
    unit: null | string;
    unitKind: V2UnitKind;
    valueRef: null | ValueRef;
};

export type ProofModel = {
    currency: null | string;
    expression: V2FormulaExpressionNode;
    expressionValid: boolean;
    method: string;
    operands: Array<ProofOperandModel>;
    proofStatus: V2ProofStatus;
    quality: "calculated" | "estimated" | "reported";
    reasonCodes: Array<string>;
    result: string;
    rounding: V2FormulaRounding;
    scale: null | number;
    sourceKind: V2FactSourceKind;
    target: V2FormulaPeriod;
    terms: Array<FormulaTerm>;
    truncated: boolean;
    uncertainty: V2FormulaUncertainty;
    unit: null | string;
    unitKind: V2UnitKind;
    version: 1;
};

const FINITE_DECIMAL = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/u;

const RATIONAL_STRING = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*\/\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))$/u;

const ZERO_DECIMAL = /^[+-]?0+(?:\.0+)?$/u;

export const isFiniteDecimalString = (value: unknown): value is string =>
    typeof value === "string" && FINITE_DECIMAL.test(value.trim());

/** Validate an exact decimal string, `"numerator/denominator"` string, or `{numerator, denominator}` rational (nonzero denominator). */
export function parseExactScalar(value: unknown): ExactScalar | null {
    if (isFiniteDecimalString(value)) return value.trim();

    if (typeof value === "string") {
        const match = RATIONAL_STRING.exec(value.trim());

        if (match) {
            const [, numerator, denominator] = match;

            if (!ZERO_DECIMAL.test(denominator)) {
                return { denominator, numerator };
            }
        }
    }

    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
        const record = value as Record<string, unknown>;

        if (isFiniteDecimalString(record.numerator) && isFiniteDecimalString(record.denominator)) {
            const denominator = record.denominator.trim();

            if (!ZERO_DECIMAL.test(denominator)) {
                return { denominator, numerator: record.numerator.trim() };
            }
        }
    }

    return null;
}

/** Exact textual representation without floating-point rounding. */
export function exactScalarText(value: ExactScalar | null): null | string {
    if (value === null) return null;

    return typeof value === "string" ? value : `${value.numerator} / ${value.denominator}`;
}

/** Finite numeric value for display formatting; never replaces the exact string representation. */
export function exactScalarNumber(value: ExactScalar | null): null | number {
    if (value === null) return null;

    if (typeof value === "string") {
        const parsed = Number(value);

        return Number.isFinite(parsed) ? parsed : null;
    }

    const num = Number(value.numerator);

    const den = Number(value.denominator);

    if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;

    const ratio = num / den;

    return Number.isFinite(ratio) ? ratio : null;
}

export const sameRef = (a: ValueRef, b: ValueRef) =>
    (a.dimensions || b.dimensions ? a.concept === b.concept : localConcept(a.concept) === localConcept(b.concept))
    && a.start === b.start && a.end === b.end && a.instant === b.instant && sameDimensions(a.dimensions, b.dimensions);

type BinaryOp = NonNullable<V2FormulaExpressionNode["op"]>;

const OP_SYMBOL: Record<BinaryOp, string> = {
    add: "+",
    divide: "÷",
    multiply: "×",
    subtract: "−",
};

const OP_PRECEDENCE: Record<BinaryOp, number> = {
    add: 1,
    divide: 2,
    multiply: 2,
    subtract: 1,
};

function isBinaryOp(value: unknown): value is BinaryOp {
    return value === "add" || value === "subtract" || value === "multiply" || value === "divide";
}

function periodRangeText(period: V2FormulaPeriod): null | string {
    const start = dayOf(period.start_date);

    const end = dayOf(period.end_date);

    if (start && end) return start === end && period.days === 1 ? formatDay(end) : `${formatDay(start)} – ${formatDay(end)}`;

    return end ? formatDay(end) : null;
}

function operandLabel(operand: V2FormulaOperand, valueRef: null | ValueRef): string {
    if (valueRef) return valueRef.concept;

    const parts = operand.source_id.split("|");

    if (parts.length >= 2 && parts[1]) {
        return financialMetricLabel(parts[1]) || parts[1];
    }

    return operand.ref;
}

type ValidationBudget = { nodes: number; seen: Set<V2FormulaExpressionNode> };

function validateAndEmitExpression(
    node: V2FormulaExpressionNode,
    operandIndexByRef: ReadonlyMap<string, { index: number; label: string; valueRef: null | ValueRef }>,
    depth: number,
    budget: ValidationBudget,
    terms: Array<FormulaTerm>,
): boolean {
    if (typeof node !== "object" || Array.isArray(node)) return false;

    if (depth > MAX_EXPRESSION_DEPTH) return false;

    if (budget.seen.has(node)) return false;

    budget.nodes += 1;

    if (budget.nodes > MAX_EXPRESSION_NODES) return false;

    budget.seen.add(node);

    const keys = Object.keys(node).filter(key => node[key as keyof V2FormulaExpressionNode] !== undefined);

    const hasRef = typeof node.ref === "string";

    const hasConstant = typeof node.constant === "string";

    const hasOp = node.op !== undefined;

    if (Number(hasRef) + Number(hasConstant) + Number(hasOp) !== 1) {
        budget.seen.delete(node);

        return false;
    }

    if (hasRef) {
        if (keys.some(key => key !== "ref")) {
            budget.seen.delete(node);

            return false;
        }

        const bound = operandIndexByRef.get(node.ref!);

        if (!bound) {
            budget.seen.delete(node);

            return false;
        }

        terms.push({
            kind: "operand",
            member: bound.index,
            ref: bound.valueRef,
            refId: node.ref!,
            text: bound.label,
        });

        budget.seen.delete(node);

        return true;
    }

    if (hasConstant) {
        if (keys.some(key => key !== "constant" && key !== "unit") || !isFiniteDecimalString(node.constant)) {
            budget.seen.delete(node);

            return false;
        }

        terms.push({
            kind: "constant",
            text: node.constant.trim(),
            unit: typeof node.unit === "string" && node.unit.trim() ? node.unit : null,
        });

        budget.seen.delete(node);

        return true;
    }

    if (!isBinaryOp(node.op) || !Array.isArray(node.args) || node.args.length !== 2 || keys.some(key => key !== "op" && key !== "args")) {
        budget.seen.delete(node);

        return false;
    }

    const [left, right] = node.args;

    const parentPrec = OP_PRECEDENCE[node.op];

    const wrapLeft = left.op !== undefined && isBinaryOp(left.op) && OP_PRECEDENCE[left.op] < parentPrec;

    const wrapRight = right.op !== undefined && isBinaryOp(right.op)
        && (OP_PRECEDENCE[right.op] < parentPrec || (OP_PRECEDENCE[right.op] === parentPrec && (node.op === "subtract" || node.op === "divide")));

    if (wrapLeft) terms.push({ kind: "paren", text: "(" });

    if (!validateAndEmitExpression(left, operandIndexByRef, depth + 1, budget, terms)) {
        budget.seen.delete(node);

        return false;
    }

    if (wrapLeft) terms.push({ kind: "paren", text: ")" });

    terms.push({ kind: "operator", text: OP_SYMBOL[node.op] });

    if (wrapRight) terms.push({ kind: "paren", text: "(" });

    if (!validateAndEmitExpression(right, operandIndexByRef, depth + 1, budget, terms)) {
        budget.seen.delete(node);

        return false;
    }

    if (wrapRight) terms.push({ kind: "paren", text: ")" });

    budget.seen.delete(node);

    return true;
}

type BuildOptions = { requireProof?: boolean };

function buildProofInternal(
    proof: NonNullable<V2FormulaProof>,
    options: BuildOptions,
    depth: number,
    operandBudget: { count: number },
): null | ProofModel {
    if ((proof.version as number) !== 1 || !isFiniteDecimalString(proof.result)) return null;

    let truncated = false;

    const operandIndexByRef = new Map<string, { index: number; label: string; valueRef: null | ValueRef }>();

    const operands: Array<ProofOperandModel> = [];

    let duplicateRefs = false;

    for (const operand of proof.operands) {
        if (operandIndexByRef.has(operand.ref)) {
            duplicateRefs = true;

            continue;
        }

        if (operandBudget.count >= MAX_NESTED_OPERANDS) {
            truncated = true;

            break;
        }

        operandBudget.count += 1;

        const valueRef = refOfOperand(operand, options.requireProof);

        const label = operandLabel(operand, valueRef);

        const index = operands.length;

        operandIndexByRef.set(operand.ref, { index, label, valueRef });

        let nestedProof: null | ProofModel = null;

        if (operand.nested_proof) {
            if (depth >= MAX_NESTED_PROOF_DEPTH || operandBudget.count >= MAX_NESTED_OPERANDS) {
                truncated = true;
            }
            else {
                nestedProof = buildProofInternal(operand.nested_proof, options, depth + 1, operandBudget);

                if (nestedProof?.truncated) truncated = true;
            }
        }

        operands.push({
            accession: operand.accession,
            coefficient: parseExactScalar(operand.coefficient),
            contribution: parseExactScalar(operand.contribution),
            currency: operand.currency,
            days: operand.period.days,
            effectiveDate: operand.effective_date,
            form: operand.form,
            issuerCik: operand.issuer_cik,
            label,
            nestedProof,
            normalizedValue: parseExactScalar(operand.normalized_value),
            periodEnd: operand.period.end_date,
            periodStart: operand.period.start_date,
            periodText: periodRangeText(operand.period),
            precision: operand.precision,
            quality: operand.quality,
            rawValue: operand.raw_value,
            ref: operand.ref,
            scale: operand.scale,
            signAdjustment: parseExactScalar(operand.sign_adjustment),
            sourceCell: operand.source_cell,
            sourceId: operand.source_id,
            sourceKind: operand.source_kind,
            splitAdjustment: parseExactScalar(operand.split_adjustment),
            unit: operand.unit,
            unitKind: operand.unit_kind,
            valueRef,
        });
    }

    const terms: Array<FormulaTerm> = [];

    const expressionValid = !duplicateRefs && !truncated
        && validateAndEmitExpression(proof.expression, operandIndexByRef, 1, { nodes: 0, seen: new Set() }, terms);

    const reasonCodes = [...proof.reason_codes];

    if (truncated && !reasonCodes.includes("proof_truncated")) reasonCodes.push("proof_truncated");

    const proofStatus: V2ProofStatus = truncated && proof.proof_status === "complete" ? "partial" : proof.proof_status;

    return {
        currency: proof.currency,
        expression: proof.expression,
        expressionValid,
        method: proof.method,
        operands,
        proofStatus,
        quality: proof.quality,
        reasonCodes,
        result: proof.result.trim(),
        rounding: proof.rounding,
        scale: proof.scale,
        sourceKind: proof.source_kind,
        target: proof.target,
        terms: expressionValid ? terms : [],
        truncated,
        uncertainty: proof.uncertainty,
        unit: proof.unit,
        unitKind: proof.unit_kind,
        version: 1,
    };
}

/** Build the canonical validated proof model from a `FormulaProof` (null when absent or invalid version/result). */
export function buildProofModel(proof: null | undefined | V2FormulaProof, options: BuildOptions = {}): null | ProofModel {
    if (!proof) return null;

    return buildProofInternal(proof, options, 0, { count: 0 });
}

/** Render validated expression terms directly from a canonical `FormulaProof` (no string parsing). */
export function formulaTerms(proof: null | undefined | V2FormulaProof, options: BuildOptions = {}): Array<FormulaTerm> {
    return buildProofModel(proof, options)?.terms ?? [];
}
