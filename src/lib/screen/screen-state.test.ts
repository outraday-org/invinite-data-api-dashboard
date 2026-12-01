import { describe, expect, it } from "vitest";

import type { ScreenDraft, ScreenField } from "./screen-state";

import { previousPage } from "../keyset-pager";
import {
    advanceScreenPage,
    buildScreenBody,
    buildScreenMatrixQuery,
    editScreenFilter,
    loadScreenFields,

    screenDraftForBasis,

    screenFieldChoices,
    screenFilterInput,
    screenPage,
    screenSectorOptions,
} from "./screen-state";

const allBases = ["ttm", "annual", "quarterly"] as const;

const identityOperators = ["eq", "ne", "in", "not_in"] as const;

const numericOperators = [...identityOperators, "gt", "gte", "lt", "lte", "between", "is_null", "not_null"] as const;

const sector: ScreenField = {
    key: "sector", kind: "identity", operators: identityOperators,
    projectable: false, sortable: false, supported_bases: allBases, unit: null,
};

const sic: ScreenField = { ...sector, key: "sic" };

const margin: ScreenField = {
    key: "ratio_gross_margin_pct", kind: "ratio", operators: numericOperators,
    projectable: true, sortable: true, supported_bases: allBases, unit: "percent",
};

const revenue: ScreenField = { ...margin, key: "is_total_revenue", kind: "flow", unit: "usd" };

const growth: ScreenField = {
    ...margin, key: "growth_total_revenue:qoq", kind: "growth", supported_bases: ["ttm", "quarterly"],
};

const catalog = [sector, sic, margin, revenue, growth];

const draft: ScreenDraft = {
    basis: "ttm",
    columns: [revenue.key, margin.key],
    filters: [
        { field: sector.key, operator: "in", values: ["Technology", "O'Brien & Sons"] },
        { field: margin.key, operator: "gte", values: ["40"] },
    ],
    includeDelisted: false,
    maxPeriodAgeMonths: 18,
    sort: `-${revenue.key}`,
};

function value<T>(result: { message: string; ok: false } | { ok: true; value: T }): T {
    if (!result.ok) throw new Error(result.message);

    return result.value;
}

describe("screen field choices and request body", () => {
    it("uses the catalog's basis, capability and operator flags", () => {
        expect(screenFieldChoices(catalog, "annual")).toEqual({
            columns: [margin, revenue], filters: [sector, sic, margin, revenue], sorts: [margin, revenue],
        });

        expect(screenFieldChoices(catalog, "quarterly").columns).toContain(growth);

        expect(screenFilterInput(sic, "eq")).toBe("text");

        expect(screenFilterInput(sic, "in")).toBe("text-list");

        expect(screenFilterInput(sic, "gt")).toBeNull();

        expect(screenFilterInput(margin, "eq")).toBe("number");

        expect(screenFilterInput(margin, "in")).toBe("number-list");

        expect(screenFilterInput(margin, "between")).toBe("range");

        expect(screenFilterInput(margin, "is_null")).toBe("none");
    });

    it("keeps same-shape edits and clears values when the field or input shape changes", () => {
        const initial = { field: sic.key, operator: "eq", values: ["0042"] } as const;

        expect(editScreenFilter(initial, sic, "ne")).toEqual({ ...initial, operator: "ne" });

        expect(editScreenFilter(initial, sic, "in")?.values).toEqual([]);

        expect(editScreenFilter(initial, sector, "eq")?.values).toEqual([]);

        expect(editScreenFilter(initial, sic, "between")).toBeNull();
    });

    it("builds the draft API body and preserves text and percentage-point units", () => {
        expect(value(buildScreenBody(draft, catalog))).toEqual({
            basis: "ttm",
            columns: [revenue.key, margin.key],
            filters: [
                { field: "sector", op: "in", value: ["Technology", "O'Brien & Sons"] },
                { field: "ratio_gross_margin_pct", op: "gte", value: 40 },
            ],
            include_delisted: false,
            max_period_age_months: 18,
            sort: "-is_total_revenue",
        });

        expect(screenSectorOptions([{ sector: "Technology" }, { sector: "O'Brien & Sons" }, { sector: "Technology" }]))
            .toEqual(["Technology", "O'Brien & Sons"]);
    });

    it("preserves SIC leading zeroes, suffix-bearing keys, lists, bounds and valueless filters", () => {
        const body = value(buildScreenBody({
            ...draft,
            filters: [
                { field: sic.key, operator: "in", values: ["0042", "0123"] },
                { field: growth.key, operator: "between", values: ["-10.5", "20"] },
                { field: margin.key, operator: "not_in", values: ["0", "1.5e2"] },
                { field: revenue.key, operator: "is_null", values: ["discard stale value"] },
            ],
        }, catalog));

        expect(body.filters).toEqual([
            { field: "sic", op: "in", value: ["0042", "0123"] },
            { field: "growth_total_revenue:qoq", op: "between", value: [-10.5, 20] },
            { field: "ratio_gross_margin_pct", op: "not_in", value: [0, 150] },
            { field: "is_total_revenue", op: "is_null" },
        ]);

        expect(body.filters[3]).not.toHaveProperty("value");
    });

    it.each(["", "NaN", "Infinity", "0x20", "1e309", "40%", "forty"])("rejects `%s` as a numeric entry", (valueText) => {
        expect(buildScreenBody({
            ...draft, filters: [{ field: margin.key, operator: "gte", values: [valueText] }],
        }, catalog)).toMatchObject({ ok: false });
    });

    it("rejects invalid ranges, cardinality, projection, age and identity operators", () => {
        const threshold = { field: margin.key, operator: "gte", values: ["10"] } as const;

        const inputs: ReadonlyArray<Partial<ScreenDraft>> = [
            { filters: [] },
            { filters: Array.from({ length: 21 }, () => threshold) },
            { filters: [{ field: margin.key, operator: "between", values: ["20", "10"] }] },
            { filters: [{ ...threshold, values: ["10", "20"] }] },
            { filters: [{ field: sic.key, operator: "gt", values: ["0042"] }] },
            { columns: [sic.key] },
            { sort: "-sector" },
            { maxPeriodAgeMonths: 0 },
            { maxPeriodAgeMonths: 1.25 },
        ];

        for (const input of inputs) expect(buildScreenBody({ ...draft, ...input }, catalog)).toMatchObject({ ok: false });
    });

    it("removes incompatible columns and sort while keeping the invalid predicate visible", () => {
        const original = {
            ...draft,
            columns: [growth.key, margin.key],
            filters: [{ field: growth.key, operator: "gt", values: ["10"] }] as const,
            sort: `-${growth.key}`,
        };

        const annual = screenDraftForBasis(original, "annual", catalog);

        expect(annual).toEqual({ ...original, basis: "annual", columns: [margin.key], sort: "cik" });

        expect(buildScreenBody(annual, catalog)).toEqual({ message: "Filter 1 is unavailable for this basis.", ok: false });

        expect(original.columns).toEqual([growth.key, margin.key]);
    });
});

describe("screen request identity and continuation", () => {
    const input = { body: value(buildScreenBody(draft, catalog)), operation: "screenCompanies" } as const;

    it("keeps the exact body and sends the opaque cursor only in the next page query", () => {
        const first = screenPage(input, 25, 10);

        expect(first.request).toEqual({ ...input, query: { limit: 25 } });

        const second = screenPage(input, 25, 10, advanceScreenPage(first.pager, first, "opaque+/="));

        expect(second.request).toEqual({ ...input, query: { cursor: "opaque+/=", limit: 25 } });

        expect(second.request.body).toBe(input.body);

        expect(second.queryKey).not.toEqual(first.queryKey);

        expect(screenPage(input, 25, 10, previousPage(second.pager)).queryKey).toEqual(first.queryKey);
    });

    it("resets page and ignores the older response when any request input or account changes", () => {
        const first = screenPage(input, 25, 10);

        const later = advanceScreenPage(first.pager, first, "older");

        const inputs: ReadonlyArray<Partial<ScreenDraft>> = [
            { basis: "quarterly" },
            { columns: [margin.key] },
            { filters: [{ field: sic.key, operator: "eq", values: ["0042"] }] },
            { includeDelisted: true },
            { maxPeriodAgeMonths: 9 },
            { sort: "cik" },
        ];

        const changed = inputs.map(change =>
            screenPage({ ...input, body: value(buildScreenBody({ ...draft, ...change }, catalog)) }, 25, 10, later),
        );

        changed.push(screenPage(input, 50, 10, later), screenPage(input, 25, 11, later));

        for (const page of changed) {
            expect(page.cursor).toBeNull();

            expect(page.queryKey).not.toEqual(first.queryKey);

            expect(advanceScreenPage(page.pager, first, "stale")).toBe(page.pager);
        }

        const changedColumns = screenPage({
            ...input, body: value(buildScreenBody({ ...draft, columns: [margin.key] }, catalog)),
        }, 25, 10, later);

        expect(screenPage(input, 25, 10, changedColumns.pager).cursor).toBeNull();

        expect(advanceScreenPage(later, first, "late")).toBe(later);

        const active = screenPage(input, 25, 10, later);

        expect(advanceScreenPage(later, active, "older")).toBe(later);

        expect(advanceScreenPage(later, active, null)).toBe(later);

        expect(() => screenPage(input, 201, 10)).toThrow(RangeError);
    });

    it("builds a separate matrix GET and binds subject, metrics and basis to its cursor", () => {
        const selection = (companies: ReadonlyArray<string>, metrics: ReadonlyArray<string>) => ({
            operation: "listMetricsMatrix" as const,
            query: value(buildScreenMatrixQuery("quarterly", companies, metrics, catalog)),
        });

        const inputMatrix = selection([" AAPL ", "0001652044"], [growth.key, margin.key]);

        const first = screenPage(inputMatrix, 25, 10);

        expect(first.request).toEqual({
            operation: "listMetricsMatrix",
            query: { basis: "quarterly", company: "AAPL,0001652044", limit: 25, metrics: `${growth.key},${margin.key}` },
        });

        const next = advanceScreenPage(first.pager, first, "matrix");

        expect(screenPage(inputMatrix, 25, 10, next).request.query).toMatchObject({ cursor: "matrix" });

        expect(screenPage(selection(["MSFT"], [margin.key]), 25, 10, next).cursor).toBeNull();

        expect(buildScreenMatrixQuery("annual", ["AAPL"], [growth.key], catalog)).toMatchObject({ ok: false });

        expect(buildScreenMatrixQuery("ttm", ["AAPL,MSFT"], [margin.key], catalog)).toMatchObject({ ok: false });

        expect(buildScreenMatrixQuery("ttm", Array.from({ length: 51 }, () => "AAPL"), [margin.key], catalog)).toMatchObject({ ok: false });
    });
});

describe("free screen field catalog", () => {
    it("does not expose choices until it has requested every page", async () => {
        const requests: Array<{ cursor?: string; limit: number }> = [];

        const fields = await loadScreenFields((query) => {
            requests.push(query);

            return Promise.resolve(query.cursor
                ? { data: [margin, revenue, growth], has_more: false, next_cursor: null }
                : { data: [sector, sic], has_more: true, next_cursor: "page-2" });
        });

        expect(requests).toEqual([{ limit: 200 }, { cursor: "page-2", limit: 200 }]);

        expect(fields).toEqual(catalog);
    });

    it("rejects incomplete, repeated or inconsistent continuation", async () => {
        await expect(loadScreenFields(() => Promise.resolve({ data: [], has_more: true, next_cursor: null })))
            .rejects.toThrow("continuation");

        await expect(loadScreenFields(() => Promise.resolve({ data: [], has_more: true, next_cursor: "same" })))
            .rejects.toThrow("continuation");

        await expect(loadScreenFields(() => Promise.resolve({ data: [margin, margin], has_more: false, next_cursor: null })))
            .rejects.toThrow("Repeated screen field");
    });
});
