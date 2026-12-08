import { useQueryClient } from "@tanstack/react-query";

import type { Alert, ScriptVersionsResponse } from "@/lib/api/types";

import { familyLabels, isMacroSeries, MACRO_FAMILIES } from "@/lib/alerts/macro-condition";
import { scriptAlertTitles } from "@/lib/alerts/scripts";
import { ALERT_TYPE_FIELDS, MACRO_ALERT_SERIES } from "@/lib/api/operations.gen";
import { SCRIPT_QUERY_KEYS, useScriptsInfinite } from "@/lib/api/queries";
import { isRecord } from "@/lib/guards";
import {
    useDividendTypeNames,
    useFilingItemNames,
    useHaltReasonNames,
    useIndicatorNames,
    useInsiderTransactionCodeNames,
    useMetricNames,
    useNewsCatalogLabels,
} from "@/lib/reference/catalog-labels";
import { knownMetricName } from "@/lib/screen/screen-field-names";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

export type AlertDetailLabel = (path: string, value: string) => string | undefined;

function useSavedScriptTitles(versionId: string) {
    const client = useQueryClient();

    const scope = useApiKeyStore(state => String(state.apiKeyUpdatedAt));

    const cached = versionId
        ? client.getQueriesData<ScriptVersionsResponse>({ queryKey: [...SCRIPT_QUERY_KEYS.scripts, "versions"] }).flatMap(([key, page]) => {
            if (key.at(-1) !== scope || client.getQueryState(key)?.status !== "success") return [];

            return page?.data.filter(version => version.id === versionId && version.script_id === key.at(-2)) ?? [];
        })[0]
        : undefined;

    // A list row can verify its latest version directly. An opaque older ID never triggers a scan of all scripts' versions.
    const scripts = useScriptsInfinite(Boolean(versionId && !cached));

    const listed = scripts.error
        ? undefined
        : scripts.data?.pages.flatMap(page => page.data).find(script =>
            script.latest_version?.id === versionId && script.latest_version.script_id === script.id,
        )?.latest_version;

    return scriptAlertTitles(cached ?? listed ?? undefined, versionId);
}

function hasIndicatorOperands(type: Alert["type"], condition: Record<string, unknown>): boolean {
    const hasOperand = (operand: unknown, kind: string): boolean => isRecord(operand)
        && operand.kind === kind && typeof operand.indicator_id === "string" && operand.indicator_id.trim() !== "";

    const hasComparison = (value: unknown): boolean => isRecord(value)
        && (hasOperand(value.lhs, "indicator") || hasOperand(value.rhs, "indicator"));

    const hasFilter = (value: unknown): boolean => isRecord(value)
        && (hasComparison(value.condition) || (Array.isArray(value.children) && value.children.some(hasFilter)));

    const hasScriptBindings = (value: unknown): boolean => isRecord(value)
        && Object.values(value).some(binding => hasOperand(binding, "builtin_indicator"));

    if (type === "indicator") return hasComparison(condition.condition) || hasFilter(condition.filters);

    if (type === "script") return hasScriptBindings(condition.series_inputs)
        || (Array.isArray(condition.nodes) && condition.nodes.some(node => isRecord(node) && hasScriptBindings(node.series_inputs)));

    return false;
}

/** Resolve only stored fields, from the same reference catalogs as the rest of the dashboard. */
export function useAlertDetailLabels(alert: Alert): AlertDetailLabel {
    const condition: Record<string, unknown> = isRecord(alert.condition) ? alert.condition : {};

    const has = (field: string) => {
        const value = condition[field];

        return Array.isArray(value) ? value.length > 0 : typeof value === "string" && value !== "";
    };

    const news = useNewsCatalogLabels(alert.type === "news" && has("kinds"));

    const dividends = useDividendTypeNames(alert.type === "dividend" && has("dividend_types"));

    const filingItems = useFilingItemNames(alert.type === "filing" && has("items"));

    const halts = useHaltReasonNames(alert.type === "halt" && has("reason_codes"));

    const transactionCodes = useInsiderTransactionCodeNames(alert.type === "insider_trade" && has("codes"));

    const metrics = useMetricNames(alert.type === "fundamental_metric" && Array.isArray(condition.rules)
        && condition.rules.some(rule => isRecord(rule) && typeof rule.metric_id === "string" && !knownMetricName(rule.metric_id)));

    const indicatorName = useIndicatorNames(hasIndicatorOperands(alert.type, condition));

    const scriptTitles = useSavedScriptTitles(alert.type === "script" && has("alert_ids") && typeof condition.script_version_id === "string" ? condition.script_version_id : "");

    const hints: Record<string, unknown> = ALERT_TYPE_FIELDS[alert.type].fieldHints;

    return (path, value) => {
        const field = hints[path];

        const source = isRecord(field) && isRecord(field.source) ? field.source : undefined;

        if ((source?.lookup === "indicator" && path.endsWith(".indicator_id")) || (alert.type === "script" && /^(?:nodes\[\]\.)?series_inputs\.[^.]+\.indicator_id$/u.test(path)))
            return indicatorName(value);

        if (alert.type === "script" && path === "alert_ids") return scriptTitles.get(value) ?? value;

        if (alert.type === "macro" && path === "macro_families") {
            const family = MACRO_FAMILIES.find(candidate => candidate === value);

            return family ? familyLabels[family] : value;
        }

        if (alert.type === "macro" && path === "macro_events") {
            if (value === "macro.released") return "Released";

            if (value === "macro.revised") return "Revised";

            return value;
        }

        switch (source?.catalog) {
            case "dividend-types": return dividends(value);
            case "form4-transaction-codes": return transactionCodes(value);
            case "form-8k-items": return filingItems(value);
            case "halt-reasons": return halts(value);
            case "macro-series": return isMacroSeries(value) ? MACRO_ALERT_SERIES[value].label : value;
            case "metrics": return knownMetricName(value) ?? metrics(value);
            case "news-kinds": return news.kindLabel(value);
        }

        const known = Array.isArray(source?.known) ? source.known.find(entry => isRecord(entry) && entry.value === value) : undefined;

        return isRecord(known) && typeof known.label === "string" ? known.label : undefined;
    };
}
