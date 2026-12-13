import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import type { FiscalPeriodType, StatementType, V2Segment, V2StatementPeriod } from "@/lib/api/types";
import type { FlowSegmentChoice, SegmentAttachment } from "@/lib/financials/flow/segments";
import type { FlowBasis, FlowColorMode } from "@/lib/financials/flow/types";

import { FinancialsStateNotice } from "@/components/financial-metrics/metrics-list-body";
import { FlowDiagram } from "@/components/financials-flow/flow-diagram";
import { FlowTotalsOnly } from "@/components/financials-flow/flow-totals-only";
import { ViewButtons } from "@/components/financials-presentation/financials-statements-view";
import { PeriodTypeButtons } from "@/components/financials-presentation/period-type-buttons";
import { StatementSelect } from "@/components/financials-presentation/statement-select";
import { Button } from "@/components/ui/button";
import { tierLabel } from "@/components/ui/credit-hint";
import { FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { Notice } from "@/components/ui/notice";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { Skeleton } from "@/components/ui/skeleton";
import { errorDescription } from "@/lib/api/errors";
import { useV2FinancialsInfinite, useV2SegmentsInfinite } from "@/lib/api/queries";
import { NO_CALCULATION_TEXT } from "@/lib/financials/flow/build-flow-graph";
import { exportFlowPng, flowPngFileName } from "@/lib/financials/flow/export-png";
import { flowCurrency, flowFactsOf, flowMembersOf } from "@/lib/financials/flow/from-api";
import { FLOW_SEGMENT_MESSAGES } from "@/lib/financials/flow/segment-messages";
import { attachSegmentInputs, flowSegmentId, flowSegmentOptions } from "@/lib/financials/flow/segments";
import { statementFlowView } from "@/lib/financials/flow/statement-view";
import { isInstantSegmentId } from "@/lib/financials/segment-metrics";
import { filingSourceText } from "@/lib/financials/statements";
import { formatDay } from "@/lib/format";
import { statementLabel } from "@/lib/reference/catalog";

import type { FinancialsTabProps } from "./financials-frame";

import { financialsFilterCount, FinancialsFrame } from "./financials-frame";
import { useFinancialsSearch } from "./financials-search";
import { CompanyPointInTimeControls, PointInTimeBanner } from "./point-in-time";

/** Periods per page of the detailed statement (the same page size as the statement tabs). */
export const FLOW_PAGE = 8;

const DETAILED_OPERATIONS = { "as-reported": "getAsReportedFinancialsDetailed", "standardized": "getStandardizedFinancialsDetailed" } as const;

/** The colour mode switch of the toolbar (`?flowColors=`; by role = absent). */
const COLOR_OPTIONS = [
    { label: "By role", title: "Colour by role, with a legend", value: "role" },
    { label: "Per line", title: "One colour per line, bands blending from source to target", value: "node" },
] as const satisfies ReadonlyArray<{ label: string; title: string; value: FlowColorMode }>;

/** "FY2026 Q2" (quarterly / YTD / TTM) or "FY2026" (annual): the task's compact form, not `periodLabel`'s table header. */
export function flowPeriodText(row: Pick<V2StatementPeriod, "fiscal_quarter" | "fiscal_year" | "period">) {
    return row.period === "annual" || !row.fiscal_quarter ? `FY${row.fiscal_year}` : `FY${row.fiscal_year} Q${row.fiscal_quarter}`;
}

/** The toolbar's period line: "FY2026 Q2 · 10-Q · filed 2026-01-28". */
export function flowPeriodLabel(row: V2StatementPeriod) {
    return `${flowPeriodText(row)} · ${row.source.form} · filed ${formatDay(row.source.filed_at)}`;
}

/**
 * Segment rows per request: `/v1/segments` answers one family of ONE period (the quarter filter), so a page holds one
 * row per member of the family's axes; more is the rare very wide axis, said in a note (no second paid page).
 */
export const FLOW_SEGMENTS_PAGE = 100;

/**
 * The segment rows for the drawn period (none unless a segment input is chosen; goodwill only quarterly / annual). A
 * quarterly / YTD / TTM row asks its own quarter (`fiscal_quarter`, Data API 19.1.0); `samePeriod` in `segments.ts`
 * stays the guard.
 */
function useFlowSegments({ asOf, choice, enabled, filing, period, row, statement, ticker }: {
    asOf?: string;
    choice: FlowSegmentChoice;
    enabled: boolean;
    filing?: string;
    period: FiscalPeriodType;
    row: undefined | V2StatementPeriod;
    statement: StatementType;
    ticker: string;
}) {
    const segmentId = flowSegmentId(statement, choice);

    const periodAllowed = !segmentId || !isInstantSegmentId(segmentId) || period === "annual" || period === "quarterly";

    const active = Boolean(enabled && segmentId && row && periodAllowed);

    const query = useV2SegmentsInfinite({
        asOf,
        // "" = idle: no request (and no credit) unless a segment input is chosen.
        company: active ? ticker : "",
        filing,
        fiscalQuarter: row && row.period !== "annual" ? row.fiscal_quarter : undefined,
        fiscalYearGte: row?.fiscal_year,
        fiscalYearLte: row?.fiscal_year,
        limit: FLOW_SEGMENTS_PAGE,
        period,
        segmentIds: segmentId ? [segmentId] : undefined,
    });

    const rows: Array<V2Segment> = React.useMemo(() => query.data?.pages.flatMap(page => page.data) ?? [], [query.data]);

    const ready = query.isSuccess && query.data?.pages.at(0)?.meta.coverage?.state !== "pending";

    return { active, error: active ? query.error : null, isLoading: active && query.isLoading, periodAllowed, ready, rows, segmentId, truncated: active && query.hasNextPage };
}

/**
 * The Flow view of the Standardized / As reported tabs (`/$ticker/financials?layout=flow`, with `view=as-reported` or
 * the default standardized tab): the tab sets the `basis`, the view switch beside the statement and period selectors
 * leads back to the tables.
 */
export function FlowFinancials({ basis, tabs, ticker }: FinancialsTabProps & { basis: FlowBasis }) {
    const [search, update] = useFinancialsSearch();

    const statement = search.statement ?? "income-statement";

    const period = search.period ?? "quarterly";

    const choice: FlowSegmentChoice = search.flowSegments ?? "off";

    const colors: FlowColorMode = search.flowColors ?? "role";

    // As filed (`displaySign` undefined): the same cache entry as the as-reported tab's Detailed view without a fiscal-year window.
    const { data, error, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading, isSuccess } = useV2FinancialsInfinite({
        asOf: search.asOf,
        basis,
        company: ticker,
        displaySign: undefined,
        filing: search.filing,
        limit: FLOW_PAGE,
        period,
        statement: [statement],
        view: "detailed",
    });

    const pages = React.useMemo(() => data?.pages ?? [], [data]);

    const rows = React.useMemo(() => pages.flatMap(page => page.data as Array<V2StatementPeriod>), [pages]);

    // The shown period: 0 = the newest loaded row; a changed scope starts at the newest again.
    const scope = `${ticker}|${basis}|${statement}|${period}|${search.asOf ?? ""}|${search.filing ?? ""}`;

    const [cursor, setCursor] = React.useState({ index: 0, scope });

    // A pending/failed/empty next page must not advance past the last loaded period.
    const index = cursor.scope === scope ? Math.min(cursor.index, Math.max(0, rows.length - 1)) : 0;

    const row = rows.at(index);

    const older = () => {
        const next = index + 1;

        if (next >= rows.length && hasNextPage) void fetchNextPage();

        setCursor({ index: next, scope });
    };

    const canOlder = index + 1 < rows.length || hasNextPage;

    const currency = flowCurrency(row);

    const facts = React.useMemo(() => flowFactsOf(row, statement, basis), [row, statement, basis]);

    const flowView = statementFlowView(facts, flowMembersOf(row, statement, basis), basis, statement, currency);

    const segments = useFlowSegments({ asOf: search.asOf, choice, enabled: flowView.kind === "graph", filing: search.filing, period, row, statement, ticker });

    const statementReady = isSuccess && pages.at(0)?.meta.coverage?.state !== "pending";

    const attachment: SegmentAttachment = React.useMemo(() => {
        if (flowView.kind !== "graph") return { graph: { links: [], nodes: [], notes: [] }, status: "inactive" };

        if (!row || !statementReady || !segments.active || !segments.ready) return { graph: flowView.graph, status: "inactive" };

        return attachSegmentInputs(flowView.graph, segments.rows, statement, choice, row, currency, segments.truncated);
    }, [choice, currency, flowView, row, segments.active, segments.rows, segments.truncated, segments.ready, statement, statementReady]);

    const { graph } = attachment;

    const basisName = basis === "standardized" ? "standardized" : "as reported";

    const svgRef = React.useRef<SVGSVGElement>(null);

    const [saving, setSaving] = React.useState(false);

    const savePng = async () => {
        if (!svgRef.current || !row || flowView.kind !== "graph" || graph.links.length === 0) return;

        setSaving(true);

        try {
            await exportFlowPng(
                svgRef.current,
                flowPngFileName({ basis, fiscalQuarter: row.fiscal_quarter, fiscalYear: row.fiscal_year, period: row.period, statement, ticker }),
                // "AAPL · Income statement (as reported) · FY2026 Q4" above, the page's source line below.
                { source: `Source: ${filingSourceText(row.source)}`, title: `${ticker} · ${statementLabel(statement)} (${basisName}) · ${flowPeriodText(row)}` },
            );
        }
        catch (failure) {
            toast.error("Save as PNG failed", { description: failure instanceof Error ? failure.message : undefined });
        }
        finally {
            setSaving(false);
        }
    };

    const segmentOptions = flowSegmentOptions(statement);

    const showSegmentPicker = segmentOptions.length > 1;

    const shownChoice = segmentOptions.some(option => option.value === choice) ? choice : "off";

    const segmentActive = shownChoice !== "off";

    const showSegmentExplanation = statement === "income-statement";

    const segmentMissingPeriod = attachment.status === "missing-period";

    const calculated = flowView.kind === "graph" || flowView.kind === "totals-only";

    const drawn = graph.links.length > 0;

    // "balance sheet" / "income statement" / "cash flow" (in a sentence)
    const statementName = statementLabel(statement).toLowerCase();

    const title = row ? `${ticker} ${statementName} ${basisName}, ${flowPeriodText(row)}` : ticker;

    const body = (() => {
        if (isLoading || (!row && isFetchingNextPage)) return <Skeleton aria-label="Loading the statement" className="h-[560px] w-full" />;

        if (error) return <FinancialsStateNotice error={error} pendingTitle="Statements are being prepared — asked again in 30 s" title="Unable to load the statement" />;

        const coverage = pages.at(0)?.meta.coverage;

        if (coverage && coverage.state === "pending") return <FinancialsStateNotice coverage={coverage} pendingTitle="Statements are being prepared — asked again in 30 s" title="Unable to load the statement" />;

        if (!row) return (
            <Notice title="No statement for this period">
                {`There is no ${statementName} for this company and period type${search.asOf || search.filing ? " at the chosen point in time" : ""}.`}
            </Notice>
        );

        if (facts.size === 0) return (
            <Notice title="No statement for this period">{`This period states no ${statementName}.`}</Notice>
        );

        if (flowView.kind === "totals-only") return <FlowTotalsOnly currency={currency} view={flowView} />;

        if (flowView.kind === "no-monetary") return <Notice title="No monetary flow">No monetary totals are available for this statement. Per-share values and share counts cannot be drawn as currency totals or parts.</Notice>;

        if (!calculated) return <Notice title="No calculation relationships">{NO_CALCULATION_TEXT}</Notice>;

        if (!drawn) return <Notice title="Nothing to draw">No total of this statement carries parts with a value this period.</Notice>;

        return <FlowDiagram colors={colors} currency={currency} graph={graph} statement={statement} svgRef={svgRef} title={title} />;
    })();

    return (
        <FinancialsFrame
            activeCount={financialsFilterCount(search, [["asOf"], ["filing"]]) + (segmentActive ? 1 : 0)}
            description={`How each total of the statement is made up, from the calculation relationships of the detailed statements (${tierLabel(DETAILED_OPERATIONS[basis]) ?? "every plan"})`}
            filters={(
                <>
                    <CompanyPointInTimeControls asOf={search.asOf} basis={basis === "standardized" ? "standardized" : "as_reported"} company={ticker} filing={search.filing} onChange={update} period={period} statement={statement} />
                    {showSegmentPicker && (
                        <FilterField label="Segments">
                            {id => (
                                <>
                                    <FilterSelect
                                        aria-describedby={[
                                            showSegmentExplanation && `${id}-explanation`,
                                            segmentMissingPeriod && `${id}-missing`,
                                        ].filter(Boolean).join(" ") || undefined}
                                        aria-label="Segment inputs"
                                        className="w-full"
                                        disabled={flowView.kind !== "graph"}
                                        id={id}
                                        onValueChange={value => update({ flowSegments: value === "off" ? undefined : value })}
                                        options={segmentOptions}
                                        value={shownChoice}
                                    />
                                    {showSegmentExplanation && (
                                        <p className="text-muted-foreground max-w-sm text-xs" id={`${id}-explanation`}>
                                            {FLOW_SEGMENT_MESSAGES.explanation}
                                        </p>
                                    )}
                                    {segmentMissingPeriod && (
                                        <p className="text-muted-foreground max-w-sm text-xs" id={`${id}-missing`} role="status">
                                            {FLOW_SEGMENT_MESSAGES.missingPeriod}
                                        </p>
                                    )}
                                </>
                            )}
                        </FilterField>
                    )}
                </>
            )}
            onReset={() => update({ asOf: undefined, filing: undefined, ...(segmentActive ? { flowSegments: undefined } : {}) })}
            tabs={tabs}
            what={(
                <>
                    <StatementSelect onValueChange={value => update({ statement: value === "income-statement" ? undefined : value })} value={statement} />
                    <ViewButtons onValueChange={value => update({ chart: undefined, layout: value })} value="flow" />
                    <PeriodTypeButtons onValueChange={value => update({ period: value === "quarterly" ? undefined : value })} value={period} />
                </>
            )}
        >
            <PointInTimeBanner onClear={() => update({ asOf: undefined, filing: undefined })} pointInTime={pages.at(0)?.meta.point_in_time} selection={search} />
            <div className="flex flex-wrap items-center justify-between gap-2" data-slot="flow-toolbar">
                <div aria-label="Fiscal period" className="flex min-w-0 items-center gap-1" role="group">
                    <Button aria-label="Older period" disabled={!canOlder || isLoading || isFetchingNextPage} onClick={older} size="icon-sm" variant="outline">
                        <ChevronLeft aria-hidden="true" />
                    </Button>
                    <span aria-live="polite" className="min-w-0 truncate px-2 text-sm" title={row ? filingSourceText(row.source) : undefined}>
                        {row ? flowPeriodLabel(row) : isFetchingNextPage || isLoading ? "Loading…" : "—"}
                    </span>
                    <Button aria-label="Newer period" disabled={index === 0} onClick={() => setCursor({ index: Math.max(0, index - 1), scope })} size="icon-sm" variant="outline">
                        <ChevronRight aria-hidden="true" />
                    </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <SegmentedButtons aria-label="Colours" onChange={value => update({ flowColors: value === "role" ? undefined : value })} options={COLOR_OPTIONS} value={colors} />
                    <Button disabled={!drawn || saving} onClick={() => void savePng()} size="sm" variant="outline">
                        <Download aria-hidden="true" />
                        Save as PNG
                    </Button>
                </div>
            </div>
            {body}
            {row && calculated && (
                <div className="text-muted-foreground space-y-2 text-xs">
                    {segments.segmentId && !segments.periodAllowed && <p>Goodwill by segment is a period-end value: shown for quarterly and annual periods only.</p>}
                    {segments.error instanceof Error && <p>{`Segment inputs could not be loaded: ${errorDescription(segments.error)}`}</p>}
                    {segments.isLoading && <p>Loading segment inputs…</p>}
                    {segments.truncated && <p>{`More than ${FLOW_SEGMENTS_PAGE} segment values for this period: the segment inputs may be incomplete.`}</p>}
                    {graph.notes.length > 0 && (
                        <ul aria-label="Notes" className="list-disc space-y-1 pl-4">
                            {graph.notes.map((note, position) => <li key={`${note.kind}:${position}`}>{note.text}</li>)}
                        </ul>
                    )}
                    <p data-slot="flow-source">{`Source: ${filingSourceText(row.source)}`}</p>
                </div>
            )}
        </FinancialsFrame>
    );
}
