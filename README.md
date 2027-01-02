## Run

The Free trial (100 credits once), existing prepaid accounts and all subscriptions share the same ordinary reads and searches. Credit and rate limits, usage rights and delivery availability still apply. Alerts and webhooks require a paid plan, the stream requires Pro or Enterprise, and Bulk is Enterprise-only.

`pnpm run dev` starts the Vite dev server at `http://127.0.0.1:43127`.

Live: https://data-api-dashboard.netlify.app/ (Netlify builds `main` on push). Keys, usage and billing
live in the Invinite Data app, https://data.invinite.com (docs: https://data.invinite.com/docs).

## What you see

A top bar (search with ⌘K, theme, key and plan, the **API** toggle), a sidebar of collapsible groups (Market,
Securities, Filings, News & search, US macro, Build; on an instrument page its sections come first and also sit as
tabs under the instrument header) and the page. From 1280 px the sidebar is docked on the left and the request panel
docks on the right; below 1024 px the sidebar is off-canvas, below 1280 px the panel is a sheet (from the bottom on a
phone). No page scrolls sideways: a wide table scrolls inside itself.

**The request panel is how to learn the API from the app.** Press **API** in the top bar (or `.`) on any page: it lists
the requests that page sent — method, path and query as sent, status, credits charged, the plan the operation needs —
with a ready `curl` (the key as `$INVINITE_API_KEY`, never the real one), the `invd` CLI command, the answer as a
collapsible JSON tree and a link to the operation's docs. Requests the shell sends on every page (the sidebar's live
count, the instrument header, the search) are folded under "App requests"; writes (alerts) are listed with their
answer, secrets redacted.

## API key

Enter your key in the UI: on the home page (`/`), the API key field (or the key button in the top bar). It is stored
in this browser's `localStorage` (`invinite-data-api-key`) and sent with every request. Without one, every page
shows the "enter your API key" state; the hosted Explorer has no server key and never uses one.

Local development only: `INVINITE_DATA_API_KEY` in the gitignored `.env` (see `.env.example`) is the REST fallback
of `pnpm dev` (`import.meta.env.DEV`) when no key is entered. A production build (`vite build`, Netlify) ignores
it. Never set it in Netlify or any hosted environment (owner decision 2026-12-01).

REST requests always go through the server functions. A key-bearing dashboard RPC uses a same-origin POST body. The server still calls the original API method and path. One exception: the live
transcript of an earnings call in progress opens
`wss://<api>/v1/stream?api_key=<stored key>` (channel `events.live`; live news: `news`) straight from the browser (the app runs on
Netlify, which cannot hold a server-side socket, and the key is already in this
browser's `localStorage`). Without a key entered in the UI the live player asks for one.

## SEC filing alerts

In the SEC filing form, choose **These companies** to search for tickers or CIKs. Choose **All companies** to watch every filer that matches a form type, category or 8-K item. The form remembers selected companies while you try a wider scope. **Check** validates the current scope without creating an alert.

## Automatic zone alerts (local candidate)

In **Alerts → New alert**, choose **Indicator**, select the instrument and interval,
use closing price on the left, and **Support & Resistance Zones** (`autoSr`) on the
right. Pick a support/resistance rank and band or upper/lower boundary. Configure
algorithm settings, use only the selected clustering mode’s tolerance, then press
**Check** before saving. Output capabilities in `GET /v1/catalog/indicators` determine
the available operations; unavailable catalog rows are not an invitation to bypass validation.

Bands offer entering/exiting; edges offer crossing directions. Both are **bar-close
only**, not wick touches. Edge crossing uses the unbuffered boundary, whereas zone
retirement uses the formation-ATR break buffer. A live rank selector is not a pinned
historical zone: replacement, first observation and disappearance do not fire.
Insufficient history waits; a ready empty side remains silent. A manual rectangle
is still a separate, fixed-geometry operand.

This working tree adopts an unreleased zone contract. It does not establish that
the deployed API or hosted dashboard supports zones; a deployed rejection is authoritative.
See the API owner's [alert guide](../invinite-data-api/docs/alerts.md) for complete
local-contract request examples and the release check requirement. This detector
classifies past reactions, not future performance or trade instructions.

## API types

**Current pin: Data API 22.5.0** (tag `deploy/22.5.0`, live 2027-01-02; OpenAPI SHA-256 `30fab224279ec8fd5c88b58a4d567ae5a91bc7d18d4e606f5e1761d12ff51899`, `FINANCIAL_CONTRACT_PIN`
`22.5.0:30fab224279ec8fd`): insider trade rows carry `share_class` and `trade_id`.

**Data API 22.0.0** (live since 2027-01-01; OpenAPI SHA-256
`72a94696398c42176cb915e8f59c34a9eada1c0067b9c9199c88871cd2bcfe0e`, `FINANCIAL_CONTRACT_PIN` `22.0.0:72a94696398c4217`):
a hard cut without aliases. Deploy this dashboard with or after that API release. The paragraph below is the history
before it.

`openapi.json`, `sdk-contract.json`, `alert-field-manifest.json` and `filing-form-selection.json` currently adopt the
`reference/` files of the Data API tag `deploy/21.7.0` (`cb55990c`, live 2027-01-01, `hold` on alerts;
OpenAPI SHA-256 `a77f7372054f1ac9dfc65aeb82a12d9f6946e68a1f8be9f7567654fe4fd2a168`, `FINANCIAL_CONTRACT_PIN`
`21.0.0:a77f7372054f1ac9`; the pin prefix is not the SDK release version).
Previously they pinned `deploy/4.2.3` (API 21.5.0, `3ae894aa2e11522a...`), before that `deploy/21.4.0` (`166049788b47b8a4...`), before that the `2-permanent-instrument-ids` bundle (`615e955bf0f87ffc...`, SDK `21.1.0`), the `data-sdk-v21.0.0` quota-free bundle (`b0d5d5f5022c7e69...`) and `data-sdk-v20.8.0`
(`ab3cc06f820c9dbf487a97205a2f209ecf1a67ff8f003acac34fbb0c83fbeeee`). The dashboard generates locally from the pinned
SDK contract; it does not install the SDK package. How to adopt a new bundle: `CLAUDE.md`, "Data contract ownership".
Filings, transcript, investor-document and news search each have a two-credit base cost per request. A filings
search with no hits and no lexical index coverage is waived; charged credits are shown separately in the request
inspector. All four searches share a default cap of 60 requests per rolling minute per account, separate from the
SEC candidate cap.

An earlier pin was the Data API 17.1.0 bundle (`data-sdk-v17.1.0`, `6e585325e0dea33052aa09dc2285288511a5269af7ea98e8d25d069c2c7e04b6`,
API `140e40e5bff`); before it the Data API 17.0.0 reference bundle (`data-sdk-v17.0.0`, API
`771ccd5c0f33c7975228a66957a1ae52dfbca093`, Fly v256; OpenAPI SHA-256
`daa8416310fa74310d366d9d98f3e26a8952ea4538f6dac4645e9013d88e4c41`). Before it: 16.0.0 (`data-sdk-v16.0.0`,
Guidance semantics) and 15.5.0, which added the
`filing` alert's `items` filter (SEC 8-K items), the catalogued Form 4 transaction `codes` of `insider_trade`, and the
two catalogs behind them (`GET /v1/catalog/form-8k-items`, `GET /v1/catalog/form4-transaction-codes`): the alert form
picks both from a named dropdown, `/catalog` lists them, and the filings page's 8-K items filter is the same picker.
The published base is 15.4.0 (`data-sdk-v15.4.0`, API
`48e0745849f78f05fb026a77e6e0497fec51503b`, Fly v247), which added 13F period ranges (`period_end.gte` / `.lte`,
`meta.periods`) on the four 13F operations. The previous pin was 15.3.0 (`data-sdk-v15.3.0`,
`d14dff20de71f7dc9e05bb15b25131c95d13dc53`, the three Insider Positions reads). Earlier, the files came from the
published Data API 15.1.0 reference bundle at
`data-sdk-v15.1.0` (`5deb2bda3b66670758bf182754fd36e90f4f925b`): filed statement member rows in the as-reported
views (FVAV FY2026 Q3 basic EPS is a member-only group: a header and two share-class members, no total) and
`resolveAlertSubjects`. The previous pin was 15.0.0 (`data-sdk-v15.0.0`, `680eb6f2ca7cba1f4f12405d448edbe18fa7ecab`).
When updating the pin, copy both files from the same release and run `pnpm generate:api` to regenerate the API types
and operation metadata.
`pnpm-workspace.yaml` records pnpm 11's `allowBuilds` decisions (esbuild's postinstall
runs, the others are skipped) so `pnpm install` / `pnpm run` do not stop on
`ERR_PNPM_IGNORED_BUILDS`.

### Pre-IPO Financials

The IPO calendar's **Financials** badge opens registration statements without changing its row navigation. The detail tab
shows the income statement, balance sheet and cash flow statement by period end, with signed as-filed values, source-cell
date overrides and filing citations. A **Prospectus HTML** source badge identifies the filing source when available.
A duration with an unstated start shows the observed end and supported length beside “Start not stated.” A printed `$`
unit does not establish a reporting currency. Verified partial HTML gaps cite their filing and window; undated opening cash
is shown separately from dated facts and totals. Witnessed annual and interim balances remain separate. An unresolved
registration is not presented as an offering without statements.

## Slides

Open a call’s Slides tab to browse its presentation, zoom, or show the extracted text. “Find historical slides” looks for the same fiscal quarter in up to four earlier years. A comparison needs a unique matching title supported by both slides’ headings. Conflicting headings or insufficient text show an explanation instead of a guessed counterpart. After selecting a match, browse the historical deck independently.

Discovery requests an earlier-call list and at most four slide decks, only after activation. Historical reads include slide text in the existing request, with no extra title-only read. Changing the current page reuses those decks. Fresh cached data is reused for ten minutes; a later refresh can remove a comparison whose evidence changed. Markdown increases response size; normal API billing still applies.

## Routes

- `/` — landing page, API key input, and intro cards.
- `/$ticker` — overview of any instrument: a stock's company profile (e.g. `/AAPL`), a fund's profile (`/VOO`: net assets with scope, expense ratio, classes, composition source), an ETN's listing. The sidebar shows only the sections that exist for the instrument (its `datasets` in the API); an unknown symbol is one notice.
- `/funds` — every listed ETF and closed-end fund (type / structure filters, search, net assets).
- `/$ticker/filings` — SEC filings with filters, HTML/PDF viewers.
- `/$ticker/earnings-calls` — the company's earnings calls (Upcoming / Past, availability per call; a not-covered notice outside the coverage scope) and a company-wide keyword search over its transcripts ("Search this call", company scope).
- `/$ticker/earnings-calls/$eventId?tab=` — one call: header (time, status, materials) and tabs — Transcript (formats, versions, diff), Slides, Press release, Documents, Guidance & KPIs (SEC filing links, guidance history chart), Q&A, Participants, Metrics & diff (vs the prior call), Prosody, Price moves (minute returns of the call window next to what was being said — temporal coincidence, not cause; derived returns only; while the call is live the minute rows so far, marked "not settled", refreshed every minute) — the event's public broadcast (`video`, YouTube / Vimeo) behind a click-to-load facade above the tabs (nothing is requested from the platform's player before the click; a non-embeddable video is a link; collapsed under "Watch the broadcast" while the call is captured live), the webcast player's slides on the Slides tab synced to the recording (`timeline`; a click plays the call from that slide) — and a "Search this call" keyword search above the tabs (any word of the query may match; the management answer follows a matched analyst question) (hits play the recording or scroll the transcript, switching it to the Speakers format when needed; one-credit base cost per request). Every timestamp plays the recording (the first click loads it; nothing is fetched on page load) and a sticky mini-player above the other tabs controls it; the transcript marks where the Q&A starts (`qa_start_ms`). While the call is live: a live player (Tune in / From the beginning, jump to live, 1–2× behind the edge; hls.js on the URL of `GET /v1/events/{event_id}/live-audio`, asked again only before it expires) and the live transcript over the `/v1/stream` channel `events.live` with provisional speaker names, held back to the audio position and click-to-seek behind the edge; between the two a per-second price line of the call's stock (`price_tick` frames on the same socket, seeded from the live minute rows, on the transcript clock with the audio position marked; temporal coincidence, not cause; pre-market and after-hours bars are sparse, so missing seconds are gaps).
- `/$ticker/news?scope=&published=&item=&live=` — the company's news (SEC EDGAR filings and its own newsroom publications; wire services are never a source), newest first, paged by the API's cursor (Previous / Next). Filters: this company / whole market, "Company-published" (the company's own publications by CIK, with publication type and its newsroom categories / tags), source, kind, topic, earnings, date window. An item opens in a panel: the attribution block (publisher, original link, date, the API's statement, © holder, EDGAR form + accession), then the lede and Invinite's summary of the publication (never the publisher's own text or media), or "Headline and link only" without a summary; AI-extracted developments with claim status; the item's branded PDF (view, new tab, download); where it was seen. "Live" (PRO) adds new items over the `/v1/stream` channel `news` at the top.
- `/$ticker/financials?view=standardized|as-reported|flow|ratios|growth|cagr|segments|debt-schedules` — financial
  statements and metrics; Flow = a Sankey of one statement period from the detailed statements' calculation relationships
  (the old `/$ticker/financials-*` and `/$ticker/segmented-financials` URLs redirect here).
- `/$ticker/dividends` — dividends history.
- `/$ticker/stock-splits` — split history (stocks and funds).
- `/$ticker/insider-trades` — insider trades.
- `/$ticker/holdings` — a fund's composition and weights (issuer file or N-PORT, with its as-of date); not for stocks, ETNs or exchange-traded trusts such as GLD.
- `/$ticker/holders` — who holds a stock or fund: an overview per source (13F, N-PORT, ETF issuer files), each source's full list, 13F changes.
- `/earnings-calendar`, `/live-calls`, `/ipo-calendar`, `/market-holidays` — the market pages (the old
  `/$ticker/earnings-calendar`, `/$ticker/ipos` and `/$ticker/market-holidays` redirect to them).

The Market section includes US inflation, GDP and income, labor, and Treasury yields. Browse the Free series catalog at `/catalog?tab=macro`. Family pages link current observations to historical ranges with normal per-request credit billing.
