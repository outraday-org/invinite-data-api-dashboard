import type { StatementType, V2AsReportedDetailedFact, V2AsReportedDetailedMemberFact, V2StatementPeriod } from "@/lib/api/types";

import { V2_STATEMENT_KEYS } from "@/lib/api/v2";
import { financialMetricLabel } from "@/lib/financials/metric-labels";
import { xbrlNameText } from "@/lib/financials/statements";

import type { FlowBasis, FlowFact, FlowMemberRow, FlowQuality, FlowTerm } from "./types";

/** The fields of a detailed record the Flow builder reads (both bases; the rest of the record is ignored). */
type DetailedFact = Partial<Pick<V2AsReportedDetailedFact, "company_label" | "label">> & {
    calculation?: ReadonlyArray<{ concept?: string; metric_id?: string; weight: number }>;
    quality?: unknown;
    unit?: unknown;
    value: number;
};

const FLOW_QUALITIES = new Set<Exclude<FlowQuality, null>>(["calculated", "estimated", "reported"]);

/** Preserve only canonical quality values (including explicit null); omit malformed or legacy inputs. */
export function parseFlowQuality(value: unknown): FlowQuality | undefined {
    if (value === null) return null;

    return typeof value === "string" && FLOW_QUALITIES.has(value as Exclude<FlowQuality, null>)
        ? value as Exclude<FlowQuality, null>
        : undefined;
}

const isDetailedFact = (fact: unknown): fact is DetailedFact =>
    typeof fact === "object" && fact !== null && "value" in fact && typeof fact.value === "number" && Number.isFinite(fact.value);

/** A term of either basis (`concept` as reported, `metric_id` standardized); a malformed one is dropped. */
function flowTerms(calculation: DetailedFact["calculation"]): Array<FlowTerm> | undefined {
    if (!Array.isArray(calculation)) return undefined;

    const terms = calculation.flatMap((term) => {
        const key = term.concept ?? term.metric_id;

        return typeof key === "string" && key !== "" && Number.isFinite(term.weight) ? [{ key, weight: term.weight }] : [];
    });

    return terms.length > 0 ? terms : undefined;
}

function reportedLabel(key: string, fact: DetailedFact, statement: StatementType): string {
    const label = fact.company_label ?? fact.label ?? key;

    if (statement !== "balance-sheet" || label === key) return label;

    if (key !== "MarketableSecuritiesCurrent" && key !== "MarketableSecuritiesNoncurrent") return label;

    const noncurrent = /\b(?:non[\s\p{Pd}]*current|long[\s\p{Pd}]+term)\b/iu.test(label);

    // Lead with maturity so the two labels still differ when the SVG truncates the caption.
    if (key === "MarketableSecuritiesNoncurrent") return noncurrent ? label : `Non-current: ${label}`;

    const current = !noncurrent && /\b(?:current|short[\s\p{Pd}]+term)\b/iu.test(label);

    return current ? label : `Current: ${label}`;
}

/**
 * One statement of a DETAILED period record (`/v1/financials/{as-reported,standardized}/detailed`) as Flow facts, keyed
 * by concept / metric id. Labels: as reported the company's caption, else the taxonomy label, else the concept (the
 * rule of the statement tables, `statements.ts`); standardized the catalog name. Values in the served sign (the view
 * always asks `as_filed`). A summary or presentation record has no detailed facts: an empty map.
 */
export function flowFactsOf(row: undefined | V2StatementPeriod, statement: StatementType, basis: FlowBasis): Map<string, FlowFact> {
    const facts = new Map<string, FlowFact>();

    const block = row?.statements[V2_STATEMENT_KEYS[statement]];

    const record: unknown = block?.facts;

    if (!record || typeof record !== "object" || Array.isArray(record)) return facts;

    for (const [key, fact] of Object.entries(record as Record<string, unknown>)) {
        if (!isDetailedFact(fact)) continue;

        const label = basis === "standardized"
            ? financialMetricLabel(key) || key
            : reportedLabel(key, fact, statement);

        const calculation = flowTerms(fact.calculation);

        const quality = parseFlowQuality(fact.quality);

        facts.set(key, {
            ...(calculation ? { calculation } : {}),
            ...(quality !== undefined ? { quality } : {}),
            ...(typeof fact.unit === "string" ? { unit: fact.unit } : {}),
            key,
            label,
            value: fact.value,
        });
    }

    return facts;
}

/**
 * The rows the statement prints under its lines (`member_facts` of an as-reported DETAILED record, filing order): one
 * per member key with ONE dimension and a finite value. Header rows (`concept#group`), rows of two axes and rows
 * without a value are skipped; the standardized basis has none (the catalog has no members). Label = the printed
 * caption (`company_label`), else the member's name.
 */
export function flowMembersOf(row: undefined | V2StatementPeriod, statement: StatementType, basis: FlowBasis): Array<FlowMemberRow> {
    if (basis !== "as-reported") return [];

    const block: unknown = row?.statements[V2_STATEMENT_KEYS[statement]];

    const record: unknown = block && typeof block === "object" && "member_facts" in block ? block.member_facts : undefined;

    if (!Array.isArray(record)) return [];

    const seen = new Set<string>();

    return (record as Array<null | Partial<V2AsReportedDetailedMemberFact>>).flatMap((fact) => {
        const dimension = fact?.dimensions?.length === 1 ? fact.dimensions[0] : undefined;

        if (!fact || !dimension || typeof fact.key !== "string" || typeof fact.concept !== "string" || fact.concept === "") return [];

        if (typeof fact.value !== "number" || !Number.isFinite(fact.value) || seen.has(fact.key)) return [];

        seen.add(fact.key);

        const label = fact.company_label?.trim() || xbrlNameText(dimension.member) || dimension.member;

        const quality = parseFlowQuality(fact.quality);

        return [{
            ...(quality !== undefined ? { quality } : {}),
            ...(typeof fact.unit === "string" ? { unit: fact.unit } : {}),
            axis: dimension.axis,
            concept: fact.concept,
            key: fact.key,
            label,
            member: dimension.member,
            value: fact.value,
        }];
    });
}

/** Whether any fact carries a calculation (a rendering stored before Data API 18.6 / the backend re-render has none). */
export function hasCalculation(facts: ReadonlyMap<string, FlowFact>): boolean {
    return [...facts.values()].some(fact => (fact.calculation?.length ?? 0) > 0);
}

/**
 * The period's reporting currency (`currency` of the detailed row, both bases: the filer's own, e.g. `EUR` for a 20-F
 * filer as reported; backend `tasks/X-statement-sankey/` task 6: no per-line unit), upper-cased. `""` when the row states none (no
 * monetary line, or its statements mix currencies): the values are then formatted as plain numbers, never as USD.
 */
export function flowCurrency(row: Pick<V2StatementPeriod, "currency"> | undefined): string {
    const code = row?.currency;

    return typeof code === "string" && /^[a-z]{3}$/iu.test(code) ? code.toUpperCase() : "";
}
