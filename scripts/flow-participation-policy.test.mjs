import assert from "node:assert/strict";
import { test } from "node:test";

import { expectedPresentation, verifySnapshot } from "./review-flow-changes.mjs";

const term = (concept, weight = 1) => ({ concept, weight });

const fact = (value, quality = "reported", calculation) => ({
    ...(quality !== undefined ? { quality } : {}),
    value,
    ...(calculation ? { calculation } : {}),
});

function originalStages(rendered, { members = [], selectedMemberKeys = [] } = {}) {
    return {
        adapter: {
            flowCurrency: () => "USD",
            flowFactsOf: row => new Map(Object.entries(row.statements.income_statement.facts).map(([key, raw]) => [key, { key, label: key, value: raw.value, ...(raw.calculation ? { calculation: raw.calculation.map(part => ({ key: part.concept, weight: part.weight })) } : {}) }])),
            flowMembersOf: () => members,
            hasCalculation: facts => [...facts.values()].some(row => row.calculation?.length),
        },
        builder: { buildFlowGraph: () => rendered },
        members: {
            isStatementMember: node => selectedMemberKeys.includes(node.key),
            withStatementMembers: graph => ({
                ...graph,
                nodes: [...graph.nodes, ...selectedMemberKeys.map(key => ({ id: `member:${key}`, key, label: key, value: 50 }))],
            }),
        },
        segments: { flowSegmentId: () => null },
        specs: { flowSpecFor: (_basis, _statement, facts) => ({ bridges: {}, root: facts.has("Total") ? "Total" : [...facts.values()].find(row => row.calculation?.length)?.key ?? null }) },
    };
}

const input = (facts, memberFacts) => ({
    basis: "as-reported",
    row: { statements: { income_statement: { facts, ...(memberFacts ? { member_facts: memberFacts } : {}) } } },
    segments: [],
    statement: "income-statement",
});

const graph = (keys, facts = {}) => ({ links: keys.slice(1).map((key, index) => ({ source: key, target: keys[index], value: 100 })), nodes: keys.map(key => ({ id: key, key, label: key, value: facts[key]?.value ?? 100 })), notes: [] });

const scenarios = [
    { name: "zero descendant", facts: { Total: fact(100, "reported", [term("Revenue"), term("Zero")]), Revenue: fact(100), Zero: fact(0, "calculated", [term("Hidden")]), Hidden: fact(100, "estimated") }, drawn: ["Total", "Revenue"] },
    { name: "scaled descendant", facts: { Total: fact(100, "reported", [term("Subtotal", 2)]), Subtotal: fact(50, "reported", [term("Hidden")]), Hidden: fact(50, "calculated") }, drawn: ["Total", "Subtotal"] },
    { name: "depth-pruned descendant", facts: Object.fromEntries(Array.from({ length: 10 }, (_, index) => [index === 0 ? "Total" : `N${index}`, fact(100, index === 9 ? "estimated" : "reported", index < 9 ? [term(`N${index + 1}`)] : undefined)])), drawn: ["Total", ...Array.from({ length: 8 }, (_, index) => `N${index + 1}`)] },
];

for (const scenario of scenarios) {
    test(`independent original renderer participation preserves ${scenario.name}; old over-suppression mutation fails`, () => {
        const source = input(scenario.facts);

        const stages = originalStages(graph(scenario.drawn, scenario.facts));

        const expected = expectedPresentation(source, "off", stages, () => false);

        assert.equal(expected.state, "graph");

        assert.equal(expected.witness.every(row => row.quality === "reported"), true);

        const after = {
            ...expected,
            facts: [...stages.adapter.flowFactsOf(source.row).values()].map(row => ({ ...row, quality: scenario.facts[row.key].quality })),
            members: [],
        };

        const before = { ...after, facts: after.facts.map(({ quality: _quality, ...rest }) => rest) };

        assert.deepEqual(verifySnapshot(source, before, after, expected), []);

        const mutation = { ...after, graph: { links: [], nodes: [], notes: [] }, reason: "calculated", state: "totals-only", totals: [after.facts.find(row => row.key === "Total")] };

        assert.ok(verifySnapshot(source, before, mutation, expected).includes("unexpected presentation state"));
    });
}

for (const [quality, reason] of [["calculated", "calculated"], ["estimated", "estimated"], [null, "unknown"], [undefined, "unknown"]]) {
    test(`drawn transitive ${String(quality)} participant suppresses with reason ${reason}`, () => {
        const leaf = quality === undefined ? { value: 100 } : fact(100, quality);

        const source = input({ Total: fact(100, "reported", [term("Subtotal")]), Subtotal: fact(100, "reported", [term("Leaf")]), Leaf: leaf });

        const expected = expectedPresentation(source, "off", originalStages(graph(["Total", "Subtotal", "Leaf"])), () => false);

        assert.equal(expected.state, "totals-only");

        assert.equal(expected.reason, reason);
    });
}

test("mixed non-reported quality follows precedence: estimated > calculated > unknown", () => {
    const calcAndEst = input({ Total: fact(100, "reported", [term("Subtotal")]), Subtotal: fact(100, "calculated", [term("Leaf")]), Leaf: fact(100, "estimated") });

    assert.equal(expectedPresentation(calcAndEst, "off", originalStages(graph(["Total", "Subtotal", "Leaf"])), () => false).reason, "estimated");

    const calcAndNull = input({ Total: fact(100, "reported", [term("Subtotal")]), Subtotal: fact(100, "calculated", [term("Leaf")]), Leaf: fact(100, null) });

    assert.equal(expectedPresentation(calcAndNull, "off", originalStages(graph(["Total", "Subtotal", "Leaf"])), () => false).reason, "calculated");
});

test("selected printed member quality suppresses for calculated, estimated and null; reported draws", () => {
    const facts = { Total: fact(100, "reported", [term("Revenue")]), Revenue: fact(100, "reported") };

    const rawMember = quality => ({ axis: "ProductAxis", concept: "Revenue", key: "Revenue|Product", label: "Product", member: "Product", ...(quality !== undefined ? { quality } : {}), value: 100 });

    for (const [quality, state, reason] of [["reported", "graph", undefined], ["calculated", "totals-only", "calculated"], ["estimated", "totals-only", "estimated"], [null, "totals-only", "unknown"]]) {
        const source = input(facts, [rawMember(quality)]);

        const stages = originalStages(graph(["Total", "Revenue"]), { members: [{ axis: "ProductAxis", concept: "Revenue", key: "Revenue|Product", label: "Product", member: "Product", value: 100 }], selectedMemberKeys: ["Revenue|Product"] });

        const expected = expectedPresentation(source, "off", stages, () => false);

        assert.equal(expected.state, state);

        assert.equal(expected.reason, reason);
    }
});

test("count-only EPS fallback is independently rejected without classifying counts as per-share", () => {
    const source = input({ EarningsPerShareBasic: { ...fact(2, "reported", [term("WeightedAverageNumberOfSharesOutstandingBasic")]), unit: "usdPerShare" }, WeightedAverageNumberOfSharesOutstandingBasic: { ...fact(100, "reported", [term("BasicCount")]), unit: "shares" }, BasicCount: { ...fact(100, "reported"), unit: "shares" } });

    const expected = expectedPresentation(source, "off", originalStages(graph(["WeightedAverageNumberOfSharesOutstandingBasic", "BasicCount"])), key => key === "EarningsPerShareBasic");

    assert.equal(expected.state, "no-monetary");

    assert.deepEqual(expected.roots, []);
});
