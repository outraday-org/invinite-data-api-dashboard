import assert from "node:assert/strict";
import { test } from "node:test";

import { exposedUnitOnlyConcepts } from "./flow-corpus-audit.mjs";
import { normalizedStatement } from "./prepare-flow-corpus.mjs";
import { verifySnapshot } from "./review-flow-changes.mjs";

const input = () => ({ row: { statements: { income_statement: { facts: { Total: { derived: false, value: 10 } } } } }, statement: "income-statement" });

const before = () => ({ asOfSourceText: "source", currency: "USD", facts: [{ key: "Total", label: "Total", value: 10 }], graph: { links: [], nodes: [], notes: [] }, members: [], period: { period: "annual" }, requestActive: false, roots: ["Total"], segmentStatus: "inactive", source: { accession: "source" }, sourceText: "source", state: "no-calculation" });

const after = () => ({ ...before(), facts: [{ ...before().facts[0], derived: false }] });

test("only source-backed provenance metadata may be added without changing any financial field", () => {
    assert.deepEqual(verifySnapshot(input(), before(), after(), after()), []);

    for (const change of [{ value: 20 }, { value: -10 }, { label: "Different" }, { calculation: [{ key: "Other", weight: -1 }] }]) {
        const candidate = after();

        candidate.facts[0] = { ...candidate.facts[0], ...change };

        assert.ok(verifySnapshot(input(), before(), candidate, after()).length > 0);
    }

    const falseProvenance = after();

    falseProvenance.facts[0].derived = true;

    assert.ok(verifySnapshot(input(), before(), falseProvenance, after()).includes("provenance/unit not source-backed: Total"));
});

test("unexplained graph/root/request/source changes never become approved suppression", () => {
    for (const change of [{ graph: { links: [], nodes: [{ id: "fake", value: 20 }], notes: [] } }, { roots: ["Other"] }, { requestActive: true }, { sourceText: "different source" }, { asOfSourceText: "different historical source" }]) {
        assert.ok(verifySnapshot(input(), before(), { ...after(), ...change }, after()).length > 0);
    }
});

test("preparation preserves actual source fact insertion order and never changes provenance or values", () => {
    const row = { statements: { income_statement: { facts: { Z: { derived: true, value: 10 }, A: { derived: false, value: 10 } } } } };

    const normalized = normalizedStatement({ basis: "as_reported", row, statement: "income_statement", statement_id: 7 });

    assert.equal(normalized.row, row);

    assert.deepEqual(Object.keys(normalized.row.statements.income_statement.facts), ["Z", "A"]);

    assert.equal(normalized.id, "statement:7");

    assert.equal(normalized.segmentsScope, "off-only-no-segment-request");

    assert.throws(() => normalizedStatement({ basis: "other", row, statement: "income_statement", statement_id: 7 }));
});

test("source-unit-only audit intersects actual roots and selected members, not every unused concept", () => {
    const snapshot = { graph: { nodes: [{ key: "Revenue|a=m", member: { axis: "a", member: "m" } }] }, members: [{ concept: "Revenue", key: "Revenue|a=m" }], roots: ["Total"] };

    assert.deepEqual(exposedUnitOnlyConcepts(snapshot, new Set(["Unused"])), []);

    assert.deepEqual(exposedUnitOnlyConcepts(snapshot, new Set(["Revenue", "Total"])), [{ concept: "Total", key: "Total", location: "root" }, { concept: "Revenue", key: "Revenue|a=m", location: "member-node" }]);
});
