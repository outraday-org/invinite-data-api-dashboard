import type { ColumnDef } from "@tanstack/react-table";

import { createFileRoute, Link } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";

import type { V2Instrument, V2InstrumentsResponse } from "@/lib/api/types";
import type { InstrumentTab } from "@/lib/instruments";

import { DebouncedInput } from "@/components/navigation/debounced-input";
import { CompaniesList, companiesSort } from "@/components/reference/companies-list";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Badge } from "@/components/ui/badge";
import { Copyable } from "@/components/ui/copy-button";
import { DataTable } from "@/components/ui/data-table";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCompaniesInfinite, useInstrumentsInfinite, useSectorCatalogInfinite } from "@/lib/api/queries";
import { useAutoLoadPages } from "@/lib/api/use-auto-load-pages";
import { formatDay } from "@/lib/format";
import { activeFilterValue, EXCHANGE_LABELS, FUND_STRUCTURE_LABELS, INSTRUMENT_TABS, INSTRUMENT_TYPE_PLURALS, instrumentBadges, instrumentIdentifier, LISTED_FILTER_OPTIONS, LISTED_FILTERS, LISTED_TODAY } from "@/lib/instruments";
import { titleHead, WRAPPING_TABS_LIST_CLASS } from "@/lib/layout";
import { isV2GenuineEmpty } from "@/lib/sec/readiness";

const ALL = "all";

const SORTS = ["symbol", "-symbol", "name", "-name"] as const;

const instrumentsSearchSchema = z.object({
    /** Absent = listed today (Data API 12.0's default); `all` = listed and delisted. An old `?active=listed` reads as absent. */
    active: z.enum(LISTED_FILTERS).optional().catch(undefined),
    exchange: z.string().regex(/^[A-Z]{4}$/).optional().catch(undefined),
    /** A CUSIP (9 characters) or a US ISIN (12) as typed (Data API 19.0, instrument tabs only; the API checks it). */
    id: z.string().trim().min(1).max(20).optional().catch(undefined),
    q: z.string().trim().min(1).max(100).optional().catch(undefined),
    /**
     * Companies tab (`GET /v1/companies`) only: any text here; it filters only when `/v1/catalog/sectors` names it
     * (`sectorFilter`, at render time — the sector list is the API's, not a constant).
     */
    sector: z.string().trim().min(1).max(80).optional().catch(undefined),
    sort: z.enum(SORTS).optional().catch(undefined),
    structure: z.enum(["registered_fund", "exchange_traded_trust"]).optional().catch(undefined),
    type: z.enum(INSTRUMENT_TABS).optional().catch(undefined),
    /** `companies` = the Companies tab (O7 group 7); absent = the instruments list of `type`. */
    view: z.enum(["companies"]).optional().catch(undefined),
});

export type InstrumentsSearch = z.infer<typeof instrumentsSearchSchema>;

export const Route = createFileRoute("/instruments")({
    component: InstrumentsPage,
    head: () => titleHead("Instruments"),
    validateSearch: instrumentsSearchSchema,
});

const COMPANIES = "companies";

const TAB_OPTIONS: Array<{ label: string; value: InstrumentTab | typeof COMPANIES }> = [
    ...INSTRUMENT_TABS.map(tab => ({ label: tab === ALL ? "All" : INSTRUMENT_TYPE_PLURALS[tab], value: tab })),
    { label: "Companies", value: COMPANIES },
];

const STRUCTURE_OPTIONS = [
    { label: "Any structure", value: ALL },
    { label: FUND_STRUCTURE_LABELS.registered_fund, value: "registered_fund" },
    { label: FUND_STRUCTURE_LABELS.exchange_traded_trust, value: "exchange_traded_trust" },
] satisfies Array<{ label: string; value: NonNullable<InstrumentsSearch["structure"]> | typeof ALL }>;

const EXCHANGE_OPTIONS = [{ label: "Every exchange", value: ALL }, ...Object.entries(EXCHANGE_LABELS).map(([mic, label]) => ({ label: `${label} (${mic})`, value: mic }))];

const SORT_OPTIONS = [
    { label: "Symbol A–Z", value: "symbol" },
    { label: "Symbol Z–A", value: "-symbol" },
    { label: "Name A–Z", value: "name" },
    { label: "Name Z–A", value: "-name" },
] satisfies Array<{ label: string; value: (typeof SORTS)[number] }>;

const COLUMNS: Array<ColumnDef<V2Instrument>> = [
    {
        cell: ({ row }) => (
            <Link className="font-medium underline-offset-4 hover:underline" params={{ ticker: row.original.symbol }} to="/$ticker">
                {row.original.symbol}
            </Link>
        ),
        header: "Symbol",
        id: "symbol",
    },
    {
        cell: ({ row }) => <Link className="block max-w-[320px] truncate underline-offset-4 hover:underline" params={{ ticker: row.original.symbol }} to="/$ticker">{row.original.name}</Link>,
        header: "Name",
        id: "name",
    },
    {
        cell: ({ row }) => (
            <div className="flex gap-1">
                {instrumentBadges(row.original).map(badge => <Badge key={badge} variant={badge === "Delisted" ? "outline" : "secondary"}>{badge}</Badge>)}
            </div>
        ),
        header: "Type",
        id: "type",
    },
    { cell: ({ row }) => <span title="Exchange (MIC)">{row.original.exchange ?? "—"}</span>, header: "Exchange", id: "exchange" },
    {
        cell: ({ row }) => (row.original.cusip ? <Copyable className="tabular-nums" label="Copy CUSIP" value={row.original.cusip} /> : "—"),
        header: () => <span title="A fund's or ETN's own CUSIP, a stock's share-class CUSIP when exactly one is known">CUSIP</span>,
        id: "cusip",
    },
    { cell: ({ row }) => formatDay(row.original.list_date), header: "Listed", id: "list_date" },
];

/** The instrument list (pure): the request's state, the rows, "Load more". */
export function InstrumentsList({ error, hasNextPage, isFetchingNextPage, isLoading, onLoadMore, pages }: {
    error: unknown;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    onLoadMore: () => void;
    pages: ReadonlyArray<V2InstrumentsResponse>;
}) {
    if (error && pages.length === 0) return <SecReadinessNotice error={error} title="Failed to load the instruments" />;

    const meta = pages.at(0)?.meta;

    return (
        <div className="flex flex-col gap-2">
            <DataTable
                columns={COLUMNS}
                emptyIsGenuine={isV2GenuineEmpty(meta?.coverage)}
                emptyText="No instrument matches these filters."
                exportConfig={{ dataset: "instruments", scope: "us" }}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                isLoading={isLoading}
                onLoadMore={onLoadMore}
                operationId="listInstruments"
                rows={pages.flatMap(page => page.data)}
            />
            {error ? <SecReadinessNotice error={error} title="Failed to load more instruments" /> : null}
        </div>
    );
}

/** The request of a search state (`type` from the tab; the structure filter applies to funds only; `id` = a CUSIP / ISIN lookup). */
export function instrumentsRequest(search: InstrumentsSearch) {
    const type = search.type && search.type !== ALL ? [search.type] : undefined;

    return {
        ...instrumentIdentifier(search.id),
        exchange: search.exchange,
        isActive: activeFilterValue(search.active),
        limit: 50,
        q: search.q,
        sort: search.sort,
        // The structure is a fund's: sent only on the ETF / closed-end fund tabs.
        structure: search.structure && (search.type === "etf" || search.type === "closed_end_fund") ? [search.structure] : undefined,
        type,
    };
}

/**
 * The sectors `/v1/catalog/sectors` answered (every page); undefined while they load. A failed read = no sector known
 * (the filter then sends nothing, the picker offers only "Every sector").
 */
function useSectorNames(enabled: boolean): ReadonlyArray<string> | undefined {
    const query = useSectorCatalogInfinite({ enabled });

    useAutoLoadPages(query);

    return React.useMemo(() => {
        if (query.error) return [];

        if (!query.data || query.hasNextPage) return undefined;

        return query.data.pages.flatMap(page => page.data.map(entry => entry.sector));
    }, [query.data, query.error, query.hasNextPage]);
}

/** The URL's sector when the sector list names it; an unknown one (or none) = no filter; undefined list = still loading. */
export function sectorFilter(sector: string | undefined, sectors: ReadonlyArray<string> | undefined): string | undefined {
    return sector && sectors?.includes(sector) ? sector : undefined;
}

/**
 * The request of the Companies tab: the shared search, exchange and sort, plus the sector (`GET /v1/companies`) when
 * the sector list names it. A sector in the URL waits for that list (no unfiltered page first).
 */
export function companiesRequest(search: InstrumentsSearch, sectors: ReadonlyArray<string> | undefined) {
    const sector = sectorFilter(search.sector, sectors);

    return {
        enabled: !(search.sector && sectors === undefined),
        exchange: search.exchange ? [search.exchange] : undefined,
        limit: 50,
        q: search.q,
        sector: sector ? [sector] : undefined,
        sort: companiesSort(search.sort),
    };
}

/** The instruments list of the type tabs (its request runs only while such a tab is open). */
function InstrumentsTabBody({ search }: { search: InstrumentsSearch }) {
    const list = useInstrumentsInfinite(instrumentsRequest(search));

    return (
        <InstrumentsList
            error={list.error}
            hasNextPage={list.hasNextPage}
            isFetchingNextPage={list.isFetchingNextPage}
            isLoading={list.isLoading}
            onLoadMore={() => void list.fetchNextPage()}
            pages={list.data?.pages ?? []}
        />
    );
}

/** The Companies tab's list (`GET /v1/companies`; asked only while the tab is open). */
function CompaniesTabBody({ search, sectors }: { search: InstrumentsSearch; sectors: ReadonlyArray<string> | undefined }) {
    const list = useCompaniesInfinite(companiesRequest(search, sectors));

    return (
        <CompaniesList
            error={list.error}
            hasNextPage={list.hasNextPage}
            isFetchingNextPage={list.isFetchingNextPage}
            isLoading={list.isLoading}
            onLoadMore={() => void list.fetchNextPage()}
            pages={list.data?.pages ?? []}
            scope={[search.exchange, sectorFilter(search.sector, sectors), search.q].filter(Boolean).join("-") || "us"}
        />
    );
}

/**
 * Every exchange-traded US symbol (`GET /v1/instruments`): tabs All / Stocks / ETFs / Closed-end funds / ETNs, filters
 * structure, exchange and listed (today by default, or with the delisted ones, or delisted only), a ticker / name search,
 * a CUSIP / ISIN lookup (`?id=`, Data API 19.0) and the sort, all in the URL; a row opens its page.
 * The Companies tab (`?view=companies`, O7 group 7) lists `GET /v1/companies` instead: the operating companies with
 * sector, fiscal year end and CIK, filtered by the same search, exchange and sort plus the sector.
 */
function InstrumentsPage() {
    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = (patch: Partial<InstrumentsSearch>) => void navigate({ replace: true, resetScroll: false, search: prev => ({ ...prev, ...patch }) });

    const companiesTab = search.view === COMPANIES;

    const tab: InstrumentTab = search.type ?? ALL;

    // The structure is a fund's: its filter shows on the ETF / closed-end fund tabs only.
    const fundTab = !companiesTab && (tab === "etf" || tab === "closed_end_fund");

    // The sector picker's choices and the sector filter's check (asked only on the Companies tab).
    const sectors = useSectorNames(companiesTab);

    const sector = sectorFilter(search.sector, sectors);

    const sectorOptions = React.useMemo(() => [{ label: "Every sector", value: ALL }, ...(sectors ?? []).map(name => ({ label: name, value: name }))], [sectors]);

    return (
        <PageContainer>
            <PageHeader
                description="Every exchange-traded US symbol the Data API knows: stocks, ETFs, closed-end funds and ETNs. Look one up by ticker, name, CUSIP or ISIN."
                title="Instruments"
            />
            <Tabs
                // The Companies tab drops the instrument-only filters; a type tab drops the sector.
                onValueChange={value => onChange(value === COMPANIES
                    ? { active: undefined, id: undefined, structure: undefined, type: undefined, view: COMPANIES }
                    : { sector: undefined, type: value === ALL ? undefined : value as InstrumentTab, view: undefined })}
                value={companiesTab ? COMPANIES : tab}
            >
                <TabsList aria-label="Instrument type" className={WRAPPING_TABS_LIST_CLASS} variant="line">
                    {TAB_OPTIONS.map(option => <TabsTrigger key={option.value} value={option.value}>{option.label}</TabsTrigger>)}
                </TabsList>
            </Tabs>
            <FilterBar
                activeCount={[search.q, companiesTab ? undefined : search.id, fundTab ? search.structure : undefined, search.exchange, companiesTab ? sector : search.active, search.sort].filter(value => value !== undefined).length}
                onReset={() => onChange({ active: undefined, exchange: undefined, id: undefined, q: undefined, sector: undefined, sort: undefined, structure: undefined })}
            >
                <FilterField label="Search" span={2}>
                    {id => <DebouncedInput aria-label="Search instruments" className="w-full" id={id} onCommit={q => onChange({ q: q || undefined })} placeholder="Ticker or name" value={search.q ?? ""} />}
                </FilterField>
                {!companiesTab && (
                    <FilterField label="CUSIP / ISIN">
                        {id => (
                            <DebouncedInput
                                aria-label="CUSIP or ISIN"
                                className="w-full"
                                id={id}
                                onCommit={value => onChange({ id: value.trim() || undefined })}
                                placeholder="e.g. 037833100"
                                value={search.id ?? ""}
                            />
                        )}
                    </FilterField>
                )}
                {fundTab && (
                    <FilterField label="Structure">
                        {id => <FilterSelect aria-label="Structure" className="w-full" id={id} onValueChange={value => onChange({ structure: value === ALL ? undefined : value })} options={STRUCTURE_OPTIONS} value={search.structure ?? ALL} />}
                    </FilterField>
                )}
                <FilterField label="Exchange">
                    {id => <FilterSelect aria-label="Exchange" className="w-full" id={id} onValueChange={value => onChange({ exchange: value === ALL ? undefined : value })} options={EXCHANGE_OPTIONS} value={search.exchange ?? ALL} />}
                </FilterField>
                {companiesTab
                    ? (
                            <FilterField label="Sector">
                                {id => <FilterSelect aria-label="Sector" className="w-full" id={id} onValueChange={value => onChange({ sector: value === ALL ? undefined : value })} options={sectorOptions} value={sector ?? ALL} />}
                            </FilterField>
                        )
                    : (
                            <FilterField label="Listed">
                                {id => <FilterSelect aria-label="Listed" className="w-full" id={id} onValueChange={value => onChange({ active: value === LISTED_TODAY ? undefined : value })} options={LISTED_FILTER_OPTIONS} value={search.active ?? LISTED_TODAY} />}
                            </FilterField>
                        )}
                <FilterField label="Sort">
                    {id => <FilterSelect aria-label="Sort" className="w-full" id={id} onValueChange={value => onChange({ sort: value === "symbol" ? undefined : value })} options={SORT_OPTIONS} value={search.sort ?? "symbol"} />}
                </FilterField>
            </FilterBar>
            {companiesTab ? <CompaniesTabBody search={search} sectors={sectors} /> : <InstrumentsTabBody search={search} />}
        </PageContainer>
    );
}
