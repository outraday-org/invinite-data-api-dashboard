import { describe, expect, it } from "vitest";

import reference from "./reference/screen-field-names.json";
import { knownMetricName, knownScreenFieldName, screenFieldName } from "./screen-field-names";

// Verified against src/files/screen_metrics.csv at Data API commit 706a9515 (the six debt maturity keys published).
const PINNED_REGISTRY_SHA = "81325bcd4d50d1a18482b465b2e29b3d814a4747589e4054a3bcba86a3597873";

describe("pinned screen field names", () => {
    it("matches the registry pin and the producer's payload fingerprint", async () => {
        const { fingerprint, ...provenance } = reference.provenance;

        const bytes = new TextEncoder().encode(JSON.stringify({ ...reference, provenance }));

        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

        const hex = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");

        expect(provenance.sourceHashes["src/files/screen_metrics.csv"]).toBe(PINNED_REGISTRY_SHA);

        expect(hex).toBe(fingerprint);
    });

    it("resolves every exact field key and reuses the metric-only base names", () => {
        expect(new Set(reference.fields.map(({ key }) => key)).size).toBe(reference.fields.length);

        expect(new Set(reference.fields.map(({ name }) => name)).size).toBe(reference.fields.length);

        for (const { baseName, key, metricId, name } of reference.fields) {
            expect(knownScreenFieldName(key)).toBe(name);

            expect(screenFieldName(key)).toBe(name);

            if (metricId !== null) expect(knownMetricName(metricId)).toBe(baseName);
        }

        expect(knownMetricName("growth_total_revenue")).toBe("Total Revenue Growth %");

        expect(screenFieldName("growth_total_revenue:yoy")).toBe("Total Revenue Growth % (YoY)");

        expect(screenFieldName("growth_total_revenue:qoq")).toBe("Total Revenue Growth % (QoQ)");

        expect(knownMetricName("ratio_gross_margin_pct")).toBe("Gross Margin %");

        expect(knownMetricName("sector")).toBeUndefined();
    });

    it("does not reinterpret unknown, as-reported or mismatched IDs", () => {
        for (const key of ["us-gaap:Revenues", "growth_total_revenue:YOY", "is_future_metric", "constructor"]) {
            expect(knownScreenFieldName(key)).toBeUndefined();

            expect(knownMetricName(key)).toBeUndefined();

            expect(screenFieldName(key)).toBe(key);
        }
    });
});
