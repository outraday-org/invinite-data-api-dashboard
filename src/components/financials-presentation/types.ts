import type { V2AsReportedPresentationNode, V2StandardizedPresentationNode, V2StatementPeriod } from "@/lib/api/types";

/** A standardized presentation node of `/v1/financials/standardized/presentation` (`metric_id`, `value`, `children?`). */
export type StandardizedPresentationFactRaw = V2StandardizedPresentationNode;
/** An as-reported presentation node of `/v1/financials/as-reported/presentation` (`concept`, `label`, `is_total?`, …). */
export type AsReportedPresentationFactRaw = V2AsReportedPresentationNode;

export type PresentationFact
    = | (Omit<AsReportedPresentationFactRaw, "children"> & {
        children?: Array<PresentationFact>;
        type: "as-reported";
    })
    | (Omit<StandardizedPresentationFactRaw, "children"> & {
        children?: Array<PresentationFact>;
        type: "standardized";
    });

/** One column of the presentation table: a period's label and its statement tree. */
export type PresentationPeriod = {
    facts: Array<AsReportedPresentationFactRaw> | Array<StandardizedPresentationFactRaw>;
    label: string;
    /** `source.is_preliminary`: values of a results 8-K, or of a new 10-Q / 10-K before its full calculation. */
    preliminary?: boolean;
    /** Which of the two, in words (the badge's tooltip). */
    preliminaryNote?: string;
    reportedPeriod?: V2StatementPeriod;
    /** The column header's tooltip (the filing the period was rendered from). */
    title?: string;
};

export type TreeRow = {
    chartId?: string;
    depth: number;
    id?: string;
    hasChildren: boolean;
    isTotal: boolean;
    label: string;
    metricId: string;
    nodes?: ReadonlyMap<number, V2AsReportedPresentationNode>;
    parentId: null | string;
    preserve?: boolean;
    standardizedNodes?: ReadonlyMap<number, V2StandardizedPresentationNode>;
    title?: string;
    values: Record<string, null | number | undefined>;
};
