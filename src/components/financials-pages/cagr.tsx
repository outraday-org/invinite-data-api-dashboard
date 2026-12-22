import * as React from "react";

import type { MetricsTableRow } from "@/components/financial-metrics/financial-metrics-table";
import type { MetricsListState } from "@/components/financial-metrics/metrics-list-body";
import type { V2CagrCalculation, V2CagrHorizon, V2CagrPeriod, V2CagrResponse } from "@/lib/api/types";

import { ExportMenu } from "@/components/api/export-menu";
import { FinancialMetricsTable } from "@/components/financial-metrics/financial-metrics-table";
import { MetricsListBody } from "@/components/financial-metrics/metrics-list-body";
import { FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { cagrCalculationsSupported } from "@/lib/api/cagr-capability";
import { useV2CagrInfinite } from "@/lib/api/queries";
import { exportHistory } from "@/lib/financials/history-display";
import { financialMetricLabel } from "@/lib/financials/metric-labels";
import { periodLabel } from "@/lib/financials/statements";
import { formatFractionPercentCompact } from "@/lib/utils";

import type { FinancialsTabProps } from "./financials-frame";

import { CagrCell } from "./cagr-cell";
import { FINANCIAL_HISTORY_FILTERS, financialsFilterCount, FinancialsFrame } from "./financials-frame";
import { useFinancialsSearch } from "./financials-search";
import { FiscalYearRange } from "./fiscal-year-range";
import { PointInTimeBanner, PointInTimeControls } from "./point-in-time";

/** Periods per page of `/v1/metrics/cagr`: one row per period and horizon (every horizon = three rows per period). */
const CAGR_PERIODS = 8;

type HorizonFilter = "3" | "5" | "10" | "all";

/** The select's value → `horizon=` (`all` = not sent: every horizon). */
const HORIZONS: Record<HorizonFilter, undefined | V2CagrHorizon> = { 3: 3, 5: 5, 10: 10, all: undefined };

const cagrPeriodOptions: Array<{ label: string; value: HorizonFilter }> = [
    { label: "All Periods", value: "all" },
    { label: "3 Year CAGR", value: "3" },
    { label: "5 Year CAGR", value: "5" },
    { label: "10 Year CAGR", value: "10" },
];

/** The CAGR table: one line per metric × horizon (longest horizon first within a metric), one value per period. */
type CagrTableRow = MetricsTableRow & {
    calculations: Record<string, undefined | V2CagrCalculation>;
    horizon: number;
};

const fiscalKey = (period: V2CagrPeriod) => `${period.fiscal_year}:${period.fiscal_quarter}`;

/** Annual fiscal anchors sharing a year must not overwrite one another in the pivot. */
function cagrPeriodLabel(period: V2CagrPeriod, periods: ReadonlyArray<V2CagrPeriod>): string {
    const ambiguous = periods.some(other => other.fiscal_year === period.fiscal_year && other.fiscal_quarter !== period.fiscal_quarter);

    return ambiguous ? `FY${period.fiscal_year} Q${period.fiscal_quarter}` : periodLabel(period);
}

export function completeCagrPeriods(periods: ReadonlyArray<V2CagrPeriod>, hasMore: boolean): Array<V2CagrPeriod> {
    const identities = [...new Set(periods.map(fiscalKey))];

    if (!hasMore || identities.length < 2) return [...periods];

    return periods.filter(period => fiscalKey(period) !== identities.at(-1));
}

export function cagrRows(periods: ReadonlyArray<V2CagrPeriod>): Array<CagrTableRow> {
    const rowMap = new Map<string, CagrTableRow & { metricId: string }>();

    for (const period of periods) {
        const label = cagrPeriodLabel(period, periods);

        for (const metricId of new Set([...Object.keys(period.calculations ?? {}), ...Object.keys(period.facts)])) {
            const key = `${metricId}:${period.horizon}`;

            let row = rowMap.get(key);

            if (!row) {
                row = { calculations: {}, horizon: period.horizon, key, label: `${financialMetricLabel(metricId)} (${period.horizon}Y CAGR)`, metricId, qualities: {}, reasonCodes: {}, sources: {}, values: {} };

                rowMap.set(key, row);
            }

            const calculation = period.calculations?.[metricId];

            row.calculations[label] = calculation;

            if (row.sources && period.source) row.sources[label] = period.source;

            const numericValue = calculation && calculation.status !== "computed" && calculation.status !== "not_evaluated"
                ? undefined
                : period.facts[metricId] ?? (calculation?.status === "computed" ? calculation.value : undefined);

            row.values[label] = numericValue;

            if (row.qualities) {
                if (Object.hasOwn(period.quality, metricId)) {
                    row.qualities[label] = period.quality[metricId];
                }
                else if (numericValue !== undefined) {
                    // Absence of quality on a numeric value is unknown (null), never reported.
                    row.qualities[label] = null;
                }
            }

            if (row.reasonCodes) {
                row.reasonCodes[label] = Object.hasOwn(period.reason_codes, metricId) ? period.reason_codes[metricId] : [];
            }
        }
    }

    return [...rowMap.values()]
        .sort((a, b) => a.metricId.localeCompare(b.metricId) || b.horizon - a.horizon);
}

/** The CAGR list (pure): a column only once every horizon of its period is loaded (`completePeriodsOnly`). */
export function CagrView({ pages, ...state }: MetricsListState & { pages: ReadonlyArray<V2CagrResponse> }) {
    const periods = React.useMemo(
        () => completeCagrPeriods(pages.flatMap(page => page.data), state.hasNextPage),
        [pages, state.hasNextPage],
    );

    const labels = React.useMemo(() => [...new Set(periods.map(period => cagrPeriodLabel(period, periods)))], [periods]);

    const rows = React.useMemo(() => cagrRows(periods), [periods]);

    const pointInTime = pages.at(0)?.meta.point_in_time;

    const actions = (
        <ExportMenu
            config={{ dataset: "cagr", scope: periods.at(0)?.company.ticker ?? "financials", selection: exportHistory(pointInTime) }}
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
            title="Failed to load CAGR financials"
        >
            <FinancialMetricsTable
                actions={actions}
                connectNulls={false}
                formatValue={formatFractionPercentCompact}
                periodLabels={labels}
                pointInTime={pointInTime}
                renderCell={(row, period, value) => (
                    <CagrCell
                        calculation={row.calculations[period]}
                        horizon={row.horizon}
                        metric={row.label}
                        period={period}
                        quality={row.qualities && Object.hasOwn(row.qualities, period) ? row.qualities[period] : undefined}
                        reasonCodes={row.reasonCodes?.[period]}
                        value={value}
                    />
                )}
                rows={rows}
            />
        </MetricsListBody>
    );
}

/** The page body of the Financials route's tab (`/$ticker/financials?view=`). */
export function CagrFinancials({ tabs, ticker }: FinancialsTabProps) {
    const [search, update] = useFinancialsSearch();

    const horizon: HorizonFilter = search.horizon ?? "all";

    // The API computes CAGR from annual periods only, regardless of the other tabs' period filter.
    const { data, error, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } = useV2CagrInfinite({
        asOf: search.asOf,
        company: ticker,
        expand: cagrCalculationsSupported() ? "calculations" : undefined,
        filing: search.filing,
        fiscalYearGte: search.fyFrom,
        fiscalYearLte: search.fyTo,
        horizon: HORIZONS[horizon],
        limit: horizon === "all" ? CAGR_PERIODS * 3 : CAGR_PERIODS,
        period: "annual",
    });

    return (
        <FinancialsFrame
            activeCount={financialsFilterCount(search, FINANCIAL_HISTORY_FILTERS)}
            description="Compound annual growth rates by metric."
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
                <FilterSelect aria-label="Horizon" className="w-[160px]" onValueChange={value => update({ horizon: value === "all" ? undefined : value })} options={cagrPeriodOptions} value={horizon} />
            )}
        >
            <PointInTimeBanner onClear={() => update({ asOf: undefined, filing: undefined })} pointInTime={data?.pages.at(0)?.meta.point_in_time} selection={search} />
            <CagrView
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
