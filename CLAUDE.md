# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
pnpm run dev          # Start dev server at http://127.0.0.1:43127 (strict port)
pnpm run build        # Production build
pnpm run test:ssr:approval # After build: the anti-framing / no-referrer / noindex headers of /approve/* from the production SSR entry
pnpm run test:ssr:webhooks # After build: actual production SSR HTTP checks for webhook types and catalog groups
pnpm run test         # Run tests (vitest; vitest.config.ts, node env, src/**/*.test.ts + *.test.tsx — a component test starts with `// @vitest-environment jsdom`; kept apart from the Netlify / Start plugins of vite.config.ts)
pnpm run lint         # Run ESLint
pnpm run check        # Run ESLint --fix && tsc --noEmit (rewrites files; generated API files are ignored by ESLint)
pnpm run generate:api # Regenerate API types (schema.d.ts) and the operations table (operations.gen.ts) from openapi.json
```

## Architecture

This is a TanStack Start (React SSR) dashboard for the Invinite financial data API. It uses file-based routing with TanStack Router and server functions for API calls.

### API Layer (`src/lib/api/`)

- **openapi.json**: the pinned data API spec, adopted from the API's versioned `reference/openapi.json` (see "Data contract ownership"). **Current pin: Data API 22.7.0** (`FINANCIAL_CONTRACT_PIN` `22.7.0:f67c09927dc5bc25`, live 2027-01-02, tag `deploy/22.7.0`): a search hit found by a former name says so (`matched_former`). **Before: Data API 22.6.0** (`FINANCIAL_CONTRACT_PIN` `22.6.0:d9c106e24533e54b`, live 2027-01-02, tag `deploy/22.6.0`): a `q` search of instruments, companies and funds comes best match first, and the three search boxes show it in that order. **Before: Data API 22.5.0** (`FINANCIAL_CONTRACT_PIN` `22.5.0:30fab224279ec8fd`, live 2027-01-02, tag `deploy/22.5.0`): insider trade rows carry `trade_id`; the trading-history chart counts a trade that several owners report once. **Previous pin: Data API 22.4.0** (`FINANCIAL_CONTRACT_PIN` `22.4.0:c103210f0b463a21`, live 2027-01-02, tag `deploy/22.4.0`): insider trade rows carry `share_class`; the trading-history chart plots one class at a time and never counts an option, warrant or convertible as shares. **Previous pin: Data API 22.3.0** (tag `deploy/22.3.0`): past-day Screen. A field is offered for a date by its catalog entry's `past_day` (since API 22.3.0; without it only financial statement and debt fields), `price_as_of` / `history_fidelity` / `history_gaps` are shown, and `meta.coverage.left_out` is counted in the notice. **Previous candidate pin: Data API 22.0.0** (`FINANCIAL_CONTRACT_PIN` `22.0.0:72a94696398c4217`, not yet released): a hard cut. Statement values carry `quality` only (null = unproven; proofs: `getFact` and `formula`); events carry `time_status` (`date_only` / `expected` = "may change" / `confirmed`); insider rows carry `kind` (`purchase` and `sale` are the market trades; the insider page filters with `?txn=`); no version pins (documents are `/v1/filings/{accession}/documents/{name}`, the newest is read; transcripts, Positions and alert updates send no version or snapshot). **Previous pin: Data API 15.3.0** (`data-sdk-v15.3.0`, API `d14dff20de71f7dc9e05bb15b25131c95d13dc53`, spec SHA-256 `e93223dd0c0050afe312b164b554462657a999463289bb6fe3280befaf332ab7`, SDK manifest SHA-256 `b2b4e25cadc8d1c66f4b6f801e470c6038141441ddeb41339c584014d00ec9f6`): the three Insider Positions reads. Previous pin: **Data API 15.2.0** (`data-sdk-v15.2.0`, API `4520d90f196463da38ec7285d02018ab0623f39d`, Fly v229, spec SHA-256 `0d95fcbf465f5231c3d8c19a43c87283a0aa8fc234926876a4bbe21402113eb2`, SDK manifest SHA-256 `0dca0d28b6f827566fbad42f724bece7682246f425565e6d768f15b90e4fc1b4`): the Screener (`screenCompanies`, `listMetricsMatrix`, `listScreenFields`; the PRO `/screen` page with its Screen, Matrix and Catalog tabs). Previous pin: **Data API 15.1.0** (`data-sdk-v15.1.0`, API `5deb2bda3b66670758bf182754fd36e90f4f925b`, Fly v225, spec SHA-256 `f789d9845a4406c5b1c5a3bc5f8ff34beca461b4d78322e508f0165d8a1160f3`, SDK manifest SHA-256 `7024bcf34cea0f78f927da2db47a188e2514d4a9f1e162542d3045db9d2d3b23`): statement member rows (a member-only group such as FVAV FY2026 Q3 `EarningsPerShareBasic#group`, header and two share-class members with no total, in all three as-reported views; the captured as-reported examples are FVAV) and `resolveAlertSubjects`. Previous pin: **Data API 15.0.0** (`data-sdk-v15.0.0`, API export `680eb6f2ca7cba1f4f12405d448edbe18fa7ecab`, measured source `959093329ae4a013102d5ce535c16b6322b058a7`, spec SHA-256 `3725e84df7a801c7b60ee147ede48a525c9c62afd2b4bd249379b9406564e778`). Management uses `/alerts/webhooks` and the payload reference uses `/alerts/webhooks/reference`. Previous pin: **Data API 14.2.0** (`data-sdk-v14.2.0`, API `7e00170048e8259902b7af33b30f15ef2bc2c3d0`, spec SHA-256 `766d70fcd461a914a4d511972fa78005460d5c9a0cd8a9efd86cf520fa7c64a6`), with optional 13F coverage dates. Previous pin: **Data API 14.1.0** (`data-sdk-v14.1.0`, API `de71897beca655a42796c5b218917372a0e21aa5`, spec SHA-256 `11b644bdedbc2e631bded5fc886d151897f2fa976ab682d0d86cf1f45e3b7bd2`), with 23 typed alert variants. `openapi.json` and `sdk-contract.json` are copied from the same producer revision. Previous pin: **Data API 13.3.0** (`data-sdk-v13.3.0`, API `044c7d6e02eed88f3b3587b826dc382d58bc0180`), with measured delisted historical datasets. Previous pin: **Data API 13.2.0** (`data-sdk-v13.2.0`, API `ca7f0da`), with segment metrics, member links and section readiness described under Data contract ownership. Previous pin: **Data API 13.1.0** (`data-sdk-v13.1.0`, API `b90cba1`): `IpoListing.security_type` may be null, and registration families include `S-11`, `10-12`, `S-4` and `1-A`. Previous pin: **Data API 12.4.0** (`data-sdk-v12.4.0`, API `c960c8a`): market-wide news lists, enabled news search and bounded transcript searches with up to 50 companies. The published reference and SDK contract have 149 operation IDs. Before: **Data API 12.3** (invinite-data-api `tasks/market-wide-filings-list` task 7, 2026-11-27): `reference/openapi.json` + `reference/sdk-contract.json` of tag `data-sdk-v12.3.0` (invinite-data-api `ac46ec5`, SDK 12.3.0, Fly v199; 148 HTTP operations, unchanged). 12.3: `GET /v1/filings` without `symbol` = every filer's filings, newest first, in the last 7 New York days (≤ 7 days, `limit` ≤ 200, cursor; `meta.form_facet` omitted market-wide; `/filings`, see "Filings"), `symbol=` also takes any SEC filer CIK and an open registration's proposed ticker, `Filing.symbol` is nullable (a filer without an instrument) and every row names its filer (`Filing.filer {cik, name, role}`), and `/v1/ipos` has the stage `dormant` (an announcement over a year old without a registration; `V2_IPO_STAGES`). Before: **Data API 12.2** (backend `tasks/sec-bulk-downloads` task 8, 2026-11-26): `reference/openapi.json` + `reference/sdk-contract.json` of tag `data-sdk-v12.2.0` (invinite-data-api `7a9eca9`, SDK 12.2.0, Fly v198; 148 HTTP operations). 12.2 adds the tag "Bulk data" (Enterprise, 0 credits): `listBulkFiles`, `getBulkFileDownload`, `createBulkExport` (`Idempotency-Key`; 202 new, 200 replay), `listBulkExports`, `getBulkExport`, `getBulkExportDownload` (a download answers `{ url, expires_at, filename, bytes, sha256, content_type }`, `Cache-Control: no-store`), all on `/sec/datasets` (see "Filings"), and the `/status` family / group `bulk_data` (`FAMILY_LABELS` "Bulk data"). Before: **Data API 12.1** ("earnings extraction", backend financialdatasets-parity 3/6, 2026-11-26): `reference/openapi.json` + `reference/sdk-contract.json` of tag `data-sdk-v12.1.0` (invinite-data-api `f196ad7`, SDK 12.1.0, Fly v195; it also carries the additive `FundListItem.is_active`). 12.1 adds `GET /v1/non-gaap` (`listNonGaapMetrics`, PRO: adjusted figures of the results releases with GAAP start, adjustment lines, `reconciled`; call page Non-GAAP tab), `GET /v1/kpi-series` (`listKpiSeries`, PRO: catalog KPIs as series; call page KPI series tab), `GET /v1/catalog/kpis` (`listKpiCatalog`, FREE; `/catalog?tab=kpis`) and qualitative guidance (`GuidanceItem.statement_text` / `qualifier` / `source_url` / `source_accession`, `listGuidance` `qualitative`; the guidance table shows the statement and its qualifier in the Range column and a "Release" link in Sources). Before: **Data API 12.0** (invinite-data-api `tasks/directory-listed-default` task 7, 2026-11-26): `reference/openapi.json` + `reference/sdk-contract.json` of tag `data-sdk-v12.0.0` (invinite-data-api `d541344`, SDK 12.0.0, Fly v193). 12.0 (major): `is_active` of `/v1/instruments` and `/v1/funds` is `"true" | "false" | "all"` (absent = listed today; type `V2ActiveFilter`), `Company.is_delisted` is gone (a delisted stock has no company profile: `/v1/companies/{symbol}` answers 404 `not_covered`; the dashboard never asks it for a delisted symbol, see "Navigation from `datasets`"), `/v1/people` leaves call operators out unless `role=operator`. Before: **Data API 11.5** ("ownership forms", backend financialdatasets-parity 2/4, 2026-11-26): `reference/openapi.json` + `reference/sdk-contract.json` of tag `data-sdk-v11.5.0` (invinite-data-api `c39e99e`, SDK 11.5.0). 11.5 adds the tag Ownership: `GET /v1/beneficial-ownership` (Schedule 13D / 13G) and `GET /v1/insider-sale-notices` (Form 144), both on `/ownership-filings`. Before: **Data API 11.4** (backend `earnings/tasks/capture-mode-on-events` task 3, 2026-11-25): `reference/openapi.json` + `reference/sdk-contract.json` of tag `data-sdk-v11.4.0` (invinite-data-api `1a16da6`, SDK 11.4.0, Fly v187). 11.4 adds `Event.capture_mode` / `Event.awaiting_replay` (the call status badge); 11.3 added the insider `source` `edgar` ("Realtime SEC filing feed" in `insider-trades` `SOURCE_LABELS`). Before: 11.2 (`4d55509`). Earlier history: it was the US macro reference pinned in "US macro pages" (API commit `d19ac33`, byte-identical to the one of `eb6efa3d3923c38bf26ec67cd88da994ef5ec0ed`), based on the Data API 11.0.0 contract (tag `data-sdk-v11.0.0`, API commit `79fe20a`). Its status groups include Corporate actions, Calendar, Offerings and Macro. 10.3.0 spells a pay-as-you-go account `payg` in `/v1/me/usage` too, so `PLAN_LABELS` has no `prepaid`, and the earnings-call transcript / document alert events need PRO; 10.1 / 10.2 were additive. 10.0 (tag `data-sdk-v10.0.0`; invinite `tasks-julian/todo-0/data-api-pricing-v2` task 4): 10.0 moved 32 STANDARD operations to LITE (filings, filers, documents, guidance, holders, metrics, news items, people, IPOs, offerings) and 8 to PRO (transcript, Q&A, stats, investor documents and their two searches), added `payg` to `/v1/me.plan` (credits without a plan, reaches what PRO reaches except live data, the API's 403 says which) and made LITE internal use (no licensing right) with the note `internal_use`; 9.0 had introduced the five tiers and `by_contract`. Copy it over, then `pnpm generate:api` (its output is committed after `pnpm run check`'s `eslint --fix`, which re-sorts it). `pnpm-workspace.yaml` holds pnpm 11's `allowBuilds` (esbuild `true`; `@parcel/watcher`, `msw`, `sharp`, `unrs-resolver` `false` — prebuilt binaries / an unused msw worker): without a decision for every dependency build script pnpm 11 stops with `ERR_PNPM_IGNORED_BUILDS`. A new dependency with a build script needs its own entry
- **Call and filing discovery** (`tasks/X-2-call-filing-discovery`, tasks 11–14): dashboard main `1dfceb1` pins
  OpenAPI `a7a08af9…` like CLI `22.2.0`, not the final API `data-sdk-v21.2.0` export (`2689b001…`). Refresh the full
  bundle and regenerate together; browser deployment and acceptance are separate. The landing page counts evidence
  under Earnings. Expand only submitted filters; restore SEC presets only in their original route scope. Evidence
  sends the displayed maximum, reads nested guidance sides and uses each changed block's own accession and version.
  Adds `src/lib/api/discovery.ts`
  (contract-derived cost preview, capability guard, strict schemas refusing empty explicit lists & mismatched owner
  selectors, account-scoped query keys, `invalidateDiscoveryQueries` with `refetchType: "none"`), keyed RPCs
  (`getV2TranscriptGroups`, `getV2FilingGroups`, `getV2DiscoveryEvidence`), explicit opt-in hooks
  (`useV2TranscriptGroupsInfinite`, `useV2FilingGroupsInfinite`, `useV2DiscoveryEvidence` with cancellation and zero
  auto-retries/focus/reconnect/mount refetch), and opt-in Task 4 browse options on `getV2Events` / `getV2Filings`.
- **Saved discovery filters & explicit alert opt-in (`2-call-filing-discovery` Task 13)**: `src/lib/search/discovery-presets.ts`
  and `src/components/search/discovery-preset-bar.tsx` attach opt-in, device-local, versioned (`version: 1`) saved
  filters isolated by `me.account.id` directly onto `TranscriptSearchWorkspace` and `SecFilingSearch` (0 new routes,
  0 paid reads on reopen, SSR/corrupt/storage-refusal guards, absolute vs rolling dates, empty explicit symbol lists
  rejected). `mapDiscoveryFilterToAlert` maps ONLY the 5 exact server-supported conditions (`filing`, `filing_keyword`,
  `earnings_call`, `earnings_call_keyword`, `event_countdown`), degrades unsupported filters or disabled/unavailable
  alerts honestly to save-only with reasons, hands off validated prefills via opaque account-scoped `?prefill=<token>`
  in `/alerts/new` (`prefilledDiscoveryAlertForm` rejects empty explicit subjects before `alert-form.ts` can default
  to `"all"` and remounts `CreateAlertForm` cleanly), and surfaces uncertain-outcome reconciliation guidance in
  `WriteOutcomeNotice` without automatic retry while reusing `Idempotency-Key`.
- **Live-signal staleness & manual refresh (`2-call-filing-discovery` Task 14)**: `src/lib/live/use-live-filings.ts`
  exposes `overflowCount` (200-row buffer saturation via `pushLiveFiling`) and `reconnectCount` on the existing shared
  `/v1/stream` `new_filing` feed with zero added sockets or subscriptions. `/filings` and `/$ticker/filings` pass their
  existing `useLiveFilingsFeed` state into `SecFilingSearch` (`liveSignal`); `evaluateLiveFilingsStaleness` observes
  unique `accession_number` values (never array identity) against a submit/refresh baseline and marks submitted results
  stale on matching arrivals, 200-row saturation, or reconnect without replay — with zero automatic paid refetches, zero
  live reactivation when paused/disabled/stopped/delisted, and zero payload merging. Explicit `Refresh` / `Refresh results`
  invokes `.refetch()` on the active query and advances the baseline. `/transcript-search` opens zero sockets and provides
  explicit manual refresh only.
- **Permanent instrument IDs (`2-permanent-instrument-ids` Task 11)**: dashboard `6aaf3b1` on main; deployed dashboard revision not independently verified. Adopted
  the four matching files from `../invinite-data-api/reference/` at API release `29fb09dd`
  (SDK `21.1.0`; OpenAPI SHA-256
  `615e955bf0f87ffc7c083a128c57bbc7eb7fb34280bcacc1bedaeee0fca3dedf`, SDK contract SHA-256
  `4a7a79552072cf4d27535d93478df5fc3bcb65e90f60eeab0e7b762b6380cce9`, alert field manifest SHA-256
  `839e834a363c8da1f857a9014b16c9af7b037f4ebb53ec799092473178719631`, filing selector SHA-256
  `ee5f39b96d9edc692417f6d3fbfeb43b3080eb38060d328a8a3cc21e72036269`; `screen-field-names.json` has zero field changes);
  synced `alert-subjects.openapi.json` / `alert-subjects-schema.d.ts` / `alert-subjects-metadata.gen.ts` and
  `filing-form-selection.gen.ts` / `filingFormSelection.fixtures.json`; regenerated `schema.d.ts` (SHA-256
  `0935069008299c594c16cdee13dcb2b300320b61afb3b385e154b1221a6ef7ad`) and `operations.gen.ts` (SHA-256
  `91536c758dd24cc42d9dd38e0ef286bd174187685c806dc82519a731e2f187d0`, 192 HTTP operations + `streamEvents` = 193)
  deterministically; updated `FINANCIAL_CONTRACT_PIN` to `21.0.0:615e955bf0f87ffc`. Request-adapter slice adds strict
  raw 32-char lowercase hex UUIDv7 validation (`isInstrumentId` / `parseInstrumentIdList` in `src/lib/instruments.ts`,
  keeping `SYMBOL_MAX_LENGTH = 15`, `symbolSchema`, `fundSchema` and `$ticker` routes unwidened) and exclusive selector
  unions with partitioned cache/pagination keys and `invalidateInstrumentIdentityQueries` ONLY for the 10 Task 7
  operations (`getInstruments`, `getInstrument`, `getFund`, `getFundPositions`, `getFundWeights`, `getV2Dividends`,
  `getV2DividendSummary`, `getV2Splits`, `getHolders`, `getHolderChanges`; `source=13dg` refuses `instrumentId`).
- **Bulk daily quota removal (owner 2026-12-28)**: matched producer bundle spec SHA-256
  `b0d5d5f5022c7e69a116fbc0e93371edd63a32e8ed6396ff6cdf87e9b05030f6`,
  `FINANCIAL_CONTRACT_PIN` `21.0.0:b0d5d5f5022c7e69`. Bulk downloads and exports have no daily count
  or volume quota; UI has no daily-reset hint. Ordinary API rates and measured-credit approval still apply.
- **Pin: Data API 21.7.0** (live 2027-01-01; tag `deploy/21.7.0` = `cb55990c`, producer revision `1a167b0f`, spec SHA-256
  `a77f7372054f1ac9dfc65aeb82a12d9f6946e68a1f8be9f7567654fe4fd2a168`): the four bundle files byte-identical from the
  tag's `reference/`, `schema.d.ts` the raw `generate:api` output; `FINANCIAL_CONTRACT_PIN` `21.0.0:a77f7372054f1ac9`
  (196 operations + `streamEvents` = 197). Additive: `hold` on every alert ("Alerts waiting for history" below),
  `getInsiderTradeSummary` (21.6.0, not mounted), `unsupported_reason` of `backtestScriptAlert` (not mounted), IPO texts.
- **Previous pin: Data API 21.5.0** (live 2026-12-31; tag `deploy/4.2.3`, producer revision `c6da9315`, spec SHA-256
  `3ae894aa2e11522a56d475d46abb8de89a6b5788a6287a31ee0d8c5a72627048`; backend `tasks/one-row-per-ipo/` task 4): the four
  bundle files byte-identical from the tag's `reference/`, `schema.d.ts` the raw `generate:api` output;
  `FINANCIAL_CONTRACT_PIN` `21.0.0:3ae894aa2e11522a`. Descriptions only (195 operations): one IPO is one entry, also
  with several SEC registrations; an `ipo_id` handed out earlier keeps answering and returns the current one; statements
  are the main registration's. So nothing is decided from the shape of an id (`l-…` included): statements follow
  `has_financials`, and `?ipo=` on `/sec/$cik` with an earlier id resolves through `getIpo`.
- **Candidate pin: Bulk metrics export (`2-bulk-metrics-export` Task 14)** (from `../invinite-data-api/reference/`, spec SHA-256
  `9e9abd4ee0ee94cd26dee6026ce5c9420c40f6cd2f26d76227ab0b5d97ed4e3e`): the four bundle files byte-identical from the
  API's `reference/`, `schema.d.ts` and `operations.gen.ts` regenerated deterministically (192 HTTP operations +
  `streamEvents` = 193); `FINANCIAL_CONTRACT_PIN` `20.10.0:9e9abd4ee0ee94cd`. Opens all bulk routes and `/v1/datasets`
  to every plan (`x-tier: lite`, `x-free-trial: true`, measured credits, 1-hour signed download links, 24-hour export
  retention), adds `metrics` full + incremental `update_of` exports, and makes `POST /v1/screen` predicates optional.
- **Previous candidate pin: Data API 20.10.0** (from `../invinite-data-api/reference/`, spec SHA-256
  `46349ee60070fa04fc163be7d98373064454229baa8ce027eb26911a7093f6e8`; backend `tasks/X-2-raw-xbrl-facts-and-notes/` task 11):
  the four bundle files byte-identical from the API's `reference/`, `schema.d.ts` and `operations.gen.ts` regenerated
  deterministically (192 HTTP operations + `streamEvents` = 193); `FINANCIAL_CONTRACT_PIN` `20.10.0:46349ee60070fa04`.
  Adds raw XBRL concept search, fact history over time, notes by topic with comparison, and the note-topics catalog
  (`/$ticker/xbrl`), plus `axis`, `member`, `is_custom` filters, `label`/`level` display, and safe Markdown table
  rendering on `/filings/$accession`.
- **Previous pin: Data API 20.8.0** (tag `data-sdk-v20.8.0`, spec SHA-256
  `ab3cc06f820c9dbf487a97205a2f209ecf1a67ff8f003acac34fbb0c83fbeeee`; backend `tasks/X-1-market-fields-one-source/` task 6): the four
  bundle files and `src/lib/screen/reference/screen-field-names.json` (477 names) byte-identical from the API's `reference/`, `schema.d.ts` the
  raw `generate:api` output; `FINANCIAL_CONTRACT_PIN` `20.8.0:ab3cc06f820c9dbf`. Additive, texts and catalog only: eleven technical `market_*` Screen
  fields. Their new unit `number` (RSI, beta, relative volume) is a bare figure in `screen-view.tsx`: no unit in a result header, two decimals in a
  cell (`fieldUnit`, `resultText`); the field table shows the word. Deploy after the API: the field catalog comes from the API.
- **Previous pin: Data API 20.7.0** (tag `data-sdk-v20.7.0`, bundle of API `7e5023a6`, spec SHA-256
  `64754b94fa5255db77d8791b9cd5c00cf3c80acec5362fda9cfa6ae4f7eede9b`; backend `tasks/1-call-outline/` task 7): the four
  bundle files byte-identical from the API's `reference/`, `schema.d.ts` the raw `generate:api` output; `FINANCIAL_CONTRACT_PIN`
  `20.7.0:64754b94fa5255db`. Additive: `TranscriptTurn.paragraph_offsets` ("Paragraphs in a long turn", Call page).
- **Previous pin: Data API 20.6.0** (published 2026-12-26, tag `data-sdk-v20.6.0`, bundle of API `12c08e5e`, Fly v349, spec SHA-256
  `572a56e6b268ef12f2194e1668da0fd002b41a701be4fb4120a34b87edc627a8`; backend `tasks/1-call-outline/` task 4): the four
  bundle files byte-identical from the API's `reference/`, `schema.d.ts` the raw `generate:api` output; `FINANCIAL_CONTRACT_PIN`
  `20.6.0:572a56e6b268ef12`. Additive: `getEventOutline` and `QaPair.question_title` ("Call outline", Call page); of 20.5.0 the `currency` a
  dividend was declared in. 186 HTTP operations + `streamEvents`.
- **Previous pin: Data API 20.5.0** (published 2026-12-26, tag `data-sdk-v20.5.0` at `ce03fd8f`, spec SHA-256
  `b7aba5d22ef7bbac60b03871ad813be947a4c49cdb5765b826202b2f0d0a08af`; backend `tasks/old/X-dividend-currency/` task 3): the four bundle files
  byte-identical from the API's `reference/` at that tag, `schema.d.ts` the raw `generate:api` output; `FINANCIAL_CONTRACT_PIN`
  `20.5.0:b7aba5d22ef7bbac`. Additive over 20.4.0: `Dividend.currency` (nullable; "Dividends" below). Deploy after the API.
- **Previous pin: Data API 20.4.0** (published 2026-12-26, tag `data-sdk-v20.4.0` at `a4de2e6d`, Fly v346, spec SHA-256
  `ab44c3bdc44bd3ca8b0f4601c4a562db2381d6644fe29f64955aaccd4376a103`; backend
  `tasks/old/X-live-filing-speed/` task 6): the four bundle files byte-identical from the API's `reference/`, `schema.d.ts` the raw
  `generate:api` output; `FINANCIAL_CONTRACT_PIN` `20.4.0:ab44c3bdc44bd3ca`. Additive over 20.2.0: the file sizes of 20.3.0 and
  `financials_stage` on the alert conditions `earnings_results` / `fundamental_metric`. **The editor offers that choice only with
  `FINANCIALS_STAGE_OFFERED`** (`src/lib/alerts/event-condition.ts`, `false`): set it to `true` when the backend's
  `LIVE_FAST_PERIODS_MODE` is `on` (its task 9). A stored value is always shown and sent back. "Preliminary" has two origins, told
  apart by the filing's form in `preliminaryNote` (`src/lib/financials/statements.ts`): a results 8-K, or a new 10-Q / 10-K whose full
  calculation still runs. Deploy after the API: an older API refuses the field.
- **Previous pin: Data API 20.2.0** (API `104fc18e`, Fly v335, spec SHA-256
  `24837dd4d4d3c6afe6c8ff42748728564873a69c45bce880b42c3fe2d86651fb`): the four bundle files byte-identical from the API's
  `reference/`, `schema.d.ts` the raw `generate:api` output; `FINANCIAL_CONTRACT_PIN` `20.2.0:24837dd4d4d3c6af`. Additive
  over 20.1.0: `IpoFinancials.meta.coverage.reason` `awaiting_source` / `statements_not_verified` beside a `pending` state
  (the IPO statements panel says which: `pendingTitle`), and the corrected `item` text of `searchFilings` (8-K items).
- **Previous pin: Data API 20.1.0** (API `534ff698`, spec SHA-256 `a4bfd2bec12a5d7b626e75a425c669d65818aa4b49aea627e35210bac8dd341d`,
  185 HTTP operations + `streamEvents`): `openapi.json`, `sdk-contract.json`, `alert-field-manifest.json`,
  `filing-form-selection.json` byte-identical from the API's `reference/`, `alert-subjects.openapi.json` cut from the same
  public `reference/openapi.json`, `src/lib/screen/reference/screen-field-names.json` unchanged;
  `FINANCIAL_CONTRACT_PIN` `20.1.0:a4bfd2bec12a5d7b`. Additive over 20.0.2: the three approval operations
  (`getChangeApproval`, `approveChange`, `declineChange`: "Approval page") and the typed problem members
  (`action`, `retryable`, `retry_after_ms`, `omitted_count`, `errors[].{reason,path,in,expected,remedy,suggestion}`).
  **Deploy order**: the page answers "No open change behind this link" while the API lacks the routes, everything else
  works against 20.0.2, so this pin may go live with or before the API, never after it hands out approval links.
- **Previous pin: Data API 20.0.2 (Fly v329; SDK packages never published)**: `openapi.json`,
  `sdk-contract.json`, `alert-field-manifest.json` and `filing-form-selection.json` copied byte-identical from
  invinite-data-api `3dcbd874` `reference/` (tag `data-sdk-v20.0.2`, spec SHA-256
  `f2241299cf7b0dda6fd54e9cc36306d3528f968bc19c3aa716938ef8f8bf5653`); `FINANCIAL_CONTRACT_PIN` `20.0.0:f2241299cf7b0dda`;
  `schema.d.ts` is the raw `generate:api` output (never `eslint --fix` it: that re-sorts 38k lines). Description only:
  `/v1/ipos` `company=` (`companyIpos`) also takes a pre-IPO filer's CIK or an open registration's proposed ticker, so
  `/sec/$cik`'s IPO statements list a pre-IPO issuer's offerings.
- **Mixed-period Screen & Matrix candidate pin (mixed-period-screening Task 7 — released 2026-12-22, Netlify production at `163d7d1`)**: adopted
  matched Task 5 `20.0.0` candidate bundle from `../invinite-data-api/reference/` (OpenAPI SHA-256
  `408924d882c6307fe4317fff7547360e3aab5a499ed2253acd4c31ccad4ddbbf`, SDK contract SHA-256
  `5ff9b7e0b1d53483c93505b6739440b9f7d2c2bb9263aa8ca5630a408c030849`, alert field manifest SHA-256
  `691763544a3619cda8c5b70132187c4737dae0fde4cac353a0d497242ea41d7b`, filing selector SHA-256
  `87e96eafe8f6504ac22e48e683cab3b82a67acbabc6897cd702725fe9a3c1310`, `src/lib/screen/reference/screen-field-names.json`
  SHA-256 `99d8befc052e43e5d1733ede67cd7dc482be9e0b3a5420e60588a4ad0f246616` with 466 fields; updated
  `FINANCIAL_CONTRACT_PIN` to `20.0.0:408924d882c6307f`; regenerated `src/lib/api/schema.d.ts` SHA-256
  `6597f777cfa8feaac2b2823819ac0c0bdadc6625ab4cb4e5539f8fcce39670da` and `operations.gen.ts` SHA-256
  `ff26fa0625df6042b0d1de826adcf161bb0b04e316f48fceca594bf209292ba9`). `src/lib/screen/screen-state.ts` uses lossless
  per-use drafts (`ScreenColumnDraft { id, field, basis? }`, `ScreenSortDraft { field, direction, basis? }`,
  `ScreenFilterDraft` with `basis?`), never clears columns/predicates/sort on default basis switches
  (`screenDraftForBasis`), detects effective `(field, basis)` collisions (`findProjectionCollisions`), shares
  `screenFieldHasHistory` (null/`financial_period` or the six `DEBT_MATURITY_HISTORY_KEYS`) across Screen, Matrix and
  presets, and validates Matrix CSV tokens strictly (`validateMatrixMetricsCsv`). `server-functions-screen.ts` strictly
  validates mixed POST objects, rejects illegal `cik` pins, mixed effective collisions, and malformed Matrix CSV before
  upstream fetch. `ScreenView` seeds `matrixMetrics` independently, omits upgrade prompts for shared operations, reads submitted
  columns via `submittedResultColumns`, distinguishes empty vs loading catalog, and guards late `cursor_mismatch`
  eviction against the active `{ accountRevision, cursor, key, submissionId, tab }`.
- **Mixed-period Screen, Matrix & Catalog UI (mixed-period-screening Task 8 — released 2026-12-22, Netlify production at `163d7d1`)**:
  `src/components/screen/screen-view.tsx` exposes `Default financial period` (TTM fresh draft) and `As-of date` with
  visible keyboard/touch-accessible explanations (fiscal year, single quarter, TTM, YoY, archive exclusions, caps, and
  max period age). `Condition` (shared with `ScreenGroupEditor.renderLeaf`) and `ProjectionListEditor` (shared by Screen
  Columns and Matrix Metrics) render per-use period selectors (`Default · <Default>` to clear pins back to inheritance,
  plus supported explicit pins), discover cross-default metrics by choosing a compatible period on selection, filter new
  choices by `screenFieldHasHistory` when `asOf` is set, display fixed-time metrics' actual `timeBasisName`, and omit
  period controls for identity fields, `cik` sort, and group rows. Sort has its own period selector, direction toggle,
  and null-last note alongside `Max period age (months)` and `Include delisted`. Result tables render `Name` only when
  supplied (Screen, never Matrix), period-qualified headers (`Revenue · Annual`, `Revenue · Quarterly`, `Revenue · TTM`),
  per-company `Period ends` on mixed responses with evidence-only `Stale`/`Preliminary` markers, missing cells (`—` with
  `"No eligible value for this period"`) distinct from real `0`, and flags scoped strictly to `column.outputKey`.
  Point-in-time and coverage notices bind strictly to applied `page.asOf` (never a pending Screen draft date); failed
  requests (401, 408/504 timeout, 503 unavailable) show the API's message and
  offer Retry without losing edits (no Retry when the API says the data is not enabled, `isNotEnabled`); historical exports via `ExportMenu`
  supply ordered `ExportColumn` bindings (dates, flags, zeros, blanks) while preserving exact JSON keys.
- **Candidate pin (Task 41, held branch through Task 47 — NOT released or deployed)**: adopted matched Task 40
  `20.0.0` candidate bundle from `../invinite-data-api/reference/` (`info.version` `2026-12-21`, 182 HTTP operations +
  `streamEvents`; OpenAPI SHA-256 `a264832358a072f0625936f0451e737363cc2ea7bc9b4de4bb531b2a74f4a67a`, SDK contract
  SHA-256 `48287f261a44122c31d11356e261dd69eec4bd7f20b66e8e5570bf1b8c0c1df6`, alert field manifest SHA-256
  `2684aa84c49c8b2d3d6e1cec2c4ee9ef23007ac9f7e34d5004f1d74593e45b1c`, filing selector SHA-256
  `4533e5253ce2677f160b352e8b2f736fca078496f982deaef29c76c56ead75b5`; `alert-subjects.openapi.json` and
  `src/lib/alerts/indicator-catalog.fixtures.json` retained unchanged). Regenerated `src/lib/api/schema.d.ts` (SHA-256
  `5e914d394aca5be4ed19ccd5fc71510512c48d851da212d801e12d918539bb18`) and `src/lib/api/operations.gen.ts` (SHA-256
  `ff26fa0625df6042b0d1de826adcf161bb0b04e316f48fceca594bf209292ba9`) deterministically; imported Task 11
  `src/lib/financials/fixtures/period_math.json` and migrated `member-fixtures.ts` / `v2-fixtures.ts` to the canonical
  `FormulaProof` / `quality` contract (including F-1, HTML units, nested registration proof, and unknown sources). Hold
  through Task 47 and Fly cutover (Task 59); do not merge or deploy an intermediate pin.
- **Scoped proof model & contract pin guard (Task 43)**: `src/lib/financials/formula-terms.ts` defines the shared
  canonical `ProofModel` / `ProofOperandModel` / `FormulaTerm` AST validator (depth ≤ 32, nodes ≤ 1,024; nested proofs
  depth ≤ 6, operands ≤ 200; exact decimal/rational strings, rounding, uncertainty, and `source_cell` preserved; no
  string formula parsing) consumed by both `asReportedExplanation` and `factExplanationModel` (including nested
  Standardized EPS numerator adjustments and duration-weighted denominators). `src/lib/financials/statements.ts` carries
  canonical `quality` / `sourceKind` / `proofStatus` / `unitKind` on `StatementCell` (preserving summary zero and member
  cells and numeric CSV exports) and exports `standardizedColumnNodes` for Task 44's `mergedTreeRows` integration.
  `getV2Fact` and `getV2FactPlaces` validate and forward `as_of` / `filing` / `max_depth` / `max_members` (rejecting
  conflicting selectors and document-version selector leakage); `useV2Fact` and `useV2FactPlaces` key by full column
  scope (`company`, `statement`, `basis`, `period`, `member`, `asOf`, `filing`, `displaySign`, `reportedOnly`, limits)
  and fail closed on `FactExplanation.selector` or `fact_id` mismatch (`matchesFactSelector`). `reported_only` is
  forwarded on Standardized as well as As-Reported (without leaking `display_sign`), with aligned XBRL/HTML filter
  copy and tooltips (`Reported only` excludes calculated, estimated and unknown values). `apiRequestsMiddleware`
  (`src/lib/api/request-middleware.ts`) enforces `FINANCIAL_CONTRACT_PIN` (`20.0.0:a264832358a072f0`) bidirectionally,
  failing closed with 409 `contract_pin_mismatch` (`reload_required: true`) before forwarding for open pre-cutover tabs;
  financial query keys carry `FINANCIAL_CONTRACT_PIN` so pre-cutover caches are never reused.
- **Unified formula breakdown & quality markers across both bases and layouts (Task 44)**:
  `src/components/financials-presentation/formula-breakdown.tsx` provides the shared accessible `FormulaBreakdown`,
  `QualityCellMarker`, `QualityLegend`, and `QualityBadge` consumed by both As-Reported and Standardized views
  (`financials-presentation-table.tsx`, `financials-flat-table.tsx`, `as-reported-explain-dialog.tsx`,
  `fact-explain-dialog.tsx`). Task 4's `◇` marker is upgraded to distinguish Reported (no marker), Calculated (`◇`),
  Estimated (`≈`), and Unknown (`?`, `quality === null`, never reported or calculated) on numeric cells only, with
  non-color symbols, `aria-describedby` descriptions, and conditional toolbar legends that update on collapse/expand
  while keeping chart and export values strictly numeric. `mergedTreeRows` (`utils.ts`) retains per-column Standardized
  presentation nodes (`TreeRow.standardizedNodes`) by original column index. `FormulaBreakdown` renders method rationale
  (including inclusive day-weighted share-days even for equal quarters), validated AST symbolic formula and exact numeric
  substitution with units, rounding & uncertainty disclosures, `source_cell` coordinates, split/sign adjustments, reason
  codes/gaps, and keyboard-accessible recursive nested proof expansion (`aria-expanded`). `StandardizedTables` forwards
  the active cutoff `reportedScope` through `FinancialsStatementsView` → `FinancialsFlatTable` → `FactExplainDialog` →
  `useV2Fact` / `useV2FactPlaces` / `ValueFilingDialog` so reused fact IDs and historical nested operand lookups stay
  strictly cutoff-isolated.
- **Inherited quality & reason markers on metrics, Screen and Matrix (Task 45)**: `ratioRows`, `growthRows`, and
  `cagrRows` carry per-key `period.quality` (defaulting omitted keys on numeric values to `null`, never `"reported"`)
  and `period.reason_codes` onto `MetricsTableRow` (`financial-metrics-table.tsx`), rendering `QualityCellMarker`
  (`◇` / `≈` / `?`), `aria-describedby` `sr-only` quality/reason descriptions, enriched tooltips, and conditional
  `QualityLegend` while preserving strictly numeric chart series and CSV/JSON exports. `CagrCell` shows quality markers
  and accessible labels on plain and expanded trigger cells, plus `QualityBadge` and `reasonCodeText` notes inside
  expanded `Popover.Popup` dialogs. `VALUE_FLAGS` (`src/lib/screen/screen-state.ts`) adds `quality_reported`,
  `quality_calculated`, `quality_estimated`, and `quality_unknown` alongside `class_a` and `provisional_close`, with
  `resolveScreenValueFlags` and `screenValueQuality` (absence of flags proves nothing; unknown future flags are
  preserved). `ScreenView` renders accessible combined badges (`aria-label`, non-color symbols, mobile `flex-wrap`) and
  a conditional `QualityLegend` in `DataTable`'s `toolbarMeta` across current and historical (`asOf`) Screen and Matrix
  queries while keeping numeric exports, sorting, links, and Task 30 pre-IPO/offering exclusion intact.
- **Verified foreign units, periods and HTML exhibit links (Task 46)**: `resolveReportedUnitKind` (`reported-format.ts`)
  reads explicit per-value evidence (`unit_kind`, then `unit`) before concept fallback, never inferring units from
  `html:*`, bare `"Basic"`/`"Diluted"`, issuer prefixes, or period currency, and keeps unknowns unscaled across both
  presentation (`formatReportedValue`) and flat (`formatFlatCellValue`) tables. `statementCurrencies` /
  `sharedReportedCurrency` inspect every loaded page, period, and monetary/per-share cell so `FinancialsStatementsView`
  never displays a misleading page-level currency hint (e.g. USD on EUR or mixed currencies), and `MetricChartDialog`
  blocks mixed-currency chart plotting/summing while preserving unchanged numeric exports and proofs. `periodLabel`
  (`statements.ts`) distinguishes annual, YTD H1, 9M, quarterly, TTM, and short periods from exact inclusive intervals
  without inventing Q2/Q4 or full years; `reportedTreeRows` and `statementLines` keep label changes (`Previously: ...`)
  separate from proven key identity and never collapse `html:*` and XBRL lines by label or metric guess.
  `exhibitDocumentOf` / `filingDocumentUrl` (`filing-document-dialog.tsx`) and `OperandCard` (`formula-breakdown.tsx`)
  link checked HTML operands with `source_cell.version_ref` directly to their exhibit without fabricating anchors,
  surface verified cell coordinates, and explicitly explain missing precision or missing HTML cell coordinates.
- **Offering-scoped IPO financials panel & exact decimal proof (Task 47)**: `V2IpoFinancials` (`src/lib/api/types.ts`)
  is wrapped in `SecJson<...>` for serializable canonical proofs; `getIpoFinancials` (`server-functions.ts`) validates
  and forwards `basis`, `statement`, `filing`, `asOf` (mutually exclusive), `reportedOnly`, and `withFormula`;
  `useIpoFinancials` / `useV2IpoFinancials` (`queries.ts`) key by `FINANCIAL_CONTRACT_PIN`, `ipoId`, `trackKey`, and
  all selector parameters (preventing prior-track cache reuse) and fail closed on `meta.selector` mismatch
  (`matchesIpoSelector`). `IpoStatementsAction` (`ipo-statements.tsx`) honors unknown availability on both `S-1` and
  `F-1` while retaining the explicit `has_financials === false` exclusion (listing-only offerings state it).
  `src/components/ipo/ipo-statement-rows.ts` formats registration decimal strings using `BigInt` / string arithmetic
  only (zero lossy `Number()` conversion), preserving scale exceptions (`(unscaled)`), zeros, negative signs,
  inception windows, derived periods, proved-only totals, and proven-identity alignment (never by caption alone).
  `IpoFinancialsPanel` (`ipo-financials-panel.tsx`) provides keyboard-accessible, mobile-friendly offering controls
  (basis, statement, original vs amendment filing / as-of comparison, reported-only, formula proof) and in-place cell
  proof drill-down using the shared `FormulaBreakdown` and exhibit-level `FilingDocumentDialog` while omitting
  `onOpenValue` so no IPO operand can ever query a listed-company or Screen endpoint. Proposed symbols never link to
  Screen, Matrix, or `/$ticker` trading pages.
- **Pin: Data API 19.7.0, deployed (Fly v313) and SDK 19.7.0 published** (API commit `a54165530212ca250cd79faecb32ea35fa9e4204`, the
  release record of the tag `data-sdk-v19.7.0`; backend `tasks/2-politician-trades-and-insider-portfolios/` task 7): `openapi.json`,
  `sdk-contract.json`, `alert-field-manifest.json` copied byte-identical from the API's `reference/` (182 HTTP operations +
  `streamEvents`; the files of one bundle keep the revision of their own first export, so only the spec hash pairs them);
  `schema.d.ts` / `operations.gen.ts` regenerated (`scripts/alert-fields.mjs` knows the manifest lookup `politician` →
  `/v1/politicians`). `listInsiderTrades` allows no filter (the feed) and `owner` is a CIK or a name; every trade row has
  `returns_after` (null on a live frame). See "Insiders & Politicians" below.
- **Local zone candidate (not released or deployed)**: the matched `reference/openapi.json`, `sdk-contract.json` and
  `alert-field-manifest.json` from producer revision `42ef1aa8984a6b9fd07ca7655e1927ebf8491083` are adopted for
  zone authoring (OpenAPI SHA-256 `7eb5e41102b68d24cc910163a3a470a8c6ede2b0a95d2f2885ca4474df497268`).
  Regenerate with `generate:api`; do not infer live API availability from this candidate. The test-only
  `src/lib/alerts/indicator-catalog.fixtures.json` copies that revision's catalog rows, never a runtime fallback.
- **Pin: Data API 19.5.0, deployed (Fly v307) and SDK 19.5.0 published** (API commit `3fde468b24cb9b48de1ecbb42627e4064a27b2ed`; tag
  `data-sdk-v19.5.0` on origin (`e354e77d`, peeling to `3fde468b`); producer revision `794cf363ac8dbf29ace77f425dd98490f9316591`; spec SHA-256
  `ea1368cab3ae688a31d5e8714da006c679d5d947b51f8fd58a7c50bae2d1a9de`, SDK manifest SHA-256
  `4af03c58cea9757ad3fdd31001d08a889702c0125cf18a1b15d57011b5abca41`, alert field manifest SHA-256
  `06b7115b058b8feafb30390aaa637c2d4fe203387eb15492d183a207c8a3bb6e`; backend `tasks/2-screener-company-fields/` task 4):
  `openapi.json`, `sdk-contract.json`, `alert-field-manifest.json` and `src/lib/screen/reference/screen-field-names.json`
  copied byte-identical from the API's `reference/`; `schema.d.ts` / `operations.gen.ts` regenerated. Fly version v307. The bundle also carries the 19.2 – 19.4 contracts (alerts
  latency, dated reference); `filing-form-selection.json` is untouched. Screener contract: `ScreenFieldEntry` serves
  `label`, `default_basis`, `value_type` (number | text | boolean | date); kinds `market`, `profile`, `ownership`; time
  basis `listing_fact`; twelve typed identity fields (text, `is_spac` boolean, `list_date` / `short_interest_as_of`
  dates, `sic` also `between` two whole numbers 0 – 9999); `ScreenCompanyRow` carries the typed properties and
  `value_flags` (`{field: ["class_a" | "provisional_close"]}`, an open enum).
  The Screen view (`src/components/screen/screen-view.tsx`, `src/lib/screen/screen-state.ts`): field pickers grouped by kind
  (Statement, Ratio, Growth, CAGR, Valuation, Dividend, Debt, Market, Profile, Ownership, Identity) with the served `label`
  and the key as secondary text (`DropdownSelectOption.detail` / `.group`); the control comes from `value_type`
  (`screenFilterInput`: text, boolean Yes / No, date, SIC range, chips); list values are chips (`TokenInput`, Enter commits,
  no comma split: SIC industry names contain commas), as are the Matrix companies; result cells render typed, a `class_a`
  / `provisional_close` badge (`VALUE_FLAGS`, tooltip = `title`) sits beside the flagged value in Screen and Matrix; the
  Catalog tab adds Value type and names the time basis (`timeBasisName`). Two presets (`SCREEN_PRESETS`: Value,
  Momentum) are plain drafts, disabled with a title until the catalog serves their fields (`closing_*` are published;
  `market_*` are `published=false` in the backend catalog until the owner publishes them).
- **Previous pin: Data API 19.1.0** (`data-sdk-v19.1.0` at `0b765e224b178a0f3b9072ccf392907e5d25ae92`, Fly v289, spec SHA-256
  `06c2ea1306ed42d6a89814282579c3debf1c7824b13825c045206820355d5b8d`, SDK manifest SHA-256
  `7a27c00261d5e07289604d950759b9ec457daaa554c69b441aa5b2e164e6f039`, alert field manifest SHA-256
  `646fc36ff211d4cd7095b854f652d672c367cdccbcd006a3aaea62b1d2987684`; reference producer revision
  `6b31c6084613e2342cc6bc567e61a09fc5cd90ea`; backend `tasks/old/X-statement-sankey/` task 7): `openapi.json`,
  `sdk-contract.json`, `alert-field-manifest.json` copied byte-identical from its `reference/`; `schema.d.ts` /
  `operations.gen.ts` regenerated (`pnpm generate:api`, `eslint --fix` on `schema.d.ts` only, `operations.gen.ts` as the
  generator writes it: the diff is only the new parameter). Additive: optional `fiscal_quarter` (1-4) on `/v1/segments` and
  `/v1/segments/detailed`, valid only with one fiscal year (`fiscal_year.gte` = `.lte`, or `gt + 1` = `lt - 1`) and
  `period` quarterly / ytd / ttm, else 400 (`fiscalQuarter` of `getV2Segments*`, checked first by
  `segmentsQuarterRule`; in the segments query keys). The Flow view asks the drawn quarter with it (see "Flow view").
- **Previous pin: Data API 19.0.0** (`data-sdk-v19.0.0` at `c9e2d1017b15a9ced7220caf12fb8a393a9b5ec8`, spec SHA-256
  `2c03ac74cde111a81b53616f598e66b8621f657e7af3b83570dec556a99b5a62`, SDK manifest SHA-256
  `82ab7353a0e958afda9ba6cf27feec37bc88990363c22e058f13f2d2dec9f902`, alert field manifest SHA-256
  `ee551cc4c71cb97d8029848aefc72375b90586eb967b8846b763041915779ef4`; reference producer revision
  `4e430ad38f38f7c8742c5fa297b61f3ca5cb2817`; backend `tasks/1-sec-api-gap-build/` task 7): `openapi.json`,
  `sdk-contract.json`, `alert-field-manifest.json` copied byte-identical from its `reference/` (`filing-form-selection.json`
  keeps its own alert-only pin: only its provenance changed). Breaking: `Holder` (`/v1/holders`) is a union by `source`
  — `HolderPosition` (13F, N-PORT, issuer files; `/v1/filers/{cik}/holdings` rows) and the slim `BeneficialHolder` of the
  new source `13dg` (current 13D / 13G filings of 5 % or more, one row per filing, percent of class, `details` path):
  the holders page has a "5 % holders (13D / 13G)" tab and overview section (no share pie). `/v1/beneficial-ownership`
  and `/v1/insider-sale-notices` read every company's filings of a filed window of at most 7 days without `company` /
  person (`/ownership-filings` reads the last 7 days by default and says so; a wider window sends nothing and says why);
  `supersedes_note` / `superseded_by` and `replaces_note` mark the chains; `executed_trades` (matched Form 4 sales) show
  on Form 144 notices. `accepted_at` / `acceptance_precision` on 13F holder, portfolio and change rows (an Accepted
  column; "Filing date only" when the SEC data set states only the date). `exhibit_type` on `/v1/search/filings` (the
  search's Exhibits filter, `/filings?searchExhibit=`), `cusip` / `isin` lookup and `Instrument.cusip` on
  `/v1/instruments` (`/instruments?id=`, a CUSIP column). The statement `calculation` fields (additive since 18.6.0: `AsReportedCalculationTerm {concept, weight}` /
  `StandardizedCalculationTerm {metric_id, weight}` on the detailed records and presentation nodes of the financials) are read by the
  Flow view of the Financials Standardized / As reported tabs (see "Flow view" under Data API v2).
- **Previous pin: Data API 18.5.0** (`data-sdk-v18.5.0` at `5de95c5159421c0c5e89d8f636252979041f637f`, Fly v283, spec SHA-256
  `1f8f28e94ca2745f0579199888b713419db0bbfb9540ae91872297fc124ab10a`; backend
  `tasks/financialdatasets-parity/9-pre-ipo-automation/` task 5): `openapi.json`, `sdk-contract.json`,
  `alert-field-manifest.json` from its `reference/` (byte-identical to the candidate adopted before the release; reference
  producer revision `dd1ca305be8fced9dcba779701743ffe0af36297`). `IpoFinancialSource.form` adds `F-1` / `F-1/A`;
  `currency` is any ISO 4217 code as stated. The IPO financials panel already prints the form and the period's own
  currency code (never `$`).
- **Previous pin: Data API debt schedules** (invinite-data-api `main` `706a9515ec9f108ff64b709f3b01a6f9e25494cd`, deployed; backend `tasks/debt-schedules/` task 7): `openapi.json`, `sdk-contract.json`, `alert-field-manifest.json` and `src/lib/screen/reference/screen-field-names.json` copied byte-identical from its `reference/` (spec SHA-256 `ab52cff8b40e09484a59871082beb076515350ff6072d8d6e0cf795160f98d85`, SDK manifest SHA-256 `14c325859e4cae4d83c43d4afba38631f39810a01fdf0baa16e9cb5c6d35ac8a`; `info.version` 2026-12-04): 18.3.0 plus `listDebtSchedules` (`GET /v1/financials/debt-schedules`, LITE, 1 credit) on `/$ticker/financials?view=debt-schedules`, and the six published debt maturity Screen keys (`debt_maturing_within_{1,3,5}y` + `_pct`, category `debt`, time basis `filed_disclosure`), which the catalog-driven Screen / Matrix / Catalog UI shows by their names.
- **Previous pin: Data API 18.3.0** (`data-sdk-v18.3.0` at `db147bbf8180ed8884e792206aa379d88c2fdaee`, spec SHA-256 `9fbee8f3c0b48e77717564e6322af129ef0dd0de3bbe9d72ac81c4a2ecbfd24c`; backend `tasks/screener-market-dividend-ownership/` task 5): `getDividendSummary` on `/$ticker/dividends`; Screen filters on the three `*_years_confirmed` fields offer "At least 5 / 10 years" (sets `gte` and the same input); an expired Screen / Matrix cursor (`cursor_mismatch` past page 1) drops the cached pages and restarts at page 1; the field catalog shows time basis and coverage note.
- **Previous pin: Data API 18.1.0 candidate** (invinite-data-api #174 at `f59e914a`, producer revision `845cd74e`; not yet a released tag — re-copy from the release tag once it exists): OpenAPI SHA-256 `94332ae7262e31ddd96dfa0fac148994271e9269d8597474bff447b9181a7819`, SDK manifest `87fa724d459c46ff9a745c77323e5c953af83fdb44cd70dff6a538bab667ebbc`, alert field manifest `14ee671d1cda11259d03e90ffcd7c5ba5cc453615a249f1e7a046c07d0d88061`, plus the matching `screen-field-names.json`. Adds `as_of` / `filing` on ratios, growth, CAGR and segments, `as_of` on Screen / Matrix (see "Financials and screening history") and `getIpoFinancials` (pre-IPO statements).
- **Previous pin: Data API 18.0.0** (`data-sdk-v18.0.0`, reference `52c029168`, API `b17d198d`, Fly v263; v264 carries the same contract): OpenAPI SHA-256 `ac352eb1a55768f9d3ec9c8c47f26b4b5b78896e36f64730807ecd42df95aef0`, SDK manifest `e09e07f0b157544147c1028bd33b41cdb3e315282ffeea7244cc198ee1f054a8`, alert field manifest `e5e640f18e6db84fe29abeb549db426e91aae453a06f4222cc83d21cf79fd832`. Both 13F Changes views offer the previous available verified report without changing the adjacent default. Show each row’s actual dates; a changed comparison starts a new cursor chain.
- **Previous pin: Data API 17.1.0** (`data-sdk-v17.1.0`, Fly v261): live API `140e40e5bff`; SDK manifest provenance revision `82044db6c2fd911a2edb5b32a27d8b76ef2f1adc`. The paired producer files have SHA-256 `6e585325e0dea33052aa09dc2285288511a5269af7ea98e8d25d069c2c7e04b6` (OpenAPI) and `e2ea45281d81b8e7cd59c84410140863f10d3f2afda59440517953158e30a6d3` (SDK manifest). The dashboard generates locally and does not install the SDK. Six alert diagnostics routes in the bundle have no dashboard caller in this change.
- **Screener field names**: `src/lib/screen/reference/screen-field-names.json` is the byte-identical producer reference for the registry of the pinned Data API (465 metric fields incl. the six debt maturity and eleven technical keys, and 12 identity fields). `screen-field-names.ts` resolves exact Screen keys with basis/horizon qualifiers and separately resolves base metric IDs for Financials, Alerts and the Mapping rules filter. Catalog shows Field and Name; selectors and result headers show names. Unknown IDs retain their fallback. Names never change requests, query keys, persisted values or exports and add no runtime requests. See `tasks/screener-field-names/README.md` for refresh and verification.
- **Search prices**: `searchBaseCostText` in `src/components/search/search-box.tsx` reads `OPERATIONS[operationId].credits` for filings, transcripts (scoped and cross-company), investor documents and news. The 18.0 base is two credits per request, including a request for another filings page. A filings result with no hits and no lexical index coverage is waived. `X-Credits-Charged` reports the actual debit; do not use the generic row-surcharge hint for these search labels. The shared search cap defaults to 60 requests per rolling minute per account; it is separate from billing, the SEC candidate cap and existing admission rules.
- **Previous pin: Data API 17.0.0** (`data-sdk-v17.0.0`, API `771ccd5c0f33c7975228a66957a1ae52dfbca093`, Fly v256, npm `@invinite-org/data-api-client@17.0.0`; OpenAPI SHA-256 `daa8416310fa74310d366d9d98f3e26a8952ea4538f6dac4645e9013d88e4c41`, SDK manifest SHA-256 `bd1d1c668a6d05dc359da11edf3c87b1abff4c1299dde0deea9f6b8ac745aa59`; invinite `tasks-julian/todo-0/data-api-free-trial-payg-lite` task 5). Reach, not shape: no `x-tier` moved; FREE is a trial of every operation PRO reaches except live audio, the `/v1/webhooks` routes and the stream; `payg` ranks LITE with LITE's licence column; the problem codes `free_ip_rate_limited` / `free_ip_credits_exhausted` (429) are new.
- **Previous pin: Data API 16.0.0** (`data-sdk-v16.0.0`, API `825e56413a9f0dbd534d26df30557d781ada32c6`, Fly v253, npm `@invinite-org/data-api-client@16.0.0`; OpenAPI SHA-256 `319df4c3dec01fa70bbca68b385e56ab8e16d562c21addde2594f203d2caa605`, SDK manifest SHA-256 `5fef51d71bca58a72bf3f69f7cb0a1f6cefb3b3fe430196f9bf9fbbbf2ea4636`; both are the API's `reference/` files at the tag). Guidance semantics: required nullable `statement_kind` (`outlook`, `capital_allocation_intent`, `dividend_declared`, `repurchase_authorized`; null = unclassified), the `statement_kind` list filter (+ query-only `unclassified`), canonical `metric_normalized` keys (`x-guidance-metrics`; the generic `other` is retired), `listIndicatorCatalog` and the template `equivalent_condition`.
- **Previous pin: Data API 15.5.0** (`data-sdk-v15.5.0`, API `afff37ed9c3dcc376c688a0de6fec91214ec9c60`, npm `@invinite-org/data-api-client@15.5.0`; OpenAPI SHA-256 `69993090d4e29dee421cc24291270687ea4639ac35a41a1a890ff2461c358428`, SDK manifest SHA-256 `38217f9e63fcaa754ca9713710f865e64bc0466d80a06c282d4eae29cc223174`). It adds the `filing` condition's `items` (8-K items), turns `insider_trade` `codes` into the catalogued Form 4 enum, and adds `listFilingItemCatalog` (`GET /v1/catalog/form-8k-items`) and `listInsiderTransactionCodeCatalog` (`GET /v1/catalog/form4-transaction-codes`); and alert management (alerts, alert events, alert users, webhooks, scripts, alert templates) costs 0 credits (`x-credits` 0; the resolver and the reference catalogs keep 1), so no alert page copy names a credit cost. `alert-subjects.openapi.json` stays on its 15.4.0 adoption.
- **Previous pin: Data API 15.4.0** (`data-sdk-v15.4.0`, API `48e0745849f78f05fb026a77e6e0497fec51503b`, Fly v247, OpenAPI SHA-256 `8685b668e77fb23b6647290c8b31ad2e403c8fac760d064b6a63b2815a67ef85`, SDK manifest SHA-256 `0bb23203e13bf24d7c9c4922e62df63da7c14b7143d577ab82ec4b7eacaf3e2a`). It adds the four 13F period-range filters.
- **schema.d.ts**: Auto-generated TypeScript types from OpenAPI spec. Regenerate with `pnpm run generate:api`
- **types.ts**: Derived response/entity types using the `ApiResponse` helper to extract typed responses from schema
- **client.server.ts**: Creates typed `openapi-fetch` client with Bearer auth
- **server-functions.ts**: TanStack Start server functions (`createServerFn`) with Zod validation. These run on the server and handle API calls. Every RPC whose input includes a key uses POST to keep the key out of its URL. Upstream reads retain GET
- **queries.ts**: React Query hooks (`useQuery`/`useInfiniteQuery`) that call server functions. Each hook manages API key from store and shows error toasts
- **errors.ts**: `ApiRequestError` (`status`, `code` = the body's `error`, `body`). Every earnings server function throws it via `throwApiError(error, response)`; the shared earnings hook helpers (`useEarningsQuery` / `useEarningsInfinite` in `queries.ts`) revive it on the client (`rethrowApiError` → `fromSerialized`: a server function's thrown Error crosses to the client as a plain `Error` with its own properties) and never retry an API answer (`retryUnlessApiError`). A hook with `errorMessage: null` is status-aware — no toast, the page renders the state: event, transcript, press release, stats, comparison, prosody, price attribution (a 404 `not_found` is a page state there: not derived yet / first call, the reason in `detail`), audio, slides, investor documents / document search, transcript search, live audio (403 `forbidden` = audio refused, 503 `unavailable` = media outage / search off) and the live list (its 15-s refetch would otherwise toast on every failure; the "Live now" strip shows a one-line note). The other earnings hooks toast with their `errorMessage`. The REST plan gate is the `403` problem `plan_required` (the legacy `403 { error: "Forbidden" }` is still read) (`isTierError`; `forbidden_tier` is the WebSocket's code). A v2 problem+json body is read too (see "Data API v2"). Non-earnings hooks keep their own pattern (raw `throw error` + `useErrorToast`)
  - **What to do about a refusal (Data API 20.1)**: `ApiErrorBody` keeps `action` (an unknown one reads as `stop`),
    `remedy`, `retryable`, `retryAfterMs`, `omittedCount`, `docsUrl` (only a page under `https://data.invinite.com/docs/`,
    else dropped) and every typed member of `errors[]`; other members stay in `extensions` as sent, objects included.
    `ProblemDetails` (`src/components/ui/problem-details.tsx`) renders them: `ErrorState` shows it for any `error` it is
    given (pass `error=`, not a text), `RequestErrorState`'s 400 and the request panel too. Forms place
    `paramProblemsOf(error)` with `paramProblemText` (detail + fix) under their fields; toasts use `errorDescription`.
  - A server function's own zod refusal arrives as an `Error` whose message is a JSON list of issues:
    `fromSerialized` reads it as a 400 `invalid_parameter` with `errors[]`, so no page shows raw JSON.
- **Earnings calls**: public Event types omit capture scheduler metadata while transports still accept current and candidate responses. `useV2LiveEvents(enabled, company?)` asks authoritative live membership (the API already excludes replay), shared globally or CIK-scoped for a visible detail. Only fresh successful complete scoped absence after observing a live event, or an authoritative socket/media completion signal, establishes its end. Failed, stale or truncated reads preserve uncertainty. The active detail uses one 30-second availability interval for at most ten minutes per explicit activation/manual refresh, visible/authorized/nonterminal only; `has_transcript` immediately stops it. Explicit key selection/removal changes the activation context; data updates and visibility never restart its deadline. A queued callback checks deadline/visibility again before network work. No per-row polling or capture-state inference. Existing one-paid-live-audio request plus explicit retry, socket authorization/sync and file handover remain.

### SEC document store (the SEC family of the Data API: filers, filings, document versions, holdings, filing search)

- **API layer**: the old `/v1/sec/*` routes were deleted with the old v1 API (backend data-api-v2 task 12, 2026-11-11); every SEC view reads the redesigned operations (see "Data API v2"): `getV2Filers` (`GET /v1/filers?q=`, one page of ≤ 50, `useV2Filers`), `getV2FilingSearch` (`GET /v1/search/filings`, `symbol` = ticker, fund key or CIK, `mode`, `case_sensitive` boolean only with `literal`, cursor; `useV2FilingSearchInfinite`), `getV2Filings` / `getV2Filing` / `getV2DocumentVersion` / `getV2DocumentFigure` / `getHolders` / `getFilerHoldings`. Types `V2FilersResponse` / `V2FilerMatch` / `V2FilingSearchResponse` / `V2FilingSearchHit` / `SecSearchCoverage` (= `meta.index`) / `SecSearchMode` / `SecReadinessStatus` in `types.ts` (`SecJson` narrows the spec's free-form nested objects to `JsonValue`). Not ported (no contract equivalent): the metric-export download (`/v1/sec/exports/*`) and the section outline hook — both had no UI
- **Readiness** (`src/lib/sec/readiness.ts`): `secErrorState` classifies the problems (403 `excluded` vs the plan gate `plan_required`, 404 `not_covered` → unknown except on the two manager-quarter operations, where the heading stays neutral and the API detail identifies an unknown manager when proven, 503 `unavailable` → not_ready, 400, 409 `restart_required`, 413), `v2CoverageState` a 200's `meta.coverage` (pending / partial); `reasonText` / `coverageReasonText` (earnings + SEC coverage reasons, generic fallback); `isV2GenuineEmpty` = complete coverage, `isSearchGenuineEmpty` = complete page coverage AND a complete `meta.index`. `src/components/sec/sec-readiness-notice.tsx` `SecReadinessNotice` (`error` | `coverage`) renders every state; never an empty result
- **View models** (`src/lib/sec/source.ts`): guards over the free JSON (never `as`): `toV2FilingDocuments`, `toBlocks`, `pageLabel` (printed label only when present AND `quality.printed_labels_trusted`, else "p. N (ordinal)"), `citationText` (version + block + page, never a URL), block ranges `blocksFrom` / `blocksBefore` / `blocksLeadingTo` (paging inside one document), `toSecHitView` (a search hit: the cited block = the first `document_spans[].blocks[].block_id`, the original = `citation.source.url`), `toMetaSource`, `latest13fPeriodEnd`, `recentQuarterEnds`. `parity.ts`: the `$ticker/filings` list on `/v1/filings`: `toFilingListRow` (`report_date` → fiscal / calendar quarter via `useCompanyFiscalPeriods` = every cursor page of `/v1/fiscal-periods?company=`, matched by `period_end`), `formTypesOfFacet` (picker = `meta.form_facet`), `primaryDocumentOf` (the HTML view = the primary document's public `source_url`, the filing loaded only when a row is opened; null → "No public copy yet" + the source panel; a primary that is no `.htm` / `.html` — a Form 3 / 4 / 5's XML — is never framed: "No HTML document" + the original + the source panel); pages by `next_cursor`. Fixtures (tests only): `v2-fixtures.ts` (filings, filing, document version, filers, filing search, holdings, …); the two calendar events live in `src/lib/earnings/calendar-fixtures.ts`. `no-direct-sec-calls.test.ts`: no code path requests sec.gov or an LLM host (sec.gov only as an outbound link)
- **Panel** (`src/components/sec/sec-source-panel.tsx`): `SecSourceDialog({ target })` / `SecSourcePanel` — a filing (`{ kind: "filing", accession }`: `/v1/filings/{accession}?expand=documents` → "Read" a document with a `current_version_id`) or a citation (`{ kind: "citation", accession, filename, blockId }`: `/v1/filings/{accession}/documents/{name}` from a few blocks before the block, highlighted; `V2DocumentReader({ accession, filename, focusBlockId? })`; the newest version is read). Pure views `V2FilingDocumentsView`, `SecBlocksView` (footnotes beside their block, "Footnote bN" navigates, "Open figure" → `SecFigureView` = the public `image.url` or "The image has no public copy yet", previous / next blocks), tested in `src/routes/-tests/sec-source-panel.test.tsx`
- **Entry points**: `$ticker/filings` rows → "Documents" (the panel's `filing` target); `$ticker/filings` "Search text" (`sec-filing-search.tsx` `SecFilingSearch({ symbol })` = the page's ticker; Keyword / Exact + Match case; one credit base cost per request; "More results" by cursor; 503 `unavailable` = "SEC filing search is not switched on yet"; hits open their cited block); `sec-filer-lookup.tsx` (`cikOf`, `SecFilerMatches`; its `SecFilerLookup` card left the landing page 2026-11-26), the top-bar search's Institutions & filers group, `/institutions` and the holders / holdings / portfolio cells → `/sec/$cik` (`src/routes/sec/$cik.tsx`, outside `$ticker`: no ticker invented; the sidebar's context lists its blocks as anchors, `FILER_ANCHORS`): filer identity + lifecycle from `/v1/filers/{cik}` (see "Data API v2"), a "Fund" block (`SecFundView`) from the same request's `expand=fund` (Data API release 5.7, backend us-universe sublist 2 task 4: one row per series — name (a unit trust without a series name, fund key `cik:…`, reads as the filer) + ETF badge, exchange MIC, class tickers, net expense ratio, net assets with scope "this fund" / "series total, all share classes" (`netAssetsScopeText`, as on the fund overview) and date, 1y / 5y / 10y returns of the expense ratio's class; fractions shown as percent; `fund: null` = no block), a "Private offerings (Form D)" block (`SecPrivateOfferingsView`; Data API release 5.7, backend us-universe sublist 2 task 6) from the same request's `expand=private_offerings` summary (count, first / latest filed, total sold, latest exemptions with short labels `exemptionLabel`) and, only when the count is above 0, the rows of `useV2OfferingsInfinite` = `GET /v1/offerings?company=<cik>` (`getV2Offerings`; latest filing, offering id = Form D file number or first accession, amendments, industry, exemptions, offering size or "Indefinite", sold, investors; "More offerings" by cursor; `private_offerings: null` = no block), filings `/v1/filings?symbol=<cik>` (form facet, cursor; `symbol=` takes any SEC filer CIK since Data API 12.3 — a pre-IPO issuer's S-1 / S-4 / 424B rows answer 200 with `symbol: null`; before 12.3 an unlisted filer answered 404) → panel, and for a 13F manager (phase `manager` or a 13F form in the facet) the portfolio `/v1/filers/{cik}/holdings?period_end=` (`useFilerHoldingsInfinite`, the `Holder` row; a fund registrant answers 404 naming `/v1/funds/{fund_key}/holdings`) on a click (`meta.coverage` / `pinned_at` / `counting` via `V2MetaLine`, "More positions" by cursor) (`sec-filer-views.tsx`, tested in `sec-filer.test.tsx`)
- **IPO statements entry points**: `/ipo-calendar` has a compact Statements column immediately after Issuer; Sources
  contains only Registration / Listing badges. `src/components/ipo/ipo-statements.tsx` shares the native button
  availability and dialog shell with `/sec/$cik` (`SecIpoStatements`, near identity). The SEC page asks one bounded
  `/v1/ipos?company=<normalized CIK>` metadata page independently of lifecycle phase and filing form filters, with
  automatic refresh disabled; further offerings load only on a click. Every stated company / registration CIK must
  match. Each offering shows its track and offering ID, with explicit selection (`?ipo=`), never an inferred sibling; an
  earlier id of a listed offering opens it under its current one (one `getIpo`, only when the list lacks the id).
  Ready statements (including F-1) remain available; unknown S-1 and F-1 availability are inspectable; explicit false
  (every listing-only offering) has no action. `IpoFinancialsPanel` loads only after selection with offering-scoped
  controls (basis, statement, original vs amendment filing / as-of, reported-only, proof), exact BigInt decimal
  formatting, in-place canonical proof & exhibit links, zero company/screener queries, and no prefetch or polling.
  Panel controls are our primitives only (`SegmentedButtons` basis, `DropdownSelect` statement / filing scope, `Input`
  accession, `DateInput` as-of committed on blur, `SwitchControl` Reported only / Formula proof); column heads and cell
  windows use `formatDay`; loading is a skeleton. A `/v1/ipos?company=<cik>` 404 `not_covered` (the API resolves
  `company=` only through `/v1/instruments`, so a pre-IPO filer without a listing is refused) reads "can't be looked up
  by CIK yet" with a link to `/ipo-calendar`, never "Not known to the SEC store". `secErrorState` maps the dashboard's
  own 409 `contract_pin_mismatch` to `reload_required` (a "Reload page" notice), never to "results changed — run it again".
- **Shared search pieces**: `src/components/search/search-highlight.tsx` (`SpanHighlightedText`, `HighlightedText`, `SearchCoverageNote`), re-exported by `ask-this-call.tsx`; `Notice` lives in `src/components/ui/notice.tsx` (re-exported by `media-state.tsx`)

### Filings (backend `tasks/data-api-dashboard` O7 group 3)

- **`$ticker/filings`**: `?form=&items=&from=&to=&sort=asc&live=true&search=true&source=&block=&filing=&docs=` —
  `items` (8-K items, a comma list in the URL; the filter is a searchable multi-select of `FORM_8K_ITEM_CODES` — the
  `filing` alert's `items` enum — titled by `useFilingItemNames`, a URL code outside the enum stays shown) and the filed-day range go to `/v1/filings` as `items` / `filed_at.gte` / `.lte`
  (the spec's `format: date`: an instant is a 400; `useV2FilingsInfinite` `from` / `to` / `items`); columns Items,
  "Details" (`/filings/$accession`), HTML, Documents, EDGAR (the row's `edgar_index_url`, outbound); the header's
  `meta` line = `facetSummary` (one form's count + `newest_filing_date`, else the newest filing); header actions = alert
  entry point + Live, the `FilterBar` = Form type, 8-K items, Filed + trailing "Search text" ("Reset filters" clears
  `form` / `items` / `from` / `to`). "Search text" opens
  `SecFilingSearch` for the page's symbol — stocks and funds alike (`[FU2870]`: an ETF / closed-end fund page searches
  its SEC filings; `symbol=` takes the fund's ticker, a series is searched alone). "Live" = `useLiveFilings` (below):
  rows whose frame `ticker` is the page's symbol join a newest-first list without an end date / items filter, marked
  "New" (`mergeLiveRows`).
- **Live filings** (`src/lib/live/use-live-filings.ts`, pure `live-filings.ts`, frame `parseFilingFrame` /
  `newFilingFrameSchema` in `ws-frames.ts`): `new_filing` frames reach EVERY connection of `/v1/stream` (channel
  `filings`, STANDARD; IDA `ablyRealtimeListener.ts` `broadcastToAll`) — no subscribe frame, nothing sent. One per
  accession, newest first, ≤ 200; nothing is replayed. Close 4001 / 4003 / 4029 stop (no reconnect loop) and turn the
  switch off with `LiveStopNotice`; other closes reconnect 1 s → 30 s × 10. The socket is not an HTTP request
  and is not in the API inspector. Page wiring: `$ticker/filings/-components/use-live-filings-feed.ts`.
- **Macro rollout compatibility**: offers in the Market menu and home cards are static and never prefetch billed data. `MacroAvailability` waits for the active key's `/v1/me` before mounting the Free macro catalog tab or a family page. Only a successful response advertising `Macro` enables their queries and Live controls. A legacy response shows availability with an unmetered account recheck; the general alerts picker and type filter omit macro for that account.
- **US macro live and alerts**: `MacroPageActions` gates the browser socket on `planStreams` (the stream tier at its path: neither the Free trial nor pay-as-you-go opens one). Each macro page opens the socket only after the reader selects Live. After acknowledgement, and for affected series and period ranges, cancel in-flight data reads, invalidate matching cached observations and refetch only active queries. The current REST page is authoritative across distinct releases. Treasury curves refresh together. The last accepted release and version remain visible even for an unchanged headline. The socket bills no credits (it needs the stream tier; the note shown to an eligible plan says "included in your plan", never "free") and the ordinary REST refreshes are metered. A Lite key can use the separately entitled macro alert form. Its series, fields and units come from `MACRO_ALERT_SERIES`, generated from the pinned Data API contract.
- **Live on by default** (owner 2026-11-27): `/filings`, `/$ticker/filings`, `/$ticker/news` and `/news-feed` switch
  Live on when this browser holds a key and `/v1/me`'s plan reaches `STREAM_TIER` at `/v1/stream` (never `free` or `payg`: `planStreams` /
  `useLiveDefault` of `src/lib/live/live-default.ts`, also the macro pages' gate). The URL writes only a departure from
  that default (`liveParam`: `?live=false` / `?live=true`); a stop writes off (never a reconnect loop); oldest-first
  pauses news Live without rewriting it. Market-wide REST prefill: invinite-data-api `tasks/market-wide-filings-list/`
  task 7 and backend `tasks/old/X-market-wide-news-and-search/X-9-dashboard-data-layer-and-search.md` (one keyset pager for both).
- **No stored key** (2026-11-26; hosted fallback removed 2026-12-01): in production a REST request without a key in
  this browser uses NO server key (`missing_api_key` 401 → the onboarding / key state); only `vite dev` falls back to
  the local `.env`'s `INVINITE_DATA_API_KEY` (`localDevFallbackKey`, `client.server.ts`); the sockets never (it
  never reaches the browser). A feed switched on without a key in this browser opens nothing and reports `no_key`
  (`feedMode` in `stream-socket.ts`; filings, news, macro, alerts): the pill says "API key needed", `/filings` says
  `LIVE_NO_KEY_TEXT` — never "Connecting…" forever.
- **One stream socket, one switch**: `src/lib/live/stream-socket.ts` `openStreamSocket` is ONE shared `/v1/stream`
  socket per browser tab for the channel hooks `use-live-filings.ts`, `use-live-news.ts`, `use-live-alerts.ts` and
  `use-live-macro.ts` (the API admits PRO / Enterprise 1 concurrent socket per account unless an enterprise deal sets
  `wsConnections`, else 4029): ref-counted by URL, every frame reaches every feed (each parser drops the other
  channels'), a feed's stop / dispose sends only its `unsubscribe`, the socket closes `LINGER_MS` (2 s) after the last
  feed leaves so a page change reuses it; `resetStreamConnections` in hook tests' `afterEach`; tested in
  `stream-socket.test.ts` (admission closes
  `admissionCloses` 4001 / 4003 / 4029 = final stops, backoff 1 s → 30 s × 10 then `CONNECTION_LOST`, the channel's
  10-s re-subscribe `resubscribeLater`, unsubscribe + close on a stop or dispose); a hook owns only its channel
  (subscribe frame, frame parsing, what it keeps). `use-live-transcript.ts` keeps its own loop (resume by `since_seq`,
  stalled timer) and shares only the backoff constants. The switch + pill + stop notice of filings and news is
  `src/components/live/live-toggle.tsx` (`LiveToggle`, `LiveStopNotice` with `LIVE_FILINGS_PLAN_NOTE` /
  `LIVE_NEWS_PLAN_NOTE`); the alert event feed keeps its "Live: on / off" header button.
- **`/filings`** (`src/routes/filings/index.tsx`, Data API 12.3): "Latest filings" = `useLatestFilingsPage` →
  `/v1/filings` WITHOUT `symbol` (no window sent: the API's last 7 New York days, open end; 100 a page, one page per
  keyset cursor with the shared pager `src/lib/keyset-pager.ts` + `KeysetPagerNav`, like the News pages; `?form=` is
  sent as `form` and is the pager's key, so a change starts at page 1; `staleTime` 30 s = the API's answer cache, so a
  tab shown again after that refetches through React Query's focus refetch — no polling), merged with the live stream
  (on by default when the plan reaches the stream, `?live=false` off — an old `?paused=true` too): `mergeLatest` (`src/lib/live/live-filings.ts`: `LatestFilingRow`, `fromRestFiling` /
  `fromLiveFiling`, CIKs padded to 10 digits) puts the live rows that are not listed on top of PAGE 1 (newest arrival
  first; ≤ 200 live rows, `MAX_LIVE_FILINGS`; listed rows never cut, never re-sorted — the API order is the order), an
  accession in both is shown once, as listed, keeping its arrival; `?form=` also filters the live frames in the browser
  (`hasLiveForm`, a count line while it hides some). A socket reconnect refetches page 1 (the stream replays nothing).
  The REST list is a superset of the stream (Form 4 owners, 13F managers, Form D filers never arrive live). Columns:
  Filed (`filed_at` instant when known, else the day: an after-hours filing carries the next business day), Form, Filer
  (ticker badge → `/$ticker/filings` + the filer name, else the name → `/sec/$cik`, else `CIK …`; a null `symbol` never
  reads "null"), Proposed tickers (live rows), Period, Filing (→ `/filings/$accession`); Export = the shown rows.
  States: skeleton rows while page 1 loads and nothing arrived, a REST error (`SecReadinessNotice`) ABOVE the table with
  the live rows still shown, empty = "No filings in the last 7 days." / "No <forms> filings in the last 7 days." (+ "The
  live feed is off." when off). **Arrival flash**: a live frame received AFTER page 1 settled (a frame before it came
  "with" the prefill; a row that appears by a refetch never flashes) flashes for `ARRIVAL_FLASH_MS` 2.5 s
  (`src/lib/live/use-arrival-flash.ts` `useArrivalFlash`: one timer per arrival, nothing while paused) with
  `.row-arrive` (`src/styles.css` `@keyframes filing-arrive`: a primary-colour flicker in the first ~0.6 s, then a fade
  to transparent; NO fill mode, so the row's hover fill applies as soon as it ends; reduced motion = a static 15 % tint
  for the 2.5 s); `DataTable getRowId` = the accession, so a row added on top never re-keys (and restarts) the rows
  below. Then "Search every filer"
  (`SecFilingSearch marketWide symbol=""`: `/v1/search/filings` without `symbol`; filters `?searchForm=&searchItem=
  &filedFrom=&filedTo=` committed on Search only — each page request has the generated base cost (with the filings waiver above); `SearchMatchesNote` states
  `meta.index.matches` — examined / total or "at least", order, `complete_since`, filed range — and `hint` /
  `narrow_with`; a hit links `/filings/$accession`, since a hit names no company). Layout (ui-redesign task 9): the Live
  switch in the `PageHeader`'s actions, `Section` "Latest filings" (a `FilterBar` "Forms") and `Section` "Search every
  filer"; `SecFilingSearch`'s filters (Form, Section items, Filed) are a `FilterBar` inside its form (Reset clears the
  draft only) and `SearchMatchesNote` is the first line of the results.
- **`/filings/$accession`** (`src/routes/filings/$accession.tsx`, pure views `-components/filing-detail-views.tsx`):
  header from `useV2Filing(accession, ["documents"])` (the cache the HTML dialog and source panel share; a malformed
  `$accession` — `isAccessionParam` — asks nothing and says "… is not an accession number"); tabs
  `?tab=` Documents (default) · Facts (`/facts`, `?tag=` concepts) · Notes (`/notes`, `?noteTag=`) · Review chain
  (`/review-chain`, `?depth=` 1–6, `?direction=up|down`; nodes / edges / twins / completeness are free JSON read through
  guards) · Holdings (`/holdings`, only for `hasFiledHoldings` = 13F-HR* / NPORT-P*; `meta.family`) · Parties &
  relations (a second `useV2Filing(…, ["parties", "relations"])` on open). Each tab's hook runs only while it is open.
  Documents: "Read" / "Sections" per readable document (`V2FilingDocumentsView` `extraActions`) open it below:
  `?document=<filename>&panel=sections&block=&outline=legacy` — the reader at `?block=`, or the section outline
  (`/sections`; a heading opens its first block, `sectionStartBlock`). There is no per-document fact places view:
  `/v1/fact-places` needs a `fact` (Data API 22.0.0); "Explain this number" uses it.
  Layout (ui-redesign task 9): title = form · ticker (else CIK) · filed day, `meta` = the instrument / filer / EDGAR
  links, a `StatGrid` (accession with copy, period, items, accepted); line tabs; the documents table (`Table` primitives,
  `V2FilingDocumentsView summary={false}`: the header states form / filed / period) with ghost Read / Sections
  (no upgrade label on ordinary reads); the open document is a `Section` (file name, `SegmentedButtons`
  Text / Sections, Close); concept, hops / direction and outline filters are `FilterBar`s.
  `SecListFrame` puts `V2MetaLine` in the `DataTable` toolbar beside the count.
- **`/sec/datasets` "Bulk data & exports"** (`src/routes/sec/datasets.tsx`; nav label "All metrics as a file"): line tabs
  `?tab=` Files (default, explicit `files` after selection) · Exports (`exports`) · Releases (`releases`). Explicit tab
  selection overrides export-prefill inference; switching tabs preserves the Screen columns and period pins.
  Available on every plan (no client-side plan
  gate; any 403 renders via `SecReadinessNotice` as the API's own answer); only the open tab asks. Signed download
  links last 1 hour and export files are kept for 24 hours; bulk downloads are billed in credits (exports: 1 credit per
  1,000 values, minimum 5, 0 for empty updates; SEC files: 1 credit per started MB). **Files** (`-components/bulk-files-view.tsx`
  `BulkFilesView`): a `FilterBar` (Data set, Kind Parsed / Raw SEC file, Format — the kind's formats: parsed CSV.gz /
  Parquet, raw Zip / CSV (`icsc` is a bare CSV) —, Released `DayRange`, Current / Show superseded) in the URL
  `?dataset=&kind=&format=&from=&to=&superseded=true`, the `listBulkFiles` rows (`useBulkFilesInfinite`) with a Download
  button naming each file's credit price. **Exports** (`-components/bulk-exports-tab.tsx` wiring, pure views in
  `bulk-exports-view.tsx`): `BulkExportForm` supports `"Metrics (all companies)"` (`metrics` — column picker backed by
  `getScreenFieldPage` with search, `"All fields"` -> `["*"]`, mixed-period pins, default period `basis`, mode Today /
  On a day / Filing range, optional companies, `include_delisted`, format CSV / CSV.gz / Parquet, credit estimate
  `max(5, ceil(rows * columns / 1000))`) and the four SEC company exports (`f13`, `f345`, `formd`, `nport`). Every create
  or update requires explicit approval of a positive `max_credits` ceiling before submitting (never unlimited; cancel
  sends no request). Immediate-ready exports within ceiling start downloading right away; over-ceiling ready exports
  display the actual quote and require fresh approval before calling download. Export downloads always send the
  approved positive `max_credits` ceiling; a missing approval after reload or tab unmount requires a new confirmation.
  Approval captures the displayed quote, cannot grow during polling, and is invalidated by an API-key change.
  Late answers after a key change or create-tab unmount never start a download. SDK handoffs include explicit CSV
  format and separate latest/dated paths. Ready/expired latest `metrics` exports
  within 60 days offer `"Get changes since this export"` (disabled beyond 60 days), with a 1-sentence contract note,
  guide link, and distinct empty (`"No changes, 0 credits"`) vs removal-only wording. Update rows are labelled
  `"Update of <id>"` with changed/removed counts. **Releases**: `SecDatasetsView` = `GET /v1/datasets`
  (`useV2DatasetsInfinite(enabled)`). **Download & credential redaction** (`-components/bulk-download-button.tsx`,
  `mutations.ts`, `request-meta.ts`): top-level (`url`) and nested (`download.url`) signed URLs are stripped before
  React Query caches the mutation result (`detachSignedDownloadUrl` / `consumeSignedDownloadUrl`), and `redactAnswerFor`
  redacts both `url` and `download.url` to `"[redacted]"` in the request panel, Copy and Download as JSON.
- Tests: `src/routes/-tests/bulk-downloads.test.tsx` (bulk data page: filters → URL, download on click only, 429,
  plan gate, form 400 / idempotency, polling, expired rows), `src/lib/sec/bulk.test.ts`, `src/lib/api/bulk-requests.test.ts`,
  `src/routes/-tests/filing-detail.test.tsx` (tabs, data sets, live list), `filings-page.test.tsx` (items,
  EDGAR, details, live row, facet line), `sec-search.test.tsx` (market-wide cap note, filters on submit),
  `src/lib/live/live-filings.test.ts`, the filings cases of `ws-frames.test.ts`, `v2-sec-queries.test.tsx`; fixtures
  `src/lib/sec/filing-detail-fixtures.ts` (tests only).

### Data API v2 (served under `/v1` since 2026-11-11; backend tasks/data-api-v2 tasks 4–12)

- **The cut-over (backend data-api-v2 task 12, owner decision 2026-11-11; pinned spec `info.version` 2026-11-11, invinite-data-api `0cfaa6f`)**: the OLD v1 API was deleted (`/v1/company/*`, `/v1/standardized/*`, `/v1/as-reported/*`, `/v1/sec/*`, `/v1/earnings-calls/*`, `/v1/ws`, …) and the redesigned v2 contract renamed to `/v1` (same operationIds, schemas, envelopes, problem codes; every `/v2/*` path answers 404). Every call of this app is on that contract: search = `GET /v1/instruments?q=` (`getInstruments`, `useInstrumentSearch`; see "Instruments and funds"), the layout = `useInstrument` (`GET /v1/instruments/{symbol}`), the news / documents / stock overview company details = `useV2Company` (`GET /v1/companies/{company}`, stocks only), fiscal periods = `/v1/fiscal-periods`, the SEC views as in "SEC document store", the realtime socket = `WS /v1/stream` (channels `events.live` and `news`). The `V2*` / `getV2*` / `useV2*` names, `v2.ts` and the `v2-*` file names are kept from when the contract was `/v2`; below, "v1" names the deleted old API. Pages: company overview (`$ticker/index.tsx`: `useV2Company(ticker, { expand: ["coverage"] })` — the `Company` object itself, a "Data available" card of the coverage families with their `through` day (`coverageEntries` in `src/lib/api/v2.ts`), the CIK links `/sec/$cik` via `filer_cik`, 404 `not_covered` = a notice), dividends (`useV2DividendsInfinite`, `symbol` = the ticker of any instrument, sort `-ex_date`), stock splits (`useV2SplitsInfinite`, `-execution_date`), market holidays (`useV2MarketHolidaysInfinite`, `-date`) and `/sec/$cik` identity + lifecycle (`useV2Filer(cik, V2_FILER_EXPANDS)` (lifecycle, proposed symbols, former names, former tickers, successors, fund, private offerings) → `SecFilerHeader` / `SecLifecycleView` in `sec-filer-views.tsx`: listing or "No ticker", phase, the snake_case `lifecycle` (phase, kind, first_public_seen_at, last_observed_at, registration_tracks with their review status, pending_actions, warnings; `null` = "No lifecycle evidence"), proposed symbols, successors, former names; 403 `excluded` / 404 `not_covered` / 503 `unavailable` are notices). The earnings calendar, calls list, call page and Documents page moved in task 7 ("Events family" below). The news page moved in task 8 ("News page" below). The filings, insider-trades, institutions (now Holders) and IPO pages moved in task 6 ("SEC family" below). The financials, ratios, growth, CAGR and segments pages moved in task 5 ("Financials family" below). The `/sec/$cik` filings list and 13F manager portfolio and the documents-page SEC search moved with the cut-over (task 12)
- Server functions `getV2Company`, `getV2Dividends` (`exDateGte` / `exDateLte` → `ex_date.gte` / `ex_date.lte`), `getV2Splits`, `getV2MarketHolidays` (`dateGte` / `dateLte` → `date.gte` / `date.lte`), `getV2Filer`; types `V2*Response` / `V2Dividend` / `V2Split` / `V2MarketHoliday` / `V2CompanyCoverage` in `types.ts`. An unknown query parameter is a 400 `unknown_parameter`: each function sends only the operation's declared parameters and drops the unset ones (`v2Query`; `expand` = `v2Expand`, sorted comma list)
- Lists answer `{ data, has_more, next_cursor, meta }` and page by `cursor` = the previous `next_cursor` (`limit` 1–200, no offset): the hooks are `useEarningsInfinite` with `initialPageParam: null` + `nextCursorOf`; the cursor is the page param, never in the query key; the filters are, so a changed filter starts at page 1 and never sends an old cursor (400 `cursor_mismatch`). Tested in `src/lib/api/v2-queries.test.tsx` / `v2.test.ts`
- Errors on `/v1` (and `/health`, `/status*`) are RFC 9457 `application/problem+json` (`type, title, status, detail, code, param?, errors?, request_id, docs_url`): `ApiRequestError` reads `code` = the problem `code`, `message` = `detail`, `body.param`, `body.errors` (`{ param, code, detail }[]`), `requestId` = `request_id` (revived by `fromSerialized`); `useErrorToast` appends ` (<code>, request <id>)` (`errorDescription`), so a v2 toast quotes the code and the request id (402 `insufficient_credits` / 429 `rate_limited` are problems too)
- **Events family (task 7)**: the earnings calendar, the calls list, the call page and the Documents page are on v2. Server functions `getV2Events` (`company`, `type` — omitted = `earnings_call`, `all` = every type —, `status` upcoming / live / ended, `scheduledAtGte` / `scheduledAtLte` → `scheduled_at.gte|lte`, `dateKind` = date certainty confirmed / estimated, `expand: ["calendar"]`, `sort`), `getV2Event` (`expand` calendar, observations), the per-event `getV2PressRelease` (body always), `getV2Qa` (cursor), `getV2Slides` (`include` markdown / timeline — the timeline is opt-in in v2 —, `pages`), `getV2Audio`, `getV2LiveAudio`, `getV2EventStats`, `getV2EventComparison` (`prior`: only the derived previous call answers, another id = 404 naming it; O7), `getV2Prosody` (`section`), `getV2PriceAttribution`, `getV2Transcript` (`layer` raw / cleaned, `words`, `version`), `getV2TranscriptText` (`split` none / sections), `getV2TranscriptVersions`, `getV2TranscriptDiff` (`from`, `to`), `getV2TranscriptSearch` (`company` | `event` | neither = every company, `type` — a hit's `preparedRemarks` is sent as `prepared` —, `mode`, `conferenceDateGte` / `conferenceDateLte` → `conference_date.gte|lte` (O7); ONE page, ≤ 8 hits, `has_more: false`, `meta.index` = v1's `coverage`, `meta.query`), `getV2Guidance` (`company` | `event`, `metric`, `periodKind`, `basis`; no review parameter, using the API default served population), `getV2Kpis` (`event`, or `company` + `metric` + `sort`: the KPI history, O7), `getV2Participants` (`event`), `getV2InvestorDocuments` (`company` | `event`, `category`, `kind`, `fiscalYear`; both sources `company` | `call`; `pages` and `body_text` are null in lists — v2 has no page count, so none is shown), `getV2InvestorDocument` (`pages` → `expand=pages`: the per-page text as `pages[]`, plus `body_text`), `getV2InvestorDocumentSearch` (`company`, `kind`, `mode`; ONE page, ≤ 20 hits; no source filter, no case switch). Hooks `useV2EventsInfinite` (404 `not_covered` quiet: the calls list's "Not covered" card), `useV2LiveEvents`, `useV2Event`, `useV2Transcript` / `useV2TranscriptText` / `useV2TranscriptVersions` / `useV2TranscriptDiff`, `useV2QaInfinite`, `useV2Participants`, `useV2PressRelease`, `useV2GuidanceInfinite`, `useV2KpisInfinite`, `useV2EventStats`, `useV2EventComparison`, `useV2Prosody`, `useV2PriceAttribution(id, { live })`, `useV2Audio`, `useV2Slides`, `useV2LiveAudio`, `useV2InvestorDocumentsInfinite`, `useV2InvestorDocument(id, { pages })`, `useV2TranscriptSearch`, `useV2InvestorDocumentSearch`; every per-event hook takes the event id ("" = idle). Types `V2Event` (`exchange` a MIC such as XNAS; `video` has no `provider`: `videoProvider` in `video.ts` reads it from the URL host), `V2EventCalendar`, `V2QaPair`, `V2Participation`, `V2GuidanceItem` (`id` / `metric_normalized` / `review_status` / `sources` nullable), `V2KpiMention`, `V2InvestorDocument`, `V2TranscriptSearchHit`, `SearchCoverage` (= `meta.index`), … in `types.ts`. Tested in `src/lib/api/v2-events-queries.test.tsx`
- **SEC family (task 6)**: `$ticker/filings`, `insider-trades`, `institutions` (since 7.0 `holders`) and `ipos` are on v2. The `ipos` issuer name links to `/sec/$cik` (`ipoIssuerCik`: the company row's CIK, else the registration track's; release 5.7), where the issuer's Form D private offerings are listed. Server functions `getV2Filings` (`symbol` optional since 12.3 — absent = the market-wide list of `/filings` —, `form` list, `filedAtGte` / `filedAtLt` → `filed_at.gte` / `.lt`, `sort` only `filed_at` / `-filed_at` — `report_date` is a 400 until the door sorts by it), `getV2Filing` (`expand` documents / parties / relations), `getV2DocumentVersion` (`blocks`, `footnotes`, `neighbors`; no `limit` in v2: paging by `selection.next_block`), `getV2DocumentFigure`, `getHolders` / `getHolderChanges` / `getFilerHoldings` (see "Instruments and funds"), `getV2InsiderTrades` (`side` buy / sell, the day range as `filed_at.gte` / `.lt` the next midnight), `getV2Ipos` (`company` optional, `stage` list = `V2_IPO_STAGES` in `v2.ts`, `sort`). Hooks `useV2FilingsInfinite`, `useV2Filing(accession, expand)`, `useV2DocumentVersion`, `useV2DocumentFigure`, `useHoldersInfinite`, `useHolderChangesInfinite`, `useFilerHoldingsInfinite`, `useV2InsiderTradesInfinite`, `useV2IposInfinite` — all status-aware (`errorMessage: null`); a list whose first page has `meta.coverage.state: pending` (`data: []`) can opt into a 30 s poll. Manager Portfolio and Changes stay on demand (`refetchWhileCoveragePending`, `useEarningsInfinite`'s `refetchInterval`). Types `V2Filing`, `V2FilingDetail`, `V2FilingDocument`, `V2FormFacet`, `V2Holder`, `V2HolderChange`, `V2InsiderTrade`, `V2Ipo`, `V2IpoStage`, `V2MetaCoverage`, `V2MetaSource`, … in `types.ts`. Readiness (`src/lib/sec/readiness.ts`): `v2CoverageState(meta.coverage)` (pending / partial = a notice, `through` its detail; complete = none), `isV2GenuineEmpty`, and `secErrorState` maps the problems through `V2_PROBLEM_STATUS` (403 `excluded`, 404 `not_covered` → unknown, 503 `unavailable` → not_ready; the problem `detail` is shown); `SecReadinessNotice coverage={meta.coverage}`. Guards (`source.ts`): `toV2FilingDocuments` (`current_version_id`, `source_url` https only), `toMetaSource` / `metaSourceParts` (`dataset_release`, `version_id`, `accession`, `fetched_at`), `versionIdOf` / `secUrlOf` read v2's `version.id` / `source.url` too, `recentQuarterEnds`. Shared pieces `src/components/ui/data-table.tsx` (`DataTable`, see "Page shell": rows, "Load more", the empty line only for a complete answer) and `v2-meta-line.tsx` (`V2MetaLine`: coverage + through, `pinned_at` snapshot, `counting`, `meta.source`). Pages: filings = `/v1/filings?symbol=<ticker>` (form picker = `meta.form_facet`); the HTML view = `/v1/filings/{accession}?expand=documents` (primary = the row's `primary_document`, else the document whose `type` is the form; v2 documents have no role); "Documents" opens the source panel's `filing` target (`V2FilingDocumentsView` → `V2DocumentReader` over `/v1/filings/{accession}/documents/{filename}`; `SecBlocksView` / `SecFigureView` take a v1 or v2 answer); the panel's `citation` target (the documents-page SEC search) reads the same `/v1/document-versions/{id}`. Holders: see "Instruments and funds". Insider trades = side filter + filed day range; columns "Traded" (`transaction_date`), "Owner CIK" (`owner_cik`) and a "Derivative" badge (`is_derivative`) from the Form 3/4/5 dataset fields of release 5.7 (backend us-universe sublist 2 task 5; sec-api rows show "—"). IPOs = market-wide `/v1/ipos` (no company), stage filter, one row per offering: stage, exchange MIC, final price else range, Registration / Listing source badges. Not in the v2 contract, so not shown: a filing document's role, MIME type, size, availability and text / visual readiness. Tested in `src/lib/api/v2-sec-queries.test.tsx`, `src/routes/-tests/sec-v2-pages.test.tsx`, `filings-page.test.tsx`, `sec-source-panel.test.tsx`, `src/lib/sec/{readiness,source,parity}.test.ts`; fixtures `src/lib/sec/v2-fixtures.ts` (tests only)
- **Instruments and funds (Data API 7.0, backend `tasks/instruments-and-funds-api` task 6)**: an instrument is one exchange-traded US symbol with ONE `type` (`stock | etf | closed_end_fund | etn`); a fund carries `structure` (`registered_fund` | `exchange_traded_trust`: GLD, IBIT, USO … file 10-K, never N-PORT, so they have no holdings report). Server functions `getInstruments` (`q`, `type`), `getInstrument`, `getFunds` (`q`, `type`, `structure`, cursor), `getFund`, `getFundPositions` (`/v1/funds/{fund}/holdings`, `asOf`, ≤ 200 a page), `getFundWeights` (`/v1/funds/{fund}/weights`), `getHolders` (`/v1/holders?symbol=`: `source` `13f | nport | issuer_file` = that source's full list by cursor; no `source` = the overview, owner decision 12: one door page per source in `data`, `meta.sections[]` = `{source, state, reason, as_of, total, rows, has_more}`, no cursor; `periodEnd` is never sent with `issuer_file`, a 400 there), `getHolderChanges` (`/v1/holder-changes?symbol=`), `getFilerHoldings` (`/v1/filers/{cik}/holdings`). Hooks `useInstrumentSearch` (toasts), `useInstrument` (status-aware; the layout reads it once per symbol), `useFunds`, `useFund`, `useFundPositionsInfinite`, `useFundWeightsInfinite`, `useHoldersInfinite`, `useHolderChangesInfinite`, `useFilerHoldingsInfinite` ("" = idle). Types `V2Instrument` / `V2InstrumentType` / `V2FundStructure` / `V2Dataset`, `V2Fund` / `V2FundListItem`, `V2FundPosition*` / `V2FundSource` / `V2FundStoredDate` / `V2FundCompositionReason`, `V2FundWeight*`, `V2Holder` / `V2HolderSource` / `V2HolderSection(State)`, `V2HolderChange*`, `V2FilerHoldingsResponse`.
  - **Navigation from `datasets`**: `src/lib/instruments.ts` is the only map — `SECTION_DATASETS` (the `$ticker` section → the dataset it shows; a list = any of them: `financials` = statements, metrics or segments; the market pages are top-level routes since O5), `sectionDatasets`, `servesSection`, `servedDatasets`, `instrumentBadges` (Stock / ETF / Closed-end fund / ETN, + "Trust" for an exchange-traded trust, + "Delisted"), `datasetGateText`. No per-type list lives in the dashboard: the sidebar's context (`src/lib/navigation.ts` `instrumentSectionGroups`) shows a section only when the instrument's `datasets` has its dataset (AAPL: no Holdings; SPY: no financials / earnings / insider items; GLD: no Holdings; an ETN: profile, dividends, splits, Holders). A symbol the API does not know (404) — or a segment longer than any symbol (`isSymbolParam`, > 15 characters: no request) — renders one "not known" notice instead of the pages; a typed URL to a section the instrument lacks renders the gate sentence (an exchange-traded trust's holdings name its structure), never a failing page. **A delisted symbol** (`is_active: false`): Data API 13.3.0 advertises precisely its eligible historical families in `datasets`. Every navigation uses `servedDatasets(instrument)` unchanged, and direct URLs pass the same dataset gate before mounting any page. The Overview keeps `DelistedNotice` above `InstrumentOverview`, without requesting a company or fund profile. The notice names only advertised historical families (excluding `profile`) and handles no eligible history. A delisted filings page never subscribes to the ticker live feed or merges retained live frames, because a reused ticker can carry another registrant's filings. Inactive Calls pages also omit the ticker-filtered LiveNowStrip. Historical event navigation (Calls cells/row opens/new tabs, scoped transcript/document search results, Documents call-tree actions, rescheduled-call return links and guidance/KPI/prior-call history links) retains the parent page's ticker through the inactive-only `historicalPageTicker` override; stored/printed symbols are unchanged. The call detail reuses the parent-key instrument cache and passes that scope through CallTabs/LivePlayerSlot. The archival News item action is shown only when the instrument datasets include news; external source links remain available. Listed/global pages keep their existing event-symbol links. Historical company-scoped page and search requests prefer `instrument.company.cik` through `instrumentSubject`; Documents skips the unavailable company profile. Financials and insiders are never inferred from stock type. The header shows the instrument's name, logo, badges (no brand-colour dots since O5) and, from `md`, exchange MIC · currency; under it the sections are a row of links (`$ticker/-components/section-tabs.tsx` `SectionTabs`, ui-redesign task 5: `nav aria-label="Sections of AAPL"`, `visibleInstrumentItems` of the same `datasets` as the sidebar's context group — skeleton while loading, every section on a failed non-404 read, none for an unknown symbol —, the tab text `shortLabel ?? label` ("Investor documents" → "Documents"), active = `sectionOf(pathname)` with `aria-current="page"` (a call page keeps Calls; a gated section none), no search params carried; one row that scrolls sideways inside itself with a fade on a cut edge, the active tab brought into view by the row's own `scrollLeft`). The search (`ticker-search.tsx`) keeps the current section only when the picked hit's `datasets` has it, else opens the overview.
  - **Overview** (`$ticker/index.tsx` = the route; views in `$ticker/-overview/`, ui-redesign task 8: `Section`s and `StatGrid`s, no card): a stock = `CompanyOverview` (`company-overview.tsx`, `useV2Company(…, expand coverage)`): the company description first (`CompanyDescription`, two lines + "More" past 160 characters; the header has no generic description), "Key facts" `KeyFactsView` (market cap, shares outstanding, exchange, listed since, sector, industry, employees, currency, institutional / insider / short float as percent with the share count as sub-line — the API's `*_pct` are percent values; a null value is left out, never a "—" cell), "Next up" `NextUpView` (next call, latest filing: one `limit=1` request each, only with the dataset) and "Identifiers" `IdentifiersView` (CIK copy → `/sec/$cik` via `filer_cik`, FIGI copy, former tickers of `expand=former_tickers` (Data API 11.2; `formerTickerText` in `v2.ts`: ticker · MIC · first – last seen · "SEC company ticker file" for `registry` / "Retired listing" for `listing`; the filer page's lifecycle block lists them the same way), Website ↗ / Investor relations ↗ http(s) only, address) through `FactGrid`, "Data available" `CoverageSection` and the fiscal periods. `OverviewColumns` (`overview-parts.tsx`) puts "Next up" + "Identifiers" (a fund's "Profile") in a 20 rem column beside the rest when the CONTENT is ≥ 64 rem wide (container query `@container` / `@5xl:`, not the viewport: a docked request panel falls back to one column; one column reads key facts → side → rest); `OverviewSkeleton` while loading. A fund = `FundProfileView` (`fund-overview.tsx`): "Key facts" `StatGrid` (net assets with date and scope as sub-line — `series` = "series total, all share classes" for a class of a multi-class series such as VOO, whose `market_cap` is null and not shown —, expense ratio net (as-of sub-line) / gross, shares outstanding, short interest), "Profile" `FactGrid` (fund name, type, structure, issuer / trust → `/sec/$cik`, series, registration, index fund, exchange, listed since, website https only), "Composition" (one `limit=1` `listFundPositions` request for its source + as-of, or for an exchange-traded trust the "no holdings report" sentence without a request), "Share classes" (listed ones link their page), "Advisers", "Data available". An ETN = `InstrumentOverview` (one `Section` + `StatGrid`: the listing only).
  - **Holdings** (`$ticker/holdings`, sidebar "Holdings", dataset `fund_holdings`) = the fund's freshest composition labelled by `FundSourceBadge` ("Issuer file · as of D" / "Issuer file (monthly)" / "SEC N-PORT filing", never "current"), positions largest weight first with "Load more", a Notional column only when a row states one, `meta.reason` as a sentence (`single_asset_trust` = a notice), an as-of picker over `meta.composition.stored_dates` (`fundPickerDays`), and the weights block (one bar list per dimension, buckets as stated, never scaled to 100 %, the basis in words). Layout (ui-redesign task 8): `FilterBar` = the as-of picker + `FundSourceBadge` as its trailing item (the page reads it from the positions answer; `FundCompositionList` no longer renders it), `Section` "Weights" with the dimension as a `TabStrip` segmented control (All / Sector / Country / Asset class → `?dim=`; bars `bg-brand/60`, label and value above the bar), `Section` "Positions". Views `src/components/sec/fund-views.tsx` (`FundCompositionList`, `FundWeightsBlock`, `FundSourceBadge`, `weightText`), helpers `src/lib/sec/fund.ts` (every contract enum labelled: sources, reasons, holder sources, section states; `fund.test.ts` reads the enums from `openapi.json`).
  - **Holders** (`$ticker/holders`, sidebar "Holders", dataset `holders`, stocks and funds alike): tabs Overview (`HoldersOverview`: one block per `meta.sections[]` entry with its state, as-of, count — "N shown of T" / "more available" — and reason; "Show all" opens that source's tab; rows of different sources are never merged), "Institutions (13F)", "Funds (N-PORT)", "ETFs (issuer files)", "5 % holders (13D / 13G)" (`HoldersList`, one table whose columns follow the source; `Holder` is a union by `source` since Data API 19.0 — position columns read `HolderPosition`, the 13dg columns the slim `BeneficialHolder`: holder (first reporting person → `/sec/$cik`, "+n in group"), schedule, % of class, shares, event date, filed (accepted instant as title), EDGAR, "Details" → `/ownership-filings?company=&filer=` from its `details` path; no share pie for 13dg; the issuer-file scope line names `meta.funds_with_issuer_file` — never presented as complete), "13F changes" (`HolderChangesList`). One quarter picker (`period_end`, not for issuer files or 13D / 13G — the API refuses `period_end` with both; `quarterPickerOptions` of `src/lib/sec/source.ts`, as on `/sec/$cik`). Layout (ui-redesign task 8): line tabs under the `PageHeader`, then ONE `FilterBar` whose fields follow the open tab (Quarter — none on the issuer-file and 13D / 13G tabs, so no bar there —, "13F instruments" on Overview / 13F, and on Changes "Compared with", "Manager CIKs", "Change types"; Reset clears what the tab shows); each overview source is a `Section` (title = source, state badge · as-of · count + note + reason as its description, "Show all" its action); the holder tables put the Holder first (`HolderCell` `max-w-40` / `sm:max-w-56`, truncating) so it is the pinned column of a cut table. A fund holder links its page when `holder.symbols` is not empty (an unlisted fund is text only, owner decision 13); an N-PORT row with `holder.issuer_file_as_of` shows "Issuer file D". Views `src/components/sec/holder-views.tsx`. A source's list is asked only once its tab is open.
  - **Funds** (`/funds`, sidebar Browse): `GET /v1/funds` with type (ETF / Closed-end fund), structure ("with holdings" = `registered_fund`), exchange filters, "Listed" (`?active=` as on `/instruments`, Data API 12.0: listed today by default, `all` / `delisted` → `is_active=all` / `false`; a fund row has no `is_active`, so only the Delisted filter badges its rows "Delisted"), sort by symbol / name (the contract has no net-assets sort), a ticker / name search, all in the URL, the net assets column, "Load more"; an ETN is no fund, an unlisted mutual fund never a resource.
  - Tested in `src/lib/instruments.test.ts`, `src/lib/sec/fund.test.ts`, `src/routes/-tests/{ticker-layout,ticker-search,fund-overview,funds-page,holdings-page,sec-v2-pages}.test.tsx`, `src/lib/api/v2-sec-queries.test.tsx`; fixtures `src/lib/instruments-fixtures.ts` (instruments with the API's `datasets`, VOO fund, a funds page) and `V2_FUND_*` / `V2_HOLDERS_*` / `V2_HOLDER_CHANGES` / `V2_FILER_HOLDINGS` in `src/lib/sec/v2-fixtures.ts`.
- **Financials family (task 5)**: `$ticker/financials-standardized`, `financials-as-reported`, `financials-ratios`, `financials-growth`, `financials-cagr` and `segmented-financials` are on v2 (same URLs); no `/v1/standardized/*`, `/v1/as-reported/*`, `/v1/financial-metrics/*` or `/v1/segmented-financials` server function is left. Server functions `getV2Standardized` / `getV2StandardizedDetailed` / `getV2StandardizedPresentation`, `getV2AsReported` / `getV2AsReportedDetailed` / `getV2AsReportedPresentation` (`company`, `statement` any of `V2_STATEMENTS` = income-statement / balance-sheet / cash-flow (v1 `cash-flow-statement`), `period`, `fiscalYear` / `fiscalQuarter` / `fiscalYearGte|Gt|Lte|Lt`, `asOf`, `filing`, `sort`, `limit`, `cursor`; as-reported also `reportedOnly`, `displaySign` — never sent on standardized), `getV2Ratios` (`category` any of `V2_RATIO_CATEGORIES`; v1 `solvency` = `leverage`), `getV2Growth` (`basis` yoy / qoq = v1 `growth_type`), `getV2Cagr` (`horizon` 3 / 5 / 10 = v1 `period_years`), `getV2Segments` / `getV2SegmentsDetailed` (`segmentIds` → `segment_id`, `metric`, `axis`, `followLinks` → `follow_links`), `getV2Fact` (`/v1/facts/{fact_id}`), `getV2FactPlaces` (`/v1/fact-places`, `fact` | `documentVersion`, `status`; O7). Hooks `useV2FinancialsInfinite({ basis, view })` (picks the operation; `view` summary / detailed / presentation), `useV2RatiosInfinite`, `useV2GrowthInfinite`, `useV2CagrInfinite`, `useV2SegmentsInfinite`, `useV2SegmentsDetailedInfinite`, `useV2Fact`, `useV2FactPlaces(factId)` — all status-aware (O7: every period-list hook takes `fiscalYearGte` / `fiscalYearLte`), a pending first page asked again every 30 s. Pure view models in `src/lib/financials/statements.ts` (`periodLabel`: annual rows carry `fiscal_quarter` 4, so the label reads the `period`; `statementLines` flat summary / detailed lines, `presentationPeriods` trees (the tree of the newest period that states one: an as-reported Q4 is empty), `filingSourceText` = the column header tooltip incl. "restated by a later filing" (the day as the "From filing" picker names it), `completePeriodsOnly` = a column only once all rows of its period are loaded (growth bases, CAGR horizons, segment facts), `segmentLines` / `dimensionsText`). The statement pages = one statement select + `ViewButtons` (summary / detailed / presentation, default presentation; detailed + presentation are PRO: 403 `plan_required` = "Your plan does not include this view") + period buttons; as-reported adds "Reported only" and the display-sign select; "Load more" adds older periods (columns). `components/financials-presentation/types.ts` keeps `PresentationFact` / `TreeRow`; the raw node types are v2's (`is_total` snake_case, a standardized node by `metric_id`); `reported-tree.ts` (`reportedTreeRows`) selects the first nonempty non-preliminary period as baseline (keeping preliminary periods' cells in their original column), unions unambiguous (unique-key) numeric historical lines (including zero) plus necessary abstract ancestors across all loaded non-preliminary periods, prunes historical wrappers left empty when descendants align elsewhere, inserts missing sibling runs after the nearest shared predecessor (else before the next shared successor, else appended) without reordering existing siblings, recomputes `recordRepeatedKeys` ambiguity across all loaded columns on pagination (never reintroducing suppressed repeated keys on a different path, withdrawing unsafe cross-parent matches and pruning emptied wrappers while preserving exact-path cells; `#group` promotion is the sole reparenting exception, updating parent and depth together while retaining consolidated `id` and `chartId`), and prefers nonblank `company_label` > nonblank `label` > `concept` while keeping a differing taxonomy label in `title` alongside dimension text; `financials-presentation-table.tsx` preserves all-zero reported rows (while keeping standardized all-zero filtering) and qualifies duplicate captions with parent context (`Parent · Child`) for Explain, Chart, and chart dialog titles without changing `id` / `chartId` or detailed-view labels; for `asReported`, it marks numeric computed cells (`node.derived === true`, including zero) in both button and span branches with a reusable non-color `◇` marker and `aria-describedby` (announcing formatted amount + `Computed` while preserving `Explain …` button names), renders a compact `◇ Computed` legend iff a visible cell is marked, formats cells via the pure `reported-format.ts` (classifying strictly by original `node.concept` after validating bare or recognized `us-gaap` / `ifrs-full` / `dei` namespaces — custom namespaces like `acme:*` and ratios/percentages stay `"unknown"` and unscaled with an `Unscaled` tag; reusing `flow/per-share.ts::isPerShare` and `flow/root-eligibility.ts::isShareCountConcept` without changing Flow eligibility; choosing independent monetary/share scales across the complete loaded statement — ≥100 M millions, ≥100 K thousands, else base — stable across collapse, with accounting parentheses for negative monetary amounts, never negative zero, explicit `(unscaled)` fallback if rounding a nonzero scaled amount would show zero, and two-decimal per-share extending to the first significant digit for tiny nonzero values like `±0.001`), shows the reported currency hint (`sharedReportedCurrency`) only when every loaded page supplies the same nonblank `meta.currency` (otherwise neutral labels + share/per-share/unscaled exceptions, replacing the view's toolbar currency hint without duplicating it), keeps chart values/formatting independent of table scale headers, and scopes sticky label wrapping (`whitespace-normal`, no `truncate`) to `asReported` only without altering `src/lib/layout.ts`, `src/lib/utils.ts`, standardized, flat, or Flow views; `FinancialsStateNotice` (pending = "Statements / Metrics are being prepared", 404 `not_covered` = "No data for this company"). Segments: the twelve-id picker sends `segment_id` to both routes; following preserves source components, and the local filter only guards stale responses; CAGR asks `period=annual`; growth / CAGR values are fractions (0.12 = 12 %, `formatFractionPercentCompact`). O7 group 4 (backend `tasks/data-api-dashboard/1-overhaul` task 7): the statement tabs have an "As of" day and a "From filing" picker (`as_of` / `filing`, exclusive; the filings = the loaded periods' sources, `point-in-time.tsx` `filingChoices`) and `meta.point_in_time` as a banner with "Back to current"; every tab has the fiscal-year window (`FiscalYearRange`, `fiscal_year.gte` / `.lte`, a half-typed year sends nothing); in the standardized Detailed view a value is a button (no chart) opening "Explain this number" (`financials-presentation/fact-explain-dialog.tsx`: `/v1/facts/{id}` rule / formula / operands / source facts with their filing → SEC source panel + EDGAR folder, and "Show in filing" = the placed spots of `/v1/fact-places?fact=` → the panel's citation at the block; pure model `src/lib/financials/fact-explanation.ts`, free JSON read defensively: a derived value's operands name a raw fact by `id` (cik | concept | start | end, shown as concept · period by `factIdText`) with `weighted_value`, its source fact's value sits under `derived.value`, and `readableFormula` writes the formula's raw fact ids as concept · period); in the as-reported Detailed view a value is a button too (`as-reported-explain-dialog.tsx`, model `src/lib/financials/as-reported-explanation.ts`: no fact id exists there, so the fact explains itself — computed by Invinite with its formula and operands, or filed, with its filing → SEC panel + EDGAR); both explanations open the value's own filing (`src/components/sec/filing-document-dialog.tsx` `FilingDocumentDialog`: the form's document of `useV2Filing(accession, ["documents"])` in `HtmlViewer`) — "Show the value in the filing" when the cell has an `html_tag_id` (`HtmlViewer highlightId`: a `<style>` in the srcDoc rings `[id="…"]` with a box-shadow in the brand green `HIGHLIGHT_GREEN` = the Invinite app's `--brand`, then scrolls it to the middle; where the storage sends no CORS header for the origin — localhost — the server reads the file instead (`getStorageHtml` of `src/lib/storage-html.ts`, storage hosts only), so the mark works there too; only if that fails is the URL framed at `#<id>`: scrolled, not marked), else "Open the filing" at the top; the Source section's accession opens the same way (at the value when its element is known); a computed value (Q4 / TTM / YTD, not in any filing) has "Show the table in the filing" and its Source accession opens the period's filing at the TABLE its operands are filed in (`PeriodFilingDialog` in `explain-parts.tsx`: an operand filed in the same filing with an element — the loaded rows, else one lookup of the longest operand, a Q4's fiscal year — → `HtmlViewer anchorId`: the `table:has(#id)` outlined and scrolled to, no cell marked; none found = the top); a tab change keeps every filter but `chart` (`tabSearch` in `financials-search.ts`, the period carried as shown: CAGR's annual default never flips it); the period lists' button reads "Load older periods" with a right arrow (`LoadMoreButton direction="right"` in `MetricsListBody`: the next page adds columns); the Segments tab has Summary / Detailed (PRO `listSegmentsDetailed`, a `DataTable` with Export: concept, filing caption, unit, filing) and metric / axis selects sent to the API (options from the loaded rows; equal axis names keep their taxonomy prefix); CAGR has the period buttons (default annual) beside the horizon. The overview adds ownership (institutional, insider, short float: the API's `*_pct` are percent values) to its key facts, address and FIGI to its identifiers (`KeyFactsView` / `IdentifiersView`, no request; no "Delisted" status since Data API 12.0 removed `Company.is_delisted`). No Fama-French tile: the Data API removes `fama_sector` / `fama_industry` (always null; owner decision 2026-11-21), and nothing reads them; the 8.0 spec removed them. Layout (ui-redesign task 9): the route hands its line tab row (`Tabs` / `TabsList`, `?view=`) to the tab body (`FinancialsTabProps` = `{ tabs, ticker }`); every body renders ONE `FinancialsFrame` (`financials-pages/financials-frame.tsx`): `PageHeader` "Financials" (description = the shown view's subtitle, plan names via `tierLabel`), the tabs, row 1 = "what" (`data-slot="financials-what"`: statement select, `ViewButtons`, `PeriodTypeButtons` — both on `SegmentedButtons` —, ratios' category / growth's basis / CAGR's horizon select, segments' Summary / Detailed; groups never split, below 640 px the row scrolls sideways in itself), row 2 = a `FilterBar` ("Fiscal years" `FiscalYearRange`, `PointInTimeControls` = "As of" + "From filing" fields, as-reported "Signs" + "Derived values" (Reported only), segments' Segment / Metric / Axis; "Reset filters" clears that tab's row-2 params; `financialsFilterCount`), then the point-in-time `Notice` and the table. `MetricsListBody` `toolbar` = the line above a flat table (currency, explain hint; the presentation tree draws its own with Expand / Collapse all); "Load older periods" sits at the right end of that toolbar line, outside the table's sideways scroll, through `PeriodTableFrame` (context: the button + `MetricsListBody`'s toolbar; the presentation tree passes its own `toolbar` + Expand / Collapse `actions`), so the table takes the full width. Statement tables: 36 px rows, label column `STATEMENT_LABEL_CELL` (170 / 240 / 260 px, truncate + `title`), period columns `PERIOD_CELL` (≥ 84 px: 8 quarters fit at 1440 px with the panel closed), presentation indentation 12 px per level, group rows medium, totals semibold with a hairline above (no other row lines); the catalog link and chart button wait for row hover / focus from `lg` (`ROW_ACTION_REVEAL_CLASS`), always shown on touch. Explain dialogs: `ExplainSection` = hairline + 14 px title (no card, no upper-case eyebrow); the chart dialog's Bar / Line is a `SegmentedButtons`. Data API 11.2 (backend financialdatasets-parity 1-exposure task 4): a period whose `source.is_preliminary` is true (the earnings release's figures before the 10-Q / 10-K) carries a "Preliminary" badge in its column header (`financials-presentation/period-head.tsx` `PeriodHeadLabel`, flat and presentation tables, every statement tab; also in `filingSourceText`); "Filed values" (`financials-presentation/filed-values.tsx`, `useFinancialVintages` = `GET /v1/financials/vintages`, PRO, one page of 200) lists every filing that stated an as-reported concept for the clicked column's `period_end` / `period_start` (company = the rows' CIK), oldest first, "Served" = `is_current`, "Restated" = a value unlike the filing before: in the as-reported summary a filed (not derived) value is a button opening `FiledValuesDialog`, in the as-reported Detailed view "Explain this number" of a filed value has a "Filed values" section asked on a click (`FiledValuesPanel`); a computed value and the standardized views (no concept) offer none, nor does the presentation tree. `metrics=` is not sent. Tested in `src/lib/api/v2-financials-queries.test.tsx`, `src/routes/-tests/financials-v2-pages.test.tsx`; fixtures `src/lib/financials/v2-fixtures.ts` (tests only)
- **Debt schedules tab (backend `tasks/debt-schedules/` task 7)**: `/$ticker/financials?view=debt-schedules` (`financials-pages/debt-schedules.tsx`, dataset `financials`): `useV2DebtSchedulesInfinite` (`GET /v1/financials/debt-schedules?company=&period=&limit=50`, the API's default ten-year window, newest report first, "Load more" by cursor) and `useV2DebtScheduleFiling` (`accession=`, only for a `?report=` the loaded list lacks, after the list answered). URL state: `report` (accession, its own parameter so it never becomes another tab's point in time `filing`) and `reportPeriod` (annual = 10-K, quarterly = 10-Q; absent = both). Row 1: "All reports / Annual / Quarterly" + the Report picker (form · period end · status); no typed accession field (owner 2026-12-10): `?report=` still deep-links any filing, "Reset filters" or the picker goes back. The selected filing (default the newest) shows its status badge, filed time, accession, "Original filing ↗" (`source_url`, `https://www.sec.gov/` only) and one `Section` per printed table (scope, basis, unit = currency + printed scale such as "USD millions", as of): rows as printed (indented under `parent_label`, a `reported_subtotal` bold), buckets as columns in printed order, amounts as exact decimal strings shifted by the scale (no float; the exact amount in the cell title). Above each table its own total and bar chart (`src/lib/financials/debt-schedule-totals.ts` `debtScheduleSummary`, `debt-schedule-chart.tsx`; never across tables): the added rows are the category rows no other row sits under (a `reported_subtotal` or parent row is never added again: PLD's rate-group table then equals its maturity table), buckets in printed order with the remainder last and a printed "Total" column left out, exact BigInt sums; a bucket of dashes only has no bar and reads "—" under its label; "Total N <unit>" (plus "printed dashes (—) add no amount" when a dash was skipped) only when it is the real total, else the reason: a `partial` read, no remainder bucket (KO's five tagged years), a row missing a bucket, overlapping buckets. Never a zero for a missing value: a printed dash is "—", a bucket a row does not print is blank, `partial` = a warn notice with the reason above the tables, `no_disclosure` = "No maturity table in this filing" and no table, `unsupported` (an `accession=` read answering an empty page that names `meta.coverage.reason`) = a warn notice with the reason and no table; an empty page without a reason = "No published debt maturity outcome for this filing" (never called unsupported); a pending read is asked again every 30 s. Below: the "Reports" `DataTable` (period end, form, status, tables, filed, source; a click selects; Export). Plan gate / 404 `not_covered` / 503 `unavailable` (reads off: "Not switched on yet") / pending through `FinancialsStateNotice`. Pure model `src/lib/financials/debt-schedules.ts`; fixtures `debt-schedule-fixtures.ts` (AAPL FY2018 10-K, a partial and a `no_disclosure` 10-Q, an `unsupported` read; tests only); tested in `debt-schedules.test.tsx` beside the tab.
- **Flow view (backend `tasks/old/X-statement-sankey/` tasks 4, 5 + 7)**: `/$ticker/financials?layout=flow` (with `view=as-reported`, or the
  default Standardized tab; `financials-pages/flow.tsx` `FlowFinancials`, dataset `financials`; the fourth option "Flow" of the
  Standard / Detailed / Presentation view switch of both tabs, not a tab of its own: the tab sets the basis): a `d3-sankey` SVG Sankey of ONE statement period.
  Data = the DETAILED routes (`useV2FinancialsInfinite({ view: "detailed", limit: 8, displaySign: undefined })`: as
  filed, so the as-reported tab's detailed cache entry is shared; LITE, 1 credit a page) and their `calculation`
  (Data API 18.6). URL state: `layout=flow`, `flowSegments` (`off` default |
  `business` | `product` | `geographic`), `flowColors` (`role` default = absent | `node`: a display choice in the toolbar
  beside "Save as PNG", no filter — `financialsFilterCount` / Reset ignore it), plus `statement`, `period`, `asOf` / `filing` (`CompanyPointInTimeControls` +
  `PointInTimeBanner`). Values are formatted in the row's `currency` (`from-api.ts` `flowCurrency`: the period-level
  reporting currency, both bases — the filer's own as reported, e.g. EUR; the as-reported records carry no per-line unit,
  backend `tasks/old/X-statement-sankey/` task 6 decision 2); `null` (no monetary line or mixed currencies) = `""` = plain
  numbers without a symbol (`formatMoney` / `formatMoneyCompact` take `""`), never a USD default. Older / Newer walk the loaded periods (the next page is fetched at the end; a changed scope
  starts at the newest; pending/failed/empty next pages keep the last loaded period and retries target the same next
  index); the period line reads "FY2026 Q2 · 10-Q · filed …", the source line `filingSourceText`.
  **Truthful identity eligibility (backend task 8; migrated to canonical `quality` in Task 42):** `from-api.ts`
  (`parseFlowQuality`) preserves only canonical `quality` (`"reported" | "calculated" | "estimated" | null`) on
  consolidated facts and printed member rows (omitted/malformed or legacy `derived` = unknown, never reported).
  `statement-view.ts` resolves monetary roots before checking only the renderer-selected valued facts (plus real root
  totals / real components of a synthetic root), and only the printed rows selected by the shared
  `selectedStatementMembers` rule. Zero/scaled/depth-pruned/duplicate descendants absent from the actual graph do NOT
  suppress a reported tree; the original renderer, not an unbounded transitive provenance walk, establishes
  participation. Part links draw only when every participating fact and selected printed member is positively
  `"reported"`; otherwise `flowTotalsOnlyReason` produces an explicit totals-only panel (`FlowTotalsOnly` via
  `FLOW_TOTALS_ONLY_NOTES`) with precedence `estimated` > `calculated` > `unknown` (null/omitted). Flow keeps
  filing-source text (`filingSourceText`) and leaves proof links and value refs to the statement UI.
  The gate uses actual facts, not `row.period`: reported Q1/YTD may draw, an annual with a derived subtotal may not.
  Unrelated derived facts and missing child values do not suppress a reported monetary tree. The panel contains
  only selected real signed totals (a missing synthetic balance-sheet right root is replaced by its real component
  totals, never their fabricated sum), source and currency. No SVG, part-table, member/segment enrichment or optional
  segment request is made while suppressed; Segments and PNG are disabled, and the export handler independently
  rejects stale SVG refs. Changing period/basis/scope recomputes eligibility and reported navigation restores drawing.
  Standardized provenance is exempt; per-share exclusions apply to both bases. `per-share.ts` follows backend
  `shared/per_share_concepts.py`: catalog per-share IDs/aliases, end-anchored custom per-share names and any unit the
  input actually supplies; EPS-named share counts remain eligible. The as-reported contract has no per-line unit:
  opaque custom concepts identifiable only by an unserved unit cannot be detected, and row currency never stands
  in for that unit. `root-eligibility.ts` separately rejects explicit shares units and the four catalog count IDs /
  six authoritative count aliases as currency ROOTS, without calling counts per-share or dropping their records.
  Unknown opaque unit ids and ambiguous names do not establish a measure. EPS/count-only trees show an honest
  empty state; a real monetary fallback remains eligible. `fixtures/statements.json` intentionally remains a provenance-unknown geometry vector;
  `syntheticReportedRow` is separately labelled synthetic status, not proof that a captured Q4 was reported.
  `node scripts/flow-corpus-audit.mjs <clean-base-checkout> <corpus.jsonl.gz> <manifest.json> <approvals.json> <out-dir> <unit-oracle.json>`
  loads the actual two versions' adapters/composition, compares every frozen statement and all segment choices,
  retains full compressed before/after outputs, and binds exact reviewed differences to inputs, code, coverage and SHAs.
  `prepare-flow-corpus.mjs` accepts the frozen real API renderer's per-statement capture without recalculating it;
  it preserves fact insertion order (root ties) and declares runs without request-case data OFF-ONLY, never full
  composition evidence. `review-flow-changes.mjs` separately reconstructs every expected result with the ORIGINAL
  baseline graph/member stages and the approved provenance/per-share policy, verifies every financial field and
  source reference exactly, and emits coordinate-specific UNSIGNED proposals (never self-approved exceptions).
  `segment-boundary-proof.mjs` is the alternative proof for any optional segment input: the exact pure transform,
  transitive helpers, query/readiness fields and remaining ordered call arguments must be unchanged, while every
  pre-segment graph is covered by the exhaustive policy proof. It never pretends separately captured segment data
  formed one snapshot. `flow-population-aliases.mjs` accounts every `(capture, stored id)` occurrence without
  overwriting cross-snapshot aliases. The final receipt still requires independent review and committed SHA binding.
  The input manifest must enumerate all affected stored coordinates and explicit both-basis/all-period membership counts;
  dirty code, missing/duplicate inputs, incomplete segments, stale approvals or any unreviewed output blocks it.
  Fixture-only exercises cannot authorize release: exhaustive capture/scope and independent review remain required.
  Pure model in `src/lib/financials/flow/` (no React): `from-api.ts` (`flowFactsOf`: label = as reported
  `company_label ?? label ?? concept`, standardized `financialMetricLabel`; the two exact as-reported marketable-securities
  concepts add a current/non-current distinction without duplicating an existing qualifier), `build-flow-graph.ts` (`buildFlowGraph`;
  the algorithm is documented in its header: `in` / `out` expansion modes, per-node frame sign so only a root can be
  negative, the residual "Other (not itemized)" added as a part in EITHER sign BEFORE the shape is chosen so every
  node balances, a hub = the one same-direction part else a synthetic `gross:N` "N, before deductions", a negative
  `in` root = the red `loss` node feeding the deductions (AAPL's net decrease in cash), each key placed once, depth
  ≤ 8, a node none of whose parts has a value stays a leaf, a part weighted other than ±1 is drawn with weight × value
  and not itemized further), `statement-specs.ts` (`flowSpecFor`: as reported
  `Assets` → `LiabilitiesAndStockholdersEquity` with a center link — synthetic right root from `Liabilities` + equity
  (+ temporary equity) when the filer states none — else the calculation root with the largest closure; standardized
  fixed roots `bs_total_assets` / `bs_total_liabilities_and_shareholders_equity`, `is_net_income`, the net change in
  cash, and the BRIDGES that replace one node's `calculation` where the catalog has gaps: net income = EBT − tax − NCI
  + discontinued (exact), EBT = operating income + non-operating − interest + equity method (approximate), net change
  in cash = CFO + CFI + CFF + FX (approximate), liabilities + equity (exact up to temporary equity); an approximate
  bridge's difference is drawn as Other with the note "Not a reporting identity"), `members.ts`
  (`withStatementMembers`, task 5, as reported only, no request: the rows the statement prints under a line —
  `member_facts` of the detailed record, `from-api.ts` `flowMembersOf`: one axis, a value, header and two-axis rows
  skipped — flow as `segment` nodes (`member:<key>`) into their line when nothing flows into it yet and it is drawn at its
  own value — no loss, no weighted part — (AAPL's Products / Services into net sales) and the rows of one axis reach it within the residual tolerance
  (`membersSumming`, ≥ 2 rows, first axis in filing order: nesting-safe — up to `EXACT_SEARCH_LIMIT` 12 members every
  subset, fewest members first, then the larger ones, then input order; more = the largest-first walk; a set in which
  one member equals the sum of ≥ 2 others including another chosen one mixes two levels and is rejected; shared with
  `segments.ts`); no match = none drawn + a note whose rows and total are one set; an axis with a negative row
  (eliminations) is never drawn (a member input has no opposite flow) and the note names the row; rows of a line drawn
  as a part (AAPL's cost of sales) = one note), then `segments.ts`
  (`withSegmentInputs`: one `/v1/segments` family of the drawn period and one axis — income statement revenue by
  business segment / product / geography, balance sheet goodwill by business segment (rows only where the backend's
  `SEGMENT_EXTENDED_METRICS_ENABLED` serves them) — flows into the drawn line without inflows that its members sum to,
  members chosen by the nesting-safe `membersSumming` because one axis nests members (AAPL Product + Service vs
  iPhone / Mac / …), an axis with a negative member not drawn (a note names it); over printed rows a member is never drawn twice (`FlowNode.member` = axis + member): members of a
  printed row's axis that sum to that row flow INTO it (Segments = Products: iPhone / Mac / iPad / Wearables under
  Products), else a finer set that sums to the line replaces the printed rows only when it has more members,
  regardless of axis. A coarser or equal set keeps them with a note. Breakdown inputs are refused when the line's
  weighted outgoing ribbon differs from its own amount; no match = a note (none when the segment page was partial: the page's
  "may be incomplete" note covers it), values never change; segments are asked only when chosen: `useFlowSegments` sends the drawn row's
  `fiscalQuarter` for a quarterly / YTD / TTM row (Data API 19.1.0; none for annual, which the API refuses) with
  `fiscalYearGte` = `fiscalYearLte` and `limit` `FLOW_SEGMENTS_PAGE` (100: one family of ONE period is one row per member;
  a further page = the note "More than 100 segment values for this period: the segment inputs may be incomplete.", never
  a second paid page); `samePeriod` stays the
  guard). The Balance Sheet offers "Goodwill by business segment" for its only breakdown. Cash Flow shows no segment
  picker and ignores a saved selection without clearing it. `layout.ts`
  (`layoutFlow`: `sankeyJustify` columns, except a node with outflows only sits one column left of its target; min
  720 × 560 px and ≥ 150 px between columns (`MIN_COLUMN_SPACING`), a narrower frame scrolls the diagram sideways
  inside itself; `fitLabel` cuts labels to their column, keeping a hub's ", before deductions"; only balance sheets
  reorder contiguous runs of positive leaf components with one subtotal target to follow the targets' vertical order,
  and D3 recomputes link offsets without changing widths or accounting). After geometry is complete, original signed
  graph amounts are restored for labels, hover and accessibility; D3's positive ribbon magnitude is not a financial
  node amount. `flow/format.ts` preserves served significant digits in hover/table/ARIA, including fractional amounts.

  `export-png.ts` ("Save as PNG": computed colours / fonts / gradient stops inlined, `var(--…)` never left, a computed
  `url(…)` paint kept as the clone's local `url(#…)`, the page font's upright Latin `@font-face` (IBM Plex Sans Variable,
  same-origin fontsource file) embedded as a data URL — none readable = system font —, 2× canvas over the theme
  background with the title "AAPL · Income statement (as reported) · FY2026 Q4" above and the page's source line
  below, `saveBlob`, `${ticker}-${statement}-${basis}-FY${fy}Q${q}.png`). `components/financials-flow/flow-diagram.tsx`
  draws it: `colors="role"` = colours by node role from the `--series-*` tokens (`gross` `--series-7` so it differs from
  the orange `outflow`, `--destructive` loss = a negative root and, on the income statement and balance sheet, a
  negative expanded line below it — `FlowSpec.lossSubtotals`, never the cash flow —, `--muted-foreground` residual) +
  a legend (role mode's SVG is pinned to the pre-task-5 drawing by `flow-diagram.test.tsx` and
  `fixtures/role-svg-baseline.json`: 17 fixture statements + a synthetic operating loss below pretax income; only the
  gross rects / bands and that loss subtotal are mapped back). That historical fixture remains immutable. The
  separate `role-svg-served-values.json` pins fourteen reviewed financial-label corrections after the full frozen
  OFF corpus proved exact geometry and previously correct values unchanged (`scripts/verify-flow-display.mjs`);
  `colors="node"` = one `--series-1…7` colour per node (`--series-8` left out: it
  reads as the loss red) by an identity-only FNV hash (`flowNodeColors`: stable when neighbours, links or parents
  change). Equal-colour boundaries use a 2px theme-surface stroke painted BEFORE the fill, preserving one-pixel
  node ink and cloned PNG SVGs;
  residual stays muted and a loss stays `--destructive`, each band a `<linearGradient>` from source to target colour (ids from
  `useId`), no legend. Hover lights a node's links, a tooltip with the exact value and the share of the total it was
  drawn under; every node is focusable (`tabIndex` 0, `role="img"`, `aria-label` = the tooltip in one line, the SVG is
  a labelled `group`), focus shows the tooltip, Escape closes it (one document listener while a tooltip is open; an Escape already handled —
  `defaultPrevented` — or pressed inside / while an open dialog, menu or popover is left alone); a "Flows as a table" view; width from `src/lib/use-element-width.ts`. States: skeleton; `FinancialsStateNotice`
  on a problem (403 plan, 404, pending); "No statement for this period"; a rendering without any `calculation` (an
  older point-in-time version, backend [FU3625]) = "No calculation relationships" (`NO_CALCULATION_TEXT`: older
  point-in-time versions and filers that state none carry none; try the latest filings, another period or the
  Standardized basis) and no diagram. Notes under the diagram: residuals, duplicates,
  zero parts, lines no path reaches. Tested in `src/lib/financials/flow/*.test.ts` (real AAPL / NVDA / PNC detailed
  records with `calculation`, `flow-fixtures.ts`, tests only), `src/lib/use-element-width.test.tsx`,
  `src/routes/-tests/flow.test.tsx`.
- v2 differences the pages absorb: no event selector (everything by `event_id`), no offset (cursor; the calendar and the company lists load by "Load more" / `useAutoLoadPages`), problem+json errors, transcript turns with a null `start_ms` (a company-published transcript: "no audio timings"), no `live_audio` / `as_of` on the live list (the live player always asks `/live-audio`, whose `disabled` status is the "no live audio" note; "started N min ago" counts from the answer's arrival), no participation flags vs the prior call (the Participants tab lists the speakers only), no `transcript_provider` / `current_version` (the newest published version is current), no `company` on the documents list (the name comes from `useCompanyDetails`)

### Earnings helpers (`src/lib/earnings/`)

Public metadata cleanup: ordinary Guidance/KPI/Non-GAAP tables show financial values and history without review, confidence or source diagnostics. Guidance uses the API default served population and sends no `review` parameter. Source/confidence/citation fields remain in API responses and types; XBRL checks, GAAP reconciliation and timed KPI playback remain visible. Final published schema-pin adoption is coordinated separately from these compatible render changes.


- **documents.ts**: company documents (backend-earnings-calls ir-site-inventory task 15): `COMPANY_DOCUMENT_KINDS` / `IR_SECTION_KINDS` (copies of IDA `constants.ts` — the spec types `kind` / `section` as comma lists; change with IDA; the kinds add `sec_filing`, a call's SEC filing link, as `/v1/catalog/document-kinds` lists it), `SECTION_LABELS` / `sectionLabel` / `documentKindLabel`, `validateDocumentsSearch` (the Documents route's `category` / `section` / `kind` / `year` and the text filter `q`, trimmed, empty = none; invalid → no filter), `ASSET_GROUP_CATEGORIES` / `CATEGORY_LABELS` / `categoryLabel` (the document tree's eight spine folders, a copy of IDA `asset-groups.ts`; change with IDA), `buildDocumentTree(documents, calls, query)` (category → path segments → documents, any depth, split on `group`; counts every descendant; categories in spine order, folders by `compareFolderKeys` = the pipeline's `compareGroupPaths`: dated newest first, named A–Z, `undated` last; documents not placed yet (`category` null) last as "Not yet placed", by IR section and year; in a folder the call rows first, then the API's order; a `query` keeps the matches of `matchesQuery` = title, kind label, folder path and labels, the full `group_label`, year, date — or of the folder's own label), `segmentLabel` (`fy2027` → FY2027, `q2` → Q2, `cy2026` → 2026, `faq` → FAQ, `09-10-<slug>` → "Sep 10 · Slug"), `folderLabel(path, docs, eventTitles)` (readable-event-folder-names task 4; every node, call-only folders too, from ALL its documents so a filter never changes a label: an event day folder reads "May 18 · <name>" = the stored name after " · " of a month-led `group_label` ("May 18, 2025 · GTC Taipei 2025", IDA `eventFolderDisplayLabel`), else the `event_title` of a document's event (`eventTitleMap` of the loaded events, passed as `buildDocumentTree`'s 4th argument), else the slug; every other folder only its own segment — "Q2", "2025", "Tax", never the parent's words), `callPlacement` / `callEntries` / `filterCallEntries` (one call row per event with a press release, slides or documents: the `group` of its loaded documents, else `earnings/fy<Y>/q<N>`, `earnings/cy<Y>/<MM-DD>` (`callCalendarDate`: a timed call's New York day, a date-only one's UTC date) or `events/<Y>`), `defaultOpenKeys` / `allKeys`, `documentHref` (the permanent public `url`, else `source_url` of a link-only row), `documentPageHref` (`#page=<n>` only on a `.pdf` path), `pagesOf` (the pages JSON `{ pages: [{ n, title, text }] }`); tested in `documents.test.ts`
- **format.ts**: `eventLabel` (an earnings call's fiscal period, a non-earnings event's `event_title`), pure `formatCallTime` (the viewer's browser timezone — never the company `tz`; 2nd arg overrides it for tests —, date only when `time_status` is `date_only`), `timeMayChange` (`expected`), `formatFiscalPeriod`, `dateStatusVariant` (Badge variant), `formatMs` (`m:ss` / `h:mm:ss`, = the admin console's `formatClock`), `zonedDate`, `callCalendarDate` / `isUpcoming` / `isCallToday` (the pipeline's `eventCalendarDate` rule: a date-only event's `scheduled_at` is midnight UTC of its calendar date — read it in UTC, never in `tz`; `formatCallTime` too; a timed call's date is read in `tz`), `calendarDefaultWindow` (yesterday … today + 14, New York days) / `calendarWindow` (its range through `orderedWindow` of `src/lib/url-state.ts`: swap `from > to`, also used by dividends, market holidays and insider trades), `formatStartedAgo`, `SESSION_LABELS`, `formatBytes`, `formatInstant` (timestamp with time, "—" when absent); tested in `format.test.ts`
- **media-timing.ts**: the live stream's URL refresh rules, ported from the admin console (`LIVE_STREAM_REFRESH_BEFORE_MS` 5 min, `urlNeedsRefresh`, `msUntilRefresh`; `formatClock` is `format.ts`' `formatMs`). Slides, the slide timeline, documents and audio are permanent public URLs (IDA 2625063, backend `tasks/data-api-stable-media-urls/`): rendered as answered, never refreshed; a failing image is the browser's broken image. **edgar.ts**: `edgarFolderUrl(cik, accession)`. **video.ts**: `VIDEO_PROVIDER_LABELS`, `httpsUrl` (https only, else null), `videoProvider(video)` / `videoProviderLabel` (v2's `video` has no `provider`: read from the `embed_url` / `url` host, null = another host), `videoEmbedSrc(video)` (`embed_url` + `autoplay=1` only when `embeddable` is not false AND the host is that provider's privacy-enhanced player — `www.youtube-nocookie.com` / `player.vimeo.com`; anything else is linked, never framed); tested. **transcript.ts**: `toTranscriptView(format, data)` (`TranscriptFormat` speakers / cleaned = `/transcript` turns (raw / cleaned layer; `start_ms` read defensively, null = untimed), text / sections = `/transcript-text` blocks through `textAnswerData`; sections carry `qa_start_ms`), `transcriptPlainText`, `speakerName`, `turnIndexAt` (the turn containing a position), `qaStartTurnIndex` (the first turn at / after `qa_start_ms`). **labels.ts**: metric / direction / period / basis / review / tone / role-group / participation labels, the source codes in words (`callTimeSourceLabel`, `pressReleaseOriginLabel`, `originCodeLabel`: header, press release, slides, documents tab; never a raw code) (`metricLabel`, `DIRECTION_STYLES`, `roleGroup`: `executive` + `ir_host` = management, `participationKindLabel`, `participationDetailText`), `percent` (0–1 share), `formatDecimal`, `formatSigned`, `formatGuidanceValue` / `formatGuidanceRange` (`usd` / `pct` / `shares` units), `highlightTerms(text, query)` (plain string scan, never a regex from the query). All tested. **scroll-to-turn.ts**: `scrollToTurn(ms, timeoutMs)` scrolls / flashes the Transcript tab's `[data-start-ms]` turn containing `ms`, polling briefly for it; false = no timed turn (DOM, untested)

Guidance history charts show the clicked target period and use its unit and currency for the axis. The table
keeps all loaded periods from the scoped API query; same-period rows with incompatible units or currencies,
withdrawals, and numberless rows appear as gaps in the plot. A reported range can stand on its own without
a midpoint. A canonical key has a history; an event-local `other:unresolved:` identity has none (no click). The chart and table make no additional requests.
The history has a ten-page automatic limit and a manual continuation, keeps already loaded pages on errors,
and stops repeated cursors with an incomplete notice. Guidance RPCs pass the abort signal forward.
The comparison chip requires a numeric prior delta before showing Raised, Lowered or Maintained.

Guidance and Data API 16 (`src/lib/api/guidance-contract.ts`): every Guidance query key is `["v2", "guidance", <stamp>, …]`,
the stamp = major 16 + the `x-guidance-metrics` version and semantic fingerprint (proved equal to `openapi.json` by
`guidance-contract.test.ts`). A pin change therefore starts fresh pages, cursors and histories, and
`useV2GuidanceInfinite` cancels and removes Guidance entries of any other stamp; no other query cache is touched.
A history target asks the metric, period kind and basis; the plot accepts a row only when metric key, period, basis,
unit and currency all equal the target's (no `connectNulls`). Names: the stated metric first; a stated text that is only
an internal key, or none, takes the canonical name (`guidanceMetricLabel`: Services growth, Dividend per share, Other
income and expense, net; `metricLabel` stays the KPI vocabulary). Guidance has no statement type (removed in 22.0.0).

### Earnings pages (`src/routes/$ticker/earnings-calls/`, `earnings-calendar/`)

- `-components/`: shared pieces — `availability-icons` (the five `has_*` flags; "not available" never says why), `call-status-badge` (public calendar/date outcomes and transcript availability; Live requires explicit authoritative membership or valid active session. No capture/run/expiry workflow. Calendar rows show one public status and detail/calls show date plus availability; tests `calendar-semantics.test.tsx`), `call-time` (one line: `formatDayTimeShort` — "Nov 2, 2026 · 11:00 PM CET", F13 —; a date-only call its UTC day + a "date only" caption), `event-link` (→ `/$ticker/earnings-calls/$eventId` under the call's own symbol), `webcast-link`, `event-video` (`EventVideoLink`: the calendar's video icon → the call page, beside `WebcastLink`), `live-now-strip` (`/live`, "Live audio" badge from `live_audio`; the calendar shows every live event, the calls list `LiveNowStrip ticker=` only that company's — nothing, not even an error note, while it has none), `live-dot` (the pulsing live dot), `calendar-filters` (`CalendarFilters` = one labelled `FilterBar` — Symbol, Session, Event type, Date certainty, Call status, Event status, Fiscal year, Fiscal quarter; "Reset filters" keeps the window —; `validateCalendarSearch`: every search field optional, invalid values fall back, `from > to` swapped; event type omitted = the API's default `earnings_call`, "All events" = `type=all`; `dateKind` = v2 date certainty (`confirmed` | `estimated` → `date_kind`, omitted = any); `session` and `calendarStatus` have no `/v1/events` parameter: `matchesCalendarSearch` filters the loaded rows; live filtering is authoritative in the API, which already excludes replay captures), `calendar-semantics` (the per-event `calendar`: `CalendarCallCell` = call time + time quality / source / zone, or "No call" for a report-only event; `CalendarReportCell` = report day + BMO / AMC / exact / unknown + the results filing; `CalendarStatusBadge`; tested in `src/routes/-tests/calendar-semantics.test.tsx`), `event-type-badge` (the type of a non-earnings event; calendar, company calls — asked with `type=all` — and the call header)
- The calendar is the market calendar: `/v1/events` without `company`, `expand=calendar`, the New York day window as `scheduled_at.gte|lte` (≤ 92 days without a company, else a 400); every status (no `status` = cancelled too); `now` is taken once per mount with a lazy `useState` initializer. The calls list asks `company=<ticker>&type=all&sort=-scheduled_at`. Calls list layout (ui-redesign task 11): `PageHeader` (alert entry point) → `LiveNowStrip` → `Section` "Search" (Transcripts | Documents = `SegmentedButtons` in its actions) → Upcoming / Past line tabs with counts → `FilterBar` (Fiscal year) → `DataTable`; Started / Ended are ONE "Recording" column (`recordingText`: "11:06 PM – 11:59 PM EST", "from …" while capturing, "—"; absent on Upcoming, `columnsForTab`). `/earnings-calendar` (owner, 2026-11-25): a week strip (`calendar-week-strip.tsx` `CalendarWeekStrip`: one card per weekday — weekday, day, call count of the loaded pages, "+" while more exist —, the picked day filled, "Today" on today's card, weekend cards only with a call; Previous / Next week set `?week=` only — the strip asks that week for its counts, the table keeps the picked day until a card is clicked —, "Today") above the `FilterBar`; days, today and times are the VIEWER's timezone (`viewerTimeZone`, `callDayIn`, `groupEventsByDay` of `calendar-groups.ts`; a date-only call keeps its stated day); `?day=` (default today) picks the day, the table's request window is its Monday … Sunday padded a day each side (every page loads by itself, ≤ 10 × 200; the shown week is the same query when equal), the table shows that day; Event type / Session in view; Companies (`CompanyFilter`), the rest and a custom `from` / `to` range behind "More filters" (`FilterBar` `more` / `moreActiveCount`; a custom range replaces the strip, "Back to the week"); columns Day · Time (`CallDay` / `CallClock` of `call-time.tsx`, also on the calls list; the time's quality · source under it, no company zone; no Report column since 2026-11-25); a click anywhere on a row opens the call (`DataTable` `onRowClick`, ⌘ / Ctrl = new tab; also the calls list); status badges one colour each (`CallStatusTag` in `call-status-badge.tsx`: Published green, Live red, Confirmed blue, Unconfirmed violet, Estimated amber, Postponed orange, Cancelled grey); day headings 14 px semibold with the count

### Documents page (`src/routes/$ticker/documents/`)

- Nav item "Documents" (backend-earnings-calls ir-site-inventory task 15). `?category=&section=&kind=&year=&q=` (`validateDocumentsSearch`) → `useV2InvestorDocumentsInfinite({ company, category, kind, fiscalYear })` (the IR library and every call's documents, `source: "company" | "call"`, 200 per page; `section` has no v2 parameter: it filters the loaded rows) and `useV2EventsInfinite({ company, type: "all" })` (200 per page; feeds the call rows). Both lists load every page by themselves (`useAutoLoadPages` without `max`, `src/lib/api/use-auto-load-pages.ts`; the API has no totals): the header counts the loaded documents and adds "+" while either has a next page
- `-components/document-tree.tsx`: the nested tree of `buildDocumentTree` (data-api-document-tree-sync task 3; 36 px rows, kind badges `rounded-sm` tags, a row's actions `ROW_ACTION_REVEAL_CLASS` — on row hover / focus from `lg` on a hover pointer, always on touch (ui-redesign task 11); a document / call row is one line from `sm` up and wraps below it, its date + actions on their own right-aligned line — at 390 px the ~250 px actions column scrolled the page sideways until 2026-11-21; own collapsible list, toggles keyed by the full path; every category open with its newest folder at each level; under `?q=` every folder holding a match is open and the user's toggles wait until it is cleared). Call row = "Call" badge, the event label + New York date (→ call page), `AvailabilityIcons`, links to the call's Press release / Slides / Documents tabs (only those it has). Document rows = kind badge, a "Call" badge (→ the call's Documents tab) on a call document — except a call's `sec_filing` link, which gets a muted "Call" action instead (no call material) —, title, date (`documentDate`, a day as `formatDay` — the call row's day too: a `sec_filing` row = its EDGAR `filing_date`, else its fiscal period, never the call's `event_date`; IDA backend earnings drizzle 0096), size (no page count: v2 lists none), "Event" (an IR-library row with an event → call page `?tab=documents`), "Open" (the public `url`, `rel="noopener noreferrer"`) or "Open page" for a link-only row (`url` null: a webcast replay page, `link_status` expired → badge), "Show text" only when `pages_url` exists (a `text_pending` file and a call document have none). No URL refresh: every `url` / `pages_url` is permanent
- Layout (ui-redesign task 11): `PageHeader` (meta = "N documents · Company") → `Section` "Search" (company documents only; SEC search lives on Filings) → `Section` "Library" (filters + tree)
- `-components/document-filters.tsx`: one labelled `FilterBar` ("Reset filters" clears all five): the text filter (written to `?q=` 200 ms after the last keystroke, replacing the history entry; client-side over the loaded tree) beside the API's Category / Section / Kind / Year filters (a section or kind filter hides the call rows; category / year keep the calls of that folder / fiscal year)
- `-components/document-text.tsx`: "Show text" dialog = `useV2InvestorDocument(id, { pages: true })` → `pages[]` per page (`pagesOf` reads the array); a file over 2 MB has no inline pages → a link to the public `pages_url`
- `-components/document-search.tsx`: `DocumentSearch({ identifier })` (`/v1/search/investor-documents?company=`, one page of ≤ 20, submit-only; mode chips Keyword (`lexical`, default) / Exact (`literal`, the API's case-sensitive default: v2 has no case switch and no source filter) — `SEARCH_MODES`, a keyword search needs every word — a chip re-runs the submitted query; a 400 under Exact → "Exact search needs 3 characters or a company") and the pure `DocumentSearchResults` (tested): lead "Passages from company-published documents, not verified facts."; every hit names its document, year and page and opens the file at `#page=<n>` (PDF); `SearchError` / `HitPassage` / `MatchBadge` (the relevance in its tooltip) / `SearchCoverageNote` / `SearchEmptyState` are `ask-this-call.tsx`'s
- The calls list's search box toggles Transcripts (`AskThisCall`) | Documents (`DocumentSearch`). Component tests: `src/routes/-tests/documents-page.test.tsx`, `document-search.test.tsx`

### News page (`src/routes/$ticker/news/`)

- `/news-feed` and `/$ticker/news` use `NewsView`. The feed's Companies field persists up to 20 tickers or CIKs under `invinite.news-watchlist`. Empty reads every company's last seven New York days and subscribes to the market. A selection reads the companies' whole history as one comma list and subscribes to their tickers and CIKs. Mount all requests after storage hydration. The ticker page keeps its News and Announcements tabs, Company-published and call filters, alerts and `?item=` detail links.
- News search is always visible on the feed and the ticker's News tab. Search submits `?q=` as a history entry. Optional `?mode=literal` and `?field=title|lede|summary` rerun the query in place. Clearing the query returns to the same list page. One filter bar shows dates for both modes, list controls for the list, and match/field controls for the search. Market list dates are New York days (at most seven). Scoped list dates and search dates are UTC, and search allows 731 days, default 365.
- The result area shows the search hits or the list. Search returns at most eight passages, with a separate base-cost hint, with CSV/JSON export of loaded hits. A timeout receives one retry after five seconds and then the shared `SearchTimeoutNotice`. Disabled news search shows a quiet note over the list. A rate limit or plan gate retains the API message.
- Lists use `getV2News`, `useNewsPage` and `useNewsList` with the shared `KeysetPagerNav`. Page-side source, earnings and publisher filters can hide some rows. The count and bounded auto-advance preserve access to the next page. The table exports the displayed items. The item panel reads `GET /v1/news/{id}`, `/text` and the item's announcements, renders the summary blocks and offers the branded PDF when available.
- Live defaults on for an eligible stored key. The header switch can opt out with `?live=false`. Frames merge above the newest first page, holding the API list copy for duplicates. `useArrivalFlash` marks arrivals after prefill, and preserves elapsed time while search results are showing. Historical windows, event scope and list-only filters also constrain pushed items.
- Tests cover both routes in `src/routes/-tests/news-page.test.tsx`, `news-feed.test.tsx` and `news-view.test.tsx`, changes to the URL, live receipts and the list's guarded query and pager.

### Call page (`src/routes/$ticker/earnings-calls/$eventId/`)

- **Layout (ui-redesign task 10)**: order header → live slot → event video → player bar → "Search this call" → tab row.
  `call-header.tsx` `CallHeader({ actions, event, pageSymbol })`: title `callTitle` ("Q4 FY2026 earnings call", another
  event by its title; `h2` under the ticker header) with the event-type + status badges beside it and the alert entry
  point as `actions`; ONE meta line (`formatDay` · `formatInstantShort` time, or the day + "date only"; session in lower
  case; an outlined "may change" badge while the time is only expected; a call whose symbol differs from the URL's
  names "Company · SYMBOL" first); materials = `AvailabilityIcons labelled` (icon + word from `sm`); everything else in
  ONE "Details" disclosure (closed, `aria-expanded`): a `StatGrid` of results released, started, ended,
  expired, results filing, periodic report, webcast, event id (copy). The player bar
  has no box (top hairline; pinned: bottom hairline + shadow), Play / Pause 40 px below 640 px. "Search this call" is one
  line (cost note after the button from `sm`); its type chips appear once the box has focus, a draft, a query or a type.
  The tab row is ONE row at every width (`call-tabs.tsx`: `SCROLL_ROW_CLASS` scroller, fades on a cut edge, the active
  tab kept in view clear of the fade — `src/components/ui/scroll-row.tsx`, shared with `SectionTabs` and the alerts tabs; no
  scroll snapping anywhere: a snap point pulled the in-view scroll back under the fade); muted tabs as
  before. Reading text `READING_COLUMN_CLASS` (`src/lib/layout.ts`: `text-sm leading-6`, full column width since 2026-11-25 —
  the 56ch column left half the call page empty): every transcript format, Q&A (pairs separated by hairlines, no card),
  the live transcript, the press-release body. The transcript format switch is `SegmentedButtons` ("Transcript format",
  `aria-pressed`). Tab bodies use `Section` (price moves' "Largest minute moves", metrics & diff, the documents tab's
  "Filings", the live "Live highlights" / "Price" — `Section` takes an `aria-label`) and `StatGrid` (price moves' anchor
  facts). `FOLLOW_SCROLL_MARGIN_CLASS` keeps `7rem`: the pinned bar is 72 px at 1440 and 140 px at 375, and the followed
  word stays below it at both.
- Non-earnings events (investor day, conference, AGM): the calls list asks `/events` with `event_type=all` and labels rows with `eventLabel` (title) + `EventTypeBadge` (calendar too); the header names the title and, with audio or a transcript, "Recorded from the company's public webcast."; `call-tabs.tsx` HIDES the flagged tabs (`has_*: false`) of such an event (an earnings call keeps them muted), the transcript-derived ones included — except the Transcript tab itself, which stays muted so an event not transcribed yet opens on "No transcript yet", not on Price moves

- Branded PDFs (backend earnings tasks/old/X-inhouse-pdf-documents task 5): `src/components/pdf/pdf-inline-viewer.tsx`. `PdfInlineViewer` is the ONE browser-native inline view (the slides keep `pdf-viewer.tsx`); `PdfDocumentSection` = size + pages, View, a new tab, Download (`savePublicFile`: fetch to a blob, a new tab when the storage domain sends no CORS header for this origin), hidden when `pdf` is null. Transcript tab: the picked version's `pdf` from `/transcript/versions`, opened from its Download menu ("View PDF" = `PdfInlineViewer` in a dialog, "PDF" = `savePublicFile`; no permanent row since O3); news panel: `data.pdf` (`PdfDocumentSection`). The URL is permanent and public, no refresh
- **Paragraphs in a long turn** (backend `tasks/1-call-outline/` task 7, Data API 20.7.0): `paragraph_offsets` of a transcript turn (Unicode
  code points into `text`; generated structure, the words are the speaker's; absent = one paragraph, as from an older API).
  `src/lib/earnings/paragraphs.ts` converts them to string indexes; offsets that do not fit the text are all ignored. `toTurn` /
  `toWordTurn` carry them as `paragraph_starts`, `timedWordsOf` marks the first word of each (`paragraphStart`). `TurnBlock` shows one `<p
  data-paragraph-index>` per paragraph in both layers; `data-word-index` still counts through the turn. An outline press lands on the start
  of the paragraph meant (`paragraphAt`; NVDA Q3 FY2027: 7 of 7 topics exact). No paragraphs, by decision: the copied / downloaded text and the
  Q&A tab (its answers are `QaPair.answer`; `buildCaptionWords` drops the marks). Tests `src/lib/earnings/paragraphs.test.ts`,
  `src/routes/-tests/transcript-layout.test.tsx`
- **Call outline** (backend `tasks/1-call-outline/` task 4): `tabs/call-outline.tsx` `CallOutline` beside the transcript = the topics
  of the prepared remarks and the questions of `GET /v1/events/{event_id}/outline` (`useV2EventOutline`, LITE, 1 credit), labelled "AI-generated
  outline" once; titles are our own wording, never shown as quotes. A sticky column where the TAB is at least 56 rem wide (`@4xl`, a container
  query), else a "Contents" block above the text, closed at first. **Most calls have none** (404, any other failure too): no panel, no
  message, one request per visit. A call of the last day is asked again when the tab is opened again (`outlineMayFollow`). The answer decides the text's
  width: the text of a call since 2026-12-26 (`expectsOutline`) waits for it up to `OUTLINE_WAIT_MS` (1.5 s), then the column is reserved; an
  older call's text is shown at once and the column joins it. Shown only when `transcript_version` equals the shown transcript's `version`. Places (`src/lib/earnings/call-outline.ts`
  `outlineEntries`): a topic by `turn_index` + `turn_position` (the cleaned text has no word times; measured on AAPL Q4 FY2026: within
  one line), a question by its `turn_index` and `start_ms`; one with neither stays
  in the list as plain text. A press scrolls there
  (`scrollToAnchor`), **never loads the recording**; with one loaded it plays from there, also when it was paused, and sets Follow off; the focus moves to the target. Current
  entry (`aria-current`): the heard one while playing, else the pressed one until the reader scrolls, else the one being read. A wheel over
  the panel's own scroll area (`data-own-scroll`) does not switch Follow off. **Q&A tab**: `question_title` heads its
  pair, and the same panel (`OutlineLayout`, both tabs) lists the questions of the LOADED pairs (`qaOutlineEntries`, no request of its own; it grows
  with "Load more" and says while more are not loaded; a pair without a title may only thank and is left out); a press goes to the pair's top (`data-outline-anchor`); no title at all = no panel. Tests:
  `src/routes/-tests/call-outline.test.tsx`, `src/lib/earnings/call-outline.test.ts`
- Transcript tab: `qa_start_ms` (top level of every format; sections also in `data`) → "Q&A starts at m:ss" (`QaStart`, a seek button) in the meta line, on the Sections' Q&A header and as a Q&A divider above the first Q&A turn of Speakers / Cleaned
- URL state (O6-final, `-components/call-search.ts` `callSearchSchema`, every field optional, an invalid value → its default): `?tab=` (unknown → transcript; values `CALL_TAB_VALUES` in `call-search.ts`, re-exported by `-components/call-tabs.tsx` — the schema's module never imports the tab bar, which was a module cycle), `?format=` and `?version=` (still accepted from old links and ignored: the Transcript tab always shows the current version's cleaned turns, the raw ones with words only when there is no cleaned layer), `?t=<seconds>` (a moment of the call). `?t=` on a call with a recording: the Transcript tab opens at that turn (`TranscriptJump.fromLink`: the URL's format is kept — Sections / Plain text just open at the top — and nothing is announced) and the player's Play button reads "Play from m:ss" (`CallAudioProvider` `startAtMs`, read once at mount): `/audio` is STILL never asked for on page load (a pro operation), the first Play asks for it and starts there; any other seek (a timestamp, a search hit) disarms it. On a call without a recording at load (a live call, a missed capture) `?t=` is ignored: no scroll (the live text is not the final transcript), "Tune in" / "From the beginning" as always, and the live → recording switch keeps the live position. The recording's `⋯` menu has "Copy link at current time" (whole seconds of the element; `copyCallLinkAt` writes `?t=` into the address bar first, then copies the page URL — `callLinkAt` —; without clipboard access the link is still in the address bar); the live bar has none (a live position is not a moment a link can reopen before the recording is out). The header shows the event id with its copy button. The page is keyed by `eventId`; `$ticker` is informational (a symbol mismatch still renders); an invalid id or a 404 → `NotFound`
- `call-tabs.tsx`: `CALL_TABS` (label, `has_*` flag, render) — only the active panel is mounted, so an unselected tab sends no request; a `has_*: false` tab shows a muted label and "Not available for this call" (`has_transcript: false` → `NoTranscriptNotice`, "No transcript yet" + why: not transcribed, or no recording for a `missed` / `expired` capture). Add a tab there. The transcript-derived tabs (`tabs/guidance-tab` → `guidance-table` / `kpi-table` / `guidance-history-panel`, `qa-tab`, `participants-tab`, `metrics-diff-tab`, `prosody-tab`) carry `has_transcript`; a transcribed but underived call shows each tab's empty state; a 404 that still arrives renders the same title through `MediaState`'s `notFound`, and the guidance / KPI / Q&A / participants hooks pass `quietStatuses: [404]` (no toast; any other error still toasts). `price-attribution-tab` has no flag (its own 404 state). Guidance (`/v1/guidance?event=`) displays the API default served population with no review filter or source-only expansion; the history dialog (`/v1/guidance?company=&metric=&period_kind=&basis=`, every page) is scoped to the clicked item's period kind + basis and opens only for an item with a `metric_normalized`. Every tab gets `eventId` (`CallTabProps`)
- **Non-GAAP** (`?tab=non-gaap`, `tabs/non-gaap-tab.tsx`, `useV2NonGaapInfinite` → `GET /v1/non-gaap?event=`, every page, PRO) and **KPI series** (`?tab=kpi-series`, `tabs/kpi-series-tab.tsx`, `useV2KpiSeriesInfinite` → `GET /v1/kpi-series?company=<event.symbol>&sort=period_end`, every page, PRO) — Data API 12.1. Both carry no `has_*` flag (own empty states) and `earningsOnly` (hidden on any other event type). Non-GAAP: one block per figure — as printed + `metric_key`, period, value, the `reconciled` badge (`ReconciliationBadge`: Reconciled / Does not add up — served as printed, never corrected / Nothing to check), the reconciliation lines (GAAP start, each adjustment signed as printed, = the figure, the gap when non-zero), prior year, confidence, "Results release" + the table / row / column (1-based). KPI series: `kpiSeriesGroups` (company-wide = `segment: null` by default; a Segment picker when segments exist), one `ChartFrame` line per KPI of its most common period kind (other kinds table-only, counted) and a table per KPI (value, YoY — points for `pct` —, origin, `xbrl_check`, source = the release link, else the call's sentence). Pure helpers `src/lib/earnings/extraction.ts`; the plan gate / errors via `MediaState`. Tests `src/routes/-tests/earnings-extraction.test.tsx`, `src/lib/earnings/extraction.test.ts`; fixtures `src/lib/earnings/extraction-fixtures.ts` (tests only, contract shapes of IDA `f196ad7`).
- "Price moves" (`?tab=price-moves`, `tabs/price-attribution-tab.tsx`, `useV2PriceAttribution` → `GET /v1/events/{event_id}/price-attribution`): the coincidence sentence as lead text (temporal coincidence, not attribution of cause), anchor facts (anchor kind, lag, uncertainty, market session, bar count, end-of-window return), a cumulative-return line (`ChartFrame` from `src/components/charts/chart-parts.tsx`, the shared recharts plumbing of both price charts), the largest minute moves with their utterances (the speaker named from `/v1/participants?event=` by `speaker_label`, `speakerNamesOf`; else "Speaker <label>") and the bucket table (minute in the viewer's time zone, return / cumulative in bps, utterance refs as `SeekButton`s). Derived returns only — the response has no price or volume field and the tab shows none. `404 price_attribution_unavailable` (no minute row yet) → `Notice`. While the call is live (`live: true`, `settled: false`, live-price-feed task 9) the answer holds the minute rows so far with a null summary: a "Live — minute rows so far, not settled" `Notice`, no anchor facts (`hasSummary`) and no top minutes; `PriceAttributionTab` passes `{ live: isEarningsEventLiveish(event) }` → `useV2PriceAttribution` refetches every 60 s (same query key as the live player's seed). `PriceAttributionView` (data / error / isLoading) is the pure body, tested in `src/routes/-tests/price-attribution-tab.test.tsx`
- Documents tab (`tabs/documents-tab.tsx`, `GET /v1/investor-documents?event=`, every page; "Show text" = the member route's `body_text`): the call material in one table (kind chips filter; no Pages column); the call's `sec_filing` links apart under a "Filings" heading (`FilingsTable`: title, EDGAR `filing_date`, accession, "EDGAR" → `source_url`). Tested in `src/routes/-tests/documents-tab.test.tsx`
- **Call player** (backend `tasks/data-api-dashboard` O2, owner 2026-11-21: own bar, one player, controls by state): `-components/player/call-player.tsx` `CallPlayer` is THE player — one bar above `AskThisCall` and the tab bar on every tab (ui-redesign task 10), sticky on `STICKY_TOP_CLASS` (below the pinned ticker header), compact once pinned (`data-compact`: tighter padding, one cycling speed button, no volume slider; the caption line stays). It renders from `engine.state` + `engine.capabilities` only and imports no engine (a test asserts it): `idle` = "Play the recording" (`playLabel`; "Play from m:ss" for a `?t=` link — the first play requests the media), `loading`, `error` = `MediaState` inline, media states = play / pause, `PlayerTime` + `SeekBar` (`seek-bar.tsx`: `role="slider"` + `aria-valuetext`, buffered range, hover time, `markers` `{ ms, label }`, ← / → 5 s, Shift 15 s, Home / End; a drag seeks on release with `{ play: false }`), ±15 s (`skip`), 1× / 1.5× / 2× (`rate`; remembered per browser, `PLAYER_RATE_STORAGE_KEY`, guarded), mute + level, Follow, download (`download` capability + a `download` prop) and the `⋯` details menu (`player-controls.tsx`). Page shortcuts (window keydown, never in an input / on a button / slider / menu item): Space play / pause, J / L ∓15 s. What is media-specific comes in as props (`caption`, `details` + `detailsNote` — the recording's one line "Permanent link; the file carries a forensic watermark." —, `download`, `markers`, `menu` — the recording's "Copy link at current time" —, `playLabel`): `player/recording-player.tsx` `RecordingPlayer` wires the recording's (`CaptionLine`, the Q&A start = the words transcript's `qa_start_ms` once that is in, the file facts, the download `savePublicFile(url, "<SYMBOL>-<Q3-FY2026>-call.<ext>")`: blob save, a new tab when the storage sends no CORS header; never proxied) and renders nothing without `has_audio` (unless a search hit plays). No Audio tab: `CALL_TAB_VALUES` has no `audio`, so an old `?tab=audio` falls back to the transcript (`.catch(undefined)`) and requests nothing
- **Engine contract** (`src/lib/player/`): `engine.ts` `PlayerEngine` (`state` idle / loading / recording / live-edge / live-behind / ended / error, `positionMs` at the last state event, `endMs`, `behindMs`, `paused`, `buffering`, `rate`, `volume`, `muted`, `capabilities { download, rate, skip }`, `play` (from idle it starts the lazy request), `pause`, `seekMs(ms, { play? })` (always callable: before the media is in it queues the seek and requests; default plays), `skip`, `setRate` (also `defaultPlaybackRate`, so a swapped source keeps it), `setVolume`, `jumpToLive?`, `error`), `engineHasMedia(state)`. `player-context.tsx`: `CallPlayerProvider` / `usePlayer()` = `{ engine, canSeek, follow, setFollow, mediaRef }` (slow fields + actions; `canSeek` = the call has something a timestamp can play — never "is it loaded"; `follow` default on, not persisted, the Follow button toggles it, `useFollowScroll` reads and clears it) and `usePlayerPosition()` (`usePlaybackPosition` of `src/lib/earnings/use-playback-position.ts` on `mediaRef`: media events + a rAF loop while playing, `bufferedMs` too) — subscribed by each per-frame reader (seek bar, time, caption line, `PlaybackTurns`, `SlideTimeline`), never by a provider. `file-engine.ts` `useFileEngine` (tested in `file-engine.test.ts`) is the finished recording: imperative src, `pendingSeekRef`, a changed recording URL swaps in at the same position / rate / play state, a search hit (`PlayedUrl`) replaces the source and plays from its `#t=`. O4 adds the HLS engine behind the same contract
- Audio host (`audio-context.tsx`): `CallAudioProvider` runs `useFileEngine` on the page's ONE `<audio>` (rendered hidden by the provider, no `controls`), provides it through `CallPlayerProvider`, and keeps the recording's own data in `useCallAudio()` (`audio` query, `recording`, `words` / `wordTurns`, `loaded`, `playedUrl` / `playUrl`, `canSeek`, `seekMs`). `/audio` is requested on the first play or timestamp click (`requested`; never on page load — an empty id keeps the query idle). Every `SeekButton` (`seek-button.tsx`: button with `canSeek`, text without, nothing for a null `start_ms`) calls `usePlayer().engine.seekMs`. `/audio` answers the recording's PERMANENT public URL (one forensic watermark per call, no `expires_at`, no polling — a call without a servable recording is the `403 forbidden` notice). Tests: `src/routes/-tests/call-player.test.tsx` (state → controls, keyboard, Follow, the lazy request, no bar without audio)
- **One turn layout** (backend `tasks/data-api-dashboard` O3): `-components/transcript/turn-block.tsx` `TurnBlock` is THE turn of the call page — Transcript tab, Q&A tab, and its header (`TurnHeader`: round image / initials, name, title · firm, the ▷ m:ss `SeekButton`, a badge, `coSpeakers` for a Q&A answer given by several executives that could not be cut by speaker — normally `src/lib/earnings/qa-answers.ts` `answerParts` cuts the API's `answer` where the transcript's turns change the answerer, one block per speaker; a `timestamp` slot — given, even `null`, it replaces the `SeekButton` — for the search hits, which may sit outside any player provider) on every search hit. `state` idle / spoken / active / upcoming + `activeWord`: while the audio PLAYS the heard turn has a soft background, its spoken word is marked, said text is full colour and everything after the playhead faded (`text-muted-foreground/40`); paused or nothing loaded = `idle`, nothing faded. A word click seeks to that word (delegated on the paragraph, `data-ms`). Memoised (`React.memo`): only turns whose state / active word changes re-render. `transcript/playback-turns.tsx` `PlaybackTurns` is the ONE playback subscriber of a list (it replaced `ActiveTurnBridge` and `FollowAlong`): `usePlayerPosition()` per frame → `heardSegment` / `segmentState` / `indexAt` (pure, `src/lib/earnings/follow-along.ts`, tested) over its `segments` (`{ startMs, endMs?, words }`; a Q&A block ends at its `*_end_ms`, a transcript turn at the next start; an untimed turn is always `idle`), published through a memoised context so `PlaybackTurnBlock`s re-render at word rate, never at frame rate. Words: the Transcript tab's Speakers format asks `/transcript?include=words` (`timedWordsOfTurns(toWordTurns(…))`); for the current version that is the very query (same key, ONE request) the provider asks once a recording is loaded (`useCallAudio().words` / `wordTurns`: caption line, Q&A, the Q&A marker). Checked against the live API 2026-11-21: `version=<n>&include=words` answers words (an older version is highlighted word by word too; version 1 is an unlisted pipeline step, 404), `layer=cleaned&include=words` answers 200 with every `words: []` — so Cleaned is asked without words and gets the turn-level state only (`timedWordsOf` would otherwise spread the text evenly and invent timings); Sections / Plain text have no turns. Untimed transcripts: no timestamps, no highlight, the "Company-published transcript (no audio timings)" line. Q&A tab: question and answer are `TurnBlock`s ("Question" / "Follow-up" / "Answer" badges), their words cut from the provider's words transcript by `question_start_ms` … `question_end_ms` / `answer_start_ms` … `answer_end_ms` (`wordsBetween`, `qaSegments`; plain text until a recording is loaded); the raw `person_id` is kept on the speaker (`personId`, task 7's person link), never printed; `useV2QaInfinite` sends `include=scores` → `QaScoreBadges` (Difficulty / Evasiveness 0–1, Non-answer · kind, Tone when not null) opening the evidence quotes, the casting order and `scored_by` (a `DropdownMenu` as the popover, like the player's `⋯`); `scores: null` renders nothing. **Follow** (`src/lib/player/use-follow-scroll.ts` `useFollowScroll({ activeIndex, containerRef, block?, enabled? })`, called by `PlaybackTurns` and `SlideTimeline`): while the player's `follow` is on AND the audio plays, the DOCUMENT scrolls the `[data-follow-index]` element into view (`block: "center"`, `FOLLOW_SCROLL_MARGIN_CLASS` = `scroll-margin-top` below the pinned bars + player) — in a timed turn it follows the heard WORD instead (`activeWord` → `[data-word-index]`, `followWordDelta`: its line kept between 10 % and 65 % of the area under the pinned bars, brought back to 30 % once it leaves, so a long turn is followed line by line); a `wheel` / `touchmove` (not on a slider — a seek-bar drag on a touch screen — nor inside an open menu / list / dialog) / scroll key (PageUp / PageDown / arrows / Home / End — not Space, the player's; not inside a slider / input / select / menu / dialog / tab list) on `window` switches it off, the player's Follow button back on; a programmatic scroll ("Jump to transcript") never does. Only the open tab is mounted, so only its list follows. Toolbar (`transcript/transcript-toolbar.tsx` `TranscriptToolbar`, one row; no format switch, version select or Compare any more): `⤓ Download` (View PDF / PDF / Plain text (`transcriptPlainText`) / JSON of the shown answer / the recording — `savePublicFile`, enabled once the recording is loaded) · Copy; a muted stats line (`kind · N words · published … · Q&A starts at ▷ m:ss`). Filenames `callFileName` / `callFileStem` (`src/lib/download.ts`: `saveBlob` — the object URL is revoked a minute after the click, never at once —, `saveTextFile`, `saveJsonFile`, `savePublicFile` — `src/lib/news/download.ts` re-exports it): `<SYMBOL>-<Q3-FY2027>-transcript-v<n>.<ext>`, the recording `…-call.<ext>`. `caption-line.tsx` (`CaptionLine`, a port of the admin console's `CallCaptionLine.tsx`, the player's last row): one gliding row, the spoken word centred (transform, chunked window). Tests: `src/routes/-tests/transcript-layout.test.tsx` (states, paused = no fading, word click, one words request, Q&A slicing + scores, follow off on scroll), `src/lib/earnings/follow-along.test.ts`
- Event video (backend inhouse-event-video task 5): `-components/event-video.tsx` `EventVideoSlot` (page, under `LivePlayerSlot`) → `EventVideo({ video })` for the event's `video` (served whatever the capture / date status). Embeddable (`embeddable` not false, `videoEmbedSrc` non-null): a click-to-load facade — a neutral placeholder (never `thumbnail_url`: nothing reaches the platform before the click, GDPR), title, provider, play button — and only the click creates the `<iframe>` (`allow="autoplay; encrypted-media; picture-in-picture; fullscreen"`, `referrerPolicy="strict-origin-when-cross-origin"`: YouTube refuses an embed without a referrer, error 153). Not embeddable: "Watch on YouTube / Vimeo" (`rel="noopener noreferrer"`). Note "Played from the company's … channel". While `capture_status === "capturing"` the live player stays primary and the video waits under a "Watch the broadcast" disclosure. No CSP is set anywhere in this app (no headers in `netlify.toml`, no meta, no server header); adding one needs `frame-src https://www.youtube-nocookie.com https://player.vimeo.com` and the R2 media hosts (no `i.ytimg.com` / `i.vimeocdn.com`: thumbnails are not shown). Tests `src/routes/-tests/event-video.test.tsx`
- Slide timeline: the Slides tab shows `SlideTimeline` (`-components/slide-timeline.tsx`) above the deck when `/slides` answers a non-empty `timeline` (a missing field = `[]`, so an older API never breaks the tab) (player screenshots, `at_ms` on the clock of the recording `/audio` serves). With a recording loaded it follows `usePlayerPosition()` (the last `at_ms` ≤ position, `indexAt` binary search), prev / next seek the audio; while the audio plays the slide on screen is marked ("At the playhead") and, with Follow on, kept in view (`useFollowScroll`, `block: "nearest"`); its timestamp is a `SeekButton`; the Slides tab publishes the timeline as the seek bar's markers ("Slide N", `useCallAudio().setSlideMarkers`, merged by `RecordingPlayer`; never requested for the markers alone, kept when the tab closes); a click on the slide `seekMs`es (the first click loads the recording); without `has_audio` a plain carousel. Images are permanent public URLs, like the page images (no refetch). Tests `src/routes/-tests/slide-timeline.test.tsx`
- Speaker images (backend speaker images, the transcript PDF's rule): `src/components/earnings/speaker-avatar.tsx` `SpeakerAvatar` = the participation's `image_url` (photo / company or firm logo, permanent public URL) as a full circle (`object-cover`), else an initials disc (`src/lib/earnings/initials.ts` `initialsOf`, the PDF's `initialsOf` over `nameKey`: honorifics, suffixes, middle initials off; tested), a failing image = initials; no name or the operator = nothing, no reserved space. Shown in the Participants tab's Name column, on every Speakers / Cleaned transcript turn and beside the Q&A tab's analyst and each answerer (`TranscriptTab` for the turn formats and `QaTab` ask `/v1/participants?event=` → `useSpeakerImages` in `transcript-turns.tsx`, by `speaker_label`; the search hits by name, `useSpeakerImagesByName`). `image_url` is null until images are published
- `media-state.tsx`: `MediaState` (= `RequestErrorState` with `MEDIA_CODES`) renders 403 `forbidden` (audio: unlicensed, or the recording is not ready yet) / 503 `unavailable` / the plan gate (403 `plan_required`, checked first) / a 404 (only with `notFound`) as a `Notice`, anything else as `ErrorState`
- `ask-this-call.tsx`: `AskThisCall({ scope })` — `event` (call page, above the tab bar: "Play from here" — and the hit header's ▷ m:ss — seeks the loaded recording or `playUrl`s the hit AND jumps the transcript to it (`onJumpToTranscript(ms, { quiet: true })`: no notice for a call without a transcript), then the results collapse; without audio "Jump to transcript" = tab switch + a `TranscriptJump` `{ ms, nonce }` the page hands the Transcript tab through `CallTabProps.transcriptJump`: once its answer is in, Sections / Plain text / a 404 cleaned layer switch to Speakers, then `scrollToTurn`; an untimed transcript or a passage not found → a `toast.info` notice, never silence; `onTranscriptJumpHandled` clears it) or `company` (the calls list: hits link to their call, audio / slide open in a new tab). UI title "Search this call" (input label; placeholder `e.g. gross margin, data center revenue, "free cash flow"`): sends `mode: "lexical"` (keywords, no mode control; scoped by `event_id` / `identifier`, any word may match, BM25, and the management answer follows a matched analyst question). Runs on submit; a type chip re-runs the submitted query; a results header ("8 results for “gross margin”", a real button with `aria-expanded`) collapses / expands the list and stays, × clears; each hit's header is `TurnHeader` (avatar by speaker NAME from `/v1/participants?event=`, the Transcript tab's cached query, else initials; none on the calls list); 429 / 503 `unavailable` (search off or down) / plan gate / 400 (the API's message) render as notices; the answer is v2's one page (`data`, `meta.index`, `meta.query`; the score per hit's `match.type`). Shared with document search (backend inhouse-search-modes task 5): `HitPassage` marks the server's `match.spans` (`SpanHighlightedText`, code-point offsets → `highlightSpans` in `labels.ts`, `Array.from`), else guesses the query terms (`HighlightedText`: a hit with empty `spans`, e.g. the attached answer); `MatchBadge` (keyword / exact; with `score` the 4-decimal relevance goes into its tooltip — the transcript hits since O3, nothing visible); (no visible score anywhere since O7 group 5: the document hits pass `score` to `MatchBadge` too); `SearchCoverageNote` knows three reasons (`lexical_backfill_pending`, `projection_failed`, `coverage_unavailable`); the mode list is `labels.ts` `SEARCH_MODES` (chip order, compile-time exhaustive over the generated union, also the zod enum); `SearchCoverageNote` under the results when `coverage.completeness !== "complete"` (one line per reason); "No passages found" (`SearchEmptyState`) only with complete coverage. Pure body `AskResults`, tested in `src/routes/-tests/ask-this-call.test.tsx`
- **Live call on the player**: `useCallLiveSession` tracks observed membership per event/key, current verified live and authoritative completion; failed/stale/truncated negative reads preserve uncertainty. Header/video/minute-row views share that decision. `CallAudioProvider` (`live` prop) runs BOTH engines (each inert until used; swapping provider components would remount every tab) on two hidden `<audio>` elements (`data-engine="file"` / `"live"`) and publishes the HLS engine (`src/lib/player/hls-engine.ts` `useHlsEngine` over `useLiveAudio`) while the session runs with a stored key and `has_audio` is false, else the file engine. `useLiveCall()` (null off a live call) = the stream, the live hook, the socket (`useLiveTranscript`), the mode + `chooseMode`, the watch list, `onAir`, `recordingWait`. **The switch**: `has_audio` turning true stops hls.js (`useLiveAudio().stop()`) and, if the listener had tuned in, `fileEngine.seekMs(callMs, { play: wasPlaying })` — same call position, no reload (a played search hit or a key removed mid-call only stops hls.js); the socket stays until `transcript_ready`. The detail uses the single 30-second/ten-minute visible availability budget described above, with immediate transcript/denial/terminal stop and explicit manual refresh. Socket/media completion refreshes once; the former capture-state/hour loop is removed. Bar: `player/live-call-player.tsx` `LiveCallPlayer` (picked by `CallPlayerBar`) = `CallPlayer` + `notice` (asking for the stream, no live audio yet + "Check again" — a listener click, never polled, `retryStream`, no live audio for the call, "Call ended — the recording is not available"), `status` pills (buffering, waiting for the transcript, reconnecting, no data for 60 s, a `warning` frame, call ended) and `menu` (`⋯` → Playback: "synced to the transcript" / "as live as possible", radio, only with a live transcript and an `available` stream). `CallPlayer` live branches: `idle` + `jumpToLive` = Tune in / From the beginning; `live-edge` = `LivePill` (`role="status"`, `LIVE` / `LIVE · synced` from `engine.synced`) in place of the time, no ±15 s; `live-behind` = `BehindLiveButton` `−MM:SS` (aria "2 minutes 31 seconds behind live, back to live"), ±15 s; no speed (`rate: false`). `live-player-slot.tsx` `LivePlayerSlot` = notices (rescheduled, ended), "Live highlights" (the "Watch for keywords" form + hit / guidance rows with ▷), the price chart and Diagnostics (collapsed); no stored key → "Enter your API key to follow this call live". The Transcript tab shows `live/live-transcript-view.tsx` `LiveTranscript` while `useLiveCall()` and `!has_transcript` (`call-tabs.tsx`). Tests `src/routes/-tests/live-player.test.tsx` (provider + bar + transcript; the sync cases, states, `−MM:SS`, the switch with `has_audio` together with / a poll after `has_transcript`), `src/lib/player/hls-engine.test.ts`. See "Live earnings calls"
- Slides, the slide timeline, documents and audio are permanent public URLs (`storage-prod.invinite.com`, no `expires_at` since IDA 2625063); only the live stream's URL expires and refreshes. URLs still stay out of the router search; links use `rel="noreferrer"`

- Historical slides: `slide-history.ts` matches unique backend titles across both whole decks after NFKC, case and whitespace normalization. Generic titles are excluded and accounting and period qualifiers are preserved. The backend owns headline extraction and historical title repairs. `HistorySlides` reads up to four earlier-year decks on demand, keeping the fiscal quarter. The shared cached `include=markdown` request supplies the viewer’s slide text. `VerifiedHistoricalSlides` rechecks the selected page against fresh titles on refetch. Slide queries retain include/pages and API-key-context boundaries (10-minute freshness, 30-minute retention).

### Live earnings calls (`src/lib/live/`, `-components/live/`)

- **Browser WebSocket (owner decision 2026-10-09)**: `use-live-transcript.ts` opens `wss://<api>/v1/stream?api_key=<stored key>` itself (`liveWsUrl`; `/v1/ws` was deleted 2026-11-11 — the stream is the same session with the channels `events.live` (was `earnings-calls.live`) and `news` (was `news.live`)) — the one place the key leaves the server functions: Netlify cannot hold a server-side socket and the key already lives in localStorage. Never log that URL. A key change (`apiKeyUpdatedAt`) reopens the socket; unmount unsubscribes and closes it
- **WS flow**: `subscribe { channel: "events.live", event_id, since_seq, partials: true, prices: true }` (`since_seq` = the reducer's `lastSeq`, `-1` first: the API replays every final, no REST backlog); the API reorders finals and sends a `gap` frame before each jump (accepted, never re-subscribed; late finals still arrive); reconnect backoff 1 s → 30 s × 10 resumes from `lastSeq`; `attach_failed` / `unavailable` re-subscribe after 10 s; `resume_unavailable` is a note (live delivery continues); admission closes 4001 / 4003 / 4029 and `forbidden_tier` / `not_live` / `not_found` / `subscription_limit` / `bad_message` are final. No JSON ping (IDA answers it with `bad_message`): 60 s without a frame = the "stalled" pill only — every frame re-arms that timer EXCEPT `price_tick` (a tick a second would hide a stopped transcript). Frame schemas in `ws-frames.ts` mirror IDA `src/routes/websocket/types/earningsMessages.ts`
- **Ported from the admin console** (`../invinite/admin-dashboard/src/components/earnings-calls/`, keep in step): `live-transcript-reducer.ts` (local `LiveSpeakerAssignment` instead of the admin DTO) and `position-to-call-ms.ts`, each with its suite; `media-timing.ts` was ported by the call page into `src/lib/earnings/` (`LIVE_STREAM_REFRESH_BEFORE_MS`). `use-live-audio.ts`, `use-live-transcript.ts`, `live-transcript-view.tsx` are modelled on the admin ones, not copied (WS instead of Ably + BFF)
- **hls.js `1.7.3`, pinned** (`live-clients.ts`: lazy `loadHls`, `LIVE_HLS_CONFIG` + `SYNCED_HLS_CONFIG` = the admin values). `use-live-audio.ts`: 404 → ended, 403 → one fresh URL + reload at position, other fatal errors one recovery; a new URL is adopted only through `reload()` before the loaded one expires; buffering pill past 5 s, one reload of loading past 20 s; the `<audio>` is held in a ref (always mounted by `CallAudioProvider`, `data-engine="live"`); `stop()` (O4) tears hls.js down for the switch to the recording
- **Credits**: each `GET /v1/events/{event_id}/live-audio` is billed — v2 has no `live_audio` flag, so it is asked for every live call (`disabled` = no live audio): once per live view (`staleTime: Infinity`, no polling while `not_started`), before the loaded URL expires and once on a 403 (said in the Diagnostics too); never again after the switch to the recording
- **Synced / Live audio** (backend earnings `tasks/X-inhouse-kyutai-live-quality-2026-10-31` task 5): the transcript is released ≈ 8 s + STT latency behind the capture, so the player holds the AUDIO back to the text. `live-sync.ts` is the rule, pure and tested, a byte-identical twin of the admin console's and the invinite app's `live-sync.ts` (change all three): `audioCallMs ≤ newestFinal.endMs − 1500`, 0.9× past it, a pause past it by 3 s ("waiting for the transcript"), a forward jump 20 s behind it (landing on the newest final's start). Only finals move the point; partials are revealed by the audio (`liveTurns(…, callMs)`) and never move it. No new final for 25 s = the audio plays on. Synced is the default (`resolveLiveMode`; a refused transcript = Live audio, no toggle), persisted under `invinite-data-api-live-mode` (`src/lib/player/live-mode.ts`; chosen in the player's `⋯` menu). An explicit seek behind the point is follow mode (heard turn highlighted, click seeks) until the audio is back or the bar's `−MM:SS` button (the sync point's normal distance is `LIVE · synced`, never "behind"); the only automatic seek is the forward jump. `SYNCED_HLS_CONFIG`: `liveSyncDuration` 12, then `hls.targetLatency` = edge − newest final's start + 1.5 s, no count fields (hls.js refuses a mix), `liveMaxLatencyDuration` 24 h (its own 30-s jump would throw a held audio past the text). A Synced "Tune in" starts at the measured distance (the first playlist, `Hls.Events.LEVEL_LOADED`), or the audio starts ahead of the text and sits through a long pause. Live audio keeps hls.js's 30-s jump for a player that fell behind; "From the beginning" and an explicit seek lift it (`keepListenerPlace`) until the audio is back at the edge. `position.behindS` is relative to hls.js's sync position; the true distance is `edgeBehindS`. Live audio: > 10 s behind = follow mode, text as released ("transcript ≈ N s behind")
- **Live price line** (tasks/inhouse-live-price-feed task 9): `price_tick` frames (≤ 1 / s, only seconds with a trade; `priceTickFrameSchema` / `toPriceTick` in `ws-frames.ts`, mirroring IDA's `PriceTickFrame`) → `live-prices-reducer.ts` (`livePricesReducer`: ordered by `at`, a second seen again replaces its tick, ≤ 7,200 held, newest non-null `reference` / `prevClose`), returned by `useLiveTranscript` as `prices`. No second-level backlog exists: `LivePlayerSlot` seeds the line from the price-attribution minute rows while `live` (`useV2PriceAttribution(…, { live })`, every 60 s; a 404 = none yet). `live/live-price-chart.tsx` (`LivePriceChart`, `ChartFrame` 160 px, return bps ↔ price toggle, lead text "Temporal coincidence, not attribution of cause. Pre-market and after-hours bars are sparse.") between the audio and the transcript, "No price ticks yet." without ticks or rows; Diagnostics counts ticks and minute rows. Pure pieces in `live/live-price-chart-data.ts` (another basename than the component on purpose; tested): `clockOffsetMs` (call t0 = a tick's `at − call_ms`, else the stream's `call_t0`, else wall time), `mergeSeed` (a minute row = one point at its close, cumulative return vs the same reference as the ticks; rows from the first tick on dropped), `gapBreaks` (> 5 s between ticks / > 90 s next to a minute point = a break row; an `isolated` point gets a dot; every line chart draws with `connectNulls`, so the line runs across a break / an unreported macro period instead of stopping), `formatCallMs`. The cursor `ReferenceLine` marks the audio position while it plays (call clock only). Ticks that arrive after `call_ended` are not shown (the socket closes 5 s later). Component test `src/routes/-tests/live-price-chart.test.tsx` (point / gap counts in the chart's `aria-label`)

- **HLS engine** (`src/lib/player/hls-engine.ts`, O4): `useLiveAudio` on `PlayerEngine`, sync rules untouched. `state`: not tuned in `idle` (`play` / `jumpToLive` = Tune in, `seekMs(ms)` = From the beginning + the seek once the stream plays), `loading`, `live-edge` / `live-behind` (`canJumpToLive`; a refused autoplay shows the controls), `ended`, `error` (stream request failed / `unavailable`). Slow fields in whole seconds (`hlsEngineFields`, pure, tested): `positionMs` heard call ms, `endMs` = hls.js's sync edge (thumb at the right end), `behindMs` = `behindS` (Synced: 0 unless behind). `seekMs` → `seekCallMs` (`seekMedia` without `call_t0`), within 1 s of the edge → `jumpToLive`; `skip` clamps to the edge; `setRate` no-op; `paused` = the listener's (a hold pauses the element only). The engine object is memoised, and so is `CallPlayerProvider`'s value: the live hook's `timeupdate` re-renders no `usePlayer()` reader. **Call clock**: the provider's `clock` (`PlayerClock` `{ offsetMs, playing }`, `player-context.tsx`) makes `usePlayerPosition()` answer call ms (media ms + `playingDate − call_t0 − currentTime`, constant between discontinuities; 0 without `call_t0` = media time) and the listener's play state, so `PlaybackTurns` / the seek bar run on the live transcript's clock unchanged
- **Live transcript** (`-components/live/live-transcript-view.tsx` `LiveTranscript`, O4): `shownLiveTurns` (Synced at the sync point: only what the audio reached, `liveTurns(…, heardMs)`) → `PlaybackTurns` + `PlaybackTurnBlock` (segments `{ startMs, words: null }`, the newest turn open-ended): avatar / initials (image by name from `/v1/participants?event=`), provisional name + "title, firm" + a "live" badge whose tooltip is the source ("provisional — from question cue, confidence 0.90"; `llm` lighter), unnamed = "Speaker N", ▷ m:ss (before Tune in it starts the stream from the beginning and seeks there), the partial tail in italics (`TurnBlock` `partialText`), keyword marks (`TurnBlock` `marks`, `<mark data-keyword-mark>`). No inner box: the document scrolls; Follow follows the heard (at the edge: the newest) turn while the audio plays
- **Highlights / new frames** (O4): `ws-frames.ts` `keywordHitFrameSchema`, `guidanceFlashFrameSchema`, `warningFrameSchema` (fields from `openapi.json`; a warning `code` it does not know still parses); `subscribeFrame(…, watch)` adds `keywords` / `keyword_match`. `useLiveTranscript({ watch })`: a changed watch list re-subscribes on the SAME socket (unsubscribe + subscribe from `lastSeq`); hits / flashes → `src/lib/live/live-highlights.ts` (`liveHighlightsReducer`: a hit once per layer + seq + keyword, one flash per metric / period, a higher `revision` replaces; `formatGuidanceValue`, `parseKeywords` (comma list, 2–64 chars, ≤ 20), `splitByKeywords` (whole words + s / es / ed / ing / 's)) → `highlights`; `warning` → a bar pill. A final-layer hit has no ▷ (its clock is the recording's). `replay_truncated` is the alerts channel's (alerts task 2)

### Routing (`src/routes/`)

File-based routing with TanStack Router. The route tree is auto-generated in `routeTree.gen.ts`.

- `__root.tsx`: Root layout: the skip link, the top bar (`<header>` = the one `banner`: sidebar toggle, brand, search, theme, key / plan, `RequestPanelToggle`), the ONE sidebar (`AppSidebar`, its `nav` "Main"), the content column (`SidebarInset` = `main#content`) behind the key gate, the `RequestPanel` (`aside` = `complementary`); SidebarProvider and Toaster in the document shell. Landmarks and the skip link: `src/routes/-tests/root-layout.test.tsx`
- `index.tsx`: the landing page with data (see "Shell (O5)")
- `$ticker/route.tsx`: Layout for all instrument routes: reads the instrument once (`useInstrument`), the pinned header, the gate sentence of a section its `datasets` lacks; unknown symbol = one notice
- `$ticker/*.tsx`: Instrument pages (filings, financials, dividends, holdings, holders, etc.)
- `funds.tsx`: the fund list (`/funds`); the global pages and redirects: "Shell (O5)"
- `filings/index.tsx` (`/filings`: latest filings of every filer + live arrivals + search every filer), `filings/$accession.tsx` (one filing's tabs),
  `sec/datasets.tsx` (`/sec/datasets`): "Filings (O7 group 3)"
- `news-feed.tsx`: the market-wide and company news feed (`/news-feed`, O7 group 2; see "News page")
- `/status` redirects to `https://status.data.invinite.com` (the page lives in `../invinite-data-api/status/`): `status.tsx` is a server route answering 301 (GET and HEAD, `movedPageHandlers` of `src/lib/public-hosts.ts`) with the query kept — never a `netlify.toml` rule, which Netlify evaluates AFTER the SSR function (`path: "/*"`) and so never fires; the sidebar's Help block links there directly
- `/licensing` redirects to `https://data.invinite.com/docs/licensing` (the licensing matrix lives in the Invinite Data app's docs): `licensing.tsx` is a 301 server route like `status.tsx`; the sidebar's Help block links there directly

### Approval page (`/approve/$previewId`, Data API 20.1)

An AI assistant connected to the Data API's MCP server prepares a change to alerts, end users or webhooks and gives the
person a link `/approve/<preview id>#<one-time code>`. The page shows the change and records yes or no. **Approving runs
nothing**: it lets the assistant apply exactly this change once, inside the same five minutes (`expires_at` never moves).
Declining is final and also withdraws an approval that was not applied yet. In no menu (`NAV_EXCEPTIONS`).

- **The code** (`src/lib/approvals/challenge-store.ts`): `watchApprovalLink()` runs first in `getRouter`, before the router
  is created: it moves the fragment into an unpersisted store and cleans the address bar, so neither router state nor
  its scroll keys in `sessionStorage` ever hold it. The store is outside React, so the key gate cannot lose the code. A
  link opened again in the same tab changes the fragment only (`popstate`, no reload) and is taken the same way; a
  fragment naming an element ("Skip to content") is no code. A reload loses it on purpose: the page then shows the change
  and asks for the link. It is sent in the two `POST` bodies only; the read never carries it; the request panel shows
  `[redacted]` (`SECRET_KEY`).
- **What a person reads** (`src/components/approvals/`): summary, effects, "cannot be undone", account of the key,
  target, version check, cost, expiry, each changed field now / after, the whole object, then the buttons. Values are whole
  (never cut) JSON; `visibleText` writes control, format, bidi and separator characters as `\uXXXX`, the rule the API
  applies to its summary: the API returns `body`, `current` and `path_params` raw. Keep the two rules equal.
- **Outcomes** (`src/lib/approvals/decision.ts`): only a 4xx the API wrote is "not recorded". A lost
  connection, any 5xx (the API's own 503 too: its store may have recorded the decision before it gave up), an empty answer
  or a server of another dashboard version is "not known": no buttons until a read that began after the click. The answer
  of a decision replaces the cached read, so the 5 s watch of an approved change starts from it. 409 = decided elsewhere: the new state is shown. 404 = unknown, over or
  another account's; the API does not say which, so the page names all three and the account it reads with.
- No click = no decision; no button takes the focus; a second click in the same tick is dropped (a ref, not only `disabled`).
- **Headers** (`page-headers.ts`): `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `no-referrer`, `noindex` from the
  route's `headers` (the rendered page) and, for what Netlify serves itself, from `netlify.toml`: its header rules do not
  reach a function's response. `page-headers.test.ts` keeps both equal, `pnpm test:ssr:approval` checks the built server.
- Tests: `approve-page.test.tsx`, `challenge-store.test.ts`, `visible-text.test.ts`, `approvals-requests.test.ts`.

### State Management

- **API Key**: Zustand store in `src/lib/stores/api-key-store.ts` persists to localStorage (`invinite-data-api-key`). Handles SSR hydration with `hasHydrated` flag
- **Recents**: `src/lib/stores/ticker-store.ts` = the 8 recently opened subjects (instruments and filers, `invinite-recents`), written by `useRecordRecent` (`src/lib/recents.ts`) once a page has loaded its subject; read by the search's empty state and the landing page
- **Theme**: `src/lib/theme.ts` (`invinite-theme`: system / light / dark, `useTheme`, `THEME_SCRIPT` = the inline no-flash script, first in `<body>`: Netlify writes a line break and a comment into `<head>`, and a script there made React drop the server's HTML (error 418) on every page)
- **Request panel**: `src/lib/stores/request-panel-store.ts` (`invinite-request-panel`, only `open` persisted; `skipHydration`: closed on the server and the first client render, `RequestPanelToggle` calls `persist.rehydrate()` after mount; below 1280 px (`DOCKED_PANEL_MIN_PX`) a stored "open" is ignored on load in `merge`)
- **Sidebar groups**: `src/lib/stores/sidebar-groups-store.ts` (`invinite-sidebar-groups`, `open: Record<groupId, boolean>` persisted — a group not in it is at its `defaultOpen`; `skipHydration` as the request panel: `AppSidebar` calls `persist.rehydrate()` after mount, so the server and the first client render show the defaults)

### Page shell (backend `tasks/data-api-dashboard` O1)

- **The document scrolls** (the browser's scrollbar). `html` / `body` are `min-height: 100svh`; `body` sets the one base
  text size (`text-data`, 13 / 20; see "Design tokens"), so no element relies on the 16 px browser default. **No page body is a scroll box**: no
  `ScrollArea`, no `h-0 grow` flex chains, no fixed `h-[NNvh]` around a page's content. Inner scroll boxes are allowed
  only in dialogs, side panels (`sec-source-panel.tsx`), the PDF / HTML viewers and code / JSON blocks (a script's
  source, a template, an event payload, a webhook example); the call page has none outside its dialogs (the finished
  call's transcript since O3, the live transcript's since O4).
- **Pinned**: the top bar (`__root.tsx`, `sticky top-0 h-14`, `--app-topbar-height: 56px` on `<body>`) and on ticker
  pages the section row of the instrument header (`$ticker/route.tsx`, `sticky top-(--app-topbar-height)`; ui-redesign
  task 5: the identity block above it — logo, `h1` symbol, name, badges, exchange · currency — is not sticky and scrolls
  away), whose height a `ResizeObserver` writes as `--ticker-header-height` on `<html>` (`0px` without one). Once a
  sentinel at the end of the identity block passes under the top bar (IntersectionObserver, never scroll events) the row
  gets `data-compact` and shows the symbol before the tabs: a width change only, so the pinned height never jumps. The
  root layout's first focusable element is "Skip to content" (visible on focus) → `SidebarInset`'s `main#content`
  (`tabIndex={-1}`): it skips the top bar and the sidebar; on a ticker page the section tabs (inside `main`, the page's
  own navigation) are the first stop after it. Anything else that sticks sits
  below both: `STICKY_TOP_CLASS` / `LG_STICKY_TOP_CLASS` in `src/lib/layout.ts` (literal class names: Tailwind only sees
  classes written out in the source). The content column steps aside by `--sidebar-width` while the fixed sidebar is
  docked (`lg:peer-data-[state=expanded]:pl-(--sidebar-width)`: the sidebar wrapper is a column, so without it content
  sat under the sidebar below ~1660 px) and by `--request-panel-width` (`0px` on `<body>`; the docked request panel
  writes `25rem` while open) from `xl` (`xl:pr-(--request-panel-width)`).
- **Breakpoints** (ui-redesign task 2): phone < 640, tablet 640–1023, laptop 1024–1279, desktop ≥ 1280. The sidebar is
  off-canvas (a sheet, `useIsMobile`, `MOBILE_BREAKPOINT_PX = 1024`) below 1024 px and docked at 232 px
  (`SIDEBAR_WIDTH` 14.5rem) from it; the sheet closes once a link in it is picked.
- **Top bar** (`__root.tsx`): sidebar trigger · brand mark + "Invinite Data" → `INVINITE_APP_URL` (https://data.invinite.com, a plain `<a>`; from `sm`; the phone sidebar's brand row too) · `TickerSearch`
  (520 px, centred from `lg`, fills the space below) · theme switch (from `sm`; below it beside Account in the sidebar)
  · plan badge (from `sm`) · key button · `RequestPanelToggle` (see "API inspector"). A
  `border-b` hairline always separates it from the content; the docked sidebar has a `border-r`, the docked request
  panel a `border-l`.
- **`PageContainer`** (`src/components/ui/page-container.tsx`): THE page frame of every route — `width` `default`
  (1200 px), `narrow` (`max-w-3xl`: the onboarding card, the route error, not found) or `wide` (1440 px: macro);
  `px-4 py-5` / `sm:px-6 sm:py-6` / `xl:px-8 xl:py-8`, sections `gap-6`, `min-w-0`. No route writes its own
  `mx-auto … max-w-*` wrapper. `$ticker/route.tsx` drops the top padding (`pt-0 sm:pt-0 xl:pt-0`: the pinned header
  supplies it) and its header's negative margin follows the padding (`-mx-4 sm:-mx-6 xl:-mx-8`).
- A search-param change that opens a panel or filters in place (`?item=` on News, the Documents filters) navigates with
  `resetScroll: false`: the document scrolls, so the router's default reset would jump to the top.
- **Gate before mount**: `$ticker/route.tsx` renders a section (`<Outlet />`) only once the instrument is known
  (skeleton while it loads), so a gated section never requests and no refusal flashes before the gate sentence. The
  header's `h1` is the answer's canonical `symbol`.
- **`PageHeader`** (`src/components/ui/page-header.tsx`): THE page title — `h1` on a global page, `h2` under a family
  header (`HeadingLevelProvider value={2}` in `$ticker/route.tsx` — its header's `h1` is the symbol — and
  `alerts/route.tsx`; `usePageHeadingLevel`, a `level` prop overrides), 20 px title, 14 px muted description, an optional
  `meta` line (counts, the newest filing, coverage) and `actions` = the page's PRIMARY actions only (create, alert entry
  point, live switch; filters go into a `FilterBar`); below 640 px the actions drop under the text. No API button: the
  requests are in the top bar's request panel. Every page renders it, in its error state too.
- **Page pieces (ui-redesign task 6)** — pages 7–13 migrate to them; `/$ticker/dividends` and `/$ticker/filings` are the
  reference migrations:
  - `src/components/ui/filter-bar.tsx`: `FilterBar` (`activeCount`, `onReset` — the page clears its filter params with
    `IN_PLACE` —, a `role="group"` "Filters") of `FilterField`s on a `repeat(auto-fill, minmax(11rem, 1fr))` grid,
    top-aligned (`items-start`: a row's labels on one line, its first controls on the next, beside a taller field too;
    controls `w-full`; `span={2}` from 640 px for a `DayRange`: ≥ 364 px, so its two inputs sit on one row),
    `FilterBar.Trailing` / `FilterBarTrailing` at the end (filings' "Search text"; bottom-aligned with the controls),
    "Reset filters" while `activeCount` > 0. `FilterField` = a visible 12 px label: a
    render-prop child gets the id (`<label htmlFor>`; `FilterSelect` and `DebouncedInput` take `id`), any other child is
    a `role="group"` named by it. Below 640 px a bar of more than one field collapses into a "Filters · n" disclosure
    (`aria-expanded`, local state) by CSS (`max-sm:hidden`: no `useIsMobile`, no hydration flash).
  - `src/components/ui/filter-select.tsx`: `FilterSelect` (every caller imports it from here; no re-export elsewhere) =
    `DropdownSelect` with a required `aria-label` (see "UI Components": the one picker).
  - `src/components/ui/section.tsx`: `Section` (`title`, `description`, `actions`, content) — a page's top-level block,
    no border / background, `text-section` title one level below the `PageHeader` (`h2` / `h3`). `Card` stays for
    discrete objects and forms; never a `Card` inside a `Card`.
  - `src/components/ui/stat.tsx`: `StatGrid` / `Stat` (a `dl`, 2 / `sm` 3 / `xl` 4 columns, hairlines between cells —
    no card per value; label 12 px, value `text-section`, optional `sub`). Leave a null value out (`{value && <Stat/>}`);
    cells keep their column width in incomplete rows; right and bottom hairlines are clipped only at the grid's outer edges.
  - States: `Notice` (`tone` neutral / warn, `action`) and `ErrorState` (`action`) share `StateBlock`
    (`src/components/ui/notice.tsx`): icon, badge + 14 px title, 13 px text, `max-w-[60ch]`, a left accent bar (neutral,
    `--warn`, `--destructive`); roles `status` / `alert`. `SecReadinessNotice` gives pending / partial coverage `warn`.
  - Tables: `TABLE_HEAD_CLASS` / `TABLE_ROW_CLASS` (`src/lib/layout.ts`, the row is `group/row`) are the `Table*`
    primitives' classes, so `DataTable` and the statement tables share them. `Copyable` shows ids in mono; inside a
    `DataTable` its copy button waits for row hover / focus on a hover-capable pointer (always shown on touch).
  - `TabStrip`: a quiet segmented control (28 px, 36 px below 640 px); `ui/tabs.tsx` line = in-page tab bars (a line
    trigger sizes to its label, `flex-none` in the primitive: a wrapped second row never stretches its tabs).
  - `src/components/ui/segmented-buttons.tsx`: `SegmentedButtons` = `TabStrip`'s look as an `aria-pressed` button group
    (a view switch in place: statement layout / period, segments layout, the filing reader's panel, chart type); `shrink-0`,
    so a toolbar wraps between groups. `ROW_ACTION_REVEAL_CLASS` (`src/lib/layout.ts`): a row's icon actions wait for row
    hover / focus from `lg` on a hover pointer (task 9). `LoadMoreButton` takes `className`. `DataTable`'s toolbar keeps
    Export on the count's line (the left part is `flex-1`).
- **`DataTable`** (`src/components/ui/data-table.tsx`, grown from `V2ListTable`): `columns`, `rows`, skeleton rows while
  the first page loads, `errorState` (a rendered `ErrorState` / `SecReadinessNotice`) in a full-width row, the empty row
  only when `emptyIsGenuine` (both in a 120 px block), a toolbar above the table (left the count — `loadedCountText`:
  "40 loaded" while a next page exists, else "12 rows" — and `toolbarMeta`, right `ExportMenu`; it keeps its height while
  the skeleton shows and is left out when empty), `LoadMoreButton` centred under it, first column `font-medium`,
  `columnClassName`, `rowClassName`, `stickyFirstColumn` (below 640 px a table of more than 4 columns keeps its first
  column anyway, and at any width once it is wider than its column — a docked request panel —, ui-redesign task 8; a
  cut table fades its right edge until scrolled to the end).
  CSS cannot stick a header to the window inside a horizontal scroller: the header sticks below the pinned header from
  `lg` up while the table fits its column (wrapper `lg:overflow-x-visible`, measured by `useTableFits`); below `lg`, for a
  table wider than its column and for `stickyFirstColumn` tables (insider trades) the wrapper scrolls sideways and the
  header scrolls with the page — the page itself never scrolls sideways. On it: dividends, splits, market holidays, filings
  (`filing-columns.tsx`), insider trades, IPOs, calendar, calls list, holders, fund holdings, funds. The statement
  tables (`financials-flat-table`, `financials-presentation-table`, `financial-metrics-table`, segments) keep their own
  table with a sticky first column (`STICKY_FIRST_CELL`) and a visible chart button per row (`ChartRowButton`,
  keyboard-reachable); `MetricChartDialog` takes the table's order (newest first) and charts oldest → newest, the series
  named by the metric. `Table` takes `containerClassName` for its scroll wrapper.
- **`LoadMoreButton`** lives in `src/components/ui/load-more-button.tsx` (optional `loadedCount`: `DataTable` shows its
  count in its toolbar; the alert events list passes it).
- **Shared UI pieces** (backend follow-up `[FU3017]`, 2026-11-21: one piece per pattern the parallel lanes had copied;
  a page's difference is an option, never a fork — a new search box, request-state switch, auto-loading list, day
  pair or status badge uses these):
  - `src/components/search/search-box.tsx`: `SearchQueryForm` = THE submit-only query box (input + Search; the draft
    stays the caller's state, never the URL; `MIN_SEARCH_QUERY_LENGTH` 2; `busy` disables, `searching` = "Searching…" —
    news keeps "Search" while only a next page loads —, `canSubmit` = a page condition (SEC: a symbol or market-wide),
    `trailing` = after the button (news: clear ×), `children` = more fields inside the same form (the SEC filters:
    Enter submits)); `SearchChip` (an `aria-pressed` toggle chip: types, Match case), `SearchModeChips` (Keyword /
    Exact, bare chips: `/search` wraps them in its labelled group), `SearchCostNote`. On `/search`, news, company
    documents, SEC filing search, "Search this call".
  - `src/components/ui/request-error-state.tsx`: `RequestErrorState` = THE plan gate → problem `codes` → 404
    (`notFound`, only when given; no `title` = the API's words) → 400 (`badRequest`, only when given) → `ErrorState`
    switch. Presets `PeopleState` (STANDARD, "Not found" 404, 400) and `MediaState` (PRO, `MEDIA_CODES`, 404 only with
    a `notFound`); the documents library (STANDARD + `MEDIA_CODES`) and the news list (LITE) pass options inline.
    `SearchError` (`ask-this-call.tsx`) stays its own: 429 and `unavailable` by status, the search plan names.
  - `src/lib/api/use-auto-load-pages.ts`: `shouldLoadNextPage` = THE "load the next page by itself" rule (a next page,
    nothing loading, the last page not failed, under `max`); `shouldFillPage` (a client filter showing nothing, from
    the last change) and `shouldAutoLoad` (`lib/alerts/alert-view.ts`, the event lists) are it. `useAutoLoadPages(query,
    { enabled, max, resetKey })` runs it: no `max` = every page (documents library + events, documents tab, guidance /
    KPI histories, catalog), `max` over every loaded page (`useEventList`), `max` from the last `resetKey` change +
    `enabled` + the returned `capped` (calendar). Its own module: component tests mock `queries.ts`. The News pager
    (`useNewsList`) is no infinite query: it advances its cursor stack under `shouldFillPage`.
  - `src/components/ui/day-range.tsx`: `DayRange` = THE from / to day pair (150 px inputs, `labels` = accessible names,
    `onChange` gets the changed end, cleared = undefined; `lead`, `separator` — "and" on holidays —,
    `separatorClassName` — `text-xs` on the calendar / news rows —, `titled` — insider); always ONE wrapping row
    (`data-slot="day-range"`): "[from] to [to]" side by side when the field has ≈ 330 px, the second input under the
    first only when it has not (no `group` prop: a bare range in a `FilterField` used to stack input / "to" / input). On offerings, the earnings calendar, IPOs, market holidays, `/search`, filings, dividends,
    news, insider trades (filed + traded), the SEC search filters. Also the announcements (announced, takes effect). Not on it: point-in-time's single day.
  - `src/components/search/company-filter.tsx`: `CompanyFilter` = THE company filter (calendar, `/search`, `/people`, `/ownership-filings`, the `/news-feed` Companies field (`max` 20); not the Securities pages' name searches, which are text filters;
    owner 2026-11-25): a field-sized button with one chip per company (scrolls sideways when full) + × to clear; it
    opens `CompanyPickerDialog` (search `/v1/instruments?q=&type=stock` after a 250 ms pause, toggles on a draft, a
    typed ticker / CIK addable as typed, no query = the selected companies, "Apply" / Cancel). The URL keeps a comma list
    (`optionalCompanyList` of `url-state.ts`, `parseCompanyList` / `joinCompanyList` of `src/lib/company-list.ts`, ≤ 50 =
    the API's `company=` list). The alerts Symbol filter stays one text field (`listAlerts` takes one symbol).
  - `src/components/ui/status-badge.tsx`: `StatusBadge` = THE badge with its meaning in a tooltip (`label`, `tone`,
    `tooltip`, `reason` appended to the accessible name, `prefix` "Status" / "Delivery"); `AlertStatusBadge` (meaning +
    reason), `WebhookStatusBadge` (reason INSTEAD of the meaning), `DeliveryStatusBadge` choose the words.
  - Tests: `src/lib/api/use-auto-load-pages.test.tsx`, `src/routes/-tests/day-range.test.tsx`; the pages' own tests
    cover the search boxes, states and badges.
- **List state**: a pure list view takes `ListState<TPage>` (`src/lib/api/list-state.ts`: error, pages, "Load more"),
  built from an infinite query by `listState(query)` — never spelled out by hand. The v2 SEC lists (the filing page's
  tabs, the holder lists and 13F changes) render through ONE frame, `src/components/sec/sec-list-frame.tsx`
  `SecListFrame` (readiness notice, coverage, `V2MetaLine` with `counting` / `pinned_at`, an optional note, `DataTable`
  with export, a failed next page).
- **Formatters** (`src/lib/format.ts`, tested): `formatDay` ("Oct 29, 2026"; a date-only string is its calendar day),
  `formatInstant` ("Oct 29, 2026, 4:30 PM EDT", viewer's zone with label; re-exported by `lib/earnings/format.ts`),
  `formatInstantShort` ("1:00 PM CET": time + the zone's short name — `en-US`, else `en-GB`, else the offset "GMT+5:30" —
  for narrow lists), `formatDayTimeShort` ("Nov 2, 2026 · 11:00 PM CET": the day + that time, a list row's moment on one
  line — calls list, calendar, live calls, news, announcements),
  `formatMoneyCompact` ("$3.95T", K / M / B / T), `formatMoney` (exact; a dividend keeps 4 decimals), `formatShares`,
  `formatNumber`, `fiscalYearEndText` (`09-30` → "Sep 30": the companies list, the `/sec/$cik` header). No raw ISO date in a cell, no locale-less `toLocaleString()`; `src/lib/date.ts` is gone.
- **Titles**: every route sets `head` (`titleHead` / `tickerHead` in `src/lib/layout.ts`: "AAPL · Dividends — Invinite
  Data"); the router has `defaultErrorComponent` / `defaultPendingComponent` (`src/components/ui/route-states.tsx`).
  `TanStackDevtools` renders only in dev.
- **Toasts**: a hook whose page renders the error does not toast too (dividends, splits, holidays: `errorMessage: null`;
  `useV2EventsInfinite({ toastErrors: false })` on the calendar and the calls list).
- Tests: `src/lib/format.test.ts`, `src/routes/-tests/data-table.test.tsx` (DataTable toolbar / states + PageHeader
  levels), `filter-bar.test.tsx`, `section.test.tsx`, `stat.test.tsx`, the header cases of `filings-page.test.tsx`, the
  gate cases of `ticker-layout.test.tsx`.

### Shell (backend `tasks/data-api-dashboard` O5): navigation, key gate, global pages

- **Key gate** (`src/components/api-key/key-gate.tsx`, root layout): a page renders only once `useMe()` (`GET /v1/me`, 0
  credits) answered; a 401 → `OnboardingCard` (validating key field, "Create one", what the dashboard shows) instead of
  page errors and toasts; any other `/v1/me` failure lets the page render its own errors. `useKeyState()` = checking /
  invalid / ready / unavailable, `useKeyReady()` gates the requests outside the page (search, sidebar). Without any key
  `createApiClient` answers a typed 401 problem (`missing_api_key`) WITHOUT a network call (never `Bearer undefined`).
  The root `QueryCache.onError` asks `/v1/me` again after any 401 (a revoked key → the card). Saving a key validates it
  (`useKeyValidation`: `getMe` with the draft; valid → stored + "Key valid · PRO plan · N credits"; refused → inline
  error, the old key kept); `ApiKeyInput` has a show / hide toggle; the top bar shows the plan badge → `/account`.
  `useMe` is the plan source for PRO badges (O6).
- **`src/start.ts`**: a serialization adapter for `ApiRequestError`. TanStack Start's default error plugin keeps only an
  Error's `message`, so without it every status-aware state (401, 404 "not known", 403 plan gate, 503) arrived as a plain
  error. A new error class that must cross the server-function boundary needs its own adapter there.
- **Navigation table** (`src/lib/navigation.ts`): every page is ONE named constant (`HOME_NAV`, `FUNDS_NAV`, …) that
  the lists reference: `MARKET_NAV` (Home, Earnings calendar, Live calls, IPOs, Market holidays, then `MACRO_NAV`),
  `BROWSE_NAV` (the other global pages; a new route adds its constant here in the commit of its route), `NAV_GROUPS`
  (ui-redesign task 4: the sidebar's groups Market · Securities · Insiders & Politicians · Filings · News & search · US macro · Build with their
  `defaultOpen`; every page but Account in exactly one, `navigation.test.ts`), `navGroupOfPath` (the group of a path:
  the page or one below it, `/` only exactly), `ACCOUNT_NAV`, `HELP_NAV` (status, licensing), `INSTRUMENT_SECTION_GROUPS` (Overview · Earnings · Filings · Financials ·
  Ownership · Corporate actions · News; by `datasets`), `filerContextAnchors`, `API_FAMILIES` (landing, below), `searchPages`
  (the search's Pages group). The sidebar and the search read it; `route-names.test.ts` fails for a
  top-level route without an entry (`NAV_EXCEPTIONS`: `/status`, `/licensing`, `/sec`).
- **Route names vs tickers**: a static top-level route name has more than five letters or a hyphen (`/live-calls`, not
  `/live`); `/funds` and `/sec` predate the rule. `route-names.test.ts` reads `routeTree.gen.ts`, and checks that `/LIVE`
  and `/IPOS` match `/$ticker`. No `caseSensitive` router option.
- **Sidebar** (`src/components/navigation/app-sidebar.tsx`, root layout, every page; ui-redesign task 4): below 640 px a
  brand row (the top bar shows none there; `brandIconHref` of `src/lib/brand.ts`); then the `NAV_GROUPS` — each a header
  `button` (`aria-expanded` / `aria-controls`, ←/→ collapse / expand, its pages not rendered while collapsed; the current
  page's group always open, its header `aria-disabled`), rows 32 px (36 px below 640), the active row filled with a 2 px
  `brand` bar and `aria-current="page"`; Live calls with the live count of `useV2LiveEvents`, a collapsed Market group
  shows the live dot instead; the footer: "API status ● · Licensing ↗" in one row, Account with the plan, the theme
  switch below 640 px. The subject's Context sits under the groups (a hairline between them, scrolling with them). A page without a subject keeps the last opened instrument there (the newest `instrument` of the recents, `useTickerStore`), so one click goes back to it. Context ("AAPL · Stock" with the instrument's logo, a truncated label keeps its full `title`, "GLD · ETF (trust)", "<name> · Institution": an
  instrument's sections from the same `useInstrument` answer as the layout; a filer's blocks as anchors from the same
  `/v1/filers/{cik}` + first filings page as `/sec/$cik`, plus "Open <TICKER>"; "<name> · Analyst": a person's blocks
  `PERSON_CONTEXT_ANCHORS` from the same `/v1/people/{person_id}` answer as `/people/$personId`; sub-labels only for a
  section group of more than one item). Fixed-width
  skeleton rows (the primitive's random width mismatched on hydration). `src/hooks/use-mobile.tsx` is false on the first
  client render (hydration).
- **Global pages** (each a pure `*View` + test): `/earnings-calendar` (`/v1/events`, grouped by New York day —
  `groupEventsByNewYorkDay`, `DataTable`'s `groupOf` / `groupHeading`: sticky day headings with counts —, the week strip, `company` / `type` / `status` / `date_kind` / `fiscal_year` / `fiscal_quarter` to the API, session
  + event status client-side: `useAutoLoadPages` with `enabled` / `max: FILL_PAGES_MAX` / `resetKey` loads ≤ 10 pages per filter change by itself, then "Load more"), `/live-calls`
  (cards in `grid-cols-1 sm:grid-cols-2 xl:grid-cols-3`; none live = the next scheduled calls, one-line times; the live list has no live-audio flag, so the cards do not claim one),
  `/ipo-calendar` (Upcoming = not trading / withdrawn / dormant by listing date ascending, then the undated tail —
  SEC registrations first (`sort=-first_public_at`, stages `V2_IPO_REGISTRATION_STAGES`), then the calendar
  announcements (`upcomingUndatedRequests`, each part's undated rows only) —; Recent = listed ≤ today newest first;
  stage / SPAC / listing-date filters, the Stage filter offers "Dormant" (Data API 12.3: an announcement over a year old
  without a registration, grey badge); a row click (owner 2026-11-26, no Details column) → `/$ticker` once listed
  (`company.ticker`, or the calendar ticker only at stage `trading` — before that it is proposed, no instrument), else
  the issuer's `/sec/$cik`, else (a calendar row without a CIK) `/v1/ipos/{ipo_id}` in a dialog:
  `StatGrid` of the pricing facts + a "Timeline" `Section`), `/market-holidays`
  (Upcoming / Past; status Closed / Early close from the open / close — the answer names no exchange), `/account`
  (`/v1/me` + `/v1/me/usage?days=7|30|90`; ui-redesign task 12: the window switch = `SegmentedButtons` in the header
  actions, header `meta` = `AccountPlanLine` (plan badge, account name, req/s · req/min), then `Section`s Credits
  (`StatGrid`, "Used this period" with a thin bar) · Usage (credits-per-day chart via `chart-parts`: bars `--brand`, a
  day without credits a 2 px `--border` stub, tooltip credits · requests; By endpoint family · By caller side by side
  from `xl`) · Data families (a multi-column text list) · API status · Licensing · End-user defaults (link row, alerts
  plan only)), `/instruments` (`/v1/instruments` by cursor: type tabs, structure / exchange / listed / name / sort in
  the URL; "Listed" = `?active=`: absent = listed today, nothing sent — the API's default since 12.0 —, `all` →
  `is_active=all`, `delisted` → `false`; one helper with `/funds`, `src/lib/instruments.ts` `LISTED_FILTER_OPTIONS` /
  `activeFilterValue`; the Companies tab has no Listed field and `/v1/companies` gets no `is_active`, the API would
  refuse it), `/institutions` (`/v1/filers?phase=manager` by cursor, 1 credit a page). Task 12 put these list pages on the
  shared pieces: `PageHeader` → line `Tabs` (IPO Upcoming / Recent, holidays Upcoming / Past, instrument types with
  Companies last, catalog tabs; the long rows wrap, `WRAPPING_TABS_LIST_CLASS`) → `FilterBar` of labelled
  `FilterField`s (the search field first, `span={2}`; "Reset filters" clears the page's filter params with `IN_PLACE`)
  → `DataTable`. The old
  `/$ticker/earnings-calendar|ipos|market-holidays` and the six financial routes are `beforeLoad` redirects (query kept);
  `/$ticker/financials?view=standardized|as-reported|flow|ratios|growth|cagr|segments|debt-schedules` is ONE route whose tabs
  (`components/financials-pages/views.ts`) hide by `datasets`.
- **Statement availability fallback (`cadence-fallback.tsx`, `useCadenceFallback`)**: shared by Standardized and
  As-Reported statement tables across `summary`, `detailed`, and `presentation` layouts (Flow and all other tabs
  unchanged). Both `PeriodTypeButtons` and `financials-search.ts::tabSearch` (between `standardized` and `as-reported`)
  persist an explicit `?period=quarterly` while keeping omitted defaults `undefined`. When an unfiltered Quarterly query
  returns a confirmed, complete, non-paginated empty first page (`isV2GenuineEmpty` + `!hasStatement`, including
  member-only rows), `useV2FinancialsInfinite` runs at most one bounded cached first-page probe (`probeOnly: true`:
  `retry: false`, `retryOnMount: false`, `refetchCachedPages: false`, no `refetchWhileCoveragePending`, reusing the
  normal query key/page size when uncached or fresh, and isolating stale multipage caches on `["v2", "financials-probe", ...]`
  with guarded single-page normal-cache seeding) for `annual` and `ytd`. On implicit Quarterly, Annual is preferred
  regardless of arrival order and YTD is selected only when Annual is conclusively empty (never on pending, partial,
  stale, paginated, errored, or plan-denied probes), kept local without pushing history and announced with a dismissible
  banner (`CadenceFallbackNotice`). Pagination and cache expiry keep the selected table mounted; a confirmed empty
  refresh reconsiders the selection. Navigation resets dismissal. On explicit Quarterly, alternatives are offered as inline "View Annual" /
  "View YTD" buttons via `emptyContent` on `FinancialsStatementsView` / `MetricsListBody`. The effective period is
  forwarded consistently to period buttons, data, pagination, chart state, filing inventory, `reportedScope`, drill-down,
  and export; active filters (`fyFrom`, `fyTo`, `asOf`, `filing`, `reportedOnly`) and populated/unresolved quarters fire
  zero probes.
- **Search** (`ticker-search.tsx`, ⌘K / Ctrl K, also inside inputs; the instrument request sends `is_active=all`,
  `SEARCH_ACTIVE`, so an old ticker is still found with its "Delisted" badge — the company picker keeps the default,
  listed today): groups Instruments (in the API's order, which ranks the best match of `q` first; no re-sort here,
  in the company picker or the alert subject picker), Institutions & filers (from 3 characters after a 300 ms pause:
  `phase=manager` then the other filers, `mergeFilers`; 2 billed requests per pause), Pages; pills All / Stocks / ETFs /
  Closed-end funds / ETNs / Institutions / People (`TabStrip`, ←/→; a pill sends only its own requests; All on every open);
  People (O7 group 1) = `useV2PeopleSearch` (`/v1/people?q=`, 5 rows, from 3 characters after the same pause: 1 billed
  request per pause, in All and People);
  combobox + listbox, Enter = highlighted or first hit (waits for an answer in flight); empty = recents.
- **Cross-links**: `HolderCell` (a 13F manager → `/sec/$cik`; a listed fund → `/$ticker`; an unlisted fund "Unlisted" +
  "trust" → its registrant's `/sec/$cik`, series id in the tooltip); fund positions and a manager's portfolio rows →
  `SecurityLink` (ticker as stated → `/$ticker`, else issuer CIK → `/sec/$cik`, else text; no row is pre-checked).
- **Landing** (`/`, behind the gate; ui-redesign task 7): the h1 "Invinite Data API, live" and one sentence whose inline
  "API" button opens the request panel (`useRequestPanelStore.setOpen(true)`); `Section` "Today" = three columns
  divided by hairlines from `lg` (stacked below): Live now · Earnings today · This week (first 8 each: an event has no
  market cap or rank), two-line rows that are whole links (symbol · period · time on one line — `formatInstantShort`,
  "Thu · 1:00 PM EST" for the week, "Time TBA" for a date-only call —, the name muted below), each with its own
  skeleton rows / one-line failure / empty line; under them one compact line each for the next IPOs and the next market
  holiday; `Section` "What the API covers" = one whole-row link per `API_FAMILIES` entry (`src/lib/navigation.ts`:
  label, one line, the entry page — Financials opens AAPL —, the operation count of `API_FAMILY_OPERATIONS`, computed
  from `operations.gen.ts` by path prefix, the longest prefix winning; `src/lib/api-families.test.ts` fails on an
  operation without a family, a prefix listed twice or one matching nothing; the WebSocket is not counted, "+ live
  stream" in four descriptions), 2 columns from `lg` (no "Recently opened" chips and no SEC filer lookup since
  2026-11-26: the top-bar search has both). The same 4 requests as before (live list, this week's events, next IPOs, next holiday).
- **Smaller page work**: overview "Next up" (Next call, Latest filing), website / IR links and the coverage list linking
  its sections (since ui-redesign task 8: sections, no tiles); calls list counts "40+" while more pages exist, `Notice` for not covered, no Recording column on Upcoming,
  `?fiscalYear=`.
- **Theme**: top-bar `ThemeToggle` (system → light → dark), `THEME_SCRIPT` sets `.dark` before the first paint
  (`<html suppressHydrationWarning>`); the SEC HTML viewer keeps its white page (filed documents are light).
- Shared bits: `TabStrip` (`components/navigation/tab-strip.tsx`, one `aria-selected` tab, ←/→ / Home / End),
  `DebouncedInput` (URL-backed text filters, 300 ms).
- Tests: `key-gate`, `account-page`, `app-sidebar`, `route-names`, `market-pages`, `browse-pages`, `landing-page`,
  `ticker-search`, `overview-and-calls` in `src/routes/-tests/`; `navigation.test.ts`, `src/lib/stores/sidebar-groups-store.test.ts`, `calendar-groups.test.ts`,
  `use-auto-load-pages.test.tsx`, `theme.test.ts`, `start-adapter.test.ts`, `client.server.test.ts`. Fixtures:
  `src/lib/account-fixtures.ts`.

### API inspector, export, URL state (backend `tasks/data-api-dashboard` O6)

- **Operations table** `src/lib/api/operations.gen.ts` (generated, committed as written, ignored by ESLint; a second run changes nothing): `pnpm generate:api`
  = `openapi-typescript` + `node scripts/generate-operations.mjs`. One entry per HTTP operation of `openapi.json`
  (`operations.test.ts` counts them): method, path template, summary, `credits` (`x-credits`, null for `/health`,
  `/status*`), `tier` (`x-tier`), `cli` (`x-cli` group / action / positional / `select`; null for `x-cli.exclude` and for
  routes outside `/v1`, which `invd` does not have), `docsUrl`
  (`https://data.invinite.com/docs/<method>--<path, / → _>`); `OPERATION_IDS_BY_ROUTE` (`"GET /v1/funds/{fund}"` → id);
  `PLAN_ORDER` is `/v1/me`'s enum minus PAYG, even if a plan is not any operation's minimum tier.
  `operationPlanReaches` uses the generated method-specific `freeTrial` flag (`x-free-trial: true` only). Ordinary
  reads and searches are shared across subscriptions, the Free trial and existing prepaid accounts; omit upgrade
  badges for these. Keep delivery limits and usage rights separate. Unknown prepaid access to special products
  remains undecided until the API responds. Licensing carries paths without methods, so `planReaches` never
  counts mixed or unknown candidate paths as trial eligible. Eligibility does not certify delivery: HTTP media 503 is
  final and the stream's hold-specific `1013` stops reconnecting (other 1013 reasons can retry). `STREAM_TIER` names
  the socket's plan floor, not its delivery status.
- **Request descriptors — nothing to register**: `client.server.ts` records every Data API answer of a server function
  call (openapi-fetch middleware → `AsyncLocalStorage`: method, the concrete path + query AS SENT, status,
  `X-Request-Id`, `X-Credits-Charged`; never a request header, so never the key) and the global function middleware
  `src/lib/api/request-middleware.ts` (registered in `src/start.ts`; its server half imports `client.server` lazily, so
  `node:async_hooks` never reaches the browser bundle) sends the list back as the server's send context; its client half
  files it under the returned answer / thrown error (`fileRequests`, a `WeakMap`). The root `QueryClient`'s
  `structuralSharing: shareWithRequests` carries the entry onto the copy React Query keeps (page by page for lists).
  `RequestMeta` (`src/lib/api/request-meta.ts`) = `operationId, method, path, query, body?, credits, requestId, status`;
  `body` is unset for reads (A2 fills it for writes, redacted). So EVERY hook is inspectable without a code change; an
  answer that is not an object (none today) or a `queryFn` that returns a transformed copy is not.
- **Request panel** (ui-redesign task 3, replaced O6's per-page "API" sheet; no in-page API button is left):
  `src/components/api/request-panel-toggle.tsx` `RequestPanelToggle` at the right end of the top bar on every page (the
  onboarding card's too): `{ }` + "API" (from `sm`) + the count of the page's requests (`useViewRequestCount(pathname)`:
  always subscribed, keeps one number — an event that leaves it unchanged re-renders nothing), `aria-pressed`,
  `aria-controls="request-panel"`, shortcut `.` (outside inputs / selects / textareas / contenteditable, no
  modifiers; labels, `aria-pressed` and the shortcut tested in `root-layout.test.tsx`). `src/components/api/request-panel.tsx` `RequestPanel` (after the content column in `__root.tsx`): from
  1280 px a docked `aside` (fixed right under the top bar, 25 rem, own scroll, slides in 160 ms, takes no focus, writes
  `--request-panel-width`), 640–1279 a right `Sheet` (28 rem), below a bottom `Sheet` (85 svh, handle); Escape / ×
  close the sheets and focus returns to the toggle (`finalFocus`); a window narrowed below 1280 closes a docked panel;
  `print:hidden`; nothing outside a `QueryClientProvider`. `RequestPanelView` (pure, tested): "Requests on this page",
  "N requests · M credits charged · <host>" (`useApiBaseUrl() ?? DEFAULT_API_BASE_URL`, the one component file that
  names the API host), "Copy all as <format>" (the whole label is the copy button: `CopyButton` with `children`) in the
  code format the rows show, the page's rows (the first expanded; expansion keyed by `request.key`, so a
  refetch / "Load more" keeps it), "App requests (N)" and "Writes (N)" folded, the empty text, and a static line that
  live streams (WebSocket) are not listed, linking the stream docs (`ws--_v1_stream`). A row
  (`request-row.tsx` `RequestRow`, a `button aria-expanded`): method chip (GET in `--brand`, writes a strong neutral
  chip), path + the query on a muted second line (wraps), status (4xx / 5xx in `--destructive` with the problem code),
  credits charged `Nc` (`--warn` above the operation's base cost), summary + tier badge (an unknown operation: path
  only); expanded = curl | CLI | Python | TypeScript | Response (one at a time; the code format is the panel's —
  `useRequestPanelStore().format`, persisted beside `open` — so a pick in one row applies to every row and to "Copy all";
  Response is the row's alone, a `JsonTree` with copy / download; a request without a CLI command / SDK operation says
  so). The code comes from `src/lib/api/request-snippets.ts` (`snippetOf`, `pythonOf`, `typescriptOf`, tested): curl /
  CLI one line per request, Python / TypeScript one program with every call (typed values: numbers, booleans, dates as
  `date.fromisoformat` / `new Date`; a body through the model's `from_dict` / `…FromJSON`; the key from
  `INVINITE_API_KEY`). SDK names come from `sdk-contract.json` (repo root, adopted with `openapi.json` from the same API
  reference bundle's `reference/sdk-contract.json`; the generator refuses one exported for another spec) into each
  operation's `sdk` in `operations.gen.ts` (`SDK_PACKAGES` = npm / PyPI names), request id + copy (when stated), docs link, the error of a failed one. `curlOf` ALWAYS writes
  `$INVINITE_API_KEY`. Rows of one method + path fold under the first (`foldRuns`: "N more pages" of one query, else
  "N more requests").
- **CLI lines (`cliOf`, invd 21)**: `command` + `select` = one command over several operations (`invd financials AAPL
  --basis as-reported --view detailed`). Deletes, a batch with a delete, `webhooks rotate-secret`, `webhooks test` and
  `alerts test` run only after a person answered at a terminal: `cliNoteOf` says so under the line, and no line ever
  carries `--yes`. A code block with a `[redacted]` value says where the reader's own value goes. To check a change, run
  every generated line through the built CLI with `--dry-run --json` (sends nothing) and compare the planned request.
- **Page vs app requests** (`src/components/api/request-groups.ts`, tested): `ViewRequest.queryKey` (a query's key;
  writes `["write"]`); `splitRequests(requests, pathname)` → `{ page, app, writes }` over `SHELL_QUERIES` = the shell's
  queries with the pages that show the same answer themselves: the live list `["v2","events","live"]` (sidebar; page
  on `/`, `/live-calls`, `/earnings-calendar`, `/$ticker/earnings-calls*`), the instrument `["v2","instrument",SYMBOL]` (layout +
  sidebar; page on `/<SYMBOL>`), the top-bar search's `["v2","instruments","search"]`, `["v2","people","search"]`
  and `["v2","filers"]` (page on `/` and `/institutions`). Rule: a request
  is "app" when the same request would be sent on a sibling page of the same shell context; in doubt it is the page's.
  A new shell query needs a row (the test checks every prefix against `queries.ts`).
  `useViewRequests(enabled)` (the panel body, mounted only while open) = the requests of every query with an enabled
  observer (each page of a list; a hook with `enabled: false`, e.g. a closed catalog tab, is not listed) plus the
  settled writes (`writeRequestsOf`, answers redacted), minus `/v1/me`. Both hooks share `useCacheEvents`, which ignores
  the cache's `observerOptionsUpdated` / `observerResultsUpdated` events (each `useQuery` render emits them: a render
  loop) and catches up once after subscribing. On the call page the panel lists the event's, the open tab's and the
  player's requests (`/audio`, the words transcript, the live list / `/live-audio`). A socket is not an HTTP request.
- **Export**: `src/lib/export.ts` (`toCsv` RFC 4180 + CRLF, `csvCell` neutralises a TEXT cell starting with `= + - @`
  tab / CR by a leading `'` — numbers stay numbers —, `flattenRow` dotted keys, `exportFileName`
  `<scope>-<dataset>-<yyyy-mm-dd>.<ext>`, `downloadCsv` with a UTF-8 BOM, `downloadJson`; `saveBlob` of
  `src/lib/download.ts`). `DataTable` `exportConfig={{ dataset, scope, columns? }}` renders `ExportMenu`
  (`src/components/api/export-menu.tsx`) above the table: CSV / JSON of the loaded rows (default columns = every API field
  flattened), "N rows loaded", "Load all pages first…" behind a confirm naming the per-page cost (`loadAllText`),
  stopping at the last page, after a page that added no row (failed / empty) or after `LOAD_ALL_MAX_PAGES` (25). On:
  dividends, splits, insider trades, filings, holders (each source + changes), fund holdings, calls list, market
  holidays, funds, instruments, institutions, and every O7 / alerts list that names it in its section below (people,
  offerings, catalog, the filing page's tabs, transcript search, news, announcements). The calendar and
  `/ipo-calendar` have none yet (their rows are grouped / split client-side).
- **Hints**: `src/components/ui/credit-hint.tsx` — `creditText(operationId)`, `CreditHint` (tooltip),
  `PlanBadge({ operationId })` (`useMe()` plan vs `x-tier` in `PLAN_ORDER`; nothing while the plan is unknown or
  outside a query client), `usePlanAllows`. `DataTable` / `LoadMoreButton` take `operationId` (the page's cost in the
  "Load more" tooltip). The statement pages' `ViewButtons` take `badges` (detailed / presentation = their own PRO
  operations) and start at `summary` when the plan lacks the presentation operation (no refused request first).
- **Copy buttons** `src/components/ui/copy-button.tsx` (`CopyButton`, `Copyable`): accession numbers (filings,
  `/sec/$cik`), CIKs (`/sec/$cik` header, insider owner CIK), event ids (calls list, call header), CUSIPs (fund holdings, 13F
  portfolio).
- **URL state rule**: every filter, tab, sort and open item is a search param — `validateSearch` with each field
  optional + `.catch(undefined)` (helpers `src/lib/url-state.ts`: `optionalDay`, `optionalText`, `optionalEnum`,
  `optionalAccession`, `optionalFlag`, `optionalInt`; `optionalText` reads a bare numeric value — `?form=144` arrives as a number — as its text), written with `IN_PLACE` (`replace: true, resetScroll: false`; `src/routes/-tests/url-state.test.ts` fails on a
  same-page search navigation without it — `/search`'s submitted query is the one history entry), a default written
  as `undefined`. Filings `?form=&sort=asc&filing=<accession>&docs=<accession>` (a `?filing=` outside the loaded pages
  opens its documents panel), insider `?txn=&from=&to=`, holders `?tab=&period=`, holdings `?day=`, `/sec/$cik`
  `?form=&period=&docs=`, calls list `?tab=&search=documents&fiscalYear=`, documents `?category=&section=&kind=&year=&q=`, Financials `?view=` + `statement, period, layout, reportedOnly, sign,
  category, basis, horizon, segment, chart` + O7's `asOf, filing, fyFrom, fyTo, metric, axis` (`components/financials-pages/financials-search.ts`
  `financialsSearchSchema` / `useFinancialsSearch`; `?chart=` = the charted row's key, through `ChartParamContext` +
  `useChartSelection` of `components/metric-chart/use-chart-selection.ts`, local state without a provider), the call
  page `?tab=&format=&version=&t=&prior=&docSort=` (Call page section), `/search` `?q=&mode=&type=&company=&from=&to=` (O7
  group 5). Not in the
  URL: the News pager's page (a keyset cursor stack), search boxes' typed queries (submit-only). Tests:
  `src/routes/-tests/url-state.test.ts`, `api-inspector.test.tsx` (request panel view, hooks, toggle count),
  `src/components/api/request-groups.test.ts`, `src/lib/stores/request-panel-store.test.ts`, the call page's in
  `call-player.test.tsx` (`?t=` Play, copy link, header id), `transcript-layout.test.tsx` (format / version from the
  URL), `src/lib/export.test.ts`,
  `src/lib/api/request-meta.test.ts`, `operations.test.ts`.

### People (backend `tasks/data-api-dashboard` O7 group 1)

- `/v1/people` leaves call operators out (Data API 12.0); the Role filter's Operators option lists them (`role=operator`;
  nothing else is sent, no `include_operators`, not in the top-bar search either). The call's Participants tab
  (`/v1/participants`) still lists the operator.
- **Routes**: `/people` (`routes/people/index.tsx`, `PeopleList`: `GET /v1/people`, 50 a page, by cursor; `?q=` name,
  `?company=` ticker or CIK, `?event=` one call, `?role=`, `?sort=` — absent = the API's `-last_seen` — all URL state
  with `IN_PLACE`; with a company or a call the per-scope `appearances` / `questions` show as "Calls here" /
  "Questions here", `appearance_count` is every call; Export + `listPeople`) and `/people/$personId`
  (`PersonProfileView` = a `StatGrid`, `PersonCallsView`, `RoleHistoryView` — Calls and Titles & firms on calls are `Section`s; in-page blocks `PERSON_ANCHORS`). `/people` filters = one `FilterBar` (Name, Company, Role, Sort; "Reset filters" also clears `?event=`). `/people` is in
  `BROWSE_NAV`; the sidebar's person context lists the three blocks.
- **A participation names its call only by id** (`/v1/participants?person=`: event id, title, firm, confidence — no
  date, no company), so the person page asks `GET /v1/events/{id}` per loaded call (`useV2EventsById`, `useQueries`
  under `useV2Event`'s key and expansions: the call page opened from the list is cached). 25 calls a page bounds it
  (≤ 26 requests per page of calls). Calls sort newest first once their event is in; a call whose event failed says
  "Not available". Titles & firms on calls (`roleHistory`, `src/lib/people.ts`, tested) joins compatible titles within
  the same firm: a missing title does not start a new stretch, while explicit conflicting titles or firms do.
  Undated calls and calls with neither title nor firm are left out and counted in the note; the calls table retains
  the original per-call values.
- **Links**: `PersonLink` (`src/components/people/person-link.tsx`) — `TurnBlock`'s speaker name (`speaker.personId`:
  transcript turns carry `person_id` through `toTranscriptView` / `toWordTurns`, the Q&A tab's analyst and answers),
  the Participants tab's names (plus "Search people: on this call / on every <SYMBOL> call" → `/people?event=` /
  `?company=`), the `/people` rows. Search hits and live turns carry no `person_id`: no link (never by name).
- **States**: `PeopleState` (`src/components/people/people-state.tsx`, `RequestErrorState`'s people preset): the plan gate (STANDARD), a 404 in the API's
  words (a fund given as `company` answers `not_covered`) or the page's not-found text, a 400's message, else
  `ErrorState`. Fixtures `src/lib/people-fixtures.ts`; tests `src/routes/-tests/people-pages.test.tsx`,
  `src/lib/people.test.ts`, the People cases of `ticker-search.test.tsx` and `transcript-layout.test.tsx`.

### Earnings (backend `tasks/data-api-dashboard` O7 group 5)

- **`/search`** (`routes/search.tsx`, `BROWSE_NAV` "Transcript search"): `/v1/search/transcripts` without `company` /
  `event` = every company (base cost shown from the operation metadata). ONE page of ≤ 8 passages (`has_more` always false): the page says so
  and, at 8, how to narrow (a company, a shorter call window, one type) — no paging. URL `?q=` (the SUBMITTED query,
  written on Search as a history entry; typing stays local), `mode` (Keyword default / Exact), `type`, `company` (up to 50 tickers / CIKs in one comma list, ranked together), `from` / `to` (`conference_date.gte|lte`); no `from` and no company = the API's last
  365 days, stated beside the dates (`windowText`). Broad keyword searches rank the newest matching passages. Exact with < 3 code points and no company is never sent
  (`exactTooShort`, the API's `LITERAL_MIN_UNSCOPED_CODE_POINTS`; it answers 400). A timed-out search (503 `unavailable` "Search is temporarily unavailable", the API's 3-s statement limit, not billed; `isSearchTimeout` of `errors.ts`) is asked once more after 5 s (`retrySearchTimeoutOnce`, `useV2TranscriptSearch`), then the page says "The search took too long" and how to narrow it. Layout (ui-redesign task 11): default-width page (1200 px, as the other list pages), the 40 px query box (`SearchQueryForm size="lg"`), a `FilterBar` (Match, In, Company, Calls), the window line + Export, hits in `READING_COLUMN_CLASS`. Hits = `AskResults` with the
  `market` scope (`AskScope`: the hit's title names its symbol, links its call page); Export = CSV / JSON of the hits.
- **KPI history** (`tabs/kpi-history-panel.tsx`): a normalized KPI in the Guidance & KPIs tab's KPI table opens
  `/v1/kpis?company=&metric=&sort=` (`useV2KpiHistoryInfinite`, every page of 200): every mention as said (several per
  call: other periods, the press release beside the call — nothing picked or summed), Newest / Oldest first = `sort`,
  a dot chart of the most common unit (`kpiHistorySeries`, `src/lib/earnings/kpi-history.ts`; other units and
  value-less mentions stay in the table, counted) and the table (call → call page, period, value, said in, filing).
- **Metrics & diff**: "Compare with" (`PriorPicker`, `?prior=`): "Previous call" = no `prior`; the company's earlier
  calls with a transcript are asked only once the picker opens (or a `?prior=` needs its label). The pipeline derives
  ONE pair per call, so another call answers 404 whose `detail` names the derived prior — shown in the API's words
  (`ComparisonView`).
- **Call header**: an outlined badge while the start time is only expected (`time_status`),
  `expired_reason` (`EXPIRED_REASON_LABELS`, exhaustive over the contract's enum, tested against `openapi.json`), the
  results filing (8-K / 6-K, accepted) and the periodic report (10-Q / 10-K, period end, filed): the form opens the SEC
  documents panel by accession (`SecSourceDialog`), "EDGAR" the index page.
- **Transcript**: the version select and the stats line carry `corrected_by` (`versionKindText`: "corrected by a
  person" / "corrected by the system (company text)"). Turns carry no speaker confidence (removed in 22.0.0).
- **Documents tab**: order select (`?docSort=`, `sort` of `/v1/investor-documents`; `DOCUMENT_SORT_VALUES` in
  `src/lib/earnings/documents.ts`, the default `-filing_date` never written); "Show text" = `expand=pages`
  (`DocumentTextView`: page by page with the page title, else `body_text`, else the public pages JSON).
- Tests `src/routes/-tests/earnings-o7.test.tsx`, `src/lib/earnings/kpi-history.test.ts`, the order case of
  `documents-tab.test.tsx`; fixtures `src/lib/earnings/o7-earnings-fixtures.ts` (live shapes of 2026-11-21).

### Alerts (backend `tasks/data-api-dashboard` 2-alerts task 2): write layer, alerts, event feed

- **Spec**: `listAlerts` takes `symbol` and `webhook_id`. The only
  spec change of the super tasklist besides A3's operations table regeneration.
- **Writes** (the dashboard's first): `src/lib/api/server-functions-alerts.ts` — reads `GET`, writes
  `createServerFn({ method: "POST" })`, zod input, the key from the same store as every read; the requests themselves in
  `alerts-requests.ts` (one function per operation on a given client, so tests run them over a mocked `fetch`: the
  colon verbs `/v1/alerts/{id}:pause|:resume|:test` and `/v1/alerts:batch` are sent as written, `alerts-requests.test.ts`).
  A write answered with 204 returns `AlertWriteDone` (an object: the inspector files its request under it).
- **`useApiMutation(operationId, { invalidates })`** (`src/lib/api/mutations.ts`, table `WRITES` — A3 / A4 append their
  writes): runs the server function with the stored key, refetches the listed query-key prefixes on success
  (`ALERT_QUERY_KEYS` in `queries.ts`), hands the revived `ApiRequestError` to the caller, NEVER toasts (the caller says
  it once), never retries, no optimistic update. **Idempotency**: `useIdempotencyKey` — one `Idempotency-Key` per
  submission of `createAlert` (A3: `createWebhook`; sec-bulk-downloads task 8: `createBulkExport`), the same body keeps its key (double click, retry after a lost
  answer), any API answer or a success ends it. The other writes have no key: their buttons disable while pending.
- **Confirm rule**: every destructive or outward action asks first through `src/components/ui/confirm-action.tsx`
  (`ConfirmAction`: title, the effect in words, the ids / count, the confirm verb, `noun` for A3's webhooks):
  delete, every bulk change, "Send test event" (a REAL delivery to the alert's webhooks). Pause / resume of one alert
  runs at once. Words: `confirmWords` (`components/alerts/use-alert-actions.tsx`).
- **Secret rule**: the inspector's recorder (`client.server.ts` `onRequest`) keeps a write's JSON body and
  `requestMetaOf` redacts it before it is stored (`redactSecrets`: keys `secret`, `authorization`, `password`, `token`,
  `api_key`, `signing_key`, `private_key`, …, and every value of a `headers` object; a `null` stays `null`, a `…_at` timestamp such as `previous_secret_expires_at` is shown); the sheet shows a write's ANSWER
  redacted the same way (`writeRequestsOf` in `use-view-requests.ts`: settled mutations, oldest first). A secret the API
  returns once (A3) is shown only in its dialog, never stored in the browser, never logged. A field secret for ONE
  operation only is redacted by operation id (`SECRET_ANSWER_FIELDS` / `redactAnswerFor` in `request-meta.ts`): the
  signed `url` of `getBulkFileDownload` / `getBulkExportDownload` (sec-bulk-downloads task 8), which run as writes with
  `useApiMutation(…, { gcTime: 0 })` and are reset after the click (a settled write otherwise stays 5 minutes).
- **No browser request to the API host**: `src/lib/api/no-direct-api-calls.test.ts` — one openapi-fetch client
  (`client.server.ts`), `fetch(` only in the reviewed public-file readers, no XHR / beacon / EventSource, `new WebSocket`
  only in `lib/live/use-live-*.ts` through `liveWsUrl` (`/v1/stream`) and in `lib/live/stream-socket.ts`, whose every
  caller is a `use-live-*` hook passing `liveWsUrl(…)`, the host named only by `env.ts` and the request panel (`request-panel.tsx`, its curl text).
- **Alerts waiting for history (`hold`, Data API 21.7.0)**: `isHeld` (`src/lib/alerts/alert-hold.ts`) is the only reader
  of `alert.hold`: an `active` alert only (any other status can carry an old one), a missing field is not held. `null`
  never reads as "enough history": after a create it can mean "not checked yet", so nothing says so. Words: `holdInfo`
  (`labels.ts`; an unknown `reason` = "Not evaluated yet" without counts). Shown as `AlertHoldBadge` beside the status
  (list, an end user's list, detail), a warning `Notice` and two stats on the detail page, and a warning toast from the
  create's / update's own answer. "Check" (204) and Resume say nothing.
- **Typed alert fields (Data API 13.0)**: `scripts/alert-fields.mjs`, part of `generate:api`, walks the `createAlert` discriminator and corresponding fired payload components. `ALERT_TYPE_FIELDS` in `operations.gen.ts` supplies condition/trigger order, editor shape, required flags, enums, bounds, descriptions, examples and normalized validation schemas. `condition-fields.ts` holds presentation overrides only; no applicability is inferred from prose. `alert-contract.ts` lazily compiles the selected schema with Zod. Invalid forms have a null body plus inline field errors and never submit. Type switches retain values only when the editor shape and new allowed values/bounds match, clear template state and field errors, keep delivery settings and apply macro defaults. Condition PATCHes keep the loaded `type` and `version`. `AlertDetailView` reads schema order; fire events show `alert_type`, summary and schema-described detail rows, with raw JSON in a disclosure. Missing optional/historical detail fields remain safe; the six stored event types keep their labels.
- **Routes** (`src/routes/alerts/`, Browse entry "Alerts"; tabs `src/lib/alerts/tabs.ts` — A3 / A4 append theirs):
  `route.tsx` (tabs + plan gate: `me.allowed_families` holds "Alerts"), `/alerts` (`?status=&type=&external_user_id=
  &client_reference_id=&symbol=&webhook_id=`, all sent to the API; quota line from `meta.quota`; the empty text
  "matches these filters" only with a filter set (`filtered`); row actions; selection → bulk pause / resume / delete
  via `batchAlerts`, ≤ 500 items a request, per-item results `BatchResultsView`),
  `/alerts/new` (`?type=&symbol=` pre-fill, `?from=<id>` duplicate; "Check" = `validate_only`), `/alerts/$id`
  (summary, actions and a link to the dedicated filtered event log; `?edit=true` = the form; the last write wins),
  `/alerts/events` (`?alert_id=&type=&external_user_id=&event=&live=true`). Views in `src/components/alerts/` (pure:
  `AlertsListView`, `AlertFormView`, `AlertDetailView`, `AlertEventsView`, `SingleEventView`; wiring
  `alert-editor.tsx`, `use-alert-actions.tsx`, `use-event-list.ts`). States: `AlertsState` (plan gate, 404 in the page's
  words, 503 = alerts switched off, 400 message); limits `LimitNotice` (quota-full 403 `plan_required` with the quota
  numbers on request — one `limit=1` list page —, `alert_user_limit_reached`, `alert_user_paused`).
- **Layout (ui-redesign task 13)**: `route.tsx` is the family header — `h1` "Alerts" + `AlertsTabs` = `ALERTS_TABS` as
  line-tab links (`aria-current="page"` by `activeAlertsTab(pathname)`: `/alerts/new` and `/alerts/<id>` keep "Alerts";
  brand underline; one `ScrollRow` that scrolls sideways on a phone) — then `HeadingLevelProvider value={2}`: every
  sub-page's `PageHeader` is an `h2` with its own actions. `/alerts`: the quota line is the `PageHeader meta`
  (`data-testid="alerts-quota"`, from the list's own first page — no request of its own); a labelled `FilterBar` (Status,
  Type, Symbol, Webhook, End user, Client reference; Reset clears all six); `AlertsListView`: the bulk bar
  (`data-testid="bulk-bar"`) only while rows are selected, sticky under the top bar (`STICKY_TOP_CLASS`); a first-time
  empty list = `AlertsEmptyState` (what an alert does, "New alert", the webhook reference) instead of the table; filtered
  and empty = "No alert matches these filters" + "Reset filters" (`onResetFilters`; `DataTable.emptyText` takes a node).
  Events / end users: labelled `FilterBar`s; a live event's 4-s glow is `--brand`. Detail pages (`AlertDetailView`,
  `WebhookDetailView`, the end user and script pages) render their own `PageHeader` (title, `meta` = status + id,
  actions) with the outward / destructive actions in a `⋯` menu (`MoreActionsMenu` in `alert-parts.tsx`; each still
  through `ConfirmAction`), a `StatGrid` summary and `Section`s (`DetailRow` = a hairline-separated `dl` row);
  `UsageBar` = a `bg-brand` bar (80 % `bg-warn`, full red) with "N of M" beside it. `/alerts/webhooks`: from `lg` a sticky
  anchor list (envelope, signature, each type) left, the reference right.
- **Alert form layout (ui-redesign task 13)**: `AlertFormView` = `FormSection`s named by what they do ("What to watch",
  "Condition", "When it fires", "Delivery"; title left of the fields at 64rem of available form width, fields in two columns once their own container reaches 28rem). List fields
  (`string-list`: symbols, CIKs, form types, keywords, …) are `TokenInput`s over the SAME text (`, ` / a new line for
  keywords), so `alert-form.ts` is unchanged. Rare fields sit in disclosures — `MORE_CONDITION_FIELDS` ("More
  conditions"), `MORE_TRIGGER_FIELDS` + the active window ("More trigger options"), "Metadata" — kept mounted (`hidden`)
  and opened by a value at mount or an error in them; after a refused Check / Create the first error is scrolled into
  view. `FieldShell`: 14 px label, 12 px help, `helpMode` `always` (default, the dialogs) | `focus` (the help shows on
  focus, on its (i) button or with an error; else `sr-only`, `aria-describedby` `${htmlFor}-help`); `helpIsPinned` keeps a
  help with a bound / format visible; `wide` = `col-span-full`. The summary (`AlertFormSummaryPanel`): the form in words
  (`alertFormSummary`, `src/lib/alerts/alert-form-summary.ts`) — one subject-led card with separate frequency/delivery rows. It stays beside the form from 48rem of available form width and moves below the fields before the actions when narrower; section labels move above the fields first, below 64rem. Named container queries account for sidebar/request-panel width. The actions bar is sticky at the bottom of the window. Alert editors and details use ordinary
  typography and labelled structured controls/rows (`alert-structured-value.tsx`), never request previews or raw
  configuration JSON. Their nested schema vocabulary comes from generated `requestSchema`; metadata offers scalar
  string/number/boolean/null values only (50 keys, key length 1–40, 8192 UTF-8 bytes). Active-key generations remount
  create/edit/detail/list state, discard pending confirmations/selection and suppress stale completion toasts/navigation.
  Check success is tied to the submitted draft. Detail reads only the alert, linking `/alerts/events?alert_id=…`;
  test success still links the specific `?event=…`. The request inspector remains available separately.
- **Event lists are oldest first** in the API (no sort parameter): `useEventList` loads the next (newer) pages by itself up
  to `EVENT_PAGES_AUTO` (`useAutoLoadPages` with `max`, counted over every loaded page) (10 pages × 200, 1 credit each), shows the loaded events newest first and says how far they reach.
- **Live** (`src/lib/live/use-live-alerts.ts`, frames `parseAlertsFrame` / `alertsSubscribeFrame` in `ws-frames.ts`):
  subscribe `{ channel: "alerts", alert_ids?, external_user_id?, types?, after }` with `after` = the newest loaded (then the
  newest live) event — the API replays ≤ 1,000 missed events, also after a reconnect; new events on top, "New" + a 4-s
  highlight; `replay_truncated` → "Some events were skipped" + reload; an unknown frame of the channel is counted, never
  thrown; `bad_message` is a note; close 4001 / 4003 (the stream is PRO, the REST feed LITE) / 4029 and
  `channel_unavailable` stop; other closes reconnect 1 s → 30 s × 10; `unavailable` re-subscribes after 10 s.
- Tests: `src/lib/api/{alerts-requests,no-direct-api-calls}.test.ts`, `mutations.test.tsx`, the redaction cases of
  `request-meta.test.ts`, `src/lib/alerts/*.test.ts`, the alerts cases of `ws-frames.test.ts`, `use-live-alerts.test.tsx`,
  `src/routes/-tests/alerts-{list,form,events}.test.tsx`. Fixtures `src/lib/alerts/alerts-fixtures.ts` (tests only; the spec
  uses the published per-type create and fired examples).

### Ownership and offerings (backend `tasks/data-api-dashboard` O7 group 6)

- **Insider trades** (`$ticker/insider-trades`): URL `?txn=<kind>&from=&to=` (filed days) `&tfrom=&tto=` (transaction days;
  a line without a transaction date — the realtime feed's — drops out) `&kind=derivative|non_derivative`
  (`is_derivative`) `&sort=oldest` (`filed_at`; default `-filed_at`, the only two orders) `&trade=<id>`. Every day
  filter is sent as a DAY (`filed_at.gte` / `.lte` are `format: date`: an instant was the 400 of `[FU2994]`; `.lte` is
  inclusive of the UTC day; a swapped range is put in order, `insiderTradesRequest`). Filters in a `FilterBar` (Transaction,
  Filed and Traded `DayRange`s, Kind, Order; Reset). Columns: Filed = the day (the instant in its title), no Owner CIK (in the detail), one "Code" column = the code (tooltip in words) +
  a "Deriv." marker, with a legend of the loaded codes under the table as a closed `<details>` disclosure "Transaction
  codes (N)" (`src/lib/sec/ownership.ts` `INSIDER_CODE_LABELS`).
  "Details" → `InsiderTradeDetailView` in a dialog (`/v1/insider-trades/{id}`, the loaded row shown at once): the trade
  as a `StatGrid` (side, code, traded, shares, price, total, owned before / after), then `Section`s Insider (role, owner
  CIK, security, 10b5-1, direct / indirect + nature), Derivative terms (only for a derivative line), Filing (period,
  filed, accession + "Open the filing" → `/$ticker/filings?docs=`, source) and Footnotes; null values left out.
  The tabs are Trades, Positions (`?tab=positions`) and Holdings (`?tab=holdings`). Trades is the default.
  `?owner=<CIK list>` and `kind` apply on all three tabs. Owner CIKs are normalized with `parseCikList` and narrow
  the company scope. History uses Order, with `as_of` / `-as_of` for Holdings. Holdings shows historical reported
  lines with their original amounts, stated derivative equivalents and table export.
  Positions sends `include_unresolved=true` to `listInsiderPositions`. The filters `positionClass` and
  `positionState` apply there. The owner chart uses whole-filter API summaries by compatible share class, with
  exact stock, potential stock and performance target quantities for each owner and the server's Other remainder.
  Matching issues appear below the position table. The list's cursor carries its walk; Sources and opt-in
  observations read the newest evidence. Restart reads the list again and closes the source dialog. Coverage comes from
  Positions readiness, while `insider_holdings` is the API's subject-availability policy for Positions. The open,
  available tab makes the list request. `SECTION_DATASETS["insider-trades"]` = `insider_trades` or `insider_holdings`.
- **Holders** (`$ticker/holders`): `?instruments=all` (13F incl. options and principal; sent with the overview and the 13F
  tab only); 13F columns Accepted (`accepted_at`, Data API 19.0; "Filing date only" for a 13F loaded from the SEC data
  set; the change rows carry it as the Filed cell's title, the `/sec/$cik` portfolio on its filing line and range
  rows), Discretion (`SOLE` / `DFND` / `OTR` in words), Voting authority (`VotingCell`, ui-redesign task
  8: three right-aligned compact numbers sole / shared / none on a fixed grid, the exact `votingText` as title and
  screen-reader text — so the 13F table fits 1440 px with the request panel closed), Filing (EDGAR index page; also
  N-PORT). Changes tab: type chips `?types=new,added` (none = the API's default, every change but unchanged), prior
  quarter `?prior=`, manager CIKs `?filer=` (DebouncedInput, comma list → `filer=`); a change row reads institution /
  security, type, the changes, then period end · compared with · filed (the first column is the one a wide table pins). The tab list wraps at phone width
  (`WRAPPING_TABS_LIST_CLASS` of `src/lib/layout.ts`, shared with the filing page's tab bar; the call page's is one scrolling row since ui-redesign task 10).
- **`/sec/$cik`** (13F manager): once "Load the latest quarter" set `?period=`, a quarter picker (`quarterPickerOptions`, 8 quarters back from the latest due one, a linked older one kept); the portfolio is a `DataTable` (export, `?instruments=all`, discretion / voting, the
  quarter's 13F filing once above the table); "Position changes" under it, asked on a click (`?changes=true`, chips
  `?ctypes=`), the portfolio's quarter (`?period=`) else the latest due one; `HolderChangesList subject="security"`.
  Private offerings are a `DataTable` (export); an offering opens `/offerings/$offeringId`.
- **`/sec/$cik` layout** (ui-redesign task 9): `SecFilerHeader` = the ticker header's language (name as `h1`, listing /
  phase badges, CIK copy, the stated facts as one muted line; its error state keeps `PageHeader` + notice), then
  `FilerAnchorRow` (`#id` links from `filerContextAnchors`, the sidebar's list; no scroll tracking); blocks are `Section`s
  (Lifecycle, Fund series, Private offerings, 13F portfolio — quarter / instruments in a `FilterBar`, "Load the latest
  quarter" as its action —, Position changes, Filings — form type in a `FilterBar`, `Table` primitives, ghost
  "Documents"); the portfolio's `V2MetaLine` sits in the table toolbar.
  Manager Portfolio and Changes read on demand and do not poll a pending quarter. Pending and partial answers keep
  their availability notice and selected scope. Only complete empty answers describe zero positions or changes.
- **`/offerings`** (`BROWSE_NAV` "Private offerings"): every Form D offering, `?from=&to=` (latest filing days), `?exemption=`
  (picker of the common codes), `?industry=` (as filed, exact, ≥ 2 characters), `?sold=` (USD presets),
  `?amendment=original|amendment`; one order (`-filed_latest`), no sort control; export; filters in a `FilterBar` (Exemption, Amount sold, Amendment,
  Industry group, Latest filing; Reset), `V2MetaLine` in the table toolbar (ui-redesign task 9). `/offerings/$offeringId`
  (amounts as a `StatGrid`, Issuer / Offering / Filings / Related persons as `Section`s, no card):
  `OfferingDetailView` (amounts incl. remaining, minimum, commissions / finders' fees, investors; issuer + co-issuers →
  `/sec/$cik`; exemptions; related persons; the filings, latest marked). The id = `OFFERING_ID_PATTERN`.
- **Funds**: the overview asks `useFund(ticker, ["coverage"])` (`CoverageSection noun="fund"`; a `fund_holdings` row links the Holdings page), lists the advisers
  (`FundAdvisersView`: role, CRD, LEI, affiliated) and the website (https only); holdings add ISIN and sector / country
  with their basis as a short tag (`BasisValue`); weights: `?dim=sector|country|asset_class` and the weight sum line
  (`weightSumText`: `meta.weight_pct_sum` + `weight_basis`; a leveraged fund is said to be far from 100 %).
- **`/ownership-filings`** (`BROWSE_NAV` "Ownership filings", sidebar group Securities after Institutions; Data API 11.5,
  tag Ownership, both STANDARD, 1 credit a page): line tabs "13D / 13G" (default) and "Form 144" (`?tab=form-144`).
  URL `?company=` (`CompanyFilter`, ≤ 50 tickers / CIKs, both tabs), `?filer=` (13D / 13G reporting-person CIKs) and
  `?owner=` (Form 144 seller CIKs; both typed lists through `parseCikList`, ignored tokens named under the bar), `?from=&to=`
  (filed days, put in order); 13D / 13G only: `?type=activist|passive` and `?chain=full` ("Latest only / Full amendment
  chain" `SegmentedButtons` → `current=false`; absent = the API's default, latest per company / primary holder / class).
  Without a company and a person (Data API 19.0) the tab reads every company's filings of a filed window of at most 7 days
  (`marketWide: true` from `beneficialOwnershipRequest` / `insiderSaleNoticesRequest` of `src/lib/sec/ownership-forms.ts`;
  no `?from=&to=` = the API's default, the last 7 days; a "market-wide-note" line says so); a wider window sends nothing
  and shows `marketWideWindowProblem`'s notice (the requests answer null; the API would refuse it with a 400). Only the
  open tab's list is asked. 13D / 13G columns (`BENEFICIAL_OWNERSHIP_COLUMNS`, `src/components/sec/ownership-forms-views.tsx`):
  Filed (accepted instant as title), Company (`/$ticker`, else `/sec/$cik`), Schedule ("13D · activist" / "13G · passive"),
  Form (+ amendment no.), Class (CUSIP as title), Holders · shares · % of class (each reporting person → `/sec/$cik`, a
  "Group" marker; a `parse_state` other than `parsed` says so), Chain ("Latest" / "Superseded" + "after
  <supersedes_accession>" with how it is known as its title and, unless `chain`, its `supersedes_note` (`stated`,
  `registry`); "Predecessor unclear (n candidates)" for `ambiguous:<n>`; "superseded by <superseded_by>"; so a full chain
  reads row by row), Filing (EDGAR index page, `FilingLink`). Form 144 columns
  (`INSIDER_SALE_NOTICE_COLUMNS`): Filed, Company, Seller, Relationships, Shares to sell, Market value, Approx. sale date,
  Broker (one line per security), Executed (Form 4) (`executed_trades`, Data API 19.0: each matched sale "day · shares @
  price (value)" → `/$ticker/insider-trades?trade=<id>` when the company has a ticker; "None matched"; the match rule as
  title), Form with "Replaces <accession>" (how it is known, `replaces_note`, as title; "Replaces: n candidates" when
  ambiguous) / "Replaced by <accession>" markers (`noticeChainMarkers`), Filing; the tab says a notice is a PROPOSED sale, not an executed trade. Both lists: export,
  `V2MetaLine`, "Load more" by `next_cursor`. Hooks `useV2BeneficialOwnershipInfinite` / `useV2InsiderSaleNoticesInfinite`
  (idle without a subject or `marketWide`), server functions `getV2BeneficialOwnership` / `getV2InsiderSaleNotices` (no
  subject guard since 19.0). `API_FAMILIES` Ownership holds both prefixes. Tests: `ownership-filings-page` (`src/routes/-tests/`),
  `src/lib/sec/ownership-forms.test.ts`; fixtures `V2_BENEFICIAL_OWNERSHIP` / `V2_INSIDER_SALE_NOTICES` (`v2-fixtures.ts`).
- Shared files touched in place (beside appends): the insider hook / server function ([FU2994], assigned), the optional
  fields of `getHolderChanges`, `getV2Offerings` / `useV2OfferingsInfinite` (company optional), `getFund` / `useFund`
  (`expand`), `useFilerHoldingsInfinite` (`instruments`). Tests: `sec-v2-pages`, `sec-filer`, `holdings-page`,
  `fund-overview`, `offerings-pages` (`src/routes/-tests/`), `src/lib/sec/ownership.test.ts`.

### Webhook management, deliveries and reference (backend `tasks/data-api-dashboard` 2-alerts task 3)

- **API layer**: `src/lib/api/server-functions-webhooks.ts` over `webhooks-requests.ts` (8 operations; zod bounds
  of `CreateWebhookRequest` / `UpdateWebhookRequest`; `:rotate-secret` / `:test` sent as written,
  `webhooks-requests.test.ts`). Reads: `useWebhooksInfinite`, `useWebhook`, `useWebhookDeliveriesInfinite`
  (`WEBHOOK_QUERY_KEYS`; deliveries poll while a test delivery is watched). Writes in `WRITES`. Model (pure):
  `src/lib/alerts/webhooks.ts` (form ↔ bodies, bounds checked against `openapi.json` in `webhooks.test.ts`;
  `DELIVERY_ERROR_INFO` / `deliveryErrorInfo` = every `last_error` code of the contract's enum as a label + the API's
  sentence, used by the delivery log and `deliveryOutcomeText`; an unknown code shows as sent — backend
  `tasks/data-api-ui-walk-findings-2026-11-22` task 5, D13; its spec check is red until `openapi.json` is re-pinned to
  the release that carries the enum).
- **Secret rules (hard)**: the signing secret exists in two answers only (`WebhookCreated`, `WebhookSecret`).
  `takeSecret` reads it and DELETES it from the answer object in place, so the mutation state / mutation cache / the
  inspector's view of the write never hold it; the string lives only in `SecretOnceDialog`'s caller state and is dropped
  on close (the mutation is `reset()` too). Never in the query cache, `localStorage`, the URL, a toast, a log. Shown once
  with Copy and "You will not see this secret again"; closing uncopied asks first. Every webhook a READ returns
  passes `withoutSecrets` on the server (drops any `secret` / `headers` field — the contract has none; the inspector
  shows read answers unredacted). Test: `src/routes/-tests/webhooks-secret.test.tsx` (caches, storage, DOM after close).
- **Header values are write-only**: `type="password"`, `autocomplete="new-password"`, password-manager opt-outs; never
  read back (the API returns `header_names` only). PATCH semantics (spec): an omitted `headers` KEEPS the stored ones,
  an object REPLACES all of them, `null` removes them → edit offers Keep (default) / Replace / Remove. After a write
  settles its input forgets the values (`forgetHeaderValues`: the mutation cache keeps names only); the recorder
  redacts them in the request body (`redactSecrets`).
- **Routes**: `/alerts/webhooks` (`?new=true` = create dialog; one `Idempotency-Key` per submission; a created one
  opens its page), `/alerts/webhooks/$id` (`?edit=true`, `?status=` = delivery filter over the LOADED rows — the
  operation has no status filter —, `?test=<dlv_…>` = the watched test delivery: polled every 2 s for ≤ 30 s, then the
  notice says so), and `/alerts/webhooks/reference` for payload docs. Every action confirms first (`webhookConfirmWords`: test, rotate — 24 h dual
  signature —, disable, re-enable, delete — `ConfirmAction` `details` lists the alerts from `listAlerts?webhook_id=`,
  first page: "N" / "N+"). Webhook chips of the alert pages link here.
- **Webhook reference (13.0)**: the one `scripts/webhooks.mjs` walker supplies keyed discriminator `variants`, field order/descriptions and published examples to `WEBHOOKS` / `WEBHOOK_ENVELOPE`; repeated projected schemas are emitted as shared constants. `/alerts/webhooks/reference?type=halt` chooses a generated fire type (unknown = first), using `IN_PLACE` navigation, a type picker and per-type anchors. The selected schema supplies its required-marked fields, example and copy body. Only schemas without examples show the generated-shape badge. Batch examples retain the selected typed fire beneath one event envelope's `data`; their item union has six stored event types and never nests another batch. Signature and retries remain the spec's headers/responses.
- Views (pure): `WebhooksListView`, `WebhookFormView`, `WebhookDetailView`, `DeliveriesView`
  (+ `TestDeliveryNotice`), `WebhookReferenceView`; wiring `webhook-editor.tsx`, `use-webhook-actions.tsx`.
  Fixtures `src/lib/alerts/webhooks-fixtures.ts` (fake secrets). Tests `src/routes/-tests/webhooks-{views,secret}.test.tsx`.

### Alerts (backend `tasks/data-api-dashboard` 2-alerts task 4): end users, scripts, templates, entry points

- **API layer** (own pairs, beside A2's): `alert-users-requests.ts` + `server-functions-alert-users.ts` (the 7 alert-user
  operations and `GET` / `PATCH /v1/me/alert-user-defaults`), `scripts-requests.ts` + `server-functions-scripts.ts` (the 6
  script operations; no update-script operation exists). Inputs carry the spec's bounds (`src/lib/alerts/alert-users.ts`,
  `scripts.ts`: id / name ≤ 200, limits 0–100 000 000 or null, metadata ≤ 50 keys / 8 KB, ≤ 500 batch items, source ≤
  204 800 characters, name ≤ 100, description ≤ 1 000; `alert-users.test.ts` / `scripts.test.ts` read them from
  `openapi.json`). **`external_user_id` is any text and never trimmed**: openapi-fetch puts it into the path with
  `encodeURIComponent` (`team/a:b c` → `team%2Fa%3Ab%20c`, the `:pause` / `:resume` verbs stay verbs) and the router's
  `$externalUserId` is one encoded segment (`alert-users-requests.test.ts`, browser check). The ids `.` and `..` cannot be
  a path segment (every URL parser drops them as dot segments): `pathUserIdSchema` refuses them for the per-user
  operations and the list shows them as text without actions (`isPathSafeUserId`; a bulk upsert still takes them).
  `deleteScript`'s 204 returns
  `AlertWriteDone`. Writes appended to `WRITES`; reads in `queries.ts` under `ALERT_USER_QUERY_KEYS` (`users`, `defaults`)
  and `SCRIPT_QUERY_KEYS` (`scripts`); a user write also refetches the alerts and events (a pause / delete changes them),
  and A2's alert writes refetch the end users (usage counts their alerts). A finished delete (user `deleted`, a script)
  refetches the lists only, never the removed resource. Errors of a problem answer land on their fields through
  `problemFieldErrors` (`alert-form.ts`, shared with the alert form); the dialogs use A2's `FieldShell`.
- **`/alerts/users`** (`?status=&q=`: `q` = the API's id PREFIX, both sent): id + display name (→ its page), status
  (the spec has no pause source: status only), usage against the three EFFECTIVE limits (`UsageBar`, "· default" when
  the limit is the account default; `limitRows` / `limitSource` own | default | none), last fired; row actions Pause /
  Resume / Delete (each `ConfirmAction`: `alertUserConfirmWords` names `usage.active_alerts`), Edit. "Add end user" /
  Edit = `AlertUserEditDialog` (Edit: PATCH of every field it shows, an empty limit = null = the account default; Add:
  only the fields filled in, since the id may exist — `toAlertUserBody(state, { create })`).
  "Bulk upsert" = `AlertUserBatchDialog`: paste JSON (list or `{ items }`) or CSV with a header (`BATCH_CSV_COLUMNS`;
  empty cell = not set, `null` = null) or read a file; `parseAlertUserBatch` checks every item with zod
  (`alertUserBatchItemSchema`) and repeated ids; the preview shows the first 10 problems and how many ≤ 500 requests;
  an unclosed quote is refused; Send only when clean (parsed after typing: `useDeferredValue`); per-item results through A2's `BatchResultsView` (its `BatchItemResult` type takes both batches).
  A delete shows `AlertUserDeleteResult` (`deleteResultText`); a `deleting` end user stays listed with that status.
  "End-user defaults" panel (`alert-user-defaults.tsx`, anchor `#defaults`, linked from `/account`): PATCH of the
  changed fields only (`toDefaultsBody`; null = no limit).
- **`/alerts/users/$externalUserId`**: profile + metadata (`JsonTree`), each limit's own value vs the effective one and
  where it comes from (`limitOriginText`), usage bars, the end user's alerts (`listAlerts?external_user_id=`, the alerts
  list with its row / bulk actions; `AlertsListView scope="end-user"`: no account quota line, "This end user has no
  alerts.") and events (`listAlertEvents?external_user_id=`, newest first via `useEventList`).
- **Alert form**: the end-user field is `AlertUserPicker` (free text + a `<datalist>` of existing ids by prefix:
  `useAlertUserOptions`, one `listAlertUsers?q=&limit=20` page once typing rests 300 ms; idle while the field is empty). `/alerts/new` also reads
  `?script=&version=` (a `script` alert of that version id) and `?template=` (an `indicator` alert of that template):
  `prefilledForm(type, symbol, { template, version })`, `newAlertDescription`.
- **The form's pickers** (A4 handed over second, so it owns them; `alert-form-pickers.tsx`, data from
  `useAlertFormPickers`): **webhooks** = a checklist of the account's webhooks (every page; URL / description,
  kind · preset; a disabled one can be picked and says so; at most 10; an id the account does not list stays as a
  removable chip) with "New webhook…" = A3's `WebhookEditorDialog` inline (secret shown once, then the new id is
  picked); **script version** (`script` alerts only, so no request otherwise) = a script (`?script=`, else the one whose
  latest version the form holds), then one of its COMPILED versions (a version id not listed is kept and named); the
  picked version's declared inputs become fields that write `condition.inputs` JSON (`withInput`; empty = the default).
  Create, Check and a condition-changing PATCH validate the exact root and producer manifests, Alert IDs, external input
  keys and plot slots; a missing/failed manifest never means an empty catalog. Load versions only by the chosen or
  already-known parent; keep an opaque saved version visible until its parent is identified, never substitute latest.
  Settings-only PATCHes do not need script metadata. Price movement, Volume and New high/low are unfiltered structured
  Indicator presets; reopen a preset only by exact comparator re-encoding (always daily for New high/low). The local
  `alert-editor-indicator-presets.fixtures.json` is byte-identical to the producer proof in `shared/alerts/` of the product checkout.
- **`/alerts/scripts`** (`?tab=templates`): scripts (name + description, versions of 20, the latest version's status and
  diagnostics, updated) and "Upload script" (`ScriptUploadDialog`: name, description, source as text or file; a source
  above 204 800 characters is refused before anything is sent, `sourceProblem`; a compile error is still an upload; a 429
  = another compile of the account is running). Templates tab = `TemplateListView` (key, version, fidelity with
  `FIDELITY_MEANING`, inputs with defaults and bounds, source; "Use template" → `/alerts/new?type=indicator&template=`).
- **`/alerts/scripts/$id`** (`?version=`): versions newest first; the picked version's status, compiler, SHA-256, id,
  declared inputs (`manifestInputs` reads the free `manifest` through guards: chartlang's `inputs` =
  `{ name: { kind, defaultValue, title?, min?, max?, options? } }`), **"Alert condition ids" = `ScriptVersion.alert_ids`:
  the ids `condition.alert_ids` can name (its `defineAlertCondition` ids and `alert()` call sites), NOT the alerts using
  the version** — the contract has no way to list those (no `listAlerts` filter by script); diagnostics linking
  `#script-L<n>`; the source as one anchored row per line (`ScriptSourceView`, marked lines with a caret under the
  column; the box scrolls sideways, never the page). "Create alert from this version" (an `ok` version only) →
  `/alerts/new?type=script&script=&version=`; "Upload new version" (the button says "20 of 20 versions — limit reached");
  Delete confirmed; a 409 → `ScriptDeleteConflict`: the API's `detail` with every `alt_…` id it names linked
  (`alertIdsInDetail`; the API names ≤ 5 and "and more").
- **Entry points on ticker pages** (`create-alert-button.tsx`, `AlertEntryPoints`): overview (price types + a stock's
  `fundamental_metric`, in the overview's `PageHeader`), calls list + call page (`earnings_call`, `earnings_call_keyword`,
  `earnings_results`, `event_countdown`), news (`news`, `news_keyword`), filings (`filing`, `filing_keyword`), dividends
  (`dividend`): "Create alert" (one type = a link, several = a menu) → `/alerts/new?type=&symbol=`, and "N alerts on X" →
  `/alerts?symbol=X` (N = one `listAlerts?symbol=&limit=100` page, "100+" when `has_more`; `useSymbolAlertCount`, cached
  5 min). `entryTypesFor`: nothing when the instrument's `datasets` lacks `alerts`; a non-stock keeps
  `NON_STOCK_ALERT_TYPES` only (the spec: an ETF takes `dividend`, `event_countdown`, `filing*` and the instrument types,
  and refuses `earnings_call*`, `earnings_results`, `fundamental_metric`, `news*`) — an ETF's news page has none. Hidden
  without a key or the alerts plan (`plansAlerts`, now in `src/lib/alerts/labels.ts`; `route.tsx` re-exports it).
- Tests: `src/lib/api/alert-users-requests.test.ts` (paths incl. the encoded id, methods, verbs, 204 / 409),
  `src/lib/alerts/{alert-users,scripts}.test.ts`, `src/routes/-tests/{alert-users-pages,scripts-pages,alert-entry-points}.test.tsx`.
  Fixtures appended to `src/lib/alerts/alerts-fixtures.ts` (the spec's `smoke-a` / defaults / `createScript` examples,
  `ODD_USER_ID`).

### Insiders & Politicians (backend `tasks/2-politician-trades-and-insider-portfolios` task 7, Data API 19.7.0)

- **Sidebar group "Insiders & Politicians"** (`NAV_GROUPS`, between Securities and Filings, `defaultOpen`): Trades feed
  `/insider-politician-trades`, Insiders `/insiders`, Politicians `/politicians`. Ticker tab "Politician trades"
  (`/$ticker/politician-trades`, dataset `politician_trades`) after "Insider trades". `API_FAMILIES` Ownership holds
  `/v1/insiders`, `/v1/politicians`, `/v1/politician-trades`; the `/status` family `politician_trades` is labelled in
  `api-status.tsx`.
- **Trades feed** (`src/routes/insider-politician-trades.tsx`, `src/lib/trades/{feed,feed-search,use-trades-feed}.ts`): tabs All /
  Insiders / Politicians (`?tab=`), `?company=` (tickers / CIKs), `?side=` (buy / sell; partial sale and exchange on the Politicians
  tab), `?chamber=`. Each source is read by its own cursor (`useV2InsiderTradesInfinite({ feed: true })` = `listInsiderTrades` without
  a filter, `usePoliticianTradesInfinite`); `mergeFeed` sorts the loaded rows by filed day (an insider's instant, a politician row
  after the insiders of its day) and hides rows older than the oldest day a source with more pages has read (the note under the
  count says how many wait for the next "Load more"). Insider rows carry the issuer CIK only (no ticker on `InsiderTrade`).
- **Live**: `src/lib/live/use-live-trades.ts` joins the tab's one `/v1/stream` socket twice (`insider-trades.live`,
  `politician-trades.live`; frames and subscribe builders in `ws-frames.ts`), rows newest first, one per kind + id, `onResubscribed`
  refetches the lists (no replay). On by default where the plan reaches the stream (`useLiveDefault`, PRO); below it there is no
  Live switch and no socket (`?live=true` does not open one). A stop (`forbidden_tier`, `channel_unavailable`, `not_found`,
  `ambiguous_name`, 4029 …) turns the switch off and says why (`LiveStopNotice`).
- **Directories**: `/politicians` (`?q=` ≥ 2 characters, `?chamber=&party=&state=`, in office) and `/insiders` (`?q=`, `?role=`,
  `?active=`, `?kind=`); "Best timing" (`?ranking=best`) sorts `-excess_m3_filed` with `min_trades=5` and adds the ranking column
  (`RankingCell`: value + trades behind it). Sorts: `src/lib/trades/sorts.ts` (checked against the spec's enums).
- **Person pages**: `/politicians/$politician` (tabs Performance · Allocation `?asof=` · Trade history) and `/insiders/$owner`
  (Allocation `?asof=` · Trade history · Changes `?change=` · Performance · Positions · Sale notices). The param is an id or a
  name: `meta.resolved` of the profile replaces the URL with the canonical id; a 409 `ambiguous_name` shows the candidates
  (`ApiRequestError.candidates`, `PersonResolutionState`), each a link. Sub-reads wait for the profile and use its id. Estimated
  views (politicians) say "Estimated from disclosed ranges" with the API's `method`. The returns columns (`returns-cells.tsx`) show
  one horizon at a time (1M / 3M / 6M / 1Y): from the trade date, from the filing date and vs SPY; green is a good outcome (a
  falling price after a SALE), "—" for rows without `returns_after` (insider codes other than P / S).
- **Person links**: `TraderLink` (`src/components/people/trader-link.tsx`) → `/insiders/$owner` / `/politicians/$politician` for
  the ticker's Insider trades tab (trades + holdings), the insider position views and source dialog, the Form 144 seller; 13D / 13G
  holders and 13F managers keep `SecurityLink` → `/sec/$cik`; speakers keep `PersonLink`. The filer page shows an "Insider
  profile →" banner when `getInsider` answers (not asked for 13F managers).
- **Alerts**: `politician_trade` (condition `politicians`, `sides`, `owners`, `amount_gte`, `ciks` / `symbols`): type label,
  picker row (Market events), subject kinds (exchange-traded; the resolver has no such context, so it resolves under `insider_trade`),
  Create-alert entry point on the person pages and the ticker tab (`ENTRY_TYPES.politicians`).
- Tests: `src/routes/-tests/people-trades-pages.test.tsx`, `src/lib/trades/*.test.ts(x)`, `src/lib/live/use-live-trades.test.tsx`.
  For insiders "buy" is `kind=purchase` and "sell" `kind=sale` (REST `kind=` and the socket's `kind: [..]`): no grant,
  exercise or gift.

### Reference (O7 group 7: catalog, companies, status)

- **`/catalog`** (`src/routes/catalog.tsx`, `BROWSE_NAV` "Catalog"): tabs Metrics | Sections | Forms | Event types |
  Document kinds | Mapping rules | Exchanges | Sectors | KPIs | Alert types | News kinds | Halt reasons | Dividend types | 8-K items | Form 4 codes (+ Macro series) = the `/v1/catalog/*` operations (Exchanges: name + MIC,
  company / instrument counts, links to `/instruments?exchange=`; Sectors: one row per industry — industry, its sector with
  the sector's count, the industry's company count (`sectorIndustryRows`) —, a Sector picker (`?sector=`, filtered in the page), the text
  filter searches industry and sector; both Data API 11.2; KPIs: `/v1/catalog/kpis` — sector, KPI + key, unit, period kinds — with a Sector picker of the KPI catalog's own sector keys, `?sector=` filtered in the page, Data API 12.1) (free, 1 credit a page; hooks
  `useMetricCatalogInfinite` … `useMappingRulesInfinite`, each `enabled` only while its tab is open). The open tab loads
  all its pages (`useAutoLoadPages`, 200 a page: metrics 2, mapping rules 5) because the API has no text filter: `?q=`
  (`DebouncedInput`) filters the loaded rows (`filterCatalogRows` in `src/lib/reference/catalog.ts`: a `q` equal to a
  row's id keeps exactly that row, else every word must match). API filters in the URL: `?statement=` (metrics, mapping
  rules), `?form=` (sections), `?metric=` (mapping rules → `metric_id`, set by a metric row's "Mapping rules" link, a
  chip clears it); a form row links its sections. A mapping rule's `rule` is free JSON (`SecJson`): `mappingRuleView`
  reads kind, concept (`taxonomy:alias (role)`) or formula, parent and sign defensively. Export per tab. The count
  ("12 of 342 metrics", `catalog-count`) sits in the table toolbar (`toolbarMeta`); the Metrics description column is
  `min-w-[28rem]` (≤ 2 lines at 1440 px) and "Mapping rules" a quiet row action (`ROW_ACTION_REVEAL_CLASS`); the metric
  chip is the `FilterBar`'s trailing item.
- **Alert reference catalogs (13.0; 15.5 adds two)**: the six status-aware POST server functions call the matching `/v1/catalog/{alert-types,news-kinds,halt-reasons,dividend-types,form-8k-items,form4-transaction-codes}` GETs. `use*CatalogInfinite` uses the same one-hour reference query cache for pages, labels and alert pickers; each consumer follows every cursor page while enabled and stops on a failed page. The four `/catalog` tabs support the common q filter/export; news vocabulary adds schema-validated `?group=kind|topic|development_topic`, filtered locally over the complete cache. Alert rows show subject kinds/assets/ETF support, coverage, required fields, minimum plan and per-event plans, linking the form and selected webhook payload. The alert catalog fixture is contract-derived for all 23 types (not a live capture); the other captured fixtures pin 30 news rows, 35 halt reasons and 4 dividend types; the ETF entry-point test compares the runtime catalog's `subjects.etf`.
- **Catalog labels**: `src/lib/reference/catalog-labels.ts` provides the news kind/topic/development-topic names, dividend type names and halt reason names. News identities include both group and value (`other` occurs twice). Code values stay synchronous in URL validation through generated `NEWS_FILTER_VALUES`; asynchronous catalog loading/failure always leaves raw codes visible. News/dividend pure views receive optional label functions from connected containers. The alert form's catalogued enum fields (`CATALOG_CONDITION_FIELDS` in `alert-form-pickers.tsx`: halt `reason_codes`, `dividend_types`, filing `items`, insider_trade `codes`) are one `CatalogConditionPicker` each, naming the schema enum codes through the same cache (`useHaltReasonNames`, `useDividendTypeNames`, `useFilingItemNames`, `useInsiderTransactionCodeNames`); a new catalogued field joins that list, never a free-text box. No covered hand-written news/dividend label map remains.
- **SSR reference URL defaults**: Unknown webhook types explicitly use the first generated alert type. A raw invalid catalog group remains Every group; only when its tab is also missing/invalid does normalization add the first catalog tab explicitly. Missing/valid values retain their existing behavior, as do unrelated query values and client fragments. This avoids queryless redirect targets that the hosting edge can repopulate from the incoming query. `pnpm run test:ssr:webhooks` exercises the actual production entry over loopback HTTP after build, including redirect-once completion and all 23 valid types. No global redirect behavior or generated contract bodies are changed.
- **Metric catalog links**: `MetricCatalogLink` (`src/components/reference/metric-catalog-link.tsx`, a book icon,
  click never opens the row chart) beside every financial metric label → `/catalog?q=<metric_id>`; only for ids of the
  catalog's families (`isCatalogMetricId`: `is_ | bs_ | cfs_ | ratio_ | growth_ | cagr_ | seg_`), so an as-reported
  concept gets none. Wired in `financials-flat-table.tsx`, `financials-presentation-table.tsx`,
  `financial-metrics-table.tsx` (`MetricsTableRow.metricId`, set by ratios / growth / CAGR; ratios link from the metric
  column), `segmented-financials-table.tsx`, `segments-detailed.tsx`.
- **`/instruments` Companies tab** (`?view=companies`): `GET /v1/companies` (`useCompaniesInfinite`, `CompaniesList`
  in `src/components/reference/companies-list.tsx`) with the page's search, exchange and sort (`symbol` → `ticker`)
  plus `?sector=` (a plain string in the URL; choices = `GET /v1/catalog/sectors`, every page, asked only on that tab;
  `sectorFilter` sends it only when that list names it — an unknown value = no filter — and a sector in the URL holds the
  companies request until the list is in, so no unfiltered page shows first); logo
  + ticker → `/$ticker`, name, exchange, sector, fiscal year end (`MM-DD` → "Sep 30"; served on the rows since 2026-11-22 — it was null everywhere before,
  "—" when null), CIK → `/sec/$cik`. Each tab's list is its own component, so only the open tab's request runs.
- **Status widget** (`src/components/reference/api-status.tsx`): `/account` shows `AccountStatusCards` = two stacked
  `Section`s (ui-redesign task 12; the overall badge and the plan / policy badges in their actions): the API status
  (`GET /status`, `useApiStatus`: the families as a table with 7 / 30 / 90-day uptime,
  the coverage universe, the docs groups with uptime and p50 / p95 buckets behind a disclosure) and the licensing
  (`GET /status/licensing`, `useApiLicensing`: the caller's plan's rights with the policy's notes, the resale rule,
  "Draft" while `counsel_signed_off` is false, the `internal_use` note, routes per family the plan reaches through `planReaches` (FREE's exclusions included); a `payg` account reads the LITE column and ranks as LITE). The sidebar's Help
  block has `ApiStatusDot` beside "API status". Its colour and the account card’s overall badge share the public status Worker’s
  `/api/snapshot.overall_status`, polled every minute without a key. Failed or missing snapshots show grey. Both operations need no key and cost nothing. `/status` and `/licensing`
  stay 301 redirects; `/health` has no view (reason in the coverage table).
- **Fiscal periods**: the stock overview has a "Fiscal periods" `Section` (`fiscal-periods-card.tsx`; the toolbar says "newest of N" while only the newest 8 are shown) when the instrument
  has the `fiscal_periods` dataset — `useCompanyFiscalPeriods` (the filings list's request, every page), newest 8 +
  "Show all" (Export = the shown rows), the latest fiscal year end = the newest Q4's period end.
- **Dividends** (`?from=&to=&sort=`): the ex-date range as `ex_date.gte` / `.lte` (a swapped range is ordered), sort
  ex-date / pay date either way, a Type column (`dividend_type` codes named through the cached dividend catalog, raw code while loading/on failure or for an unknown code). Each amount is
  in the currency the payment was declared in (`Dividend.currency`, ENB: CAD); null prints the bare number, never `$`
  (`dividendCurrency`). The history chart sums ONE currency at a time: `dividendHistory` requires the currency, and a
  switch appears when the loaded payments have more than one (a stated currency first). In the unstated group, a period with multiple payments shows a gap, never a sum. Live only after Data API 20.5.0:
  an older API sends no `currency`, so every amount would lose its symbol. **Market holidays** (`?from=&to=`): a day range inside the Upcoming / Past
  tab (`holidaysRequest`: it narrows the tab, never leaves it).
- Tests: `src/routes/-tests/reference-pages.test.tsx`, `src/lib/reference/catalog.test.ts`; fixtures
  `src/lib/reference/reference-fixtures.ts` (tests only).

### UI Components (`src/components/ui/`)

Base UI components built on `@base-ui/react` primitives with `class-variance-authority` for variants. Uses `cn()` utility from `src/lib/utils.ts` (clsx + tailwind-merge).

- **Pickers (owner, 2026-11-24)**: never a native `<select>`, never a `Select` primitive (`ui/select.tsx` is deleted). Every
  single choice is `DropdownSelect` (`src/components/ui/dropdown-select.tsx`: a `DropdownMenu` of radio items; `options`
  and / or labelled `groups`, `placeholder`, `label` = trigger text override, `size` default 32 px / `sm` 28 px, ≥ 36 px
  below 640 px, `id` for a `<label htmlFor>` / `FilterField`, `aria-label`, `disabled`, `onOpenChange`, `children` =
  extra menu lines, `name` = a hidden input for a `<form>`; choosing the shown value again calls nothing); several
  choices are `DropdownMultiSelect` (checkbox items, the menu stays open). `FilterSelect` wraps it. A trigger named by
  `aria-label` or a `<label htmlFor>` keeps the shown value as its accessible description (`aria-describedby` → the
  value span: "Statement, button, Balance Sheet"). The chevron sits
  INSIDE the trigger: `inline-flex justify-between` with `px-2.5`, the label `min-w-0 truncate`, the chevron `shrink-0`
  (`DROPDOWN_SELECT_TRIGGER_CLASS`) — a width class on the trigger narrows the label, never pushes the chevron out.
  Tests drive it as `button` → `menuitemradio` / `menuitemcheckbox` (`dropdown-select.test.tsx`);
  `no-native-select.test.ts` fails on a `<select` element (JSX or `createElement`) or an import of a select primitive
  (`ui/select`, `@base-ui/react/select`, `Select` from the `@base-ui/react` barrel) in `src`.
- **`TokenInput`** (`src/components/ui/token-input.tsx`, ui-redesign task 13): a one-line chip input whose value in and
  out is a separator-joined TEXT (`separators` `commas-and-spaces` | `commas`, `joiner`); comma / space / Enter / paste
  make chips ("Remove X" buttons), Backspace in an empty draft removes the last one, the uncommitted draft is part of the
  value. `splitTokens` / `joinTokens`; tested in `token-input.test.tsx`.

### Design tokens (`src/styles.css`, ui-redesign task 1)

- **Colour**: one leaf-green accent on green-tinted neutrals, light and dark, as `oklch()` with the design hex in a
  comment; shadcn variable names (`--primary` #1C7430 / #4DB866, `--muted-foreground` #5A6661 / #9AA69F, …) plus
  `--brand` (#218635 / #4DB866: the mark, the active tab underline, the GET chip) and `--warn` (#9A5B00 / #E0A23A:
  credits charged, partial coverage) as `bg-brand` / `text-warn`. Text and muted text ≥ 4.5:1 in both themes.
  `HIGHLIGHT_GREEN` (`use-html-document-processing.ts`) is the light `--brand` as a literal (the framed `srcDoc` has no
  CSS variables): change both together. `--series-*` / `--chart-*` are the chart slots, unchanged.
- **Fonts**: IBM Plex Sans (variable, `font-sans`) and IBM Plex Mono 400 / 500 (`font-mono`, only for request paths,
  ids, accession numbers and code). Plex's figures are tabular; `table` sets `tabular-nums` anyway.
- **Type scale** (the only sizes pages use): page title `text-xl` (`PageHeader`), instrument symbol `text-2xl`,
  section title `text-section` (15 / 22, 600; `CardTitle`), prose / descriptions / form labels `text-sm` (14 / 22),
  data `text-data` (13 / 20, the `body` default: tables, lists, controls, menu items), small `text-xs` (12 / 16: meta
  lines, table headers, badges). No primitive pins `text-xs/relaxed` any more.
- **Shape / density**: `--radius` 0.5rem; `Button` 32 px (`sm` 28, `lg` 36), `Input` / `DropdownSelect` trigger 32 px, table
  rows 36 px with `px-3` cells and a muted `text-xs` header, `Badge` 20 px `text-xs`; below 640 px buttons, inputs,
  picker triggers and tab triggers are ≥ 36 px (`max-sm:min-h-9`). `Card`: 1 px border, no shadow, `p-4` / `sm:p-5`,
  `variant="plain"` = the header typography without border, padding or fill.
- **Focus / motion**: ONE focus style, an unlayered `:focus-visible` outline (2 px solid `--primary`, offset 2 px) on
  links, buttons, inputs, tabs, tab panels and the button-like roles — it beats `outline-none`, so the primitives carry
  no `focus-visible:ring-*` (an input-group draws its own ring; menu items / options show their highlight fill).
  `prefers-reduced-motion: reduce` cuts animations and transitions to 0.01 ms. The hover-opacity rule skips tabs.

### Environment

- `INVINITE_DATA_API_KEY`: local dev only (gitignored `.env`, read by `vite dev` as the REST fallback when no key is
  entered in the UI; a build ignores it). Owner decision 2026-12-01: the owner's enterprise key exists only locally —
  never set it in Netlify or any hosted environment.
- `INVINITE_DATA_API_URL`: API base URL (defaults to https://api.data.invinite.com)

Validated with `@t3-oss/env-core` in `src/lib/env.ts`.

The app origin is NOT an env var: `src/lib/app-url.ts` (`INVINITE_APP_URL` = `https://data.invinite.com`, `dataApiDashboardUrl`, `docsUrl`) is a plain constant because `env.ts` reads `process.env` and is server-only, while its links render in the browser. A Data API account (keys, usage, credits, invoices) lives in the Invinite Data app (`/`, `/keys`, `/usage`, `/billing`; docs at `/docs`) — this explorer's `/account` (O5) only reads `/v1/me` + `/v1/me/usage`; keys, invoices and plan changes link there (the account page, the key fields' "No key yet?" line).

## Code Style

- 4-space indentation, double quotes, semicolons (via @stylistic/eslint-plugin)
- Import sorting via eslint-plugin-perfectionist (recommended-natural)
- React Compiler enabled (`react-compiler/react-compiler: error`)
- Blank lines required before most statements (const, let, if, return, etc.)
- Path alias: `@/*` maps to `./src/*`

## Data contract ownership

Adopting a bundle: copy the API's `reference/` files of ONE commit over the pins in the repo root, then run
`node scripts/sync-alert-subject-api.mjs file://<bundle>/reference/openapi.json` (the published export, not the
script's default), `node scripts/sync-filing-selector.mjs <bundle>/reference/filing-form-selection.json`,
`pnpm generate:api`; update `FINANCIAL_CONTRACT_PIN`, the counts in `operations.test.ts` / `coverage.test.ts` and the
coverage table. Run the generators twice: the second run changes nothing. Generated files are never formatted.

### Official CAGR explanations (Data API 14.1)

CAGR response, calculation and expansion types derive from the official root `schema.d.ts`, generated from the
matched published API 14.1 OpenAPI/SDK pair. The former isolated 55f88b72/8f candidate projection is retired;
it is not a release pin. `getV2Cagr` uses the ordinary authenticated, recorded API client. Runtime expansion is
enabled only when generated `OPERATIONS.listCagr.sdk.params` owns `expand` (present in 14.1); an unsupported
explicit expansion is rejected before a request. This keeps the established behavior without a second contract.

The CAGR pivot retains fiscal anchors/horizons and the union of facts/outcomes. Its optional shared table cell
renderer uses a focusable Base UI popover for raw endpoint values/units and reasons without fetching sources.
Legacy numbers retain unknown explanations; unavailable outcomes remain numeric gaps. CAGR alone passes
`connectNulls=false` to the shared chart dialog; other pages keep interpolation behavior. Source fact IDs are IDs,
not invented links. Expanded/unexpanded query keys and cursors stay separate; ordinary API errors remain page states.

### 13F period ranges (Data API 15.4)

Backend `tasks/13f-history-and-ranges/` task 4 (15.4.0, see the pin). The four 13F
operations take `period_end.gte` / `.lte` (calendar quarter ends, ≤ 40 quarters, 13F managers only; misuse is a 400
`invalid_parameter`): rows of every quarter, newest first, each row's quarter in `as_of` (changes `as_of` /
`prior_as_of`), and `meta.periods` (`V2MetaPeriod` / `V2MetaPeriodPair`, availability `complete`, `complete_empty`,
`partial`, `pending`, `excluded`, `quarter_unavailable`). URL state `?from=<quarter end>&to=<quarter end>` (`to`
absent = the latest due quarter, nothing sent), read by `quarterRangeOf` (`src/lib/sec/source.ts`: quarter ends only,
a swapped pair put in order, the newest 40 kept; a `to` that is no quarter end reads open and a cut range says so in its
`notice`, a `from` that is no quarter end shows one quarter with `quarterRangeIgnored`'s note — `data-testid="range-notice"`
on both pages, never a silent fallback); old `?period=` URLs keep their one quarter. The mode select's patch
(`quarterModePatch`) clears `?period=` (and Holders' `?prior=`) when it turns a range on, and the hooks' query keys name
only what is sent (`sentDay`). Holders: a "Quarters"
select (One quarter / Quarter range) on the 13F and changes tabs only (the overview, N-PORT and issuer files have no
range); the 13F range shows no share pie (it would add quarters up) and a "Changes" cell per holder opening that
manager's change history in this security (`?tab=changes&filer=<cik>` + the same range: ONE call); with a range the
changes tab follows one manager (the first of `?filer=`, said under the bar) and hides "Compared with". `/sec/$cik`:
the portfolio's "Quarters" select and "Load the last year" (a range of four quarters); the range portfolio adds the
row's quarter end and its own EDGAR filing (`RANGE_PORTFOLIO_COLUMNS`), the position changes follow the same range.
Every quarter (pair) that is not complete gets its own notice (`QuarterRangeNotices` in `sec-readiness-notice.tsx` on
`periodNotices` / `periodPairNotices` of `readiness.ts`, read by `rangePeriodsOf` without a cast; `SecListFrame` and
`SecPortfolioView` render it): never a blank gap; a pair with an unavailable, pending or excluded side is "comparison
unavailable" and names no buys or sells, a partial side "comparison may be incomplete". A range page can hold fewer
rows than asked while `has_more` is true: "Load more" follows the cursor. Hooks take `range` (`QuarterRange`,
`queries.ts`: it replaces `periodEnd` / `priorPeriodEnd`, its own query-key part); server functions send
`period_end.gte` / `.lte` and refuse a range with `periodEnd` / `priorPeriodEnd`, another source or several filers.
Fixtures `V2_HOLDERS_13F_RANGE`, `V2_FILER_HOLDINGS_RANGE`, `V2_HOLDER_CHANGES_RANGE`; tests `sec-v2-pages`, `sec-filer`,
`source.test.ts`; browser replay: backend `tasks/13f-history-and-ranges/evidence/4-*`.

### Research coverage (Data API 14.2)

Coverage and overview sections use `V2MetaCoverage` and `V2HolderSection` from the root generated schema. The
optional `latest_processed_filing_date` supports older responses that omit it. The published SDK contract has
150 operations and SHA-256 `2e7a5d195c44f5dcd28627d5a4fe5f270679889927b90692183aa5c71d8138b3`.

Research holders, manager portfolios and Changes suppress the old unproven `through` boundary at their view
boundary. The latest processed filing date is labelled separately, including on complete data, and never inferred
from the reporting quarter, snapshot pin or legacy `through`. Each query combines its loaded pages conservatively:
pagination end cannot erase an earlier partial state. The same coverage drives the warning, toolbar and empty
state. Overview dates stay in the answered 13F section; N-PORT/issuer reasons and unrelated genuine-through
boundaries retain their meaning. Rendering performs no new requests. The fixture tests cover the notices, paging
and empty states. Task 8 tracks live acceptance.

### Segments and sections (Data API 13.2)

The dashboard pins `reference/openapi.json` and `reference/sdk-contract.json` from the published `data-sdk-v13.2.0`
tag (`ca7f0dae1c38279ae3f50fe7a5debe7d4fa2f40f`). The reference describes 152 HTTP operations and the WebSocket.
`generate:api` checks that both files come from the same reference bundle.

`src/lib/financials/segment-metrics.ts` is the picker/type vocabulary (12 IDs). `segmentIds` becomes the API's
comma-list `segment_id`; `followLinks` becomes `follow_links`, and both participate in each list hook's cache key.
Assets/goodwill allow only quarterly/annual; stale TTM/YTD URLs are normalized before requesting data. Other metric
families retain their period options. `?followLinks=true` is opt-in and cleared by Reset filters.

Standard continues to call only `listSegments`. It does not infer roles from names or fetch PRO reconciliation
data. Detailed groups only authoritative `member_role=reconciling` rows apart, exposes false vs unknown
`reconciles_to_total`, and retains the complete matched-period proof with original/restating filing actions.
Neither view invents a total. Currency comes from the row; it also labels the summary chart.

Owner-approved `source_member` / `source_row_id` (2026-11-27) exist only with `follow_links=true`. A copy's target
dimensions do not replace its source identity: `segmentLines` keys series by metric, target, source member and
currency, de-duplicates repeated page facts by source row + target, and preserves conflicting same-period records
as separate lines. It never sums merge components or hides a filed zero. Detailed uses that fact identity for
row keys and de-duplication. Links prove their listed comparative periods, not numerical equivalence throughout
history. Split links are described without following their rows. The chart URL accepts complete source and target
keys and preserves unambiguous legacy bookmarks with linked history off.

`DocumentSectionsView` distinguishes pending (the existing preparation notice/poll) from complete
`meta.coverage.reason=no_legacy_outline`: the version is known, with no item outline available, not a missing
filing. No new request or extraction is started by this view.

Focused evidence: `src/lib/financials/segments.test.ts`, `src/routes/-tests/segments-extended.test.tsx`,
`src/lib/api/segments-server.test.ts`, existing financials query/page and filing-detail tests. Verify section readiness against a
freshly projected version during deployment.

SDK generation/packaging/publication and API/MCP reference export belong to
`invinite-data-api`; CLI command/reference export belongs to `invinite-data-cli`.
This example dashboard retains its UI, server-side API consumption and
`generate:api` frontend type projection. Its `openapi.json` is a pinned consumer
artifact: adopt `reference/openapi.json`, `reference/sdk-contract.json`, and `reference/alert-field-manifest.json` from the same versioned API reference bundle,
then regenerate its local types and run mocked tests. Candidate pins stay separate until the API cutover. No SDK generator or source
introspection of sibling checkouts belongs here. An ownership-only SDK move does
not require a dashboard spec refresh or runtime deployment.

## Operation coverage

Operation → the page that shows it (backend `tasks/data-api-dashboard` O7, requirement 7): every operation the dashboard
calls, with its page. Created by O7 group 1 from `server-functions.ts` at `ab8a89c` (62 + task 5's `getMe`,
`getMyUsage`, `getIpo` = 65) plus group 1's rows (`listPeople`, `getPerson`; `listParticipants?person=`) and group 4's (`listFactPlaces`; `getFact` and
`listSegmentsDetailed` were called with no view before), group 7's (the six catalogs, `listCompanies`, `statusGet`, `statusLicensing`;
`healthGet` with its reason), group 6's (`getInsiderTrade`, `getOffering`, `listFilerHoldingChanges`); group 5 adds no operation, it widens five rows (`listKpis`,
`searchTranscripts`, `getEventComparison`, `listInvestorDocuments`, `getInvestorDocument`). Every O7
group appended its rows, the alerts tasklist its 36 (30 alert / webhook + 6 script operations); an operation
with no view states why here. Data API 11.2 (backend financialdatasets-parity 1-exposure task 4) adds four rows
(`listInsiderHoldings`, `listFinancialVintages`, `listExchangeCatalog`, `listSectorCatalog`); Data API 11.5 (ownership forms) two
(`listBeneficialOwnershipFilings`, `listInsiderSaleNotices`); Data API 12.1 (earnings extraction) three (`listNonGaapMetrics`,
`listKpiSeries`, `listKpiCatalog`); Data API 12.2 (SEC bulk data, backend sec-bulk-downloads task 8) six
(`listBulkFiles`, `getBulkFileDownload`, `createBulkExport`, `listBulkExports`, `getBulkExport`, `getBulkExportDownload`). Data API 14.1 adds `listFinancialFilings`; the debt-schedules candidate `listDebtSchedules`. Data API 20.0 (backend politician-trades-and-insider-portfolios) ten (`listPoliticians`, `getPolitician`, `listPoliticianTrades`, `getPoliticianPortfolio`, `getPoliticianPerformance`, `listInsiders`, `getInsider`, `getInsiderPortfolio`, `listInsiderPortfolioChanges`, `getInsiderPerformance`). **Coverage inventory (Data API 20.0 candidate, 183 rows incl. `streamEvents`; 15.4.0 had 161)**, one per operation ID in `openapi.json`. This includes the 160 HTTP operations of `operations.gen.ts` (three Positions operations added to 15.2.0) and the WebSocket `streamEvents` (`WS /v1/stream`, one
row naming its channels). `src/lib/api/coverage.test.ts` parses this table against `openapi.json` and fails on a
missing, duplicate or unknown id: a new operation of the spec needs its row (page or reason) here.

| Operation | Request | Page |
|-----------|---------|------|
| `listMacroSeries` | `GET /v1/macro/series` | /catalog?tab=macro |
| `listMacroInflation` | `GET /v1/macro/inflation` | /us-macro/inflation |
| `getMacroInflationSnapshot` | `GET /v1/macro/inflation/snapshot` | /us-macro/inflation |
| `listMacroGdp` | `GET /v1/macro/gdp` | /us-macro/gdp |
| `getMacroGdpSnapshot` | `GET /v1/macro/gdp/snapshot` | /us-macro/gdp |
| `listMacroLabor` | `GET /v1/macro/labor` | /us-macro/labor |
| `getMacroLaborSnapshot` | `GET /v1/macro/labor/snapshot` | /us-macro/labor |
| `listTreasuryYieldCurves` | `GET /v1/macro/yield-curve` | /us-macro/yield-curve |
| `getTreasuryYieldCurveSnapshot` | `GET /v1/macro/yield-curve/snapshot` | /us-macro/yield-curve |
| `getAsReportedFinancials` | `GET /v1/financials/as-reported` | `/$ticker/financials?view=as-reported` (summary; a filed value opens "Filed values"; "Preliminary" badge on a period with `source.is_preliminary`, as on every statement view) |
| `getAsReportedFinancialsDetailed` | `GET /v1/financials/as-reported/detailed` | `/$ticker/financials?view=as-reported` (detailed) |
| `getAsReportedFinancialsPresentation` | `GET /v1/financials/as-reported/presentation` | `/$ticker/financials?view=as-reported` (presentation) |
| `getAudio` | `GET /v1/events/{event_id}/audio` | call page · player (on Play) |
| `getCompany` | `GET /v1/companies/{company}` | `/$ticker` (overview; `expand=coverage,former_tickers`: former tickers under Identifiers); `/$ticker/documents`; `/$ticker/news` |
| `getDocumentFigure` | `GET /v1/filings/{accession}/documents/{name}/figures/{block_id}` | SEC documents panel (`/$ticker/filings`, `/sec/$cik`) |
| `getDocumentVersion` | `GET /v1/filings/{accession}/documents/{name}` | SEC documents panel (`/$ticker/filings`, `/sec/$cik`); `/filings/$accession` reader (O7 group 3) |
| `getEvent` | `GET /v1/events/{event_id}` | call page; `/people/$personId` (one per loaded call) |
| `getEventComparison` | `GET /v1/events/{event_id}/comparison` | call page · Metrics & diff tab (`prior` picker, O7 group 5) |
| `getEventOutline` | `GET /v1/events/{event_id}/outline` | call page · Transcript tab (outline beside the text) |
| `getEventStats` | `GET /v1/events/{event_id}/stats` | call page · Metrics & diff tab |
| `listFinancialFilings` | `GET /v1/financials/filings` | `/$ticker/financials-standardized` and `/$ticker/financials-as-reported`: shared "From filing" stored-rendering inventory picker, including superseded renderings; scoped by company, basis, statement and period (Data API 14.1) |
| `listFinancialVintages` | `GET /v1/financials/vintages` | `/$ticker/financials?view=as-reported`: "Filed values" of a clicked filed value (summary: a dialog; detailed: a section of "Explain this number", on a click), the column's `period_end` / `period_start` (Data API 11.2) |
| `getFact` | `GET /v1/facts/{fact_id}` | `/$ticker/financials` Standardized · Detailed: a value opens "Explain this number" (O7 group 4) |
| `getFiler` | `GET /v1/filers/{cik}` | `/sec/$cik` (incl. `expand=former_tickers` in the lifecycle block); sidebar (filer context) |
| `getFiling` | `GET /v1/filings/{accession}` | SEC documents panel; `/$ticker/filings` (HTML dialog); `/filings/$accession` (header, Documents; Parties & relations = `expand=parties,relations`; O7 group 3); call page header (results filing / periodic report, O7 group 5) |
| `getFund` | `GET /v1/funds/{fund}` | `/$ticker` (fund overview; `expand=coverage`, advisers, website — O7 group 6) |
| `getInsiderTrade` | `GET /v1/insider-trades/{id}` | `/$ticker/insider-trades` (row detail, `?trade=`; O7 group 6) |
| `getInstrument` | `GET /v1/instruments/{symbol}` | `/$ticker` layout + overview; `/$ticker/filings`; `/$ticker/financials`; sidebar |
| `getInvestorDocument` | `GET /v1/investor-documents/{document_id}` | `/$ticker/documents`; call page · Documents tab (`expand=pages`) |
| `getIpo` | `GET /v1/ipos/{ipo_id}` | `/ipo-calendar` (row detail) |
| `getIpoFinancials` | `GET /v1/ipos/{ipo_id}/financials` | `/ipo-calendar` (offering detail, Financials tab) |
| `getLiveAudio` | `GET /v1/events/{event_id}/live-audio` | call page · player (live) |
| `getMe` | `GET /v1/me` | key gate (every page); `/account`; plan badges; `/$ticker/financials` statement views |
| `getMyUsage` | `GET /v1/me/usage` | `/account` |
| `getChangeApproval` | `GET /v1/me/change-approvals/{preview_id}` | `/approve/$previewId` (the change an AI assistant prepared; Data API 20.1) |
| `approveChange` | `POST /v1/me/change-approvals/{preview_id}:approve` | `/approve/$previewId` Approve (runs nothing: the assistant applies the change once) |
| `declineChange` | `POST /v1/me/change-approvals/{preview_id}:decline` | `/approve/$previewId` Decline, and "Withdraw the approval" |
| `getNewsItem` | `GET /v1/news/{id}` | `/$ticker/news` (item panel) |
| `getNewsText` | `GET /v1/news/{id}/text` | `/$ticker/news` (item panel) |
| `getOffering` | `GET /v1/offerings/{offering_id}` | `/offerings/$offeringId` (O7 group 6) |
| `getPerson` | `GET /v1/people/{person_id}` | `/people/$personId`; sidebar (person context) |
| `getPressRelease` | `GET /v1/events/{event_id}/press-release` | call page · Press release tab |
| `getPriceAttribution` | `GET /v1/events/{event_id}/price-attribution` | call page · Price moves tab + live player |
| `getProsody` | `GET /v1/events/{event_id}/prosody` | call page · Prosody tab |
| `getSlides` | `GET /v1/events/{event_id}/slides` | call page · Slides tab |
| `getStandardizedFinancials` | `GET /v1/financials/standardized` | `/$ticker/financials?view=standardized` (summary) |
| `getStandardizedFinancialsDetailed` | `GET /v1/financials/standardized/detailed` | `/$ticker/financials?view=standardized` (detailed) |
| `getStandardizedFinancialsPresentation` | `GET /v1/financials/standardized/presentation` | `/$ticker/financials?view=standardized` (presentation) |
| `getTranscript` | `GET /v1/events/{event_id}/transcript` | call page · Transcript tab + player (words) |
| `getTranscriptDiff` | `GET /v1/events/{event_id}/transcript-diff` | call page · Transcript tab (Compare) |
| `getTranscriptText` | `GET /v1/events/{event_id}/transcript-text` | call page · Transcript tab (Sections / Plain text) |
| `listAnnouncements` | `GET /v1/announcements` | `/$ticker/news` (item panel, by news item); `/$ticker/news?view=announcements` (Announcements tab, `?company=`) |
| `listDebtSchedules` | `GET /v1/financials/debt-schedules` | `/$ticker/financials?view=debt-schedules` (the company's window of published outcomes, `period` annual / quarterly; `accession=` for `?report=` when the loaded list lacks it — an empty answer is the filing's `unsupported` state with `meta.coverage.reason`) |
| `listCagr` | `GET /v1/metrics/cagr` | `/$ticker/financials?view=cagr` (date or filing, with calculation outcomes) |
| `listDividends` | `GET /v1/dividends` | `/$ticker/dividends` (O7 group 7: `?from=&to=` → `ex_date.gte` / `.lte`, `?sort=` ex-date / pay date) |
| `getDividendSummary` | `GET /v1/dividends/summary` | `/$ticker/dividends` (Summary section, `DividendSummaryView`: null = not proven, zero = verified, a lower-bound year count reads "At least N") |
| `listEvents` | `GET /v1/events` | `/`; `/earnings-calendar`; `/live-calls`; `/$ticker` (overview); `/$ticker/earnings-calls`; `/$ticker/documents`; sidebar (live count); call page (live session); `/$ticker/news` "Filter by call" (on click); call page · Metrics & diff (`prior` picker, on open; O7 group 5) |
| `listFactPlaces` | `GET /v1/fact-places` | "Explain this number" → Show in filing (`fact=`; O7 group 4) |
| `listFilerHoldingChanges` | `GET /v1/filers/{cik}/holding-changes` | `/sec/$cik` (13F portfolio · Position changes, on a click; O7 group 6) |
| `listFilerHoldings` | `GET /v1/filers/{cik}/holdings` | `/sec/$cik` (13F portfolio; `instruments=`) |
| `listFilers` | `GET /v1/filers` | `/institutions`; top-bar search; filer lookup |
| `listFilings` | `GET /v1/filings` | `/$ticker/filings`; `/$ticker` (overview); `/sec/$cik` (a pre-IPO filer's filings since 12.3, `symbol: null`); sidebar (filer context); `items` / `filed_at` filters on `/$ticker/filings` (O7 group 3); `/filings` (no `symbol`: the latest filings of every filer, prefill of the live list; Data API 12.3) |
| `listFiscalPeriods` | `GET /v1/fiscal-periods` | `/$ticker/filings` (period labels); `/$ticker` (stock overview, "Fiscal periods" card; O7 group 7) |
| `listFundPositions` | `GET /v1/funds/{fund}/holdings` | `/$ticker/holdings`; `/$ticker` (fund overview) |
| `listFundWeights` | `GET /v1/funds/{fund}/weights` | `/$ticker/holdings` (`dimension=`, weight sum) |
| `listFunds` | `GET /v1/funds` | `/funds` |
| `listGrowth` | `GET /v1/metrics/growth` | `/$ticker/financials?view=growth` (date or filing) |
| `listGuidance` | `GET /v1/guidance` | call page · Guidance tab (+ history dialog; a statement without a number shows `statement_text` + `qualifier`; source/citation evidence remains in the API but is hidden in the ordinary table) |
| `listHolderChanges` | `GET /v1/holder-changes` | `/$ticker/holders?tab=changes` (`type`, `filer`, `prior_period_end`) |
| `listHolders` | `GET /v1/holders` | `/$ticker/holders` (`instruments=` on the overview / 13F; `source=13dg` on the 13D / 13G tab) |
| `listInsiderTrades` | `GET /v1/insider-trades` | `/$ticker/insider-trades` (filed / traded days, `is_derivative`, `sort`, `owner` = "Insider CIKs"); `/insider-politician-trades` (no filter = every covered company; `returns_after` on every row; Data API 19.7.0); `/insiders/$owner` Trade history (`owner=` id or name) |
| `getInsiderTradeSummary` | `GET /v1/insider-trades/summary` | Not mounted (Data API 21.6.0: a period summed per person; the pages list the single trades). |
| `listPoliticians` | `GET /v1/politicians` | `/politicians` (name search, chamber / party / state / in office, "Best timing" = `sort=-excess_m3_filed&min_trades=5`) |
| `getPolitician` | `GET /v1/politicians/{politician}` | `/politicians/$politician` header (id or name: `meta.resolved` replaces the URL with the id, a 409 `ambiguous_name` lists `candidates`) |
| `listPoliticianTrades` | `GET /v1/politician-trades` | `/insider-politician-trades` (Politicians / All tabs), `/politicians/$politician` Trade history (`politician=`), `/$ticker/politician-trades` (`company=`) |
| `getPoliticianPortfolio` | `GET /v1/politicians/{politician}/portfolio` | `/politicians/$politician` Allocation (`?asof=` = `as_of`; "Estimated from disclosed ranges") |
| `getPoliticianPerformance` | `GET /v1/politicians/{politician}/performance` | `/politicians/$politician` Performance |
| `listInsiders` | `GET /v1/insiders` | `/insiders` (name search, role / active / kind, "Best timing") |
| `getInsider` | `GET /v1/insiders/{owner}` | `/insiders/$owner` header (id or name, as `getPolitician`); the "Insider profile →" banner of `/sec/$cik` |
| `getInsiderPortfolio` | `GET /v1/insiders/{owner}/portfolio` | `/insiders/$owner` Allocation (`?asof=`), Performance ("follows <ticker>" when `positions_count` = 1) |
| `listInsiderPortfolioChanges` | `GET /v1/insiders/{owner}/portfolio-changes` | `/insiders/$owner` Changes (`?change=`) |
| `getInsiderPerformance` | `GET /v1/insiders/{owner}/performance` | `/insiders/$owner` Performance |
| `listInsiderHoldings` | `GET /v1/insider-holdings` | `/$ticker/insider-trades?tab=holdings` (`company`, `owner`, `is_derivative`, `sort`; Data API 11.2) |
| `listInsiderPositions` | `GET /v1/insider-positions` | `/$ticker/insider-trades?tab=positions` (list and full-filter summary) |
| `getInsiderPosition` | `GET /v1/insider-positions/{id}` | Positions drilldown on the originating snapshot |
| `listInsiderPositionObservations` | `GET /v1/insider-positions/{id}/observations` | Positions drilldown filing evidence, paged on the originating snapshot |
| `listBeneficialOwnershipFilings` | `GET /v1/beneficial-ownership` | `/ownership-filings` 13D / 13G tab (`company` list, `filer`, `type`, `current=false` = "Full amendment chain", `filed_at`; Data API 11.5; neither subject = the ≤ 7-day market-wide window, 19.0) |
| `listInsiderSaleNotices` | `GET /v1/insider-sale-notices` | `/ownership-filings?tab=form-144` (`company` list, `owner`, `filed_at`; Data API 11.5; neither subject = the ≤ 7-day market-wide window, 19.0) |
| `listInstruments` | `GET /v1/instruments` | `/instruments` (`cusip` / `isin` from `?id=`); top-bar search |
| `listInvestorDocuments` | `GET /v1/investor-documents` | `/$ticker/documents`; call page · Documents tab (`sort`) |
| `listIpos` | `GET /v1/ipos` | `/ipo-calendar`; `/` |
| `listKpis` | `GET /v1/kpis` | call page · Guidance tab (KPIs `event=`; KPI history `company=&metric=&sort=`, O7 group 5) |
| `listKpiSeries` | `GET /v1/kpi-series` | call page · KPI series tab (`company=<the event's company>&sort=period_end`, every page; one chart + table per `kpi_key`, company-wide by default, a segment picker; Data API 12.1) |
| `listNonGaapMetrics` | `GET /v1/non-gaap` | call page · Non-GAAP tab (`event=`, every page; GAAP start, adjustment lines, `reconciled` badge, release cell; Data API 12.1) |
| `listMarketHolidays` | `GET /v1/market-holidays` | `/market-holidays` (O7 group 7: `?from=&to=` → `date.gte` / `.lte` inside the tab); `/` |
| `listNews` | `GET /v1/news` | `/$ticker/news` (incl. `?event=` / `?sort=`); `/news-feed` (one `company=<comma list>` per page, omitted for every company in the last seven New York days) |
| `listOfferings` | `GET /v1/offerings` | `/sec/$cik` (private offerings, `company=<cik>`); `/offerings` (every issuer, filters; O7 group 6) |
| `listParticipants` | `GET /v1/participants` | call page · Participants tab, Transcript / Q&A (images), Search this call, live transcript (`event=`); `/people/$personId` (`person=`) |
| `listPeople` | `GET /v1/people` | `/people`; top-bar search (People group) |
| `listQa` | `GET /v1/events/{event_id}/qa` | call page · Q&A tab |
| `screenCompanies` | `POST /v1/screen` | `/screen` Screen tab (as-of date in the POST body) |
| `listMetricsMatrix` | `GET /v1/metrics/matrix` | `/screen?tab=matrix` (as-of date in the query) |
| `listScreenFields` | `GET /v1/catalog/screen-fields` | `/screen?tab=catalog` (linked from `/catalog`) |
| `listRatios` | `GET /v1/metrics/ratios` | `/$ticker/financials?view=ratios` (date or filing) |
| `listSegments` | `GET /v1/segments` | `/$ticker/financials?view=segments` (date or filing) |
| `listSegmentsDetailed` | `GET /v1/segments/detailed` | `/$ticker/financials?view=segments&layout=detailed` (O7 group 4; metric / axis sent) (date or filing) |
| `listSplits` | `GET /v1/splits` | `/$ticker/stock-splits` |
| `listTranscriptVersions` | `GET /v1/events/{event_id}/transcript-versions` | call page · Transcript tab (version select) |
| `searchFilings` | `GET /v1/search/filings` | SEC filing search (`/$ticker/documents`); `/$ticker/filings` "Search text" (stocks and funds); `/filings` "Search every filer" (no `symbol`; O7 group 3); every search box sends `exhibit_type` from its Exhibits filter (19.0) |
| `searchFilingGroups` | `GET /v1/search/filings/grouped` | `/filings` & `/$ticker/filings` (`SecFilingSearch` grouped mode; explicit submit only, pinned `version`/`block` citations & deep links, passage expansion) |
| `searchInvestorDocuments` | `GET /v1/search/investor-documents` | `/$ticker/documents` |
| `searchTranscripts` | `GET /v1/search/transcripts` | call page / calls list · Search this call; `/transcript-search` (flat mode, O7 group 5) |
| `searchTranscriptGroups` | `GET /v1/search/transcripts/grouped` | `/transcript-search` (grouped event results, explicit submit only, passage expansion, `t=0` vs text-only & slide links, linked filings) |
| `getDiscoveryEvidence` | `GET /v1/discovery/evidence` | `/transcript-search`, `/filings` & `/$ticker/filings` (`DiscoveryEvidencePreview` drawer/panel; on-demand with pre-dispatch credit preview, Q&A role attribution, guidance & filing diff) |
| `searchNews` | `GET /v1/search/news` | `/$ticker/news` search box (company); `/news-feed` search box (one company, a company list, or omit company for every company) |
| `getReviewChain` | `GET /v1/filings/{accession}/review-chain` | `/filings/$accession` Review chain tab (O7 group 3) |
| `listDatasets` | `GET /v1/datasets` | `/sec/datasets?tab=releases` (all plans, 1 credit) |
| `listBulkFiles` | `GET /v1/bulk/files` | `/sec/datasets` Files tab (`dataset`, `kind`, `format`, `released_at.gte` / `.lte`, `include_superseded`; all plans) |
| `getBulkFileDownload` | `GET /v1/bulk/files/{file_id}/download` | `/sec/datasets` Files tab · Download (on click only; credit price named; 1-hour URL stripped before caching) |
| `createBulkExport` | `POST /v1/bulk/exports` | `/sec/datasets?tab=exports` · Create / Update export (metrics + SEC; explicit positive `max_credits` ceiling approval; nested `download.url` stripped before caching) |
| `listBulkExports` | `GET /v1/bulk/exports` | `/sec/datasets?tab=exports` (the exports list, every 5 s while one is queued / running; all plans) |
| `getBulkExport` | `GET /v1/bulk/exports/{export_id}` | `/sec/datasets?tab=exports&export=<id>` (the export's detail, polled while queued / running) |
| `getBulkExportDownload` | `GET /v1/bulk/exports/{export_id}/download` | `/sec/datasets?tab=exports` · Download of a ready export (list row and detail; credit price named; over-ceiling fresh approval; 1-hour URL stripped before caching) |
| `listDocumentSections` | `GET /v1/filings/{accession}/documents/{name}/sections` | `/filings/$accession` Documents → Sections (O7 group 3) |
| `listFilingFacts` | `GET /v1/filings/{accession}/facts` | `/filings/$accession` Facts tab (`tag`, `axis`, `member`, `is_custom`, `label`; O7 group 3, raw XBRL task 11) |
| `listFilingHoldings` | `GET /v1/filings/{accession}/holdings` | `/filings/$accession` Holdings tab, 13F-HR / NPORT-P only (O7 group 3) |
| `listFilingNotes` | `GET /v1/filings/{accession}/notes` | `/filings/$accession` Notes tab (`tag`, `axis`, `member`, `is_custom`, `label`, `level`, safe Markdown tables; O7 group 3, raw XBRL task 11) |
| `listXbrlConcepts` | `GET /v1/xbrl/concepts` | `/$ticker/xbrl` Concepts tab (`q`, `kind`, `is_custom`, `axis`; raw XBRL task 11) |
| `listXbrlFacts` | `GET /v1/xbrl/facts` | `/$ticker/xbrl?tab=facts` Fact history (`concept`, `axis`, `member`, `dimensions`, `duration`, `select`, `as_of`, `filing`, `period_end`; exact `value_text`; raw XBRL task 11) |
| `listNotes` | `GET /v1/notes` | `/$ticker/xbrl?tab=notes` Notes by topic (`topic`, `level`, `concept`, `form`, `q`, `as_of`, `period_end`; raw XBRL task 11) |
| `getNote` | `GET /v1/notes/{note_id}` | `/$ticker/xbrl?tab=notes` Note reader (safe Markdown tables; raw XBRL task 11) |
| `getNoteDiff` | `GET /v1/notes/{note_id}/diff` | `/$ticker/xbrl?tab=notes` Note comparison (added/removed/changed paragraphs and table rows, missing counterpart state; raw XBRL task 11) |
| `listNoteTopicCatalog` | `GET /v1/catalog/note-topics` | `/$ticker/xbrl?tab=notes` topic picker and topic caveats (raw XBRL task 11) |
| `streamEvents` | `WS /v1/stream` (one row, six channels) | `events.live`: call page · live player and transcript; `news`: `/$ticker/news`, `/news-feed` "Live"; `filings` (`new_filing`): `/$ticker/filings` "Live", `/filings` (O7 group 3); `alerts` (`alert_event`): `/alerts/events` "Live" (alerts task 2); `insider-trades.live` + `politician-trades.live` (PRO): `/insider-politician-trades` "Live" (Data API 19.7.0) |
| `listMetricCatalog` | `GET /v1/catalog/metrics` | `/catalog` Metrics (`statement`; every financial metric label links `/catalog?q=<metric_id>`; O7 group 7) |
| `listSectionCatalog` | `GET /v1/catalog/sections` | `/catalog?tab=sections` (`form`; O7 group 7) |
| `listFormCatalog` | `GET /v1/catalog/forms` | `/catalog?tab=forms` (O7 group 7) |
| `listEventTypeCatalog` | `GET /v1/catalog/event-types` | `/catalog?tab=event-types` (O7 group 7) |
| `listDocumentKindCatalog` | `GET /v1/catalog/document-kinds` | `/catalog?tab=document-kinds` (O7 group 7) |
| `listMappingRules` | `GET /v1/catalog/mapping-rules` | `/catalog?tab=mapping-rules` (`statement`, `metric_id` from a metric row; O7 group 7) |
| `listExchangeCatalog` | `GET /v1/catalog/exchanges` | `/catalog?tab=exchanges` (counts; links `/instruments?exchange=`; Data API 11.2) |
| `listAlertTypeCatalog` | `GET /v1/catalog/alert-types` | `/catalog?tab=alert-types` (23 types, scopes, required fields, tier/event plans, form and selected webhook links; ETF entry-point fixture) |
| `listNewsKindCatalog` | `GET /v1/catalog/news-kinds` | `/catalog?tab=news-kinds` (`group`, `q`); shared news kind/topic/development-topic labels |
| `listHaltReasonCatalog` | `GET /v1/catalog/halt-reasons` | `/catalog?tab=halt-reasons`; shared alert-form halt-reason picker names |
| `listDividendTypeCatalog` | `GET /v1/catalog/dividend-types` | `/catalog?tab=dividend-types`; shared dividends Type column and alert-form dividend-type picker names |
| `listFilingItemCatalog` | `GET /v1/catalog/form-8k-items` | `/catalog?tab=form-8k-items`; alert-form `items` picker titles and the `$ticker/filings` 8-K items filter (Data API 15.5) |
| `listInsiderTransactionCodeCatalog` | `GET /v1/catalog/form4-transaction-codes` | `/catalog?tab=form4-transaction-codes`; alert-form insider_trade `codes` picker names (Data API 15.5) |
| `listIndicatorCatalog` | `GET /v1/catalog/indicators` | Alert editor built-in indicator operands and script series inputs (open picker, auto-loads every page for full-catalog search; excludes `drawing` group); alert detail resolves stored indicator names without paging |
| `listKpiCatalog` | `GET /v1/catalog/kpis` | `/catalog?tab=kpis` (sector, KPI, unit, period kinds; `?sector=` picker filtered in the page; Data API 12.1) |
| `listSectorCatalog` | `GET /v1/catalog/sectors` | `/catalog?tab=sectors` (industries per sector); `/instruments?view=companies` (the sector picker's choices and the `?sector=` check; Data API 11.2) |
| `listCompanies` | `GET /v1/companies` | `/instruments?view=companies` (Companies tab: `q`, `exchange`, `sector` (only one `/v1/catalog/sectors` names), `sort`; O7 group 7) |
| `statusGet` | `GET /status` | `/account` (API status card tables); O7 group 7 |
| `statusLicensing` | `GET /status/licensing` | `/account` (licensing card: the plan's rights, routes per family); O7 group 7 |
| `healthGet` | `GET /health` | No view, by design: a liveness probe (`status`, `timestamp`) that says nothing a reader can act on; `/status` (above) carries the product states and uptime the dashboard shows |
| `listAlerts` | `GET /v1/alerts` | `/alerts` (filters include `symbol` / `webhook_id`; quota line); quota on a refused create (`limit=1`) (alerts task 2); `/alerts/users/$externalUserId` (`external_user_id`), the ticker pages' "N alerts on X" (`symbol`, `limit=100`) (alerts task 4) |
| `createAlert` | `POST /v1/alerts` | `/alerts/new` (Create with `Idempotency-Key`; Check = `validate_only`) (alerts task 2) |
| `getAlert` | `GET /v1/alerts/{id}` | `/alerts/$id`; `/alerts/new?from=` (Duplicate) (alerts task 2) |
| `updateAlert` | `PATCH /v1/alerts/{id}` | `/alerts/$id?edit=true` (with `version`) (alerts task 2) |
| `deleteAlert` | `DELETE /v1/alerts/{id}` | `/alerts` row action; `/alerts/$id` (confirmed) (alerts task 2) |
| `pauseAlert` | `POST /v1/alerts/{id}:pause` | `/alerts` row action; `/alerts/$id` (alerts task 2) |
| `resumeAlert` | `POST /v1/alerts/{id}:resume` | `/alerts` row action; `/alerts/$id` (alerts task 2) |
| `testAlert` | `POST /v1/alerts/{id}:test` | `/alerts` row action; `/alerts/$id` "Send test event" (confirmed) (alerts task 2) |
| `batchAlerts` | `POST /v1/alerts:batch` | `/alerts` bulk pause / resume / delete (confirmed; per-item results) (alerts task 2) |
| `resolveAlertSubjects` | `POST /v1/alert-subjects:resolve` | Alert form subject picker (exact stock / fund / filer / crypto / commodity verification, one credit per batch of up to 100; see "Alert subject selection"); in the full pin since Data API 15.1.0 |
| `evaluateNewsAlert` | `POST /v1/alerts/{id}:evaluate-news` | Not mounted; API diagnostic only in this dashboard pin. |
| `evaluateFilingAlert` | `POST /v1/alerts/{id}:evaluate-filing` | Not mounted; API diagnostic only in this dashboard pin. |
| `evaluateVolumeAlert` | `POST /v1/alerts/{id}:evaluate-volume` | Not mounted; API diagnostic only in this dashboard pin. |
| `backtestScriptAlert` | `POST /v1/alerts/{id}:backtest-script` | Not mounted; API diagnostic only in this dashboard pin. |
| `evaluateMarketEventAlert` | `POST /v1/alerts/{id}:evaluate-market-event` | Not mounted; API diagnostic only in this dashboard pin. |
| `evaluateMacroAlert` | `POST /v1/alerts/{id}:evaluate-macro` | Not mounted; API diagnostic only in this dashboard pin. |
| `listAlertEvents` | `GET /v1/alert-events` | `/alerts/events` (alerts task 2); `/alerts/users/$externalUserId` (`external_user_id`) (alerts task 4) |
| `getAlertEvent` | `GET /v1/alert-events/{id}` | `/alerts/events?event=` (e.g. from "Send test event") (alerts task 2) |
| `listAlertEventsForAlert` | `GET /v1/alerts/{id}/events` | No page mounts this operation. Detail links `/alerts/events?alert_id=` using `listAlertEvents`. |
| `listAlertTemplates` | `GET /v1/alert-templates` | `/alerts/new`, `/alerts/$id?edit=true` (indicator template picker) (alerts task 2); `/alerts/scripts?tab=templates` (alerts task 4) |
| `listWebhooks` | `GET /v1/webhooks` | `/alerts/webhooks` (alerts task 3) |
| `createWebhook` | `POST /v1/webhooks` | `/alerts/webhooks?new=true` (`Idempotency-Key`; secret shown once) (alerts task 3) |
| `getWebhook` | `GET /v1/webhooks/{id}` | `/alerts/webhooks/$id` (alerts task 3) |
| `updateWebhook` | `PATCH /v1/webhooks/{id}` | `/alerts/webhooks/$id?edit=true`; Disable / Re-enable (`status`, confirmed) (alerts task 3) |
| `deleteWebhook` | `DELETE /v1/webhooks/{id}` | `/alerts/webhooks` row action; `/alerts/webhooks/$id` (confirmed, names the alerts using it) (alerts task 3) |
| `rotateWebhookSecret` | `POST /v1/webhooks/{id}:rotate-secret` | `/alerts/webhooks/$id`, list row action (confirmed; secret shown once) (alerts task 3) |
| `testWebhook` | `POST /v1/webhooks/{id}:test` | `/alerts/webhooks/$id?test=` (confirmed; delivery watched ≤ 30 s) (alerts task 3) |
| `listWebhookDeliveries` | `GET /v1/webhooks/{id}/deliveries` | `/alerts/webhooks/$id` (deliveries; status filter over the loaded rows) (alerts task 3) |
| `listAlertUsers` | `GET /v1/alert-users` | `/alerts/users` (`?status=&q=`); the alert form's end-user suggestions (`q` prefix, `limit=20`) (alerts task 4) |
| `getAlertUser` | `GET /v1/alert-users/{external_user_id}` | `/alerts/users/$externalUserId` (alerts task 4) |
| `updateAlertUser` | `PATCH /v1/alert-users/{external_user_id}` | `/alerts/users` "Add end user" / Edit, `/alerts/users/$externalUserId` Edit (upsert) (alerts task 4) |
| `deleteAlertUser` | `DELETE /v1/alert-users/{external_user_id}` | `/alerts/users` row action, `/alerts/users/$externalUserId` (confirmed; erasure counts shown) (alerts task 4) |
| `batchAlertUsers` | `POST /v1/alert-users:batch` | `/alerts/users` "Bulk upsert" (JSON / CSV paste, ≤ 500 a request, per-item results) (alerts task 4) |
| `pauseAlertUser` | `POST /v1/alert-users/{external_user_id}:pause` | `/alerts/users` row action, `/alerts/users/$externalUserId` (confirmed) (alerts task 4) |
| `resumeAlertUser` | `POST /v1/alert-users/{external_user_id}:resume` | `/alerts/users` row action, `/alerts/users/$externalUserId` (confirmed) (alerts task 4) |
| `getAlertUserDefaults` | `GET /v1/me/alert-user-defaults` | `/alerts/users#defaults` (linked from `/account`); the edit dialog's "account default" hints (alerts task 4) |
| `updateAlertUserDefaults` | `PATCH /v1/me/alert-user-defaults` | `/alerts/users#defaults` "Edit defaults" (changed fields only) (alerts task 4) |
| `listScripts` | `GET /v1/scripts` | `/alerts/scripts` (alerts task 4) |
| `createScript` | `POST /v1/scripts` | `/alerts/scripts` "Upload script" (alerts task 4) |
| `getScript` | `GET /v1/scripts/{id}` | `/alerts/scripts/$id` (alerts task 4) |
| `deleteScript` | `DELETE /v1/scripts/{id}` | `/alerts/scripts/$id` Delete (confirmed; a 409 names the alerts) (alerts task 4) |
| `createScriptVersion` | `POST /v1/scripts/{id}/versions` | `/alerts/scripts/$id` "Upload new version" (alerts task 4) |
| `listScriptVersions` | `GET /v1/scripts/{id}/versions` | `/alerts/scripts/$id` (versions, diagnostics, source) (alerts task 4) |

## US macro pages

Market navigation and the home cards open four ticker-independent pages under `/us-macro/`. Page frame (ui-redesign task 12, `macro-page.tsx`): `PageContainer width="wide"`, `PageHeader` (actions = `MacroPageActions`), line tabs Snapshot / History with the catalog and API reference links beside them; while `/v1/me` has not confirmed Macro, `MacroFrame` renders only the title and `MacroAvailabilityNotice` (no data request, no socket; a refused key = the onboarding card). Snapshot view: a `StatGrid` of the first eight snapshot rows (value, change, reference period) or, for the yield curve, 3M / 2Y / 10Y / 30Y of the curve already loaded — never a request of its own; the curve chart and a Maturity | Yield table side by side from `xl` in a `Section` "Curve". History view: a `FilterBar` (Series / Maturity, the reference or quotation range) and the chart as a `Section` "Chart" (series metadata as its description). The table below keeps its export (on the yield-curve snapshot its row is the quotation date and source only: the maturities are the table beside the chart; the export keeps all fourteen); the loaded range sits in its toolbar. Chart lines use `--series-1`, the plan gate is a `Notice`. The Free catalog lives at `/catalog?tab=macro`; Lite history and snapshot reads use the same stored key and inspector as the other data pages. The pinned API revision is `d19ac33` (invinite-data-api, the spot-coin reads removed again; byte-identical to the US macro reference of `eb6efa3d3923c38bf26ec67cd88da994ef5ec0ed`), reference SHA-256 `03945a9e4a5f8ce2d79c334a476fff35754d2a587a02b7a85cd15d9c8659c35b`.

Filings follow-up (2026-11-27): `LatestFilingsView` opts in to `DataTable.skeletonBelowRows`, so initial REST loading shows skeletons under live rows. `useArrivalFlash` records arrivals in state and schedules one expiry timer per arrival. `src/routes/-tests/filings-latest-page.test.tsx` exercises the actual route component, including paging, forms, reconnects and flashes.


## Events and alerts (Data API 13.4)

The pinned Data API/SDK 13.4.0 contract is published from `e5c69dcfb50c9a1958225faf3f4ad4b0983877a3`
(`data-sdk-v13.4.0`; API Fly v213, evaluator v34). The dashboard adopts this released contract with 23 alert types,
existing operation IDs, product families
and seven top-level webhook kinds preserved. Generated per-type metadata owns shape, applicability, options,
bounds and validation. Presentation adds filing-row/owner/manager/threshold labels. Entry points live on the
insider-trades, holders, IPO-calendar and ownership-filings routes; a market-wide IPO link omits symbol entirely.
Holder changes support ETF subjects; new insider/ownership entry points retain conservative company eligibility.
The official spec and SDK contract are copied together without hand-editing their recorded provenance. Preserve
all newer main-branch UI fixes when the release branch is forward-merged before final validation and deployment.


### Financials rendering inventory (14.1)

The shared From filing picker reads only `/v1/financials/filings` via strict POST RPC `getFinancialFilings`,
which forwards the request abort signal to upstream GET. Types derive from the published schema. Both tabs pass
company + wire basis + effective statement + period; selection, As-of, fiscal years, layout and value filters never
enter inventory keys or inputs. Key stamp is appended once by `useEarningsInfinite`. The shared helper accepts an
opt-in next-page guard; inventory validates has_more/cursor consistency and cycles before another paid request,
retains loaded pages on failure and retries only the failed cursor (cursor mismatch offers explicit restart).
No automatic failed-page retries or per-filing probes. Complete traversal with pending/partial coverage is incomplete.

Choices preserve API order and rendering accession identity, never fact-source identity or general SEC filing
membership. Unknown selected accessions remain explicitly unverified/unavailable, never synthesized as normal
options or silently cleared. A Financials-local searchable dialog uses40 choices per local page so all matches
remain keyboard reachable without an unbounded menu DOM. Latest explicitly clears filing; As-of still commits
on blur and clears filing. Rendering reads include comparison periods/derived values, distinct from As-of snapshots.

The exact14.1 OpenAPI+SDK pair was imported together from the publisher's immutable bundle; generated schema and
operation metadata remain consumer projections. Combined metadata cleanup and final rollout evidence are recorded
by the existing release owner, not implied by source preparation alone.

### Financials and screening history

Financials shares the `asOf` and `filing` URL filters across all six tabs. The statement tabs use the rendering
inventory above. Ratios, Growth, CAGR and both Segments layouts accept a direct SEC accession because a derived
rendering can have its own filing history. Either selection clears the other. The requests, cursor pages, cache keys
and charts keep that scope. A response must echo the selector before its rows are displayed. Historical metric rows
also carry the rendering filing, which is distinct from the original source fact in detailed segments. Loaded-table
exports carry the selection, and the request inspector records the upstream selectors as sent.

Screen and Matrix share the date in `/screen?asOf=YYYY-MM-DD`. Run starts an explicit request. Screen sends
`as_of` in the POST body and checks `meta.universe.as_of`. Matrix sends it in the GET query and checks
`meta.point_in_time`. Changing the date or mode resets pagination. Historical results show incomplete coverage and
which company identities the API could resolve at filing. Screen uses a retained company roster, which may omit
companies that traded on the selected date.

### Alert subject selection

Alert forms use one primary Companies and instruments field for ticker and CIK identities. Manager and owner filters remain independent. SEC filing offers **These companies** and **All companies**. A saved or prefilled ticker or CIK starts in named scope while verification is pending. An unseeded filing starts wide and requires a form type, category or 8-K item. Choosing empty named scope opens the existing picker. The subject ledger and unfinished input remain in the draft through scope and type changes. Wide Filing and Macro hide the picker and skip subject checks. Returning to named scope restores selections and checks them in the current context. Pending, unknown, unsupported, ambiguous and failed active checks block both the buttons and serializer. Check, Create and Save use the same projection. A wide condition omits both subject arrays, including when a previously targeted condition is replaced. Filing keyword keeps its existing subject rules. Saved CIK identities retain their CIK wire fields where the selected schema supports them. Instrument-only schemas use the verified canonical symbol.

The alert-only picker shares the global search identity tile and native tab presentation, but never mounts the global navigation or People search hooks. Filer search requires positive organization evidence (operating/investment type, nonzero four-digit SIC, or listing/fund identity), always excluding explicit person/individual types. A known CIK without that evidence is unverified, carries no person name into the selection, and remains blocked. Organization rows use the honest Filer badge. The public dashboard uses only its key-authenticated API server functions, never Postgres. Existing instrument/filer/coverage reads are cached per editor/key and can consume credits; only explicit retries repeat failed calls. Resolution is bounded by the active selection limit (zero for Macro, one for single-target types, one hundred otherwise); over-limit tokens stay visible without generating paid lookups. Search result metadata is reused when selecting a result, and coverage is requested only for alert types that require it. The approved additive `resolveAlertSubjects` operation (`POST /v1/alert-subjects:resolve`) supplies authoritative exact stock/fund/filer/crypto/commodity verification through the same user-key server transport. `scripts/sync-alert-subject-api.mjs` adopts only that operation and its referenced schemas into `alert-subjects.openapi.json`, the generated resolver types and credit metadata; the released full OpenAPI/SDK pair retains its provenance. Exact checks in the same tick/context share bounded batches (one credit per batch, as published), identities are cached per editor/key/context, and failures retry only after explicit user action. Numeric CIK search and crypto/commodity exact-search tabs use the resolver; All checks commodities explicitly because omitted price asset class is stock-first then crypto. The picker retains original entered identities; indexed API create/check/save problems mark only the submitted affected selections, invalidate their cached metadata, and require reverification. Delayed write refusals are ignored after the draft changes. API-owned subject-policy and compatibility-matrix projections are synchronized together with the Invinite consumer; do not hand-edit them.

Alert condition choices: `alert-form-type-picker.tsx` replaces the form-code token box with a searchable checkbox menu. Its catalog mounts only while open, uses the existing key-authenticated `/v1/catalog/forms` read, and pages only through an explicit Load more action. The loaded-only search notice and contract-derived per-page credit cost stay visible; saved/custom codes remain selectable and removable. Form codes split on comma/newline only, preserving names such as SC 13D and DEF 14A. Widget choice and inline condition order are authored for the editor rather than inherited from schema key order or inferred from enum length. Earnings news uses the Dashboard switch; its results-date guidance changes neither filter. A new-only holding alert withholds an empty change threshold but shows a present value for repair, including zero and malformed legacy text. Filing categories and 8-K items use checkbox menus, with items absent only when incompatible and unselected. The detached `alert-editor-field-controls.fixtures.json` is byte-pinned by the field suite; its Filing scenarios drive mounted controls and keyboard selection.

Dividend shows the main events first and reveals Change rule, Type filter and Yield rule only when opened or already stored. Opening an empty rule focuses its editor without changing the draft. Removing a stored rule participates in the existing broadened-filter confirmation. The market-event mounted suite checks the ordered primary controls against the detached fixture. The Volume shortcut uses the shared crossing vocabulary, with producer interval and bar-based Price movement windows still owned by the Data condition.

Filing category, SEC form and 8-K item choices share the producer-pinned `filing-form-selection.gen.ts` through `filing-condition.ts`. New Filing drafts seed Processed; omitted Stage on edit or duplicate continues to mean Detected. Macro uses the pinned series catalog and a draft-only empty-intersection state: remove a series filter explicitly, and never move a threshold to another series automatically. The editor confirms removal of a saved filter against the exact draft and wire candidate. Edit PATCH parses only dirty sections and replaces each supplied condition or trigger in full at the loaded version; Check is create-only and uses the same candidate as Create.

`alert-time-zone-picker.tsx` supplies runtime IANA suggestions plus UTC, retaining stored aliases and supporting valid aliases absent from the suggestions. Scalar, weekly-window and nested timezone fields reuse it. Nested enum arrays use the native multi-choice menu with original scalar types preserved. `alert-metric-picker.tsx` loads the existing metric catalog only on open, with explicit pagination and current credit costs; rule choices exclude the API's unsupported CAGR/segment IDs, distinguish statement/ratio/growth labels, and retain unknown saved IDs for replacement or clearing. Keyword drafts carry phrase arrays. The token editor commits phrases with Enter and preserves punctuation in saved and newly typed keywords. Form 144 uses the producer's named suggestions and custom relationship strings with the published item and length limits. The editor keeps each saved or selected relationship as one value, including commas. The Form 4 owner and 13F manager pickers read the selected issuers through the account key only on open (`listInsiderTrades` / `listHolders`); choices have names, wire values are CIKs, and unexplained saved CIKs remain removable. `event-condition.ts` owns dependent event field transitions for both the form and serializer: selected lifecycle events decide whether earnings needs named companies; the scope never drops the subject ledger. EDGAR and IR are the only Data news feeds; stale sources remain visible and block a changed condition until repaired, never become Any on their own. Countdown transitions run only on a user gesture, preserving an already valid singleton ladder with minutes.


Alert defaults are display-only. `effective-defaults.ts` mirrors the Invinite consumer policy, reading a normalized schema default before proven optional runtime fallbacks and never guessing the first required enum. `FieldSpec.defaultValue` carries published schema defaults; Stage projects Detected, amendments project a checked checkbox, and repeat mode projects Every time while omitted draft/wire fields remain omitted. Stage's adjacent information button opens a native popover explaining detection versus covered processing. Optional filters without a fixed default show Any/Automatic rather than a fake default; unset expiration/activation/pause and limits use explicit semantic labels. Weekly timezone stays required, and a malformed evaluation object is never silently repaired. Script/template input defaults also select their actual displayed choice without writing back on open.

Cross-venue parity stops at producer behavior: hourly reminders are evaluated on UTC hour boundaries and show no timezone control. Data price moves retain valid rolling windows down to one minute; the preset chips are suggestions, not stricter validation. Public `volume_spike.session` compares cumulative volume with the previous 20 trading sessions’ average daily volume (not Workspace regular-hours-only volume): the mode chips offer it only for eligible subjects, and selecting it exposes just a raw × multiplier; stale modes remain readable on the repair trigger, untouched conditions stay out of sparse saves, and Dashboard retains its existing bar-draft transitions. Standalone price levels have no Workspace quote-rounding or chart-drawing controls. Script authors pick a runnable version and repair stale saved IDs/inputs explicitly; opening the editor never rewrites those values. Earnings event minimum tiers are discoverable in the catalog, but `/v1/me` does not expose the internal-account exemption, so the form names the paid events and leaves the definitive verdict to Check rather than over-filtering from the plan label. Flat script/indicator Evaluation projects bar close through its actual control without writing the omitted field.

Alert editor dropdown triggers are content-width and left-aligned (`w-fit max-w-full self-start`), including type, scalar choices, script/version/input choices, reference/form/metric catalogs, nested enum choices and timezone controls. They do not stretch to fill a field row; native heights and global dropdown behavior on other pages remain unchanged.

Structured Indicator conditions and script series bindings use one catalog-backed operand editor. The editor owns
one key-scoped `useIndicatorCatalogInfinite` read shared by rendering and Check/Create/PATCH validation; paging and
retry stay explicit. `indicator-capabilities.ts` reads each output's positions, comparators, evaluation policies and
filter/feed eligibility; dynamic bands and guarded edges are RHS-only close/last transitions at bar close. Missing
zone metadata is a version mismatch, never an invented scalar capability. Inactive `applies_when` parameters remain
in the draft but are projected out of executable payloads. Untouched-condition PATCHes bypass capability validation.
Only eligible indicators and their compatible series
can be selected. A deliberate indicator change clears its prior series and parameters and selects the series only when
there is exactly one. Stored unverified values remain visible and removable. Typed parameters display catalog defaults
without sending them; edited numeric and list fields must pass validation before Check or Save. Alert detail reads
producer vocabulary and catalog labels by stored path (raw IDs remain the fallback). Script alert condition titles
come only from the exact selected or stored version; the submitted IDs remain unchanged. The template library and
the alert detail's dedicated event-log link are unchanged; there is no inline event history request.

The account header links directly to Data billing and Data API keys. The
request panel offers the same billing destination when the API returns
`402 insufficient_credits`. Other refusals show their own HTTP status and
problem detail. A Pay as you go account with an empty wallet shows `$0.00`.
