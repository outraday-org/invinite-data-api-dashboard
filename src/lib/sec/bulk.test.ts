import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { ApiRequestError, fromSerialized, throwApiError } from "@/lib/api/errors";

import {
    buildMetricsUpdateBody,
    BULK_EXPORT_DATASETS,
    BULK_EXPORT_FORMATS,
    BULK_FILE_DATASETS,
    BULK_FILE_FORMATS,
    bulkExportFieldKeyOf,
    bulkFilesQuery,
    bulkRefusalText,
    DATE_FIELDS_BY_DATASET,
    emptyBulkExportForm,
    estimateMetricsCredits,
    EXPORT_STATUS_INFO,
    exportCoverageNotes,
    exportRowTitle,
    FORMATS_BY_KIND,
    isExportDownloadable,
    isUpdateBaseCandidate,
    isUpdateBaseWithin60Days,
    kindPatch,
    metricsFieldSupportsHistory,
    NPORT_EXPORT_SCOPE_TEXT,
    parsePrefillColumns,
    periodText,
    takeDownloadUrl,
    toCreateBulkExportBody,
    updateOutcomeText,
    withDataset,
} from "./bulk";
import {
    BULK_EXPORT_EXPIRED,
    BULK_EXPORT_METRICS_EXPIRED_OLD,
    BULK_EXPORT_METRICS_EXPIRED_RECENT,
    BULK_EXPORT_METRICS_READY,
    BULK_EXPORT_METRICS_UPDATE_CHANGED,
    BULK_EXPORT_METRICS_UPDATE_EMPTY,
    BULK_EXPORT_METRICS_UPDATE_REMOVAL_ONLY,
    BULK_EXPORT_QUEUED,
    BULK_EXPORT_READY,
    BULK_EXPORT_READY_NPORT,
    BULK_FILE_PARSED,
    BULK_FILE_RAW_CSV,
    BULK_SIGNED_URL,
    bulkDownload,
} from "./bulk-fixtures";

const spec = JSON.parse(readFileSync(resolve(__dirname, "../../../openapi.json"), "utf8")) as { components: { schemas: Record<string, { properties: Record<string, { enum?: Array<string> }> }> } };

const enumOf = (schema: string, field: string) => spec.components.schemas[schema].properties[field].enum;

describe("the words follow the contract's enums", () => {
    it("data sets, kinds, formats, statuses and date fields", () => {
        expect([...BULK_FILE_DATASETS].sort()).toEqual([...enumOf("BulkFile", "dataset")!].sort());

        expect([...BULK_EXPORT_DATASETS].sort()).toEqual([...enumOf("BulkExport", "dataset")!].sort());

        expect([...BULK_EXPORT_FORMATS].sort()).toEqual([...enumOf("BulkExport", "format")!].sort());

        expect([...FORMATS_BY_KIND.parsed, ...FORMATS_BY_KIND.raw].sort()).toEqual([...enumOf("BulkFile", "format")!].sort());

        expect([...BULK_FILE_FORMATS].sort()).toEqual([...enumOf("BulkFile", "format")!].sort());

        expect(Object.keys(EXPORT_STATUS_INFO).sort()).toEqual([...enumOf("BulkExport", "status")!].sort());

        expect([...new Set(Object.values(DATE_FIELDS_BY_DATASET).flat())].sort()).toEqual([...enumOf("BulkExport", "date_field")!].sort());

        expect(EXPORT_STATUS_INFO.expired.meaning).toContain("24 hours");

        expect(EXPORT_STATUS_INFO.expired.meaning).not.toContain("7 days");
    });
});

describe("Files filters", () => {
    it("the URL state → the request; a format the kind lacks is not sent; superseded only when true", () => {
        expect(bulkFilesQuery({ dataset: "nport", format: "parquet", from: "2026-01-01", kind: "parsed", superseded: true, to: "2026-03-31" })).toEqual({
            dataset: "nport",
            format: "parquet",
            includeSuperseded: true,
            kind: "parsed",
            releasedFrom: "2026-01-01",
            releasedTo: "2026-03-31",
        });

        expect(bulkFilesQuery({ format: "zip", kind: "parsed" }).format).toBeUndefined();

        expect(bulkFilesQuery({}).includeSuperseded).toBeUndefined();

        // A reversed release range (a typed URL) is sent in order, never as an empty window.
        expect(bulkFilesQuery({ from: "2026-06-30", to: "2026-01-01" })).toMatchObject({ releasedFrom: "2026-01-01", releasedTo: "2026-06-30" });
    });

    it("a changed kind keeps a format only when the kind has it", () => {
        expect(kindPatch({ format: "zip" }, "parsed")).toEqual({ format: undefined, kind: "parsed" });

        expect(kindPatch({ format: "csv" }, "raw")).toEqual({ format: "csv", kind: "raw" });

        expect(kindPatch({ format: "parquet", kind: "parsed" }, undefined)).toEqual({ format: "parquet", kind: undefined });
    });

    it("a file's period: the key and its coverage days, or the key alone", () => {
        expect(periodText(BULK_FILE_PARSED)).toBe("2026q3 · Jul 1, 2026 – Sep 30, 2026");

        expect(periodText(BULK_FILE_RAW_CSV)).toBe("2026");
    });
});

describe("export form (SEC and metrics)", () => {
    const filledSec = { ...emptyBulkExportForm("f13"), company: ["AAPL"], from: "2026-01-01", maxCredits: "50", to: "2026-06-30" };

    it("builds SEC body with explicit positive max_credits, companies, filers, date field and format", () => {
        expect(toCreateBulkExportBody({ ...filledSec, dateField: "period_of_report", filer: "0000102909, abc 2012383", format: "parquet" })).toEqual({
            body: { company: ["AAPL"], dataset: "f13", date_field: "period_of_report", filer: ["102909", "2012383"], format: "parquet", from: "2026-01-01", max_credits: 50, to: "2026-06-30" },
            errors: {},
        });
    });

    it("builds Metrics body preserving mixed-period pins, all-fields wildcard, modes, and required positive max_credits", () => {
        const metricsForm = {
            ...emptyBulkExportForm("metrics"),
            basis: "ttm" as const,
            columns: [
                { field: "is_total_revenue", id: "c1" },
                { basis: "annual" as const, field: "ratio_net_margin_pct", id: "c2" },
            ],
            maxCredits: "120",
        };

        expect(toCreateBulkExportBody(metricsForm)).toEqual({
            body: {
                basis: "ttm",
                columns: ["is_total_revenue", "ratio_net_margin_pct@annual"],
                dataset: "metrics",
                format: "csv",
                max_credits: 120,
            },
            errors: {},
        });

        expect(toCreateBulkExportBody({ ...metricsForm, allFields: true, asOf: "2026-03-31", includeDelisted: true, metricsMode: "as_of" })).toEqual({
            body: {
                as_of: "2026-03-31",
                basis: "ttm",
                columns: ["*"],
                dataset: "metrics",
                format: "csv",
                include_delisted: true,
                max_credits: 120,
            },
            errors: {},
        });

        expect(toCreateBulkExportBody({ ...metricsForm, from: "2026-01-01", metricsMode: "range", to: "2026-03-31" })).toEqual({
            body: {
                basis: "ttm",
                columns: ["is_total_revenue", "ratio_net_margin_pct@annual"],
                dataset: "metrics",
                format: "csv",
                from: "2026-01-01",
                max_credits: 120,
                to: "2026-03-31",
            },
            errors: {},
        });
    });

    it("refuses unlimited/zero/negative max_credits and invalid SEC/metrics inputs", () => {
        expect(toCreateBulkExportBody({ ...filledSec, maxCredits: "" }).errors).toEqual({ max_credits: "Enter a positive whole number of credits." });

        expect(toCreateBulkExportBody({ ...filledSec, maxCredits: "0" }).errors).toEqual({ max_credits: "Enter a positive whole number of credits." });

        expect(toCreateBulkExportBody({ ...filledSec, maxCredits: "-5" }).errors).toEqual({ max_credits: "Enter a positive whole number of credits." });

        expect(toCreateBulkExportBody({ ...emptyBulkExportForm("metrics"), maxCredits: "50" }).errors).toEqual({ columns: "Pick at least one column or choose All fields." });

        expect(toCreateBulkExportBody({ ...filledSec, company: [] }).errors).toEqual({ company: "Pick at least one company or enter a filer CIK." });

        expect(toCreateBulkExportBody({ ...filledSec, from: "2026-07-01" }).errors).toEqual({ to: "The last day is before the first day." });

        expect(toCreateBulkExportBody({ ...filledSec, from: "2010-01-01" }).errors).toEqual({ to: "At most 3,660 days." });

        expect(toCreateBulkExportBody({ ...filledSec, from: "" }).errors).toEqual({ from: "Pick the first day of the range." });

        expect(toCreateBulkExportBody({ ...filledSec, company: [], filer: "abc" }).errors).toEqual({ filer: "No CIK in this list (digits only)." });

        expect(toCreateBulkExportBody({ ...filledSec, company: Array.from({ length: 51 }, (_, index) => `C${index}`) }).errors).toEqual({ company: "At most 50 companies." });

        const fiftyOneFilers = Array.from({ length: 51 }, (_, index) => String(index + 1)).join(", ");

        expect(toCreateBulkExportBody({ ...filledSec, company: [], filer: fiftyOneFilers }).errors).toEqual({ filer: "At most 50 filers." });

        const fiftyUniqueWithDup = [...Array.from({ length: 50 }, (_, index) => String(index + 1)), "0000000001"].join(", ");

        expect(toCreateBulkExportBody({ ...filledSec, company: [], filer: fiftyUniqueWithDup }).errors).toEqual({});
    });

    it("Form D takes no filer; dataset switch adjusts format and date field cleanly", () => {
        const formd = toCreateBulkExportBody({ ...filledSec, dataset: "formd", filer: "102909" });

        expect("filer" in formd.body).toBe(false);

        expect(withDataset({ ...filledSec, dateField: "period_of_report" }, "nport").dateField).toBe("filed_date");

        expect(withDataset({ ...filledSec, format: "csv" }, "f13").format).toBe("csv_gz");

        expect(withDataset({ ...filledSec, format: "csv_gz" }, "metrics").format).toBe("csv_gz");
    });

    it("parses prefill columns preserving mixed-period pins", () => {
        expect(parsePrefillColumns("is_total_revenue,ratio_net_margin_pct@annual,bad@nope")).toEqual([
            { field: "is_total_revenue", id: "prefill-0-is_total_revenue" },
            { basis: "annual", field: "ratio_net_margin_pct", id: "prefill-1-ratio_net_margin_pct@annual" },
        ]);
    });

    it("estimates metrics credits with max(5, ceil(rows * columns / 1000))", () => {
        expect(estimateMetricsCredits(50, 2)).toBe(5);

        expect(estimateMetricsCredits(5_500, 10)).toBe(55);

        expect(estimateMetricsCredits(5_500, 1)).toBe(6);

        expect(estimateMetricsCredits(0, 10)).toBeNull();
    });

    it("excludes debt maturity keys from historical metrics exports", () => {
        expect(metricsFieldSupportsHistory({ key: "is_total_revenue", time_basis: "financial_period" })).toBe(true);

        expect(metricsFieldSupportsHistory({ key: "debt_maturing_within_1y", time_basis: "filed_disclosure" })).toBe(false);

        expect(metricsFieldSupportsHistory({ key: "closing_price", time_basis: "latest_close" })).toBe(false);
    });

    it("a 400's param names its field: company[3] → company, max_credits, else the form's", () => {
        expect(bulkExportFieldKeyOf("company[3]")).toBe("company");

        expect(bulkExportFieldKeyOf("filer[0]")).toBe("filer");

        expect(bulkExportFieldKeyOf("date_field")).toBe("date_field");

        expect(bulkExportFieldKeyOf("max_credits")).toBe("max_credits");

        expect(bulkExportFieldKeyOf("Idempotency-Key")).toBeNull();

        expect(bulkExportFieldKeyOf(undefined)).toBeNull();
    });
});

describe("exports and updates", () => {
    const now = new Date("2026-12-27T12:00:00Z");

    it("a download only while ready and not past its expiry; an expired row none", () => {
        expect(isExportDownloadable(BULK_EXPORT_READY, now)).toBe(true);

        expect(isExportDownloadable(BULK_EXPORT_EXPIRED, now)).toBe(false);

        expect(isExportDownloadable(BULK_EXPORT_QUEUED, now)).toBe(false);

        expect(isExportDownloadable({ ...BULK_EXPORT_READY, expires_at: "2026-01-01T00:00:00Z" }, now)).toBe(false);
    });

    it("update eligibility: ready or expired latest metrics within 60 days; disabled beyond 60 days", () => {
        expect(isUpdateBaseCandidate(BULK_EXPORT_METRICS_READY)).toBe(true);

        expect(isUpdateBaseCandidate(BULK_EXPORT_METRICS_EXPIRED_RECENT)).toBe(true);

        expect(isUpdateBaseCandidate(BULK_EXPORT_METRICS_EXPIRED_OLD)).toBe(true);

        expect(isUpdateBaseCandidate({ ...BULK_EXPORT_METRICS_READY, as_of: "2026-06-30" })).toBe(false);

        expect(isUpdateBaseCandidate(BULK_EXPORT_READY)).toBe(false);

        expect(isUpdateBaseWithin60Days(BULK_EXPORT_METRICS_READY, now)).toBe(true);

        expect(isUpdateBaseWithin60Days(BULK_EXPORT_METRICS_EXPIRED_RECENT, now)).toBe(true);

        expect(isUpdateBaseWithin60Days(BULK_EXPORT_METRICS_EXPIRED_OLD, now)).toBe(false);
    });

    it("updateOutcomeText never merges removal-only updates into 'No changes, 0 credits'", () => {
        expect(updateOutcomeText(BULK_EXPORT_METRICS_UPDATE_EMPTY)).toBe("No changes, 0 credits");

        expect(updateOutcomeText(BULK_EXPORT_METRICS_UPDATE_REMOVAL_ONLY)).toBe("0 changed, 3 removed (0 credits) — apply this update to remove departed companies");

        expect(updateOutcomeText(BULK_EXPORT_METRICS_UPDATE_CHANGED)).toBe("12 changed, 1 removed · 5 credits");
    });

    it("exportRowTitle labels update rows 'Update of <id>'", () => {
        expect(exportRowTitle(BULK_EXPORT_METRICS_UPDATE_CHANGED, "Metrics (all companies)")).toBe(`Update of ${BULK_EXPORT_METRICS_READY.export_id}`);

        expect(exportRowTitle(BULK_EXPORT_METRICS_READY, "Metrics (all companies)")).toBe("Metrics (all companies)");
    });

    it("buildMetricsUpdateBody requires positive max_credits", () => {
        expect(buildMetricsUpdateBody({ format: "csv", maxCredits: "25", updateOf: BULK_EXPORT_METRICS_READY.export_id })).toEqual({
            body: { dataset: "metrics", format: "csv", max_credits: 25, update_of: BULK_EXPORT_METRICS_READY.export_id },
            errors: {},
        });

        expect(buildMetricsUpdateBody({ format: "csv", maxCredits: "0", updateOf: BULK_EXPORT_METRICS_READY.export_id }).errors).toEqual({
            max_credits: "Enter a positive whole number of credits.",
        });
    });

    it("the coverage sentences: the Postgres window cut and the N-PORT scope", () => {
        expect(exportCoverageNotes(BULK_EXPORT_READY)).toEqual(["Older periods are available as raw SEC zips on the Files tab."]);

        expect(exportCoverageNotes(BULK_EXPORT_READY_NPORT)).toEqual([NPORT_EXPORT_SCOPE_TEXT]);

        expect(exportCoverageNotes(BULK_EXPORT_QUEUED)).toEqual([]);
    });
});

describe("refusals and download URL stripping", () => {
    it("a daily-cap 429 names the cap and the reset at 00:00 UTC via extensions.limit; another refusal says its detail and request id", () => {
        const cap = new ApiRequestError(429, {
            error: "rate_limited",
            extensions: { limit: "bulk_downloads_per_day" },
            message: "The daily bulk download limit (500 download URLs per UTC day) is reached",
            requestId: "req_1",
        });

        expect(bulkRefusalText(cap, new Date("2026-11-26T19:48:00Z"))).toBe("The daily bulk download limit (500 download URLs per UTC day) is reached. It resets at 00:00 UTC, in 4 h 12 min.");

        const bytesCap = new ApiRequestError(429, {
            error: "rate_limited",
            extensions: { limit: "bulk_bytes_per_day" },
            message: "The bulk download limit (200 GB per UTC day) is reached",
            requestId: "req_bytes",
        });

        expect(bulkRefusalText(bytesCap, new Date("2026-11-26T19:48:00Z"))).toBe("The bulk download limit (200 GB per UTC day) is reached. It resets at 00:00 UTC, in 4 h 12 min.");

        const open = new ApiRequestError(429, {
            error: "rate_limited",
            extensions: { limit: "open_exports" },
            message: "The account already has the maximum number of exports queued or running",
            requestId: "req_2",
        });

        expect(bulkRefusalText(open)).toBe("The account already has the maximum number of exports queued or running (rate_limited, request req_2)");

        let caught: unknown;

        try {
            throwApiError(
                { code: "rate_limited", detail: "Limit reached", limit: "bulk_exports_per_day", request_id: "req_4", status: 429, title: "Too Many Requests" },
                new Response(null, { status: 429 }),
            );
        }
        catch (error) {
            caught = error;
        }

        const revived = fromSerialized(JSON.parse(JSON.stringify({ body: (caught as ApiRequestError).body, code: (caught as ApiRequestError).code, message: (caught as ApiRequestError).message, status: (caught as ApiRequestError).status })));

        expect(revived?.extensions).toEqual({ limit: "bulk_exports_per_day" });
    });

    it("takeDownloadUrl moves the signed URL out of the answer object", () => {
        const answer = bulkDownload();

        expect(takeDownloadUrl(answer)).toBe(BULK_SIGNED_URL);

        expect(answer).not.toHaveProperty("url");

        expect(JSON.stringify(answer)).not.toContain("X-Amz-Signature");
    });
});
