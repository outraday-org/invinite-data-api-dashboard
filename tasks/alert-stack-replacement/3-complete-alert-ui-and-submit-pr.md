# Complete the missing alert UI and submit the replacement PR

> **Status: TODO**

## Goal

Integrate the missing #54 UI behavior into the newer editor with current contracts and open one verified replacement PR.

## Prerequisites

Tasks 1 and 2 have passed. Review #54's implementation and tests from `alert-dashboard-parity`, not by applying its branch wholesale.

## Current Behavior

The new local editor renders structured operands, handles presets and validates script IDs/inputs/plot slots. It does not expose a catalog-backed built-in indicator editor. Template cards do not show `equivalent_condition`, and many stored values in detail and script checklists show raw IDs. Alert detail deliberately links to its dedicated event list without fetching history itself.

## Desired Behavior

Catalog-driven built-in indicators, a read-only template condition preview, and user-facing labels arrive without undoing newer behavior or introducing automatic history requests.

## Requirements

1. In `alert-structured-value.tsx` and its editor wiring, reuse the existing dropdown and field infrastructure to select an indicator, its valid series and schema-typed parameters. Use the catalog only in the relevant open control. Apply dependent resets only on deliberate user changes; do not erase or reinterpret saved unknown indicators/series/parameters on mount. Keep values distinguishable when the catalog is empty, pending, partial or failed; offer explicit retry and preserve repair/clearing. Do not write defaults merely by displaying them. Preserve the newer draft/wire boundaries and reject malformed changes with current structured validation. Test keyboard operation, RSI crossing, indicator and series changes, existing unsupported selections and catalog failure.
2. Render `equivalent_condition` when supplied in `template-list.tsx` using the existing read-only structured rows, never raw request JSON. Do not invent a condition when the optional field is absent. Test the RSI evidence and an absent field. In `alert-detail-view.tsx`, reuse `catalog-labels.ts` and the producer-backed metadata to display known vocabulary and indicator names, including nested codes; retain the raw identifier fallback when a name cannot be verified or the catalog fails. Show manifest titles for script alert IDs only when they are available for the exact saved version; preserve the ID on the wire and fall back to it safely.
3. Keep the existing dedicated event-log link and no inline history requests (`alerts-parity.test.tsx`). Preserve the newer person picker, Form 144 custom relationships, stale source repair, event scope handling and script version selection. Update `CLAUDE.md` coverage and feature notes; remove no unrelated documentation.
4. Verify using API regeneration checks, lint, `tsc --noEmit`, full Vitest, production build and `pnpm run test:ssr:webhooks` after build. Verify the touched UI via representative mounted fixtures and, if locally available, a browser walkthrough with mocked/auth-safe data. Do not send live alerts or mutate production. Report any unmet verification explicitly rather than calling the branch merge-ready.
5. Review the final diff against a fresh `origin/main`: no secrets, older contract blobs, unrelated PR changes, unintended writes or historical implementation snapshots. Commit on the new branch, push that branch and create a replacement PR to `main` citing #50/#51/#52/#54, changes omitted on purpose and test evidence. Use the session attribution rules. Do not merge; leave all four predecessor drafts untouched until the replacement actually lands.

## Files to Create / Modify

| File | Action | Purpose |
|---|---|---|
| `src/components/alerts/alert-structured-value.tsx`, `src/components/alerts/alert-form-view.tsx` | Modify | Integrate accessible catalog controls and script ID labels. |
| `src/components/alerts/template-list.tsx`, `src/components/alerts/alert-detail-view.tsx` | Modify | Read-only structured preview and labels. |
| `src/lib/reference/catalog-labels.ts` | Extend if needed | Reuse existing reference cache and fallback labels. |
| `src/routes/-tests/alerts-form.test.tsx`, `src/routes/-tests/alerts-parity.test.tsx`, nearby template/condition tests | Add/modify | Mounted behavior and no-history regression checks. |
| `CLAUDE.md` | Modify | Document the read and real feature behavior. |

## Acceptance Criteria

- [ ] Indicator selection, compatible series and typed parameters work with empty, partial, denied, failed and unknown cases.
- [ ] Template equivalents and readable details are shown without changing wire values or opening event history.
- [ ] Generation, static checks, full test suite, build and SSR pass; any deferred acceptance is explicit in the PR.
- [ ] Replacement PR URL exists; original checkout and predecessor PRs remain untouched.
