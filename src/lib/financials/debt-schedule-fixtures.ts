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
