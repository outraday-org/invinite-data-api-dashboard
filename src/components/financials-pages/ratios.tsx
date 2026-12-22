import * as React from "react";

import type { MetricsTableRow } from "@/components/financial-metrics/financial-metrics-table";
import type { MetricsListState } from "@/components/financial-metrics/metrics-list-body";
import type { V2RatioCategory, V2RatioPeriod, V2RatiosResponse } from "@/lib/api/types";

import { ExportMenu } from "@/components/api/export-menu";
import { FinancialMetricsTable } from "@/components/financial-metrics/financial-metrics-table";
import { MetricsListBody } from "@/components/financial-metrics/metrics-list-body";
import { PeriodTypeButtons } from "@/components/financials-presentation/period-type-buttons";
import { FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { useV2RatiosInfinite } from "@/lib/api/queries";
import { exportHistory } from "@/lib/financials/history-display";
import { financialMetricLabel } from "@/lib/financials/metric-labels";
import { periodLabel, periodLabels } from "@/lib/financials/statements";
import { formatNumberEnCompact } from "@/lib/utils";

import type { FinancialsTabProps } from "./financials-frame";

import { FINANCIAL_HISTORY_FILTERS, financialsFilterCount, FinancialsFrame } from "./financials-frame";
import { useFinancialsSearch } from "./financials-search";
import { FiscalYearRange } from "./fiscal-year-range";
import { PointInTimeBanner, PointInTimeControls } from "./point-in-time";

/** Periods per page of `/v1/metrics/ratios` (one row per period). */
const RATIOS_PAGE = 8;

const ALL = "all";

const ratioCategoryOptions: Array<{ label: string; value: typeof ALL | V2RatioCategory }> = [
    { label: "All Categories", value: ALL },
    { label: "Valuation", value: "valuation" },
    { label: "Profitability", value: "profitability" },
    { label: "Liquidity", value: "liquidity" },
    { label: "Leverage", value: "leverage" },
    { label: "Efficiency", value: "efficiency" },
];

const formatCategoryLabel = (category: string) =>
    category
        .replace(/_/g, " ")
        .replace(/\b\w/g, char => char.toUpperCase());

const percentText = (value: number) => `${formatNumberEnCompact(value)}%`;

/** The ratios table: one line per metric × category (`ratios.{category}.{metric_id}`), one value per period. */
export function ratioRows(periods: ReadonlyArray<V2RatioPeriod>): Array<MetricsTableRow> {
    const rowMap = new Map<string, MetricsTableRow>();

    for (const period of periods) {
        const label = periodLabel(period);

        for (const [category, facts] of Object.entries(period.ratios)) {
            for (const [metricId, value] of Object.entries(facts)) {
                const key = `${metricId}:${category}`;

                let row = rowMap.get(key);

                if (!row) {
                    row = {
                        formatValue: metricId.endsWith("_pct") ? percentText : undefined,
                        group: financialMetricLabel(metricId),
                        key,
                        label: formatCategoryLabel(category),
                        metricId,
                        qualities: {},
                        reasonCodes: {},
                        sources: {},
                        values: {},
                    };

                    rowMap.set(key, row);
                }

                row.values[label] = value;

                if (row.qualities) {
                    row.qualities[label] = Object.hasOwn(period.quality, metricId) ? period.quality[metricId] : null;
                }

                if (row.reasonCodes) {
                    row.reasonCodes[label] = Object.hasOwn(period.reason_codes, metricId) ? period.reason_codes[metricId] : [];
                }

                if (row.sources && period.source) row.sources[label] = period.source;
            }
        }
    }

    return [...rowMap.values()].sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.label.localeCompare(b.label));
}

/** The ratios list (pure): state, coverage, the table over the loaded periods and "Load more". */
export function RatiosView({ pages, ...state }: MetricsListState & { pages: ReadonlyArray<V2RatiosResponse> }) {
    const periods = React.useMemo(() => pages.flatMap(page => page.data), [pages]);

    const labels = React.useMemo(() => periodLabels(periods), [periods]);

    const rows = React.useMemo(() => ratioRows(periods), [periods]);

    const pointInTime = pages.at(0)?.meta.point_in_time;

    const actions = (
        <ExportMenu
            config={{ dataset: "ratios", scope: periods.at(0)?.company.ticker ?? "financials", selection: exportHistory(pointInTime) }}
            failed={Boolean(state.error)}
            hasNextPage={false}
            isFetchingNextPage={false}
            rows={periods}
        />
    );

    return (
        <MetricsListBody
            coverage={pages.at(0)?.meta.coverage}
            emptyText="No financial data available."
            hasRows={rows.length > 0}
            loadedPages={pages.length}
            state={state}
            title="Failed to load ratio financials"
        >
            <FinancialMetricsTable actions={actions} groupLabel="Metric" labelHeader="Category" periodLabels={labels} pointInTime={pointInTime} rows={rows} />
        </MetricsListBody>
    );
}

/** The page body of the Financials route's tab (`/$ticker/financials?view=`). */
export function RatiosFinancials({ tabs, ticker }: FinancialsTabProps) {
    const [search, update] = useFinancialsSearch();

    const periodType = search.period ?? "quarterly";

    const category: typeof ALL | V2RatioCategory = search.category ?? ALL;

    // `/v1/metrics/ratios?company=<ticker>&period=<type>[&category=<one>]`, newest first.
    const { data, error, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } = useV2RatiosInfinite({
        asOf: search.asOf,
        category: category === ALL ? undefined : [category],
        company: ticker,
        filing: search.filing,
        fiscalYearGte: search.fyFrom,
        fiscalYearLte: search.fyTo,
        limit: RATIOS_PAGE,
        period: periodType,
    });

    return (
        <FinancialsFrame
            activeCount={financialsFilterCount(search, FINANCIAL_HISTORY_FILTERS)}
            description="Financial ratios grouped by category."
            filters={(
                <>
                    <FilterField label="Fiscal years">
                        <FiscalYearRange from={search.fyFrom} onChange={update} to={search.fyTo} />
                    </FilterField>
                    <PointInTimeControls asOf={search.asOf} directAccession filing={search.filing} onChange={update} />
                </>
            )}
            onReset={() => update({ asOf: undefined, filing: undefined, fyFrom: undefined, fyTo: undefined })}
            tabs={tabs}
            what={(
                <>
                    <FilterSelect aria-label="Ratio category" className="w-[180px]" onValueChange={value => update({ category: value === ALL ? undefined : value })} options={ratioCategoryOptions} value={category} />
                    <PeriodTypeButtons onValueChange={value => update({ period: value === "quarterly" ? undefined : value })} value={periodType} />
                </>
            )}
        >
            <PointInTimeBanner onClear={() => update({ asOf: undefined, filing: undefined })} pointInTime={data?.pages.at(0)?.meta.point_in_time} selection={search} />
            <RatiosView
                error={error}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                isLoading={isLoading}
                onLoadMore={() => fetchNextPage()}
                pages={data?.pages ?? []}
            />
        </FinancialsFrame>
    );
}
