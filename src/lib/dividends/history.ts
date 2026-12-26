import type { V2Dividend } from "@/lib/api/types";

export type DividendPeriod = "annual" | "quarterly";

export type DividendHistoryPoint = {
    amount: null | number;
    count: number;
    label: string;
    partial: boolean;
};

function periodIndex(day: string, period: DividendPeriod) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;

    const date = new Date(`${day}T00:00:00Z`);

    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;

    return period === "annual" ? date.getUTCFullYear() : date.getUTCFullYear() * 4 + Math.floor(date.getUTCMonth() / 3);
}

/** The currency a payment was declared in; `""` = not stated (never read as USD), which the money formatters print bare. */
export function dividendCurrency(row: Pick<V2Dividend, "currency">): string {
    return row.currency ?? "";
}

/** The currencies among the payments: the one of the newest ex-date first, `""` (not stated) always last. */
export function dividendCurrencies(rows: ReadonlyArray<V2Dividend>): Array<string> {
    const newestFirst = [...rows].sort((a, b) => b.ex_dividend_date.localeCompare(a.ex_dividend_date));

    const currencies = [...new Set(newestFirst.map(dividendCurrency))];

    return [...currencies.filter(currency => currency !== ""), ...currencies.filter(currency => currency === "")];
}

/**
 * Sum actual payments of ONE currency (`""` = the ones that state none) by ex-date: two currencies are never added.
 * Never annualize the payment-frequency field. Missing periods remain unknown.
 */
export function dividendHistory(rows: ReadonlyArray<V2Dividend>, period: DividendPeriod, { currency, incomplete = false, today }: { currency: string; incomplete?: boolean; today: string }): Array<DividendHistoryPoint> {
    const buckets = new Map<number, { amount: number; count: number }>();

    for (const row of rows) {
        if (dividendCurrency(row) !== currency) continue;

        const index = periodIndex(row.ex_dividend_date, period);

        if (index === null || !Number.isFinite(row.cash_amount)) continue;

        const bucket = buckets.get(index) ?? { amount: 0, count: 0 };

        bucket.amount += row.cash_amount;

        bucket.count += 1;

        buckets.set(index, bucket);
    }

    const indices = [...buckets.keys()].sort((a, b) => a - b);

    if (!indices.length) return [];

    const current = periodIndex(today, period);

    const points: Array<DividendHistoryPoint> = [];

    for (let index = indices[0]; index <= indices[indices.length - 1]; index++) {
        const bucket = buckets.get(index);

        points.push({
            amount: bucket ? Number(bucket.amount.toPrecision(12)) : null,
            count: bucket?.count ?? 0,
            label: period === "annual" ? String(index) : `${Math.floor(index / 4)} Q${index % 4 + 1}`,
            partial: incomplete || current === null || index >= current,
        });
    }

    return points;
}
