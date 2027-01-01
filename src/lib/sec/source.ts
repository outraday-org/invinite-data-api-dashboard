/**
 * View models of the SEC family answers (`/v1/filings/{accession}` documents, `/v1/filings/{accession}/documents/{name}` blocks,
 * `/v1/search/filings` hits, `meta.source`). The spec types most nested objects as free JSON
 * (`additionalProperties`), so every field is read through a guard here — never cast — and a missing or
 * differently-typed field reads as absent, never as a made-up value. Shapes: the live answers of 2026-11-05 (backend
 * delivery-integration task 5 plan) and secdoors' `as_json` (block `page {ordinal, printed}`, `neighbors`,
 * `footnote_refs` = block ids of the same version, `citation`, figure `image_status` / `caption` / `alt`).
 */
import type { JsonValue } from "@/lib/api/types";

import { formatDay } from "@/lib/format";

type JsonRecord = { [key: string]: JsonValue };

export function isRecord(value: JsonValue | undefined): value is JsonRecord {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function recordOf(value: JsonValue | undefined): JsonRecord {
    return isRecord(value) ? value : {};
}

export function textOf(record: JsonRecord, key: string): null | string {
    const value = record[key];

    return typeof value === "string" && value.length > 0 ? value : null;
}

export function numberOf(record: JsonRecord, key: string): null | number {
    const value = record[key];

    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function boolOf(record: JsonRecord, key: string): boolean | null {
    const value = record[key];

    return typeof value === "boolean" ? value : null;
}

export function listOf(value: JsonValue | undefined): Array<JsonValue> {
    return Array.isArray(value) ? value : [];
}

function stringsOf(value: JsonValue | undefined): Array<string> {
    return listOf(value).filter(item => typeof item === "string");
}

/** A permanent public copy (`{ url }`) or null; only an `https:` URL counts. */
export function publicUrlOf(value: JsonValue | undefined): null | string {
    const url = textOf(recordOf(value), "url");

    return url?.startsWith("https://") ? url : null;
}

/** One filed document, the address of its reader (the newest version is read). */
export type SecDocumentRef = { accession: string; filename: string };

export type SecPage = { ordinal: number; printed: null | string };

export type SecCitation = { blockId: string; page: null | number; printed: null | string; versionId: string };

export type SecFigure = { alt: null | string; caption: null | string; imageStatus: null | string };

export type SecBlock = {
    citation: null | SecCitation;
    figure: null | SecFigure;
    footnoteRefs: Array<string>;
    headingLevel: null | number;
    id: string;
    kind: string;
    next: null | string;
    page: null | SecPage;
    prev: null | string;
    text: string;
};

function toPage(value: JsonValue | undefined): null | SecPage {
    if (!isRecord(value)) return null;

    const ordinal = numberOf(value, "ordinal");

    return ordinal === null ? null : { ordinal, printed: textOf(value, "printed") };
}

function toCitation(value: JsonValue | undefined): null | SecCitation {
    if (!isRecord(value)) return null;

    const versionId = textOf(value, "version_id");

    const blockId = textOf(value, "block_id");

    if (!versionId || !blockId) return null;

    return { blockId, page: numberOf(value, "page"), printed: textOf(value, "printed"), versionId };
}

function toFigure(value: JsonValue | undefined): null | SecFigure {
    if (!isRecord(value)) return null;

    return { alt: textOf(value, "alt"), caption: textOf(value, "caption"), imageStatus: textOf(value, "image_status") };
}

export function toBlocks(blocks: ReadonlyArray<JsonValue> | undefined): Array<SecBlock> {
    return (blocks ?? []).filter(isRecord).flatMap((block) => {
        const id = textOf(block, "id");

        if (!id) return [];

        const neighbors = recordOf(block.neighbors);

        return [{
            citation: toCitation(block.citation),
            figure: toFigure(block.figure),
            footnoteRefs: stringsOf(block.footnote_refs),
            headingLevel: numberOf(block, "heading_level"),
            id,
            kind: textOf(block, "kind") ?? "block",
            next: textOf(neighbors, "next"),
            page: toPage(block.page),
            prev: textOf(neighbors, "prev"),
            text: typeof block.text === "string" ? block.text : "",
        }];
    });
}

export type SecSelection = { nextBlock: null | string; truncated: boolean };

export function toSelection(value: JsonValue | undefined): SecSelection {
    const selection = recordOf(value);

    return { nextBlock: textOf(selection, "next_block"), truncated: boolOf(selection, "truncated") === true };
}

/** `quality.printed_labels_trusted`; absent = not trusted (a printed label is then never shown as the page). */
export function printedLabelsTrusted(quality: JsonValue | undefined) {
    return boolOf(recordOf(quality), "printed_labels_trusted") === true;
}

/**
 * The page a block sits on: the printed label exactly as printed when present AND trusted, else the physical
 * ordinal marked as such. Never an invented label; no page at all → null.
 */
export function pageLabel(page: null | SecPage, trusted: boolean): null | string {
    if (!page) return null;

    if (page.printed && trusted) return `p. ${page.printed}`;

    return `p. ${page.ordinal} (ordinal)`;
}

/** A citation as text: the version read + block (+ page), never a URL. */
export function citationText(citation: SecCitation, trusted: boolean) {
    const page = citation.page === null ? null : pageLabel({ ordinal: citation.page, printed: citation.printed }, trusted);

    return [`version ${citation.versionId}`, `block ${citation.blockId}`, page].filter(Boolean).join(" · ");
}

/** The version a document answer was read from (`version.id`; the older `version.version_id` spelling read too). */
export function versionIdOf(version: JsonValue | undefined) {
    const record = recordOf(version);

    return textOf(record, "version_id") ?? textOf(record, "id");
}

/**
 * The EDGAR page of the document (`source.url`; the older `source.sec_url` read too) — an outbound link only, never fetched by this
 * app; anything but a `https://www.sec.gov/` URL is not shown.
 */
export function secUrlOf(source: JsonValue | undefined) {
    const record = recordOf(source);

    const url = textOf(record, "sec_url") ?? textOf(record, "url");

    return url?.startsWith("https://www.sec.gov/") ? url : null;
}

/** One document of a filing (`GET /v1/filings/{accession}?expand=documents`). */
export type V2FilingDocumentView = {
    /** The version serving its content; null = not readable yet (the document is read by accession and filename). */
    currentVersionId: null | string;
    description: null | string;
    filename: string;
    /** The permanent public copy (`source_url`, https only); null = none yet. */
    publicUrl: null | string;
    /** The EDGAR document type (`10-K`, `EX-99.1`, …). */
    type: null | string;
};

/** The v2 documents of a filing through guards: no filename = not listed; only an `https:` source URL counts. */
export function toV2FilingDocuments(documents: null | ReadonlyArray<JsonValue> | undefined): Array<V2FilingDocumentView> {
    return (documents ?? []).filter(isRecord).flatMap((doc) => {
        const filename = textOf(doc, "filename");

        if (!filename) return [];

        const sourceUrl = textOf(doc, "source_url");

        return [{
            currentVersionId: textOf(doc, "current_version_id"),
            description: textOf(doc, "description"),
            filename,
            publicUrl: sourceUrl?.startsWith("https://") ? sourceUrl : null,
            type: textOf(doc, "type"),
        }];
    });
}

/** The documented provenance of a v2 answer (`meta.source`); null when it states none. */
export type V2MetaSourceView = {
    accession: null | string;
    datasetRelease: null | string;
    fetchedAt: null | string;
    versionId: null | string;
};

export function toMetaSource(source: JsonValue | undefined): null | V2MetaSourceView {
    const record = recordOf(source);

    const view = {
        accession: textOf(record, "accession"),
        datasetRelease: textOf(record, "dataset_release"),
        fetchedAt: textOf(record, "fetched_at"),
        versionId: textOf(record, "version_id"),
    };

    return Object.values(view).some(Boolean) ? view : null;
}

/** `meta.source` as short "label value" parts (dataset release, filing, document version, fetched), in that order. */
export function metaSourceParts(source: null | V2MetaSourceView): Array<string> {
    if (!source) return [];

    return [
        source.datasetRelease && `Dataset release ${source.datasetRelease}`,
        source.accession && `Filing ${source.accession}`,
        source.versionId && `Document version ${source.versionId}`,
        source.fetchedAt && `Fetched ${source.fetchedAt}`,
    ].filter(part => typeof part === "string");
}

/** An SEC accession number as the API takes it: `0000320193-26-000026` or its 18 digits. */
const ACCESSION = /^(\d{10}-\d{2}-\d{6}|\d{18})$/u;

/** Whether a route's `$accession` is one the API takes (else the page says so and asks nothing, F044). */
export function isAccessionParam(value: string) {
    return ACCESSION.test(value.trim());
}

const BLOCK_ID = /^b(\d+)$/;

/** An open-ended block range from `blockId` (the store clamps the end to the version's last block). */
export function blocksFrom(blockId: string) {
    return `${blockId}-b9999999`;
}

/** The `limit` blocks before `blockId` as a range (`b00001-b00006`), null for the first block or a foreign id. */
export function blocksBefore(blockId: string, limit: number): null | string {
    const match = BLOCK_ID.exec(blockId);

    if (!match) return null;

    const ordinal = Number(match[1]);

    if (ordinal <= 1) return null;

    const width = match[1].length;

    const id = (n: number) => `b${String(n).padStart(width, "0")}`;

    return `${id(Math.max(1, ordinal - limit))}-${id(ordinal - 1)}`;
}

/** An open-ended range starting `context` blocks before `blockId` (a citation opened with a little lead-in). */
export function blocksLeadingTo(blockId: string, context: number) {
    const before = blocksBefore(blockId, context);

    return blocksFrom(before ? before.slice(0, before.indexOf("-")) : blockId);
}

/** One SEC search hit as the views need it; `blockId` = the first block of its first span (the passage's place). */
export type SecHitView = {
    accession: null | string;
    blockId: null | string;
    filename: null | string;
    filingDate: null | string;
    form: null | string;
    publicUrl: null | string;
    versionId: null | string;
};

/** A `GET /v1/search/filings` hit: the cited block from `document_spans[].blocks[].block_id`, the original from `citation.source.url`. */
export function toSecHitView(hit: { [key: string]: JsonValue | undefined }): SecHitView {
    const record: JsonRecord = {};

    for (const [key, value] of Object.entries(hit)) if (value !== undefined) record[key] = value;

    const citation = recordOf(record.citation);

    const blockId = listOf(record.document_spans)
        .flatMap(span => listOf(recordOf(span).blocks))
        .map(block => textOf(recordOf(block), "block_id"))
        .find(id => id !== null) ?? null;

    return {
        accession: textOf(record, "accession") ?? textOf(citation, "accession"),
        blockId,
        filename: textOf(record, "filename") ?? textOf(citation, "filename"),
        filingDate: textOf(record, "filing_date"),
        form: textOf(record, "form"),
        publicUrl: publicUrlOf(citation.source),
        versionId: textOf(record, "version_id") ?? textOf(citation, "version_id"),
    };
}

/** The scalar fields of a free-form record (string / number / boolean), for a compact "key: value" rendering. */
export function scalarEntries(value: JsonValue | undefined, skip: ReadonlyArray<string> = []): Array<[string, string]> {
    return Object.entries(recordOf(value)).flatMap(([key, item]) => {
        if (skip.includes(key) || item === null || typeof item === "object") return [];

        return [[key.replaceAll("_", " "), String(item)]];
    });
}

/** A review status stated by a lifecycle relation / track (`review_status`, else `status`), never assumed. */
export function reviewStatusOf(value: JsonValue | undefined) {
    const record = recordOf(value);

    return textOf(record, "review_status") ?? textOf(record, "status");
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 13F reports are due 45 days after the quarter: the newest quarter end whose reports are due by `now` (UTC). */
export function latest13fPeriodEnd(now: Date) {
    const due = new Date(now.getTime() - 45 * DAY_MS);

    const quarterStartMonth = Math.floor(due.getUTCMonth() / 3) * 3;

    // The day before the due date's quarter starts = the previous quarter's last day.
    const end = new Date(Date.UTC(due.getUTCFullYear(), quarterStartMonth, 1) - DAY_MS);

    return end.toISOString().slice(0, 10);
}

/** Quarters a 13F quarter picker offers back from the latest due one (Holders, `/sec/$cik`). */
export const QUARTER_PICKER_COUNT = 8;

/**
 * A 13F quarter picker (`/sec/$cik?period=`, the Holders page's `?period=`): `count` quarter ends back from `latest`, newest
 * first, each "Quarter ending Sep 30, 2026"; a linked `current` quarter older than those is offered too (the URL is
 * the state).
 */
export function quarterPickerOptions(latest: string, count: number, current: null | string): Array<{ label: string; value: string }> {
    const quarters = recentQuarterEnds(latest, count);

    return [...quarters, ...(current && !quarters.includes(current) ? [current] : [])]
        .map(quarter => ({ label: `Quarter ending ${formatDay(quarter)}`, value: quarter }));
}

/** `count` quarter ends back from `latest` (`YYYY-MM-DD`, a quarter end), newest first: the 13F period picker. */
export function recentQuarterEnds(latest: string, count: number): Array<string> {
    const [year, month] = latest.split("-").map(Number);

    return Array.from({ length: count }, (_, index) => {
        // Day 0 of the month after the quarter's last month = that quarter's last day.
        const end = new Date(Date.UTC(year, month - 3 * index, 0));

        return end.toISOString().slice(0, 10);
    });
}

/** The longest 13F quarter range the API serves (`period_end.gte` / `.lte`, Data API 15.4). */
export const MAX_RANGE_QUARTERS = 40;

/** A calendar quarter end (`YYYY-03-31`, `-06-30`, `-09-30`, `-12-31`). */
export function isQuarterEnd(day: string) {
    return /^\d{4}-(03-31|06-30|09-30|12-31)$/.test(day);
}

const quarterIndex = (day: string) => Number(day.slice(0, 4)) * 4 + Number(day.slice(5, 7)) / 3 - 1;

/** A parsed quarter range: what is asked, and the note a page shows when the URL asked for something else. */
export type QuarterRangeState = { from: string; notice: null | string; quarters: number; to?: string };

/**
 * The URL's quarter range (`?from=&to=`, Holders and `/sec/$cik`) as the request's range, or null for one quarter (no
 * `from`, or a `from` that is no quarter end: `quarterRangeIgnored` names it). Only calendar quarter ends; a swapped
 * pair is put in order; an open `to` is the latest due quarter (`latest`, nothing sent); a `to` that is no quarter end
 * is read as open, and more than 40 quarters keeps the newest 40 (the API's bound) — both say so in `notice`, never
 * silently. `quarters` counts what is asked.
 */
export function quarterRangeOf(from: string | undefined, to: string | undefined, latest: string): null | QuarterRangeState {
    if (!from || !isQuarterEnd(from)) return null;

    const badTo = to !== undefined && !isQuarterEnd(to);

    const validTo = badTo ? undefined : to;

    const upper = validTo ?? latest;

    const [low, high] = from <= upper ? [from, upper] : [upper, from];

    const count = quarterIndex(high) - quarterIndex(low) + 1;

    const cut = count > MAX_RANGE_QUARTERS;

    const lower = cut ? recentQuarterEnds(high, MAX_RANGE_QUARTERS).at(-1) ?? low : low;

    const notices = [
        badTo ? `${formatDay(to)} is not a quarter end: the range runs to the latest due quarter.` : null,
        cut ? `A range covers at most ${MAX_RANGE_QUARTERS} quarters: the newest ${MAX_RANGE_QUARTERS} are shown, from ${formatDay(lower)}.` : null,
    ].filter((text): text is string => text !== null);

    return {
        from: lower,
        notice: notices.length > 0 ? notices.join(" ") : null,
        quarters: Math.min(count, MAX_RANGE_QUARTERS),
        ...(validTo || from > upper ? { to: high } : {}),
    };
}

/** The note of a `?from=` that is no quarter end (the page then reads one quarter); null otherwise. */
export function quarterRangeIgnored(from: string | undefined): null | string {
    return from && !isQuarterEnd(from) ? `${formatDay(from)} is not a quarter end: one quarter is shown. Pick the range's quarters again.` : null;
}

/**
 * The URL patch of the quarter mode select (Holders, `/sec/$cik`): a range starts `startQuarters` back from `latest` and
 * clears the one-quarter `?period=` (and Holders' `?prior=`), so the URL and the query key name one scope; one quarter
 * clears the range and keeps (or sets) `?period=`.
 */
export function quarterModePatch(mode: string, latest: string, startQuarters: number, period?: string) {
    return mode === "range"
        ? { from: recentQuarterEnds(latest, startQuarters).at(-1), period: undefined, prior: undefined, to: undefined }
        : { from: undefined, to: undefined, ...(period === undefined ? {} : { period }) };
}
