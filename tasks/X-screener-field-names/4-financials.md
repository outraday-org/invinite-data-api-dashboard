# Unify matching metric names in Financials

> **Status: Verified locally**

## Goal

Unify matching metric names in Financials.

## Prerequisites

Tasks 1–3.

## Current Behavior

Some financial views derive labels from metric IDs.

## Desired Behavior

Display names explain known fields without changing their identities.

## Requirements

1. Use known canonical names in standardized tables, ratios, growth, CAGR, segment pickers/tables, charts and explanations where those views derive labels. Keep supplied financial titles and unknown fallbacks. Do not relabel XBRL concepts or change queries or exports. Run regression checks and responsive inspection.

## Files to Create / Modify

`src/lib/financials/`, `src/components/financials-pages/`, `src/components/financials-presentation/` and their existing tests.

## Acceptance Criteria

- Focused and full tests, lint, type check and production build; review narrow Screen/Matrix/Catalog with fixtures.
