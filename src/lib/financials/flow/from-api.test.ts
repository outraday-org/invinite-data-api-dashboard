import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { AAPL_MEMBER_DETAILED, SYNTHETIC_MEMBER_QUALITY_STATES, SYNTHETIC_Q4_MEMBER_DETAILED } from "@/lib/financials/member-fixtures";
import { financialMetricLabel } from "@/lib/financials/metric-labels";
import { V2_AS_REPORTED_DETAILED, V2_STANDARDIZED_DETAILED, V2_STANDARDIZED_QUALITY_CASES } from "@/lib/financials/v2-fixtures";

import { fixtureRow } from "./flow-fixtures";
import { flowFactsOf, flowMembersOf } from "./from-api";
import { statementFlowView } from "./statement-view";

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

describe("Task 41 shared fixtures and pinned bundle conformance", () => {
    it("reads Task 41 shared as-reported member fixtures without casts and preserves quality and stable member identity", () => {
        const reportedPeriod = AAPL_MEMBER_DETAILED.data[0];

        const facts = flowFactsOf(reportedPeriod, "income-statement", "as-reported");

        const members = flowMembersOf(reportedPeriod, "income-statement", "as-reported");

        expect(facts.get("RevenueFromContractWithCustomerExcludingAssessedTax")?.quality).toBe("reported");

        expect(members.map(row => ({ key: row.key, quality: row.quality }))).toEqual([
            { key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ProductMember", quality: "reported" },
            { key: "RevenueFromContractWithCustomerExcludingAssessedTax|srt:ProductOrServiceAxis=us-gaap:ServiceMember", quality: "reported" },
            { key: "CostOfGoodsAndServicesSold|srt:ProductOrServiceAxis=us-gaap:ProductMember", quality: "reported" },
            { key: "CostOfGoodsAndServicesSold|srt:ProductOrServiceAxis=us-gaap:ServiceMember", quality: "reported" },
        ]);

        const q4Period = SYNTHETIC_Q4_MEMBER_DETAILED.data[0];

        const q4Members = flowMembersOf(q4Period, "income-statement", "as-reported");

        expect(q4Members.every(row => row.quality === "calculated")).toBe(true);

        const qualityStatesPeriod = SYNTHETIC_MEMBER_QUALITY_STATES.data[0];

        const qualityMembers = flowMembersOf(qualityStatesPeriod, "income-statement", "as-reported");

        expect(qualityMembers.map(row => row.quality)).toEqual(["reported", "calculated", "estimated", null]);
    });

    it("reads Task 41 shared detailed statement fixtures across both bases", () => {
        const asReportedFacts = flowFactsOf(V2_AS_REPORTED_DETAILED.data[0], "income-statement", "as-reported");

        expect(asReportedFacts.size).toBeGreaterThan(0);

        expect([...asReportedFacts.values()].some(fact => fact.quality === "reported")).toBe(true);

        const stdFacts = flowFactsOf(V2_STANDARDIZED_DETAILED.data[0], "income-statement", "standardized");

        expect(stdFacts.size).toBeGreaterThan(0);

        const stdQualityFacts = flowFactsOf(V2_STANDARDIZED_QUALITY_CASES.data[0], "income-statement", "standardized");

        const qualities = new Set([...stdQualityFacts.values()].map(fact => fact.quality));

        expect(qualities.has("estimated")).toBe(true);

        expect(qualities.has(null)).toBe(true);

        // Standardized remains exempt from as-reported quality suppression when calculation terms exist.
        expect(statementFlowView(stdQualityFacts, [], "standardized", "income-statement", "USD").kind).not.toBe("totals-only");
    });

    it("verifies pinned Task 40/41 reference bundle SHA-256 identity", () => {
        const sha256 = (name: string) => createHash("sha256").update(readFileSync(resolve(process.cwd(), name))).digest("hex");

        expect(sha256("openapi.json")).toBe("a264832358a072f0625936f0451e737363cc2ea7bc9b4de4bb531b2a74f4a67a");

        expect(sha256("sdk-contract.json")).toBe("48287f261a44122c31d11356e261dd69eec4bd7f20b66e8e5570bf1b8c0c1df6");

        expect(sha256("alert-field-manifest.json")).toBe("2684aa84c49c8b2d3d6e1cec2c4ee9ef23007ac9f7e34d5004f1d74593e45b1c");

        expect(sha256("filing-form-selection.json")).toBe("4533e5253ce2677f160b352e8b2f736fca078496f982deaef29c76c56ead75b5");
    });
});
