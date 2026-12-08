# Label matching metrics in Reference and Alerts

> **Status: Verified locally**

## Goal

Label matching metrics in Reference and Alerts.

## Prerequisites

Tasks 1–2.

## Current Behavior

The Mapping rules chip and alert event details can expose raw metric IDs.

## Desired Behavior

Display names explain known fields without changing their identities.

## Requirements

1. Use names in the Mapping rules chip, Fundamental metric picker and saved rules, and labeled alert event metric details. Keep ID search, raw payload and original unknown values. Existing errors and catalog gating do not change.

## Files to Create / Modify

`src/routes/catalog.tsx`, `src/components/alerts/alert-metric-picker.tsx`, `use-alert-detail-labels.ts`, `alert-events-view.tsx` and their tests.

## Acceptance Criteria

- Verify visible labels, exact URL/request values and unchanged raw payload.
