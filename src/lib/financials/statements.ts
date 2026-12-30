/**
 * Pure view models of the v2 Financials + Metrics groups (backend tasks/data-api-v2 task 5): one API row per fiscal
 * period (segments: per fact) → table columns (periods, newest first) × rows (metrics / concepts / segments).
 */
import type {
    DerivedFilingSource,
    StatementType,
    V2AsReportedDetailedFact,
    V2AsReportedDetailedMemberFact,
    V2AsReportedFacts,
    V2AsReportedMemberFact,
    V2FactQuality,
    V2FactSourceKind,
    V2FilingSource,
    V2FormulaProof,
    V2FormulaSourceCell,
    V2ProofStatus,
    V2Segment,
    V2StandardizedDetailedFact,
    V2StandardizedPresentationNode,
    V2StandardizedSummaryFact,
    V2StatementPeriod,
    V2UnitKind,
} from "@/lib/api/types";

import { V2_STATEMENT_KEYS } from "@/lib/api/v2";
import { financialMetricLabel } from "@/lib/financials/metric-labels";
import { dayOf } from "@/lib/financials/value-ref";
import { formatDay } from "@/lib/format";

/** The fiscal coordinates every v2 period row carries (plus optional exact interval dates). */
export type PeriodCoordinates = {
    fiscal_quarter: number;
    fiscal_year: number;
    period: string;
    period_end?: null | string;
    period_start?: null | string;
};

const DAY_MS = 86_400_000;

/** Inclusive calendar days between two `YYYY-MM-DD` dates (`null` when absent or invalid). */
export function periodIntervalDays(start?: null | string, end?: null | string): null | number {
    const startDay = dayOf(start);

    const endDay = dayOf(end);

    if (!startDay || !endDay) return null;

    const diffMs = Date.parse(`${endDay}T00:00:00Z`) - Date.parse(`${startDay}T00:00:00Z`);

    if (!Number.isFinite(diffMs) || diffMs < 0) return null;

    return Math.round(diffMs / DAY_MS) + 1;
}

/** Human-readable exact period interval ("Jan 1, 2024 – Jun 30, 2024 (182 days)" or "Dec 31, 2024"). */
export function periodIntervalText(start?: null | string, end?: null | string): null | string {
    const startDay = dayOf(start);

    const endDay = dayOf(end);

    if (startDay && endDay) {
        const days = periodIntervalDays(startDay, endDay);

        if (startDay === endDay && days === 1) return formatDay(endDay);

        return days !== null
            ? `${formatDay(startDay)} – ${formatDay(endDay)} (${days} ${days === 1 ? "day" : "days"})`
            : `${formatDay(startDay)} – ${formatDay(endDay)}`;
    }

    return endDay ? formatDay(endDay) : null;
}

/**
 * A period's column label using exact period intervals: distinguishes annual, YTD H1, 9M, quarterly, TTM, and short
 * periods without inventing Q2 for a 6-month cumulative, Q4 for a half-year residual, or a full year for a short stub.
 */
export function periodLabel(row: PeriodCoordinates) {
    const days = periodIntervalDays(row.period_start, row.period_end);

    if (row.period === "annual") {
        if (days !== null && days > 1 && days < 300) {
            return `Short ${row.fiscal_year} (${days}d)`;
        }

        return `${row.fiscal_year}`;
    }

    if (row.period === "ttm") {
        return row.fiscal_quarter ? `TTM Q${row.fiscal_quarter} ${row.fiscal_year}` : `TTM ${row.fiscal_year}`;
    }

    if (row.period === "ytd") {
        if (days !== null && days > 1) {
            if (days >= 150 && days <= 215) return `YTD H1 ${row.fiscal_year}`;

            if (days >= 245 && days <= 305) return `9M ${row.fiscal_year}`;

            if (days < 70) return `YTD Short ${row.fiscal_year} (${days}d)`;

            if (days >= 70 && days <= 115) return `YTD Q1 ${row.fiscal_year}`;

            return `YTD ${row.fiscal_year} (${days}d)`;
        }

        if (row.fiscal_quarter === 2) return `YTD H1 ${row.fiscal_year}`;

        if (row.fiscal_quarter === 3) return `9M ${row.fiscal_year}`;

        if (row.fiscal_quarter === 1) return `YTD Q1 ${row.fiscal_year}`;

        return `YTD ${row.fiscal_year}`;
    }

    if (days !== null && days > 1) {
        if (days >= 150 && days <= 215) {
            return row.fiscal_quarter === 2 ? `H1 ${row.fiscal_year}` : `6M ${row.fiscal_year} (${days}d)`;
        }

        if (days >= 245 && days <= 305) return `9M ${row.fiscal_year}`;

        if (days < 70) {
            return row.fiscal_quarter ? `Short Q${row.fiscal_quarter} ${row.fiscal_year} (${days}d)` : `Short ${row.fiscal_year} (${days}d)`;
        }

        if (days > 305) return `${row.fiscal_year} (${days}d)`;
    }

    return !row.fiscal_quarter ? `${row.fiscal_year}` : `Q${row.fiscal_quarter} ${row.fiscal_year}`;
}

/** The distinct period labels of the rows, in the API's order (newest first). */
export function periodLabels(rows: ReadonlyArray<PeriodCoordinates>) {
    return [...new Set(rows.map(periodLabel))];
}

/**
 * The rows without the last period while more pages exist: a list of several rows per period (growth bases, CAGR
 * horizons, segment facts) may end mid-period, and a half-loaded column would read as missing values. A page that
 * holds a single period keeps it.
 */
export function completePeriodsOnly<TRow extends PeriodCoordinates>(rows: ReadonlyArray<TRow>, hasMore: boolean): Array<TRow> {
    const labels = periodLabels(rows);

    if (!hasMore || labels.length < 2) return [...rows];

    const last = labels.at(-1);

    return rows.filter(row => periodLabel(row) !== last);
}

/** Does a new 10-Q / 10-K itself carry the preliminary values (its full calculation still runs), or a results 8-K? */
const fromReport = (source: { form?: null | string }) => /^10-[KQ]/u.test(source.form ?? "");

/** What a preliminary period rests on, in words; null on a final one (`source.is_preliminary`, one flag for both cases). */
export function preliminaryNote(source: { form?: null | string; is_preliminary?: boolean }) {
    if (!source.is_preliminary) return null;

    return fromReport(source)
        ? "preliminary: figures from the filed 10-Q / 10-K, its full calculation is still running"
        : "preliminary: earnings release figures before the 10-Q / 10-K";
}

/** The filing a period was rendered from, in words (the column header's tooltip). */
export function filingSourceText(source: V2FilingSource) {
    // The day as the "From filing" picker names it (`formatDay`: the viewer's day of the instant), never its UTC slice.
    const filed = formatDay(source.filed_at);

    return [
        `${source.form} filed ${filed} · ${source.accession}`,
        source.restated ? "restated by a later filing" : null,
        preliminaryNote(source),
    ].filter(Boolean).join(" · ");
}

/** One cell of a flat statement table, preserving canonical quality, source, unit, and proof metadata. */
export type StatementCell = {
    accession?: null | string;
    currency?: null | string;
    /** The standardized fact's id (the standardized detailed view only): "Explain this number" asks `/v1/facts/{id}`. */
    factId?: string;
    formula?: V2FormulaProof;
    /** The value's inline-XBRL element in its filing (the detailed views; null = a computed value or none stated). */
    htmlTagId?: null | string;
    proofStatus: V2ProofStatus;
    quality: V2FactQuality;
    reasonCodes: ReadonlyArray<string>;
    /** The as-reported detailed fact (its own proof, filing and element): "Explain this number" reads it, no request. */
    reported?: NumericDetailedFact;
    scale?: null | number;
    sourceCell?: V2FormulaSourceCell;
    sourceKind: V2FactSourceKind;
    unit?: null | string;
    unitKind: V2UnitKind;
    value: number;
};

/** One line of a flat statement table (summary / detailed views). */
export type StatementLine = {
    concept?: string;
    dimensions?: V2AsReportedMemberFact["dimensions"];
    id: string;
    label: string;
    /** The concept / metric id when the label is a caption. */
    title?: string;
    values: Array<StatementCell | undefined>;
};

export type StatementColumn = {
    label: string;
    /**
     * The CIK of the period's row: a period before a change of the company's legal entity carries the earlier CIK
     * (`meta.history`), so each column links its own filer's filings.
     */
    cik?: string;
    /** First day of the period (null for an instant / not stated): the "Filed values" request's `period_start`. */
    periodStart?: null | string;
    /** Last day of the period: the "Filed values" request's `period_end`. */
    periodEnd?: string;
    /** `source.is_preliminary`: values of a results 8-K, or of a new 10-Q / 10-K before its full calculation. */
    preliminary?: boolean;
    /** Which of the two, in words (the badge's tooltip). */
    preliminaryNote?: string;
    title: string;
};

type NumericDetailedFact = V2AsReportedDetailedFact | (V2AsReportedDetailedMemberFact & { value: number });
type NumericSummaryMemberFact = V2AsReportedMemberFact & { value: number };
type FlatFact
    = | NumericDetailedFact
        | NumericSummaryMemberFact
        | V2AsReportedFacts[string]
        | V2StandardizedDetailedFact
        | V2StandardizedSummaryFact;

const isDetailedAsReported = (fact: FlatFact): fact is NumericDetailedFact => "company_label" in fact && "html_tag_id" in fact;

const isDetailedStandardized = (fact: FlatFact): fact is V2StandardizedDetailedFact => "fact_id" in fact;

/** A fact of a summary / detailed statement: an object with a numeric `value` (including `0`; anything else is skipped). */
const isFlatFact = (fact: unknown): fact is FlatFact =>
    typeof fact === "object" && fact !== null && "value" in fact && typeof fact.value === "number";

function toCell(fact: FlatFact): StatementCell {
    const base = {
        currency: fact.currency ?? null,
        proofStatus: fact.proof_status,
        quality: fact.quality,
        reasonCodes: fact.reason_codes,
        scale: fact.scale ?? null,
        sourceKind: fact.source_kind,
        unit: fact.unit ?? null,
        unitKind: fact.unit_kind,
        value: fact.value,
    };

    if (isDetailedStandardized(fact)) {
        return {
            ...base,
            accession: fact.accession,
            factId: fact.fact_id,
            formula: fact.formula,
            htmlTagId: fact.html_tag_id,
            sourceCell: fact.source_cell,
        };
    }

    if (isDetailedAsReported(fact)) {
        return {
            ...base,
            accession: fact.accession,
            formula: fact.formula,
            htmlTagId: fact.html_tag_id,
            reported: fact,
            sourceCell: fact.source_cell,
        };
    }

    return base;
}

/** A line's label: a standardized metric in words, an as-reported concept by the company's caption, else its label. */
function lineLabel(id: string, fact: FlatFact, standardized: boolean) {
    if (standardized) return financialMetricLabel(id) || id;

    if (isDetailedAsReported(fact)) return fact.company_label ?? fact.label ?? id;

    return id;
}

/** The facts of one statement of a period row, as the operation answered them. */
function statementBlock(row: V2StatementPeriod, statement: StatementType) {
    return row.statements[V2_STATEMENT_KEYS[statement]];
}

function statementFacts(row: V2StatementPeriod, statement: StatementType) {
    return statementBlock(row, statement)?.facts;
}

function statementMembers(row: V2StatementPeriod, statement: StatementType) {
    const block = statementBlock(row, statement);

    return block && "member_facts" in block ? block.member_facts : [];
}

function columnTitleText(row: V2StatementPeriod, instant: boolean) {
    const interval = periodIntervalText(instant ? null : row.period_start, row.period_end);

    const currency = row.currency?.trim() ? row.currency.trim().toUpperCase() : null;

    return [interval, currency, filingSourceText(row.source)].filter(Boolean).join(" · ");
}

/**
 * The period columns of a statement page (label + the filing it was rendered from). A balance-sheet value is an instant
 * (no start): its column carries no `periodStart`, so "Filed values" asks by the period's end alone — a start would
 * match no instant (404 `not_found`). An instant line on another statement (cash at the end of the period) is caught
 * by the server function, which re-asks by the end alone on that 404 (`api/vintages-fallback.ts`).
 */
export function statementColumns(rows: ReadonlyArray<V2StatementPeriod>, statement: StatementType): Array<StatementColumn> {
    const instant = statement === "balance-sheet";

    return rows.map(row => ({
        cik: row.company.cik,
        label: periodLabel(instant ? { ...row, period_start: null } : row),
        periodEnd: row.period_end,
        periodStart: instant ? null : row.period_start ?? null,
        preliminary: row.source.is_preliminary,
        preliminaryNote: preliminaryNote(row.source) ?? undefined,
        title: columnTitleText(row, instant),
    }));
}

/**
 * The flat table of a summary / detailed statement page: one line per metric (standardized) or concept (as
 * reported), in the order the newest period states them, older-only lines appended; one cell per period.
 * Identity is strictly by the API's key (never collapsed by label or metric guess); label changes across periods
 * for the same proven key are recorded separately in `title`.
 */
export function statementLines(
    rows: ReadonlyArray<V2StatementPeriod>,
    statement: StatementType,
    standardized: boolean,
): Array<StatementLine> {
    const lines = new Map<string, StatementLine>();

    const priorLabels = new Map<string, Set<string>>();

    const groups = new Map<string, Map<string, StatementLine>>();

    rows.forEach((row, index) => {
        const facts = statementFacts(row, statement);

        if (!standardized) {
            for (const member of statementMembers(row, statement)) {
                let group = groups.get(member.concept);

                if (!group) {
                    group = new Map();

                    groups.set(member.concept, group);
                }

                let line = group.get(member.key);

                if (!line) {
                    line = { concept: member.concept, dimensions: member.dimensions, id: member.key, label: member.company_label ?? dimensionsText(member.dimensions), title: [member.company_label, dimensionsText(member.dimensions)].filter(Boolean).join(" · "), values: rows.map(() => undefined) };

                    group.set(member.key, line);
                }

                if (typeof member.value === "number") {
                    line.values[index] = toCell({ ...member, value: member.value });
                }
            }
        }

        if (!facts || Array.isArray(facts)) return;

        for (const [id, fact] of Object.entries(facts)) {
            if (!isFlatFact(fact)) continue;

            let line = lines.get(id);

            const caption = lineLabel(id, fact, standardized);

            if (!line) {
                line = { id, label: caption, title: caption === id ? undefined : id, values: rows.map(() => undefined) };

                lines.set(id, line);
            }
            else if (!standardized && caption !== line.label && caption !== id) {
                let seen = priorLabels.get(id);

                if (!seen) {
                    seen = new Set<string>();

                    priorLabels.set(id, seen);
                }

                seen.add(caption);
            }

            line.values[index] = toCell(fact);
        }
    });

    for (const [id, seen] of priorLabels) {
        const line = lines.get(id);

        if (!line || seen.size === 0) continue;

        const prev = `Previously: ${[...seen].join(", ")}`;

        line.title = line.title ? `${line.title} · ${prev}` : prev;
    }

    return [
        ...[...lines.values()].flatMap(line => [...(groups.get(line.id)?.values() ?? []), line]),
        ...[...groups.entries()].flatMap(([concept, group]) => lines.has(concept) ? [] : [...group.values()]),
    ];
}

/** Per-column Standardized presentation node map (`metric_id -> node`) for `mergedTreeRows` column binding. */
export type StandardizedColumnNodeMap = ReadonlyMap<string, V2StandardizedPresentationNode>;

function collectStandardizedNodes(
    nodes: ReadonlyArray<V2StandardizedPresentationNode>,
    out: Map<string, V2StandardizedPresentationNode>,
) {
    for (const node of nodes) {
        if (!out.has(node.metric_id)) out.set(node.metric_id, node);

        if (node.children?.length) collectStandardizedNodes(node.children, out);
    }
}

/** Flatten one Standardized presentation tree into a `metric_id -> node` map preserving quality, units, and zero/null values. */
export function standardizedColumnNodeMap(nodes: ReadonlyArray<V2StandardizedPresentationNode>): Map<string, V2StandardizedPresentationNode> {
    const out = new Map<string, V2StandardizedPresentationNode>();

    collectStandardizedNodes(nodes, out);

    return out;
}

const isStandardizedPresentationNode = (node: unknown): node is V2StandardizedPresentationNode =>
    typeof node === "object" && node !== null && "metric_id" in node;

/** Build one `StandardizedColumnNodeMap` per loaded period column, aligned 1:1 with `presentationPeriods`. */
export function standardizedColumnNodes(
    rows: ReadonlyArray<V2StatementPeriod>,
    statement: StatementType,
): Array<StandardizedColumnNodeMap> {
    return rows.map((row) => {
        const facts = statementFacts(row, statement);

        if (!Array.isArray(facts)) return new Map<string, V2StandardizedPresentationNode>();

        return standardizedColumnNodeMap(facts.filter(isStandardizedPresentationNode));
    });
}

/** The presentation trees of a statement page, one column per period (empty tree = the statement is absent). */
export function presentationPeriods(rows: ReadonlyArray<V2StatementPeriod>, statement: StatementType, asReported = false) {
    const instant = statement === "balance-sheet";

    return rows.map((row) => {
        const facts = statementFacts(row, statement);

        return {
            facts: Array.isArray(facts) ? facts : [],
            label: periodLabel(instant ? { ...row, period_start: null } : row),
            preliminary: row.source.is_preliminary,
            preliminaryNote: preliminaryNote(row.source) ?? undefined,
            reportedPeriod: asReported ? row : undefined,
            title: columnTitleText(row, instant),
        };
    });
}

/** Whether a loaded period states the statement at all (an empty page of a statement reads as "no data"). */
export function hasStatement(rows: ReadonlyArray<V2StatementPeriod>, statement: StatementType) {
    return rows.some((row) => {
        const facts = statementFacts(row, statement);

        return (Array.isArray(facts) ? facts.length > 0 : Object.keys(facts ?? {}).length > 0) || statementMembers(row, statement).length > 0;
    });
}

/** One line of a segments table. */
export type SegmentLine = {
    currency: null | string;
    /** The axis / member pairs in words ("Product · IPhone"). */
    details: string;
    key: string;
    legacyChartKey: string | undefined;
    metricId: string;
    metricLabel: string;
    segmentId: string;
    sourceMember: null | string;
    sourceRows: Record<string, string | undefined>;
    sources?: Record<string, DerivedFilingSource | undefined>;
    viaLink: boolean;
    values: Record<string, number | undefined>;
};

/** An XBRL QName without its namespace and `Member` / `Axis` suffix, camel case split ("aapl:IPhoneMember" → "IPhone"). */
export function xbrlNameText(name: string) {
    return name
        .replace(/^[^:]+:/u, "")
        .replace(/(SegmentMember|Member|Axis)$/u, "")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .trim();
}

/** The segment's dimensions in words: the members, joined ("Americas · IPhone"); none = "". */
export function dimensionsText(dimensions: ReadonlyArray<V2Segment["dimensions"][number]>) {
    return dimensions.map(d => xbrlNameText(d.member)).filter(Boolean).join(" · ");
}

/** Complete target scope, independent of dimension-array ordering; namespaces remain meaningful off follow mode. */
export function segmentDimensionsKey(dimensions: V2Segment["dimensions"]) {
    return JSON.stringify(dimensions.map(d => [d.axis, d.member]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
}

/** A followed source row can appear under several targets; a repeated cursor-page row is still only one fact. */
export function segmentFactKey(segment: V2Segment): string {
    const target = segmentDimensionsKey(segment.dimensions);

    if (segment.source_row_id) return JSON.stringify([segment.company.cik, segment.source_row_id, target]);

    return JSON.stringify([
        segment.company.cik, segment.metric_id, segment.segment_id, target, segment.period,
        segment.fiscal_year, segment.fiscal_quarter, segment.period_start, segment.period_end,
        segment.currency ?? null, segment.value,
    ]);
}

/**
 * One line per metric × target scope × source member × currency. Followed merge components never sum or overwrite
 * each other. Repeated page facts are de-duplicated; any remaining same-period identity collision gets its own line.
 */
export function segmentLines(segments: ReadonlyArray<V2Segment>): Array<SegmentLine> {
    const lines = new Map<string, SegmentLine>();

    const seen = new Set<string>();

    for (const segment of segments) {
        const identity = segmentFactKey(segment);

        if (seen.has(identity)) continue;

        seen.add(identity);

        const label = periodLabel(segment);

        const viaLink = segment.via_link === true;

        const sourceMember = viaLink ? segment.source_member ?? null : null;

        const baseKey = JSON.stringify([
            segment.metric_id, segment.segment_id, segmentDimensionsKey(segment.dimensions),
            viaLink, sourceMember, segment.currency ?? null,
        ]);

        const key = lines.get(baseKey)?.values[label] === undefined ? baseKey : JSON.stringify([baseKey, identity]);

        let line = lines.get(key);

        if (!line) {
            const legacyDimensions = segment.dimensions.map(d => `${d.axis}=${d.member}`).join("|");

            line = {
                currency: segment.currency ?? null,
                details: dimensionsText(segment.dimensions),
                key,
                legacyChartKey: viaLink ? undefined : `${segment.metric_id}::${segment.segment_id}::${legacyDimensions}`,
                metricId: segment.metric_id,
                metricLabel: financialMetricLabel(segment.metric_id),
                segmentId: segment.segment_id,
                sourceMember,
                sourceRows: {},
                values: {},
                viaLink,
            };

            lines.set(key, line);
        }

        line.values[label] = segment.value;

        line.sourceRows[label] = segment.source_row_id;

        if (segment.source) {
            line.sources ??= {};

            line.sources[label] = segment.source;
        }
    }

    return [...lines.values()].sort((a, b) =>
        a.metricId.localeCompare(b.metricId) || a.segmentId.localeCompare(b.segmentId) || a.details.localeCompare(b.details)
        || Number(a.viaLink) - Number(b.viaLink) || (a.sourceMember ?? "").localeCompare(b.sourceMember ?? "") || a.key.localeCompare(b.key));
}

/** Export the visible table with the full row identity and the unformatted values. */
export function statementExportRows(lines: ReadonlyArray<StatementLine>, columns: ReadonlyArray<StatementColumn>) {
    return lines.map(line => ({
        dimensions: line.dimensions?.map(({ axis, member }) => `${axis}=${member}`).join("; ") ?? "",
        key: line.id,
        label: line.label,
        ...Object.fromEntries(columns.map((column, index) => [column.label, line.values[index]?.value ?? null])),
    }));
}
