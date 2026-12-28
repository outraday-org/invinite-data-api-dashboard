import type { BulkDownload, BulkExport, BulkExportCreated, BulkExportsResponse, BulkFile, BulkFilesResponse } from "@/lib/api/types";

/**
 * Bulk data fixtures (tests only), shaped like `openapi.json`: parsed/raw SEC files with credit prices,
 * SEC company exports, Metrics full & incremental update exports (empty, removal-only, changed, expired <= 60d,
 * expired > 60d), and download answers with signed URLs.
 */

export const BULK_FILE_PARSED: BulkFile = {
    bytes: 48_213_377,
    content_type: "application/gzip",
    coverage_end: "2026-09-30",
    coverage_start: "2026-07-01",
    credits: 49,
    dataset: "f13",
    file_id: "bf_01JDXQ8M6V3S2T4N5P7R9K0W1Y",
    filename: "sec-f13-2026q3.csv.gz",
    format: "csv_gz",
    kind: "parsed",
    period_key: "2026q3",
    released_at: "2026-10-15",
    row_count: 3_184_212,
    schema_version: "f13.v1",
    sha256: "9f2c4e8a1b7d3f6e0a5c9b2d8e4f7a1c3b6d9e2f5a8c1b4d7e0f3a6c9b2e5d8f",
    superseded_by: null,
};

export const BULK_FILE_SUPERSEDED: BulkFile = {
    ...BULK_FILE_PARSED,
    file_id: "bf_01JDXQ8M6V3S2T4N5P7R9K0W1Z",
    row_count: 3_184_001,
    sha256: "1f2c4e8a1b7d3f6e0a5c9b2d8e4f7a1c3b6d9e2f5a8c1b4d7e0f3a6c9b2e5d8f",
    superseded_by: BULK_FILE_PARSED.file_id,
};

export const BULK_FILE_RAW_CSV: BulkFile = {
    bytes: 2_048_111,
    content_type: "text/csv",
    coverage_end: null,
    coverage_start: null,
    credits: 3,
    dataset: "icsc",
    file_id: "bf_01JDXQ8M6V3S2T4N5P7R9K0W20",
    filename: "sec-icsc-2026.csv",
    format: "csv",
    kind: "raw",
    period_key: "2026",
    released_at: "2026-11-02",
    row_count: null,
    schema_version: null,
    sha256: "2f2c4e8a1b7d3f6e0a5c9b2d8e4f7a1c3b6d9e2f5a8c1b4d7e0f3a6c9b2e5d8f",
    superseded_by: null,
};

export const BULK_FILES_PAGE: BulkFilesResponse = {
    data: [BULK_FILE_RAW_CSV, BULK_FILE_PARSED],
    has_more: true,
    meta: {},
    next_cursor: "c_files_2",
};

const EXPORT_BASE: BulkExport = {
    as_of: null,
    basis: null,
    bytes: null,
    changed_rows: null,
    columns: null,
    company_ciks: [],
    coverage: null,
    created_at: "2026-12-26T16:05:00Z",
    credits: null,
    dataset: "f13",
    date_field: "filed_date",
    error_code: null,
    expires_at: null,
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J0K",
    filename: null,
    filer_ciks: [],
    finished_at: null,
    format: "csv_gz",
    from: "2026-01-01",
    kind: null,
    removed_rows: null,
    request: null,
    resolved_columns: null,
    row_count: null,
    schema_version: null,
    sha256: null,
    snapshot_at: null,
    started_at: null,
    status: "queued",
    to: "2026-06-30",
    update_key: null,
    update_of: null,
    value_count: null,
};

export const BULK_EXPORT_QUEUED: BulkExport = {
    ...EXPORT_BASE,
    dataset: "nport",
    date_field: "report_date",
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J0M",
    filer_ciks: ["0000036405"],
};

export const BULK_EXPORT_READY: BulkExport = {
    ...EXPORT_BASE,
    bytes: 1_830_417,
    company_ciks: ["0000320193"],
    coverage: { from: "2026-03-01", reason: "before_postgres_window", releases: ["2026q1", "2026q2"], scope: null, through: "2026-06-30" },
    created_at: "2026-12-26T15:58:02Z",
    credits: 21,
    date_field: "period_of_report",
    expires_at: "2099-12-03T16:01:44Z",
    filename: "sec-f13-export-2026-01-01-2026-06-30.csv.gz",
    finished_at: "2026-12-26T16:01:44Z",
    row_count: 20_517,
    schema_version: "f13.v1",
    sha256: "4b7e1d9c2a5f8e3b6d0c4a7f1e9b2d5c8a3f6e1b4d7c0a9e2f5b8d1c4a7e3f6b",
    started_at: "2026-12-26T15:58:10Z",
    status: "ready",
    value_count: 20_517,
};

export const BULK_EXPORT_READY_NPORT: BulkExport = {
    ...BULK_EXPORT_READY,
    coverage: { from: "2026-01-01", reason: null, releases: ["2026q1"], scope: "listed_funds_full_unlisted_funds_holders_only", through: "2026-06-30" },
    dataset: "nport",
    date_field: "report_date",
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J0P",
    filename: "sec-nport-export-2026-01-01-2026-06-30.csv.gz",
    schema_version: "nport.v1",
};

export const BULK_EXPORT_EXPIRED: BulkExport = {
    ...BULK_EXPORT_READY,
    expires_at: "2026-11-01T00:00:00Z",
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J0Q",
    status: "expired",
};

export const BULK_EXPORT_FAILED: BulkExport = {
    ...EXPORT_BASE,
    company_ciks: ["0000789019"],
    error_code: "scratch_full",
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J0R",
    finished_at: "2026-12-26T16:03:00Z",
    started_at: "2026-12-26T16:02:00Z",
    status: "failed",
};

export const BULK_EXPORT_METRICS_READY: BulkExport = {
    ...EXPORT_BASE,
    as_of: null,
    basis: "ttm",
    bytes: 420_000,
    changed_rows: null,
    columns: ["is_total_revenue", "ratio_net_margin_pct@annual"],
    company_ciks: [],
    created_at: "2026-12-26T15:00:00Z",
    credits: 11,
    dataset: "metrics",
    date_field: null,
    expires_at: "2099-12-27T15:00:10Z",
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J10",
    filename: "invinite-metrics-latest.csv",
    finished_at: "2026-12-26T15:00:10Z",
    format: "csv",
    from: null,
    kind: "full",
    removed_rows: null,
    request: {
        as_of: null,
        basis: "ttm",
        changed_since: null,
        columns: ["is_total_revenue", "ratio_net_margin_pct@annual"],
        company: null,
        from: null,
        include_delisted: false,
        to: null,
        update_of: null,
    },
    resolved_columns: [
        { basis: "ttm", key: "is_total_revenue", name: "is_total_revenue", unit: "usd" },
        { basis: "annual", key: "ratio_net_margin_pct", name: "ratio_net_margin_pct@annual", unit: "percent" },
    ],
    row_count: 5_500,
    schema_version: "metrics.v1",
    sha256: "7b7e1d9c2a5f8e3b6d0c4a7f1e9b2d5c8a3f6e1b4d7c0a9e2f5b8d1c4a7e3f6b",
    snapshot_at: "2026-12-26T15:00:05Z",
    started_at: "2026-12-26T15:00:01Z",
    status: "ready",
    to: null,
    update_key: ["cik"],
    update_of: null,
    value_count: 11_000,
};

export const BULK_EXPORT_METRICS_EXPIRED_RECENT: BulkExport = {
    ...BULK_EXPORT_METRICS_READY,
    created_at: "2026-12-20T15:00:00Z",
    expires_at: "2026-12-21T15:00:10Z",
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J11",
    finished_at: "2026-12-20T15:00:10Z",
    snapshot_at: "2026-12-20T15:00:05Z",
    status: "expired",
};

export const BULK_EXPORT_METRICS_EXPIRED_OLD: BulkExport = {
    ...BULK_EXPORT_METRICS_READY,
    created_at: "2026-09-01T15:00:00Z",
    expires_at: "2026-09-02T15:00:10Z",
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J12",
    finished_at: "2026-09-01T15:00:10Z",
    snapshot_at: "2026-09-01T15:00:05Z",
    status: "expired",
};

export const BULK_EXPORT_METRICS_UPDATE_EMPTY: BulkExport = {
    ...BULK_EXPORT_METRICS_READY,
    bytes: 120,
    changed_rows: 0,
    credits: 0,
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J13",
    filename: "invinite-metrics-changes-empty.csv",
    kind: "update",
    removed_rows: 0,
    row_count: 0,
    update_of: BULK_EXPORT_METRICS_READY.export_id,
    value_count: 0,
};

export const BULK_EXPORT_METRICS_UPDATE_REMOVAL_ONLY: BulkExport = {
    ...BULK_EXPORT_METRICS_UPDATE_EMPTY,
    bytes: 340,
    changed_rows: 0,
    credits: 0,
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J14",
    filename: "invinite-metrics-changes-removals.csv",
    removed_rows: 3,
    row_count: 0,
    value_count: 0,
};

export const BULK_EXPORT_METRICS_UPDATE_CHANGED: BulkExport = {
    ...BULK_EXPORT_METRICS_UPDATE_EMPTY,
    bytes: 2_400,
    changed_rows: 12,
    credits: 5,
    export_id: "bx_01JDXR2A4B6C8D0E2F4G6H8J15",
    filename: "invinite-metrics-changes-12.csv",
    removed_rows: 1,
    row_count: 12,
    value_count: 24,
};

export const bulkExportsPage = (rows: Array<BulkExport>): BulkExportsResponse => ({ data: rows, has_more: false, meta: {}, next_cursor: null });

/** A download answer: `url` is the signed link the page must never keep. */
export const BULK_SIGNED_URL = "https://storage.example.com/bulk/sec-f13-2026q3.csv.gz?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=fixture-signature";

export const bulkDownload = (): BulkDownload => ({
    bytes: 48_213_377,
    content_type: "application/gzip",
    expires_at: "2026-12-26T17:00:00Z",
    filename: "sec-f13-2026q3.csv.gz",
    sha256: "9f2c4e8a1b7d3f6e0a5c9b2d8e4f7a1c3b6d9e2f5a8c1b4d7e0f3a6c9b2e5d8f",
    url: BULK_SIGNED_URL,
});

export const bulkExportCreated = (row: BulkExport, withDownload = false): BulkExportCreated => ({
    ...row,
    download: withDownload ? { ...bulkDownload(), filename: row.filename ?? "export.csv" } : null,
});
