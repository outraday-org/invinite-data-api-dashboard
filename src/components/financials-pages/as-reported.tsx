import * as React from "react";

import type { V2DisplaySign, V2FinancialsView } from "@/lib/api/types";

import { FinancialsStatementsView, ViewButtons } from "@/components/financials-presentation/financials-statements-view";
import { PeriodTypeButtons } from "@/components/financials-presentation/period-type-buttons";
import { StatementSelect } from "@/components/financials-presentation/statement-select";
import { Button } from "@/components/ui/button";
import { usePlanAllows } from "@/components/ui/credit-hint";
import { FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { isTierError } from "@/lib/api/errors";

import type { FinancialsTabProps } from "./financials-frame";

import { CadenceFallbackNotice, useCadenceFallback } from "./cadence-fallback";
import { FINANCIAL_HISTORY_FILTERS, financialsFilterCount, FinancialsFrame } from "./financials-frame";
import { useFinancialsSearch } from "./financials-search";
import { FiscalYearRange } from "./fiscal-year-range";
import { FlowFinancials } from "./flow";
import { CompanyPointInTimeControls, PointInTimeBanner } from "./point-in-time";

/** Periods per page of `/v1/financials/as-reported*` (one row per period; "Load more" adds older ones). */
const STATEMENT_PAGE = 8;

const DISPLAY_SIGN_OPTIONS: Array<{ label: string; value: V2DisplaySign }> = [
    { label: "Signs as filed", value: "as_filed" },
    { label: "Cash-flow direction", value: "cash_flow_direction" },
];

/** The operations behind the views. */
const AS_REPORTED_VIEW_OPERATIONS = {
    detailed: "getAsReportedFinancialsDetailed",
    presentation: "getAsReportedFinancialsPresentation",
} as const;

/** Each view's subtitle. */
const VIEW_SUBTITLES: Record<V2FinancialsView, string> = {
    detailed: `Line items with the company's captions, formula and source filing per value`,
    presentation: `Financial data reported by the company (tree / presentation format)`,
    summary: "Financial data reported by the company across eligible XBRL and HTML filing sources",
};

/** The page body of the Financials route's tab (`/$ticker/financials?view=`): the statement tables, or `?layout=flow` the Sankey. */
export function AsReportedFinancials(props: FinancialsTabProps) {
    const [search] = useFinancialsSearch();

    return search.layout === "flow" ? <FlowFinancials basis="as-reported" {...props} /> : <AsReportedTables {...props} />;
}

function AsReportedTables({ tabs, ticker }: FinancialsTabProps) {
    const [search, update] = useFinancialsSearch();

    const statement = search.statement ?? "income-statement";

    // The default view is the presentation tree; a plan without it (`useMe()`'s plan vs the operation's `x-tier`)
    // starts at the summary before any request, and a refusal still falls back. A view the reader picks (`?layout=`)
    // is kept (its refusal is the view's notice).
    const pickedView = search.layout === "flow" ? null : (search.layout ?? null);

    const presentationAllowed = usePlanAllows("getAsReportedFinancialsPresentation");

    const [presentationRefused, setPresentationRefused] = React.useState(false);

    const view: V2FinancialsView = pickedView ?? (presentationRefused || presentationAllowed === false ? "summary" : "presentation");

    const reportedOnly = search.reportedOnly ?? false;

    const displaySign: V2DisplaySign = search.sign ?? "as_filed";

    // `/v1/financials/as-reported[/detailed|/presentation]`; `reported_only` / `display_sign` sent only when changed
    // from the API defaults (false / as_filed), so the default view keeps one cache key.
    const {
        dismiss,
        dismissed,
        effectivePeriod,
        error,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isLoading,
        notice,
        pages,
    } = useCadenceFallback({
        asOf: search.asOf,
        basis: "as-reported",
        company: ticker,
        displaySign: displaySign === "as_filed" ? undefined : displaySign,
        filing: search.filing,
        fiscalYearGte: search.fyFrom,
        fiscalYearLte: search.fyTo,
        limit: STATEMENT_PAGE,
        reportedOnly: reportedOnly || undefined,
        requestedPeriod: search.period,
        statement,
        view,
    });

    const scope = {
        asOf: search.asOf,
        company: ticker,
        displaySign: displaySign === "as_filed" ? undefined : displaySign,
        filing: search.filing,
        period: effectivePeriod,
        reportedOnly: reportedOnly || undefined,
    };

    React.useEffect(() => {
        if (pickedView === null && view === "presentation" && isTierError(error)) setPresentationRefused(true);
    }, [error, pickedView, view]);

    const selectPeriod = React.useCallback((period: "annual" | "ytd") => update({ period }), [update]);

    return (
        <FinancialsFrame
            activeCount={financialsFilterCount(search, [...FINANCIAL_HISTORY_FILTERS, ["sign"], ["reportedOnly"]])}
            description={VIEW_SUBTITLES[view]}
            filters={(
                <>
                    <FilterField label="Fiscal years">
                        <FiscalYearRange from={search.fyFrom} onChange={update} to={search.fyTo} />
                    </FilterField>
                    <CompanyPointInTimeControls asOf={search.asOf} basis="as_reported" company={ticker} filing={search.filing} onChange={update} period={effectivePeriod} statement={statement} />
                    <FilterField label="Signs">
                        {id => <FilterSelect aria-label="Display sign" className="w-full" id={id} onValueChange={value => update({ sign: value === "as_filed" ? undefined : value })} options={DISPLAY_SIGN_OPTIONS} value={displaySign} />}
                    </FilterField>
                    <FilterField label="Reported values">
                        <Button
                            aria-pressed={reportedOnly}
                            className="w-full"
                            onClick={() => update({ reportedOnly: reportedOnly ? undefined : true })}
                            title="Show only directly reported values from eligible XBRL and HTML filings; excludes calculated, estimated and unknown values"
                            variant={reportedOnly ? "default" : "outline"}
                        >
                            Reported only
                        </Button>
                    </FilterField>
                </>
            )}
            onReset={() => update({ asOf: undefined, filing: undefined, fyFrom: undefined, fyTo: undefined, reportedOnly: undefined, sign: undefined })}
            tabs={tabs}
            what={(
                <>
                    <StatementSelect onValueChange={value => update({ chart: undefined, statement: value === "income-statement" ? undefined : value })} value={statement} />
                    <ViewButtons badges={AS_REPORTED_VIEW_OPERATIONS} onValueChange={value => update({ chart: undefined, layout: value })} value={view} />
                    <PeriodTypeButtons onValueChange={value => update({ period: value })} value={effectivePeriod} />
                </>
            )}
        >
            <PointInTimeBanner onClear={() => update({ asOf: undefined, filing: undefined })} pointInTime={pages.at(0)?.meta.point_in_time} selection={search} />
            {notice?.kind === "auto-switched" && (
                <CadenceFallbackNotice dismissed={dismissed} notice={notice} onDismiss={dismiss} onSelectPeriod={selectPeriod} />
            )}
            <FinancialsStatementsView
                basis="as-reported"
                emptyContent={notice?.kind === "explicit-empty" ? <CadenceFallbackNotice notice={notice} onSelectPeriod={selectPeriod} /> : undefined}
                error={error}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                isLoading={isLoading}
                onLoadMore={() => fetchNextPage()}
                pages={pages}
                reportedScope={{ ...scope, statement }}
                statement={statement}
                view={view}
            />
        </FinancialsFrame>
    );
}
