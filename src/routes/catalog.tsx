import type { ColumnDef } from "@tanstack/react-table";

import { createFileRoute, Link } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import * as React from "react";
import { z } from "zod";

import type { OperationId } from "@/lib/api/operations.gen";
import type {
    StatementType,
    V2AlertTypeCatalogEntry,
    V2DividendTypeCatalogEntry,
    V2DocumentKindCatalogEntry,
    V2EventTypeCatalogEntry,
    V2ExchangeCatalogEntry,
    V2FilingItemCatalogEntry,
    V2FormCatalogEntry,
    V2HaltReasonCatalogEntry,
    V2InsiderTransactionCodeCatalogEntry,
    V2KpiCatalogEntry,
    V2MappingRule,
    V2MetricCatalogEntry,
    V2NewsKindCatalogEntry,
    V2SectionCatalogEntry,
    V2SectorCatalogEntry,
} from "@/lib/api/types";
import type { CatalogTab } from "@/lib/reference/catalog";

import { MacroCatalog } from "@/components/macro/macro-catalog";
import { DebouncedInput } from "@/components/navigation/debounced-input";
import {
    ALERT_TYPE_CATALOG_COLUMNS,
    DIVIDEND_TYPE_CATALOG_COLUMNS,
    FILING_ITEM_CATALOG_COLUMNS,
    HALT_REASON_CATALOG_COLUMNS,
    INSIDER_TRANSACTION_CODE_CATALOG_COLUMNS,
    NEWS_KIND_CATALOG_COLUMNS,
} from "@/components/reference/alert-catalog-columns";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NEWS_CATALOG_GROUPS } from "@/lib/api/operations.gen";
import {
    useAlertTypeCatalogInfinite,
    useDividendTypeCatalogInfinite,
    useDocumentKindCatalogInfinite,
    useEventTypeCatalogInfinite,
    useExchangeCatalogInfinite,
    useFilingItemCatalogInfinite,
    useFormCatalogInfinite,
    useHaltReasonCatalogInfinite,
    useInsiderTransactionCodeCatalogInfinite,
    useKpiCatalogInfinite,
    useMappingRulesInfinite,
    useMetricCatalogInfinite,
    useNewsKindCatalogInfinite,
    useSectionCatalogInfinite,
    useSectorCatalogInfinite,
} from "@/lib/api/queries";
import { useAutoLoadPages } from "@/lib/api/use-auto-load-pages";
import { EXTRACTION_PERIOD_KIND_LABELS, kpiUnitLabel } from "@/lib/earnings/extraction";
import { formatNumber } from "@/lib/format";
import { isRecord } from "@/lib/guards";
import { ROW_ACTION_REVEAL_CLASS, titleHead, WRAPPING_TABS_LIST_CLASS } from "@/lib/layout";
import {
    CATALOG_TAB_LABELS,
    CATALOG_TABS,
    filterCatalogRows,
    mappingRuleView,
    STATEMENT_LABELS,
    statementLabel,
    unitLabel,
} from "@/lib/reference/catalog";
import { knownMetricName } from "@/lib/screen/screen-field-names";
import { IN_PLACE, optionalEnum, optionalText } from "@/lib/url-state";
import { cn } from "@/lib/utils";

const STATEMENTS = ["income-statement", "balance-sheet", "cash-flow"] as const satisfies ReadonlyArray<StatementType>;

/**
 * `?tab=` (absent = metrics), `?q=` (the text filter over the loaded rows), `?statement=` (metrics, mapping rules),
 * `?form=` (sections), `?metric=` (mapping rules: one metric's rules) — those three are API parameters — and `?sector=`
 * (sectors: one sector's industries; KPIs: one KPI catalog sector — both filtered in the page).
 */
/** An invalid group must not canonicalize to a queryless redirect that the host can repopulate. */
function canonicalCatalogSearch(input: unknown) {
    if (!isRecord(input) || input.group === undefined) return input;

    const validGroup = NEWS_CATALOG_GROUPS.some(group => group === input.group);

    const validTab = CATALOG_TABS.some(tab => tab === input.tab);

    return !validGroup && !validTab ? { ...input, tab: CATALOG_TABS[0] } : input;
}

const catalogSearchObjectSchema = z.object({
    form: z.string().trim().regex(/^[A-Z0-9][A-Z0-9 /-]{0,19}$/i).optional().catch(undefined),
    group: optionalEnum(NEWS_CATALOG_GROUPS),
    metric: z.string().trim().regex(/^[a-z0-9_]{1,120}$/).optional().catch(undefined),
    q: optionalText(120),
    sector: optionalText(120),
    statement: optionalEnum(STATEMENTS),
    tab: optionalEnum(CATALOG_TABS),
});

// Retain the original typed search-input shape for links while the parser still guards raw unknown values.
export const catalogSearchSchema = z.preprocess(
    (input: z.input<typeof catalogSearchObjectSchema>) => canonicalCatalogSearch(input),
    catalogSearchObjectSchema,
);

export type CatalogSearch = z.infer<typeof catalogSearchSchema>;

export const Route = createFileRoute("/catalog")({
    component: CatalogPage,
    head: () => titleHead("Catalog"),
    validateSearch: catalogSearchSchema,
});

const ALL = "all";

const STATEMENT_OPTIONS = [
    { label: "Every statement", value: ALL },
    ...STATEMENTS.map(statement => ({ label: STATEMENT_LABELS[statement], value: statement })),
] satisfies Array<{ label: string; value: StatementType | typeof ALL }>;

const TAB_OPTIONS = CATALOG_TABS.map(tab => ({ label: CATALOG_TAB_LABELS[tab], value: tab }));

const mono = (value: string) => <span className="font-mono text-xs">{value}</span>;

/** A name with its id below it (one column, so the tables fit the page). */
const named = (name: string, id: string) => (
    <div className="flex flex-col">
        <span className="font-medium">{name}</span>
        <span className="text-muted-foreground font-mono text-xs">{id}</span>
    </div>
);

// The Metrics table fits 1440 px with a wide description (≤ 2 lines for most rows): the name / id column is 22 rem (the
// name wraps, a long id is cut with its full text in the tooltip — the filter and the export still hold it) and the unit
// sits under the statement.
const METRIC_COLUMNS: Array<ColumnDef<V2MetricCatalogEntry>> = [
    {
        cell: ({ row }) => (
            <div className="flex w-[22rem] flex-col whitespace-normal">
                <span className="font-medium">{row.original.name}</span>
                <span className="text-muted-foreground truncate font-mono text-xs" title={row.original.metric_id}>{row.original.metric_id}</span>
            </div>
        ),
        header: "Metric",
        id: "name",
    },
    {
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span>{statementLabel(row.original.statement)}</span>
                <span className="text-muted-foreground text-xs">{unitLabel(row.original.unit)}</span>
            </div>
        ),
        header: "Statement · unit",
        id: "statement",
    },
    // ≥ 28 rem wide, so a description wraps to at most two lines at 1440 px.
    { cell: ({ row }) => <div className="text-muted-foreground min-w-[28rem] whitespace-normal">{row.original.description ?? "—"}</div>, header: "Description", id: "description" },
    {
        // Only a statement metric has mapping rules (the derived ones are computed from statement metrics); a quiet
        // row action, shown on the row's hover / focus where the pointer can hover.
        cell: ({ row }) => (row.original.statement
            ? (
                    <Link className={cn("text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline", ROW_ACTION_REVEAL_CLASS)} search={{ metric: row.original.metric_id, tab: "mapping-rules" }} to="/catalog">
                        Mapping rules
                    </Link>
                )
            : null),
        header: "",
        id: "rules",
    },
];

const SECTION_COLUMNS: Array<ColumnDef<V2SectionCatalogEntry>> = [
    { cell: ({ row }) => <Badge variant="outline">{row.original.form}</Badge>, header: "Form", id: "form" },
    { cell: ({ row }) => named(row.original.title, row.original.section_id), header: "Section", id: "title" },
];

const FORM_COLUMNS: Array<ColumnDef<V2FormCatalogEntry>> = [
    { cell: ({ row }) => <span className="font-medium">{row.original.form}</span>, header: "Form", id: "form" },
    { cell: ({ row }) => row.original.description, header: "Description", id: "description" },
    { cell: ({ row }) => <Badge variant="secondary">{row.original.family}</Badge>, header: "Family", id: "family" },
    {
        cell: ({ row }) => (
            <Link className="text-primary text-xs underline-offset-4 hover:underline" search={{ form: row.original.form, tab: "sections" }} to="/catalog">
                Sections
            </Link>
        ),
        header: "",
        id: "sections",
    },
];

const EVENT_TYPE_COLUMNS: Array<ColumnDef<V2EventTypeCatalogEntry>> = [
    { cell: ({ row }) => named(row.original.label, row.original.event_type), header: "Event type", id: "label" },
    { cell: ({ row }) => row.original.description, header: "Description", id: "description" },
];

const DOCUMENT_KIND_COLUMNS: Array<ColumnDef<V2DocumentKindCatalogEntry>> = [
    { cell: ({ row }) => named(row.original.label, row.original.kind), header: "Document kind", id: "label" },
    { cell: ({ row }) => <Badge variant="secondary">{row.original.category}</Badge>, header: "Category", id: "category" },
];

const MAPPING_RULE_COLUMNS: Array<ColumnDef<V2MappingRule>> = [
    {
        cell: ({ row }) => named(row.original.label, row.original.metric_id),
        header: "Metric",
        id: "metric_id",
    },
    { cell: ({ row }) => statementLabel(row.original.statement), header: "Statement", id: "statement" },
    { cell: ({ row }) => mappingRuleView(row.original.rule).kind, header: "Rule", id: "kind" },
    {
        cell: ({ row }) => <div className="max-w-[420px] whitespace-normal break-all font-mono text-xs">{mappingRuleView(row.original.rule).source ?? "—"}</div>,
        header: "Concept or formula",
        id: "source",
    },
    { cell: ({ row }) => mappingRuleView(row.original.rule).sign ?? "—", header: "Sign", id: "sign" },
    {
        cell: ({ row }) => {
            const parent = mappingRuleView(row.original.rule).parent;

            if (!parent) return "—";

            const name = knownMetricName(parent);

            return name ? named(name, parent) : mono(parent);
        },
        header: "Rolls up into",
        id: "parent",
    },
];

const countCell = (value: number) => <div className="text-right tabular-nums">{formatNumber(value)}</div>;

const linkClass = "text-primary text-xs underline-offset-4 hover:underline";

const EXCHANGE_COLUMNS: Array<ColumnDef<V2ExchangeCatalogEntry>> = [
    { cell: ({ row }) => named(row.original.name, row.original.mic), header: "Exchange", id: "name" },
    { cell: ({ row }) => countCell(row.original.company_count), header: () => <div className="text-right">Companies</div>, id: "company_count" },
    { cell: ({ row }) => countCell(row.original.instrument_count), header: () => <div className="text-right">Instruments</div>, id: "instrument_count" },
    {
        // `exchange=` of `/v1/companies` and `/v1/instruments` takes the MIC this row names.
        cell: ({ row }) => (
            <span className="flex gap-3">
                <Link className={linkClass} search={{ exchange: row.original.mic, view: "companies" }} to="/instruments">Companies</Link>
                <Link className={linkClass} search={{ exchange: row.original.mic }} to="/instruments">Instruments</Link>
            </span>
        ),
        header: "",
        id: "links",
    },
];

/** One industry of `/v1/catalog/sectors` as its own row, with its sector and the sector's company count. */
export type SectorIndustryRow = {
    company_count: number;
    industry: string;
    sector: string;
    sector_company_count: number;
};

/** Every sector's industries as one row each (pure), in the API's order: sectors as listed, industries largest first. */
export function sectorIndustryRows(entries: ReadonlyArray<V2SectorCatalogEntry>): Array<SectorIndustryRow> {
    return entries.flatMap(entry => entry.industries.map(industry => ({
        company_count: industry.company_count,
        industry: industry.industry,
        sector: entry.sector,
        sector_company_count: entry.company_count,
    })));
}

const SECTOR_COLUMNS: Array<ColumnDef<SectorIndustryRow>> = [
    { cell: ({ row }) => <span className="font-medium">{row.original.industry}</span>, header: "Industry", id: "industry" },
    {
        cell: ({ row }) => (
            <span>
                {row.original.sector}
                <span className="text-muted-foreground">{` · ${formatNumber(row.original.sector_company_count)}`}</span>
            </span>
        ),
        header: "Sector",
        id: "sector",
    },
    { cell: ({ row }) => countCell(row.original.company_count), header: () => <div className="text-right">Companies</div>, id: "company_count" },
];

// The KPIs of the sector catalogs (Data API 12.1): the values `kpi=` of `/v1/kpi-series` accepts, per sector.
const KPI_COLUMNS: Array<ColumnDef<V2KpiCatalogEntry>> = [
    { cell: ({ row }) => <Badge variant="secondary">{row.original.sector}</Badge>, header: "Sector", id: "sector" },
    { cell: ({ row }) => named(row.original.label, row.original.kpi_key), header: "KPI", id: "label" },
    { cell: ({ row }) => kpiUnitLabel(row.original.unit), header: "Unit", id: "unit" },
    {
        cell: ({ row }) => row.original.period_kinds.map(kind => EXTRACTION_PERIOD_KIND_LABELS[kind]).join(", ") || "—",
        header: "Periods",
        id: "period_kinds",
    },
];

/** The state of one tab's list, as every catalog hook answers it. */
export type CatalogList<TRow> = {
    error: unknown;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    onLoadMore: () => void;
    rows: ReadonlyArray<TRow>;
};

type TableSpec<TRow> = {
    columns: Array<ColumnDef<TRow>>;
    idOf: (row: TRow) => string;
    noun: string;
    operationId: OperationId;
    textsOf: (row: TRow) => ReadonlyArray<null | string | undefined>;
};

/** The table of each tab: columns, the id a catalog link filters by, the texts the filter searches, the operation. */
export const CATALOG_SPECS = {
    "alert-types": { columns: ALERT_TYPE_CATALOG_COLUMNS, idOf: row => row.type, noun: "alert types", operationId: "listAlertTypeCatalog", textsOf: row => [row.name, row.description, row.family, row.coverage, ...row.required] } satisfies TableSpec<V2AlertTypeCatalogEntry>,
    "dividend-types": { columns: DIVIDEND_TYPE_CATALOG_COLUMNS, idOf: row => row.code, noun: "dividend types", operationId: "listDividendTypeCatalog", textsOf: row => [row.name, row.description] } satisfies TableSpec<V2DividendTypeCatalogEntry>,
    "document-kinds": { columns: DOCUMENT_KIND_COLUMNS, idOf: row => row.kind, noun: "document kinds", operationId: "listDocumentKindCatalog", textsOf: row => [row.label, row.category] } satisfies TableSpec<V2DocumentKindCatalogEntry>,
    "event-types": { columns: EVENT_TYPE_COLUMNS, idOf: row => row.event_type, noun: "event types", operationId: "listEventTypeCatalog", textsOf: row => [row.label, row.description] } satisfies TableSpec<V2EventTypeCatalogEntry>,
    "exchanges": { columns: EXCHANGE_COLUMNS, idOf: row => row.mic, noun: "exchanges", operationId: "listExchangeCatalog", textsOf: row => [row.name] } satisfies TableSpec<V2ExchangeCatalogEntry>,
    "form4-transaction-codes": { columns: INSIDER_TRANSACTION_CODE_CATALOG_COLUMNS, idOf: row => row.code, noun: "Form 4 codes", operationId: "listInsiderTransactionCodeCatalog", textsOf: row => [row.name, row.group, row.description] } satisfies TableSpec<V2InsiderTransactionCodeCatalogEntry>,
    "form-8k-items": { columns: FILING_ITEM_CATALOG_COLUMNS, idOf: row => row.code, noun: "8-K items", operationId: "listFilingItemCatalog", textsOf: row => [row.name, row.section, row.description] } satisfies TableSpec<V2FilingItemCatalogEntry>,
    "forms": { columns: FORM_COLUMNS, idOf: row => row.form, noun: "forms", operationId: "listFormCatalog", textsOf: row => [row.description, row.family] } satisfies TableSpec<V2FormCatalogEntry>,
    "halt-reasons": { columns: HALT_REASON_CATALOG_COLUMNS, idOf: row => row.code, noun: "halt reasons", operationId: "listHaltReasonCatalog", textsOf: row => [row.name, row.description, ...row.markets] } satisfies TableSpec<V2HaltReasonCatalogEntry>,
    "kpis": { columns: KPI_COLUMNS, idOf: row => row.kpi_key, noun: "KPIs", operationId: "listKpiCatalog", textsOf: row => [row.label, row.sector, row.unit] } satisfies TableSpec<V2KpiCatalogEntry>,
    "mapping-rules": {
        columns: MAPPING_RULE_COLUMNS,
        idOf: row => row.metric_id,
        noun: "mapping rules",
        operationId: "listMappingRules",
        textsOf: (row) => {
            const view = mappingRuleView(row.rule);

            return [row.label, view.kind, view.source, view.parent];
        },
    } satisfies TableSpec<V2MappingRule>,
    "metrics": { columns: METRIC_COLUMNS, idOf: row => row.metric_id, noun: "metrics", operationId: "listMetricCatalog", textsOf: row => [row.name, row.description, row.unit] } satisfies TableSpec<V2MetricCatalogEntry>,
    "news-kinds": { columns: NEWS_KIND_CATALOG_COLUMNS, idOf: row => `${row.group}:${row.value}`, noun: "news kinds", operationId: "listNewsKindCatalog", textsOf: row => [row.value, row.group, row.name, row.description] } satisfies TableSpec<V2NewsKindCatalogEntry>,
    "sections": { columns: SECTION_COLUMNS, idOf: row => row.section_id, noun: "sections", operationId: "listSectionCatalog", textsOf: row => [row.form, row.title] } satisfies TableSpec<V2SectionCatalogEntry>,
    "sectors": { columns: SECTOR_COLUMNS, idOf: row => row.industry, noun: "industries", operationId: "listSectorCatalog", textsOf: row => [row.sector] } satisfies TableSpec<SectorIndustryRow>,
};

/** "342 metrics" / "12 of 342 metrics" / "+" while pages are still loading. */
export function catalogCountText(shown: number, loaded: number, noun: string, loading: boolean) {
    const total = `${formatNumber(loaded)}${loading ? "+" : ""}`;

    return shown === loaded && !loading ? `${total} ${noun}` : `${formatNumber(shown)} of ${total} ${noun}`;
}

/** One catalog tab's table (pure): every loaded row the filter keeps, the count, export of the shown rows. */
export function CatalogTable<TRow>({ list, query, scope, spec }: { list: CatalogList<TRow>; query: string | undefined; scope: string; spec: TableSpec<TRow> }) {
    const rows = React.useMemo(() => filterCatalogRows(list.rows, query, spec.idOf, spec.textsOf), [list.rows, query, spec]);

    if (list.error && list.rows.length === 0) return <SecReadinessNotice error={list.error} title={`Failed to load the ${spec.noun}`} />;

    const loading = list.isLoading || list.hasNextPage;

    return (
        <div className="flex flex-col gap-2">
            <DataTable
                columns={spec.columns}
                emptyText={query ? `No ${spec.noun} match "${query}".` : `No ${spec.noun}.`}
                exportConfig={{ dataset: `catalog-${spec.noun.replace(/\s+/g, "-")}`, scope }}
                hasNextPage={list.hasNextPage}
                isFetchingNextPage={list.isFetchingNextPage}
                isLoading={list.isLoading}
                onLoadMore={list.onLoadMore}
                operationId={spec.operationId}
                rows={rows}
                toolbarMeta={<span data-testid="catalog-count">{catalogCountText(rows.length, list.rows.length, spec.noun, loading)}</span>}
            />
            {list.error ? <SecReadinessNotice error={list.error} title={`Failed to load more ${spec.noun}`} /> : null}
        </div>
    );
}

/** An infinite catalog query as the table's list, every page loaded (the API has no text filter, so the page filters). */
function useCatalogList<TRow>(query: {
    data: null | { pages: ReadonlyArray<{ data: ReadonlyArray<TRow> }> };
    error: unknown;
    fetchNextPage: () => Promise<unknown>;
    hasNextPage: boolean;
    isFetching: boolean;
    isFetchingNextPage: boolean;
    isFetchNextPageError: boolean;
    isLoading: boolean;
}, enabled = true): CatalogList<TRow> {
    useAutoLoadPages(query, { enabled });

    const rows = React.useMemo(() => query.data?.pages.flatMap(page => page.data) ?? [], [query.data]);

    return {
        error: query.error,
        hasNextPage: query.hasNextPage,
        isFetchingNextPage: query.isFetchingNextPage,
        isLoading: query.isLoading,
        onLoadMore: () => void query.fetchNextPage(),
        rows,
    };
}

/** The open tab's table; only its own request runs (the other tabs' hooks are idle). */
function CatalogTabBody({ search }: { search: CatalogSearch }) {
    const tab: CatalogTab = search.tab ?? "metrics";

    const alertTypes = useCatalogList(useAlertTypeCatalogInfinite({ enabled: tab === "alert-types" }), tab === "alert-types");

    const newsList = useCatalogList(useNewsKindCatalogInfinite({ enabled: tab === "news-kinds" }), tab === "news-kinds");

    const newsKinds = { ...newsList, rows: search.group ? newsList.rows.filter(row => row.group === search.group) : newsList.rows };

    const haltReasons = useCatalogList(useHaltReasonCatalogInfinite({ enabled: tab === "halt-reasons" }), tab === "halt-reasons");

    const dividendTypes = useCatalogList(useDividendTypeCatalogInfinite({ enabled: tab === "dividend-types" }), tab === "dividend-types");

    const filingItems = useCatalogList(useFilingItemCatalogInfinite({ enabled: tab === "form-8k-items" }), tab === "form-8k-items");

    const transactionCodes = useCatalogList(useInsiderTransactionCodeCatalogInfinite({ enabled: tab === "form4-transaction-codes" }), tab === "form4-transaction-codes");

    const statement = search.statement ? [search.statement] : undefined;

    const metrics = useCatalogList(useMetricCatalogInfinite({ enabled: tab === "metrics", statement }), tab === "metrics");

    const sections = useCatalogList(useSectionCatalogInfinite({ enabled: tab === "sections", form: search.form ? [search.form.toUpperCase()] : undefined }), tab === "sections");

    const forms = useCatalogList(useFormCatalogInfinite({ enabled: tab === "forms" }), tab === "forms");

    const eventTypes = useCatalogList(useEventTypeCatalogInfinite({ enabled: tab === "event-types" }), tab === "event-types");

    const documentKinds = useCatalogList(useDocumentKindCatalogInfinite({ enabled: tab === "document-kinds" }), tab === "document-kinds");

    const rules = useCatalogList(useMappingRulesInfinite({ enabled: tab === "mapping-rules", metricId: search.metric ? [search.metric] : undefined, statement }), tab === "mapping-rules");

    const exchanges = useCatalogList(useExchangeCatalogInfinite({ enabled: tab === "exchanges" }), tab === "exchanges");

    const sectorList = useCatalogList(useSectorCatalogInfinite({ enabled: tab === "sectors" }), tab === "sectors");

    const sectors = React.useMemo(() => {
        const rows = sectorIndustryRows(sectorList.rows);

        return { ...sectorList, rows: search.sector ? rows.filter(row => row.sector === search.sector) : rows };
    }, [sectorList, search.sector]);

    const kpiList = useCatalogList(useKpiCatalogInfinite({ enabled: tab === "kpis" }), tab === "kpis");

    const kpis = React.useMemo(
        () => ({ ...kpiList, rows: search.sector ? kpiList.rows.filter(row => row.sector === search.sector) : kpiList.rows }),
        [kpiList, search.sector],
    );

    const scope = [search.statement, search.form, search.metric, search.sector, search.group].filter(Boolean).join("-") || "all";

    switch (tab) {
        case "alert-types": return <CatalogTable list={alertTypes} query={search.q} scope={scope} spec={CATALOG_SPECS["alert-types"]} />;
        case "dividend-types": return <CatalogTable list={dividendTypes} query={search.q} scope={scope} spec={CATALOG_SPECS["dividend-types"]} />;
        case "document-kinds": return <CatalogTable list={documentKinds} query={search.q} scope={scope} spec={CATALOG_SPECS["document-kinds"]} />;
        case "event-types": return <CatalogTable list={eventTypes} query={search.q} scope={scope} spec={CATALOG_SPECS["event-types"]} />;
        case "exchanges": return <CatalogTable list={exchanges} query={search.q} scope={scope} spec={CATALOG_SPECS.exchanges} />;
        case "form4-transaction-codes": return <CatalogTable list={transactionCodes} query={search.q} scope={scope} spec={CATALOG_SPECS["form4-transaction-codes"]} />;
        case "form-8k-items": return <CatalogTable list={filingItems} query={search.q} scope={scope} spec={CATALOG_SPECS["form-8k-items"]} />;
        case "forms": return <CatalogTable list={forms} query={search.q} scope={scope} spec={CATALOG_SPECS.forms} />;
        case "halt-reasons": return <CatalogTable list={haltReasons} query={search.q} scope={scope} spec={CATALOG_SPECS["halt-reasons"]} />;
        case "kpis": return <CatalogTable list={kpis} query={search.q} scope={scope} spec={CATALOG_SPECS.kpis} />;
        case "macro": return <MacroCatalog filter={search.q} />;
        case "mapping-rules": return <CatalogTable list={rules} query={search.q} scope={scope} spec={CATALOG_SPECS["mapping-rules"]} />;
        case "metrics": return <CatalogTable list={metrics} query={search.q} scope={scope} spec={CATALOG_SPECS.metrics} />;
        case "news-kinds": return <CatalogTable list={newsKinds} query={search.q} scope={scope} spec={CATALOG_SPECS["news-kinds"]} />;
        case "sections": return <CatalogTable list={sections} query={search.q} scope={scope} spec={CATALOG_SPECS.sections} />;
        case "sectors": return <CatalogTable list={sectors} query={search.q} scope={scope} spec={CATALOG_SPECS.sectors} />;
    }
}

/** The Sectors tab's sector picker: the sectors of the same `/v1/catalog/sectors` answer the table reads (one cache entry). */
function SectorPicker({ id, onChange, value }: { id: string; onChange: (sector: string | undefined) => void; value: string | undefined }) {
    const { rows } = useCatalogList(useSectorCatalogInfinite({ enabled: true }));

    const options = [
        { label: "Every sector", value: ALL },
        ...rows.map(entry => ({ label: entry.sector, value: entry.sector })),
        // A sector in the URL the list does not (yet) name stays shown as itself.
        ...(value && !rows.some(entry => entry.sector === value) ? [{ label: value, value }] : []),
    ];

    return <FilterSelect aria-label="Sector" className="w-full" id={id} onValueChange={sector => onChange(sector === ALL ? undefined : sector)} options={options} value={value ?? ALL} />;
}

/** The KPIs tab's sector picker: the sectors the KPI catalog itself names (its own keys: `airlines`, `banks` …). */
function KpiSectorPicker({ id, onChange, value }: { id: string; onChange: (sector: string | undefined) => void; value: string | undefined }) {
    const { rows } = useCatalogList(useKpiCatalogInfinite({ enabled: true }));

    const sectors = [...new Set(rows.map(row => row.sector))];

    const options = [
        { label: "Every sector", value: ALL },
        ...sectors.map(sector => ({ label: sector, value: sector })),
        ...(value && !sectors.includes(value) ? [{ label: value, value }] : []),
    ];

    return <FilterSelect aria-label="Sector" className="w-full" id={id} onValueChange={sector => onChange(sector === ALL ? undefined : sector)} options={options} value={value ?? ALL} />;
}

function MetricFilterChip({ metricId, onClear }: { metricId: string; onClear: () => void }) {
    const label = `Metric: ${knownMetricName(metricId) ?? metricId}`;

    return (
        <Badge className="gap-1" title={metricId} variant="secondary">
            {label}
            <Button aria-label={`Clear ${label}`} className="size-4" onClick={onClear} size="icon" variant="ghost"><XIcon className="size-3" /></Button>
        </Badge>
    );
}

/**
 * The reference catalogs of the Data API (`/v1/catalog/*`, free, 1 credit a page): standardized metrics (the target of
 * every financial metric label's catalog link, `?q=<metric_id>`), filing sections per form, forms, event types,
 * investor-document kinds, the metrics' mapping rules, the exchanges and the sectors with their industries (the
 * values `exchange=` / `sector=` accept) and the KPIs of each sector catalog (`kpi=` of `/v1/kpi-series`). The open tab loads all its pages (≤ 5) and the text filter
 * searches them; statement / form / metric are sent to the API.
 */
function CatalogPage() {
    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = (patch: Partial<CatalogSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const tab: CatalogTab = search.tab ?? "metrics";

    return (
        <PageContainer>
            <PageHeader
                description="The reference lists behind the Data API: what each standardized metric means and how it is mapped from filed concepts, the sections of each SEC form, the forms, event types, investor-document kinds, exchanges, sectors, KPIs, alert types, news vocabulary, halt reasons and dividend types."
                title="Catalog"
            />
            <Link className="self-start text-sm underline" search={{ tab: "catalog" }} to="/screen">
                Screen fields
            </Link>

            <Tabs
                // A tab change keeps the text filter but drops the other tab's API filters.
                onValueChange={value => onChange({ form: undefined, group: undefined, metric: undefined, sector: undefined, statement: undefined, tab: value === "metrics" ? undefined : value as CatalogTab })}
                value={tab}
            >
                <TabsList aria-label="Catalog" className={WRAPPING_TABS_LIST_CLASS} variant="line">
                    {TAB_OPTIONS.map(option => <TabsTrigger key={option.value} value={option.value}>{option.label}</TabsTrigger>)}
                </TabsList>
            </Tabs>
            <FilterBar
                activeCount={[search.q, search.statement, search.form, search.metric, search.sector, search.group].filter(value => value !== undefined).length}
                onReset={() => onChange({ form: undefined, group: undefined, metric: undefined, q: undefined, sector: undefined, statement: undefined })}
            >
                <FilterField label="Filter" span={2}>
                    {id => <DebouncedInput aria-label="Filter the catalog" className="w-full" id={id} onCommit={q => onChange({ q: q || undefined })} placeholder="Filter by name, id or text" value={search.q ?? ""} />}
                </FilterField>
                {tab === "news-kinds" && <FilterField label="Group">{id => <FilterSelect aria-label="News vocabulary group" className="w-full" id={id} onValueChange={group => onChange({ group: group === ALL ? undefined : group })} options={[{ label: "Every group", value: ALL }, ...NEWS_CATALOG_GROUPS.map(group => ({ label: group.replaceAll("_", " "), value: group }))]} value={search.group ?? ALL} />}</FilterField>}
                {(tab === "metrics" || tab === "mapping-rules") && (
                    <FilterField label="Statement">
                        {id => <FilterSelect aria-label="Statement" className="w-full" id={id} onValueChange={value => onChange({ statement: value === ALL ? undefined : value })} options={STATEMENT_OPTIONS} value={search.statement ?? ALL} />}
                    </FilterField>
                )}
                {tab === "sections" && (
                    <FilterField label="Form">
                        {id => <DebouncedInput aria-label="Form" className="w-full" id={id} onCommit={form => onChange({ form: form.trim() || undefined })} placeholder="e.g. 10-K" value={search.form ?? ""} />}
                    </FilterField>
                )}
                {tab === "sectors" && (
                    <FilterField label="Sector">
                        {id => <SectorPicker id={id} onChange={sector => onChange({ sector })} value={search.sector} />}
                    </FilterField>
                )}
                {tab === "kpis" && (
                    <FilterField label="Sector">
                        {id => <KpiSectorPicker id={id} onChange={sector => onChange({ sector })} value={search.sector} />}
                    </FilterField>
                )}
                {tab === "mapping-rules" && search.metric && (
                    <FilterBar.Trailing>
                        <MetricFilterChip metricId={search.metric} onClear={() => onChange({ metric: undefined })} />
                    </FilterBar.Trailing>
                )}
            </FilterBar>
            <CatalogTabBody search={search} />
        </PageContainer>
    );
}
