import type { ColumnDef } from "@tanstack/react-table";

import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";

import type { V2Dividend, V2DividendsResponse, V2DividendsSort } from "@/lib/api/types";

import { AlertEntryPoints, ENTRY_TYPES } from "@/components/alerts/create-alert-button";
import { DividendHistory } from "@/components/charts/dividend-history";
import { DividendSummaryView } from "@/components/dividends/dividend-summary";
import { DataTable } from "@/components/ui/data-table";
import { DayRange } from "@/components/ui/day-range";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { PageHeader } from "@/components/ui/page-header";
import { RequestErrorState } from "@/components/ui/request-error-state";
import { useV2DividendsInfinite, useV2DividendSummary } from "@/lib/api/queries";
import { dividendCurrency } from "@/lib/dividends/history";
import { DASH, formatDay, formatMoney } from "@/lib/format";
import { tickerHead } from "@/lib/layout";
import { rawCatalogLabel, useDividendTypeNames } from "@/lib/reference/catalog-labels";
import { IN_PLACE, optionalDay, optionalEnum, orderedWindow } from "@/lib/url-state";

const SORTS = ["-ex_date", "ex_date", "-pay_date", "pay_date"] as const satisfies ReadonlyArray<V2DividendsSort>;

const DEFAULT_SORT = "-ex_date";

/** `?from=&to=` = the ex-dividend day range (`ex_date.gte` / `.lte`), `?sort=` (absent = newest ex-date first). */
const dividendsSearchSchema = z.object({
    from: optionalDay(),
    sort: optionalEnum(SORTS),
    to: optionalDay(),
});

export type DividendsSearch = z.infer<typeof dividendsSearchSchema>;

export const Route = createFileRoute("/$ticker/dividends/")({
    component: DividendsPage,
    head: ({ params }) => tickerHead(params.ticker, "Dividends"),
    validateSearch: dividendsSearchSchema,
});

const FREQUENCY_LABELS: Record<number, string> = {
    1: "Annual",
    2: "Semi-annual",
    4: "Quarterly",
    12: "Monthly",
};

/** The payment frequency per year in words ("Quarterly"); an undocumented count as "N× a year"; none = "—". */
export function dividendFrequencyLabel(frequency: null | number | undefined) {
    if (frequency === null || frequency === undefined || !Number.isFinite(frequency) || frequency <= 0) return "—";

    return FREQUENCY_LABELS[frequency] ?? `${frequency}× a year`;
}

/** A catalog name when known, raw code while loading/on failure, and a dash when no type was supplied. */
export function dividendTypeLabel(code: null | string | undefined, name: (value: string) => string = rawCatalogLabel) {
    return code ? name(code) : DASH;
}

const SORT_OPTIONS = [
    { label: "Ex-date, newest first", value: "-ex_date" },
    { label: "Ex-date, oldest first", value: "ex_date" },
    { label: "Pay date, newest first", value: "-pay_date" },
    { label: "Pay date, oldest first", value: "pay_date" },
] satisfies Array<{ label: string; value: (typeof SORTS)[number] }>;

const columns = (typeName: (value: string) => string): Array<ColumnDef<V2Dividend>> => [
    { cell: ({ row }) => formatDay(row.original.ex_dividend_date), header: "Ex-date", id: "ex_dividend_date" },
    { cell: ({ row }) => formatDay(row.original.declaration_date), header: "Declared", id: "declaration_date" },
    { cell: ({ row }) => formatDay(row.original.record_date), header: "Record", id: "record_date" },
    { cell: ({ row }) => formatDay(row.original.pay_date), header: "Payable", id: "pay_date" },
    { cell: ({ row }) => <span title={row.original.dividend_type || undefined}>{dividendTypeLabel(row.original.dividend_type, typeName)}</span>, header: "Type", id: "dividend_type" },
    { cell: ({ row }) => dividendFrequencyLabel(row.original.frequency), header: "Frequency", id: "frequency" },
    {
        // Per-share amounts keep up to 4 decimals ($0.2625), in the payment's own currency; unknown = the bare number.
        cell: ({ row }) => (
            <div className="text-right tabular-nums" title={row.original.currency ?? "Currency not stated"}>
                {formatMoney(row.original.cash_amount, { currency: dividendCurrency(row.original), maximumFractionDigits: 4 })}
            </div>
        ),
        header: () => <div className="text-right">Amount</div>,
        id: "cash_amount",
    },
];

/** The request of a search state: the range as `ex_date.gte` / `.lte` (a swapped range is put in order), the sort. */
export function dividendsRequest(ticker: string, search: DividendsSearch) {
    const { from, to } = orderedWindow({ from: search.from, to: search.to });

    return { exDateGte: from, exDateLte: to, limit: 40, sort: search.sort ?? DEFAULT_SORT, symbol: ticker } as const;
}

/** The dividends list (pure). */
export function DividendsView({ error, filtered, hasNextPage, isFetchingNextPage, isLoading, onLoadMore, pages, ticker, typeName = rawCatalogLabel }: {
    error: unknown;
    /** A day range is set: an empty answer means "none in this range". */
    filtered: boolean;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isLoading: boolean;
    onLoadMore: () => void;
    pages: ReadonlyArray<V2DividendsResponse>;
    ticker: string;
    typeName?: (value: string) => string;
}) {
    const dividends = React.useMemo(() => pages.flatMap(page => page.data), [pages]);

    return (
        <div className="space-y-6">
            <DividendHistory
                incomplete={filtered || hasNextPage || Boolean(error) || pages.some(page => page.meta.coverage?.state !== "complete")}
                rows={dividends}
            />
            <DataTable
                columns={columns(typeName)}
                emptyText={filtered ? "No dividends with an ex-date in this range." : "No dividends available."}
                // A 404 `not_covered` ("No dividend data is available for VOO") is a state, not "Failed to load" (UI walk F093).
                errorState={error
                    ? (
                            <RequestErrorState
                                error={error}
                                notFound={{ badge: "Not covered" }}
                                tier={{ badge: "FREE", title: "Your plan does not include dividends" }}
                                title="Failed to load dividends"
                            />
                        )
                    : null}
                exportConfig={{ dataset: "dividends", scope: ticker }}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                isLoading={isLoading}
                onLoadMore={onLoadMore}
                operationId="listDividends"
                rows={dividends}
            />
        </div>
    );
}

function DividendsPage() {
    const typeName = useDividendTypeNames();

    const { ticker } = Route.useParams();

    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = (patch: Partial<DividendsSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const { data, error, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } = useV2DividendsInfinite(dividendsRequest(ticker, search));

    const summary = useV2DividendSummary(ticker);

    // The day range counts once; a sort other than the default counts too.
    const activeCount = Number(Boolean(search.from || search.to)) + Number(Boolean(search.sort));

    return (
        <div className="flex flex-col gap-6">
            <PageHeader actions={<AlertEntryPoints symbol={ticker} types={ENTRY_TYPES.dividends} />} description="Cash dividends; filter by ex-dividend date and sort by ex-date or pay date." title="Dividends" />
            <DividendSummaryView error={summary.error} isLoading={summary.isLoading} summary={summary.data} />
            <FilterBar activeCount={activeCount} onReset={() => onChange({ from: undefined, sort: undefined, to: undefined })}>
                <FilterField label="Ex-date" span={2}>
                    <DayRange from={search.from} labels={{ from: "Ex-date from", to: "Ex-date to" }} onChange={onChange} to={search.to} />
                </FilterField>
                <FilterField label="Sort">
                    {id => <FilterSelect aria-label="Sort" className="w-full" id={id} onValueChange={value => onChange({ sort: value === DEFAULT_SORT ? undefined : value })} options={SORT_OPTIONS} value={search.sort ?? DEFAULT_SORT} />}
                </FilterField>
            </FilterBar>
            <DividendsView
                error={error}
                filtered={Boolean(search.from || search.to)}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                isLoading={isLoading}
                onLoadMore={() => void fetchNextPage()}
                pages={data?.pages ?? []}
                ticker={ticker}
                typeName={typeName}
            />
        </div>
    );
}
