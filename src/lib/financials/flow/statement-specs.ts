/**
 * Which node is the root of each basis × statement, and the standardized bridges (backend `tasks/statement-sankey/`
 * task 4). The standardized catalog has gaps: no relation from operating income to EBT, none from CFO / CFI / CFF to
 * the net change in cash, none for liabilities + equity. A bridge replaces that ONE node's API `calculation`; one that
 * is no reporting identity is `approximate`, and its difference is drawn as "Other" with a note saying so.
 *
 * Signs, checked 2026-12-11 against stored values (AAPL FY2026 Q4, NVDA FY2027 Q2, PNC FY2026 Q3; the Data API's
 * render fixtures): `is_income_tax_expense`, `is_interest_expense` / `is_interest_and_debt_expense` and
 * `is_income_attributable_to_nci` are stored POSITIVE, so the bridges subtract them. The net-income bridge is the
 * catalog's own `is_ebt` formula rearranged (exact on all three: PNC 2.622 − 0.525 − 0.016 = 2.081 B); the EBT bridge
 * is approximate (NVDA's non-operating income already nets its interest: +0.227 B Other; PNC has no non-operating
 * line: −3.771 B Other).
 */
import type { StatementType } from "@/lib/api/types";

import { financialMetricLabel } from "@/lib/financials/metric-labels";

import type { FlowBasis, FlowBridge, FlowFact, FlowSpec, FlowTerm } from "./types";

import { monetaryRootFacts } from "./root-eligibility";

const term = (key: string, weight: number): FlowTerm => ({ key, weight });

export const STANDARDIZED_ROOTS: Record<StatementType, { right?: string; root: string }> = {
    "balance-sheet": { right: "bs_total_liabilities_and_shareholders_equity", root: "bs_total_assets" },
    "cash-flow": { root: "cfs_cash_and_cash_equivalents_period_increase_decrease_including_exchange_rate_effect" },
    "income-statement": { root: "is_net_income" },
};

export const STANDARDIZED_BRIDGES: Record<StatementType, Record<string, FlowBridge>> = {
    "balance-sheet": {
        bs_total_liabilities_and_shareholders_equity: {
            approximate: false,
            note: "temporary (mezzanine) equity and other lines between liabilities and equity",
            terms: [term("bs_total_liabilities", 1), term("bs_total_equity_incl_noncontrolling_interest", 1)],
        },
    },
    "cash-flow": {
        cfs_cash_and_cash_equivalents_period_increase_decrease_including_exchange_rate_effect: {
            approximate: true,
            terms: [
                term("cfs_cash_from_operating_activities", 1),
                term("cfs_cash_from_investing_activities", 1),
                term("cfs_cash_from_financing_activities", 1),
                term("cfs_effect_of_exchange_rate", 1),
            ],
        },
    },
    "income-statement": {
        is_ebt: {
            approximate: true,
            terms: [
                term("is_operating_income", 1),
                term("is_non_operating_income", 1),
                term("is_interest_and_debt_expense", -1),
                term("is_income_from_equity_method_investments", 1),
            ],
        },
        is_net_income: {
            approximate: false,
            terms: [
                term("is_ebt", 1),
                term("is_income_tax_expense", -1),
                term("is_income_attributable_to_nci", -1),
                term("is_income_from_discontinued_operations", 1),
            ],
        },
    },
};

/** The as-reported balance sheet's roots; the right root is built from its parts when the filer states none. */
const AS_REPORTED_ASSETS = "Assets";

const AS_REPORTED_LIABILITIES_AND_EQUITY = "LiabilitiesAndStockholdersEquity";

const AS_REPORTED_EQUITY = ["StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest", "StockholdersEquity"];

const AS_REPORTED_TEMPORARY_EQUITY = "TemporaryEquityCarryingAmountAttributableToParent";

/** How many facts a fact's calculation reaches (itself excluded; each once, cycles stop). */
function closureSize(key: string, facts: ReadonlyMap<string, FlowFact>): number {
    const seen = new Set([key]);

    const stack = [key];

    while (stack.length > 0) {
        for (const child of facts.get(stack.pop()!)?.calculation ?? []) {
            if (facts.has(child.key) && !seen.has(child.key)) {
                seen.add(child.key);

                stack.push(child.key);
            }
        }
    }

    return seen.size - 1;
}

/**
 * The fact that is no calculation child of any other fact and reaches the most facts; ties go to the larger
 * `|value|`. Null when no fact has a calculation. `exclude` keeps a key out (the balance sheet's right root).
 */
export function calculationRoot(input: ReadonlyMap<string, FlowFact>, exclude?: string): null | string {
    const facts = monetaryRootFacts(input);

    const children = new Set([...facts.values()].flatMap(fact => (fact.calculation ?? []).map(child => child.key)));

    const withCalculation = [...facts.values()].filter(fact => (fact.calculation?.length ?? 0) > 0 && fact.key !== exclude);

    const roots = withCalculation.filter(fact => !children.has(fact.key));

    const candidates = roots.length > 0 ? roots : withCalculation;

    let best: FlowFact | null = null;

    let bestSize = -1;

    for (const fact of candidates) {
        const size = closureSize(fact.key, facts);

        if (size > bestSize || (size === bestSize && best && Math.abs(fact.value) > Math.abs(best.value))) {
            best = fact;

            bestSize = size;
        }
    }

    return best?.key ?? null;
}

function asReportedBalanceSheet(facts: ReadonlyMap<string, FlowFact>): FlowSpec {
    if (facts.has(AS_REPORTED_LIABILITIES_AND_EQUITY)) {
        const root = facts.has(AS_REPORTED_ASSETS) ? AS_REPORTED_ASSETS : calculationRoot(facts, AS_REPORTED_LIABILITIES_AND_EQUITY);

        return { bridges: {}, right: AS_REPORTED_LIABILITIES_AND_EQUITY, root };
    }

    const equity = AS_REPORTED_EQUITY.find(key => facts.has(key));

    const liabilities = facts.get("Liabilities");

    const root = facts.has(AS_REPORTED_ASSETS) ? AS_REPORTED_ASSETS : calculationRoot(facts);

    if (!liabilities || !equity) return { bridges: {}, root };

    const terms = [term("Liabilities", 1), term(equity, 1), ...(facts.has(AS_REPORTED_TEMPORARY_EQUITY) ? [term(AS_REPORTED_TEMPORARY_EQUITY, 1)] : [])];

    const value = terms.reduce((total, part) => total + facts.get(part.key)!.value, 0);

    return {
        bridges: {},
        extraFacts: [{ calculation: terms, key: AS_REPORTED_LIABILITIES_AND_EQUITY, label: "Total liabilities and equity", value }],
        right: AS_REPORTED_LIABILITIES_AND_EQUITY,
        root,
    };
}

function standardized(statement: StatementType, facts: ReadonlyMap<string, FlowFact>): FlowSpec {
    const { right, root } = STANDARDIZED_ROOTS[statement];

    const bridges = STANDARDIZED_BRIDGES[statement];

    const spec: FlowSpec = { bridges, root: facts.has(root) ? root : calculationRoot(facts, right) };

    if (!right) return spec;

    if (facts.has(right)) return { ...spec, right };

    // No stated liabilities + equity: a synthetic one from the bridge's terms that have a value.
    const terms = bridges[right].terms.filter(part => facts.has(part.key));

    if (terms.length === 0) return spec;

    const value = terms.reduce((total, part) => total + part.weight * facts.get(part.key)!.value, 0);

    return { ...spec, extraFacts: [{ key: right, label: financialMetricLabel(right) || right, value }], right };
}

/** The roots and bridges of one basis × statement for this period's facts. */
export function flowSpecFor(basis: FlowBasis, statement: StatementType, input: ReadonlyMap<string, FlowFact>): FlowSpec {
    const facts = monetaryRootFacts(input);

    const spec = basis === "standardized"
        ? standardized(statement, facts)
        : statement === "balance-sheet" ? asReportedBalanceSheet(facts) : { bridges: {}, root: calculationRoot(facts) };

    // A negative investing / financing total is a direction of cash, not a loss.
    return statement === "cash-flow" ? spec : { ...spec, lossSubtotals: true };
}
