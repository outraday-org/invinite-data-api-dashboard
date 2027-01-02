import type {
    V2InsiderDetail,
    V2InsiderPerformance,
    V2InsiderPortfolio,
    V2InsiderPortfolioChangesResponse,
    V2InsiderTrade,
    V2InsiderTradesResponse,
    V2PoliticianDetail,
    V2PoliticianPerformance,
    V2PoliticianPortfolio,
    V2PoliticianTrade,
    V2PoliticianTradesResponse,
    V2ReturnsAfter,
} from "@/lib/api/types";

/**
 * Test fixtures of the politician / insider person families (Data API 19.7.0), written in the contract's shape (the spec
 * carries no examples for these schemas): Nancy Pelosi (`P000197`), Steven P. Jobs (reporting owner `1007844`) and trades
 * of both families.
 */

const horizons = (m1: null | number, m3: null | number, m6: null | number, y1: null | number) => ({ m1, m3, m6, y1 });

/** A purchase 3 months on: +9 % from the trade day, +6 % from the filing day, 2 % / 1 % over SPY. */
export const RETURNS_AFTER: V2ReturnsAfter = {
    basis_symbol: "NVDA",
    benchmark: "SPY",
    excess_from_filed_date: horizons(0.002, 0.01, null, null),
    excess_from_trade_date: horizons(0.004, 0.02, null, null),
    from_filed_date: horizons(0.01, 0.06, null, null),
    from_trade_date: horizons(0.02, 0.09, null, null),
};

/** A sale after which the stock fell: the good outcome. */
export const RETURNS_AFTER_SALE: V2ReturnsAfter = {
    basis_symbol: "AAPL",
    benchmark: "SPY",
    excess_from_filed_date: horizons(-0.01, -0.03, null, null),
    excess_from_trade_date: horizons(-0.02, -0.04, null, null),
    from_filed_date: horizons(-0.02, -0.05, null, null),
    from_trade_date: horizons(-0.03, -0.06, null, null),
};

const stat = (trades: number, hitRate: number, avgExcess: number) => ({ avg_excess: avgExcess, avg_return: avgExcess + 0.01, hit_rate: hitRate, median_excess: avgExcess, trades });

const noStats = { m1: null, m3: null, m6: null, y1: null };

export const POLITICIAN_DETAIL: V2PoliticianDetail = {
    chamber: "house",
    district: 11,
    first_name: "Nancy",
    id: "P000197",
    in_office: true,
    last_name: "Pelosi",
    meta: { resolved: null },
    name: "Nancy Pelosi",
    party: "Democrat",
    portfolio: { as_of: "2026-12-01", est_value_max: 120_000_000, est_value_min: 60_000_000, estimated: true, positions: 14 },
    return_stats: {
        purchase: { from_filed_date: { ...noStats, m3: stat(23, 0.65, 0.041) }, from_trade_date: { ...noStats, m3: stat(23, 0.7, 0.05) } },
        sale: { from_filed_date: { ...noStats, m3: stat(9, 0.44, -0.012) }, from_trade_date: noStatsBasis() },
    },
    state: "CA",
    stats: { last_filed_at: "2026-12-03", last_transaction_date: "2026-11-20", trades_12m: 31 },
    terms: [{ chamber: "house", district: 11, end_date: "2027-01-03", party: "Democrat", start_date: "2025-01-03", state: "CA" }],
};

function noStatsBasis() {
    return noStats;
}

/** The same member as the API answers a NAME (`nancy-pelosi`): `meta.resolved` names the match. */
export const POLITICIAN_DETAIL_BY_NAME: V2PoliticianDetail = { ...POLITICIAN_DETAIL, meta: { resolved: { id: "P000197", input: "nancy-pelosi", name: "Nancy Pelosi" } } };

export const POLITICIAN_TRADE: V2PoliticianTrade = {
    amount: { high: 500_000, label: "$250,001 - $500,000", low: 250_001 },
    asset: { company: { cik: "0001045810", name: "NVIDIA Corp", ticker: "NVDA" }, name: "NVIDIA Corporation - Common Stock", ticker: "NVDA", type: "stock" },
    comment: null,
    description: null,
    filed_at: "2026-12-03",
    filing: { id: "20033501", report_url: "https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/20033501.pdf", type: "ptr" },
    filing_lag_days: 12,
    filing_status: "parsed",
    id: "pt-1",
    notification_date: "2026-11-25",
    option: null,
    owner: "spouse",
    politician: { chamber: "house", district: 11, id: "P000197", name: "Nancy Pelosi", party: "Democrat", state: "CA" },
    returns_after: RETURNS_AFTER,
    side: "purchase",
    transaction_date: "2026-11-21",
};

export const POLITICIAN_SALE: V2PoliticianTrade = {
    ...POLITICIAN_TRADE,
    amount: { high: 1_000_000, label: "$500,001 - $1,000,000", low: 500_001 },
    asset: { company: { cik: "0000320193", name: "Apple Inc.", ticker: "AAPL" }, name: "Apple Inc. - Common Stock", ticker: "AAPL", type: "stock" },
    filed_at: "2026-11-18",
    id: "pt-2",
    returns_after: RETURNS_AFTER_SALE,
    side: "sale",
    transaction_date: "2026-11-10",
};

export const POLITICIAN_TRADES: V2PoliticianTradesResponse = {
    data: [POLITICIAN_TRADE, POLITICIAN_SALE],
    has_more: false,
    meta: {},
    next_cursor: null,
};

export const INSIDER_TRADE: V2InsiderTrade = {
    accession_number: "0001214156-26-000007",
    acquired_disposed: "D",
    cik: "0000320193",
    coding_code: "S",
    conversion_exercise_price: null,
    deemed_execution_date: null,
    direct_indirect: "D",
    exercise_date: null,
    expiration_date: null,
    filed_at: "2026-12-03T22:01:05Z",
    footnotes: null,
    id: "it-1",
    is_10b5_1: null,
    is_derivative: false,
    kind: "sale",
    nature_of_ownership: null,
    owner_cik: "0001214156",
    period_of_report: "2026-12-01",
    reporting_person_is_director: false,
    reporting_person_is_officer: true,
    reporting_person_is_other: false,
    reporting_person_is_ten_percent_owner: false,
    reporting_person_name: "Cook Timothy D",
    reporting_person_officer_title: "Chief Executive Officer",
    returns_after: RETURNS_AFTER_SALE,
    security_title: "Common Stock",
    share_class: null,
    share_price: 254.12,
    shares: 129_963,
    shares_owned_following_transaction: 3_280_180,
    total: 33_026_197.56,
    trade_id: "trade-ades-fixtures-1",
    transaction_date: "2026-12-01",
    underlying_security_title: null,
    underlying_shares: null,
};

/** A grant (code A): no `returns_after`, the table shows "—". */
export const INSIDER_GRANT: V2InsiderTrade = { ...INSIDER_TRADE, acquired_disposed: "A", coding_code: "A", id: "it-2", kind: "grant", returns_after: null, transaction_date: "2026-11-15" };

export const INSIDER_TRADES: V2InsiderTradesResponse = {
    data: [INSIDER_TRADE, INSIDER_GRANT],
    has_more: false,
    meta: {},
    next_cursor: null,
};

export const INSIDER_DETAIL: V2InsiderDetail = {
    active_issuer_count: 1,
    entity_kind: "person",
    first_filed_at: "2003-02-01T00:00:00Z",
    issuer_count: 2,
    last_filed_at: "2026-12-03T22:01:05Z",
    links: { filer: "/v1/filers/1007844", positions: "/v1/insider-positions?owner=1007844", sale_notices: "/v1/insider-sale-notices?owner=1007844", trades: "/v1/insider-trades?owner=1007844" },
    meta: { resolved: null },
    name: "Jobs Steven P",
    name_variants: ["Jobs Steven P", "JOBS STEVEN P"],
    owner_cik: "0001007844",
    portfolio: { as_of: "2026-12-01", positions: 2, priced_weight: 1, value: 4_500_000_000 },
    relationships: [{
        company: { cik: "0000320193", name: "Apple Inc.", ticker: "AAPL" },
        first_filed_at: "2003-02-01T00:00:00Z",
        is_active: true,
        is_director: true,
        is_officer: true,
        is_ten_percent_owner: false,
        last_filed_at: "2026-12-03T22:01:05Z",
        latest_shares: 5_426_000,
        officer_title: "Chief Executive Officer",
        officer_titles: ["Chief Executive Officer"],
        other_text: null,
    }],
    return_stats: {
        purchase: { from_filed_date: { ...noStats, m3: stat(5, 0.6, 0.03) }, from_trade_date: noStats },
        sale: { from_filed_date: { ...noStats, m3: stat(12, 0.5, 0.01) }, from_trade_date: noStats },
    },
};

export const INSIDER_DETAIL_BY_NAME: V2InsiderDetail = { ...INSIDER_DETAIL, meta: { resolved: { id: "1007844", input: "steven-jobs", name: "Jobs Steven P" } } };

const AAPL_POSITION = { asset_type: "common_stock", company: { cik: "0000320193", name: "Apple Inc.", ticker: "AAPL" }, name: "Apple Inc.", priced: true, sector: "Technology", shares: 5_426_000, source: "position", ticker: "AAPL", value: 1_400_000_000, value_high: null, value_low: null, weight: 0.7 } as const;

export const INSIDER_PORTFOLIO: V2InsiderPortfolio = {
    as_of: "2026-12-01",
    coverage: { positions_priced: 2, positions_total: 2, priced_weight: 1, statement: "Every position the insider reported on Forms 3, 4 and 5." },
    estimated: false,
    meta: { as_of_resolved: { close_date: "2026-12-01", requested: null, snapshot_date: "2026-12-01" }, resolved: null },
    method: "Shares reported after each transaction, valued at the close.",
    positions: [AAPL_POSITION, { ...AAPL_POSITION, company: { cik: "0001045810", name: "NVIDIA Corp", ticker: "NVDA" }, name: "NVIDIA Corp", sector: "Semiconductors", ticker: "NVDA", value: 600_000_000, weight: 0.3 }],
    sectors: [{ sector: "Technology", weight: 0.7 }, { sector: "Semiconductors", weight: 0.3 }],
};

export const POLITICIAN_PORTFOLIO: V2PoliticianPortfolio = {
    as_of: "2026-12-01",
    coverage: { positions_priced: 1, positions_total: 2, priced_weight: 0.6, statement: "Annual report holdings and later trades." },
    estimated: true,
    meta: { as_of_resolved: { close_date: "2026-12-01", requested: null, snapshot_date: "2026-12-01" }, resolved: null },
    method: "Filed value ranges are valued at the midpoint; later trades move the position.",
    positions: [
        { ...AAPL_POSITION, source: "annual_report", value: 25_000_000, weight: 0.6 },
        { asset_type: "private", company: null, name: "Pelosi Family Partnership", priced: false, sector: "Other", shares: null, source: "annual_report", ticker: null, value: null, value_high: 50_000_000, value_low: 25_000_001, weight: 0.4 },
    ],
    sectors: [{ sector: "Technology", weight: 0.6 }, { sector: "Other", weight: 0.4 }],
};

const series = [{ date: "2026-01-02", index: 100 }, { date: "2026-06-01", index: 118.5 }, { date: "2026-12-01", index: 131.2 }];

const returns = { m1: 0.021, m3: 0.054, since_start: 0.312, y1: 0.264, ytd: 0.312 };

export const POLITICIAN_PERFORMANCE: V2PoliticianPerformance = { estimated: true, meta: { resolved: null }, method: "Index of the estimated portfolio, rebalanced on each disclosure.", positions_count: 14, priced_weight: 0.8, returns, series };

export const INSIDER_PERFORMANCE: V2InsiderPerformance = { estimated: false, meta: { resolved: null }, method: "Time-weighted index of the reported positions.", positions_count: 1, priced_weight: 1, returns, series };

export const INSIDER_CHANGES: V2InsiderPortfolioChangesResponse = {
    data: [{
        date: "2026-12-01",
        items: [{
            after: { shares: 3_280_180, value: 800_000_000, weight: 0.55 },
            before: { shares: 3_410_143, value: 830_000_000, weight: 0.6 },
            change: "decreased",
            codes: ["S"],
            company: { cik: "0000320193", name: "Apple Inc.", ticker: "AAPL" },
            name: "Common Stock",
            ticker: "AAPL",
            transaction_ids: ["it-1"],
        }],
    }],
    has_more: true,
    meta: {},
    next_cursor: "cursor-2",
};
