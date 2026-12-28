import * as React from "react";

import type { MetricsListState } from "@/components/financial-metrics/metrics-list-body";
import type { OperationId } from "@/lib/api/operations.gen";
import type { AsReportedPageScope } from "@/lib/api/queries";
import type { StatementType, V2FinancialsBasis, V2FinancialsView, V2StatementPeriod, V2StatementsResponse } from "@/lib/api/types";

import { ExportMenu } from "@/components/api/export-menu";
import { MetricsListBody } from "@/components/financial-metrics/metrics-list-body";
import { PlanBadge } from "@/components/ui/credit-hint";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { exportHistory } from "@/lib/financials/history-display";
import { hasStatement, presentationPeriods, statementColumns, statementLines } from "@/lib/financials/statements";

import { FinancialsFlatTable } from "./financials-flat-table";
import { FinancialsPresentationTable } from "./financials-presentation-table";
import { sharedReportedCurrency, statementCurrencies } from "./reported-format";

const VIEW_OPTIONS: Array<{ label: string; value: "flow" | V2FinancialsView }> = [
    { label: "Standard", value: "summary" },
    { label: "Detailed", value: "detailed" },
    { label: "Presentation", value: "presentation" },
    // The Sankey of the same statement (backend statement-sankey): not an API view, so it never has a plan badge.
    { label: "Flow", value: "flow" },
];

/**
 * The view switch of the statement pages (summary / detailed / presentation / flow), the same for both bases: a segmented
 * control; a view whose operation the plan lacks carries its generated plan badge.
 */
export function ViewButtons({ badges, onValueChange, value }: {
    /** The operation behind a view: its plan badge shows before any request when the plan lacks it (O6). */
    badges?: Partial<Record<V2FinancialsView, OperationId>>;
    onValueChange: (value: "flow" | V2FinancialsView) => void;
    value: "flow" | V2FinancialsView;
}) {
    const options = VIEW_OPTIONS.map((option) => {
        const operationId = option.value === "flow" ? undefined : badges?.[option.value];

        return { ...option, badge: operationId ? <PlanBadge operationId={operationId} /> : undefined };
    });

    return <SegmentedButtons aria-label="View" onChange={onValueChange} options={options} value={value} />;
}

/** Where "Explain this number" lives: the detailed view (a standardized fact id, an as-reported value's own lineage). */
const EXPLAIN_HINTS: Record<V2FinancialsBasis, Record<V2FinancialsView, string>> = {
    "as-reported": {
        detailed: "Click a value to inspect its quality, exact formula breakdown, operands and source filing.",
        presentation: "Click a value to inspect its quality, formula breakdown and source filing.",
        summary: "Click a reported value to see every filing that stated it; switch to Detailed for full formula breakdowns.",
    },
    "standardized": {
        detailed: "Click a value to inspect its quality, mapping rule, exact formula breakdown and source filing.",
        presentation: "Quality markers show calculated (◇), estimated (≈) and unknown (?) values; switch to Detailed for full formula breakdowns.",
        summary: "Quality markers show calculated (◇), estimated (≈) and unknown (?) values; switch to Detailed for full formula breakdowns.",
    },
};

export const STATEMENTS_PENDING_TITLE = "Statements are being prepared — asked again in 30 s";

/**
 * A statement page's body (pure): the request's state, the coverage notice, the table of the chosen view (flat for
 * summary / detailed, the tree for presentation) over the loaded periods (newest first), and "Load more" (older
 * periods by `next_cursor`).
 */
export function FinancialsStatementsView({
    basis,
    emptyContent,
    pages,
    reportedScope,
    statement,
    view,
    ...state
}: MetricsListState & {
    basis: V2FinancialsBasis;
    emptyContent?: React.ReactNode;
    pages: ReadonlyArray<V2StatementsResponse>;
    reportedScope?: AsReportedPageScope;
    statement: StatementType;
    view: V2FinancialsView;
}) {
    const rows = React.useMemo(() => pages.flatMap<V2StatementPeriod>(page => page.data), [pages]);

    const columns = React.useMemo(() => statementColumns(rows, statement), [rows, statement]);

    const lines = React.useMemo(
        () => (view === "presentation" ? [] : statementLines(rows, statement, basis === "standardized")),
        [basis, rows, statement, view],
    );

    const trees = React.useMemo(() => (view === "presentation" ? presentationPeriods(rows, statement, basis === "as-reported") : []), [basis, rows, statement, view]);

    const meta = pages.at(0)?.meta;

    const pointInTime = meta?.point_in_time;

    const scopeKey = JSON.stringify([statement, view, reportedScope, pointInTime]);

    const selection = exportHistory(pointInTime);

    const actions = selection && (
        <ExportMenu
            config={{ dataset: `${basis}-${statement}-presentation`, scope: rows.at(0)?.company.ticker ?? "financials", selection }}
            failed={Boolean(state.error)}
            hasNextPage={false}
            isFetchingNextPage={false}
            rows={rows}
        />
    );

    const isReportedPresentation = basis === "as-reported" && view === "presentation";

    const currencies = React.useMemo(() => statementCurrencies(pages), [pages]);

    const sharedCurrency = React.useMemo(() => sharedReportedCurrency(pages), [pages]);

    const flatCurrencyHint = sharedCurrency
        ? `Values in ${sharedCurrency}`
        : currencies.length > 1
            ? `Mixed currencies (${currencies.join(", ")}) — see period currency`
            : null;

    // The line above the table: the currency (only when verified across all loaded pages/periods) and explain hint.
    const toolbar = (
        <>
            {!isReportedPresentation && flatCurrencyHint && <span data-testid="financials-meta">{flatCurrencyHint}</span>}
            <span data-testid="explain-hint">{EXPLAIN_HINTS[basis][view]}</span>
        </>
    );

    return (
        <MetricsListBody
            coverage={meta?.coverage}
            emptyContent={emptyContent}
            emptyText="No financial data available."
            hasRows={hasStatement(rows, statement)}
            loadedPages={pages.length}
            pendingTitle={STATEMENTS_PENDING_TITLE}
            state={state}
            title="Failed to load financials"
            toolbar={undefined}
        >
            {view === "presentation"
                ? (
                        <FinancialsPresentationTable
                            actions={actions}
                            asReported={basis === "as-reported"}
                            key={scopeKey}
                            periods={trees}
                            pointInTime={pointInTime}
                            reportedCurrency={isReportedPresentation ? sharedCurrency : undefined}
                            reportedScope={reportedScope}
                            statement={statement}
                            toolbar={toolbar}
                        />
                    )
                : <FinancialsFlatTable cik={rows.at(0)?.company.cik ?? null} columns={columns} filedValues={basis === "as-reported"} key={scopeKey} lines={lines} pointInTime={pointInTime} reportedScope={reportedScope} rows={rows} toolbar={toolbar} />}
        </MetricsListBody>
    );
}
