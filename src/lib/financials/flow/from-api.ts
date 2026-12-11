import type { StatementType, V2AsReportedDetailedFact, V2StandardizedDetailedFact, V2StatementPeriod } from "@/lib/api/types";

import { V2_STATEMENT_KEYS } from "@/lib/api/v2";
import { financialMetricLabel } from "@/lib/financials/metric-labels";

import type { FlowBasis, FlowFact, FlowTerm } from "./types";

/** The fields of a detailed record the Flow builder reads (both bases; the rest of the record is ignored). */
type DetailedFact = Partial<Pick<V2AsReportedDetailedFact, "company_label" | "label">> & {
    calculation?: ReadonlyArray<{ concept?: string; metric_id?: string; weight: number }>;
    value: number;
};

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
            : (fact as Partial<V2AsReportedDetailedFact>).company_label ?? fact.label ?? key;

        const calculation = flowTerms(fact.calculation);

        facts.set(key, calculation ? { calculation, key, label, value: fact.value } : { key, label, value: fact.value });
    }

    return facts;
}

/** Whether any fact carries a calculation (a rendering stored before Data API 18.6 / the backend re-render has none). */
export function hasCalculation(facts: ReadonlyMap<string, FlowFact>): boolean {
    return [...facts.values()].some(fact => (fact.calculation?.length ?? 0) > 0);
}

/** The standardized facts' unit as a currency code (`usd` → `USD`), else USD (as-reported detailed records carry none). */
export function flowCurrency(row: undefined | V2StatementPeriod, statement: StatementType): string {
    const record: unknown = row?.statements[V2_STATEMENT_KEYS[statement]]?.facts;

    if (record && typeof record === "object" && !Array.isArray(record)) {
        for (const fact of Object.values(record as Record<string, Partial<V2StandardizedDetailedFact> | undefined>)) {
            if (typeof fact?.unit === "string" && /^[a-z]{3}$/iu.test(fact.unit)) return fact.unit.toUpperCase();
        }
    }

    return "USD";
}
