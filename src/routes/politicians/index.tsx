import type { ColumnDef } from "@tanstack/react-table";

import { createFileRoute } from "@tanstack/react-router";

import type { V2Politician, V2PoliticiansResponse } from "@/lib/api/types";
import type { PoliticiansSearch } from "@/lib/trades/directory-search";

import { DebouncedInput } from "@/components/navigation/debounced-input";
import { PeopleState } from "@/components/people/people-state";
import { RankingCell } from "@/components/people/ranking-cell";
import { TraderLink } from "@/components/people/trader-link";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { usePoliticiansInfinite } from "@/lib/api/people-trades-queries";
import { titleHead } from "@/lib/layout";
import { politiciansSearchSchema, rankingRequest } from "@/lib/trades/directory-search";
import { rankingColumnLabel } from "@/lib/trades/sorts";
import { IN_PLACE } from "@/lib/url-state";

export const Route = createFileRoute("/politicians/")({
    component: PoliticiansPage,
    head: () => titleHead("Politicians"),
    validateSearch: politiciansSearchSchema,
});

export const POLITICIANS_PAGE = 50;

const ALL = "all";

const CHAMBER_OPTIONS = [{ label: "Both chambers", value: ALL }, { label: "House", value: "house" }, { label: "Senate", value: "senate" }] as const;

const IN_OFFICE_OPTIONS = [{ label: "Current and former", value: ALL }, { label: "In office", value: "true" }, { label: "Former members", value: "false" }] as const;

const RANKING_OPTIONS = [
    { label: "Name", title: "A to Z", value: "name" },
    { label: "Best timing", title: "Highest average return over SPY 3 months after the filing date, members with at least 5 trades", value: "best" },
] as const;

/** The directory request of the page's search (pure; the page and its test read it). */
export function politiciansRequest(search: PoliticiansSearch) {
    return {
        chamber: search.chamber,
        inOffice: search.inOffice,
        limit: POLITICIANS_PAGE,
        party: search.party,
        q: search.q,
        state: search.state?.toUpperCase(),
        ...rankingRequest(search.ranking),
    };
}

function termText(politician: V2Politician) {
    const district = politician.district === null ? "" : `-${politician.district}`;

    return `${politician.state}${district}`;
}

const columns = (rankingLabel: null | string): Array<ColumnDef<V2Politician>> => [
    {
        cell: ({ row }) => <TraderLink className="font-medium" id={row.original.id} kind="politician">{row.original.name}</TraderLink>,
        header: "Member",
        id: "name",
    },
    { cell: ({ row }) => row.original.party ?? "—", header: "Party", id: "party" },
    { cell: ({ row }) => <span className="capitalize">{row.original.chamber}</span>, header: "Chamber", id: "chamber" },
    { cell: ({ row }) => termText(row.original), header: "State", id: "state" },
    { cell: ({ row }) => (row.original.in_office ? <Badge variant="secondary">In office</Badge> : <Badge variant="outline">Former</Badge>), header: "Status", id: "status" },
    ...(rankingLabel
        ? [{
            cell: ({ row }) => <RankingCell ranking={row.original.ranking} />,
            header: () => <div className="text-right">{rankingLabel}</div>,
            id: "ranking",
        } satisfies ColumnDef<V2Politician>]
        : []),
];

/** The member directory (pure): rows, "Load more", export. `sort` = the ranking sort in use (adds the ranking column). */
export function PoliticiansList({ error, hasNextPage, isFetchingNextPage, isLoading, onLoadMore, pages, sort }: {
    error: unknown;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    onLoadMore: () => void;
    pages: ReadonlyArray<V2PoliticiansResponse>;
    sort?: string;
}) {
    return (
        <DataTable
            columns={columns(rankingColumnLabel(sort))}
            emptyText="No member matches these filters."
            errorState={error && pages.length === 0 ? <PeopleState error={error} title="Failed to load the politicians" /> : undefined}
            exportConfig={{ dataset: "politicians", scope: "directory" }}
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            isLoading={isLoading}
            onLoadMore={onLoadMore}
            operationId="listPoliticians"
            rows={pages.flatMap(page => page.data)}
        />
    );
}

function PoliticiansPage() {
    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = (patch: Partial<PoliticiansSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const request = politiciansRequest(search);

    const list = usePoliticiansInfinite(request);

    const activeCount = [search.q, search.chamber, search.party, search.state, search.inOffice !== undefined].filter(Boolean).length;

    return (
        <PageContainer>
            <PageHeader
                description="Members of Congress and the trades they disclose under the STOCK Act. “Best timing” ranks members by the average return over SPY after their filings."
                title="Politicians"
            />
            <div className="flex flex-wrap items-center gap-3">
                <SegmentedButtons aria-label="Order" onChange={value => onChange({ ranking: value === "best" ? "best" : undefined })} options={RANKING_OPTIONS} value={search.ranking ?? "name"} />
                {search.ranking === "best" && <span className="text-muted-foreground text-xs">Average return over SPY 3 months after the filing date · at least 5 trades</span>}
            </div>
            <FilterBar activeCount={activeCount} onReset={() => onChange({ chamber: undefined, inOffice: undefined, party: undefined, q: undefined, state: undefined })}>
                <FilterField label="Name" span={2}>
                    {id => <DebouncedInput aria-label="Name" className="w-full" id={id} onCommit={value => onChange({ q: value.trim().length >= 2 ? value.trim() : undefined })} placeholder="Search by name, e.g. nancy-pelosi" value={search.q ?? ""} />}
                </FilterField>
                <FilterField label="Chamber">
                    {id => <FilterSelect aria-label="Chamber" className="w-full" id={id} onValueChange={value => onChange({ chamber: value === ALL ? undefined : value })} options={[...CHAMBER_OPTIONS]} value={search.chamber ?? ALL} />}
                </FilterField>
                <FilterField label="Party">
                    {id => <DebouncedInput aria-label="Party" className="w-full" id={id} onCommit={value => onChange({ party: value.trim() || undefined })} placeholder="Democrat, Republican…" value={search.party ?? ""} />}
                </FilterField>
                <FilterField label="State">
                    {id => <DebouncedInput aria-label="State" className="w-full" id={id} onCommit={value => onChange({ state: value.trim().length === 2 ? value.trim().toUpperCase() : undefined })} placeholder="CA" value={search.state ?? ""} />}
                </FilterField>
                <FilterField label="Status">
                    {id => <FilterSelect aria-label="Status" className="w-full" id={id} onValueChange={value => onChange({ inOffice: value === ALL ? undefined : value === "true" })} options={[...IN_OFFICE_OPTIONS]} value={search.inOffice === undefined ? ALL : String(search.inOffice)} />}
                </FilterField>
            </FilterBar>
            <PoliticiansList
                error={list.error}
                hasNextPage={list.hasNextPage}
                isFetchingNextPage={list.isFetchingNextPage}
                isLoading={list.isLoading}
                onLoadMore={() => void list.fetchNextPage()}
                pages={list.data?.pages ?? []}
                sort={request.sort}
            />
        </PageContainer>
    );
}
