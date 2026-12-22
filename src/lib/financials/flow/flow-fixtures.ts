/**
 * Test fixtures of the Flow view (tests only): REAL detailed records with `calculation` — AAPL FY2026 Q4, NVDA FY2027
 * Q2, PNC FY2026 Q3, rendered by invinite-data-api's `render.ts` (detailed, `as_filed`) from its own fixtures on
 * 2026-12-11 (`fixtures/statements.json`, trimmed to the fields the builder reads) —, AAPL's live FY2026 Q4 revenue
 * segments (`fixtures/aapl-segments.json`) and the Products / Services rows its income statement prints under net sales
 * (`fixtures/aapl-members.json`, `member_facts`).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { StatementType, V2Segment, V2StatementPeriod } from "@/lib/api/types";

import { V2_STATEMENT_KEYS } from "@/lib/api/v2";

import type { FlowBasis } from "./types";

type FixtureFacts = Record<string, Record<string, unknown>>;

type FixturePeriod = {
    "accession": Partial<Record<StatementType, string>>;
    "as-reported": Partial<Record<StatementType, FixtureFacts>>;
    "standardized": Partial<Record<StatementType, FixtureFacts>>;
};

export type FlowFixtureName = "AAPL FY2026 Q4" | "NVDA FY2027 Q2" | "PNC FY2026 Q3";

// From the repository root (vitest's cwd): a jsdom test's `import.meta.url` is no file URL.
const read = (name: string) => JSON.parse(readFileSync(resolve(process.cwd(), "src/lib/financials/flow/fixtures", name), "utf8")) as unknown;

const STATEMENTS = read("statements.json") as Record<FlowFixtureName, FixturePeriod>;

export const AAPL_FY2026_Q4_SEGMENTS = (read("aapl-segments.json") as { data: Array<V2Segment> }).data;

/** AAPL FY2026 Q4 income statement `member_facts`: Products 82 904 M + Services 31 573 M = net sales. */
export const AAPL_FY2026_Q4_MEMBERS = (read("aapl-members.json") as { member_facts: Array<Record<string, unknown>> }).member_facts;

const COORDINATES: Record<FlowFixtureName, { cik: string; end: string; fq: number; fy: number; start: string; ticker: string }> = {
    "AAPL FY2026 Q4": { cik: "0000320193", end: "2026-09-26", fq: 4, fy: 2026, start: "2026-06-28", ticker: "AAPL" },
    "NVDA FY2027 Q2": { cik: "0001045810", end: "2026-07-26", fq: 2, fy: 2027, start: "2026-04-27", ticker: "NVDA" },
    "PNC FY2026 Q3": { cik: "0000713676", end: "2026-09-30", fq: 3, fy: 2026, start: "2026-07-01", ticker: "PNC" },
};

/** The facts record of one fixture statement (undefined when the fixture has none). */
export function fixtureFacts(name: FlowFixtureName, basis: FlowBasis, statement: StatementType): FixtureFacts | undefined {
    return STATEMENTS[name][basis][statement];
}

/**
 * A detailed period row (the API's shape, as `useV2FinancialsInfinite` hands it on) holding one fixture statement;
 * `memberFacts` = its `member_facts` (absent = none, like a standardized record).
 */
export function fixtureRow(
    name: FlowFixtureName,
    basis: FlowBasis,
    statement: StatementType,
    facts = fixtureFacts(name, basis, statement),
    memberFacts?: ReadonlyArray<Record<string, unknown>>,
): V2StatementPeriod {
    const at = COORDINATES[name];

    const accession = STATEMENTS[name].accession[statement] ?? "0000000000-00-000000";

    return {
        calendar_quarter: at.fq,
        calendar_year: at.fy,
        company: { cik: at.cik, ticker: at.ticker },
        // The period's reporting currency (both bases; Data API `currency`).
        currency: "USD",
        fiscal_quarter: at.fq,
        fiscal_year: at.fy,
        period: "quarterly",
        period_end: at.end,
        period_start: at.start,
        source: { accession, filed_at: "2026-10-31T20:01:00Z", form: at.fq === 4 ? "10-K" : "10-Q", is_preliminary: false, restated: false },
        statements: { [V2_STATEMENT_KEYS[statement]]: memberFacts ? { facts: facts ?? {}, member_facts: memberFacts } : { facts: facts ?? {} } },
    } as unknown as V2StatementPeriod;
}

const withDefaultReportedQuality = (entry: Record<string, unknown>): Record<string, unknown> => ("quality" in entry ? entry : { ...entry, quality: "reported" });

/**
 * SYNTHETIC reported-status scenario reusing only the captured geometry/labels for UI regression tests.
 * This is NOT provenance for the captured filing: in particular, AAPL Q4 differences are not reported facts.
 * Explicit `quality` values (including `null`, `"calculated"`, `"estimated"`) are preserved unchanged.
 * The original fixtureRow and statements.json remain untouched and must return unknown eligibility.
 */
export function syntheticReportedRow(...args: Parameters<typeof fixtureRow>): V2StatementPeriod {
    const [name, basis, statement, suppliedFacts, suppliedMembers] = args;

    const facts = Object.fromEntries(Object.entries(suppliedFacts ?? fixtureFacts(name, basis, statement) ?? {}).map(([key, fact]) => [key, withDefaultReportedQuality(fact)]));

    const members = suppliedMembers?.map(member => withDefaultReportedQuality(member));

    return fixtureRow(name, basis, statement, facts, members);
}
