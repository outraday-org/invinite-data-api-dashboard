# Adopt the released alert field manifest and indicator catalog

> **Status: implemented in PR #61; merge pending**

## Goal

Carry forward the useful API metadata from #50/#51 and expose `listIndicatorCatalog` to the editor without changing its Data API version or bypassing the server.

## Prerequisites

Task 1 is complete. Confirm the integration branch still pins the official 17.1 bundle (or stop and reconcile any deliberately newer upstream pin).

## Current Behavior

`alertTypeFields(spec)` in `scripts/alert-fields.mjs` derives control metadata from OpenAPI. The 17.1 ref already publishes an `alert-field-manifest.json`; it is not the blob from the draft. The generated `listIndicatorCatalog` operation exists but has no mounted caller.

## Desired Behavior

The generator consumes the corresponding published producer manifest, preserves existing alert metadata and validates supported vocabulary, sources and units. The indicator catalog is a typed, status-aware, paginated read available through the usual API client and inspector.

## Requirements

1. Copy `reference/alert-field-manifest.json` byte-for-byte from `data-sdk-v17.1.0` in the producer repository, using the immutable revision and checking its blob hash against the released GitHub ref (`5af83461004a47a335f99198b2afec45ae6c9e7b` at triage). Keep `openapi.json` and `sdk-contract.json` unchanged. Do not copy the candidate `787095cf28e73ff1a2a428e67a1489f97bcca3d4`.
2. Extend the existing generator and declarations, e.g. `alertTypeFields(spec, fieldManifest)`, to merge producer metadata by authoritative alert type and schema path. Keep UI control hints separate from shape and validation. Missing required producer entries, ambiguous duplicate paths, or unsupported explicit mappings fail with an actionable diagnostic; genuinely unmapped optional metadata remains absent. Use the existing schema walker for nested paths. Never replace current tier, credit, problem, or alert discriminator behavior. Preserve deterministic generation and check the diff for unexpected operations.
3. Implement `getIndicatorCatalog` via the existing POST `createServerFn` pattern for API-key input, with Zod for cursor/limit consistent with the operation. Send only declared upstream GET parameters and preserve a cancellation signal where supported. Derive response and row types from the generated operation. Use existing problem serialization, request recording and no-browser-direct-call constraints.
4. Add an enabled-only indicator catalog hook following `useEarningsInfinite` and the reference-query cache pattern, with a dedicated prefix such as `["v2", "catalog", "indicators"]` plus the existing API-key context. Cache only the answer under its own key; page by the server cursor and suppress repeated or malformed page tokens. Preserve loaded rows on a failed page and allow explicit retry. Support loading, success-empty, partial, denied, unavailable and stale cached states without misleading defaults or repeated error toasts. Do not fetch solely to preserve the value on a closed or unrelated editor.
5. Update the operation coverage row to reflect Task 3's planned caller only once it is mounted. Test provenance, deterministic regeneration, a planted missing-field and illegal mapping, request parameters, key boundaries, abort and denied/empty/failed-page behavior with mocked data.

## Files to Create / Modify

| File | Action | Purpose |
|---|---|---|
| `alert-field-manifest.json` | Create | Exact published consumer artifact. |
| `scripts/alert-fields.mjs`, `scripts/alert-fields.d.mts`, `scripts/generate-operations.mjs` | Modify | Parse and project bounded metadata. |
| `src/lib/api/operations.gen.ts` | Regenerate | Consumer operation and field metadata. |
| `src/lib/api/server-functions.ts`, `src/lib/api/queries.ts`, `src/lib/api/types.ts` | Modify or follow existing feature-module split | Authenticated, inspectable catalog read. |
| Adjacent generator and API tests | Modify/add | Prove release provenance and read semantics. |

## Acceptance Criteria

- [ ] Manifest source and hash verified; OpenAPI/SDK artifacts are byte-identical to current upstream.
- [ ] Regeneration changes only intentional projections and preserves search charging and gating.
- [ ] Catalog read is typed, validated, conditional, and bounded; paging and failure tests pass.
- [ ] Typecheck passes after regeneration.
