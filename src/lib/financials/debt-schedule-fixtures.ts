/**
 * Test fixtures of `GET /v1/financials/debt-schedules` (tests only), shaped by the pinned contract: AAPL's FY2018 10-K
 * (the contract's example accession, term debt in millions), a 10-Q read only in part (a printed dash), a 10-Q without
 * a maturity table (`no_disclosure`) and an `accession=` read of a filing whose table could not be read (`unsupported`:
 * an empty page naming the reason).
 */
import type { V2DebtScheduleFiling, V2DebtSchedulesResponse } from "@/lib/api/types";

const AAPL_SOURCE = "https://www.sec.gov/Archives/edgar/data/320193";

export const AAPL_DEBT_SCHEDULE_10K: V2DebtScheduleFiling = {
    accession: "0000320193-18-000145",
    filed_at: "2018-11-05T13:04:28Z",
    form: "10-K",
    period_end: "2018-09-29",
    reason: null,
    schedules: [
        {
            as_of: "2018-09-29",
            basis: "principal",
            currency: "USD",
            printed_scale: "1000000",
            rows: [
                {
                    buckets: [
                        { amount: "8784000000", amount_status: "reported", concept: "us-gaap:LongTermDebtMaturitiesRepaymentsOfPrincipalInNextTwelveMonths", kind: "fiscal_year", label: "2019" },
                        { amount: "10500000000", amount_status: "reported", concept: "us-gaap:LongTermDebtMaturitiesRepaymentsOfPrincipalInYearTwo", kind: "fiscal_year", label: "2020" },
                        { amount: "11250000000", amount_status: "reported", concept: "us-gaap:LongTermDebtMaturitiesRepaymentsOfPrincipalInYearThree", kind: "fiscal_year", label: "2021" },
                        { amount: "9250000000", amount_status: "reported", concept: "us-gaap:LongTermDebtMaturitiesRepaymentsOfPrincipalInYearFour", kind: "fiscal_year", label: "2022" },
                        { amount: "8750000000", amount_status: "reported", concept: "us-gaap:LongTermDebtMaturitiesRepaymentsOfPrincipalInYearFive", kind: "fiscal_year", label: "2023" },
                        { amount: "54331000000", amount_status: "reported", concept: "us-gaap:LongTermDebtMaturitiesRepaymentsOfPrincipalAfterYearFive", kind: "thereafter", label: "Thereafter" },
                    ],
                    kind: "reported_category",
                    label: "Term debt",
                    parent_label: null,
                },
            ],
            scope: "term_notes",
        },
    ],
    source_url: `${AAPL_SOURCE}/000032019318000145/a10-k20189292018.htm`,
    status: "ready",
};

export const AAPL_DEBT_SCHEDULE_PARTIAL_10Q: V2DebtScheduleFiling = {
    accession: "0000320193-19-000066",
    filed_at: "2019-05-01T20:04:51Z",
    form: "10-Q",
    period_end: "2019-03-30",
    reason: "unproved_schedule",
    schedules: [
        {
            as_of: "2019-03-30",
            basis: "principal",
            currency: "USD",
            printed_scale: "1000000",
            rows: [
                {
                    buckets: [
                        { amount: "0", amount_status: "reported", concept: null, kind: "rolling", label: "Within one year" },
                        { amount: null, amount_status: "dash", concept: null, kind: "printed_range", label: "2020 - 2021" },
                        { amount: "1250000", amount_status: "reported", concept: null, kind: "thereafter", label: "Thereafter" },
                    ],
                    kind: "reported_category",
                    label: "Fixed-rate notes",
                    parent_label: "Term debt",
                },
                {
                    buckets: [
                        { amount: "21750000000", amount_status: "reported", concept: null, kind: "rolling", label: "Within one year" },
                        { amount: "40000000000", amount_status: "reported", concept: null, kind: "printed_range", label: "2020 - 2021" },
                    ],
                    kind: "reported_subtotal",
                    label: "Term debt",
                    parent_label: null,
                },
            ],
            scope: "aggregate_debt",
        },
    ],
    source_url: `${AAPL_SOURCE}/000032019319000066/a10-q20193302019.htm`,
    status: "partial",
};

export const AAPL_DEBT_SCHEDULE_NO_DISCLOSURE_10Q: V2DebtScheduleFiling = {
    accession: "0000320193-19-000010",
    filed_at: "2019-01-30T21:25:43Z",
    form: "10-Q",
    period_end: "2018-12-29",
    reason: "no_maturity_disclosure",
    schedules: [],
    source_url: `${AAPL_SOURCE}/000032019319000010/a10-q20191292018.htm`,
    status: "no_disclosure",
};

/** AAPL's window, newest report first; the partial filing makes the page's coverage partial. */
export const AAPL_DEBT_SCHEDULES: V2DebtSchedulesResponse = {
    data: [AAPL_DEBT_SCHEDULE_PARTIAL_10Q, AAPL_DEBT_SCHEDULE_NO_DISCLOSURE_10Q, AAPL_DEBT_SCHEDULE_10K],
    has_more: false,
    meta: { coverage: { state: "partial" } },
    next_cursor: null,
};

/** A window with no published filing yet. */
export const DEBT_SCHEDULES_PENDING: V2DebtSchedulesResponse = {
    data: [],
    has_more: false,
    meta: { coverage: { retry_after_s: 60, state: "pending" } },
    next_cursor: null,
};

/** `accession=` of a filing whose maturity table could not be read: an empty page with the reason. */
export const DEBT_SCHEDULE_UNSUPPORTED_READ: V2DebtSchedulesResponse = {
    data: [],
    has_more: false,
    meta: { coverage: { reason: "unproved_schedule", state: "partial" } },
    next_cursor: null,
};

export const UNSUPPORTED_ACCESSION = "0000320193-17-000070";

// Real shapes from `GET /v1/financials/debt-schedules` (2026-12-10), copied verbatim.

/** AAPL's FY2026 10-K: one unlabelled term-debt row, five years and Thereafter (total 78,678 million). */
export const AAPL_DEBT_SCHEDULE_10K_2026: V2DebtScheduleFiling = {
    accession: "0000320193-26-000026",
    filed_at: "2026-11-03T13:05:15Z",
    form: "10-K",
    period_end: "2026-09-26",
    reason: null,
    schedules: [
        {
            as_of: "2026-09-26",
            basis: "principal",
            currency: "USD",
            printed_scale: "1000000",
            rows: [
                {
                    buckets: [
                        {
                            amount: "9991000000",
                            amount_status: "reported",
                            concept: "{http://fasb.org/us-gaap/2026}LongTermDebtMaturitiesRepaymentsOfPrincipalInNextTwelveMonths",
                            kind: "printed_year",
                            label: "2027",
                        },
                        {
                            amount: "9300000000",
                            amount_status: "reported",
                            concept: "{http://fasb.org/us-gaap/2026}LongTermDebtMaturitiesRepaymentsOfPrincipalInYearTwo",
                            kind: "printed_year",
                            label: "2028",
                        },
                        {
                            amount: "5175000000",
                            amount_status: "reported",
                            concept: "{http://fasb.org/us-gaap/2026}LongTermDebtMaturitiesRepaymentsOfPrincipalInYearThree",
                            kind: "printed_year",
                            label: "2029",
                        },
                        {
                            amount: "4956000000",
                            amount_status: "reported",
                            concept: "{http://fasb.org/us-gaap/2026}LongTermDebtMaturitiesRepaymentsOfPrincipalInYearFour",
                            kind: "printed_year",
                            label: "2030",
                        },
                        {
                            amount: "3750000000",
                            amount_status: "reported",
                            concept: "{http://fasb.org/us-gaap/2026}LongTermDebtMaturitiesRepaymentsOfPrincipalInYearFive",
                            kind: "printed_year",
                            label: "2031",
                        },
                        {
                            amount: "45506000000",
                            amount_status: "reported",
                            concept: "{http://fasb.org/us-gaap/2026}LongTermDebtMaturitiesRepaymentsOfPrincipalAfterYearFive",
                            kind: "thereafter",
                            label: "Thereafter",
                        },
                    ],
                    kind: "reported_category",
                    label: null,
                    parent_label: null,
                },
            ],
            scope: "term_notes",
        },
    ],
    source_url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm",
    status: "ready",
};

/** PLD's Q3 2026 10-Q: two tables of different scope and scale; the rate-group table has a filer subtotal, child rows under an unprinted parent label, and dashes. */
export const PLD_DEBT_SCHEDULE_10Q_2026: V2DebtScheduleFiling = {
    accession: "0001193125-26-436160",
    filed_at: "2026-10-28T20:14:06Z",
    form: "10-Q",
    period_end: "2026-09-30",
    reason: null,
    schedules: [
        {
            as_of: "2026-09-30",
            basis: "principal",
            currency: "USD",
            printed_scale: "1000",
            rows: [
                {
                    buckets: [
                        {
                            amount: "1190519000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2026 (1)",
                        },
                        {
                            amount: "2045692000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2027 (1)",
                        },
                        {
                            amount: "2728004000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2028",
                        },
                        {
                            amount: "3391541000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2029",
                        },
                        {
                            amount: "3069278000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2030",
                        },
                        {
                            amount: "24925457000",
                            amount_status: "reported",
                            concept: null,
                            kind: "thereafter",
                            label: "Thereafter",
                        },
                    ],
                    kind: "reported_category",
                    label: null,
                    parent_label: null,
                },
            ],
            scope: "secured_and_unsecured_debt",
        },
        {
            as_of: "2026-09-30",
            basis: "principal",
            currency: "USD",
            printed_scale: "1000000",
            rows: [
                {
                    buckets: [
                        {
                            amount: "401000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2026",
                        },
                        {
                            amount: "2020000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2027",
                        },
                        {
                            amount: "2605000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2028",
                        },
                        {
                            amount: "3368000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2029",
                        },
                        {
                            amount: "27496000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "thereafter",
                            label: "Thereafter",
                        },
                    ],
                    kind: "reported_category",
                    label: "Fixed rate debt",
                    parent_label: null,
                },
                {
                    buckets: [
                        {
                            amount: "786000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2026",
                        },
                        {
                            amount: null,
                            amount_status: "dash",
                            concept: null,
                            kind: "printed_year",
                            label: "2027",
                        },
                        {
                            amount: null,
                            amount_status: "dash",
                            concept: null,
                            kind: "printed_year",
                            label: "2028",
                        },
                        {
                            amount: null,
                            amount_status: "dash",
                            concept: null,
                            kind: "printed_year",
                            label: "2029",
                        },
                        {
                            amount: null,
                            amount_status: "dash",
                            concept: null,
                            kind: "thereafter",
                            label: "Thereafter",
                        },
                    ],
                    kind: "reported_category",
                    label: "Credit facilities and commercial paper",
                    parent_label: "Variable rate debt",
                },
                {
                    buckets: [
                        {
                            amount: "4000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2026",
                        },
                        {
                            amount: "26000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2027",
                        },
                        {
                            amount: "13000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2028",
                        },
                        {
                            amount: "9000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2029",
                        },
                        {
                            amount: "2000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "thereafter",
                            label: "Thereafter",
                        },
                    ],
                    kind: "reported_category",
                    label: "Secured mortgage debt",
                    parent_label: "Variable rate debt",
                },
                {
                    buckets: [
                        {
                            amount: null,
                            amount_status: "dash",
                            concept: null,
                            kind: "printed_year",
                            label: "2026",
                        },
                        {
                            amount: null,
                            amount_status: "dash",
                            concept: null,
                            kind: "printed_year",
                            label: "2027",
                        },
                        {
                            amount: "110000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2028",
                        },
                        {
                            amount: "15000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2029",
                        },
                        {
                            amount: "495000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "thereafter",
                            label: "Thereafter",
                        },
                    ],
                    kind: "reported_category",
                    label: "Term loans",
                    parent_label: "Variable rate debt",
                },
                {
                    buckets: [
                        {
                            amount: "790000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2026",
                        },
                        {
                            amount: "26000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2027",
                        },
                        {
                            amount: "123000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2028",
                        },
                        {
                            amount: "24000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2029",
                        },
                        {
                            amount: "497000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "thereafter",
                            label: "Thereafter",
                        },
                    ],
                    kind: "reported_subtotal",
                    label: "Total variable rate debt",
                    parent_label: null,
                },
            ],
            scope: "borrowings_by_rate_group",
        },
    ],
    source_url: "https://www.sec.gov/Archives/edgar/data/1045609/000119312526436160/pld-20260930.htm",
    status: "ready",
};

/** KO's FY2025 10-K: a contractual table of two rows with ranges and dashes, and a tagged table of five years without a remainder bucket. */
export const KO_DEBT_SCHEDULE_10K_2025: V2DebtScheduleFiling = {
    accession: "0001628280-26-010047",
    filed_at: "2026-02-20T14:46:32Z",
    form: "10-K",
    period_end: "2025-12-31",
    reason: null,
    schedules: [
        {
            as_of: "2025-12-31",
            basis: "expected_cash_payments_excluding_noncash_debt",
            currency: "USD",
            printed_scale: "1000000",
            rows: [
                {
                    buckets: [
                        {
                            amount: "1763000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2026",
                        },
                        {
                            amount: null,
                            amount_status: "dash",
                            concept: null,
                            kind: "printed_range",
                            label: "2027-2028",
                        },
                        {
                            amount: null,
                            amount_status: "dash",
                            concept: null,
                            kind: "printed_range",
                            label: "2029-2030",
                        },
                        {
                            amount: null,
                            amount_status: "dash",
                            concept: null,
                            kind: "thereafter",
                            label: "2031 and Thereafter",
                        },
                    ],
                    kind: "reported_category",
                    label: "Current maturities of long-term debt",
                    parent_label: null,
                },
                {
                    buckets: [
                        {
                            amount: null,
                            amount_status: "dash",
                            concept: null,
                            kind: "printed_year",
                            label: "2026",
                        },
                        {
                            amount: "7702000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_range",
                            label: "2027-2028",
                        },
                        {
                            amount: "6547000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_range",
                            label: "2029-2030",
                        },
                        {
                            amount: "28374000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "thereafter",
                            label: "2031 and Thereafter",
                        },
                    ],
                    kind: "reported_category",
                    label: "Long-term debt, net of current maturities",
                    parent_label: null,
                },
            ],
            scope: "contractual_long_term_debt",
        },
        {
            as_of: "2025-12-31",
            basis: "principal",
            currency: "USD",
            printed_scale: "1000000",
            rows: [
                {
                    buckets: [
                        {
                            amount: "1822000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2026",
                        },
                        {
                            amount: "4817000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2027",
                        },
                        {
                            amount: "2923000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2028",
                        },
                        {
                            amount: "2955000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2029",
                        },
                        {
                            amount: "3411000000",
                            amount_status: "reported",
                            concept: null,
                            kind: "printed_year",
                            label: "2030",
                        },
                    ],
                    kind: "reported_category",
                    label: null,
                    parent_label: null,
                },
            ],
            scope: "long_term_debt_tagged",
        },
    ],
    source_url: "https://www.sec.gov/Archives/edgar/data/21344/000162828026010047/ko-20251231.htm",
    status: "ready",
};
