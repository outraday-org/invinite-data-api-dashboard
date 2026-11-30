import type { V2Holder, V2InsiderHolding } from "@/lib/api/types";

export type OwnershipSlice = { id: string; name: string; value: number };

const positive = (value: null | number): value is number => value != null && Number.isFinite(value) && value > 0;

/** Only share-denominated positions belong in the same pie; principal, contracts and options do not. */
export function holderDistribution(rows: ReadonlyArray<V2Holder>): Array<OwnershipSlice> {
    const holders = new Map<string, OwnershipSlice>();

    const seen = new Set<string>();

    for (const row of rows) {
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

const stockTitleKey = (title: null | string) => title?.trim().toLowerCase().replace(/\s+/g, " ").replace(/\bcommon shares?\b/g, "common stock");

/** A stated share equivalent, never an assumed conversion ratio or a derivative unit count. Zero is meaningful. */
export function insiderShareEquivalent(row: V2InsiderHolding): null | number {
    const title = row.is_derivative ? row.underlying_security_title : row.security_title;

    const value = row.is_derivative ? row.underlying_shares : row.shares_owned;

    return commonStock(title) && value != null && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Historical holding-only lines, not current balances. Separate common shares from derivatives and retain the
 * latest loaded report per instrument/ownership bucket. Derivative terms distinguish separate grants/contracts;
 * a zero or missing quantity in a newer report supersedes an older quantity. Count overlapping line ids once.
 */
export function insiderDistribution(rows: ReadonlyArray<V2InsiderHolding>): Array<OwnershipSlice> {
    const buckets = new Map<string, { report: string; rows: Map<string, V2InsiderHolding> }>();

    for (const row of rows) {
        const title = row.is_derivative ? row.underlying_security_title : row.security_title;

        if (!commonStock(title) || !row.owner_cik || !row.as_of) continue;

        const instrument = row.is_derivative
            ? [row.security_title?.trim().toLowerCase(), row.conversion_exercise_price, row.exercise_date, row.expiration_date, stockTitleKey(title)]
            : stockTitleKey(title);

        const key = JSON.stringify([row.owner_cik, row.is_derivative, instrument, row.direct_indirect, row.nature_of_ownership?.trim().toLowerCase()]);

        const report = `${row.as_of}|${row.filed_at}|${row.accession_number}`;

        const bucket = buckets.get(key);

        if (!bucket || report > bucket.report) buckets.set(key, { report, rows: new Map([[row.id, row]]) });
        else if (report === bucket.report) bucket.rows.set(row.id, row);
    }

    const owners = new Map<string, OwnershipSlice>();

    for (const bucket of buckets.values()) {
        for (const row of bucket.rows.values()) {
            const value = insiderShareEquivalent(row);

            if (!positive(value) || !row.owner_cik) continue;

            const previous = owners.get(row.owner_cik);

            owners.set(row.owner_cik, { id: row.owner_cik, name: row.reporting_person_name, value: (previous?.value ?? 0) + value });
        }
    }

    return [...owners.values()];
}

/** Keep the legend readable without dropping any of the loaded, eligible shares from the denominator. */
export function largestOwnershipSlices(rows: ReadonlyArray<OwnershipSlice>, limit = 5): Array<OwnershipSlice> {
    const sorted = rows.filter(row => positive(row.value)).sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));

    if (sorted.length <= limit + 1) return sorted;

    return [...sorted.slice(0, limit), { id: "other-loaded", name: "Other loaded holders", value: sorted.slice(limit).reduce((sum, row) => sum + row.value, 0) }];
}
