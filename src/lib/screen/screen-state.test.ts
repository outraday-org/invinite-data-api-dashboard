import { describe, expect, expectTypeOf, it } from "vitest";

import type { ScreenDraft, ScreenField, ScreenOperator } from "./screen-state";

import { previousPage } from "../keyset-pager";
import {
    addChildGroupToGroup,
    addLeafToGroup,
    advanceScreenPage,
    buildScreenBody,
    buildScreenMatrixQuery,
    bulkExportsPrefillSearch,
    bulkMetricsLoadSnippet,
    canReturnToSimple,
    cloneScreenColumns,
    countGroupLeaves,
    createScreenColumn,
    createScreenGroupNode,
    createScreenLeafNode,
    DEBT_MATURITY_HISTORY_KEYS,
    editScreenFilter,
    enterAdvancedMode,
    findProjectionCollisions,
    groupScreenFields,
    incompatibleScreenColumns,
    incompatibleScreenLeaves,
    incompatibleScreenSort,
    loadScreenFields,
    missingPresetFields,
    removeNodeFromTree,
    resetToSimpleMode,
    resolveScreenValueFlags,
    returnToSimpleMode,
    SCREEN_OPERATORS,
    SCREEN_PRESETS,
    screenCurlSnippet,
    screenDraftForBasis,
    screenFieldChoices,
    screenFieldGroup,
    screenFieldHasHistory,
    screenFilterInput,
    screenPage,
    screenPresetDraft,
    screenPythonSdkSnippet,
    screenValueQuality,
    submittedResultColumns,
    timeBasisName,
    updateGroupInTree,
    validateMatrixMetricsCsv,
    VALUE_FLAGS,
} from "./screen-state";

const allBases: ScreenField["supported_bases"] = ["ttm", "annual", "quarterly"];

const identityOperators: ScreenField["operators"] = ["eq", "ne", "in", "not_in"];

const numericOperators: ScreenField["operators"] = [...identityOperators, "gt", "gte", "lt", "lte", "between", "is_null", "not_null"];

const sector: ScreenField = {
    default_basis: null, key: "sector", kind: "identity", label: "Sector", operators: identityOperators,
    projectable: false, sortable: false, supported_bases: allBases, unit: null, value_type: "text",
};

const sic: ScreenField = { ...sector, key: "sic" };

const margin: ScreenField = {
    default_basis: "ttm", key: "ratio_gross_margin_pct", kind: "ratio", label: "Gross Margin %", operators: numericOperators,
    projectable: true, sortable: true, supported_bases: allBases, unit: "percent", value_type: "number",
};

const revenue: ScreenField = { ...margin, key: "is_total_revenue", kind: "flow", unit: "usd" };

const growth: ScreenField = {
    ...margin, key: "growth_total_revenue:qoq", kind: "growth", supported_bases: ["ttm", "quarterly"],
};

const catalog = [sector, sic, margin, revenue, growth];

const draft: ScreenDraft = {
    basis: "ttm",
    columns: [
        { field: revenue.key, id: "col-rev" },
        { field: margin.key, id: "col-margin" },
    ],
    filters: [
        { field: sector.key, operator: "in", values: ["Technology", "O'Brien & Sons"] },
        { field: margin.key, operator: "gte", values: ["40"] },
    ],
    includeDelisted: false,
    maxPeriodAgeMonths: 18,
    sort: { direction: "desc", field: revenue.key },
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

    it("builds the API body and preserves text and percentage-point units", () => {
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

        expect(body.filters?.[3]).not.toHaveProperty("value");
    });

    it.each(["", "NaN", "Infinity", "0x20", "1e309", "40%", "forty"])("rejects `%s` as a numeric entry", (valueText) => {
        expect(buildScreenBody({
            ...draft, filters: [{ field: margin.key, operator: "gte", values: [valueText] }],
        }, catalog)).toMatchObject({ ok: false });
    });

    it("rejects invalid ranges, cardinality, projection, age and identity operators", () => {
        const threshold = { field: margin.key, operator: "gte", values: ["10"] } as const;

        const inputs: ReadonlyArray<Partial<ScreenDraft>> = [
            { columns: [], filters: [] },
            { filters: Array.from({ length: 21 }, () => threshold) },
            { filters: [{ field: margin.key, operator: "between", values: ["20", "10"] }] },
            { filters: [{ ...threshold, values: ["10", "20"] }] },
            { filters: [{ field: sic.key, operator: "gt", values: ["0042"] }] },
            { columns: [{ field: sic.key, id: "col-sic" }] },
            { sort: { direction: "desc", field: "sector" } },
            { maxPeriodAgeMonths: 0 },
            { maxPeriodAgeMonths: 1.25 },
        ];

        for (const input of inputs) expect(buildScreenBody({ ...draft, ...input }, catalog)).toMatchObject({ ok: false });
    });

    it("preserves columns, sort and predicates on default basis change and marks incompatibilities per use", () => {
        const original: ScreenDraft = {
            ...draft,
            columns: [
                { field: growth.key, id: "col-growth" },
                { field: margin.key, id: "col-margin" },
            ],
            filters: [{ field: growth.key, id: "flt-growth", operator: "gt", values: ["10"] }],
            sort: { direction: "desc", field: growth.key },
        };

        const annual = screenDraftForBasis(original, "annual");

        expect(annual).toEqual({ ...original, basis: "annual" });

        expect(incompatibleScreenColumns(annual.columns, annual.basis, catalog)).toEqual([
            { effectiveBasis: "annual", field: growth.key, id: "col-growth", index: 0, reason: "basis" },
        ]);

        expect(incompatibleScreenSort(annual.sort, annual.basis, catalog)).toEqual({
            effectiveBasis: "annual",
            field: growth.key,
            reason: "basis",
        });

        expect(incompatibleScreenLeaves(annual, catalog)).toEqual([
            { effectiveBasis: "annual", field: growth.key, id: "flt-growth", path: "Filter 1", reason: "basis" },
        ]);

        expect(buildScreenBody(annual, catalog)).toMatchObject({ ok: false });

        expect(original.columns).toEqual([
            { field: growth.key, id: "col-growth" },
            { field: margin.key, id: "col-margin" },
        ]);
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
            { columns: [{ field: margin.key, id: "col-margin" }] },
            { filters: [{ field: sic.key, operator: "eq", values: ["0042"] }] },
            { includeDelisted: true },
            { maxPeriodAgeMonths: 9 },
            { sort: { direction: "asc", field: "cik" } },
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
            ...input, body: value(buildScreenBody({ ...draft, columns: [{ field: margin.key, id: "col-margin" }] }, catalog)),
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
            query: value(buildScreenMatrixQuery("quarterly", companies, metrics.map((field, index) => createScreenColumn(field, undefined, `m-${index}`)), catalog)),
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

        expect(buildScreenMatrixQuery("annual", ["AAPL"], [createScreenColumn(growth.key)], catalog)).toMatchObject({ ok: false });

        expect(buildScreenMatrixQuery("ttm", ["AAPL,MSFT"], [createScreenColumn(margin.key)], catalog)).toMatchObject({ ok: false });

        expect(buildScreenMatrixQuery("ttm", Array.from({ length: 51 }, () => "AAPL"), [createScreenColumn(margin.key)], catalog)).toMatchObject({ ok: false });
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

describe("typed identity fields", () => {
    const typed = (key: string, value_type: ScreenField["value_type"], operators: ScreenField["operators"]): ScreenField => ({
        ...sector, key, label: key, operators, value_type,
    });

    const country = typed("country_code", "text", ["eq", "ne", "in", "not_in", "is_null", "not_null"]);

    const spac = typed("is_spac", "boolean", ["eq"]);

    const listed = typed("list_date", "date", ["gte", "lte", "between", "is_null", "not_null"]);

    const sicCode = typed("sic", "text", ["eq", "ne", "in", "not_in", "is_null", "not_null", "between"]);

    const typedCatalog = [country, spac, listed, sicCode, margin];

    const body = (filters: ScreenDraft["filters"]) => buildScreenBody({ ...draft, columns: [], filters, sort: { direction: "asc", field: "cik" } }, typedCatalog);

    it("picks the control from the served value type, not the kind", () => {
        expect(screenFilterInput(spac, "eq")).toBe("boolean");

        expect(screenFilterInput(listed, "gte")).toBe("date");

        expect(screenFilterInput(listed, "between")).toBe("date-range");

        expect(screenFilterInput(sicCode, "between")).toBe("range");

        expect(screenFilterInput(country, "not_in")).toBe("text-list");

        expect(screenFilterInput(spac, "ne")).toBeNull();

        expect(editScreenFilter(null, spac, "eq")).toEqual({ field: "is_spac", operator: "eq", values: ["true"] });
    });

    it("sends text lists, booleans, dates and the SIC range as typed JSON", () => {
        expect(value(body([
            { field: "country_code", operator: "in", values: ["US", "CA"] },
            { field: "is_spac", operator: "eq", values: ["false"] },
            { field: "list_date", operator: "gte", values: ["2020-01-01"] },
            { field: "list_date", operator: "between", values: ["2020-01-01", "2021-12-31"] },
            { field: "sic", operator: "between", values: ["3570", "3579"] },
        ])).filters).toEqual([
            { field: "country_code", op: "in", value: ["US", "CA"] },
            { field: "is_spac", op: "eq", value: false },
            { field: "list_date", op: "gte", value: "2020-01-01" },
            { field: "list_date", op: "between", value: ["2020-01-01", "2021-12-31"] },
            { field: "sic", op: "between", value: [3570, 3579] },
        ]);
    });

    it("keeps a value that contains a comma whole", () => {
        expect(value(body([{ field: "sic", operator: "in", values: ["Oil, Gas"] }])).filters).toEqual([
            { field: "sic", op: "in", value: ["Oil, Gas"] },
        ]);
    });

    it.each([
        ["a boolean outside true / false", { field: "is_spac", operator: "eq" as const, values: ["yes"] }],
        ["an impossible day", { field: "list_date", operator: "gte" as const, values: ["2020-02-30"] }],
        ["a reversed date range", { field: "list_date", operator: "between" as const, values: ["2021-01-01", "2020-01-01"] }],
        ["a SIC bound over 9999", { field: "sic", operator: "between" as const, values: ["3570", "10000"] }],
        ["a reversed SIC range", { field: "sic", operator: "between" as const, values: ["3579", "3570"] }],
        ["a non-numeric SIC bound", { field: "sic", operator: "between" as const, values: ["a", "3570"] }],
        ["an operator the field does not list", { field: "is_spac", operator: "ne" as const, values: ["true"] }],
    ])("refuses %s before any request", (_label, filter) => {
        expect(body([filter]).ok).toBe(false);
    });
});

describe("field groups, time basis names and presets", () => {
    it("orders groups Statement, Ratio, Growth, CAGR, Valuation, Dividend, Debt, Market, Profile, Ownership, Identity", () => {
        const kinds = ["identity", "ownership", "profile", "market", "debt", "dividend", "valuation", "cagr", "growth", "ratio", "stock", "flow"] as const;

        const fields = kinds.map(kind => ({ kind }));

        expect(groupScreenFields(fields).map(field => screenFieldGroup(field.kind))).toEqual([
            "Statement", "Statement", "Ratio", "Growth", "CAGR", "Valuation", "Dividend", "Debt", "Market", "Profile", "Ownership", "Identity",
        ]);
    });

    it("words every served time basis", () => {
        expect(timeBasisName("financial_period")).toBe("latest filing");

        expect(timeBasisName("latest_close")).toBe("latest close");

        expect(timeBasisName("listing_fact")).toBe("listing data");

        expect(timeBasisName("filed_disclosure")).toBe("latest disclosure");

        expect(timeBasisName("completed_calendar_years")).toBe("completed years");

        expect(timeBasisName(null)).toBeNull();
    });

    const served = (key: string): ScreenField => ({ ...margin, key, label: key, operators: ["lte", "gte"], supported_bases: ["ttm"] });

    it("builds the value preset only when the catalog serves both closing multiples", () => {
        const [valuePreset, momentumPreset] = SCREEN_PRESETS;

        const withClosing = [served("closing_price_to_earnings_ratio"), served("closing_price_to_book_ratio")];

        expect(missingPresetFields(valuePreset, withClosing)).toEqual([]);

        const presetDraft = screenPresetDraft(valuePreset, { ...draft, basis: "annual" }, withClosing);

        expect(presetDraft).toMatchObject({
            basis: "ttm",
            filters: [
                { field: "closing_price_to_earnings_ratio", operator: "lte", values: ["15"] },
                { field: "closing_price_to_book_ratio", operator: "lte", values: ["2"] },
            ],
            sort: { direction: "asc", field: "closing_price_to_earnings_ratio" },
        });

        expect(presetDraft?.columns.map(col => col.field)).toEqual([
            "closing_price_to_earnings_ratio",
            "closing_price_to_book_ratio",
        ]);

        expect(missingPresetFields(momentumPreset, withClosing)).toEqual(["market_return_1y_pct", "market_pct_below_high_52w"]);

        expect(screenPresetDraft(momentumPreset, draft, withClosing)).toBeNull();

        expect(screenPresetDraft(momentumPreset, draft, [served("market_return_1y_pct"), served("market_pct_below_high_52w")])?.filters).toEqual([
            { field: "market_return_1y_pct", operator: "gte", values: ["20"] },
            { field: "market_pct_below_high_52w", operator: "lte", values: ["10"] },
        ]);
    });
});

describe("grouped boolean where expressions and mode transitions", () => {
    it("lists every contract operator for the server bridge's strict leaf check", () => {
        expectTypeOf<(typeof SCREEN_OPERATORS)[number]>().toEqualTypeOf<ScreenOperator>();

        expect(new Set(SCREEN_OPERATORS).size).toBe(SCREEN_OPERATORS.length);
    });

    const revFilter = { field: revenue.key, operator: "gt" as const, values: ["100"] };

    const marginFilter = { field: margin.key, operator: "gte" as const, values: ["40"] };

    const sectorFilter = { field: sector.key, operator: "eq" as const, values: ["Technology"] };

    const growthFilter = { field: growth.key, operator: "gt" as const, values: ["10"] };

    it("wraps ordered flat leaves in a root and group on Advanced entry and never serializes editor IDs", () => {
        const advanced = enterAdvancedMode(draft);

        expect(advanced.mode).toBe("advanced");

        expect(advanced.where?.combinator).toBe("and");

        expect(advanced.where?.children).toHaveLength(2);

        const body = value(buildScreenBody(advanced, catalog));

        expect(body).toEqual({
            basis: "ttm",
            columns: [revenue.key, margin.key],
            include_delisted: false,
            max_period_age_months: 18,
            sort: `-${revenue.key}`,
            where: {
                and: [
                    { field: "sector", op: "in", value: ["Technology", "O'Brien & Sons"] },
                    { field: "ratio_gross_margin_pct", op: "gte", value: 40 },
                ],
            },
        });

        expect(body).not.toHaveProperty("filters");

        expect(JSON.stringify(body)).not.toContain("\"id\"");

        expect(JSON.stringify(body)).not.toContain("\"kind\"");
    });

    it("serializes root OR and 3-level nested groups cleanly", () => {
        const level3 = createScreenGroupNode("and", [createScreenLeafNode(marginFilter), createScreenLeafNode(growthFilter)]);

        const level2 = createScreenGroupNode("or", [createScreenLeafNode(sectorFilter), level3]);

        const root = createScreenGroupNode("or", [createScreenLeafNode(revFilter), level2]);

        const body = value(buildScreenBody({ ...draft, mode: "advanced", where: root }, catalog));

        expect(body.where).toEqual({
            or: [
                { field: "is_total_revenue", op: "gt", value: 100 },
                {
                    or: [
                        { field: "sector", op: "eq", value: "Technology" },
                        {
                            and: [
                                { field: "ratio_gross_margin_pct", op: "gte", value: 40 },
                                { field: "growth_total_revenue:qoq", op: "gt", value: 10 },
                            ],
                        },
                    ],
                },
            ],
        });

        expect(body).not.toHaveProperty("filters");
    });

    it("allows lossless return to Simple for all-AND trees preserving order, and refuses to flatten OR", () => {
        const nestedAllAnd = createScreenGroupNode("and", [
            createScreenLeafNode(revFilter),
            createScreenGroupNode("and", [createScreenLeafNode(marginFilter), createScreenLeafNode(sectorFilter)]),
        ]);

        expect(canReturnToSimple(nestedAllAnd)).toBe(true);

        const simple = returnToSimpleMode({ ...draft, mode: "advanced", where: nestedAllAnd });

        expect(simple?.mode).toBe("simple");

        expect(simple?.where).toBeUndefined();

        expect(simple?.filters.map(filter => filter.field)).toEqual([revenue.key, margin.key, sector.key]);

        const withOr = updateGroupInTree(nestedAllAnd, nestedAllAnd.children[1].id, group => ({ ...group, combinator: "or" }));

        expect(canReturnToSimple(withOr)).toBe(false);

        expect(returnToSimpleMode({ ...draft, mode: "advanced", where: withOr })).toBeNull();

        const reset = resetToSimpleMode({ ...draft, mode: "advanced", where: withOr }, catalog, [revFilter]);

        expect(reset.mode).toBe("simple");

        expect(reset.where).toBeUndefined();

        expect(reset.filters.map(filter => filter.field)).toEqual([revenue.key]);
    });

    it("enforces max 3 group levels, 20 total leaves, 20 children per group, and no empty groups", () => {
        const level4 = createScreenGroupNode("and", [createScreenLeafNode(revFilter)]);

        const level3 = createScreenGroupNode("or", [level4]);

        const level2 = createScreenGroupNode("and", [level3]);

        const rootTooDeep = createScreenGroupNode("and", [level2]);

        expect(buildScreenBody({ ...draft, mode: "advanced", where: rootTooDeep }, catalog)).toEqual({
            message: "Groups can be nested at most 3 levels deep.",
            ok: false,
        });

        const twentyOneLeaves = createScreenGroupNode("and", [
            createScreenGroupNode("or", Array.from({ length: 11 }, () => createScreenLeafNode(revFilter))),
            createScreenGroupNode("or", Array.from({ length: 10 }, () => createScreenLeafNode(marginFilter))),
        ]);

        expect(countGroupLeaves(twentyOneLeaves)).toBe(21);

        expect(buildScreenBody({ ...draft, mode: "advanced", where: twentyOneLeaves }, catalog)).toEqual({
            message: "Choose 1 to 20 filters in total.",
            ok: false,
        });

        const twentyOneChildren = createScreenGroupNode("and", Array.from({ length: 21 }, () => createScreenLeafNode(revFilter)));

        expect(buildScreenBody({ ...draft, mode: "advanced", where: twentyOneChildren }, catalog)).toEqual({
            message: "Group 1 can have at most 20 items.",
            ok: false,
        });

        const emptyNested = createScreenGroupNode("and", [createScreenLeafNode(revFilter), createScreenGroupNode("or", [])]);

        expect(buildScreenBody({ ...draft, mode: "advanced", where: emptyNested }, catalog)).toEqual({
            message: "Group 1.2 cannot be empty.",
            ok: false,
        });

        const emptyRoot = createScreenGroupNode("and", []);

        expect(buildScreenBody({ ...draft, mode: "advanced", where: emptyRoot }, catalog)).toEqual({
            message: "Group 1 cannot be empty.",
            ok: false,
        });
    });

    it("preserves columns, sort and marks incompatible leaves by group path on basis change", () => {
        const root = createScreenGroupNode("and", [
            createScreenLeafNode(revFilter),
            createScreenGroupNode("or", [createScreenLeafNode(growthFilter), createScreenLeafNode(marginFilter)]),
        ]);

        const original: ScreenDraft = {
            ...draft,
            columns: [
                { field: growth.key, id: "col-growth" },
                { field: margin.key, id: "col-margin" },
            ],
            mode: "advanced",
            sort: { direction: "desc", field: growth.key },
            where: root,
        };

        const annual = screenDraftForBasis(original, "annual");

        expect(annual.columns).toEqual(original.columns);

        expect(annual.sort).toEqual(original.sort);

        expect(incompatibleScreenLeaves(annual, catalog)).toEqual([
            {
                effectiveBasis: "annual",
                field: growth.key,
                id: (root.children[1] as typeof root).children[0].id,
                path: "Group 1.2 → Filter 1",
                reason: "basis",
            },
        ]);

        expect(buildScreenBody(annual, catalog)).toMatchObject({ ok: false });
    });

    it("supports immutable tree edits and preserves exact tree structure in cache keys", () => {
        const root = createScreenGroupNode("and", [createScreenLeafNode(revFilter)]);

        const withLeaf = addLeafToGroup(root, root.id, marginFilter);

        const withGroup = addChildGroupToGroup(withLeaf.tree, root.id, "or", sectorFilter);

        expect(countGroupLeaves(withGroup.tree)).toBe(3);

        const trimmed = removeNodeFromTree(withGroup.tree, withLeaf.leafId);

        expect(countGroupLeaves(trimmed)).toBe(2);

        const bodyAB = value(buildScreenBody({
            ...draft,
            mode: "advanced",
            where: createScreenGroupNode("and", [createScreenLeafNode(revFilter), createScreenLeafNode(marginFilter)]),
        }, catalog));

        const bodyBA = value(buildScreenBody({
            ...draft,
            mode: "advanced",
            where: createScreenGroupNode("and", [createScreenLeafNode(marginFilter), createScreenLeafNode(revFilter)]),
        }, catalog));

        const bodyNested = value(buildScreenBody({
            ...draft,
            mode: "advanced",
            where: createScreenGroupNode("and", [
                createScreenLeafNode(revFilter),
                createScreenGroupNode("and", [createScreenLeafNode(marginFilter)]),
            ]),
        }, catalog));

        const keyAB = screenPage({ body: bodyAB, operation: "screenCompanies" }, 20, 1).key;

        const keyBA = screenPage({ body: bodyBA, operation: "screenCompanies" }, 20, 1).key;

        const keyNested = screenPage({ body: bodyNested, operation: "screenCompanies" }, 20, 1).key;

        expect(keyAB).not.toBe(keyBA);

        expect(keyAB).not.toBe(keyNested);
    });

    it("resolves quality and legacy value_flags without inferring reported when absent", () => {
        expect(Object.keys(VALUE_FLAGS).sort()).toEqual([
            "class_a",
            "provisional_close",
            "quality_calculated",
            "quality_estimated",
            "quality_reported",
            "quality_unknown",
        ]);

        // Absence of flags proves nothing: never synthesize quality_reported.
        expect(resolveScreenValueFlags(undefined)).toEqual([]);

        expect(resolveScreenValueFlags([])).toEqual([]);

        expect(screenValueQuality(undefined)).toBeUndefined();

        expect(screenValueQuality(["class_a", "provisional_close"])).toBeUndefined();

        // Combined flags preserve distinct modifier and quality markers in order and deduplicate.
        const combined = resolveScreenValueFlags(["class_a", "quality_estimated", "provisional_close", "quality_estimated"]);

        expect(combined.map(item => [item.flag, item.label, item.symbol, item.kind, item.known])).toEqual([
            ["class_a", "Class A", undefined, "modifier", true],
            ["quality_estimated", "Estimated", "≈", "quality", true],
            ["provisional_close", "Provisional", undefined, "modifier", true],
        ]);

        expect(screenValueQuality(["class_a", "quality_estimated"])).toBe("estimated");

        expect(screenValueQuality(["quality_calculated"])).toBe("calculated");

        expect(screenValueQuality(["quality_reported"])).toBe("reported");

        expect(screenValueQuality(["quality_unknown"])).toBeNull();

        // Unknown future flags are preserved verbatim without crashing or dropping.
        expect(resolveScreenValueFlags(["future_flag"])).toEqual([
            { flag: "future_flag", kind: "modifier", known: false, label: "future_flag", tooltip: "future_flag" },
        ]);
    });
});

describe("mixed-period drafts, conflicts, history eligibility and pager identity", () => {
    const yoy: ScreenField = {
        ...margin,
        key: "growth_total_revenue:yoy",
        kind: "growth",
        label: "Total Revenue Growth % (YoY)",
        supported_bases: ["ttm", "annual", "quarterly"],
        time_basis: "financial_period",
    };

    const netMargin: ScreenField = {
        ...margin,
        key: "ratio_net_margin_pct",
        label: "Net Margin %",
        time_basis: "financial_period",
    };

    const revWithHistory: ScreenField = {
        ...revenue,
        time_basis: "financial_period",
    };

    const shortInterestAsOf: ScreenField = {
        ...sector,
        key: "short_interest_as_of",
        label: "Short Interest As Of",
        operators: ["gte", "lte", "between", "is_null", "not_null"],
        projectable: true,
        sortable: true,
        time_basis: "listing_fact",
        value_type: "date",
    };

    const debt1y: ScreenField = {
        ...margin,
        key: "debt_maturing_within_1y",
        kind: "debt",
        label: "Debt Maturing Within 1Y",
        supported_bases: ["ttm"],
        time_basis: "filed_disclosure",
    };

    const debtUnarchived: ScreenField = {
        ...debt1y,
        key: "debt_coupon_weighted",
        label: "Weighted Average Coupon",
    };

    const closingPe: ScreenField = {
        ...margin,
        key: "closing_price_to_earnings_ratio",
        kind: "valuation",
        label: "P/E Ratio",
        supported_bases: ["ttm"],
        time_basis: "latest_close",
    };

    const closingPb: ScreenField = {
        ...closingPe,
        key: "closing_price_to_book_ratio",
        label: "P/B Ratio",
    };

    const mixedCatalog = [sector, sic, margin, revWithHistory, growth, yoy, netMargin, shortInterestAsOf, debt1y, debtUnarchived, closingPe, closingPb];

    it("executes draft transitions 1–3: independent Matrix seeding, inherited-vs-pin conflict on default change, and resolution by pinning", () => {
        // Transition 1: Open TTM. Add inherited revenue and pinned annual revenue.
        const col1 = createScreenColumn("is_total_revenue", undefined, "col-1");

        const col2 = createScreenColumn("is_total_revenue", "annual", "col-2");

        const ttmDraft: ScreenDraft = {
            basis: "ttm",
            columns: [col1, col2],
            filters: [
                { basis: "annual", field: "is_total_revenue", id: "flt-1", operator: "gt", values: ["10000000000"] },
                { basis: "quarterly", field: "growth_total_revenue:yoy", id: "flt-2", operator: "gt", values: ["20"] },
                { field: "ratio_net_margin_pct", id: "flt-3", operator: "gt", values: ["15"] },
            ],
            includeDelisted: false,
            maxPeriodAgeMonths: 18,
            sort: { basis: "annual", direction: "desc", field: "is_total_revenue" },
        };

        // Matrix seeded independently once with distinct UI IDs.
        const matrixCols = cloneScreenColumns(ttmDraft.columns, "metric");

        expect(matrixCols.map(c => [c.field, c.basis])).toEqual([
            ["is_total_revenue", undefined],
            ["is_total_revenue", "annual"],
        ]);

        expect(matrixCols.map(c => c.id)).not.toEqual(ttmDraft.columns.map(c => c.id));

        expect(findProjectionCollisions(ttmDraft.columns, "ttm", mixedCatalog)).toEqual([]);

        const ttmBody = value(buildScreenBody(ttmDraft, mixedCatalog));

        expect(ttmBody).toMatchObject({
            basis: "ttm",
            columns: ["is_total_revenue", { basis: "annual", field: "is_total_revenue" }],
            filters: [
                { basis: "annual", field: "is_total_revenue", op: "gt", value: 10000000000 },
                { basis: "quarterly", field: "growth_total_revenue:yoy", op: "gt", value: 20 },
                { field: "ratio_net_margin_pct", op: "gt", value: 15 },
            ],
            sort: { basis: "annual", direction: "desc", field: "is_total_revenue" },
        });

        expect(value(buildScreenMatrixQuery("ttm", ["AAPL"], matrixCols, mixedCatalog))).toEqual({
            basis: "ttm",
            company: "AAPL",
            metrics: "is_total_revenue,is_total_revenue@annual",
        });

        // Transition 2: Switch default to annual -> inherited col-1 collides with pinned col-2; both survive and submission blocks.
        const annualDraft = screenDraftForBasis(ttmDraft, "annual");

        expect(annualDraft.columns).toEqual([col1, col2]);

        expect(findProjectionCollisions(annualDraft.columns, "annual", mixedCatalog)).toEqual([
            {
                effectiveBasis: "annual",
                field: "is_total_revenue",
                ids: ["col-1", "col-2"],
                indices: [0, 1],
            },
        ]);

        expect(buildScreenBody(annualDraft, mixedCatalog)).toEqual({
            message: "Columns 1 and 2 both request is_total_revenue (annual). Change or remove one.",
            ok: false,
        });

        expect(buildScreenMatrixQuery("annual", ["AAPL"], matrixCols, mixedCatalog)).toEqual({
            message: "Metrics 1 and 2 both request is_total_revenue (annual). Change or remove one.",
            ok: false,
        });

        // Transition 3: Pin col-1 to quarterly -> conflict resolves, col-2 stays annual, switching default to TTM moves neither.
        const resolvedDraft: ScreenDraft = {
            ...annualDraft,
            columns: [{ ...col1, basis: "quarterly" }, col2],
        };

        expect(findProjectionCollisions(resolvedDraft.columns, "annual", mixedCatalog)).toEqual([]);

        expect(value(buildScreenBody(resolvedDraft, mixedCatalog)).columns).toEqual([
            { basis: "quarterly", field: "is_total_revenue" },
            { basis: "annual", field: "is_total_revenue" },
        ]);

        const backToTtm = screenDraftForBasis(resolvedDraft, "ttm");

        expect(backToTtm.columns).toEqual([
            { basis: "quarterly", field: "is_total_revenue", id: "col-1" },
            { basis: "annual", field: "is_total_revenue", id: "col-2" },
        ]);
    });

    it("executes draft transition 4: simple all-AND <-> advanced preserves pins and refuses nested OR without dropping leaves", () => {
        const simpleDraft: ScreenDraft = {
            basis: "ttm",
            columns: [
                createScreenColumn("is_total_revenue", "annual", "col-a"),
                createScreenColumn("is_total_revenue", "quarterly", "col-q"),
                createScreenColumn("is_total_revenue", undefined, "col-d"),
            ],
            filters: [
                { basis: "annual", field: "is_total_revenue", id: "f-1", operator: "gt", values: ["10000000000"] },
                { basis: "quarterly", field: "growth_total_revenue:yoy", id: "f-2", operator: "gt", values: ["20"] },
                { field: "ratio_net_margin_pct", id: "f-3", operator: "gt", values: ["15"] },
            ],
            includeDelisted: false,
            maxPeriodAgeMonths: 18,
            sort: { basis: "annual", direction: "desc", field: "is_total_revenue" },
        };

        const originalBody = value(buildScreenBody(simpleDraft, mixedCatalog));

        const advanced = enterAdvancedMode(simpleDraft);

        const returned = returnToSimpleMode(advanced);

        expect(returned).not.toBeNull();

        expect(value(buildScreenBody(returned!, mixedCatalog))).toEqual(originalBody);

        // Add a nested OR -> unsafe returnToSimpleMode returns null without dropping leaves.
        const withOr = addChildGroupToGroup(advanced.where!, advanced.where!.id, "or", {
            basis: "ttm",
            field: "ratio_net_margin_pct",
            operator: "gte",
            values: ["5"],
        });

        const advancedWithOr: ScreenDraft = { ...advanced, where: withOr.tree };

        expect(returnToSimpleMode(advancedWithOr)).toBeNull();

        expect(countGroupLeaves(advancedWithOr.where!)).toBe(4);
    });

    it("preserves same-as-default pins in serialization and distinguishes pinned vs inherited in pager keys", () => {
        const inherited = value(buildScreenBody({
            ...draft,
            columns: [createScreenColumn("is_total_revenue", undefined, "col-1")],
            filters: [{ field: "is_total_revenue", operator: "gt", values: ["100"] }],
            sort: { direction: "desc", field: "is_total_revenue" },
        }, mixedCatalog));

        const pinnedSameAsDefault = value(buildScreenBody({
            ...draft,
            columns: [createScreenColumn("is_total_revenue", "ttm", "col-99")],
            filters: [{ basis: "ttm", field: "is_total_revenue", operator: "gt", values: ["100"] }],
            sort: { basis: "ttm", direction: "desc", field: "is_total_revenue" },
        }, mixedCatalog));

        expect(pinnedSameAsDefault.columns).toEqual([{ basis: "ttm", field: "is_total_revenue" }]);

        expect(pinnedSameAsDefault.sort).toEqual({ basis: "ttm", direction: "desc", field: "is_total_revenue" });

        expect(pinnedSameAsDefault.filters).toEqual([{ basis: "ttm", field: "is_total_revenue", op: "gt", value: 100 }]);

        // Same-as-default pin gets a distinct pager key from inherited, while UI IDs are excluded from keys.
        const keyInherited = screenPage({ body: inherited, operation: "screenCompanies" }, 20, 1).key;

        const keyPinned = screenPage({ body: pinnedSameAsDefault, operation: "screenCompanies" }, 20, 1).key;

        expect(keyPinned).not.toBe(keyInherited);

        expect(keyPinned).not.toContain("col-99");

        // Column order changes pager key.
        const orderA = value(buildScreenBody({
            ...draft,
            columns: [createScreenColumn("is_total_revenue", "annual", "c1"), createScreenColumn("is_total_revenue", "quarterly", "c2")],
            filters: [{ field: "ratio_net_margin_pct", operator: "gt", values: ["0"] }],
            sort: { direction: "asc", field: "cik" },
        }, mixedCatalog));

        const orderB = value(buildScreenBody({
            ...draft,
            columns: [createScreenColumn("is_total_revenue", "quarterly", "c2"), createScreenColumn("is_total_revenue", "annual", "c1")],
            filters: [{ field: "ratio_net_margin_pct", operator: "gt", values: ["0"] }],
            sort: { direction: "asc", field: "cik" },
        }, mixedCatalog));

        expect(screenPage({ body: orderA, operation: "screenCompanies" }, 20, 1).key).not.toBe(
            screenPage({ body: orderB, operation: "screenCompanies" }, 20, 1).key,
        );
    });

    it("enforces occurrence counts (not distinct field names) and rejects illegal identity or cik pins", () => {
        // 30 distinct (field, basis) slots using repeated field keys is allowed only up to 30 total occurrences.
        const thirtyOne = Array.from({ length: 31 }, (_, index) => createScreenColumn("is_total_revenue", index % 2 === 0 ? "annual" : "quarterly", `c-${index}`));

        expect(buildScreenBody({ ...draft, columns: thirtyOne }, mixedCatalog)).toMatchObject({ ok: false });

        expect(buildScreenMatrixQuery("ttm", ["AAPL"], thirtyOne, mixedCatalog)).toMatchObject({ ok: false });

        // Identity pin on filter, column, or sort is refused.
        expect(buildScreenBody({
            ...draft,
            filters: [{ basis: "annual", field: "sector", operator: "eq", values: ["Technology"] }],
        }, mixedCatalog)).toMatchObject({ ok: false });

        expect(buildScreenBody({
            ...draft,
            columns: [createScreenColumn("short_interest_as_of", "annual", "c-si")],
        }, mixedCatalog)).toMatchObject({ ok: false });

        expect(buildScreenBody({
            ...draft,
            sort: { basis: "annual", direction: "asc", field: "cik" },
        }, mixedCatalog)).toMatchObject({ ok: false });

        // Editing a filter preserves its basis pin on period-bearing fields and drops it on identity fields.
        const pinnedRev = { basis: "annual" as const, field: "is_total_revenue", id: "flt-p", operator: "gt" as const, values: ["10"] };

        expect(editScreenFilter(pinnedRev, netMargin, "gte")).toEqual({
            basis: "annual",
            field: "ratio_net_margin_pct",
            id: "flt-p",
            operator: "gte",
            values: [],
        });

        expect(editScreenFilter(pinnedRev, sector, "eq")).toEqual({
            field: "sector",
            id: "flt-p",
            operator: "eq",
            values: [],
        });
    });

    it("shares one historical-eligibility predicate matching API hasHistory across Screen, Matrix and presets", () => {
        expect(screenFieldHasHistory(revWithHistory)).toBe(true);

        expect(screenFieldHasHistory(sector)).toBe(true);

        expect(screenFieldHasHistory(shortInterestAsOf)).toBe(false);

        expect(screenFieldHasHistory(closingPe)).toBe(false);

        expect(screenFieldHasHistory(debtUnarchived)).toBe(false);

        for (const key of DEBT_MATURITY_HISTORY_KEYS) {
            expect(screenFieldHasHistory({ key, time_basis: "filed_disclosure" })).toBe(true);
        }

        // Historical Screen and Matrix reject short_interest_as_of and unarchived filed_disclosure, accept debt_maturing_within_1y.
        expect(buildScreenBody({
            ...draft,
            asOf: "2026-12-01",
            columns: [createScreenColumn("short_interest_as_of", undefined, "c-si")],
            filters: [{ field: "is_total_revenue", operator: "gt", values: ["0"] }],
            sort: { direction: "asc", field: "cik" },
        }, mixedCatalog)).toMatchObject({ ok: false });

        expect(buildScreenMatrixQuery("ttm", ["AAPL"], [createScreenColumn("short_interest_as_of")], mixedCatalog, "2026-12-01")).toMatchObject({ ok: false });

        expect(buildScreenMatrixQuery("ttm", ["AAPL"], [createScreenColumn("debt_maturing_within_1y")], mixedCatalog, "2026-12-01")).toMatchObject({ ok: true });

        expect(buildScreenMatrixQuery("ttm", ["AAPL"], [createScreenColumn("debt_coupon_weighted")], mixedCatalog, "2026-12-01")).toMatchObject({ ok: false });

        // Value preset is available today, but blocked when asOf is set because closing_* has time_basis: latest_close.
        const [valuePreset] = SCREEN_PRESETS;

        expect(missingPresetFields(valuePreset, mixedCatalog)).toEqual([]);

        expect(missingPresetFields(valuePreset, mixedCatalog, "2026-12-01")).toEqual([
            "closing_price_to_earnings_ratio",
            "closing_price_to_book_ratio",
        ]);

        expect(screenPresetDraft(valuePreset, { ...draft, asOf: "2026-12-01" }, mixedCatalog)).toBeNull();
    });

    it("strictly validates Matrix CSV tokens and decodes submitted result columns without raw splitting", () => {
        expect(validateMatrixMetricsCsv("is_total_revenue@annual,is_total_revenue@quarterly,is_total_revenue", "ttm")).toEqual({
            ok: true,
            value: [
                { basis: "annual", field: "is_total_revenue", outputKey: "is_total_revenue@annual" },
                { basis: "quarterly", field: "is_total_revenue", outputKey: "is_total_revenue@quarterly" },
                { field: "is_total_revenue", outputKey: "is_total_revenue" },
            ],
        });

        for (const bad of [
            "",
            ",is_total_revenue",
            "is_total_revenue,",
            "is_total_revenue,,ratio_net_margin_pct",
            " is_total_revenue",
            "is_total_revenue@",
            "@annual",
            "is_total_revenue@annual@ttm",
            "is_total_revenue@default",
            "is_total_revenue@ytd",
            "is_total_revenue@ttm,is_total_revenue",
            "is_total_revenue@annual,is_total_revenue@annual",
        ]) {
            expect(validateMatrixMetricsCsv(bad, "ttm")).toMatchObject({ ok: false });
        }

        expect(submittedResultColumns({
            operation: "listMetricsMatrix",
            query: { basis: "ttm", company: "AAPL", metrics: "is_total_revenue@annual,is_total_revenue" },
        })).toEqual([
            { basis: "annual", field: "is_total_revenue", outputKey: "is_total_revenue@annual" },
            { field: "is_total_revenue", outputKey: "is_total_revenue" },
        ]);
    });

    it("omits filters when empty in Simple mode (requires >= 1 column) and builds code handoff snippets", () => {
        const emptyFiltered = buildScreenBody({
            basis: "ttm",
            columns: [
                createScreenColumn("is_total_revenue"),
                createScreenColumn("ratio_gross_margin_pct", "annual"),
            ],
            filters: [],
            includeDelisted: false,
            maxPeriodAgeMonths: 18,
            sort: { direction: "asc", field: "cik" },
        }, catalog);

        expect(emptyFiltered.ok).toBe(true);

        if (emptyFiltered.ok) {
            expect("filters" in emptyFiltered.value).toBe(false);

            expect("where" in emptyFiltered.value).toBe(false);

            const curl = screenCurlSnippet(emptyFiltered.value, "https://api.test");

            expect(curl).toContain("POST");

            expect(curl).toContain("/v1/screen");

            expect(curl).toContain("$INVINITE_API_KEY");

            expect(curl).not.toContain("\"filters\":[]");

            const py = screenPythonSdkSnippet(emptyFiltered.value);

            expect(py).toContain("sdk.ScreenApi(client).screen_companies(");

            expect(py).toContain("sdk.ScreenCompaniesRequest.from_dict(payload)");

            expect(py).toContain("json.loads(");

            expect(py).not.toContain("DataApiClient");
        }

        const noColsNoFilters = buildScreenBody({
            basis: "ttm",
            columns: [],
            filters: [],
            includeDelisted: false,
            maxPeriodAgeMonths: 18,
            sort: { direction: "asc", field: "cik" },
        }, catalog);

        expect(noColsNoFilters).toEqual({
            message: "Choose 1 to 30 columns when running without filters.",
            ok: false,
        });

        const cols = [
            createScreenColumn("is_total_revenue"),
            createScreenColumn("ratio_net_margin_pct", "annual"),
        ];

        expect(bulkMetricsLoadSnippet(cols, { basis: "ttm" })).toBe(
            "df = client.load_bulk(\"metrics\", path=\"metrics-latest.csv\", format=\"csv\", columns=[\"is_total_revenue\",\"ratio_net_margin_pct@annual\"])",
        );

        expect(bulkMetricsLoadSnippet(cols, { asOf: "2026-03-31", basis: "quarterly", includeDelisted: true })).toBe(
            "df = client.load_bulk(\"metrics\", path=\"metrics-as-of-2026-03-31.csv\", format=\"csv\", columns=[\"is_total_revenue\",\"ratio_net_margin_pct@annual\"], basis=\"quarterly\", as_of=\"2026-03-31\", include_delisted=True)",
        );

        expect(bulkExportsPrefillSearch(cols, { basis: "ttm" })).toEqual({
            basis: "ttm",
            columns: "is_total_revenue,ratio_net_margin_pct@annual",
            exportDataset: "metrics",
            tab: "exports",
        });
    });
});

describe("past-day eligibility from the catalog", () => {
    const entry = (past_day: ScreenField["past_day"]): ScreenField => ({ ...margin, past_day, time_basis: "latest_close" });

    it("follows the API's statement, from the first day with a past value", () => {
        const served = entry({ from: "2003-09-10", offered: true, reason: null });

        expect(screenFieldHasHistory(served, "2024-06-30")).toBe(true);

        expect(screenFieldHasHistory(served, "2003-09-09")).toBe(false);

        expect(screenFieldHasHistory(entry({ from: null, offered: false, reason: "not_offered" }))).toBe(false);
    });

    it("offers only what every deployment answers when an older API says nothing", () => {
        expect(screenFieldHasHistory(entry(undefined), "2024-06-30")).toBe(false);
    });
});
