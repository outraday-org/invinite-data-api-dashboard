import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

import { canonical, hash, loadFlowEvaluator } from "./flow-corpus-audit.mjs";
import { geometryOf, verifyValues } from "./verify-flow-display.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function example(value = 12) {
    const source = { id: "source", value, kind: "source", x0: 1, x1: 2, y0: 3, y1: 4 };
    const target = { id: "target", value: 12, kind: "total", x0: 5, x1: 6, y0: 7, y1: 8 };
    const link = { index: 0, source, target, value: 12, width: 3, path: "M1,3C2,4,5,7,6,8" };
    source.sourceLinks = [link];
    source.targetLinks = [];
    target.sourceLinks = [];
    target.targetLinks = [link];
    return { width: 1000, height: 560, columns: 2, nodes: [source, target], links: [{ ...link }] };
}

test("geometry retains all fields and cyclic reference identity, excluding ONLY node.value", () => {
    assert.equal(canonical(geometryOf(example(12))), canonical(geometryOf(example(-12))));
    const original = canonical(geometryOf(example()));
    for (const mutate of [
        (layout) => { layout.nodes[0].x0 += 1; },
        (layout) => { layout.nodes[0].kind = "loss"; },
        (layout) => { layout.links[0].width += 1; },
        (layout) => { layout.links[0].path += "Z"; },
        (layout) => { layout.links[0].value += 1; },
        (layout) => { layout.nodes[0].sourceLinks[0].width += 1; },
        (layout) => { layout.nodes[0].futureField = "preserved"; },
    ]) {
        const changed = example();
        mutate(changed);
        assert.notEqual(canonical(geometryOf(changed)), original);
    }
});

test("independent delivered graph oracle rejects still-inflated values and changed previously-correct values", () => {
    const graph = { nodes: [{ id: "source", value: -12 }, { id: "target", value: 12 }] };
    const result = verifyValues(graph, example(20), example(-12));
    assert.deepEqual(result, { changed: [{ id: "source", before: 20, after: -12 }], correct: 1 });
    assert.throws(() => verifyValues(graph, example(20), example(20)), /Candidate display differs/);
    const changedCorrect = example(-12);
    changedCorrect.nodes[1].value = 13;
    assert.throws(() => verifyValues(graph, example(-12), changedCorrect), /Candidate display differs/);
    assert.throws(() => verifyValues(graph, null, example(-12)), /Layout eligibility/);
});

test("authentic frozen MSFT FY2026 Q2 has 665.302B assets and exactly FOUR current-asset terms, not four total-asset terms", async () => {
    const fixture = JSON.parse(await readFile(new URL("./fixtures/fu3685-msft-2026-q2-frozen.json", import.meta.url)));
    const { occurrence, capture } = fixture;
    assert.equal(capture.source_line_1based, 44943);
    assert.equal(capture.source_file_sha256, "f86d88898784064c43515c68c7987fb7f68599a87d92df3f9bc92017c7de86a6");
    // Re-encoding this complete unmodified occurrence reproduces the captured JSONL bytes, without its newline.
    assert.equal(hash(JSON.stringify(occurrence)), capture.source_line_sha256);
    assert.equal(capture.source_line_sha256, "2c50a56bf206977fd41ced808888fd473f3ef9fc329a8738591c493d9d8b4150");
    assert.equal(occurrence.cik, "789019");
    assert.equal(occurrence.basis, "as_reported");
    assert.equal(occurrence.row.fiscal_year, 2026);
    assert.equal(occurrence.row.fiscal_quarter, 2);
    assert.equal(occurrence.row.source.accession, "0001193125-26-027207");
    assert.equal(occurrence.row.source.form, "10-Q");
    const facts = occurrence.row.statements.balance_sheet.facts;
    assert.equal(facts.Assets.value, 665302000000);
    assert.equal(facts.Assets.calculation.length, 7);
    assert.deepEqual(facts.AssetsCurrent.calculation, [
        { concept: "CashCashEquivalentsAndShortTermInvestments", weight: 1 },
        { concept: "AccountsReceivableNetCurrent", weight: 1 },
        { concept: "InventoryNet", weight: 1 },
        { concept: "OtherAssetsCurrent", weight: 1 },
    ]);
    const evaluator = await loadFlowEvaluator(root);
    const server = await createServer({ configFile: false, logLevel: "error", root, resolve: { alias: { "@": resolve(root, "src") } }, server: { middlewareMode: true, hmr: false, watch: null } });
    try {
        const layout = await server.ssrLoadModule(resolve(root, "src/lib/financials/flow/layout.ts"));
        const format = await server.ssrLoadModule(resolve(root, "src/lib/financials/flow/format.ts"));
        const input = { ...occurrence, basis: "as-reported", statement: "balance-sheet", segments: [] };
        const sourceHash = hash(canonical(input));
        const snapshot = evaluator.snapshot(input, "off");
        const assets = snapshot.graph.nodes.find(node => node.key === "Assets");
        assert.ok(assets);
        assert.equal(assets.value, 665302000000);
        for (const width of [320, 1000, 1600]) {
            const placed = layout.layoutFlow(snapshot.graph, width, layout.flowHeight(snapshot.graph), input.statement);
            assert.ok(placed);
            verifyValues(snapshot.graph, placed, placed);
            assert.equal(placed.nodes.find(node => node.id === assets.id).value, 665302000000);
            assert.equal(format.formatFlowAmount(assets.value, snapshot.currency), "665,302,000,000");
            assert.equal(snapshot.currency, "", "Frozen as-reported capture does not assert a currency");
        }
        assert.equal(hash(canonical(input)), sourceHash);
    }
    finally {
        await evaluator.close();
        await server.close();
    }
});
