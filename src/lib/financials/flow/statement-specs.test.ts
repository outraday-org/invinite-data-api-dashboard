import { describe, expect, it } from "vitest";

import type { StatementType } from "@/lib/api/types";

import type { FlowFixtureName } from "./flow-fixtures";
import type { FlowBasis, FlowFact } from "./types";

import { buildFlowGraph } from "./build-flow-graph";
import { fixtureRow } from "./flow-fixtures";
import { flowFactsOf } from "./from-api";
import { calculationRoot, flowSpecFor, STANDARDIZED_BRIDGES } from "./statement-specs";

const factsOf = (name: FlowFixtureName, basis: FlowBasis, statement: StatementType) => flowFactsOf(fixtureRow(name, basis, statement), statement, basis);

const map = (...list: Array<FlowFact>) => new Map(list.map(fact => [fact.key, fact]));

describe("flowSpecFor: roots per basis × statement", () => {
    it("as reported: Assets | LiabilitiesAndStockholdersEquity; the income statement's and cash flow's calculation roots", () => {
        expect(flowSpecFor("as-reported", "balance-sheet", factsOf("AAPL FY2026 Q4", "as-reported", "balance-sheet"))).toMatchObject({ right: "LiabilitiesAndStockholdersEquity", root: "Assets" });

        expect(flowSpecFor("as-reported", "income-statement", factsOf("AAPL FY2026 Q4", "as-reported", "income-statement")).root).toBe("NetIncomeLoss");

        expect(flowSpecFor("as-reported", "cash-flow", factsOf("AAPL FY2026 Q4", "as-reported", "cash-flow")).root)
            .toBe("CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect");
    });

    it("standardized: fixed roots and the bridges", () => {
        const balance = flowSpecFor("standardized", "balance-sheet", factsOf("AAPL FY2026 Q4", "standardized", "balance-sheet"));

        expect(balance).toMatchObject({ right: "bs_total_liabilities_and_shareholders_equity", root: "bs_total_assets" });

        expect(balance.bridges.bs_total_liabilities_and_shareholders_equity?.terms.map(term => term.key)).toEqual(["bs_total_liabilities", "bs_total_equity_incl_noncontrolling_interest"]);

        const income = flowSpecFor("standardized", "income-statement", factsOf("AAPL FY2026 Q4", "standardized", "income-statement"));

        expect(income.root).toBe("is_net_income");

        expect(Object.keys(income.bridges).sort()).toEqual(["is_ebt", "is_net_income"]);

        expect(income.bridges.is_net_income?.approximate).toBe(false);

        expect(income.bridges.is_ebt?.approximate).toBe(true);

        expect(flowSpecFor("standardized", "cash-flow", factsOf("AAPL FY2026 Q4", "standardized", "cash-flow")).root)
            .toBe("cfs_cash_and_cash_equivalents_period_increase_decrease_including_exchange_rate_effect");
    });

    it("the standardized bridges subtract tax, interest and NCI (stored positive)", () => {
        const weights = (statement: StatementType, key: string) => Object.fromEntries(STANDARDIZED_BRIDGES[statement][key].terms.map(term => [term.key, term.weight]));

        expect(weights("income-statement", "is_net_income")).toEqual({ is_ebt: 1, is_income_attributable_to_nci: -1, is_income_from_discontinued_operations: 1, is_income_tax_expense: -1 });

        expect(weights("income-statement", "is_ebt")).toMatchObject({ is_interest_and_debt_expense: -1, is_operating_income: 1 });

        // Checked on stored values: AAPL / NVDA / PNC net income = EBT − tax − NCI exactly.
        for (const name of ["AAPL FY2026 Q4", "NVDA FY2027 Q2", "PNC FY2026 Q3"] as const) {
            const facts = factsOf(name, "standardized", "income-statement");

            const value = (key: string) => facts.get(key)?.value ?? 0;

            expect(value("is_ebt") - value("is_income_tax_expense") - value("is_income_attributable_to_nci") + value("is_income_from_discontinued_operations")).toBe(value("is_net_income"));
        }
    });

    it("standardized income statement: net income ← EBT + tax hub, EBT ← operating income (+ non-operating)", () => {
        const facts = factsOf("AAPL FY2026 Q4", "standardized", "income-statement");

        const graph = buildFlowGraph(facts, flowSpecFor("standardized", "income-statement", facts));

        const link = (source: string, target: string) => graph.links.find(entry => entry.source === source && entry.target === target)?.value;

        expect(link("is_ebt", "is_net_income")).toBe(30_711_000_000);

        expect(link("is_ebt", "is_income_tax_expense")).toBe(5_424_000_000);

        expect(link("is_operating_income", "is_ebt")).toBe(35_631_000_000);

        expect(link("is_non_operating_income", "is_ebt")).toBe(504_000_000);

        expect(link("is_total_revenue", "is_gross_profit")).toBe(54_820_000_000);
    });

    it("an as-reported balance sheet without the combined total: a synthetic right root from liabilities + equity", () => {
        const spec = flowSpecFor("as-reported", "balance-sheet", map(
            { calculation: [{ key: "Cash", weight: 1 }], key: "Assets", label: "Total assets", value: 100 },
            { key: "Cash", label: "Cash", value: 100 },
            { key: "Liabilities", label: "Total liabilities", value: 60 },
            { key: "StockholdersEquity", label: "Total equity", value: 35 },
            { key: "TemporaryEquityCarryingAmountAttributableToParent", label: "Redeemable", value: 5 },
        ));

        expect(spec.right).toBe("LiabilitiesAndStockholdersEquity");

        expect(spec.extraFacts?.[0]).toMatchObject({ label: "Total liabilities and equity", value: 100 });

        expect(spec.extraFacts?.[0].calculation?.map(term => term.key)).toEqual(["Liabilities", "StockholdersEquity", "TemporaryEquityCarryingAmountAttributableToParent"]);
    });

    it("calculationRoot: not a child of any other fact, the largest closure, ties by |value|", () => {
        const facts = map(
            { calculation: [{ key: "B", weight: 1 }, { key: "C", weight: 1 }], key: "A", label: "A", value: 10 },
            { key: "B", label: "B", value: 4 },
            { key: "C", label: "C", value: 6 },
            { calculation: [{ key: "E", weight: 1 }], key: "D", label: "D", value: 50 },
            { key: "E", label: "E", value: 50 },
            { calculation: [{ key: "G", weight: 1 }], key: "F", label: "F", value: 80 },
            { key: "G", label: "G", value: 80 },
        );

        expect(calculationRoot(facts)).toBe("A");

        facts.delete("C");

        expect(calculationRoot(facts)).toBe("F");

        expect(calculationRoot(facts, "F")).toBe("D");

        expect(calculationRoot(map({ key: "X", label: "X", value: 1 }))).toBeNull();
    });
});
