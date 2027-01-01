import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { GUIDANCE_METRIC_LABELS, metricLabel } from "@/lib/earnings/labels";

import { GUIDANCE_CONTRACT, GUIDANCE_CONTRACT_STAMP } from "./guidance-contract";

type Catalog = {
    metrics: Array<{ key: string; label: string }>;
    semantic_fingerprint: string;
    version: number;
};

/** The catalog rides on the `listGuidance` operation of the pinned spec. */
const spec = JSON.parse(readFileSync("openapi.json", "utf8")) as { paths: Record<string, { get: Record<string, unknown> }> };

const catalog = spec.paths["/v1/guidance"].get["x-guidance-metrics"] as Catalog;

describe("adopted Guidance contract (Data API 16)", () => {
    it("stamps Guidance with the published catalog version and fingerprint", () => {
        expect(GUIDANCE_CONTRACT.catalogVersion).toBe(catalog.version);

        expect(GUIDANCE_CONTRACT.fingerprint).toBe(catalog.semantic_fingerprint);

        expect(GUIDANCE_CONTRACT_STAMP).toBe(`v16:${catalog.version}:${catalog.semantic_fingerprint}`);
    });

    it("names every catalog metric with its published label", () => {
        expect(GUIDANCE_METRIC_LABELS).toEqual(Object.fromEntries(catalog.metrics.map(metric => [metric.key, metric.label])));
    });

    it("keeps the KPI vocabulary on its own labels", () => {
        expect(metricLabel("eps_non_gaap")).toBe("EPS (non-GAAP)");

        expect(metricLabel("segment:ipad")).toBe("Segment: ipad");

        expect(metricLabel("segment_growth:services")).toBe("Segment growth: services");
    });
});
