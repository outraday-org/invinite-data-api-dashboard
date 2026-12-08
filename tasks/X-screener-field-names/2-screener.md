# Label Screen, Matrix and Catalog

> **Status: Verified locally**

## Goal

Label Screen, Matrix and Catalog.

## Prerequisites

Task 1.

## Current Behavior

The pickers and result headers show IDs; Catalog has no Name column.

## Desired Behavior

Display names explain known fields without changing their identities.

## Requirements

1. Set `label` from the lookup and retain `value: key`. Cover every filter, Columns, Metrics and both result tables. Add Name after Field. Preserve stalled or unavailable choices for repair and keep catalog/error/loading/pagination behavior unchanged.

## Files to Create / Modify

`src/components/screen/screen-view.tsx`, `src/routes/-tests/screen-view.test.tsx`.

## Acceptance Criteria

- Mounted tests verify both tabs and Catalog; requests preserve raw IDs and do not increase.
