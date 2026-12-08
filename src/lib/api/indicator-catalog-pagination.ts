import type { V2IndicatorCatalogResponse } from "./types";

const MAX_CATALOG_PAGES = 25;

/** A cursor is opaque: reject unusable tokens without decoding or rewriting them. */
export function isIndicatorCatalogCursor(value: unknown): value is string {
    return typeof value === "string" && value.length > 0 && value.trim() === value;
}

export function indicatorCatalogProgress(pages: ReadonlyArray<V2IndicatorCatalogResponse>) {
    const seen = new Set<string>();

    for (const [index, page] of pages.entries()) {
        const cursor = page.next_cursor;

        if (page.has_more === true && isIndicatorCatalogCursor(cursor) && !seen.has(cursor)) {
            seen.add(cursor);
        }
        else if (page.has_more !== false || cursor !== null || index !== pages.length - 1) {
            return { complete: false, next: undefined, protocolError: "invalid_cursor" } as const;
        }
    }

    const last = pages.at(-1);

    if (last?.has_more && pages.length >= MAX_CATALOG_PAGES) {
        return { complete: false, next: undefined, protocolError: "page_limit" } as const;
    }

    return {
        complete: last?.has_more === false && pages.every(page => !page.meta.coverage || page.meta.coverage.state === "complete"),
        next: last?.next_cursor ?? undefined,
        protocolError: null,
    };
}
