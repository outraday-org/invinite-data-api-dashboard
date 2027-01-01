/**
 * "Explain this number" for a standardized fact (`GET /v1/facts/{fact_id}`) on the canonical `20.0.0` proof contract.
 *
 * Uses the same validated `ProofModel` / `ProofOperandModel` as As-Reported explanations so Standardized EPS and other
 * nested metrics expand through numerator adjustments, denominators, and nested calculations down to filing inputs.
 */
import type {
    JsonValue,
    V2FactPlace,
    V2FactQuality,
    V2FactResponse,
    V2FactSelector,
    V2FactSourceKind,
    V2ProofStatus,
} from "@/lib/api/types";

import { financialMetricLabel } from "@/lib/financials/metric-labels";
import { formatDay } from "@/lib/format";

import type { FormulaTerm, ProofModel, ProofOperandModel } from "./formula-terms";

import { buildProofModel } from "./formula-terms";

type JsonObject = { [key: string]: JsonValue };

const isObject = (value: JsonValue | undefined): value is JsonObject => typeof value === "object" && value !== null && !Array.isArray(value);

const isAbsent = (value: JsonValue | undefined): value is null | undefined => value === undefined || value === null;

const text = (value: JsonValue | undefined): null | string => (typeof value === "string" && value.trim() ? value : null);

/** A number, or a numeric string (the raw XBRL value is a string: "478834000000"). */
const numeric = (value: JsonValue | undefined): null | number => {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;

    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);

    return null;
};

const DAY = /^\d{4}-\d{2}-\d{2}/u;

/** A stated day ("2026-09-26T00:00:00" → "Sep 26, 2026"); anything else (`-`, absent) = null. */
const day = (value: JsonValue | undefined) => {
    const stated = text(value)?.slice(0, 10) ?? null;

    return stated && DAY.test(stated) ? formatDay(stated) : null;
};

/** A fact's period in words: "Sep 28, 2025 – Sep 26, 2026" (duration) or "Sep 26, 2026" (instant). */
function periodText(fact: JsonObject): null | string {
    const start = day(fact.start_date);

    const end = day(fact.end_date);

    if (start && end) return `${start} – ${end}`;

    return day(fact.instant_date) ?? end;
}

/**
 * A raw fact id in words: `320193|RevenueFromContractWithCustomerExcludingAssessedTax|2025-09-28T00:00:00|2026-09-26T00:00:00|-|-`
 * → "RevenueFromContractWithCustomerExcludingAssessedTax · Sep 28, 2025 – Sep 26, 2026"; null for another shape.
 */
export function factIdText(id: string): null | string {
    const parts = id.split("|");

    if (parts.length < 4) return null;

    const [cik, concept, start, end] = parts;

    if (!/^\d+$/u.test(cik) || !concept) return null;

    const period = periodText({ end_date: end, start_date: start });

    return period ? `${concept} · ${period}` : concept;
}

/** A segment / dimension object in words ("srt:ProductOrServiceAxis = aapl:IPhoneMember"); none = null. */
function segmentText(value: JsonValue | undefined): null | string {
    if (!isObject(value)) return null;

    const parts = Object.entries(value).map(([axis, member]) => `${axis} = ${typeof member === "string" ? member : JSON.stringify(member)}`);

    return parts.length > 0 ? parts.join(" · ") : null;
}

export type FactRuleModel = {
    alias: null | string;
    formula: null | string;
    kind: null | string;
    notes: null | string;
    ruleId: null | string;
    statement: null | string;
};

export type FactSourceModel = {
    accession: null | string;
    anchor: null | string;
    basis: null | string;
    concept: string;
    period: null | string;
    segment: null | string;
    value: null | number;
};

export type FactGapModel = {
    code: null | string;
    detail: null | string;
    ref: null | string;
};

export type FactExplanationModel = {
    currency: null | string;
    factId: string;
    formulaTerms: Array<FormulaTerm>;
    gaps: Array<FactGapModel>;
    metricId: string;
    metricName: string;
    operands: Array<ProofOperandModel>;
    proof: null | ProofModel;
    proofStatus: V2ProofStatus;
    quality: V2FactQuality;
    reasonCodes: Array<string>;
    rule: FactRuleModel;
    selector: V2FactSelector;
    sourceKind: V2FactSourceKind;
    sources: Array<FactSourceModel>;
    unit: null | string;
    value: number;
};

function ruleModel(rule: JsonValue | undefined): FactRuleModel {
    const object = isObject(rule) ? rule : {};

    const taxonomy = text(object.declared_taxonomy);

    const alias = text(object.declared_alias);

    const definition = object.formula_definition;

    return {
        alias: alias ? (taxonomy ? `${taxonomy}:${alias}` : alias) : null,
        formula: text(definition) ?? (isAbsent(definition) ? null : JSON.stringify(definition)),
        kind: text(object.kind),
        notes: text(object.notes),
        ruleId: text(object.rule_id),
        statement: text(object.statement),
    };
}

function sourceModel(source: JsonValue): FactSourceModel {
    const object = isObject(source) ? source : {};

    const raw = isObject(object.raw) ? object.raw : {};

    return {
        accession: text(object.accession) ?? text(raw.accession),
        anchor: text(object.annotated_anchor) ?? text(raw.annotated_anchor),
        basis: text(object.basis),
        concept: text(object.concept) ?? text(raw.concept) ?? "—",
        period: periodText(raw),
        segment: segmentText(object.segment),
        value: numeric(raw.value) ?? numeric(object.value),
    };
}

function gapModel(gap: JsonValue): FactGapModel {
    const object = isObject(gap) ? gap : {};

    return {
        code: text(object.code) ?? text(object.reason),
        detail: text(object.detail) ?? text(object.message),
        ref: text(object.ref) ?? text(object.source_id),
    };
}

/** The canonical explanation of one standardized fact, ready to render. */
export function factExplanationModel(data: V2FactResponse): FactExplanationModel {
    const rule = ruleModel(data.rule);

    const ruleName = isObject(data.rule) ? text(data.rule.metric_name) : null;

    const proof = buildProofModel(data.formula);

    return {
        currency: data.currency ?? proof?.currency ?? null,
        factId: data.fact_id,
        formulaTerms: proof?.terms ?? [],
        gaps: data.gaps.map(gapModel),
        metricId: data.metric_id,
        metricName: ruleName ?? (financialMetricLabel(data.metric_id) || data.metric_id),
        operands: proof?.operands ?? [],
        proof,
        proofStatus: proof?.truncated && data.proof_status === "complete" ? "partial" : data.proof_status,
        quality: data.quality,
        reasonCodes: [...new Set([...(proof?.reasonCodes ?? []), ...data.reason_codes])],
        rule,
        selector: data.selector,
        sourceKind: data.source_kind,
        sources: data.source_facts.map(sourceModel),
        unit: data.unit,
        value: data.value,
    };
}

/** One "Show in filing" target: a filed document and the block holding the value. */
export type FactPlaceTarget = { accession: string; blockId: string; filename: string; label: string };

/**
 * The places a reader can open: `placed` rows with a block, one per document × block, in the API's order
 * ("Table row 7, column 4" when the cell is known).
 */
export function factPlaceTargets(places: ReadonlyArray<V2FactPlace>): Array<FactPlaceTarget> {
    const seen = new Set<string>();

    const targets: Array<FactPlaceTarget> = [];

    for (const place of places) {
        if (place.status !== "placed" || !place.block_id) continue;

        const key = `${place.accession}:${place.filename}:${place.block_id}`;

        if (seen.has(key)) continue;

        seen.add(key);

        const cell = place.table_row !== null && place.table_col !== null ? `Table row ${place.table_row + 1}, column ${place.table_col + 1}` : null;

        targets.push({ accession: place.accession, blockId: place.block_id, filename: place.filename, label: cell ?? (place.page !== null ? `Page ${place.page}` : `Block ${place.block_id}`) });
    }

    return targets;
}
