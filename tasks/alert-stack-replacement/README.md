# Replace the dashboard alert parity stack

Deliver one reviewed replacement PR for #50, #51, #52, and #54 without changing the existing main checkout's alert work or regressing the Data API contract.

## Current State

`origin/main` pins Data API 17.1 and includes the insider chart selector fix in #60. The old draft stack targets 16.0 and conflicts at its base. The local `main` contains newer, uncommitted Alert Editor Alignment work, including the named person picker; it is not the GitHub baseline. An isolated copy of that work combined with `origin/main` passed 449 targeted tests but failed TypeScript checks. The old stack passed 304 targeted tests in isolation, not integrated against `origin/main`.

## Target State

The replacement branch starts from current `origin/main`, preserves the newer local alert editor behavior, and uses the published 17.1 producer manifest with the existing schema generator. The editor reads the typed indicator catalog through the authenticated server functions. Templates render equivalent conditions and alert details show human-readable names. The dedicated event log remains the only event-list surface for alert details. Open one replacement PR after verification; do not merge it or close its predecessors here.

## Architecture Decisions

| Decision | Rationale |
|---|---|
| New branch and separate worktree | Preserve the dirty local checkout, stashes, and all old branches. |
| Preserve the 17.1 OpenAPI/SDK pair | Do not transplant older generated operations, prices, or entitlement behavior. |
| Port behavior rather than replay the stacked commits | Newer alignment code owns people, scripts, filing, macro, and market-event controls. |
| Manifest validation and mounted behavior tests | Avoid carrying forward a static census as proof of live user behavior. |
| Keep existing detail-to-event-log link | No new per-alert history requests or pagination on detail. |

## Dependency Graph

```text
1. Preserve and integrate local alignment work
   ↓
2. Adopt the 17.1 alert field manifest and indicator catalog transport
   ↓
3. Port the missing UI behavior and open the replacement PR
```

## Task Summary

| # | Task | Type | Dependencies | Complexity |
|---|---|---|---|---|
| 1 | [Integrate alignment baseline](1-integrate-alignment-baseline.md) | Git / quality | None | Medium |
| 2 | [Adopt manifest and catalog data layer](2-adopt-manifest-and-catalog.md) | Contract / API | 1 | Medium |
| 3 | [Complete alert UI and submit PR](3-complete-alert-ui-and-submit-pr.md) | UI / release validation | 2 | High |

## Code Reuse

| Code | Use |
|---|---|
| `scripts/alert-fields.mjs`, `scripts/generate-operations.mjs` | Extend existing consumer generator; preserve its schema validation. |
| `src/lib/api/client.server.ts`, `src/lib/api/queries.ts` | Existing authenticated request recording and paged query semantics. |
| `src/components/alerts/alert-structured-value.tsx`, `src/components/alerts/alert-form-view.tsx` | Extend newer editor, not the old stack layout. |
| `src/components/ui/dropdown-select.tsx`, `src/components/ui/request-error-state.tsx` | Existing accessible selection and failure primitives. |
| `src/lib/reference/catalog-labels.ts`, `src/components/alerts/alert-detail-view.tsx`, `src/components/alerts/template-list.tsx` | Reuse labels and existing read surfaces. |

## Deferred / Follow-Up Work

- After the replacement PR actually merges, close #50, #51, #52, and #54 with a pointer to the replacement. Do not remove branches or worktrees as part of this task.
- Inline alert history and any unrelated broader cross-surface parity work are out of scope.
