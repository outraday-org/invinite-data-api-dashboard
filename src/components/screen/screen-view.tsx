/** Screen, Matrix and field catalog using the account-scoped server adapter. */
import type { ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { PointInTime } from "@/lib/api/financial-history";
import type { ScreenCompaniesResponse } from "@/lib/api/types";
import type { KeysetPager } from "@/lib/keyset-pager";
import type { ScreenBasis, ScreenDraft, ScreenField, ScreenFilterDraft, ScreenOperator } from "@/lib/screen/screen-state";

import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { DateInput } from "@/components/ui/date-input";
import { DropdownMultiSelect, DropdownSelect } from "@/components/ui/dropdown-select";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { Input } from "@/components/ui/input";
import { KeysetPagerNav } from "@/components/ui/keyset-pager";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { RequestErrorState } from "@/components/ui/request-error-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TokenInput } from "@/components/ui/token-input";
import { fromSerialized } from "@/lib/api/errors";
import { matchesPointInTime, requireHistoricalEcho } from "@/lib/api/financial-history";
import { DASH, formatDay, formatNumber } from "@/lib/format";
import { pageNumber, previousPage } from "@/lib/keyset-pager";
import { screenFieldName } from "@/lib/screen/screen-field-names";
import { advanceScreenPage, buildScreenBody, buildScreenMatrixQuery, editScreenFilter, groupScreenFields, loadScreenFields, missingPresetFields, SCREEN_PRESETS, screenDraftForBasis, screenFieldChoices, screenFieldGroup, screenFilterInput, screenPage, screenPresetDraft, timeBasisName, VALUE_FLAGS } from "@/lib/screen/screen-state";

export type ScreenTab = "catalog" | "matrix" | "screen";
type Selection = Parameters<typeof screenPage>[0];
type Company = { cik: string; ticker: null | string };
type ResultRow = {
    basis: ScreenBasis;
    company: Company;
    currency: null | string;
    identity_as_of?: ScreenCompaniesResponse["data"][number]["identity_as_of"];
    period_end: null | string;
    /** Per-value markers by field key (`class_a`, `provisional_close`), copied from the API row. */
    value_flags?: Record<string, ReadonlyArray<string>>;
    values: Record<string, number | undefined>;
    /** Typed identity properties of the row (`sector`, `country_code`, `is_spac`, `list_date` …). */
    [property: string]: unknown;
};
type ScreenResult = {
    data: Array<ResultRow>;
    meta?: {
        coverage?: { state: string };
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

/** The label with the key as secondary text, and the kind's group for the pickers. */
const fieldOption = (field: ScreenField, label: FieldLabel) => ({
    detail: field.key,
    group: screenFieldGroup(field.kind),
    label: label(field.key),
    value: field.key,
});

/** A kept selection the catalog no longer offers: named and removable, never offered as a new choice. */
const unavailableFieldOption = (key: string, label: FieldLabel) => ({ label: `${label(key)} (unavailable for this basis)`, value: key });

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
    { cell: ({ row }) => row.original.supported_bases.join(", "), header: "Bases", id: "bases" },
    { cell: ({ row }) => row.original.operators.map(op => operatorNames[op]).join(", "), header: "Operators", id: "operators" },
    { cell: ({ row }) => timeBasisName(row.original.time_basis) ?? DASH, header: "Time basis", id: "time_basis" },
    {
        cell: ({ row }) => <span className="block min-w-36 max-w-64 whitespace-normal">{row.original.coverage_note ?? DASH}</span>,
        header: "Coverage",
        id: "coverage_note",
    },
];

function Condition({
    fieldLabel, fields, filter, index, onChange, onRemove,
}: {
    fieldLabel: FieldLabel;
    fields: ReadonlyArray<ScreenField>;
    filter: ScreenFilterDraft;
    index: number;
    onChange: (next: ScreenFilterDraft) => void;
    onRemove: () => void;
}) {
    const label = `Filter ${index + 1}`;

    const field = fields.find(candidate => candidate.key === filter.field);

    const groups = fieldGroups(fields, fieldLabel);

    const unavailable = field ? [] : [{ ...unavailableFieldOption(filter.field, fieldLabel), disabled: true }];

    const input = field ? screenFilterInput(field, filter.operator) : null;

    const edit = (nextField: ScreenField, operator: ScreenOperator) => {
        const next = editScreenFilter(filter, nextField, operator);

        if (next) onChange(next);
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
                            const chosen = fields.find(candidate => candidate.key === key);

                            if (chosen?.operators[0]) edit(chosen, chosen.operators[0]);
                        }}
                        options={unavailable}
                        searchable
                        value={filter.field}
                    />
                )}
            </FilterField>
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
                                {id => <Input id={id} inputMode="decimal" onChange={event => bound(0, event.target.value)} value={filter.values[0] ?? ""} />}
                            </FilterField>
                            <FilterField label={`${label} maximum`}>
                                {id => <Input id={id} inputMode="decimal" onChange={event => bound(1, event.target.value)} value={filter.values[1] ?? ""} />}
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
            {field && confirmedYearFields.has(field.key) && field.operators.includes("gte")
                ? (
                        <div className="col-span-full flex flex-wrap items-center gap-2">
                            {yearShortcuts.map(years => (
                                <Button
                                    key={years}
                                    onClick={() => onChange({ field: field.key, operator: "gte", values: [String(years)] })}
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
            <FilterBar.Trailing>
                <Button onClick={onRemove} type="button" variant="outline">{`Remove filter ${index + 1}`}</Button>
            </FilterBar.Trailing>
        </FilterBar>
    );
}

/** One result value of its field's own type, with the API's per-value markers as badges. */
function ResultValue({ field, fieldKey, row }: { field: ScreenField | undefined; fieldKey: string; row: ResultRow }) {
    const raw = field && field.value_type !== "number" ? row[fieldKey] : row.values[fieldKey];

    const text = raw === null || raw === undefined
        ? DASH
        : typeof raw === "number"
            ? formatNumber(raw)
            : typeof raw === "boolean"
                ? raw ? "Yes" : "No"
                : typeof raw === "string"
                    ? field?.value_type === "date" ? formatDay(raw) : raw
                    : DASH;

    const flags = text === DASH ? [] : row.value_flags?.[fieldKey] ?? [];

    return (
        <span className="inline-flex items-center gap-1.5">
            <span>{text}</span>
            {flags.map((flag) => {
                const known = Object.hasOwn(VALUE_FLAGS, flag) ? VALUE_FLAGS[flag as keyof typeof VALUE_FLAGS] : undefined;

                return (
                    <span
                        className="bg-muted text-muted-foreground inline-flex h-5 items-center rounded-full border px-1.5 text-xs"
                        data-flag={flag}
                        key={flag}
                        title={known?.tooltip ?? flag}
                    >
                        {known?.label ?? flag}
                    </span>
                );
            })}
        </span>
    );
}

function resultColumns(
    selected: ReadonlyArray<string>,
    catalog: ReadonlyArray<ScreenField>,
    companyLink: (company: Company) => ReactNode,
    fieldLabel: FieldLabel,
    historical: boolean,
): Array<ColumnDef<ResultRow>> {
    return [
        { cell: ({ row }) => companyLink(row.original.company), header: "Company", id: "company" },
        { cell: ({ row }) => formatDay(row.original.period_end), header: "Period end", id: "period_end" },
        { accessorKey: "basis", header: "Basis" },
        ...(historical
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
        ...selected.map<ColumnDef<ResultRow>>((key) => {
            const field = catalog.find(candidate => candidate.key === key);

            const label = fieldLabel(key);

            return {
                cell: ({ row }) => <ResultValue field={field} fieldKey={key} row={row.original} />,
                header: field?.unit ? `${label} (${field.unit})` : label,
                id: key,
            };
        }),
    ];
}

export function ScreenView({
    accountRevision = 0, adapter, asOf: routeAsOf, companyLink, initialCompanies = "", initialDraft, initialTab = "screen",
    onAsOfChange, onTabChange, pageSize = 20, tab: routeTab,
}: {
    adapter: ScreenAdapter;
    companyLink: (company: Company) => ReactNode;
    initialDraft: ScreenDraft;
    initialCompanies?: string;
    initialTab?: ScreenTab;
    asOf?: string;
    onAsOfChange?: (day: string | undefined) => void;
    onTabChange?: (tab: ScreenTab) => void;
    tab?: ScreenTab;
    pageSize?: number;
    accountRevision?: number;
}) {
    const [localTab, setLocalTab] = useState<ScreenTab>(initialTab);

    const tab = routeTab ?? localTab;

    const [draft, setDraft] = useState(() => onAsOfChange ? { ...initialDraft, asOf: routeAsOf } : initialDraft);

    const asOf = draft.asOf;

    const [companies, setCompanies] = useState<Array<string>>(() => initialCompanies.split(",").map(company => company.trim()).filter(Boolean));

    const [matrixMetrics, setMatrixMetrics] = useState(initialDraft.columns);

    const [selection, setSelection] = useState<Selection>();

    const [pager, setPager] = useState<KeysetPager>();

    const [formError, setFormError] = useState<string>();

    const [restartedKey, setRestartedKey] = useState<string>();

    const queryClient = useQueryClient();

    const [previousView, setPreviousView] = useState({ asOf: routeAsOf, tab });

    if (previousView.tab !== tab || previousView.asOf !== routeAsOf) {
        setPreviousView({ asOf: routeAsOf, tab });

        const externalDateChange = onAsOfChange && previousView.asOf !== routeAsOf && asOf !== routeAsOf;

        if (externalDateChange) setDraft({ ...draft, asOf: routeAsOf });

        if (externalDateChange || previousView.tab !== tab) {
            setSelection(undefined);

            setPager(undefined);

            setFormError(undefined);
        }
    }

    const catalogQuery = useQuery({
        queryFn: () => loadScreenFields(adapter.catalog),
        queryKey: ["screen-field-catalog", accountRevision],
        retry: false,
        staleTime: Infinity,
    });

    const catalog = catalogQuery.data ?? [];

    const choices = screenFieldChoices(catalog, draft.basis);

    const fieldLabel = screenFieldLabels(catalog);

    const pickedColumns = tab === "screen" ? draft.columns : matrixMetrics;

    // Keep unavailable selections named and removable without offering them as new choices.
    const columnOptions = [
        ...groupScreenFields(choices.columns).map(field => fieldOption(field, fieldLabel)),
        ...pickedColumns.filter(key => !choices.columns.some(field => field.key === key))
            .map(key => unavailableFieldOption(key, fieldLabel)),
    ];

    const page = selection ? screenPage(selection, pageSize, accountRevision, pager) : null;

    const result = useQuery({
        enabled: page !== null,
        queryFn: async () => {
            if (!page) throw new Error("Select a Screen or Matrix request.");

            let answer: Awaited<ReturnType<typeof adapter.request>>;

            try {
                answer = await adapter.request(page.request);
            }
            catch (error) {
                // A cursor expires when the paged rows change: drop the cached first page and read it again.
                if (page.cursor !== null && fromSerialized(error)?.code === "cursor_mismatch") {
                    queryClient.removeQueries({ exact: true, queryKey: ["screen-request", page.queryKey[0], page.key, null] });

                    setPager(current => current?.key === page.key ? undefined : current);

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
        setRestartedKey(undefined);

        setSelection(undefined);

        setPager(undefined);

        setFormError(undefined);
    };

    const editDraft = (next: ScreenDraft) => {
        setDraft(next);

        resetResults();
    };

    const changeBasis = (basis: ScreenBasis) => {
        const fields = screenFieldChoices(catalog, basis).columns;

        setMatrixMetrics(previous => previous.filter(key => fields.some(field => field.key === key)));

        editDraft(screenDraftForBasis(draft, basis, catalog));
    };

    const run = () => {
        const commit = (next: Selection) => {
            if (page?.cursor === null && page.key === screenPage(next, pageSize, accountRevision).key) {
                void result.refetch();

                return;
            }

            resetResults();

            setSelection(next);
        };

        const refuse = (message: string) => {
            resetResults();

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

    const failure = (error: unknown) => (
        <RequestErrorState
            error={fromSerialized(error) ?? error}
            notFound={{ title: "No coverage for these companies" }}
            tier={{ title: "Screen and Matrix require PRO" }}
            title="Screen request failed"
        />
    );

    const selected = selection?.operation === "screenCompanies" ? selection.body.columns : selection?.query.metrics.split(",") ?? [];

    const nextCursor = result.data?.next_cursor ?? null;

    const coverage = result.data?.meta?.coverage;

    const changeDate = (day?: string) => {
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
                    {catalogQuery.isError ? failure(catalogQuery.error) : null}
                    {catalogQuery.isLoading ? <p role="status">Loading Screen fields…</p> : null}
                    {catalogQuery.isSuccess && tab === "catalog"
                        ? (
                                <DataTable columns={catalogColumns} emptyText="No Screen fields available." getRowId={field => field.key} isLoading={false} rows={catalog} />
                            )
                        : null}
                    {catalogQuery.isSuccess && tab !== "catalog"
                        ? (
                                <>
                                    <FilterBar activeCount={asOf ? 1 : 0} onReset={() => changeDate()}>
                                        <FilterField label="Basis">
                                            {id => <FilterSelect aria-label="Basis" className="w-full" id={id} onValueChange={changeBasis} options={bases} value={draft.basis} />}
                                        </FilterField>
                                        <FilterField label="As of">
                                            {id => <DateInput className="w-full" id={id} onValueCommit={value => changeDate(value || undefined)} title="As filed on or before this New York day" value={asOf ?? ""} />}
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
                                        <FilterField label={tab === "screen" ? "Columns" : "Metrics"}>
                                            {id => (
                                                <DropdownMultiSelect
                                                    aria-label={tab === "screen" ? "Columns" : "Metrics"}
                                                    className="w-full"
                                                    id={id}
                                                    onValueChange={(keys) => {
                                                        if (tab === "screen") editDraft({ ...draft, columns: keys });
                                                        else {
                                                            setMatrixMetrics(keys);

                                                            resetResults();
                                                        }
                                                    }}
                                                    options={columnOptions}
                                                    placeholder={tab === "screen" ? "Choose columns" : "Choose metrics"}
                                                    searchable
                                                    value={pickedColumns}
                                                />
                                            )}
                                        </FilterField>
                                    </FilterBar>
                                    {asOf && (
                                        <Notice badge="Point in time" title={`As filed on or before ${formatDay(asOf)} (New York)`}>
                                            <div className="flex flex-wrap items-center gap-3">
                                                <span>Historical values use the retained company roster. Identity is current unless marked as filed.</span>
                                                <Button onClick={() => changeDate()} size="sm" type="button" variant="outline">Back to current</Button>
                                            </div>
                                        </Notice>
                                    )}
                                    {asOf && coverage && coverage.state !== "complete" && (
                                        <Notice title={coverage.state === "pending" ? "Historical coverage is pending" : "Historical coverage is incomplete"} tone="warn">
                                            Some companies or periods are missing from the archived coverage.
                                        </Notice>
                                    )}
                                    {tab === "screen"
                                        ? (
                                                <>
                                                    <div aria-label="Screen presets" className="flex flex-wrap items-center gap-2" role="group">
                                                        {SCREEN_PRESETS.map((preset) => {
                                                            const missing = missingPresetFields(preset, catalog);

                                                            return (
                                                                <Button
                                                                    disabled={missing.length > 0}
                                                                    key={preset.id}
                                                                    onClick={() => {
                                                                        const next = screenPresetDraft(preset, draft, catalog);

                                                                        if (next) editDraft(next);
                                                                    }}
                                                                    title={missing.length > 0 ? `This API does not serve ${missing.join(", ")} yet.` : undefined}
                                                                    type="button"
                                                                    variant="outline"
                                                                >
                                                                    {`${preset.label}: ${preset.description}`}
                                                                </Button>
                                                            );
                                                        })}
                                                    </div>
                                                    {draft.filters.map((filter, index) => (
                                                        <Condition
                                                            fieldLabel={fieldLabel}
                                                            fields={choices.filters}
                                                            filter={filter}
                                                            index={index}
                                                            key={index}
                                                            onChange={next => editDraft({ ...draft, filters: draft.filters.map((row, at) => at === index ? next : row) })}
                                                            onRemove={() => editDraft({ ...draft, filters: draft.filters.filter((_, at) => at !== index) })}
                                                        />
                                                    ))}
                                                    <Button
                                                        disabled={draft.filters.length >= 20 || choices.filters.length === 0}
                                                        onClick={() => {
                                                            const field = choices.filters[0];

                                                            if (field.operators[0]) {
                                                                const next = editScreenFilter(null, field, field.operators[0]);

                                                                if (next) editDraft({ ...draft, filters: [...draft.filters, next] });
                                                            }
                                                        }}
                                                        type="button"
                                                        variant="outline"
                                                    >
                                                        Add filter
                                                    </Button>
                                                </>
                                            )
                                        : null}
                                    <div><Button onClick={run} type="button">{tab === "screen" ? "Run screen" : "Run matrix"}</Button></div>
                                    {formError ? <p role="alert">{formError}</p> : null}
                                    {page
                                        ? (
                                                <>
                                                    {restartedKey === page.key ? <Notice title="The data was refreshed while paging. The results restarted at page 1." /> : null}
                                                    <DataTable
                                                        columns={resultColumns(selected, catalog, companyLink, fieldLabel, Boolean(page.asOf))}
                                                        emptyIsGenuine={!coverage || coverage.state === "complete"}
                                                        emptyText="No companies match this request."
                                                        errorState={result.isError ? failure(result.error) : null}
                                                        exportConfig={page.asOf ? { dataset: tab, scope: "companies", selection: { as_of: page.asOf } } : undefined}
                                                        getRowId={row => row.company.cik}
                                                        isLoading={result.isLoading}
                                                        rows={result.data?.data ?? []}
                                                    />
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
