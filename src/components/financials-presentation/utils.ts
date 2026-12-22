import type { V2StandardizedPresentationNode } from "@/lib/api/types";

import { financialMetricLabel } from "@/lib/financials/metric-labels";

import type {
    AsReportedPresentationFactRaw,
    PresentationFact,
    StandardizedPresentationFactRaw,
    TreeRow,
} from "./types";

function collectStandardizedByMetric(
    facts: Array<PresentationFact>,
    columnIndex: number,
    out: Map<string, Map<number, V2StandardizedPresentationNode>>,
) {
    for (const fact of facts) {
        if (fact.type === "standardized") {
            let columnMap = out.get(fact.metric_id);

            if (!columnMap) {
                columnMap = new Map<number, V2StandardizedPresentationNode>();

                out.set(fact.metric_id, columnMap);
            }

            if (!columnMap.has(columnIndex)) {
                const { children: _children, type: _type, ...node } = fact;

                columnMap.set(columnIndex, node);
            }
        }

        if (fact.children?.length) {
            collectStandardizedByMetric(fact.children, columnIndex, out);
        }
    }
}

export function buildTreeRows(
    facts: Array<PresentationFact>,
    depth: number,
    parentId: null | string,
    out: Array<Omit<TreeRow, "values">>,
) {
    for (const fact of facts) {
        const children = fact.children ?? [];

        out.push({
            depth,
            hasChildren: children.length > 0,
            isTotal: fact.type === "as-reported" ? Boolean(fact.is_total) : false,
            label: getFactLabel(fact),
            metricId: getFactId(fact),
            parentId,
        });

        if (children.length > 0) {
            buildTreeRows(children, depth + 1, getFactId(fact), out);
        }
    }
}

/**
 * Keep the latest full report's hierarchy, then supplement it with every loaded period's missing rows.
 * Retains each Standardized presentation node by its original column index so cell quality, source, and
 * proof availability remain bound to the column.
 */
export function mergedTreeRows(periods: ReadonlyArray<{ facts: Array<PresentationFact>; preliminary?: boolean }>): Array<Omit<TreeRow, "values">> {
    // A release can promote a metric to root when its parent is absent. Prefer a full report for the hierarchy.
    const indexed = periods.map((period, columnIndex) => ({ ...period, columnIndex }));

    const baseline = indexed.find(period => !period.preliminary && period.facts.length > 0);

    const ordered = baseline ? [baseline, ...indexed.filter(period => period !== baseline)] : indexed;

    const byId = new Map<string, Omit<TreeRow, "values">>();

    const standardizedByMetric = new Map<string, Map<number, V2StandardizedPresentationNode>>();

    for (const period of ordered) {
        collectStandardizedByMetric(period.facts, period.columnIndex, standardizedByMetric);

        const rows: Array<Omit<TreeRow, "values">> = [];

        buildTreeRows(period.facts, 0, null, rows);

        for (const row of rows) {
            if (!byId.has(row.metricId)) byId.set(row.metricId, row);
        }
    }

    const children = new Map<null | string, Array<Omit<TreeRow, "values">>>();

    for (const row of byId.values()) {
        const siblings = children.get(row.parentId) ?? [];

        siblings.push(row);

        children.set(row.parentId, siblings);
    }

    const out: Array<Omit<TreeRow, "values">> = [];

    const visit = (parentId: null | string, depth: number) => {
        for (const row of children.get(parentId) ?? []) {
            const standardizedNodes = standardizedByMetric.get(row.metricId);

            out.push({
                ...row,
                depth,
                hasChildren: children.has(row.metricId),
                ...(standardizedNodes ? { standardizedNodes } : {}),
            });

            visit(row.metricId, depth + 1);
        }
    };

    visit(null, 0);

    return out;
}

export function flattenToValueMap(
    facts: Array<PresentationFact>,
    out: Map<string, null | number>,
) {
    for (const fact of facts) {
        out.set(getFactId(fact), fact.value ?? null);

        if (fact.children?.length) {
            flattenToValueMap(fact.children, out);
        }
    }
}

export function addFactTypes(
    facts: ReadonlyArray<AsReportedPresentationFactRaw | StandardizedPresentationFactRaw>,
): Array<PresentationFact> {
    return facts.map((fact) => {
        if ("metric_id" in fact) {
            const children = fact.children ? addFactTypes(fact.children) : undefined;

            return {
                ...fact,
                children,
                type: "standardized",
            };
        }

        const children = fact.children ? addFactTypes(fact.children) : undefined;

        return {
            ...fact,
            children,
            type: "as-reported",
        };
    });
}

export const asReportedNodeKey = (fact: { concept: string; key?: string }) => fact.key ?? fact.concept;

export function getFactId(fact: PresentationFact) {
    return fact.type === "standardized" ? fact.metric_id : asReportedNodeKey(fact);
}

export function getFactLabel(fact: PresentationFact) {
    if (fact.type === "standardized") return financialMetricLabel(fact.metric_id);

    return fact.label || fact.concept;
}
