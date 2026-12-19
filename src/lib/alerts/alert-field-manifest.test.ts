import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import manifest from "../../../alert-field-manifest.json";
import spec from "../../../openapi.json";
import { alertTypeFields } from "../../../scripts/alert-fields.mjs";
import sdk from "../../../sdk-contract.json";
import { OPERATIONS } from "../api/operations.gen";

const nestedPath = "filters.children[].condition.lhs.indicator_id";

const isNestedIndicator = (field: (typeof manifest.fields)[number]) => field.type === "indicator" && field.path === nestedPath;

function blobHash(bytes: Buffer) {
    return createHash("sha1").update(`blob ${bytes.byteLength}\0`).update(bytes).digest("hex");
}

function sha256(file: string) {
    return createHash("sha256").update(readFileSync(file)).digest("hex");
}

describe("Pinned Data API alert field manifest", () => {
    it("matches the OpenAPI hash and the paired SDK revision", () => {
        const pinnedSpecHash = sha256("openapi.json");

        expect(sdk.provenance.specSha256).toBe(pinnedSpecHash);

        expect(manifest.provenance.specSha256).toBe(pinnedSpecHash);

        expect(manifest.provenance.revision).toBe(sdk.provenance.revision);

        if (!("freeTrial" in OPERATIONS.getMe)) {
            // Until the coordinated cutover, the unmarked public inputs are the immutable 17.1 reference pair.
            expect(blobHash(readFileSync("alert-field-manifest.json"))).toBe("5af83461004a47a335f99198b2afec45ae6c9e7b");

            expect(pinnedSpecHash).toBe("6e585325e0dea33052aa09dc2285288511a5269af7ea98e8d25d069c2c7e04b6");

            expect(sha256("sdk-contract.json")).toBe("e2ea45281d81b8e7cd59c84410140863f10d3f2afda59440517953158e30a6d3");
        }
    });

    it("projects nested array paths without inventing fields in open parameter objects", () => {
        const hints = alertTypeFields(spec, manifest).indicator.fieldHints;

        expect(hints[nestedPath]).toEqual({ source: { endpoint: "/v1/catalog/indicators", lookup: "indicator" }, unit: null, vocabulary: "identifier" });

        expect(hints["condition.lhs.params.some_custom_parameter"]).toBeUndefined();
    });

    it("rejects a missing nested field and duplicate mappings", () => {
        const fields = manifest.fields.filter(field => !isNestedIndicator(field));

        expect(() => alertTypeFields(spec, { ...manifest, fields })).toThrow(`Missing alert field mapping indicator.${nestedPath}`);

        expect(() => alertTypeFields(spec, { ...manifest, fields: [...manifest.fields, ...manifest.fields.filter(isNestedIndicator)] }))
            .toThrow(`Duplicate alert field mapping indicator.${nestedPath}`);
    });

    it.each([
        { override: { kind: "free_form" }, problem: "Unsupported vocabulary or source for" },
        { override: { source: { endpoint: "/v1/alert-templates", lookup: "indicator" } }, problem: "Unsupported vocabulary or source for" },
        { override: { unit: "seconds" }, problem: "Unsupported unit for" },
        { override: { path: "condition.lhs.not_in_openapi" }, problem: "Unknown alert field mapping" },
    ])("rejects $problem with its type and path", ({ override, problem }) => {
        const fields = manifest.fields.map(field => isNestedIndicator(field) ? { ...field, ...override } : field);

        expect(() => alertTypeFields(spec, { ...manifest, fields })).toThrow(`${problem} indicator.${"path" in override ? override.path : nestedPath}`);
    });
});
