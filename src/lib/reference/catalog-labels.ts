import * as React from "react";

import type { V2IndicatorCatalogEntry, V2NewsKindCatalogEntry } from "@/lib/api/types";

import {
    useDividendTypeCatalogInfinite,
    useFilingItemCatalogInfinite,
    useHaltReasonCatalogInfinite,
    useIndicatorCatalogInfinite,
    useInsiderTransactionCodeCatalogInfinite,
    useNewsKindCatalogInfinite,
} from "@/lib/api/queries";
import { useAutoLoadPages } from "@/lib/api/use-auto-load-pages";

/** Catalog-backed views keep the stored value visible before a name is available. */
export const rawCatalogLabel = (value: string): string => value;

export const RAW_NEWS_CATALOG_LABELS = {
    developmentTopicLabel: rawCatalogLabel,
    kindLabel: rawCatalogLabel,
    topicLabel: rawCatalogLabel,
};

export type NewsCatalogLabels = typeof RAW_NEWS_CATALOG_LABELS;

type CatalogQuery = {
    fetchNextPage: (options: { cancelRefetch: boolean }) => unknown;
    hasNextPage: boolean;
    isFetching: boolean;
    isFetchNextPageError: boolean;
};

/** Multiple mounted consumers share the in-flight next page instead of restarting it for each observer. */
function useCompleteCatalog(query: CatalogQuery, enabled: boolean) {
    const { fetchNextPage } = query;

    const next = React.useCallback(() => fetchNextPage({ cancelRefetch: false }), [fetchNextPage]);

    useAutoLoadPages({ ...query, fetchNextPage: next }, { enabled });
}

/** Group is part of the identity: e.g. `other` is both a kind and a topic. */
function groupedNewsNames(rows: ReadonlyArray<V2NewsKindCatalogEntry>): NewsCatalogLabels {
    const names = new Map(rows.map(row => [`${row.group}:${row.value}`, row.name] as const));

    const label = (group: V2NewsKindCatalogEntry["group"], value: string) => names.get(`${group}:${value}`) || value;

    return {
        developmentTopicLabel: value => label("development_topic", value),
        kindLabel: value => label("kind", value),
        topicLabel: value => label("topic", value),
    };
}

/** Same unfiltered, hour-cached catalog query as the catalog tab and alert pickers; follows every cursor page. */
export function useNewsCatalogLabels(enabled = true): NewsCatalogLabels {
    const query = useNewsKindCatalogInfinite({ enabled });

    useCompleteCatalog(query, enabled);

    return React.useMemo(() => groupedNewsNames(query.error ? [] : query.data?.pages.flatMap(page => page.data) ?? []), [query.data, query.error]);
}

function useCodeNames(pages: ReadonlyArray<{ data: ReadonlyArray<{ code: string; name: string }> }> | undefined) {
    return React.useMemo(() => {
        const names = new Map(pages?.flatMap(page => page.data.map(row => [row.code, row.name] as const)) ?? []);

        return (code: string): string => names.get(code) || code;
    }, [pages]);
}

export function useDividendTypeNames(enabled = true) {
    const query = useDividendTypeCatalogInfinite({ enabled });

    useCompleteCatalog(query, enabled);

    return useCodeNames(query.error ? undefined : query.data?.pages);
}

export function useHaltReasonNames(enabled = true) {
    const query = useHaltReasonCatalogInfinite({ enabled });

    useCompleteCatalog(query, enabled);

    return useCodeNames(query.error ? undefined : query.data?.pages);
}

/** The 8-K item titles (`GET /v1/catalog/form-8k-items`): the alert form's `items` picker and the filings page's filter. */
export function useFilingItemNames(enabled = true) {
    const query = useFilingItemCatalogInfinite({ enabled });

    useCompleteCatalog(query, enabled);

    return useCodeNames(query.error ? undefined : query.data?.pages);
}

/** The Form 4 transaction code names (`GET /v1/catalog/form4-transaction-codes`): the `insider_trade` `codes` picker. */
export function useInsiderTransactionCodeNames(enabled = true) {
    const query = useInsiderTransactionCodeCatalogInfinite({ enabled });

    useCompleteCatalog(query, enabled);

    return useCodeNames(query.error ? undefined : query.data?.pages);
}

export type IndicatorCatalog = {
    /** The rows a condition can use (`eligible`), in the API's order; an ineligible indicator is never offered. */
    entries: ReadonlyArray<V2IndicatorCatalogEntry>;
    error: unknown;
    /** Every page is in (no cursor left, no failed page). */
    complete: boolean;
    isLoading: boolean;
    /** The entry of an indicator id (eligible or not: a stored ineligible id is still named). */
    entryOf: (id: string) => undefined | V2IndicatorCatalogEntry;
    /** An indicator id by name; the id itself until the catalog names it. */
    nameOf: (id: string) => string;
};

/**
 * The chart indicators of `GET /v1/catalog/indicators` (Data API 16.0) — the alert form's operand pickers and the alert
 * detail's names: the same hour-cached reference query, following every cursor page while enabled.
 */
export function useIndicatorCatalog(enabled = true): IndicatorCatalog {
    const query = useIndicatorCatalogInfinite({ enabled });

    useCompleteCatalog(query, enabled);

    const { data, error, hasNextPage, isLoading } = query;

    return React.useMemo(() => {
        const rows = error ? [] : data?.pages.flatMap(page => page.data) ?? [];

        const byId = new Map(rows.map(row => [row.id, row] as const));

        return {
            complete: !error && !hasNextPage && rows.length > 0,
            entries: rows.filter(row => row.eligible),
            entryOf: (id: string) => byId.get(id),
            error,
            isLoading,
            nameOf: (id: string) => byId.get(id)?.name || id,
        };
    }, [data, error, hasNextPage, isLoading]);
}
