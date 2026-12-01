import type { InsiderPositionDetailResponse, InsiderPositionObservationsResponse, InsiderPositionsResponse, InsiderPositionSummary, InsiderResolvedPosition, InsiderUnresolvedPosition } from "@/lib/api/types";

const issuer = { cik: "0000320193", name: "Apple Inc.", symbol: "AAPL" };

const owner = { cik: "0000123456", name: "Example Insider", symbol: null };

export const common = { id: "common", share_basis: "reported", title: "Common shares", underlying_class_id: "common" };

const sourceUrl = "https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/ownership.xml";

const source: InsiderResolvedPosition["sources"][number] = {
    accepted_at: null,
    accession: "0000320193-26-000001",
    checksum: "checksum",
    document_url: sourceUrl,
    evidence: [{
        attachment: "field", document_ordinal: 2, field_path: "vesting", footnote_id: "F3",
        source_row_key: "row-2", text: "The units vest on the stated anniversary.",
    }],
    filed_at: "2026-11-12T14:00:00Z",
    locator: "Table II, row 2",
    report_date: "2026-11-10",
};

function grant(id: string, vestDate: string, target = false): InsiderResolvedPosition {
    return {
        accepted_at: null,
        account: { description: null, direct_indirect: "D", id: "direct", status: "proved" },
        effective_date: "2026-11-10",
        filed_at: source.filed_at,
        id,
        is_derivative: true,
        issuer,
        owner,
        position_id: id,
        quantity: "43901.000",
        quantity_basis: target ? "target" : "reported",
        report_date: source.report_date,
        resolution_status: "resolved",
        security_class: { ...common, id: "award", title: "Restricted Stock Units" },
        sources: [source],
        state: "open",
        stock_equivalent: {
            quantity: "43901.000",
            quantity_basis: target ? "target" : "reported",
            reasons: [],
            reporting_basis_date: "2026-11-10",
            security_class: common,
            sources: [],
            status: "eligible",
        },
        terms: {
            conversion_ratio: "1",
            exercise_date: null,
            exercise_price: null,
            expiration_date: null,
            exposure: "long_delivery",
            grant_date: "2026-11-10",
            maximum_multiplier: target ? "2" : null,
            minimum_multiplier: null,
            performance_condition: target ? "Subject to the reported performance goal." : null,
            performance_end: null,
            performance_start: null,
            settlement: "stock",
            vesting: [{ date: vestDate, fraction: "1", quantity: null }],
        },
        unit: "units",
    };
}

export const fixedGrant = grant("position-fixed", "2027-11-10");

export const targetGrant = grant("position-target", "2028-11-10", true);

export const issue: InsiderUnresolvedPosition = {
    candidate_position_ids: ["position-target"],
    id: "unresolved-match",
    issuer,
    message: "Grant identity could not be established.",
    observation_ids: ["obs-1"],
    owner: { ...owner, cik: "0000765432", name: "Unresolved Insider" },
    position_id: null,
    reason_codes: ["ambiguous_grant"],
    resolution_status: "unresolved",
    security_class: null,
    sources: [source],
};

const exampleTotals = { combined: "121957.125", performance_target: "43901.000", person_count: 1, position_count: 3, potential_stock: "43901.000", stock: "34155.125" };

const otherTotals = { combined: "25", performance_target: "5", person_count: 2, position_count: 2, potential_stock: "10", stock: "10" };

const smallTotals = { combined: "100", performance_target: "0", person_count: 1, position_count: 1, potential_stock: "0", stock: "100" };

export const summary: InsiderPositionSummary = {
    exclusions: [{ position_count: 2, reason: "ownership_overlap" }],
    issuer,
    other_owners: otherTotals,
    owners: [
        { owner, totals: exampleTotals },
        ...Array.from({ length: 5 }, (_, index) => ({ owner: { ...owner, cik: String(4000 + index), name: `Full-filter owner ${index + 2}` }, totals: smallTotals })),
    ],
    security_class: common,
    totals: { combined: "122482.125", performance_target: "43906.000", person_count: 8, position_count: 10, potential_stock: "43911.000", stock: "34665.125" },
};

export const meta: InsiderPositionsResponse["meta"] = {
    exclusions: [{ position_count: 1, reason: "ambiguous_grant" }],
    readiness: {
        coverage_end: "2026-11-12",
        coverage_start: null,
        last_report_date: "2026-11-10",
        missing_history: true,
        pending_rebuild: false,
        published_at: "2026-11-30T00:00:00Z",
        status: "partial",
    },
    resolved_count: 10,
    snapshot: "first.signature",
    snapshot_expires_at: "2026-12-01T00:00:00Z",
    summaries: [summary],
    unresolved_count: 1,
};

export const first: InsiderPositionsResponse = { data: [fixedGrant, issue], has_more: true, meta, next_cursor: "fixture-next.signature" };

export const second: InsiderPositionsResponse = { data: [targetGrant], has_more: false, meta, next_cursor: null };

export const detail: InsiderPositionDetailResponse = {
    data: targetGrant,
    lineage: [{ from_id: "position-prior", relationship: "corrected_to", sources: [], to_ids: [targetGrant.id] }],
    meta,
};

export const observationPage: InsiderPositionObservationsResponse = {
    data: [{
        accepted_at: null,
        effective_date: null,
        filed_at: source.filed_at,
        id: "obs-1",
        issuer,
        kind: "holding_snapshot",
        owner,
        position_id: targetGrant.position_id,
        quantity: "9007199254740993.125",
        quantity_basis: "target",
        report_date: source.report_date,
        source,
        supersedes_observation_ids: ["obs-before-correction"],
        underlying_quantity: null,
        unit: "units",
        unresolved_group_id: null,
    }],
    has_more: false,
    meta,
    next_cursor: null,
};
