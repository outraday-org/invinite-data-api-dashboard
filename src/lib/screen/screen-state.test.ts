import { describe, expect, expectTypeOf, it } from "vitest";

import type { ScreenDraft, ScreenField, ScreenOperator } from "./screen-state";

import { previousPage } from "../keyset-pager";
import {
    addChildGroupToGroup,
    addLeafToGroup,
    advanceScreenPage,
    buildScreenBody,
    buildScreenMatrixQuery,
    canReturnToSimple,
    countGroupLeaves,
    createScreenGroupNode,
    createScreenLeafNode,
    editScreenFilter,
    enterAdvancedMode,
    groupScreenFields,
    incompatibleScreenLeaves,
    loadScreenFields,
    missingPresetFields,
    removeNodeFromTree,
    resetToSimpleMode,
    resolveScreenValueFlags,
    returnToSimpleMode,
    SCREEN_OPERATORS,
    SCREEN_PRESETS,
    screenDraftForBasis,
    screenFieldChoices,
    screenFieldGroup,
    screenFilterInput,
    screenPage,
    screenPresetDraft,
    screenValueQuality,
    timeBasisName,
    updateGroupInTree,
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

describe("typed identity fields", () => {
    const typed = (key: string, value_type: ScreenField["value_type"], operators: ScreenField["operators"]): ScreenField => ({
        ...sector, key, label: key, operators, value_type,
    });

    const country = typed("country_code", "text", ["eq", "ne", "in", "not_in", "is_null", "not_null"]);

    const spac = typed("is_spac", "boolean", ["eq"]);

    const listed = typed("list_date", "date", ["gte", "lte", "between", "is_null", "not_null"]);

    const sicCode = typed("sic", "text", ["eq", "ne", "in", "not_in", "is_null", "not_null", "between"]);

    const typedCatalog = [country, spac, listed, sicCode, margin];

    const body = (filters: ScreenDraft["filters"]) => buildScreenBody({ ...draft, columns: [], filters, sort: "cik" }, typedCatalog);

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

        expect(screenPresetDraft(valuePreset, { ...draft, basis: "annual" }, withClosing)).toMatchObject({
            basis: "ttm",
            columns: ["closing_price_to_earnings_ratio", "closing_price_to_book_ratio"],
            filters: [
                { field: "closing_price_to_earnings_ratio", operator: "lte", values: ["15"] },
                { field: "closing_price_to_book_ratio", operator: "lte", values: ["2"] },
            ],
            sort: "closing_price_to_earnings_ratio",
        });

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

    it("preserves and marks incompatible leaves by group path on basis change while pruning columns and sort", () => {
        const root = createScreenGroupNode("and", [
            createScreenLeafNode(revFilter),
            createScreenGroupNode("or", [createScreenLeafNode(growthFilter), createScreenLeafNode(marginFilter)]),
        ]);

        const original: ScreenDraft = {
            ...draft,
            columns: [growth.key, margin.key],
            mode: "advanced",
            sort: `-${growth.key}`,
            where: root,
        };

        const annual = screenDraftForBasis(original, "annual", catalog);

        expect(annual.columns).toEqual([margin.key]);

        expect(annual.sort).toBe("cik");

        expect(incompatibleScreenLeaves(annual, catalog)).toEqual([
            { field: growth.key, id: (root.children[1] as typeof root).children[0].id, path: "Group 1.2 → Filter 1" },
        ]);

        expect(buildScreenBody(annual, catalog)).toEqual({
            message: "Group 1.2 → Filter 1 is unavailable for this basis.",
            ok: false,
        });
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
