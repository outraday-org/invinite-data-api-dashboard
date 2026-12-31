import { useNavigate, useSearch } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";

import type { V2DebtSchedulePeriod, V2DisplaySign, V2FinancialsView, V2GrowthBasis } from "@/lib/api/types";

import { filingAccession } from "@/lib/api/financial-history";
import { V2_RATIO_CATEGORIES, V2_STATEMENTS } from "@/lib/api/v2";
import { FLOW_SEGMENT_CHOICES } from "@/lib/financials/flow/segments";
import { FLOW_COLOR_MODES } from "@/lib/financials/flow/types";
import { IN_PLACE, optionalDay, optionalEnum, optionalFlag, optionalInt, optionalText } from "@/lib/url-state";

/** `?view=` of `/$ticker/financials`: one tab per former financial page. */
export const FINANCIAL_VIEW_VALUES = ["standardized", "as-reported", "ratios", "growth", "cagr", "segments", "debt-schedules"] as const;

/** `?layout=` of the Standardized / As reported tabs: the three statement views of the API plus the Flow (Sankey) view. */
export const FINANCIAL_LAYOUT_VALUES = ["summary", "detailed", "presentation", "flow"] as const satisfies ReadonlyArray<FinancialsLayout>;

/** `layout` (summary / detailed / presentation) of the statement views, or `flow`: the Sankey of the same statement. */
export type FinancialsLayout = "flow" | V2FinancialsView;

/**
 * Every filter of the Financials route's tabs (O6 URL state; a tab change keeps every filter but the chart — `tabSearch`): `statement`, `period`,
 * `layout` (summary / detailed / presentation / flow — `view` is the tab; the Segments tab: summary / detailed), `reportedOnly`
 * + `sign` (as reported), `category` (ratios), `basis` (growth), `horizon` (CAGR), `segment` + `metric` + `axis` + `followLinks`
 * (segments), the point in time `asOf` / `filing` (every tab but debt schedules), the fiscal-year window `fyFrom` /
 * `fyTo` (the same tabs), `report` (one filing's accession) + `reportPeriod` (annual = 10-K, quarterly = 10-Q; absent =
 * both) of the debt schedules tab, and `chart` = the charted row's key (a metric ID, an as-reported concept or member,
 * or a segment line). The Flow layout of the Standardized / As reported tabs (`layout=flow`; the tab sets the basis) adds
 * `flowSegments` (the segment inputs: business | product | geographic; absent = off) and `flowColors` (`node` = one
 * colour per node; absent = by role; a display choice, no filter: `financialsFilterCount` ignores it).
 */
export const financialsSearchSchema = z.object({
    asOf: optionalDay(),
    axis: optionalText(200),
    basis: optionalEnum(["yoy", "qoq"] as const satisfies ReadonlyArray<V2GrowthBasis>),
    category: optionalEnum(V2_RATIO_CATEGORIES),
    // Member keys and followed segment keys carry complete dimension identities and can outgrow a metric ID.
    chart: z.string().min(1).optional().catch(undefined),
    filing: filingAccession.optional().catch(undefined),
    flowColors: optionalEnum(FLOW_COLOR_MODES),
    flowSegments: optionalEnum(FLOW_SEGMENT_CHOICES),
    followLinks: optionalFlag(),
    fyFrom: optionalInt(1900, 2200),
    fyTo: optionalInt(1900, 2200),
    // A typed `?horizon=5` parses as the number 5 (TanStack's JSON search parser), the select writes the string "5".
    horizon: z.coerce.string().pipe(z.enum(["3", "5", "10"])).optional().catch(undefined),
    layout: optionalEnum(FINANCIAL_LAYOUT_VALUES),
    metric: optionalText(200),
    period: optionalEnum(["quarterly", "annual", "ytd", "ttm"]),
    // The debt schedules tab's filing: its own parameter, so it never becomes another tab's point in time (`filing`).
    report: filingAccession.optional().catch(undefined),
    reportedOnly: optionalFlag(),
    reportPeriod: optionalEnum(["annual", "quarterly"] as const satisfies ReadonlyArray<V2DebtSchedulePeriod>),
    segment: optionalText(100),
    sign: optionalEnum(["as_filed", "cash_flow_direction"] as const satisfies ReadonlyArray<V2DisplaySign>),
    statement: optionalEnum(V2_STATEMENTS),
    view: optionalEnum(FINANCIAL_VIEW_VALUES),
});

export type FinancialsSearch = z.infer<typeof financialsSearchSchema>;

type FinancialView = (typeof FINANCIAL_VIEW_VALUES)[number];

/** A tab's period when `?period=` is absent: CAGR reads annual, every other tab quarterly. */
export const defaultPeriodOf = (view: FinancialView) => (view === "cagr" ? "annual" : "quarterly");

const isStatementView = (view: FinancialView) => view === "standardized" || view === "as-reported";

/**
 * The search after a tab change: the statement, period, layout (summary / detailed / presentation), point in time and
 * fiscal-year window stay as they are (a tab ignores what it has no control for); the charted row closes. The period
 * is carried as SHOWN, so CAGR's annual default never turns a quarterly view annual (or back). An explicit
 * `period=quarterly` persists between the statement bases (`standardized` ↔ `as-reported`), while omitted defaults
 * remain `undefined`.
 */
export function tabSearch(prev: FinancialsSearch, next: FinancialView): FinancialsSearch {
    const from = prev.view ?? "standardized";

    const period = prev.period ?? defaultPeriodOf(from);

    const preserveExplicitQuarterly = prev.period === "quarterly" && isStatementView(from) && isStatementView(next);

    return {
        ...prev,
        chart: undefined,
        period: preserveExplicitQuarterly ? "quarterly" : period === defaultPeriodOf(next) ? undefined : period,
        view: next === "standardized" ? undefined : next,
    };
}

/** The Financials route's search and its in-place updater (a changed filter closes an open chart). */
export function useFinancialsSearch() {
    const search = useSearch({ from: "/$ticker/financials/" });

    const navigate = useNavigate({ from: "/$ticker/financials/" });

    // Stable across the page's re-renders.
    const update = React.useCallback((patch: FinancialsSearch) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, chart: undefined, ...patch }) }), [navigate]);

    return [search, update] as const;
}
