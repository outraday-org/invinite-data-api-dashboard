import assert from "node:assert/strict";
import { test } from "node:test";

import { expectedPresentation, verifySnapshot } from "./review-flow-changes.mjs";

const term = (concept, weight = 1) => ({ concept, weight });

const fact = (value, derived = false, calculation) => ({ derived, value, ...(calculation ? { calculation } : {}) });

function originalStages(rendered) {
    return {
        adapter: {
            flowCurrency: () => "USD",
            flowFactsOf: row => new Map(Object.entries(row.statements.income_statement.facts).map(([key, raw]) => [key, { key, label: key, value: raw.value, ...(raw.calculation ? { calculation: raw.calculation.map(part => ({ key: part.concept, weight: part.weight })) } : {}) }])),
            flowMembersOf: () => [],
            hasCalculation: facts => [...facts.values()].some(row => row.calculation?.length),
        },
        builder: { buildFlowGraph: () => rendered },
        members: { isStatementMember: () => false, withStatementMembers: graph => graph },
        segments: { flowSegmentId: () => null },
        specs: { flowSpecFor: (_basis, _statement, facts) => ({ bridges: {}, root: facts.has("Total") ? "Total" : [...facts.values()].find(row => row.calculation?.length)?.key ?? null }) },
    };
}

const input = facts => ({ basis: "as-reported", row: { statements: { income_statement: { facts } } }, segments: [], statement: "income-statement" });

const graph = (keys, facts = {}) => ({ links: keys.slice(1).map((key, index) => ({ source: key, target: keys[index], value: 100 })), nodes: keys.map(key => ({ id: key, key, label: key, value: facts[key]?.value ?? 100 })), notes: [] });

const scenarios = [
    { name: "zero descendant", facts: { Total: fact(100, false, [term("Revenue"), term("Zero")]), Revenue: fact(100), Zero: fact(0, true, [term("Hidden")]), Hidden: fact(100, true) }, drawn: ["Total", "Revenue"] },
    { name: "scaled descendant", facts: { Total: fact(100, false, [term("Subtotal", 2)]), Subtotal: fact(50, false, [term("Hidden")]), Hidden: fact(50, true) }, drawn: ["Total", "Subtotal"] },
    { name: "depth-pruned descendant", facts: Object.fromEntries(Array.from({ length: 10 }, (_, index) => [index === 0 ? "Total" : `N${index}`, fact(100, index === 9, index < 9 ? [term(`N${index + 1}`)] : undefined)])), drawn: ["Total", ...Array.from({ length: 8 }, (_, index) => `N${index + 1}`)] },
];

for (const scenario of scenarios) {
    test(`independent original renderer participation preserves ${scenario.name}; old over-suppression mutation fails`, () => {
        const source = input(scenario.facts);

        const stages = originalStages(graph(scenario.drawn, scenario.facts));

        const expected = expectedPresentation(source, "off", stages, () => false);

        assert.equal(expected.state, "graph");

        assert.equal(expected.witness.some(row => row.derived === true), false);

        const after = {
            ...expected,
            facts: [...stages.adapter.flowFactsOf(source.row).values()].map(row => ({ ...row, derived: scenario.facts[row.key].derived })),
            members: [],
        };

        const before = { ...after, facts: after.facts.map(({ derived: _derived, ...rest }) => rest) };

        assert.deepEqual(verifySnapshot(source, before, after, expected), []);

        const mutation = { ...after, graph: { links: [], nodes: [], notes: [] }, reason: "derived", state: "totals-only", totals: [after.facts.find(row => row.key === "Total")] };

        assert.ok(verifySnapshot(source, before, mutation, expected).includes("unexpected presentation state"));
    });
}

test("drawn transitive derived participant remains a positive suppression control", () => {
    const source = input({ Total: fact(100, false, [term("Subtotal")]), Subtotal: fact(100, false, [term("Derived")]), Derived: fact(100, true) });

    const expected = expectedPresentation(source, "off", originalStages(graph(["Total", "Subtotal", "Derived"])), () => false);

    assert.equal(expected.state, "totals-only");

    assert.equal(expected.reason, "derived");
});

test("count-only EPS fallback is independently rejected without classifying counts as per-share", () => {
    const source = input({ EarningsPerShareBasic: { ...fact(2, false, [term("WeightedAverageNumberOfSharesOutstandingBasic")]), unit: "usdPerShare" }, WeightedAverageNumberOfSharesOutstandingBasic: { ...fact(100, false, [term("BasicCount")]), unit: "shares" }, BasicCount: { ...fact(100), unit: "shares" } });

    const expected = expectedPresentation(source, "off", originalStages(graph(["WeightedAverageNumberOfSharesOutstandingBasic", "BasicCount"])), key => key === "EarningsPerShareBasic");

    assert.equal(expected.state, "no-monetary");

    assert.deepEqual(expected.roots, []);
});
