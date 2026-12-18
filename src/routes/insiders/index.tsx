import type { ColumnDef } from "@tanstack/react-table";

import { createFileRoute } from "@tanstack/react-router";

import type { V2Insider, V2InsidersResponse } from "@/lib/api/types";
import type { InsidersSearch } from "@/lib/trades/directory-search";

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
import { useInsidersInfinite } from "@/lib/api/people-trades-queries";
import { formatDay, formatNumber } from "@/lib/format";
import { titleHead } from "@/lib/layout";
import { insidersSearchSchema, rankingRequest } from "@/lib/trades/directory-search";
import { rankingColumnLabel } from "@/lib/trades/sorts";
import { IN_PLACE } from "@/lib/url-state";

export const Route = createFileRoute("/insiders/")({
    component: InsidersPage,
    head: () => titleHead("Insiders"),
    validateSearch: insidersSearchSchema,
});

export const INSIDERS_PAGE = 50;

const ALL = "all";

const ROLE_OPTIONS = [
    { label: "Any role", value: ALL },
    { label: "Director", value: "director" },
    { label: "Officer", value: "officer" },
    { label: "10% owner", value: "ten_percent_owner" },
    { label: "Other", value: "other" },
] as const;

const ACTIVE_OPTIONS = [{ label: "Current and past", value: ALL }, { label: "Active only", value: "true" }] as const;

const KIND_OPTIONS = [{ label: "People and entities", value: ALL }, { label: "People", value: "person" }, { label: "Entities", value: "entity" }] as const;

const RANKING_OPTIONS = [
    { label: "Name", title: "A to Z", value: "name" },
    { label: "Best timing", title: "Highest average return over SPY 3 months after the filing date, insiders with at least 5 trades", value: "best" },
] as const;

/** The directory request of the page's search (pure; the page and its test read it). */
export function insidersRequest(search: InsidersSearch) {
    return {
        active: search.active,
        entityKind: search.kind,
        limit: INSIDERS_PAGE,
        q: search.q,
        role: search.role,
        ...rankingRequest(search.ranking),
    };
}

const columns = (rankingLabel: null | string): Array<ColumnDef<V2Insider>> => [
    {
        cell: ({ row }) => (
            <div className="min-w-0">
                <TraderLink className="font-medium" id={row.original.owner_cik} kind="insider">{row.original.name}</TraderLink>
                {row.original.name_variants.length > 1 && <div className="text-muted-foreground truncate text-xs" title={row.original.name_variants.join(" · ")}>{`Also filed as ${row.original.name_variants.filter(name => name !== row.original.name).slice(0, 2).join(" · ")}`}</div>}
            </div>
        ),
        header: "Insider",
        id: "name",
    },
    { cell: ({ row }) => <Badge variant="outline">{row.original.entity_kind === "person" ? "Person" : "Entity"}</Badge>, header: "Kind", id: "kind" },
    {
        cell: ({ row }) => <span className="tabular-nums" title="Issuers with a current relationship / all issuers">{`${formatNumber(row.original.active_issuer_count)} / ${formatNumber(row.original.issuer_count)}`}</span>,
        header: "Issuers",
        id: "issuers",
    },
    { cell: ({ row }) => <span title={row.original.last_filed_at}>{formatDay(row.original.last_filed_at)}</span>, header: "Last filed", id: "last_filed_at" },
    ...(rankingLabel
        ? [{
            cell: ({ row }) => <RankingCell ranking={row.original.ranking} />,
            header: () => <div className="text-right">{rankingLabel}</div>,
            id: "ranking",
        } satisfies ColumnDef<V2Insider>]
        : []),
];

/** The insider directory (pure): rows, "Load more", export. `sort` = the ranking sort in use (adds the ranking column). */
export function InsidersList({ error, hasNextPage, isFetchingNextPage, isLoading, onLoadMore, pages, sort }: {
    error: unknown;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    onLoadMore: () => void;
    pages: ReadonlyArray<V2InsidersResponse>;
    sort?: string;
}) {
    return (
        <DataTable
            columns={columns(rankingColumnLabel(sort))}
            emptyText="No insider matches these filters."
            errorState={error && pages.length === 0 ? <PeopleState error={error} title="Failed to load the insiders" /> : undefined}
            exportConfig={{ dataset: "insiders", scope: "directory" }}
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            isLoading={isLoading}
            onLoadMore={onLoadMore}
            operationId="listInsiders"
            rows={pages.flatMap(page => page.data)}
        />
    );
}

function InsidersPage() {
    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = (patch: Partial<InsidersSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const request = insidersRequest(search);

    const list = useInsidersInfinite(request);

    const activeCount = [search.q, search.role, search.active, search.kind].filter(Boolean).length;

    return (
        <PageContainer>
            <PageHeader
                description="Directors, officers and 10% owners who report on Forms 3, 4 and 5, and the funds and trusts that do. Open one for the portfolio, its changes and the timing of the trades."
                title="Insiders"
            />
            <div className="flex flex-wrap items-center gap-3">
                <SegmentedButtons aria-label="Order" onChange={value => onChange({ ranking: value === "best" ? "best" : undefined })} options={RANKING_OPTIONS} value={search.ranking ?? "name"} />
                {search.ranking === "best" && <span className="text-muted-foreground text-xs">Average return over SPY 3 months after the filing date · at least 5 trades</span>}
            </div>
            <FilterBar activeCount={activeCount} onReset={() => onChange({ active: undefined, kind: undefined, q: undefined, role: undefined })}>
                <FilterField label="Name" span={2}>
                    {id => <DebouncedInput aria-label="Name" className="w-full" id={id} onCommit={value => onChange({ q: value.trim().length >= 2 ? value.trim() : undefined })} placeholder="Search by name, e.g. steven-jobs" value={search.q ?? ""} />}
                </FilterField>
                <FilterField label="Role">
                    {id => <FilterSelect aria-label="Role" className="w-full" id={id} onValueChange={value => onChange({ role: value === ALL ? undefined : value })} options={[...ROLE_OPTIONS]} value={search.role ?? ALL} />}
                </FilterField>
                <FilterField label="Relationship">
                    {id => <FilterSelect aria-label="Relationship" className="w-full" id={id} onValueChange={value => onChange({ active: value === "true" ? true : undefined })} options={[...ACTIVE_OPTIONS]} value={search.active ? "true" : ALL} />}
                </FilterField>
                <FilterField label="Kind">
                    {id => <FilterSelect aria-label="Kind" className="w-full" id={id} onValueChange={value => onChange({ kind: value === ALL ? undefined : value })} options={[...KIND_OPTIONS]} value={search.kind ?? ALL} />}
                </FilterField>
            </FilterBar>
            <InsidersList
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
