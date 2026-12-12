# Sankey readability

Make the Flow balance sheet easier to read without changing its accounting, and show segment controls only where they have a meaningful effect.

## Current State

`/$ticker/financials?layout=flow` uses the statement's calculated graph and D3's automatic ordering. In Apple FY2026 Q4, the $80.213B non-current marketable securities ribbon crosses the $18.881B other current assets ribbon, and Apple uses the same label for its current and non-current marketable securities. Cash Flow renders a disabled Off segment selector. The Balance Sheet `business` selection maps only to goodwill, but the menu currently calls it Business segments.

Baseline inspected: local `origin/main` at `0ce8773`, newer than the checked-out main. Recheck the latest main before implementation. The separate AAPL Geography work owns the Income Statement terminology and selected-period hint. The statement-Sankey task 8 work owns derived-period/per-share guards and catalog diagnosis. Coordinate if still in flight; integrate landed changes before editing shared files and preserve both behaviors.

## Target State

Balance-sheet component ribbons leading to different subtotals are ordered to avoid the reported crossing. The two marketable-securities labels distinguish current and non-current. The Balance Sheet advertises goodwill explicitly, and Cash Flow has no segment picker. Request parameters, fetched data, numeric values and accounting relationships stay unchanged.

## Architecture Decisions

| Decision | Rationale |
| --- | --- |
| Balance-sheet-only ordering | Keep other statements' layout behavior unchanged. |
| Presentation-only disambiguation by exact concept | Do not infer classification from USD amounts or rewrite filing/API facts. |
| Preserve `flowSegments` in the URL when switching statements | Cash Flow ignores it; switching back restores the selection without a new URL scheme. |
| Keep segment readiness and axis copy from the parallel change | This follow-up only narrows where the picker is offered and clarifies the Balance Sheet choice. |

## Dependency Graph

```text
1. Balance-sheet ordering and labels
   ↓ execution order (no code dependency)
2. Statement-specific segment controls
```

## Task Summary

| # | Task | Type | Dependencies | Complexity |
| --- | --- | --- | --- | --- |
| 1 | [Balance-sheet ordering and labels](./1-balance-sheet-readability.md) | Layout / presentation | None | Medium |
| 2 | [Statement-specific segment controls](./2-statement-specific-segments.md) | UI | None | Low |

## Code Reuse

| Existing code | Reuse |
| --- | --- |
| `src/lib/financials/flow/layout.ts` and `from-api.ts` | Extend the existing D3 layout and display-label projection. |
| `src/lib/financials/flow/flow-fixtures.ts` | Replay the existing real statement fixtures, including Apple. |
| `src/lib/financials/flow/segments.ts` and `src/components/financials-pages/flow.tsx` | Extend existing segment option generation and gate the existing `FilterField` and `FilterSelect`. |

## Deferred / Follow-Up Work

- Global crossing minimization, new segment families, API/schema changes and deployment are out of scope.
