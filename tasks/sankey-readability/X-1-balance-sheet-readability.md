# Balance-sheet ordering and labels

> **Status: Complete**

## Goal

Remove the avoidable ribbon crossing in the reported Apple balance sheet and make the two similarly named securities lines distinguishable.

## Prerequisites

Base on current main, not the pre-round-2 checkout. Integrate any landed changes from statement-Sankey task 8 without relaxing their derived-period/per-share guards.

## Current Behavior

The existing Apple FY2026 Q4 as-reported fixture records `MarketableSecuritiesNoncurrent` at $80.213B under `AssetsNoncurrent` and `OtherAssetsCurrent` at $18.881B under `AssetsCurrent`. Both marketable-securities concepts carry the label Marketable securities. `layoutFlow` lets D3 order nodes automatically, which places these two ribbons in opposite order at the start and end of their common span.

## Desired Behavior

The current and non-current components follow the vertical order of their destination subtotals. The chart and its accessible equivalents make the two securities maturities explicit. Neither change alters the statement or API.

## Requirements

1. In `src/lib/financials/flow/layout.ts`, extend `layoutFlow` with a balance-sheet-only ordering policy, selected by the Flow view from its statement type. Keep a default path for all existing non-balance-sheet consumers to retain their positions. Use the existing automatic placement as the initial ordering and group eligible single-target components by their target's vertical order within the relevant column; preserve relative order within a group. Prefer the normal D3 path, heights and link-offset computation, not a second SVG path implementation. Do not compare widths to identify nodes, hardcode Apple, or force a global node sort across all three statements.
2. Define tie handling and fallback deterministically. For missing/unknown groups, multiple destinations, synthetic deduction nodes, center links, or empty columns, retain the existing safe behavior rather than fabricating a parent. Do not attempt to remove every crossing. Do not alter source/target identities, weights, currency, totals, values, coloring policy, or graph construction. Confirm neither node collisions nor off-canvas placement are introduced.
3. In the existing as-reported display-label projection (`src/lib/financials/flow/from-api.ts`), distinguish the repeated labels with current/non-current qualifiers using the exact standard concepts `MarketableSecuritiesCurrent` and `MarketableSecuritiesNoncurrent` in the balance-sheet scope. Do not append a redundant qualifier when the label already states its maturity. Preserve caller-provided label precedence and leave unrelated concepts unchanged. The SVG, tooltip, table and SVG-backed PNG should agree. Standardized facts continue to use their existing catalog labels.
4. Extend the pure layout harness with the Apple FY2026 Q4 as-reported balance-sheet fixture. Locate links by concept IDs, assert source and target assignments and widths stay unchanged, and assert the two affected ribbons' vertical ordering is consistent at both ends. Also check the $404.548B center link and negative AOCI placement on Apple, the standardized PNC residual, and no fabricated subtotal on NVDA as reported. Include targeted tests for both labels, including an already-qualified label. In `src/components/financials-flow/flow-diagram.test.tsx`, preserve non-balance-sheet SVG baselines and update only intentionally changed balance-sheet baselines. Preview the full Apple fixture in the actual chart at desktop and narrow width; ensure long labels retain the full text in the tooltip/table if truncated, and chart overflow stays inside its frame.
5. Keep empty/error/loading and no-calculation handling unchanged. This task adds no API, query, Zod schema, store, or new paid request.

## Files to Create / Modify

| File | Action | Purpose |
| --- | --- | --- |
| `src/lib/financials/flow/layout.ts` and `layout.test.ts` | Extend | Place balance-sheet groups and verify geometry and unchanged linkage. |
| `src/lib/financials/flow/from-api.ts` | Extend | Disambiguate statement labels by exact concept. |
| `src/components/financials-flow/flow-diagram.tsx` and `src/components/financials-pages/flow.tsx` | Extend | Select the layout policy only for a balance sheet. |
| `src/routes/-tests/flow.test.tsx` or nearby pure view-model suite | Extend | Protect display labels and unrelated statements. |

## Acceptance Criteria

- [x] The $80.213B ribbon ends at non-current assets and the $18.881B ribbon at current assets; they no longer cross each other in the Apple fixture.
- [x] The two marketable-securities nodes are distinguishable by maturity, including via full accessible labels and table view.
- [x] Graph facts and requests are unchanged; unaffected statements retain their previous layout. No newly overlapping nodes or broken paths in representative balance-sheet fixtures.
- [x] Focused Flow suites, TypeScript, lint and the production build pass; preview evidence is reported separately from automated checks.
