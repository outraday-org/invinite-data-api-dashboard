import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// The alert-only export has its own fingerprint and does not repin the released OpenAPI/SDK pair.
const args = process.argv.slice(2);
const check = args.includes("--check");
const source = args.find(arg => !arg.startsWith("--"));
const pin = new URL("../filing-form-selection.json", import.meta.url);
const bytes = readFileSync(source === undefined ? pin : resolve(source));
const artifact = JSON.parse(bytes.toString("utf8"));
const digest = content => createHash("sha256").update(content).digest("hex");
const { revision, fingerprint, ...provenance } = artifact.provenance ?? {};
if (
    artifact.schemaVersion !== 1
    || !artifact.classifier
    || provenance.repository !== "https://github.com/outraday-org/invinite-data-api"
    || !/^[a-f0-9]{40}$/u.test(revision)
    || digest(JSON.stringify({ ...artifact, provenance })) !== fingerprint
) throw new Error("Invalid Data API filing selector reference");

for (const [path, content] of [
    ["src/alerts/rules/filingFormSelection.ts", artifact.selectorSource],
    ["src/alerts/rules/filingFormSelection.fixtures.json", artifact.fixtureSource],
]) {
    if (typeof content !== "string" || digest(content) !== provenance.sourceHashes?.[path])
        throw new Error(`Corrupt filing selector source: ${path}`);
}

const targets = [
    [pin, bytes.toString("utf8")],
    [new URL("../src/lib/alerts/filing-form-selection.gen.ts", import.meta.url),
        `// Generated from the Data API's alert-only filing selector pin; do not edit.\n${artifact.selectorSource}\n`
        + `export const FILING_FORM_CLASSIFIER_FACTS = ${JSON.stringify(artifact.classifier, null, 4)} as const;\n\n`
        + "export const { filingFormTypeToCategory, filingFormMatchesSelectors, filingSelectionConflict } =\n"
        + "    createFilingFormClassifier(FILING_FORM_CLASSIFIER_FACTS);\n"],
    [new URL("../src/lib/alerts/filingFormSelection.fixtures.json", import.meta.url), artifact.fixtureSource],
];
for (const [target, content] of targets) {
    if (check) {
        if (readFileSync(target, "utf8") !== content) throw new Error(`Stale filing selector: ${target.pathname}`);
    }
    else writeFileSync(target, content);
}
