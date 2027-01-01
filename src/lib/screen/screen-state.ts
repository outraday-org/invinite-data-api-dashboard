import type { components } from "../api/schema";
import type { KeysetPager } from "../keyset-pager";

import { asOfDay } from "../api/financial-history";
import { firstPage, nextPage, pageCursor, pagerFor } from "../keyset-pager";

export type ScreenField = components["schemas"]["ScreenFieldEntry"] & {
    /** What a screen of a past day makes of the field here (Data API 22.3.0); absent from an older API. */
    past_day?: { from: null | string; offered: boolean; reason: "no_history" | "not_offered" | null };
};
export type ScreenFilter = components["schemas"]["ScreenFilter"];
export type ScreenWhere = components["schemas"]["ScreenWhere"];
export type ScreenWhereGroup = components["schemas"]["ScreenWhereGroup"];
export type ScreenWhereLeafGroup = components["schemas"]["ScreenWhereLeafGroup"];
export type ScreenColumnPin = components["schemas"]["ScreenColumnPin"];
export type ScreenSortSpec = components["schemas"]["ScreenSortSpec"];

export type ScreenBasis = ScreenField["supported_bases"][number];
export type ScreenOperator = ScreenFilter["op"];
export type ScreenCombinator = "and" | "or";
export type ScreenMode = "advanced" | "simple";
export type ScreenSortDirection = ScreenSortSpec["direction"];

export type ScreenColumnWire = ScreenColumnPin | string;
export type ScreenSortWire = ScreenSortSpec | string;

export const SCREEN_BASES = ["annual", "quarterly", "ttm"] as const satisfies ReadonlyArray<ScreenBasis>;

export const SCREEN_LIMITS = {
    maxChildren: 20,
    maxColumns: 30,
    maxCompanies: 50,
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

/**
 * The six archived debt maturity horizon keys (`time_basis: "filed_disclosure"`).
 * Matches `DEBT_MATURITY_HISTORY_KEYS` in the Data API request contract.
 */
export const DEBT_MATURITY_HISTORY_KEYS: ReadonlySet<string> = new Set([
    "debt_maturing_within_1y",
    "debt_maturing_within_1y_pct",
    "debt_maturing_within_3y",
    "debt_maturing_within_3y_pct",
    "debt_maturing_within_5y",
    "debt_maturing_within_5y_pct",
]);

export function isScreenBasis(value: string): value is ScreenBasis {
    return value === "annual" || value === "quarterly" || value === "ttm";
}

/**
 * Shared historical-eligibility predicate across Screen, Matrix and presets.
 * Matches the Data API `hasHistory` rule: null/undefined or `financial_period` time_basis,
 * or the six archived `filed_disclosure` debt maturity keys. Never inferred from supported_bases or prose.
 */
export function screenFieldHasHistory(field: Pick<ScreenField, "key" | "past_day" | "time_basis">, asOf?: string): boolean {
    // The API's own statement decides; without it (an older API) only what every deployment answers is offered.
    if (field.past_day) {
        const { from, offered } = field.past_day;

        return offered && (!from || !asOf || asOf >= from);
    }

    const timeBasis = field.time_basis;

    if (timeBasis === null || timeBasis === undefined || timeBasis === "financial_period") return true;

    return timeBasis === "filed_disclosure" && DEBT_MATURITY_HISTORY_KEYS.has(field.key);
}

export function fieldAllowsBasisPin(field: Pick<ScreenField, "kind"> | undefined): boolean {
    return Boolean(field && field.kind !== "identity");
}

export function effectiveBasis(item: { basis?: ScreenBasis }, defaultBasis: ScreenBasis): ScreenBasis {
    return item.basis ?? defaultBasis;
}

export function projectionOutputKey(item: { basis?: ScreenBasis; field: string }): string {
    return item.basis ? `${item.field}@${item.basis}` : item.field;
}

export type ScreenFilterDraft = {
    basis?: ScreenBasis;
    field: string;
    id?: string;
    operator: ScreenOperator;
    values: ReadonlyArray<string>;
};

export type ScreenColumnDraft = {
    basis?: ScreenBasis;
    field: string;
    id: string;
};

export type ScreenSortDraft = {
    basis?: ScreenBasis;
    direction: ScreenSortDirection;
    field: string;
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
    columns: ReadonlyArray<ScreenColumnDraft>;
    filters: ReadonlyArray<ScreenFilterDraft>;
    includeDelisted: boolean;
    maxPeriodAgeMonths: number;
    mode?: ScreenMode;
    sort: ScreenSortDraft;
    where?: ScreenGroupNode;
};

export type ScreenOperationBody = {
    as_of?: string;
    basis?: ScreenBasis;
    columns?: Array<ScreenColumnWire>;
    consistency?: "relaxed" | "strict";
    filters?: Array<ScreenFilter>;
    include_delisted?: boolean;
    max_period_age_months?: number;
    sort?: ScreenSortWire;
    where?: ScreenWhere;
};

export type ScreenBody = Required<Pick<ScreenOperationBody, "basis" | "columns">> & ScreenOperationBody;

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

/**
 * Edit a filter while preserving its stable ID and explicit period pin (dropping a pin only on identity fields,
 * which never accept period overrides; never auto-switching to a supported basis).
 */
export function editScreenFilter(
    previous: null | ScreenFilterDraft,
    field: ScreenField,
    operator: ScreenOperator,
): null | ScreenFilterDraft {
    const input = screenFilterInput(field, operator);

    if (input === null) return null;

    const keepValues = previous?.field === field.key && screenFilterInput(field, previous.operator) === input;

    const basis = fieldAllowsBasisPin(field) ? previous?.basis : undefined;

    return {
        ...(basis ? { basis } : {}),
        ...(previous?.id ? { id: previous.id } : {}),
        field: field.key,
        operator,
        values: keepValues && input !== "none" ? previous.values : input === "boolean" ? ["true"] : [],
    };
}

let nextNodeSequence = 1;

export function createScreenNodeId(prefix: "col" | "filter" | "group" | "metric" = "filter"): string {
    return `${prefix}-${nextNodeSequence++}`;
}

export function createScreenColumn(field: string, basis?: ScreenBasis, id?: string): ScreenColumnDraft {
    return {
        ...(basis ? { basis } : {}),
        field,
        id: id ?? createScreenNodeId("col"),
    };
}

/** Clone ordered column drafts with independent UI IDs (e.g. seeding Matrix once from initial Screen columns). */
export function cloneScreenColumns(
    columns: ReadonlyArray<ScreenColumnDraft>,
    prefix: "col" | "metric" = "metric",
): Array<ScreenColumnDraft> {
    return columns.map(column => ({
        ...(column.basis ? { basis: column.basis } : {}),
        field: column.field,
        id: createScreenNodeId(prefix),
    }));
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

/** Entering Advanced wraps the ordered flat leaves in a root `and` group, preserving pins and IDs. */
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

/** Lossless return to Simple for all-AND expressions, preserving order, pins and IDs; returns null when any OR group exists. */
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
    const catalogByKey = new Map(catalog.map(field => [field.key, field]));

    const usableFallback = (fallbackFilters ?? []).filter((filter) => {
        const field = catalogByKey.get(filter.field);

        if (!field || !field.operators.includes(filter.operator)) return false;

        return diagnoseFieldUse(field, filter, draft.basis, draft.asOf) === null;
    });

    const choices = screenFieldChoices(catalog, draft.basis);

    const first = choices.filters.find(field => !draft.asOf || screenFieldHasHistory(field, draft.asOf)) ?? choices.filters.at(0);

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

export type IncompatibilityReason = "basis" | "history" | "identity_pin" | "not_projectable" | "not_sortable" | "operator" | "unknown";

export type IncompatibleLeaf = {
    effectiveBasis: ScreenBasis;
    field: string;
    id?: string;
    path: string;
    reason: IncompatibilityReason;
};

export type IncompatibleColumn = {
    effectiveBasis: null | ScreenBasis;
    field: string;
    id: string;
    index: number;
    reason: IncompatibilityReason;
};

export type IncompatibleSort = {
    effectiveBasis: null | ScreenBasis;
    field: string;
    reason: IncompatibilityReason;
};

export type ProjectionCollision = {
    effectiveBasis: null | ScreenBasis;
    field: string;
    ids: [string, string];
    indices: [number, number];
};

type FieldUseReason = Extract<IncompatibilityReason, "basis" | "history" | "identity_pin">;

/**
 * The one check of a field in any position (filter, column, metric, sort) for its own effective basis and the as-of
 * date. Callers add what is theirs: the operator, or whether the field can be projected / sorted.
 */
function diagnoseFieldUse(
    field: ScreenField,
    use: { basis?: ScreenBasis },
    defaultBasis: ScreenBasis,
    asOf?: string,
): FieldUseReason | null {
    if (use.basis !== undefined && !fieldAllowsBasisPin(field)) return "identity_pin";

    if (field.kind !== "identity" && !field.supported_bases.includes(effectiveBasis(use, defaultBasis))) return "basis";

    if (asOf && !screenFieldHasHistory(field, asOf)) return "history";

    return null;
}

/** A column's, metric's or sort's problem; an identity field has no effective basis. */
function diagnoseSelectionUse(
    use: { basis?: ScreenBasis },
    field: ScreenField | undefined,
    capability: "projectable" | "sortable",
    defaultBasis: ScreenBasis,
    asOf?: string,
): null | { effectiveBasis: null | ScreenBasis; reason: IncompatibilityReason } {
    if (!field) return { effectiveBasis: effectiveBasis(use, defaultBasis), reason: "unknown" };

    const targetBasis = field.kind === "identity" ? null : effectiveBasis(use, defaultBasis);

    const reason = diagnoseFieldUse(field, use, defaultBasis, asOf);

    if (reason !== "identity_pin" && !field[capability]) {
        return { effectiveBasis: targetBasis, reason: capability === "projectable" ? "not_projectable" : "not_sortable" };
    }

    return reason ? { effectiveBasis: targetBasis, reason } : null;
}

function diagnoseFilterUse(
    filter: ScreenFilterDraft,
    defaultBasis: ScreenBasis,
    catalogByKey: ReadonlyMap<string, ScreenField>,
    asOf?: string,
): null | { effectiveBasis: ScreenBasis; reason: IncompatibilityReason } {
    const targetBasis = effectiveBasis(filter, defaultBasis);

    const field = catalogByKey.get(filter.field);

    if (!field) return { effectiveBasis: targetBasis, reason: "unknown" };

    const reason = diagnoseFieldUse(field, filter, defaultBasis, asOf);

    // An unsupported operator is named before missing history.
    if ((reason === null || reason === "history") && !field.operators.includes(filter.operator)) {
        return { effectiveBasis: targetBasis, reason: "operator" };
    }

    return reason ? { effectiveBasis: targetBasis, reason } : null;
}

/** Leaves whose field, pin, operator or historical support is unavailable for their own effective basis. */
export function incompatibleScreenLeaves(
    draft: ScreenDraft,
    catalog: ReadonlyArray<ScreenField>,
): Array<IncompatibleLeaf> {
    const catalogByKey = new Map(catalog.map(field => [field.key, field]));

    if (screenDraftMode(draft) === "simple") {
        const issues: Array<IncompatibleLeaf> = [];

        for (const [index, filter] of draft.filters.entries()) {
            const problem = diagnoseFilterUse(filter, draft.basis, catalogByKey, draft.asOf);

            if (problem) {
                issues.push({
                    effectiveBasis: problem.effectiveBasis,
                    field: filter.field,
                    id: filter.id,
                    path: `Filter ${index + 1}`,
                    reason: problem.reason,
                });
            }
        }

        return issues;
    }

    const issues: Array<IncompatibleLeaf> = [];

    const visit = (group: ScreenGroupNode, groupPath: string) => {
        for (const [index, child] of group.children.entries()) {
            if (child.kind === "leaf") {
                const problem = diagnoseFilterUse(child.filter, draft.basis, catalogByKey, draft.asOf);

                if (problem) {
                    issues.push({
                        effectiveBasis: problem.effectiveBasis,
                        field: child.filter.field,
                        id: child.id,
                        path: `${groupPath} → Filter ${index + 1}`,
                        reason: problem.reason,
                    });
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

/** Ordered columns / Matrix metrics that are invalid for their own effective basis or as-of date. */
export function incompatibleScreenColumns(
    columns: ReadonlyArray<ScreenColumnDraft>,
    defaultBasis: ScreenBasis,
    catalog: ReadonlyArray<ScreenField>,
    asOf?: string,
): Array<IncompatibleColumn> {
    const catalogByKey = new Map(catalog.map(field => [field.key, field]));

    const issues: Array<IncompatibleColumn> = [];

    for (const [index, column] of columns.entries()) {
        const problem = diagnoseSelectionUse(column, catalogByKey.get(column.field), "projectable", defaultBasis, asOf);

        if (problem) issues.push({ ...problem, field: column.field, id: column.id, index });
    }

    return issues;
}

/** Sort selection incompatibility for its own effective basis or as-of date. */
export function incompatibleScreenSort(
    sort: ScreenSortDraft,
    defaultBasis: ScreenBasis,
    catalog: ReadonlyArray<ScreenField>,
    asOf?: string,
): IncompatibleSort | null {
    if (sort.field === "cik") {
        return sort.basis !== undefined
            ? { effectiveBasis: null, field: "cik", reason: "identity_pin" }
            : null;
    }

    const field = catalog.find(candidate => candidate.key === sort.field);

    const problem = diagnoseSelectionUse(sort, field, "sortable", defaultBasis, asOf);

    return problem ? { ...problem, field: sort.field } : null;
}

/**
 * Detect columns or Matrix metrics that resolve to the same effective `(field, basis)` pair
 * (or the same identity field). Preserves exact conflicting IDs and positions without removing either.
 */
export function findProjectionCollisions(
    columns: ReadonlyArray<ScreenColumnDraft>,
    defaultBasis: ScreenBasis,
    catalog: ReadonlyArray<ScreenField>,
): Array<ProjectionCollision> {
    const catalogByKey = new Map(catalog.map(field => [field.key, field]));

    const firstSeen = new Map<string, { id: string; index: number }>();

    const collisions: Array<ProjectionCollision> = [];

    for (const [index, column] of columns.entries()) {
        const field = catalogByKey.get(column.field);

        const isIdentity = field?.kind === "identity";

        const targetBasis = isIdentity ? null : effectiveBasis(column, defaultBasis);

        const address = isIdentity ? `${column.field}::identity` : `${column.field}::${targetBasis}`;

        const prior = firstSeen.get(address);

        if (prior) {
            collisions.push({
                effectiveBasis: targetBasis,
                field: column.field,
                ids: [prior.id, column.id],
                indices: [prior.index, index],
            });
        }
        else {
            firstSeen.set(address, { id: column.id, index });
        }
    }

    return collisions;
}

/**
 * Changing the default basis never clears predicates, columns or sort automatically.
 * Inherited incompatibilities and pin collisions stay visible for explicit repair.
 */
export function screenDraftForBasis(
    draft: ScreenDraft,
    basis: ScreenBasis,
): ScreenDraft {
    return {
        ...draft,
        basis,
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

    const pin = draft.basis ? { basis: draft.basis } : {};

    if (op === "is_null" || op === "not_null") return { ...pin, field: key, op };

    const values = draft.values.map(value => value.trim());

    if (values.length === 0 || values.some(value => !value)) return null;

    const multiple = op === "in" || op === "not_in";

    if (field.value_type === "boolean") {
        const [value] = values;

        return op === "eq" && values.length === 1 && (value === "true" || value === "false")
            ? { ...pin, field: key, op, value: value === "true" }
            : null;
    }

    if (field.value_type === "date") {
        const days = values.map(day);

        if (!days.every((value): value is string => value !== null)) return null;

        const [first, last] = days;

        if (op === "between") return days.length === 2 && first <= last ? { ...pin, field: key, op, value: [first, last] } : null;

        return (op === "gte" || op === "lte") && days.length === 1 ? { ...pin, field: key, op, value: first } : null;
    }

    if (field.value_type === "text") {
        if (multiple) return { ...pin, field: key, op, value: values };

        if (op === "between") {
            const bounds = values.map(sicBound);

            const [low, high] = bounds;

            return bounds.length === 2 && low !== null && high !== null && low <= high ? { ...pin, field: key, op, value: [low, high] } : null;
        }

        const [value] = values;

        return (op === "eq" || op === "ne") && values.length === 1 ? { ...pin, field: key, op, value } : null;
    }

    const numbers = values.map(decimal);

    if (!numbers.every((value): value is number => value !== null)) return null;

    if (multiple) return { ...pin, field: key, op, value: numbers };

    const [first, last] = numbers;

    if (op === "between") {
        return numbers.length === 2 && first <= last
            ? { ...pin, field: key, op, value: [first, last] }
            : null;
    }

    return numbers.length === 1 ? { ...pin, field: key, op, value: first } : null;
}

type WireWhereNode = ScreenFilter | ScreenWhere | ScreenWhereGroup | ScreenWhereLeafGroup;

function compileFilterLeaf(
    draftFilter: ScreenFilterDraft,
    defaultBasis: ScreenBasis,
    catalogByKey: ReadonlyMap<string, ScreenField>,
    label: string,
    asOf?: string,
): Selection<ScreenFilter> {
    if (draftFilter.basis !== undefined && !isScreenBasis(draftFilter.basis)) {
        return invalid(`${label} has an invalid period override.`);
    }

    const field = catalogByKey.get(draftFilter.field);

    if (!field) return invalid(`${label} is unavailable for this basis.`);

    const problem = diagnoseFieldUse(field, draftFilter, defaultBasis, asOf);

    if (problem) {
        return invalid({
            basis: `${label} is unavailable for basis ${effectiveBasis(draftFilter, defaultBasis)}.`,
            history: `${label}: ${field.key} has no value for this as-of date.`,
            identity_pin: `${label}: identity field ${field.key} does not accept a period override.`,
        }[problem]);
    }

    const filter = wireFilter(field, draftFilter);

    if (!filter) return invalid(`Check the operator and values for ${label}.`);

    return { ok: true, value: filter };
}

function compileWhereGroup(
    group: ScreenGroupNode,
    defaultBasis: ScreenBasis,
    catalogByKey: ReadonlyMap<string, ScreenField>,
    depth: number,
    path: string,
    state: { leaves: number },
    asOf?: string,
): Selection<ScreenWhere | ScreenWhereGroup | ScreenWhereLeafGroup> {
    if (depth > SCREEN_LIMITS.maxDepth) return invalid(`Groups can be nested at most ${SCREEN_LIMITS.maxDepth} levels deep.`);

    if (group.children.length === 0) return invalid(`${path} cannot be empty.`);

    if (group.children.length > SCREEN_LIMITS.maxChildren) return invalid(`${path} can have at most ${SCREEN_LIMITS.maxChildren} items.`);

    const compiled: Array<WireWhereNode> = [];

    for (const [index, child] of group.children.entries()) {
        if (child.kind === "group") {
            const nested = compileWhereGroup(child, defaultBasis, catalogByKey, depth + 1, `${path}.${index + 1}`, state, asOf);

            if (!nested.ok) return nested;

            compiled.push(nested.value);
        }
        else {
            state.leaves += 1;

            if (state.leaves > SCREEN_LIMITS.maxLeaves) return invalid(`Choose 1 to ${SCREEN_LIMITS.maxLeaves} filters in total.`);

            const leaf = compileFilterLeaf(child.filter, defaultBasis, catalogByKey, `${path} → Filter ${index + 1}`, asOf);

            if (!leaf.ok) return leaf;

            compiled.push(leaf.value);
        }
    }

    return {
        ok: true,
        value: (group.combinator === "and" ? { and: compiled } : { or: compiled }) as ScreenWhere | ScreenWhereGroup | ScreenWhereLeafGroup,
    };
}

function collisionMessage(collision: ProjectionCollision, noun: "Column" | "Metric"): string {
    const [first, second] = collision.indices;

    const qualifier = collision.effectiveBasis ? ` (${collision.effectiveBasis})` : "";

    return `${noun}s ${first + 1} and ${second + 1} both request ${collision.field}${qualifier}. Change or remove one.`;
}

/** The served field of one column or metric, or the message that names its position and problem. */
function compileProjection(
    item: ScreenColumnDraft,
    label: string,
    defaultBasis: ScreenBasis,
    catalogByKey: ReadonlyMap<string, ScreenField>,
    asOf?: string,
): Selection<ScreenField> {
    if (item.basis !== undefined && !isScreenBasis(item.basis)) return invalid(`${label} has an invalid period override.`);

    const field = catalogByKey.get(item.field);

    if (!field || !field.projectable) return invalid(`${label} (${item.field}) is unavailable.`);

    const problem = diagnoseFieldUse(field, item, defaultBasis, asOf);

    if (problem) {
        return invalid({
            basis: `${label} (${field.key}) is unavailable for basis ${effectiveBasis(item, defaultBasis)}.`,
            history: `${label} (${field.key}) has no value for this as-of date.`,
            identity_pin: `${label}: identity field ${field.key} does not accept a period override.`,
        }[problem]);
    }

    return { ok: true, value: field };
}

export function buildScreenBody(draft: ScreenDraft, catalog: ReadonlyArray<ScreenField>): Selection<ScreenBody> {
    if (draft.asOf && !asOfDay.safeParse(draft.asOf).success) return invalid("Enter a valid as-of date.");

    if (!isScreenBasis(draft.basis)) return invalid("Choose a valid default basis.");

    const catalogByKey = new Map(catalog.map(field => [field.key, field]));

    if (draft.columns.length > SCREEN_LIMITS.maxColumns) {
        return invalid(`Choose up to ${SCREEN_LIMITS.maxColumns} columns.`);
    }

    const columns: Array<ScreenColumnWire> = [];

    for (const [index, column] of draft.columns.entries()) {
        const compiled = compileProjection(column, `Column ${index + 1}`, draft.basis, catalogByKey, draft.asOf);

        if (!compiled.ok) return compiled;

        columns.push(column.basis ? { basis: column.basis, field: compiled.value.key } : compiled.value.key);
    }

    const collisions = findProjectionCollisions(draft.columns, draft.basis, catalog);

    if (collisions.length > 0) return invalid(collisionMessage(collisions[0], "Column"));

    let sort: ScreenSortWire;

    if (draft.sort.field === "cik") {
        if (draft.sort.basis !== undefined) return invalid("Field cik does not accept a period override.");

        sort = draft.sort.direction === "desc" ? "-cik" : "cik";
    }
    else {
        if (draft.sort.basis !== undefined && !isScreenBasis(draft.sort.basis)) {
            return invalid("Sort has an invalid period override.");
        }

        const sortField = catalogByKey.get(draft.sort.field);

        if (!sortField || !sortField.sortable) return invalid(`Sort field ${draft.sort.field} is unavailable.`);

        const problem = diagnoseFieldUse(sortField, draft.sort, draft.basis, draft.asOf);

        if (problem) {
            return invalid({
                basis: `Sort field ${sortField.key} is unavailable for basis ${effectiveBasis(draft.sort, draft.basis)}.`,
                history: `Sort field ${sortField.key} has no value for this as-of date.`,
                identity_pin: `Identity field ${sortField.key} does not accept a period override on sort.`,
            }[problem]);
        }

        sort = draft.sort.basis
            ? { basis: draft.sort.basis, direction: draft.sort.direction, field: sortField.key }
            : draft.sort.direction === "desc" ? `-${sortField.key}` : sortField.key;
    }

    if (!Number.isSafeInteger(draft.maxPeriodAgeMonths) || draft.maxPeriodAgeMonths < 1)
        return invalid("Enter a positive whole number of months.");

    const base = {
        ...(draft.asOf ? { as_of: draft.asOf } : {}),
        basis: draft.basis,
        columns,
        include_delisted: draft.includeDelisted,
        max_period_age_months: draft.maxPeriodAgeMonths,
        sort,
    };

    if (screenDraftMode(draft) === "advanced") {
        if (!draft.where) return invalid("Group 1 cannot be empty.");

        const state = { leaves: 0 };

        const compiled = compileWhereGroup(draft.where, draft.basis, catalogByKey, 1, "Group 1", state, draft.asOf);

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

    if (draft.filters.length > SCREEN_LIMITS.maxLeaves) {
        return invalid(`Choose up to ${SCREEN_LIMITS.maxLeaves} filters.`);
    }

    if (draft.filters.length === 0) {
        if (columns.length < 1) return invalid(`Choose 1 to ${SCREEN_LIMITS.maxColumns} columns when running without filters.`);

        return {
            ok: true,
            value: base,
        };
    }

    const filters: Array<ScreenFilter> = [];

    for (const [index, draftFilter] of draft.filters.entries()) {
        const leaf = compileFilterLeaf(draftFilter, draft.basis, catalogByKey, `Filter ${index + 1}`, draft.asOf);

        if (!leaf.ok) return leaf;

        filters.push(leaf.value);
    }

    return {
        ok: true,
        value: {
            ...base,
            filters,
        },
    };
}

export type SubmittedResultColumn = {
    basis?: ScreenBasis;
    field: string;
    outputKey: string;
};

/**
 * Strictly validate a Matrix `metrics` CSV string before dispatch or at the server boundary:
 * 1–30 slots, non-empty trimmed tokens, at most one `@`, valid `ScreenBasis` suffix, and
 * no duplicate effective `(field, basis)` pairs when any pin is present.
 */
export function validateMatrixMetricsCsv(
    rawMetrics: string,
    defaultBasis: ScreenBasis,
): Selection<Array<SubmittedResultColumn>> {
    if (!rawMetrics) return invalid("Choose 1 to 30 metrics.");

    const rawTokens = rawMetrics.split(",");

    if (rawTokens.length < 1 || rawTokens.length > SCREEN_LIMITS.maxColumns) {
        return invalid(`Choose 1 to ${SCREEN_LIMITS.maxColumns} metrics.`);
    }

    const parsed: Array<SubmittedResultColumn> = [];

    let hasPin = false;

    for (const [index, rawToken] of rawTokens.entries()) {
        if (!rawToken || /\s/.test(rawToken)) {
            return invalid(`Metric ${index + 1} cannot be empty or contain whitespace.`);
        }

        const firstAt = rawToken.indexOf("@");

        if (rawToken === "cik" || rawToken.startsWith("cik@")) return invalid(`Metric ${index + 1} (cik) is not a projectable field.`);

        const lastAt = rawToken.lastIndexOf("@");

        if (firstAt !== -1) {
            if (firstAt !== lastAt) {
                return invalid(`Metric ${index + 1} (${rawToken}) must contain at most one @ separator.`);
            }

            const field = rawToken.slice(0, firstAt);

            const suffix = rawToken.slice(firstAt + 1);

            if (!field || !suffix) {
                return invalid(`Metric ${index + 1} (${rawToken}) must include both field and basis around @.`);
            }

            if (!isScreenBasis(suffix)) {
                return invalid(`Metric ${index + 1} (${rawToken}) has invalid basis suffix "${suffix}".`);
            }

            hasPin = true;

            parsed.push({ basis: suffix, field, outputKey: `${field}@${suffix}` });
        }
        else {
            parsed.push({ field: rawToken, outputKey: rawToken });
        }
    }

    if (hasPin) {
        const seen = new Map<string, number>();

        for (const [index, item] of parsed.entries()) {
            const eff = item.basis ?? defaultBasis;

            const address = `${item.field}::${eff}`;

            const prior = seen.get(address);

            if (prior !== undefined) {
                return invalid(`Metrics ${prior + 1} and ${index + 1} both request ${item.field} (${eff}).`);
            }

            seen.set(address, index);
        }
    }

    return { ok: true, value: parsed };
}

export type MatrixQuery = { as_of?: string; basis: ScreenBasis; company: string; metrics: string };

export function buildScreenMatrixQuery(
    basis: ScreenBasis,
    companies: ReadonlyArray<string>,
    metrics: ReadonlyArray<ScreenColumnDraft>,
    catalog: ReadonlyArray<ScreenField>,
    asOf?: string,
): Selection<MatrixQuery> {
    if (asOf && !asOfDay.safeParse(asOf).success) return invalid("Enter a valid as-of date.");

    if (!isScreenBasis(basis)) return invalid("Choose a valid default basis.");

    const subjects = companies.map(company => company.trim());

    if (subjects.length < 1 || subjects.length > SCREEN_LIMITS.maxCompanies || subjects.some(company => !company || company.includes(",")))
        return invalid(`Choose 1 to ${SCREEN_LIMITS.maxCompanies} companies.`);

    if (metrics.length < 1 || metrics.length > SCREEN_LIMITS.maxColumns) {
        return invalid(`Choose 1 to ${SCREEN_LIMITS.maxColumns} metrics.`);
    }

    const catalogByKey = new Map(catalog.map(field => [field.key, field]));

    const tokens: Array<string> = [];

    for (const [index, metric] of metrics.entries()) {
        if (!metric.field || metric.field !== metric.field.trim() || metric.field.includes(",") || metric.field.includes("@")) {
            return invalid(`Metric ${index + 1} has an invalid field identifier.`);
        }

        const compiled = compileProjection(metric, `Metric ${index + 1}`, basis, catalogByKey, asOf);

        if (!compiled.ok) return compiled;

        tokens.push(projectionOutputKey({ basis: metric.basis, field: compiled.value.key }));
    }

    const collisions = findProjectionCollisions(metrics, basis, catalog);

    if (collisions.length > 0) return invalid(collisionMessage(collisions[0], "Metric"));

    const csv = tokens.join(",");

    const validated = validateMatrixMetricsCsv(csv, basis);

    if (!validated.ok) return validated;

    return { ok: true, value: { ...(asOf ? { as_of: asOf } : {}), basis, company: subjects.join(","), metrics: csv } };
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

export type ScreenSelection
    = | { body: ScreenBody; operation: "screenCompanies" }
        | { operation: "listMetricsMatrix"; query: MatrixQuery };

/** Read the submitted result columns in order without raw CSV splitting in views. */
export function submittedResultColumns(selection: ScreenSelection | undefined): Array<SubmittedResultColumn> {
    if (!selection) return [];

    if (selection.operation === "screenCompanies") {
        return selection.body.columns.map(column => typeof column === "string"
            ? { field: column, outputKey: column }
            : { basis: column.basis, field: column.field, outputKey: projectionOutputKey(column) });
    }

    const parsed = validateMatrixMetricsCsv(selection.query.metrics, selection.query.basis);

    return parsed.ok ? parsed.value : [];
}

/** Determine the period columns before the first row arrives, including unprojected metrics. */
export function submittedMixedBases(
    selection: ScreenSelection | undefined,
    catalog: ReadonlyArray<ScreenField>,
    columns = submittedResultColumns(selection),
): Array<ScreenBasis> {
    if (!selection) return [];

    const defaultBasis = selection.operation === "screenCompanies" ? selection.body.basis : selection.query.basis;

    const identities = new Set(catalog.filter(field => field.kind === "identity").map(field => field.key));

    const used = new Set<ScreenBasis>();

    // Set by `record` below, which the compiler does not follow.
    let mixed = false as boolean;

    function record(use: { basis?: ScreenBasis; field: string }) {
        if (use.field === "cik" || identities.has(use.field)) return;

        if (use.basis) mixed = true;

        used.add(use.basis ?? defaultBasis);
    }

    function visit(node: ScreenFilter | ScreenWhere | ScreenWhereGroup | ScreenWhereLeafGroup) {
        if ("field" in node) return record(node);

        const children = "and" in node ? node.and : node.or;

        children?.forEach(visit);
    }

    columns.forEach(record);

    if (selection.operation === "screenCompanies") {
        const { filters, sort, where } = selection.body;

        if (where) visit(where);

        filters?.forEach(record);

        if (sort) record(typeof sort === "string" ? { field: sort.replace(/^[+-]/, "") } : sort);
    }

    return mixed ? SCREEN_BASES.filter(basis => used.has(basis)) : [];
}

/** Deterministic structural normalization for selection identity keys (sorts object keys, preserves array order). */
function canonicalize(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(canonicalize);

    if (value !== null && typeof value === "object") {
        const entries = Object.entries(value)
            .filter(([, entryValue]) => entryValue !== undefined)
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([entryKey, entryValue]) => [entryKey, canonicalize(entryValue)] as const);

        return Object.fromEntries(entries);
    }

    return value;
}

/**
 * Save the returned pager when committing a selection or account change so switching back starts at page one.
 * accountRevision is the dashboard's API-key update timestamp, never the credential.
 * Excludes cursor and UI IDs from selection identity; keeps cursor only in `queryKey`.
 */
export function screenPage(
    selection: ScreenSelection,
    limit: number,
    accountRevision: number,
    savedPager?: KeysetPager,
) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new RangeError("Use a page size from 1 to 200.");

    const criteria = selection.operation === "screenCompanies" ? selection.body : selection.query;

    const mode = selection.operation === "screenCompanies"
        ? ("where" in selection.body ? "advanced" : "simple")
        : "matrix";

    const key = JSON.stringify([selection.operation, mode, canonicalize(criteria), limit, accountRevision]);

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
    filters: ReadonlyArray<{ basis?: ScreenBasis; field: string; operator: ScreenOperator; value: string }>;
    id: "momentum" | "value";
    label: string;
};

/** Plain drafts, not API features: every field must be served by the connected catalog (and eligible for `asOf`) or the preset stays off. */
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

/** The preset's fields that the catalog does not serve for TTM or that lack historical archive when `asOf` is active. */
export function missingPresetFields(
    preset: ScreenPreset,
    catalog: ReadonlyArray<ScreenField>,
    asOf?: string,
): Array<string> {
    const catalogByKey = new Map(catalog.map(field => [field.key, field]));

    return preset.filters
        .filter((filter) => {
            const field = catalogByKey.get(filter.field);

            if (!field || !field.operators.includes(filter.operator)) return true;

            return diagnoseFieldUse(field, {}, filter.basis ?? "ttm", asOf) !== null;
        })
        .map(filter => filter.field);
}

/** The draft a preset sets (TTM, its filters, its fields as columns), or null while the catalog or `asOf` disqualifies any field. */
export function screenPresetDraft(preset: ScreenPreset, draft: ScreenDraft, catalog: ReadonlyArray<ScreenField>): null | ScreenDraft {
    if (missingPresetFields(preset, catalog, draft.asOf).length > 0) return null;

    const catalogByKey = new Map(catalog.map(field => [field.key, field]));

    const columns = preset.filters
        .filter((filter) => {
            const field = catalogByKey.get(filter.field);

            return Boolean(field?.projectable);
        })
        .map(filter => createScreenColumn(filter.field, filter.basis));

    const first = preset.filters.at(0);

    const firstField = first ? catalogByKey.get(first.field) : undefined;

    const sort: ScreenSortDraft = first && firstField?.sortable
        ? { ...(first.basis ? { basis: first.basis } : {}), direction: "asc", field: first.field }
        : { direction: "asc", field: "cik" };

    return {
        ...draft,
        basis: "ttm",
        columns,
        filters: preset.filters.map(filter => ({
            ...(filter.basis ? { basis: filter.basis } : {}),
            field: filter.field,
            operator: filter.operator,
            values: [filter.value],
        })),
        mode: "simple",
        sort,
        where: undefined,
    };
}

/** Runnable `curl` snippet for a compiled `POST /v1/screen` request (omits absent predicates; uses `$INVINITE_API_KEY`). */
export function screenCurlSnippet(body: ScreenBody, baseUrl: string): string {
    const json = JSON.stringify(body).replaceAll("'", "'\\''");

    return `curl -sS -X POST -H "Authorization: Bearer $INVINITE_API_KEY" -H "Content-Type: application/json" --data '${json}' ${baseUrl.replace(/\/+$/, "")}/v1/screen`;
}

/** Runnable Python SDK snippet for a compiled `POST /v1/screen` request. */
export function screenPythonSdkSnippet(body: ScreenBody): string {
    const payload = JSON.stringify(body, null, 2);

    return [
        "import json",
        "import os",
        "import invinite_data_api as sdk",
        "",
        "configuration = sdk.Configuration(",
        "    access_token=os.environ[\"INVINITE_API_KEY\"],",
        ")",
        `payload = json.loads(${JSON.stringify(payload)})`,
        "with sdk.ApiClient(configuration) as client:",
        "    page = sdk.ScreenApi(client).screen_companies(",
        "        sdk.ScreenCompaniesRequest.from_dict(payload)",
        "    )",
    ].join("\n");
}

/** Runnable `load_bulk("metrics", ...)` line preserving mixed-period pins (`key@basis`). */
export function bulkMetricsLoadSnippet(
    columns: ReadonlyArray<ScreenColumnDraft>,
    options: { asOf?: string; basis: ScreenBasis; includeDelisted?: boolean },
): string {
    const tokens = columns.length > 0 ? columns.map(column => projectionOutputKey(column)) : ["*"];

    const args = [
        `"metrics"`,
        `path=${JSON.stringify(options.asOf ? `metrics-as-of-${options.asOf}.csv` : "metrics-latest.csv")}`,
        `format="csv"`,
        `columns=${JSON.stringify(tokens)}`,
    ];

    if (options.basis !== "ttm") args.push(`basis=${JSON.stringify(options.basis)}`);

    if (options.asOf) args.push(`as_of=${JSON.stringify(options.asOf)}`);

    if (options.includeDelisted) args.push("include_delisted=True");

    return `df = client.load_bulk(${args.join(", ")})`;
}

/** Search parameters to open `/sec/datasets` Exports tab prefilled with these columns, preserving mixed-period pins. */
export function bulkExportsPrefillSearch(
    columns: ReadonlyArray<ScreenColumnDraft>,
    options: { asOf?: string; basis: ScreenBasis; includeDelisted?: boolean },
): {
    asOf?: string;
    basis: ScreenBasis;
    columns?: string;
    exportDataset: "metrics";
    includeDelisted?: true;
    tab: "exports";
} {
    const tokens = columns.map(column => projectionOutputKey(column));

    return {
        ...(options.asOf ? { asOf: options.asOf } : {}),
        basis: options.basis,
        ...(tokens.length > 0 ? { columns: tokens.join(",") } : {}),
        exportDataset: "metrics",
        ...(options.includeDelisted ? { includeDelisted: true } : {}),
        tab: "exports",
    };
}
