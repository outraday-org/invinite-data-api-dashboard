import { describe, expect, it } from "vitest";

import { financialMetricLabel } from "@/lib/financials/metric-labels";

import { fixtureRow } from "./flow-fixtures";
import { flowFactsOf } from "./from-api";

const CURRENT = "MarketableSecuritiesCurrent";

const NONCURRENT = "MarketableSecuritiesNoncurrent";

function reportedFacts(facts?: Record<string, Record<string, unknown>>, statement: "balance-sheet" | "income-statement" = "balance-sheet") {
    return flowFactsOf(fixtureRow("AAPL FY2026 Q4", "as-reported", statement, facts), statement, "as-reported");
}

describe("Flow balance-sheet labels", () => {
    it("qualifies the two Apple concepts without changing their values", () => {
        const facts = reportedFacts();

        expect(facts.get(CURRENT)?.label).toBe("Current: Marketable securities");

        expect(facts.get(NONCURRENT)).toMatchObject({ label: "Non-current: Marketable securities", value: 80_213_000_000 });
    });

    it.each(["Marketable securities, noncurrent", "Marketable securities (non‑current)", "Long–term investments"])("preserves company-caption precedence and already-qualified labels: %s", (label) => {
        const facts = reportedFacts({
            [CURRENT]: { company_label: "Short‑term investments", label: "Marketable securities", value: 1 },
            [NONCURRENT]: { label, value: 2 },
        });

        expect(facts.get(CURRENT)?.label).toBe("Short‑term investments");

        expect(facts.get(NONCURRENT)?.label).toBe(label);
    });

    it("does not infer maturity for other concepts, statements or bases", () => {
        const rows = {
            [CURRENT]: { label: "Marketable securities", value: 1 },
            MarketableSecuritiesCompanyExtension: { label: "Marketable securities", value: 2 },
        };

        expect(reportedFacts(rows, "income-statement").get(CURRENT)?.label).toBe("Marketable securities");

        expect(reportedFacts(rows).get("MarketableSecuritiesCompanyExtension")?.label).toBe("Marketable securities");

        const standardized = fixtureRow("AAPL FY2026 Q4", "standardized", "balance-sheet", {
            bs_total_assets: { label: "Do not use the reported caption", value: 2 },
        });

        expect(flowFactsOf(standardized, "balance-sheet", "standardized").get("bs_total_assets")?.label).toBe(financialMetricLabel("bs_total_assets"));
    });
});
