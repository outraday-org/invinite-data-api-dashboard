import type { V2Holder, V2InsiderHolding } from "@/lib/api/types";

/** `link` = the page the slice's name opens (as in the tables); a combined "Other" slice has none. */
export type OwnershipSlice = { id: string; link?: { cik?: null | string; symbol?: null | string }; name: string; value: number };

const positive = (value: null | number): value is number => value != null && Number.isFinite(value) && value > 0;

/** Only share-denominated positions belong in the same pie; principal, contracts, options and 13D / 13G percents do not. */
export function holderDistribution(rows: ReadonlyArray<V2Holder>): Array<OwnershipSlice> {
    const holders = new Map<string, OwnershipSlice>();

    const seen = new Set<string>();

    for (const row of rows) {
        // A 13D / 13G row states a percent of class, not a position: never a slice.
        if (row.source === "13dg") continue;

        const unit = row.shares_type?.toUpperCase();

        if (row.put_call || !positive(row.shares) || (row.source === "nport" ? unit !== "NS" : unit !== "SH")) continue;

        const holder = row.holder;

        const holderId = holder.fund_key ?? holder.series_id ?? holder.cik;

        const id = holderId && `${row.source}:${holderId}`;

        if (!id) continue;

        const position = JSON.stringify([id, row.security.cusip, row.security.symbol, row.as_of, row.accession_number, unit]);

        if (seen.has(position)) continue;

        seen.add(position);

        const previous = holders.get(id);

        holders.set(id, {
            id,
            // As `HolderCell`: a 13F manager opens its filer page, a listed fund its own page, an unlisted one its trust's.
            link: { cik: holder.cik, symbol: holder.type === "institution" ? null : holder.symbols.at(0) },
            name: holder.name ?? holder.registrant_name ?? id,
            value: (previous?.value ?? 0) + row.shares,
        });
    }

    return [...holders.values()];
}

// Non-derivative lines can also be preferred shares, debt or units. Include only explicitly named common stock.
const commonStock = (title: null | string) => title != null
    && !/\b(?:units?|phantom|options?|warrants?|rights?|preferred|convertible|deferred|equivalents?|rsus?|psus?)\b/i.test(title)
    && /\bcommon\s+(?:stock|shares?)\b|\bordinary\s+shares?\b/i.test(title);

/** A stated share equivalent, never an assumed conversion ratio or a derivative unit count. Zero is meaningful. */
export function insiderShareEquivalent(row: V2InsiderHolding): null | number {
    const title = row.is_derivative ? row.underlying_security_title : row.security_title;

    const value = row.is_derivative ? row.underlying_shares : row.shares_owned;

    return commonStock(title) && value != null && Number.isFinite(value) && value >= 0 ? value : null;
}

/** Keep the legend readable without dropping any of the loaded, eligible shares from the denominator. */
export function largestOwnershipSlices(rows: ReadonlyArray<OwnershipSlice>, limit = 5): Array<OwnershipSlice> {
    const sorted = rows.filter(row => positive(row.value)).sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));

    if (sorted.length <= limit + 1) return sorted;

    return [...sorted.slice(0, limit), { id: "other-loaded", name: "Other loaded holders", value: sorted.slice(limit).reduce((sum, row) => sum + row.value, 0) }];
}
