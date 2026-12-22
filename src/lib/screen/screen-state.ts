import type { components, operations } from "../api/schema";
import type { KeysetPager } from "../keyset-pager";

import { asOfDay } from "../api/financial-history";
import { firstPage, nextPage, pageCursor, pagerFor } from "../keyset-pager";

export type ScreenField = components["schemas"]["ScreenFieldEntry"];
export type ScreenFilter = components["schemas"]["ScreenFilter"];
export type ScreenWhere = components["schemas"]["ScreenWhere"];
export type ScreenWhereGroup = components["schemas"]["ScreenWhereGroup"];
export type ScreenWhereLeafGroup = components["schemas"]["ScreenWhereLeafGroup"];

export type ScreenBasis = ScreenField["supported_bases"][number];
export type ScreenOperator = ScreenFilter["op"];
export type ScreenCombinator = "and" | "or";
export type ScreenMode = "advanced" | "simple";

export const SCREEN_LIMITS = {
    maxChildren: 20,
    maxDepth: 3,
    maxLeaves: 20,
} as const;

export const SCREEN_OPERATORS = [
    "between",
    "eq",
    "gt",
    "gte",
    "in",
    "is_null",
    "lt",
    "lte",
    "ne",
    "not_in",
    "not_null",
] as const satisfies ReadonlyArray<ScreenOperator>;

export type ScreenFilterDraft = {
    field: string;
    id?: string;
    operator: ScreenOperator;
    values: ReadonlyArray<string>;
};

export type ScreenLeafNode = {
    filter: ScreenFilterDraft;
    id: string;
    kind: "leaf";
};

export type ScreenGroupNode = {
    children: ReadonlyArray<ScreenTreeNode>;
    combinator: ScreenCombinator;
    id: string;
    kind: "group";
};

export type ScreenTreeNode = ScreenGroupNode | ScreenLeafNode;

export type ScreenFieldKind = ScreenField["kind"];

/** The Field pickers' groups: `kind` is the group; the two statement kinds share one. Order is the menu's order. */
const KIND_GROUPS: ReadonlyArray<{ kinds: ReadonlyArray<ScreenFieldKind>; label: string }> = [
    { kinds: ["flow", "stock"], label: "Statement" },
    { kinds: ["ratio"], label: "Ratio" },
    { kinds: ["growth"], label: "Growth" },
    { kinds: ["cagr"], label: "CAGR" },
    { kinds: ["valuation"], label: "Valuation" },
    { kinds: ["dividend"], label: "Dividend" },
    { kinds: ["debt"], label: "Debt" },
    { kinds: ["market"], label: "Market" },
    { kinds: ["profile"], label: "Profile" },
    { kinds: ["ownership"], label: "Ownership" },
    { kinds: ["identity"], label: "Identity" },
];

/** The group label of a field's kind; an unknown future kind is shown under its own name rather than dropped. */
export function screenFieldGroup(kind: ScreenFieldKind): string {
    return KIND_GROUPS.find(group => group.kinds.includes(kind))?.label ?? kind;
}

/** Fields in group order (catalog order kept inside a group). */
export function groupScreenFields<T extends { kind: ScreenFieldKind }>(fields: ReadonlyArray<T>): Array<T> {
    const rank = (kind: ScreenFieldKind) => {
        const at = KIND_GROUPS.findIndex(group => group.kinds.includes(kind));

        return at === -1 ? KIND_GROUPS.length : at;
    };

    return fields.map((field, index) => ({ field, index })).sort((a, b) => rank(a.field.kind) - rank(b.field.kind) || a.index - b.index).map(entry => entry.field);
}

/** Customer wording of the served `time_basis`. */
export const TIME_BASIS_NAMES: Readonly<Record<NonNullable<ScreenField["time_basis"]>, string>> = {
    completed_calendar_years: "completed years",
    filed_disclosure: "latest disclosure",
    financial_period: "latest filing",
    latest_close: "latest close",
    listing_fact: "listing data",
};

export function timeBasisName(timeBasis: ScreenField["time_basis"]): null | string {
    if (!timeBasis) return null;

    // A value a newer API adds still reads sensibly.
    return Object.hasOwn(TIME_BASIS_NAMES, timeBasis) ? TIME_BASIS_NAMES[timeBasis] : (timeBasis as string).replaceAll("_", " ");
}

export type ValueFlagInfo = {
    kind: "modifier" | "quality";
    label: string;
    symbol?: string;
    tooltip: string;
};

/** Value flags of the API (`value_flags`) and what each means to a reader. Absence of flags proves nothing. */
export const VALUE_FLAGS = {
    class_a: {
        kind: "modifier",
        label: "Class A",
        tooltip: "Class A as reported; this filer states EPS only per share class",
    },
    provisional_close: {
        kind: "modifier",
        label: "Provisional",
        tooltip: "latest close, final after 6 sessions",
    },
    quality_calculated: {
        kind: "quality",
        label: "Calculated",
        symbol: "◇",
        tooltip: "Calculated from verified filing inputs without estimates",
    },
    quality_estimated: {
        kind: "quality",
        label: "Estimated",
        symbol: "≈",
        tooltip: "Estimated or inherits an estimated input",
    },
    quality_reported: {
        kind: "quality",
        label: "Reported",
        tooltip: "Directly reported in an eligible filing",
    },
    quality_unknown: {
        kind: "quality",
        label: "Unknown quality",
        symbol: "?",
        tooltip: "Provenance quality is unknown due to missing or incomplete evidence; never inferred as reported",
    },
} as const satisfies Record<string, ValueFlagInfo>;

export type ResolvedValueFlag = ValueFlagInfo & {
    flag: string;
    known: boolean;
};

/**
 * Resolve raw `value_flags` entries into display metadata.
 * Preserves combined flags and unknown future flags without ever synthesizing `quality_reported` when flags are absent.
 */
export function resolveScreenValueFlags(flags: ReadonlyArray<string> | undefined): Array<ResolvedValueFlag> {
    if (!flags || flags.length === 0) return [];

    const seen = new Set<string>();

    const resolved: Array<ResolvedValueFlag> = [];

    for (const flag of flags) {
        if (!flag || seen.has(flag)) continue;

        seen.add(flag);

        if (Object.hasOwn(VALUE_FLAGS, flag)) {
            resolved.push({ flag, known: true, ...VALUE_FLAGS[flag as keyof typeof VALUE_FLAGS] });
        }
        else {
            resolved.push({ flag, kind: "modifier", known: false, label: flag, tooltip: flag });
        }
    }

    return resolved;
}

/** Extract canonical provenance quality from `value_flags`; returns `undefined` when no quality flag is present (absence proves nothing). */
export function screenValueQuality(flags: ReadonlyArray<string> | undefined): "calculated" | "estimated" | "reported" | null | undefined {
    if (!flags || flags.length === 0) return undefined;

    if (flags.includes("quality_estimated")) return "estimated";

    if (flags.includes("quality_unknown")) return null;

    if (flags.includes("quality_calculated")) return "calculated";

    if (flags.includes("quality_reported")) return "reported";

    return undefined;
}

export type ScreenDraft = {
    asOf?: string;
    basis: ScreenBasis;
    columns: ReadonlyArray<string>;
    filters: ReadonlyArray<ScreenFilterDraft>;
    includeDelisted: boolean;
    maxPeriodAgeMonths: number;
    mode?: ScreenMode;
    sort: string;
    where?: ScreenGroupNode;
};

type ScreenOperationBody = operations["screenCompanies"]["requestBody"]["content"]["application/json"];

export type ScreenBody = Required<Pick<ScreenOperationBody, "columns">> & ScreenOperationBody;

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

export type ScreenInput = "boolean" | "date" | "date-range" | "none" | "number" | "number-list" | "range" | "text" | "text-list";

/** The control a filter needs, from the field's served `value_type`; null when the field does not list the operator. */
export function screenFilterInput(field: ScreenField, operator: ScreenOperator): null | ScreenInput {
    if (!field.operators.includes(operator)) return null;

    if (operator === "is_null" || operator === "not_null") return "none";

    // `between` on a text field is the SIC range (whole numbers); on a date field two days.
    if (operator === "between") return field.value_type === "date" ? "date-range" : "range";

    if (operator === "in" || operator === "not_in") return field.value_type === "number" ? "number-list" : "text-list";

    if (field.value_type === "boolean") return "boolean";

    if (field.value_type === "date") return "date";

    return field.value_type === "text" ? "text" : "number";
}

export function editScreenFilter(
    previous: null | ScreenFilterDraft,
    field: ScreenField,
    operator: ScreenOperator,
): null | ScreenFilterDraft {
    const input = screenFilterInput(field, operator);

    if (input === null) return null;

    const keepValues = previous?.field === field.key && screenFilterInput(field, previous.operator) === input;

    return {
        ...(previous?.id ? { id: previous.id } : {}),
        field: field.key,
        operator,
        values: keepValues && input !== "none" ? previous.values : input === "boolean" ? ["true"] : [],
    };
}

let nextNodeSequence = 1;

export function createScreenNodeId(prefix: "filter" | "group" = "filter"): string {
    return `${prefix}-${nextNodeSequence++}`;
}

export function ensureFilterIds(filters: ReadonlyArray<ScreenFilterDraft>): Array<ScreenFilterDraft> {
    return filters.map(filter => filter.id ? filter : { ...filter, id: createScreenNodeId("filter") });
}

export function createScreenLeafNode(filter: ScreenFilterDraft): ScreenLeafNode {
    const id = filter.id ?? createScreenNodeId("filter");

    return { filter: { ...filter, id }, id, kind: "leaf" };
}

export function createScreenGroupNode(
    combinator: ScreenCombinator = "and",
    children: ReadonlyArray<ScreenTreeNode> = [],
): ScreenGroupNode {
    return { children, combinator, id: createScreenNodeId("group"), kind: "group" };
}

export function screenDraftMode(draft: ScreenDraft): ScreenMode {
    return draft.mode ?? "simple";
}

export function isAllAndGroup(group: ScreenGroupNode): boolean {
    return group.combinator === "and" && group.children.every(child => child.kind === "leaf" || isAllAndGroup(child));
}

export function canReturnToSimple(where: ScreenGroupNode | undefined): boolean {
    return !where || isAllAndGroup(where);
}

export function collectGroupLeaves(group: ScreenGroupNode): Array<ScreenFilterDraft> {
    const leaves: Array<ScreenFilterDraft> = [];

    for (const child of group.children) {
        if (child.kind === "leaf") leaves.push(child.filter);
        else leaves.push(...collectGroupLeaves(child));
    }

    return leaves;
}

export function countGroupLeaves(group: ScreenGroupNode): number {
    let total = 0;

    for (const child of group.children) {
        total += child.kind === "leaf" ? 1 : countGroupLeaves(child);
    }

    return total;
}

/** Entering Advanced wraps the ordered flat leaves in a root `and` group. */
export function enterAdvancedMode(draft: ScreenDraft): ScreenDraft {
    if (screenDraftMode(draft) === "advanced" && draft.where) return draft;

    const filters = ensureFilterIds(draft.filters);

    return {
        ...draft,
        filters,
        mode: "advanced",
        where: createScreenGroupNode("and", filters.map(createScreenLeafNode)),
    };
}

/** Lossless return to Simple for all-AND expressions, preserving order; returns null when any OR group exists. */
export function returnToSimpleMode(draft: ScreenDraft): null | ScreenDraft {
    if (screenDraftMode(draft) === "simple") return draft;

    if (!canReturnToSimple(draft.where)) return null;

    const filters = draft.where ? collectGroupLeaves(draft.where) : draft.filters;

    return {
        ...draft,
        filters: ensureFilterIds(filters),
        mode: "simple",
        where: undefined,
    };
}

/** Explicit confirmed reset to Simple when returning from an expression with OR; never flattens OR leaves. */
export function resetToSimpleMode(
    draft: ScreenDraft,
    catalog: ReadonlyArray<ScreenField>,
    fallbackFilters?: ReadonlyArray<ScreenFilterDraft>,
): ScreenDraft {
    const choices = screenFieldChoices(catalog, draft.basis);

    const usableFallback = (fallbackFilters ?? []).filter((filter) => {
        const field = choices.filters.find(candidate => candidate.key === filter.field);

        return field ? field.operators.includes(filter.operator) : false;
    });

    const first = choices.filters.at(0);

    const firstOperator = first?.operators.at(0);

    const defaultFilter = first && firstOperator ? editScreenFilter(null, first, firstOperator) : null;

    const nextFilters = usableFallback.length > 0
        ? usableFallback.map(({ id: _discard, ...rest }) => rest)
        : defaultFilter
            ? [defaultFilter]
            : [];

    return {
        ...draft,
        filters: ensureFilterIds(nextFilters),
        mode: "simple",
        where: undefined,
    };
}

export function updateGroupInTree(
    root: ScreenGroupNode,
    targetId: string,
    updater: (group: ScreenGroupNode) => ScreenGroupNode,
): ScreenGroupNode {
    if (root.id === targetId) return updater(root);

    const children = root.children.map(child => child.kind === "group" ? updateGroupInTree(child, targetId, updater) : child);

    return children.some((child, index) => child !== root.children[index]) ? { ...root, children } : root;
}

export function updateLeafInTree(
    root: ScreenGroupNode,
    targetId: string,
    nextFilter: ScreenFilterDraft,
): ScreenGroupNode {
    const children = root.children.map((child) => {
        if (child.kind === "leaf") {
            return child.id === targetId ? { ...child, filter: { ...nextFilter, id: child.id } } : child;
        }

        return updateLeafInTree(child, targetId, nextFilter);
    });

    return children.some((child, index) => child !== root.children[index]) ? { ...root, children } : root;
}

export function removeNodeFromTree(root: ScreenGroupNode, targetId: string): ScreenGroupNode {
    let changed = false;

    const children: Array<ScreenTreeNode> = [];

    for (const child of root.children) {
        if (child.id === targetId) {
            changed = true;

            continue;
        }

        if (child.kind === "group") {
            const next = removeNodeFromTree(child, targetId);

            if (next !== child) changed = true;

            children.push(next);
        }
        else {
            children.push(child);
        }
    }

    return changed ? { ...root, children } : root;
}

export function addLeafToGroup(
    root: ScreenGroupNode,
    groupId: string,
    filter: ScreenFilterDraft,
): { leafId: string; tree: ScreenGroupNode } {
    const leaf = createScreenLeafNode(filter);

    return {
        leafId: leaf.id,
        tree: updateGroupInTree(root, groupId, group => ({ ...group, children: [...group.children, leaf] })),
    };
}

export function addChildGroupToGroup(
    root: ScreenGroupNode,
    groupId: string,
    combinator: ScreenCombinator = "or",
    initialFilter?: ScreenFilterDraft,
): { groupId: string; leafId?: string; tree: ScreenGroupNode } {
    const leaf = initialFilter ? createScreenLeafNode(initialFilter) : undefined;

    const childGroup = createScreenGroupNode(combinator, leaf ? [leaf] : []);

    return {
        groupId: childGroup.id,
        leafId: leaf?.id,
        tree: updateGroupInTree(root, groupId, group => ({ ...group, children: [...group.children, childGroup] })),
    };
}

export type IncompatibleLeaf = {
    field: string;
    id?: string;
    path: string;
};

/** Leaves whose field or operator is unavailable for the draft's current basis/catalog, keyed by group path. */
export function incompatibleScreenLeaves(
    draft: ScreenDraft,
    catalog: ReadonlyArray<ScreenField>,
): Array<IncompatibleLeaf> {
    const choices = screenFieldChoices(catalog, draft.basis);

    const isCompatible = (filter: ScreenFilterDraft) => {
        const field = choices.filters.find(candidate => candidate.key === filter.field);

        return Boolean(field?.operators.includes(filter.operator));
    };

    if (screenDraftMode(draft) === "simple") {
        const issues: Array<IncompatibleLeaf> = [];

        for (const [index, filter] of draft.filters.entries()) {
            if (!isCompatible(filter)) issues.push({ field: filter.field, id: filter.id, path: `Filter ${index + 1}` });
        }

        return issues;
    }

    const issues: Array<IncompatibleLeaf> = [];

    const visit = (group: ScreenGroupNode, groupPath: string) => {
        for (const [index, child] of group.children.entries()) {
            if (child.kind === "leaf") {
                if (!isCompatible(child.filter)) {
                    issues.push({ field: child.filter.field, id: child.id, path: `${groupPath} → Filter ${index + 1}` });
                }
            }
            else {
                visit(child, `${groupPath}.${index + 1}`);
            }
        }
    };

    if (draft.where) visit(draft.where, "Group 1");

    return issues;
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

const isoDay = /^\d{4}-\d{2}-\d{2}$/u;

function day(raw: string): null | string {
    if (!isoDay.test(raw) || raw.startsWith("0000-")) return null;

    const parsed = new Date(`${raw}T00:00:00Z`);

    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === raw ? raw : null;
}

/** SEC SIC codes are four digits: a range bound is a whole number from 0 to 9999. */
function sicBound(raw: string): null | number {
    return /^\d{1,4}$/u.test(raw) ? Number(raw) : null;
}

function wireFilter(field: ScreenField, draft: ScreenFilterDraft): null | ScreenFilter {
    const op = draft.operator;

    if (!field.operators.includes(op)) return null;

    const key = field.key;

    if (op === "is_null" || op === "not_null") return { field: key, op };

    const values = draft.values.map(value => value.trim());

    if (values.length === 0 || values.some(value => !value)) return null;

    const multiple = op === "in" || op === "not_in";

    if (field.value_type === "boolean") {
        const [value] = values;

        return op === "eq" && values.length === 1 && (value === "true" || value === "false") ? { field: key, op, value: value === "true" } : null;
    }

    if (field.value_type === "date") {
        const days = values.map(day);

        if (!days.every((value): value is string => value !== null)) return null;

        const [first, last] = days;

        if (op === "between") return days.length === 2 && first <= last ? { field: key, op, value: [first, last] } : null;

        return (op === "gte" || op === "lte") && days.length === 1 ? { field: key, op, value: first } : null;
    }

    if (field.value_type === "text") {
        if (multiple) return { field: key, op, value: values };

        if (op === "between") {
            const bounds = values.map(sicBound);

            const [low, high] = bounds;

            return bounds.length === 2 && low !== null && high !== null && low <= high ? { field: key, op, value: [low, high] } : null;
        }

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

type WireWhereNode = ScreenFilter | ScreenWhere | ScreenWhereGroup | ScreenWhereLeafGroup;

function compileWhereGroup(
    group: ScreenGroupNode,
    choices: ReadonlyArray<ScreenField>,
    depth: number,
    path: string,
    state: { leaves: number },
): Selection<ScreenWhere | ScreenWhereGroup | ScreenWhereLeafGroup> {
    if (depth > SCREEN_LIMITS.maxDepth) return invalid(`Groups can be nested at most ${SCREEN_LIMITS.maxDepth} levels deep.`);

    if (group.children.length === 0) return invalid(`${path} cannot be empty.`);

    if (group.children.length > SCREEN_LIMITS.maxChildren) return invalid(`${path} can have at most ${SCREEN_LIMITS.maxChildren} items.`);

    const compiled: Array<WireWhereNode> = [];

    for (const [index, child] of group.children.entries()) {
        if (child.kind === "group") {
            const nested = compileWhereGroup(child, choices, depth + 1, `${path}.${index + 1}`, state);

            if (!nested.ok) return nested;

            compiled.push(nested.value);
        }
        else {
            state.leaves += 1;

            if (state.leaves > SCREEN_LIMITS.maxLeaves) return invalid(`Choose 1 to ${SCREEN_LIMITS.maxLeaves} filters in total.`);

            const field = choices.find(candidate => candidate.key === child.filter.field);

            if (!field) return invalid(`${path} → Filter ${index + 1} is unavailable for this basis.`);

            const filter = wireFilter(field, child.filter);

            if (!filter) return invalid(`Check the operator and values for ${path} → Filter ${index + 1}.`);

            compiled.push(filter);
        }
    }

    return {
        ok: true,
        value: (group.combinator === "and" ? { and: compiled } : { or: compiled }) as ScreenWhere | ScreenWhereGroup | ScreenWhereLeafGroup,
    };
}

export function buildScreenBody(draft: ScreenDraft, catalog: ReadonlyArray<ScreenField>): Selection<ScreenBody> {
    if (draft.asOf && !asOfDay.safeParse(draft.asOf).success) return invalid("Enter a valid as-of date.");

    const choices = screenFieldChoices(catalog, draft.basis);

    if (draft.columns.length > 30 || draft.columns.some(key => !choices.columns.some(field => field.key === key)))
        return invalid("Choose up to 30 columns available for this basis.");

    const sortKey = draft.sort.startsWith("-") ? draft.sort.slice(1) : draft.sort;

    if (sortKey !== "cik" && !choices.sorts.some(field => field.key === sortKey))
        return invalid("Choose a sort available for this basis.");

    if (!Number.isSafeInteger(draft.maxPeriodAgeMonths) || draft.maxPeriodAgeMonths < 1)
        return invalid("Enter a positive whole number of months.");

    const base = {
        ...(draft.asOf ? { as_of: draft.asOf } : {}),
        basis: draft.basis,
        columns: [...draft.columns],
        include_delisted: draft.includeDelisted,
        max_period_age_months: draft.maxPeriodAgeMonths,
        sort: draft.sort,
    };

    if (screenDraftMode(draft) === "advanced") {
        if (!draft.where) return invalid("Group 1 cannot be empty.");

        const state = { leaves: 0 };

        const compiled = compileWhereGroup(draft.where, choices.filters, 1, "Group 1", state);

        if (!compiled.ok) return compiled;

        if (state.leaves < 1) return invalid(`Choose 1 to ${SCREEN_LIMITS.maxLeaves} filters in total.`);

        return {
            ok: true,
            value: {
                ...base,
                where: compiled.value as ScreenWhere,
            },
        };
    }

    if (draft.filters.length < 1 || draft.filters.length > SCREEN_LIMITS.maxLeaves) return invalid(`Choose 1 to ${SCREEN_LIMITS.maxLeaves} filters.`);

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
            ...base,
            filters,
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

export type ScreenPreset = {
    description: string;
    filters: ReadonlyArray<{ field: string; operator: ScreenOperator; value: string }>;
    id: "momentum" | "value";
    label: string;
};

/** Plain drafts, not API features: every field must be served by the connected catalog or the preset stays off. */
export const SCREEN_PRESETS: ReadonlyArray<ScreenPreset> = [
    {
        description: "P/E ≤ 15, P/B ≤ 2",
        filters: [
            { field: "closing_price_to_earnings_ratio", operator: "lte", value: "15" },
            { field: "closing_price_to_book_ratio", operator: "lte", value: "2" },
        ],
        id: "value",
        label: "Value",
    },
    {
        description: "1-year return ≥ 20 %, within 10 % of the 52-week high",
        filters: [
            { field: "market_return_1y_pct", operator: "gte", value: "20" },
            { field: "market_pct_below_high_52w", operator: "lte", value: "10" },
        ],
        id: "momentum",
        label: "Momentum",
    },
];

/** The preset's fields that the catalog does not serve for the TTM basis (the closing and market families live there). */
export function missingPresetFields(preset: ScreenPreset, catalog: ReadonlyArray<ScreenField>): Array<string> {
    const choices = screenFieldChoices(catalog, "ttm");

    return preset.filters
        .filter(filter => !choices.filters.some(field => field.key === filter.field && field.operators.includes(filter.operator)))
        .map(filter => filter.field);
}

/** The draft a preset sets (TTM, its filters, its fields as columns), or null while the catalog lacks one of them. */
export function screenPresetDraft(preset: ScreenPreset, draft: ScreenDraft, catalog: ReadonlyArray<ScreenField>): null | ScreenDraft {
    if (missingPresetFields(preset, catalog).length > 0) return null;

    const choices = screenFieldChoices(catalog, "ttm");

    const keys = preset.filters.map(filter => filter.field);

    const columns = keys.filter(key => choices.columns.some(field => field.key === key));

    const [first] = keys;

    return {
        ...draft,
        basis: "ttm",
        columns,
        filters: preset.filters.map(filter => ({ field: filter.field, operator: filter.operator, values: [filter.value] })),
        mode: "simple",
        sort: choices.sorts.some(field => field.key === first) ? first : "cik",
        where: undefined,
    };
}
