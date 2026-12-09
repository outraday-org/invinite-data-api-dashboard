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
import { fromSerialized } from "@/lib/api/errors";
import { matchesPointInTime, requireHistoricalEcho } from "@/lib/api/financial-history";
import { DASH, formatDay, formatNumber } from "@/lib/format";
import { pageNumber, previousPage } from "@/lib/keyset-pager";
import { screenFieldName } from "@/lib/screen/screen-field-names";
import { advanceScreenPage, buildScreenBody, buildScreenMatrixQuery, editScreenFilter, loadScreenFields, screenDraftForBasis, screenFieldChoices, screenFilterInput, screenPage } from "@/lib/screen/screen-state";

export type ScreenTab = "catalog" | "matrix" | "screen";
type Selection = Parameters<typeof screenPage>[0];
type Company = { cik: string; ticker: null | string };
type ResultRow = {
    basis: ScreenBasis;
    company: Company;
    currency: null | string;
    identity_as_of?: ScreenCompaniesResponse["data"][number]["identity_as_of"];
    period_end: null | string;
    values: Record<string, number | undefined>;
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
    const counts = new Map<string, number>();

    for (const { key } of catalog) {
        const name = screenFieldName(key);

        counts.set(name, (counts.get(name) ?? 0) + 1);
    }

    return (key) => {
        const name = screenFieldName(key);

        return (counts.get(name) ?? 0) > 1 ? `${name} (${key})` : name;
    };
}

const fieldOption = (key: string, label: FieldLabel) => ({ label: label(key), value: key });

const unavailableFieldOption = (key: string, label: FieldLabel) => ({ label: `${label(key)} (unavailable for this basis)`, value: key });

const catalogColumns: Array<ColumnDef<ScreenField>> = [
    {
        accessorKey: "key",
        cell: ({ row }) => <span className="block w-36 font-mono text-xs wrap-break-word whitespace-normal sm:w-72 lg:w-96">{row.original.key}</span>,
        header: "Field",
    },
    {
        cell: ({ row }) => <span className="block min-w-36 max-w-64 whitespace-normal">{screenFieldName(row.original.key)}</span>,
        header: "Name",
        id: "name",
    },
    { accessorKey: "kind", header: "Kind" },
    { cell: ({ row }) => row.original.unit ?? DASH, header: "Unit", id: "unit" },
    { cell: ({ row }) => row.original.supported_bases.join(", "), header: "Bases", id: "bases" },
    { cell: ({ row }) => row.original.operators.map(op => operatorNames[op]).join(", "), header: "Operators", id: "operators" },
    { cell: ({ row }) => row.original.time_basis?.replaceAll("_", " ") ?? DASH, header: "Time basis", id: "time_basis" },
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

    const options = fields.map(({ key }) => fieldOption(key, fieldLabel));

    const fieldOptions = field
        ? options
        : [
                { ...unavailableFieldOption(filter.field, fieldLabel), disabled: true },
                ...options,
            ];

    const input = field ? screenFilterInput(field, filter.operator) : null;

    const list = input === "number-list" || input === "text-list";

    const edit = (nextField: ScreenField, operator: ScreenOperator) => {
        const next = editScreenFilter(filter, nextField, operator);

        if (next) onChange(next);
    };

    return (
        <FilterBar label={label}>
            <FilterField label={`${label} field`}>
                {id => (
                    <DropdownSelect
                        aria-label={`${label} field`}
                        className="w-full"
                        id={id}
                        onValueChange={(key) => {
                            const chosen = fields.find(candidate => candidate.key === key);

                            if (chosen?.operators[0]) edit(chosen, chosen.operators[0]);
                        }}
                        options={fieldOptions}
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
                                {id => <Input id={id} inputMode="decimal" onChange={event => onChange({ ...filter, values: [event.target.value, filter.values[1] ?? ""] })} value={filter.values[0] ?? ""} />}
                            </FilterField>
                            <FilterField label={`${label} maximum`}>
                                {id => <Input id={id} inputMode="decimal" onChange={event => onChange({ ...filter, values: [filter.values[0] ?? "", event.target.value] })} value={filter.values[1] ?? ""} />}
                            </FilterField>
                        </>
                    )
                : input && input !== "none"
                    ? (
                            <FilterField label={`${label} ${list ? "values (comma separated)" : "value"}`}>
                                {id => (
                                    <Input
                                        id={id}
                                        inputMode={input === "number" ? "decimal" : "text"}
                                        onChange={event => onChange({ ...filter, values: list ? event.target.value.split(",") : [event.target.value] })}
                                        value={list ? filter.values.join(",") : filter.values[0] ?? ""}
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
            const unit = catalog.find(field => field.key === key)?.unit;

            const label = fieldLabel(key);

            return {
                cell: ({ row }) => formatNumber(row.original.values[key]),
                header: unit ? `${label} (${unit})` : label,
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

    const [companies, setCompanies] = useState(initialCompanies);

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
        ...choices.columns.map(({ key }) => fieldOption(key, fieldLabel)),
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
            const next = buildScreenMatrixQuery(draft.basis, companies.split(","), matrixMetrics, catalog, asOf);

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
                                                    <FilterField label="Companies (comma separated)">
                                                        {id => (
                                                            <Input
                                                                id={id}
                                                                onChange={(event) => {
                                                                    setCompanies(event.target.value);

                                                                    resetResults();
                                                                }}
                                                                value={companies}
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
