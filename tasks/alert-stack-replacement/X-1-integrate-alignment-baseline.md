# Integrate the newer alert alignment baseline

> **Status: implemented in PR #61; merge pending**

## Goal

Preserve the exact tracked and untracked alert alignment work in the existing local `main` and integrate it on a separate branch based on current GitHub `main`.

## Prerequisites

None. Read the README and recheck `git status --short --branch`, `git worktree list` and `origin/main` before acting.

## Current Behavior

At triage, the local tip was `1e7ea5a`, remote tip `6206705`, with 29 modified and 19 untracked paths. The two upstream paths changed in #60 did not overlap these local changes. Do not treat those counts or tips as permanent. The dirty tree is newer than the old PR stack, but it does not type-check.

## Desired Behavior

The new branch contains all intended local alignment changes, preserves remote changes and is clean under type checks. The original checkout, stashes and old PR branches remain intact.

## Requirements

1. Record the original branch tip and status. Snapshot tracked changes against that tip with a binary patch and record/copy only reviewed untracked source, fixtures and scripts to the session scratchpad. Never copy or stage ignored secrets, generated dependency directories, or unrelated work. If overlapping edits are found from a concurrently active session, keep the snapshot intact and investigate before integrating them.
2. Fetch the current `origin/main`; create a dedicated worktree and a new branch at that remote tip. Apply the snapshot to the dedicated worktree only. Use three-way reconciliation if needed, preserving current upstream behavior. Do not stash, checkout, reset, or restore files in the original worktree. Keep any unrelated new local edits out of the PR.
3. Fix reproduced TypeScript failures using the existing schema types. In `scripts.ts` narrow each JSON array member before accessing `slotId` or `symbol`; normalize manifest objects before passing them to a typed editor. In `alert-contract.ts` preserve all schema constraints while giving the generated schema an appropriate validated boundary type; do not strip nested `allOf`/`anyOf` or suppress the error with `any`. Use an explicit script version fixture type where `Map` inference picks one incompatible manifest shape, remove unused aliases, and use an anchored accessible-name matcher instead of unsupported `exact` in `getByRole` options. Reproduce the latter against clean `origin/main` to distinguish baseline defects from local ones.
4. Check the newer person picker, script input/plot repair, market and macro controls, filing scope, and newer #60 chart selector. No production API writes or deployment are part of validation. Prefer mocked fixtures and verify parser and serializer agree on boundaries.

## Files to Create / Modify

| File | Action | Purpose |
|---|---|---|
| Existing alignment paths from reviewed status | Integrate | Keep newer editor, fixtures and docs. |
| `src/lib/alerts/scripts.ts`, `src/lib/alerts/alert-contract.ts`, `src/lib/alerts/alert-form.test.ts` | Modify | Precise typing and regression fixtures. |
| `src/components/alerts/alert-structured-value.tsx`, `src/components/alerts/macro-condition-fields.tsx` | Modify | Type-safe render boundaries. |
| `src/routes/-tests/alerts-form.test.tsx` | Modify | Valid accessible-name matchers. |

## Acceptance Criteria

- [ ] Dedicated branch is based on current `origin/main` and includes #60 behavior.
- [ ] Original tracked/untracked alignment work, stashes and branch refs are unchanged.
- [ ] `pnpm exec tsc --noEmit` and focused alert, person picker and insider selector tests pass.
- [ ] No changes to the OpenAPI/SDK pin, API access, or costs.
