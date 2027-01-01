/** Screen, Matrix and field catalog using the account-scoped server adapter. */
import type { ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Code2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { PointInTime } from "@/lib/api/financial-history";
import type { ScreenCompaniesResponse } from "@/lib/api/types";
import type { ExportColumn } from "@/lib/export";
import type { KeysetPager } from "@/lib/keyset-pager";
import type { IncompatibilityReason, ProjectionCollision, ScreenBasis, ScreenColumnDraft, ScreenCombinator, ScreenDraft, ScreenField, ScreenFilterDraft, ScreenGroupNode, ScreenOperator, ScreenSortDirection, SubmittedResultColumn } from "@/lib/screen/screen-state";

import { DEFAULT_API_BASE_URL } from "@/components/api/request-panel";
import { QualityLegend } from "@/components/financials-presentation/formula-breakdown";
import { ScreenGroupEditor } from "@/components/screen/screen-group-editor";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { CopyButton } from "@/components/ui/copy-button";
import { tierLabel } from "@/components/ui/credit-hint";
import { DataTable } from "@/components/ui/data-table";
import { DateInput } from "@/components/ui/date-input";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { Input } from "@/components/ui/input";
import { KeysetPagerNav } from "@/components/ui/keyset-pager";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { RequestErrorState } from "@/components/ui/request-error-state";
import { Section } from "@/components/ui/section";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { SwitchControl } from "@/components/ui/switch-control";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TokenInput } from "@/components/ui/token-input";
import { ApiRequestError, errorDescription, fromSerialized, isNotEnabled, isTierError } from "@/lib/api/errors";
import { matchesPointInTime, requireHistoricalEcho } from "@/lib/api/financial-history";
import { DASH, formatDay, formatNumber } from "@/lib/format";
import { firstPage, pageCursor, pageNumber, previousPage } from "@/lib/keyset-pager";
import { OWN_SCREENER_GUIDE_URL } from "@/lib/public-hosts";
import { isPeriodStale, periodReferenceDay, resolveMaxPeriodAge } from "@/lib/screen/period-age";
import { screenFieldName } from "@/lib/screen/screen-field-names";
import { addChildGroupToGroup, addLeafToGroup, advanceScreenPage, buildScreenBody, buildScreenMatrixQuery, bulkExportsPrefillSearch, bulkMetricsLoadSnippet, cloneScreenColumns, countGroupLeaves, createScreenColumn, createScreenNodeId, editScreenFilter, effectiveBasis, ensureFilterIds, enterAdvancedMode, fieldAllowsBasisPin, findProjectionCollisions, groupScreenFields, incompatibleScreenColumns, incompatibleScreenLeaves, incompatibleScreenSort, loadScreenFields, missingPresetFields, removeNodeFromTree, resetToSimpleMode, resolveScreenValueFlags, returnToSimpleMode, SCREEN_BASES, SCREEN_LIMITS, SCREEN_PRESETS, screenCurlSnippet, screenDraftForBasis, screenDraftMode, screenFieldChoices, screenFieldGroup, screenFieldHasHistory, screenFilterInput, screenPage, screenPresetDraft, screenPythonSdkSnippet, screenValueQuality, submittedMixedBases, submittedResultColumns, timeBasisName, updateGroupInTree, updateLeafInTree } from "@/lib/screen/screen-state";
import { DEFAULT_METRICS_ESTIMATE_ROWS, estimateMetricsCredits, formatCredits } from "@/lib/sec/bulk";

export type ScreenTab = "catalog" | "matrix" | "screen";
type Selection = Parameters<typeof screenPage>[0];
type Company = { cik: string; ticker: null | string };
type PeriodChoice = "default" | ScreenBasis;
type ResultRow = {
    basis: ScreenBasis;
    company: Company;
    currency: null | string;
    default_basis?: ScreenBasis;
    has_preliminary?: boolean;
    identity_as_of?: ScreenCompaniesResponse["data"][number]["identity_as_of"];
    name?: null | string;
    period_end: null | string;
    period_ends?: Partial<Record<ScreenBasis, null | string>>;
    /** Per-value markers by field key (`class_a`, `provisional_close`, quality flags), copied from the API row. */
    value_flags?: Record<string, ReadonlyArray<string>>;
    values: Record<string, number | undefined>;
    /** Typed identity properties of the row (`sector`, `country_code`, `is_spac`, `list_date` …). */
    [property: string]: unknown;
};
type ScreenResult = {
    data: Array<ResultRow>;
    meta?: {
        coverage?: { left_out?: { gaps: number; no_value?: Record<string, number>; pending: number; uncovered: number }; state: string };
        point_in_time?: null | PointInTime;
        universe?: { as_of: string; rows: number };
    };
    next_cursor: null | string;
};
type ScreenAdapter = {
    catalog: Parameters<typeof loadScreenFields>[0];
    request: (input: ReturnType<typeof screenPage>["request"]) => Promise<ScreenResult>;
};

const bases: Array<{ label: string; value: ScreenBasis }> = [
    { label: "TTM", value: "ttm" },
    { label: "Annual", value: "annual" },
    { label: "Quarterly", value: "quarterly" },
];

const basisLabels: Record<ScreenBasis, string> = {
    annual: "Annual",
    quarterly: "Quarterly",
    ttm: "TTM",
};

const sortDirections: ReadonlyArray<{ label: string; value: ScreenSortDirection }> = [
    { label: "Descending", value: "desc" },
    { label: "Ascending", value: "asc" },
];

const operatorNames: Record<ScreenOperator, string> = {
    between: "Between",
    eq: "Equals",
    gt: "Greater than",
    gte: "At least",
    in: "In list",
    is_null: "Missing",
    lt: "Less than",
    lte: "At most",
    ne: "Does not equal",
    not_in: "Not in list",
    not_null: "Present",
};

/** Confirmed dividend year counts get minimum shortcuts beside the editable value. */
const confirmedYearFields = new Set([
    "dividend_growth_years_confirmed",
    "dividend_no_cut_years_confirmed",
    "dividend_paid_years_confirmed",
]);

const yearShortcuts = [5, 10];

type FieldLabel = (key: string) => string;

function screenFieldLabels(catalog: ReadonlyArray<ScreenField>): FieldLabel {
    const served = new Map(catalog.map(field => [field.key, field.label]));

    const name = (key: string) => served.get(key) ?? screenFieldName(key);

    const counts = new Map<string, number>();

    for (const { key } of catalog) counts.set(name(key), (counts.get(name(key)) ?? 0) + 1);

    return key => (counts.get(name(key)) ?? 0) > 1 ? `${name(key)} (${key})` : name(key);
}

/** Fixed-time metrics (latest close, latest disclosure, completed years, listing data) show their actual time basis rather than a fake period picker. */
function isFixedTimeMetric(field: ScreenField | undefined): boolean {
    return Boolean(
        field
        && field.kind !== "identity"
        && field.time_basis !== null
        && field.time_basis !== undefined
        && field.time_basis !== "financial_period"
        && field.supported_bases.length <= 1,
    );
}

function FixedTimeChoice({ basis, blockedBases, defaultBasis, field, name, onChange }: {
    basis?: ScreenBasis;
    /** Periods another chip of the same metric already uses: a repair onto one would only move the conflict. */
    blockedBases?: ReadonlySet<ScreenBasis>;
    defaultBasis: ScreenBasis;
    field: ScreenField;
    name: string;
    onChange: (choice: ScreenBasis | undefined) => void;
}) {
    const supported = field.supported_bases.at(0);

    const repair = (text: string, target: ScreenBasis, choice: ScreenBasis | undefined) => {
        const blocked = blockedBases?.has(target) ?? false;

        const label = blocked ? `${text} (duplicate)` : text;

        return (
            <Button aria-label={`${label} for ${name}`} disabled={blocked} onClick={() => onChange(choice)} size="sm" type="button" variant="outline">{label}</Button>
        );
    };

    return (
        <>
            <span className="bg-muted text-muted-foreground rounded border px-2 py-1">
                {`${timeBasisName(field.time_basis) ?? "Fixed period"} · ${periodDisplayLabel(basis, defaultBasis)}`}
            </span>
            {supported && supported !== (basis ?? defaultBasis)
                ? repair(`Use ${basisLabels[supported]}`, supported, supported)
                : null}
            {basis && supported === defaultBasis
                ? repair(`Use Default · ${basisLabels[defaultBasis]}`, defaultBasis, undefined)
                : null}
        </>
    );
}

function periodDisplayLabel(basis: ScreenBasis | undefined, defaultBasis: ScreenBasis): string {
    return basis ? basisLabels[basis] : `Default · ${basisLabels[defaultBasis]}`;
}

/** The period a field gets by itself: none while it supports the default, else its own default or first period. */
function automaticBasis(field: ScreenField, defaultBasis: ScreenBasis): ScreenBasis | undefined {
    if (!fieldAllowsBasisPin(field) || field.supported_bases.includes(defaultBasis)) return undefined;

    if (field.default_basis && field.supported_bases.includes(field.default_basis)) return field.default_basis;

    return field.supported_bases[0];
}

function compatibleBasisForField(
    field: ScreenField,
    currentBasis: ScreenBasis | undefined,
    defaultBasis: ScreenBasis,
    previousField?: ScreenField,
): ScreenBasis | undefined {
    if (!fieldAllowsBasisPin(field)) return undefined;

    // A pin the previous field needed (it does not support the default) goes with that field.
    const wasAutomatic = previousField !== undefined && currentBasis === automaticBasis(previousField, defaultBasis);

    // An explicit choice belongs to this use. Keep incompatible pins visible for repair.
    if (currentBasis && !wasAutomatic) return currentBasis;

    return automaticBasis(field, defaultBasis);
}

/**
 * Period choices for one period-bearing metric.
 * Never offers an invalid or colliding option as selectable; keeps an existing invalid or colliding choice visible as
 * disabled so it remains repairable.
 */
function periodOptionsForField(
    field: ScreenField,
    defaultBasis: ScreenBasis,
    currentBasis: ScreenBasis | undefined,
    blockedBases?: ReadonlySet<ScreenBasis>,
): Array<{ disabled?: boolean; label: string; value: PeriodChoice }> {
    const options: Array<{ disabled?: boolean; label: string; value: PeriodChoice }> = [];

    const defaultSupported = field.supported_bases.includes(defaultBasis);

    const defaultBlocked = blockedBases?.has(defaultBasis) ?? false;

    const defaultValid = defaultSupported && !defaultBlocked;

    if (defaultValid || currentBasis === undefined) {
        options.push({
            disabled: !defaultValid,
            label: defaultValid
                ? `Default · ${basisLabels[defaultBasis]}`
                : `Default · ${basisLabels[defaultBasis]} (${defaultSupported ? "duplicate" : "unavailable"})`,
            value: "default",
        });
    }

    for (const candidate of SCREEN_BASES) {
        const supported = field.supported_bases.includes(candidate);

        const blocked = blockedBases?.has(candidate) ?? false;

        const valid = supported && !blocked;

        if (valid || currentBasis === candidate) {
            options.push({
                disabled: !valid,
                label: valid
                    ? basisLabels[candidate]
                    : `${basisLabels[candidate]} (${supported ? "duplicate" : "unavailable"})`,
                value: candidate,
            });
        }
    }

    return options;
}

function yoyExplanation(field: ScreenField | undefined, basis: ScreenBasis): null | string {
    if (!field || !field.key.endsWith(":yoy")) return null;

    if (basis === "quarterly") return "Latest quarter compared with the same quarter a year earlier.";

    if (basis === "annual") return "Latest fiscal year compared with the prior fiscal year.";

    return "Trailing twelve months compared with the prior twelve months.";
}

function incompatibilityText(reason: IncompatibilityReason | undefined, targetBasis: null | ScreenBasis): string {
    if (reason === "history") return "has no value for this as-of date. Choose another field, change or clear the date, or remove it.";

    if (reason === "identity_pin") return "does not accept a period override.";

    if (reason === "operator") return "has an unsupported operator for this field.";

    if (reason === "not_projectable" || reason === "not_sortable") return "cannot be used in this position.";

    if (reason === "basis" && targetBasis) return `is unavailable for ${basisLabels[targetBasis]}. Choose a supported period, another field, or remove it.`;

    return "is unavailable for this selection. Choose another field or remove it.";
}

/** The label with the key as secondary text, and the kind's group for the pickers. */
const fieldOption = (field: ScreenField, label: FieldLabel) => ({
    detail: field.key,
    group: screenFieldGroup(field.kind),
    label: label(field.key),
    value: field.key,
});

/** A kept selection the catalog no longer offers: named and removable, never offered as a new choice. */
const unavailableFieldOption = (key: string, label: FieldLabel) => ({ label: `${label(key)} (unavailable for this selection)`, value: key });

/** Single-choice grouped options (the groups follow the kind order). */
function fieldGroups(fields: ReadonlyArray<ScreenField>, label: FieldLabel) {
    const groups: Array<{ label: string; options: Array<ReturnType<typeof fieldOption>> }> = [];

    for (const field of groupScreenFields(fields)) {
        const option = fieldOption(field, label);

        const last = groups.at(-1);

        if (last?.label === option.group) last.options.push(option);
        else groups.push({ label: option.group, options: [option] });
    }

    return groups;
}

const catalogColumns: Array<ColumnDef<ScreenField>> = [
    {
        accessorKey: "key",
        cell: ({ row }) => <span className="block w-36 font-mono text-xs wrap-break-word whitespace-normal sm:w-72 lg:w-96">{row.original.key}</span>,
        header: "Field",
    },
    {
        cell: ({ row }) => <span className="block min-w-36 max-w-64 whitespace-normal">{row.original.label}</span>,
        header: "Name",
        id: "name",
    },
    { accessorKey: "kind", header: "Kind" },
    { accessorKey: "value_type", header: "Value type" },
    { cell: ({ row }) => row.original.unit ?? DASH, header: "Unit", id: "unit" },
    {
        cell: ({ row }) => row.original.kind === "identity"
            ? DASH
            : row.original.supported_bases.map(basis => basisLabels[basis]).join(", ") || DASH,
        header: "Supported periods",
        id: "bases",
    },
    { cell: ({ row }) => row.original.operators.map(op => operatorNames[op]).join(", "), header: "Operators", id: "operators" },
    { cell: ({ row }) => timeBasisName(row.original.time_basis) ?? DASH, header: "Time measured", id: "time_basis" },
    {
        cell: ({ row }) => <span className="block min-w-36 max-w-64 whitespace-normal">{row.original.coverage_note ?? DASH}</span>,
        header: "Coverage",
        id: "coverage_note",
    },
];

function Condition({
    asOf, catalog, defaultBasis, fieldLabel, filter, incompatiblePath, incompatibleReason, index, label: customLabel, onChange, onRemove, removeLabel,
}: {
    asOf?: string;
    catalog: ReadonlyArray<ScreenField>;
    defaultBasis: ScreenBasis;
    fieldLabel: FieldLabel;
    filter: ScreenFilterDraft;
    incompatiblePath?: string;
    incompatibleReason?: IncompatibilityReason;
    index: number;
    label?: string;
    onChange: (next: ScreenFilterDraft) => void;
    onRemove: () => void;
    removeLabel?: string;
}) {
    const label = customLabel ?? `Filter ${index + 1}`;

    const eligibleFields = asOf ? catalog.filter(candidate => screenFieldHasHistory(candidate, asOf)) : catalog;

    const field = catalog.find(candidate => candidate.key === filter.field);

    const fieldIsOffered = eligibleFields.some(candidate => candidate.key === filter.field);

    const groups = fieldGroups(eligibleFields, fieldLabel);

    const unavailable = fieldIsOffered ? [] : [{ ...unavailableFieldOption(filter.field, fieldLabel), disabled: true }];

    const input = field ? screenFilterInput(field, filter.operator) : null;

    const fixedTime = isFixedTimeMetric(field);

    const showsPeriodSelect = Boolean(field && fieldAllowsBasisPin(field) && !fixedTime);

    const filterEffectiveBasis = effectiveBasis(filter, defaultBasis);

    const yoyNote = yoyExplanation(field, filterEffectiveBasis);

    const edit = (nextField: ScreenField, operator: ScreenOperator) => {
        const next = editScreenFilter(filter, nextField, operator);

        if (!next) return;

        // Only auto-pick a compatible period when switching fields; operator-only edits preserve incompatible pins for repair.
        if (nextField.key !== filter.field) {
            const adjustedBasis = compatibleBasisForField(nextField, next.basis, defaultBasis, field);

            const { basis: _previousBasis, ...rest } = next;

            onChange(adjustedBasis ? { ...rest, basis: adjustedBasis } : rest);

            return;
        }

        onChange(next);
    };

    const bound = (at: 0 | 1, value: string) => onChange({ ...filter, values: at === 0 ? [value, filter.values[1] ?? ""] : [filter.values[0] ?? "", value] });

    return (
        <FilterBar label={label}>
            <FilterField label={`${label} field`}>
                {id => (
                    <DropdownSelect
                        aria-label={`${label} field`}
                        className="w-full"
                        groups={groups}
                        id={id}
                        onValueChange={(key) => {
                            const chosen = eligibleFields.find(candidate => candidate.key === key);

                            if (chosen?.operators[0]) edit(chosen, chosen.operators[0]);
                        }}
                        options={unavailable}
                        searchable
                        value={filter.field}
                    />
                )}
            </FilterField>
            {showsPeriodSelect && field
                ? (
                        <FilterField label={`${label} period`}>
                            {id => (
                                <DropdownSelect
                                    aria-label={`${label} period`}
                                    className="w-full"
                                    id={id}
                                    onValueChange={(choice: PeriodChoice) => onChange({
                                        ...filter,
                                        basis: choice === "default" ? undefined : choice,
                                    })}
                                    options={periodOptionsForField(field, defaultBasis, filter.basis)}
                                    value={filter.basis ?? "default"}
                                />
                            )}
                        </FilterField>
                    )
                : fixedTime && field
                    ? (
                            <FilterField label={`${label} time basis`}>
                                <div className="flex min-h-8 flex-wrap items-center gap-2 text-xs">
                                    <FixedTimeChoice
                                        basis={filter.basis}
                                        defaultBasis={defaultBasis}
                                        field={field}
                                        name={fieldLabel(field.key)}
                                        onChange={basis => onChange({ ...filter, basis })}
                                    />
                                </div>
                            </FilterField>
                        )
                    : null}
            {field
                ? (
                        <FilterField label={`${label} operator`}>
                            {id => (
                                <FilterSelect
                                    aria-label={`${label} operator`}
                                    className="w-full"
                                    id={id}
                                    onValueChange={operator => edit(field, operator)}
                                    options={field.operators.map(op => ({ label: operatorNames[op], value: op }))}
                                    value={filter.operator}
                                />
                            )}
                        </FilterField>
                    )
                : null}
            {input === "range"
                ? (
                        <>
                            <FilterField label={`${label} minimum`}>
                                {id => <Input id={id} inputMode="numeric" onChange={event => bound(0, event.target.value)} value={filter.values[0] ?? ""} />}
                            </FilterField>
                            <FilterField label={`${label} maximum`}>
                                {id => <Input id={id} inputMode="numeric" onChange={event => bound(1, event.target.value)} value={filter.values[1] ?? ""} />}
                            </FilterField>
                        </>
                    )
                : input === "date-range"
                    ? (
                            <>
                                <FilterField label={`${label} from`}>
                                    {id => <DateInput className="w-full" id={id} onValueCommit={value => bound(0, value)} value={filter.values[0] ?? ""} />}
                                </FilterField>
                                <FilterField label={`${label} to`}>
                                    {id => <DateInput className="w-full" id={id} onValueCommit={value => bound(1, value)} value={filter.values[1] ?? ""} />}
                                </FilterField>
                            </>
                        )
                    : input === "boolean"
                        ? (
                                <FilterField label={`${label} value`}>
                                    {id => (
                                        <FilterSelect
                                            aria-label={`${label} value`}
                                            className="w-full"
                                            id={id}
                                            onValueChange={value => onChange({ ...filter, values: [value] })}
                                            options={[{ label: "Yes", value: "true" }, { label: "No", value: "false" }]}
                                            value={filter.values[0] ?? "true"}
                                        />
                                    )}
                                </FilterField>
                            )
                        : input === "date"
                            ? (
                                    <FilterField label={`${label} date`}>
                                        {id => <DateInput className="w-full" id={id} onValueCommit={value => onChange({ ...filter, values: [value] })} value={filter.values[0] ?? ""} />}
                                    </FilterField>
                                )
                            : input === "text-list" || input === "number-list"
                                ? (
                                        <FilterField label={`${label} values`}>
                                            {id => (
                                                // Text values may contain commas (SIC industry names): they become chips on Enter, never by splitting.
                                                <TokenInput
                                                    id={id}
                                                    onTokensChange={values => onChange({ ...filter, values })}
                                                    placeholder={input === "text-list" ? "Type a value, press Enter" : "Type numbers"}
                                                    separators={input === "text-list" ? "lines" : "commas-and-spaces"}
                                                    tokens={filter.values}
                                                />
                                            )}
                                        </FilterField>
                                    )
                                : input && input !== "none"
                                    ? (
                                            <FilterField label={`${label} value`}>
                                                {id => (
                                                    <Input
                                                        id={id}
                                                        inputMode={input === "number" ? "decimal" : "text"}
                                                        onChange={event => onChange({ ...filter, values: [event.target.value] })}
                                                        value={filter.values[0] ?? ""}
                                                    />
                                                )}
                                            </FilterField>
                                        )
                                    : null}
            {yoyNote
                ? <p className="text-muted-foreground col-span-full text-xs">{yoyNote}</p>
                : null}
            {field && confirmedYearFields.has(field.key) && field.operators.includes("gte")
                ? (
                        <div className="col-span-full flex flex-wrap items-center gap-2">
                            {yearShortcuts.map(years => (
                                <Button
                                    key={years}
                                    onClick={() => onChange({ ...filter, field: field.key, operator: "gte", values: [String(years)] })}
                                    type="button"
                                    variant="outline"
                                >
                                    {`At least ${years} years`}
                                </Button>
                            ))}
                            <p className="text-muted-foreground text-xs">With incomplete history a count is only a lower bound, or missing.</p>
                        </div>
                    )
                : null}
            {incompatiblePath
                ? (
                        <p className="text-destructive col-span-full text-xs" data-incompatible-path={incompatiblePath} role="note">
                            {`${incompatiblePath}: ${incompatibilityText(incompatibleReason, field?.kind === "identity" ? null : filterEffectiveBasis)}`}
                        </p>
                    )
                : null}
            <FilterBar.Trailing>
                <Button onClick={onRemove} type="button" variant="outline">{removeLabel ?? `Remove filter ${index + 1}`}</Button>
            </FilterBar.Trailing>
        </FilterBar>
    );
}

const projectionControl = (columnId: string, action: "earlier" | "later" | "remove") => `[data-column-id="${columnId}"] [data-projection-action="${action}"]`;

/** Ordered chip editor shared by Screen Columns and Matrix Metrics with per-chip period, reorder and remove controls. */
function ProjectionListEditor({
    asOf, catalog, collisions, columns, defaultBasis, fieldLabel, incompatibleById, kind, onChange,
}: {
    asOf?: string;
    catalog: ReadonlyArray<ScreenField>;
    collisions: ReadonlyArray<ProjectionCollision>;
    columns: ReadonlyArray<ScreenColumnDraft>;
    defaultBasis: ScreenBasis;
    fieldLabel: FieldLabel;
    incompatibleById: ReadonlyMap<string, IncompatibilityReason>;
    kind: "column" | "metric";
    onChange: (next: Array<ScreenColumnDraft>) => void;
}) {
    const pendingFocusRef = useRef<null | string>(null);

    const editorRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const selector = pendingFocusRef.current;

        if (!selector) return;

        pendingFocusRef.current = null;

        editorRef.current?.querySelector<HTMLElement>(selector)?.focus();
    }, [columns]);

    const nounPlural = kind === "column" ? "columns" : "metrics";

    const addLabel = kind === "column" ? "Add column" : "Add metric";

    const prefix = kind === "column" ? "col" : "metric";

    const catalogByKey = new Map(catalog.map(field => [field.key, field]));

    const collidingIds = new Set(collisions.flatMap(collision => collision.ids));

    const usedBasesForField = (fieldKey: string, excludeId?: string): Set<ScreenBasis> => {
        const used = new Set<ScreenBasis>();

        for (const col of columns) {
            if (col.id === excludeId || col.field !== fieldKey) continue;

            used.add(effectiveBasis(col, defaultBasis));
        }

        return used;
    };

    const hasIdentitySelected = (fieldKey: string) => columns.some(col => col.field === fieldKey);

    const pickNextBasisForNew = (field: ScreenField): { basis?: ScreenBasis; canAdd: boolean } => {
        if (!fieldAllowsBasisPin(field)) {
            return { canAdd: !hasIdentitySelected(field.key) };
        }

        const used = usedBasesForField(field.key);

        if (field.supported_bases.includes(defaultBasis) && !used.has(defaultBasis)) {
            return { basis: undefined, canAdd: true };
        }

        for (const candidate of SCREEN_BASES) {
            if (field.supported_bases.includes(candidate) && !used.has(candidate)) {
                return { basis: candidate, canAdd: true };
            }
        }

        return { canAdd: false };
    };

    const addableFields = catalog.filter((field) => {
        if (!field.projectable) return false;

        if (asOf && !screenFieldHasHistory(field, asOf)) return false;

        return pickNextBasisForNew(field).canAdd;
    });

    const atCap = columns.length >= SCREEN_LIMITS.maxColumns;

    const addGroups = fieldGroups(addableFields, fieldLabel);

    const move = (index: number, delta: -1 | 1) => {
        const target = index + delta;

        if (target < 0 || target >= columns.length) return;

        const next = [...columns];

        const [item] = next.splice(index, 1);

        next.splice(target, 0, item);

        // Moving the chip can drop the browser's focus: keep the pressed arrow, or its opposite once it is disabled at the end.
        const [pressed, opposite] = delta === -1 ? ["earlier", "later"] as const : ["later", "earlier"] as const;

        const atEnd = target === (delta === -1 ? 0 : columns.length - 1);

        pendingFocusRef.current = projectionControl(item.id, atEnd ? opposite : pressed);

        onChange(next);
    };

    const remove = (index: number) => {
        const neighbor = columns.at(index + 1) ?? (index > 0 ? columns.at(index - 1) : undefined);

        pendingFocusRef.current = neighbor ? projectionControl(neighbor.id, "remove") : "[data-projection-add] button:not([disabled])";

        onChange(columns.filter((_, at) => at !== index));
    };

    return (
        <div className="flex min-w-0 flex-col gap-2" ref={editorRef}>
            <div className="flex min-w-0 flex-wrap items-end justify-between gap-2">
                <div className="min-w-0 flex-1 sm:max-w-sm" data-projection-add="">
                    <DropdownSelect
                        aria-label={addLabel}
                        className="w-full"
                        disabled={atCap || addableFields.length === 0}
                        groups={addGroups}
                        onValueChange={(key) => {
                            const field = catalogByKey.get(key);

                            if (!field || atCap) return;

                            const picked = pickNextBasisForNew(field);

                            if (!picked.canAdd) return;

                            onChange([...columns, createScreenColumn(field.key, picked.basis, createScreenNodeId(prefix))]);
                        }}
                        options={[]}
                        placeholder={atCap ? `Limit reached (${SCREEN_LIMITS.maxColumns} ${nounPlural})` : `${addLabel}…`}
                        searchable
                        value={undefined}
                    />
                </div>
                <p className="text-muted-foreground text-xs">
                    {`${columns.length} / ${SCREEN_LIMITS.maxColumns} ${nounPlural} · Add the same metric with another period; each field and effective period pair must be unique.`}
                </p>
            </div>
            {columns.length === 0
                ? (
                        <p className="text-muted-foreground text-xs" role="status">
                            {kind === "column" ? "No metric columns selected. Only company details will be shown." : "Choose 1 to 30 metrics to compare."}
                        </p>
                    )
                : (
                        <ul
                            aria-label={kind === "column" ? "Selected columns" : "Selected metrics"}
                            className="flex min-w-0 flex-wrap gap-2"
                        >
                            {columns.map((column, index) => {
                                const field = catalogByKey.get(column.field);

                                const name = fieldLabel(column.field);

                                const isIdentity = field?.kind === "identity";

                                const fixedTime = isFixedTimeMetric(field);

                                const showsPeriodSelect = Boolean(field && fieldAllowsBasisPin(field) && !fixedTime);

                                const periodText = isIdentity
                                    ? null
                                    : fixedTime
                                        ? (timeBasisName(field?.time_basis) ?? "Fixed period")
                                        : periodDisplayLabel(column.basis, defaultBasis);

                                const chipDescription = periodText ? `${name} (${periodText})` : name;

                                const incompatReason = incompatibleById.get(column.id);

                                const isColliding = collidingIds.has(column.id);

                                const blockedBases = showsPeriodSelect || fixedTime ? usedBasesForField(column.field, column.id) : undefined;

                                return (
                                    <li
                                        className={`bg-card flex max-w-full min-w-0 flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs ${incompatReason || isColliding ? "border-destructive" : ""}`}
                                        data-column-id={column.id}
                                        key={column.id}
                                    >
                                        <span className="max-w-52 min-w-0 font-medium wrap-break-word">{name}</span>
                                        {showsPeriodSelect && field
                                            ? (
                                                    <DropdownSelect
                                                        aria-label={`${name} period (${periodText})`}
                                                        className="h-7 text-xs"
                                                        onValueChange={(choice: PeriodChoice) => onChange(columns.map(item =>
                                                            item.id === column.id
                                                                ? { ...item, basis: choice === "default" ? undefined : choice }
                                                                : item,
                                                        ))}
                                                        options={periodOptionsForField(field, defaultBasis, column.basis, blockedBases)}
                                                        size="sm"
                                                        value={column.basis ?? "default"}
                                                    />
                                                )
                                            : fixedTime && field
                                                ? (
                                                        <FixedTimeChoice
                                                            basis={column.basis}
                                                            blockedBases={blockedBases}
                                                            defaultBasis={defaultBasis}
                                                            field={field}
                                                            name={name}
                                                            onChange={basis => onChange(columns.map(item => item.id === column.id ? { ...item, basis } : item))}
                                                        />
                                                    )
                                                : null}
                                        {incompatReason
                                            ? <span className="text-destructive font-medium">Unavailable</span>
                                            : isColliding
                                                ? <span className="text-destructive font-medium">Duplicate</span>
                                                : null}
                                        <div className="flex items-center gap-0.5">
                                            <Button
                                                aria-label={`Move ${chipDescription} earlier`}
                                                data-projection-action="earlier"
                                                disabled={index === 0}
                                                onClick={() => move(index, -1)}
                                                size="sm"
                                                type="button"
                                                variant="ghost"
                                            >
                                                <ArrowLeft aria-hidden className="size-3.5" />
                                            </Button>
                                            <Button
                                                aria-label={`Move ${chipDescription} later`}
                                                data-projection-action="later"
                                                disabled={index === columns.length - 1}
                                                onClick={() => move(index, 1)}
                                                size="sm"
                                                type="button"
                                                variant="ghost"
                                            >
                                                <ArrowRight aria-hidden className="size-3.5" />
                                            </Button>
                                            <Button
                                                aria-label={`Remove ${chipDescription}`}
                                                data-projection-action="remove"
                                                onClick={() => remove(index)}
                                                size="sm"
                                                type="button"
                                                variant="ghost"
                                            >
                                                <X aria-hidden className="size-3.5" />
                                            </Button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
        </div>
    );
}

const MISSING_VALUE = "No eligible value for this period";

const MISSING_IDENTITY = "Not available";

function resultRaw(column: SubmittedResultColumn, field: ScreenField | undefined, row: ResultRow): unknown {
    return field && field.value_type !== "number" ? row[column.field] : row.values[column.outputKey];
}

/** The unit of a bare figure (RSI, beta, relative volume): the name says what it is, so a header carries no unit. */
const BARE_NUMBER_UNIT = "number";

const fieldUnit = (field: ScreenField | undefined) => field?.unit === BARE_NUMBER_UNIT ? null : field?.unit;

/** The text of one result value in its field's own type, `DASH` when the row has none. */
function resultText(raw: unknown, field: ScreenField | undefined): string {
    if (typeof raw === "number") {
        return field?.unit === BARE_NUMBER_UNIT
            ? formatNumber(raw, { maximumFractionDigits: 2, minimumFractionDigits: 2 })
            : formatNumber(raw);
    }

    if (typeof raw === "boolean") return raw ? "Yes" : "No";

    if (typeof raw === "string") return field?.value_type === "date" ? formatDay(raw) : raw;

    return DASH;
}

/** One result value of its field's own type, with the API's per-value markers as accessible badges. */
function ResultValue({ column, field, row }: { column: SubmittedResultColumn; field: ScreenField | undefined; row: ResultRow }) {
    const raw = resultRaw(column, field, row);

    const text = resultText(raw, field);

    const flags = text === DASH ? [] : resolveScreenValueFlags(row.value_flags?.[column.outputKey]);

    // Why a past day has no value for the field, as the API states it.
    const gap = (row.history_gaps as Record<string, string> | undefined)?.[column.outputKey]?.replaceAll("_", " ");

    return (
        <span className="inline-flex flex-wrap items-center gap-1.5">
            {text === DASH
                ? (
                        <>
                            <span aria-hidden="true" className="text-muted-foreground">{DASH}</span>
                            <span className="sr-only">{field?.kind === "identity" ? MISSING_IDENTITY : MISSING_VALUE}</span>
                            {gap ? <span className="text-muted-foreground text-xs">{gap}</span> : null}
                        </>
                    )
                : <span className={typeof raw === "number" ? "tabular-nums" : undefined}>{text}</span>}
            {flags.map((item) => {
                const isEstimated = item.flag === "quality_estimated";

                return (
                    <span
                        aria-label={`${item.label}: ${item.tooltip}`}
                        className={isEstimated
                            ? "inline-flex h-5 items-center gap-0.5 rounded-full border border-amber-500/50 bg-amber-500/10 px-1.5 text-xs text-amber-900 dark:text-amber-200"
                            : "bg-muted text-muted-foreground inline-flex h-5 items-center gap-0.5 rounded-full border px-1.5 text-xs"}
                        data-flag={item.flag}
                        data-flag-kind={item.kind}
                        key={item.flag}
                        title={item.tooltip}
                    >
                        {item.symbol ? <span aria-hidden="true">{item.symbol}</span> : null}
                        <span>{item.label}</span>
                    </span>
                );
            })}
        </span>
    );
}

function resultColumnHeader(
    column: SubmittedResultColumn,
    field: ScreenField | undefined,
    fieldLabel: FieldLabel,
    submittedBasis: ScreenBasis,
    isMixed: boolean,
): string {
    const label = fieldLabel(column.field);

    if (field?.kind === "identity") return label;

    const unit = fieldUnit(field);

    if (isFixedTimeMetric(field)) {
        const parts = [unit, timeBasisName(field?.time_basis)].filter(Boolean);

        return parts.length > 0 ? `${label} (${parts.join(" · ")})` : label;
    }

    const effBasis = column.basis ?? submittedBasis;

    if (isMixed || column.basis) {
        return unit
            ? `${label} · ${basisLabels[effBasis]} (${unit})`
            : `${label} · ${basisLabels[effBasis]}`;
    }

    return unit ? `${label} (${unit})` : label;
}

function resultColumns(
    selected: ReadonlyArray<SubmittedResultColumn>,
    catalog: ReadonlyArray<ScreenField>,
    companyLink: (company: Company) => ReactNode,
    fieldLabel: FieldLabel,
    options: {
        asOf?: string;
        includeName: boolean;
        isMatrix: boolean;
        maxAgeMonths: number;
        mixedBases: ReadonlyArray<ScreenBasis>;
        submittedBasis: ScreenBasis;
    },
): Array<ColumnDef<ResultRow>> {
    const isMixed = options.mixedBases.length > 0;

    const referenceDay = periodReferenceDay(options.asOf);

    return [
        { cell: ({ row }) => companyLink(row.original.company), header: "Company", id: "company" },
        ...(options.includeName
            ? [{
                    cell: ({ row }: { row: { original: ResultRow } }) => (
                        <span className="block max-w-64 min-w-32 whitespace-normal">{row.original.name ?? DASH}</span>
                    ),
                    header: "Name",
                    id: "name",
                }]
            : []),
        ...(isMixed
            ? [{
                    cell: ({ row }: { row: { original: ResultRow } }) => (
                        <div className="flex flex-col gap-0.5 text-xs">
                            {options.mixedBases.map((basis) => {
                                const end = row.original.period_ends
                                    ? row.original.period_ends[basis]
                                    : row.original.basis === basis ? row.original.period_end : null;

                                const stale = options.isMatrix && isPeriodStale(end, referenceDay, options.maxAgeMonths);

                                return (
                                    <span className="flex items-center gap-1 whitespace-nowrap" key={basis}>
                                        <span className="text-muted-foreground">{`${basisLabels[basis]}:`}</span>
                                        <span className={end ? "tabular-nums" : "text-muted-foreground"}>
                                            {end ? formatDay(end) : "No eligible period"}
                                        </span>
                                        {stale
                                            ? (
                                                    <span
                                                        className="rounded-full border border-amber-500/50 bg-amber-500/10 px-1.5 text-[11px] text-amber-900 dark:text-amber-200"
                                                        title={`Period end ${formatDay(end)} is older than ${options.maxAgeMonths} months.`}
                                                    >
                                                        Stale
                                                    </span>
                                                )
                                            : null}
                                    </span>
                                );
                            })}
                            {row.original.has_preliminary
                                ? <span className="text-muted-foreground text-[11px]">Includes preliminary figures</span>
                                : null}
                        </div>
                    ),
                    header: "Period ends",
                    id: "period_ends",
                }]
            : [
                    {
                        cell: ({ row }: { row: { original: ResultRow } }) => {
                            const stale = options.isMatrix && isPeriodStale(row.original.period_end, referenceDay, options.maxAgeMonths);

                            return (
                                <span className="inline-flex flex-wrap items-center gap-1.5">
                                    <span>{formatDay(row.original.period_end)}</span>
                                    {stale
                                        ? (
                                                <span
                                                    className="rounded-full border border-amber-500/50 bg-amber-500/10 px-1.5 text-xs text-amber-900 dark:text-amber-200"
                                                    title={`Period end ${formatDay(row.original.period_end)} is older than ${options.maxAgeMonths} months.`}
                                                >
                                                    Stale
                                                </span>
                                            )
                                        : null}
                                    {row.original.has_preliminary
                                        ? <span className="bg-muted text-muted-foreground rounded-full border px-1.5 text-xs">Preliminary</span>
                                        : null}
                                </span>
                            );
                        },
                        header: "Period end",
                        id: "period_end",
                    },
                    { cell: ({ row }: { row: { original: ResultRow } }) => (basisLabels as Partial<Record<string, string>>)[row.original.basis] ?? row.original.basis, header: "Period", id: "basis" },
                ]),
        // Answers that read a price-based field of the day name the close behind it.
        ...(options.asOf && readsPriceOfTheDay(selected, catalog)
            ? [{ cell: ({ row }: { row: { original: ResultRow } }) => priceAsOfText(row.original), header: "Close of", id: "price_as_of" }]
            : []),
        ...(options.asOf
            ? [{
                    cell: ({ row }: { row: { original: ResultRow } }) => {
                        const identity = row.original.identity_as_of;

                        return identity === "filing" ? "At filing" : identity === "current" ? "Current" : DASH;
                    },
                    header: "Company identity",
                    id: "identity_as_of",
                }]
            : []),
        { cell: ({ row }) => row.original.currency ?? DASH, header: "Currency", id: "currency" },
        ...selected.map<ColumnDef<ResultRow>>((column) => {
            const field = catalog.find(candidate => candidate.key === column.field);

            return {
                cell: ({ row }) => <ResultValue column={column} field={field} row={row.original} />,
                header: resultColumnHeader(column, field, fieldLabel, options.submittedBasis, isMixed),
                id: column.outputKey,
            };
        }),
    ];
}

/** True when a projected field is price-based: its past day has a first day with closes behind it. */
function readsPriceOfTheDay(selected: ReadonlyArray<SubmittedResultColumn>, catalog: ReadonlyArray<ScreenField>): boolean {
    return selected.some(column => catalog.find(candidate => candidate.key === column.field)?.past_day?.from);
}

/** The session a past-day row's price-based values are of; `reconstructed` = built from data stored later. */
/** How many companies a past day's list does not hold, or could not judge; null when the API says no number. */
function leftOutText(leftOut: NonNullable<NonNullable<ScreenResult["meta"]>["coverage"]>["left_out"]): null | string {
    if (!leftOut) return null;

    const unready = leftOut.gaps + leftOut.pending + leftOut.uncovered;

    const unjudged = Object.values(leftOut.no_value ?? {}).reduce((total, count) => total + count, 0);

    const parts = [
        unready > 0 ? `${unready} companies are left out because their history of that day is not ready` : null,
        unjudged > 0 ? `${unjudged} companies have no value to filter or sort by` : null,
    ].filter(Boolean);

    return parts.length > 0 ? `${parts.join(". ")}.` : null;
}

function priceAsOfText(row: ResultRow): string {
    if (typeof row.price_as_of !== "string") return DASH;

    return row.history_fidelity === "reconstructed" ? `${row.price_as_of} (reconstructed)` : row.price_as_of;
}

function buildScreenExportColumns(
    selected: ReadonlyArray<SubmittedResultColumn>,
    catalog: ReadonlyArray<ScreenField>,
    options: {
        asOf?: string;
        includeName: boolean;
        mixedBases: ReadonlyArray<ScreenBasis>;
    },
): Array<ExportColumn<ResultRow>> {
    const columns: Array<ExportColumn<ResultRow>> = [];

    if (options.asOf) {
        columns.push({ header: "as_of", value: () => options.asOf ?? "" });
    }

    columns.push(
        { header: "ticker", value: row => row.company.ticker ?? "" },
        { header: "cik", value: row => row.company.cik },
    );

    if (options.includeName) {
        columns.push({ header: "name", value: row => typeof row.name === "string" ? row.name : "" });
    }

    columns.push(
        { header: "basis", value: row => row.basis },
        { header: "period_end", value: row => row.period_end ?? "" },
    );

    for (const basis of options.mixedBases) {
        columns.push({
            header: `period_end_${basis}`,
            value: row => row.period_ends?.[basis] ?? "",
        });
    }

    if (options.asOf) {
        columns.push({ header: "identity_as_of", value: row => row.identity_as_of ?? "" });
    }

    if (options.asOf && readsPriceOfTheDay(selected, catalog)) {
        columns.push({ header: "price_as_of", value: row => typeof row.price_as_of === "string" ? row.price_as_of : "" });

        columns.push({ header: "history_fidelity", value: row => typeof row.history_fidelity === "string" ? row.history_fidelity : "" });
    }

    columns.push({ header: "currency", value: row => row.currency ?? "" });

    for (const column of selected) {
        const field = catalog.find(candidate => candidate.key === column.field);

        columns.push({
            header: column.outputKey,
            value: (row) => {
                const raw = resultRaw(column, field, row);

                return raw === null || raw === undefined ? "" : raw;
            },
        });

        columns.push({
            header: `${column.outputKey}_flags`,
            value: row => row.value_flags?.[column.outputKey]?.join("; ") ?? "",
        });
    }

    return columns;
}

function findGroupInTree(root: ScreenGroupNode, targetId: string): ScreenGroupNode | undefined {
    if (root.id === targetId) return root;

    for (const child of root.children) {
        if (child.kind === "group") {
            const found = findGroupInTree(child, targetId);

            if (found) return found;
        }
    }

    return undefined;
}

type FocusTarget = { fallbackGroupId?: string; nodeId?: string; simpleAddButton?: boolean };

/** The first enabled control to focus after an add / remove: the node itself, else its group, else Simple's Add filter. */
function focusSelector(target: FocusTarget): null | string {
    if (target.nodeId) return `[data-screen-node-id="${target.nodeId}"] button:not([disabled])`;

    if (target.fallbackGroupId) {
        const id = target.fallbackGroupId;

        return `[data-screen-add-filter="${id}"]:not([disabled]), [data-screen-add-group="${id}"]:not([disabled]), [data-screen-node-id="${id}"] button:not([disabled])`;
    }

    return target.simpleAddButton ? "[data-screen-simple-add]:not([disabled])" : null;
}

export function ScreenView({
    accountRevision = 0, adapter, apiBaseUrl = DEFAULT_API_BASE_URL, asOf: routeAsOf, companyLink, initialCompanies = "", initialDraft, initialTab = "screen",
    onAsOfChange, onOpenExports, onTabChange, pageSize = 20, tab: routeTab,
}: {
    adapter: ScreenAdapter;
    apiBaseUrl?: string;
    companyLink: (company: Company) => ReactNode;
    initialDraft: ScreenDraft;
    initialCompanies?: string;
    initialTab?: ScreenTab;
    asOf?: string;
    onAsOfChange?: (day: string | undefined) => void;
    onOpenExports?: (search: ReturnType<typeof bulkExportsPrefillSearch>) => void;
    onTabChange?: (tab: ScreenTab) => void;
    tab?: ScreenTab;
    pageSize?: number;
    accountRevision?: number;
}) {
    const [localTab, setLocalTab] = useState<ScreenTab>(initialTab);

    const tab = routeTab ?? localTab;

    const [draft, setDraft] = useState<ScreenDraft>(() => {
        const base = onAsOfChange ? { ...initialDraft, asOf: routeAsOf } : initialDraft;

        return { ...base, filters: ensureFilterIds(base.filters) };
    });

    const asOf = draft.asOf;

    const [companies, setCompanies] = useState<Array<string>>(() => initialCompanies.split(",").map(company => company.trim()).filter(Boolean));

    const [matrixMetrics, setMatrixMetrics] = useState<Array<ScreenColumnDraft>>(() => cloneScreenColumns(initialDraft.columns, "metric"));

    const [selection, setSelection] = useState<Selection>();

    const [pager, setPager] = useState<KeysetPager>();

    const [formError, setFormError] = useState<string>();

    const [restartedKey, setRestartedKey] = useState<string>();

    const [confirmResetOpen, setConfirmResetOpen] = useState(false);

    const [codePanelOpen, setCodePanelOpen] = useState(false);

    const pendingFocusRef = useRef<FocusTarget | null>(null);

    const editorRef = useRef<HTMLDivElement>(null);

    const [submissionId, setSubmissionId] = useState(0);

    const queryClient = useQueryClient();

    const [previousView, setPreviousView] = useState({ asOf: routeAsOf, tab });

    if (previousView.tab !== tab || previousView.asOf !== routeAsOf) {
        setPreviousView({ asOf: routeAsOf, tab });

        const externalDateChange = onAsOfChange && previousView.asOf !== routeAsOf && asOf !== routeAsOf;

        if (externalDateChange) setDraft({ ...draft, asOf: routeAsOf });

        // Matrix has no unapplied-changes state: a new date drops its results, as before grouped Screen editing.
        if (previousView.tab !== tab || (externalDateChange && tab === "matrix")) {
            setSubmissionId(current => current + 1);

            setSelection(undefined);

            setPager(undefined);

            setRestartedKey(undefined);

            setFormError(undefined);
        }
    }

    useEffect(() => {
        const targetInfo = pendingFocusRef.current;

        if (!targetInfo) return;

        pendingFocusRef.current = null;

        const container = editorRef.current;

        if (!container) return;

        const selector = focusSelector(targetInfo);

        if (selector) container.querySelector<HTMLElement>(selector)?.focus();
    }, [draft]);

    const catalogQuery = useQuery({
        queryFn: () => loadScreenFields(adapter.catalog),
        queryKey: ["screen-field-catalog", accountRevision],
        retry: false,
        staleTime: Infinity,
    });

    const catalog = catalogQuery.data ?? [];

    const choices = screenFieldChoices(catalog, draft.basis);

    const fieldLabel = screenFieldLabels(catalog);

    const mode = screenDraftMode(draft);

    const incompatibleLeaves = tab === "screen" && catalogQuery.isSuccess ? incompatibleScreenLeaves(draft, catalog) : [];

    const incompatibleById = new Map(incompatibleLeaves.flatMap(issue => issue.id ? [[issue.id, issue] as const] : []));

    const pickedColumns = tab === "screen" ? draft.columns : matrixMetrics;

    const columnCollisions = catalogQuery.isSuccess ? findProjectionCollisions(pickedColumns, draft.basis, catalog) : [];

    const incompatibleCols = catalogQuery.isSuccess ? incompatibleScreenColumns(pickedColumns, draft.basis, catalog, asOf) : [];

    const incompatibleColById = new Map(incompatibleCols.map(issue => [issue.id, issue.reason] as const));

    const incompatibleSort = tab === "screen" && catalogQuery.isSuccess ? incompatibleScreenSort(draft.sort, draft.basis, catalog, asOf) : null;

    const eligibleSortFields = catalog.filter(field => field.sortable && (!asOf || screenFieldHasHistory(field, asOf)));

    const sortFieldEntry = draft.sort.field === "cik" ? undefined : catalog.find(candidate => candidate.key === draft.sort.field);

    const sortIsOffered = draft.sort.field === "cik" || eligibleSortFields.some(candidate => candidate.key === draft.sort.field);

    const sortFixedTime = isFixedTimeMetric(sortFieldEntry);

    const sortShowsPeriod = Boolean(sortFieldEntry && fieldAllowsBasisPin(sortFieldEntry) && !sortFixedTime);

    const page = selection ? screenPage(selection, pageSize, accountRevision, pager) : null;

    const activeRequestRef = useRef({
        accountRevision,
        cursor: page?.cursor ?? null,
        key: page?.key ?? null,
        submissionId,
        tab,
    });

    useEffect(() => {
        activeRequestRef.current = {
            accountRevision,
            cursor: page?.cursor ?? null,
            key: page?.key ?? null,
            submissionId,
            tab,
        };
    }, [accountRevision, page?.cursor, page?.key, submissionId, tab]);

    const result = useQuery({
        enabled: page !== null,
        // Consuming the signal cancels detached requests in Query's cache, including A → B → A.
        queryFn: async ({ signal }) => {
            if (!page) throw new Error("Select a Screen or Matrix request.");

            const requestContext = {
                accountRevision,
                cursor: page.cursor,
                key: page.key,
                submissionId,
                tab,
            };

            let answer: Awaited<ReturnType<typeof adapter.request>>;

            try {
                answer = await adapter.request(page.request);
            }
            catch (error) {
                const active = activeRequestRef.current;

                const stillCurrent = !signal.aborted && active.accountRevision === requestContext.accountRevision
                    && active.tab === requestContext.tab
                    && active.key === requestContext.key
                    && active.cursor === requestContext.cursor
                    && active.submissionId === requestContext.submissionId;

                // A cursor expires when the paged rows change: only evict and restart if this exact request is still active.
                if (stillCurrent && page.cursor !== null && fromSerialized(error)?.code === "cursor_mismatch") {
                    queryClient.removeQueries({ exact: true, queryKey: ["screen-request", page.queryKey[0], page.key, null] });

                    setPager(current => current?.key === page.key && pageCursor(current) === page.cursor ? undefined : current);

                    setRestartedKey(page.key);
                }

                throw error;
            }

            if (!page.asOf) return answer;

            const matches = page.request.operation === "screenCompanies"
                ? answer.meta?.universe?.as_of === page.asOf
                : matchesPointInTime(answer.meta?.point_in_time, { asOf: page.asOf });

            return requireHistoricalEcho(answer, matches);
        },
        queryKey: ["screen-request", ...(page?.queryKey ?? [])],
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        retry: false,
    });

    const resetResults = () => {
        const nextSubmissionId = submissionId + 1;

        setSubmissionId(nextSubmissionId);

        activeRequestRef.current = {
            ...activeRequestRef.current,
            cursor: null,
            key: null,
            submissionId: nextSubmissionId,
        };

        setRestartedKey(undefined);

        setSelection(undefined);

        setPager(undefined);

        setFormError(undefined);
    };

    /** Screen edits update the draft only; the last applied selection and pager remain intact until Run. */
    const editDraft = (next: ScreenDraft) => {
        setDraft(next);

        setFormError(undefined);
    };

    const changeBasis = (basis: ScreenBasis) => {
        if (tab === "matrix") resetResults();

        editDraft(screenDraftForBasis(draft, basis));
    };

    const run = () => {
        const commit = (next: Selection) => {
            const nextKey = screenPage(next, pageSize, accountRevision).key;

            const nextSubmissionId = submissionId + 1;

            setSubmissionId(nextSubmissionId);

            activeRequestRef.current = {
                ...activeRequestRef.current,
                cursor: null,
                key: nextKey,
                submissionId: nextSubmissionId,
            };

            setFormError(undefined);

            setRestartedKey(undefined);

            if (page && page.key === nextKey) {
                if (page.cursor === null) {
                    // refetch alone joins a pending first load with no data instead of superseding it.
                    void queryClient.cancelQueries({ exact: true, queryKey: ["screen-request", ...page.queryKey] });

                    void result.refetch();
                }
                else setPager(firstPage(nextKey));

                return;
            }

            setPager(firstPage(nextKey));

            setSelection(next);
        };

        const refuse = (message: string) => {
            setFormError(message);
        };

        if (tab === "screen") {
            const next = buildScreenBody(draft, catalog);

            if (next.ok) commit({ body: next.value, operation: "screenCompanies" });
            else refuse(next.message);
        }
        else {
            const next = buildScreenMatrixQuery(draft.basis, companies, matrixMetrics, catalog, asOf);

            if (next.ok) commit({ operation: "listMetricsMatrix", query: next.value });
            else refuse(next.message);
        }
    };

    const defaultFilter = (): null | ScreenFilterDraft => {
        const eligible = choices.filters.filter(field => !asOf || screenFieldHasHistory(field, asOf));

        const field = eligible.at(0) ?? catalog.find(candidate => !asOf || screenFieldHasHistory(candidate, asOf));

        const operator = field?.operators.at(0);

        if (!field || !operator) return null;

        const base = editScreenFilter(null, field, operator);

        if (!base) return null;

        return {
            ...base,
            basis: compatibleBasisForField(field, undefined, draft.basis),
        };
    };

    const hasUnappliedChanges = (() => {
        if (tab !== "screen" || selection?.operation !== "screenCompanies" || !catalogQuery.isSuccess) return false;

        const built = buildScreenBody(draft, catalog);

        return !built.ok || JSON.stringify(built.value) !== JSON.stringify(selection.body);
    })();

    const screenTier = tierLabel(tab === "matrix" ? "listMetricsMatrix" : "screenCompanies") ?? "Plan";

    const failure = (error: unknown, onRetry?: () => void) => {
        const resolved = fromSerialized(error) ?? error;

        const isUnauthorized = resolved instanceof ApiRequestError && resolved.status === 401;

        const isTimeout = (resolved instanceof ApiRequestError && (resolved.status === 408 || resolved.status === 504))
            || (resolved instanceof Error && resolved.name === "AbortError");

        const isUnavailable = resolved instanceof ApiRequestError && (resolved.status === 503 || resolved.code === "unavailable");

        const notEnabled = isNotEnabled(resolved);

        const canRetry = Boolean(onRetry) && !isTierError(resolved) && !notEnabled;

        const reason = resolved instanceof ApiRequestError ? errorDescription(resolved) : null;

        return (
            <div className="flex flex-col gap-2">
                {isUnauthorized
                    ? <Notice badge="Unauthorized" title="Your API key is missing or unauthorized. Check your account key and try again." tone="warn">{reason}</Notice>
                    : isTimeout
                        ? <Notice badge="Timed out" title="The request timed out before completing. Your edits are preserved." tone="warn">{reason}</Notice>
                        : isUnavailable
                            ? <Notice badge="Unavailable" title={notEnabled ? "This screening data is not enabled." : "Screening coverage or service is temporarily unavailable."} tone="warn">{reason}</Notice>
                            : (
                                    <RequestErrorState
                                        error={resolved}
                                        notFound={{ title: "No coverage for these companies" }}
                                        tier={{ badge: screenTier, title: "This account cannot access Screen and Matrix" }}
                                        title="Screen request failed"
                                    />
                                )}
                {canRetry && onRetry
                    ? (
                            <div>
                                <Button onClick={onRetry} size="sm" type="button" variant="outline">Retry</Button>
                            </div>
                        )
                    : null}
            </div>
        );
    };

    const selected = submittedResultColumns(selection);

    const rows = result.data?.data ?? [];

    const nextCursor = result.data?.next_cursor ?? null;

    const coverage = result.data?.meta?.coverage;

    const submittedBasis: ScreenBasis = selection
        ? (selection.operation === "screenCompanies" ? selection.body.basis : selection.query.basis)
        : draft.basis;

    const mixedBases = submittedMixedBases(selection, catalog, selected);

    // Carry only the heading across a page transition, never the previous rows or cursor.
    const [namedSelection, setNamedSelection] = useState<string>();

    const includeName = selection?.operation === "screenCompanies" && (
        rows.some(row => typeof row.name === "string" && row.name.length > 0)
        || (result.isLoading && namedSelection === page?.key)
    );

    const namedKey = includeName ? page?.key : undefined;

    if (namedSelection !== namedKey) setNamedSelection(namedKey);

    const appliedMaxAge = resolveMaxPeriodAge(selection?.operation === "screenCompanies"
        ? (selection.body.max_period_age_months ?? draft.maxPeriodAgeMonths)
        : draft.maxPeriodAgeMonths);

    const missingCells = (() => {
        const shown = { identity: false, value: false };

        if (result.isError) return shown;

        for (const column of selected) {
            const field = catalog.find(candidate => candidate.key === column.field);

            if (rows.some(row => resultText(resultRaw(column, field, row), field) === DASH)) shown[field?.kind === "identity" ? "identity" : "value"] = true;
        }

        return shown;
    })();

    const visibleQualityFlags = (() => {
        const flags = { calculated: false, estimated: false, unknown: false };

        for (const row of rows) {
            for (const column of selected) {
                const quality = screenValueQuality(row.value_flags?.[column.outputKey]);

                if (quality === "calculated") flags.calculated = true;
                else if (quality === "estimated") flags.estimated = true;
                else if (quality === null) flags.unknown = true;
            }
        }

        return flags;
    })();

    const changeDate = (day?: string) => {
        if (tab === "matrix") resetResults();

        editDraft({ ...draft, asOf: day });

        onAsOfChange?.(day);
    };

    return (
        <section className="flex flex-col gap-4">
            <PageHeader description="Filter prepared company metrics or compare named companies." title="Company screen" />
            <Tabs
                onValueChange={(value) => {
                    if (value === "screen" || value === "matrix" || value === "catalog") {
                        if (onTabChange) onTabChange(value);
                        else setLocalTab(value);
                    }
                }}
                value={tab}
            >
                <TabsList>
                    <TabsTrigger value="screen">Screen</TabsTrigger>
                    <TabsTrigger value="matrix">Matrix</TabsTrigger>
                    <TabsTrigger value="catalog">Catalog</TabsTrigger>
                </TabsList>
                <TabsContent className="flex flex-col gap-4" value={tab}>
                    {catalogQuery.isError ? failure(catalogQuery.error, () => void catalogQuery.refetch()) : null}
                    {catalogQuery.isLoading ? <p role="status">Loading Screen fields…</p> : null}
                    {catalogQuery.isSuccess && tab === "catalog"
                        ? (
                                <DataTable columns={catalogColumns} emptyText="No Screen fields available." getRowId={field => field.key} isLoading={false} rows={catalog} />
                            )
                        : null}
                    {catalogQuery.isSuccess && tab !== "catalog" && catalog.length === 0
                        ? <p role="status">No Screen fields are available for this account.</p>
                        : null}
                    {catalogQuery.isSuccess && tab !== "catalog" && catalog.length > 0
                        ? (
                                <>
                                    <FilterBar activeCount={asOf ? 1 : 0} onReset={() => changeDate()}>
                                        <FilterField label="Default financial period">
                                            {id => <FilterSelect aria-label="Default financial period" className="w-full" id={id} onValueChange={changeBasis} options={bases} value={draft.basis} />}
                                        </FilterField>
                                        <FilterField label="As-of date">
                                            {id => (
                                                <DateInput
                                                    className="w-full"
                                                    id={id}
                                                    onValueCommit={value => changeDate(value || undefined)}
                                                    title="Use information known by the end of this New York date. Leave blank for current data."
                                                    value={asOf ?? ""}
                                                />
                                            )}
                                        </FilterField>
                                        {tab === "matrix"
                                            ? (
                                                    <FilterField label="Companies">
                                                        {id => (
                                                            <TokenInput
                                                                id={id}
                                                                onTokensChange={(tokens) => {
                                                                    setCompanies(tokens);

                                                                    resetResults();
                                                                }}
                                                                placeholder="Tickers or CIKs"
                                                                separators="commas-and-spaces"
                                                                tokens={companies}
                                                            />
                                                        )}
                                                    </FilterField>
                                                )
                                            : null}
                                    </FilterBar>
                                    <div className="text-muted-foreground flex flex-col gap-1 text-xs">
                                        <p>
                                            <strong className="text-foreground font-medium">Default financial period:</strong>
                                            {" Used by filters, columns and sorting unless you choose another period. Changes every field marked Default. Your pinned periods stay fixed. Annual = latest fiscal year, Quarterly = latest single quarter, TTM = trailing twelve months. YoY compares with the same period a year earlier."}
                                        </p>
                                        <p>
                                            <strong className="text-foreground font-medium">As-of date:</strong>
                                            {" Use information known by the end of this New York date. Leave blank for current data. What was known by this date, not the date the fiscal period ended. Historical queries exclude fields without archive history and do not promise complete historical constituents."}
                                        </p>
                                        {tab === "matrix"
                                            ? (
                                                    <p>
                                                        {`Matrix limits: 1–${SCREEN_LIMITS.maxCompanies} companies (${companies.length} selected) and 1–${SCREEN_LIMITS.maxColumns} fields (${matrixMetrics.length} selected).`}
                                                    </p>
                                                )
                                            : null}
                                    </div>
                                    <div className="flex min-w-0 flex-col gap-2">
                                        <h2 className="text-sm font-medium">{tab === "screen" ? "Columns" : "Metrics"}</h2>
                                        <ProjectionListEditor
                                            asOf={asOf}
                                            catalog={catalog}
                                            collisions={columnCollisions}
                                            columns={pickedColumns}
                                            defaultBasis={draft.basis}
                                            fieldLabel={fieldLabel}
                                            incompatibleById={incompatibleColById}
                                            kind={tab === "screen" ? "column" : "metric"}
                                            onChange={(nextColumns) => {
                                                if (tab === "screen") editDraft({ ...draft, columns: nextColumns });
                                                else {
                                                    setMatrixMetrics(nextColumns);

                                                    resetResults();
                                                }
                                            }}
                                        />
                                    </div>
                                    {columnCollisions.length > 0 && (
                                        <Notice title={tab === "screen" ? "Conflicting period columns" : "Conflicting period metrics"} tone="warn">
                                            {columnCollisions.map((collision) => {
                                                const [first, second] = collision.indices;

                                                const qualifier = collision.effectiveBasis ? ` (${basisLabels[collision.effectiveBasis]})` : "";

                                                return (
                                                    <p data-collision-ids={collision.ids.join(",")} key={collision.ids.join(",")}>
                                                        {`${tab === "screen" ? "Columns" : "Metrics"} ${first + 1} and ${second + 1} both request ${fieldLabel(collision.field)}${qualifier}. Change or remove one.`}
                                                    </p>
                                                );
                                            })}
                                        </Notice>
                                    )}
                                    {(incompatibleCols.length > 0 || incompatibleSort !== null) && (
                                        <Notice title="Incompatible selection for this basis or date" tone="warn">
                                            {incompatibleCols.map(issue => (
                                                <p data-incompatible-column-id={issue.id} key={issue.id}>
                                                    {`${tab === "screen" ? "Column" : "Metric"} ${issue.index + 1} (${fieldLabel(issue.field)}) ${incompatibilityText(issue.reason, issue.effectiveBasis)}`}
                                                </p>
                                            ))}
                                            {incompatibleSort
                                                ? (
                                                        <p data-incompatible-sort={incompatibleSort.field}>
                                                            {`Sort (${fieldLabel(incompatibleSort.field)}) ${incompatibilityText(incompatibleSort.reason, incompatibleSort.effectiveBasis)}`}
                                                        </p>
                                                    )
                                                : null}
                                        </Notice>
                                    )}
                                    {tab === "screen"
                                        ? (
                                                <div className="flex min-w-0 flex-col gap-3" ref={editorRef}>
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <SegmentedButtons
                                                            aria-label="Filter mode"
                                                            onChange={(nextMode) => {
                                                                if (nextMode === mode) return;

                                                                if (nextMode === "advanced") {
                                                                    editDraft(enterAdvancedMode(draft));

                                                                    return;
                                                                }

                                                                const simple = returnToSimpleMode(draft);

                                                                if (simple) editDraft(simple);
                                                                else setConfirmResetOpen(true);
                                                            }}
                                                            options={[
                                                                { label: "Simple", value: "simple" },
                                                                { label: "Advanced", value: "advanced" },
                                                            ]}
                                                            value={mode}
                                                        />
                                                        {mode === "advanced" && draft.where
                                                            ? (
                                                                    <span className="text-muted-foreground text-xs">
                                                                        {`${countGroupLeaves(draft.where)} / ${SCREEN_LIMITS.maxLeaves} filters · up to ${SCREEN_LIMITS.maxDepth} group levels`}
                                                                    </span>
                                                                )
                                                            : null}
                                                    </div>
                                                    <div className="flex flex-col gap-1">
                                                        <div aria-label="Screen presets" className="flex flex-wrap items-center gap-2" role="group">
                                                            {SCREEN_PRESETS.map((preset) => {
                                                                const missing = missingPresetFields(preset, catalog, asOf);

                                                                const missingWithoutDate = asOf ? missingPresetFields(preset, catalog) : missing;

                                                                const disabledTitle = missing.length === 0
                                                                    ? undefined
                                                                    : asOf && missingWithoutDate.length === 0
                                                                        ? `${missing.join(", ")} have no historical archive for as-of dates.`
                                                                        : `This API does not serve ${missing.join(", ")} yet.`;

                                                                return (
                                                                    <Button
                                                                        aria-describedby={disabledTitle ? `preset-note-${preset.id}` : undefined}
                                                                        className="h-auto max-w-full py-1.5 text-left whitespace-normal"
                                                                        disabled={missing.length > 0}
                                                                        key={preset.id}
                                                                        onClick={() => {
                                                                            const next = screenPresetDraft(preset, draft, catalog);

                                                                            if (next) editDraft({ ...next, filters: ensureFilterIds(next.filters) });
                                                                        }}
                                                                        title={disabledTitle}
                                                                        type="button"
                                                                        variant="outline"
                                                                    >
                                                                        {`${preset.label}: ${preset.description}`}
                                                                    </Button>
                                                                );
                                                            })}
                                                        </div>
                                                        {SCREEN_PRESETS.map((preset) => {
                                                            const missing = missingPresetFields(preset, catalog, asOf);

                                                            if (missing.length === 0) return null;

                                                            const missingWithoutDate = asOf ? missingPresetFields(preset, catalog) : missing;

                                                            const reason = asOf && missingWithoutDate.length === 0
                                                                ? `${preset.label} is unavailable for historical dates (${missing.join(", ")} lack archive history).`
                                                                : `${preset.label} is unavailable (${missing.join(", ")} not served by this API).`;

                                                            return (
                                                                <p className="text-muted-foreground text-xs" id={`preset-note-${preset.id}`} key={preset.id}>
                                                                    {reason}
                                                                </p>
                                                            );
                                                        })}
                                                    </div>
                                                    {mode === "advanced" && incompatibleLeaves.length > 0
                                                        ? (
                                                                <Notice title="Incompatible filters for this basis" tone="warn">
                                                                    {`Update or remove: ${incompatibleLeaves.map(issue => issue.path).join(", ")}.`}
                                                                </Notice>
                                                            )
                                                        : null}
                                                    {mode === "advanced" && draft.where
                                                        ? (
                                                                <ScreenGroupEditor
                                                                    group={draft.where}
                                                                    hasAvailableFields={catalog.some(field => !asOf || screenFieldHasHistory(field, asOf))}
                                                                    onAddFilter={(groupId) => {
                                                                        const next = defaultFilter();

                                                                        if (!next || !draft.where) return;

                                                                        const added = addLeafToGroup(draft.where, groupId, next);

                                                                        pendingFocusRef.current = { nodeId: added.leafId };

                                                                        editDraft({ ...draft, where: added.tree });
                                                                    }}
                                                                    onAddGroup={(groupId) => {
                                                                        if (!draft.where) return;

                                                                        const leaves = countGroupLeaves(draft.where);

                                                                        const seed = leaves < SCREEN_LIMITS.maxLeaves ? defaultFilter() ?? undefined : undefined;

                                                                        const added = addChildGroupToGroup(draft.where, groupId, "or", seed);

                                                                        pendingFocusRef.current = { nodeId: added.leafId ?? added.groupId };

                                                                        editDraft({ ...draft, where: added.tree });
                                                                    }}
                                                                    onCombinatorChange={(groupId: string, combinator: ScreenCombinator) => {
                                                                        if (!draft.where) return;

                                                                        editDraft({
                                                                            ...draft,
                                                                            where: updateGroupInTree(draft.where, groupId, group => ({ ...group, combinator })),
                                                                        });
                                                                    }}
                                                                    onRemoveNode={(parentGroupId, nodeId, childIndex) => {
                                                                        if (!draft.where) return;

                                                                        const parent = findGroupInTree(draft.where, parentGroupId);

                                                                        const sibling = parent?.children.at(childIndex + 1) ?? (childIndex > 0 ? parent?.children.at(childIndex - 1) : undefined);

                                                                        pendingFocusRef.current = sibling ? { nodeId: sibling.id } : { fallbackGroupId: parentGroupId };

                                                                        editDraft({ ...draft, where: removeNodeFromTree(draft.where, nodeId) });
                                                                    }}
                                                                    renderLeaf={(leaf, info) => {
                                                                        const issue = incompatibleById.get(leaf.id);

                                                                        return (
                                                                            <Condition
                                                                                asOf={asOf}
                                                                                catalog={catalog}
                                                                                defaultBasis={draft.basis}
                                                                                fieldLabel={fieldLabel}
                                                                                filter={leaf.filter}
                                                                                incompatiblePath={issue?.path}
                                                                                incompatibleReason={issue?.reason}
                                                                                index={info.index}
                                                                                label={info.label}
                                                                                onChange={(next) => {
                                                                                    if (!draft.where) return;

                                                                                    editDraft({ ...draft, where: updateLeafInTree(draft.where, leaf.id, next) });
                                                                                }}
                                                                                onRemove={info.onRemove}
                                                                                removeLabel={`Remove ${info.label}`}
                                                                            />
                                                                        );
                                                                    }}
                                                                    totalLeaves={countGroupLeaves(draft.where)}
                                                                />
                                                            )
                                                        : (
                                                                <>
                                                                    {draft.filters.map((filter, index) => {
                                                                        const key = filter.id ?? `filter-idx-${index}`;

                                                                        const issue = filter.id ? incompatibleById.get(filter.id) : undefined;

                                                                        return (
                                                                            <div className="min-w-0" data-screen-node-id={filter.id} key={key}>
                                                                                <Condition
                                                                                    asOf={asOf}
                                                                                    catalog={catalog}
                                                                                    defaultBasis={draft.basis}
                                                                                    fieldLabel={fieldLabel}
                                                                                    filter={filter}
                                                                                    incompatiblePath={issue?.path}
                                                                                    incompatibleReason={issue?.reason}
                                                                                    index={index}
                                                                                    onChange={next => editDraft({
                                                                                        ...draft,
                                                                                        filters: draft.filters.map((row, at) => at === index ? { ...next, id: row.id } : row),
                                                                                    })}
                                                                                    onRemove={() => {
                                                                                        const neighbor = draft.filters.at(index + 1) ?? (index > 0 ? draft.filters.at(index - 1) : undefined);

                                                                                        pendingFocusRef.current = neighbor?.id ? { nodeId: neighbor.id } : { simpleAddButton: true };

                                                                                        editDraft({ ...draft, filters: draft.filters.filter((_, at) => at !== index) });
                                                                                    }}
                                                                                />
                                                                            </div>
                                                                        );
                                                                    })}
                                                                    <div>
                                                                        <Button
                                                                            data-screen-simple-add=""
                                                                            disabled={draft.filters.length >= SCREEN_LIMITS.maxLeaves || !catalog.some(field => !asOf || screenFieldHasHistory(field, asOf))}
                                                                            onClick={() => {
                                                                                const next = defaultFilter();

                                                                                if (!next) return;

                                                                                const id = createScreenNodeId("filter");

                                                                                pendingFocusRef.current = { nodeId: id };

                                                                                editDraft({ ...draft, filters: [...draft.filters, { ...next, id }] });
                                                                            }}
                                                                            type="button"
                                                                            variant="outline"
                                                                        >
                                                                            Add filter
                                                                        </Button>
                                                                    </div>
                                                                </>
                                                            )}
                                                    <FilterBar label="Sorting and period age">
                                                        <FilterField label="Sort by">
                                                            {id => (
                                                                <DropdownSelect
                                                                    aria-label="Sort by"
                                                                    className="w-full"
                                                                    groups={fieldGroups(eligibleSortFields, fieldLabel)}
                                                                    id={id}
                                                                    onValueChange={(fieldKey) => {
                                                                        if (fieldKey === "cik") {
                                                                            editDraft({
                                                                                ...draft,
                                                                                sort: { direction: draft.sort.direction, field: "cik" },
                                                                            });

                                                                            return;
                                                                        }

                                                                        const chosen = eligibleSortFields.find(candidate => candidate.key === fieldKey);

                                                                        if (!chosen) return;

                                                                        const adjustedBasis = compatibleBasisForField(chosen, draft.sort.basis, draft.basis, sortFieldEntry);

                                                                        editDraft({
                                                                            ...draft,
                                                                            sort: {
                                                                                ...(adjustedBasis ? { basis: adjustedBasis } : {}),
                                                                                direction: draft.sort.direction,
                                                                                field: chosen.key,
                                                                            },
                                                                        });
                                                                    }}
                                                                    options={[
                                                                        { label: "CIK (default)", value: "cik" },
                                                                        ...(sortIsOffered ? [] : [{ ...unavailableFieldOption(draft.sort.field, fieldLabel), disabled: true }]),
                                                                    ]}
                                                                    searchable
                                                                    value={draft.sort.field}
                                                                />
                                                            )}
                                                        </FilterField>
                                                        {sortShowsPeriod && sortFieldEntry
                                                            ? (
                                                                    <FilterField label="Sort period">
                                                                        {id => (
                                                                            <DropdownSelect
                                                                                aria-label="Sort period"
                                                                                className="w-full"
                                                                                id={id}
                                                                                onValueChange={(choice: PeriodChoice) => editDraft({
                                                                                    ...draft,
                                                                                    sort: {
                                                                                        direction: draft.sort.direction,
                                                                                        field: draft.sort.field,
                                                                                        ...(choice === "default" ? {} : { basis: choice }),
                                                                                    },
                                                                                })}
                                                                                options={periodOptionsForField(sortFieldEntry, draft.basis, draft.sort.basis)}
                                                                                value={draft.sort.basis ?? "default"}
                                                                            />
                                                                        )}
                                                                    </FilterField>
                                                                )
                                                            : sortFixedTime && sortFieldEntry
                                                                ? (
                                                                        <FilterField label="Sort time basis">
                                                                            <div className="flex min-h-8 items-center gap-2 text-xs">
                                                                                <FixedTimeChoice
                                                                                    basis={draft.sort.basis}
                                                                                    defaultBasis={draft.basis}
                                                                                    field={sortFieldEntry}
                                                                                    name={fieldLabel(sortFieldEntry.key)}
                                                                                    onChange={basis => editDraft({ ...draft, sort: { ...draft.sort, basis } })}
                                                                                />
                                                                            </div>
                                                                        </FilterField>
                                                                    )
                                                                : null}
                                                        <FilterField label="Sort order">
                                                            <SegmentedButtons
                                                                aria-label="Sort order"
                                                                onChange={direction => editDraft({ ...draft, sort: { ...draft.sort, direction } })}
                                                                options={sortDirections}
                                                                value={draft.sort.direction}
                                                            />
                                                        </FilterField>
                                                        <FilterField label="Max period age (months)">
                                                            {id => (
                                                                <Input
                                                                    id={id}
                                                                    inputMode="numeric"
                                                                    min={1}
                                                                    onChange={(event) => {
                                                                        const parsed = Number(event.target.value);

                                                                        if (Number.isFinite(parsed)) {
                                                                            editDraft({ ...draft, maxPeriodAgeMonths: parsed });
                                                                        }
                                                                    }}
                                                                    type="number"
                                                                    value={draft.maxPeriodAgeMonths}
                                                                />
                                                            )}
                                                        </FilterField>
                                                        <FilterField label="Include delisted">
                                                            {id => (
                                                                <div className="flex min-h-8 items-center gap-2">
                                                                    <SwitchControl
                                                                        checked={draft.includeDelisted}
                                                                        id={id}
                                                                        label="Include delisted"
                                                                        onChange={includeDelisted => editDraft({ ...draft, includeDelisted })}
                                                                    />
                                                                    <span className="text-muted-foreground text-xs">
                                                                        {draft.includeDelisted ? "Included" : "Active only"}
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </FilterField>
                                                    </FilterBar>
                                                    <p className="text-muted-foreground text-xs">
                                                        Missing sort values always sort last. Max period age: Older periods are unavailable. A matching period can still keep the company in the results.
                                                    </p>
                                                    <ConfirmAction
                                                        confirmLabel="Reset to Simple"
                                                        destructive
                                                        effect="This expression contains Match any (OR) groups that cannot be represented in Simple mode. Switching will reset your filters instead of flattening OR groups."
                                                        onConfirm={() => {
                                                            setConfirmResetOpen(false);

                                                            editDraft(resetToSimpleMode(draft, catalog, initialDraft.filters));
                                                        }}
                                                        onOpenChange={setConfirmResetOpen}
                                                        open={confirmResetOpen}
                                                        title="Reset grouped filters?"
                                                    />
                                                </div>
                                            )
                                        : null}
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Button onClick={run} type="button">{tab === "screen" ? "Run screen" : "Run matrix"}</Button>
                                        {tab === "screen" && (
                                            <Button
                                                aria-expanded={codePanelOpen}
                                                onClick={() => setCodePanelOpen(open => !open)}
                                                type="button"
                                                variant="outline"
                                            >
                                                <Code2 aria-hidden className="size-4" />
                                                Use this in code
                                            </Button>
                                        )}
                                    </div>
                                    {tab === "screen" && codePanelOpen && (() => {
                                        const compiled = buildScreenBody(draft, catalog);

                                        const activeBody = compiled.ok
                                            ? compiled.value
                                            : selection?.operation === "screenCompanies"
                                                ? selection.body
                                                : null;

                                        const curlText = activeBody ? screenCurlSnippet(activeBody, apiBaseUrl) : null;

                                        const sdkText = activeBody ? screenPythonSdkSnippet(activeBody) : null;

                                        const bulkLine = bulkMetricsLoadSnippet(draft.columns, {
                                            asOf,
                                            basis: draft.basis,
                                            includeDelisted: draft.includeDelisted,
                                        });

                                        const bulkEstimate = estimateMetricsCredits(
                                            DEFAULT_METRICS_ESTIMATE_ROWS,
                                            draft.columns.length > 0 ? draft.columns.length : Math.max(1, catalog.length),
                                        );

                                        const prefillSearch = bulkExportsPrefillSearch(draft.columns, {
                                            asOf,
                                            basis: draft.basis,
                                            includeDelisted: draft.includeDelisted,
                                        });

                                        return (
                                            <div data-testid="screen-code-panel">
                                                <Section
                                                    aria-label="Use this in code"
                                                    description={(
                                                        <>
                                                            {"Use POST /v1/screen for a few conditions and a sort; use a bulk metrics file for your own formulas, rankings over all companies, or backtests. "}
                                                            <a className="text-primary underline-offset-4 hover:underline" href={OWN_SCREENER_GUIDE_URL} rel="noreferrer" target="_blank">
                                                                Build your own screener
                                                            </a>
                                                        </>
                                                    )}
                                                    title="Use this in code"
                                                >
                                                    <div className="flex flex-col gap-4 text-sm">
                                                        {curlText && sdkText
                                                            ? (
                                                                    <>
                                                                        <div className="flex flex-col gap-1.5">
                                                                            <div className="flex items-center justify-between gap-2">
                                                                                <span className="font-medium">POST /v1/screen (curl)</span>
                                                                                <CopyButton label="Copy curl snippet" value={curlText} />
                                                                            </div>
                                                                            <pre className="bg-muted overflow-x-auto rounded-md border p-3 font-mono text-xs">{curlText}</pre>
                                                                        </div>
                                                                        <div className="flex flex-col gap-1.5">
                                                                            <div className="flex items-center justify-between gap-2">
                                                                                <span className="font-medium">POST /v1/screen (Python SDK)</span>
                                                                                <CopyButton label="Copy SDK snippet" value={sdkText} />
                                                                            </div>
                                                                            <pre className="bg-muted overflow-x-auto rounded-md border p-3 font-mono text-xs">{sdkText}</pre>
                                                                        </div>
                                                                    </>
                                                                )
                                                            : (
                                                                    <p className="text-muted-foreground text-xs">
                                                                        {compiled.ok ? "" : `Fix the screen form to generate the POST /v1/screen snippet: ${compiled.message}`}
                                                                    </p>
                                                                )}

                                                        <div className="flex flex-col gap-2 border-t pt-3">
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="font-medium">All companies as a file</span>
                                                                <CopyButton label="Copy load_bulk snippet" value={bulkLine} />
                                                            </div>
                                                            <pre className="bg-muted overflow-x-auto rounded-md border p-3 font-mono text-xs">{bulkLine}</pre>
                                                            <p className="text-muted-foreground text-xs">
                                                                {bulkEstimate !== null
                                                                    ? `Estimated cost: ~${formatCredits(bulkEstimate)} (estimate for a full file). The file exports all companies for these columns and does not apply your screen filter conditions — filter the file in your own code.`
                                                                    : "The file exports all companies for these columns and does not apply your screen filter conditions — filter the file in your own code."}
                                                            </p>
                                                            {onOpenExports && (
                                                                <div>
                                                                    <Button onClick={() => onOpenExports(prefillSearch)} size="sm" type="button" variant="outline">
                                                                        Open in Exports
                                                                    </Button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </Section>
                                            </div>
                                        );
                                    })()}
                                    {formError ? <p role="alert">{formError}</p> : null}
                                    {hasUnappliedChanges
                                        ? (
                                                <Notice title="Unapplied changes">
                                                    Results below still show the last applied screen. Run screen to apply your edits.
                                                </Notice>
                                            )
                                        : null}
                                    {page
                                        ? (
                                                <>
                                                    {page.asOf
                                                        ? (
                                                                <Notice badge="Point in time" title={`As filed on or before ${formatDay(page.asOf)} (New York)`}>
                                                                    <div className="flex flex-wrap items-center gap-3">
                                                                        <span>Historical results use information known by the end of this New York date from the retained company archive. Archive coverage may be incomplete and does not guarantee complete historical constituents. Identity is current unless marked as filed.</span>
                                                                        {asOf
                                                                            ? <Button onClick={() => changeDate()} size="sm" type="button" variant="outline">Back to current</Button>
                                                                            : null}
                                                                    </div>
                                                                </Notice>
                                                            )
                                                        : null}
                                                    {page.asOf && coverage && coverage.state !== "complete"
                                                        ? (
                                                                <Notice title={coverage.state === "pending" ? "Historical coverage is pending" : "Historical coverage is incomplete"} tone="warn">
                                                                    {leftOutText(coverage.left_out) ?? "Some companies or periods are missing from the archived coverage."}
                                                                </Notice>
                                                            )
                                                        : null}
                                                    {restartedKey === page.key ? <Notice title="The data was refreshed while paging. The results restarted at page 1." /> : null}
                                                    <DataTable
                                                        columns={resultColumns(selected, catalog, companyLink, fieldLabel, {
                                                            asOf: page.asOf,
                                                            includeName,
                                                            isMatrix: selection?.operation === "listMetricsMatrix",
                                                            maxAgeMonths: appliedMaxAge,
                                                            mixedBases,
                                                            submittedBasis,
                                                        })}
                                                        emptyIsGenuine={!coverage || coverage.state === "complete"}
                                                        emptyText="No companies match this request."
                                                        errorState={result.isError ? failure(result.error, () => void result.refetch()) : null}
                                                        exportConfig={page.asOf
                                                            ? {
                                                                    columns: buildScreenExportColumns(selected, catalog, {
                                                                        asOf: page.asOf,
                                                                        includeName,
                                                                        mixedBases,
                                                                    }),
                                                                    dataset: tab,
                                                                    scope: "companies",
                                                                    selection: { as_of: page.asOf },
                                                                }
                                                            : undefined}
                                                        isLoading={result.isLoading}
                                                        rows={rows}
                                                        toolbarMeta={<QualityLegend flags={visibleQualityFlags} />}
                                                    />
                                                    {missingCells.value || missingCells.identity
                                                        ? (
                                                                <p className="text-muted-foreground text-xs">
                                                                    {`${DASH} means: ${[missingCells.value ? MISSING_VALUE : null, missingCells.identity ? `${MISSING_IDENTITY} (company details)` : null].filter(Boolean).join("; ")}.`}
                                                                </p>
                                                            )
                                                        : null}
                                                    <KeysetPagerNav
                                                        hasNext={nextCursor !== null && !page.pager.stack.includes(nextCursor)}
                                                        isFetching={result.isFetching}
                                                        label="Company result pages"
                                                        onNext={() => setPager(advanceScreenPage(page.pager, page, nextCursor))}
                                                        onPrevious={() => setPager(previousPage(page.pager))}
                                                        page={pageNumber(page.pager)}
                                                    />
                                                </>
                                            )
                                        : null}
                                </>
                            )
                        : null}
                </TabsContent>
            </Tabs>
        </section>
    );
}
