# Statement-specific segment controls

> **Status: Complete**

## Goal

Name the Balance Sheet's only segment breakdown explicitly and remove the inert picker from Cash Flow.

## Prerequisites

Run after task 1 in the task list order. Integrate the landed segment-copy work before changing overlapping UI and tests; preserve its Income Statement labels, explanations and selected-period states.

## Current Behavior

`flowSegmentOptions(statement)` offers Off plus supported options. `flowSegmentId` returns `seg_goodwill_business_segment` for the Balance Sheet business choice and null for every Cash Flow choice. `FlowFinancials` always renders a `FilterField` and includes any URL segment choice in the filter count, even when it does not apply.

## Desired Behavior

The Balance Sheet offers Off and Goodwill by business segment. Cash Flow shows no segment selector or segment-specific notice, even when reached with a stale `flowSegments` query; As of and From filing stay visible. The Income Statement keeps its axis choices and the copy from the parallel AAPL Geography change.

## Requirements

1. In `flowSegmentOptions`, preserve existing wire IDs and override only the Balance Sheet business option's displayed label, reusing the existing family label. Off stays the default. Do not globally rename the `business` option.
2. In `FlowFinancials`, derive picker visibility from `segmentOptions.length > 1` and render the existing field and any associated help only when true. Keep `useFlowSegments` in the same hook order; its existing `flowSegmentId` guard must prevent Cash Flow requests regardless of the URL. No new request or state store.
3. Count only applicable segment choices as active. Do not auto-rewrite the URL when the statement changes; a previous choice remains available when returning to its statement. Reset clears applicable filters, leaving a hidden/unsupported segment choice alone. No-op switching and normalization of unrelated URL params must stay unchanged.
4. Keep supported-period and query-state behavior: goodwill is a period-end metric, so only quarterly and annual selections can request it, and only with a drawn period. Preserve distinctions among loading, failed, unavailable and incomplete segment responses, including the other session's near-filter notice. Auth and network failures retain the existing segment error UI, not an empty success state. No change to generated types, RPC validation, React Query keys, or SSR/hydration contract.

## Files to Create / Modify

| File | Action | Purpose |
| --- | --- | --- |
| `src/lib/financials/flow/segments.ts` | Modify | Use the correct statement-specific display label. |
| `src/components/financials-pages/flow.tsx` | Modify | Gate the picker, help and effective filter state. |
| `src/lib/financials/flow/segments.test.ts` | Extend | Check option labels and unchanged family IDs. |
| `src/routes/-tests/flow.test.tsx` | Extend | Exercise mounted picker, URL, and request behavior. |

## Acceptance Criteria

- [x] Balance Sheet menu shows only Off and Goodwill by business segment, with the established goodwill query when active. Annual/quarterly gating holds.
- [x] Cash Flow has no Segment inputs control, misleading notice or active segment filter count; no segment request even with `flowSegments=business`. Point-in-time controls still render.
- [x] Switching back restores a valid saved choice, and Income Statement keeps the parallel change's copy, distinct axes and availability feedback.
- [x] Targeted segment and Flow route tests, TypeScript, lint and production build pass; no generated contract or request changes.
