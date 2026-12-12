import assert from "node:assert/strict";
import { test } from "node:test";

import { canonical, hash, reviewChange, validateInput, validateManifest } from "./flow-corpus-audit.mjs";

const change = { afterHash: hash("after"), beforeHash: hash("before"), choice: "off", id: "cik|statement|period", inputHash: hash("input") };

const approval = { ...change, proof: "source-proof.json#coordinate", reason: "unknown provenance suppression", reviewer: "independent-review-receipt.json" };

const manifest = () => ({ baseSha: "a".repeat(40), candidateSha: "b".repeat(40), cells: Object.fromEntries(["as-reported", "standardized"].flatMap(basis => ["annual", "quarterly", "ytd", "ttm"].map(period => [`${basis}|${period}`, basis === "as-reported" && period === "annual" ? 1 : 0]))), ciks: ["320193"], complete: true, corpusHash: hash("corpus"), entries: [{ id: change.id, sha256: change.inputHash }], scopeEvidence: "frozen-roster-and-capture-receipt.json" });

test("canonical comparison preserves exact values, signs, null/zero transitions and array/relationship order", () => {
    assert.equal(canonical({ b: 2, a: 1 }), canonical({ a: 1, b: 2 }));

    for (const [before, after] of [[null, 0], [1, -1], [1, 1.00001], [["a", "b"], ["b", "a"]], [{ value: 1 }, { value: 1, unit: "USD" }]]) {
        assert.notEqual(canonical(before), canonical(after));
    }
});

test("every approval binds exact coordinate, choice, input, before and after plus review proof", () => {
    assert.equal(reviewChange(approval, change), true);

    for (const key of ["id", "choice", "inputHash", "beforeHash", "afterHash", "proof", "reason", "reviewer"]) {
        assert.equal(reviewChange({ ...approval, [key]: "" }, change), false, key);
    }

    assert.equal(reviewChange({ ...approval, id: "entire-metric-allowed" }, change), false);
});

test("missing/wrong statement keys and incomplete segments cannot masquerade as empty equal graphs", () => {
    const input = { basis: "as-reported", id: "test", row: { company: { cik: "320193" }, period: "annual", source: {}, statements: { income_statement: { facts: {} } } }, segments: [], segmentsComplete: true, statement: "income-statement" };

    assert.doesNotThrow(() => validateInput(input));

    assert.throws(() => validateInput({ ...input, row: { ...input.row, statements: { StatementsOfIncome: { facts: {} } } } }));

    assert.throws(() => validateInput({ ...input, segmentsComplete: false }));

    assert.notEqual(canonical(-0), canonical(0));

    assert.throws(() => canonical(Number.NaN));
});

test("incomplete/absent scope, empty roster and duplicate coordinate manifests fail closed", () => {
    assert.equal(validateManifest(manifest()).size, 1);

    for (const incomplete of [{}, { ...manifest(), complete: false }, { ...manifest(), scopeEvidence: "" }, { ...manifest(), entries: [] }, { ...manifest(), entries: [...manifest().entries, ...manifest().entries] }, { ...manifest(), corpusHash: "" }, { ...manifest(), entries: [{ id: "", sha256: change.inputHash }] }]) {
        assert.throws(() => validateManifest(incomplete));
    }
});
