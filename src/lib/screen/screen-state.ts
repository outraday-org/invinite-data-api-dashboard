import type { KeysetPager } from "../keyset-pager";

import { asOfDay } from "../api/financial-history";
import { firstPage, nextPage, pageCursor, pagerFor } from "../keyset-pager";

/** Temporary structural types for draft API 111. Use the generated operation types once published. */
export type ScreenBasis = "annual" | "quarterly" | "ttm";
export type ScreenOperator = "between" | "eq" | "gt" | "gte" | "in" | "is_null" | "lt" | "lte" | "ne" | "not_in" | "not_null";

export type ScreenField = {
    key: string;
    kind: "cagr" | "flow" | "growth" | "identity" | "ratio" | "stock";
    operators: ReadonlyArray<ScreenOperator>;
    projectable: boolean;
    sortable: boolean;
    supported_bases: ReadonlyArray<ScreenBasis>;
    unit: null | string;
};

export type ScreenFilterDraft = { field: string; operator: ScreenOperator; values: ReadonlyArray<string> };

type ScreenFilter
    = | { field: string; op: "between"; value: [number, number] }
        | { field: string; op: "eq" | "gt" | "gte" | "lt" | "lte" | "ne"; value: number | string }
        | { field: string; op: "in" | "not_in"; value: Array<number> | Array<string> }
        | { field: string; op: "is_null" | "not_null" };

export type ScreenDraft = {
    asOf?: string;
    basis: ScreenBasis;
    columns: ReadonlyArray<string>;
    filters: ReadonlyArray<ScreenFilterDraft>;
    includeDelisted: boolean;
    maxPeriodAgeMonths: number;
    sort: string;
};

export type ScreenBody = {
    as_of?: string;
    basis: ScreenBasis;
    columns: Array<string>;
    filters: Array<ScreenFilter>;
    include_delisted: boolean;
    max_period_age_months: number;
    sort: string;
};

type Selection<T> = { message: string; ok: false } | { ok: true; value: T };

function invalid(message: string): Selection<never> {
    return { message, ok: false };
}

export function screenFieldChoices(catalog: ReadonlyArray<ScreenField>, basis: ScreenBasis) {
    const filters = catalog.filter(field => field.supported_bases.includes(basis));

    return {
        columns: filters.filter(field => field.projectable),
        filters,
        sorts: filters.filter(field => field.sortable),
    };
}

export function screenFilterInput(field: ScreenField, operator: ScreenOperator) {
    if (!field.operators.includes(operator)) return null;

    if (operator === "is_null" || operator === "not_null") return "none";

    if (operator === "between") return "range";

    if (operator === "in" || operator === "not_in") return field.kind === "identity" ? "text-list" : "number-list";

    return field.kind === "identity" ? "text" : "number";
}

export function editScreenFilter(
    previous: null | ScreenFilterDraft,
    field: ScreenField,
    operator: ScreenOperator,
): null | ScreenFilterDraft {
    const input = screenFilterInput(field, operator);

    if (input === null) return null;

    const keepValues = previous?.field === field.key && screenFilterInput(field, previous.operator) === input;

    return { field: field.key, operator, values: keepValues && input !== "none" ? previous.values : [] };
}

/** A basis change keeps incompatible predicates visible for correction before another screen can run. */
export function screenDraftForBasis(draft: ScreenDraft, basis: ScreenBasis, catalog: ReadonlyArray<ScreenField>): ScreenDraft {
    const choices = screenFieldChoices(catalog, basis);

    const field = draft.sort.startsWith("-") ? draft.sort.slice(1) : draft.sort;

    return {
        ...draft,
        basis,
        columns: draft.columns.filter(key => choices.columns.some(column => column.key === key)),
        sort: field === "cik" || choices.sorts.some(sort => sort.key === field) ? draft.sort : "cik",
    };
}

function decimal(raw: string): null | number {
    const value = raw.trim();

    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu.test(value)) return null;

    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : null;
}

function wireFilter(field: ScreenField, draft: ScreenFilterDraft): null | ScreenFilter {
    const op = draft.operator;

    if (!field.operators.includes(op)) return null;

    const key = field.key;

    if (op === "is_null" || op === "not_null") return { field: key, op };

    const values = draft.values.map(value => value.trim());

    if (values.length === 0 || values.some(value => !value)) return null;

    const multiple = op === "in" || op === "not_in";

    if (field.kind === "identity") {
        if (multiple) return { field: key, op, value: values };

        const [value] = values;

        return (op === "eq" || op === "ne") && values.length === 1 ? { field: key, op, value } : null;
    }

    const numbers = values.map(decimal);

    if (!numbers.every((value): value is number => value !== null)) return null;

    if (multiple) return { field: key, op, value: numbers };

    const [first, last] = numbers;

    if (op === "between") {
        return numbers.length === 2 && first <= last
            ? { field: key, op, value: [first, last] }
            : null;
    }

    return numbers.length === 1 ? { field: key, op, value: first } : null;
}

export function buildScreenBody(draft: ScreenDraft, catalog: ReadonlyArray<ScreenField>): Selection<ScreenBody> {
    if (draft.asOf && !asOfDay.safeParse(draft.asOf).success) return invalid("Enter a valid as-of date.");

    const choices = screenFieldChoices(catalog, draft.basis);

    if (draft.filters.length < 1 || draft.filters.length > 20) return invalid("Choose 1 to 20 filters.");

    if (draft.columns.length > 30 || draft.columns.some(key => !choices.columns.some(field => field.key === key)))
        return invalid("Choose up to 30 columns available for this basis.");

    const sortKey = draft.sort.startsWith("-") ? draft.sort.slice(1) : draft.sort;

    if (sortKey !== "cik" && !choices.sorts.some(field => field.key === sortKey))
        return invalid("Choose a sort available for this basis.");

    if (!Number.isSafeInteger(draft.maxPeriodAgeMonths) || draft.maxPeriodAgeMonths < 1)
        return invalid("Enter a positive whole number of months.");

    const filters: Array<ScreenFilter> = [];

    for (const [index, draftFilter] of draft.filters.entries()) {
        const field = choices.filters.find(candidate => candidate.key === draftFilter.field);

        if (!field) return invalid(`Filter ${index + 1} is unavailable for this basis.`);

        const filter = wireFilter(field, draftFilter);

        if (!filter) return invalid(`Check the operator and values for filter ${index + 1}.`);

        filters.push(filter);
    }

    return {
        ok: true,
        value: {
            ...(draft.asOf ? { as_of: draft.asOf } : {}),
            basis: draft.basis,
            columns: [...draft.columns],
            filters,
            include_delisted: draft.includeDelisted,
            max_period_age_months: draft.maxPeriodAgeMonths,
            sort: draft.sort,
        },
    };
}

type MatrixQuery = { as_of?: string; basis: ScreenBasis; company: string; metrics: string };

export function buildScreenMatrixQuery(
    basis: ScreenBasis,
    companies: ReadonlyArray<string>,
    metrics: ReadonlyArray<string>,
    catalog: ReadonlyArray<ScreenField>,
    asOf?: string,
): Selection<MatrixQuery> {
    if (asOf && !asOfDay.safeParse(asOf).success) return invalid("Enter a valid as-of date.");

    const subjects = companies.map(company => company.trim());

    if (subjects.length < 1 || subjects.length > 50 || subjects.some(company => !company || company.includes(",")))
        return invalid("Choose 1 to 50 companies.");

    const { columns } = screenFieldChoices(catalog, basis);

    if (metrics.length < 1 || metrics.length > 30 || metrics.some(metric => !columns.some(field => field.key === metric)))
        return invalid("Choose 1 to 30 metrics available for this basis.");

    return { ok: true, value: { ...(asOf ? { as_of: asOf } : {}), basis, company: subjects.join(","), metrics: metrics.join(",") } };
}

type CatalogPage = { data: ReadonlyArray<ScreenField>; has_more: boolean; next_cursor: null | string };
type PageParameters = { cursor?: string; limit: number };

/** Field choices are complete only after every page of the free catalog has loaded. */
export async function loadScreenFields(fetchPage: (query: PageParameters) => Promise<CatalogPage>) {
    const fields = new Map<string, ScreenField>();

    const seenCursors = new Set<string>();

    let cursor: null | string = null;
    do {
        const page = await fetchPage(cursor === null ? { limit: 200 } : { cursor, limit: 200 });

        for (const field of page.data) {
            if (fields.has(field.key)) throw new Error(`Repeated screen field: ${field.key}`);

            fields.set(field.key, field);
        }

        cursor = page.next_cursor;

        if (page.has_more !== (cursor !== null) || (cursor !== null && (!cursor || seenCursors.has(cursor))))
            throw new Error("Invalid screen field catalog continuation.");

        if (cursor !== null) seenCursors.add(cursor);
    } while (cursor !== null);

    return [...fields.values()];
}

export function screenSectorOptions(rows: ReadonlyArray<{ sector: string }>) {
    return [...new Set(rows.map(row => row.sector))];
}

type ScreenSelection
    = | { body: ScreenBody; operation: "screenCompanies" }
        | { operation: "listMetricsMatrix"; query: MatrixQuery };

/**
 * Save the returned pager when committing a selection or account change so switching back starts at page one.
 * accountRevision is the dashboard's API-key update timestamp, never the credential.
 */
export function screenPage(
    selection: ScreenSelection,
    limit: number,
    accountRevision: number,
    savedPager?: KeysetPager,
) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new RangeError("Use a page size from 1 to 200.");

    const criteria = selection.operation === "screenCompanies" ? selection.body : selection.query;

    const key = JSON.stringify([selection.operation, criteria, limit, accountRevision]);

    const asOf = criteria.as_of;

    const pager = savedPager ? pagerFor(savedPager, key) : firstPage(key);

    const cursor = pageCursor(pager);

    const pageQuery = cursor === null ? { limit } : { cursor, limit };

    const request = selection.operation === "screenCompanies"
        ? { body: selection.body, operation: selection.operation, query: pageQuery }
        : { operation: selection.operation, query: { ...selection.query, ...pageQuery } };

    return { asOf, cursor, key, pager, queryKey: [selection.operation, key, cursor] as const, request };
}

/** A late response from a different request, account or page cannot advance the current pager. */
export function advanceScreenPage(pager: KeysetPager, response: { cursor: null | string; key: string }, next: null | string) {
    return next && pager.key === response.key && pageCursor(pager) === response.cursor && !pager.stack.includes(next)
        ? nextPage(pager, next)
        : pager;
}
